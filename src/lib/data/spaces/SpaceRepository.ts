import type { Flow } from '$lib/data/Flow';
import type { Space } from './Space';

/** The space everything is in. */
export interface SpaceRepository {
	/** The space; null until it has a name (the first start). */
	observeSpace(): Flow<Space | null>;
	/** Makes the space, called [name]; the one there is, if any, takes the name. Null for an empty name. */
	create(name: string): Promise<Space | null>;
	/** Changes the space's name; false for an empty one, or when there is no space. */
	rename(name: string): Promise<boolean>;
}
