import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/svelte';
import NewsPage from '$lib/../routes/news/+page.svelte';
import type { NewsItem, NewsResult, NewsSource } from '$lib/news';

type Finish = (options: { result: { type: string }; update: () => Promise<void> }) => Promise<void>;

/** Each submitted form parks its completion here, so a test decides when the server "answers". */
const submissions = vi.hoisted(() => [] as Array<{ action: string; fields: Record<string, string>; finish: Finish }>);

// A stand-in for SvelteKit's enhance: it runs the page's submit callback without a server.
vi.mock('$app/forms', () => ({
	enhance: (formElement: HTMLFormElement, submit: (input: unknown) => Finish) => {
		const onSubmit = (event: Event) => {
			event.preventDefault();
			const formData = new FormData(formElement);
			const fields = Object.fromEntries([...formData].map(([name, value]) => [name, String(value)]));
			submissions.push({ action: formElement.getAttribute('action') ?? '', fields, finish: submit({ formElement, formData }) });
		};
		formElement.addEventListener('submit', onSubmit);
		return { destroy: () => formElement.removeEventListener('submit', onSubmit) };
	}
}));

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

const sources: NewsSource[] = [
	{ id: 'id-cms', name: 'CMS Newsroom', url: 'https://www.cms.gov/newsroom', feedUrl: 'https://www.cms.gov/newsroom/rss-feeds', category: 'healthcare' },
	{ id: 'id-anthropic', name: 'Anthropic News', url: 'https://www.anthropic.com/news', feedUrl: null, category: 'ai' },
	{ id: 'id-databricks', name: 'Databricks blog', url: 'https://www.databricks.com/blog', feedUrl: 'https://www.databricks.com/feed', category: 'data' }
];

type Form = { success?: boolean; message: string } | null;

function renderPage(
	options: { news?: Partial<NewsResult>; sources?: NewsSource[]; canEdit?: boolean; editable?: boolean; form?: Form } = {}
) {
	const result: NewsResult = { generatedAt: '2026-11-28T18:00:00.000Z', items, failed: [], ...options.news };
	const data = {
		user: mockUser,
		sources: options.sources ?? sources,
		canEdit: options.canEdit ?? true,
		editable: options.editable ?? true,
		news: Promise.resolve(result)
	};
	return render(NewsPage, { props: { data, form: options.form ?? null } as never });
}

function itemFor(title: string): HTMLElement {
	return screen.getByText(title).closest('li') as HTMLElement;
}

function sourceRow(name: string): HTMLElement {
	return screen.getByRole('link', { name }).closest('li') as HTMLElement;
}

async function startEditing() {
	await fireEvent.click(screen.getByRole('button', { name: 'Edit sources' }));
}

afterEach(() => {
	submissions.length = 0;
});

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
		renderPage({ news: { failed: ['STAT', 'HIStalk'] } });

		expect(await screen.findByText(/Could not load: STAT, HIStalk\./)).toBeInTheDocument();
	});

	it('says when it was updated and reports no failures when every source loaded', async () => {
		renderPage();

		expect(await screen.findByText(/^Updated /)).toBeInTheDocument();
		expect(screen.queryByText(/Could not load/)).not.toBeInTheDocument();
	});

	it('is reachable from the navigation', () => {
		renderPage();

		expect(screen.getByRole('link', { name: 'News' })).toHaveAttribute('href', '/news');
	});
});

describe('News Page sources', () => {
	it('lists every followed site and marks the ones whose headlines are not shown', () => {
		renderPage();

		expect(screen.getByText('Sources (3)')).toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'CMS Newsroom' })).toHaveAttribute('href', 'https://www.cms.gov/newsroom');
		expect(sourceRow('Anthropic News')).toHaveTextContent('headlines not shown above');
		expect(sourceRow('CMS Newsroom')).not.toHaveTextContent('headlines not shown above');
	});

	it('keeps the edit controls out of the way until asked for', () => {
		renderPage();

		expect(screen.getByRole('button', { name: 'Edit sources' })).toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'Add site' })).not.toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'Edit CMS Newsroom' })).not.toBeInTheDocument();
	});

	it('shows no edit controls to someone who may not edit', () => {
		renderPage({ canEdit: false });

		expect(screen.queryByRole('button', { name: 'Edit sources' })).not.toBeInTheDocument();
		expect(screen.queryByText(/Editing is off/)).not.toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'CMS Newsroom' })).toBeInTheDocument();
	});

	it('explains why editing is off when the saved list could not be read', () => {
		renderPage({ editable: false, sources: sources.map((source) => ({ ...source, id: undefined })) });

		expect(screen.queryByRole('button', { name: 'Edit sources' })).not.toBeInTheDocument();
		expect(screen.getByText(/Editing is off/)).toBeInTheDocument();
	});

	it('offers a form to add a site', async () => {
		renderPage();
		await startEditing();

		const addForm = screen.getByRole('button', { name: 'Add site' }).closest('form') as HTMLFormElement;
		expect(addForm).toHaveAttribute('action', '?/save');
		expect(within(addForm).getByLabelText('Name')).toHaveValue('');
		expect(within(addForm).getByLabelText('Site address')).toBeRequired();
		expect(within(addForm).getByLabelText('Feed address (optional)')).not.toBeRequired();
		expect(within(addForm).getByLabelText('Topic')).toHaveValue('healthcare');
		expect(addForm.querySelector('input[name="id"]')).toBeNull();
	});

	it('edits a site in place with its current details filled in', async () => {
		renderPage();
		await startEditing();

		await fireEvent.click(screen.getByRole('button', { name: 'Edit Databricks blog' }));

		const editForm = screen.getByRole('button', { name: 'Save' }).closest('form') as HTMLFormElement;
		expect(within(editForm).getByLabelText('Name')).toHaveValue('Databricks blog');
		expect(within(editForm).getByLabelText('Site address')).toHaveValue('https://www.databricks.com/blog');
		expect(within(editForm).getByLabelText('Feed address (optional)')).toHaveValue('https://www.databricks.com/feed');
		expect(within(editForm).getByLabelText('Topic')).toHaveValue('data');
		expect(editForm.querySelector('input[name="id"]')).toHaveValue('id-databricks');

		await fireEvent.click(within(editForm).getByRole('button', { name: 'Cancel' }));

		expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
		expect(screen.getByRole('link', { name: 'Databricks blog' })).toBeInTheDocument();
	});

	it('leaves the feed address empty for a site that has none', async () => {
		renderPage();
		await startEditing();

		await fireEvent.click(screen.getByRole('button', { name: 'Edit Anthropic News' }));

		const editForm = screen.getByRole('button', { name: 'Save' }).closest('form') as HTMLFormElement;
		expect(within(editForm).getByLabelText('Feed address (optional)')).toHaveValue('');
	});

	it('asks before removing a site', async () => {
		renderPage();
		await startEditing();

		await fireEvent.click(screen.getByRole('button', { name: 'Remove CMS Newsroom' }));

		const row = sourceRow('CMS Newsroom');
		const removeForm = within(row).getByRole('button', { name: 'Yes, remove' }).closest('form') as HTMLFormElement;
		expect(removeForm).toHaveAttribute('action', '?/remove');
		expect(removeForm.querySelector('input[name="id"]')).toHaveValue('id-cms');
		expect(removeForm.querySelector('input[name="name"]')).toHaveValue('CMS Newsroom');

		await fireEvent.click(within(row).getByRole('button', { name: 'Cancel' }));

		expect(screen.queryByRole('button', { name: 'Yes, remove' })).not.toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Remove CMS Newsroom' })).toBeInTheDocument();
	});

	it('opens only one row at a time', async () => {
		renderPage();
		await startEditing();

		await fireEvent.click(screen.getByRole('button', { name: 'Remove CMS Newsroom' }));
		await fireEvent.click(screen.getByRole('button', { name: 'Edit Databricks blog' }));

		expect(screen.queryByRole('button', { name: 'Yes, remove' })).not.toBeInTheDocument();

		await fireEvent.click(screen.getByRole('button', { name: 'Remove CMS Newsroom' }));

		expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
	});

	it('closes every open row when editing is finished', async () => {
		renderPage();
		await startEditing();
		await fireEvent.click(screen.getByRole('button', { name: 'Edit Databricks blog' }));

		await fireEvent.click(screen.getByRole('button', { name: 'Done' }));

		expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
		expect(screen.queryByRole('button', { name: 'Add site' })).not.toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Edit sources' })).toBeInTheDocument();
	});

	it('shows it is checking the feed while a save is in flight, then closes the row', async () => {
		renderPage();
		await startEditing();
		await fireEvent.click(screen.getByRole('button', { name: 'Edit Databricks blog' }));
		const editForm = screen.getByRole('button', { name: 'Save' }).closest('form') as HTMLFormElement;
		await fireEvent.input(within(editForm).getByLabelText('Name'), { target: { value: 'Databricks' } });

		await fireEvent.submit(editForm);

		expect(submissions).toHaveLength(1);
		expect(submissions[0]).toMatchObject({ action: '?/save', fields: { id: 'id-databricks', name: 'Databricks', category: 'data' } });
		await waitFor(() => expect(within(editForm).getByRole('button', { name: 'Checking…' })).toBeDisabled());

		await submissions[0].finish({ result: { type: 'success' }, update: async () => {} });

		await waitFor(() => expect(screen.queryByRole('button', { name: 'Checking…' })).not.toBeInTheDocument());
		expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
		expect(screen.getByRole('button', { name: 'Add site' })).toBeEnabled();
	});

	it('keeps the row open when a save is refused', async () => {
		renderPage();
		await startEditing();
		await fireEvent.click(screen.getByRole('button', { name: 'Edit Databricks blog' }));
		const editForm = screen.getByRole('button', { name: 'Save' }).closest('form') as HTMLFormElement;

		await fireEvent.submit(editForm);
		await submissions[0].finish({ result: { type: 'failure' }, update: async () => {} });

		expect(await screen.findByRole('button', { name: 'Save' })).toBeEnabled();
	});

	it('posts a confirmed removal', async () => {
		renderPage();
		await startEditing();
		await fireEvent.click(screen.getByRole('button', { name: 'Remove CMS Newsroom' }));

		await fireEvent.submit(screen.getByRole('button', { name: 'Yes, remove' }).closest('form') as HTMLFormElement);
		await submissions[0].finish({ result: { type: 'success' }, update: async () => {} });

		expect(submissions[0]).toMatchObject({ action: '?/remove', fields: { id: 'id-cms', name: 'CMS Newsroom' } });
		await waitFor(() => expect(screen.queryByRole('button', { name: 'Yes, remove' })).not.toBeInTheDocument());
	});

	it('reports the outcome of a save or removal', () => {
		const { unmount } = renderPage({ form: { success: true, message: 'Saved Databricks. Its headlines are in the list above.' } });
		const saved = screen.getByRole('status');
		expect(saved).toHaveTextContent('Saved Databricks. Its headlines are in the list above.');
		expect(saved).not.toHaveClass('news-message--error');
		unmount();

		renderPage({ form: { message: 'KFF is already in the list.' } });
		const refused = screen.getByRole('status');
		expect(refused).toHaveTextContent('KFF is already in the list.');
		expect(refused).toHaveClass('news-message--error');
	});
});
