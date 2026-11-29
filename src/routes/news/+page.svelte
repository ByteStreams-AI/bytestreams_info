<script lang="ts">
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '@sveltejs/kit';
	import Nav from '$lib/components/Nav.svelte';
	import { NEWS_CATEGORIES, type NewsCategory, type NewsSource } from '$lib/news';

	let { data, form } = $props();

	let category = $state<NewsCategory | 'all'>('all');

	// Editing the source list
	let editing = $state(false);
	let editingId = $state<string | null>(null);
	let removingId = $state<string | null>(null);
	let saving = $state(false);

	// Saving checks the feed, which can take a few seconds, so the button says so.
	const submit: SubmitFunction = () => {
		saving = true;
		return async ({ result, update }) => {
			await update();
			saving = false;
			if (result.type === 'success') {
				editingId = null;
				removingId = null;
			}
		};
	};

	function toggleEditing() {
		editing = !editing;
		editingId = null;
		removingId = null;
	}

	const filters = [{ id: 'all' as const, label: 'All' }, ...NEWS_CATEGORIES];

	function formatWhen(iso: string): string {
		const hours = Math.round((Date.now() - Date.parse(iso)) / 3_600_000);
		if (hours < 1) return 'just now';
		if (hours < 24) return `${hours}h ago`;
		if (hours < 24 * 7) return `${Math.round(hours / 24)}d ago`;
		return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
	}

	function formatUpdated(iso: string): string {
		return new Date(iso).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' });
	}
</script>

<svelte:head>
	<title>Industry News — ByteStreams Intranet</title>
</svelte:head>

{#snippet sourceForm(source: NewsSource | null)}
	<form method="POST" action="?/save" class="source-form" use:enhance={submit}>
		{#if source}
			<input type="hidden" name="id" value={source.id} />
		{/if}
		<label>
			<span>Name</span>
			<input name="name" required maxlength="80" value={source?.name ?? ''} />
		</label>
		<label>
			<span>Topic</span>
			<select name="category">
				{#each NEWS_CATEGORIES as option (option.id)}
					<option value={option.id} selected={option.id === source?.category}>{option.label}</option>
				{/each}
			</select>
		</label>
		<label>
			<span>Site address</span>
			<input name="url" required inputmode="url" placeholder="https://example.com" value={source?.url ?? ''} />
		</label>
		<label>
			<span>Feed address (optional)</span>
			<input name="feedUrl" inputmode="url" placeholder="Leave blank to look for one" value={source?.feedUrl ?? ''} />
		</label>
		<div class="source-form-actions">
			<button type="submit" class="btn-primary" disabled={saving}>
				{saving ? 'Checking…' : source ? 'Save' : 'Add site'}
			</button>
			{#if source}
				<button type="button" class="btn-small" onclick={() => (editingId = null)}>Cancel</button>
			{/if}
		</div>
	</form>
{/snippet}

<Nav user={data.user} />

<main class="news">
	<header class="news-header">
		<h1>Industry News</h1>
		<p>The latest from the sites we follow for healthcare, AI, data and voice.</p>
	</header>

	<div class="news-filters" role="group" aria-label="Filter by topic">
		{#each filters as filter (filter.id)}
			<button
				type="button"
				class="news-filter"
				class:news-filter--active={category === filter.id}
				aria-pressed={category === filter.id}
				onclick={() => (category = filter.id)}
			>
				{filter.label}
			</button>
		{/each}
	</div>

	{#await data.news}
		<p class="news-status">Loading headlines…</p>
	{:then news}
		{@const items = news.items.filter((item) => category === 'all' || item.category === category)}
		{#if items.length === 0}
			<p class="news-status">No headlines available right now.</p>
		{:else}
			<ul class="news-list">
				{#each items as item (item.url)}
					<li class="news-item">
						<a href={item.url} target="_blank" rel="noopener noreferrer">{item.title}</a>
						<span class="news-meta">
							<span>{item.source}</span>
							{#if item.publishedAt}
								<time class="news-when" datetime={item.publishedAt}>{formatWhen(item.publishedAt)}</time>
							{/if}
						</span>
					</li>
				{/each}
			</ul>
		{/if}
		<p class="news-footnote">
			Updated {formatUpdated(news.generatedAt)}.
			{#if news.failed.length > 0}
				Could not load: {news.failed.join(', ')}.
			{/if}
		</p>
	{/await}

	<details class="news-sources" class:news-sources--editing={editing}>
		<summary>Sources ({data.sources.length})</summary>

		{#if data.canEdit}
			<div class="news-sources-bar">
				{#if data.editable}
					<button type="button" class="btn-small" onclick={toggleEditing}>
						{editing ? 'Done' : 'Edit sources'}
					</button>
				{:else}
					<p class="news-meta">
						Editing is off: the saved source list could not be read, so the built-in list is shown.
					</p>
				{/if}
			</div>
		{/if}

		{#if form?.message}
			<p class="news-message" class:news-message--error={!form.success} role="status">{form.message}</p>
		{/if}

		{#if editing}
			<h2>Add a site</h2>
			{@render sourceForm(null)}
		{/if}

		{#each NEWS_CATEGORIES as group (group.id)}
			<h2>{group.label}</h2>
			<ul>
				{#each data.sources.filter((source) => source.category === group.id) as source (source.id ?? source.url)}
					<li>
						{#if editing && source.id && editingId === source.id}
							{@render sourceForm(source)}
						{:else}
							<a href={source.url} target="_blank" rel="noopener noreferrer">{source.name}</a>
							{#if !source.feedUrl}
								<span class="news-meta">headlines not shown above</span>
							{/if}
							{#if editing && source.id}
								{#if removingId === source.id}
									<form method="POST" action="?/remove" class="source-remove" use:enhance={submit}>
										<input type="hidden" name="id" value={source.id} />
										<input type="hidden" name="name" value={source.name} />
										<span class="news-meta">Remove?</span>
										<button type="submit" class="btn-small btn-small--danger">Yes, remove</button>
										<button type="button" class="btn-small" onclick={() => (removingId = null)}>Cancel</button>
									</form>
								{:else}
									<span class="source-actions">
										<button
											type="button"
											class="btn-small"
											aria-label="Edit {source.name}"
											onclick={() => {
												editingId = source.id ?? null;
												removingId = null;
											}}
										>
											Edit
										</button>
										<button
											type="button"
											class="btn-small"
											aria-label="Remove {source.name}"
											onclick={() => {
												removingId = source.id ?? null;
												editingId = null;
											}}
										>
											Remove
										</button>
									</span>
								{/if}
							{/if}
						{/if}
					</li>
				{/each}
			</ul>
		{/each}
	</details>
</main>

<style>
	.news {
		max-width: 860px;
		margin: 0 auto;
		padding: var(--space-xl) var(--space-lg) var(--space-3xl);
	}

	.news-header h1 {
		margin: 0 0 var(--space-xs);
		color: var(--text-bright);
	}

	.news-header p {
		margin: 0 0 var(--space-lg);
		color: var(--text-muted);
	}

	.news-filters {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-sm);
		margin-bottom: var(--space-lg);
	}

	.news-filter {
		padding: 6px 14px;
		border: 1px solid var(--border-edge);
		border-radius: var(--radius-full);
		background: transparent;
		color: var(--text-muted);
		font: inherit;
		font-size: 0.875rem;
		cursor: pointer;
		transition: all var(--duration-micro) var(--ease-brand);
	}

	.news-filter:hover {
		color: var(--text-bright);
		border-color: var(--color-flow-blue);
	}

	.news-filter--active {
		background: var(--color-stream-blue);
		border-color: var(--color-stream-blue);
		color: var(--text-bright);
	}

	.news-list {
		list-style: none;
		margin: 0;
		padding: 0;
		border: 1px solid var(--border-edge);
		border-radius: var(--radius-md);
		background: var(--bg-carbon);
	}

	.news-item {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding: var(--space-md) var(--space-lg);
	}

	.news-item + .news-item {
		border-top: 1px solid var(--border-edge);
	}

	.news-item a {
		color: var(--text-bright);
		font-weight: 600;
		text-decoration: none;
	}

	.news-item a:hover {
		color: var(--color-flow-blue);
	}

	.news-meta,
	.news-footnote,
	.news-status {
		color: var(--text-muted);
		font-size: 0.8125rem;
	}

	.news-when::before {
		content: '·';
		margin-right: 6px;
	}

	.news-status {
		padding: var(--space-xl) 0;
		font-size: 1rem;
	}

	.news-footnote {
		margin: var(--space-md) 0 0;
	}

	.news-sources {
		margin-top: var(--space-2xl);
		padding: var(--space-md) var(--space-lg);
		border: 1px solid var(--border-edge);
		border-radius: var(--radius-md);
	}

	.news-sources summary {
		color: var(--text-bright);
		font-weight: 600;
		cursor: pointer;
	}

	.news-sources h2 {
		margin: var(--space-lg) 0 var(--space-sm);
		color: var(--text-muted);
		font-size: 0.8125rem;
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}

	.news-sources ul {
		margin: 0;
		padding: 0;
		list-style: none;
		columns: 2;
		column-gap: var(--space-xl);
	}

	.news-sources li {
		padding: 3px 0;
		break-inside: avoid;
	}

	.news-sources a {
		color: var(--color-flow-blue);
		text-decoration: none;
	}

	.news-sources a:hover {
		text-decoration: underline;
	}

	.news-sources-bar {
		display: flex;
		justify-content: flex-end;
		margin-top: var(--space-md);
	}

	.news-sources-bar p {
		margin: 0;
	}

	.btn-small {
		padding: 3px 10px;
		border: 1px solid var(--border-edge);
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--text-muted);
		font: inherit;
		font-size: 0.75rem;
		cursor: pointer;
	}

	.btn-small:hover {
		color: var(--text-bright);
		border-color: var(--color-flow-blue);
	}

	.btn-small--danger {
		color: var(--color-error);
		border-color: var(--color-error);
	}

	.news-message {
		margin: var(--space-md) 0 0;
		padding: var(--space-sm) var(--space-md);
		border: 1px solid var(--color-success);
		border-radius: var(--radius-sm);
		color: var(--text-bright);
		font-size: 0.875rem;
	}

	.news-message--error {
		border-color: var(--color-error);
	}

	.news-sources--editing ul {
		columns: 1;
	}

	.news-sources--editing li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-sm);
		padding: 6px 0;
	}

	.source-actions,
	.source-remove {
		display: inline-flex;
		align-items: center;
		gap: var(--space-xs);
		margin-left: auto;
	}

	.source-form {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-sm) var(--space-md);
		width: 100%;
		padding: var(--space-md);
		border: 1px solid var(--border-edge);
		border-radius: var(--radius-md);
		background: var(--bg-carbon);
	}

	.source-form label {
		display: flex;
		flex-direction: column;
		gap: 4px;
		color: var(--text-muted);
		font-size: 0.75rem;
	}

	.source-form input,
	.source-form select {
		padding: 6px 8px;
		border: 1px solid var(--border-edge);
		border-radius: var(--radius-sm);
		background: var(--bg-void);
		color: var(--text-bright);
		font: inherit;
		font-size: 0.875rem;
	}

	.source-form .btn-primary {
		padding: 8px 18px;
		font-size: 0.875rem;
	}

	.source-form-actions {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		grid-column: 1 / -1;
	}

	@media (max-width: 767px) {
		.news {
			padding: var(--space-lg) var(--space-md) var(--space-2xl);
		}

		.news-filter {
			min-height: 40px;
		}

		.news-item {
			padding: var(--space-md);
		}

		.news-sources ul {
			columns: 1;
		}

		.news-sources li {
			padding: 8px 0;
		}

		.btn-small {
			min-height: 40px;
			padding: 6px 14px;
			font-size: 0.8125rem;
		}

		.source-form {
			grid-template-columns: 1fr;
		}

		.source-form input,
		.source-form select {
			min-height: 44px;
			font-size: 1rem;
		}

		.source-form .btn-primary {
			flex: 1;
			min-height: 44px;
		}
	}
</style>
