<script lang="ts">
  import type { Snippet } from 'svelte';

  // Ações irmãs numa cápsula só (GlassButtonGroup da biblioteca): um fundo de vidro leve, os botões lado a lado e um fio
  // entre eles. Setas ←→ andam entre os botões ativos. O contêiner é um `group` com nome, para leitor de tela.
  let { label, children }: { label: string; children: Snippet } = $props();
  let box = $state<HTMLElement>();
  function key(e: KeyboardEvent) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const f = [...(box?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])], i = f.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault(); f[(i + (e.key === 'ArrowRight' ? 1 : -1) + f.length) % f.length].focus();
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions, a11y_no_noninteractive_element_interactions -->
<span class="bg" role="group" aria-label={label} bind:this={box} onkeydown={key}>{@render children()}</span>

<style>
  .bg { display: inline-flex; align-items: center; border-radius: 17px; background: var(--fill); box-shadow: inset 0 0 0 1px var(--line); overflow: hidden; }
  .bg :global(button + button) { box-shadow: inset 1px 0 0 var(--line); }
  .bg :global(button:focus-visible) { outline: 2px solid rgb(var(--w) / .4); outline-offset: -2px; }
</style>
