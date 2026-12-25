import { newNoteId, newProjectId, newSpaceId, type NoteId, type ProjectId } from '$lib/data/ids';
import type { Note } from '$lib/data/notes/Note';
import { sameProjectName, type Project } from '$lib/data/projects/Project';
import type { Space } from '$lib/data/spaces/Space';
import type { BackupData } from './Backup';

/*
 * A backup added to what is here: nothing here is changed or deleted. Its projects join the ones with the same name,
 * and a note whose id another note has gets a new one. What is already here as in the backup is not added again (a note
 * with the same id and content), so importing a file twice adds nothing; a note changed since comes in as a copy. The
 * space and the preferences stay, unless there is no space yet (the welcome): then they come with the backup.
 *
 * Restoring (replacing everything) is another thing: SqliteTransferRepository.restoreBackup, for the automatic backups.
 */

export interface Here {
	/** null at the first start. */
	space: Space | null;
	projects: Project[];
	notes: Note[];
}

export interface ImportPlan {
	/** The space everything is in after: the one here, or the backup's. */
	space: Space;
	/** The new ones. */
	projects: Project[];
	/** New, in the backup's order: they go above what is here. */
	notes: Note[];
	settings: Record<string, string> | null;
}

/** [v] as JSON with its keys sorted: the same content whatever order a reader made its fields in. */
function canonical(v: unknown): string {
	if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
	if (v && typeof v === 'object')
		return `{${Object.keys(v as object)
			.sort()
			.map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`)
			.join(',')}}`;
	return JSON.stringify(v ?? null);
}
const sameNote = (a: Note, b: Note) => canonical({ ...a, createdAt: null }) === canonical({ ...b, createdAt: null });

export function planImport(here: Here, b: BackupData, ids = { space: newSpaceId, project: newProjectId, note: newNoteId }): ImportPlan {
	const space = here.space ?? b.space ?? { id: ids.space(), name: 'My notes' };
	const projects = [...here.projects];
	const newProjects: Project[] = [];
	const projectOf = new Map<ProjectId, ProjectId>();
	for (const p of b.projects) {
		const found = projects.find((x) => x.id === p.id) ?? projects.find((x) => sameProjectName(x.name, p.name));
		if (!found) {
			const made: Project = { ...p, space: space.id, name: p.name.trim() };
			projects.push(made);
			newProjects.push(made);
		}
		projectOf.set(p.id, found?.id ?? p.id);
	}

	const notesHere = new Map<NoteId, Note>(here.notes.map((x) => [x.id, x]));
	const taken = new Set<NoteId>();
	const notes: Note[] = [];
	for (const n of b.notes) {
		const m: Note = { ...n, space: space.id, projectId: n.projectId ? (projectOf.get(n.projectId) ?? null) : null };
		const found = notesHere.get(n.id);
		if (found && sameNote(found, m)) continue;
		const id = !found && !taken.has(n.id) ? n.id : ids.note();
		taken.add(id);
		notes.push({ ...m, id });
	}
	return { space, projects: newProjects, notes, settings: here.space ? null : b.settings };
}
