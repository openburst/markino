<script lang="ts">
	import type { ProjectId } from '$lib/data/ids';
	import { sameProjectName, type Project } from '$lib/data/projects/Project';
	import ConfirmDialog from '$lib/ui/components/ConfirmDialog.svelte';
	import Dialog from '$lib/ui/components/Dialog.svelte';
	import NameDialog from '$lib/ui/components/NameDialog.svelte';
	import { shell } from '$lib/ui/context';
	import ProjectIconGrid from './ProjectIconGrid.svelte';

	/** What is done to a project from its page or its folder: its name, its icon, the trash. [ondeleted]: it is gone. */
	let { ondeleted }: { ondeleted?: (id: ProjectId) => void } = $props();
	const { app, vm, toast } = shell();

	let asked = $state.raw<{ what: 'rename' | 'icon' | 'delete'; project: Project } | null>(null);
	const close = () => (asked = null);

	/** Closes the question, then does [what] to the project it was about. */
	function answer(what: (p: Project) => void) {
		const p = asked?.project;
		close();
		if (p) what(p);
	}

	/** The menu of [project], for a ⋯ or a right click. */
	export function actionsOf(project: Project) {
		return [
			{ label: 'Rename project', icon: 'edit', onclick: () => void (asked = { what: 'rename', project }) },
			{ label: 'Change icon', icon: 'project-palette', onclick: () => void (asked = { what: 'icon', project }) },
			{ label: 'Delete project', icon: 'trash', danger: true, onclick: () => void (asked = { what: 'delete', project }) }
		];
	}

	function about(typed: string) {
		const other = vm.uiState.projects.some((p) => p.id !== asked?.project.id && typed !== '' && sameProjectName(p.name, typed));
		return other ? { text: 'Another project has this name.', wrong: true } : { text: 'Its notes stay in it.' };
	}

	async function remove(p: Project) {
		const entry = await app.projects.delete(p.id);
		if (entry == null) return;
		ondeleted?.(p.id);
		toast(`Deleted “${p.name}”`, async () => void (await app.trash.restore(entry)));
	}
</script>

{#if asked}
	{@const p = asked.project}
	{#if asked.what === 'rename'}
		<NameDialog
			title="Rename project"
			name={p.name}
			{about}
			onclose={close}
			onsave={(name) => answer((p) => void app.projects.rename(p.id, name))}
		/>
	{:else if asked.what === 'icon'}
		<Dialog open label={`Icon of ${p.name}`} onclose={close} width={320}>
			<div class="icons">
				<h2>Icon of {p.name}</h2>
				<ProjectIconGrid
					name={p.name}
					icon={p.icon}
					onclose={close}
					onpick={(icon) => answer((p) => void app.projects.setIcon(p.id, icon))}
				/>
			</div>
		</Dialog>
	{:else}
		<ConfirmDialog
			open
			title={`Delete the project “${p.name}”?`}
			message="It goes to the trash for 30 days. Its notes stay, in Loose; putting it back gives them back to it."
			choices={[{ label: 'Delete', danger: true, action: remove.bind(null, p) }]}
			onclose={close}
		/>
	{/if}
{/if}

<style>
	.icons {
		display: grid;
		justify-items: center;
		gap: 14px;
		padding: 22px 14px 20px;
	}
	h2 {
		margin: 0;
		font-size: 18px;
		font-weight: 550;
	}
	.icons :global(.grid) {
		border: 0;
		box-shadow: none;
		background: none;
	}
</style>
