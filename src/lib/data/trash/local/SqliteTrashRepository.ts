import type { LocalStore } from '$lib/data/local/LocalStore';
import { insertNote } from '$lib/data/local/codecs';
import type { Statement } from '$lib/data/local/protocol';
import type { TrashRepository } from '../TrashRepository';
import { TRASH_DAYS, type Trashed } from '../Trash';

export class SqliteTrashRepository implements TrashRepository {
	constructor(private readonly store: LocalStore) {}

	observeTrash() {
		return this.store.trash;
	}

	/** Forgets what has been in the trash longer than TRASH_DAYS; run once at start. */
	async dropOld(): Promise<void> {
		const limit = (this.store.clock.today() - TRASH_DAYS) * 1440;
		const old = (await this.store.trash.current()).filter((e) => e.at < limit);
		if (old.length > 0) await this.store.write(old.map((e) => ({ sql: 'DELETE FROM trash WHERE id = ?', bind: [e.id] })));
	}

	async restore(id: number): Promise<boolean> {
		const entry = (await this.store.trash.current()).find((e) => e.id === id);
		if (!entry) return false;
		await this.store.write([...this.restoreStatements(entry), { sql: 'DELETE FROM trash WHERE id = ?', bind: [id] }]);
		return true;
	}

	private restoreStatements({ note, project, members }: Trashed): Statement[] {
		const out: Statement[] = [];
		if (project) {
			out.push(
				{
					sql: 'INSERT OR REPLACE INTO projects (id, space_id, position, name, icon) VALUES (?, ?, (SELECT COALESCE(MAX(position), -1) + 1 FROM projects), ?, ?)',
					bind: [project.id, project.space, project.name, project.icon]
				},
				// the notes it had, where they are still in no project
				...members.map((n) => ({ sql: 'UPDATE notes SET project_id = ? WHERE id = ? AND project_id IS NULL', bind: [project.id, n] }))
			);
		}
		if (note) out.push(...insertNote(note));
		return out;
	}

	async forget(id: number): Promise<void> {
		await this.store.write([{ sql: 'DELETE FROM trash WHERE id = ?', bind: [id] }]);
	}

	async empty(): Promise<void> {
		await this.store.write([{ sql: 'DELETE FROM trash' }]);
	}
}
