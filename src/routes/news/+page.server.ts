import { error, fail, redirect } from '@sveltejs/kit';
import { DEFAULT_NEWS_SOURCES, MAX_NEWS_FEEDS, isNewsCategory, type NewsSource } from '$lib/news';
import type { User } from '$lib/types';
import { canEditNewsSources } from '$lib/server/authorization';
import { feedHasEntries, findFeedUrl, loadNews } from '$lib/server/news';
import { validateResearchUrl } from '$lib/server/restaurant-research';
import { deleteNewsSource, fetchNewsSources, insertNewsSource, updateNewsSource } from '$lib/server/supabase';
import type { Actions, PageServerLoad } from './$types';

const MAX_NAME_LENGTH = 80;

/** The saved list, or the built-in one (read-only) while the news_sources table cannot be read. */
async function currentSources(): Promise<{ sources: NewsSource[]; editable: boolean }> {
	try {
		return { sources: await fetchNewsSources(), editable: true };
	} catch {
		return { sources: DEFAULT_NEWS_SOURCES, editable: false };
	}
}

function requireNewsEditor(locals: App.Locals): User {
	if (!locals.user) throw error(401, 'Unauthorized');
	if (!canEditNewsSources(locals.user)) throw error(403, 'Editing the news sources is restricted.');
	return locals.user;
}

function field(form: FormData, name: string): string {
	const value = form.get(name);
	return typeof value === 'string' ? value.trim() : '';
}

/** A public http(s) address, with https:// assumed when none is typed. Null when it is not one. */
function publicUrl(value: string): string | null {
	if (!value) return null;
	try {
		return validateResearchUrl(value.includes('://') ? value : `https://${value}`).href;
	} catch {
		return null;
	}
}

export const load: PageServerLoad = async ({ locals, platform }) => {
	if (!locals.user) throw redirect(302, '/login');

	const { sources, editable } = await currentSources();
	return {
		user: locals.user,
		sources,
		/** Whether this person may change the list. */
		canEdit: canEditNewsSources(locals.user),
		/** Whether the list is the saved one, which can be changed, rather than the built-in fallback. */
		editable,
		// Not awaited: the page renders at once and the headlines stream in.
		news: loadNews({ cache: platform?.caches?.default, sources })
	};
};

export const actions: Actions = {
	/** Adds a site, or updates the one whose id is posted. */
	save: async ({ request, locals }) => {
		const user = requireNewsEditor(locals);

		const form = await request.formData();
		const id = field(form, 'id');
		const name = field(form, 'name');
		const category = field(form, 'category');
		const url = publicUrl(field(form, 'url'));
		const typedFeed = field(form, 'feedUrl');
		let feedUrl = publicUrl(typedFeed);

		if (!name || name.length > MAX_NAME_LENGTH) {
			return fail(400, { message: `Give the site a name of up to ${MAX_NAME_LENGTH} characters.` });
		}
		if (!url) return fail(400, { message: "Enter the site's public web address." });
		if (typedFeed && !feedUrl) {
			return fail(400, { message: 'Enter a public web address for the feed, or leave it blank.' });
		}
		if (!isNewsCategory(category)) return fail(400, { message: 'Choose a topic.' });

		let others: NewsSource[];
		try {
			others = (await fetchNewsSources()).filter((source) => source.id !== id);
		} catch {
			return fail(503, { message: 'The source list cannot be edited until its database table exists.' });
		}
		if (others.some((source) => source.name.toLowerCase() === name.toLowerCase())) {
			return fail(400, { message: `${name} is already in the list.` });
		}

		if (feedUrl) {
			if (!(await feedHasEntries({ name, url, feedUrl, category }))) {
				return fail(400, { message: 'No headlines could be read from that feed address. Check it, or leave it blank.' });
			}
		} else {
			// Nothing typed: look for the site's feed.
			feedUrl = await findFeedUrl({ name, url, category });
		}

		if (feedUrl) {
			const feeds = others.filter((source) => source.feedUrl);
			const duplicate = feeds.find((source) => source.feedUrl === feedUrl);
			if (duplicate) return fail(400, { message: `That feed is already in the list as ${duplicate.name}.` });
			if (feeds.length >= MAX_NEWS_FEEDS) {
				return fail(400, { message: `The page reads at most ${MAX_NEWS_FEEDS} feeds. Remove one first.` });
			}
		}

		try {
			const source = { name, url, feedUrl, category };
			if (id) await updateNewsSource(id, source);
			else await insertNewsSource(source, user.email);
		} catch {
			return fail(500, { message: `Could not save ${name}. Try again.` });
		}

		return {
			success: true,
			message: feedUrl
				? `Saved ${name}. Its headlines are in the list above.`
				: `Saved ${name} as a link only: no working feed was found for it.`
		};
	},

	remove: async ({ request, locals }) => {
		requireNewsEditor(locals);

		const form = await request.formData();
		const id = field(form, 'id');
		if (!id) return fail(400, { message: 'Choose a site to remove.' });

		try {
			await deleteNewsSource(id);
		} catch {
			return fail(500, { message: 'Could not remove that site. Try again.' });
		}
		return { success: true, message: `Removed ${field(form, 'name') || 'the site'}.` };
	}
};
