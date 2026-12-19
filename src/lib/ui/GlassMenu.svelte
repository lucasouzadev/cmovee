<script lang="ts">
  import type { Snippet } from 'svelte';
  import { glass } from '../glass/action';

  // Menu que cresce do botão que o abriu (GlassMenu da biblioteca, em Svelte): nasce pequeno no centro do botão
  // e abre em vidro. Setas sobem e descem, Esc ou um toque fora fecham, e o foco volta ao botão.
  type Item = { label: string; icon?: Snippet; danger?: boolean; run: () => void };
  let { open = $bindable(false), items, trigger, label }: { open: boolean; items: Item[]; trigger: Snippet<[{ toggle: () => void; open: boolean }]>; label: string } = $props();

  let box: HTMLElement, menu = $state<HTMLElement>();
  const toggle = () => (open = !open);
  const shut = (refocus = true) => { open = false; if (refocus) box.querySelector<HTMLElement>('[aria-haspopup]')?.focus(); };
  $effect(() => { if (open) queueMicrotask(() => menu?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()); });
  $effect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.contains(e.target as Node)) shut(false); };
    addEventListener('pointerdown', away, true);
    return () => removeEventListener('pointerdown', away, true);
  });
  function key(e: KeyboardEvent) {
    const list = [...(menu?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])], i = list.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); shut(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); list[(i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus(); }
  }
  function grow(_: Element) {
    return { duration: 380, easing: (t: number) => 1 - Math.pow(1 - t, 3) * Math.cos(t * Math.PI * 0.6),
      css: (t: number) => `transform: scale(${0.2 + 0.8 * t}); opacity:${Math.min(1, t * 2.5)}; filter: blur(${(1 - t) * 8}px)` };
  }
  function shrink(_: Element) { return { duration: 200, css: (t: number) => `transform: scale(${0.6 + 0.4 * t}); opacity:${t}` }; }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="wrap" bind:this={box} onkeydown={key}>
  {@render trigger({ toggle, open })}
  {#if open}
    <div class="menu" role="menu" aria-label={label} bind:this={menu} in:grow out:shrink use:glass={{ tint: 0.55, blur: 18 }}>
      {#each items as it}
        <button role="menuitem" tabindex="-1" class:danger={it.danger} onclick={() => { shut(); it.run(); }}>{#if it.icon}<i>{@render it.icon()}</i>{/if}{it.label}</button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .wrap { position: relative; display: inline-grid; }
  /* Nasce do centro do botão (transform-origin no topo, colado nele) e cai para baixo. */
  .menu { position: absolute; z-index: 5; top: calc(100% + 8px); left: 50%; translate: -50% 0; transform-origin: 50% -40px; min-width: 210px; padding: 6px;
    border-radius: 22px; background: #262626e8; -webkit-backdrop-filter: blur(24px) saturate(1.6); backdrop-filter: blur(24px) saturate(1.6); box-shadow: 0 14px 40px #000a; display: grid; }
  button { display: flex; align-items: center; gap: 12px; min-height: 46px; padding: 0 14px; border-radius: 16px; font-size: 16px; font-weight: 500; text-align: left; color: var(--ink); white-space: nowrap; }
  button:hover, button:focus-visible { background: rgb(var(--w) / 0.08); outline: 0; }
  button.danger { color: var(--bad); }
  i { width: 20px; height: 20px; color: var(--ink2); display: grid; }
  @media (prefers-reduced-motion: reduce) { .menu { transition: none; } }
</style>
