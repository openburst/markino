/** A part of the path a page is at: ~, the space, a folder in it, a library of notes, a place of the app's, or the page's own title. */
export interface Crumb {
	kind: 'root' | 'space' | 'folder' | 'library' | 'place' | 'title';
	name: string;
	href: string;
	icon?: string;
}
