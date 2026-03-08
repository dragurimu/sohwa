export type CursorInfo = {
	line: number;
	column: number;
	offset: number;
};

export function getCursorInfo(content: string, offset: number): CursorInfo {
	const safeOffset = Math.max(0, Math.min(offset, content.length));
	const before = content.slice(0, safeOffset);
	const line = before.split("\n").length;
	const lastNewline = before.lastIndexOf("\n");
	const column = safeOffset - lastNewline;

	return { line, column, offset: safeOffset };
}

export function applyWrappedSnippet(params: {
	content: string;
	selectionStart: number;
	selectionEnd: number;
	prefix: string;
	suffix?: string;
	placeholder?: string;
}): { content: string; caret: number } {
	const {
		content,
		selectionStart,
		selectionEnd,
		prefix,
		suffix = "",
		placeholder = "",
	} = params;

	const safeStart = Math.max(0, Math.min(selectionStart, content.length));
	const safeEnd = Math.max(safeStart, Math.min(selectionEnd, content.length));
	const selected = content.slice(safeStart, safeEnd) || placeholder;
	const nextContent = `${content.slice(0, safeStart)}${prefix}${selected}${suffix}${content.slice(safeEnd)}`;
	const caret = safeStart + prefix.length + selected.length + suffix.length;

	return { content: nextContent, caret };
}

export function insertTextAt(params: {
	content: string;
	index: number;
	text: string;
}): { content: string; caret: number } {
	const { content, index, text } = params;
	const safeIndex = Math.max(0, Math.min(index, content.length));
	const nextContent = `${content.slice(0, safeIndex)}${text}${content.slice(safeIndex)}`;

	return {
		content: nextContent,
		caret: safeIndex + text.length,
	};
}
