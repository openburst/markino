import type { NoteId, ProjectId, SpaceId } from '$lib/data/ids';
import type { Note, NoteCount, NoteHeader } from '$lib/data/notes/Note';
import type { Project } from '$lib/data/projects/Project';
import type { Space } from '$lib/data/spaces/Space';
import type { Clock } from '$lib/data/time/Clock';
import { readTrashed, trashedJson, type Trashed } from '$lib/data/trash/Trash';
import { isoDateTime } from '$lib/logic/time';
import { NOTE_HEADER_SELECT, NOTE_SELECT, noteFromRow, noteHeaderFromRow } from './codecs';
import type { Database } from './Database';
import { LiveQuery } from './LiveQuery';
import type { ChangeHint, SqlValue, Statement } from './protocol';

/*
 * The local data, as the screens observe it: one live query per table group, shared by every screen, and the few
 * helpers the repositories write with. Rows are read here and nowhere else.
 */

const NOTE_TABLES = ['notes', 'note_bodies', 'note_tags', 'note_filter_tags', 'web_note_edits'];

/** Hints for a write of notes [ids]; [top] when they are new, at the top of the list. */
export function noteHints(ids: string[], top = false): ChangeHint[] {
	return NOTE_TABLES.map((table) => ({ table, ids, top }));
}

function placeholders(n: number) {
	return Array.from({ length: n }, () => '?').join(', ');
}

/**
 * The rows [hints] name, read again and put in place in [current]; new ones at the top when the hints say so.
 * null when that can't be done (a new row elsewhere): the caller reads everything.
 */
async function patchRows<T extends { id: string }>(
	db: Database,
	current: T[],
	hints: ChangeHint[],
	select: string,
	alias: string,
	fromRow: (r: SqlValue[]) => T
): Promise<T[] | null> {
	const ids = [...new Set(hints.flatMap((h) => h.ids))];
	if (ids.length === 0 || ids.length > 500) return null;
	const top = hints.some((h) => h.top);
	const { rows } = await db.query(`${select} WHERE ${alias}.id IN (${placeholders(ids.length)}) ORDER BY ${alias}.position`, ids);
	const fresh = new Map(rows.map((r) => [String(r[0]), fromRow(r)]));
	const known = new Set(current.map((x) => x.id));
	const added = ids.filter((id) => fresh.has(id) && !known.has(id));
	if (added.length > 0 && !top) return null;
	const next: T[] = [];
	for (const id of added) next.push(fresh.get(id)!);
	for (const x of current) {
		if (!ids.includes(x.id)) next.push(x);
		else if (fresh.has(x.id)) next.push(fresh.get(x.id)!);
		// else: deleted
	}
	return next;
}

export class LocalStore {
	/** Every note without its text: the lists, the counts and the pickers read these. */
	readonly noteHeaders: LiveQuery<NoteHeader[]>;
	readonly noteCounts: LiveQuery<NoteCount[]>;
	readonly edits: LiveQuery<Map<NoteId, number>>;
	/** The space everything is in; null until it has a name. */
	readonly space: LiveQuery<Space | null>;
	readonly projects: LiveQuery<Project[]>;
	readonly settings: LiveQuery<Record<string, string>>;
	readonly trash: LiveQuery<Trashed[]>;

	constructor(
		readonly db: Database,
		readonly clock: Clock
	) {
		this.noteHeaders = new LiveQuery(
			db,
			NOTE_TABLES,
			async () => (await db.query(`${NOTE_HEADER_SELECT} ORDER BY n.position`)).rows.map(noteHeaderFromRow),
			(current, hints) => patchRows(db, current, hints, NOTE_HEADER_SELECT, 'n', noteHeaderFromRow)
		);
		this.noteCounts = new LiveQuery(db, ['notes'], async () => {
			const { rows } = await db.query(
				"SELECT project_id, COUNT(*) FROM notes WHERE archived = 0 AND type != 'template' GROUP BY project_id"
			);
			return rows.map((r) => ({ project: (r[0] as ProjectId | null) ?? null, count: Number(r[1]) }));
		});
		this.edits = new LiveQuery(db, ['web_note_edits'], async () => {
			const { rows } = await db.query('SELECT note_id, edited_at FROM web_note_edits');
			return new Map(rows.map((r) => [r[0] as NoteId, Number(r[1])]));
		});
		this.space = new LiveQuery(db, ['spaces'], async () => {
			const [r] = (await db.query('SELECT id, name FROM spaces LIMIT 1')).rows;
			return r ? { id: r[0] as SpaceId, name: String(r[1]) } : null;
		});
		this.projects = new LiveQuery(db, ['projects'], async () => {
			const { rows } = await db.query('SELECT id, space_id, name, icon FROM projects ORDER BY position');
			return rows.map((r) => ({ id: r[0] as ProjectId, space: r[1] as SpaceId, name: String(r[2]), icon: String(r[3] ?? '') }));
		});
		this.settings = new LiveQuery(db, ['settings'], async () => {
			const { rows } = await db.query('SELECT key, value FROM settings');
			return Object.fromEntries(rows.map((r) => [String(r[0]), String(r[1])]));
		});
		this.trash = new LiveQuery(db, ['trash'], async () => {
			const { rows } = await db.query('SELECT data FROM trash ORDER BY at DESC, id DESC');
			const out: Trashed[] = [];
			for (const r of rows) {
				try {
					const t = readTrashed(JSON.parse(String(r[0])));
					if (t) out.push(t);
				} catch {
					// an entry that can't be read is left out
				}
			}
			return out;
		});
	}

	/** One note with its text, as it changes; null while there is none. Made for one screen: it stops with it. */
	note(id: NoteId): LiveQuery<Note | null> {
		return new LiveQuery(
			this.db,
			NOTE_TABLES,
			async () => {
				const { rows } = await this.db.query(`${NOTE_SELECT} WHERE n.id = ?`, [id]);
				return rows.length > 0 ? noteFromRow(rows[0]) : null;
			},
			// a write that says which notes it changed, and not this one, leaves it as it is
			async (current, hints) => (hints.some((h) => h.ids.includes(id)) ? null : current),
			false
		);
	}

	/** The notes, with their text, that [where] picks (all without it), in list order: read once, for a change or a file. */
	async readNotes(where?: string, bind?: SqlValue[]): Promise<Note[]> {
		const { rows } = await this.db.query(`${NOTE_SELECT}${where ? ` WHERE ${where}` : ''} ORDER BY n.position`, bind);
		return rows.map(noteFromRow);
	}

	async readNote(id: NoteId): Promise<Note | null> {
		return (await this.readNotes('n.id = ?', [id]))[0] ?? null;
	}

	write(statements: Statement[], hints?: ChangeHint[]) {
		return this.db.transaction(statements, hints);
	}

	/** The statement that puts [entry] in the trash, and its id. */
	trashEntry(entry: Omit<Trashed, 'id' | 'at'>): { id: number; statement: Statement } {
		const full: Trashed = { ...entry, id: this.clock.nowMs(), at: this.clock.now() };
		return {
			id: full.id,
			statement: {
				sql: 'INSERT OR REPLACE INTO trash (id, at, label, data) VALUES (?, ?, ?, ?)',
				bind: [full.id, isoDateTime(full.at), full.label, JSON.stringify(trashedJson(full))]
			}
		};
	}
}
