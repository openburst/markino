<script lang="ts">
	import type { ProjectId } from '$lib/data/ids';
	import Icon from '$lib/ui/components/Icon.svelte';
	import { shell } from '$lib/ui/context';
	import { notesHref } from '$lib/ui/navigation';
	import { projectIconName } from '$lib/ui/projects/projectIcons';
	import FolderGlyph from './FolderGlyph.svelte';

	/** The folders of the space: its projects, Loose for what is in none, and the way to a new one. */
	const { vm, newProject } = shell();
	const ui = $derived(vm.uiState);

	const entries = $derived<{ id: ProjectId | 'loose'; name: string; icon: string; count: number; href: string }[]>([
		{ id: 'loose', name: 'Loose', icon: 'inbox', count: ui.loose, href: notesHref({ project: null, loose: true }) },
		...ui.projects.map(({ id, name, icon, count }) => ({ id, name, icon: projectIconName(icon), count, href: notesHref({ project: id }) }))
	]);
</script>

<nav class="folders" aria-label="Folders">
	{#each entries as entry (entry.id)}
		<a href={entry.href} data-folder={entry.id} title={entry.name}>
			<FolderGlyph icon={entry.icon} />
			<span class="label">
				<strong>{entry.name}</strong>
				<small>{entry.count} {entry.count === 1 ? 'note' : 'notes'}</small>
			</span>
			<span class="next"><Icon name="chevronRight" size={16} /></span>
		</a>
	{/each}
	<button class="make" onclick={() => newProject()}><span class="plus"><Icon name="plus" size={20} /></span>New project</button>
</nav>

<style>
	.folders {
		--glyph: 46px;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 270px), 1fr));
		gap: 12px;
	}
	a, .make {
		display: flex;
		align-items: center;
		min-width: 0;
		gap: 14px;
		padding: 16px;
		border: 1px solid var(--line);
		border-radius: 12px;
		text-decoration: none;
		color: var(--text);
		background: var(--workspace-toolbar);
	}
	a:hover, a:focus-visible, .make:hover {
		border-color: color-mix(in srgb, var(--main) 30%, var(--line));
		background: color-mix(in srgb, var(--main) 6%, var(--surface));
	}
	.label { display: grid; min-width: 0; gap: 3px; flex: 1; }
	strong { font-size: 15px; font-weight: 630; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
	small { color: var(--muted); font-size: 12px; }
	.next { display: flex; color: var(--faint); }
	/* a folder that isn't there yet: its outline */
	.make {
		border-style: dashed;
		background: none;
		color: var(--muted);
		font-size: 14px;
		font-weight: 570;
		text-align: left;
	}
	.plus { display: grid; place-items: center; width: var(--glyph); height: 33px; flex: none; }
	/* a phone: one under the other, as wide as the page */
	@media (max-width: 860px) {
		.folders { --glyph: 34px; gap: 8px; }
		a, .make {
			min-height: 60px;
			padding: 10px 14px;
			gap: 13px;
		}
		a {
			border-color: color-mix(in srgb, var(--main) 18%, var(--line));
			background: color-mix(in srgb, var(--main) 6%, var(--surface));
		}
		a:active, .make:active { background: color-mix(in srgb, var(--main) 12%, var(--surface)); }
		.label { gap: 2px; }
	}
</style>
