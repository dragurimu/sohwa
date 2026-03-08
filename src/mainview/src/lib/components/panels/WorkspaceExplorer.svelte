<script lang="ts">
import {
	ChevronDown,
	ChevronRight,
	FilePlus2,
	Pencil,
	Trash2,
} from "@lucide/svelte";
import { dictionary } from "$lib/translations";

type ExplorerEntry = {
	path: string;
	name: string;
	depth: number;
	isFile: boolean;
};

let {
	vaultPath,
	repoLoading,
	repoError,
	files,
	selectedFilePath,
	collapsedFolders,
	onToggleFolder,
	onOpenFile,
	onOpenCreate,
	onOpenRename,
	onOpenDelete,
}: {
	vaultPath: string;
	repoLoading: boolean;
	repoError: string | null;
	files: string[];
	selectedFilePath: string;
	collapsedFolders: Set<string>;
	onToggleFolder: (path: string) => void;
	onOpenFile: (path: string) => void;
	onOpenCreate: () => void;
	onOpenRename: (path: string) => void;
	onOpenDelete: () => void;
} = $props();

function vaultName(path: string) {
	if (!path) return "SohwaVault";
	const parts = path.split(/[/\\]+/).filter(Boolean);
	return parts.at(-1) ?? "SohwaVault";
}

function buildExplorerEntries(sourceFiles: string[]) {
	type Node = {
		name: string;
		path: string;
		files: string[];
		folders: Map<string, Node>;
	};
	const root: Node = { name: "", path: "", files: [], folders: new Map() };

	for (const item of sourceFiles) {
		const parts = item.split("/");
		let current = root;
		for (let i = 0; i < parts.length - 1; i += 1) {
			const folder = parts[i];
			const nextPath = current.path ? `${current.path}/${folder}` : folder;
			if (!current.folders.has(folder)) {
				current.folders.set(folder, {
					name: folder,
					path: nextPath,
					files: [],
					folders: new Map(),
				});
			}
			current = current.folders.get(folder)!;
		}
		current.files.push(item);
	}

	const out: ExplorerEntry[] = [];
	const walk = (node: Node, depth: number) => {
		const folders = Array.from(node.folders.values()).sort((a, b) =>
			a.name.localeCompare(b.name),
		);
		const fileEntries = node.files
			.map((path) => ({ path, name: path.split("/").at(-1) ?? path }))
			.sort((a, b) => a.name.localeCompare(b.name));

		for (const folder of folders) {
			out.push({ path: folder.path, name: folder.name, depth, isFile: false });
			if (!collapsedFolders.has(folder.path)) walk(folder, depth + 1);
		}

		for (const file of fileEntries) {
			out.push({ path: file.path, name: file.name, depth, isFile: true });
		}
	};

	walk(root, 0);
	return out;
}
</script>

<div class="w-72 border-r border-stone-200 bg-[#f9f8f5] min-h-0 flex flex-col dark:border-zinc-800 dark:bg-zinc-950">
	<div class="h-10 px-3 border-b border-stone-200 flex items-center justify-between dark:border-zinc-800">
		<div class="text-left min-w-0">
			<div class="text-[11px] uppercase tracking-[0.14em] font-semibold text-stone-500">{vaultName(vaultPath)}</div>
			<div class="text-[10px] text-stone-400">{$dictionary.workspace}</div>
		</div>
		<div class="flex items-center gap-1 text-stone-500">
			<button type="button" class="p-1 rounded hover:bg-stone-200/70 dark:hover:bg-zinc-700/70" onclick={onOpenCreate} title={$dictionary.newFile} aria-label={$dictionary.newFile}>
				<FilePlus2 class="size-3.5" />
			</button>
		</div>
	</div>

	<div class="min-h-0 flex-1 overflow-auto px-2 py-2 text-[12px] text-stone-700 dark:text-stone-300">
		{#if repoLoading}
			<div class="px-1.5 py-1 text-stone-500">{$dictionary.loading}</div>
		{:else if repoError}
			<div class="px-1.5 py-1 text-red-600">{repoError}</div>
		{:else if files.length === 0}
			<div class="px-1.5 py-1 text-stone-500">{$dictionary.selectFile}</div>
		{:else}
			<div class="space-y-0.5">
				{#each buildExplorerEntries(files) as entry}
					{#if entry.isFile}
						<div class="group relative">
							<button
								type="button"
								class="sidebar-item block w-full text-left pr-14"
								class:sidebar-item-active={selectedFilePath === entry.path}
								style={`padding-left:${entry.depth * 14 + 10}px`}
								onclick={() => onOpenFile(entry.path)}
							>
								{entry.name}
							</button>
							{#if selectedFilePath === entry.path}
								<div class="absolute right-1 top-1 flex items-center gap-1">
									<button type="button" class="p-0.5 rounded hover:bg-stone-300/70 dark:hover:bg-zinc-700/70" onclick={() => onOpenRename(entry.path)} aria-label={`${$dictionary.renameMove} ${entry.name}`}><Pencil class="size-3" /></button>
									<button type="button" class="p-0.5 rounded hover:bg-stone-300/70 dark:hover:bg-zinc-700/70" onclick={onOpenDelete} aria-label={`${$dictionary.deleteFile} ${entry.name}`}><Trash2 class="size-3" /></button>
								</div>
							{/if}
						</div>
					{:else}
						<button
							type="button"
							class="sidebar-item block w-full text-left text-stone-500"
							style={`padding-left:${entry.depth * 14 + 10}px`}
							aria-expanded={!collapsedFolders.has(entry.path)}
							aria-label={`${collapsedFolders.has(entry.path) ? "Expand" : "Collapse"} ${entry.name}`}
							onclick={() => onToggleFolder(entry.path)}
						>
							<span class="inline-flex items-center gap-1">
								{#if collapsedFolders.has(entry.path)}<ChevronRight class="size-3" />{:else}<ChevronDown class="size-3" />{/if}
								{entry.name}
							</span>
						</button>
					{/if}
				{/each}
			</div>
		{/if}
	</div>
</div>
