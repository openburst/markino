import { newProjectId, type ProjectId, type SpaceId } from '$lib/data/ids';
import type { LocalStore } from '$lib/data/local/LocalStore';
import { suggestProjectIcon } from '$lib/logic/projects/projectIcons';
import { sameProjectName, type Project } from '../Project';
import type { ProjectRepository } from '../ProjectRepository';

export class SqliteProjectRepository implements ProjectRepository {
	constructor(private readonly store: LocalStore) {}

	observeProjects() {
		return this.store.projects;
	}

	async ensure(space: SpaceId, name: string): Promise<Project> {
		const projects = await this.store.projects.current();
		const found = projects.find((p) => p.space === space && sameProjectName(p.name, name));
		if (found) return found;
		// the icon its name suggests, if any ("Exams" a graduation cap); the user can change it
		const project: Project = { id: newProjectId(), space, name: name.trim(), icon: suggestProjectIcon(name) ?? '' };
		await this.store.write([
			{
				sql: 'INSERT INTO projects (id, space_id, position, name, icon) VALUES (?, ?, (SELECT COALESCE(MAX(position), -1) + 1 FROM projects), ?, ?)',
				bind: [project.id, project.space, project.name, project.icon]
			}
		]);
		return project;
	}

	async setIcon(id: ProjectId, icon: string): Promise<boolean> {
		const projects = await this.store.projects.current();
		if (!projects.some((x) => x.id === id)) return false;
		await this.store.write([{ sql: 'UPDATE projects SET icon = ? WHERE id = ?', bind: [icon, id] }]);
		return true;
	}

	async rename(id: ProjectId, name: string): Promise<boolean> {
		const projects = await this.store.projects.current();
		const p = projects.find((x) => x.id === id);
		if (!p || name.trim() === '' || projects.some((x) => x.id !== id && x.space === p.space && sameProjectName(x.name, name))) return false;
		await this.store.write([{ sql: 'UPDATE projects SET name = ? WHERE id = ?', bind: [name.trim(), id] }]);
		return true;
	}

	async delete(id: ProjectId): Promise<number | null> {
		const projects = await this.store.projects.current();
		const p = projects.find((x) => x.id === id);
		if (!p) return null;
		// its notes stay where they are; putting it back gives it back to them
		const notes = (await this.store.noteHeaders.current()).filter((n) => n.projectId === id).map((n) => n.id);
		const { id: entry, statement } = this.store.trashEntry({ label: `Project “${p.name}”`, note: null, project: p, members: notes });
		await this.store.write([
			statement,
			{ sql: 'DELETE FROM projects WHERE id = ?', bind: [id] },
			{ sql: 'UPDATE notes SET project_id = NULL WHERE project_id = ?', bind: [id] }
		]);
		return entry;
	}
}
