import { describe, expect, it, vi } from 'vitest';

const { loadNews } = vi.hoisted(() => ({
	loadNews: vi.fn()
}));

vi.mock('@sveltejs/kit', () => ({
	redirect: vi.fn((status: number, location: string) => {
		throw { status, location, __isRedirect: true };
	})
}));

vi.mock('$lib/server/news', () => ({ loadNews }));

const mockUser = {
	email: 'test@bytestreams.ai',
	sub: 'cf-user-test',
	displayName: 'Test',
	iat: 1700000000,
	exp: 1700086400
};

describe('news server load', () => {
	it('redirects to login when unauthenticated', async () => {
		const { load } = await import('$lib/../routes/news/+page.server');

		await expect(load({ locals: { user: null } } as never)).rejects.toMatchObject({ status: 302, location: '/login' });
		expect(loadNews).not.toHaveBeenCalled();
	});

	it('streams the headlines, reusing the Worker cache', async () => {
		const { load } = await import('$lib/../routes/news/+page.server');
		const news = { generatedAt: '2026-11-28T12:00:00.000Z', items: [], failed: [] };
		const cache = { match: vi.fn(), put: vi.fn() };
		loadNews.mockResolvedValue(news);

		const result = await load({ locals: { user: mockUser }, platform: { caches: { default: cache } } } as never);

		expect(result).toMatchObject({ user: mockUser });
		expect(loadNews).toHaveBeenCalledWith({ cache });
		await expect((result as { news: Promise<unknown> }).news).resolves.toEqual(news);
	});

	it('loads without a cache when there is no platform', async () => {
		const { load } = await import('$lib/../routes/news/+page.server');
		loadNews.mockClear();
		loadNews.mockResolvedValue({ generatedAt: '', items: [], failed: [] });

		await load({ locals: { user: mockUser } } as never);

		expect(loadNews).toHaveBeenCalledWith({ cache: undefined });
	});
});
