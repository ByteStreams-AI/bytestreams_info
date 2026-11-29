import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadNews, parseFeedDate, parseFeedEntries, type NewsCache } from '$lib/server/news';
import { NEWS_CATEGORIES, NEWS_LINKS, NEWS_SOURCES, type NewsResult, type NewsSource } from '$lib/news';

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

const sourceA: NewsSource = { name: 'Source A', url: 'https://a.example/', feedUrl: 'https://a.example/feed', category: 'healthcare' };
const sourceB: NewsSource = { name: 'Source B', url: 'https://b.example/', feedUrl: 'https://b.example/feed', category: 'ai' };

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
		const sources = ['rejects', 'http-error', 'not-a-feed', 'no-body', 'ok'].map((name): NewsSource => ({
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
		const cms: NewsSource = { name: 'CMS Newsroom', url: 'https://www.cms.gov/newsroom', feedUrl: 'https://www.cms.gov/newsroom/rss-feeds', category: 'healthcare' };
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
		expect(key).toBe('https://bytestreams.info/__cache/news-v1');
		expect(response.headers.get('cache-control')).toBe('max-age=1800');
		await expect(response.json()).resolves.toEqual(result);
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

	it('uses the configured sources and the global fetch by default', async () => {
		const globalFetch = vi.fn().mockRejectedValue(new Error('offline'));
		vi.stubGlobal('fetch', globalFetch);

		const result = await loadNews();

		expect(globalFetch).toHaveBeenCalledTimes(NEWS_SOURCES.length);
		expect(result.items).toEqual([]);
		expect(result.failed).toEqual(NEWS_SOURCES.map((source) => source.name));
	});
});

describe('news sources', () => {
	const categories = NEWS_CATEGORIES.map((category) => category.id) as string[];

	it('stays small enough to refresh in one Worker request', () => {
		expect(NEWS_SOURCES.length).toBeLessThanOrEqual(45);
	});

	it('gives every source a unique name, HTTPS addresses and a known category', () => {
		for (const source of NEWS_SOURCES) {
			expect(source.url, source.name).toMatch(/^https:\/\//);
			expect(source.feedUrl, source.name).toMatch(/^https:\/\//);
			expect(categories, source.name).toContain(source.category);
		}
		expect(new Set(NEWS_SOURCES.map((source) => source.name)).size).toBe(NEWS_SOURCES.length);
		expect(new Set(NEWS_SOURCES.map((source) => source.feedUrl)).size).toBe(NEWS_SOURCES.length);
	});

	it('gives every feedless link an HTTPS address and a known category', () => {
		for (const link of NEWS_LINKS) {
			expect(link.url, link.name).toMatch(/^https:\/\//);
			expect(categories, link.name).toContain(link.category);
		}
	});
});
