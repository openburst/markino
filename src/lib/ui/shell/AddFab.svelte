<script lang="ts">
	import Icon from '$lib/ui/components/Icon.svelte';

	/** The + of a phone's pages of folders, over the end of what scrolls: a new note, in the folder shown. */
	let { onclick }: { onclick: () => void } = $props();
</script>

<button class="fab" aria-label="New note" {onclick}><Icon name="plus" size={27} /></button>

<style>
	.fab {
		position: absolute;
		right: 16px;
		bottom: calc(17px + var(--safe-bottom));
		z-index: 6;
		display: grid;
		place-items: center;
		width: 58px;
		height: 58px;
		padding: 0;
		border: 0;
		border-radius: 18px;
		background: var(--accent);
		color: var(--on-accent);
		box-shadow: var(--shadow-float);
		transition: transform .12s ease;
	}
	.fab:active { transform: scale(.94); }
</style>
