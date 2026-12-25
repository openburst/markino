import type { NoteId, ProjectId } from '$lib/data/ids';

/*
 * The addresses of the app, and the one hierarchy they follow: the space (/notes), its projects as folders in it
 * (/notes?project=…), Loose for what is in none of them (/notes?loose=1), and in each the notes (/note/…).
 */

/** What part of the notes a list shows: all of them, a project's, or the loose ones. */
export interface Scope {
	project: ProjectId | null;
	/** What is in no project. */
	loose?: boolean;
}

export const ALL: Scope = { project: null };

/** Whether [pathname] is the notes' own page: not a note, nor Settings. */
export function inNotes(pathname: string): boolean {
	return pathname.split('/')[1] === 'notes';
}

/** What is read of an address: the page's own, which can't be written, or one being made. */
interface Address {
	searchParams: Pick<URLSearchParams, 'get' | 'has'>;
}

export function scopeFrom(url: Address): Scope {
	const project = (url.searchParams.get('project') as ProjectId | null) || null;
	return { project, loose: project == null && url.searchParams.get('loose') === '1' };
}

function query(params: Record<string, string | null | undefined>): string {
	const q = new URLSearchParams();
	for (const [k, v] of Object.entries(params)) if (v != null) q.set(k, v);
	const s = q.toString();
	return s ? `?${s}` : '';
}

export function notesHref(scope: Scope = ALL, extra: Record<string, string | null> = {}): string {
	return `/notes${query({ project: scope.project, loose: scope.loose ? '1' : null, ...extra })}`;
}

export function noteHref(id: NoteId, extra: Record<string, string | null> = {}): string {
	return `/note/${id}${query(extra)}`;
}
