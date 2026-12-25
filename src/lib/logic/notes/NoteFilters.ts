import type { NoteHeader } from '$lib/data/notes/Note';
import type { NoteStats } from './noteStats';

/*
 * What Notes can be narrowed to. A note is filtered by the tags it is listed under, worked out as it is saved (its own
 * and the #tags written in it: NoteHeader.filterTags), so the list never reads the text for them. Whether its to-dos
 * match a checklist filter is worked out where the text is (the database's worker, contentMatches below).
 */

/** The project of the notes that have none, as a filter: null means any. */
export const NO_PROJECT = '';

/** Empty is a deliberate "no tags" choice; null means any. */
export const NO_TAG = '';

export type NoteContent = 'Any' | 'Checklist' | 'Open' | 'Done' | 'NoChecklist';

export const NOTE_CONTENT_LABELS: Record<NoteContent, string> = {
	Any: 'Any',
	Checklist: 'With a checklist',
	Open: 'With unchecked items',
	Done: 'All items checked',
	NoChecklist: 'No checklist'
};

/** Whether a text with [s] matches the checklist filter [c]. */
export function contentMatches(c: NoteContent, s: NoteStats): boolean {
	switch (c) {
		case 'Any':
			return true;
		case 'Checklist':
			return s.todos > 0;
		case 'Open':
			return s.todosOpen > 0;
		case 'Done':
			return s.todos > 0 && s.todosOpen === 0;
		case 'NoChecklist':
			return s.todos === 0;
	}
}

/** Composable filters for Notes and its archive; templates have their own library. */
export interface NoteFilters {
	project: string | null;
	tag: string | null;
	content: NoteContent;
}

export const NO_NOTE_FILTERS: NoteFilters = { project: null, tag: null, content: 'Any' };

/** [content]: whether the note's to-dos match [f].content, as the worker found (asked only when it isn't Any). */
export function noteMatches(f: NoteFilters, note: NoteHeader, content: (note: NoteHeader) => boolean = () => true): boolean {
	if (note.type === 'template') return false;
	if (f.project != null && (note.projectId ?? NO_PROJECT) !== f.project) return false;
	if (f.tag != null) {
		const tags = note.filterTags;
		if (f.tag === NO_TAG ? tags.length > 0 : !tags.some((t) => t.toLowerCase() === f.tag!.toLowerCase())) return false;
	}
	return f.content === 'Any' || content(note);
}

export function anyNoteFilter(f: NoteFilters): boolean {
	return f.project != null || f.tag != null || f.content !== 'Any';
}

/** Something is chosen besides the project. */
export function anyBesidesProject(f: NoteFilters): boolean {
	return f.tag != null || f.content !== 'Any';
}
