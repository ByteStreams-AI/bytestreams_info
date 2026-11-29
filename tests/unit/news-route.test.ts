import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_NEWS_SOURCES, MAX_NEWS_FEEDS, type NewsSource } from '$lib/news';

const mocks = vi.hoisted(() => ({
	loadNews: vi.fn(),
	findFeedUrl: vi.fn(),
	feedHasEntries: vi.fn(),
	fetchNewsSources: vi.fn(),
	insertNewsSource: vi.fn(),
	updateNewsSource: vi.fn(),
	deleteNewsSource: vi.fn()
}));

vi.mock('@sveltejs/kit', () => ({
	redirect: vi.fn((status: number, location: string) => {
		throw { status, location, __isRedirect: true };
	}),
	error: vi.fn((status: number, message: string) => {
		throw { status, message, __isHttpError: true };
	}),
	fail: vi.fn((status: number, data: unknown) => ({ status, data }))
}));

vi.mock('$lib/server/news', () => ({
	loadNews: mocks.loadNews,
	findFeedUrl: mocks.findFeedUrl,
	feedHasEntries: mocks.feedHasEntries
}));

vi.mock('$lib/server/supabase', () => ({
	fetchNewsSources: mocks.fetchNewsSources,
	insertNewsSource: mocks.insertNewsSource,
	updateNewsSource: mocks.updateNewsSource,
	deleteNewsSource: mocks.deleteNewsSource
}));

/** One of the two accounts allowed to edit the list. */
const mockUser = {
	email: 'scotton@bytestreams.ai',
	sub: 'cf-user-test',
	displayName: 'Scotton',
	iat: 1700000000,
	exp: 1700086400
};

const reader = { ...mockUser, email: 'test@bytestreams.ai', displayName: 'Test' };

const saved: NewsSource[] = [
	{ id: 'id-kff', name: 'KFF', url: 'https://www.kff.org/', feedUrl: 'https://www.kff.org/feed/', category: 'healthcare' },
	{ id: 'id-anthropic', name: 'Anthropic News', url: 'https://www.anthropic.com/news', feedUrl: null, category: 'ai' }
];

const validFields = {
	name: 'Healthcare Dive',
	url: 'https://www.healthcaredive.com/',
	feedUrl: 'https://www.healthcaredive.com/feeds/news/',
	category: 'healthcare'
};

async function route() {
	return import('$lib/../routes/news/+page.server');
}

/** Posts form fields to an action as a signed-in user, unless `user` says otherwise. */
async function post(action: 'save' | 'remove', fields: Record<string, string>, user: typeof mockUser | null = mockUser) {
	const form = new FormData();
	for (const [name, value] of Object.entries(fields)) form.set(name, value);
	const request = new Request('https://bytestreams.info/news', { method: 'POST', body: form });
	const { actions } = await route();
	return actions[action]({ request, locals: { user } } as never);
}

beforeEach(() => {
	vi.clearAllMocks();
	mocks.loadNews.mockResolvedValue({ generatedAt: '2026-11-28T12:00:00.000Z', items: [], failed: [] });
	mocks.fetchNewsSources.mockResolvedValue(saved);
	mocks.feedHasEntries.mockResolvedValue(true);
	mocks.findFeedUrl.mockResolvedValue(null);
	mocks.insertNewsSource.mockResolvedValue(undefined);
	mocks.updateNewsSource.mockResolvedValue(undefined);
	mocks.deleteNewsSource.mockResolvedValue(undefined);
});

describe('news server load', () => {
	it('redirects to login when unauthenticated', async () => {
		const { load } = await route();

		await expect(load({ locals: { user: null } } as never)).rejects.toMatchObject({ status: 302, location: '/login' });
		expect(mocks.loadNews).not.toHaveBeenCalled();
	});

	it('streams headlines for the saved sources and allows editing', async () => {
		const { load } = await route();
		const cache = { match: vi.fn(), put: vi.fn() };

		const result = await load({ locals: { user: mockUser }, platform: { caches: { default: cache } } } as never);

		expect(result).toMatchObject({ user: mockUser, sources: saved, canEdit: true, editable: true });
		expect(mocks.loadNews).toHaveBeenCalledWith({ cache, sources: saved });
		await expect((result as { news: Promise<unknown> }).news).resolves.toMatchObject({ items: [] });
	});

	it('falls back to the built-in sources, read-only, when the saved list cannot be read', async () => {
		const { load } = await route();
		mocks.fetchNewsSources.mockRejectedValue(new Error('relation "news_sources" does not exist'));

		const result = await load({ locals: { user: mockUser } } as never);

		expect(result).toMatchObject({ sources: DEFAULT_NEWS_SOURCES, editable: false });
		expect(mocks.loadNews).toHaveBeenCalledWith({ cache: undefined, sources: DEFAULT_NEWS_SOURCES });
	});
});

describe('news editing rights', () => {
	it.each(['scotton@bytestreams.ai', 'admin@bytestreams.ai', ' Admin@ByteStreams.ai '])('lets %s edit', async (email) => {
		const { load } = await route();

		await expect(load({ locals: { user: { ...mockUser, email } } } as never)).resolves.toMatchObject({ canEdit: true });
	});

	it('shows everyone else the list without edit rights', async () => {
		const { load } = await route();

		const result = await load({ locals: { user: reader } } as never);

		expect(result).toMatchObject({ sources: saved, canEdit: false });
	});

	it('refuses a save or removal from anyone else', async () => {
		await expect(post('save', validFields, reader)).rejects.toMatchObject({ status: 403 });
		await expect(post('remove', { id: 'id-kff' }, reader)).rejects.toMatchObject({ status: 403 });

		expect(mocks.fetchNewsSources).not.toHaveBeenCalled();
		expect(mocks.insertNewsSource).not.toHaveBeenCalled();
		expect(mocks.deleteNewsSource).not.toHaveBeenCalled();
	});

	it('gives a signed-out visitor no edit rights', async () => {
		const { canEditNewsSources } = await import('$lib/server/authorization');

		expect(canEditNewsSources(null)).toBe(false);
	});

	it('lets the admin account save', async () => {
		await post('save', validFields, { ...mockUser, email: 'admin@bytestreams.ai' });

		expect(mocks.insertNewsSource).toHaveBeenCalledWith(validFields, 'admin@bytestreams.ai');
	});
});

describe('news save action', () => {
	it('rejects an unauthenticated request', async () => {
		await expect(post('save', validFields, null)).rejects.toMatchObject({ status: 401 });
		expect(mocks.insertNewsSource).not.toHaveBeenCalled();
	});

	it('adds a site whose feed address works', async () => {
		const result = await post('save', validFields);

		expect(mocks.feedHasEntries).toHaveBeenCalledWith(validFields);
		expect(mocks.insertNewsSource).toHaveBeenCalledWith(validFields, 'scotton@bytestreams.ai');
		expect(mocks.updateNewsSource).not.toHaveBeenCalled();
		expect(mocks.findFeedUrl).not.toHaveBeenCalled();
		expect(result).toEqual({ success: true, message: 'Saved Healthcare Dive. Its headlines are in the list above.' });
	});

	it('assumes https when no scheme is typed', async () => {
		await post('save', { ...validFields, url: ' www.healthcaredive.com ', feedUrl: 'www.healthcaredive.com/feeds/news/' });

		expect(mocks.insertNewsSource).toHaveBeenCalledWith(validFields, 'scotton@bytestreams.ai');
	});

	it.each([
		['a missing name', { name: '   ' }, 'Give the site a name of up to 80 characters.'],
		['a name that is too long', { name: 'x'.repeat(81) }, 'Give the site a name of up to 80 characters.'],
		['a missing site address', { url: '' }, "Enter the site's public web address."],
		['a private site address', { url: 'http://localhost/news' }, "Enter the site's public web address."],
		['a malformed site address', { url: 'https://[not-a-host' }, "Enter the site's public web address."],
		['a non-web feed address', { feedUrl: 'ftp://feeds.example/rss' }, 'Enter a public web address for the feed, or leave it blank.'],
		['an unknown topic', { category: 'sports' }, 'Choose a topic.']
	])('rejects %s', async (_case, override, message) => {
		const result = await post('save', { ...validFields, ...override });

		expect(result).toEqual({ status: 400, data: { message } });
		expect(mocks.fetchNewsSources).not.toHaveBeenCalled();
		expect(mocks.insertNewsSource).not.toHaveBeenCalled();
	});

	it('reports when the source table does not exist yet', async () => {
		mocks.fetchNewsSources.mockRejectedValue(new Error('relation "news_sources" does not exist'));

		const result = await post('save', validFields);

		expect(result).toEqual({ status: 503, data: { message: 'The source list cannot be edited until its database table exists.' } });
		expect(mocks.insertNewsSource).not.toHaveBeenCalled();
	});

	it('rejects a name already in the list, whatever its capitals', async () => {
		const result = await post('save', { ...validFields, name: 'kff' });

		expect(result).toEqual({ status: 400, data: { message: 'kff is already in the list.' } });
		expect(mocks.insertNewsSource).not.toHaveBeenCalled();
	});

	it('rejects a feed address that yields no headlines', async () => {
		mocks.feedHasEntries.mockResolvedValue(false);

		const result = await post('save', validFields);

		expect(result).toEqual({
			status: 400,
			data: { message: 'No headlines could be read from that feed address. Check it, or leave it blank.' }
		});
		expect(mocks.insertNewsSource).not.toHaveBeenCalled();
	});

	it('rejects a feed that another site in the list already uses', async () => {
		const result = await post('save', { ...validFields, feedUrl: 'https://www.kff.org/feed/' });

		expect(result).toEqual({ status: 400, data: { message: 'That feed is already in the list as KFF.' } });
		expect(mocks.insertNewsSource).not.toHaveBeenCalled();
	});

	it('refuses another feed once the list is full, but still takes a link-only site', async () => {
		const full = Array.from({ length: MAX_NEWS_FEEDS }, (_, index): NewsSource => ({
			id: `id-${index}`,
			name: `Feed ${index}`,
			url: `https://f${index}.example/`,
			feedUrl: `https://f${index}.example/feed`,
			category: 'data'
		}));
		mocks.fetchNewsSources.mockResolvedValue(full);

		const withFeed = await post('save', validFields);
		mocks.findFeedUrl.mockResolvedValue('https://www.healthcaredive.com/feeds/news/');
		const foundFeed = await post('save', { ...validFields, feedUrl: '' });
		mocks.findFeedUrl.mockResolvedValue(null);
		const linkOnly = await post('save', { ...validFields, feedUrl: '' });

		expect(withFeed).toEqual({ status: 400, data: { message: `The page reads at most ${MAX_NEWS_FEEDS} feeds. Remove one first.` } });
		expect(foundFeed).toEqual(withFeed);
		expect(mocks.insertNewsSource).toHaveBeenCalledTimes(1);
		expect(linkOnly).toMatchObject({ success: true });
	});

	it("looks for the site's feed when none is typed", async () => {
		mocks.findFeedUrl.mockResolvedValue('https://www.healthcaredive.com/feeds/news/');

		const result = await post('save', { ...validFields, feedUrl: '' });

		expect(mocks.findFeedUrl).toHaveBeenCalledWith({
			name: 'Healthcare Dive',
			url: 'https://www.healthcaredive.com/',
			category: 'healthcare'
		});
		expect(mocks.feedHasEntries).not.toHaveBeenCalled();
		expect(mocks.insertNewsSource).toHaveBeenCalledWith(validFields, 'scotton@bytestreams.ai');
		expect(result).toMatchObject({ success: true, message: expect.stringContaining('Its headlines are in the list above.') });
	});

	it('saves a link only when no feed can be found', async () => {
		const result = await post('save', { ...validFields, feedUrl: '' });

		expect(mocks.feedHasEntries).not.toHaveBeenCalled();
		expect(mocks.insertNewsSource).toHaveBeenCalledWith({ ...validFields, feedUrl: null }, 'scotton@bytestreams.ai');
		expect(result).toEqual({
			success: true,
			message: 'Saved Healthcare Dive as a link only: no working feed was found for it.'
		});
	});

	it('updates an existing site, which may keep its own name and feed', async () => {
		const result = await post('save', {
			id: 'id-kff',
			name: 'KFF',
			url: 'https://www.kff.org/',
			feedUrl: 'https://www.kff.org/feed/',
			category: 'data'
		});

		expect(mocks.updateNewsSource).toHaveBeenCalledWith('id-kff', {
			name: 'KFF',
			url: 'https://www.kff.org/',
			feedUrl: 'https://www.kff.org/feed/',
			category: 'data'
		});
		expect(mocks.insertNewsSource).not.toHaveBeenCalled();
		expect(result).toMatchObject({ success: true });
	});

	it('reports a failed write', async () => {
		mocks.insertNewsSource.mockRejectedValue(new Error('connection reset'));

		const result = await post('save', validFields);

		expect(result).toEqual({ status: 500, data: { message: 'Could not save Healthcare Dive. Try again.' } });
	});
});

describe('news remove action', () => {
	it('rejects an unauthenticated request', async () => {
		await expect(post('remove', { id: 'id-kff' }, null)).rejects.toMatchObject({ status: 401 });
		expect(mocks.deleteNewsSource).not.toHaveBeenCalled();
	});

	it('removes the chosen site', async () => {
		const result = await post('remove', { id: 'id-kff', name: 'KFF' });

		expect(mocks.deleteNewsSource).toHaveBeenCalledWith('id-kff');
		expect(result).toEqual({ success: true, message: 'Removed KFF.' });
	});

	it('still confirms when no name was posted', async () => {
		await expect(post('remove', { id: 'id-kff' })).resolves.toEqual({ success: true, message: 'Removed the site.' });
	});

	it('rejects a request that names no site', async () => {
		const result = await post('remove', {});

		expect(result).toEqual({ status: 400, data: { message: 'Choose a site to remove.' } });
		expect(mocks.deleteNewsSource).not.toHaveBeenCalled();
	});

	it('reports a failed removal', async () => {
		mocks.deleteNewsSource.mockRejectedValue(new Error('connection reset'));

		const result = await post('remove', { id: 'id-kff' });

		expect(result).toEqual({ status: 500, data: { message: 'Could not remove that site. Try again.' } });
	});
});
