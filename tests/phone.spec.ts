import { expect, test, type Page } from '@playwright/test';
import { SPACE, start, TODAY } from './helpers';

test.use({ viewport: { width: 412, height: 892 } });

/** The sheet of the path, open: Markino's places and the folders. */
async function goToFolder(page: Page) {
	await page.getByRole('button', { name: 'Go to folder', exact: true }).click();
	const sheet = page.getByRole('dialog', { name: 'Go to folder' });
	await expect(sheet).toBeVisible();
	return sheet;
}

const tab = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });

/** A finger going down the page by [by], from the middle of [on]. */
async function pull(page: Page, on: string, by: number) {
	await page.locator(on).first().evaluate((el, dy) => {
		const box = el.getBoundingClientRect();
		const x = box.x + box.width / 2;
		const y = box.y + Math.min(20, box.height / 2);
		const send = (type: string, at: number) => el.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { touches: type === 'touchend' ? [] : [{ clientX: x, clientY: at }] }));
		send('touchstart', y);
		for (let i = 1; i <= 8; i++) send('touchmove', y + (dy * i) / 8);
		send('touchend', y + dy);
	}, by);
}

test.describe('On a phone', () => {
	test('the places are at the bottom, and a small + makes a note in the folder shown, on a page of its own', async ({ page }) => {
		await start(page);
		const nav = page.getByRole('navigation', { name: 'Main' });
		await expect(nav.getByRole('link')).toHaveText(['Notes', 'Search', 'Settings']);
		await page.locator('[data-folder]').filter({ hasText: 'Exams' }).click();
		await expect(page.getByRole('heading', { name: 'Exams', level: 1 })).toBeVisible();
		await page.getByRole('button', { name: 'New note', exact: true }).click();
		await expect(page.locator('.cm-content')).toBeFocused();
		await expect(nav).toBeHidden();
		await expect(page.getByRole('button', { name: 'New note', exact: true })).toHaveCount(0);
		await page.keyboard.type('Oral exam');
		await page.getByRole('button', { name: 'Back to notes' }).click();
		await expect(page.getByRole('heading', { name: 'Exams', level: 1 })).toBeVisible();
		await expect(page.locator('[data-note][aria-label="Oral exam"]')).toBeVisible();
		// neither the archive nor the templates have it
		await page.goto('/notes?archived=1');
		await expect(page.getByRole('heading', { name: 'Archive', level: 1 })).toBeVisible();
		await expect(page.getByRole('button', { name: 'New note', exact: true })).toHaveCount(0);
	});

	test('the path bar stays at the top, whatever the width', async ({ page }) => {
		await start(page);
		const bar = page.locator('.path-bar');
		await expect(bar).toBeVisible();
		expect((await bar.boundingBox())!.y).toBe(0);
		await page.goto('/settings');
		// the bar of the other view takes this one's place as the page changes width
		await page.setViewportSize({ width: 1300, height: 900 });
		await expect.poll(async () => (await bar.boundingBox())?.y).toBe(0);
		await page.setViewportSize({ width: 412, height: 892 });
		await expect.poll(async () => (await bar.boundingBox())?.y).toBe(0);
	});

	test('the path opens the folders: a tap goes there, and what is typed finds them', async ({ page }) => {
		await start(page);
		await page.goto('/settings');
		let sheet = await goToFolder(page);
		// a tile or a folder is what is wanted most of the time: the keyboard waits
		const field = sheet.getByRole('textbox', { name: 'Folder path' });
		await expect(field).not.toBeFocused();
		await sheet.getByRole('button', { name: `~/${SPACE}/`, exact: true }).click();
		await expect(page).toHaveURL('/notes');
		await expect(sheet).toBeHidden();
		sheet = await goToFolder(page);
		await expect(sheet.getByRole('button', { name: `~/${SPACE}/Thesis/`, exact: true })).toBeVisible();
		await field.fill('thes');
		await expect(sheet.getByRole('button')).toHaveCount(1);
		await field.press('Enter');
		await expect(page.getByRole('heading', { name: 'Thesis', level: 1 })).toBeVisible();
		await page.locator('[data-note]').first().click();
		await page.getByRole('button', { name: 'More', exact: true }).click();
		await expect(page.getByRole('menuitem', { name: 'Archive', exact: true })).toBeInViewport();
		await expect(page.getByRole('menuitem', { name: /^Unpin$|^Pin$/ })).toHaveCount(0);
	});

	test('no folder by that name: the same words are searched', async ({ page }) => {
		await start(page);
		const sheet = await goToFolder(page);
		await sheet.getByRole('textbox', { name: 'Folder path' }).fill('photos');
		await expect(sheet.getByText('No folder by that name.')).toBeVisible();
		await sheet.getByRole('button', { name: 'Search “photos”' }).click();
		await expect(page).toHaveURL('/search?q=photos');
		await expect(page.getByRole('link', { name: /Passport renewal/ })).toBeVisible();
	});

	test('Search is a page of the path; Back from a result finds its words again', async ({ page }) => {
		await start(page);
		const sheet = await goToFolder(page);
		await sheet.getByRole('button', { name: '~/search/', exact: true }).click();
		const search = page.getByRole('textbox', { name: 'Search' });
		await expect(search).toBeFocused();
		await search.fill('thesis');
		await page.getByRole('region', { name: 'Notes' }).getByRole('link', { name: /Thesis ideas/ }).click();
		await expect(page.getByRole('article', { name: 'Thesis ideas' })).toBeVisible();
		await page.goBack();
		await expect(search).toHaveValue('thesis');
		await expect(page.getByRole('link', { name: /Thesis ideas/ })).toBeVisible();
		await page.getByRole('button', { name: 'Clear search' }).click();
		await expect(page.getByRole('region', { name: 'Recent' }).getByRole('button', { name: 'thesis' })).toBeVisible();
		// a computer has it in its bar
		await page.setViewportSize({ width: 1300, height: 900 });
		await expect(page).toHaveURL('/notes');
	});

	test('a pull down at the top of a page opens the path, unless it is off in Settings', async ({ page }) => {
		await start(page);
		const sheet = page.getByRole('dialog', { name: 'Go to folder' });
		await pull(page, '[data-folder]', 50);
		await expect(sheet).toBeHidden();
		// further down the list, a finger scrolls
		await page.locator('.scroller').evaluate((el) => el.scrollTo(0, 500));
		await pull(page, '[data-folder]', 200);
		await expect(sheet).toBeHidden();
		await page.locator('.scroller').evaluate((el) => el.scrollTo(0, 0));
		await pull(page, '[data-folder]', 120);
		await expect(sheet).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(sheet).toBeHidden();
		await page.goto('/settings');
		await page.getByRole('checkbox', { name: 'Pull down for the path' }).uncheck();
		await pull(page, '.page-head', 120);
		await expect(sheet).toBeHidden();
		await page.reload();
		await expect(page.getByRole('checkbox', { name: 'Pull down for the path' })).not.toBeChecked();
	});

	test('the tab shown goes back to the top, then out of the folder', async ({ page }) => {
		await start(page);
		await page.locator('[data-folder]').filter({ hasText: 'Charity dinner' }).click();
		await expect(page.getByRole('heading', { name: 'Charity dinner', level: 1 })).toBeVisible();
		await page.setViewportSize({ width: 412, height: 420 });
		const list = page.locator('[data-page-scroll]');
		await list.evaluate((el) => el.scrollTo(0, 200));
		await tab(page, 'Notes').click();
		await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBe(0);
		await expect(page.getByRole('heading', { name: 'Charity dinner', level: 1 })).toBeVisible();
		await tab(page, 'Notes').click();
		await expect(page.getByRole('heading', { name: SPACE, level: 1 })).toBeVisible();
		await expect(page).toHaveURL('/notes');
	});

	test('the settings, Search and the trash are reachable without a sidebar', async ({ page }) => {
		await start(page);
		await tab(page, 'Settings').click();
		await expect(page).toHaveURL('/settings');
		await (await goToFolder(page)).getByRole('button', { name: '~/trash/', exact: true }).click();
		await expect(page.getByRole('heading', { name: 'Trash', level: 1 })).toBeVisible();
		await (await goToFolder(page)).getByRole('button', { name: '~/search/', exact: true }).click();
		await expect(page.getByRole('textbox', { name: 'Search' })).toBeVisible();
	});

	test('the title is in the bar at the top, which stays as the list scrolls; nothing is taller than the screen', async ({ page }) => {
		await start(page);
		const bar = page.locator('.path-bar');
		const title = bar.getByRole('heading', { name: SPACE, level: 1 });
		await expect(title).toBeVisible();
		await expect(page.locator('h1')).toHaveCount(1);
		const top = (await bar.boundingBox())!.y;
		await page.locator('.scroller').evaluate((el) => el.scrollTo(0, 600));
		await expect(title).toBeInViewport();
		expect((await bar.boundingBox())!.y).toBe(top);
		// the page itself never scrolls: the lists do
		for (const path of ['/notes', '/settings', '/trash', '/search']) {
			await page.goto(path);
			await expect(page.locator('h1').first()).toBeVisible();
			const { height, scroll } = await page.evaluate(() => ({ height: window.innerHeight, scroll: document.documentElement.scrollHeight }));
			expect(scroll, path).toBeLessThanOrEqual(height);
			const nav = await page.locator('nav.bottom').boundingBox();
			if (nav) expect(nav.y + nav.height, path).toBeLessThanOrEqual(height + 0.5);
		}
	});

	test('the templates and the archive are in the menu; nothing is wider than the screen', async ({ page }) => {
		await start(page);
		for (const path of ['/notes', '/settings', '/trash', '/search']) {
			await page.goto(`${path}${path.includes('?') ? '&' : '?'}today=${TODAY}`);
			await expect(page.locator('h1')).toBeVisible();
			expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(412);
		}
		await page.goto('/notes');
		await page.getByRole('button', { name: 'Notes menu' }).click();
		await page.getByRole('menuitem', { name: 'Templates' }).click();
		await expect(page.getByRole('heading', { name: 'Templates', level: 1 })).toBeVisible();
		await page.getByRole('button', { name: 'Close templates' }).click();
		await expect(page.getByRole('heading', { name: SPACE, level: 1 })).toBeVisible();
	});

	test('a note takes the whole screen, and Back goes to its list', async ({ page }) => {
		await start(page);
		await page.goto('/notes');
		await page.locator('[data-note][aria-label="Thesis ideas"]').click();
		const note = page.getByRole('article', { name: 'Thesis ideas' });
		await expect(note).toBeVisible();
		await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
		const bounds = (await note.boundingBox())!;
		expect(bounds.width).toBe(412);
		const bar = (await page.locator('.path-bar').boundingBox())!;
		expect(bar.y).toBe(0);
		expect(bounds.y).toBe(bar.height);
		expect(bounds.y + bounds.height).toBe(892);
		await expect(page.getByRole('button', { name: 'New note', exact: true })).toHaveCount(0);
		await page.getByRole('button', { name: 'Back to notes' }).click();
		await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
	});
});
