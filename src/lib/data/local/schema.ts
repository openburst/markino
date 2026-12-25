import type { Database } from '@sqlite.org/sqlite-wasm';
import { addFunctions, setUpWebSchema } from './webSchema';

/*
 * The database: Markino's tables, and beside them the previews and the indices the lists read (webSchema.ts). The worker
 * calls [prepare] once per opening, then makes the search index if it has to; the tests call it on a database in memory.
 */

/**
 * The database's PRAGMA user_version. A change to TABLES is one more, with a step in [prepare] that takes a database from
 * the version before.
 */
export const SCHEMA_VERSION = 2;

const TABLES = [
	// the space everything is in: one row, once it has a name
	'CREATE TABLE spaces (id TEXT NOT NULL PRIMARY KEY, name TEXT NOT NULL)',
	"CREATE TABLE projects (id TEXT NOT NULL PRIMARY KEY, space_id TEXT NOT NULL, position INTEGER NOT NULL, name TEXT NOT NULL, icon TEXT NOT NULL DEFAULT '')",
	// a note without its text, which is in note_bodies: a list never reads it
	`CREATE TABLE notes (id TEXT NOT NULL PRIMARY KEY, space_id TEXT NOT NULL, position INTEGER NOT NULL, title TEXT NOT NULL,
	 pinned INTEGER NOT NULL, project_id TEXT, type TEXT NOT NULL, archived INTEGER NOT NULL, created_at TEXT)`,
	'CREATE INDEX notes_project ON notes (project_id)',
	'CREATE TABLE note_bodies (note_id TEXT NOT NULL PRIMARY KEY, body TEXT NOT NULL)',
	'CREATE TABLE note_tags (note_id TEXT NOT NULL, position INTEGER NOT NULL, tag TEXT NOT NULL, PRIMARY KEY (note_id, position))',
	// the tags a note is listed under: its own, and the #tags written in it
	'CREATE TABLE note_filter_tags (note_id TEXT NOT NULL, position INTEGER NOT NULL, tag TEXT NOT NULL, PRIMARY KEY (note_id, position))',
	// the pictures there are (their bytes are in the browser's cache: PictureCache.ts), and the notes that show them
	'CREATE TABLE attachments (hash TEXT NOT NULL PRIMARY KEY, mime TEXT NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL, bytes INTEGER NOT NULL, created_at TEXT NOT NULL)',
	'CREATE TABLE note_attachments (note_id TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY (note_id, hash))',
	'CREATE INDEX note_attachments_hash ON note_attachments (hash)',
	'CREATE TABLE trash (id INTEGER NOT NULL PRIMARY KEY, at TEXT NOT NULL, label TEXT NOT NULL, data TEXT NOT NULL)',
	'CREATE TABLE settings (key TEXT NOT NULL PRIMARY KEY, value TEXT NOT NULL)'
];

/**
 * Makes the schema of [db] and sets up what each opening needs; whether the database had to be made. One from a newer
 * Markino is refused, never touched.
 */
export function prepare(db: Database): { created: boolean } {
	db.exec('PRAGMA temp_store = MEMORY;');
	addFunctions(db);
	const version = Number(db.selectValue('PRAGMA user_version') ?? 0);
	if (version > SCHEMA_VERSION) {
		throw new Error(`The data here is from a newer Markino (database ${version}, this one knows ${SCHEMA_VERSION}): reload to update.`);
	}
	const created = version === 0;
	if (created) {
		db.transaction(() => {
			for (const q of TABLES) db.exec(q);
			db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
		});
	} else if (version < SCHEMA_VERSION) {
		db.transaction(() => {
			// 2: a space has no colour of its own
			if (version < 2) db.exec('ALTER TABLE spaces DROP COLUMN palette');
			db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
		});
	}
	setUpWebSchema(db);
	return { created };
}
