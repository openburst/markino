import type { AppTheme, NoteFont } from '$lib/data/settings/AppSettings';

/*
 * The themes as Settings shows them: their names, and what each one's preview is drawn with. The
 * colours the app is drawn with are in app.css, by data-app-theme on the root; these are the same.
 */

/** What a theme's preview is drawn with: its page, its text, a chip, its main colour and a header. */
export interface ThemePreview {
	surface: string;
	text: string;
	chip: string;
	accent: string;
	header: string;
}

interface ThemeLook {
	label: string;
	light: ThemePreview;
	dark: ThemePreview;
}

const COCOA = '#2b2019';

export const THEME_LOOKS: Record<AppTheme, ThemeLook> = {
	markino: {
		label: 'Markino',
		light: { surface: '#fffcf8', text: '#221a13', chip: '#f3ede5', accent: '#2b2019', header: COCOA },
		dark: { surface: '#16120f', text: '#f4ede5', chip: '#2b241e', accent: '#e9d6bd', header: COCOA }
	},
	typewriter: {
		label: 'Typewriter',
		light: { surface: '#fbfbf8', text: '#141414', chip: '#f0f0eb', accent: '#1b1b1b', header: '#1b1b1b' },
		dark: { surface: '#121212', text: '#ededea', chip: '#232323', accent: '#ededea', header: '#1b1b1b' }
	},
	// Dracula's palette (draculatheme.com, MIT: static/licenses/Dracula-MIT.txt), Alucard in light; a pink chip
	dracula: {
		label: 'Dracula',
		light: { surface: '#fffbeb', text: '#1f1f1f', chip: '#ff79c6', accent: '#5235b0', header: '#44475a' },
		dark: { surface: '#282a36', text: '#f8f8f2', chip: '#ff79c6', accent: '#bd93f9', header: '#44475a' }
	}
};

/** The name of a notes' typeface in Settings, and the font it is shown in there. */
export const NOTE_FONT_LOOKS: Record<NoteFont, { label: string; family: string }> = {
	theme: { label: "Theme's", family: 'var(--theme-note-font)' },
	system: { label: 'System', family: 'system-ui, sans-serif' },
	inter: { label: 'Inter', family: "'Inter Variable', sans-serif" },
	literata: { label: 'Literata', family: "'Literata Variable', serif" },
	quattro: { label: 'iA Writer Quattro', family: "'iA Writer Quattro', monospace" }
};
