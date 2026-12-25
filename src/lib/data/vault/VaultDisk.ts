/*
 * The folder of the notes, as the desktop app gives it to the page (desktop/disk.mjs does the work). Paths are from the
 * folder's top, with "/". A write, a move and a delete say what they expect to find, and do nothing when the file has
 * changed meanwhile: nothing another app wrote is ever written over unread.
 */

export interface Stamp {
	/** When the file was last written, epoch ms. */
	mtime: number;
	size: number;
}

export interface DiskFile extends Stamp {
	path: string;
}

/** What Markino keeps in the folder beside the notes (.markino/vault.json). */
export interface VaultMeta {
	space: string;
	/** The icon of each project, by its folder. */
	icons: Record<string, string>;
}

export interface VaultDisk {
	/** The Markdown files and the folders at the top; null when the folder isn't there (or isn't one of Markino's). */
	list(): Promise<{ folders: { name: string; empty: boolean }[]; files: DiskFile[] } | null>;
	/** The text of a file; null when it isn't there or isn't UTF-8. */
	read(path: string): Promise<string | null>;
	exists(path: string): Promise<boolean>;
	/** Writes a file, whole or not at all. [expect]: what it is now, null for none. null when it isn't so. */
	write(path: string, text: string, expect: Stamp | null): Promise<Stamp | null>;
	move(from: string, to: string, expect: Stamp): Promise<boolean>;
	/** To the computer's trash. */
	trash(path: string, expect: Stamp): Promise<boolean>;
	makeFolder(name: string): Promise<void>;
	renameFolder(from: string, to: string): Promise<boolean>;
	/** Takes away a folder with nothing of the user's in it. */
	removeFolder(name: string): Promise<boolean>;
	/** A picture of the notes in [folder] (its img/, or the top's). */
	readPicture(folder: string, file: string): Promise<Uint8Array | null>;
	writePicture(folder: string, file: string, bytes: Uint8Array): Promise<void>;
	readMeta(): Promise<VaultMeta | null>;
	writeMeta(meta: VaultMeta): Promise<void>;
}
