<script lang="ts">
  import type { Snippet } from 'svelte';

  // Acordeão (GlassAccordion da biblioteca, em Svelte): o cabeçalho mostra o título e um resumo; ao abrir, o conteúdo cresce
  // logo abaixo e a seta gira. Cabeçalho é botão (Enter/espaço), com aria-expanded ligando ao painel.
  let { title, hint = '', open = $bindable(false), children }: { title: string; hint?: string; open?: boolean; children: Snippet } = $props();
  const id = `ga-${Math.random().toString(36).slice(2, 8)}`;
  const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function grow(node: Element) {
    const h = (node as HTMLElement).scrollHeight;
    return { duration: still ? 0 : 320, easing: (t: number) => 1 - Math.pow(1 - t, 3), css: (t: number) => `height:${t * h}px; opacity:${Math.min(1, t * 1.6)}; overflow:hidden` };
  }
</script>

<div class="acc" class:open>
  <button type="button" class="head" aria-expanded={open} aria-controls="{id}-p" onclick={() => (open = !open)}>
    <span><b>{title}</b>{#if hint}<em>{hint}</em>{/if}</span><i aria-hidden="true"></i>
  </button>
  {#if open}<div id="{id}-p" role="region" aria-label={title} transition:grow>{@render children()}</div>{/if}
</div>

<style>
  .acc { margin-top: 2px; }
  .head { width: 100%; min-height: 54px; display: flex; align-items: center; gap: 8px; color: var(--ink); font-size: 16px; text-align: left; border-bottom: 1px solid var(--line); }
  .head span { display: flex; flex-direction: column; gap: 2px; min-width: 0; padding: 8px 0; }
  .head b { font-weight: 400; }
  .head em { font-style: normal; font-size: 13px; color: var(--dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .head i { margin-left: auto; flex: none; width: 8px; height: 8px; border: solid currentColor; border-width: 0 2px 2px 0; transform: rotate(45deg); transition: transform .25s; }
  .open > .head i { transform: translateY(3px) rotate(-135deg); }
  .head:focus-visible { outline: 2px solid rgb(var(--w) / .4); outline-offset: -2px; border-radius: 8px; }
</style>
