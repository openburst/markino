import { listed, unquoted, yamlText } from '$lib/data/transfer/NoteFiles';
import { capTags, noteTypeOf, type Note, type NoteType } from '$lib/data/notes/Note';
import { autoTitle, leadingH1Title, noteTags } from '$lib/logic/notes/NoteLanguage';

/*
 * A note as the file it is saved in, in a folder of the computer (the desktop app). The folder is the space, a folder in
 * it a project, and a note is "Title.md" with its text as it is. Only what the text and the name can't say is written at
 * its top, between two "---": a template, a note in the archive, a title with characters a file's name can't have.
 * Whatever else another app wrote there stays.
 */

/** What neither a file's name nor another app's links can have. */
const FORBIDDEN = /[\\/:*?"<>|#^[\]\u0000-\u001f]+/g;
const MOST_NAME_BYTES = 180;

/** [title] as the name of a file or of a folder, without ".md". */
export function fileName(title: string): string {
	let name = title.replace(FORBIDDEN, ' ').replace(/\s+/g, ' ').trim().replace(/^[. ]+/, '').replace(/[. ]+$/, '');
	const bytes = new TextEncoder();
	while (bytes.encode(name).length > MOST_NAME_BYTES) name = [...name].slice(0, -1).join('').trimEnd();
	return name || 'Untitled';
}

/** [name] with [ext], or "name (2)", "name (3)"…: the first [taken] hasn't. */
export function freeName(name: string, ext: string, taken: (candidate: string) => boolean): string {
	let candidate = name + ext;
	for (let n = 2; taken(candidate); n++) candidate = `${name} (${n})${ext}`;
	return candidate;
}

/** "Recipes/Tiramisù.md" → "Tiramisù". */
export const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1).replace(/\.(?:md|markdown)$/i, '');
/** "Recipes/Tiramisù.md" → "Recipes"; "" at the top. */
export const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')));
export const inFolder = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);

/** Whether [base] is the name a file of a note titled [title] has. */
function isNameOf(base: string, title: string): boolean {
	const name = fileName(title);
	return base === name || (base.startsWith(`${name} (`) && /^\d+\)$/.test(base.slice(name.length + 2)));
}

/** A line a front matter can have: a key, an item of a list, what goes on from the line over, a comment. */
const YAML_LINE = /^(?:\s*$|\s+\S|#|-(?:\s|$)|[^\s:][^:]*:(?:\s|$))/;

/** A file's text apart: what is between the two "---" (null without), the blank lines after, and the note's text. */
export function splitFile(text: string): { front: string[] | null; gap: string; body: string } {
	const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
	let front: string[] | null = null;
	let start = 0;
	if (lines[0] === '---') {
		const end = lines.indexOf('---', 1);
		// a rule over some words and another isn't a front matter
		if (end > 0 && lines.slice(1, end).every((l) => YAML_LINE.test(l))) {
			front = lines.slice(1, end);
			start = end + 1;
		}
	}
	let gap = '';
	while (front && start < lines.length - 1 && lines[start].trim() === '') gap += lines[start++] + '\n';
	const rest = lines.slice(start).join('\n');
	// the last line break is the file's, not the note's
	return { front, gap, body: rest.endsWith('\n') ? rest.slice(0, -1) : rest };
}

const keyOf = (line: string) => /^([^\s:#-][^:]*?)\s*:/.exec(line)?.[1].toLowerCase() ?? null;

/** The value of [key] in [front]; null without one. */
function valueOf(front: string[] | null, key: string): string | null {
	const line = front?.find((l) => keyOf(l) === key);
	return line == null ? null : unquoted(line.slice(line.indexOf(':') + 1)) || null;
}

/** "tags: [a, b]", "tags: a, b" or an item a line. */
function tagsOf(front: string[] | null): string[] {
	const at = front?.findIndex((l) => keyOf(l) === 'tags') ?? -1;
	if (!front || at < 0) return [];
	const value = front[at].slice(front[at].indexOf(':') + 1).trim();
	if (value) return listed(value.replace(/^\[(.*)\]$/, '$1'));
	const out: string[] = [];
	for (let i = at + 1; i < front.length; i++) {
		const item = /^\s*-\s+(.*)$/.exec(front[i]);
		if (!item) break;
		out.push(...listed(item[1]));
	}
	return out;
}

/** [front] with [key] as [value], where it was; without it when null. */
function withValue(front: string[], key: string, value: string | null): string[] {
	const at = front.findIndex((l) => keyOf(l) === key);
	if (at < 0) return value == null ? front : [...front, `${key}: ${value}`];
	let end = at + 1;
	while (end < front.length && /^(?:\s|-)/.test(front[end])) end++;
	return [...front.slice(0, at), ...(value == null ? [] : [`${key}: ${value}`]), ...front.slice(end)];
}

const isTrue = (v: string | null) => /^(?:true|yes)$/i.test(v ?? '');

/**
 * The title of the note in the file [path]: its name. What the name can't hold comes back from the title [written] at
 * the top, or from the text that gave it ("# What now?" is in "What now.md").
 */
function titleOfFile(path: string, body: string, written: string | null): string {
	const base = baseName(path);
	if (written && isNameOf(base, written)) return written;
	const own = leadingH1Title(body) ?? autoTitle(body);
	return isNameOf(base, own) ? own : base;
}

export interface FileNote {
	title: string;
	body: string;
	type: NoteType;
	archived: boolean;
	tags: string[];
}

/** What the file [path] says of its note. */
export function noteOfFile(path: string, text: string): FileNote {
	const { front, body } = splitFile(text);
	const title = titleOfFile(path, body, valueOf(front, 'title'));
	return {
		title,
		body,
		type: noteTypeOf(valueOf(front, 'type')),
		archived: isTrue(valueOf(front, 'archived')),
		tags: capTags([...tagsOf(front), ...noteTags(`${title} ${body}`)])
	};
}

/**
 * The text of the file [path] for [note]. [before]: the file as it was, and the note's title then: what is at its top and
 * isn't Markino's stays, and so do its line breaks.
 */
export function composeFile(note: Pick<Note, 'title' | 'body' | 'type' | 'archived'>, path: string, before?: { text: string; title: string }): string {
	const old = before ? splitFile(before.text) : null;
	let front = old?.front ?? [];
	const type = valueOf(front, 'type');
	if (note.type === 'template') {
		if (noteTypeOf(type) !== 'template') front = withValue(front, 'type', 'template');
	} else if (noteTypeOf(type) === 'template') front = withValue(front, 'type', null);
	if (note.archived !== isTrue(valueOf(front, 'archived'))) front = withValue(front, 'archived', note.archived ? 'true' : null);
	const written = valueOf(front, 'title');
	// a "title" another app keeps for itself is left as it is
	if (written == null || written === before?.title) {
		const needed = titleOfFile(path, note.body, null) === note.title ? null : note.title;
		if (needed !== written) front = withValue(front, 'title', needed == null ? null : yamlText(needed));
	}
	const head = front.length > 0 ? `---\n${front.join('\n')}\n---\n${old?.front ? old.gap : '\n'}` : note.body.startsWith('---') ? '---\n---\n' : '';
	const text = `${head}${note.body}\n`;
	return before?.text.includes('\r\n') ? text.replace(/\n/g, '\r\n') : text;
}
