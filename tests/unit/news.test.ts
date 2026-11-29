import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { discoverFeedUrl, feedHasEntries, findFeedUrl, loadNews, parseFeedDate, parseFeedEntries, type NewsCache } from '$lib/server/news';
import { DEFAULT_NEWS_SOURCES, MAX_NEWS_FEEDS, NEWS_CATEGORIES, isNewsCategory, type NewsResult, type NewsSource } from '$lib/news';

const RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/">
<channel>
	<title>Channel title</title>
	<link>https://example.com/</link>
	<item>
		<title><![CDATA[First & foremost]]></title>
		<link>https://example.com/first</link>
		<pubDate>Wed, 25 Nov 2026 15:22:00 +0000</pubDate>
		<dc:date>2020-01-01T00:00:00Z</dc:date>
	</item>
	<item>
		<title>Second &#8217;post&#8217;</title>
		<link>https://example.com/second</link>
		<dc:date>2026-11-24T10:00:00Z</dc:date>
		<source><title>Nested title</title></source>
	</item>
	<item>
		<title>Third</title>
		<link>https://example.com/third</link>
	</item>
</channel>
</rss>`;

const ATOM = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
	<title>Feed title</title>
	<link href="https://example.org/"/>
	<entry>
		<title>Atom one</title>
		<link rel="self" href="https://example.org/self"/>
		<link rel="alternate" href="https://example.org/one"/>
		<updated>2026-11-28T17:45:40+00:00</updated>
		<published>2026-11-27T00:00:00+00:00</published>
	</entry>
	<entry>
		<title>Atom two</title>
		<link href="https://example.org/two"/>
		<updated>2026-11-26T00:00:00Z</updated>
	</entry>
</feed>`;

type FeedSource = NewsSource & { feedUrl: string };

const sourceA: FeedSource = { name: 'Source A', url: 'https://a.example/', feedUrl: 'https://a.example/feed', category: 'healthcare' };
const sourceB: FeedSource = { name: 'Source B', url: 'https://b.example/', feedUrl: 'https://b.example/feed', category: 'ai' };

function rss(items: Array<{ title: string; link: string; date?: string }>): string {
	const body = items
		.map((item) => `<item><title>${item.title}</title><link>${item.link}</link>${item.date ? `<pubDate>${item.date}</pubDate>` : ''}</item>`)
		.join('');
	return `<rss><channel><title>Channel</title>${body}</channel></rss>`;
}

/** A fetcher that answers each feed URL with the given body, or rejects when there is none. */
function fetcherFor(feeds: Record<string, string | Response>) {
	return vi.fn(async (input: RequestInfo | URL) => {
		const feed = feeds[String(input)];
		if (feed === undefined) throw new Error('network down');
		return typeof feed === 'string' ? new Response(feed) : feed;
	});
}

function day(n: number): string {
	return `2026-11-${String(n).padStart(2, '0')}T12:00:00Z`;
}

describe('parseFeedEntries', () => {
	it('reads RSS items and ignores channel-level and nested titles', () => {
		expect(parseFeedEntries(RSS, 10)).toEqual([
			{ title: 'First & foremost', link: 'https://example.com/first', anchor: '', date: 'Wed, 25 Nov 2026 15:22:00 +0000', updated: '' },
			{ title: 'Second ’post’', link: 'https://example.com/second', anchor: '', date: '2026-11-24T10:00:00Z', updated: '' },
			{ title: 'Third', link: 'https://example.com/third', anchor: '', date: '', updated: '' }
		]);
	});

	it('reads Atom entries, preferring the alternate link and the published date', () => {
		expect(parseFeedEntries(ATOM, 10)).toEqual([
			{ title: 'Atom one', link: 'https://example.org/one', anchor: '', date: '2026-11-27T00:00:00+00:00', updated: '2026-11-28T17:45:40+00:00' },
			{ title: 'Atom two', link: 'https://example.org/two', anchor: '', date: '', updated: '2026-11-26T00:00:00Z' }
		]);
	});

	it('stops at the limit', () => {
		expect(parseFeedEntries(RSS, 2).map((entry) => entry.title)).toEqual(['First & foremost', 'Second ’post’']);
	});

	it('captures the href of an anchor nested in the title', () => {
		const xml = '<rss><channel><item><title><a href="/newsroom/fact-sheet" hreflang="en">IDR Gateway <em>Now</em> Available</a></title><link>https://www.cms.gov/%3Ca%20href</link></item></channel></rss>';
		expect(parseFeedEntries(xml, 10)).toEqual([
			{ title: 'IDR Gateway Now Available', link: 'https://www.cms.gov/%3Ca%20href', anchor: '/newsroom/fact-sheet', date: '', updated: '' }
		]);
	});

	it('drops an entry the document is cut off in', () => {
		const xml = '<rss><channel><item><title>Complete</title><link>https://example.com/a</link></item><item><title>Cut off mid';
		expect(parseFeedEntries(xml, 10).map((entry) => entry.title)).toEqual(['Complete']);
	});

	it('returns nothing for a document that is not a feed', () => {
		expect(parseFeedEntries('<html><body><h1>Blocked</h1></body></html>', 10)).toEqual([]);
	});
});

describe('parseFeedDate', () => {
	it('reads RFC 822 and ISO 8601 dates', () => {
		expect(parseFeedDate('Wed, 25 Nov 2026 11:26:00 -0500')).toBe('2026-11-25T16:26:00.000Z');
		expect(parseFeedDate(' 2026-11-28T17:45:40+00:00 ')).toBe('2026-11-28T17:45:40.000Z');
	});

	it("reads the CMS newsroom's format as UTC", () => {
		expect(parseFeedDate('Mon, 11/23/2026 - 16:33')).toBe('2026-11-23T16:33:00.000Z');
	});

	it("reads Fierce Healthcare's format as UTC", () => {
		expect(parseFeedDate('Nov 25, 2026 10:43am')).toBe('2026-11-25T10:43:00.000Z');
		expect(parseFeedDate('Nov 24, 2026 3:31pm')).toBe('2026-11-24T15:31:00.000Z');
		expect(parseFeedDate('December 1, 2026 12:05am')).toBe('2026-12-01T00:05:00.000Z');
		expect(parseFeedDate('Dec 1, 2026 12:05pm')).toBe('2026-12-01T12:05:00.000Z');
	});

	it('returns null when there is no readable date', () => {
		expect(parseFeedDate('')).toBeNull();
		expect(parseFeedDate('not a date')).toBeNull();
	});
});

describe('loadNews', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('merges sources newest first and tags each item with its source', async () => {
		const fetcher = fetcherFor({
			[sourceA.feedUrl]: rss([
				{ title: 'A old', link: 'https://a.example/old', date: day(20) },
				{ title: 'A new', link: 'https://a.example/new', date: day(27) }
			]),
			[sourceB.feedUrl]: rss([
				{ title: 'B mid', link: 'https://b.example/mid', date: day(25) },
				{ title: 'B undated', link: 'https://b.example/undated' }
			])
		});

		const result = await loadNews({ fetcher, sources: [sourceA, sourceB] });

		expect(result.failed).toEqual([]);
		expect(Number.isNaN(Date.parse(result.generatedAt))).toBe(false);
		expect(result.items).toEqual([
			{ title: 'A new', url: 'https://a.example/new', publishedAt: '2026-11-27T12:00:00.000Z', source: 'Source A', category: 'healthcare' },
			{ title: 'B mid', url: 'https://b.example/mid', publishedAt: '2026-11-25T12:00:00.000Z', source: 'Source B', category: 'ai' },
			{ title: 'A old', url: 'https://a.example/old', publishedAt: '2026-11-20T12:00:00.000Z', source: 'Source A', category: 'healthcare' },
			{ title: 'B undated', url: 'https://b.example/undated', publishedAt: null, source: 'Source B', category: 'ai' }
		]);
		expect(fetcher).toHaveBeenCalledWith(sourceA.feedUrl, expect.objectContaining({
			headers: expect.objectContaining({ 'user-agent': expect.stringContaining('ByteStreamsNews') }),
			signal: expect.anything()
		}));
	});

	it('keeps the five newest items from each source, whatever order the feed lists them in', async () => {
		const days = [10, 16, 12, 15, 11, 14, 13];
		const fetcher = fetcherFor({
			[sourceA.feedUrl]: rss(days.map((n) => ({ title: `Day ${n}`, link: `https://a.example/${n}`, date: day(n) })))
		});

		const result = await loadNews({ fetcher, sources: [sourceA] });

		expect(result.items.map((item) => item.title)).toEqual(['Day 16', 'Day 15', 'Day 14', 'Day 13', 'Day 12']);
	});

	it('names every source that could not be loaded and carries on with the rest', async () => {
		const sources = ['rejects', 'http-error', 'not-a-feed', 'no-body', 'ok'].map((name): FeedSource => ({
			name,
			url: `https://${name}.example/`,
			feedUrl: `https://${name}.example/feed`,
			category: 'data'
		}));
		const fetcher = fetcherFor({
			'https://http-error.example/feed': new Response('nope', { status: 503 }),
			'https://not-a-feed.example/feed': '<html><body>Access denied</body></html>',
			'https://no-body.example/feed': new Response(null),
			'https://ok.example/feed': rss([{ title: 'Fine', link: 'https://ok.example/fine', date: day(1) }])
		});

		const result = await loadNews({ fetcher, sources });

		expect(result.failed).toEqual(['rejects', 'http-error', 'not-a-feed', 'no-body']);
		expect(result.items.map((item) => item.title)).toEqual(['Fine']);
	});

	it('drops entries without a usable title or web link', async () => {
		const fetcher = fetcherFor({
			[sourceA.feedUrl]: rss([
				{ title: 'Script link', link: 'javascript:alert(1)' },
				{ title: 'Broken link', link: 'https://[not-a-host' },
				{ title: 'No link', link: '' },
				{ title: '   ', link: 'https://a.example/untitled' },
				{ title: 'Markup &lt;em&gt;stripped&lt;/em&gt;  here', link: '/relative/path', date: day(2) }
			])
		});

		const result = await loadNews({ fetcher, sources: [sourceA] });

		expect(result.items).toEqual([
			{ title: 'Markup stripped here', url: 'https://a.example/relative/path', publishedAt: '2026-11-02T12:00:00.000Z', source: 'Source A', category: 'healthcare' }
		]);
	});

	it('links to the anchor inside the title when the feed nests one', async () => {
		const cms: FeedSource = { name: 'CMS Newsroom', url: 'https://www.cms.gov/newsroom', feedUrl: 'https://www.cms.gov/newsroom/rss-feeds', category: 'healthcare' };
		const fetcher = fetcherFor({
			[cms.feedUrl]: '<rss><channel><item><title><a href="/newsroom/fact-sheets/idr-gateway" hreflang="en">IDR Gateway Now Available</a></title><link>https://www.cms.gov/%3Ca%20href%3D%22/newsroom</link><pubDate>Fri, 11/20/2026 - 10:51</pubDate></item></channel></rss>'
		});

		const result = await loadNews({ fetcher, sources: [cms] });

		expect(result.items).toEqual([
			{ title: 'IDR Gateway Now Available', url: 'https://www.cms.gov/newsroom/fact-sheets/idr-gateway', publishedAt: '2026-11-20T10:51:00.000Z', source: 'CMS Newsroom', category: 'healthcare' }
		]);
	});

	it('lists a story once when two sources carry the same link', async () => {
		const shared = { title: 'Shared story', link: 'https://news.example/shared', date: day(5) };
		const fetcher = fetcherFor({ [sourceA.feedUrl]: rss([shared]), [sourceB.feedUrl]: rss([shared]) });

		const result = await loadNews({ fetcher, sources: [sourceA, sourceB] });

		expect(result.items).toHaveLength(1);
		expect(result.items[0].source).toBe('Source A');
	});

	it('stops downloading once it has enough entries', async () => {
		const first = new TextEncoder().encode(
			`<rss><channel>${Array.from({ length: 20 }, (_, i) => `<item><title>Item ${i}</title><link>https://a.example/${i}</link></item>`).join('')}`
		);
		let pulls = 0;
		const cancel = vi.fn();
		const body = new ReadableStream<Uint8Array>(
			{
				pull(controller) {
					pulls += 1;
					controller.enqueue(first);
				},
				cancel
			},
			{ highWaterMark: 0 }
		);

		const result = await loadNews({ fetcher: fetcherFor({ [sourceA.feedUrl]: new Response(body) }), sources: [sourceA] });

		expect(result.items).toHaveLength(5);
		expect(pulls).toBe(1);
		expect(cancel).toHaveBeenCalled();
	});

	it('stops downloading a feed that never yields enough entries', async () => {
		const chunk = new TextEncoder().encode(`<!-- ${'x'.repeat(128 * 1024)} -->`);
		let pulls = 0;
		const body = new ReadableStream<Uint8Array>(
			{
				pull(controller) {
					pulls += 1;
					controller.enqueue(chunk);
				}
			},
			{ highWaterMark: 0 }
		);

		const result = await loadNews({ fetcher: fetcherFor({ [sourceA.feedUrl]: new Response(body) }), sources: [sourceA] });

		expect(result.failed).toEqual(['Source A']);
		expect(pulls).toBeLessThanOrEqual(5);
	});

	it('leaves out sites that have no feed', async () => {
		const linkOnly: NewsSource = { name: 'Link only', url: 'https://link.example/', feedUrl: null, category: 'ai' };
		const fetcher = fetcherFor({ [sourceA.feedUrl]: rss([{ title: 'Fresh', link: 'https://a.example/fresh', date: day(3) }]) });

		const result = await loadNews({ fetcher, sources: [linkOnly, sourceA] });

		expect(fetcher).toHaveBeenCalledTimes(1);
		expect(result.failed).toEqual([]);
		expect(result.items.map((item) => item.source)).toEqual(['Source A']);
	});

	it('reads no more feeds than one Worker request allows', async () => {
		const many = Array.from({ length: MAX_NEWS_FEEDS + 5 }, (_, index): FeedSource => ({
			name: `Feed ${index}`,
			url: `https://f${index}.example/`,
			feedUrl: `https://f${index}.example/feed`,
			category: 'data'
		}));
		const fetcher = fetcherFor({});

		const result = await loadNews({ fetcher, sources: many });

		expect(fetcher).toHaveBeenCalledTimes(MAX_NEWS_FEEDS);
		expect(result.failed).toHaveLength(MAX_NEWS_FEEDS);
	});

	it('returns the cached result without fetching', async () => {
		const cachedResult: NewsResult = { generatedAt: '2026-11-28T12:00:00.000Z', items: [], failed: ['Source B'] };
		const cache: NewsCache = {
			match: vi.fn().mockResolvedValue(new Response(JSON.stringify(cachedResult))),
			put: vi.fn()
		};
		const fetcher = fetcherFor({});

		await expect(loadNews({ cache, fetcher, sources: [sourceA] })).resolves.toEqual(cachedResult);
		expect(fetcher).not.toHaveBeenCalled();
		expect(cache.put).not.toHaveBeenCalled();
	});

	it('caches a fresh result for thirty minutes', async () => {
		const cache: NewsCache = { match: vi.fn().mockResolvedValue(undefined), put: vi.fn().mockResolvedValue(undefined) };
		const fetcher = fetcherFor({ [sourceA.feedUrl]: rss([{ title: 'Fresh', link: 'https://a.example/fresh', date: day(3) }]) });

		const result = await loadNews({ cache, fetcher, sources: [sourceA] });

		expect(cache.put).toHaveBeenCalledTimes(1);
		const [key, response] = vi.mocked(cache.put).mock.calls[0];
		expect(key).toMatch(/^https:\/\/bytestreams\.info\/__cache\/news-v2-[0-9a-f]+$/);
		expect(cache.match).toHaveBeenCalledWith(key);
		expect(response.headers.get('cache-control')).toBe('max-age=1800');
		await expect(response.json()).resolves.toEqual(result);
	});

	it('caches under a different address once the feed list changes', async () => {
		const keyFor = async (sources: NewsSource[]) => {
			const cache: NewsCache = { match: vi.fn().mockResolvedValue(undefined), put: vi.fn() };
			await loadNews({ cache, fetcher: fetcherFor({}), sources });
			return vi.mocked(cache.match).mock.calls[0][0];
		};
		const linkOnly: NewsSource = { name: 'Link only', url: 'https://link.example/', feedUrl: null, category: 'ai' };

		const original = await keyFor([sourceA, sourceB]);

		expect(await keyFor([sourceA, sourceB, linkOnly])).toBe(original);
		expect(await keyFor([sourceA])).not.toBe(original);
		expect(await keyFor([sourceA, { ...sourceB, category: 'data' }])).not.toBe(original);
	});

	it('does not cache a refresh that loaded nothing', async () => {
		const cache: NewsCache = { match: vi.fn().mockResolvedValue(undefined), put: vi.fn() };

		const result = await loadNews({ cache, fetcher: fetcherFor({}), sources: [sourceA] });

		expect(result.items).toEqual([]);
		expect(cache.put).not.toHaveBeenCalled();
	});

	it('still returns headlines when the cache fails', async () => {
		const cache: NewsCache = {
			match: vi.fn().mockRejectedValue(new Error('cache read failed')),
			put: vi.fn().mockRejectedValue(new Error('cache write failed'))
		};
		const fetcher = fetcherFor({ [sourceA.feedUrl]: rss([{ title: 'Fresh', link: 'https://a.example/fresh', date: day(3) }]) });

		const result = await loadNews({ cache, fetcher, sources: [sourceA] });

		expect(result.items.map((item) => item.title)).toEqual(['Fresh']);
	});

	it('uses the built-in sources and the global fetch by default', async () => {
		const globalFetch = vi.fn().mockRejectedValue(new Error('offline'));
		vi.stubGlobal('fetch', globalFetch);
		const feeds = DEFAULT_NEWS_SOURCES.filter((source) => source.feedUrl);

		const result = await loadNews();

		expect(globalFetch).toHaveBeenCalledTimes(feeds.length);
		expect(result.items).toEqual([]);
		expect(result.failed).toEqual(feeds.map((source) => source.name));
	});
});

describe('feedHasEntries', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('is true for a feed with a usable entry', async () => {
		const fetcher = fetcherFor({ [sourceA.feedUrl]: rss([{ title: 'Fresh', link: 'https://a.example/fresh' }]) });

		await expect(feedHasEntries(sourceA, fetcher)).resolves.toBe(true);
	});

	it('is false for a page that is not a feed, and for an address that cannot be reached', async () => {
		const fetcher = fetcherFor({ [sourceA.feedUrl]: '<html><body>Not a feed</body></html>' });

		await expect(feedHasEntries(sourceA, fetcher)).resolves.toBe(false);
		await expect(feedHasEntries(sourceB, fetcher)).resolves.toBe(false);
	});

	it('uses the global fetch by default', async () => {
		vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));

		await expect(feedHasEntries(sourceA)).resolves.toBe(false);
	});
});

describe('discoverFeedUrl', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	function page(head: string): string {
		return `<!doctype html><html><head><title>Site</title>${head}</head><body><p>Hello</p></body></html>`;
	}

	it('finds the feed a site advertises and resolves a relative address', async () => {
		const fetcher = fetcherFor({
			'https://site.example/blog': page(
				'<link rel="stylesheet" href="/site.css"><link rel="alternate" type="application/rss+xml" title="RSS" href="/feed.xml"><link rel="alternate" type="application/atom+xml" href="/atom.xml">'
			)
		});

		await expect(discoverFeedUrl('https://site.example/blog', fetcher)).resolves.toBe('https://site.example/feed.xml');
		expect(fetcher).toHaveBeenCalledWith('https://site.example/blog', expect.objectContaining({
			headers: expect.objectContaining({ accept: 'text/html,application/xhtml+xml' })
		}));
	});

	it('finds an Atom feed', async () => {
		const fetcher = fetcherFor({
			'https://site.example/': page('<link type="application/atom+xml" rel="alternate" href="https://feeds.example/site.atom">')
		});

		await expect(discoverFeedUrl('https://site.example/', fetcher)).resolves.toBe('https://feeds.example/site.atom');
	});

	it('ignores links that are not an alternate feed', async () => {
		const fetcher = fetcherFor({
			'https://site.example/': page(
				'<link rel="alternate" hreflang="es" href="/es/"><link rel="alternate" type="application/json" href="/feed.json"><link rel="search" type="application/rss+xml" href="/search.xml"><link rel="alternate" type="application/rss+xml">'
			)
		});

		await expect(discoverFeedUrl('https://site.example/', fetcher)).resolves.toBeNull();
	});

	it('returns null when the site cannot be read', async () => {
		const fetcher = fetcherFor({
			'https://blocked.example/': new Response('Forbidden', { status: 403 }),
			'https://empty.example/': new Response(null),
			'https://odd.example/': page('<link rel="alternate" type="application/rss+xml" href="https://[not-a-host/feed">')
		});

		await expect(discoverFeedUrl('https://blocked.example/', fetcher)).resolves.toBeNull();
		await expect(discoverFeedUrl('https://empty.example/', fetcher)).resolves.toBeNull();
		await expect(discoverFeedUrl('https://odd.example/', fetcher)).resolves.toBeNull();
		await expect(discoverFeedUrl('https://offline.example/', fetcher)).resolves.toBeNull();
	});

	it('finds a feed link that sits behind a megabyte of inline styles', async () => {
		const fetcher = fetcherFor({
			'https://heavy.example/': page(`<style>${'a{}'.repeat(350_000)}</style><link rel="alternate" type="application/rss+xml" href="/blog/feed/">`)
		});

		await expect(discoverFeedUrl('https://heavy.example/', fetcher)).resolves.toBe('https://heavy.example/blog/feed/');
	});

	it('uses the global fetch by default', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(page('<link rel="alternate" type="application/rss+xml" href="/rss">'))));

		await expect(discoverFeedUrl('https://site.example/')).resolves.toBe('https://site.example/rss');
	});
});

describe('findFeedUrl', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	const site = { name: 'Site', url: 'https://site.example/blog', category: 'data' as const };
	const feed = rss([{ title: 'Post', link: 'https://site.example/blog/post' }]);

	function page(head: string): string {
		return `<!doctype html><html><head>${head}</head><body></body></html>`;
	}

	it('prefers the feed the site advertises', async () => {
		const fetcher = fetcherFor({
			'https://site.example/blog': page('<link rel="alternate" type="application/rss+xml" href="/blog/posts.rss">'),
			'https://site.example/blog/posts.rss': feed,
			'https://site.example/blog/feed/': feed
		});

		await expect(findFeedUrl(site, fetcher)).resolves.toBe('https://site.example/blog/posts.rss');
	});

	it('falls back to the usual addresses when the advertised feed does not work', async () => {
		const fetcher = fetcherFor({
			'https://site.example/blog': page('<link rel="alternate" type="application/rss+xml" href="/broken.xml">'),
			'https://site.example/broken.xml': '<html><body>Gone</body></html>',
			'https://site.example/blog/rss.xml': feed,
			'https://site.example/blog/atom.xml': feed
		});

		await expect(findFeedUrl(site, fetcher)).resolves.toBe('https://site.example/blog/rss.xml');
	});

	it('tries the usual addresses when the site page cannot be read', async () => {
		const fetcher = fetcherFor({
			'https://blocked.example/': new Response('Forbidden', { status: 403 }),
			'https://blocked.example/feed/': feed
		});

		await expect(findFeedUrl({ ...site, url: 'https://blocked.example/' }, fetcher)).resolves.toBe('https://blocked.example/feed/');
	});

	it('never follows an advertised feed on a private address', async () => {
		const fetcher = fetcherFor({
			'https://site.example/blog': page('<link rel="alternate" type="application/rss+xml" href="http://localhost:8080/feed">'),
			'http://localhost:8080/feed': feed
		});

		await expect(findFeedUrl(site, fetcher)).resolves.toBeNull();
		expect(fetcher).not.toHaveBeenCalledWith('http://localhost:8080/feed', expect.anything());
	});

	it('returns null when the site has no feed anywhere it looks', async () => {
		const fetcher = fetcherFor({ 'https://site.example/blog': page('<title>No feed here</title>') });

		await expect(findFeedUrl(site, fetcher)).resolves.toBeNull();
		expect(fetcher).toHaveBeenCalledTimes(6);
	});

	it('uses the global fetch by default', async () => {
		vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));

		await expect(findFeedUrl(site)).resolves.toBeNull();
	});
});

describe('built-in news sources', () => {
	it('stays small enough to refresh in one Worker request', () => {
		expect(DEFAULT_NEWS_SOURCES.filter((source) => source.feedUrl).length).toBeLessThanOrEqual(MAX_NEWS_FEEDS);
	});

	it('gives every source a unique name, HTTPS addresses and a known category', () => {
		for (const source of DEFAULT_NEWS_SOURCES) {
			expect(source.url, source.name).toMatch(/^https:\/\//);
			if (source.feedUrl !== null) expect(source.feedUrl, source.name).toMatch(/^https:\/\//);
			expect(isNewsCategory(source.category), source.name).toBe(true);
		}
		const names = DEFAULT_NEWS_SOURCES.map((source) => source.name.toLowerCase());
		const feeds = DEFAULT_NEWS_SOURCES.flatMap((source) => source.feedUrl ?? []);
		expect(new Set(names).size).toBe(names.length);
		expect(new Set(feeds).size).toBe(feeds.length);
	});

	it('is what the migration seeds the news_sources table with', () => {
		const sql = readFileSync('developer/migrations/025_create_news_sources.sql', 'utf8');
		const quote = (value: string | null) => (value === null ? 'NULL' : `'${value.replaceAll("'", "''")}'`);

		for (const source of DEFAULT_NEWS_SOURCES) {
			const row = `(${quote(source.name)}, ${quote(source.url)}, ${quote(source.feedUrl)}, ${quote(source.category)})`;
			expect(sql, source.name).toContain(row);
		}
		expect(sql.match(/^ {4}\('/gm)).toHaveLength(DEFAULT_NEWS_SOURCES.length);
	});

	it('recognises its categories', () => {
		expect(NEWS_CATEGORIES.every((category) => isNewsCategory(category.id))).toBe(true);
		expect(isNewsCategory('sports')).toBe(false);
		expect(isNewsCategory(null)).toBe(false);
	});
});
