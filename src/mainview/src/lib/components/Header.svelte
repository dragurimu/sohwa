<script lang="ts">
  import { Button } from "bits-ui";
  import { Minus, Square, X } from "@lucide/svelte";
</script>

<header
  id="window-titlebar"
  class="h-10 bg-stone-50/90 backdrop-blur border-b border-stone-200 flex items-center justify-between px-2.5 shrink-0 select-none z-50 electrobun-webkit-app-region-drag dark:bg-zinc-950 dark:border-zinc-800"
>
  <div class="flex items-center gap-1.5 w-[220px]">
    <div
      class="size-5 rounded-md bg-stone-900 flex items-center justify-center text-white text-[10px] font-bold dark:bg-stone-100 dark:text-zinc-900"
    >
      S
    </div>
    <span class="font-semibold text-[12px] text-stone-800 tracking-wide leading-none dark:text-stone-100">
      Sohwa 
    </span>
  </div>
  <div
    class="titlebar-actions flex items-center justify-end w-[240px] gap-1 electrobun-webkit-app-region-no-drag"
  >
    <Button.Root
      id="window-minimize"
      class="w-7 h-6 flex items-center justify-center rounded hover:bg-stone-100 text-stone-500 hover:text-stone-800 transition-colors dark:text-stone-400 dark:hover:bg-zinc-800 dark:hover:text-stone-100"
    >
      <Minus class="h-3 w-3" />
    </Button.Root>
    <Button.Root
      id="window-maximize"
      class="w-7 h-6 flex items-center justify-center rounded hover:bg-stone-100 text-stone-500 hover:text-stone-800 transition-colors dark:text-stone-400 dark:hover:bg-zinc-800 dark:hover:text-stone-100"
    >
      <Square class="h-3 w-3" />
    </Button.Root>
    <Button.Root
      id="window-close"
      class="w-7 h-6 flex items-center justify-center rounded hover:bg-red-500 hover:text-white text-stone-500 transition-colors dark:text-stone-400"
    >
      <X class="h-3 w-3" />
    </Button.Root>
  </div>
</header>
