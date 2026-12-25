import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { newNote, SPACE, start, welcome } from './helpers';

test('the space is renamed and coloured in Settings, and stays so', async ({ page }) => {
	await start(page, false);
	await page.getByRole('link', { name: 'Settings' }).click();
	const name = page.getByLabel('Name', { exact: true });
	const save = page.getByRole('button', { name: 'Save name' });
	await expect(name).toHaveValue(SPACE);
	await expect(save).toBeDisabled();
	await name.fill('  Second brain  ');
	// writing another preference leaves the draft alone
	const dark = page.getByRole('radio', { name: 'Dark', exact: true });
	await dark.click();
	await expect(dark).toBeChecked();
	await expect(name).toHaveValue('  Second brain  ');
	await save.click();
	await expect(page.getByText('Second brain · in this browser')).toBeVisible();
	await expect(save).toBeDisabled();
	const colours = page.getByRole('radiogroup', { name: 'Colour' });
	const was = await page.locator('.frame').evaluate((el) => getComputedStyle(el).getPropertyValue('--main'));
	await colours.getByRole('radio').nth(3).click();
	await expect(colours.getByRole('radio').nth(3)).toBeChecked();
	await expect.poll(() => page.locator('.frame').evaluate((el) => getComputedStyle(el).getPropertyValue('--main'))).not.toBe(was);
	await page.goto('/notes');
	await expect(page.getByRole('heading', { name: 'Second brain', level: 1 })).toBeVisible();
	await page.goto('/settings');
	await expect(colours.getByRole('radio').nth(3)).toBeChecked();
});

test('a backup has everything, and brings it back after Erase', async ({ page }) => {
	await start(page);
	await newNote(page, '# Kept\n\nIn the backup.');
	await page.goto('/settings');
	const down = page.waitForEvent('download');
	await page.getByRole('button', { name: /^Save a backup/ }).click();
	const file = await down;
	expect(file.suggestedFilename()).toMatch(/^markino-backup-\d{4}-\d\d-\d\d\.json$/);
	const backup = readFileSync(await file.path());
	await page.getByRole('button', { name: 'Erase everything' }).click();
	await page.getByRole('button', { name: 'Erase', exact: true }).click();
	await expect(welcome(page)).toBeVisible();
	const chooser = page.waitForEvent('filechooser');
	await welcome(page).getByRole('button', { name: 'Restore a backup…' }).click();
	await (await chooser).setFiles({ name: 'markino-backup.json', mimeType: 'application/json', buffer: backup });
	await expect(welcome(page)).toBeHidden();
	await page.goto('/notes');
	await expect(page.getByRole('heading', { name: SPACE, level: 1 })).toBeVisible();
	await expect(page.getByText('8 notes · 4 projects')).toBeVisible();
	await expect(page.locator('[data-note][aria-label="Kept"]')).toBeVisible();
});
