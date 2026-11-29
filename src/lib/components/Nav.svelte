<script lang="ts">
	import type { User } from '$lib/types';

	let { user }: { user: User } = $props();

	const links = [
		{ href: '/crm', label: 'CRM' },
		{ href: '/calendar', label: 'Calendar' },
		{ href: '/files', label: 'Files' },
		{ href: '/social', label: 'Social' },
		{ href: '/outreach', label: 'Outreach' },
		{ href: '/news', label: 'News' }
	];

	// Narrow screens only: the links sit behind a menu button. Wider screens always show them.
	let menuOpen = $state(false);
</script>

<nav class="nav" aria-label="Primary">
	<div class="nav-brand">
		<a href="/" aria-label="ByteStreams — home">
			<img
				src="/assets/blue-side-slim-logo.png"
				alt="ByteStreams"
				class="nav-logo"
				width="148"
				height="42"
			/>
		</a>
		<span class="nav-divider" aria-hidden="true"></span>
		<a href="/" class="nav-label">Intranet</a>
	</div>

	<button
		type="button"
		class="nav-toggle"
		aria-label={menuOpen ? 'Close menu' : 'Open menu'}
		aria-expanded={menuOpen}
		aria-controls="nav-menu"
		onclick={() => (menuOpen = !menuOpen)}
	>
		<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
			{#if menuOpen}
				<path d="M6 6l12 12M18 6L6 18" />
			{:else}
				<path d="M4 7h16M4 12h16M4 17h16" />
			{/if}
		</svg>
	</button>

	<div class="nav-menu" id="nav-menu" class:nav-menu--open={menuOpen}>
		<nav class="nav-links" aria-label="Section">
			{#each links as link (link.href)}
				<a href={link.href} class="nav-link" onclick={() => (menuOpen = false)}>{link.label}</a>
			{/each}
		</nav>

		<div class="nav-user">
			<span class="nav-user-name">
				{user.displayName}
				<span class="nav-user-email">{user.email}</span>
			</span>
			<a href="/auth/logout" class="btn-outline">Sign Out</a>
		</div>
	</div>
</nav>

<style>
	.nav {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: var(--space-md) var(--space-xl);
		border-bottom: 1px solid var(--border-edge);
		background: var(--bg-carbon);
	}

	.nav-brand {
		display: flex;
		align-items: center;
		gap: var(--space-md);
	}

	.nav-brand a {
		display: flex;
		align-items: center;
	}

	.nav-logo {
		display: block;
	}

	.nav-divider {
		width: 1px;
		height: 24px;
		background: var(--border-edge);
	}

	.nav-label {
		font-size: 0.875rem;
		font-weight: 500;
		color: var(--text-muted);
		letter-spacing: 0.01em;
		text-decoration: none;
	}

	.nav-label:hover {
		color: var(--text-bright);
	}

	.nav-toggle {
		display: none;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 44px;
		border: 1px solid var(--border-edge);
		border-radius: var(--radius-md);
		background: transparent;
		color: var(--text-bright);
		cursor: pointer;
	}

	/* On wide screens the wrapper disappears, so the links and user sit in the bar itself. */
	.nav-menu {
		display: contents;
	}

	.nav-user {
		display: flex;
		align-items: center;
		gap: var(--space-md);
	}

	.nav-links {
		display: flex;
		align-items: center;
		gap: var(--space-lg);
	}

	.nav-link {
		font-size: 0.875rem;
		font-weight: 500;
		color: var(--text-muted);
		text-decoration: none;
	}

	.nav-link:hover {
		color: var(--text-bright);
	}

	.nav-user-name {
		display: flex;
		align-items: center;
		gap: var(--space-sm);
		font-size: 0.875rem;
		color: var(--text-muted);
	}

	.nav-user-email::before {
		content: '·';
		margin-right: var(--space-xs);
	}

	/* Between phone and desktop there is room for the links but not the email. */
	@media (max-width: 1023px) {
		.nav-user-email {
			display: none;
		}
	}

	/* The full row of links needs about 830px. */
	@media (max-width: 899px) {
		.nav {
			flex-wrap: wrap;
			padding: var(--space-sm) var(--space-md);
		}

		.nav-toggle {
			display: inline-flex;
		}

		.nav-menu {
			display: none;
			flex-basis: 100%;
			flex-direction: column;
			margin-top: var(--space-sm);
		}

		.nav-menu--open {
			display: flex;
		}

		.nav-links {
			flex-direction: column;
			align-items: stretch;
			gap: 0;
		}

		.nav-link {
			padding: 14px var(--space-xs);
			border-top: 1px solid var(--border-edge);
			font-size: 1rem;
			color: var(--text-bright);
		}

		.nav-user {
			justify-content: space-between;
			padding: var(--space-md) var(--space-xs) var(--space-sm);
			border-top: 1px solid var(--border-edge);
		}

		.nav-user-name {
			flex-direction: column;
			align-items: flex-start;
			gap: 0;
			min-width: 0;
			color: var(--text-bright);
		}

		.nav-user-email {
			display: block;
			overflow: hidden;
			max-width: 100%;
			color: var(--text-muted);
			font-size: 0.8125rem;
			text-overflow: ellipsis;
		}

		.nav-user-email::before {
			content: none;
		}

		.nav-user .btn-outline {
			flex-shrink: 0;
			padding: 10px 16px;
		}
	}
</style>
