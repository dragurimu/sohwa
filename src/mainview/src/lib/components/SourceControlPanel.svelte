<script lang="ts">
	import { onMount } from "svelte";

	import {
		commitChanges,
		getCommitHistory,
		getFileAtCommit,
		getFileDiff,
		readVaultFile,
		stageAll,
		stageFile,
		unstageAll,
		unstageFile
	} from "$lib/git-client";
	import type { CommitHistoryEntry } from "$lib/electrobun-rpc";
	import { dictionary } from "$lib/translations";
	import { refreshRepoState, repoError, repoLoading, repoState } from "$lib/stores/repo-state";
	import { flushAllAutosaves, selectedFilePath } from "$lib/stores/workspace";

	type TabMode = "changes" | "history";

	let activeTab = $state<TabMode>("changes");
	let commitMessage = $state("");
	let commitError = $state<string | null>(null);
	let committing = $state(false);
	let changeFilter = $state<"all" | "staged" | "unstaged">("all");
	let changeSearch = $state("");
	let changeLimit = $state(150);
	let historyLimit = $state(30);

	let selectedChangePath = $state("");
	let diffLoading = $state(false);
	let diffError = $state<string | null>(null);
	let diffText = $state("");

	let historyLoading = $state(false);
	let historyError = $state<string | null>(null);
	let historyEntries = $state<CommitHistoryEntry[]>([]);
	let selectedHistoryOid = $state("");
	let historyDiffLoading = $state(false);
	let historyDiffError = $state<string | null>(null);
	let historyDiffText = $state("");

	function changeLabel(change: { staged: boolean; unstaged: boolean; untracked: boolean; deleted: boolean }) {
		if (change.untracked) return $dictionary.changeNew;
		if (change.deleted) return $dictionary.changeDeleted;
		if (change.staged && change.unstaged) return $dictionary.changeStagedModified;
		if (change.staged) return $dictionary.staged;
		if (change.unstaged) return $dictionary.changeModified;
		return $dictionary.changeClean;
	}

	function filteredChanges() {
		const normalized = changeSearch.trim().toLowerCase();
		return $repoState.changes.filter((change) => {
			if (changeFilter === "staged" && !change.staged) return false;
			if (changeFilter === "unstaged" && !change.unstaged) return false;
			if (!normalized) return true;
			return change.path.toLowerCase().includes(normalized);
		});
	}

	function visibleChanges() {
		return filteredChanges().slice(0, changeLimit);
	}

	function visibleHistory() {
		return historyEntries.slice(0, historyLimit);
	}

	function stagedCount() {
		return $repoState.changes.filter((change) => change.staged).length;
	}

	function unstagedCount() {
		return $repoState.changes.filter((change) => change.unstaged).length;
	}

	function formatDate(timestamp: number) {
		return new Date(timestamp * 1000).toLocaleString();
	}

	function unifiedDiffText(oldContent: string, newContent: string) {
		const oldLines = oldContent.replace(/\r\n/g, "\n").split("\n");
		const newLines = newContent.replace(/\r\n/g, "\n").split("\n");
		const out: string[] = ["--- HEAD", "+++ WORKDIR"];

		let i = 0;
		let j = 0;
		while (i < oldLines.length || j < newLines.length) {
			const oldLine = oldLines[i];
			const newLine = newLines[j];
			if (oldLine === newLine) {
				out.push(` ${oldLine ?? ""}`);
				i += 1;
				j += 1;
			} else {
				if (i < oldLines.length) {
					out.push(`-${oldLine ?? ""}`);
					i += 1;
				}
				if (j < newLines.length) {
					out.push(`+${newLine ?? ""}`);
					j += 1;
				}
			}
		}

		return out.join("\n");
	}

	async function loadHistory() {
		historyLoading = true;
		historyError = null;
		try {
			historyLimit = 30;
			historyEntries = await getCommitHistory();
		} catch (error) {
			historyError = error instanceof Error ? error.message : $dictionary.errorLoadingHistory;
		} finally {
			historyLoading = false;
		}
	}

	async function loadDiff(path: string) {
		diffLoading = true;
		diffError = null;
		try {
			const result = await getFileDiff(path);
			diffText = unifiedDiffText(result.oldContent, result.newContent);
		} catch (error) {
			diffError = error instanceof Error ? error.message : $dictionary.errorLoadingDiff;
			diffText = "";
		} finally {
			diffLoading = false;
		}
	}

	async function selectChange(path: string) {
		selectedChangePath = path;
		await loadDiff(path);
	}

	async function toggleStage(path: string, staged: boolean) {
		if (staged) await unstageFile(path);
		else await stageFile(path);
		await refreshRepoState();
		if (selectedChangePath === path) await loadDiff(path);
	}

	async function stageAllChanges() {
		await stageAll();
		await refreshRepoState();
	}

	async function unstageAllChanges() {
		await unstageAll();
		await refreshRepoState();
	}

	async function commitStaged() {
		commitError = null;
		try {
			await flushAllAutosaves();
			committing = true;
			await commitChanges(commitMessage);
			commitMessage = "";
			await refreshRepoState();
			await loadHistory();
		} catch (error) {
			commitError = error instanceof Error ? error.message : $dictionary.errorCreatingCommit;
		} finally {
			committing = false;
		}
	}

	async function selectHistory(entry: CommitHistoryEntry) {
		selectedHistoryOid = entry.oid;
		historyDiffLoading = true;
		historyDiffError = null;
		try {
			const path = $selectedFilePath;
			if (!path) {
				historyDiffText = $dictionary.selectFileForCommitDiff;
				return;
			}

			const [{ content: commitContent }, { content: currentContent }] = await Promise.all([
				getFileAtCommit(path, entry.oid),
				readVaultFile(path)
			]);

			historyDiffText = unifiedDiffText(commitContent, currentContent);
		} catch (error) {
			historyDiffError = error instanceof Error ? error.message : $dictionary.errorComparingCommit;
		} finally {
			historyDiffLoading = false;
		}
	}

	onMount(() => {
		void loadHistory();
		const unsubscribe = repoState.subscribe((state) => {
			if (selectedChangePath && !state.changes.some((item) => item.path === selectedChangePath)) {
				selectedChangePath = "";
				diffText = "";
			}
		});
		return () => unsubscribe();
	});

	$effect(() => {
		changeLimit = 150;
	});
</script>

<div class="min-h-0 h-full flex flex-col">
	<div class="px-3 py-2.5 border-b border-stone-200 flex items-center justify-between dark:border-zinc-700">
			<div class="text-[11px] uppercase tracking-[0.12em] font-semibold text-stone-500 dark:text-stone-400">{$dictionary.sourceControl}</div>
			<div class="inline-flex rounded-lg border border-stone-200 bg-stone-100/75 p-0.5 text-[11px] dark:border-zinc-600 dark:bg-zinc-800">
				<button type="button" class="px-2.5 py-1 rounded-md transition-colors" class:bg-white={activeTab === "changes"} class:text-stone-900={activeTab === "changes"} class:shadow-sm={activeTab === "changes"} class:text-stone-500={activeTab !== "changes"} class:dark:bg-zinc-900={activeTab === "changes"} class:dark:text-stone-100={activeTab === "changes"} class:dark:text-stone-400={activeTab !== "changes"} onclick={() => (activeTab = "changes")}>{$dictionary.changesTab}</button>
				<button type="button" class="px-2.5 py-1 rounded-md transition-colors" class:bg-white={activeTab === "history"} class:text-stone-900={activeTab === "history"} class:shadow-sm={activeTab === "history"} class:text-stone-500={activeTab !== "history"} class:dark:bg-zinc-900={activeTab === "history"} class:dark:text-stone-100={activeTab === "history"} class:dark:text-stone-400={activeTab !== "history"} onclick={() => (activeTab = "history")}>{$dictionary.historyTab}</button>
			</div>
		</div>

		<div class="min-h-0 flex-1 overflow-auto p-3 space-y-3 bg-stone-50/80 dark:bg-zinc-900">
		{#if activeTab === "changes"}
			{@const filtered = filteredChanges()}
			{@const visible = filtered.slice(0, changeLimit)}
			<div class="space-y-2 rounded-lg border border-stone-200 bg-white p-2.5 dark:border-zinc-700 dark:bg-zinc-900">
				<div class="flex items-center justify-between">
					<div class="text-[12px] font-semibold text-stone-800 dark:text-stone-100">{$dictionary.changes}</div>
					<div class="flex items-center gap-1.5 text-[10px]">
						<button class="rounded-md border border-stone-200 px-2 py-1 hover:bg-stone-100 dark:border-zinc-600 dark:hover:bg-zinc-800" onclick={stageAllChanges}>{$dictionary.stageAll}</button>
						<button class="rounded-md border border-stone-200 px-2 py-1 hover:bg-stone-100 dark:border-zinc-600 dark:hover:bg-zinc-800" onclick={unstageAllChanges}>{$dictionary.unstageAll}</button>
					</div>
				</div>
				<div class="flex items-center gap-1">
					<button type="button" class="px-1.5 py-0.5 rounded border border-stone-200 text-[10px] dark:border-zinc-600" class:bg-stone-100={changeFilter === "all"} class:dark:bg-zinc-800={changeFilter === "all"} onclick={() => (changeFilter = "all")}>{$dictionary.all} ({$repoState.changedCount})</button>
					<button type="button" class="px-1.5 py-0.5 rounded border border-stone-200 text-[10px] dark:border-zinc-600" class:bg-stone-100={changeFilter === "staged"} class:dark:bg-zinc-800={changeFilter === "staged"} onclick={() => (changeFilter = "staged")}>{$dictionary.staged} ({stagedCount()})</button>
					<button type="button" class="px-1.5 py-0.5 rounded border border-stone-200 text-[10px] dark:border-zinc-600" class:bg-stone-100={changeFilter === "unstaged"} class:dark:bg-zinc-800={changeFilter === "unstaged"} onclick={() => (changeFilter = "unstaged")}>{$dictionary.unstaged} ({unstagedCount()})</button>
				</div>
				<input type="text" bind:value={changeSearch} placeholder={$dictionary.filterChanges} class="h-8 w-full rounded-md border border-stone-200 bg-white px-2 text-[11px] outline-none focus:border-stone-400 dark:border-zinc-600 dark:bg-zinc-900" />

				{#if $repoLoading}
					<div class="text-[11px] text-stone-500">{$dictionary.loading}</div>
				{:else if $repoError}
					<div class="text-[11px] text-red-600">{$repoError}</div>
				{:else if filtered.length === 0}
					<div class="text-[11px] text-stone-500">{changeSearch.trim() ? $dictionary.noChangesMatch : $dictionary.workingTreeClean}</div>
				{:else}
					<div class="text-[10px] text-stone-500 dark:text-stone-400">{$dictionary.showing} {visible.length} {$dictionary.of} {filtered.length}</div>
					<div class="rounded-md border border-stone-200 bg-white max-h-64 overflow-auto dark:border-zinc-700 dark:bg-zinc-900">
						{#each visible as change}
							<div
								class="px-2 py-1.5 border-b border-stone-100 last:border-b-0 hover:bg-stone-50 cursor-pointer dark:border-zinc-800 dark:hover:bg-zinc-800"
								class:bg-stone-100={selectedChangePath === change.path}
								class:dark:bg-zinc-800={selectedChangePath === change.path}
								onclick={() => selectChange(change.path)}
								onkeydown={(event) => {
									if (event.key === "Enter" || event.key === " ") {
										event.preventDefault();
										void selectChange(change.path);
									}
								}}
								role="button"
								tabindex="0"
							>
								<div class="flex items-center justify-between gap-2">
									<span class="truncate text-[12px] text-stone-700 dark:text-stone-200">{change.path}</span>
									<button class="text-[10px]" onclick={(event) => { event.stopPropagation(); toggleStage(change.path, change.staged); }}>{change.staged ? $dictionary.unstage : $dictionary.stage}</button>
								</div>
								<div class="text-[10px] text-stone-500 dark:text-stone-400">{changeLabel(change)}</div>
							</div>
						{/each}
					</div>
					{#if visible.length < filtered.length}
						<button type="button" class="w-full h-8 rounded border border-stone-200 bg-white hover:bg-stone-100 text-[11px] dark:border-zinc-600 dark:bg-zinc-900 dark:hover:bg-zinc-800" onclick={() => (changeLimit += 150)}>{$dictionary.loadMore}</button>
					{/if}
				{/if}
			</div>

			<div class="space-y-1.5 rounded-lg border border-stone-200 bg-white p-2.5 dark:border-zinc-700 dark:bg-zinc-900">
				<div class="text-[12px] font-semibold text-stone-800 dark:text-stone-100">{$dictionary.diffPreview}</div>
				<div class="rounded-md border border-stone-200 bg-white p-2 dark:border-zinc-700 dark:bg-zinc-900">
					{#if diffLoading}
						<div class="text-[10px] text-stone-500">{$dictionary.loading}</div>
					{:else if diffError}
						<div class="text-[10px] text-red-600">{diffError}</div>
					{:else if diffText}
						<pre class="text-[10px] leading-4 overflow-auto max-h-36 text-stone-700 dark:text-stone-300">{diffText}</pre>
					{:else}
						<div class="text-[10px] text-stone-500">{$dictionary.selectFileForDiff}</div>
					{/if}
				</div>
			</div>

			<div class="space-y-1.5 rounded-lg border border-stone-200 bg-white p-2.5 dark:border-zinc-700 dark:bg-zinc-900">
				<div class="text-[12px] font-semibold text-stone-800 dark:text-stone-100">{$dictionary.commit}</div>
				<input type="text" bind:value={commitMessage} placeholder={$dictionary.commitMessagePlaceholder} class="w-full h-8 rounded-md border border-stone-200 bg-white px-2 text-[12px] outline-none focus:border-stone-400 dark:border-zinc-600 dark:bg-zinc-900" />
				<button type="button" class="h-8 w-full rounded-md bg-stone-900 text-white text-[12px] font-medium disabled:opacity-50" disabled={committing || $repoState.stagedCount === 0 || !commitMessage.trim()} onclick={commitStaged}>
					{committing ? $dictionary.committing : `${$dictionary.commitAction} (${$repoState.stagedCount})`}
				</button>
				{#if commitError}
					<div class="text-[10px] text-red-600">{commitError}</div>
				{/if}
			</div>
		{:else}
			{#if historyLoading}
				<div class="text-[11px] text-stone-500">{$dictionary.loading}</div>
			{:else if historyError}
				<div class="text-[11px] text-red-600">{historyError}</div>
			{:else if historyEntries.length === 0}
				<div class="text-[11px] text-stone-500">{$dictionary.historyEmpty}</div>
			{:else}
				<div class="text-[10px] text-stone-500 dark:text-stone-400">{$dictionary.showing} {visibleHistory().length} {$dictionary.of} {historyEntries.length}</div>
				<div class="rounded-md border border-stone-200 bg-white max-h-72 overflow-auto dark:border-zinc-700 dark:bg-zinc-900">
					{#each visibleHistory() as entry}
						<button type="button" class="w-full text-left px-2 py-1.5 border-b border-stone-100 last:border-b-0 hover:bg-stone-50 dark:border-zinc-800 dark:hover:bg-zinc-800" class:bg-stone-100={selectedHistoryOid === entry.oid} class:dark:bg-zinc-800={selectedHistoryOid === entry.oid} onclick={() => selectHistory(entry)}>
							<div class="text-[11px] text-stone-800 truncate dark:text-stone-100">{entry.message}</div>
							<div class="text-[10px] text-stone-500 dark:text-stone-400">{entry.shortOid} - {formatDate(entry.timestamp)}</div>
						</button>
					{/each}
				</div>
				{#if visibleHistory().length < historyEntries.length}
					<button type="button" class="w-full h-8 rounded border border-stone-200 bg-white hover:bg-stone-100 text-[11px] dark:border-zinc-600 dark:bg-zinc-900 dark:hover:bg-zinc-800" onclick={() => (historyLimit += 30)}>{$dictionary.loadMore}</button>
				{/if}

				{#if selectedHistoryOid}
					<div class="rounded-md border border-stone-200 bg-white p-2 dark:border-zinc-700 dark:bg-zinc-900">
						{#if historyDiffLoading}
							<div class="text-[10px] text-stone-500">{$dictionary.compareInProgress}</div>
						{:else if historyDiffError}
							<div class="text-[10px] text-red-600">{historyDiffError}</div>
						{:else}
							<pre class="text-[10px] leading-4 max-h-36 overflow-auto text-stone-700 dark:text-stone-300">{historyDiffText || $dictionary.selectFileForCommitDiff}</pre>
						{/if}
					</div>
				{/if}
			{/if}
		{/if}
	</div>
</div>
