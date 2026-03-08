<script lang="ts">
import { X } from "@lucide/svelte";
import type { TabsBarProps } from "$lib/editor";
import { dictionary } from "$lib/translations";

let {
	openTabs,
	selectedFilePath,
	saveMessage,
	onTabClick,
	onTabClose,
	onTabDragStart,
	onTabDragEnd,
	onTabDropBefore,
	tabLabel,
	isDirty,
}: TabsBarProps = $props();
</script>

<div class="h-9 border-b border-stone-200 bg-stone-100/70 flex items-center px-2 gap-1 overflow-x-auto dark:border-zinc-800 dark:bg-zinc-900">
	{#each openTabs as tab}
		<button
			type="button"
			draggable="true"
			ondragstart={(event) => onTabDragStart(tab, event)}
			ondragend={onTabDragEnd}
			ondragover={(event) => event.preventDefault()}
			ondrop={(event) => onTabDropBefore(tab, event)}
			onclick={() => void onTabClick(tab)}
			class="group h-8 px-3 rounded-t-md border border-b-0 text-[12px] flex items-center gap-2"
			class:bg-[#fcfbf8]={selectedFilePath === tab}
			class:dark:bg-zinc-950={selectedFilePath === tab}
			class:border-stone-200={selectedFilePath === tab}
			class:dark:border-zinc-700={selectedFilePath === tab}
			class:text-stone-800={selectedFilePath === tab}
			class:dark:text-stone-100={selectedFilePath === tab}
			class:text-stone-500={selectedFilePath !== tab}
			class:dark:text-stone-400={selectedFilePath !== tab}
		>
			<span>{tabLabel(tab)}</span>
			{#if isDirty(tab)}
				<span class="text-[10px] text-amber-600" title={$dictionary.unsaved}>●</span>
			{/if}
			<span
				role="button"
				tabindex="0"
				class="opacity-70 hover:opacity-100"
				aria-label={`${$dictionary.close} ${tabLabel(tab)}`}
				onclick={(event) => {
					event.stopPropagation();
					onTabClose(tab);
				}}
				onkeydown={(event) => {
					if (event.key === "Enter" || event.key === " ") {
						event.preventDefault();
						event.stopPropagation();
						onTabClose(tab);
					}
				}}
			>
				<X class="size-3" />
			</span>
		</button>
	{/each}
	{#if saveMessage}
		<div class="ml-auto text-[11px] text-emerald-700 pr-2">{saveMessage}</div>
	{/if}
</div>
