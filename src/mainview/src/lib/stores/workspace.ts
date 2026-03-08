import { get, writable } from "svelte/store";
import { readVaultFile, writeVaultFile } from "$lib/git-client";
import { refreshRepoState } from "$lib/stores/repo-state";

export type PaneId = "left" | "right";

type CursorState = {
	path: string;
	line: number;
	column: number;
	offset: number;
};

type DocumentState = {
	path: string;
	content: string;
	snapshot: string;
	loading: boolean;
	saving: boolean;
	error: string | null;
};

const DEFAULT_PANES = {
	left: null as string | null,
	right: null as string | null,
};
const STORAGE_KEY = "sohwa.workspace.v1";

export const openTabs = writable<string[]>([]);
export const documents = writable<Record<string, DocumentState>>({});
export const paneSplit = writable(false);
export const activeTabs = writable({ ...DEFAULT_PANES });
export const focusedPane = writable<PaneId>("left");
export const selectedFilePath = writable("");
export const cursorState = writable<CursorState>({
	path: "",
	line: 1,
	column: 1,
	offset: 0,
});

const saveTimers = new Map<string, ReturnType<typeof setTimeout>>();

function readPersistedState() {
	if (typeof window === "undefined") return null;

	try {
		const raw = window.localStorage.getItem(STORAGE_KEY);
		if (!raw) return null;
		const parsed = JSON.parse(raw) as {
			openTabs?: string[];
			activeTabs?: { left: string | null; right: string | null };
			paneSplit?: boolean;
			focusedPane?: PaneId;
		};

		return parsed;
	} catch {
		return null;
	}
}

function persistState() {
	if (typeof window === "undefined") return;

	const data = {
		openTabs: get(openTabs),
		activeTabs: get(activeTabs),
		paneSplit: get(paneSplit),
		focusedPane: get(focusedPane),
	};

	window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function normalizePath(filePath: string) {
	return filePath.trim().replace(/\\/g, "/");
}

function setDocument(path: string, update: Partial<DocumentState>) {
	documents.update((state) => {
		const current = state[path];
		if (!current) return state;

		return {
			...state,
			[path]: {
				...current,
				...update,
			},
		};
	});
}

async function ensureDocument(path: string) {
	const docs = get(documents);
	if (docs[path]) {
		return;
	}

	documents.update((state) => ({
		...state,
		[path]: {
			path,
			content: "",
			snapshot: "",
			loading: true,
			saving: false,
			error: null,
		},
	}));

	try {
		const result = await readVaultFile(path);
		setDocument(path, {
			content: result.content,
			snapshot: result.content,
			loading: false,
			error: null,
		});
	} catch (error) {
		setDocument(path, {
			content: "",
			snapshot: "",
			loading: false,
			error:
				error instanceof Error ? error.message : "No se pudo leer el archivo.",
		});
	}
}

async function saveDocumentNow(path: string) {
	const doc = get(documents)[path];
	if (!doc || doc.loading || doc.content === doc.snapshot) {
		return;
	}

	setDocument(path, { saving: true });

	try {
		await writeVaultFile(path, doc.content);
		setDocument(path, { saving: false, snapshot: doc.content, error: null });
		await refreshRepoState();
	} catch (error) {
		setDocument(path, {
			saving: false,
			error:
				error instanceof Error
					? error.message
					: "No se pudo guardar el archivo.",
		});
	}
}

function scheduleAutosave(path: string) {
	const previous = saveTimers.get(path);
	if (previous) clearTimeout(previous);

	const timer = setTimeout(() => {
		void saveDocumentNow(path);
	}, 600);

	saveTimers.set(path, timer);
}

function setPaneSelection(path: string, pane: PaneId) {
	activeTabs.update((tabs) => ({ ...tabs, [pane]: path }));
	focusedPane.set(pane);
	selectedFilePath.set(path);
}

export async function openFile(path: string, pane?: PaneId) {
	const normalized = normalizePath(path);
	const targetPane = pane ?? get(focusedPane);

	openTabs.update((tabs) =>
		tabs.includes(normalized) ? tabs : [...tabs, normalized],
	);
	await ensureDocument(normalized);
	setPaneSelection(normalized, targetPane);
	persistState();
}

export function setActiveTab(path: string, pane: PaneId) {
	setPaneSelection(path, pane);
	persistState();
}

export function setFocusedPane(pane: PaneId) {
	focusedPane.set(pane);
	const nextPath = get(activeTabs)[pane];
	if (nextPath) {
		selectedFilePath.set(nextPath);
	}
	persistState();
}

export async function moveTabToPane(path: string, pane: PaneId) {
	if (pane === "right") {
		paneSplit.set(true);
	}
	await openFile(path, pane);
	persistState();
}

export function reorderTabBefore(sourcePath: string, targetPath: string) {
	if (!sourcePath || !targetPath || sourcePath === targetPath) return;

	openTabs.update((tabs) => {
		const sourceIndex = tabs.indexOf(sourcePath);
		const targetIndex = tabs.indexOf(targetPath);

		if (sourceIndex === -1 || targetIndex === -1) return tabs;

		const next = [...tabs];
		next.splice(sourceIndex, 1);
		const insertAt = sourceIndex < targetIndex ? targetIndex - 1 : targetIndex;
		next.splice(insertAt, 0, sourcePath);
		return next;
	});
	persistState();
}

export async function closeTab(path: string) {
	await flushDocumentAutosave(path);

	const tabs = get(openTabs).filter((item) => item !== path);
	openTabs.set(tabs);

	activeTabs.update((panes) => {
		const next = { ...panes };
		if (next.left === path) next.left = tabs[0] ?? null;
		if (next.right === path) next.right = null;
		return next;
	});

	if (!get(activeTabs).right) {
		paneSplit.set(false);
	}

	const focused = get(focusedPane);
	const selected = get(activeTabs)[focused] ?? get(activeTabs).left ?? "";
	selectedFilePath.set(selected);

	documents.update((state) => {
		const next = { ...state };
		delete next[path];
		return next;
	});

	const timer = saveTimers.get(path);
	if (timer) {
		clearTimeout(timer);
		saveTimers.delete(path);
	}

	persistState();
}

export function updateDocumentContent(path: string, content: string) {
	setDocument(path, { content });
	scheduleAutosave(path);
}

export function setCursorState(
	path: string,
	line: number,
	column: number,
	offset: number,
) {
	cursorState.set({ path, line, column, offset });
}

export async function flushDocumentAutosave(path: string) {
	const timer = saveTimers.get(path);
	if (timer) {
		clearTimeout(timer);
		saveTimers.delete(path);
	}

	await saveDocumentNow(path);
}

export async function flushAllAutosaves() {
	const tabs = get(openTabs);
	for (const tab of tabs) {
		await flushDocumentAutosave(tab);
	}
}

export async function hydrateWorkspaceSession() {
	const tabs = get(openTabs);
	for (const tab of tabs) {
		await ensureDocument(tab);
	}

	const selected = get(selectedFilePath);
	if (selected && tabs.includes(selected)) {
		await ensureDocument(selected);
	}
}

export function setPaneSplit(open: boolean) {
	paneSplit.set(open);
	if (!open) {
		activeTabs.update((tabs) => ({ ...tabs, right: null }));
		focusedPane.set("left");
		const left = get(activeTabs).left;
		selectedFilePath.set(left ?? "");
	}

	persistState();
}

export function syncWorkspaceWithFiles(files: string[]) {
	const normalizedSet = new Set(files.map((file) => normalizePath(file)));
	const tabs = get(openTabs);

	for (const tab of tabs) {
		if (!normalizedSet.has(tab)) {
			void closeTab(tab);
		}
	}

	if (get(openTabs).length === 0) {
		selectedFilePath.set("");
	}
}

if (typeof window !== "undefined") {
	const persisted = readPersistedState();
	if (persisted) {
		if (Array.isArray(persisted.openTabs)) {
			openTabs.set(persisted.openTabs.map((item) => normalizePath(item)));
		}

		if (persisted.activeTabs) {
			activeTabs.set({
				left: persisted.activeTabs.left
					? normalizePath(persisted.activeTabs.left)
					: null,
				right: persisted.activeTabs.right
					? normalizePath(persisted.activeTabs.right)
					: null,
			});
		}

		if (typeof persisted.paneSplit === "boolean") {
			paneSplit.set(persisted.paneSplit);
		}

		if (persisted.focusedPane === "left" || persisted.focusedPane === "right") {
			focusedPane.set(persisted.focusedPane);
		}

		const initialPath =
			(persisted.activeTabs?.[persisted.focusedPane ?? "left"] ??
				persisted.activeTabs?.left ??
				"") ||
			"";
		selectedFilePath.set(initialPath);
	}
}
