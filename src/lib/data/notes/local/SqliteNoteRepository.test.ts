import sqlite3InitModule, { type Database as SqliteDb } from '@sqlite.org/sqlite-wasm';
import { beforeEach, describe, expect, it } from 'vitest';
import type { NoteId, ProjectId, SpaceId } from '$lib/data/ids';
import { memoryDatabase } from '$lib/data/local/testing/memoryDatabase';
import { LocalStore } from '$lib/data/local/LocalStore';
import { NOTE_HEADER_SELECT, insertNote, updateNote, deleteNote } from '$lib/data/local/codecs';
import { prepare } from '$lib/data/local/schema';
import { dropSearchIndex, indexNotes, prepareSearchIndex, setUpWebSchema } from '$lib/data/local/webSchema';
import { first } from '$lib/data/Flow';
import { SqliteProjectRepository } from '$lib/data/projects/local/SqliteProjectRepository';
import { dayClock } from '$lib/data/time/Clock';
import { hits } from '$lib/logic/search/Search';
import { NOTE_PREVIEW_CHARS, type Note } from '../Note';
import { SqliteNoteRepository } from './SqliteNoteRepository';

/*
 * The notes' queries against SQLite itself (the WebAssembly build the worker runs, here in Node): the headers, the
 * counts, the checklist filters and the search, with the web's index, triggers and functions (webSchema.ts).
 */

const sqlite3 = await sqlite3InitModule();

function open(): SqliteDb {
	const sql = new sqlite3.oo1.DB(':memory:');
	prepare(sql);
	return sql;
}

const HOME = 'space-home' as SpaceId;

let n = 0;
function note(over: Partial<Note>): Note {
	n++;
	return {
		id: `note-${n}` as NoteId,
		space: HOME,
		title: `Note ${n}`,
		body: '',
		pinned: false,
		tags: [],
		projectId: null,
		type: 'note',
		archived: false,
		createdAt: null,
		...over
	};
}

const NOTES: Note[] = [
	note({ title: 'Budget review', body: 'The yearly budget, line by line.\n\n- [ ] check the totals\n- [x] ask Anna' }),
	note({ title: 'Città', body: 'Perché il TRAM è in ritardo?' }),
	note({ title: 'Recipes', body: 'Flour, water, salt. #cooking', tags: ['cooking', 'home made'] }),
	note({ title: 'Code', body: '```\n- [ ] not a to-do\n```\nBudgeting in code.' }),
	note({ title: 'Old budget', body: 'Archived budget notes.', archived: true }),
	note({ title: 'Pinned budget', body: 'Budget, pinned.', pinned: true }),
	note({ title: 'Template', body: 'Budget template', type: 'template' }),
	note({ title: 'Shopping', body: '- [x] milk\n- [x] eggs' }),
	note({ title: 'Ab', body: 'ab cd' })
];

let sql: SqliteDb;
let store: LocalStore;
let notes: SqliteNoteRepository;

/** What a search finds among [all], in the order it gives. */
function expected(all: Note[], words: string[]): string[] {
	return all
		.filter((x) => x.type !== 'template' && hits(words, `${x.title} ${x.body} ${x.tags.map((t) => '#' + t).join(' ')}`))
		.sort((a, b) => Number(a.archived) - Number(b.archived))
		.map((x) => x.id);
}

beforeEach(async () => {
	sql = open();
	// some notes before the index, as in a database from before it: made by indexNotes; the rest by its triggers
	const db = memoryDatabase(sql);
	await db.transaction(NOTES.slice(0, 4).flatMap((x, i) => insertNote(x, i)));
	setUpWebSchema(sql);
	expect(prepareSearchIndex(sql)).toBe(true);
	while (indexNotes(sql, 0, 1000) != null) {
		// all in one go here
	}
	expect(prepareSearchIndex(sql)).toBe(false);
	await db.transaction(NOTES.slice(4).flatMap((x, i) => insertNote(x, i + 4)));
	store = new LocalStore(db, dayClock(20_000));
	notes = new SqliteNoteRepository(store, new SqliteProjectRepository(store));
});

describe('note headers', () => {
	it('carry the start of a text, whatever its type, and the tags', async () => {
		const long = note({ body: 'x'.repeat(5000) });
		// a type the phone writes (its lists) is read as a note: only its start
		const list = note({ body: Array.from({ length: 400 }, (_, i) => `- [ ] item ${i}`).join('\n') });
		await store.write([...insertNote(long, 20), ...insertNote(list, 21), { sql: "UPDATE notes SET type = 'list' WHERE id = ?", bind: [list.id] }]);
		const headers = await first(notes.observeNoteHeaders());
		const byId = new Map(headers.map((h) => [h.id, h]));
		expect(byId.get(long.id)!.preview.length).toBe(NOTE_PREVIEW_CHARS);
		expect(byId.get(list.id)!.preview).toBe(list.body.slice(0, NOTE_PREVIEW_CHARS));
		expect(byId.get(list.id)!.type).toBe('note');
		expect(byId.get(NOTES[2].id)!.tags).toEqual(['cooking', 'home made']);
		expect('body' in byId.get(long.id)!).toBe(false);
	});

	it('are read without the rows of the notes, so without their text', () => {
		const plan = (q: string) => sql.selectArrays(`EXPLAIN QUERY PLAN ${q}`).map((r) => String(r[3])).join(' · ');
		expect(plan(`${NOTE_HEADER_SELECT} ORDER BY n.position`)).toMatch(/SCAN n USING COVERING INDEX web_notes_list/);
		expect(plan("SELECT space_id, project_id, COUNT(*) FROM notes WHERE archived = 0 AND type != 'template' GROUP BY space_id, project_id")).toMatch(
			/COVERING INDEX web_notes_(list|by_position)/
		);
	});

	it('keep the start of a text as it changes', async () => {
		const changed = { ...NOTES[0], body: 'A new start.' };
		await store.write(updateNote(changed));
		await store.write(insertNote({ ...NOTES[1], body: '- [ ] one' }, 1));
		await store.write(deleteNote(NOTES[2].id));
		const headers = new Map((await first(notes.observeNoteHeaders())).map((h) => [h.id, h]));
		expect(headers.get(NOTES[0].id)!.preview).toBe('A new start.');
		expect(headers.get(NOTES[1].id)!.preview).toBe('- [ ] one');
		expect(headers.has(NOTES[2].id)).toBe(false);
		expect(sql.selectValue('SELECT COUNT(*) FROM web_note_previews')).toBe(sql.selectValue('SELECT COUNT(*) FROM notes'));
	});

	it('count what the folders show: out of the archive, templates aside', async () => {
		const thesis = 'project-thesis' as ProjectId;
		await store.write(updateNote({ ...NOTES[1], projectId: thesis }));
		const counts = await first(notes.observeNoteCounts());
		expect(counts.reduce((s, c) => s + c.count, 0)).toBe(7);
		expect(counts.find((c) => c.project === thesis)?.count).toBe(1);
	});
});

describe('checklist filters', () => {
	it('read the to-dos where the text is, code blocks aside', async () => {
		const ids = async (c: 'Checklist' | 'Open' | 'Done' | 'NoChecklist') => [...(await first(notes.observeContentMatches(c)))].sort();
		expect(await ids('Open')).toEqual([NOTES[0].id]);
		expect(await ids('Done')).toEqual([NOTES[7].id]);
		expect(await ids('Checklist')).toEqual([NOTES[0].id, NOTES[7].id].sort());
		expect(await ids('NoChecklist')).toContain(NOTES[3].id);
		expect(await ids('NoChecklist')).not.toContain(NOTES[0].id);
	});
});

describe('a to-do ticked', () => {
	const body = async (id: NoteId) => (await store.readNote(id))!.body;

	it('is written from the text the page shows', async () => {
		await notes.toggleTodo(NOTES[0], 2);
		expect(await body(NOTES[0].id)).toContain('- [x] check the totals');
	});

	it('is ticked in the saved text when the page had an older one', async () => {
		const saved = { ...NOTES[0], body: NOTES[0].body + '\n- [ ] one more' };
		await store.write(updateNote(saved));
		await notes.toggleTodo(NOTES[0], 2);
		expect(await body(NOTES[0].id)).toBe(saved.body.replace('- [ ] check', '- [x] check'));
	});
});

describe('search', () => {
	const cases: [string, string[]][] = [
		['a word', ['budget']],
		['inside a word', ['udge']],
		['in any case, with accents', ['città']],
		['in another word of the text', ['tram']],
		['two words', ['budget', 'pinned']],
		['a tag not written in the text', ['#home']],
		['a tag by its name', ['cooking']],
		['a short word, read in the texts', ['ab']],
		['nothing', ['zzz']]
	];
	for (const [what, words] of cases) {
		it(`finds what Search.kt finds: ${what}`, async () => {
			const found = await notes.search(words, 40);
			expect(found.map((h) => h.id)).toEqual(expected(NOTES, words));
		});
	}

	it('finds every note with no words, archived last, regardless of pin state', async () => {
		const found = await notes.search([], 40);
		expect(found.map((h) => h.id)).toEqual(expected(NOTES, []));
		expect(found[0].id).toBe(NOTES[0].id);
		expect(found.find((hit) => hit.id === NOTES[5].id)?.pinned).toBe(true);
		expect(found[found.length - 1].archived).toBe(true);
	});

	it('shows where a word is in the text', async () => {
		const [hit] = await notes.search(['yearly'], 40);
		expect(hit.snippet?.text).toBe('The yearly budget, line by line.');
		expect(hit.snippet?.marks).toEqual([[4, 10]]);
		const [title] = await notes.search(['recipes'], 40);
		expect(title.snippet).toBeNull();
	});

	it('keeps up with changes to the notes', async () => {
		const changed = { ...NOTES[1], body: 'Il tram è arrivato: nessun ritardo.' };
		await store.write(updateNote(changed));
		expect((await notes.search(['arrivato'], 40)).map((h) => h.id)).toEqual([changed.id]);
		expect(await notes.search(['perché'], 40)).toEqual([]);
		// a note replaced (a restore writes INSERT OR REPLACE) leaves no trace of its old text
		await store.write(insertNote({ ...NOTES[2], body: 'Bread only.' }, 2));
		expect(await notes.search(['flour'], 40)).toEqual([]);
		expect((await notes.search(['bread'], 40)).map((h) => h.id)).toEqual([NOTES[2].id]);
		await store.write(deleteNote(NOTES[0].id));
		expect((await notes.search(['yearly'], 40)).length).toBe(0);
	});

	it('reads the texts while the index is made again (after a restore)', async () => {
		dropSearchIndex(sql);
		expect(prepareSearchIndex(sql)).toBe(true);
		// empty, not yet complete: the texts are read
		expect((await notes.search(['udge'], 40)).map((h) => h.id)).toEqual(expected(NOTES, ['udge']));
		let after: number | null = 0;
		while ((after = indexNotes(sql, after, 1000)) != null) {
			// all in one go here
		}
		expect((await notes.search(['udge'], 40)).map((h) => h.id)).toEqual(expected(NOTES, ['udge']));
	});
});

describe('what the web keeps beside the notes', () => {
	it('is kept by triggers the file never stores', () => {
		expect(sql.selectValue("SELECT COUNT(*) FROM sqlite_master WHERE type = 'trigger'")).toBe(0);
		expect(Number(sql.selectValue("SELECT COUNT(*) FROM sqlite_temp_master WHERE type = 'trigger'"))).toBeGreaterThan(0);
	});

	it('follows a note given a new id, with everything beside it: its start, its search and its tags go with it', async () => {
		const old = NOTES[0].id;
		const id = 'note-renamed' as NoteId;
		await store.write(
			[
				['notes', 'id'],
				['note_bodies', 'note_id'],
				['note_tags', 'note_id'],
				['note_filter_tags', 'note_id'],
				['web_note_edits', 'note_id']
			].map(([table, key]) => ({ sql: `UPDATE ${table} SET ${key} = ? WHERE ${key} = ?`, bind: [id, old] }))
		);
		const headers = new Map((await store.noteHeaders.current()).map((h) => [h.id, h]));
		expect(headers.has(old)).toBe(false);
		expect(headers.get(id)!.preview).toBe(NOTES[0].body);
		expect((await notes.search(['yearly'], 40)).map((h) => h.id)).toEqual([id]);
		expect(sql.selectValue('SELECT COUNT(*) FROM web_note_previews WHERE note_id = ?', [old])).toBe(0);
	});

	it('lists a note under the #tags written in it, also one that arrives with only its own (a backup)', async () => {
		const synced = note({ title: 'From the phone', body: 'An #idea, and #home made bread.', tags: ['kept'] });
		await store.write(insertNote(synced, 30));
		const header = (await store.noteHeaders.current()).find((h) => h.id === synced.id)!;
		expect(header.tags).toEqual(['kept']);
		expect(header.filterTags).toEqual(['kept', 'idea', 'home']);
	});

	it('changes a start with the text, and empties it with the text', async () => {
		const long = 'line\n'.repeat(400);
		await store.write(updateNote({ ...NOTES[3], body: long }));
		let h = (await store.noteHeaders.current()).find((x) => x.id === NOTES[3].id)!;
		expect(h.preview.length).toBe(NOTE_PREVIEW_CHARS);
		await store.write([{ sql: 'DELETE FROM note_bodies WHERE note_id = ?', bind: [NOTES[3].id] }]);
		h = (await store.noteHeaders.current()).find((x) => x.id === NOTES[3].id)!;
		expect(h.preview).toBe('');
		expect(await notes.search(['budgeting'], 40)).toEqual([]);
	});
});

describe('templates', () => {
	it('saving a template copies the note without moving it', async () => {
		const source = { ...NOTES[2], projectId: null, pinned: true };
		await store.write(updateNote(source));
		const template = (await notes.saveAsTemplate(source.id))!;
		expect(template.id).not.toBe(source.id);
		expect(template.type).toBe('template');
		expect(template.body).toBe(source.body);
		expect(template.tags).toEqual(source.tags);
		expect(template.pinned).toBe(false);
		expect(template.archived).toBe(false);
		expect((await store.readNote(source.id))!.type).toBe('note');
		expect(await notes.saveAsTemplate(template.id)).toBeNull();
	});

	it('using a template writes the day in place of its date shortcuts, and each use is a note of its own', async () => {
		const template = (await notes.add({ space: HOME, title: 'Meeting @date', body: 'Started @datetime\n\n- [ ] Minutes #work', pinned: false, projectId: null, type: 'template', archived: false, tags: ['work'] }))!;
		const first = (await notes.useTemplate(template.id))!;
		const second = (await notes.useTemplate(template.id))!;
		const day = '1970-01-01'.length; // a date is written as yyyy-mm-dd
		expect(new Set([template.id, first.id, second.id]).size).toBe(3);
		expect(first.type).toBe('note');
		expect(first.title).toMatch(/^Meeting \d{4}-\d{2}-\d{2}$/);
		expect(first.title.length).toBe('Meeting '.length + day);
		expect(first.body).toMatch(/^Started \d{4}-\d{2}-\d{2} \d{2}:\d{2}\n\n- \[ \] Minutes #work$/);
		expect(first.space).toBe(HOME);
		expect(first.tags).toEqual(['work']);
		expect((await store.readNote(template.id))!.title).toBe('Meeting @date');
		expect(await notes.useTemplate(first.id)).toBeNull();
		// templates aren't counted, nor found, as notes
		const counts = await first_(notes.observeNoteCounts());
		expect(counts.reduce((s, c) => s + c.count, 0)).toBe(sql.selectValue("SELECT COUNT(*) FROM notes WHERE archived = 0 AND type != 'template'"));
		expect((await notes.search(['minutes'], 40)).map((h) => h.id).sort()).toEqual([first.id, second.id].sort());
	});
});

function first_<T>(flow: { subscribe(c: (v: T) => void): () => void }): Promise<T> {
	return first(flow);
}

describe('a note changed by two at once', () => {
	const read = async (id: NoteId) => (await store.readNote(id))!;

	it('keeps both texts, and gives back the one saved', async () => {
		const seen = await read(NOTES[0].id);
		await notes.update({ ...seen, body: seen.body.replace('ask Anna', 'ask Anna and Marco') });
		const saved = await notes.update({ ...seen, body: seen.body.replace('The yearly', 'Our yearly') }, seen);
		expect(saved!.body).toBe('Our yearly budget, line by line.\n\n- [ ] check the totals\n- [x] ask Anna and Marco');
		expect((await read(seen.id)).body).toBe(saved!.body);
	});

	it('leaves alone what the page writing it has not touched: its pin, its project, its archive, its tags', async () => {
		const seen = await read(NOTES[2].id);
		sql.exec("UPDATE notes SET pinned = 1 WHERE id = '" + seen.id + "'");
		await notes.archive(seen.id, true);
		await store.write(updateNote({ ...(await read(seen.id)), tags: ['cooking', 'bread'], title: 'Bread' }));
		await notes.update({ ...seen, body: `${seen.body}\nBake it.` }, seen);
		expect(await read(seen.id)).toMatchObject({ pinned: true, archived: true, tags: ['cooking', 'bread'], title: 'Bread', body: `${seen.body}\nBake it.` });
	});

	it('gives a title written here, and one that follows the text, to the text as it is', async () => {
		const seen = await read(NOTES[1].id);
		await notes.update({ ...seen, body: `${seen.body}\nSì.` });
		await notes.update({ ...seen, title: 'Tram' }, seen);
		expect(await read(seen.id)).toMatchObject({ title: 'Tram', body: `${seen.body}\nSì.` });
	});

	it('writes nothing at all while the note is not the one seen, and nothing for one deleted', async () => {
		const seen = await read(NOTES[0].id);
		sql.exec("UPDATE notes SET pinned = 1 WHERE id = '" + seen.id + "'");
		const refused = await store.write([...updateNote({ ...seen, title: 'Old', tags: ['x'], body: 'Old' }, 5, seen)]);
		expect(refused.changes).toBe(0);
		expect(await read(seen.id)).toEqual({ ...seen, pinned: true });
		await notes.delete(seen.id);
		expect(await notes.update({ ...seen, body: 'Again' }, seen)).toBeNull();
		expect(await store.readNote(seen.id)).toBeNull();
	});

	it('keeps the words of many at once, each finding the note changed again and again', async () => {
		const seen = await read(NOTES[0].id);
		const lines = Array.from({ length: 12 }, (_, i) => `${String.fromCharCode(97 + i)}, a line`);
		await Promise.all([
			...lines.map((l) => notes.update({ ...seen, body: `${seen.body}\n${l}` }, seen)),
			...lines.map(() => notes.commit(seen.id))
		]);
		const { body } = await read(seen.id);
		for (const l of [...seen.body.split('\n'), ...lines]) expect(body.split('\n')).toContain(l);
	});

	it('settles its #tags and &project without taking back what is written meanwhile', async () => {
		const added = await notes.add({ space: HOME, title: 'Trip', body: 'Plan it', pinned: false, projectId: null, type: 'note', archived: false, tags: [] });
		await notes.update({ ...added, body: 'Plan it &Rome #travel' }, added);
		const settling = notes.commit(added.id);
		const seen = { ...added, body: 'Plan it &Rome #travel' };
		await notes.update({ ...seen, body: 'Plan it &Rome #travel\nTickets' }, seen);
		await settling;
		const now = await read(added.id);
		expect(now.body).toContain('Tickets');
		expect(now.body).not.toContain('&Rome');
		expect(now.projectId).not.toBeNull();
		expect(now.tags).toEqual(['travel']);
	});
});
