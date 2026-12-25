import { onDestroy } from 'svelte';
import { goto } from '$app/navigation';
import { searchWords, type NoteHit } from '$lib/logic/search/Search';
import { shell } from '$lib/ui/context';
import { noteHref } from '$lib/ui/navigation';

/** How long after the last key the search runs: typing never waits for it. */
const WAIT_MS = 100;
/** The results shown. */
const SHOWN = 40;

/**
 * The search of the bar on a computer and of its page on a phone: the notes that answer [query], and the last searches.
 * Called as a component starts. [onresults]: other answers are shown; [onleave]: one of them is about to be opened, once
 * it is done.
 */
export function useSearch({ query, onresults, onleave }: { query: () => string; onresults?: () => void; onleave?: () => void | Promise<void> }) {
	const { app } = shell();

	// the last three searches (the setting recentSearches, in the backups too)
	let recent = $state.raw<string[]>([]);
	const stopValues = app.settings.observeValues().subscribe((v) => {
		try {
			const list = JSON.parse(v.recentSearches ?? '[]');
			recent = Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string').slice(0, 3) : [];
		} catch {
			recent = [];
		}
	});
	onDestroy(stopValues);

	/** [q] at the top of the recent searches, once, three at most. */
	function remember(q: string) {
		const cleaned = q.trim();
		if (cleaned === '') return;
		const next = [cleaned, ...recent.filter((r) => r.toLowerCase() !== cleaned.toLowerCase())].slice(0, 3);
		if (JSON.stringify(next) !== JSON.stringify(recent)) void app.settings.setValues({ recentSearches: JSON.stringify(next) });
	}
	$effect(() => {
		const q = query();
		if (!q.trim()) return;
		const pause = setTimeout(() => remember(q), 1500);
		return () => clearTimeout(pause);
	});

	/** The notes found, and whether they answer something: nothing asked finds nothing, and isn't "nothing found". */
	let hits = $state.raw<NoteHit[]>([]);
	let answered = $state(false);
	let active = $state(0);

	// Enter can start the pending lookup immediately. Ignore old worker replies after typing.
	let lookup: (() => Promise<void>) | undefined;
	let first = true;
	$effect(() => {
		const words = searchWords(query());
		let pending: Promise<void> | undefined;
		async function run() {
			const found = words.length > 0 ? await app.notes.search(words, SHOWN) : [];
			if (lookup === start) {
				hits = found;
				answered = words.length > 0;
				active = 0;
				onresults?.();
			}
		}
		const start = () => (pending ??= run());
		lookup = start;
		const timer = setTimeout(start, first ? 0 : WAIT_MS);
		first = false;
		return () => {
			clearTimeout(timer);
			lookup = undefined;
		};
	});

	async function go(hit: NoteHit | undefined) {
		if (!hit) return;
		remember(query());
		await onleave?.();
		void goto(noteHref(hit.id));
	}

	return {
		get recent() {
			return recent;
		},
		get hits() {
			return hits;
		},
		/** What is asked was looked for, and no note has it. */
		get nothing() {
			return answered && hits.length === 0;
		},
		/** The result Enter opens. */
		get active() {
			return active;
		},
		set active(i: number) {
			active = i;
		},
		go,
		/** Enter: the result chosen among the answers to what is written now, even typed a moment ago. */
		async enter() {
			const current = lookup;
			await current?.();
			if (current && current === lookup) await go(hits[active]);
		}
	};
}
