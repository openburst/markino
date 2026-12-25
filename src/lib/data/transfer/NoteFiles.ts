import { noteTypeOf, type Note, type NoteType } from '$lib/data/notes/Note';
import { fencedLines, headingWords, parseBlocks, replaceInProse } from '$lib/logic/notes/markdownBlocks';
import { letteredLines } from '$lib/logic/notes/letteredLists';
import { resizePicture } from '$lib/logic/notes/noteImages';
import { autoTitle, hasAutoTitle } from '$lib/logic/notes/NoteLanguage';

/*
 * A note as a Markdown file, the only format notes are saved in. One in a project says which at its top:
 *
 *     ---
 *     project: Recipes
 *     ---
 *
 * Any Markdown file reads: its title is the one of its front matter (as Obsidian writes it, or a .pallino file), or its
 * first "# heading"; "tags" and "type" are read there too.
 */

export interface ImportedNote {
	title: string;
	tags: string[];
	body: string;
	project: string | null;
	type: NoteType;
}

const HIGHLIGHT = /(?<![\p{L}\p{N}=])==(?![\s=])[^=\n]+(?<![\s=])==(?![\p{L}\p{N}=])/gu;

/**
 * Markdown other apps read the same way: ==highlight== keeps only its text (elsewhere there is none). In code, formulas
 * and web addresses nothing changes. The items of a list with letters, which Markdown hasn't, end with two spaces:
 * elsewhere they would be one paragraph. A picture is its Markdown alone, "![caption](img/…)": how wide it is here is a
 * comment only Markino reads.
 */
export function portableMarkdown(body: string): string {
	const highlit = replaceInProse(body, HIGHLIGHT, (m) => m.slice(2, -2));
	return pictureLinesPlain(letteredLinesApart(highlit));
}

/** The ">" a line starts with, in a quote or a callout. */
const quotesOf = (line: string) => /^(?:[ \t]{0,3}>[ \t]?)*/.exec(line)![0];

function pictureLinesPlain(body: string): string {
	if (!/<!-- (?:markino|pallino): width=/.test(body)) return body;
	const fenced = fencedLines(body);
	const plain = (l: string) => {
		const quote = quotesOf(l);
		return quote + resizePicture(l.slice(quote.length), 100);
	};
	return body.split('\n').map((l, i) => (fenced.has(i) ? l : plain(l))).join('\n');
}

function letteredLinesApart(body: string): string {
	const lines = body.split('\n');
	const quotes = lines.map(quotesOf);
	const words = lines.map((l, i) => l.slice(quotes[i].length));
	const letters = letteredLines(words);
	if (letters.size === 0) return body;
	const fenced = fencedLines(body);
	return lines
		.map((l, i) => {
			const together = i + 1 < lines.length && words[i].trim() !== '' && words[i + 1].trim() !== '' && (quotes[i] === '') === (quotes[i + 1] === '');
			const apart = together && (letters.has(i) || letters.has(i + 1)) && !fenced.has(i);
			return apart ? l.trimEnd() + '  ' : l;
		})
		.join('\n');
}

/** [name] as YAML reads it back: as it is, or in quotes when it could be something else ("true", "2026", "a: b"). */
const yamlText = (name: string) =>
	/^\p{L}(?:[\p{L}\p{N} _.&'()+/-]*[\p{L}\p{N}.)+])?$/u.test(name) && !/^(?:true|false|null|yes|no|on|off|y|n)$/i.test(name) ? name : JSON.stringify(name);

/**
 * A note as plain Markdown: the [project] it is in, if any, then its text without what only Markino understands, under
 * "# Title" only when the title is one written apart and the text has no "# heading" of its own.
 */
export function noteMarkdown(note: Note, project: string | null = null): string {
	const body = portableMarkdown(note.body.trim());
	const title = note.title.replace(/\n/g, ' ').trim();
	const heading = title !== '' && !hasAutoTitle(note) && !parseBlocks(body).some((b) => b.kind === 'H1');
	return (project ? `---\nproject: ${yamlText(project)}\n---\n\n` : '') + (heading ? `# ${title}\n\n` : '') + body + '\n';
}

/** "Charity dinner – menu" → "charity-dinner-menu". */
export function fileSlug(title: string): string {
	return title
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 60);
}

export function noteFileName(note: Note): string {
	return `${fileSlug(note.title) || `note-${note.id.slice(0, 8)}`}.md`;
}

export function isNoteFile(name: string): boolean {
	return /\.(md|markdown|txt|pallino)$/i.test(name);
}

/** "a" and 'a' in a front matter are a. */
function unquoted(v: string): string {
	const text = v.trim();
	if (/^".*\\.*"$/.test(text)) {
		try {
			return String(JSON.parse(text));
		} catch {
			// not one of JSON's: as it is written
		}
	}
	return text.replace(/^(["'])(.*)\1$/, '$2');
}

/** The tags of "one, #two, 'three'". */
const listed = (v: string) => v.split(',').map((t) => unquoted(t).replace(/^#/, '')).filter(Boolean);

/** Reads a note from any Markdown file, where the first "# heading", or [fallbackTitle], is the title. */
export function parseNoteMarkdown(text: string, fallbackTitle = 'Imported note'): ImportedNote {
	const lines = text.replace(/\r\n?/g, '\n').split('\n');
	let title: string | null = null;
	let tags: string[] = [];
	let project: string | null = null;
	let type: NoteType = 'note';
	let bodyStart = 0;
	if (lines[0]?.trim() === '---') {
		const end = lines.slice(1).findIndex((l) => l.trim() === '---');
		if (end >= 0) {
			let k = '';
			for (const l of lines.slice(1, end + 1)) {
				// "tags:" and an item a line, as Obsidian writes them
				const item = /^\s*-\s+(.*)$/.exec(l);
				if (item) {
					if (k === 'tags') tags.push(...listed(item[1]));
					continue;
				}
				const colon = l.indexOf(':');
				k = (colon < 0 ? l : l.slice(0, colon)).trim().toLowerCase();
				const v = colon < 0 ? '' : l.slice(colon + 1).trim();
				if (k === 'title') title = unquoted(v) || null;
				else if (k === 'project') project = unquoted(v) || null;
				else if (k === 'type') type = noteTypeOf(v);
				else if (k === 'tags') tags = listed(v.replace(/^\[(.*)\]$/, '$1'));
			}
			bodyStart = end + 2;
		}
	}
	let body = lines.slice(bodyStart).join('\n').trim();
	if (title == null) {
		const m = /^#\s+(.+)/u.exec(body.split('\n')[0] ?? '');
		const heading = m ? headingWords(m[1]).trim() : '';
		if (heading) {
			title = heading;
			body = body.split('\n').slice(1).join('\n').trim();
		}
	}
	if (title == null && fileSlug(fallbackTitle) === fileSlug(autoTitle(body))) title = autoTitle(body);
	return { title: title ?? fallbackTitle, tags, body, project, type };
}

/** "charity-dinner-menu.md" → "Charity dinner menu", the title of a file without one. */
export function titleFromFileName(name: string): string {
	const base = name.split('/').pop()!.replace(/\.[^.]+$/, '').replace(/-/g, ' ');
	return base.charAt(0).toUpperCase() + base.slice(1);
}
