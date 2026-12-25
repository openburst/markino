import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rename, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { memoryDatabase } from '$lib/data/local/testing/memoryDatabase';
import { memoryDb } from '$lib/data/local/testing/memoryDb';
import { LocalStore } from '$lib/data/local/LocalStore';
import { SqliteNoteRepository } from '$lib/data/notes/local/SqliteNoteRepository';
import { SqliteProjectRepository } from '$lib/data/projects/local/SqliteProjectRepository';
import { SqliteSpaceRepository } from '$lib/data/spaces/local/SqliteSpaceRepository';
import { systemClock } from '$lib/data/time/Clock';
import { SqliteTrashRepository } from '$lib/data/trash/local/SqliteTrashRepository';
import { vaultDisk } from '../../../../desktop/disk.mjs';
import { VaultSync } from './VaultSync';

const PICTURE = `${'a'.repeat(64)}.png`;

let root: string;
let bin: string[];
let pictures: Map<string, Uint8Array>;

/** A Markino on the folder, with a database of its own: a second one is the same folder on a new computer. */
async function markino(name = 'Studio') {
	const db = memoryDatabase(await memoryDb());
	const store = new LocalStore(db, systemClock);
	const projects = new SqliteProjectRepository(store);
	const notes = new SqliteNoteRepository(store, projects);
	const space = (await new SqliteSpaceRepository(store).create(name))!;
	const sync = new VaultSync({
		store,
		notes,
		projects,
		disk: vaultDisk(root, async (file) => {
			bin.push(basename(file));
			await rm(file);
		}),
		pictures: {
			bytes: async (file) => pictures.get(file) ?? null,
			addFile: async (file, bytes) => !!pictures.set(file, bytes)
		}
	});
	const run = async () => {
		await sync.run();
		expect(sync.problem.value).toBeNull();
	};
	const all = () => store.readNotes();
	const titled = async (title: string) => (await all()).find((n) => n.title === title)!;
	const add = (body: string, projectId: Awaited<ReturnType<typeof projects.ensure>>['id'] | null = null, title = '') =>
		notes.add({ space: space.id, title, body, pinned: false, projectId, type: 'note', archived: false });
	return { db, store, notes, projects, space, sync, run, all, titled, add };
}

const file = (path: string) => readFile(join(root, path), 'utf8');
/** Written by "another app": a moment later than anything before, whatever the clock of the disk says. */
async function outside(path: string, text: string) {
	await mkdir(dirname(join(root, path)), { recursive: true });
	await writeFile(join(root, path), text);
	const later = new Date(Date.now() + 5000);
	await utimes(join(root, path), later, later);
}
const listed = async (dir = '') => (await readdir(join(root, dir))).filter((n) => !n.startsWith('.')).sort();

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'markino-vault-'));
	await mkdir(join(root, '.markino'));
	await writeFile(join(root, '.markino', 'vault.json'), JSON.stringify({ space: 'Studio', icons: {} }));
	bin = [];
	pictures = new Map();
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe('VaultSync', () => {
	it('writes each note as a file, in the folder of its project, with its pictures beside', async () => {
		const m = await markino();
		const recipes = await m.projects.ensure(m.space.id, 'Recipes');
		pictures.set(PICTURE, new Uint8Array([1, 2, 3]));
		await m.add('# Tiramisù\n\n==Mascarpone== and eggs', recipes.id);
		await m.add(`A loose one\n![](img/${PICTURE})`);
		await m.add('', null);
		await m.run();
		expect(await listed()).toEqual(['A loose one.md', 'Recipes', 'img']);
		expect(await file('Recipes/Tiramisù.md')).toBe('# Tiramisù\n\n==Mascarpone== and eggs\n');
		expect(await listed('img')).toEqual([PICTURE]);
	});

	it('takes a folder of notes as it is, and writes nothing in it until a note changes', async () => {
		const theirs = '---\naliases: [x]\ntags:\n  - food\n---\n\n## Ingredients\r\n\r\nFlour\r\n';
		await outside('Cooking/Bread.md', theirs);
		await outside('Ideas.md', '# Ideas\n\n&nothing moves\n');
		await outside('.obsidian/app.json', '{}');
		await outside('Attachments/scan.pdf', 'pdf');
		const m = await markino();
		await m.run();
		await m.run();
		expect((await m.all()).map((n) => n.title).sort()).toEqual(['Bread', 'Ideas']);
		expect((await m.titled('Ideas')).body).toBe('# Ideas\n\n&nothing moves');
		expect((await m.titled('Bread')).tags).toEqual(['food']);
		expect((await m.db.query('SELECT name FROM projects')).rows).toEqual([['Cooking']]);
		expect(await file('Cooking/Bread.md')).toBe(theirs);
		expect(await listed()).toEqual(['Attachments', 'Cooking', 'Ideas.md']);
	});

	it('keeps what another app wrote at the top, and the line breaks, when a note changes', async () => {
		await outside('Bread.md', '---\r\naliases: [x]\r\ntitle: Our bread\r\n---\r\nFlour\r\n');
		const m = await markino();
		await m.run();
		const note = await m.titled('Bread');
		await m.notes.update({ ...note, body: 'Flour and water' }, note);
		await m.run();
		expect(await file('Bread.md')).toBe('---\r\naliases: [x]\r\ntitle: Our bread\r\n---\r\nFlour and water\r\n');
	});

	it('renames and moves the file with the note, and takes a change made outside', async () => {
		const m = await markino();
		const note = await m.add('First words');
		await m.run();
		const travel = await m.projects.ensure(m.space.id, 'Travel');
		await m.notes.update({ ...note, title: 'Lisbon', body: 'Lisbon\nin four days', projectId: travel.id }, note);
		await m.run();
		expect(await listed()).toEqual(['Travel']);
		expect(await listed('Travel')).toEqual(['Lisbon.md']);
		await outside('Travel/Lisbon.md', 'Lisbon\nin five days\n');
		await m.run();
		expect((await m.titled('Lisbon')).body).toBe('Lisbon\nin five days');
	});

	it('joins what changed on both sides', async () => {
		const m = await markino();
		await m.add('# List\n\none\n\ntwo\n\nthree');
		await m.run();
		const note = await m.titled('List');
		await m.notes.update({ ...note, body: '# List\n\none, here\n\ntwo\n\nthree' }, note);
		await outside('List.md', '# List\n\none\n\ntwo\n\nthree, there\n');
		await m.run();
		await m.run();
		const joined = '# List\n\none, here\n\ntwo\n\nthree, there';
		expect((await m.titled('List')).body).toBe(joined);
		expect(await file('List.md')).toBe(`${joined}\n`);
	});

	it('follows a file renamed or moved outside: the same note', async () => {
		const m = await markino();
		const note = await m.add('Some words');
		await m.run();
		await mkdir(join(root, 'Later'));
		await rename(join(root, 'Some words.md'), join(root, 'Later', 'Other name.md'));
		await m.run();
		const [now] = await m.all();
		expect(now.id).toBe(note.id);
		expect(now.title).toBe('Other name');
		expect(now.projectId).not.toBeNull();
		expect(await listed('Later')).toEqual(['Other name.md']);
	});

	it('a note deleted here goes to the computer’s trash, one deleted there to Markino’s', async () => {
		const m = await markino();
		const here = await m.add('Deleted here');
		await m.add('Deleted there');
		await m.run();
		await m.notes.delete(here.id);
		await rm(join(root, 'Deleted there.md'));
		await m.run();
		expect(bin).toEqual(['Deleted here.md']);
		expect(await m.all()).toEqual([]);
		expect((await m.db.query('SELECT COUNT(*) FROM trash')).rows[0][0]).toBe(2);
	});

	it('touches nothing when the folder is not there', async () => {
		const m = await markino();
		await m.add('Kept');
		await m.run();
		await rm(join(root, '.markino'), { recursive: true });
		await rm(join(root, 'Kept.md'));
		await m.sync.run();
		expect(m.sync.problem.value).toContain('not there');
		expect(await m.all()).toHaveLength(1);
		expect(existsSync(join(root, 'Kept.md'))).toBe(false);
	});

	it('renames a folder with its project, and takes the folder of a deleted one away', async () => {
		const m = await markino();
		const p = await m.projects.ensure(m.space.id, 'Thesis');
		await m.add('Outline', p.id);
		await m.run();
		await m.projects.rename(p.id, 'PhD');
		await m.run();
		expect(await listed()).toEqual(['PhD']);
		expect(await listed('PhD')).toEqual(['Outline.md']);
		await m.projects.delete(p.id);
		await m.run();
		expect(await listed()).toEqual(['Outline.md']);
		expect((await m.titled('Outline')).projectId).toBeNull();
	});

	it('gives two notes of one title two files, and reads both back as they were', async () => {
		const m = await markino();
		await m.add('Ideas\nfirst');
		await m.add('Ideas\nsecond');
		await m.add('What now? nothing', null, 'What now?');
		await m.run();
		expect(await listed()).toEqual(['Ideas (2).md', 'Ideas.md', 'What now.md']);
		const again = await markino();
		await again.run();
		expect((await again.all()).map((n) => n.title).sort()).toEqual(['Ideas', 'Ideas', 'What now?']);
		expect((await again.all()).map((n) => n.body).sort()).toEqual((await m.all()).map((n) => n.body).sort());
	});

	it('follows a folder renamed outside, and its notes with it', async () => {
		const m = await markino();
		const p = await m.projects.ensure(m.space.id, 'Recipes');
		const soup = await m.add('Soup', p.id);
		const bread = await m.add('Bread', p.id);
		await m.run();
		await rename(join(root, 'Recipes'), join(root, 'Cooking'));
		await m.run();
		await m.run();
		expect((await m.db.query('SELECT name FROM projects')).rows).toEqual([['Cooking']]);
		expect((await m.all()).map((n) => n.id).sort()).toEqual([soup.id, bread.id].sort());
		expect(await listed()).toEqual(['Cooking']);
		expect(await listed('Cooking')).toEqual(['Bread.md', 'Soup.md']);
	});

	it('writes a note put back from the trash again', async () => {
		const m = await markino();
		const note = await m.add('Come back');
		await m.run();
		const entry = (await m.notes.delete(note.id))!;
		await m.run();
		expect(await listed()).toEqual([]);
		await new SqliteTrashRepository(m.store).restore(entry);
		await m.run();
		expect(await file('Come back.md')).toBe('Come back\n');
	});

	it('keeps templates, the archive and the icons for the next computer', async () => {
		const m = await markino();
		const p = await m.projects.ensure(m.space.id, 'Recipes');
		await m.projects.setIcon(p.id, 'leaf');
		const note = await m.add('Old soup', p.id);
		await m.notes.archive(note.id, true);
		await m.notes.add({ space: m.space.id, title: 'Weekly', body: '- [ ] plan', pinned: false, projectId: null, type: 'template', archived: false });
		await m.run();
		const again = await markino();
		await again.run();
		expect((await again.titled('Old soup')).archived).toBe(true);
		expect((await again.titled('Weekly')).type).toBe('template');
		expect((await again.db.query('SELECT name, icon FROM projects')).rows).toEqual([['Recipes', 'leaf']]);
	});
});
