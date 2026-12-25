<script lang="ts">
	import type { Snippet } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { NoteId } from '$lib/data/ids';
	import type { NoteHeader } from '$lib/data/notes/Note';
	import { shell } from '$lib/ui/context';
	import { ALL, notesHref, type Scope } from '$lib/ui/navigation';
	import PhoneNoteBar from '$lib/ui/shell/PhoneNoteBar.svelte';
	import WorkspaceBar from '$lib/ui/shell/WorkspaceBar.svelte';
	import NotePane from './NotePane.svelte';

	let { id }: { id: NoteId } = $props();
	const { app, within } = shell();

	let notes = $state.raw<NoteHeader[]>([]);
	$effect(() => app.notes.observeNoteHeaders().subscribe((v) => (notes = v)));
	const me = $derived(notes.find((n) => n.id === id));
	/** The folder it is in: where its path leads, and where a new note written from here goes. */
	const parent = $derived<Scope>(me ? { project: me.projectId, loose: me.projectId == null } : ALL);
	const library = $derived(me?.type === 'template' ? 'Templates' : me?.archived ? 'Archive' : undefined);
	$effect(() => within(parent));

	let leaving = false;
	function back() {
		if (leaving) return;
		leaving = true;
		if (page.state.fromNotes) history.back();
		else void goto(notesHref(parent, { templates: library === 'Templates' ? '1' : null, archived: library === 'Archive' ? '1' : null }), { replace: true });
	}

	/** Just made, and empty: it opens ready to write, and goes if nothing is written. */
	const fresh = page.url.searchParams.get('new') === '1';
	// one with its text already (a template used) opens ready to write too
	const startEditing = fresh || page.url.searchParams.get('edit') === '1';
</script>

<svelte:head><title>{me?.title ?? 'Note'} · Markino</title></svelte:head>

{#snippet header(actions: Snippet, onback: () => void)}
	<WorkspaceBar scope={parent} {library} title={me?.title || 'Note'} {actions} {onback}>
		{#snippet phoneBar(at)}<PhoneNoteBar {...at} title={me?.title || 'Note'} {actions} {onback} />{/snippet}
	</WorkspaceBar>
{/snippet}

<div class="area">
	<NotePane {id} {startEditing} {fresh} {header} onback={back} />
</div>

<style>
	.area {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		background: var(--surface);
	}
</style>
