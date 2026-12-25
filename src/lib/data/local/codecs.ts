import { imageHashes } from '$lib/logic/notes/noteImages';
import type { NoteId, ProjectId, SpaceId } from '$lib/data/ids';
import { noteTypeOf, type Note, type NoteHeader } from '$lib/data/notes/Note';
import { filterTags } from '$lib/logic/notes/NoteLanguage';
import type { SqlValue, Statement } from './protocol';

/* Rows of the database to and from the app's models. Booleans are 0 and 1. */

const SEP = '\u001f';

const str = (v: SqlValue): string => (v == null ? '' : String(v));
const split = (v: SqlValue): string[] => (v == null || v === '' ? [] : String(v).split(SEP));

/**
 * The statements that make the rows of [table] for [owner] ([key]) what [rows] says, position by position, touching
 * only what differs.
 */
export function childRows(table: string, key: string, owner: string, columns: string[], rows: SqlValue[][]): Statement[] {
	const set = columns.map((c) => `${c} = excluded.${c}`).join(', ');
	const differs = columns.map((c) => `${table}.${c} IS NOT excluded.${c}`).join(' OR ');
	return [
		{ sql: `DELETE FROM ${table} WHERE ${key} = ? AND position >= ?`, bind: [owner, rows.length] },
		...rows.map((values, i) => ({
			sql: `INSERT INTO ${table} (${key}, position, ${columns.join(', ')}) VALUES (?, ?, ${columns.map(() => '?').join(', ')})
			 ON CONFLICT(${key}, position) DO UPDATE SET ${set} WHERE ${differs}`,
			bind: [owner, i, ...values]
		}))
	];
}

export const NOTE_SELECT = `SELECT n.id, n.space_id, n.title, COALESCE(b.body, ''), n.pinned, n.project_id, n.type, n.archived, n.created_at,
 (SELECT group_concat(tag, char(31) ORDER BY position) FROM note_tags WHERE note_id = n.id) AS tags
 FROM notes n LEFT JOIN note_bodies b ON b.note_id = n.id`;

export function noteFromRow(r: SqlValue[]): Note {
	return {
		id: str(r[0]) as NoteId,
		space: str(r[1]) as SpaceId,
		title: str(r[2]),
		body: str(r[3]),
		pinned: r[4] === 1,
		projectId: (r[5] as ProjectId | null) ?? null,
		type: noteTypeOf(r[6] as string),
		archived: r[7] === 1,
		createdAt: (r[8] as string | null) ?? null,
		tags: split(r[9])
	};
}

/**
 * A note's header: the columns of notes, its tags, the tags it is listed under (note_filter_tags) and the start of its
 * text, kept apart in web_note_previews (webSchema.ts). The text itself, in note_bodies, isn't read at all.
 */
export const NOTE_HEADER_SELECT = `SELECT n.id, n.space_id, n.title, coalesce(p.preview, ''), n.pinned, n.project_id, n.type, n.archived, n.created_at,
 (SELECT group_concat(tag, char(31) ORDER BY position) FROM note_tags WHERE note_id = n.id) AS tags,
 (SELECT group_concat(tag, char(31) ORDER BY position) FROM note_filter_tags WHERE note_id = n.id) AS filter_tags
 FROM notes n LEFT JOIN web_note_previews p ON p.note_id = n.id`;

export function noteHeaderFromRow(r: SqlValue[]): NoteHeader {
	const { body, ...rest } = noteFromRow(r);
	return { ...rest, preview: body, filterTags: split(r[10]) };
}

/** A note's text lives in note_bodies: written only when it differs. */
function noteBody(n: Note): Statement {
	return {
		sql: 'INSERT INTO note_bodies (note_id, body) VALUES (?, ?) ON CONFLICT(note_id) DO UPDATE SET body = excluded.body WHERE note_bodies.body IS NOT excluded.body',
		bind: [n.id, n.body]
	};
}

/**
 * A note's text, its tags, and the tags it is listed under: its own and the #tags written in it (note_filter_tags), so
 * that a list filters by tag without reading the text. Every way a note is written goes through this.
 */
function noteChildren(n: Note): Statement[] {
	return [
		noteBody(n),
		...childRows('note_tags', 'note_id', n.id, ['tag'], n.tags.map((tag) => [tag])),
		...childRows('note_filter_tags', 'note_id', n.id, ['tag'], filterTags(n).map((tag) => [tag])),
		...notePictures(n)
	];
}

/** The pictures the note's text shows: what is to be kept. */
function notePictures(n: Note): Statement[] {
	const hashes = imageHashes(n.body);
	const others = hashes.length > 0 ? ` AND hash NOT IN (${hashes.map(() => '?').join(', ')})` : '';
	return [
		{ sql: `DELETE FROM note_attachments WHERE note_id = ?${others}`, bind: [n.id, ...hashes] },
		...hashes.map((hash) => ({ sql: 'INSERT OR IGNORE INTO note_attachments (note_id, hash) VALUES (?, ?)', bind: [n.id, hash] }))
	];
}

const NOTE_COLUMNS = ['space_id', 'title', 'pinned', 'project_id', 'type', 'archived', 'created_at'];

function noteValues(n: Note): SqlValue[] {
	return [n.space, n.title, n.pinned ? 1 : 0, n.projectId, n.type, n.archived ? 1 : 0, n.createdAt];
}

export function insertNote(n: Note, position?: number): Statement[] {
	const pos = position == null ? '(SELECT COALESCE(MIN(position), 0) - 1 FROM notes)' : '?';
	return [
		{
			sql: `INSERT INTO notes (id, position, ${NOTE_COLUMNS.join(', ')}) VALUES (?, ${pos}, ${NOTE_COLUMNS.map(() => '?').join(', ')})
			 ON CONFLICT(id) DO UPDATE SET position = excluded.position, ${NOTE_COLUMNS.map((c) => `${c} = excluded.${c}`).join(', ')}`,
			bind: position == null ? [n.id, ...noteValues(n)] : [n.id, position, ...noteValues(n)]
		},
		...noteChildren(n)
	];
}

/**
 * [n] written over what the note is. With [old], only if the note is still that one, all it says: else nothing is written, and the write
 * has no changes.
 */
export function updateNote(n: Note, editedAt?: number, old?: Note): Statement[] {
	const still = old
		? ` AND space_id = ? AND title = ? AND pinned = ? AND project_id IS ? AND archived = ?
		 AND coalesce((SELECT body FROM note_bodies WHERE note_id = notes.id), '') = ?
		 AND coalesce((SELECT group_concat(tag, char(31) ORDER BY position) FROM note_tags WHERE note_id = notes.id), '') = ?`
		: '';
	const out: Statement[] = [
		{
			sql: `UPDATE notes SET space_id = ?, title = ?, pinned = ?, project_id = ?, type = ?, archived = ? WHERE id = ?${still}`,
			bind: [
				...[n.space, n.title, n.pinned ? 1 : 0, n.projectId, n.type, n.archived ? 1 : 0, n.id],
				...(old ? [old.space, old.title, old.pinned ? 1 : 0, old.projectId, old.archived ? 1 : 0, old.body, old.tags.join('\u001f')] : [])
			],
			must: !!old
		},
		...noteChildren(n)
	];
	if (editedAt != null) out.push(noteEdited(n.id, editedAt));
	return out;
}

export function noteEdited(id: NoteId, at: number): Statement {
	return { sql: 'INSERT OR REPLACE INTO web_note_edits (note_id, edited_at) VALUES (?, ?)', bind: [id, at] };
}

/** The rows of a note, of every table that has one for it. */
export function deleteNote(id: NoteId): Statement[] {
	return [
		{ sql: 'DELETE FROM notes WHERE id = ?', bind: [id] },
		{ sql: 'DELETE FROM note_bodies WHERE note_id = ?', bind: [id] },
		{ sql: 'DELETE FROM note_tags WHERE note_id = ?', bind: [id] },
		{ sql: 'DELETE FROM note_filter_tags WHERE note_id = ?', bind: [id] },
		{ sql: 'DELETE FROM note_attachments WHERE note_id = ?', bind: [id] },
		{ sql: 'DELETE FROM web_note_edits WHERE note_id = ?', bind: [id] }
	];
}
