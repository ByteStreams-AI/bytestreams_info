import { redirect } from '@sveltejs/kit';
import { loadNews } from '$lib/server/news';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, platform }) => {
	if (!locals.user) throw redirect(302, '/login');

	return {
		user: locals.user,
		// Not awaited: the page renders at once and the headlines stream in.
		news: loadNews({ cache: platform?.caches?.default })
	};
};
