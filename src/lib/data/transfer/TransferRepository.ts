import type { SpaceId } from '$lib/data/ids';
import type { ImportFile } from './NoteImport';

export interface ImportSummary {
	notes: number;
	projects: number;
}

export interface ImportedNotes {
	notes: number;
	pictures: number;
	/** Pictures the notes show that weren't with them, or that the browser can't read. */
	missing: number;
}

/** Whole data in and out: backups and note files. */
export interface TransferRepository {
	/** A full backup's JSON, settings included. */
	exportBackup(): Promise<string>;
	/**
	 * Adds a backup to what is here (ImportBackup.ts): projects join by name, nothing here changes or goes, nothing
	 * already here is added twice. The demo is a backup too.
	 */
	importBackup(text: string): Promise<ImportSummary>;
	/** Replaces everything with a backup (an automatic one: back to that day, preferences included). */
	restoreBackup(text: string): Promise<ImportSummary>;
	/** Every note as its own Markdown file, in a zip, with the pictures they show; [missing] weren't in this browser. */
	exportNotes(): Promise<{ bytes: Uint8Array; missing: number }>;
	/** Notes from .md, .markdown and .txt files, folders or zips of them, into [space], with the pictures they show. */
	importNotes(files: readonly ImportFile[], space: SpaceId): Promise<ImportedNotes>;
	/** Erases everything: a new start, which asks for the space's name. */
	eraseAll(): Promise<void>;
}
