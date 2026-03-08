<script lang="ts">
import { ContextMenu } from "bits-ui";
import type { EditorPaneProps } from "$lib/editor";
import { CODE_BLOCK_MENU_OPTIONS } from "$lib/editor";
import { dictionary } from "$lib/translations";

let {
	pane,
	docPath,
	doc,
	onDrop,
	onInput,
	onKeydown,
	onClick,
	onKeyup,
	onFocus,
	editorAction,
	onBold,
	onItalic,
	onInlineCode,
	onLink,
	onInsert,
	onInsertCodeBlock,
}: EditorPaneProps = $props();
</script>

<div class="h-full w-full min-h-0 min-w-0 overflow-hidden" role="presentation" ondragover={(event) => event.preventDefault()} ondrop={(event) => void onDrop(pane, event)}>
	<ContextMenu.Root>
		<ContextMenu.Trigger class="h-full w-full">
			{#if doc?.loading}
				<div class="h-full w-full flex items-center justify-center text-xs text-stone-500 bg-[#fcfbf8] dark:bg-zinc-950 dark:text-stone-400">{$dictionary.loadingFile}</div>
			{:else if !docPath}
				<div class="h-full w-full flex items-center justify-center text-xs text-stone-500 bg-[#fcfbf8] dark:bg-zinc-950 dark:text-stone-400">{$dictionary.dropTabHere}</div>
			{:else}
				<textarea
					use:editorAction={pane}
					value={doc?.content ?? ""}
					oninput={(event) => onInput(docPath, event.currentTarget as HTMLTextAreaElement)}
					onkeydown={(event) => onKeydown(docPath, event)}
					onclick={(event) => onClick(pane, docPath, event.currentTarget as HTMLTextAreaElement)}
					onkeyup={(event) => onKeyup(docPath, event.currentTarget as HTMLTextAreaElement)}
					onfocus={(event) => onFocus(pane, docPath, event.currentTarget as HTMLTextAreaElement)}
					spellcheck="false"
					style="font-size:var(--sohwa-editor-font-size,14px); line-height:var(--sohwa-editor-line-height,1.75); tab-size:var(--sohwa-editor-tab-size,2); white-space:var(--sohwa-editor-white-space,pre-wrap); overflow-wrap:var(--sohwa-editor-overflow-wrap,break-word);"
					class="h-full w-full resize-none bg-[#fcfbf8] px-5 py-4 font-mono text-stone-800 outline-none dark:bg-zinc-950 dark:text-stone-200"
				></textarea>
			{/if}
		</ContextMenu.Trigger>

		<ContextMenu.Portal>
			<ContextMenu.Content sideOffset={6} class="min-w-[210px] rounded-md border border-stone-200 bg-white p-1 shadow-xl text-[12px] dark:border-zinc-700 dark:bg-zinc-900 dark:text-stone-200">
				<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => onInsert(pane, "# Titulo\n\n")}># {$dictionary.headline}</ContextMenu.Item>
				<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => onInsert(pane, "## Descripcion\n\n")}>## {$dictionary.description}</ContextMenu.Item>
				<ContextMenu.Separator class="my-1 h-px bg-stone-200" />
				<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => onBold(pane)}>{$dictionary.bold}</ContextMenu.Item>
				<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => onItalic(pane)}>{$dictionary.italic}</ContextMenu.Item>
				<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => onInlineCode(pane)}>{$dictionary.inlineCode}</ContextMenu.Item>
				<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => onLink(pane)}>{$dictionary.link}</ContextMenu.Item>
				<ContextMenu.Separator class="my-1 h-px bg-stone-200" />
				<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => onInsert(pane, "- ")}>{$dictionary.bulletList}</ContextMenu.Item>
				<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => onInsert(pane, "- [ ] ")}>{$dictionary.taskList}</ContextMenu.Item>
				<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => onInsert(pane, "> ")}>{$dictionary.blockquote}</ContextMenu.Item>
				<ContextMenu.Sub>
					<ContextMenu.SubTrigger class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800">{$dictionary.codeBlock}</ContextMenu.SubTrigger>
					<ContextMenu.Portal>
						<ContextMenu.SubContent class="min-w-[170px] rounded-md border border-stone-200 bg-white p-1 shadow-xl text-[12px] dark:border-zinc-700 dark:bg-zinc-900 dark:text-stone-200">
							{#each CODE_BLOCK_MENU_OPTIONS as option}
								<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => onInsertCodeBlock(pane, option.lang)}>
									{option.lang === "plain" ? $dictionary.plainText : option.label}
								</ContextMenu.Item>
							{/each}
						</ContextMenu.SubContent>
					</ContextMenu.Portal>
				</ContextMenu.Sub>
				<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => onInsert(pane, "| Col 1 | Col 2 |\n| --- | --- |\n| A | B |\n")}>{$dictionary.table}</ContextMenu.Item>
				<ContextMenu.Item class="px-2 py-1.5 rounded hover:bg-stone-100 dark:hover:bg-zinc-800" onSelect={() => onInsert(pane, "---\n")}>{$dictionary.horizontalRule}</ContextMenu.Item>
			</ContextMenu.Content>
		</ContextMenu.Portal>
	</ContextMenu.Root>
</div>
