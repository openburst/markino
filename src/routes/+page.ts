import { redirect } from '@sveltejs/kit';

// Markino opens on the space, keeping what the address says (a fixed day for the demo)
export function load({ url }) {
	redirect(307, `/notes${url.search}`);
}
