import type { AppContainer } from '$lib/app/AppContainer';
import { DEFAULT_SETTINGS, type AppSettings } from '$lib/data/settings/AppSettings';
import type { ImportSummary } from '$lib/data/transfer/TransferRepository';
import { isoDate } from '$lib/logic/time';
import { forgetModes } from '$lib/ui/notes/noteModes';
import { forgetPlaces } from '$lib/ui/notes/notePlace';

export interface StorageInfo {
	where: string;
	persisted: boolean | null;
	usage: number | null;
	leader: boolean;
	sqlite: string;
}

export interface SettingsUiState {
	settings: AppSettings;
	storage: StorageInfo | null;
}

/** Settings: the preferences, data in and out. The space's name and colour go straight to its repository. */
export class SettingsViewModel {
	uiState = $state.raw<SettingsUiState>({ settings: DEFAULT_SETTINGS, storage: null });
	private readonly stop: () => void;

	constructor(private readonly app: AppContainer) {
		this.stop = app.settings.observeSettings().subscribe((settings) => (this.uiState = { ...this.uiState, settings }));
		void this.loadStorage();
	}

	dispose() {
		this.stop();
	}

	private async loadStorage() {
		const info = await this.app.ready;
		const persisted = (await navigator.storage?.persisted?.().catch(() => null)) ?? null;
		const estimate = await navigator.storage?.estimate?.().catch(() => null);
		this.uiState = {
			...this.uiState,
			storage: {
				where: info.storage === 'opfs-sahpool' ? "This browser's private storage (OPFS)" : 'Memory only: gone when the window closes',
				persisted,
				usage: estimate?.usage ?? null,
				leader: this.app.db.isLeader,
				sqlite: info.sqlite
			}
		};
	}

	async askPersistence() {
		await navigator.storage?.persist?.().catch(() => false);
		await this.loadStorage();
	}

	update(change: (s: AppSettings) => AppSettings) {
		return this.app.settings.update(change);
	}

	async backup(): Promise<{ name: string; text: string }> {
		return { name: `markino-backup-${isoDate(this.app.clock.today())}.json`, text: await this.app.transfer.exportBackup() };
	}

	/** A backup added to what is here. */
	restore(text: string): Promise<ImportSummary> {
		return this.app.transfer.importBackup(text);
	}

	async loadDemo(): Promise<ImportSummary> {
		return this.app.transfer.importBackup((await import('../../../../demo/markino-demo.json?raw')).default);
	}

	async exportNotes(): Promise<{ name: string; bytes: Uint8Array; missing: number }> {
		return { name: `markino-notes-${isoDate(this.app.clock.today())}.zip`, ...(await this.app.transfer.exportNotes()) };
	}

	/** Everything here goes: Markino starts again, asking for a space. */
	async erase() {
		// where its notes were left, and how they were shown, go with them
		forgetPlaces();
		forgetModes();
		await this.app.transfer.eraseAll();
		await this.app.attachments.forgetAll();
	}
}
