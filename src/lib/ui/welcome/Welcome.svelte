<script lang="ts">
	import { shell } from '$lib/ui/context';
	import { phone } from '$lib/ui/phone.svelte';

	/**
	 * The first start on this browser: the space everything will be in, named by who writes in it, and whether to begin with
	 * the demo, empty, or with a backup.
	 */
	const { app, toast } = shell();
	let name = $state('');
	let busy = $state(false);
	let error = $state('');
	let fileInput = $state<HTMLInputElement>();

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
			// the notes first: the space, once there, closes this page
			if (withDemo) await app.transfer.importBackup((await import('../../../../demo/markino-demo.json?raw')).default);
			await app.space.create(name);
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
		<p>Your notes, in Markdown, on your {phone.current ? 'phone' : 'computer'}. They stay in this browser, and work offline.</p>
		<label>
			Name your space
			<!-- svelte-ignore a11y_autofocus -->
			<input bind:value={name} placeholder="Second brain, Studio, University…" autofocus autocomplete="off" maxlength="40" />
		</label>
		<p class="path" aria-hidden="true">~/<b>{name.trim() || '…'}</b>/project/note.md</p>
		<div class="actions">
			<button type="submit" class="primary" disabled={!name.trim() || busy}>Start empty</button>
			<button type="button" class="secondary" disabled={!name.trim() || busy} onclick={() => start(true)}>Start with the demo</button>
		</div>
		<button type="button" class="link" disabled={busy} onclick={() => fileInput?.click()}>Restore a backup…</button>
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
	/* on a phone, a page of its own in the brand's colours */
	@media (max-width: 860px) {
		.welcome {
			padding: 0;
			align-items: flex-end;
			background: #cbae8b;
			overflow-y: auto;
		}
		.card {
			width: 100%;
			min-height: 64%;
			border-radius: 32px 32px 0 0;
			padding: 60px 24px calc(28px + var(--safe-bottom));
			box-shadow: none;
			position: relative;
		}
		img {
			position: absolute;
			top: -44px;
			width: 88px;
			height: 88px;
			border-radius: 26px;
			box-shadow: 0 8px 24px rgba(46, 32, 20, 0.28);
		}
		h1 {
			margin: 0;
			font-size: 28px;
		}
		input {
			min-height: 52px;
			border-radius: 16px;
		}
		.actions {
			flex-direction: column;
		}
		.actions button {
			flex: none;
			height: 52px;
			font-size: 16px;
		}
		.link {
			min-height: 40px;
		}
	}
</style>
