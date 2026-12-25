/* How a project is written in a note: "&charity-dinner". */

/** "&project": not inside a word ("R&D"), and not an HTML entity ("&amp;"). */
export const PROJECT_RE = '(?<![\\p{L}\\p{N}&])&([\\p{L}\\p{N}][\\p{L}\\p{N}_-]*)(?![\\p{L}\\p{N}_-]*;)';

/** "Charity dinner", "&charity-dinner" and "CharityDinner" are the same project. */
export function projectKey(name: string): string {
	return name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

/** A project name from what was typed after &: "charity-dinner" → "Charity dinner". */
export function projectNameFrom(token: string): string {
	const name = token.replace(/[-_]/g, ' ').trim();
	return name.charAt(0).toUpperCase() + name.slice(1);
}
