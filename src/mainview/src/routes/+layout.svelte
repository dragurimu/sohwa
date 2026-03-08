<script lang="ts">
import "../app.css";

import {
	BookOpen,
	Cloud,
	Files,
	GitBranch,
	Search,
	Settings,
} from "@lucide/svelte";
import { Dialog } from "bits-ui";
import { onMount } from "svelte";
import { get } from "svelte/store";

import {
	Header,
	SearchDialog,
	SettingsDialog,
	SourceControlPanel,
	WorkspaceExplorer,
} from "$lib/components";
import {
	deleteVaultFile,
	renameFile,
	searchContent,
	writeVaultFile,
} from "$lib/git-client";
import {
	applyUiPreferences as applyLayoutUiPreferences,
	contentMetrics as calculateContentMetrics,
	fileTypeLabel as getFileTypeLabel,
	normalizeInputPath,
	togglePathSet,
} from "$lib/layout/controller";
import { readStorageJson, writeStorageJson } from "$lib/storage";
import {
	bootstrapRepoState,
	refreshRepoState,
	repoError,
	repoLoading,
	repoState,
} from "$lib/stores/repo-state";
import {
	cursorState,
	documents,
	hydrateWorkspaceSession,
	openFile,
	selectedFilePath,
	syncWorkspaceWithFiles,
} from "$lib/stores/workspace";
import { dictionary, type Locale, locale } from "$lib/translations";
import { setupWindowControls } from "$lib/window-controls";

type SearchMatch = {
	path: string;
	line: number;
	column: number;
	preview: string;
};

let { children } = $props();

let collapsedFolders = $state(new Set<string>());
let workspaceVisible = $state(true);
let searchDialogOpen = $state(false);
let sourceControlDialogOpen = $state(false);
let settingsDialogOpen = $state(false);
let cloudDialogOpen = $state(false);
let searchQuery = $state("");
let searchMatches = $state<SearchMatch[]>([]);
let searchLoading = $state(false);
let searchRequestId = 0;

let createDialogOpen = $state(false);
let renameDialogOpen = $state(false);
let deleteDialogOpen = $state(false);

let creatingFile = $state(false);
let renamingFile = $state(false);
let deletingFile = $state(false);

let createPathInput = $state("notes/new-note.md");
let renameFromInput = $state("");
let renameToInput = $state("");

let themeMode = $state<"light" | "dark" | "system">("system");
let editorFontSize = $state(14);
let editorTabSize = $state(2);
let editorLineHeight = $state<"compact" | "comfortable" | "spacious">(
	"comfortable",
);
let editorWrap = $state<"wrap" | "nowrap">("wrap");

const UI_STORAGE_KEY = "sohwa.layout.v1";

function currentDocContent() {
	const path = $selectedFilePath;
	if (!path) return "";
	return $documents[path]?.content ?? "";
}

function contentMetrics(text: string) {
	return calculateContentMetrics(text);
}

function fileTypeLabel(path: string) {
	return getFileTypeLabel(path, {
		plainText: $dictionary.plainText,
		markdown: $dictionary.markdown,
	});
}

function applyUiPreferences() {
	applyLayoutUiPreferences({
		editorFontSize,
		editorTabSize,
		editorLineHeight,
		editorWrap,
		themeMode,
	});
}

function toggleFolder(path: string) {
	collapsedFolders = togglePathSet(collapsedFolders, path);
}

function openRenameDialog(path?: string) {
	const target = path ?? get(selectedFilePath);
	if (!target) return;
	renameFromInput = target;
	renameToInput = target;
	renameDialogOpen = true;
}

function openDeleteDialog() {
	if (!get(selectedFilePath)) return;
	deleteDialogOpen = true;
}

async function createNewFile() {
	const targetPath = normalizeInputPath(createPathInput);
	if (!targetPath) return;

	creatingFile = true;
	try {
		await writeVaultFile(targetPath, "");
		await refreshRepoState();
		await openFile(targetPath);
		createDialogOpen = false;
	} finally {
		creatingFile = false;
	}
}

async function renameSelected() {
	const fromPath = normalizeInputPath(renameFromInput);
	const toPath = normalizeInputPath(renameToInput);
	if (!fromPath || !toPath) return;

	renamingFile = true;
	try {
		await renameFile(fromPath, toPath);
		await refreshRepoState();
		await openFile(toPath);
		renameDialogOpen = false;
	} finally {
		renamingFile = false;
	}
}

async function deleteSelected() {
	const targetPath = get(selectedFilePath);
	if (!targetPath) return;

	deletingFile = true;
	try {
		await deleteVaultFile(targetPath);
		await refreshRepoState();
		deleteDialogOpen = false;
	} finally {
		deletingFile = false;
	}
}

onMount(() => {
	const uiState = readStorageJson<{
		workspaceVisible?: boolean;
		collapsedFolders?: string[];
	}>(UI_STORAGE_KEY);
	if (uiState) {
		if (typeof uiState.workspaceVisible === "boolean")
			workspaceVisible = uiState.workspaceVisible;
		if (Array.isArray(uiState.collapsedFolders))
			collapsedFolders = new Set(uiState.collapsedFolders);
	}

	const settingsState = readStorageJson<{
		themeMode?: "light" | "dark" | "system";
		editorFontSize?: number;
		editorTabSize?: number;
		editorLineHeight?: "compact" | "comfortable" | "spacious";
		editorWrap?: boolean | "wrap" | "nowrap";
		locale?: Locale;
	}>("sohwa.settings.v1");
	if (settingsState) {
		if (settingsState.themeMode) themeMode = settingsState.themeMode;
		if (typeof settingsState.editorFontSize === "number")
			editorFontSize = settingsState.editorFontSize;
		if (
			typeof settingsState.editorTabSize === "number" &&
			[2, 4, 8].includes(settingsState.editorTabSize)
		)
			editorTabSize = settingsState.editorTabSize;
		if (settingsState.editorLineHeight)
			editorLineHeight = settingsState.editorLineHeight;
		if (
			settingsState.editorWrap === "wrap" ||
			settingsState.editorWrap === "nowrap"
		)
			editorWrap = settingsState.editorWrap;
		if (settingsState.editorWrap === true) editorWrap = "wrap";
		if (settingsState.editorWrap === false) editorWrap = "nowrap";
		if (settingsState.locale === "en" || settingsState.locale === "es")
			locale.set(settingsState.locale);
	}

	applyUiPreferences();

	setupWindowControls();
	bootstrapRepoState();

	let workspaceHydrated = false;
	const unsubscribe = repoState.subscribe((state) => {
		if (!state.initialized) return;
		syncWorkspaceWithFiles(state.files);
		if (!workspaceHydrated) {
			workspaceHydrated = true;
			void hydrateWorkspaceSession();
		}
	});

	let refreshInFlight = false;
	const safeRefreshRepoState = async () => {
		if (refreshInFlight) return;
		refreshInFlight = true;
		try {
			await refreshRepoState();
		} finally {
			refreshInFlight = false;
		}
	};

	const timer = setInterval(() => {
		if (document.visibilityState === "visible") {
			void safeRefreshRepoState();
		}
	}, 3000);

	const onVisibilityChange = () => {
		if (document.visibilityState === "visible") {
			void safeRefreshRepoState();
		}
	};

	const onKeyDown = (event: KeyboardEvent) => {
		if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "p") {
			event.preventDefault();
			searchDialogOpen = true;
		}
	};

	window.addEventListener("keydown", onKeyDown);
	document.addEventListener("visibilitychange", onVisibilityChange);

	return () => {
		clearInterval(timer);
		window.removeEventListener("keydown", onKeyDown);
		document.removeEventListener("visibilitychange", onVisibilityChange);
		unsubscribe();
	};
});

$effect(() => {
	if (typeof window === "undefined") return;
	const timer = setTimeout(() => {
		writeStorageJson(UI_STORAGE_KEY, {
			workspaceVisible,
			collapsedFolders: Array.from(collapsedFolders),
		});
	}, 120);

	return () => clearTimeout(timer);
});

$effect(() => {
	if (typeof window === "undefined") return;
	const timer = setTimeout(() => {
		writeStorageJson("sohwa.settings.v1", {
			themeMode,
			editorFontSize,
			editorTabSize,
			editorLineHeight,
			editorWrap,
			locale: $locale,
		});
	}, 120);
	applyUiPreferences();

	return () => clearTimeout(timer);
});

$effect(() => {
	const query = searchQuery.trim();
	if (!searchDialogOpen || query.length < 2) {
		searchRequestId += 1;
		searchMatches = [];
		searchLoading = false;
		return;
	}

	const requestId = ++searchRequestId;
	searchLoading = true;
	const timer = setTimeout(async () => {
		try {
			const matches = await searchContent(query);
			if (requestId === searchRequestId) {
				searchMatches = matches;
				searchLoading = false;
			}
		} catch {
			if (requestId === searchRequestId) {
				searchMatches = [];
				searchLoading = false;
			}
		}
	}, 220);

	return () => clearTimeout(timer);
});
</script>

<div class="h-screen flex flex-col bg-[#f6f4f0] text-stone-800 overflow-hidden dark:bg-[#111318] dark:text-stone-100">
	<Header />

	<div class="flex-1 min-h-0 flex">
		<aside class="w-12 border-r border-stone-200/90 bg-stone-100/70 flex flex-col items-center py-2 gap-1 dark:border-zinc-800 dark:bg-zinc-900/80">
			<button class="workspace-icon" class:workspace-icon-active={workspaceVisible} aria-label={$dictionary.explorer} onclick={() => (workspaceVisible = !workspaceVisible)}>
				<Files class="size-4" />
			</button>
			<button class="workspace-icon" aria-label={$dictionary.searchFiles} onclick={() => (searchDialogOpen = true)}>
				<Search class="size-4" />
			</button>
			<button class="workspace-icon" aria-label={$dictionary.sourceControl} onclick={() => (sourceControlDialogOpen = true)}>
				<GitBranch class="size-4" />
			</button>
			<button class="workspace-icon" aria-label={$dictionary.notes}>
				<BookOpen class="size-4" />
			</button>
			<div class="mt-auto flex flex-col items-center gap-1">
				<button class="workspace-icon" aria-label={$dictionary.cloud} onclick={() => (cloudDialogOpen = true)}><Cloud class="size-4" /></button>
				<button class="workspace-icon" aria-label={$dictionary.settings} onclick={() => (settingsDialogOpen = true)}><Settings class="size-4" /></button>
			</div>
		</aside>

		{#if workspaceVisible}
			<WorkspaceExplorer
				vaultPath={$repoState.vaultPath}
				repoLoading={$repoLoading}
				repoError={$repoError}
				files={$repoState.files}
				selectedFilePath={$selectedFilePath}
				{collapsedFolders}
				onToggleFolder={toggleFolder}
				onOpenFile={(path) => void openFile(path)}
				onOpenCreate={() => (createDialogOpen = true)}
				onOpenRename={openRenameDialog}
				onOpenDelete={openDeleteDialog}
			/>
		{/if}

		<main class="flex-1 min-w-0 min-h-0 bg-[#fcfbf8] dark:bg-zinc-950">{@render children()}</main>
	</div>

	<SearchDialog
		bind:open={searchDialogOpen}
		bind:query={searchQuery}
		{searchLoading}
		searchMatches={searchMatches}
		files={$repoState.files}
		onSelectFile={(path) => void openFile(path)}
	/>

	<Dialog.Root bind:open={sourceControlDialogOpen}>
		<Dialog.Portal>
			<Dialog.Overlay class="fixed inset-0 bg-stone-900/30 dark:bg-black/55" />
			<Dialog.Content class="fixed right-4 top-[56px] h-[calc(100vh-76px)] w-[420px] rounded-xl border border-stone-200 bg-white p-0 shadow-xl overflow-hidden dark:border-zinc-700 dark:bg-zinc-900">
				<SourceControlPanel />
			</Dialog.Content>
		</Dialog.Portal>
	</Dialog.Root>

	<SettingsDialog
		bind:open={settingsDialogOpen}
		bind:themeMode
		bind:editorFontSize
		bind:editorTabSize
		bind:editorLineHeight
		bind:editorWrap
	/>

	<Dialog.Root bind:open={cloudDialogOpen}>
		<Dialog.Portal>
			<Dialog.Overlay class="fixed inset-0 bg-stone-900/30 dark:bg-black/55" />
			<Dialog.Content class="fixed right-4 top-[56px] w-[440px] rounded-xl border border-stone-200 bg-white p-4 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
				<Dialog.Title class="text-sm font-semibold text-stone-800 dark:text-stone-100">{$dictionary.cloud}</Dialog.Title>
				<div class="mt-3 space-y-3 text-[12px] text-stone-700 dark:text-stone-300">
					<div class="rounded-xl border border-stone-200 bg-stone-50 p-3 dark:border-zinc-700 dark:bg-zinc-800/70">
						<div class="text-[11px] uppercase tracking-[0.1em] text-stone-500 dark:text-stone-400 mb-2">{$dictionary.syncProvidersTitle}</div>
						<div class="font-medium text-stone-800 dark:text-stone-100">{$dictionary.cloudSync}</div>
						<div class="mt-1 text-stone-500 dark:text-stone-400">{$dictionary.cloudFeatureDescription}</div>
						<div class="mt-1 text-stone-500">{$dictionary.notConfigured}</div>
						<div class="mt-2 flex items-center gap-2">
							<button type="button" class="h-8 px-3 rounded-md border border-stone-200 bg-white hover:bg-stone-100 dark:border-zinc-600 dark:bg-zinc-900 dark:hover:bg-zinc-800">{$dictionary.connectGithub}</button>
							<button type="button" class="h-8 px-3 rounded-md border border-stone-200 bg-white hover:bg-stone-100 dark:border-zinc-600 dark:bg-zinc-900 dark:hover:bg-zinc-800">{$dictionary.connectGitlab}</button>
						</div>
					</div>
					<div class="rounded-xl border border-stone-200 bg-stone-50 p-3 dark:border-zinc-700 dark:bg-zinc-800/70">
						<div class="text-[11px] uppercase tracking-[0.1em] text-stone-500 dark:text-stone-400 mb-2">{$dictionary.saveChangesTitle}</div>
						<div class="font-medium text-stone-800 dark:text-stone-100">{$dictionary.collaboration}</div>
						<div class="mt-1 text-stone-500 dark:text-stone-400">{$dictionary.collaborationFeatureDescription}</div>
						<div class="mt-2">
							<button type="button" class="h-8 px-3 rounded-md border border-stone-200 bg-white hover:bg-stone-100 dark:border-zinc-600 dark:bg-zinc-900 dark:hover:bg-zinc-800">{$dictionary.enableTunnel}</button>
						</div>
					</div>
				</div>
			</Dialog.Content>
		</Dialog.Portal>
	</Dialog.Root>

	<Dialog.Root bind:open={createDialogOpen}>
		<Dialog.Portal>
			<Dialog.Overlay class="fixed inset-0 bg-stone-900/30 dark:bg-black/55" />
			<Dialog.Content class="fixed left-1/2 top-1/2 w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-stone-200 bg-white p-4 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
				<Dialog.Title class="text-sm font-semibold text-stone-800 dark:text-stone-100">{$dictionary.newFile}</Dialog.Title>
				<input type="text" bind:value={createPathInput} class="mt-3 h-9 w-full rounded-md border border-stone-300 bg-white px-2 text-sm text-stone-800 outline-none dark:border-zinc-600 dark:bg-zinc-900 dark:text-stone-100" />
				<div class="mt-4 flex justify-end gap-2">
					<Dialog.Close class="h-8 rounded-md px-3 text-xs text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-zinc-800">{$dictionary.cancel}</Dialog.Close>
					<button type="button" class="h-8 rounded-md bg-stone-900 px-3 text-xs text-white disabled:opacity-50" onclick={createNewFile} disabled={creatingFile || !createPathInput.trim()}>{creatingFile ? $dictionary.creating : $dictionary.create}</button>
				</div>
			</Dialog.Content>
		</Dialog.Portal>
	</Dialog.Root>

	<Dialog.Root bind:open={renameDialogOpen}>
		<Dialog.Portal>
			<Dialog.Overlay class="fixed inset-0 bg-stone-900/30 dark:bg-black/55" />
			<Dialog.Content class="fixed left-1/2 top-1/2 w-[460px] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-stone-200 bg-white p-4 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
				<Dialog.Title class="text-sm font-semibold text-stone-800 dark:text-stone-100">{$dictionary.renameMove}</Dialog.Title>
				<div class="mt-3 space-y-2">
					<input type="text" bind:value={renameFromInput} readonly class="h-9 w-full rounded-md border border-stone-300 bg-stone-50 px-2 text-xs text-stone-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-stone-400" />
					<input type="text" bind:value={renameToInput} class="h-9 w-full rounded-md border border-stone-300 bg-white px-2 text-sm text-stone-800 outline-none dark:border-zinc-600 dark:bg-zinc-900 dark:text-stone-100" />
				</div>
				<div class="mt-4 flex justify-end gap-2">
					<Dialog.Close class="h-8 rounded-md px-3 text-xs text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-zinc-800">{$dictionary.cancel}</Dialog.Close>
					<button type="button" class="h-8 rounded-md bg-stone-900 px-3 text-xs text-white disabled:opacity-50" onclick={renameSelected} disabled={renamingFile || !renameToInput.trim()}>{renamingFile ? $dictionary.saving : $dictionary.apply}</button>
				</div>
			</Dialog.Content>
		</Dialog.Portal>
	</Dialog.Root>

	<Dialog.Root bind:open={deleteDialogOpen}>
		<Dialog.Portal>
			<Dialog.Overlay class="fixed inset-0 bg-stone-900/30 dark:bg-black/55" />
			<Dialog.Content class="fixed left-1/2 top-1/2 w-[380px] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-stone-200 bg-white p-4 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
				<Dialog.Title class="text-sm font-semibold text-stone-800 dark:text-stone-100">{$dictionary.deleteFile}</Dialog.Title>
				<div class="mt-4 flex justify-end gap-2">
					<Dialog.Close class="h-8 rounded-md px-3 text-xs text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-zinc-800">{$dictionary.cancel}</Dialog.Close>
					<button type="button" class="h-8 rounded-md bg-red-600 px-3 text-xs text-white disabled:opacity-50" onclick={deleteSelected} disabled={deletingFile}>{deletingFile ? $dictionary.deleting : $dictionary.delete}</button>
				</div>
			</Dialog.Content>
		</Dialog.Portal>
	</Dialog.Root>

	<footer class="h-7 shrink-0 bg-stone-900 text-stone-100 border-t border-stone-800/70 px-2.5 flex items-center justify-between text-[11px] overflow-hidden dark:bg-black dark:border-zinc-800">
		<div class="min-w-0 flex items-center gap-2.5 text-stone-200 whitespace-nowrap">
			<span class="font-medium">{$repoState.branch}</span>
			<span>{$repoState.changedCount} {$dictionary.pending}</span>
			{#if $selectedFilePath}
				<span class="truncate max-w-[220px]" title={$selectedFilePath}>{$selectedFilePath}</span>
			{/if}
		</div>
		<div class="min-w-0 flex items-center gap-2.5 text-stone-300 whitespace-nowrap overflow-x-auto">
			{#if !$selectedFilePath || $cursorState.path !== $selectedFilePath}
				<span>{$dictionary.line} 1, {$dictionary.column} 1</span>
			{:else}
				<span>{$dictionary.line} {$cursorState.line}, {$dictionary.column} {$cursorState.column}</span>
			{/if}
			<span>{contentMetrics(currentDocContent()).words} {$dictionary.words}</span>
			<span>{contentMetrics(currentDocContent()).chars} {$dictionary.chars}</span>
			<span>UTF-8</span>
			<span>{fileTypeLabel($selectedFilePath)}</span>
			<span>{$dictionary.spaces}: {editorTabSize}</span>
		</div>
	</footer>
</div>
