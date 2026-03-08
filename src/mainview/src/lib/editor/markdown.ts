export type CodeBlockLang = "ts" | "js" | "bash" | "json" | "plain";

export const CODE_BLOCK_SNIPPETS: Record<CodeBlockLang, string> = {
	ts: "```ts\n\n```\n",
	js: "```js\n\n```\n",
	bash: "```bash\n\n```\n",
	json: "```json\n\n```\n",
	plain: "```\n\n```\n",
};

export const CODE_BLOCK_MENU_OPTIONS: Array<{
	lang: CodeBlockLang;
	label: string;
}> = [
	{ lang: "ts", label: "TypeScript (```ts)" },
	{ lang: "js", label: "JavaScript (```js)" },
	{ lang: "bash", label: "Bash (```bash)" },
	{ lang: "json", label: "JSON (```json)" },
	{ lang: "plain", label: "Plain" },
];

export function getCodeBlockSnippet(lang: CodeBlockLang): string {
	return CODE_BLOCK_SNIPPETS[lang];
}
