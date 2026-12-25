<script lang="ts">
	import { onDestroy } from 'svelte';
	import { APP_THEMES, NOTE_FONTS, type ThemeMode } from '$lib/data/settings/AppSettings';
	import { NOTE_FONT_LOOKS, THEME_LOOKS } from '$lib/ui/theme/themes';
	import ConfirmDialog from '$lib/ui/components/ConfirmDialog.svelte';
	import Icon from '$lib/ui/components/Icon.svelte';
	import WorkspaceBar from '$lib/ui/shell/WorkspaceBar.svelte';
	import { shell } from '$lib/ui/context';
	import { download, withoutPictures } from '$lib/ui/download';
	import { chosenFiles, importNoteFiles, NOTE_FILES, takesFolders } from '$lib/ui/notes/importNotes';
	import { phone } from '$lib/ui/phone.svelte';
	import { SettingsViewModel } from './SettingsViewModel.svelte';

	const { app, toast, vm: shellVm } = shell();
	const vm = new SettingsViewModel(app);
	onDestroy(() => vm.dispose());
	const s = $derived(vm.uiState);
	const ui = $derived(shellVm.uiState);
	/** The themes' previews in light or dark, as the app is now. */
	let dark = $state(document.documentElement.dataset.theme === 'dark');
	$effect(() => {
		const root = document.documentElement;
		const watch = new MutationObserver(() => (dark = root.dataset.theme === 'dark'));
		watch.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
		return () => watch.disconnect();
	});

	let confirm = $state<null | { title: string; message: string; label: string; danger?: boolean; action: () => void }>(null);
	let backupInput = $state<HTMLInputElement>();
	let notesInput = $state<HTMLInputElement>();
	let folderInput = $state<HTMLInputElement>();
	let busy = $state(false);

	async function run(label: string, f: () => Promise<string | void>) {
		busy = true;
		try {
			const msg = await f();
			if (msg) toast(msg);
		} catch (e) {
			toast(`${label}: ${String((e as Error).message ?? e)}`);
		} finally {
			busy = false;
		}
	}

	const added = (n: number) => `Added ${n} ${n === 1 ? 'note' : 'notes'}`;

	async function importNotes(e: Event & { currentTarget: HTMLInputElement }) {
		const files = chosenFiles(e.currentTarget.files ?? []);
		e.currentTarget.value = '';
		const { space } = ui;
		if (files.length > 0 && space) await run('Import', () => importNoteFiles(app, files, space));
	}

	// only a change to the saved name (from another tab) replaces an edit in progress
	const savedName = $derived(ui.space?.name ?? '');
	let spaceName = $derived(savedName);
	const canSaveName = $derived(!busy && spaceName.trim() !== '' && spaceName.trim() !== savedName);

	function saveName(e: SubmitEvent) {
		e.preventDefault();
		if (!canSaveName) return;
		void run('Save name', async () => void (await app.space.rename(spaceName)));
	}
</script>

<WorkspaceBar utility="settings" />

<div class="scroll" data-page-scroll>
	<div class="content">
		<header class="page-head">
			<div class="identity">
				<span class="emblem" aria-hidden="true"><Icon name="settings" size={24} /></span>
				<div class="heading-text">
					<h1>Settings</h1>
					<p>{ui.space?.name ?? ''} · in this browser</p>
				</div>
			</div>
			<div class="stats">
				<div><b>{ui.total}</b><span>{ui.total === 1 ? 'note' : 'notes'}</span></div>
				<div><b>{ui.projects.length}</b><span>{ui.projects.length === 1 ? 'project' : 'projects'}</span></div>
			</div>
		</header>

		<div class="sections">
		<section>
			<h2>Space</h2>
			<form class="name-form" onsubmit={saveName}>
				<label>Name<input autocomplete="off" required maxlength="40" bind:value={spaceName} /></label>
				<button class="secondary" type="submit" disabled={!canSaveName}><Icon name="check" size={18} />Save name</button>
			</form>
			<p class="help">Everything you write is in it; its projects are its folders.</p>
		</section>

		<section>
			<h2>Appearance</h2>
			<!-- the themes, each drawn as it looks: its page, text, a chip, its colour and a header -->
			<div class="themes" role="radiogroup" aria-label="Theme">
				{#each APP_THEMES as id (id)}
					{@const look = THEME_LOOKS[id]}
					{@const p = dark ? look.dark : look.light}
					<button
						class="theme"
						role="radio"
						aria-checked={s.settings.appTheme === id}
						onclick={() => vm.update((x) => ({ ...x, appTheme: id }))}
						style:--p-surface={p.surface}
						style:--p-text={p.text}
						style:--p-chip={p.chip}
						style:--p-accent={p.accent}
						style:--p-header={p.header}
					>
						<span class="preview" aria-hidden="true">
							<span class="p-head"></span>
							<span class="p-body"><span class="p-line"></span><span class="p-line short"></span><span class="p-row"><span class="p-chip"></span><span class="p-dot"></span></span></span>
						</span>
						<span class="theme-name">{look.label}</span>
					</button>
				{/each}
			</div>
			<p class="help">Each theme has its colours and typefaces, in light and dark alike.</p>
			<span class="field" id="light-label">Light or dark</span>
			<div class="seg" role="radiogroup" aria-labelledby="light-label">
				{#each [['system', phone.current ? 'Like the phone' : 'Like the computer'], ['light', 'Light'], ['dark', 'Dark']] as [id, label] (id)}
					<button role="radio" aria-checked={s.settings.theme === id} onclick={() => vm.update((x) => ({ ...x, theme: id as ThemeMode }))}>{label}</button>
				{/each}
			</div>
			<span class="field" id="font-label">Note font</span>
			<div class="seg wrap" role="radiogroup" aria-labelledby="font-label">
				{#each NOTE_FONTS as id (id)}
					<button role="radio" aria-checked={s.settings.noteFont === id} style:font-family={NOTE_FONT_LOOKS[id].family} onclick={() => vm.update((x) => ({ ...x, noteFont: id }))}
						>{NOTE_FONT_LOOKS[id].label}</button
					>
				{/each}
			</div>
			<p class="help">The title and text of notes, written and read. Theme's: the theme's own (Inter, or iA Writer Quattro in Typewriter). Code is always in JetBrains Mono.</p>
		</section>

		{#if phone.current}
			<section>
				<h2>Navigation</h2>
				<label class="switch"
					>Pull down for the path<input
						class="toggle"
						type="checkbox"
						checked={s.settings.pullForPath}
						onchange={(e) => {
							const on = e.currentTarget.checked;
							void vm.update((x) => ({ ...x, pullForPath: on }));
						}}
					/></label
				>
				<p class="help">A pull down at the top of a page opens the path, to go to another folder. Off, only a tap on the path does.</p>
			</section>
		{/if}

		<section>
			<h2>Your data</h2>
			<div class="buttons">
				<button
					class="secondary"
					disabled={busy}
					onclick={() =>
						run('Backup', async () => {
							const b = await vm.backup();
							download(b.name, b.text, 'application/json');
							return 'Backup saved';
						})}><Icon name="download" size={18} />Save a backup</button
				>
				<button class="secondary" disabled={busy} onclick={() => backupInput?.click()}><Icon name="upload" size={18} />Import a backup…</button>
				<button
					class="secondary"
					disabled={busy}
					title="A .md file for each note, with its project at the top, and the pictures they show"
					onclick={() =>
						run('Export', async () => {
							const z = await vm.exportNotes();
							download(z.name, z.bytes, 'application/zip');
							return z.missing > 0 ? `Notes saved, ${withoutPictures(z.missing)}` : 'Notes saved';
						})}><Icon name="download" size={18} />All notes as Markdown (.zip)</button
				>
				<button class="secondary" disabled={busy} onclick={() => notesInput?.click()}><Icon name="upload" size={18} />Import notes…</button>
				{#if takesFolders()}<button class="secondary" disabled={busy} onclick={() => folderInput?.click()}><Icon name="folder" size={18} />Import a folder…</button>{/if}
			</div>
			<p class="help">
				A backup has everything: the notes, the projects, the trash and these settings. Notes import from .md and .txt files, from a folder of
				them or its .zip, with the pictures they show. Backups and notes of Pallino can be imported too.
			</p>
			<input
				bind:this={backupInput}
				type="file"
				accept=".json,application/json"
				hidden
				onchange={async (e) => {
					const f = e.currentTarget.files?.[0];
					e.currentTarget.value = '';
					if (!f) return;
					const text = await f.text();
					confirm = {
						title: 'Import this backup?',
						message: 'It is added to what is here: its projects join yours by name, and nothing here changes or goes. What is already here is not added twice.',
						label: 'Import',
						action: () =>
							run('Restore', async () => {
								const r = await vm.restore(text);
								return added(r.notes);
							})
					};
				}}
			/>
			<input
				bind:this={notesInput}
				type="file"
				accept={NOTE_FILES}
				multiple
				hidden
				onchange={importNotes}
			/>
			<input bind:this={folderInput} type="file" webkitdirectory hidden onchange={importNotes} />
			<div class="buttons">
				<a class="secondary" href="/trash"><Icon name="trash" size={18} />Trash</a>
				<button
					class="secondary"
					disabled={busy}
					onclick={() =>
						(confirm = {
							title: 'Add the demo?',
							message: 'Its notes and projects are added to what is here. Your preferences stay.',
							label: 'Add the demo',
							action: () =>
								run('Demo', async () => {
									const r = await vm.loadDemo();
									return added(r.notes);
								})
						})}>Add the demo</button
				>
				<button
					class="secondary danger"
					disabled={busy}
					onclick={() =>
						(confirm = {
							title: 'Erase everything?',
							message: 'Notes, projects and preferences go from this browser, for good. Save a backup first if you may want them.',
							label: 'Erase',
							danger: true,
							action: () => run('Erase', async () => void (await vm.erase()))
						})}>Erase everything</button
				>
			</div>
		</section>

		{#if s.storage}
			<section>
				<h2>Storage</h2>
				<dl>
					<dt>Where</dt>
					<dd>{s.storage.where}</dd>
					<dt>Kept by the browser</dt>
					<dd>
						{s.storage.persisted ? 'Yes: it is not cleared to free space' : 'Not yet'}
						{#if !s.storage.persisted}<button class="link" onclick={() => vm.askPersistence()}>Ask to keep it</button>{/if}
					</dd>
					{#if s.storage.usage != null}<dt>Used</dt>
						<dd>{(s.storage.usage / 1024 / 1024).toFixed(1)} MB</dd>{/if}
					<dt>This tab</dt>
					<dd>{s.storage.leader ? 'Holds the database' : 'Uses the database of another Markino tab'}</dd>
					<dt>SQLite</dt>
					<dd>{s.storage.sqlite}</dd>
				</dl>
				<p class="help">
					Clearing this site's data in the browser erases what is here: keep a backup. Firefox on Linux doesn't install web apps yet: Markino works
					in a tab, or with the PWAsForFirefox extension.
				</p>
			</section>
		{/if}
		</div>
	</div>
</div>

{#if confirm}
	<ConfirmDialog
		open
		title={confirm.title}
		message={confirm.message}
		choices={[{ label: confirm.label, danger: confirm.danger, action: confirm.action }]}
		onclose={() => (confirm = null)}
	/>
{/if}

<style>
	.scroll {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		scrollbar-width: thin;
		scrollbar-gutter: stable both-edges;
	}
	.content {
		width: min(100% - var(--workspace-gutter) * 2, 900px);
		margin-inline: auto;
		padding: clamp(20px, 4vh, 48px) 0 calc(56px + var(--safe-bottom));
	}
	.page-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		flex-wrap: wrap;
		padding-bottom: 22px;
		margin-bottom: 24px;
		border-bottom: 1px solid var(--line);
	}
	.identity {
		display: flex;
		align-items: center;
		gap: 16px;
		min-width: 0;
	}
	.heading-text {
		min-width: 0;
	}
	h1 {
		font: 560 clamp(31px, 4vw, 46px)/1.07 var(--display-font);
		letter-spacing: -.038em;
		margin: 0 0 6px;
		overflow-wrap: anywhere;
	}
	.page-head p {
		margin: 0;
		color: var(--faint);
		font-size: 13px;
	}
	.emblem {
		flex: none;
		width: 52px;
		height: 52px;
		border-radius: 12px;
		border: 1px solid var(--line);
		background: var(--workspace-toolbar);
		color: var(--text);
		display: grid;
		place-items: center;
	}
	.stats {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.stats div {
		display: flex;
		align-items: baseline;
		gap: 6px;
		padding: 7px 12px;
		border: 1px solid var(--line);
		border-radius: 9px;
		background: var(--workspace-toolbar);
		color: var(--muted);
		font-size: 12.5px;
	}
	.stats b {
		font-size: 15px;
		font-weight: 660;
		color: var(--text);
		font-variant-numeric: tabular-nums;
	}
	.sections {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	section {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 20px 22px;
		border: 1px solid var(--line);
		border-radius: 12px;
		background: var(--workspace-toolbar);
		scroll-margin-top: 20px;
	}
	h2 {
		margin: 0;
		font-size: 15px;
		font-weight: 660;
		letter-spacing: -.012em;
	}
	.help {
		margin: 0;
		color: var(--faint);
		font-size: 13px;
		line-height: 1.45;
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 6px;
		font-size: 13px;
		color: var(--muted);
	}
	/* the name of a choice that isn't one field: as a label's */
	.field {
		font-size: 13px;
		color: var(--muted);
		margin-bottom: -6px;
	}
	input:not(.toggle) {
		border: 1px solid var(--line);
		background: var(--surface);
		border-radius: 9px;
		padding: 9px 12px;
		font-size: 14px;
		color: var(--text);
		outline-offset: -1px;
	}
	input:not(.toggle):focus {
		border-color: var(--muted);
	}
	.name-form {
		display: grid;
		gap: 12px;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: end;
	}
	.name-form button {
		justify-content: center;
	}
	.name-form button:enabled {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--on-accent);
	}
	.name-form button:disabled {
		opacity: 0.55;
	}
	/* the colours a space can have, each its shape */
	.switch {
		flex-direction: row;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		min-height: 40px;
		color: var(--text);
		font-size: 14.5px;
		cursor: pointer;
	}
	.themes {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
		gap: 10px;
		margin-bottom: 4px;
	}
	.theme {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 6px 6px 8px;
		border: 1px solid var(--line);
		border-radius: 11px;
		background: var(--surface);
		color: var(--text);
		font: inherit;
		font-weight: 550;
		cursor: pointer;
	}
	.theme[aria-checked='true'] {
		border-color: var(--accent);
		box-shadow: 0 0 0 1px var(--accent);
	}
	.theme .preview {
		display: flex;
		flex-direction: column;
		height: 70px;
		border-radius: 7px;
		overflow: hidden;
		background: var(--p-surface);
		border: 1px solid color-mix(in srgb, var(--p-text) 12%, transparent);
	}
	.p-head {
		height: 18px;
		background: var(--p-header);
	}
	.p-body {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 5px;
		padding: 7px 8px;
	}
	.p-line {
		height: 5px;
		width: 80%;
		border-radius: 3px;
		background: var(--p-text);
		opacity: 0.85;
	}
	.p-line.short {
		width: 55%;
		opacity: 0.5;
	}
	.p-row {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-top: auto;
	}
	.p-chip {
		width: 34px;
		height: 12px;
		border-radius: 5px;
		background: var(--p-chip);
	}
	.p-dot {
		width: 12px;
		height: 12px;
		border-radius: 50%;
		background: var(--p-accent);
	}
	.theme-name {
		font-size: 13px;
	}
	.seg {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
	}
	.seg button {
		border: 1px solid var(--line);
		background: var(--surface);
		border-radius: 8px;
		padding: 7px 13px;
		font-size: 13px;
		font-weight: 550;
	}
	.seg button:hover {
		background: var(--chip);
	}
	.seg button[aria-checked='true'] {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--on-accent);
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		align-items: center;
	}
	.secondary {
		height: 37px;
		padding: 0 13px;
		border-radius: 8px;
		border: 1px solid var(--line);
		background: var(--surface);
		display: inline-flex;
		align-items: center;
		gap: 7px;
		font-weight: 560;
		font-size: 13px;
		text-decoration: none;
		color: var(--text);
	}
	.secondary:hover {
		background: var(--chip);
	}
	.danger {
		color: var(--danger);
	}
	dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 6px 16px;
		margin: 0;
		font-size: 14px;
	}
	dt {
		color: var(--faint);
	}
	dd {
		margin: 0;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.link {
		border: 0;
		background: none;
		text-decoration: underline;
		color: var(--muted);
		padding: 0 0 0 8px;
	}
	@media (max-width: 700px) {
		.scroll {
			scrollbar-width: none;
		}
		.page-head {
			flex-direction: column;
			align-items: stretch;
			padding-bottom: 18px;
			margin-bottom: 18px;
		}
		.stats {
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.stats div {
			flex-direction: column;
			align-items: flex-start;
			gap: 2px;
			padding: 9px 11px;
		}
		section {
			padding: 16px;
		}
		input:not(.toggle) {
			min-height: 44px;
			font-size: 16px;
		}
		.buttons .secondary {
			flex: 1 1 100%;
			justify-content: flex-start;
			height: 44px;
		}
		.name-form {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
