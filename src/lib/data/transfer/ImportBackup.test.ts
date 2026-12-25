import { describe, expect, it } from 'vitest';
import type { NoteId, ProjectId, SpaceId } from '$lib/data/ids';
import type { Note } from '$lib/data/notes/Note';
import type { Project } from '$lib/data/projects/Project';
import type { Space } from '$lib/data/spaces/Space';
import { BACKUP_VERSION, readBackup, writeBackup, type BackupData } from './Backup';
import { planImport, type Here } from './ImportBackup';

let n = 0;
const ids = {
	space: () => `s-new-${n++}` as SpaceId,
	project: () => `p-new-${n++}` as ProjectId,
	note: () => `n-new-${n++}` as NoteId
};
const space = (id: string, name: string): Space => ({ id: id as SpaceId, name });
const project = (id: string, s: string, name: string, icon = ''): Project => ({ id: id as ProjectId, space: s as SpaceId, name, icon });
const note = (id: string, s: string, title: string, body = '', more: Partial<Note> = {}): Note => ({
	id: id as NoteId,
	space: s as SpaceId,
	title,
	body,
	pinned: false,
	tags: [],
	projectId: null,
	type: 'note',
	archived: false,
	createdAt: null,
	...more
});
const here = (more: Partial<Here> = {}): Here => ({ space: space('mine', 'Mine'), projects: [], notes: [], ...more });
const backup = (more: Partial<BackupData> = {}): BackupData => ({ space: null, projects: [], notes: [], settings: null, trash: [], ...more });

describe('importing a backup', () => {
	it('puts everything in the space there is; its projects join the ones with the same name', () => {
		const plan = planImport(
			here({ projects: [project('pr', 'mine', 'Home')] }),
			backup({
				space: space('theirs', 'Theirs'),
				projects: [project('p2', 'theirs', 'home', 'home'), project('p3', 'theirs', 'Thesis')],
				notes: [note('a', 'theirs', 'Sink', '', { projectId: 'p2' as ProjectId }), note('b', 'theirs', 'Outline', '', { projectId: 'p3' as ProjectId })]
			}),
			ids
		);
		expect(plan.space).toEqual(space('mine', 'Mine'));
		expect(plan.projects).toEqual([project('p3', 'mine', 'Thesis')]);
		expect(plan.notes.map((x) => [x.space, x.projectId, x.title])).toEqual([
			['mine', 'pr', 'Sink'],
			['mine', 'p3', 'Outline']
		]);
	});

	it('takes the space and the preferences of the backup only where there is no space yet (the welcome)', () => {
		const b = backup({ space: space('theirs', 'Theirs'), settings: { theme: 'dark' } });
		expect(planImport(here(), b, ids).settings).toBeNull();
		const first = planImport(here({ space: null }), b, ids);
		expect(first.space.name).toBe('Theirs');
		expect(first.settings).toEqual({ theme: 'dark' });
		// one without a space (the demo) has one made, to be named
		expect(planImport(here({ space: null }), backup(), ids).space.name).not.toBe('');
	});

	it('adds nothing the second time; a note changed since comes in as a copy', () => {
		const h = here({ notes: [note('n1', 'mine', 'Same', 'body'), note('n2', 'mine', 'Changed', 'new text')] });
		const plan = planImport(h, backup({ notes: [note('n1', 'mine', 'Same', 'body'), note('n2', 'mine', 'Changed', 'old text')] }), ids);
		expect(plan.notes.map((x) => [x.title, x.body])).toEqual([['Changed', 'old text']]);
		expect(plan.notes[0].id).not.toBe('n2');
	});

	it('knows the same note whatever order its fields are in', () => {
		const x = note('n1', 'mine', 'Same', 'body');
		const reordered = Object.fromEntries(Object.entries(x).reverse()) as unknown as Note;
		expect(planImport(here({ notes: [reordered] }), backup({ notes: [x] }), ids).notes).toEqual([]);
	});
});

describe('a backup', () => {
	it('is read back as it was written', () => {
		const data = backup({
			space: space('s', 'Second brain'),
			projects: [project('p', 's', 'Thesis', 'school')],
			notes: [note('n', 's', 'Outline', '# Outline', { projectId: 'p' as ProjectId, tags: ['thesis'] })],
			settings: { theme: 'dark' }
		});
		expect(readBackup(writeBackup(data))).toEqual(data);
	});

	it('is refused when it is of something else, or of a newer Markino', () => {
		expect(() => readBackup('{}')).toThrow('not a Markino backup');
		expect(() => readBackup('nothing')).toThrow('not a Markino backup');
		expect(() => readBackup(JSON.stringify({ format: 'markino-backup', version: BACKUP_VERSION + 1 }))).toThrow('newer Markino');
	});

	it('of Pallino gives its notes and projects, whatever their space, and the tasks in a text as to-dos', () => {
		const b = readBackup(
			JSON.stringify({
				format: 'pallino-backup',
				version: 8,
				settings: { theme: 'dark' },
				spaces: [
					{ id: 'u', name: 'University', palette: 2 },
					{ id: 'h', name: 'Home', palette: 1 }
				],
				projects: [{ id: 'p', space: 'u', name: 'Thesis', icon: 'school' }],
				tasks: [
					{ id: 't1', space: 'u', title: 'Call', done: true },
					{ id: 't2', space: 'u', title: 'Write', done: false }
				],
				notes: [
					{ id: 'n1', space: 'u', title: 'Plan', body: 'First\n[[ts:t1|Call Marco]]\n[[ts:t2|Write it]]', projectId: 'p' },
					{ id: 'n2', space: 'h', title: 'Shopping', body: '', type: 'list' }
				]
			})
		);
		expect(b.space).toEqual({ id: 'u', name: 'University' });
		expect(b.projects.map((p) => p.name)).toEqual(['Thesis']);
		expect(b.notes.map((x) => [x.title, x.body, x.type])).toEqual([
			['Plan', 'First\n- [x] Call Marco\n- [ ] Write it', 'note'],
			['Shopping', '', 'note']
		]);
		// how it looks is Markino's own
		expect(b.settings).toBeNull();
	});
});
