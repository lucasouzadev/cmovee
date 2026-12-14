<script lang="ts">
  import { glass } from '../glass/action';

  // Abas com lente de vidro que viaja até a aba escolhida (GlassTabs da biblioteca, em Svelte, no mesmo motor).
  // A lente estica no caminho e assenta com mola. Setas do teclado trocam de aba (padrão de tablist).
  type Item = { id: string; label: string };
  let { items, value = $bindable(), label }: { items: Item[]; value: string; label: string } = $props();

  let el: HTMLElement, at = $state({ x: 0, w: 0 }), moving = $state(false), ready = $state(false), timer: ReturnType<typeof setTimeout> | undefined;
  function measure() {
    const b = el?.querySelector<HTMLElement>(`[data-id="${CSS.escape(value)}"]`);
    if (!b) return;
    const next = { x: b.offsetLeft, w: b.offsetWidth };
    if (ready && next.x !== at.x) { moving = true; clearTimeout(timer); timer = setTimeout(() => (moving = false), 260); }
    at = next;
  }
  $effect(() => { void value; measure(); ready = true; });
  $effect(() => { const ro = new ResizeObserver(measure); ro.observe(el); return () => ro.disconnect(); });

  function key(e: KeyboardEvent) {
    const i = items.findIndex(t => t.id === value), d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    value = items[(i + d + items.length) % items.length].id;
    queueMicrotask(() => el.querySelector<HTMLElement>(`[data-id="${CSS.escape(value)}"]`)?.focus());
  }
</script>

<div class="tabs" role="tablist" aria-label={label} bind:this={el} tabindex="-1" onkeydown={key}>
  <span class="lens" class:moving class:ready aria-hidden="true" style="transform:translateX({at.x}px);width:{at.w}px"
    use:glass={{ tint: 0.14, slack: { x: 360, fixedWidth: true }, swell: false }}></span>
  {#each items as t (t.id)}
    <button role="tab" data-id={t.id} aria-selected={value === t.id} tabindex={value === t.id ? 0 : -1} class:on={value === t.id} onclick={() => (value = t.id)}>{t.label}</button>
  {/each}
</div>

<style>
  .tabs { position: relative; display: inline-flex; gap: 2px; padding: 4px; border-radius: 24px; background: var(--fill); isolation: isolate; outline: 0; }
  /* Reserva sem WebGL: a própria lente é um fundo claro arredondado. */
  .lens { position: absolute; z-index: 0; left: 0; top: 4px; bottom: 4px; border-radius: 20px; background: rgb(var(--w) / 0.11); box-shadow: inset 0 0 0 1px rgb(var(--w) / 0.08); pointer-events: none; }
  .lens.ready { transition: transform .45s cubic-bezier(.3,1.3,.4,1), width .45s cubic-bezier(.3,1.3,.4,1); }
  /* No caminho a lente fica um pouco mais baixa e larga, como uma gota esticada. */
  .lens.moving { scale: 1.08 .86; transition: transform .45s cubic-bezier(.3,1.3,.4,1), width .45s cubic-bezier(.3,1.3,.4,1), scale .2s; }
  .lens:not(.moving) { transition-property: transform, width, scale; }
  button { position: relative; z-index: 1; min-height: 40px; padding: 0 18px; border-radius: 20px; font-size: 15px; font-weight: 500; color: var(--dim); transition: color .25s; }
  button.on { color: var(--ink); }
  button:focus-visible { outline: 2px solid rgb(var(--w) / 0.38); outline-offset: -2px; }
  @media (prefers-reduced-motion: reduce) { .lens.ready, .lens.moving { transition: none; scale: none; } }
</style>
