import { StateFlow } from '$lib/data/Flow';
import { newNoteId, newProjectId, type NoteId, type ProjectId, type SpaceId } from '$lib/data/ids';
import { insertNote, noteEdited, updateNote } from '$lib/data/local/codecs';
import { noteHints, type LocalStore } from '$lib/data/local/LocalStore';
import type { Statement } from '$lib/data/local/protocol';
import { capTags, noteTypeOf, type Note, type NoteType } from '$lib/data/notes/Note';
import type { NoteRepository } from '$lib/data/notes/NoteRepository';
import { sameProjectName } from '$lib/data/projects/Project';
import type { ProjectRepository } from '$lib/data/projects/ProjectRepository';
import { mergeText } from '$lib/logic/notes/mergeText';
import { writtenTags } from '$lib/logic/notes/NoteLanguage';
import { imageFiles } from '$lib/logic/notes/noteImages';
import { suggestProjectIcon } from '$lib/logic/projects/projectIcons';
import { composeFile, fileName, folderOf, freeName, inFolder, noteOfFile } from '$lib/logic/vault/noteFile';
import type { DiskFile, VaultDisk, VaultMeta } from './VaultDisk';

/*
 * The notes and the folder of files, kept the same. The files are what counts: the database beside them is what the
 * screens read, and can be made again from them.
 *
 * For each note it keeps what both had the last time (vault_files): so it knows which of the two changed. One changed:
 * the other follows. Both: their texts are joined (mergeText), as two tabs' are. A file that goes takes its note to
 * Markino's trash, a note that goes takes its file to the computer's: nothing is ever lost for good.
 */

export interface VaultDeps {
	store: LocalStore;
	notes: Pick<NoteRepository, 'delete'>;
	projects: Pick<ProjectRepository, 'delete'>;
	disk: VaultDisk;
	pictures: {
		bytes(file: string): Promise<Uint8Array | null>;
		addFile(file: string, bytes: Uint8Array): Promise<boolean>;
	};
}

/** What a note and its file both had the last time. */
interface Kept {
	id: NoteId;
	path: string;
	/** The file's text, as it was read or written. */
	text: string;
	mtime: number;
	size: number;
	title: string;
	body: string;
	project: ProjectId | null;
	type: NoteType;
	archived: boolean;
}

/** A project's folder, and the project's name when they were last the same. */
interface Folder {
	project: ProjectId;
	folder: string;
	name: string;
}

interface Folders {
	of: Map<ProjectId, Folder>;
	/** Their folder isn't on the disk any more. */
	gone: Folder[];
	/** Their project isn't in Markino any more. */
	deleted: Folder[];
}

/** The tables a change of which the folder has to hear of. */
const WATCHED = ['notes', 'note_bodies', 'note_tags', 'projects', 'spaces'];
/** After a change in Markino, a moment for the rest of it to come. */
const SOON_MS = 500;
/** A look at the folder now and then, for what was missed. */
const EVERY_MS = 15_000;

const keepStatement = (k: Kept): Statement => ({
	sql: `INSERT OR REPLACE INTO vault_files (note_id, path, text, mtime, size, title, body, project_id, type, archived)
	 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
	bind: [k.id, k.path, k.text, k.mtime, k.size, k.title, k.body, k.project, k.type, k.archived ? 1 : 0]
});

const keptOf = (n: Note, file: { path: string; text: string; mtime: number; size: number }): Kept => ({
	id: n.id,
	...file,
	title: n.title,
	body: n.body,
	project: n.projectId,
	type: n.type,
	archived: n.archived
});

/** A note made a moment ago, with nothing in it: no file yet. */
const blank = (n: Note) => n.body.trim() === '' && (n.title === 'New note' || n.title === 'New template');

export class VaultSync {
	/** Why the folder and the notes aren't in step, or null. */
	readonly problem = new StateFlow<string | null>(null);
	private chain: Promise<void> = Promise.resolve();
	private timer: ReturnType<typeof setTimeout> | null = null;
	private again = false;
	private readonly stops: (() => void)[] = [];

	constructor(private readonly deps: VaultDeps) {}

	/** From now on: after each change in Markino, when [watch] says the folder changed, and now and then. */
	start(watch: (changed: () => void) => () => void) {
		this.stops.push(
			this.deps.store.db.onChange((tables) => {
				if (WATCHED.some((t) => tables.has(t))) this.schedule(SOON_MS);
			}),
			watch(() => this.schedule(SOON_MS / 2))
		);
		const every = setInterval(() => this.schedule(0), EVERY_MS);
		this.stops.push(() => clearInterval(every));
		void this.run();
	}

	stop() {
		if (this.timer) clearTimeout(this.timer);
		this.stops.splice(0).forEach((s) => s());
	}

	private schedule(ms: number) {
		if (this.timer) clearTimeout(this.timer);
		this.timer = setTimeout(() => void this.run(), ms);
	}

	/** One look at both, after the one underway. */
	run(): Promise<void> {
		this.chain = this.chain.then(async () => {
			try {
				this.again = false;
				await this.pass();
				this.problem.value = null;
				if (this.again && this.stops.length > 0) this.schedule(SOON_MS);
			} catch (e) {
				console.error('Markino: the folder and the notes are not in step', e);
				this.problem.value = String((e as Error)?.message ?? e);
			}
		});
		return this.chain;
	}

	private get db() {
		return this.deps.store.db;
	}

	private async pass(): Promise<void> {
		const [space] = (await this.db.query('SELECT id, name FROM spaces LIMIT 1')).rows;
		if (!space) return;
		const listing = await this.deps.disk.list();
		if (!listing) throw new Error('The folder of the notes is not there');
		const meta = await this.deps.disk.readMeta();
		const files = new Map(listing.files.map((f) => [f.path, f]));
		const folders = await this.folders(listing.folders, files, meta);
		const failed = await this.files(space[0] as SpaceId, files, folders);
		await this.tidy(folders);
		await this.keepMeta(String(space[1]), meta, folders);
		// one note that fails doesn't stop the others
		if (failed) throw failed;
	}

	// ---- the projects and their folders ----

	private async folders(onDisk: { name: string; empty: boolean }[], files: Map<string, DiskFile>, meta: VaultMeta | null): Promise<Folders> {
		const projects = (await this.db.query('SELECT id, name FROM projects ORDER BY position')).rows.map((r) => ({ id: r[0] as ProjectId, name: String(r[1]) }));
		const records: Folder[] = (await this.db.query('SELECT project_id, folder, name FROM vault_folders')).rows.map((r) => ({
			project: r[0] as ProjectId,
			folder: String(r[1]),
			name: String(r[2])
		}));
		const out: Folders = { of: new Map(), gone: [], deleted: [] };
		const there = new Set(onDisk.map((f) => f.name));
		const taken = new Set([...there, ...records.map((r) => r.folder), 'img'].map((n) => n.toLowerCase()));
		const free = (name: string) => freeName(fileName(name), '', (c) => taken.has(c.toLowerCase()));
		const keep = async (f: Folder) => {
			taken.add(f.folder.toLowerCase());
			out.of.set(f.project, f);
			await this.db.transaction([{ sql: 'INSERT OR REPLACE INTO vault_folders (project_id, folder, name) VALUES (?, ?, ?)', bind: [f.project, f.folder, f.name] }]);
		};

		for (const r of records) {
			const project = projects.find((p) => p.id === r.project);
			if (!project) {
				out.deleted.push(r);
				continue;
			}
			out.of.set(r.project, r);
			if (!there.has(r.folder)) out.gone.push(r);
			else if (project.name !== r.name) {
				// renamed here: so is its folder, with whatever else is in it
				const wanted = fileName(project.name);
				const to = wanted.toLowerCase() === r.folder.toLowerCase() ? wanted : free(project.name);
				if (wanted !== r.folder && (await this.deps.disk.renameFolder(r.folder, to))) {
					await this.renamed(r.folder, to, files);
					r.folder = to;
				}
				r.name = project.name;
				await keep(r);
			}
		}

		const known = new Set(records.map((r) => r.folder));
		for (const d of onDisk) {
			// a folder of something else (of PDFs, say) isn't a project
			if (known.has(d.name) || (!d.empty && ![...files.keys()].some((path) => path.startsWith(`${d.name}/`)))) continue;
			let project = projects.find((p) => !out.of.has(p.id) && sameProjectName(p.name, d.name));
			if (!project) {
				project = { id: newProjectId(), name: d.name };
				const [space] = (await this.db.query('SELECT id FROM spaces LIMIT 1')).rows;
				await this.db.transaction([
					{
						sql: 'INSERT INTO projects (id, space_id, position, name, icon) VALUES (?, ?, (SELECT COALESCE(MAX(position), -1) + 1 FROM projects), ?, ?)',
						bind: [project.id, space[0], project.name, meta?.icons[d.name] ?? suggestProjectIcon(d.name) ?? '']
					}
				]);
				projects.push(project);
			}
			await keep({ project: project.id, folder: d.name, name: project.name });
		}

		for (const p of projects) {
			if (out.of.has(p.id)) continue;
			const own = fileName(p.name);
			const folder = there.has(own) && ![...out.of.values()].some((f) => f.folder === own) ? own : free(p.name);
			await this.deps.disk.makeFolder(folder);
			await keep({ project: p.id, folder, name: p.name });
		}
		return out;
	}

	private async renamed(from: string, to: string, files: Map<string, DiskFile>) {
		const moved = (path: string) => (path.startsWith(`${from}/`) ? to + path.slice(from.length) : path);
		for (const [path, file] of [...files]) {
			if (moved(path) === path) continue;
			files.delete(path);
			files.set(moved(path), { ...file, path: moved(path) });
		}
		const { rows } = await this.db.query('SELECT note_id, path FROM vault_files');
		await this.db.transaction(
			rows.filter((r) => moved(String(r[1])) !== r[1]).map((r) => ({ sql: 'UPDATE vault_files SET path = ? WHERE note_id = ?', bind: [moved(String(r[1])), r[0]] }))
		);
	}

	/** After the notes: the projects whose folder went with their notes, the folders whose project did. */
	private async tidy(folders: Folders) {
		const forget = (f: Folder) => this.db.transaction([{ sql: 'DELETE FROM vault_folders WHERE project_id = ?', bind: [f.project] }]);
		for (const f of folders.gone) {
			const left = (await this.db.query('SELECT 1 FROM notes WHERE project_id = ? LIMIT 1', [f.project])).rows.length > 0;
			if (left) await this.deps.disk.makeFolder(f.folder);
			else {
				await this.deps.projects.delete(f.project);
				await forget(f);
				folders.of.delete(f.project);
			}
		}
		for (const f of folders.deleted) {
			await this.deps.disk.removeFolder(f.folder);
			await forget(f);
		}
	}

	private async keepMeta(space: string, meta: VaultMeta | null, folders: Folders) {
		const { rows } = await this.db.query("SELECT id, icon FROM projects WHERE icon != '' ORDER BY position");
		const icons: Record<string, string> = {};
		for (const [id, icon] of rows) {
			const folder = folders.of.get(id as ProjectId)?.folder;
			if (folder) icons[folder] = String(icon);
		}
		const wanted = { space, icons };
		if (JSON.stringify(wanted) !== JSON.stringify(meta)) await this.deps.disk.writeMeta(wanted);
	}

	// ---- the notes and their files ----

	private async kept(): Promise<Kept[]> {
		const { rows } = await this.db.query('SELECT note_id, path, text, mtime, size, title, body, project_id, type, archived FROM vault_files');
		return rows.map((r) => ({
			id: r[0] as NoteId,
			path: String(r[1]),
			text: String(r[2]),
			mtime: Number(r[3]),
			size: Number(r[4]),
			title: String(r[5]),
			body: String(r[6]),
			project: (r[7] as ProjectId | null) ?? null,
			type: noteTypeOf(r[8] as string),
			archived: r[9] === 1
		}));
	}

	private async files(space: SpaceId, files: Map<string, DiskFile>, folders: Folders): Promise<unknown> {
		const { disk } = this.deps;
		const notes = new Map((await this.deps.store.readNotes()).map((n) => [n.id, n]));
		const records = await this.kept();
		const unknown = new Map(files);
		for (const k of records) unknown.delete(k.path);
		/** Every path there is, as a disk that takes "a" and "A" for one would see them. */
		const taken = new Set([...files.keys(), ...records.map((k) => k.path)].map((p) => p.toLowerCase()));
		const projectAt = (path: string): ProjectId | null => {
			const top = path.includes('/') ? path.slice(0, path.indexOf('/')) : null;
			return [...folders.of.values()].find((f) => f.folder === top)?.project ?? null;
		};

		// moved or renamed by another: the same text, somewhere else
		const movedNow = new Set<NoteId>();
		const lost = records.filter((k) => !files.has(k.path) && notes.has(k.id));
		if (lost.length > 0) {
			// each file of no note is read once, however many notes are looked for
			const byText = new Map<string, string[]>();
			for (const path of unknown.keys()) {
				const text = await disk.read(path);
				if (text != null) byText.set(text, [...(byText.get(text) ?? []), path]);
			}
			for (const k of lost) {
				const path = byText.get(k.text)?.shift();
				if (path == null) continue;
				k.path = path;
				unknown.delete(path);
				movedNow.add(k.id);
			}
		}

		let failed: unknown = null;
		const attempt = async (f: () => Promise<void>) => {
			try {
				await f();
			} catch (e) {
				failed ??= e;
			}
		};
		const place = { folders, taken, unknown };

		for (const k of records) {
			await attempt(async () => {
				const note = notes.get(k.id);
				const file = files.get(k.path);
				const forget = () => this.db.transaction([{ sql: 'DELETE FROM vault_files WHERE note_id = ?', bind: [k.id] }]);
				if (!note) {
					// deleted here: its file goes too, unless another wrote in it meanwhile (it is a new note then)
					await forget();
					if (!file) return;
					if ((file.mtime === k.mtime && file.size === k.size) || (await disk.read(k.path)) === k.text) await disk.trash(k.path, file);
					else unknown.set(k.path, file);
					return;
				}
				const mine =
					note.title !== k.title || note.body !== k.body || note.projectId !== k.project || note.type !== k.type || note.archived !== k.archived;
				if (!file) {
					// there, but not as a note that can be read: left alone
					if (await disk.exists(k.path)) return;
					await forget();
					if (mine) await this.writeOut(note, null, place);
					else await this.deps.notes.delete(note.id);
					return;
				}
				const moved = movedNow.has(k.id);
				let theirs: string | null = null;
				if (moved || file.mtime !== k.mtime || file.size !== k.size) {
					const text = await disk.read(k.path);
					if (text == null) return;
					if (moved || text !== k.text) theirs = text;
					else await this.db.transaction([keepStatement({ ...k, mtime: file.mtime, size: file.size })]);
				}
				if (theirs != null) await this.takeIn(note, k, file, theirs, mine, projectAt(k.path));
				else if (mine) await this.writeOut(note, { kept: k, file }, place);
			});
		}

		const written = new Set(records.map((k) => k.id));
		for (const note of notes.values()) {
			if (!written.has(note.id)) await attempt(() => this.writeOut(note, null, place));
		}

		// files of no note: new notes, the newest last so that it is at the top
		for (const file of [...unknown.values()].sort((a, b) => a.mtime - b.mtime)) {
			await attempt(async () => {
				const text = await disk.read(file.path);
				if (text == null) return;
				const read = noteOfFile(file.path, text);
				const note: Note = {
					id: newNoteId(),
					space,
					...read,
					pinned: false,
					projectId: projectAt(file.path),
					createdAt: new Date(file.mtime).toISOString()
				};
				await this.loadPictures(folderOf(file.path), note.body);
				await this.db.transaction([...insertNote(note), noteEdited(note.id, file.mtime), keepStatement(keptOf(note, { ...file, text }))]);
			});
		}
		return failed;
	}

	/** The file changed: the note takes it in, joined with what changed in the note too ([both]). */
	private async takeIn(note: Note, k: Kept, file: DiskFile, text: string, both: boolean, project: ProjectId | null) {
		const read = noteOfFile(k.path, text);
		const theirs = { title: read.title, body: read.body, projectId: project, type: read.type, archived: read.archived };
		const next: Note = both
			? {
					...note,
					title: note.title !== k.title ? note.title : theirs.title,
					body: mergeText(k.body, note.body, theirs.body),
					projectId: note.projectId !== k.project ? note.projectId : theirs.projectId,
					type: note.type !== k.type ? note.type : theirs.type,
					archived: note.archived !== k.archived ? note.archived : theirs.archived
				}
			: { ...note, ...theirs };
		next.tags = capTags([...read.tags, ...writtenTags(note.tags, next.title, next.body)]);
		await this.loadPictures(folderOf(k.path), next.body);
		// written only if the note is still the one read; what the file says is what both had
		await this.db.transaction(
			[...updateNote(next, file.mtime, note), keepStatement(keptOf({ ...next, ...theirs }, { path: k.path, text, mtime: file.mtime, size: file.size }))],
			noteHints([note.id])
		);
		// what only the note had goes to the file at the next look
		this.again ||= both;
	}

	/** The note written in its file, at the place its title and project say. */
	private async writeOut(
		note: Note,
		was: { kept: Kept; file: DiskFile } | null,
		{ folders, taken, unknown }: { folders: Folders; taken: Set<string>; unknown: Map<string, DiskFile> }
	) {
		const { disk } = this.deps;
		if (!was && blank(note)) return;
		let path = was?.kept.path ?? '';
		if (!was || was.kept.title !== note.title || was.kept.project !== note.projectId) {
			const folder = was && was.kept.project === note.projectId ? folderOf(was.kept.path) : ((note.projectId && folders.of.get(note.projectId)?.folder) || '');
			const own = inFolder(folder, `${fileName(note.title)}.md`);
			// the file is there already, the same: it is this note's
			const there = !was ? unknown.get(own) : undefined;
			if (there) {
				const text = composeFile(note, own);
				if ((await disk.read(own)) === text) {
					unknown.delete(own);
					await this.db.transaction([keepStatement(keptOf(note, { ...there, text }))]);
					return;
				}
			}
			const name = freeName(fileName(note.title), '.md', (c) => {
				const at = inFolder(folder, c).toLowerCase();
				return taken.has(at) && at !== was?.kept.path.toLowerCase();
			});
			path = inFolder(folder, name);
		}
		const text = composeFile(note, path, was ? { text: was.kept.text, title: was.kept.title } : undefined);
		await this.writePictures(folderOf(path), note.body);
		if (was && path !== was.kept.path) {
			if (!(await disk.move(was.kept.path, path, was.file))) {
				this.again = true;
				return;
			}
			await this.db.transaction([{ sql: 'UPDATE vault_files SET path = ? WHERE note_id = ?', bind: [path, note.id] }]);
		}
		taken.add(path.toLowerCase());
		const stamp = await disk.write(path, text, was ? was.file : null);
		if (!stamp) {
			this.again = true;
			return;
		}
		await this.db.transaction([keepStatement(keptOf(note, { path, text, ...stamp }))]);
	}

	private async writePictures(folder: string, body: string) {
		for (const file of imageFiles(body)) {
			const bytes = await this.deps.pictures.bytes(file);
			if (bytes) await this.deps.disk.writePicture(folder, file, bytes);
		}
	}

	private async loadPictures(folder: string, body: string) {
		for (const file of imageFiles(body)) {
			if (await this.deps.pictures.bytes(file)) continue;
			const bytes = await this.deps.disk.readPicture(folder, file);
			if (bytes) await this.deps.pictures.addFile(file, bytes);
		}
	}
}
