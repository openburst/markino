<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { NoteHit } from '$lib/logic/search/Search';
	import { snippetPieces } from '$lib/logic/search/snippet';
	import Icon from '$lib/ui/components/Icon.svelte';
	import { noteHref } from '$lib/ui/navigation';
	import PathField from '$lib/ui/shell/PathField.svelte';
	import { useSearch } from './useSearch.svelte';

	/**
	 * Search as a page of a phone, one of the places of the path: the same field, with > in
	 * place of ~, and the way back beside it. Its words stay in the address, so that Back from a result finds them again.
	 */
	let query = $state(page.url.searchParams.get('q') ?? '');
	let field: HTMLInputElement;
	let scroller: HTMLDivElement;

	const search = useSearch({
		query: () => query,
		onresults: () => (scroller.scrollTop = 0),
		onleave: () => goto(asked ? `/search?q=${encodeURIComponent(query.trim())}` : '/search', { replace: true, reset: false })
	});
	const { hits, recent, nothing } = $derived(search);
	const asked = $derived(query.trim() !== '');

	onMount(() => {
		// come back to its answers, the keyboard would cover them
		if (query === '') field.focus({ preventScroll: true });
	});

	function open(e: MouseEvent, hit: NoteHit) {
		if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
		e.preventDefault();
		void search.go(hit);
	}

	function clear() {
		query = '';
		field.focus({ preventScroll: true });
	}
	function back() {
		if (history.length > 1) history.back();
		else void goto('/notes');
	}
</script>

<svelte:head><title>Search · Markino</title></svelte:head>

<h1 class="visually-hidden">Search</h1>
{#snippet before()}<button class="bar-button" aria-label="Back" onclick={back}><Icon name="back" size={21} /></button>{/snippet}
<PathField {before}>
	<span class="prompt" aria-hidden="true">&gt;</span>
	<input
		bind:this={field}
		bind:value={query}
		type="text"
		aria-label="Search"
		placeholder="Search your notes"
		autocomplete="off"
		autocapitalize="off"
		enterkeyhint="search"
		onkeydown={(e) => {
			if (e.isComposing) return;
			if (e.key === 'Enter') {
				e.preventDefault();
				// the answers are in sight with the keyboard down: which one to open is a tap
				field.blur();
			} else if (e.key === 'Escape') {
				e.preventDefault();
				if (query) clear();
				else back();
			}
		}}
	/>
	{#if query}<button class="clear" aria-label="Clear search" onclick={clear}><Icon name="close" size={18} /></button>{/if}
</PathField>

<div class="page" bind:this={scroller} data-page-scroll>
	{#if !asked && recent.length > 0}
		<section aria-label="Recent">
			<h2>Recent</h2>
			{#each recent as r (r)}
				<button class="again" onclick={() => (query = r)}><Icon name="history" size={18} /><span>{r}</span></button>
			{/each}
		</section>
	{/if}
	{#if hits.length > 0}
		<section aria-label="Notes">
			<h2>Notes<span>{hits.length}</span></h2>
			<div class="cards">
				{#each hits as hit (hit.id)}
					<a class="card" href={noteHref(hit.id)} onclick={(e) => open(e, hit)}>
						<span class="title">{hit.title}</span>
						{#if hit.snippet}
							<span class="snippet">{#each snippetPieces(hit.snippet) as p, i (i)}{#if p.marked}<mark>{p.text}</mark>{:else}{p.text}{/if}{/each}</span>
						{/if}
						{#if hit.archived}<small>Archived</small>{/if}
					</a>
				{/each}
			</div>
		</section>
	{/if}
	{#if asked && nothing}<p class="nothing">Nothing found for “{query.trim()}”.</p>{/if}
</div>

<style>
	.prompt { flex: none; padding: 0 4px 0 6px; color: var(--field-quiet); font: 700 24px/1 var(--code-font); }
	input {
		flex: 1;
		min-width: 0;
		height: 100%;
		padding: 0 4px;
		border: 0;
		outline: none;
		background: none;
		color: var(--field-text);
		font-size: 18px;
	}
	.clear { flex: none; display: grid; place-items: center; width: 42px; height: 44px; margin-right: -4px; border: 0; border-radius: 10px; background: none; color: var(--field-quiet); }
	.page { flex: 1; min-height: 0; overflow-y: auto; padding: 12px var(--workspace-gutter) calc(28px + var(--safe-bottom)); scrollbar-width: none; }
	section { margin-top: 18px; }
	h2 { margin: 0 0 6px; font-size: 16px; font-weight: 700; }
	h2 span { margin-left: 8px; color: var(--muted); font-size: 13px; font-weight: 400; }
	.again { display: flex; align-items: center; gap: 14px; width: 100%; min-height: 48px; padding: 0 2px; border: 0; background: none; text-align: left; font-size: 15px; }
	.again :global(svg) { flex: none; color: var(--muted); }
	.again span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.title { overflow-wrap: anywhere; font-size: 15px; font-weight: 550; }
	small { color: var(--muted); font-size: 12.5px; }
	.cards { display: grid; gap: 8px; }
	.card { display: grid; gap: 4px; padding: 12px 14px; border: 1px solid var(--line); border-radius: 16px; background: var(--workspace-toolbar); text-decoration: none; }
	.card:active { background: var(--chip); }
	.card .title { font-weight: 680; }
	.snippet {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
		overflow-wrap: anywhere;
		color: var(--muted);
		font-size: 13px;
	}
	mark { border-radius: 3px; background: color-mix(in srgb, var(--accent) 28%, transparent); color: inherit; }
	.nothing { margin: 0; padding: 48px 16px; color: var(--muted); font-size: 16px; text-align: center; overflow-wrap: anywhere; }
</style>
