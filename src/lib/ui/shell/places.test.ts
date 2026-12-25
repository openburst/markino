import { describe, expect, it } from 'vitest';
import type { ProjectId, SpaceId } from '$lib/data/ids';
import type { Space } from '$lib/data/spaces/Space';
import { ownFolders } from './places';
import type { ProjectFolder } from './ShellViewModel.svelte';

const space: Space = { id: 'u' as SpaceId, name: 'University' };
const project = (id: string, name: string): ProjectFolder => ({ id: id as ProjectId, space: space.id, name, icon: '', count: 0 });
const projects = [project('t', 'Thesis'), project('e', 'Exams'), project('s', 'Search for a flat')];
const paths = (items: { path: string }[]) => items.map((x) => x.path);

describe('the folders of Go to folder', () => {
	it('has the space, Loose and the projects', () => {
		const own = ownFolders(space, projects);
		expect(paths(own)).toEqual(['~/University/', '~/University/Loose/', '~/University/Thesis/', '~/University/Exams/', '~/University/Search for a flat/']);
		expect(own.map((x) => x.href)).toEqual(['/notes', '/notes?loose=1', '/notes?project=t', '/notes?project=e', '/notes?project=s']);
		expect(ownFolders(null, projects)).toEqual([]);
	});
});
