import type { Space } from '$lib/data/spaces/Space';
import { ALL, notesHref } from '$lib/ui/navigation';
import { projectIconName } from '$lib/ui/projects/projectIcons';
import type { ProjectFolder } from './ShellViewModel.svelte';

/** Where Go to folder leads: a [path] ("~/settings/"), and the page it is. */
export interface Place {
	path: string;
	href: string;
	icon: string;
}

/** The app's own places, in the order they are shown. */
export const PLACES: Place[] = [
	{ path: '~/templates/', href: notesHref(ALL, { templates: '1' }), icon: 'template' },
	{ path: '~/archive/', href: notesHref(ALL, { archived: '1' }), icon: 'archive' },
	{ path: '~/settings/', href: '/settings', icon: 'settings' },
	{ path: '~/trash/', href: '/trash', icon: 'trash' }
];

/** The space, then what is in it: Loose, and its projects. */
export function ownFolders(space: Space | null, projects: ProjectFolder[]): Place[] {
	if (!space) return [];
	const root = `~/${space.name}/`;
	return [
		{ path: root, href: notesHref(), icon: 'folder' },
		{ path: `${root}Loose/`, href: notesHref({ project: null, loose: true }), icon: 'inbox' },
		...projects.map((p) => ({ path: `${root}${p.name}/`, href: notesHref({ project: p.id }), icon: projectIconName(p.icon) }))
	];
}
