import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { expect, it } from 'vitest';
import { prepare, SCHEMA_VERSION } from './schema';

it('takes a database of the first version to this one, with its space', async () => {
	const db = new (await sqlite3InitModule()).oo1.DB(':memory:');
	prepare(db);
	db.exec('ALTER TABLE spaces ADD COLUMN palette INTEGER NOT NULL DEFAULT 1');
	db.exec("INSERT INTO spaces (id, name, palette) VALUES ('s', 'Studio', 3)");
	db.exec('PRAGMA user_version = 1');

	expect(prepare(db)).toEqual({ created: false });
	expect(db.selectValue('PRAGMA user_version')).toBe(SCHEMA_VERSION);
	expect(db.selectObjects('SELECT * FROM spaces')).toEqual([{ id: 's', name: 'Studio' }]);
});
