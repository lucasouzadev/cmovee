<script lang="ts">
  import type { Snippet } from 'svelte';
  import { glass } from '../glass/action';

  // Painel que brota de um ponto (GlassPopover da biblioteca, em Svelte): escala a partir da base, em vidro. Um véu transparente
  // fecha ao toque fora; Esc fecha. `style` posiciona (fixed) e `origin` diz de onde ele cresce.
  // O vidro do painel não puxa nem incha ao toque: ele mexe em `translate`/`scale` do elemento, e quem centra com `translate` perdia o lugar (o painel "fugia").
  type Props = { open: boolean; label: string; onclose: () => void; children: Snippet; style?: string; origin?: string; tone?: Record<string, unknown>; backdrop?: string };
  let { open, label, onclose, children, style = '', origin = '50% 100%', tone, backdrop = 'main' }: Props = $props();
  const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function sprout(_: Element) { return { duration: still ? 0 : 340, easing: (t: number) => 1 - Math.pow(1 - t, 3), css: (t: number) => `transform:scale(${.4 + .6 * t}, ${.25 + .75 * t});opacity:${Math.min(1, t * 1.8)}` }; }
  function key(e: KeyboardEvent) { if (open && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onclose(); } }
</script>

<svelte:window onkeydowncapture={key} />
{#if open}
  <button class="scrim" tabindex="-1" aria-label={label} onclick={onclose}></button>
  <div class="pop" role="dialog" aria-label={label} {style} style:transform-origin={origin} transition:sprout use:glass={{ tint: 0.24, optics: tone, backdrop, pull: false, swell: false }}>
    {@render children()}
  </div>
{/if}

<style>
  .scrim { position: fixed; inset: 0; z-index: 1; background: transparent; cursor: default; }
  .pop { position: fixed; z-index: 2; padding: 8px; border-radius: 29px; background: var(--surf); box-shadow: inset 0 0 0 1px var(--line); }
</style>
