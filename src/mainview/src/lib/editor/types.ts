import type { PaneId } from "./layout";
import type { CodeBlockLang } from "./markdown";

export type EditorDoc = {
	content: string;
	loading: boolean;
};

export type EditorPaneProps = {
	pane: PaneId;
	docPath: string | null;
	doc: EditorDoc | null;
	onDrop: (pane: PaneId, event: DragEvent) => void | Promise<void>;
	onInput: (path: string, target: HTMLTextAreaElement) => void;
	onKeydown: (path: string, event: KeyboardEvent) => void;
	onClick: (pane: PaneId, path: string, target: HTMLTextAreaElement) => void;
	onKeyup: (path: string, target: HTMLTextAreaElement) => void;
	onFocus: (pane: PaneId, path: string, target: HTMLTextAreaElement) => void;
	editorAction: (
		node: HTMLTextAreaElement,
		pane: PaneId,
	) => { destroy(): void };
	onBold: (pane: PaneId) => void;
	onItalic: (pane: PaneId) => void;
	onInlineCode: (pane: PaneId) => void;
	onLink: (pane: PaneId) => void;
	onInsert: (pane: PaneId, text: string) => void;
	onInsertCodeBlock: (pane: PaneId, lang: CodeBlockLang) => void;
};

export type TabsBarProps = {
	openTabs: string[];
	selectedFilePath: string;
	saveMessage: string;
	onTabClick: (path: string) => void | Promise<void>;
	onTabClose: (path: string) => void;
	onTabDragStart: (path: string, event: DragEvent) => void;
	onTabDragEnd: () => void;
	onTabDropBefore: (targetPath: string, event: DragEvent) => void;
	tabLabel: (path: string) => string;
	isDirty: (path: string) => boolean;
};
