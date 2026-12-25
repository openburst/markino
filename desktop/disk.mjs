/*
 * The folder of the notes, on the computer: what VaultDisk (src/lib/data/vault) asks for. Every path is checked to stay
 * in the folder, a file is written whole or not at all, and nothing that changed since it was read is written over,
 * moved or deleted.
 */
import { lstat, mkdir, readFile, readdir, rename, rm, rmdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/** What says a folder is one of Markino's: without it, nothing there is touched (a disk that isn't mounted). */
export const MARKER = ['.markino', 'vault.json'];

const NOTE = /\.(?:md|markdown)$/i;
const PICTURE = /^[0-9a-f]{64}\.(?:webp|png|jpe?g|gif)$/;
const MOST_NOTE_BYTES = 20_000_000;
const MOST_DEPTH = 8;

/** @typedef {{ mtime: number, size: number }} Stamp */

/**
 * @param {string} root
 * @param {(file: string) => Promise<void>} trashItem puts a file in the computer's trash
 */
export function vaultDisk(root, trashItem) {
	let writes = 0;

	/** @param {string} path "Recipes/Tiramisù.md": never out of the folder, nor into what is hidden. */
	function at(path) {
		const parts = path.split('/');
		if (parts.some((p) => p === '' || p.startsWith('.') || p.includes('\\') || p.includes('\0'))) throw new Error(`Not a path of the notes: ${path}`);
		return join(root, ...parts);
	}

	/** @param {string} file @returns {Promise<Stamp | null>} */
	async function stamp(file) {
		try {
			const s = await lstat(file);
			return s.isFile() ? { mtime: Math.round(s.mtimeMs), size: s.size } : null;
		} catch (e) {
			if (/** @type {NodeJS.ErrnoException} */ (e).code === 'ENOENT') return null;
			throw e;
		}
	}

	/** @param {Stamp | null} a @param {Stamp | null} b */
	const same = (a, b) => (a === null || b === null ? a === b : a.mtime === b.mtime && a.size === b.size);

	/** @param {string} file */
	const present = async (file) => !!(await lstat(file).catch(() => null));

	/** Written beside, then put in its place. @param {string} file @param {string | Uint8Array} data */
	async function put(file, data) {
		const own = join(root, '.markino');
		await mkdir(own, { recursive: true });
		await mkdir(dirname(file), { recursive: true });
		const beside = join(own, `writing-${process.pid}-${writes++}`);
		await writeFile(beside, data, { flush: true });
		await rename(beside, file);
	}

	const meta = () => join(root, ...MARKER);

	return {
		async list() {
			if (!(await stamp(meta()))) return null;
			/** @type {{ name: string, empty: boolean }[]} */
			const folders = [];
			/** @type {({ path: string } & Stamp)[]} */
			const files = [];
			/** @param {string} dir @param {string} from @param {number} depth */
			async function walk(dir, from, depth) {
				for (const e of await readdir(dir, { withFileTypes: true })) {
					if (e.name.startsWith('.') || e.name === 'node_modules' || e.name.includes('\\')) continue;
					const path = from ? `${from}/${e.name}` : e.name;
					if (e.isDirectory()) {
						if (e.name === 'img') continue;
						if (!from) folders.push({ name: e.name, empty: (await readdir(join(dir, e.name))).length === 0 });
						if (depth < MOST_DEPTH) await walk(join(dir, e.name), path, depth + 1);
					} else if (e.isFile() && NOTE.test(e.name)) {
						const s = await stamp(join(dir, e.name));
						if (s && s.size <= MOST_NOTE_BYTES) files.push({ path, ...s });
					}
				}
			}
			await walk(root, '', 0);
			return { folders, files };
		},

		/** @param {string} path */
		async read(path) {
			try {
				return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await readFile(at(path)));
			} catch {
				return null;
			}
		},

		/** @param {string} path */
		exists: (path) => present(at(path)),

		/** @param {string} path @param {string} text @param {Stamp | null} expect */
		async write(path, text, expect) {
			const file = at(path);
			if (expect === null ? await present(file) : !same(await stamp(file), expect)) return null;
			await put(file, text);
			return stamp(file);
		},

		/** @param {string} from @param {string} to @param {Stamp} expect */
		async move(from, to, expect) {
			const [a, b] = [at(from), at(to)];
			if (!same(await stamp(a), expect)) return false;
			if (a.toLowerCase() !== b.toLowerCase() && (await present(b))) return false;
			await mkdir(dirname(b), { recursive: true });
			await rename(a, b);
			return true;
		},

		/** @param {string} path @param {Stamp} expect */
		async trash(path, expect) {
			const file = at(path);
			if (!same(await stamp(file), expect)) return false;
			// nothing in it: nothing to keep
			if (expect.size < 1000 && (await readFile(file, 'utf8')).trim() === '') await rm(file);
			else await trashItem(file);
			return true;
		},

		/** @param {string} name */
		async makeFolder(name) {
			await mkdir(at(name), { recursive: true });
		},

		/** @param {string} from @param {string} to */
		async renameFolder(from, to) {
			const [a, b] = [at(from), at(to)];
			if (a.toLowerCase() !== b.toLowerCase() && (await present(b))) return false;
			await rename(a, b);
			return true;
		},

		/** @param {string} name */
		async removeFolder(name) {
			const dir = at(name);
			const inside = await readdir(dir).catch(() => null);
			if (!inside || inside.some((n) => n !== 'img')) return false;
			if (inside.length > 0) {
				// pictures that are at the top too (a file's name says what its bytes are) are copies
				const pictures = await readdir(join(dir, 'img'));
				for (const p of pictures) if (!PICTURE.test(p) || !(await stamp(join(root, 'img', p)))) return false;
				for (const p of pictures) await rm(join(dir, 'img', p));
				await rmdir(join(dir, 'img'));
			}
			await rmdir(dir);
			return true;
		},

		/** @param {string} folder @param {string} file */
		async readPicture(folder, file) {
			if (!PICTURE.test(file)) return null;
			for (const dir of [folder ? at(folder) : root, root]) {
				const bytes = await readFile(join(dir, 'img', file)).catch(() => null);
				if (bytes) return new Uint8Array(bytes);
			}
			return null;
		},

		/** @param {string} folder @param {string} file @param {Uint8Array} bytes */
		async writePicture(folder, file, bytes) {
			if (!PICTURE.test(file)) return;
			const to = join(folder ? at(folder) : root, 'img', file);
			if (!(await present(to))) await put(to, bytes);
		},

		/** @returns {Promise<{ space: string, icons: Record<string, string> } | null>} */
		async readMeta() {
			try {
				const read = JSON.parse(await readFile(meta(), 'utf8'));
				return { space: String(read.space ?? ''), icons: read.icons ?? {} };
			} catch {
				return null;
			}
		},

		/** @param {{ space: string, icons: Record<string, string> }} value */
		async writeMeta(value) {
			await put(meta(), JSON.stringify(value, null, '\t') + '\n');
		}
	};
}
