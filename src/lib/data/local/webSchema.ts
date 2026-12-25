import type { Database } from '@sqlite.org/sqlite-wasm';
import { contentMatches, type NoteContent } from '$lib/logic/notes/NoteFilters';
import { noteStats } from '$lib/logic/notes/noteStats';
import { snippet } from '$lib/logic/search/snippet';
import { notePreviewSql } from './notePreview';
import { SEARCH_INDEX } from './protocol';

/*
 * What stands beside the schema (schema.ts sets it up each time the file is opened): the start of each note's text for
 * the lists, the notes' search index and the functions the notes' queries call. A note's text is in note_bodies, its
 * title and kind in notes: the triggers below follow both.
 *
 * The triggers are TEMP: made at every opening from this code, never stored in the file, so a trigger is never one an
 * older version left behind.
 */

/**
 * When a note was last edited, for its footer; the start of each note's text, for the lists (below); and what the worker
 * keeps for itself (web_meta: which of the things it makes are complete).
 */
const WEB_TABLES = [
	'CREATE TABLE IF NOT EXISTS `web_note_edits` (`note_id` TEXT NOT NULL, `edited_at` INTEGER NOT NULL, PRIMARY KEY(`note_id`))',
	'CREATE TABLE IF NOT EXISTS `web_meta` (`key` TEXT NOT NULL, `value` TEXT NOT NULL, PRIMARY KEY(`key`))',
	'CREATE TABLE IF NOT EXISTS `web_note_previews` (`note_id` TEXT NOT NULL, `preview` TEXT NOT NULL, PRIMARY KEY(`note_id`)) WITHOUT ROWID',
	// the desktop app: what each note and its file, and each project and its folder, had the last time (VaultSync)
	`CREATE TABLE IF NOT EXISTS vault_files (note_id TEXT NOT NULL PRIMARY KEY, path TEXT NOT NULL, text TEXT NOT NULL, mtime INTEGER NOT NULL,
	 size INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, project_id TEXT, type TEXT NOT NULL, archived INTEGER NOT NULL)`,
	'CREATE TABLE IF NOT EXISTS vault_folders (project_id TEXT NOT NULL PRIMARY KEY, folder TEXT NOT NULL, name TEXT NOT NULL)'
];

/*
 * The lists without the text. These indices hold what the lists and counts read (NOTE_HEADER_SELECT, the counts of
 * LocalStore), so those queries read the index alone; the start of the text is in web_note_previews, kept by triggers.
 */
const WEB_INDICES = [
	'CREATE INDEX IF NOT EXISTS `web_notes_list` ON `notes` (`position`, `id`, `space_id`, `title`, `pinned`, `project_id`, `type`, `archived`, `created_at`)',
	// a search goes through the notes in the order it shows them (archived last) and stops when it has enough
	'CREATE INDEX IF NOT EXISTS `web_notes_by_position` ON `notes` (`archived`, `position`, `type`, `space_id`, `project_id`, `id`)'
];

/** The text of note [id] (an SQL expression), '' while it has none. */
const bodyOf = (id: string) => `coalesce((SELECT body FROM main.note_bodies WHERE note_id = ${id}), '')`;

/** What web_meta says under 'previews' once web_note_previews has every note: a change to the previews changes it. */
const PREVIEWS = 'previews-3';
/*
 * Each trigger deletes a row before writing it again rather than INSERT OR REPLACE: in a trigger, the conflict clause of
 * the statement that fired it (an INSERT OR IGNORE, say) would take the place of its own, and a start would stay old.
 */
/** The start of note [id]'s text, written again from its text [body] (SQL expressions). */
const writePreview = (id: string, body: string) =>
	`DELETE FROM web_note_previews WHERE note_id = ${id}; INSERT INTO web_note_previews (note_id, preview) VALUES (${id}, ${notePreviewSql(body)});`;
/** The start of the note of text [row] ("new" of note_bodies) written again; nothing while there is no note. */
const writePreviewByText = (row: string) =>
	`DELETE FROM web_note_previews WHERE note_id = ${row}.note_id AND EXISTS (SELECT 1 FROM main.notes WHERE id = ${row}.note_id);
	 INSERT INTO web_note_previews (note_id, preview) SELECT n.id, ${notePreviewSql(`${row}.body`)} FROM main.notes n WHERE n.id = ${row}.note_id;`;

const PREVIEW_TRIGGERS: [string, string][] = [
	// a note, with its text if that came first
	['web_preview_note_insert', `AFTER INSERT ON main.notes BEGIN ${writePreview('new.id', bodyOf('new.id'))} END`],
	// a note given a new id, with its text and the rest: its start goes with it
	[
		'web_preview_note_id',
		`AFTER UPDATE OF id ON main.notes WHEN old.id IS NOT new.id
		 BEGIN
		   DELETE FROM web_note_previews WHERE note_id = new.id AND EXISTS (SELECT 1 FROM web_note_previews WHERE note_id = old.id);
		   UPDATE web_note_previews SET note_id = new.id WHERE note_id = old.id;
		 END`
	],
	['web_preview_note_delete', 'AFTER DELETE ON main.notes BEGIN DELETE FROM web_note_previews WHERE note_id = old.id; END'],
	// its text, once the note is there
	['web_preview_body_insert', `AFTER INSERT ON main.note_bodies BEGIN ${writePreviewByText('new')} END`],
	[
		'web_preview_body_update',
		`AFTER UPDATE OF body, note_id ON main.note_bodies WHEN old.body IS NOT new.body OR old.note_id IS NOT new.note_id
		 BEGIN ${writePreviewByText('new')} END`
	],
	['web_preview_body_delete', "AFTER DELETE ON main.note_bodies BEGIN UPDATE web_note_previews SET preview = '' WHERE note_id = old.note_id; END"]
];

/**
 * These tables, indices, previews and their triggers, beside the schema (which must exist). The previews are made from
 * every note's text once: when PREVIEWS says they are of another kind.
 */
export function setUpWebSchema(db: Database) {
	db.transaction(() => {
		for (const q of WEB_TABLES) db.exec(q);
		for (const q of WEB_INDICES) db.exec(q);
		for (const [name, body] of PREVIEW_TRIGGERS) db.exec(`CREATE TEMP TRIGGER IF NOT EXISTS ${name} ${body}`);
		if (db.selectValue("SELECT value FROM web_meta WHERE key = 'previews'") === PREVIEWS) return;
		db.exec('DELETE FROM web_note_previews');
		db.exec(
			`INSERT INTO web_note_previews (note_id, preview)
			 SELECT n.id, ${notePreviewSql("coalesce(b.body, '')")} FROM notes n LEFT JOIN note_bodies b ON b.note_id = n.id`
		);
		db.exec({ sql: "INSERT OR REPLACE INTO web_meta (key, value) VALUES ('previews', ?)", bind: [PREVIEWS] });
	});
}

/*
 * The search index of the notes: FTS5 with the trigram tokenizer, so that a word is found inside others as a search
 * finds it ("udge" in "budget"), in any case. It keeps only which notes have each three characters in a row (no copy of
 * the text, no positions: about a tenth of the text's size), by the note's rowid in notes: the notes that have all of a
 * word's are the only ones whose text a search reads (SqliteNoteRepository.search). It only narrows a search down: a
 * note in it that no longer has a word is read and left out, so it must never miss one. Triggers keep it as the notes'
 * titles and texts change; the first time, the worker makes it a few notes at a time.
 */
const SEARCH_TABLE =
	"CREATE VIRTUAL TABLE IF NOT EXISTS web_note_search USING fts5(title, body, tokenize = 'trigram', content = '', contentless_delete = 1, detail = none)";
/* As for the previews, the triggers delete what the index has for a note before adding it again. */
/** Note [rowid] indexed again with its [title] and text [body] (SQL expressions). */
const reindex = (rowid: string, title: string, body: string) =>
	`DELETE FROM web_note_search WHERE rowid = ${rowid}; INSERT INTO web_note_search (rowid, title, body) VALUES (${rowid}, ${title}, ${body});`;
/** The note of text [row] ("new" or "old" of note_bodies) indexed again with [body]; nothing while there is no note. */
const reindexByText = (row: string, body: string) =>
	`DELETE FROM web_note_search WHERE rowid = (SELECT rowid FROM main.notes WHERE id = ${row}.note_id);
	 INSERT INTO web_note_search (rowid, title, body) SELECT rowid, title, ${body} FROM main.notes WHERE id = ${row}.note_id;`;
const SEARCH_TRIGGERS: [string, string][] = [
	['web_search_note_insert', `AFTER INSERT ON main.notes BEGIN ${reindex('new.rowid', 'new.title', bodyOf('new.id'))} END`],
	['web_search_note_title', `AFTER UPDATE OF title ON main.notes WHEN old.title IS NOT new.title BEGIN ${reindex('new.rowid', 'new.title', bodyOf('new.id'))} END`],
	['web_search_note_delete', 'AFTER DELETE ON main.notes BEGIN DELETE FROM web_note_search WHERE rowid = old.rowid; END'],
	['web_search_body_insert', `AFTER INSERT ON main.note_bodies BEGIN ${reindexByText('new', 'new.body')} END`],
	[
		'web_search_body_update',
		`AFTER UPDATE OF body, note_id ON main.note_bodies WHEN old.body IS NOT new.body OR old.note_id IS NOT new.note_id
		 BEGIN ${reindexByText('new', 'new.body')} END`
	],
	['web_search_body_delete', `AFTER DELETE ON main.note_bodies BEGIN ${reindexByText('old', "''")} END`]
];

/**
 * What the notes' queries call (SqliteNoteRepository): they read every text, and the text stays here.
 * - has_word(text, word): [word] (in lower case) is in [text], in any case;
 * - content_matches(body, filter): the note's to-dos match a checklist filter (NoteFilters);
 * - note_snippet(body, words): a search result's excerpt, as JSON (null when no word is in the text).
 */
export function addFunctions(db: Database) {
	const text = (v: unknown) => (v == null ? '' : String(v));
	const options = { arity: 2, deterministic: true } as const;
	db.createFunction('has_word', (_ctx, hay, word) => (text(hay).toLowerCase().includes(text(word)) ? 1 : 0), options);
	db.createFunction('content_matches', (_ctx, body, filter) => (contentMatches(text(filter) as NoteContent, noteStats(text(body))) ? 1 : 0), options);
	db.createFunction('note_snippet', (_ctx, body, words) => JSON.stringify(snippet(text(body), text(words).split(' '))), options);
}

/**
 * The search index as it should be: kept by its triggers once complete. When it is missing or of another kind it is
 * made again, empty, with its triggers (every change from now on is in it): true, and [indexNotes] adds the notes
 * already there.
 */
export function prepareSearchIndex(db: Database): boolean {
	if (searchIndexComplete(db)) {
		db.exec(SEARCH_TABLE);
		createSearchTriggers(db);
		return false;
	}
	dropSearchIndex(db);
	db.transaction(() => {
		db.exec(SEARCH_TABLE);
		createSearchTriggers(db);
	});
	return true;
}

function createSearchTriggers(db: Database) {
	for (const [name, body] of SEARCH_TRIGGERS) db.exec(`CREATE TEMP TRIGGER IF NOT EXISTS ${name} ${body}`);
}

/** Whether the search index has every note: until then searches read the texts. */
export function searchIndexComplete(db: Database): boolean {
	return db.selectValue("SELECT value FROM web_meta WHERE key = 'search'") === SEARCH_INDEX;
}

/** The search index taken away, until [prepareSearchIndex] makes it again: searches read the texts meanwhile. */
export function dropSearchIndex(db: Database) {
	db.transaction(() => {
		db.exec("DELETE FROM web_meta WHERE key = 'search'");
		for (const [name] of SEARCH_TRIGGERS) db.exec(`DROP TRIGGER IF EXISTS temp.${name}`);
		db.exec('DROP TABLE IF EXISTS web_note_search');
	});
}

/**
 * Adds the notes after rowid [after] to the search index, for about [budgetMs]: the last rowid added, or null when
 * every note is in and the index is marked complete.
 */
export function indexNotes(db: Database, after: number, budgetMs: number): number | null {
	const started = performance.now();
	let at = after;
	do {
		const last = db.selectValue('SELECT MAX(rowid) FROM (SELECT rowid FROM notes WHERE rowid > ? ORDER BY rowid LIMIT 8)', [at]);
		if (last == null) {
			db.exec({ sql: "INSERT OR REPLACE INTO web_meta (key, value) VALUES ('search', ?)", bind: [SEARCH_INDEX] });
			return null;
		}
		db.exec({
			sql: `INSERT OR REPLACE INTO web_note_search (rowid, title, body)
			 SELECT n.rowid, n.title, coalesce(b.body, '') FROM notes n LEFT JOIN note_bodies b ON b.note_id = n.id WHERE n.rowid > ? AND n.rowid <= ?`,
			bind: [at, Number(last)]
		});
		at = Number(last);
	} while (performance.now() - started < budgetMs);
	return at;
}
