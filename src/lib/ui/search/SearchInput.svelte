<script lang="ts">
	import { snippetPieces } from '$lib/logic/search/snippet';
	import Icon from '$lib/ui/components/Icon.svelte';
	import { onMount } from 'svelte';
	import { useSearch } from './useSearch.svelte';

	let { query = $bindable(), onclose }: { query: string; onclose: () => void } = $props();

	let field: HTMLInputElement;
	onMount(() => {
		field.focus({ preventScroll: true });
		field.select();
	});
	let suggestions: HTMLDivElement;
	const search = useSearch({ query: () => query, onresults: () => (suggestions.scrollTop = 0), onleave: () => onclose() });
	const { hits, recent, active, nothing } = $derived(search);

	function keydown(e: KeyboardEvent) {
		if (e.isComposing) return;
		if (e.key === 'Enter') {
			e.preventDefault();
			void search.enter();
		} else if (hits.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
			e.preventDefault();
			search.active = (active + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length;
			document.getElementById('hit-' + search.active)?.scrollIntoView({ block: 'nearest' });
		}
	}
</script>

<!-- Tab switches to folders. -->
<div class="suggestions" bind:this={suggestions}>
	{#if query.trim() === ''}
		{#if recent.length > 0}
			<div class="recent" aria-label="Recent">
				<p class="hint">Recent</p>
				{#each recent as r (r)}
					<button class="again" onclick={() => { query = r; field.focus(); }}><Icon name="clock" size={16} />{r}</button>
				{/each}
			</div>
		{:else}<p class="hint">Words of a note: in its title, its text or its #tags.</p>{/if}
	{/if}
	<ul id="search-results" class="hits" role="listbox" aria-label="Results">
		{#each hits as hit, i (hit.id)}
			<li id={'hit-' + i} role="option" aria-selected={i === active}>
				<button tabindex="-1" class:active={i === active} onclick={() => search.go(hit)} onmousemove={() => (search.active = i)}>
					<span class="mark"><Icon name="noteDoc" size={16} /></span>
					<span class="what">
						<span class="title">{hit.title}</span>
						{#if hit.archived}<span class="sub">Archived</span>{/if}
						{#if hit.snippet}
							<span class="snippet"
								>{#each snippetPieces(hit.snippet) as p, pi (pi)}{#if p.marked}<mark>{p.text}</mark>{:else}{p.text}{/if}{/each}</span
							>
						{/if}
					</span>
				</button>
			</li>
		{/each}
	</ul>
	{#if nothing}<p class="hint empty">Nothing found.</p>{/if}
</div>
<input bind:this={field} bind:value={query} aria-label="Search" role="combobox" aria-controls="search-results"
	aria-autocomplete="list" aria-expanded="true" aria-activedescendant={hits[active] ? 'hit-' + active : undefined}
	placeholder="Search your notes" autocomplete="off" enterkeyhint="search" onkeydown={keydown} />

<style>
	input {
		flex: 1;
		height: 100%;
		padding: 0 10px;
		border: 0;
		outline: none;
		background: transparent;
		font-size: 14px;
		min-width: 0;
	}
	.recent {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.again {
		display: flex;
		align-items: center;
		gap: 10px;
		border: 0;
		background: none;
		text-align: left;
		padding: 8px 10px;
		border-radius: 12px;
		color: var(--text);
		font-size: 15px;
	}
	.again:hover {
		background: var(--chip);
	}
	.hint {
		margin: 8px;
		color: var(--faint);
		font-size: 14px;
	}
	.empty {
		padding: 24px;
		text-align: center;
	}
	.hits {
		list-style: none;
		margin: 0;
		padding: 0;
		margin-top: 5px;
	}
	.hits button {
		width: 100%;
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 10px 12px;
		border: 0;
		border-radius: 7px;
		background: transparent;
		text-align: left;
	}
	.hits button.active {
		background: var(--chip);
	}
	.mark {
		width: 32px;
		height: 32px;
		border-radius: 10px;
		display: flex;
		align-items: center;
		justify-content: center;
		flex: none;
		background: var(--neutral-container);
		color: var(--text);
	}
	.what {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.title {
		font-size: 15px;
		font-weight: 500;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.sub {
		font-size: 13px;
		color: var(--faint);
	}
	/* where a word was found in the note's text */
	.snippet {
		font-size: 13px;
		color: var(--muted);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.snippet mark {
		background: color-mix(in srgb, var(--accent) 28%, transparent);
		color: inherit;
		border-radius: 3px;
	}
</style>
