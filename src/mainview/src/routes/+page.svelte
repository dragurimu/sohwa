<script lang="ts">
	import { onMount } from "svelte";
	import { get } from "svelte/store";
	import { ContextMenu } from "bits-ui";
	import { X } from "@lucide/svelte";
	import { dictionary } from "$lib/translations";

	import {
		closeTab,
		cursorState,
		documents,
		flushAllAutosaves,
		openFile,
		openTabs,
		reorderTabBefore,
		selectedFilePath,
		setCursorState,
		updateDocumentContent
	} from "$lib/stores/workspace";

	type PaneId = "p1" | "p2" | "p3" | "p4";
	type PaneMap = Record<PaneId, string | null>;
	const PANE_IDS: PaneId[] = ["p1", "p2", "p3", "p4"];

	const PANE_LAYOUT_KEY = "sohwa.editor.panes.v1";

	let draggingTabPath = $state("");
	let saveMessage = $state("");
	let activePane = $state<PaneId>("p1");
	let paneFiles = $state<PaneMap>({ p1: null, p2: null, p3: null, p4: null });
	let colSplit = $state(50);
	let rowSplit = $state(50);

	let gridRef = $state<HTMLDivElement | null>(null);
	let resizingMode = $state<"row" | "col" | null>(null);

	const editorRefs: Partial<Record<PaneId, HTMLTextAreaElement>> = {};

	function tabLabel(path: string) {
		return path.split("/").at(-1) ?? path;
	}

	function paneDocPath(pane: PaneId) {
		return paneFiles[pane];
	}

	function clearPathFromPaneMap(map: PaneMap, path: string) {
		for (const key of PANE_IDS) {
			if (map[key] === path) map[key] = null;
		}
	}

	function paneDoc(pane: PaneId) {
		const path = paneDocPath(pane);
		if (!path) return null;
		return $documents[path] ?? null;
	}

	function isDirty(path: string) {
		const doc = $documents[path];
		if (!doc) return false;
		return !doc.loading && doc.content !== doc.snapshot;
	}

	async function openInPane(path: string, pane: PaneId) {
		const existingPane = getPaneFromPath(path);
		if (existingPane) {
			activePane = existingPane;
			selectedFilePath.set(path);
			return;
		}

		await openFile(path);
		activePane = pane;
		const next = { ...paneFiles };
		clearPathFromPaneMap(next, path);
		next[pane] = path;
		paneFiles = next;
		selectedFilePath.set(path);
	}

	function getPaneFromPath(path: string) {
		const entry = Object.entries(paneFiles).find(([, value]) => value === path);
		return (entry?.[0] as PaneId | undefined) ?? null;
	}

	function removePathFromPanes(path: string) {
		const next = { ...paneFiles };
		clearPathFromPaneMap(next, path);
		paneFiles = next;
	}

	function rebalancePanesWithOpenTabs(tabs: string[]) {
		const available = new Set(tabs);
		const next = { ...paneFiles };

		for (const key of PANE_IDS) {
			if (next[key] && !available.has(next[key]!)) {
				next[key] = null;
			}
		}

		const seen = new Set<string>();
		for (const key of PANE_IDS) {
			const value = next[key];
			if (!value) continue;
			if (seen.has(value)) {
				next[key] = null;
				continue;
			}
			seen.add(value);
		}

		if (tabs.length <= 1) {
			next.p2 = null;
			next.p3 = null;
			next.p4 = null;
			activePane = "p1";
		}

		if (!next.p1) {
			next.p1 = tabs[0] ?? null;
		}

		const selected = get(selectedFilePath);
		if (selected && tabs.includes(selected)) {
			const owner = (Object.entries(next).find(([, value]) => value === selected)?.[0] as PaneId | undefined) ?? null;
			if (owner) {
				activePane = owner;
			} else if (next[activePane] !== selected) {
				next[activePane] = selected;
			}
		}

		paneFiles = next;

		if (!tabs.length) {
			selectedFilePath.set("");
			return;
		}

		if (!selected || !tabs.includes(selected)) {
			const activePath = next[activePane] ?? tabs[0] ?? "";
			selectedFilePath.set(activePath);
		}
	}

	type LayoutKind = "single" | "columns" | "rows" | "grid";

	function layoutKind(): LayoutKind {
		const hasP2 = Boolean(paneFiles.p2);
		const hasP3 = Boolean(paneFiles.p3);
		const hasP4 = Boolean(paneFiles.p4);

		if (!hasP2 && !hasP3 && !hasP4) return "single";
		if (hasP2 && !hasP3 && !hasP4) return "columns";
		if (!hasP2 && hasP3 && !hasP4) return "rows";
		return "grid";
	}

	function effectiveLayoutKind(): LayoutKind {
		if (draggingTabPath && layoutKind() === "single") return "columns";
		return layoutKind();
	}

	function paneVisibleInLayout(pane: PaneId) {
		const mode = effectiveLayoutKind();

		if (mode === "single") return pane === "p1";
		if (mode === "columns") return pane === "p1" || pane === "p2";
		if (mode === "rows") return pane === "p1" || pane === "p3";
		return true;
	}

	function panePositionStyle(pane: PaneId) {
		const mode = effectiveLayoutKind();

		if (mode === "columns") {
			if (pane === "p1") return "grid-column:1; grid-row:1;";
			if (pane === "p2") return "grid-column:3; grid-row:1;";
		}

		if (mode === "rows") {
			if (pane === "p1") return "grid-column:1; grid-row:1;";
			if (pane === "p3") return "grid-column:1; grid-row:3;";
		}

		if (mode === "single") {
			return "grid-column:1; grid-row:1;";
		}

		const map: Record<PaneId, string> = {
			p1: "grid-column:1; grid-row:1;",
			p2: "grid-column:3; grid-row:1;",
			p3: "grid-column:1; grid-row:3;",
			p4: "grid-column:3; grid-row:3;"
		};

		return map[pane];
	}

	function paneGridClass(pane: PaneId) {
		const mode = effectiveLayoutKind();
		if (mode === "single") return "min-h-0";
		if (mode === "columns") return `min-h-0 ${pane === "p1" ? "border-r" : ""}`;
		if (mode === "rows") return `min-h-0 ${pane === "p1" ? "border-b" : ""}`;
		return `min-h-0 ${pane === "p1" || pane === "p3" ? "border-r" : ""} ${pane === "p1" || pane === "p2" ? "border-b" : ""}`;
	}

	function gridTemplateStyle() {
		const mode = effectiveLayoutKind();
		if (mode === "single") return "grid-template-columns:100%; grid-template-rows:100%;";
		if (mode === "columns") return `grid-template-columns:${colSplit}% 6px calc(${100 - colSplit}% - 6px); grid-template-rows:100%;`;
		if (mode === "rows") return `grid-template-columns:100%; grid-template-rows:${rowSplit}% 6px calc(${100 - rowSplit}% - 6px);`;
		return `grid-template-columns:${colSplit}% 6px calc(${100 - colSplit}% - 6px); grid-template-rows:${rowSplit}% 6px calc(${100 - rowSplit}% - 6px);`;
	}

	function showColumnResizer() {
		const mode = effectiveLayoutKind();
		return mode === "columns" || mode === "grid";
	}

	function showRowResizer() {
		const mode = effectiveLayoutKind();
		return mode === "rows" || mode === "grid";
	}

	function dragTabStart(path: string, event: DragEvent) {
		draggingTabPath = path;
		event.dataTransfer?.setData("text/plain", path);
		event.dataTransfer?.setDragImage(new Image(), 0, 0);
	}

	function dragTabEnd() {
		draggingTabPath = "";
	}

	function dropTabBefore(targetPath: string, event: DragEvent) {
		event.preventDefault();
		const sourcePath = event.dataTransfer?.getData("text/plain") || draggingTabPath;
		draggingTabPath = "";
		reorderTabBefore(sourcePath, targetPath);
	}

	async function dropTabToPane(pane: PaneId, event: DragEvent) {
		event.preventDefault();
		const path = event.dataTransfer?.getData("text/plain") || draggingTabPath;
		draggingTabPath = "";
		if (!path) return;
		await openFile(path);

		const next = { ...paneFiles };
		const current = next[pane];

		clearPathFromPaneMap(next, path);

		if (pane === "p1" && layoutKind() === "single" && current && current !== path) {
			next.p1 = current;
			next.p2 = path;
			activePane = "p2";
		} else {
			next[pane] = path;
		}

		paneFiles = next;
		activePane = (Object.keys(next).find((key) => next[key as PaneId] === path) as PaneId) ?? pane;
		selectedFilePath.set(path);
	}

	async function saveNow() {
		await flushAllAutosaves();
		saveMessage = $dictionary.saved;
		setTimeout(() => {
			saveMessage = "";
		}, 1200);
	}

	function updateCursorFromTextarea(path: string, element: HTMLTextAreaElement) {
		const offset = element.selectionStart ?? 0;
		const before = element.value.slice(0, offset);
		const line = before.split("\n").length;
		const lastNewline = before.lastIndexOf("\n");
		const column = offset - lastNewline;
		setCursorState(path, line, column, offset);
	}

	function applySnippetToPane(pane: PaneId, prefix: string, suffix = "", placeholder = "") {
		const path = paneDocPath(pane);
		const editor = editorRefs[pane];
		if (!path || !editor) return;

		const start = editor.selectionStart ?? 0;
		const end = editor.selectionEnd ?? start;
		const selected = editor.value.slice(start, end) || placeholder;
		const nextValue = `${editor.value.slice(0, start)}${prefix}${selected}${suffix}${editor.value.slice(end)}`;

		updateDocumentContent(path, nextValue);
		editor.value = nextValue;
		const caret = start + prefix.length + selected.length + suffix.length;
		editor.selectionStart = caret;
		editor.selectionEnd = caret;
		updateCursorFromTextarea(path, editor);
		editor.focus();
	}

	function insertBlockInPane(pane: PaneId, text: string) {
		const path = paneDocPath(pane);
		const editor = editorRefs[pane];
		if (!path || !editor) return;

		const start = editor.selectionStart ?? 0;
		const nextValue = `${editor.value.slice(0, start)}${text}${editor.value.slice(start)}`;
		updateDocumentContent(path, nextValue);
		editor.value = nextValue;
		const caret = start + text.length;
		editor.selectionStart = caret;
		editor.selectionEnd = caret;
		updateCursorFromTextarea(path, editor);
		editor.focus();
	}

	function handleEditorKeydown(path: string, event: KeyboardEvent) {
		const editor = event.currentTarget as HTMLTextAreaElement;
		const isMod = event.ctrlKey || event.metaKey;

		if (isMod && !event.shiftKey && event.key.toLowerCase() === "b") {
			event.preventDefault();
			const pane = getPaneFromPath(path) ?? activePane;
			applySnippetToPane(pane, "**", "**", "texto");
			return;
		}

		if (isMod && !event.shiftKey && event.key.toLowerCase() === "i") {
			event.preventDefault();
			const pane = getPaneFromPath(path) ?? activePane;
			applySnippetToPane(pane, "*", "*", "texto");
			return;
		}

		if (isMod && event.shiftKey && event.key.toLowerCase() === "k") {
			event.preventDefault();
			const pane = getPaneFromPath(path) ?? activePane;
			applySnippetToPane(pane, "```\n", "\n```", "code");
			return;
		}

		if (isMod && !event.shiftKey && event.key.toLowerCase() === "m") {
			event.preventDefault();
			const pane = getPaneFromPath(path) ?? activePane;
			applySnippetToPane(pane, "`", "`", "code");
			return;
		}

		if (event.key !== "Enter" || event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) return;

		const start = editor.selectionStart ?? 0;
		const end = editor.selectionEnd ?? start;
		if (start !== end) return;

		const value = editor.value;
		const lineStart = value.lastIndexOf("\n", start - 1) + 1;
		const lineEnd = value.indexOf("\n", start) === -1 ? value.length : value.indexOf("\n", start);
		if (start !== lineEnd) return;

		const lineText = value.slice(lineStart, lineEnd);
		const taskMatch = lineText.match(/^(\s*[-*+]\s+)\[(?: |x|X)\]\s+(.+)$/);
		const unorderedMatch = lineText.match(/^(\s*[-*+]\s+)(.+)$/);
		const orderedMatch = lineText.match(/^(\s*)(\d+)\.\s+(.+)$/);

		let continuation = "";
		if (taskMatch) continuation = `${taskMatch[1]}[ ] `;
		else if (unorderedMatch) continuation = unorderedMatch[1];
		else if (orderedMatch) continuation = `${orderedMatch[1]}${Number.parseInt(orderedMatch[2], 10) + 1}. `;
		else return;

		event.preventDefault();
		const nextValue = `${value.slice(0, start)}\n${continuation}${value.slice(start)}`;
		updateDocumentContent(path, nextValue);
		editor.value = nextValue;
		const caret = start + 1 + continuation.length;
		editor.selectionStart = caret;
		editor.selectionEnd = caret;
		updateCursorFromTextarea(path, editor);
	}

	function startResize(mode: "row" | "col", event: MouseEvent) {
		event.preventDefault();
		resizingMode = mode;
	}

	function updateResize(event: MouseEvent) {
		if (!resizingMode || !gridRef) return;
		const rect = gridRef.getBoundingClientRect();

		if (resizingMode === "col") {
			const percent = ((event.clientX - rect.left) / rect.width) * 100;
			colSplit = Math.min(80, Math.max(20, percent));
			return;
		}

		const percent = ((event.clientY - rect.top) / rect.height) * 100;
		rowSplit = Math.min(80, Math.max(20, percent));
	}

	function endResize() {
		resizingMode = null;
	}

	function loadPaneLayout() {
		if (typeof window === "undefined") return;
		try {
			const raw = window.localStorage.getItem(PANE_LAYOUT_KEY);
			if (!raw) return;
			const parsed = JSON.parse(raw) as {
				paneFiles?: PaneMap;
				activePane?: PaneId;
				colSplit?: number;
				rowSplit?: number;
			};

			if (parsed.paneFiles) paneFiles = parsed.paneFiles;
			if (parsed.activePane) activePane = parsed.activePane;
			if (typeof parsed.colSplit === "number") colSplit = parsed.colSplit;
			if (typeof parsed.rowSplit === "number") rowSplit = parsed.rowSplit;
		} catch {
			// ignore malformed persisted layout
		}
	}

	onMount(() => {
		loadPaneLayout();
		rebalancePanesWithOpenTabs(get(openTabs));

		const onKeyDown = (event: KeyboardEvent) => {
			if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
				event.preventDefault();
				void saveNow();
			}
		};

		const onMouseMove = (event: MouseEvent) => updateResize(event);
		window.addEventListener("keydown", onKeyDown);
		window.addEventListener("mousemove", onMouseMove);
		window.addEventListener("mouseup", endResize);

		const unsubscribeTabs = openTabs.subscribe((tabs: string[]) => {
			rebalancePanesWithOpenTabs(tabs);
		});

		const unsubscribeSelected = selectedFilePath.subscribe((path) => {
			if (!path) return;
			const owner = getPaneFromPath(path);
			if (owner) {
				activePane = owner;
				return;
			}

			const tabs = get(openTabs) as string[];
			if (!tabs.includes(path)) return;

			const next = { ...paneFiles };
			clearPathFromPaneMap(next, path);
			next[activePane] = path;
			paneFiles = next;
		});

		return () => {
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("mousemove", onMouseMove);
			window.removeEventListener("mouseup", endResize);
			unsubscribeTabs();
			unsubscribeSelected();
		};
	});

	$effect(() => {
		if (typeof window === "undefined") return;
		window.localStorage.setItem(
			PANE_LAYOUT_KEY,
			JSON.stringify({ paneFiles, activePane, colSplit, rowSplit })
		);
	});

	function editorAction(node: HTMLTextAreaElement, pane: PaneId) {
		editorRefs[pane] = node;
		return {
			destroy() {
				if (editorRefs[pane] === node) {
					delete editorRefs[pane];
				}
			}
		};
	}
</script>

<section class="h-full min-h-0 flex flex-col">
	<div class="h-9 border-b border-stone-200 bg-stone-100/70 flex items-center px-2 gap-1 overflow-x-auto dark:border-zinc-800 dark:bg-zinc-900">
		{#each $openTabs as tab}
			<button
				type="button"
				draggable="true"
				ondragstart={(event) => dragTabStart(tab, event)}
				ondragend={dragTabEnd}
				ondragover={(event) => event.preventDefault()}
				ondrop={(event) => dropTabBefore(tab, event)}
				onclick={() => openInPane(tab, activePane)}
				class="group h-8 px-3 rounded-t-md border border-b-0 text-[12px] flex items-center gap-2"
				class:bg-[#fcfbf8]={$selectedFilePath === tab}
				class:dark:bg-zinc-950={$selectedFilePath === tab}
				class:border-stone-200={$selectedFilePath === tab}
				class:dark:border-zinc-700={$selectedFilePath === tab}
				class:text-stone-800={$selectedFilePath === tab}
				class:dark:text-stone-100={$selectedFilePath === tab}
				class:text-stone-500={$selectedFilePath !== tab}
				class:dark:text-stone-400={$selectedFilePath !== tab}
			>
				<span>{tabLabel(tab)}</span>
				{#if isDirty(tab)}
					<span class="text-[10px] text-amber-600" title={$dictionary.unsaved}>●</span>
				{/if}
				<span
					role="button"
					tabindex="0"
					class="opacity-70 hover:opacity-100"
					onclick={(event) => {
						event.stopPropagation();
						removePathFromPanes(tab);
						closeTab(tab);
					}}
					onkeydown={(event) => {
						if (event.key === "Enter") {
							event.preventDefault();
							removePathFromPanes(tab);
							closeTab(tab);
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

	<div bind:this={gridRef} class="flex-1 min-h-0 relative overflow-hidden">
		<div class="absolute inset-0 grid" style={gridTemplateStyle()}>
			{#each PANE_IDS as pane}
				{#if paneVisibleInLayout(pane)}
					<div
						class={paneGridClass(pane)}
						role="presentation"
						style={panePositionStyle(pane)}
						ondragover={(event) => event.preventDefault()}
						ondrop={(event) => dropTabToPane(pane, event)}
					>
					<ContextMenu.Root>
						<ContextMenu.Trigger class="h-full w-full">
							{#if paneDoc(pane)?.loading}
								<div class="h-full w-full flex items-center justify-center text-xs text-stone-500 bg-[#fcfbf8] dark:bg-zinc-950 dark:text-stone-400">{$dictionary.loadingFile}</div>
							{:else if !paneDocPath(pane)}
								<div class="h-full w-full flex items-center justify-center text-xs text-stone-500 bg-[#fcfbf8] dark:bg-zinc-950 dark:text-stone-400">{$dictionary.dropTabHere}</div>
							{:else}
								<textarea
									use:editorAction={pane}
									value={paneDoc(pane)?.content ?? ""}
									oninput={(event) => {
										const path = paneDocPath(pane)!;
										const target = event.currentTarget as HTMLTextAreaElement;
										updateDocumentContent(path, target.value);
										updateCursorFromTextarea(path, target);
									}}
									onkeydown={(event) => handleEditorKeydown(paneDocPath(pane)!, event)}
									onclick={(event) => {
										const path = paneDocPath(pane)!;
										activePane = pane;
										selectedFilePath.set(path);
										updateCursorFromTextarea(path, event.currentTarget as HTMLTextAreaElement);
									}}
									onkeyup={(event) => {
										const path = paneDocPath(pane)!;
										updateCursorFromTextarea(path, event.currentTarget as HTMLTextAreaElement);
									}}
									onfocus={(event) => {
										const path = paneDocPath(pane)!;
										activePane = pane;
										selectedFilePath.set(path);
										updateCursorFromTextarea(path, event.currentTarget as HTMLTextAreaElement);
									}}
									spellcheck="false"
									style="font-size:var(--sohwa-editor-font-size,14px); line-height:var(--sohwa-editor-line-height,1.75); tab-size:var(--sohwa-editor-tab-size,2); white-space:var(--sohwa-editor-white-space,pre-wrap); overflow-wrap:var(--sohwa-editor-overflow-wrap,break-word);"
									class="h-full w-full resize-none bg-[#fcfbf8] px-5 py-4 font-mono text-stone-800 outline-none dark:bg-zinc-950 dark:text-stone-200"
								></textarea>
							{/if}
						</ContextMenu.Trigger>

						<ContextMenu.Portal>
						<ContextMenu.Content sideOffset={6} class="min-w-[210px] rounded-md border border-stone-200 bg-white p-1 shadow-xl text-[12px] dark:border-zinc-700 dark:bg-zinc-900 dark:text-stone-200">
							<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => insertBlockInPane(pane, "# Titulo\n\n")}># {$dictionary.headline}</ContextMenu.Item>
							<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => insertBlockInPane(pane, "## Descripcion\n\n")}>## {$dictionary.description}</ContextMenu.Item>
							<ContextMenu.Separator class="my-1 h-px bg-stone-200" />
							<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => applySnippetToPane(pane, "**", "**", "texto")}>{$dictionary.bold}</ContextMenu.Item>
							<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => applySnippetToPane(pane, "*", "*", "texto")}>{$dictionary.italic}</ContextMenu.Item>
							<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => applySnippetToPane(pane, "`", "`", "code")}>{$dictionary.inlineCode}</ContextMenu.Item>
							<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => applySnippetToPane(pane, "[", "](https://)", "texto")}>{$dictionary.link}</ContextMenu.Item>
							<ContextMenu.Separator class="my-1 h-px bg-stone-200" />
							<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => insertBlockInPane(pane, "- ")}>{$dictionary.bulletList}</ContextMenu.Item>
							<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => insertBlockInPane(pane, "- [ ] ")}>{$dictionary.taskList}</ContextMenu.Item>
							<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => insertBlockInPane(pane, "> ")}>{$dictionary.blockquote}</ContextMenu.Item>
							<ContextMenu.Sub>
								<ContextMenu.SubTrigger class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800">{$dictionary.codeBlock}</ContextMenu.SubTrigger>
								<ContextMenu.Portal>
									<ContextMenu.SubContent class="min-w-[170px] rounded-md border border-stone-200 bg-white p-1 shadow-xl text-[12px] dark:border-zinc-700 dark:bg-zinc-900 dark:text-stone-200">
										<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => insertBlockInPane(pane, "```ts\n\n```\n")}>TypeScript (```ts)</ContextMenu.Item>
										<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => insertBlockInPane(pane, "```js\n\n```\n")}>JavaScript (```js)</ContextMenu.Item>
										<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => insertBlockInPane(pane, "```bash\n\n```\n")}>Bash (```bash)</ContextMenu.Item>
										<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => insertBlockInPane(pane, "```json\n\n```\n")}>JSON (```json)</ContextMenu.Item>
										<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => insertBlockInPane(pane, "```\n\n```\n")}>{$dictionary.plainText}</ContextMenu.Item>
									</ContextMenu.SubContent>
								</ContextMenu.Portal>
							</ContextMenu.Sub>
							<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => insertBlockInPane(pane, "| Col 1 | Col 2 |\n| --- | --- |\n| A | B |\n")}>{$dictionary.table}</ContextMenu.Item>
							<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => insertBlockInPane(pane, "---\n")}>{$dictionary.horizontalRule}</ContextMenu.Item>
							</ContextMenu.Content>
						</ContextMenu.Portal>
					</ContextMenu.Root>
					</div>
				{/if}
			{/each}

			{#if showColumnResizer()}
				<button type="button" aria-label="Resize columns" class="bg-transparent cursor-col-resize" style="grid-column:2; grid-row:1 / 4;" onmousedown={(event) => startResize("col", event)}></button>
			{/if}
			{#if showRowResizer()}
				<button type="button" aria-label="Resize rows" class="bg-transparent cursor-row-resize" style="grid-column:1 / 4; grid-row:2;" onmousedown={(event) => startResize("row", event)}></button>
			{/if}
		</div>
	</div>
</section>
