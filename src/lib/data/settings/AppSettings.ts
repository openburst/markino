/** Light, dark, or whatever the computer uses. */
export type ThemeMode = 'system' | 'light' | 'dark';

/**
 * The app's theme, chosen in Settings: its neutral colours and its typefaces, in light and dark alike. Its key is how it
 * is saved; one not known (from a newer version, or from a backup of Pallino) reads as Markino.
 * - markino: paper and cocoa, from the brand's beige and brown; serif titles, Inter.
 * - typewriter: paper and ink, almost black and white; everything in iA Writer Quattro.
 * - dracula: Dracula's night of greys and purple, with its light twin Alucard; JetBrains Mono titles, Inter.
 */
export type AppTheme = 'markino' | 'typewriter' | 'dracula';

export const APP_THEMES: AppTheme[] = ['markino', 'typewriter', 'dracula'];

/** The typeface of notes: the theme's, unless another is chosen in Settings. One not known reads as the theme's. */
export type NoteFont = 'theme' | 'system' | 'inter' | 'literata' | 'quattro';

export const NOTE_FONTS: NoteFont[] = ['theme', 'system', 'inter', 'literata', 'quattro'];

/**
 * How Notes, its archive and the templates lay their notes out: cards in a grid, or one note per row. One not known
 * (from a newer version) reads as the grid.
 */
export type NotesLayout = 'grid' | 'list';

/** Every preference set in Settings, or from the pages' own menus. */
export interface AppSettings {
	theme: ThemeMode;
	/** The theme: its colours and typefaces (ui/theme/themes.ts). */
	appTheme: AppTheme;
	/** The typeface of notes: the theme's, or another. */
	noteFont: NoteFont;
	/** Every change saves a backup, a moment later: the last one stays in this browser. */
	autoBackup: boolean;
	notesLayout: NotesLayout;
	/** On a phone, a pull down at the top of a page opens the path. */
	pullForPath: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
	theme: 'system',
	appTheme: 'markino',
	noteFont: 'theme',
	autoBackup: true,
	notesLayout: 'grid',
	pullForPath: true
};

/** The settings as the key-value rows of their table (and as a backup carries them). */
export function settingsToRows(s: AppSettings): Record<string, string> {
	return {
		theme: s.theme,
		appTheme: s.appTheme,
		noteFont: s.noteFont,
		autoBackup: String(s.autoBackup),
		notesLayout: s.notesLayout,
		pullForPath: String(s.pullForPath)
	};
}

export function settingsFromRows(rows: Record<string, string>): AppSettings {
	const theme = (rows.theme ?? '').toLowerCase();
	return {
		theme: theme === 'light' || theme === 'dark' ? theme : 'system',
		appTheme: APP_THEMES.find((t) => t === rows.appTheme) ?? 'markino',
		noteFont: NOTE_FONTS.find((f) => f === rows.noteFont) ?? 'theme',
		autoBackup: rows.autoBackup !== 'false',
		notesLayout: rows.notesLayout === 'list' ? 'list' : 'grid',
		pullForPath: rows.pullForPath !== 'false'
	};
}
