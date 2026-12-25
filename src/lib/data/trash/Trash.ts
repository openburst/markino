import type { NoteId } from '$lib/data/ids';
import type { Note } from '$lib/data/notes/Note';
import type { Project } from '$lib/data/projects/Project';
import { noteFrom, noteJson, projectFrom, projectJson } from '$lib/data/transfer/Backup';
import { isoDateTime, parseIsoDateTime, type LocalDateTime } from '$lib/logic/time';

/* The trash: what was deleted in the last 30 days, kept as JSON so that a backup carries it. */

export const TRASH_DAYS = 30;

export interface Trashed {
	id: number;
	at: LocalDateTime;
	label: string;
	/** The note deleted, or null for a project. */
	note: Note | null;
	project: Project | null;
	/** The notes the project had, which stayed: putting it back gives them back to it. */
	members: NoteId[];
}

export function trashedJson(e: Trashed): Record<string, unknown> {
	return {
		id: e.id,
		at: isoDateTime(e.at),
		label: e.label,
		note: e.note && noteJson(e.note),
		project: e.project && projectJson(e.project),
		members: e.members
	};
}

/** null for an entry that can't be read (it is then left out). */
export function readTrashed(o: Record<string, unknown>): Trashed | null {
	try {
		const at = parseIsoDateTime(o.at as string);
		if (typeof o.id !== 'number' || at == null || typeof o.label !== 'string' || (!o.note && !o.project)) return null;
		return {
			id: o.id,
			at,
			label: o.label,
			note: o.note ? noteFrom(o.note as Record<string, unknown>) : null,
			project: o.project ? projectFrom(o.project as Record<string, unknown>) : null,
			members: (Array.isArray(o.members) ? o.members : []).filter((id): id is NoteId => typeof id === 'string')
		};
	} catch {
		return null;
	}
}
