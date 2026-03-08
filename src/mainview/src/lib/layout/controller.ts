export type EditorLineHeight = "compact" | "comfortable" | "spacious";
export type EditorWrapMode = "wrap" | "nowrap";
export type ThemeMode = "light" | "dark" | "system";

export function normalizeInputPath(value: string): string {
	return value.trim().replace(/\\/g, "/");
}

export function contentMetrics(text: string): { words: number; chars: number } {
	const normalized = text.replace(/\r\n/g, "\n");
	const words = normalized.trim().length
		? normalized.trim().split(/\s+/).length
		: 0;
	const chars = normalized.length;
	return { words, chars };
}

export function fileTypeLabel(
	path: string,
	labels: { plainText: string; markdown: string },
): string {
	if (!path) return labels.plainText;
	if (/\.(md|markdown|mdx)$/i.test(path)) return labels.markdown;
	if (/\.txt$/i.test(path)) return labels.plainText;

	const ext = path.split(".").at(-1);
	if (!ext || ext === path) return labels.plainText;
	return ext.toUpperCase();
}

export function togglePathSet(set: Set<string>, path: string): Set<string> {
	const next = new Set(set);
	if (next.has(path)) next.delete(path);
	else next.add(path);
	return next;
}

export function applyUiPreferences(params: {
	editorFontSize: number;
	editorTabSize: number;
	editorLineHeight: EditorLineHeight;
	editorWrap: EditorWrapMode;
	themeMode: ThemeMode;
}): void {
	if (typeof document === "undefined") return;

	const root = document.documentElement;
	root.style.setProperty(
		"--sohwa-editor-font-size",
		`${params.editorFontSize}px`,
	);
	root.style.setProperty("--sohwa-editor-tab-size", `${params.editorTabSize}`);
	root.style.setProperty(
		"--sohwa-editor-line-height",
		params.editorLineHeight === "compact"
			? "1.5"
			: params.editorLineHeight === "spacious"
				? "2"
				: "1.75",
	);
	root.style.setProperty(
		"--sohwa-editor-white-space",
		params.editorWrap === "wrap" ? "pre-wrap" : "pre",
	);
	root.style.setProperty(
		"--sohwa-editor-overflow-wrap",
		params.editorWrap === "wrap" ? "break-word" : "normal",
	);

	const prefersDark =
		typeof window !== "undefined" &&
		window.matchMedia("(prefers-color-scheme: dark)").matches;
	const resolvedTheme =
		params.themeMode === "system"
			? prefersDark
				? "dark"
				: "light"
			: params.themeMode;
	root.setAttribute("data-theme", resolvedTheme);
	root.classList.toggle("dark", resolvedTheme === "dark");
}
