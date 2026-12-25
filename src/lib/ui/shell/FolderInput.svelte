<script lang="ts">
	import type { NoteHeader } from '$lib/data/notes/Note';
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { shell } from '$lib/ui/context';
	import { ALL, noteHref, type Scope } from '$lib/ui/navigation';
	import Icon from '$lib/ui/components/Icon.svelte';
	import { ownFolders, PLACES } from './places';

	let {
		query = $bindable(),
		scope = ALL,
		library,
		onclose,
		onsearch
	}: {
		query: string;
		scope?: Scope;
		library?: 'Archive' | 'Templates';
		onclose: () => void;
		onsearch: (words: string) => void;
	} = $props();
	const { app, vm } = shell();
	let field: HTMLInputElement;
	let active = $state(0);
	let notes = $state.raw<NoteHeader[]>([]);
	$effect(() => app.notes.observeNoteHeaders().subscribe((v) => (notes = v)));

	type PathOption = { path: string; href: string; icon?: string };

	const space = $derived(vm.uiState.space);
	const own = $derived(ownFolders(space, vm.uiState.projects));
	const options = $derived<PathOption[]>([
		...own.map(({ path, href, icon }) => ({ path, href, icon: icon ?? undefined })),
		// (a search is the bar's other half: Tab)
		...PLACES.filter((p) => p.name !== 'search').map(({ path, href, icon }) => ({ path, href, icon }))
	]);

	/** The folders with notes in them, each by its path as it is compared: Loose, then the projects. */
	const leaves = $derived(own.slice(1).map(({ path }, i) => ({ path, norm: path.slice(2, -1).toLowerCase(), project: vm.uiState.projects[i - 1]?.id ?? null })));
	const currentLeaf = $derived(scope.project || scope.loose ? leaves.find((l) => l.project === scope.project) : undefined);

	/** The notes of [leaf] with [filter] in their title; of the page's own library, for the folder shown. */
	function notesIn(leaf: (typeof leaves)[number], filter: string): PathOption[] {
		const lib = leaf === currentLeaf ? library : undefined;
		const projects = new Set(vm.uiState.projects.map((p) => p.id));
		return notes
			.filter((n) => {
				if (lib === 'Templates' ? n.type !== 'template' : n.type !== 'note' || n.archived !== (lib === 'Archive')) return false;
				const inLeaf = leaf.project == null ? n.projectId == null || !projects.has(n.projectId) : n.projectId === leaf.project;
				return inLeaf && n.title.toLowerCase().includes(filter);
			})
			.sort((a, b) => a.title.localeCompare(b.title))
			.map((n) => ({ path: leaf.path + n.title, href: noteHref(n.id), icon: n.type === 'template' ? 'template' : 'noteDoc' }));
	}

	const matches = $derived.by(() => {
		const raw = query.trim();
		const isPath = raw.startsWith('~') || raw.includes('/');
		const q = raw.toLowerCase().replace(/^~?\//, '').replace(/^~$/, '').replace(/\/$/, '');
		const exact = '~/' + (q ? q + '/' : '');
		const folderMatches = options
			.filter(({ path }) => path.toLowerCase().includes(q))
			.sort((a, b) => Number(b.path.toLowerCase() === exact) - Number(a.path.toLowerCase() === exact)
				|| a.path.split('/').length - b.path.split('/').length);
		let noteMatches: PathOption[] = [];
		if (isPath) {
			const leaf = leaves.find((l) => q === l.norm || q.startsWith(l.norm + '/'));
			if (leaf) noteMatches = notesIn(leaf, q === leaf.norm ? '' : q.slice(leaf.norm.length + 1));
		} else if (q && currentLeaf) {
			noteMatches = notesIn(currentLeaf, q);
		}
		return [...folderMatches, ...noteMatches].slice(0, 30);
	});

	const selected = $derived(matches.length ? Math.min(active, matches.length - 1) : 0);

	onMount(() => {
		field.focus({ preventScroll: true });
		field.select();
	});

	function choose(href: string) {
		onclose();
		void goto(href);
	}

	function keydown(event: KeyboardEvent) {
		if (event.isComposing) return;
		if (event.key === 'Enter' && matches[selected]) {
			event.preventDefault();
			choose(matches[selected].href);
		} else if (matches.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
			event.preventDefault();
			active = (selected + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
			document.getElementById('folder-' + active)?.scrollIntoView({ block: 'nearest' });
		}
	}
</script>

<input bind:this={field} value={query} aria-label="Folder path" role="combobox" aria-controls="folder-options"
	aria-autocomplete="list" aria-expanded="true" aria-activedescendant={matches[selected] ? 'folder-' + selected : undefined}
	autocomplete="off" autocapitalize="off" spellcheck="false" oninput={(e) => {
		active = 0;
		const value = e.currentTarget.value;
		if (value.startsWith('>')) onsearch(value.slice(1).trimStart());
		else query = value;
	}}
	onkeydown={keydown} />
<div class="suggestions" id="folder-options" role="listbox" aria-label="Matching folders">
	{#each matches as match, index (match.href)}
		<button role="option" tabindex="-1" aria-selected={selected === index} id={'folder-' + index}
			onmousedown={(e) => e.preventDefault()} onclick={() => choose(match.href)}>
			<Icon name={match.icon ?? 'folder'} size={17} />
			<span>{match.path}</span>
		</button>
	{:else}
		<p>No matching folders</p>
	{/each}
</div>

<style>
	input {
		width: 100%; height: 100%; min-width: 0; padding: 0 12px; background: transparent;
		font: 14px var(--code-font); color: var(--text); border: 0; outline: none;
	}
	button {
		display: flex; align-items: center; gap: 10px; width: 100%; padding: 10px;
		font: 13px var(--code-font); text-align: left; color: var(--text); overflow-wrap: anywhere;
		background: transparent; border: 0; border-radius: 6px;
	}
	button :global(svg) { flex: none; color: var(--muted); }
	button[aria-selected=true], button:hover { background: var(--chip); }
	p { color: var(--muted); padding-inline: 10px; font-size: 13px; }
</style>
