import { app } from '$lib/app/AppContainer';

/**
 * Runs before the first page is drawn: the database worker starts, and the queries the first screen needs leave now,
 * while the page's code is still loading (the threshold is the first list with its data in under a second). The
 * frame needs the counts, not the notes.
 */
export function init() {
	const a = app();
	const keep = () => {};
	a.settings.observeValues().subscribe(keep);
	a.space.observeSpace().subscribe(keep);
	a.projects.observeProjects().subscribe(keep);
	a.notes.observeNoteCounts().subscribe(keep);
	a.notes.observeNoteHeaders().subscribe(keep);
	a.notes.observeEdits().subscribe(keep);
}
