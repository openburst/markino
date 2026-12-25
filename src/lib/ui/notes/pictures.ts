import { getContext, setContext } from 'svelte';
import type { AppContainer } from '$lib/app/AppContainer';
import { cachedPicture } from '$lib/data/attachments/PictureCache';
import { imageHash } from '$lib/logic/notes/noteImages';

/*
 * The pictures a note's page shows, from the ones kept in this browser. One that isn't here (its file wasn't with an
 * imported note) is its room and its caption.
 */

/** 'waiting' while it is being read; 'none' when this browser hasn't it. */
export type PictureState = { kind: 'here'; url: string } | { kind: 'waiting' } | { kind: 'none' };

/** In pixels. */
export interface PictureSize {
	width: number;
	height: number;
}

export interface NotePictures {
	/** Picture [file] ("<sha256>.webp") of the note. */
	load(file: string): Promise<PictureState>;
	/** What this page knows of it already: it is drawn in its place from the start, and nothing moves as it comes. */
	known(file: string): { shown: PictureState; size: PictureSize | null };
	/** Learns the sizes of [files], when this browser has them. */
	ready(files: string[]): Promise<void>;
}

const KEY = Symbol('markino-note-pictures');

/** The note's pictures, for what is drawn under this component. */
export function providePictures(app: AppContainer): NotePictures {
	return setContext<NotePictures>(KEY, {
		load: loadPicture,
		known(file) {
			const url = urls.get(file);
			return { shown: url ? { kind: 'here', url } : { kind: 'waiting' }, size: sizes.get(imageHash(file)) ?? null };
		},
		// only a help: without them a picture takes its room as it comes
		ready: (files) => learnSizes(app, files).catch(() => {})
	});
}

export function notePictures(): NotePictures | null {
	return getContext<NotePictures | undefined>(KEY) ?? null;
}

/** What a picture drawn out of the page's components needs (one in the note's editor, live.ts): [pictures], as context. */
export function picturesContext(pictures: NotePictures): Map<symbol, NotePictures> {
	return new Map([[KEY, pictures]]);
}

/** The sizes known, by hash: a file's name is its bytes, and its size never changes. */
const sizes = new Map<string, PictureSize>();

async function learnSizes(app: AppContainer, files: string[]): Promise<void> {
	const unknown = [...new Set(files.map(imageHash))].filter((h) => !sizes.has(h));
	// what a query takes, and what a note shows at most in one go: the others are asked as they are drawn
	const asked = unknown.slice(0, 400);
	if (asked.length === 0) return;
	const marks = asked.map(() => '?').join(', ');
	const { rows } = await app.db.query(
		`SELECT hash, width, height FROM attachments WHERE hash IN (${marks}) AND width > 0 AND height > 0`,
		asked
	);
	for (const [hash, width, height] of rows) sizes.set(String(hash), { width: Number(width), height: Number(height) });
}

/** Object URLs of the pictures shown in this page, and the loads on their way: one each, for the page's life. */
const urls = new Map<string, string>();
const loading = new Map<string, Promise<PictureState>>();

function loadPicture(file: string): Promise<PictureState> {
	const url = urls.get(file);
	if (url) return Promise.resolve({ kind: 'here', url });
	let p = loading.get(file);
	if (!p) {
		p = cachedPicture(file)
			.then((picture): PictureState => (picture ? shown(file, picture) : { kind: 'none' }))
			.finally(() => loading.delete(file));
		loading.set(file, p);
	}
	return p;
}

function shown(file: string, picture: Blob): PictureState {
	const url = urls.get(file) ?? URL.createObjectURL(picture);
	urls.set(file, url);
	return { kind: 'here', url };
}

/** The address of picture [file] if this page has shown it: what printing a note puts in its page. */
export function shownPicture(file: string): string | null {
	return urls.get(file) ?? null;
}
