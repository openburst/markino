import { version } from '$app/env';
import { immutable } from '$app/manifest';
import revisions from 'virtual:static-revisions';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

/*
 * The app's service worker (docs/WEB.md §3): the app opens from the cache, offline too; every route is index.html,
 * as the single-page app wants. A new version waits until the user says "Reload" (UpdatePrompt), so the database is
 * never opened by two versions at once.
 */

declare const self: ServiceWorkerGlobalScope;

/** What the app opens from: its code, styles, fonts and WebAssembly, the icons and Mermaid; not the licences' texts. */
const KEPT = /\.(js|css|html|ico|png|svg|woff2|wasm|webmanifest)$/;

precacheAndRoute([
	// a built file's name has its content's hash: one already here is never asked for again
	...immutable.filter((f) => KEPT.test(f.path)).map((f) => ({ url: `/${f.path}`, revision: null })),
	...Object.entries(revisions).filter(([path]) => KEPT.test(path)).map(([path, revision]) => ({ url: `/${path}`, revision })),
	{ url: '/index.html', revision: version }
]);
cleanupOutdatedCaches();

// every page of the app is index.html
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html')));

self.addEventListener('message', (event) => {
	if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});
