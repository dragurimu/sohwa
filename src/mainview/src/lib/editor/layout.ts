export type PaneId = "p1" | "p2" | "p3" | "p4";
export type PaneMap = Record<PaneId, string | null>;
export type LayoutKind = "single" | "columns" | "rows" | "grid";

export const PANE_IDS: PaneId[] = ["p1", "p2", "p3", "p4"];

export function createEmptyPaneMap(): PaneMap {
	return { p1: null, p2: null, p3: null, p4: null };
}

export function findPaneForPath(
	paneFiles: PaneMap,
	path: string,
): PaneId | null {
	for (const pane of PANE_IDS) {
		if (paneFiles[pane] === path) return pane;
	}
	return null;
}

export function clearPathFromPaneMap(
	paneFiles: PaneMap,
	path: string,
): PaneMap {
	const next = { ...paneFiles };
	for (const pane of PANE_IDS) {
		if (next[pane] === path) next[pane] = null;
	}
	return next;
}

export function paneLayoutKind(paneFiles: PaneMap): LayoutKind {
	const hasP2 = Boolean(paneFiles.p2);
	const hasP3 = Boolean(paneFiles.p3);
	const hasP4 = Boolean(paneFiles.p4);

	if (!hasP2 && !hasP3 && !hasP4) return "single";
	if (hasP2 && !hasP3 && !hasP4) return "columns";
	if (!hasP2 && hasP3 && !hasP4) return "rows";
	return "grid";
}

export function effectivePaneLayoutKind(
	paneFiles: PaneMap,
	isDraggingTab: boolean,
): LayoutKind {
	const mode = paneLayoutKind(paneFiles);
	if (isDraggingTab && mode === "single") return "columns";
	return mode;
}

export function paneVisibleInLayout(mode: LayoutKind, pane: PaneId): boolean {
	if (mode === "single") return pane === "p1";
	if (mode === "columns") return pane === "p1" || pane === "p2";
	if (mode === "rows") return pane === "p1" || pane === "p3";
	return true;
}

export function panePositionStyle(mode: LayoutKind, pane: PaneId): string {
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
		p4: "grid-column:3; grid-row:3;",
	};

	return map[pane];
}

export function paneGridClass(mode: LayoutKind, pane: PaneId): string {
	if (mode === "single") return "min-h-0 min-w-0 h-full w-full";
	if (mode === "columns")
		return `min-h-0 min-w-0 h-full w-full ${pane === "p1" ? "border-r" : ""}`;
	if (mode === "rows")
		return `min-h-0 min-w-0 h-full w-full ${pane === "p1" ? "border-b" : ""}`;
	return `min-h-0 min-w-0 h-full w-full ${pane === "p1" || pane === "p3" ? "border-r" : ""} ${pane === "p1" || pane === "p2" ? "border-b" : ""}`;
}

export function gridTemplateStyle(
	mode: LayoutKind,
	colSplit: number,
	rowSplit: number,
): string {
	if (mode === "single")
		return "grid-template-columns:100%; grid-template-rows:100%;";
	if (mode === "columns")
		return `grid-template-columns:${colSplit}% 6px calc(${100 - colSplit}% - 6px); grid-template-rows:100%;`;
	if (mode === "rows")
		return `grid-template-columns:100%; grid-template-rows:${rowSplit}% 6px calc(${100 - rowSplit}% - 6px);`;
	return `grid-template-columns:${colSplit}% 6px calc(${100 - colSplit}% - 6px); grid-template-rows:${rowSplit}% 6px calc(${100 - rowSplit}% - 6px);`;
}

export function showColumnResizer(mode: LayoutKind): boolean {
	return mode === "columns" || mode === "grid";
}

export function showRowResizer(mode: LayoutKind): boolean {
	return mode === "rows" || mode === "grid";
}

export function clampSplit(percent: number): number {
	return Math.min(80, Math.max(20, percent));
}

export function placePathInActivePane(
	paneFiles: PaneMap,
	path: string,
	activePane: PaneId,
): PaneMap {
	const next = clearPathFromPaneMap(paneFiles, path);
	next[activePane] = path;
	return next;
}

export function dropPathToPane(
	paneFiles: PaneMap,
	pane: PaneId,
	path: string,
	mode: LayoutKind,
): { paneFiles: PaneMap; activePane: PaneId } {
	const next = clearPathFromPaneMap(paneFiles, path);
	const current = next[pane];
	let activePane: PaneId = pane;

	if (pane === "p1" && mode === "single" && current && current !== path) {
		next.p1 = current;
		next.p2 = path;
		activePane = "p2";
	} else {
		next[pane] = path;
	}

	return {
		paneFiles: next,
		activePane: findPaneForPath(next, path) ?? activePane,
	};
}

export function rebalancePaneLayout(params: {
	paneFiles: PaneMap;
	tabs: string[];
	selectedPath: string;
	activePane: PaneId;
}): { paneFiles: PaneMap; activePane: PaneId; selectedPath: string } {
	const { tabs, selectedPath } = params;
	let { activePane } = params;
	const available = new Set(tabs);
	const next = { ...params.paneFiles };

	for (const pane of PANE_IDS) {
		if (next[pane] && !available.has(next[pane]!)) {
			next[pane] = null;
		}
	}

	const seen = new Set<string>();
	for (const pane of PANE_IDS) {
		const value = next[pane];
		if (!value) continue;
		if (seen.has(value)) {
			next[pane] = null;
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

	if (selectedPath && tabs.includes(selectedPath)) {
		const owner = findPaneForPath(next, selectedPath);
		if (owner) {
			activePane = owner;
		} else if (next[activePane] !== selectedPath) {
			next[activePane] = selectedPath;
		}
	}

	if (!tabs.length) {
		return { paneFiles: next, activePane, selectedPath: "" };
	}

	if (!selectedPath || !tabs.includes(selectedPath)) {
		return {
			paneFiles: next,
			activePane,
			selectedPath: next[activePane] ?? tabs[0] ?? "",
		};
	}

	return { paneFiles: next, activePane, selectedPath };
}
