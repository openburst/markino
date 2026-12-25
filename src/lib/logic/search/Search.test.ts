import { describe, expect, it } from 'vitest';
import { hits, searchWords } from './Search';

describe('search', () => {
	it('reads the words of what is asked', () => {
		expect(searchWords('  Roman   roads? ')).toEqual(['roman', 'roads']);
		expect(searchWords('a "b" café, #travel')).toEqual(['"b"', 'café', '#travel']);
		expect(searchWords('')).toEqual([]);
	});

	it('finds what has every word, in any case', () => {
		expect(hits(['roman', 'road'], 'The ROMAN empire and its roads')).toBe(true);
		expect(hits(['roman', 'rail'], 'The ROMAN empire and its roads')).toBe(false);
		expect(hits([], 'anything')).toBe(true);
	});
});
