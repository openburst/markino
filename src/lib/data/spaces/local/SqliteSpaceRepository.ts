import { newSpaceId } from '$lib/data/ids';
import type { LocalStore } from '$lib/data/local/LocalStore';
import type { Statement } from '$lib/data/local/protocol';
import type { Space } from '../Space';
import type { SpaceRepository } from '../SpaceRepository';

/** The statement that writes the space's row. */
export function spaceStatement(s: Space): Statement {
	return {
		sql: 'INSERT INTO spaces (id, name) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name',
		bind: [s.id, s.name]
	};
}

export class SqliteSpaceRepository implements SpaceRepository {
	constructor(private readonly store: LocalStore) {}

	observeSpace() {
		return this.store.space;
	}

	async create(name: string): Promise<Space | null> {
		if (name.trim() === '') return null;
		const there = await this.store.space.current();
		const space: Space = { id: there?.id ?? newSpaceId(), name: name.trim() };
		await this.store.write([spaceStatement(space)]);
		return space;
	}

	async rename(name: string): Promise<boolean> {
		const space = await this.store.space.current();
		if (!space || name.trim() === '') return false;
		await this.store.write([spaceStatement({ ...space, name: name.trim() })]);
		return true;
	}
}
