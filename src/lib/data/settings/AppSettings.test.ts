import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, settingsFromRows, settingsToRows } from './AppSettings';

describe('settings', () => {
	it('keeps the theme, Markino unless another is chosen', () => {
		expect(settingsFromRows({}).appTheme).toBe('markino');
		expect(settingsFromRows({ appTheme: 'dracula' }).appTheme).toBe('dracula');
		// one from a newer version, or from Pallino
		expect(settingsFromRows({ appTheme: 'neon' }).appTheme).toBe('markino');
		expect(settingsFromRows({ appTheme: 'pallino' }).appTheme).toBe('markino');
		expect(settingsFromRows(settingsToRows({ ...DEFAULT_SETTINGS, appTheme: 'typewriter' })).appTheme).toBe('typewriter');
	});

	it("keeps the notes' typeface, the theme's unless another is chosen", () => {
		expect(settingsFromRows({}).noteFont).toBe('theme');
		expect(settingsFromRows({ noteFont: 'literata' }).noteFont).toBe('literata');
		expect(settingsFromRows({ noteFont: 'comic' }).noteFont).toBe('theme');
		expect(settingsToRows({ ...DEFAULT_SETTINGS, noteFont: 'quattro' }).noteFont).toBe('quattro');
	});

	it('reads back what it wrote', () => {
		const chosen = { theme: 'dark', appTheme: 'dracula', noteFont: 'inter', autoBackup: false, notesLayout: 'list', pullForPath: false } as const;
		expect(settingsFromRows(settingsToRows(chosen))).toEqual(chosen);
		expect(settingsFromRows(settingsToRows(DEFAULT_SETTINGS))).toEqual(DEFAULT_SETTINGS);
	});
});
