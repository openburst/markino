import { expect, test, type Locator, type Page } from '@playwright/test';
import { start } from './helpers';

/*
 * A finger: a long press is the right click (the menu of a note or a folder). The finger is told as the browser tells it, with pointer events of a touch.
 */

type Point = { x: number; y: number };

/** A finger put on [el] (where its title is) and held still: where it is. */
async function hold(page: Page, el: Locator): Promise<Point> {
	const box = (await el.boundingBox())!;
	const at = { x: box.x + Math.min(box.width / 2, 120), y: box.y + Math.min(box.height / 2, 24) };
	await finger(el, 'pointerdown', at);
	await page.waitForTimeout(650);
	return at;
}

/** The finger's events go to what it was put on, wherever it is (the browser's capture of a touch). */
async function finger(el: Locator, type: string, at: Point) {
	await el.evaluate(
		(node, { type, at }) => node.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId: 7, isPrimary: true, clientX: at.x, clientY: at.y, bubbles: true })),
		{ type, at }
	);
}

test.describe('A long press on a phone', () => {
	test.use({ viewport: { width: 412, height: 892 } });

	test('a finger that moves is a scroll, not a press', async ({ page }) => {
		await start(page);
		const row = page.locator('[data-note]').first();
		const box = (await row.boundingBox())!;
		const at = { x: box.x + 60, y: box.y + 20 };
		await finger(row, 'pointerdown', at);
		await finger(row, 'pointermove', { x: at.x, y: at.y + 40 });
		await page.waitForTimeout(650);
		await expect(page.getByRole('menu')).toHaveCount(0);
		await finger(row, 'pointerup', at);
	});

	test('opens the menu of a note; Open and Edit lead to its page', async ({ page }) => {
		await start(page);
		const card = page.locator('[data-note][aria-label="Thesis ideas"]');
		const at = await hold(page, card);
		const menu = page.getByRole('menu', { name: 'Thesis ideas' });
		await expect(menu).toBeVisible();
		await finger(card, 'pointerup', at);
		await expect(menu.getByRole('menuitem', { name: 'Open in a new tab' })).toHaveCount(0);
		await menu.getByRole('menuitem', { name: 'Edit' }).click();
		await expect(page).toHaveURL(/\/note\/.+edit=1/);
		await expect(page.locator('.cm-content')).toBeVisible();
	});

	test('opens the menu of a project’s folder', async ({ page }) => {
		await start(page);
		const folder = page.locator('[data-folder]').filter({ hasText: 'Thesis' });
		const at = await hold(page, folder);
		const menu = page.getByRole('menu', { name: 'Thesis' });
		await expect(menu).toBeVisible();
		await finger(folder, 'pointerup', at);
		await expect(menu.getByRole('menuitem')).toHaveText(['Open', 'Rename project', 'Change icon', 'Delete project']);
	});
});
