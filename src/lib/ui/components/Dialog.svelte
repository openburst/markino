<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * A modal on the native <dialog>: the browser keeps the focus inside it and closes it with Esc. [onclose] runs
	 * however it closes.
	 */
	let {
		open,
		label,
		onclose,
		width = 560,
		children
	}: {
		open: boolean;
		label: string;
		onclose: () => void;
		width?: number;
		children: Snippet;
	} = $props();

	let el = $state<HTMLDialogElement>();
	/** Closed with Esc: [onclose] was called by the cancel event, the close event that follows says nothing more. */
	let cancelled = false;

	$effect(() => {
		if (!el) return;
		if (open && !el.open) {
			// opened again before the close event of Esc came: that event is not for this opening
			cancelled = false;
			el.showModal();
		} else if (!open && el.open) el.close();
	});
</script>

<dialog
	bind:this={el}
	aria-label={label}
	style:--width={`${width}px`}
	oncancel={() => {
		// Esc: told at once, not a moment after with the close event; asked for again right away
		// (Ctrl / in Add, as soon as its guide is closed), the dialog opens again instead of staying closed
		cancelled = true;
		onclose();
	}}
	onclose={() => {
		// told already by the cancel event
		if (cancelled) {
			cancelled = false;
			return;
		}
		// the event comes a moment after: the dialog may have been opened again
		if (!el?.open) onclose();
	}}
	onclick={(e) => {
		// a click on the backdrop (the dialog itself, outside its content) closes it
		if (e.target === el) onclose();
	}}
>
	{#if open}
		<div class="content">{@render children()}</div>
	{/if}
</dialog>

<style>
	dialog {
		width: min(var(--width), calc(100vw - 32px));
		max-height: calc(100vh - 48px);
		padding: 0;
		border: 0;
		border-radius: 28px;
		background: var(--elevated);
		color: var(--text);
		box-shadow: 0 24px 64px rgba(0, 0, 0, 0.45);
		overflow: hidden;
	}
	dialog[open] {
		animation: appear 0.14s ease-out;
	}
	dialog[open]::backdrop {
		animation: fade 0.2s ease-out;
	}
	@keyframes appear {
		from {
			opacity: 0;
			transform: translateY(10px) scale(0.985);
		}
	}
	@keyframes fade {
		from {
			opacity: 0;
		}
	}
	dialog::backdrop {
		background: var(--scrim);
	}
	.content {
		max-height: calc(100vh - 48px);
		overflow: auto;
	}
</style>
