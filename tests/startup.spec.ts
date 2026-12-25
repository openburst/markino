import { expect, test } from '@playwright/test';
import { SPACE, start } from './helpers';

test.use({ serviceWorkers: 'block' });

test('N during startup makes a note once the space is ready', async ({ page }) => {
	await start(page, false);
	// Hold SQLite on the next boot so the shortcut arrives before the space, even on a fast machine.
	let release!: () => void;
	const ready = new Promise<void>((resolve) => (release = resolve));
	const sqlite = /\.wasm(?:\?|$)/;
	await page.route(sqlite, async (route) => {
		await ready;
		await route.continue();
	});
	try {
		const loading = page.waitForRequest(sqlite);
		await page.reload({ waitUntil: 'domcontentloaded' });
		await loading;
		await expect(page.locator('.loading[aria-busy="true"]')).toBeVisible();
		await page.keyboard.press('n');
		await expect(page).not.toHaveURL(/\/note\//);
	} finally {
		release();
	}
	await expect(page).toHaveURL(/\/note\//);
	await expect(page.locator('.cm-content')).toBeFocused();
	await page.keyboard.type('Startup draft');
	await page.getByRole('navigation', { name: 'Note path' }).getByRole('link', { name: SPACE }).click();
	await expect(page.locator('[data-note][aria-label="Startup draft"]')).toHaveCount(1);
});
