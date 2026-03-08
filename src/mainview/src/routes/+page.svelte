<script lang="ts">
import { onMount } from "svelte";
import { get } from "svelte/store";
import { EditorPane, TabsBar } from "$lib/components";
import type { CodeBlockLang } from "$lib/editor";
import {
	applyWrappedSnippet,
	gridTemplateStyle as buildGridTemplateStyle,
	paneGridClass as buildPaneGridClass,
	panePositionStyle as buildPanePositionStyle,
	showColumnResizer as canShowColumnResizer,
	showRowResizer as canShowRowResizer,
	clampSplit,
	clearPathFromPaneMap,
	dropPathToPane,
	effectivePaneLayoutKind,
	findPaneForPath,
	getCodeBlockSnippet,
	getCursorInfo,
	insertTextAt,
	paneVisibleInLayout as isPaneVisibleInLayout,
	PANE_IDS,
	type PaneId,
	type PaneMap,
	placePathInActivePane,
	rebalancePaneLayout,
} from "$lib/editor";
import { readStorageJson, writeStorageJson } from "$lib/storage";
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
	updateDocumentContent,
} from "$lib/stores/workspace";
import { dictionary } from "$lib/translations";

const PANE_LAYOUT_KEY = "sohwa.editor.panes.v1";

let draggingTabPath = $state("");
let saveMessage = $state("");
let activePane = $state<PaneId>("p1");
let paneFiles = $state<PaneMap>({ p1: null, p2: null, p3: null, p4: null });
let colSplit = $state(50);
let rowSplit = $state(50);

let gridRef = $state<HTMLDivElement | null>(null);
let resizingMode = $state<"row" | "col" | null>(null);
let saveMessageTimer: ReturnType<typeof setTimeout> | null = null;

const editorRefs: Partial<Record<PaneId, HTMLTextAreaElement>> = {};

function tabLabel(path: string) {
	return path.split("/").at(-1) ?? path;
}

function paneDocPath(pane: PaneId) {
	return paneFiles[pane];
}

function currentLayoutMode() {
	return effectivePaneLayoutKind(paneFiles, Boolean(draggingTabPath));
}

function paneVisibleInLayout(pane: PaneId) {
	return isPaneVisibleInLayout(currentLayoutMode(), pane);
}

function panePositionStyle(pane: PaneId) {
	return buildPanePositionStyle(currentLayoutMode(), pane);
}

function paneGridClass(pane: PaneId) {
	return buildPaneGridClass(currentLayoutMode(), pane);
}

function gridTemplateStyle() {
	return buildGridTemplateStyle(currentLayoutMode(), colSplit, rowSplit);
}

function showColumnResizer() {
	return canShowColumnResizer(currentLayoutMode());
}

function showRowResizer() {
	return canShowRowResizer(currentLayoutMode());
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
	const next = clearPathFromPaneMap(paneFiles, path);
	next[pane] = path;
	paneFiles = next;
	selectedFilePath.set(path);
}

function getPaneFromPath(path: string) {
	return findPaneForPath(paneFiles, path);
}

function removePathFromPanes(path: string) {
	paneFiles = clearPathFromPaneMap(paneFiles, path);
}

function rebalancePanesWithOpenTabs(tabs: string[]) {
	const next = rebalancePaneLayout({
		paneFiles,
		tabs,
		selectedPath: get(selectedFilePath),
		activePane,
	});
	paneFiles = next.paneFiles;
	activePane = next.activePane;
	selectedFilePath.set(next.selectedPath);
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
	const sourcePath =
		event.dataTransfer?.getData("text/plain") || draggingTabPath;
	draggingTabPath = "";
	reorderTabBefore(sourcePath, targetPath);
}

async function dropTabToPane(pane: PaneId, event: DragEvent) {
	event.preventDefault();
	const path = event.dataTransfer?.getData("text/plain") || draggingTabPath;
	draggingTabPath = "";
	if (!path) return;
	await openFile(path);
	const next = dropPathToPane(
		paneFiles,
		pane,
		path,
		effectivePaneLayoutKind(paneFiles, false),
	);
	paneFiles = next.paneFiles;
	activePane = next.activePane;
	selectedFilePath.set(path);
}

async function saveNow() {
	await flushAllAutosaves();
	saveMessage = $dictionary.saved;
	if (saveMessageTimer) clearTimeout(saveMessageTimer);
	saveMessageTimer = setTimeout(() => {
		saveMessage = "";
		saveMessageTimer = null;
	}, 1200);
}

function updateCursorFromTextarea(path: string, element: HTMLTextAreaElement) {
	const cursor = getCursorInfo(element.value, element.selectionStart ?? 0);
	setCursorState(path, cursor.line, cursor.column, cursor.offset);
}

function applySnippetToPane(
	pane: PaneId,
	prefix: string,
	suffix = "",
	placeholder = "",
) {
	const path = paneDocPath(pane);
	const editor = editorRefs[pane];
	if (!path || !editor) return;

	const start = editor.selectionStart ?? 0;
	const end = editor.selectionEnd ?? start;
	const next = applyWrappedSnippet({
		content: editor.value,
		selectionStart: start,
		selectionEnd: end,
		prefix,
		suffix,
		placeholder,
	});

	updateDocumentContent(path, next.content);
	editor.value = next.content;
	editor.selectionStart = next.caret;
	editor.selectionEnd = next.caret;
	updateCursorFromTextarea(path, editor);
	editor.focus();
}

function insertBlockInPane(pane: PaneId, text: string) {
	const path = paneDocPath(pane);
	const editor = editorRefs[pane];
	if (!path || !editor) return;

	const start = editor.selectionStart ?? 0;
	const next = insertTextAt({ content: editor.value, index: start, text });
	updateDocumentContent(path, next.content);
	editor.value = next.content;
	editor.selectionStart = next.caret;
	editor.selectionEnd = next.caret;
	updateCursorFromTextarea(path, editor);
	editor.focus();
}

function insertCodeBlockInPane(pane: PaneId, lang: CodeBlockLang) {
	insertBlockInPane(pane, getCodeBlockSnippet(lang));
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

	if (
		event.key !== "Enter" ||
		event.shiftKey ||
		event.altKey ||
		event.metaKey ||
		event.ctrlKey
	)
		return;

	const start = editor.selectionStart ?? 0;
	const end = editor.selectionEnd ?? start;
	if (start !== end) return;

	const value = editor.value;
	const lineStart = value.lastIndexOf("\n", start - 1) + 1;
	const lineEnd =
		value.indexOf("\n", start) === -1
			? value.length
			: value.indexOf("\n", start);
	if (start !== lineEnd) return;

	const lineText = value.slice(lineStart, lineEnd);
	const taskMatch = lineText.match(/^(\s*[-*+]\s+)\[(?: |x|X)\]\s+(.+)$/);
	const unorderedMatch = lineText.match(/^(\s*[-*+]\s+)(.+)$/);
	const orderedMatch = lineText.match(/^(\s*)(\d+)\.\s+(.+)$/);

	let continuation = "";
	if (taskMatch) continuation = `${taskMatch[1]}[ ] `;
	else if (unorderedMatch) continuation = unorderedMatch[1];
	else if (orderedMatch)
		continuation = `${orderedMatch[1]}${Number.parseInt(orderedMatch[2], 10) + 1}. `;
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
		const next = clampSplit(percent);
		if (Math.abs(next - colSplit) >= 0.2) colSplit = next;
		return;
	}

	const percent = ((event.clientY - rect.top) / rect.height) * 100;
	const next = clampSplit(percent);
	if (Math.abs(next - rowSplit) >= 0.2) rowSplit = next;
}

function endResize() {
	resizingMode = null;
}

function loadPaneLayout() {
	const parsed = readStorageJson<{
		paneFiles?: PaneMap;
		activePane?: PaneId;
		colSplit?: number;
		rowSplit?: number;
	}>(PANE_LAYOUT_KEY);
	if (!parsed) return;

	if (parsed.paneFiles) paneFiles = parsed.paneFiles;
	if (parsed.activePane) activePane = parsed.activePane;
	if (typeof parsed.colSplit === "number") colSplit = parsed.colSplit;
	if (typeof parsed.rowSplit === "number") rowSplit = parsed.rowSplit;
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

	window.addEventListener("keydown", onKeyDown);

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

		paneFiles = placePathInActivePane(paneFiles, path, activePane);
	});

	return () => {
		window.removeEventListener("keydown", onKeyDown);
		if (saveMessageTimer) clearTimeout(saveMessageTimer);
		unsubscribeTabs();
		unsubscribeSelected();
	};
});

$effect(() => {
	if (typeof window === "undefined" || !resizingMode) return;

	const onMouseMove = (event: MouseEvent) => updateResize(event);
	const onMouseUp = () => endResize();

	window.addEventListener("mousemove", onMouseMove);
	window.addEventListener("mouseup", onMouseUp);

	return () => {
		window.removeEventListener("mousemove", onMouseMove);
		window.removeEventListener("mouseup", onMouseUp);
	};
});

$effect(() => {
	if (typeof window === "undefined") return;
	const timer = setTimeout(() => {
		writeStorageJson(PANE_LAYOUT_KEY, {
			paneFiles,
			activePane,
			colSplit,
			rowSplit,
		});
	}, 120);

	return () => clearTimeout(timer);
});

function editorAction(node: HTMLTextAreaElement, pane: PaneId) {
	editorRefs[pane] = node;
	return {
		destroy() {
			if (editorRefs[pane] === node) {
				delete editorRefs[pane];
			}
		},
	};
}
</script>

<section class="h-full w-full min-h-0 min-w-0 flex flex-col">
	<TabsBar
		openTabs={$openTabs}
		selectedFilePath={$selectedFilePath}
		{saveMessage}
		onTabClick={(path) => openInPane(path, activePane)}
		onTabClose={(path) => {
			removePathFromPanes(path);
			void closeTab(path);
		}}
		onTabDragStart={dragTabStart}
		onTabDragEnd={dragTabEnd}
		onTabDropBefore={dropTabBefore}
		{tabLabel}
		{isDirty}
	/>

	<div bind:this={gridRef} class="flex-1 w-full min-h-0 min-w-0 relative overflow-hidden">
		<div class="absolute inset-0 w-full h-full min-w-0 min-h-0 grid" style={gridTemplateStyle()}>
			{#each PANE_IDS as pane}
				{#if paneVisibleInLayout(pane)}
					{@const path = paneDocPath(pane)}
					{@const doc = path ? paneDoc(pane) : null}
					<div
						class={paneGridClass(pane)}
						role="presentation"
						style={panePositionStyle(pane)}
					>
					<EditorPane
						{pane}
						docPath={path}
						{doc}
						onDrop={dropTabToPane}
						onInput={(docPathValue, target) => {
							updateDocumentContent(docPathValue, target.value);
							updateCursorFromTextarea(docPathValue, target);
						}}
						onKeydown={handleEditorKeydown}
						onClick={(targetPane, docPathValue, target) => {
							activePane = targetPane;
							selectedFilePath.set(docPathValue);
							updateCursorFromTextarea(docPathValue, target);
						}}
						onKeyup={(docPathValue, target) => updateCursorFromTextarea(docPathValue, target)}
						onFocus={(targetPane, docPathValue, target) => {
							activePane = targetPane;
							selectedFilePath.set(docPathValue);
							updateCursorFromTextarea(docPathValue, target);
						}}
						{editorAction}
						onBold={(targetPane) => applySnippetToPane(targetPane, "**", "**", "texto")}
						onItalic={(targetPane) => applySnippetToPane(targetPane, "*", "*", "texto")}
						onInlineCode={(targetPane) => applySnippetToPane(targetPane, "`", "`", "code")}
						onLink={(targetPane) => applySnippetToPane(targetPane, "[", "](https://)", "texto")}
						onInsert={insertBlockInPane}
						onInsertCodeBlock={insertCodeBlockInPane}
					/>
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
