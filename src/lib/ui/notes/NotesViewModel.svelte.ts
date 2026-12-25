import type { AppContainer } from '$lib/app/AppContainer';
import { newSavedFilterId, type NoteId } from '$lib/data/ids';
import type { NoteHeader } from '$lib/data/notes/Note';
import type { Project } from '$lib/data/projects/Project';
import {
	appliesHere,
	encodeSavedFilters,
	readSavedFilters,
	sameFilters,
	SAVED_NOTE_FILTERS,
	withFilter,
	withoutFilter,
	type SavedNoteFilter,
	type SavedNoteFilters
} from '$lib/data/settings/SavedNoteFilters';
import { first } from '$lib/data/Flow';
import type { Space } from '$lib/data/spaces/Space';
import { anyBesidesProject, anyNoteFilter, NO_NOTE_FILTERS, NO_PROJECT, noteMatches, type NoteContent, type NoteFilters } from '$lib/logic/notes/NoteFilters';
import { ALL, type Scope } from '$lib/ui/navigation';
import { recentNotes } from './recentNotes';

export interface NoteQuick {
	archived: boolean;
	/** The templates instead of the notes (Notes → Templates). */
	templates?: boolean;
	tag: string | null;
	content: NoteContent;
	/** The space's folders (Loose, then each project), rather than every note. */
	folders?: boolean;
}

export interface NotesUiState {
	loaded: boolean;
	title: string;
	subtitle: string;
	notes: NoteHeader[];
	projects: Map<string, Project>;
	tags: string[];
	space: Space | null;
	/** The space's folders are shown in place of its notes. */
	folders: boolean;
	quick: NoteQuick;
	/** The filters as they are applied: what a kept one keeps of them. */
	filters: NoteFilters;
	/** The filters the user kept, without those on a tag nothing here has; and the one that is applied, if any is. */
	saved: SavedNoteFilter[];
	applied: SavedNoteFilter | null;
	/** Every filter kept, those not shown here too (Filters renames and deletes them); a name is there once. */
	allSaved: SavedNoteFilter[];
	savedNames: string[];
	edits: Map<NoteId, number>;
}

/** Where a list was scrolled to, for the way back to it: the offset and the rows' measured sizes. */
export interface NotesScroll {
	/** The list it belongs to: its address (kind, scope and filters). */
	key: string;
	offset: number;
	measurements: unknown[];
}

const NO_QUICK: NoteQuick = { archived: false, tag: null, content: 'Any' };

/**
 * Notes: the space with its folders, or the notes of a folder by last change. The frame keeps one for the app's life, so
 * opening a note and coming back finds the list as it was; while no list is shown it works out nothing, and only notes
 * what changed.
 */
export class NotesViewModel {
	uiState = $state.raw<NotesUiState>({
		loaded: false,
		title: '',
		subtitle: '',
		notes: [],
		projects: new Map(),
		tags: [],
		space: null,
		folders: false,
		quick: NO_QUICK,
		filters: NO_NOTE_FILTERS,
		saved: [],
		applied: null,
		allSaved: [],
		savedNames: [],
		edits: new Map()
	});

	/** Where the list shown last was scrolled to, kept here by the screen when it goes. */
	scroll: NotesScroll | null = null;

	private notes: NoteHeader[] = [];
	private space: Space | null = null;
	private projects: Project[] = [];
	private edits = new Map<NoteId, number>();
	private saved: SavedNoteFilters = [];
	private savedText = '';
	private scope: Scope = ALL;
	private quick: NoteQuick = NO_QUICK;
	private seen = 0;
	private readonly stops: (() => void)[] = [];
	/** The checklist filter asked of the worker, and the notes that match it once it answers. */
	private content: NoteContent = 'Any';
	private contentMatches: Set<NoteId> | null = null;
	private stopContent: (() => void) | null = null;
	/** The screen showing the list, if one is: one may come before the one before it has gone. */
	private shownBy: object | null = null;
	private dirty = true;

	constructor(private readonly app: AppContainer) {
		const got = (bit: number, assign: () => void) => {
			assign();
			this.seen |= 1 << bit;
			this.changed();
		};
		this.stops.push(
			app.notes.observeNoteHeaders().subscribe((v) => got(0, () => (this.notes = v))),
			app.space.observeSpace().subscribe((v) => got(1, () => (this.space = v))),
			app.projects.observeProjects().subscribe((v) => got(2, () => (this.projects = v))),
			app.notes.observeEdits().subscribe((v) => got(3, () => (this.edits = v))),
			// every preference is in there: only this one's change is the list's
			app.settings.observeValues().subscribe((rows) => {
				const text = rows[SAVED_NOTE_FILTERS] ?? '';
				if (text === this.savedText) return;
				this.savedText = text;
				this.saved = readSavedFilters(text).filter((f) => anyBesidesProject(f.filters));
				this.changed();
			})
		);
	}

	dispose() {
		this.stops.forEach((s) => s());
		this.stopContent?.();
	}

	/**
	 * A list screen ([by]) shows the notes in [scope] with [quick]: the cards are worked out now, and again on each change.
	 */
	show(by: object, scope: Scope, quick: NoteQuick) {
		this.shownBy = by;
		this.scope = scope;
		this.quick = quick;
		this.watchContent(quick.content);
		this.dirty = true;
		this.compute();
	}

	/** The screen [by] has gone (a note is open): changes wait until a list is shown again. */
	hide(by: object) {
		if (this.shownBy !== by) return;
		this.shownBy = null;
		// the checklist filter reads every text after each change: not while nobody sees it
		this.watchContent('Any');
	}

	/** Keeps the filters applied now as [name], in the place of the one with that name. */
	saveFilter(name: string) {
		const filter: SavedNoteFilter = { id: newSavedFilterId(), name, filters: this.uiState.filters };
		return this.updateSaved((all) => withFilter(all, filter));
	}

	renameFilter(id: string, name: string) {
		return this.updateSaved((all) => {
			const filter = all.find((f) => f.id === id);
			return filter ? withFilter(all, { ...filter, name }) : all;
		});
	}

	/** Returns the way back: the filter in the place it had. */
	async deleteFilter(id: string): Promise<(() => Promise<void>) | null> {
		let at = -1;
		let filter: SavedNoteFilter | undefined;
		await this.updateSaved((all) => {
			at = all.findIndex((f) => f.id === id);
			filter = all[at];
			return withoutFilter(all, id);
		});
		const gone = filter;
		return gone ? () => this.updateSaved((all) => withFilter(all, gone, at)) : null;
	}

	/** [change] on what is kept now, which another tab may have changed. */
	private async updateSaved(change: (all: SavedNoteFilters) => SavedNoteFilters): Promise<void> {
		const rows = await first(this.app.settings.observeValues());
		await this.app.settings.setValues({ [SAVED_NOTE_FILTERS]: encodeSavedFilters(change(readSavedFilters(rows[SAVED_NOTE_FILTERS]))) });
	}

	private watchContent(content: NoteContent) {
		if (content === this.content && (content === 'Any' || this.stopContent)) return;
		this.stopContent?.();
		this.stopContent = null;
		this.content = content;
		this.contentMatches = null;
		if (content === 'Any') return;
		this.stopContent = this.app.notes.observeContentMatches(content).subscribe((ids) => {
			this.contentMatches = ids;
			this.changed();
		});
	}

	private changed() {
		this.dirty = true;
		if (this.shownBy) this.compute();
	}

	private compute() {
		if (!this.dirty || this.seen !== 0b1111) return;
		// a checklist filter waits for the worker's answer: the list doesn't show every note in the meantime
		if (this.content !== 'Any' && this.contentMatches == null) return;
		this.dirty = false;
		const project = this.projects.find((p) => p.id === this.scope.project) ?? null;
		const loose = this.scope.loose === true;
		const filters: NoteFilters = {
			...NO_NOTE_FILTERS,
			project: project?.id ?? (loose ? NO_PROJECT : null),
			tag: this.quick.tag,
			content: this.content
		};
		const matches = this.contentMatches;
		const templates = this.quick.templates === true;
		const archived = this.quick.archived;
		const kind = this.notes.filter((n) => (templates ? n.type === 'template' : n.type !== 'template' && n.archived === archived));
		// the templates have their library: the filters of a project and a tag, none of the notes' others
		const shown = templates
			? kind.filter((n) => noteMatches({ ...NO_NOTE_FILTERS, project: filters.project, tag: filters.tag }, { ...n, type: 'note' }))
			: kind.filter((n) => noteMatches(filters, n, (x) => matches?.has(x.id) ?? true));
		const tags = new Map<string, string>();
		for (const n of kind) for (const t of n.filterTags) if (!tags.has(t.toLowerCase())) tags.set(t.toLowerCase(), t);
		const saved = this.saved.filter((f) => appliesHere(f, [...tags.values()]));
		const folders = !!this.quick.folders && !templates && !archived && !anyNoteFilter(filters);
		/** The folder the list is of, inside the space. */
		const folder = project ? project.name : loose ? 'Loose' : null;
		const space = this.space?.name ?? '';
		const counted = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
		const title = templates ? 'Templates' : archived ? 'Archive' : (folder ?? (folders ? space : 'All notes'));
		const where = folders ? counted(this.projects.length, 'project') : folder && (templates || archived) ? folder : space;
		this.uiState = {
			loaded: true,
			title,
			subtitle: `${counted(shown.length, templates ? 'template' : 'note')}${where ? ` · ${where}` : ''}`,
			notes: recentNotes(shown, this.edits),
			projects: new Map(this.projects.map((p) => [p.id, p])),
			tags: [...tags.values()].sort((a, b) => a.localeCompare(b)),
			space: this.space,
			folders,
			quick: this.quick,
			filters,
			saved,
			applied: saved.find((f) => sameFilters(f.filters, filters)) ?? null,
			allSaved: [...this.saved],
			savedNames: this.saved.map((f) => f.name),
			edits: this.edits
		};
	}
}
