import { Parser } from 'htmlparser2';
import { DEFAULT_NEWS_SOURCES, MAX_NEWS_FEEDS, type NewsItem, type NewsResult, type NewsSource } from '$lib/news';
import { validateResearchUrl } from '$lib/server/restaurant-research';

/** A synthetic address on our own zone; the Workers Cache API needs a URL. */
const CACHE_KEY_PREFIX = 'https://bytestreams.info/__cache/news-v2-';
const CACHE_TTL_SECONDS = 30 * 60;
const MAX_FEED_BYTES = 512 * 1024;
/** Some sites put their feed link after hundreds of KB of inline styles. */
const MAX_PAGE_BYTES = 2 * 1024 * 1024;
/** Where a feed usually lives when the site's page does not say, relative to the site address. */
const COMMON_FEED_PATHS = ['feed/', 'rss.xml', 'feed.xml', 'atom.xml', 'index.xml'];
const REQUEST_TIMEOUT_MS = 8_000;
const ITEMS_PER_SOURCE = 5;
/** Most feeds are newest-first but not all, so a few more entries are read than kept. */
const ENTRIES_TO_SCAN = 15;
const REQUEST_HEADERS = {
	accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5',
	'user-agent': 'Mozilla/5.0 (compatible; ByteStreamsNews/1.0; +https://bytestreams.info)'
};
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
type FeedSource = NewsSource & { feedUrl: string };
type EntryField = 'title' | 'link' | 'date' | 'updated';

/** The part of the Workers Cache API this module uses. */
export interface NewsCache {
	match(key: string): Promise<Response | undefined>;
	put(key: string, response: Response): Promise<void>;
}

export interface FeedEntry {
	title: string;
	link: string;
	/** The href of an <a> nested in the title, when the feed has one. */
	anchor: string;
	/** RSS pubDate / dc:date, or Atom published. */
	date: string;
	/** Atom updated, used when there is no published date. */
	updated: string;
}

const ENTRY_FIELDS = new Map<string, EntryField>([
	['title', 'title'],
	['link', 'link'],
	['pubdate', 'date'],
	['published', 'date'],
	['dc:date', 'date'],
	['updated', 'updated']
]);

/**
 * Collects the first `limit` items of an RSS or Atom document as it is written to `parser`.
 * Never call `parser.end()`: it closes whatever is still open, which would pass off an entry
 * the document was cut off in as a complete one.
 */
function entryCollector(limit: number): { entries: FeedEntry[]; parser: Parser } {
	const entries: FeedEntry[] = [];
	let entry: FeedEntry | null = null;
	let depth = 0;
	let field: EntryField | null = null;

	const parser = new Parser(
		{
			onopentag(rawName, attributes) {
				const name = rawName.toLowerCase();
				if (!entry) {
					if (name === 'item' || name === 'entry') {
						entry = { title: '', link: '', anchor: '', date: '', updated: '' };
						depth = 0;
					}
					return;
				}
				depth += 1;
				// Only direct children describe the entry; a nested <source><title> does not.
				if (depth !== 1) {
					// CMS and Fierce Healthcare nest an <a> in <title>, and CMS's own <link> is unusable.
					if (field === 'title' && name === 'a' && attributes.href) entry.anchor = attributes.href;
					return;
				}
				if (name === 'link' && attributes.href) {
					if (!entry.link && (attributes.rel ?? 'alternate') === 'alternate') entry.link = attributes.href;
					return;
				}
				const target = ENTRY_FIELDS.get(name);
				field = target && !entry[target] ? target : null;
			},
			ontext(text) {
				if (entry && field) entry[field] += text;
			},
			onclosetag() {
				if (!entry) return;
				if (depth === 0) {
					entries.push(entry);
					entry = null;
					// Stop early: some feeds carry over a thousand items.
					if (entries.length >= limit) parser.pause();
					return;
				}
				if (depth === 1) field = null;
				depth -= 1;
			}
		},
		{ xmlMode: true }
	);
	return { entries, parser };
}

/** Reads the first `limit` items of an RSS or Atom document. */
export function parseFeedEntries(xml: string, limit: number): FeedEntry[] {
	const { entries, parser } = entryCollector(limit);
	parser.write(xml);
	return entries;
}

/**
 * Feed dates are usually RFC 822 or ISO 8601, which Date.parse reads. CMS ("Mon, 11/23/2026 - 16:33")
 * and Fierce Healthcare ("Nov 25, 2026 10:43am") use their own formats with no time zone; those are
 * read as UTC, so they can sort a few hours early but never land in the future.
 */
export function parseFeedDate(raw: string): string | null {
	const text = raw.trim();

	const slashed = text.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})\s*-\s*(\d{1,2}):(\d{2})/);
	if (slashed) {
		const [, month, day, year, hour, minute] = slashed.map(Number);
		return new Date(Date.UTC(year, month - 1, day, hour, minute)).toISOString();
	}

	const named = text.match(
		/^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2}), (\d{4}) (\d{1,2}):(\d{2})\s*([ap])m$/i
	);
	if (named) {
		const hour = (Number(named[4]) % 12) + (named[6].toLowerCase() === 'p' ? 12 : 0);
		return new Date(
			Date.UTC(Number(named[3]), MONTHS.indexOf(named[1].toLowerCase()), Number(named[2]), hour, Number(named[5]))
		).toISOString();
	}

	const parsed = Date.parse(text);
	return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
}

function toItem(entry: FeedEntry, source: FeedSource): NewsItem | null {
	const title = entry.title.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
	const href = (entry.anchor || entry.link).trim();
	if (!title || !href) return null;
	let url: URL;
	try {
		url = new URL(href, source.url);
	} catch {
		return null;
	}
	// Feeds are outside content: never hand the page a javascript: or data: link.
	if (!['http:', 'https:'].includes(url.protocol)) return null;

	return {
		title,
		url: url.href,
		publishedAt: parseFeedDate(entry.date || entry.updated),
		source: source.name,
		category: source.category
	};
}

function newestFirst(a: NewsItem, b: NewsItem): number {
	return (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '');
}

/** Feeds `parser` the response as it downloads, stopping at `enough()` or after `maxBytes`. */
async function streamInto(response: Response, parser: Parser, maxBytes: number, enough: () => boolean): Promise<void> {
	if (!response.body) return;
	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	let bytesRead = 0;
	while (!enough() && bytesRead < maxBytes) {
		const { done, value } = await reader.read();
		if (done) break;
		bytesRead += value.byteLength;
		parser.write(decoder.decode(value, { stream: true }));
	}
	await reader.cancel().catch(() => undefined);
}

/** Stops downloading once enough entries are in, so a 1 MB feed costs a few KB. */
async function readFeedEntries(response: Response): Promise<FeedEntry[]> {
	const { entries, parser } = entryCollector(ENTRIES_TO_SCAN);
	await streamInto(response, parser, MAX_FEED_BYTES, () => entries.length >= ENTRIES_TO_SCAN);
	return entries;
}

async function fetchSource(source: FeedSource, fetcher: Fetch): Promise<NewsItem[]> {
	const response = await fetcher(source.feedUrl, {
		headers: REQUEST_HEADERS,
		signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
	});
	if (!response.ok) throw new Error(`${source.name}: HTTP ${response.status}`);

	const items = (await readFeedEntries(response))
		.map((entry) => toItem(entry, source))
		.filter((item) => item !== null);
	if (items.length === 0) throw new Error(`${source.name}: no entries`);
	return items.sort(newestFirst).slice(0, ITEMS_PER_SOURCE);
}

/** True when the address serves an RSS or Atom feed with at least one usable entry. */
export async function feedHasEntries(source: FeedSource, fetcher: Fetch = fetch): Promise<boolean> {
	return fetchSource(source, fetcher).then(
		() => true,
		() => false
	);
}

/** The feed a site advertises in its page head, or null when it has none or cannot be read. */
export async function discoverFeedUrl(siteUrl: string, fetcher: Fetch = fetch): Promise<string | null> {
	try {
		const response = await fetcher(siteUrl, {
			headers: { ...REQUEST_HEADERS, accept: 'text/html,application/xhtml+xml' },
			signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
		});
		if (!response.ok) return null;

		let href = '';
		const parser = new Parser({
			onopentag(name, attributes) {
				if (href || name !== 'link' || !attributes.href) return;
				const isFeed = /application\/(rss|atom)\+xml/i.test(attributes.type ?? '');
				if (isFeed && /\balternate\b/i.test(attributes.rel ?? '')) href = attributes.href;
			}
		});
		await streamInto(response, parser, MAX_PAGE_BYTES, () => href !== '');
		return href ? new URL(href, response.url || siteUrl).href : null;
	} catch {
		return null;
	}
}

function isPublicUrl(url: string): boolean {
	try {
		validateResearchUrl(url);
		return true;
	} catch {
		return false;
	}
}

/**
 * A working feed for a site whose feed address is not known: the one its page advertises, else the
 * first of the usual addresses that serves one. Null when none does.
 */
export async function findFeedUrl(site: Omit<NewsSource, 'feedUrl'>, fetcher: Fetch = fetch): Promise<string | null> {
	const base = site.url.endsWith('/') ? site.url : `${site.url}/`;
	const advertised = await discoverFeedUrl(site.url, fetcher);
	const candidates = [
		// A page can advertise any address, so a private one is never followed.
		...(advertised && isPublicUrl(advertised) ? [advertised] : []),
		...COMMON_FEED_PATHS.map((path) => new URL(path, base).href)
	];
	const works = await Promise.all(candidates.map((feedUrl) => feedHasEntries({ ...site, feedUrl }, fetcher)));
	return candidates[works.indexOf(true)] ?? null;
}

/** The cache address changes whenever the feed list does, so an edit shows up at once. */
function cacheKey(feeds: FeedSource[]): string {
	const text = feeds.map((feed) => `${feed.name}|${feed.feedUrl}|${feed.category}`).join('\n');
	let hash = 0x811c9dc5;
	for (let index = 0; index < text.length; index += 1) {
		hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193);
	}
	return `${CACHE_KEY_PREFIX}${(hash >>> 0).toString(16)}`;
}

/**
 * The latest headlines from every source that has a feed, newest first. Never rejects: a source
 * that fails is named in `failed`. With a cache, the merged result is reused for 30 minutes.
 */
export async function loadNews(
	options: { cache?: NewsCache; fetcher?: Fetch; sources?: NewsSource[] } = {}
): Promise<NewsResult> {
	const { cache, fetcher = fetch, sources = DEFAULT_NEWS_SOURCES } = options;
	const feeds = sources.filter((source): source is FeedSource => Boolean(source.feedUrl)).slice(0, MAX_NEWS_FEEDS);
	const key = cacheKey(feeds);

	const cached = await cache?.match(key).catch(() => undefined);
	if (cached) return (await cached.json()) as NewsResult;

	const settled = await Promise.allSettled(feeds.map((feed) => fetchSource(feed, fetcher)));
	const seen = new Set<string>();
	const items: NewsItem[] = [];
	const failed: string[] = [];
	settled.forEach((outcome, index) => {
		if (outcome.status === 'rejected') {
			failed.push(feeds[index].name);
			return;
		}
		for (const item of outcome.value) {
			if (seen.has(item.url)) continue;
			seen.add(item.url);
			items.push(item);
		}
	});

	const result: NewsResult = { generatedAt: new Date().toISOString(), items: items.sort(newestFirst), failed };
	if (cache && items.length > 0) {
		const response = new Response(JSON.stringify(result), {
			headers: { 'content-type': 'application/json', 'cache-control': `max-age=${CACHE_TTL_SECONDS}` }
		});
		await cache.put(key, response).catch(() => undefined);
	}
	return result;
}
