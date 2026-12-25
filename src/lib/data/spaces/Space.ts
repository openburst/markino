import type { SpaceId } from '$lib/data/ids';

/**
 * The place where everything written is, as a vault: there is one, named by the user at the first start. Its projects
 * are its folders. It is a name and nothing else: the colours are the theme's.
 */
export interface Space {
	id: SpaceId;
	name: string;
}
