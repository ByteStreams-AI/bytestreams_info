import type { User } from '$lib/types';

const CRM_ADMIN_EMAIL = 'scotton@bytestreams.ai';
const PORTAL_ADMIN_EMAIL = 'scotton@bytestreams.ai';
const NEWS_EDITOR_EMAILS = ['admin@bytestreams.ai', 'scotton@bytestreams.ai'];

export function canAccessCrmAdmin(user: User | null): boolean {
	return user?.email.trim().toLowerCase() === CRM_ADMIN_EMAIL;
}

export function canAccessPortalAdmin(user: User | null): boolean {
	return user?.email.trim().toLowerCase() === PORTAL_ADMIN_EMAIL;
}

/** Who may add, change or remove the sites on /news. Everyone signed in can read them. */
export function canEditNewsSources(user: User | null): boolean {
	return NEWS_EDITOR_EMAILS.includes(user?.email.trim().toLowerCase() ?? '');
}
