import type { Space } from '$lib/data/spaces/Space';
import { ALL, notesHref } from '$lib/ui/navigation';
import { projectIconName } from '$lib/ui/projects/projectIcons';
import type { ProjectFolder } from './ShellViewModel.svelte';

/*
 * What Go to folder lists: the app's own places, each with its icon, and the user's folders (the space, Loose, the
 * projects) by their path.
 */

export interface Place {
	/** Its path ("~/settings/"), and what it is found by. */
	path: string;
	/** Its name in the path. */
	name: string;
	href: string;
	icon: string;
}

const place = (name: string, href: string, icon: string): Place => ({ path: `~/${name}/`, name, href, icon });

/** The app's places, in the order they are shown. */
export const PLACES: Place[] = [
	place('templates', notesHref(ALL, { templates: '1' }), 'template'),
	place('archive', notesHref(ALL, { archived: '1' }), 'archive'),
	place('search', '/search', 'search'),
	place('settings', '/settings', 'settings'),
	place('trash', '/trash', 'trash')
];

/** The place called [name] ("settings"); null for none of the app's. */
export function placeOf(name: string): Place | null {
	return PLACES.find((p) => p.name === name.toLowerCase()) ?? null;
}

export interface OwnFolder {
	path: string;
	/** The path of the folder it is in. */
	parent: string;
	name: string;
	href: string;
	space: Space;
	/** The icon of a project or of Loose; null for the space. */
	icon: string | null;
}

/** The space, then what is in it: Loose, and its projects. */
export function ownFolders(space: Space | null, projects: ProjectFolder[]): OwnFolder[] {
	if (!space) return [];
	const root = `~/${space.name}/`;
	const inside = (name: string, icon: string, href: string): OwnFolder => ({ path: `${root}${name}/`, parent: root, name, href, space, icon });
	return [
		{ path: root, parent: '~/', name: space.name, href: notesHref(), space, icon: null },
		inside('Loose', 'inbox', notesHref({ project: null, loose: true })),
		...projects.map((p) => inside(p.name, projectIconName(p.icon), notesHref({ project: p.id })))
	];
}

/**
 * The [items] whose path has every word of [query] ("uni thesis", "~/university/the"), best first: those whose name
 * starts with its last word, then the ones higher up. All of them, as they are, for no words.
 */
export function matching<T extends { path: string; name: string }>(items: T[], query: string): T[] {
	const words = query.toLowerCase().split(/[~/\s]+/).filter(Boolean);
	if (words.length === 0) return items;
	const last = words[words.length - 1];
	const starts = (x: T) => Number(x.name.toLowerCase().startsWith(last));
	const depth = (x: T) => x.path.split('/').length;
	return items
		.filter((x) => words.every((w) => x.path.toLowerCase().includes(w)))
		.sort((a, b) => starts(b) - starts(a) || depth(a) - depth(b));
}

export interface FolderMatches {
	places: Place[];
	own: OwnFolder[];
	/** What Enter opens: the best of both. */
	best: Place | OwnFolder | null;
}

/** What Go to folder shows for [query]: the user's folders come before the app's places, when both are as good. */
export function goTo(space: Space | null, projects: ProjectFolder[], query: string): FolderMatches {
	const all = matching<Place | OwnFolder>([...ownFolders(space, projects), ...PLACES], query);
	return {
		places: all.filter((x): x is Place => !('space' in x)),
		own: all.filter((x): x is OwnFolder => 'space' in x),
		best: all[0] ?? null
	};
}
