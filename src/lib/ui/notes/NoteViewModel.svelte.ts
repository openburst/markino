import type { AppContainer } from '$lib/app/AppContainer';
import type { NoteId, ProjectId } from '$lib/data/ids';
import type { Note } from '$lib/data/notes/Note';
import type { Project } from '$lib/data/projects/Project';
import { noteFileName, noteMarkdown } from '$lib/data/transfer/NoteFiles';
import type { SavedFile } from '$lib/data/transfer/NoteBundle';
import { createdLabel, editedLabel } from '$lib/logic/dates';
import { hasAutoTitle, autoTitle, followedH1, leadingH1Title } from '$lib/logic/notes/NoteLanguage';
import { mergeText } from '$lib/logic/notes/mergeText';
import { dropDraft, keepDraft, localDrafts, textHash } from './draftJournal';

export interface NoteUiState {
	loaded: boolean;
	missing: boolean;
	saveFailed: boolean;
	note: Note | null;
	/** The text as it is being written (ahead of the database by a moment). */
	body: string;
	title: string;
	autoTitle: boolean;
	leadingH1: boolean;
	project: Project | null;
	edited: string;
	/** What its name would be, taken from its text: what Rename left empty gives it. */
	textTitle: string;
	/** The projects there are, for its own to be chosen. */
	projects: Project[];
}

const SAVE_DELAY = 350;

/** One note's page: what is written is saved a moment after the last key. */
export class NoteViewModel {
	uiState = $state.raw<NoteUiState>({
		loaded: false,
		missing: false,
		saveFailed: false,
		note: null,
		body: '',
		title: '',
		autoTitle: false,
		leadingH1: false,
		project: null,
		edited: '',
		textTitle: '',
		projects: []
	});

	private note: Note | null = null;
	private projects: Project[] = [];
	private edits = new Map<NoteId, number>();
	private draft: { title?: string; body?: string } = {};
	/**
	 * What [flush] is writing now, until the database has it: the page shows it (the note it has is still the one before),
	 * and if the page goes meanwhile, it goes in the journal.
	 */
	private saving: { title?: string; body?: string } | null = null;
	/** The title as it was last typed here: the note's own is trimmed, the field keeps its space while one writes. */
	private typedTitle: string | null = null;
	private inFlight: Promise<boolean> | null = null;
	private saveFailed = false;
	private discarded = false;
	private timer: ReturnType<typeof setTimeout> | null = null;
	private seen = 0;
	private dirty = false;
	private readonly stops: (() => void)[] = [];
	private readonly clockTimer: ReturnType<typeof setInterval>;

	/** [fresh]: the note was made a moment ago for this page, and goes if it is left with nothing written. */
	constructor(
		private readonly app: AppContainer,
		readonly id: NoteId,
		private readonly fresh = false
	) {
		const got = (bit: number, assign: () => void) => {
			assign();
			this.seen |= 1 << bit;
			this.compute();
		};
		this.stops.push(
			// this note alone, with its text: never every note's
			app.notes.observeNote(id).subscribe((v) =>
				got(0, () => {
					const before = this.note;
					this.note = v;
					// while a save is underway it is the save that joins the two (SqliteNoteRepository.change)
					if (before && v && !this.saving) this.rebase(before.body, v.body);
				})
			),
			app.projects.observeProjects().subscribe((v) => got(1, () => (this.projects = v))),
			app.notes.observeEdits().subscribe((v) => got(2, () => (this.edits = v)))
		);
		// "Edited 2 min ago" moves on by itself
		this.clockTimer = setInterval(() => this.compute(), 30_000);
		// the page going out of sight (a tab closed, another in front) writes down what isn't saved, then saves it
		if (typeof window !== 'undefined') {
			const hidden = () => this.leaving();
			const visibility = () => document.visibilityState === 'hidden' && this.leaving();
			window.addEventListener('pagehide', hidden);
			document.addEventListener('visibilitychange', visibility);
			this.stops.push(() => {
				window.removeEventListener('pagehide', hidden);
				document.removeEventListener('visibilitychange', visibility);
			});
		}
	}

	async dispose() {
		clearInterval(this.clockTimer);
		this.stops.forEach((s) => s());
		this.journal();
		await this.finishEditing();
		await this.discardIfEmpty();
	}

	/** A note made for this page and left with nothing written: it was never there. */
	async discardIfEmpty(): Promise<void> {
		const n = this.note;
		if (!this.fresh || this.discarded || !n || n.body.trim() !== '' || (n.title !== 'New note' && n.title !== 'New template')) return;
		if (this.draft.body != null || this.draft.title != null) return;
		this.discarded = true;
		dropDraft(localDrafts(), this.id);
		await this.app.notes.discard(this.id);
	}

	/**
	 * The page may be about to go: what is written and not yet in the database goes in the journal (draftJournal.ts),
	 * at once, and the save starts without waiting for the 350 ms.
	 */
	private leaving() {
		this.journal();
		void this.flush();
	}

	private journal() {
		const n = this.note;
		const d = { ...this.saving, ...this.draft };
		if (!n || (d.body == null && d.title == null)) return;
		// A tab can close after the first save lands but before the last keys reach SQLite.
		const pending = this.saving && this.written(n, this.saving);
		keepDraft(localDrafts(), this.id, {
			...this.written(n, d), baseTitle: n.title, baseBody: textHash(n.body), base: n.body, at: Date.now(),
			pending: pending ? { title: pending.title, hash: textHash(pending.body) } : undefined
		});
	}

	/**
	 * The title and text [d] makes of note [n]:
	 * - a leading "# H1" on the first line defines the title, unless the note was renamed away from its H1;
	 * - otherwise, an explicit title edit (or the already-saved title, once it isn't the empty "New note" placeholder)
	 *   stays stable as the body changes; clearing the title resets it from the text.
	 */
	private written(n: Note, d: { title?: string; body?: string }): { title: string; body: string } {
		const body = d.body ?? n.body;
		const h1 = leadingH1Title(body);
		if (d.title != null) {
			const explicit = d.title.trim();
			if (explicit !== '') return { title: explicit, body };
			return { title: h1 ?? autoTitle(body), body };
		}
		const followed = followedH1(n.title, n.body, body);
		if (followed != null) return { title: followed, body };
		// a note being written for the first time is named by its first line as it is now, not as it was at its first save
		if (this.fresh && hasAutoTitle(n)) return { title: autoTitle(body), body };
		const stable = n.title.trim();
		if (stable !== '' && stable !== 'New note') return { title: stable, body };
		return { title: autoTitle(body), body };
	}

	/**
	 * The text being written started from [base]; the note's is now [text], changed elsewhere meanwhile (another tab): the
	 * two are joined, and what is written goes on from there. The editor takes in only what differs.
	 */
	private rebase(base: string, text: string) {
		if (this.draft.body != null) this.draft.body = mergeText(base, this.draft.body, text);
	}

	setBody(body: string) {
		this.draft.body = body;
		this.schedule();
	}

	setTitle(title: string) {
		this.typedTitle = title;
		this.draft.title = title;
		this.schedule();
	}

	commitTitle() {
		this.typedTitle = null;
		void this.flush();
		this.compute();
	}

	/**
	 * Its name (Rename, in its menu): never shown over a note's text, it is the file's when the note is saved, and how
	 * Search and the lists call it. Left empty, it is taken from the text again and follows it.
	 */
	async rename(name: string) {
		this.setTitle(name);
		this.typedTitle = null;
		await this.flush();
	}

	/** Leaving the editor: what was written is saved, and its #tags and &project settle. */
	async finishEditing() {
		this.typedTitle = null;
		if (!(await this.flush())) return false;
		if (this.dirty && this.draft.body == null && this.draft.title == null) {
			this.dirty = false;
			await this.app.notes.commit(this.id);
		}
		return true;
	}

	private schedule() {
		this.dirty = true;
		if (this.timer) clearTimeout(this.timer);
		this.timer = setTimeout(() => void this.flush(), SAVE_DELAY);
		this.compute();
	}

	/** Serialize writes so a title-only edit cannot write an older body back over the last keys. */
	async flush(): Promise<boolean> {
		if (this.timer) clearTimeout(this.timer);
		this.timer = null;
		while (this.inFlight) {
			if (!(await this.inFlight)) return false;
		}
		const n = this.note;
		const d = this.draft;
		if (!n || (d.body == null && d.title == null)) return true;
		this.draft = {};
		this.saving = d;
		this.inFlight = this.save(n, d).finally(() => {
			this.inFlight = null;
			this.saving = null;
			this.compute();
		});
		return this.inFlight;
	}

	private async save(n: Note, d: { title?: string; body?: string }): Promise<boolean> {
		const written = this.written(n, d);
		try {
			const saved = await this.app.notes.update({ ...n, ...written }, n);
			if (saved) {
				if (this.note) this.note = { ...this.note, title: saved.title, body: saved.body };
				// changed elsewhere in the meantime, it was saved joined with that: the keys typed since go on from there
				this.rebase(written.body, saved.body);
				this.saveFailed = false;
				dropDraft(localDrafts(), this.id, written);
				return true;
			}
		} catch {
			// A refused write has the same recovery path as a missing acknowledgement.
		}
		this.draft = { ...d, ...this.draft };
		if (this.note) this.rebase(n.body, this.note.body);
		this.saveFailed = true;
		this.journal();
		return false;
	}

	async archive(archived: boolean) {
		if (!(await this.flush())) return false;
		await this.app.notes.archive(this.id, archived);
		return true;
	}

	async delete(): Promise<number | null> {
		if (!(await this.flush())) return null;
		this.draft = {};
		this.dirty = false;
		dropDraft(localDrafts(), this.id);
		return this.app.notes.delete(this.id);
	}

	async toggleTodo(line: number) {
		if (!(await this.flush())) return;
		const n = this.note;
		if (n) await this.app.notes.toggleTodo({ ...n, body: this.draft.body ?? this.saving?.body ?? n.body }, line);
	}

	/** Puts the note in project [project], or in none. */
	async setProject(project: ProjectId | null) {
		if (!(await this.flush())) return;
		const n = this.note;
		if (n && n.projectId !== project)
			void this.app.notes.update({ ...n, projectId: project }, n);
	}

	/** The note as a Markdown file; in a zip with its pictures, if any. */
	async exportFile(): Promise<SavedFile | null> {
		const n = this.note;
		if (!n) return null;
		const project = this.projects.find((p) => p.id === n.projectId);
		const { bundleNote } = await import('$lib/data/transfer/NoteBundle');
		return bundleNote(noteFileName(n), noteMarkdown(n, project?.name), (file) => this.app.attachments.bytes(file));
	}

	private scheduled = false;

	/** A burst of changes (the three flows at start, a save and its echo) draws once. */
	private compute() {
		if (this.scheduled) return;
		this.scheduled = true;
		queueMicrotask(() => {
			this.scheduled = false;
			this.computeNow();
		});
	}

	private computeNow() {
		// the note, its project, when it was edited
		if (this.seen !== 0b111 || this.discarded) return;
		const n = this.note;
		if (!n) {
			this.uiState = { ...this.uiState, loaded: true, missing: true, note: null };
			return;
		}
		const body = this.draft.body ?? this.saving?.body ?? n.body;
		const bodyEdited = this.draft.body != null || this.saving?.body != null;
		const h1 = leadingH1Title(body);
		const written = this.draft.title ?? this.saving?.title ?? (this.typedTitle != null && this.typedTitle.trim() === n.title ? this.typedTitle : null);
		const followed = bodyEdited ? followedH1(n.title, n.body, body) : null;
		const title = written ?? followed ?? (n.title === 'New note' || (this.fresh && bodyEdited && hasAutoTitle(n)) ? (h1 ?? autoTitle(body)) : n.title);
		const auto = written == null ? hasAutoTitle(n) : written.trim() === '';
		const today = this.app.clock.today();
		const edited = editedLabel(this.edits.get(n.id) ?? null, this.app.clock.nowMs(), today) ?? (n.createdAt ? createdLabel(n.createdAt, today) : null) ?? '';
		this.uiState = {
			loaded: true,
			missing: false,
			saveFailed: this.saveFailed,
			note: n,
			body,
			title,
			autoTitle: auto,
			leadingH1: h1 != null && title.trim() === h1,
			project: this.projects.find((p) => p.id === n.projectId) ?? null,
			edited,
			textTitle: autoTitle(body),
			projects: this.projects
		};
	}
}
