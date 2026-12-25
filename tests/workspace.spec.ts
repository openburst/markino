import { expect, test } from '@playwright/test';
import { SPACE, start } from './helpers';

test('the editable path leads to the projects, the space and the places of the app', async ({ page }) => {
	await start(page);
	const folders = page.locator('[data-folder]');
	await folders.filter({ hasText: 'Thesis' }).click();
	await expect(page).toHaveURL(/project=/);
	const thesis = page.url();
	await page.getByRole('link', { name: 'Up one level' }).click();
	await expect(folders.first()).toContainText('Loose');
	await page.goto(thesis);
	await page.keyboard.press('Alt+ArrowUp');
	await expect(folders.first()).toContainText('Loose');
	await page.getByRole('button', { name: 'Go to folder' }).click();
	const path = page.getByRole('combobox', { name: 'Folder path' });
	await expect(path).toHaveValue(`~/${SPACE}/`);
	await path.fill('~/personal/th');
	await page.getByRole('option', { name: `~/${SPACE}/Thesis/` }).click();
	await expect(page).toHaveURL(thesis);
	await page.keyboard.press('Alt+l');
	await expect(path).toHaveValue(`~/${SPACE}/Thesis/`);
	await path.fill('unknown');
	await expect(page.getByText('No matching folders')).toBeVisible();
	await path.press('Escape');
	await expect(path).toBeHidden();
	for (const [typed, url] of [['~/settings', '/settings'], ['/trash', '/trash'], ['~/templates/', '/notes?templates=1'], ['~/archive', '/notes?archived=1'], ['/', '/notes']]) {
		await page.keyboard.press('Alt+l');
		await path.fill(typed);
		await path.press('Enter');
		await expect(page).toHaveURL(url);
	}
	await page.keyboard.press('/');
	await expect(page.getByRole('combobox', { name: 'Search' })).toBeFocused();
});

test('the brand leads to the space; notes are in the path only inside their folder', async ({ page }) => {
	await start(page);
	await page.goto('/settings');
	await page.getByRole('link', { name: 'Markino', exact: true }).click();
	await expect(page).toHaveURL('/notes');
	await expect(page.getByRole('heading', { name: SPACE, level: 1 })).toBeVisible();

	// outside a project, the names of its notes aren't in the path's list
	await page.getByRole('button', { name: 'Go to folder' }).click();
	const path = page.getByRole('combobox', { name: 'Folder path' });
	const list = page.getByRole('listbox', { name: 'Matching folders' });
	await expect(list.getByRole('option', { name: /Loose\/$/ })).toBeVisible();
	await expect(list.getByRole('option', { name: /Thesis ideas/ })).toHaveCount(0);

	// inside it, they are, and open
	await list.getByRole('option', { name: `~/${SPACE}/Thesis/` }).click();
	await expect(page.getByRole('heading', { name: 'Thesis', level: 1 })).toBeVisible();
	await page.keyboard.press('Alt+l');
	await list.getByRole('option', { name: `~/${SPACE}/Thesis/Thesis ideas` }).click();
	await expect(page.getByRole('article', { name: 'Thesis ideas' })).toBeVisible();

	// over a note, the path still has the notes next to it, and not once it goes up
	await page.keyboard.press('Alt+l');
	await expect(path).toHaveValue(`~/${SPACE}/Thesis/`);
	await expect(list.getByRole('option', { name: `~/${SPACE}/Thesis/Thesis ideas` })).toBeVisible();
	await path.fill(`~/${SPACE}/`);
	await expect(list.getByRole('option', { name: /Thesis ideas/ })).toHaveCount(0);
});

test('Tab switches search mode in the path bar, preserving each draft', async ({ page }) => {
	await start(page);
	const path = page.getByRole('combobox', { name: 'Folder path' });
	const search = page.getByRole('combobox', { name: 'Search' });
	const bar = page.getByRole('navigation', { name: 'Note path' });
	await page.keyboard.press('Tab');
	await expect(search).toBeFocused();
	await expect(bar).toContainText('>');
	await search.fill('passport');
	await expect(bar.getByRole('option').first()).toContainText('Passport renewal');
	await search.press('Tab');
	await expect(path).toHaveValue(`~/${SPACE}/`);
	await path.fill('~/personal/the');
	await path.press('Tab');
	await expect(search).toHaveValue('passport');
	await search.fill('nothing at all');
	await expect(bar.getByText('Nothing found.')).toBeVisible();
	await search.fill('passport');
	await search.press('Tab');
	await expect(path).toHaveValue('~/personal/the');
	await path.press('Tab');
	await search.press('Enter');
	await expect(page.getByRole('article', { name: 'Passport renewal' })).toBeVisible();
	await page.getByRole('button', { name: 'Search', exact: true }).click();
	await search.press('Escape');
	await expect(search).toBeHidden();
	await expect(page.getByRole('article', { name: 'Passport renewal' })).toBeVisible();
	// back on the bar's button, Tab goes on through the page: no trap
	await expect(page.getByRole('button', { name: 'Go to folder' })).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(search).toBeHidden();
	await expect(page.getByRole('button', { name: 'Go to folder' })).not.toBeFocused();
});
