import { expect, test } from '@playwright/test';
import { DRAFTS_KEY, textHash } from '../src/lib/ui/notes/draftJournal';
import { blankNote, newNote, TODAY, start, unlockNote } from './helpers';

/* What must never be lost, however the page goes. */

test.describe('Nothing written is lost', () => {
	test('the last keys typed in a note survive the tab closed at once', async ({ page, context }) => {
		await start(page);
		await page.goto('/notes');
		await page.locator('[data-note][aria-label="Passport renewal"]').click();
		await unlockNote(page);
		const editor = page.locator('.cm-content');
		await editor.click();
		await page.keyboard.press('Control+End');
		await page.keyboard.type('\nTyped just before closing', { delay: 0 });
		// closed well within the 350 ms the note waits after the last key
		await page.close();
		const again = await context.newPage();
		await again.goto('/notes');
		await again.locator('[data-note][aria-label="Passport renewal"]').click();
		await expect(again.locator('.pane')).toContainText('Typed just before closing');
	});

	test('a draft written down as a tab went, whose save never landed, goes into its note at the next start', async ({ page }) => {
		await start(page);
		await newNote(page, 'Journal\nFirst line');
		await expect(page.getByRole('article', { name: 'Journal' })).toBeVisible();
		const id = page.url().split('/note/')[1].split('?')[0];
		// what the page writes down when it goes, as if its save never reached the database
		const draft = { title: 'Journal', body: 'Journal\nFirst line\nThe keys of the last moment', baseTitle: 'Journal', baseBody: textHash('Journal\nFirst line'), at: Date.now() };
		await page.evaluate(([key, value]) => localStorage.setItem(key, value), [DRAFTS_KEY, JSON.stringify({ [id]: draft })] as const);
		await page.reload();
		await expect(page.locator('.pane')).toContainText('The keys of the last moment');
		await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), DRAFTS_KEY)).toBeNull();
		// and it stays: the database has it
		await page.reload();
		await expect(page.locator('.pane')).toContainText('The keys of the last moment');
	});

	test('a note just made, left at once with a reload, is in Notes with its last words', async ({ page }) => {
		await start(page, false);
		await blankNote(page);
		await page.keyboard.type('Written as the page went\nNot to be lost');
		// at once, while the note may still be on its way to the database (in Firefox it often is)
		await page.goto(`/notes?today=${TODAY}`);
		const card = page.locator('[data-note]').filter({ hasText: 'Written as the page went' });
		await expect(card).toBeVisible({ timeout: 15_000 });
		await card.click();
		await expect(page.locator('.pane')).toContainText('Not to be lost');
	});

	test('a draft older than its note is let go, and never takes the place of what is there', async ({ page }) => {
		await start(page);
		await page.goto('/notes');
		await page.locator('[data-note][aria-label="Passport renewal"]').click();
		await expect(page.getByRole('article', { name: 'Passport renewal' })).toBeVisible();
		const id = page.url().split('/note/')[1].split('?')[0];
		const draft = { title: 'Passport renewal', body: 'Something old', baseTitle: 'Passport renewal', baseBody: textHash('a text it no longer has'), at: 1 };
		await page.evaluate(([key, value]) => localStorage.setItem(key, value), [DRAFTS_KEY, JSON.stringify({ [id]: draft })] as const);
		await page.reload();
		await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), DRAFTS_KEY)).toBeNull();
		await expect(page.locator('.pane')).not.toContainText('Something old');
	});
});
