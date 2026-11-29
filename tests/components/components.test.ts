import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/svelte';
import Nav from '$lib/components/Nav.svelte';
import ProductCard from '$lib/components/ProductCard.svelte';

const mockUser = {
	email: 'scott@bytestreams.ai',
	sub: 'cf-user-123',
	displayName: 'Scott',
	iat: 1700000000,
	exp: 1700086400
};

describe('Nav', () => {
	it('renders user display name', () => {
		render(Nav, { props: { user: mockUser } });
		expect(screen.getByText(/Scott/)).toBeInTheDocument();
	});

	it('renders user email', () => {
		render(Nav, { props: { user: mockUser } });
		expect(screen.getByText('scott@bytestreams.ai')).toBeInTheDocument();
	});

	it('renders Sign Out link pointing to /auth/logout', () => {
		render(Nav, { props: { user: mockUser } });
		const signOut = screen.getByText('Sign Out');
		expect(signOut).toBeInTheDocument();
		expect(signOut.closest('a')).toHaveAttribute('href', '/auth/logout');
	});

	it('renders the Intranet label', () => {
		render(Nav, { props: { user: mockUser } });
		expect(screen.getByText('Intranet')).toBeInTheDocument();
	});

	it('renders logo image', () => {
		render(Nav, { props: { user: mockUser } });
		const logo = screen.getByAltText('ByteStreams');
		expect(logo).toBeInTheDocument();
		expect(logo).toHaveAttribute('src', '/assets/blue-side-slim-logo.png');
	});

	it('has navigation landmark', () => {
		render(Nav, { props: { user: mockUser } });
		const navs = screen.getAllByRole('navigation');
		expect(navs.length).toBeGreaterThanOrEqual(1);
	});

	it('links to every section', () => {
		render(Nav, { props: { user: mockUser } });
		const section = screen.getByRole('navigation', { name: 'Section' });
		const links = [...section.querySelectorAll('a')].map((link) => [link.textContent, link.getAttribute('href')]);
		expect(links).toEqual([
			['CRM', '/crm'],
			['Calendar', '/calendar'],
			['Files', '/files'],
			['Social', '/social'],
			['Outreach', '/outreach'],
			['News', '/news']
		]);
	});

	it('opens and closes the phone menu from its button', async () => {
		render(Nav, { props: { user: mockUser } });
		const toggle = screen.getByRole('button', { name: 'Open menu' });
		const menu = document.getElementById('nav-menu') as HTMLElement;
		expect(toggle).toHaveAttribute('aria-expanded', 'false');
		expect(toggle).toHaveAttribute('aria-controls', 'nav-menu');
		expect(menu).not.toHaveClass('nav-menu--open');

		await fireEvent.click(toggle);

		expect(screen.getByRole('button', { name: 'Close menu' })).toHaveAttribute('aria-expanded', 'true');
		expect(menu).toHaveClass('nav-menu--open');

		await fireEvent.click(screen.getByRole('button', { name: 'Close menu' }));

		expect(screen.getByRole('button', { name: 'Open menu' })).toHaveAttribute('aria-expanded', 'false');
		expect(menu).not.toHaveClass('nav-menu--open');
	});

	it('closes the phone menu when a section is chosen', async () => {
		render(Nav, { props: { user: mockUser } });
		await fireEvent.click(screen.getByRole('button', { name: 'Open menu' }));
		const link = screen.getByRole('link', { name: 'Calendar' });
		link.addEventListener('click', (event) => event.preventDefault());

		await fireEvent.click(link);

		expect(document.getElementById('nav-menu')).not.toHaveClass('nav-menu--open');
		expect(screen.getByRole('button', { name: 'Open menu' })).toBeInTheDocument();
	});
});

describe('ProductCard', () => {
	it('renders product name and description', () => {
		render(ProductCard, {
			props: {
				product: {
					name: 'DialTone.Menu',
					description: 'Voice AI for restaurants',
					status: 'Active' as const
				}
			}
		});
		expect(screen.getByText('DialTone.Menu')).toBeInTheDocument();
		expect(screen.getByText('Voice AI for restaurants')).toBeInTheDocument();
	});

	it('renders status badge', () => {
		render(ProductCard, {
			props: {
				product: {
					name: 'DialTone.Med',
					description: 'AI phone assistant',
					status: 'In Development' as const
				}
			}
		});
		expect(screen.getByText('In Development')).toBeInTheDocument();
	});

	it('renders link when href is provided', () => {
		render(ProductCard, {
			props: {
				product: {
					name: 'DialTone.Menu',
					description: 'Voice AI',
					status: 'Active' as const,
					href: 'https://dialtone.menu'
				}
			}
		});
		const link = screen.getByRole('link');
		expect(link).toHaveAttribute('href', 'https://dialtone.menu');
	});

	it('renders without link when href is not provided', () => {
		render(ProductCard, {
			props: {
				product: {
					name: 'Docs',
					description: 'Internal documentation',
					status: 'Internal' as const
				}
			}
		});
		expect(screen.queryByRole('link')).not.toBeInTheDocument();
	});

	it('renders all status badge variants', () => {
		const statuses = ['Active', 'In Development', 'Internal', 'Coming Soon'] as const;
		for (const status of statuses) {
			const { unmount } = render(ProductCard, {
				props: {
					product: { name: 'Test', description: 'Test', status }
				}
			});
			expect(screen.getByText(status)).toBeInTheDocument();
			unmount();
		}
	});
});
