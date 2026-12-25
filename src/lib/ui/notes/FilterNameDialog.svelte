<script lang="ts">
	import NameDialog from '$lib/ui/components/NameDialog.svelte';

	/**
	 * The name of a filter being kept or renamed. One of the names [taken] is replaced when it [replaces], said before
	 * Save; otherwise it can't be saved.
	 */
	let {
		title,
		name,
		taken,
		replaces,
		onsave,
		onclose
	}: { title: string; name: string; taken: string[]; replaces: boolean; onsave: (name: string) => void; onclose: () => void } = $props();

	function about(typed: string) {
		const used = taken.some((t) => t.toLowerCase() === typed.toLowerCase());
		if (used) return replaces ? { text: 'It takes the place of the filter with this name.' } : { text: 'Another filter has this name.', wrong: true };
		return { text: 'It keeps the tag and checklist filters. The project is the one shown.' };
	}
</script>

<NameDialog {title} {name} {about} {onsave} {onclose} />
