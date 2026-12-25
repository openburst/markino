import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { expect, type Page } from '@playwright/test';

/** The design's day: Wednesday 4 November 2026. */
export const TODAY = '2026-11-04';

/** The space of the tests. */
export const SPACE = 'Personal';

/** The first page of Markino, waiting for the name of the space. */
export const welcome = (page: Page) => page.getByRole('dialog', { name: 'Welcome to Markino' });

/** A new start in this browser context: the space is named, with the notes of notes.json in four projects (or empty). */
export async function start(page: Page, notes = true) {
	await page.goto(`/notes?today=${TODAY}`);
	await expect(welcome(page)).toBeVisible();
	await page.getByLabel('Name your space').fill(SPACE);
	if (notes) {
		const chooser = page.waitForEvent('filechooser');
		await page.getByRole('button', { name: 'Restore a backup…' }).click();
		await (await chooser).setFiles(join(process.cwd(), 'tests', 'notes.json'));
	} else await page.getByRole('button', { name: 'Start empty' }).click();
	await expect(welcome(page)).toBeHidden();
	await expect(page.locator('[data-page-scroll]')).toBeVisible();
	await expect(page.locator('h1').first()).toHaveText(SPACE);
}

/** A new note (N), its page open to be written in, nothing in it yet. */
export async function blankNote(page: Page) {
	// N does nothing until the page has started: pressed again until its page is there
	await expect(async () => {
		if (!/\/note\/[^?]+\?new=1/.test(page.url())) await page.keyboard.press('n');
		await expect(page.locator('.cm-content')).toBeFocused({ timeout: 2_000 });
	}).toPass();
}

/** A new note with [text], open to be written in, the cursor at its end. */
export async function newNote(page: Page, text: string) {
	await blankNote(page);
	await setNote(page, text);
	await expect(page.getByRole('textbox', { name: 'Note title' }).and(page.locator('[value="New note"]'))).toHaveCount(0);
}

/**
 * The dataset of docs/WEB.md (2,000 notes), made once; with it, the heavy notes alone, and 3,000 long notes (realistic,
 * about 15 MB of text).
 */
export function datasetPath(name: 'dataset' | 'heavy-notes' | 'realistic' = 'dataset'): string {
	const dir = join(process.cwd(), 'tests', '.cache');
	const path = join(dir, `${name}.json`);
	if (!existsSync(path)) execFileSync('node', ['scripts/gen-dataset.mjs', join(dir, 'dataset.json')], { stdio: 'inherit' });
	return path;
}

/** Imports [file] from Settings, as a user would: it is added to what is there. */
export async function restoreBackup(page: Page, file: string) {
	await page.goto('/settings');
	const chooser = page.waitForEvent('filechooser');
	await page.getByRole('button', { name: 'Import a backup…' }).click();
	await (await chooser).setFiles(file);
	await page.getByRole('button', { name: 'Import', exact: true }).click();
	await expect(page.getByText(/Added \d+ notes?/)).toBeVisible({ timeout: 60_000 });
}

/** The note open on the page, shown: unlocked or locked. */
const noteLock = (page: Page) => page.getByRole('button', { name: /^(Unlock to write|Lock: read only)$/ });

/**
 * The open note to be written in (a note opens written, Live, unless it was locked):
 * unlocked, its text there.
 */
export async function unlockNote(page: Page) {
	await expect(noteLock(page)).toBeVisible();
	const unlock = page.getByRole('button', { name: 'Unlock to write' });
	if (await unlock.isVisible()) await unlock.click();
	await expect(page.locator('.cm-content')).toBeVisible();
}

/** The open note locked: only read, in the same editor (.preview), which can't be written in. */
export async function lockNote(page: Page) {
	await page.getByRole('button', { name: 'Lock: read only' }).click();
	await expect(page.getByRole('button', { name: 'Unlock to write' })).toBeVisible();
	await expect(page.locator('.cm-content')).toHaveAttribute('contenteditable', 'false');
}

/** The open note written as Markdown, its marks as they are written (⋯ → Markdown): kept for it in this browser. */
export async function markdownMode(page: Page) {
	await expect(noteLock(page)).toBeVisible();
	await page.getByRole('button', { name: 'More', exact: true }).click();
	await page.getByRole('menuitemradio', { name: /^Markdown/ }).click();
	await expect(page.locator('.cm-content')).toBeVisible();
}

/** A new start with one note, "Field notes", with [body] under its title, open to be written in. */
export async function openNewNote(page: Page, body: string) {
	await start(page, false);
	await newNote(page, 'Field notes\n\n' + body);
	await expect(page.getByRole('article', { name: 'Field notes' })).toBeVisible();
}

interface EditorView {
	state: { doc: { toString(): string; length: number } };
	focus(): void;
	dispatch(spec: object): void;
}
type EditorDom = HTMLElement & { cmTile: { root: { view: EditorView } } };

/** The open note's text as it is written, pictures' hashes as "#" and a letter: "a" for the first. */
export async function noteText(page: Page): Promise<string> {
	const text = await page.locator('.cm-content').evaluate((el) => (el as EditorDom).cmTile.root.view.state.doc.toString());
	const seen: string[] = [];
	return text.replace(/[0-9a-f]{64}/g, (h) => {
		if (!seen.includes(h)) seen.push(h);
		return '#' + String.fromCharCode(97 + seen.indexOf(h));
	});
}

/** The open note's text is [text], with the cursor where it has "¦" (its end without one), as if it had been written. */
export async function setNote(page: Page, text: string) {
	const at = text.indexOf('¦');
	const doc = at < 0 ? text : text.slice(0, at) + text.slice(at + 1);
	await page.locator('.cm-content').evaluate(
		(el, [doc, at]) => {
			const { view } = (el as EditorDom).cmTile.root;
			view.focus();
			view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: doc }, selection: { anchor: at } });
		},
		[doc, at < 0 ? doc.length : at] as const
	);
}

/** Pastes in the note's editor what another program copied: the text by its type ("text/plain"), or a PNG picture. */
export async function pasteIn(page: Page, copied: Record<string, string>, png?: number[]) {
	await page.locator('.cm-content').evaluate((el, [copied, png]) => {
		const clipboardData = new DataTransfer();
		for (const [type, text] of Object.entries(copied)) clipboardData.setData(type, text);
		if (png) clipboardData.items.add(new File([new Uint8Array(png)], 'p.png', { type: 'image/png' }));
		const paste = new ClipboardEvent('paste', { bubbles: true, cancelable: true });
		// given to the event as it is made, Firefox leaves it out
		Object.defineProperty(paste, 'clipboardData', { value: clipboardData });
		el.dispatchEvent(paste);
	}, [copied, png] as const);
}
