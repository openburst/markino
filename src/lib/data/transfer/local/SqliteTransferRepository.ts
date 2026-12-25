import type { AttachmentRepository } from '$lib/data/attachments/AttachmentRepository';
import { sha256Hex } from '$lib/data/attachments/PictureCache';
import { imageFiles, pictureName, pictureType } from '$lib/logic/notes/noteImages';
import type { SpaceId } from '$lib/data/ids';
import type { LocalStore } from '$lib/data/local/LocalStore';
import { insertNote } from '$lib/data/local/codecs';
import type { Statement } from '$lib/data/local/protocol';
import type { NoteRepository } from '$lib/data/notes/NoteRepository';
import type { Project } from '$lib/data/projects/Project';
import type { ProjectRepository } from '$lib/data/projects/ProjectRepository';
import { spaceStatement } from '$lib/data/spaces/local/SqliteSpaceRepository';
import { trashedJson } from '$lib/data/trash/Trash';
import { isoDateTime } from '$lib/logic/time';
import { readBackup, writeBackup } from '../Backup';
import { planImport } from '../ImportBackup';
import { noteFileName, noteMarkdown, parseNoteMarkdown, titleFromFileName } from '../NoteFiles';
import type { ImportFile } from '../NoteImport';
import type { ImportedNotes, ImportSummary, TransferRepository } from '../TransferRepository';

/** Every table that holds the user's data, emptied by a restore or Erase (the schema stays). */
const EMPTY: Statement[] = [
	'spaces',
	'projects',
	'notes',
	'note_bodies',
	'note_tags',
	'note_filter_tags',
	'note_attachments',
	'attachments',
	'trash',
	'web_note_edits'
].map((t) => ({ sql: `DELETE FROM ${t}` }));

const settingsStatements = (settings: Record<string, string>): Statement[] => [
	{ sql: 'DELETE FROM settings' },
	...Object.entries(settings).map(([k, v]) => ({ sql: 'INSERT INTO settings (key, value) VALUES (?, ?)', bind: [k, v] }))
];

/** [p] after the projects there are. */
const projectStatement = (p: Project): Statement => ({
	sql: 'INSERT OR REPLACE INTO projects (id, space_id, position, name, icon) VALUES (?, ?, (SELECT COALESCE(MAX(position), -1) + 1 FROM projects), ?, ?)',
	bind: [p.id, p.space, p.name, p.icon]
});

export class SqliteTransferRepository implements TransferRepository {
	constructor(
		private readonly store: LocalStore,
		private readonly notes: NoteRepository,
		private readonly projects: ProjectRepository,
		private readonly attachments: AttachmentRepository
	) {}

	async exportBackup(): Promise<string> {
		const s = this.store;
		const [space, projects, notes, settings, trash] = await Promise.all([s.space.current(), s.projects.current(), s.readNotes(), s.settings.current(), s.trash.current()]);
		return writeBackup({ space, projects, notes, settings, trash });
	}

	async importBackup(text: string): Promise<ImportSummary> {
		const s = this.store;
		const b = readBackup(text);
		const [space, projects, notes] = await Promise.all([s.space.current(), s.projects.current(), s.readNotes()]);
		const plan = planImport({ space, projects, notes }, b);
		await s.write([
			spaceStatement(plan.space),
			...plan.projects.map(projectStatement),
			// above what is here, in the backup's order: the last first, each at the top
			...[...plan.notes].reverse().flatMap((n) => insertNote(n)),
			...(plan.settings ? settingsStatements(plan.settings) : [])
		]);
		return { notes: plan.notes.length, projects: plan.projects.length };
	}

	async restoreBackup(text: string): Promise<ImportSummary> {
		const b = readBackup(text);
		// into an empty database: as it was, in the backup's order
		const plan = planImport({ space: null, projects: [], notes: [] }, b);
		await this.store.write([
			...EMPTY,
			spaceStatement(plan.space),
			...plan.projects.map(projectStatement),
			...plan.notes.flatMap((n, i) => insertNote(n, i)),
			...b.trash.map((e) => ({ sql: 'INSERT OR REPLACE INTO trash (id, at, label, data) VALUES (?, ?, ?, ?)', bind: [e.id, isoDateTime(e.at), e.label, JSON.stringify(trashedJson(e))] })),
			...(b.settings ? settingsStatements(b.settings) : [])
		]);
		return { notes: plan.notes.length, projects: plan.projects.length };
	}

	async exportNotes(): Promise<{ bytes: Uint8Array; missing: number }> {
		const texts = new Map<string, string>();
		const pictures = new Set<string>();
		const [notes, projects] = await Promise.all([this.store.readNotes(), this.store.projects.current()]);
		const names = new Map(projects.map((p) => [p.id, p.name]));
		for (const n of notes) {
			let name = noteFileName(n);
			if (texts.has(name)) name = name.replace(/\.md$/, `-${n.id.slice(0, 8)}.md`);
			texts.set(name, noteMarkdown(n, n.projectId && names.get(n.projectId)));
			for (const file of imageFiles(n.body)) pictures.add(file);
		}
		return (await import('../NoteBundle')).zipNotes(texts, [...pictures], (file) => this.attachments.bytes(file));
	}

	async importNotes(files: readonly ImportFile[], space: SpaceId): Promise<ImportedNotes> {
		// read when notes are imported, not with the app: it unpacks zips
		const { dataBytes, fileAt, filesOf, openZip, picturesByPath, pictureRefs, withPictures } = await import('../NoteImport');
		const all: ImportFile[] = [];
		for (const f of files) {
			// a zip chosen, not one that happens to be in a folder
			if (!/^[^/]+\.zip$/i.test(f.path)) all.push(f);
			else for (const inside of openZip(await f.read())) all.push({ ...inside, path: `${f.path}/${inside.path}` });
		}
		const { notes, pictures } = filesOf(all);
		const at = picturesByPath(pictures);
		const keep = this.keeper(dataBytes);
		const done: ImportedNotes = { notes: 0, pictures: 0, missing: 0 };
		const came = new Set<string>();
		for (const { path, read } of notes) {
			const imported = parseNoteMarkdown(new TextDecoder().decode(await read()), titleFromFileName(path));
			const kept = new Map<string, string>();
			for (const ref of pictureRefs(imported.body)) {
				const file = await keep(ref.startsWith('data:') ? ref : fileAt(at, path, ref));
				if (file) {
					kept.set(ref, file);
					came.add(file);
				} else if (!(await this.attachments.bytes(pictureName(ref)))) done.missing++;
			}
			const project = imported.project ? await this.projects.ensure(space, imported.project) : null;
			await this.notes.add({
				space,
				title: imported.title,
				body: withPictures(imported.body, kept),
				pinned: false,
				tags: imported.tags,
				projectId: project?.id ?? null,
				type: imported.type,
				archived: false
			});
			done.notes++;
		}
		done.pictures = came.size;
		return done;
	}

	/** Keeps the picture of a file, or of a "data:" address, once however many notes show it; gives its name in img/. */
	private keeper(dataBytes: (address: string) => Uint8Array): (picture: ImportFile | string | null) => Promise<string | null> {
		const kept = new Map<ImportFile | string, string | null>();
		const keep = async (picture: ImportFile | string): Promise<string | null> => {
			const [name, bytes] = typeof picture === 'string' ? [picture.replace(/^data:image\/([^;]*).*$/, '.$1'), dataBytes(picture)] : [picture.path, await picture.read()];
			// one of Markino's own, from its export, or one that moves, stays as it is
			const own = /[0-9a-f]{64}\.(?:webp|png|jpe?g|gif)$/.exec(name)?.[0] ?? (/\.gif$/i.test(name) ? `${await sha256Hex(new Uint8Array(bytes).buffer)}.gif` : null);
			if (own && (await this.attachments.addFile(own, bytes))) return own;
			const type = /\.svg(?:\+xml)?$/i.test(name) ? 'image/svg+xml' : pictureType(name);
			return (await this.attachments.addImage(new Blob([new Uint8Array(bytes)], { type })))?.file ?? null;
		};
		return async (picture) => {
			if (picture == null) return null;
			if (!kept.has(picture)) kept.set(picture, await keep(picture).catch(() => null));
			return kept.get(picture)!;
		};
	}

	async eraseAll(): Promise<void> {
		await this.store.write([...EMPTY, { sql: 'DELETE FROM settings' }]);
	}
}
