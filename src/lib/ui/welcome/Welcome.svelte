<script lang="ts">
	import { desktop } from '$lib/desktop/desktop';
	import { shell } from '$lib/ui/context';

	/**
	 * The first start on this browser: the space everything will be in, named by who writes in it, and whether to begin with
	 * the demo, empty, or with a backup. On the desktop app, also the folder its notes are saved in.
	 */
	const { app, toast } = shell();
	let name = $state('');
	let busy = $state(false);
	let error = $state('');
	let fileInput = $state<HTMLInputElement>();
	/** A folder chosen for a new space; null for one named after it. */
	let folder = $state<string | null>(null);
	const where = $derived(folder ?? `${desktop?.base}/${name.trim() || '…'}`);

	async function run(f: () => Promise<void>) {
		busy = true;
		error = '';
		try {
			await f();
		} catch (e) {
			error = String((e as Error).message ?? e);
		} finally {
			busy = false;
		}
	}

	const start = (withDemo: boolean) =>
		run(async () => {
			if (!name.trim()) return;
			if (desktop) return desktop.start({ name, folder, demo: withDemo });
			// the notes first: the space, once there, closes this page
			if (withDemo) await app.transfer.importBackup((await import('../../../../demo/markino-demo.json?raw')).default);
			await app.space.create(name);
		});

	const chooseFolder = () =>
		run(async () => {
			folder = (await desktop?.chooseFolder()) ?? folder;
		});

	/** A folder that has its notes already: its name is the space's, unless one was typed. */
	const openFolder = () =>
		run(async () => {
			const there = await desktop?.chooseFolder();
			if (there) await desktop?.start({ name: name.trim() || there.split('/').filter(Boolean).pop()!, folder: there, demo: false });
		});

	const restore = (file: File) =>
		run(async () => {
			const r = await app.transfer.importBackup(await file.text());
			// a backup brings its space's name too; what was typed here is the one meant
			if (name.trim()) await app.space.create(name);
			toast(`Added ${r.notes} ${r.notes === 1 ? 'note' : 'notes'}`);
		});
</script>

<div class="welcome" role="dialog" aria-modal="true" aria-label="Welcome to Markino">
	<form
		class="card"
		onsubmit={(e) => {
			e.preventDefault();
			void start(false);
		}}
	>
		<img src="/icons/icon-192.png" alt="" width="72" height="72" />
		<h1>Welcome to Markino</h1>
		<p>
			{desktop ? 'Your notes, in Markdown, as files in a folder of your computer.' : 'Your notes, in Markdown, on your computer. They stay in this browser, and work offline.'}
		</p>
		<label>
			Name your space
			<!-- svelte-ignore a11y_autofocus -->
			<input bind:value={name} placeholder="Second brain, Studio, University…" autofocus autocomplete="off" maxlength="40" />
		</label>
		{#if desktop}
			<p class="path">{where}<button type="button" class="link" disabled={busy} onclick={chooseFolder}>Change…</button></p>
		{:else}
			<p class="path" aria-hidden="true">~/<b>{name.trim() || '…'}</b>/project/note.md</p>
		{/if}
		<div class="actions">
			<button type="submit" class="primary" disabled={!name.trim() || busy}>Start empty</button>
			<button type="button" class="secondary" disabled={!name.trim() || busy} onclick={() => start(true)}>Start with the demo</button>
		</div>
		{#if desktop}
			<button type="button" class="link" disabled={busy} onclick={openFolder}>Open a folder of notes…</button>
		{:else}
			<button type="button" class="link" disabled={busy} onclick={() => fileInput?.click()}>Restore a backup…</button>
		{/if}
		<input
			bind:this={fileInput}
			type="file"
			accept=".json,application/json"
			hidden
			onchange={(e) => {
				const f = e.currentTarget.files?.[0];
				if (f) void restore(f);
				e.currentTarget.value = '';
			}}
		/>
		{#if error}<p class="error" role="alert">{error}</p>{/if}
	</form>
</div>

<style>
	.welcome {
		position: fixed;
		inset: 0;
		z-index: 40;
		background: radial-gradient(circle at 30% 20%, #3b2f25, #2b2019 60%);
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 24px;
	}
	.card {
		width: min(480px, 100%);
		background: var(--surface);
		border-radius: 32px;
		padding: 36px 32px 28px;
		display: flex;
		flex-direction: column;
		gap: 14px;
		align-items: stretch;
		text-align: center;
		box-shadow: 0 24px 64px rgba(0, 0, 0, 0.45);
	}
	img {
		align-self: center;
		border-radius: 18px;
	}
	h1 {
		margin: 6px 0 0;
		font-size: 30px;
		letter-spacing: -0.5px;
	}
	p {
		margin: 0;
		color: var(--muted);
		font-size: 15px;
	}
	label {
		display: grid;
		gap: 7px;
		margin-top: 8px;
		color: var(--muted);
		font-size: 13.5px;
		font-weight: 550;
		text-align: left;
	}
	/* where a note will be, as the name is written */
	.path {
		overflow: hidden;
		color: var(--faint);
		font: 13px var(--code-font);
		text-align: left;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.path b {
		color: var(--text);
		font-weight: 600;
	}
	/* the folder chosen is read whole */
	.path:has(button) {
		white-space: normal;
		overflow-wrap: anywhere;
	}
	.path button {
		margin-left: 8px;
		font-family: var(--font);
	}
	input {
		width: 100%;
		min-width: 0;
		color: var(--text);
		font-family: inherit;
		font-weight: 400;
		border: 0;
		background: var(--chip);
		border-radius: 14px;
		padding: 13px 14px;
		font-size: 16px;
		outline: none;
	}
	input:focus {
		box-shadow: inset 0 0 0 2px #cbae8b;
	}
	.actions {
		display: flex;
		gap: 10px;
		margin-top: 6px;
	}
	.actions button {
		flex: 1;
		height: 48px;
		border-radius: 999px;
		border: 0;
		font-size: 15px;
		font-weight: 500;
	}
	.primary {
		background: #2e2014;
		color: #fff;
	}
	.secondary {
		background: #f1e7da;
		color: #2e2014;
	}
	button:disabled {
		opacity: 0.45;
	}
	.link {
		border: 0;
		background: none;
		color: var(--muted);
		text-decoration: underline;
		font-size: 14px;
	}
	.error {
		color: var(--danger);
	}
</style>
