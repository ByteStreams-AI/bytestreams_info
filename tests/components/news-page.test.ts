import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/svelte';
import NewsPage from '$lib/../routes/news/+page.svelte';
import { NEWS_LINKS, NEWS_SOURCES, type NewsItem, type NewsResult } from '$lib/news';

const mockUser = {
	email: 'scott@bytestreams.ai',
	sub: 'cf-user-123',
	displayName: 'Scott',
	iat: 1700000000,
	exp: 1700086400
};

function hoursAgo(hours: number): string {
	return new Date(Date.now() - hours * 3_600_000).toISOString();
}

const items: NewsItem[] = [
	{ title: 'CMS finalizes the prior authorization rule', url: 'https://example.com/cms', publishedAt: hoursAgo(0.2), source: 'CMS Newsroom', category: 'healthcare' },
	{ title: 'MCP adds a new transport', url: 'https://example.com/mcp', publishedAt: hoursAgo(3), source: 'Model Context Protocol blog', category: 'ai' },
	{ title: 'A lakehouse migration story', url: 'https://example.com/lakehouse', publishedAt: hoursAgo(50), source: 'Databricks blog', category: 'data' },
	{ title: 'An older healthcare story', url: 'https://example.com/older', publishedAt: '2026-01-15T12:00:00.000Z', source: 'KFF', category: 'healthcare' },
	{ title: 'An undated story', url: 'https://example.com/undated', publishedAt: null, source: 'HFMA', category: 'healthcare' }
];

function renderPage(news: Partial<NewsResult> = {}) {
	const result: NewsResult = { generatedAt: '2026-11-28T18:00:00.000Z', items, failed: [], ...news };
	return render(NewsPage, { props: { data: { user: mockUser, news: Promise.resolve(result) } } });
}

function itemFor(title: string): HTMLElement {
	return screen.getByText(title).closest('li') as HTMLElement;
}

describe('News Page', () => {
	it('shows a loading message until the headlines arrive', async () => {
		renderPage();

		expect(screen.getByRole('heading', { level: 1, name: 'Industry News' })).toBeInTheDocument();
		expect(screen.getByText('Loading headlines…')).toBeInTheDocument();
		expect(await screen.findByText('MCP adds a new transport')).toBeInTheDocument();
		expect(screen.queryByText('Loading headlines…')).not.toBeInTheDocument();
	});

	it('links each headline to its article in a new tab', async () => {
		renderPage();

		const link = await screen.findByRole('link', { name: 'CMS finalizes the prior authorization rule' });
		expect(link).toHaveAttribute('href', 'https://example.com/cms');
		expect(link).toHaveAttribute('target', '_blank');
		expect(link).toHaveAttribute('rel', 'noopener noreferrer');
	});

	it('shows the source and age of each headline', async () => {
		renderPage();
		await screen.findByText('MCP adds a new transport');

		expect(itemFor('CMS finalizes the prior authorization rule')).toHaveTextContent('CMS Newsroom just now');
		expect(itemFor('MCP adds a new transport')).toHaveTextContent('Model Context Protocol blog 3h ago');
		expect(itemFor('A lakehouse migration story')).toHaveTextContent('Databricks blog 2d ago');
		expect(itemFor('An older healthcare story')).toHaveTextContent('KFF Jan 15');
		expect(within(itemFor('An undated story')).getByText('HFMA')).toBeInTheDocument();
		expect(itemFor('An undated story').querySelector('time')).toBeNull();
	});

	it('filters the headlines by topic', async () => {
		renderPage();
		await screen.findByText('MCP adds a new transport');
		const all = screen.getByRole('button', { name: 'All' });
		const healthcare = screen.getByRole('button', { name: 'Healthcare' });
		expect(all).toHaveAttribute('aria-pressed', 'true');

		await fireEvent.click(healthcare);

		expect(healthcare).toHaveAttribute('aria-pressed', 'true');
		expect(all).toHaveAttribute('aria-pressed', 'false');
		expect(screen.getByText('CMS finalizes the prior authorization rule')).toBeInTheDocument();
		expect(screen.queryByText('MCP adds a new transport')).not.toBeInTheDocument();

		await fireEvent.click(screen.getByRole('button', { name: 'Voice & Restaurants' }));

		expect(screen.getByText('No headlines available right now.')).toBeInTheDocument();
	});

	it('names the sources that could not be loaded', async () => {
		renderPage({ failed: ['STAT', 'HIStalk'] });

		expect(await screen.findByText(/Could not load: STAT, HIStalk\./)).toBeInTheDocument();
	});

	it('says when it was updated and reports no failures when every source loaded', async () => {
		renderPage();

		expect(await screen.findByText(/^Updated /)).toBeInTheDocument();
		expect(screen.queryByText(/Could not load/)).not.toBeInTheDocument();
	});

	it('lists every followed site, marking the ones without a feed', () => {
		renderPage();

		expect(screen.getByText(`Sources (${NEWS_SOURCES.length + NEWS_LINKS.length})`)).toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'CMS Newsroom' })).toHaveAttribute('href', 'https://www.cms.gov/newsroom');
		const feedless = screen.getByRole('link', { name: 'Anthropic News' }).closest('li') as HTMLElement;
		expect(feedless).toHaveTextContent('no feed, open the site');
	});

	it('is reachable from the navigation', () => {
		renderPage();

		expect(screen.getByRole('link', { name: 'News' })).toHaveAttribute('href', '/news');
	});
});
