import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * KaTeX's stylesheet with only its woff2 fonts (every browser the app supports reads them): its woff and ttf copies
 * would be built for nothing. The woff2 ones are cached with the app, so formulas draw offline too.
 */
const katexWoff2Only: Plugin = {
	name: 'katex-woff2-only',
	enforce: 'pre',
	transform(code, id) {
		if (!/[\\/]katex[\\/]dist[\\/]katex(\.min)?\.css($|\?)/.test(id)) return null;
		return { code: code.replace(/,\s*url\([^)]+\.(?:woff|ttf)\)\s*format\(["'](?:woff|truetype)["']\)/g, ''), map: null };
	}
};

/**
 * What is in static/, each file with a hash of what it holds: the service worker (src/service-worker) downloads one
 * again only when it has changed (Mermaid alone is 3.5 MB), and not with every version of the app.
 */
const staticRevisions: Plugin = {
	name: 'static-revisions',
	resolveId: (id) => (id === 'virtual:static-revisions' ? '\0static-revisions' : null),
	load(id) {
		if (id !== '\0static-revisions') return null;
		const files = readdirSync('static', { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && !f.name.startsWith('.'));
		const revisions = files.map((f) => {
			const path = join(f.parentPath, f.name);
			return [path.replaceAll('\\', '/').replace(/^static\//, ''), createHash('sha256').update(readFileSync(path)).digest('hex').slice(0, 16)];
		});
		return `export default ${JSON.stringify(Object.fromEntries(revisions.sort()))}`;
	}
};

export default defineConfig({
	plugins: [
		katexWoff2Only,
		staticRevisions,
		/*
		 * A single-page app (no server rendering): the build is static files, with index.html as the fallback for every
		 * route: any server of files can serve it.
		 *
		 * CSP (docs/WEB.md): only our own scripts, plus 'wasm-unsafe-eval' to compile SQLite's
		 * WebAssembly. Styles need 'unsafe-inline' (CodeMirror and Svelte set style attributes); images may come from the
		 * web (a picture linked in a note), and nothing is sent anywhere. The hash is Mermaid's, which draws the notes' diagrams in a frame that inherits this policy (src/lib/ui/notes/diagrams.ts).
		 */
		sveltekit({
			adapter: adapter({ fallback: 'index.html', precompress: false, strict: true }),
			// registered by the app itself, which asks before a new version takes over (UpdatePrompt.svelte)
			serviceWorker: { register: false },
			csp: {
				mode: 'hash',
				directives: {
					'default-src': ['self'],
					'script-src': ['self', 'wasm-unsafe-eval', 'sha256-WB7X10vZBI0OOpE2OSfXLvIpQtdyJUayf3zCnjU5Drg='],
					'worker-src': ['self'],
					'style-src': ['self', 'unsafe-inline'],
					'img-src': ['self', 'data:', 'blob:', 'https:'],
					'font-src': ['self'],
					'connect-src': ['self'],
					'manifest-src': ['self'],
					'object-src': ['none'],
					'base-uri': ['self'],
					'form-action': ['self']
				}
			}
		})
	],
	resolve: { alias: { $lib: fileURLToPath(new URL('src/lib', import.meta.url)) } },
	worker: { format: 'es' },
	optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
	build: {
		target: 'es2022',
		// a font is always a file of its own: the CSP takes fonts only from the app (font-src 'self'), not data: URLs
		assetsInlineLimit: (file) => (/\.woff2?$/.test(file) ? false : undefined)
	},
	server: {
		// A worktree may link its dependencies to the main checkout. Vite resolves the real paths of WASM and fonts.
		fs: { allow: ['demo', realpathSync('node_modules')] }
	},
	test: {
		include: ['src/**/*.test.ts'],
		environment: 'node'
	}
});
