<script lang="ts">
import { Command, Dialog } from "bits-ui";
import { dictionary } from "$lib/translations";

type SearchMatch = {
	path: string;
	line: number;
	column: number;
	preview: string;
};

let {
	open = $bindable(false),
	query = $bindable(""),
	searchLoading,
	searchMatches,
	files,
	onSelectFile,
}: {
	open?: boolean;
	query?: string;
	searchLoading: boolean;
	searchMatches: SearchMatch[];
	files: string[];
	onSelectFile: (path: string) => void | Promise<void>;
} = $props();

function fileSearchResults(rawQuery: string, sourceFiles: string[]) {
	const normalized = rawQuery.trim().toLowerCase();
	if (!normalized) return sourceFiles.slice(0, 80);
	return sourceFiles
		.filter((file) => file.toLowerCase().includes(normalized))
		.slice(0, 80);
}

function selectPath(path: string) {
	void onSelectFile(path);
	open = false;
}
</script>

<Dialog.Root bind:open={open}>
	<Dialog.Portal>
		<Dialog.Overlay class="fixed inset-0 bg-stone-900/30 dark:bg-black/55" />
		<Dialog.Content class="fixed left-1/2 top-[18%] w-[580px] -translate-x-1/2 rounded-xl border border-stone-200 bg-white p-2 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
			{@const fileResults = fileSearchResults(query, files)}
			{@const hasFiles = fileResults.length > 0}
			{@const hasContent = searchMatches.length > 0}
			{@const showContentSection = searchLoading || hasContent}
			<Command.Root label={$dictionary.searchFiles} class="rounded-md" shouldFilter={false}>
				<Command.Input bind:value={query} placeholder={$dictionary.searchPlaceholder} class="h-10 w-full border-b border-stone-200 px-3 text-sm outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-stone-100" />
				<Command.List class="max-h-72 overflow-auto py-1">
					{#if hasFiles}
						<Command.Group>
							<Command.GroupHeading class="px-3 py-1 text-[10px] uppercase tracking-[0.12em] text-stone-400 dark:text-stone-500">{$dictionary.files}</Command.GroupHeading>
							<Command.GroupItems>
								{#each fileResults as file}
									<Command.Item
										value={file}
										class="px-3 py-2 text-sm text-stone-700 rounded-md mx-1 cursor-pointer data-[highlighted]:bg-stone-100 dark:text-stone-200 dark:data-[highlighted]:bg-zinc-800"
										onSelect={() => selectPath(file)}
									>
										{file}
									</Command.Item>
								{/each}
							</Command.GroupItems>
						</Command.Group>
					{/if}

					{#if showContentSection}
						<Command.Group>
							<Command.GroupHeading class="px-3 py-1 text-[10px] uppercase tracking-[0.12em] text-stone-400 dark:text-stone-500">{$dictionary.content}</Command.GroupHeading>
							<Command.GroupItems>
								{#if searchLoading}
									<div class="px-3 py-2 text-xs text-stone-500">{$dictionary.searching}</div>
								{:else if hasContent}
									{#each searchMatches as match}
										<Command.Item
											value={`${match.path}:${match.line}:${match.column}`}
											keywords={[match.preview]}
											class="px-3 py-2 text-sm text-stone-700 rounded-md mx-1 cursor-pointer data-[highlighted]:bg-stone-100 dark:text-stone-200 dark:data-[highlighted]:bg-zinc-800"
											onSelect={() => selectPath(match.path)}
										>
											<div class="truncate">{match.path}:{match.line}:{match.column}</div>
											<div class="text-[11px] text-stone-500 truncate">{match.preview}</div>
										</Command.Item>
									{/each}
								{/if}
							</Command.GroupItems>
						</Command.Group>
					{/if}
				</Command.List>
			</Command.Root>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
