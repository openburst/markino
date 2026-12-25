import { getContext, setContext } from 'svelte';
import type { AppContainer } from '$lib/app/AppContainer';
import type { ProjectId } from '$lib/data/ids';
import type { Scope } from './navigation';
import type { NotesViewModel } from './notes/NotesViewModel.svelte';
import type { ShellViewModel } from './shell/ShellViewModel.svelte';

/** What every screen gets from the frame: the repositories, and the frame's own actions. */
export interface Shell {
	app: AppContainer;
	vm: ShellViewModel;
	/** The model of Notes: one for the app's life, made the first time a list is shown. */
	notesList(): NotesViewModel;
	/** A new note, in the folder shown: its page opens at once, ready to be written. */
	newNote(): void;
	/** Asks for the name of a new project; [onmade] gets it, else its page opens. */
	newProject(onmade?: (id: ProjectId) => void): void;
	/** A message at the bottom, with an action ([undo], called [label], Undo unless told) when given. */
	toast(message: string, undo?: () => void | Promise<void>, label?: string): void;
	/** The folder of the page shown, when its address doesn't say it (a note's): where a new note goes. */
	within(scope: Scope): void;
}

const KEY = Symbol('markino.shell');

export function provideShell(shell: Shell) {
	setContext(KEY, shell);
}

export function shell(): Shell {
	return getContext<Shell>(KEY);
}
