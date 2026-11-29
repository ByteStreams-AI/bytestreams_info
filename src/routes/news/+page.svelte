<script lang="ts">
	import Nav from '$lib/components/Nav.svelte';
	import { NEWS_CATEGORIES, NEWS_LINKS, NEWS_SOURCES, type NewsCategory } from '$lib/news';

	let { data } = $props();

	let category = $state<NewsCategory | 'all'>('all');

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

	<details class="news-sources">
		<summary>Sources ({NEWS_SOURCES.length + NEWS_LINKS.length})</summary>
		{#each NEWS_CATEGORIES as group (group.id)}
			<h2>{group.label}</h2>
			<ul>
				{#each NEWS_SOURCES.filter((source) => source.category === group.id) as source (source.url)}
					<li><a href={source.url} target="_blank" rel="noopener noreferrer">{source.name}</a></li>
				{/each}
				{#each NEWS_LINKS.filter((link) => link.category === group.id) as link (link.url)}
					<li>
						<a href={link.url} target="_blank" rel="noopener noreferrer">{link.name}</a>
						<span class="news-meta">no feed, open the site</span>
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

	@media (max-width: 600px) {
		.news-sources ul {
			columns: 1;
		}
	}
</style>
