import type { NoteId, ProjectId, SpaceId } from '$lib/data/ids';
import { noteTypeOf, type Note } from '$lib/data/notes/Note';
import type { Project } from '$lib/data/projects/Project';
import type { Space } from '$lib/data/spaces/Space';
import { readTrashed, trashedJson, type Trashed } from '$lib/data/trash/Trash';

/*
 * A full backup as JSON: the space, every project, note and preference, with their ids. A backup of Pallino, the app
 * Markino comes from, is read too: its notes and projects, whatever space they were in; its tasks have no place here.
 */

const FORMAT = 'markino-backup';
const PALLINO = 'pallino-backup';
export const BACKUP_VERSION = 1;

export interface BackupData {
	space: Space | null;
	projects: Project[];
	notes: Note[];
	/** null for a file without Markino's preferences (the demo): importing it keeps this computer's. */
	settings: Record<string, string> | null;
	trash: Trashed[];
}

export class BackupError extends Error {}

type Json = Record<string, unknown>;
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const isObject = (v: unknown): v is Json => v != null && typeof v === 'object' && !Array.isArray(v);
const objects = (v: unknown) => (Array.isArray(v) ? v.filter(isObject) : []);

function spaceFrom(o: Json): Space | null {
	if (typeof o.id !== 'string' || typeof o.name !== 'string' || o.name.trim() === '') return null;
	return { id: o.id as SpaceId, name: o.name };
}

export function noteJson(n: Note): Json {
	const { createdAt, ...o } = n;
	return createdAt ? { ...o, createdAt } : o;
}

export function noteFrom(o: Json): Note {
	if (typeof o.id !== 'string' || typeof o.space !== 'string' || typeof o.title !== 'string' || typeof o.body !== 'string') {
		throw new BackupError('A note without id, space, title or text');
	}
	return {
		id: o.id as NoteId,
		space: o.space as SpaceId,
		title: o.title,
		body: o.body,
		pinned: o.pinned === true,
		tags: strings(o.tags),
		projectId: typeof o.projectId === 'string' ? (o.projectId as ProjectId) : null,
		type: noteTypeOf(typeof o.type === 'string' ? o.type : ''),
		archived: o.archived === true,
		createdAt: typeof o.createdAt === 'string' && !Number.isNaN(Date.parse(o.createdAt)) ? o.createdAt : null
	};
}

export function projectJson(p: Project): Json {
	return { ...p };
}

export function projectFrom(o: Json): Project {
	if (typeof o.id !== 'string' || typeof o.space !== 'string' || typeof o.name !== 'string') throw new BackupError('A project without id, space or name');
	return { id: o.id as ProjectId, space: o.space as SpaceId, name: o.name, icon: typeof o.icon === 'string' ? o.icon : '' };
}

export function writeBackup(data: BackupData): string {
	const root: Json = { format: FORMAT, version: BACKUP_VERSION, exportedAt: new Date().toISOString() };
	if (data.settings) root.settings = data.settings;
	root.space = data.space;
	root.projects = data.projects.map(projectJson);
	root.notes = data.notes.map(noteJson);
	if (data.trash.length > 0) root.trash = data.trash.map(trashedJson);
	return JSON.stringify(root, null, 2);
}

/** A task placed in a note of Pallino's, a line of its own: "[[ts:<id>|Call Marco]]". */
const taskLineRe = /^\[\[ts:([0-9A-Za-z_-]+)\|(.*)\]\][ \t]*$/gm;

export function readBackup(text: string): BackupData {
	let root: unknown;
	try {
		root = JSON.parse(text);
	} catch {
		// said below
	}
	if (!isObject(root) || (root.format !== FORMAT && root.format !== PALLINO)) throw new BackupError('This file is not a Markino backup');
	const own = root.format === FORMAT;
	if (own && Number(root.version) > BACKUP_VERSION) throw new BackupError('This backup is from a newer Markino: reload to update');
	let notes = objects(root.notes).map(noteFrom);
	if (!own) {
		// a task's line is the to-do it stood for
		const done = new Set(objects(root.tasks).flatMap((t) => (t.done === true ? [t.id] : [])));
		notes = notes.map((n) => ({ ...n, body: n.body.replace(taskLineRe, (_, id: string, title: string) => `- [${done.has(id) ? 'x' : ' '}] ${title}`) }));
	}
	return {
		space: own ? (isObject(root.space) ? spaceFrom(root.space) : null) : (objects(root.spaces).map(spaceFrom).find((s) => s != null) ?? null),
		projects: objects(root.projects).map(projectFrom),
		notes,
		settings: own && isObject(root.settings) ? (Object.fromEntries(Object.entries(root.settings).filter(([, v]) => typeof v === 'string')) as Record<string, string>) : null,
		trash: own
			? objects(root.trash)
					.map(readTrashed)
					.filter((t): t is Trashed => t != null)
			: []
	};
}
