import type { AppContainer } from '$lib/app/AppContainer';
import type { NoteCount } from '$lib/data/notes/Note';
import type { Project } from '$lib/data/projects/Project';
import { DEFAULT_SETTINGS, type AppSettings } from '$lib/data/settings/AppSettings';
import type { Space } from '$lib/data/spaces/Space';

/** A project as the folder it is, with how many notes are in it. */
export interface ProjectFolder extends Project {
	count: number;
}

export interface ShellUiState {
	loaded: boolean;
	/** 'memory' when the browser can't keep the data (a private window). */
	storage: 'opfs-sahpool' | 'memory' | null;
	error: string | null;
	settings: AppSettings;
	/** The space everything is in; null at the first start, which asks for its name. */
	space: Space | null;
	projects: ProjectFolder[];
	/** The notes in no project, and all of them: out of the archive. */
	loose: number;
	total: number;
}

/** The frame of every screen: the space, its projects with their counts, and the settings. */
export class ShellViewModel {
	uiState = $state.raw<ShellUiState>({
		loaded: false,
		storage: null,
		error: null,
		settings: DEFAULT_SETTINGS,
		space: null,
		projects: [],
		loose: 0,
		total: 0
	});

	private noteCounts: NoteCount[] = [];
	private space: Space | null = null;
	private projects: Project[] = [];
	private settings: AppSettings = DEFAULT_SETTINGS;
	private got = { noteCounts: false, space: false, projects: false, settings: false };
	private readonly stops: (() => void)[] = [];

	constructor(app: AppContainer) {
		app.ready.then(
			(info) => this.set({ storage: info.storage }),
			(e) => this.set({ error: String(e?.message ?? e) })
		);
		// the counts come from the database as counts: the frame doesn't wait for the notes
		this.stops.push(
			app.settings.observeSettings().subscribe((v) => this.got1('settings', () => (this.settings = v))),
			app.space.observeSpace().subscribe((v) => this.got1('space', () => (this.space = v))),
			app.projects.observeProjects().subscribe((v) => this.got1('projects', () => (this.projects = v))),
			app.notes.observeNoteCounts().subscribe((v) => this.got1('noteCounts', () => (this.noteCounts = v)))
		);
	}

	dispose() {
		this.stops.forEach((s) => s());
	}

	private got1(key: keyof ShellViewModel['got'], assign: () => void) {
		assign();
		this.got[key] = true;
		this.recompute();
	}

	private set(patch: Partial<ShellUiState>) {
		this.uiState = { ...this.uiState, ...patch };
	}

	private recompute() {
		if (!Object.values(this.got).every(Boolean)) return;
		const counts = new Map(this.noteCounts.map((c) => [c.project, c.count]));
		const projects = this.projects.map((p) => ({ ...p, count: counts.get(p.id) ?? 0 }));
		const total = this.noteCounts.reduce((sum, c) => sum + c.count, 0);
		this.set({
			loaded: true,
			settings: this.settings,
			space: this.space,
			projects,
			// a note whose project isn't there (an import gone wrong) is a loose one
			loose: total - projects.reduce((sum, p) => sum + p.count, 0),
			total
		});
	}
}
