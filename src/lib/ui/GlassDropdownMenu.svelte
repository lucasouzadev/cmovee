<script lang="ts">
  import GlassPopover from './GlassPopover.svelte';
  import { highlight } from './highlight';

  // Menu de escolhas dentro de um GlassPopover (GlassDropdownMenu da biblioteca): cada item tem título e uma linha de apoio.
  // Setas andam entre os itens, Enter escolhe, e o destaque de vidro segue o item ativo.
  type Item = { label: string; sub?: string; run: () => void };
  type Props = { open: boolean; label: string; items: Item[]; onclose: () => void; style?: string; tone?: Record<string, unknown> };
  let { open, label, items, onclose, style, tone }: Props = $props();
  let list = $state<HTMLElement>();
  $effect(() => { if (open) queueMicrotask(() => list?.querySelector<HTMLElement>('[role=menuitem]')?.focus()); });
  function key(e: KeyboardEvent) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const f = [...(list?.querySelectorAll<HTMLElement>('[role=menuitem]') ?? [])], i = f.indexOf(document.activeElement as HTMLElement);
    e.preventDefault(); f[(i + (e.key === 'ArrowDown' ? 1 : -1) + f.length) % f.length]?.focus();
  }
</script>

<GlassPopover {open} {label} {onclose} {style} {tone}>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="items" role="menu" tabindex="-1" aria-label={label} bind:this={list} onkeydown={key} use:highlight={{ item: '.it' }}>
    {#each items as it}
      <button class="it" role="menuitem" onclick={() => { onclose(); it.run(); }}><b>{it.label}</b>{#if it.sub}<small>{it.sub}</small>{/if}</button>
    {/each}
  </div>
</GlassPopover>

<style>
  .items { display: grid; gap: 4px; position: relative; }
  /* Itens em cápsula de 21px: o raio do painel (29) menos os 8 de folga. */
  .it { position: relative; display: grid; gap: 2px; text-align: left; padding: 12px 18px; border-radius: 21px; color: var(--ink); }
  .it b { font-size: 17px; font-weight: 600; letter-spacing: -.02em; }
  .it small { font-size: 13px; color: var(--dim); }
  .it:focus-visible { outline: 0; }
  :global(.items .glass-hl) { border-radius: 21px; }
</style>
