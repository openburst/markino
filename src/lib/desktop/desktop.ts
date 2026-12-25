import type { VaultDisk } from '$lib/data/vault/VaultDisk';

/** The computer, as the desktop app shows it to the page (desktop/preload.cjs). */
export interface Desktop {
	/** The folder of the notes; null before one is chosen. */
	folder: string | null;
	/** The space's name the folder says. */
	name: string | null;
	/** The demo was asked for, and isn't in yet. */
	demo: boolean;
	/** Where a new folder of notes is made. */
	base: string;
	disk: VaultDisk;
	/** A folder chosen in the computer's dialog; null when none is. */
	chooseFolder(): Promise<string | null>;
	/** Opens Markino on a folder: [folder] one just chosen, or null for one named after the space, under [base]. */
	start(options: { name: string; folder: string | null; demo: boolean }): Promise<void>;
	showFolder(): Promise<void>;
	/** Chooses another folder, and opens Markino on it. */
	changeFolder(): Promise<void>;
	demoTaken(): Promise<void>;
	onDiskChange(changed: () => void): () => void;
	/** [save] is waited for before the window closes. */
	onClosing(save: () => Promise<void>): void;
}

/** Null in a browser. */
export const desktop: Desktop | null = (globalThis as { markino?: Desktop }).markino ?? null;
