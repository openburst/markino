import { expect, test, type Page } from '@playwright/test';
import { start } from './helpers';

const menu = (page: Page, name?: string) => page.getByRole('menu', name ? { name } : undefined);

test.describe('The right click on a note', () => {
	const card = (page: Page) => page.locator('[data-note][aria-label="Passport renewal"]');

	test('archives it with Undo, and asks before deleting it', async ({ page }) => {
		await start(page);
		await page.goto('/notes');
		await card(page).click({ button: 'right' });
		const m = menu(page, 'Passport renewal');
		await expect(m).toBeVisible();
		await expect(card(page)).toHaveClass(/armed/);
		await expect(page).toHaveURL(/\/notes$/);
		await m.getByRole('menuitem', { name: 'Archive', exact: true }).click();
		await expect(card(page)).toHaveCount(0);
		await page.getByRole('button', { name: 'Undo' }).click();
		await expect(card(page)).toHaveCount(1);

		await card(page).click({ button: 'right' });
		await menu(page, 'Passport renewal').getByRole('menuitem', { name: 'Delete' }).click();
		const ask = page.getByRole('dialog', { name: 'Delete this note?' });
		await ask.getByRole('button', { name: 'Delete', exact: true }).click();
		await expect(card(page)).toHaveCount(0);
		await page.getByRole('button', { name: 'Undo' }).click();
		await expect(card(page)).toHaveCount(1);
	});

	test('Edit opens the full page ready to write', async ({ page }) => {
		await start(page);
		await page.goto('/notes');
		await card(page).click({ button: 'right' });
		await menu(page, 'Passport renewal').getByRole('menuitem', { name: 'Edit', exact: true }).click();
		await expect(page.getByRole('article', { name: 'Passport renewal' })).toBeVisible();
		await expect(page.locator('.cm-content')).toBeFocused();
	});

	test('has the keyboard while it is open; a right click elsewhere moves it, a click outside closes it', async ({ page }) => {
		await start(page);
		await card(page).click({ button: 'right' });
		await expect(menu(page, 'Passport renewal')).toBeFocused();
		// the page's own keys wait: N would make a note
		await page.keyboard.press('n');
		await expect(page).toHaveURL(/\/notes/);
		await page.keyboard.press('Escape');
		await expect(menu(page)).toHaveCount(0);
		await card(page).click({ button: 'right' });
		await page.locator('[data-folder]').filter({ hasText: 'Thesis' }).click({ button: 'right' });
		await expect(menu(page, 'Thesis')).toBeVisible();
		await expect(menu(page)).toHaveCount(1);
		await page.mouse.click(5, 300);
		await expect(menu(page)).toHaveCount(0);
	});
});
