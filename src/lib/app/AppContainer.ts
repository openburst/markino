import { StateFlow } from '$lib/data/Flow';
import type { AttachmentRepository } from '$lib/data/attachments/AttachmentRepository';
import { BrowserAttachmentRepository } from '$lib/data/attachments/local/BrowserAttachmentRepository';
import { database, type Database } from '$lib/data/local/Database';
import { LocalStore } from '$lib/data/local/LocalStore';
import type { OpenResult } from '$lib/data/local/protocol';
import type { NoteRepository } from '$lib/data/notes/NoteRepository';
import { SqliteNoteRepository } from '$lib/data/notes/local/SqliteNoteRepository';
import type { ProjectRepository } from '$lib/data/projects/ProjectRepository';
import { SqliteProjectRepository } from '$lib/data/projects/local/SqliteProjectRepository';
import type { SettingsRepository } from '$lib/data/settings/SettingsRepository';
import { SqliteSettingsRepository } from '$lib/data/settings/local/SqliteSettingsRepository';
import type { SpaceRepository } from '$lib/data/spaces/SpaceRepository';
import { SqliteSpaceRepository } from '$lib/data/spaces/local/SqliteSpaceRepository';
import { dayClock, systemClock, type Clock } from '$lib/data/time/Clock';
import type { TransferRepository } from '$lib/data/transfer/TransferRepository';
import { SqliteTransferRepository } from '$lib/data/transfer/local/SqliteTransferRepository';
import type { TrashRepository } from '$lib/data/trash/TrashRepository';
import { SqliteTrashRepository } from '$lib/data/trash/local/SqliteTrashRepository';
import { desktop } from '$lib/desktop/desktop';
import { parseIsoDate } from '$lib/logic/time';

/**
 * One instance of each repository, the clock and the database, wired once. ViewModels get what they need from here;
 * nobody else builds a repository.
 */
export interface AppContainer {
	db: Database;
	clock: Clock;
	notes: NoteRepository;
	/** The one space everything is in: null until the first start has named it. */
	space: SpaceRepository;
	projects: ProjectRepository;
	settings: SettingsRepository;
	trash: TrashRepository;
	transfer: TransferRepository;
	/** The pictures added to the notes in this browser. */
	attachments: AttachmentRepository;
	/** Where the data is kept, once the database is open. */
	ready: Promise<OpenResult>;
	/** The desktop app: why its folder and the notes aren't in step, or null. */
	vaultProblem: StateFlow<string | null>;
}

/** A fixed day for the demo and the tests: `?today=2026-11-04`, kept for the tab. */
function clockFromUrl(): Clock {
	try {
		const param = new URL(location.href).searchParams.get('today');
		if (param) sessionStorage.setItem('markino.today', param);
		const day = parseIsoDate(param ?? sessionStorage.getItem('markino.today'));
		if (day != null) return dayClock(day);
	} catch {
		// no storage (a private window): the real day
	}
	return systemClock;
}

let container: AppContainer | null = null;

export function app(): AppContainer {
	if (container) return container;
	const db = database();
	const clock = clockFromUrl();
	const store = new LocalStore(db, clock);
	const projects = new SqliteProjectRepository(store);
	const notes = new SqliteNoteRepository(store, projects);
	const trash = new SqliteTrashRepository(store);
	const attachments = new BrowserAttachmentRepository(store);
	const ready = (async () => {
		const info = await db.info();
		void trash.dropOld();
		// ask the browser to keep the data even when the disk fills up
		if (info.storage === 'opfs-sahpool') void navigator.storage?.persist?.().catch(() => false);
		return info;
	})();
	// what no note shows any more, once the app is at rest; one tab does it
	db.onLeader(() => void setTimeout(() => void attachments.forgetUnused().catch(() => 0), 30_000));
	container = {
		db,
		clock,
		notes,
		space: new SqliteSpaceRepository(store),
		projects,
		settings: new SqliteSettingsRepository(store),
		trash,
		transfer: new SqliteTransferRepository(store, notes, projects, attachments),
		attachments,
		ready,
		vaultProblem: new StateFlow<string | null>(null)
	};
	// the desktop app with a folder: its files and the notes are kept the same by the window that holds the database
	const made = container;
	if (desktop?.folder) {
		const computer = desktop;
		db.onLeader(
			() =>
				void ready
					.then(async () => (await import('./openVault')).openVault(made, store, computer))
					.catch((e) => (made.vaultProblem.value = String((e as Error)?.message ?? e)))
		);
	}
	return container;
}
