import type { AppContainer } from './AppContainer';
import { first } from '$lib/data/Flow';
import type { LocalStore } from '$lib/data/local/LocalStore';
import { VaultSync } from '$lib/data/vault/VaultSync';
import type { Desktop } from '$lib/desktop/desktop';

/** The desktop app's folder of notes, kept in step from now on. Run by the one window that holds the database. */
export async function openVault(app: AppContainer, store: LocalStore, desktop: Desktop): Promise<void> {
	// a folder opened for the first time: its space gets its name (and the demo, if asked for)
	if (!(await first(app.space.observeSpace()))) {
		if (desktop.demo) await app.transfer.importBackup((await import('../../../demo/markino-demo.json?raw')).default);
		await app.space.create(desktop.name ?? 'Notes');
	}
	if (desktop.demo) await desktop.demoTaken();
	const sync = new VaultSync({ store, notes: app.notes, projects: app.projects, disk: desktop.disk, pictures: app.attachments });
	sync.problem.subscribe((p) => (app.vaultProblem.value = p));
	sync.start((changed) => desktop.onDiskChange(changed));
	desktop.onClosing(async () => {
		// what an open note hasn't saved yet (NoteViewModel saves on this), then the files
		window.dispatchEvent(new Event('pagehide'));
		await new Promise((r) => setTimeout(r, 250));
		await sync.run();
	});
}
