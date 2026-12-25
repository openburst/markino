<script lang="ts">
	import Dialog from '$lib/ui/components/Dialog.svelte';

	let { open, onclose }: { open: boolean; onclose: () => void } = $props();

	const GROUPS: [string, [string, string][]][] = [
		[
			'Everywhere',
			[
				['N', 'New note, in the folder shown'],
				['Ctrl K  or  /', 'Search'],
				['Tab', 'Switch between folders and search in the path bar'],
				['Alt L', 'Go to folder'],
				['Alt ↑', 'Up one level'],
				['G then N, S, T', 'Go to the notes, Settings, the trash'],
				['?', 'These shortcuts']
			]
		],
		[
			'Writing',
			[
				['E', 'Write in the note shown, where the cursor was (unlocked)'],
				['Ctrl P', 'Export the note as PDF (print)'],
				['Ctrl B / I', 'Bold, italic'],
				['Select, then * _ = ~ ` $ [ (', 'Put the mark around the words (twice * for bold)'],
				['/', 'Blocks to insert: headings, lists, tables, formulas…'],
				['$  /  $$', 'A formula in the line, or in a block of its own; it closes itself'],
				['Esc', 'Out of the text, then back to the folder']
			]
		]
	];
</script>

<Dialog {open} label="Keyboard shortcuts" {onclose} width={560}>
	<div class="box">
		<h2>Keyboard shortcuts</h2>
		{#each GROUPS as [title, keys] (title)}
			<h3>{title}</h3>
			<dl>
				{#each keys as [k, what] (k)}
					<dt><span class="kbd">{k}</span></dt>
					<dd>{what}</dd>
				{/each}
			</dl>
		{/each}
	</div>
</Dialog>

<style>
	.box {
		padding: 24px 28px 28px;
	}
	h2 {
		margin: 0 0 8px;
		font-size: 22px;
	}
	h3 {
		margin: 18px 0 8px;
		font-size: 14px;
		color: var(--faint);
		font-weight: 500;
		text-transform: uppercase;
		letter-spacing: 0.4px;
	}
	dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 8px 16px;
		margin: 0;
	}
	dd {
		margin: 0;
	}
</style>
