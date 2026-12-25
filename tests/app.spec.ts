import { expect, test, type Page } from '@playwright/test';
import { blankNote, lockNote, markdownMode, newNote, SPACE, start, TODAY, unlockNote, welcome } from './helpers';

test.describe('Welcome', () => {
	test('asks for the name of the space, and nothing else', async ({ page }) => {
		await page.goto(`/notes?today=${TODAY}`);
		await expect(welcome(page).getByRole('textbox')).toHaveCount(1);
		await expect(welcome(page).getByRole('button', { name: 'Start empty' })).toBeDisabled();
		await expect(welcome(page).getByRole('button', { name: 'Start with the demo' })).toBeDisabled();
		await expect(welcome(page).getByText(/account|sign in|cloud/i)).toHaveCount(0);
		await welcome(page).getByLabel('Name your space').fill('  Second brain ');
		await page.keyboard.press('Enter');
		await expect(welcome(page)).toBeHidden();
		await expect(page.getByRole('heading', { name: 'Second brain', level: 1 })).toBeVisible();
		await expect(page.getByText('0 notes · 0 projects')).toBeVisible();
		await page.reload();
		await expect(page.getByRole('heading', { name: 'Second brain', level: 1 })).toBeVisible();
		await expect(welcome(page)).toHaveCount(0);
	});

	test('starts with the demo, in the space named', async ({ page }) => {
		await page.goto(`/notes?today=${TODAY}`);
		await welcome(page).getByLabel('Name your space').fill('Studio');
		await welcome(page).getByRole('button', { name: 'Start with the demo' }).click();
		await expect(page.getByRole('heading', { name: 'Studio', level: 1 })).toBeVisible();
		await expect(page.locator('[data-folder]')).toHaveText([/Loose/, /Thesis/, /Recipes/, /Travel/, /Reading/]);
		await page.locator('[data-note][aria-label="Start here"]').click();
		await expect(page.getByRole('article', { name: 'Start here' })).toBeVisible();
	});

	test('a backup restored there brings the name of its space, when none is typed', async ({ page }) => {
		await page.goto(`/notes?today=${TODAY}`);
		const chooser = page.waitForEvent('filechooser');
		await welcome(page).getByRole('button', { name: 'Restore a backup…' }).click();
		await (await chooser).setFiles('tests/notes.json');
		await expect(page.getByRole('heading', { name: 'From the file', level: 1 })).toBeVisible();
	});
});

test.describe('A new note', () => {
	test('is a page of its own, whole, in the folder it is made from', async ({ page }) => {
		await start(page);
		await page.locator('[data-folder]').filter({ hasText: 'Thesis' }).click();
		await expect(page.getByRole('heading', { name: 'Thesis', level: 1 })).toBeVisible();
		await page.getByRole('button', { name: 'New note' }).click();
		await expect(page).toHaveURL(/\/note\//);
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await expect(page.locator('.cm-content')).toBeFocused();
		await expect(page.getByRole('combobox', { name: 'Project' })).toHaveText(/Thesis/);
		await page.keyboard.type('# Chapter one\n\nIt begins.');
		const path = page.getByRole('navigation', { name: 'Note path' });
		await expect(path).toContainText('Thesis');
		await expect(path).toContainText('Chapter one');
		// Back is the folder, with the note in it
		await page.getByRole('button', { name: 'Back to notes' }).click();
		await expect(page.getByRole('heading', { name: 'Thesis', level: 1 })).toBeVisible();
		await expect(page.locator('[data-note][aria-label="Chapter one"]')).toBeVisible();
	});

	test('goes to another project from under its title, or to one made there', async ({ page }) => {
		await start(page);
		await newNote(page, '# Where to');
		const project = page.getByRole('combobox', { name: 'Project' });
		await expect(project).toHaveValue('');
		await project.selectOption({ label: 'Exams' });
		const path = page.getByRole('navigation', { name: 'Note path' });
		await expect(path.getByRole('link', { name: 'Exams' })).toBeVisible();
		await project.selectOption({ label: 'New project…' });
		const dialog = page.getByRole('dialog', { name: 'New project' });
		await dialog.getByLabel('Name').fill('Holidays');
		await dialog.getByRole('button', { name: 'Create' }).click();
		await expect(path.getByRole('link', { name: 'Holidays' })).toBeVisible();
		await expect(page.getByRole('article', { name: 'Where to' })).toBeVisible();
		await path.getByRole('link', { name: 'Holidays' }).click();
		await expect(page.locator('[data-note]')).toHaveCount(1);
	});

	test('left with nothing written, was never there; one with a line stays', async ({ page }) => {
		await start(page);
		await expect(page.getByText('7 notes · 4 projects')).toBeVisible();
		await blankNote(page);
		await page.getByRole('button', { name: 'Back to notes' }).click();
		await expect(page.getByText('7 notes · 4 projects')).toBeVisible();
		await blankNote(page);
		// by a link too, not only by Back
		await page.getByRole('link', { name: 'Markino', exact: true }).click();
		await expect(page.getByText('7 notes · 4 projects')).toBeVisible();
		await blankNote(page);
		await page.keyboard.type('One line');
		await page.getByRole('link', { name: 'Markino', exact: true }).click();
		await expect(page.getByText('8 notes · 4 projects')).toBeVisible();
		await expect(page.locator('[data-note]').first()).toHaveAttribute('aria-label', 'One line');
	});
});

test.describe('Notes', () => {
	test('opens a note in Live with a small stable title, synced when a leading H1 is added', async ({ page }) => {
		await start(page);
		await page.locator('[data-note][aria-label="Thesis ideas"]').click();
		const note = page.getByRole('article', { name: 'Thesis ideas' });
		await expect(note.getByRole('heading', { name: 'Thesis ideas' })).toHaveCount(0);
		const titleInput = page.getByRole('textbox', { name: 'Note title' });
		await expect(titleInput).toHaveValue('Thesis ideas');
		await expect(note.locator('.cm-live-highlight')).toHaveText('trade-offs');
		await expect(page.getByRole('button', { name: 'Lock: read only' })).toBeVisible();
		// Editing the small title updates the note name directly
		await titleInput.fill('Thesis notes');
		await titleInput.press('Enter');
		await expect(page.getByRole('article', { name: 'Thesis notes' })).toBeVisible();
		// Adding a leading "# H1" takes over the title and hides the small title input
		await page.locator('.cm-content').click();
		await page.keyboard.press('Control+Home');
		await page.keyboard.type('# Federated thesis\n');
		await expect(page.getByRole('article', { name: 'Federated thesis' })).toBeVisible();
		await expect(page.getByRole('textbox', { name: 'Note title' })).toHaveCount(0);
		// locked, only read: the same editor, drawn as Live
		await lockNote(page);
		await expect(page.getByRole('article', { name: 'Federated thesis' }).locator('.cm-live-highlight')).toHaveText('trade-offs');
	});

	test('a note opens as it was left, locked or written, Live or as Markdown; Rename gives it another name', async ({ page }) => {
		await start(page);
		await page.goto('/notes');
		await page.locator('[data-note][aria-label="Passport renewal"]').click();
		await lockNote(page);
		await page.reload();
		await expect(page.getByRole('button', { name: 'Unlock to write' })).toBeVisible();
		await expect(page.locator('.cm-content')).toHaveAttribute('contenteditable', 'false');
		// E unlocks it, where the cursor was
		await page.keyboard.press('e');
		await expect(page.locator('.cm-content')).toBeFocused();
		await markdownMode(page);
		await page.reload();
		await expect(page.locator('.cm-line').first()).toContainText('==two photos==');
		await page.getByRole('button', { name: 'More', exact: true }).click();
		await page.getByRole('menuitemradio', { name: /^Live/ }).click();
		await expect(page.locator('.cm-live-highlight')).toHaveText('two photos');
		// out of the text, the marks are out of sight
		await page.keyboard.press('Escape');
		await expect(page.locator('.cm-line').first()).not.toContainText('==');

		await page.getByRole('button', { name: 'More', exact: true }).click();
		await page.getByRole('menuitem', { name: 'Rename' }).click();
		const rename = page.getByRole('dialog', { name: 'Rename note' });
		await expect(rename).toContainText('Left empty, it follows the text');
		await rename.getByLabel('Name').fill('Documents');
		await rename.getByRole('button', { name: 'Save' }).click();
		await expect(page.getByRole('article', { name: 'Documents' })).toBeVisible();
		await page.goto('/notes');
		await expect(page.getByRole('link', { name: 'Documents' })).toBeVisible();
	});

	test('ticks a to-do in the preview', async ({ page }) => {
		await start(page);
		await page.goto('/notes');
		await page.locator('[data-note][aria-label="Thesis ideas"]').click();
		await lockNote(page);
		const box = page.getByRole('checkbox', { name: 'Ask Prof. Rossi about datasets' });
		await box.check();
		await page.reload();
		await expect(page.getByRole('checkbox', { name: 'Ask Prof. Rossi about datasets' })).toBeChecked();
	});

	test('ticks a to-do in Live, its box over its marks', async ({ page }) => {
		await start(page);
		await page.goto('/notes');
		await page.locator('[data-note][aria-label="Thesis ideas"]').click();
		const box = page.getByRole('checkbox', { name: 'Ask Prof. Rossi about datasets' });
		await expect(box).toHaveAttribute('aria-checked', 'false');
		await box.click();
		await expect(page.getByRole('checkbox', { name: 'Ask Prof. Rossi about datasets' })).toHaveAttribute('aria-checked', 'true');
		await lockNote(page);
		await expect(page.getByRole('checkbox', { name: 'Ask Prof. Rossi about datasets' })).toBeChecked();
	});

	test('edits a note in CodeMirror and saves it', async ({ page }) => {
		await start(page);
		await page.goto('/notes');
		await page.locator('[data-note][aria-label="Passport renewal"]').click();
		await unlockNote(page);
		const editor = page.locator('.cm-content');
		await editor.click();
		await page.keyboard.press('Control+End');
		await page.keyboard.type('\n- [ ] Pay the fee **online**');
		await lockNote(page);
		await expect(page.getByRole('checkbox', { name: 'Pay the fee online' })).toBeVisible();
		await page.reload();
		await expect(page.getByRole('checkbox', { name: 'Pay the fee online' })).toBeVisible();
	});

	test('legacy paired links open just the primary note', async ({ page }) => {
		await start(page);
		await page.goto('/notes');
		const first = await page.locator('[data-note][aria-label="Thesis ideas"]').getAttribute('href');
		const second = await page.locator('[data-note][aria-label="Passport renewal"]').getAttribute('data-note');
		await page.goto(`${first}?with=${second}`);
		await expect(page.getByRole('article', { name: 'Thesis ideas' })).toBeVisible();
		await expect(page.locator('article.pane')).toHaveCount(1);
		await expect(page.getByRole('separator', { name: 'Resize notes' })).toHaveCount(0);
	});

	test('a note’s first heading leads, and names it', async ({ page }) => {
		await start(page);
		await newNote(page, '# Reading list\n- Dune\n- [ ] The Left Hand of Darkness #books');
		await expect(page.getByRole('article', { name: 'Reading list' })).toBeVisible();
	});

	test('draws formulas, half-written and chemistry too, never as errors; prices stay words', async ({ page }) => {
		await start(page);
		await newNote(page, '# Formulas\nLoss $x^2$, from $5 to $10\n\n$$\n\\frac{a}{b}\n$$\n\nBroken $\\frac{1}{$, $\\ce{H2O}$, $\\badcommand{x}$, $E = mc^2 \\tag{1}$');
		const note = page.getByRole('article', { name: 'Formulas' });
		// drawn in Live as in the preview, which is looked at here
		await expect(note.locator('.cm-live-math .katex-display')).toHaveCount(1);
		await lockNote(page);
		// five in the line, one on lines of its own: none left as written, none in KaTeX's error red
		await expect(note.locator('.katex')).toHaveCount(6);
		await expect(note.locator('.katex-display')).toHaveCount(1);
		await expect(note.locator('.inline .math:not(.drawn)')).toHaveCount(0);
		await expect(note.locator('.formula:not(.drawn)')).toHaveCount(0);
		await expect(note.locator('[style*="cc0000"]')).toHaveCount(0);
		await expect(note.getByText('from $5 to $10')).toBeVisible();
	});
});

test.describe('What is written in a note', () => {
	test('"-" or "---" under a line leaves it a line, not a heading (no Setext)', async ({ page }) => {
		await start(page);
		await page.goto('/notes');
		await page.locator('[data-note][aria-label="Passport renewal"]').click();
		await markdownMode(page);
		await page.locator('.cm-content').click();
		await page.keyboard.press('Control+End');
		await page.keyboard.type('\nWords\n-');
		const words = page.locator('.cm-line').filter({ hasText: /^Words$/ });
		// a heading would be drawn in a span of its own, larger
		await expect(words.locator('span')).toHaveCount(0);
		await page.keyboard.type('--');
		await expect(words.locator('span')).toHaveCount(0);
	});

	test('a mark typed over selected words goes around them', async ({ page }) => {
		await start(page);
		await page.goto('/notes');
		await page.locator('[data-note][aria-label="Passport renewal"]').click();
		await markdownMode(page);
		await page.locator('.cm-content').click();
		await page.keyboard.press('Control+End');
		await page.keyboard.type('\nmake this bold');
		await page.keyboard.press('Shift+ArrowLeft');
		for (let i = 0; i < 3; i++) await page.keyboard.press('Shift+ArrowLeft');
		// "*" twice: bold; the words stay selected
		await page.keyboard.type('**');
		await expect(page.locator('.cm-line').last()).toHaveText('make this **bold**');
		await page.keyboard.type('=');
		await expect(page.locator('.cm-line').last()).toHaveText('make this **==bold==**');
		await page.keyboard.press('Control+z');
		await expect(page.locator('.cm-line').last()).toHaveText('make this **bold**');
		// several lines: each one, after its list mark
		await page.keyboard.press('Control+End');
		await page.keyboard.type('\n- milk\neggs');
		await page.keyboard.press('Shift+ArrowUp');
		await page.keyboard.press('Shift+Home');
		await page.keyboard.type('_');
		await expect(page.locator('.cm-line').nth(-2)).toHaveText('- _milk_');
		await expect(page.locator('.cm-line').last()).toHaveText('- _eggs_');
		await lockNote(page);
	});

	test('draws callouts in their kind\'s colour, with an icon; a folded one opens', async ({ page }) => {
		await start(page);
		await newNote(page, '# Callouts\n> [!TIP] Bring water\n> - a bottle\n\n> [!WARNING]- Careful\n> hidden at first\n\n> [!whatever]');
		const note = page.getByRole('article', { name: 'Callouts' });
		await lockNote(page);
		await expect(note.locator('[data-callout="tip"]')).toHaveClass(/tone-green/);
		await expect(note.locator('[data-callout="tip"]')).toContainText('Bring water');
		await expect(note.locator('[data-callout="tip"]')).toContainText('a bottle');
		await expect(note.locator('[data-callout="tip"] .bullet')).toHaveCount(1);
		await expect(note.locator('[data-callout="tip"] svg')).toHaveCount(1);
		await expect(note.locator('[data-callout="whatever"]')).toHaveClass(/tone-blue/);
		await expect(note.locator('[data-callout="whatever"]')).toContainText('Whatever');
		const warning = note.locator('[data-callout="warning"]');
		await expect(warning).not.toContainText('hidden at first');
		await warning.getByRole('button', { name: /Careful/ }).click();
		await expect(warning).toContainText('hidden at first');
	});

	test('exports a note as PDF: a page of its own, whole, to the browser\'s print', async ({ page, context }) => {
		// the print dialog can't be driven: the page given to it is kept instead
		await context.addInitScript(() => {
			if (window.parent === window) return;
			window.print = () => {
				const top = window.parent as Window & { printed?: { title: string; text: string; formulas: number; callouts: number; inCallout: string[]; font: string; whole: string[] } };
				top.printed = {
					title: document.title,
					text: (document.body.textContent ?? '').replace(/\s+/g, ' '),
					formulas: document.querySelectorAll('.katex').length,
					callouts: document.querySelectorAll('.callout').length,
					inCallout: [...document.querySelectorAll('.callout > :is(blockquote, pre)')].map((e) => e.textContent ?? ''),
					font: getComputedStyle(document.body).fontFamily,
					whole: [...document.querySelectorAll('.note > :is(pre, table)')].map((e) => getComputedStyle(e).breakInside)
				};
				setTimeout(() => window.dispatchEvent(new Event('afterprint')), 0);
			};
		});
		await start(page);
		await newNote(page, `${[4, 60].map((n) => `\`\`\`\n${'code\n'.repeat(n)}\`\`\`\n\n| a |\n|---|\n${'| b |\n'.repeat(n)}`).join('\n')}\n` + '# Printable\nText with $x^2$ and **bold**\n\n> [!TIP]- Folded\n> shown on paper\n> > quoted\n> ```\n> code\n> ```');
		await expect(page.getByRole('article', { name: 'Printable' })).toBeVisible();
		await page.getByRole('button', { name: 'More', exact: true }).click();
		await page.getByRole('menuitem', { name: /Export as PDF/ }).click();
		await expect.poll(() => page.evaluate(() => (window as Window & { printed?: unknown }).printed)).toBeTruthy();
		const printed = await page.evaluate(() => (window as Window & { printed?: { title: string; text: string; formulas: number; callouts: number; inCallout: string[]; font: string; whole: string[] } }).printed!);
		expect(printed.title).toBe('Printable');
		expect(printed.text).toContain('shown on paper');
		expect(printed.formulas).toBe(1);
		expect(printed.callouts).toBe(1);
		// what is quoted in a callout doesn't end it: the code after it is code
		expect(printed.inCallout).toEqual(['quoted', 'code']);
		// in the typeface of the notes; what a page has room for isn't cut in two, what it hasn't goes on in the next
		expect(printed.font).toContain('Inter');
		expect(printed.whole).toEqual(['avoid', 'avoid', 'auto', 'auto']);
		// the frame goes, and the tab has its title back
		await expect(page.locator('iframe')).toHaveCount(0);
		await expect(page).toHaveTitle(/Printable · Markino/);
		// Ctrl P prints the note too, not the app around it
		await page.evaluate(() => delete (window as Window & { printed?: unknown }).printed);
		await page.keyboard.press('Control+p');
		await expect.poll(() => page.evaluate(() => (window as Window & { printed?: { title: string } }).printed?.title)).toBe('Printable');
	});

	test('Notes is one collection, without tabs of kinds', async ({ page }) => {
		await start(page);
		await page.getByRole('link', { name: 'All notes', exact: true }).click();
		await expect(page.locator('[data-note]')).toHaveCount(7);
		for (const name of ['Bookmarks', 'Lists', 'Pinned', 'With unchecked items']) await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
		await page.getByRole('button', { name: 'Filters', exact: true }).click();
		const filters = page.getByRole('dialog', { name: 'Filters' });
		await expect(filters.getByRole('radio', { name: 'With unchecked items' })).toBeVisible();
		await expect(filters.getByRole('radio', { name: /pinned/i })).toHaveCount(0);
		// a project is a folder: chosen there, its page opens
		await filters.getByRole('radio', { name: 'No project' }).click();
		await expect(page).toHaveURL(/loose=1/);
		await expect(page.locator('[data-note]')).toHaveCount(1);
	});

	test('browses the space, its projects and their notes through folders and the path', async ({ page }) => {
		await start(page);
		const path = page.getByRole('navigation', { name: 'Note path' });
		const folders = page.locator('[data-folder]');
		await expect(path.locator('[aria-current]')).toHaveText(SPACE);
		// nothing is above the space
		await expect(page.getByRole('link', { name: 'Up one level' })).toHaveCount(0);
		await expect(page.getByRole('region', { name: 'Recent notes' }).locator('[data-note]')).toHaveCount(6);
		await expect(folders).toHaveText([/Loose/, /Thesis/, /Exams/, /Paperwork/, /Charity dinner/]);
		await folders.filter({ hasText: 'Thesis' }).click();
		await expect(page).toHaveURL(/project=/);
		await expect(path.locator('[aria-current]')).toHaveText('Thesis');
		const projectUrl = page.url();
		await page.getByRole('button', { name: 'List view' }).click();
		await expect(page.getByRole('button', { name: 'List view' })).toHaveAttribute('aria-pressed', 'true');
		await page.getByRole('button', { name: 'Gallery view' }).click();
		await page.locator('[data-note]').first().click();
		await expect(page).toHaveURL(/\/note\//);
		const noteUrl = page.url();
		await page.reload();
		await expect(path.getByRole('link', { name: 'Thesis' })).toHaveAttribute('href', new URL(projectUrl).pathname + new URL(projectUrl).search);
		await expect(page.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings');
		await path.getByRole('link', { name: 'Thesis' }).click();
		await expect(page).toHaveURL(projectUrl);
		await page.goBack();
		await expect(page).toHaveURL(noteUrl);
		await path.getByRole('link', { name: SPACE }).click();
		await expect(page).toHaveURL(/\/notes$/);
		await expect(folders.first()).toContainText('Loose');

		await page.getByRole('link', { name: 'All notes', exact: true }).click();
		await expect(page).toHaveURL(/view=all/);
		await expect(folders).toHaveCount(0);
		await page.getByRole('button', { name: 'Browse folders' }).click();
		await expect(folders.first()).toBeVisible();

		const menu = page.getByRole('button', { name: 'Notes menu' });
		await menu.click();
		await page.getByRole('menuitem', { name: 'Show all notes' }).click();
		await expect(folders).toHaveCount(0);
		await expect(page.locator('[data-note]').first()).toBeVisible();
		await page.reload();
		await expect(page.locator('[data-note]').first()).toBeVisible();
		await expect(folders).toHaveCount(0);
		await menu.click();
		await page.getByRole('menuitem', { name: 'Show as folders' }).click();
		await expect(folders.first()).toBeVisible();
	});

	test('browses notes through the path on a phone', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await start(page);
		await page.goto('/notes');
		const folders = page.locator('[data-folder]');
		await folders.filter({ hasText: 'Thesis' }).click();
		await page.locator('[data-note]').first().click();
		const path = page.getByRole('navigation', { name: 'Note path' });
		await expect(page.getByRole('navigation', { name: 'Where the note is' })).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'More', exact: true })).toBeVisible();
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
		// a note says the folder it is in; the folder, all of its path
		await path.getByRole('link', { name: 'Thesis' }).click();
		await expect(page.getByRole('heading', { name: 'Thesis', level: 1 })).toBeVisible();
		expect(await path.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
		await path.getByRole('link', { name: SPACE }).click();
		await expect(page).toHaveURL(/\/notes$/);
		await expect(folders.first()).toBeVisible();
	});
});

test.describe('Projects', () => {
	const folder = (page: Page, name: string) => page.locator('[data-folder]').filter({ hasText: name });

	test('one is made among the folders, with the icon its name suggests; one already there isn’t made twice', async ({ page }) => {
		await start(page);
		await page.getByRole('button', { name: 'New project' }).click();
		const dialog = page.getByRole('dialog', { name: 'New project' });
		await dialog.getByLabel('Name').fill('thesis');
		await expect(dialog.getByText('This project is already there.')).toBeVisible();
		await expect(dialog.getByRole('button', { name: 'Create' })).toBeDisabled();
		await dialog.getByLabel('Name').fill('Viaggio a Lisbona');
		await dialog.getByRole('button', { name: 'Create' }).click();
		// made, it opens
		await expect(page.getByRole('heading', { name: 'Viaggio a Lisbona', level: 1 })).toBeVisible();
		await page.getByRole('button', { name: 'Notes menu' }).click();
		await page.getByRole('menuitem', { name: 'Change icon' }).click();
		await expect(page.getByRole('radio', { name: 'travel' })).toHaveAttribute('aria-checked', 'true');
		await page.getByRole('radio', { name: 'rocket' }).click();
		await page.reload();
		await page.getByRole('button', { name: 'Notes menu' }).click();
		await page.getByRole('menuitem', { name: 'Change icon' }).click();
		await expect(page.getByRole('radio', { name: 'rocket' })).toHaveAttribute('aria-checked', 'true');
	});

	test('one is renamed from its folder’s menu', async ({ page }) => {
		await start(page);
		await folder(page, 'Exams').click({ button: 'right' });
		await page.getByRole('menu', { name: 'Exams' }).getByRole('menuitem', { name: 'Rename project' }).click();
		const dialog = page.getByRole('dialog', { name: 'Rename project' });
		await dialog.getByLabel('Name').fill('Exams of June');
		await dialog.getByRole('button', { name: 'Save' }).click();
		await expect(folder(page, 'Exams of June')).toBeVisible();
	});

	test('one deleted leaves its notes in Loose, and Undo gives them back to it', async ({ page }) => {
		await start(page);
		await expect(folder(page, 'Loose')).toContainText('1 note');
		await folder(page, 'Charity dinner').click();
		await expect(page.locator('[data-note]')).toHaveCount(3);
		await page.getByRole('button', { name: 'Notes menu' }).click();
		await page.getByRole('menuitem', { name: 'Delete project' }).click();
		await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
		await expect(page.getByRole('heading', { name: SPACE, level: 1 })).toBeVisible();
		await expect(folder(page, 'Charity dinner')).toHaveCount(0);
		await expect(folder(page, 'Loose')).toContainText('4 notes');
		await page.getByRole('button', { name: 'Undo' }).click();
		await expect(folder(page, 'Charity dinner')).toContainText('3 notes');
		await expect(folder(page, 'Loose')).toContainText('1 note');
	});
});

test.describe('Themes', () => {
	test('notes on the page’s paper, and the themes there are; the one chosen is kept after a reload', async ({ page }) => {
		await start(page);
		await expect(page.locator('html')).toHaveAttribute('data-app-theme', 'markino');
		await page.goto('/notes');
		await page.locator('[data-note][aria-label="Thesis ideas"]').click();
		const pane = page.getByRole('article', { name: 'Thesis ideas' });
		const surface = await page.evaluate(() => {
			const probe = document.createElement('div');
			probe.style.background = 'var(--surface)';
			document.body.append(probe);
			const c = getComputedStyle(probe).backgroundColor;
			probe.remove();
			return c;
		});
		// Markino's paper
		expect(surface).toBe('rgb(255, 252, 248)');
		await expect(pane).toHaveCSS('background-color', surface);
		await page.getByRole('button', { name: 'Lock: read only' }).click();
		await expect(page.getByRole('button', { name: 'Unlock to write' })).toHaveAttribute('aria-pressed', 'true');
		await page.goto('/settings');
		const themes = page.getByRole('radiogroup', { name: 'Theme' });
		await expect(themes.getByRole('radio', { name: 'Markino' })).toHaveAttribute('aria-checked', 'true');
		await expect(themes.getByRole('radio')).toHaveText(['Markino', 'Typewriter', 'Dracula']);
		await themes.getByRole('radio', { name: 'Dracula' }).click();
		await expect(page.locator('html')).toHaveAttribute('data-app-theme', 'dracula');
		await page.reload();
		await expect(page.locator('html')).toHaveAttribute('data-app-theme', 'dracula');
		await themes.getByRole('radio', { name: 'Markino' }).click();
		await expect(page.locator('html')).toHaveAttribute('data-app-theme', 'markino');
	});

	test('a theme no longer there is Markino’s', async ({ page }) => {
		await page.addInitScript(() => localStorage.setItem('markino.look', JSON.stringify({ appTheme: 'fireworks', noteFont: 'theme' })));
		await start(page);
		await expect(page.locator('html')).toHaveAttribute('data-app-theme', 'markino');
	});

	test('a theme has its colours and typefaces, and notes the one chosen', async ({ page }) => {
		await start(page);
		const font = (v: string) =>
			page.evaluate((name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim(), v);
		expect(await font('--ui-font')).toContain('Inter Variable');
		await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('font-family', /Literata Variable/);
		await page.goto('/settings');
		await page.getByRole('radiogroup', { name: 'Theme' }).getByRole('radio', { name: 'Typewriter' }).click();
		await expect(page.locator('html')).toHaveAttribute('data-app-theme', 'typewriter');
		await expect(page.locator('body')).toHaveCSS('font-family', /iA Writer Quattro/);
		await page.getByRole('radiogroup', { name: 'Note font' }).getByRole('radio', { name: 'Literata' }).click();
		await expect(page.locator('html')).toHaveAttribute('data-note-font', 'literata');
		await page.goto('/notes');
		await page.locator('[data-note][aria-label="Thesis ideas"]').click();
		await expect(page.locator('.preview, .cm-scroller').first()).toHaveCSS('font-family', /Literata Variable/);
		// kept for the first paint of the next visit, before the settings are read
		await page.reload();
		await expect(page.locator('html')).toHaveAttribute('data-app-theme', 'typewriter');
	});
});

test.describe('Everywhere', () => {
	test('searches the notes', async ({ page }) => {
		await start(page);
		await page.keyboard.press('Control+k');
		const search = page.getByRole('listbox', { name: 'Results' });
		await page.getByRole('combobox', { name: 'Search' }).fill('two photos');
		await expect(search.getByRole('option')).toHaveCount(1);
		await expect(search.getByRole('option').first()).toContainText('Passport renewal');
		await page.keyboard.press('Enter');
		await expect(page.getByRole('article', { name: 'Passport renewal' })).toBeVisible();
	});

	test('a second tab uses the first one’s database', async ({ page, context }) => {
		await start(page);
		const other = await context.newPage();
		await other.goto(`/notes?today=${TODAY}`);
		await expect(other.locator('[data-note][aria-label="Passport renewal"]')).toBeVisible();
		await newNote(other, 'Written from tab two');
		await expect(page.locator('[data-note][aria-label="Written from tab two"]')).toBeVisible();
		// the first tab goes; the second becomes the leader and keeps working
		await page.close();
		await other.goto('/notes');
		await newNote(other, 'After the leader left');
		await other.goto('/notes');
		await expect(other.locator('[data-note][aria-label="After the leader left"]')).toBeVisible();
	});

	test('sends nothing anywhere', async ({ page, baseURL }) => {
		const elsewhere: string[] = [];
		page.on('request', (r) => {
			if (/^https?:/.test(r.url()) && !r.url().startsWith(baseURL!)) elsewhere.push(r.url());
		});
		await start(page);
		await newNote(page, '# Mine\n\n$x^2$ and `code`');
		await page.goto('/settings');
		await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
		await expect(page.getByText(/cloud|account|sign in|\bAI\b|task/i)).toHaveCount(0);
		expect(elsewhere).toEqual([]);
	});

	test('opens offline from the cache', async ({ page, context, browserName }) => {
		test.skip(browserName !== 'chromium', 'context.setOffline with a service worker is reliable in Chromium');
		await start(page);
		await page.waitForFunction(() => navigator.serviceWorker?.controller != null || navigator.serviceWorker?.ready.then(() => true), null, { timeout: 15_000 });
		await page.reload();
		await page.waitForFunction(() => navigator.serviceWorker.controller != null, null, { timeout: 15_000 });
		await context.setOffline(true);
		await page.reload();
		await expect(page.locator('[data-note][aria-label="Passport renewal"]')).toBeVisible();
		await context.setOffline(false);
	});
});
