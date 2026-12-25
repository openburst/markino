import { describe, expect, it } from 'vitest';
import type { ProjectId, SpaceId } from '$lib/data/ids';
import type { Space } from '$lib/data/spaces/Space';
import { goTo, matching, ownFolders, PLACES, placeOf } from './places';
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
		expect(own[2].parent).toBe('~/University/');
		expect(ownFolders(null, projects)).toEqual([]);
	});

	it('finds each word in the path, however it is written', () => {
		const own = ownFolders(space, projects);
		expect(paths(matching(own, 'uni the'))).toEqual(['~/University/Thesis/']);
		expect(paths(matching(own, '~/university/thesis/'))).toEqual(['~/University/Thesis/']);
		expect(matching(own, ' ~/ ')).toBe(own);
		expect(matching(own, 'nowhere')).toEqual([]);
	});

	it('puts first what starts with the last word, then what is higher up', () => {
		expect(goTo(space, projects, 'uni').best?.path).toBe('~/University/');
		expect(goTo(space, projects, 'ex').best?.path).toBe('~/University/Exams/');
		expect(goTo(space, projects, 'sea').best?.path).toBe('~/search/');
		expect(goTo(space, projects, '').places).toHaveLength(PLACES.length);
		expect(goTo(space, projects, 'nowhere')).toEqual({ places: [], own: [], best: null });
	});

	it('knows a place by its name', () => {
		expect(placeOf('Settings')?.href).toBe('/settings');
		expect(placeOf('University')).toBeNull();
	});
});
