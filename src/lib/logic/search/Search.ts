import type { NoteId } from '$lib/data/ids';
import type { NoteType } from '$lib/data/notes/Note';
import type { Snippet } from './snippet';

/*
 * What Search looks for. The notes are searched where their text is, in the database's worker, by one rule ([hits]):
 * every word somewhere in the title, the text or the #tags, in any case.
 */

/** A note found: what its line shows, and the excerpt where a word is (null when found in the title or a tag). */
export interface NoteHit {
	id: NoteId;
	title: string;
	type: NoteType;
	archived: boolean;
	pinned: boolean;
	snippet: Snippet | null;
}

/** The words asked, in lower case, without the punctuation of a sentence; one letter alone finds nothing. */
export function searchWords(query: string): string[] {
	return query
		.trim()
		.toLowerCase()
		.replace(/[?!.,’']/gu, '')
		.split(/\s+/u)
		.filter((w) => w.length > 1);
}

/** Whether [hay] has each of [words] (in lower case) in it, in any case. */
export function hits(words: string[], hay: string): boolean {
	const h = hay.toLowerCase();
	return words.every((w) => h.includes(w));
}
