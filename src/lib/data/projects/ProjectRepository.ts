import type { Flow } from '$lib/data/Flow';
import type { ProjectId, SpaceId } from '$lib/data/ids';
import type { Project } from './Project';

export interface ProjectRepository {
	/** Every project, in their order. */
	observeProjects(): Flow<Project[]>;
	/** The project of that name (as "&" reads names), made if there isn't one. */
	ensure(space: SpaceId, name: string): Promise<Project>;
	/** Renames a project; false for an empty name or one another project has. */
	rename(id: ProjectId, name: string): Promise<boolean>;
	/** Gives a project the icon of [icon] (logic/projects/projectIcons.ts), or none for ""; false when it isn't there. */
	setIcon(id: ProjectId, icon: string): Promise<boolean>;
	/** Puts a project in the trash, with the id of its entry; its notes stay, without it until it comes back. */
	delete(id: ProjectId): Promise<number | null>;
}
