<script lang="ts">
	import Icon from '$lib/ui/components/Icon.svelte';
	import type { Place } from './places';

	/** One of the app's places: its icon on a small tile, in the theme's colour. */
	let { place, size = 24 }: { place: Place; size?: number } = $props();
</script>

<span class="tile" aria-hidden="true" style:--size={`${size}px`}><Icon name={place.icon} size={Math.round(size * 0.62)} /></span>

<style>
	.tile {
		flex: none;
		display: grid;
		place-items: center;
		width: var(--size);
		height: var(--size);
		border-radius: calc(var(--size) * 0.3);
		background: var(--main);
		color: var(--on-main);
	}
</style>
