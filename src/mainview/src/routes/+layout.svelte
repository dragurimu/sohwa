<script lang="ts">
	import "../app.css";

	import { onMount } from "svelte";
	import { get } from "svelte/store";
	import { Command, Dialog } from "bits-ui";
	import {
		BookOpen,
		ChevronDown,
		ChevronRight,
		Cloud,
		FilePlus2,
		Files,
		GitBranch,
		Settings,
		Pencil,
		Search,
		Trash2
	} from "@lucide/svelte";

	import Header from "$lib/components/Header.svelte";
	import SourceControlPanel from "$lib/components/SourceControlPanel.svelte";
	import { setupWindowControls } from "$lib/window-controls";
	import { deleteVaultFile, renameFile, searchContent, writeVaultFile } from "$lib/git-client";
	import { dictionary, locale, type Locale } from "$lib/translations";
	import {
		bootstrapRepoState,
		repoError,
		repoLoading,
		repoState,
		refreshRepoState
	} from "$lib/stores/repo-state";
	import {
		cursorState,
		documents,
		hydrateWorkspaceSession,
		openFile,
		selectedFilePath,
		syncWorkspaceWithFiles
	} from "$lib/stores/workspace";

	let { children } = $props();

	let collapsedFolders = $state(new Set<string>());
	let workspaceVisible = $state(true);
	let searchDialogOpen = $state(false);
	let sourceControlDialogOpen = $state(false);
	let settingsDialogOpen = $state(false);
	let cloudDialogOpen = $state(false);
	let searchQuery = $state("");
	let searchMatches = $state<Array<{ path: string; line: number; column: number; preview: string }>>([]);
	let searchLoading = $state(false);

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
	let editorLineHeight = $state<"compact" | "comfortable" | "spacious">("comfortable");
	let editorWrap = $state<"wrap" | "nowrap">("wrap");

	const FONT_SIZE_OPTIONS = [12, 14, 16, 18];
	const TAB_SIZE_OPTIONS = [2, 4, 8];

	const UI_STORAGE_KEY = "sohwa.layout.v1";

	type ExplorerEntry = {
		path: string;
		name: string;
		depth: number;
		isFile: boolean;
	};

	function vaultName(vaultPath: string) {
		if (!vaultPath) return "SohwaVault";
		const parts = vaultPath.split(/[/\\]+/).filter(Boolean);
		return parts.at(-1) ?? "SohwaVault";
	}

	function currentDocContent() {
		const path = $selectedFilePath;
		if (!path) return "";
		return $documents[path]?.content ?? "";
	}

	function contentMetrics(text: string) {
		const normalized = text.replace(/\r\n/g, "\n");
		const words = normalized.trim().length ? normalized.trim().split(/\s+/).length : 0;
		const chars = normalized.length;
		return { words, chars };
	}

	function fileTypeLabel(path: string) {
		if (!path) return $dictionary.plainText;
		if (/\.(md|markdown|mdx)$/i.test(path)) return $dictionary.markdown;
		if (/\.txt$/i.test(path)) return $dictionary.plainText;

		const ext = path.split(".").at(-1);
		if (!ext || ext === path) return $dictionary.plainText;
		return ext.toUpperCase();
	}

	function buildExplorerEntries(files: string[]) {
		type Node = { name: string; path: string; files: string[]; folders: Map<string, Node> };
		const root: Node = { name: "", path: "", files: [], folders: new Map() };

		for (const item of files) {
			const parts = item.split("/");
			let current = root;
			for (let i = 0; i < parts.length - 1; i += 1) {
				const folder = parts[i];
				const nextPath = current.path ? `${current.path}/${folder}` : folder;
				if (!current.folders.has(folder)) {
					current.folders.set(folder, { name: folder, path: nextPath, files: [], folders: new Map() });
				}
				current = current.folders.get(folder)!;
			}
			current.files.push(item);
		}

		const out: ExplorerEntry[] = [];
		const walk = (node: Node, depth: number) => {
			const folders = Array.from(node.folders.values()).sort((a, b) => a.name.localeCompare(b.name));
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

	function fileSearchResults(query: string, files: string[]) {
		const normalized = query.trim().toLowerCase();
		if (!normalized) return files.slice(0, 80);
		return files.filter((file) => file.toLowerCase().includes(normalized)).slice(0, 80);
	}

	function applyUiPreferences() {
		if (typeof document === "undefined") return;
		const root = document.documentElement;
		root.style.setProperty("--sohwa-editor-font-size", `${editorFontSize}px`);
		root.style.setProperty("--sohwa-editor-tab-size", `${editorTabSize}`);
		root.style.setProperty(
			"--sohwa-editor-line-height",
			editorLineHeight === "compact" ? "1.5" : editorLineHeight === "spacious" ? "2" : "1.75"
		);
		root.style.setProperty("--sohwa-editor-white-space", editorWrap === "wrap" ? "pre-wrap" : "pre");
		root.style.setProperty("--sohwa-editor-overflow-wrap", editorWrap === "wrap" ? "break-word" : "normal");

		const prefersDark =
			typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
		const resolvedTheme = themeMode === "system" ? (prefersDark ? "dark" : "light") : themeMode;
		root.setAttribute("data-theme", resolvedTheme);
		root.classList.toggle("dark", resolvedTheme === "dark");
	}

	function toggleFolder(path: string) {
		const next = new Set(collapsedFolders);
		if (next.has(path)) next.delete(path);
		else next.add(path);
		collapsedFolders = next;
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
		const path = createPathInput.trim().replace(/\\/g, "/");
		if (!path) return;

		creatingFile = true;
		try {
			await writeVaultFile(path, "");
			await refreshRepoState();
			await openFile(path);
			createDialogOpen = false;
		} finally {
			creatingFile = false;
		}
	}

	async function renameSelected() {
		const fromPath = renameFromInput.trim().replace(/\\/g, "/");
		const toPath = renameToInput.trim().replace(/\\/g, "/");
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
		const path = get(selectedFilePath);
		if (!path) return;

		deletingFile = true;
		try {
			await deleteVaultFile(path);
			await refreshRepoState();
			deleteDialogOpen = false;
		} finally {
			deletingFile = false;
		}
	}

	onMount(() => {
		try {
			const raw = window.localStorage.getItem(UI_STORAGE_KEY);
			if (raw) {
				const parsed = JSON.parse(raw) as {
					workspaceVisible?: boolean;
					collapsedFolders?: string[];
				};

				if (typeof parsed.workspaceVisible === "boolean") workspaceVisible = parsed.workspaceVisible;
				if (Array.isArray(parsed.collapsedFolders)) collapsedFolders = new Set(parsed.collapsedFolders);
			}
		} catch {
			// ignore malformed UI state
		}

		try {
			const settingsRaw = window.localStorage.getItem("sohwa.settings.v1");
			if (settingsRaw) {
				const parsed = JSON.parse(settingsRaw) as {
					themeMode?: "light" | "dark" | "system";
					editorFontSize?: number;
					editorTabSize?: number;
					editorLineHeight?: "compact" | "comfortable" | "spacious";
					editorWrap?: boolean | "wrap" | "nowrap";
					locale?: Locale;
				};
				if (parsed.themeMode) themeMode = parsed.themeMode;
				if (typeof parsed.editorFontSize === "number") editorFontSize = parsed.editorFontSize;
				if (typeof parsed.editorTabSize === "number" && TAB_SIZE_OPTIONS.includes(parsed.editorTabSize)) editorTabSize = parsed.editorTabSize;
				if (parsed.editorLineHeight) editorLineHeight = parsed.editorLineHeight;
				if (parsed.editorWrap === "wrap" || parsed.editorWrap === "nowrap") editorWrap = parsed.editorWrap;
				if (parsed.editorWrap === true) editorWrap = "wrap";
				if (parsed.editorWrap === false) editorWrap = "nowrap";
				if (parsed.locale === "en" || parsed.locale === "es") locale.set(parsed.locale);
			}
		} catch {
			// ignore malformed settings state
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

		const timer = setInterval(() => {
			if (document.visibilityState === "visible") {
				refreshRepoState();
			}
		}, 3000);

		const onVisibilityChange = () => {
			if (document.visibilityState === "visible") {
				refreshRepoState();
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
		window.localStorage.setItem(
			UI_STORAGE_KEY,
			JSON.stringify({
				workspaceVisible,
				collapsedFolders: Array.from(collapsedFolders)
			})
		);
	});

	$effect(() => {
		if (typeof window === "undefined") return;
		window.localStorage.setItem(
			"sohwa.settings.v1",
			JSON.stringify({
				themeMode,
				editorFontSize,
				editorTabSize,
				editorLineHeight,
				editorWrap,
				locale: $locale
			})
		);
		applyUiPreferences();
	});

	$effect(() => {
		const query = searchQuery.trim();
		if (!searchDialogOpen || query.length < 2) {
			searchMatches = [];
			searchLoading = false;
			return;
		}

		searchLoading = true;
		const timer = setTimeout(async () => {
			searchMatches = await searchContent(query);
			searchLoading = false;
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
			<div class="w-72 border-r border-stone-200 bg-[#f9f8f5] min-h-0 flex flex-col dark:border-zinc-800 dark:bg-zinc-950">
				<div class="h-10 px-3 border-b border-stone-200 flex items-center justify-between dark:border-zinc-800">
					<div class="text-left min-w-0">
						<div class="text-[11px] uppercase tracking-[0.14em] font-semibold text-stone-500">{vaultName($repoState.vaultPath)}</div>
						<div class="text-[10px] text-stone-400">{$dictionary.workspace}</div>
					</div>
					<div class="flex items-center gap-1 text-stone-500">
						<button type="button" class="p-1 rounded hover:bg-stone-200/70 dark:hover:bg-zinc-700/70" onclick={() => (createDialogOpen = true)} title={$dictionary.newFile}>
							<FilePlus2 class="size-3.5" />
						</button>
					</div>
				</div>

				<div class="min-h-0 flex-1 overflow-auto px-2 py-2 text-[12px] text-stone-700 dark:text-stone-300">
					{#if $repoLoading}
						<div class="px-1.5 py-1 text-stone-500">{$dictionary.loading}</div>
					{:else if $repoError}
						<div class="px-1.5 py-1 text-red-600">{$repoError}</div>
					{:else if $repoState.files.length === 0}
						<div class="px-1.5 py-1 text-stone-500">{$dictionary.selectFile}</div>
					{:else}
						<div class="space-y-0.5">
							{#each buildExplorerEntries($repoState.files) as entry}
								{#if entry.isFile}
									<div class="group relative">
										<button
											type="button"
											class="sidebar-item block w-full text-left pr-14"
											class:sidebar-item-active={$selectedFilePath === entry.path}
											style={`padding-left:${entry.depth * 14 + 10}px`}
											onclick={() => openFile(entry.path)}
										>
											{entry.name}
										</button>
										{#if $selectedFilePath === entry.path}
											<div class="absolute right-1 top-1 flex items-center gap-1">
										<button type="button" class="p-0.5 rounded hover:bg-stone-300/70 dark:hover:bg-zinc-700/70" onclick={() => openRenameDialog(entry.path)}><Pencil class="size-3" /></button>
										<button type="button" class="p-0.5 rounded hover:bg-stone-300/70 dark:hover:bg-zinc-700/70" onclick={openDeleteDialog}><Trash2 class="size-3" /></button>
											</div>
										{/if}
									</div>
								{:else}
									<button
										type="button"
										class="sidebar-item block w-full text-left text-stone-500"
										style={`padding-left:${entry.depth * 14 + 10}px`}
										onclick={() => toggleFolder(entry.path)}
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
		{/if}

		<main class="flex-1 min-w-0 min-h-0 bg-[#fcfbf8] dark:bg-zinc-950">{@render children()}</main>
	</div>

	<Dialog.Root bind:open={searchDialogOpen}>
		<Dialog.Portal>
			<Dialog.Overlay class="fixed inset-0 bg-stone-900/30 dark:bg-black/55" />
			<Dialog.Content class="fixed left-1/2 top-[18%] w-[580px] -translate-x-1/2 rounded-xl border border-stone-200 bg-white p-2 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
				{@const fileResults = fileSearchResults(searchQuery, $repoState.files)}
				{@const hasFiles = fileResults.length > 0}
				{@const hasContent = searchMatches.length > 0}
				{@const showContentSection = searchLoading || hasContent}
				<Command.Root label={$dictionary.searchFiles} class="rounded-md" shouldFilter={false}>
					<Command.Input bind:value={searchQuery} placeholder={$dictionary.searchPlaceholder} class="h-10 w-full border-b border-stone-200 px-3 text-sm outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-stone-100" />
					<Command.List class="max-h-72 overflow-auto py-1">
						{#if hasFiles}
						<Command.Group>
							<Command.GroupHeading class="px-3 py-1 text-[10px] uppercase tracking-[0.12em] text-stone-400 dark:text-stone-500">{$dictionary.files}</Command.GroupHeading>
							<Command.GroupItems>
								{#each fileResults as file}
									<Command.Item
										value={file}
									class="px-3 py-2 text-sm text-stone-700 rounded-md mx-1 cursor-pointer data-[highlighted]:bg-stone-100 dark:text-stone-200 dark:data-[highlighted]:bg-zinc-800"
										onSelect={() => {
											openFile(file);
											searchDialogOpen = false;
										}}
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
											onSelect={() => {
												openFile(match.path);
												searchDialogOpen = false;
											}}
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

	<Dialog.Root bind:open={sourceControlDialogOpen}>
		<Dialog.Portal>
			<Dialog.Overlay class="fixed inset-0 bg-stone-900/30 dark:bg-black/55" />
			<Dialog.Content class="fixed right-4 top-[56px] h-[calc(100vh-76px)] w-[420px] rounded-xl border border-stone-200 bg-white p-0 shadow-xl overflow-hidden dark:border-zinc-700 dark:bg-zinc-900">
				<SourceControlPanel />
			</Dialog.Content>
		</Dialog.Portal>
	</Dialog.Root>

	<Dialog.Root bind:open={settingsDialogOpen}>
		<Dialog.Portal>
			<Dialog.Overlay class="fixed inset-0 bg-stone-900/30 dark:bg-black/55" />
			<Dialog.Content class="fixed right-4 top-[56px] w-[420px] rounded-xl border border-stone-200 bg-white p-4 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
				<Dialog.Title class="text-sm font-semibold text-stone-800 dark:text-stone-100">{$dictionary.settings}</Dialog.Title>
				<div class="mt-3 space-y-3 text-[12px]">
					<div class="rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-zinc-700 dark:bg-zinc-800/70">
						<div class="text-[11px] uppercase tracking-[0.1em] text-stone-500 dark:text-stone-400 mb-2">{$dictionary.appLanguage}</div>
						<div class="inline-flex rounded border border-stone-300 overflow-hidden dark:border-zinc-600">
							<button
								type="button"
								class="px-2.5 py-1 transition-colors"
								class:bg-stone-900={$locale === "es"}
								class:text-white={$locale === "es"}
								class:bg-transparent={$locale !== "es"}
								class:text-stone-700={$locale !== "es"}
								class:dark:bg-stone-100={$locale === "es"}
								class:dark:text-zinc-900={$locale === "es"}
								class:dark:text-stone-200={$locale !== "es"}
								onclick={() => locale.set("es")}
							>
								ES
							</button>
							<button
								type="button"
								class="px-2.5 py-1 transition-colors"
								class:bg-stone-900={$locale === "en"}
								class:text-white={$locale === "en"}
								class:bg-transparent={$locale !== "en"}
								class:text-stone-700={$locale !== "en"}
								class:dark:bg-stone-100={$locale === "en"}
								class:dark:text-zinc-900={$locale === "en"}
								class:dark:text-stone-200={$locale !== "en"}
								onclick={() => locale.set("en")}
							>
								EN
							</button>
						</div>
					</div>
					<div class="rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-zinc-700 dark:bg-zinc-800/70">
						<div class="text-[11px] uppercase tracking-[0.1em] text-stone-500 dark:text-stone-400 mb-2">{$dictionary.editorAppearance}</div>
						<div class="text-stone-500 dark:text-stone-400 mb-1">{$dictionary.theme}</div>
						<div class="grid grid-cols-3 gap-2">
							<button type="button" class="rounded-lg border p-2 text-left transition-colors border-stone-300 bg-white dark:border-zinc-600 dark:bg-zinc-900" class:ring-2={themeMode === "light"} class:ring-stone-400={themeMode === "light"} onclick={() => (themeMode = "light")}>
								<div class="h-8 rounded border border-stone-200 bg-stone-100 mb-1"></div>
								<div class="text-[11px] text-stone-700 dark:text-stone-200">{$dictionary.themeLightCard}</div>
							</button>
							<button type="button" class="rounded-lg border p-2 text-left transition-colors border-stone-300 bg-white dark:border-zinc-600 dark:bg-zinc-900" class:ring-2={themeMode === "dark"} class:ring-emerald-400={themeMode === "dark"} onclick={() => (themeMode = "dark")}>
								<div class="h-8 rounded border border-zinc-700 bg-zinc-900 mb-1"></div>
								<div class="text-[11px] text-stone-700 dark:text-stone-200">{$dictionary.themeDarkCard}</div>
							</button>
							<button type="button" class="rounded-lg border p-2 text-left transition-colors border-stone-300 bg-white dark:border-zinc-600 dark:bg-zinc-900" class:ring-2={themeMode === "system"} class:ring-sky-400={themeMode === "system"} onclick={() => (themeMode = "system")}>
								<div class="h-8 rounded border border-stone-300 bg-linear-to-r from-stone-100 to-zinc-900 mb-1"></div>
								<div class="text-[11px] text-stone-700 dark:text-stone-200">{$dictionary.themeSystemCard}</div>
							</button>
						</div>

						<div class="mt-3 grid grid-cols-2 gap-2">
							<label class="text-stone-500 dark:text-stone-400">{$dictionary.editorFontSize}
								<select bind:value={editorFontSize} class="mt-1 h-8 w-full rounded-md border border-stone-300 bg-white px-2 text-stone-700 dark:border-zinc-600 dark:bg-zinc-900 dark:text-stone-200">
									{#each FONT_SIZE_OPTIONS as size}
										<option value={size}>{size}px</option>
									{/each}
								</select>
							</label>
							<label class="text-stone-500 dark:text-stone-400">{$dictionary.editorTabSize}
								<select bind:value={editorTabSize} class="mt-1 h-8 w-full rounded-md border border-stone-300 bg-white px-2 text-stone-700 dark:border-zinc-600 dark:bg-zinc-900 dark:text-stone-200">
									{#each TAB_SIZE_OPTIONS as tabSize}
										<option value={tabSize}>{tabSize}</option>
									{/each}
								</select>
							</label>
							<label class="text-stone-500 dark:text-stone-400">{$dictionary.editorLineHeight}
								<select bind:value={editorLineHeight} class="mt-1 h-8 w-full rounded-md border border-stone-300 bg-white px-2 text-stone-700 dark:border-zinc-600 dark:bg-zinc-900 dark:text-stone-200">
									<option value="compact">{$dictionary.compact}</option>
									<option value="comfortable">{$dictionary.comfortable}</option>
									<option value="spacious">{$dictionary.spacious}</option>
								</select>
							</label>
							<label class="text-stone-500 dark:text-stone-400">{$dictionary.editorWrap}
								<select bind:value={editorWrap} class="mt-1 h-8 w-full rounded-md border border-stone-300 bg-white px-2 text-stone-700 dark:border-zinc-600 dark:bg-zinc-900 dark:text-stone-200">
									<option value="wrap">{$dictionary.enabled}</option>
									<option value="nowrap">{$dictionary.disabled}</option>
								</select>
							</label>
						</div>
					</div>
				</div>
			</Dialog.Content>
		</Dialog.Portal>
	</Dialog.Root>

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
