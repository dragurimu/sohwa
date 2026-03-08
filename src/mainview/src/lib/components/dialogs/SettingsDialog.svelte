<script lang="ts">
import { Dialog } from "bits-ui";
import { dictionary, locale } from "$lib/translations";

type ThemeMode = "light" | "dark" | "system";
type LineHeightMode = "compact" | "comfortable" | "spacious";
type WrapMode = "wrap" | "nowrap";

const FONT_SIZE_OPTIONS = [12, 14, 16, 18];
const TAB_SIZE_OPTIONS = [2, 4, 8];

let {
	open = $bindable(false),
	themeMode = $bindable<ThemeMode>("system"),
	editorFontSize = $bindable(14),
	editorTabSize = $bindable(2),
	editorLineHeight = $bindable<LineHeightMode>("comfortable"),
	editorWrap = $bindable<WrapMode>("wrap"),
}: {
	open?: boolean;
	themeMode?: ThemeMode;
	editorFontSize?: number;
	editorTabSize?: number;
	editorLineHeight?: LineHeightMode;
	editorWrap?: WrapMode;
} = $props();
</script>

<Dialog.Root bind:open={open}>
	<Dialog.Portal>
		<Dialog.Overlay class="fixed inset-0 bg-stone-900/30 dark:bg-black/55" />
		<Dialog.Content class="fixed right-4 top-[56px] w-[420px] rounded-xl border border-stone-200 bg-white p-4 shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
			<Dialog.Title class="text-sm font-semibold text-stone-800 dark:text-stone-100">{$dictionary.settings}</Dialog.Title>
			<div class="mt-3 space-y-3 text-[12px]">
				<div class="rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-zinc-700 dark:bg-zinc-800/70">
					<div class="text-[11px] uppercase tracking-[0.1em] text-stone-500 dark:text-stone-400 mb-2">{$dictionary.appLanguage}</div>
					<div class="inline-flex rounded border border-stone-300 overflow-hidden dark:border-zinc-600">
						<button
							type="button"
							class="px-2.5 py-1 transition-colors"
							class:bg-stone-900={$locale === "es"}
							class:text-white={$locale === "es"}
							class:bg-transparent={$locale !== "es"}
							class:text-stone-700={$locale !== "es"}
							class:dark:bg-stone-100={$locale === "es"}
							class:dark:text-zinc-900={$locale === "es"}
							class:dark:text-stone-200={$locale !== "es"}
							onclick={() => locale.set("es")}
						>
							ES
						</button>
						<button
							type="button"
							class="px-2.5 py-1 transition-colors"
							class:bg-stone-900={$locale === "en"}
							class:text-white={$locale === "en"}
							class:bg-transparent={$locale !== "en"}
							class:text-stone-700={$locale !== "en"}
							class:dark:bg-stone-100={$locale === "en"}
							class:dark:text-zinc-900={$locale === "en"}
							class:dark:text-stone-200={$locale !== "en"}
							onclick={() => locale.set("en")}
						>
							EN
						</button>
					</div>
				</div>

				<div class="rounded-lg border border-stone-200 bg-stone-50 p-3 dark:border-zinc-700 dark:bg-zinc-800/70">
					<div class="text-[11px] uppercase tracking-[0.1em] text-stone-500 dark:text-stone-400 mb-2">{$dictionary.editorAppearance}</div>
					<div class="text-stone-500 dark:text-stone-400 mb-1">{$dictionary.theme}</div>
					<div class="grid grid-cols-3 gap-2">
						<button type="button" class="rounded-lg border p-2 text-left transition-colors border-stone-300 bg-white dark:border-zinc-600 dark:bg-zinc-900" class:ring-2={themeMode === "light"} class:ring-stone-400={themeMode === "light"} onclick={() => (themeMode = "light")}>
							<div class="h-8 rounded border border-stone-200 bg-stone-100 mb-1"></div>
							<div class="text-[11px] text-stone-700 dark:text-stone-200">{$dictionary.themeLightCard}</div>
						</button>
						<button type="button" class="rounded-lg border p-2 text-left transition-colors border-stone-300 bg-white dark:border-zinc-600 dark:bg-zinc-900" class:ring-2={themeMode === "dark"} class:ring-emerald-400={themeMode === "dark"} onclick={() => (themeMode = "dark")}>
							<div class="h-8 rounded border border-zinc-700 bg-zinc-900 mb-1"></div>
							<div class="text-[11px] text-stone-700 dark:text-stone-200">{$dictionary.themeDarkCard}</div>
						</button>
						<button type="button" class="rounded-lg border p-2 text-left transition-colors border-stone-300 bg-white dark:border-zinc-600 dark:bg-zinc-900" class:ring-2={themeMode === "system"} class:ring-sky-400={themeMode === "system"} onclick={() => (themeMode = "system")}>
							<div class="h-8 rounded border border-stone-300 bg-linear-to-r from-stone-100 to-zinc-900 mb-1"></div>
							<div class="text-[11px] text-stone-700 dark:text-stone-200">{$dictionary.themeSystemCard}</div>
						</button>
					</div>

					<div class="mt-3 grid grid-cols-2 gap-2">
						<label class="text-stone-500 dark:text-stone-400">{$dictionary.editorFontSize}
							<select bind:value={editorFontSize} class="mt-1 h-8 w-full rounded-md border border-stone-300 bg-white px-2 text-stone-700 dark:border-zinc-600 dark:bg-zinc-900 dark:text-stone-200">
								{#each FONT_SIZE_OPTIONS as size}
									<option value={size}>{size}px</option>
								{/each}
							</select>
						</label>
						<label class="text-stone-500 dark:text-stone-400">{$dictionary.editorTabSize}
							<select bind:value={editorTabSize} class="mt-1 h-8 w-full rounded-md border border-stone-300 bg-white px-2 text-stone-700 dark:border-zinc-600 dark:bg-zinc-900 dark:text-stone-200">
								{#each TAB_SIZE_OPTIONS as tabSize}
									<option value={tabSize}>{tabSize}</option>
								{/each}
							</select>
						</label>
						<label class="text-stone-500 dark:text-stone-400">{$dictionary.editorLineHeight}
							<select bind:value={editorLineHeight} class="mt-1 h-8 w-full rounded-md border border-stone-300 bg-white px-2 text-stone-700 dark:border-zinc-600 dark:bg-zinc-900 dark:text-stone-200">
								<option value="compact">{$dictionary.compact}</option>
								<option value="comfortable">{$dictionary.comfortable}</option>
								<option value="spacious">{$dictionary.spacious}</option>
							</select>
						</label>
						<label class="text-stone-500 dark:text-stone-400">{$dictionary.editorWrap}
							<select bind:value={editorWrap} class="mt-1 h-8 w-full rounded-md border border-stone-300 bg-white px-2 text-stone-700 dark:border-zinc-600 dark:bg-zinc-900 dark:text-stone-200">
								<option value="wrap">{$dictionary.enabled}</option>
								<option value="nowrap">{$dictionary.disabled}</option>
							</select>
						</label>
					</div>
				</div>
			</div>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
