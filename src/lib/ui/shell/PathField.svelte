<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * The bar at the top of a phone's page, the only one there is: a field, which a path starts with its ~ and Search with
	 * its >, and the buttons beside it ([before], [after]), made with the class "bar-button".
	 */
	let { bar = $bindable(), before, after, children }: { bar?: HTMLElement; before?: Snippet; after?: Snippet; children: Snippet } = $props();
</script>

<header bind:this={bar} class="path-bar">
	{@render before?.()}
	<div class="field">{@render children()}</div>
	{@render after?.()}
</header>

<style>
	.path-bar {
		--field: var(--chip);
		--field-line: var(--line);
		--field-text: var(--text);
		--field-quiet: var(--muted);
		position: relative;
		z-index: 15;
		flex: none;
		display: flex;
		align-items: center;
		gap: 2px;
		min-width: 0;
		padding: calc(8px + var(--safe-top)) 8px 8px 12px;
		background: var(--workspace-toolbar);
		border-bottom: 1px solid var(--line);
	}
	.field {
		position: relative;
		flex: 1;
		display: flex;
		align-items: center;
		min-width: 0;
		height: 48px;
		margin-right: 4px;
		padding: 0 8px;
		border: 1px solid var(--field-line);
		border-radius: 14px;
		background: var(--field);
		color: var(--field-text);
	}
	.path-bar :global(.bar-button) {
		flex: none;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		padding: 0;
		border: 0;
		border-radius: 50%;
		background: none;
		color: var(--text);
	}
	.path-bar :global(.bar-button:active),
	.path-bar :global(.bar-button[aria-current]) {
		background: var(--neutral-container);
	}
</style>
