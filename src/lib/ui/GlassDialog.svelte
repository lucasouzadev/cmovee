<script lang="ts">
  import { glass } from '../glass/action';
  import { onMount } from 'svelte';

  // Diálogo de vidro (GlassDialog da biblioteca, em Svelte): a página escurece, o painel brota do meio com mola e some mais rápido
  // do que entrou. Para o que pede uma decisão: foco preso nos botões, Esc cancela, toque fora cancela, foco volta a quem abriu.
  // `destructive` pinta a ação principal de vermelho. Os botões ficam empilhados: principal em cima, cancelar embaixo.
  type Props = { title: string; body?: string; confirm: string; cancel: string; destructive?: boolean; onconfirm: () => void; oncancel: () => void };
  let { title, body = '', confirm, cancel, destructive = false, onconfirm, oncancel }: Props = $props();

  const id = `gd-${Math.random().toString(36).slice(2, 8)}`;
  let pane = $state<HTMLElement>(), back: HTMLElement | null = null;
  onMount(() => {
    back = document.activeElement as HTMLElement | null;
    queueMicrotask(() => pane?.querySelector<HTMLElement>('[data-cancel]')?.focus());
    return () => back?.focus?.();
  });
  function key(e: KeyboardEvent) {
    if (e.key === 'Escape' || (e.metaKey && e.key === '.')) { e.preventDefault(); e.stopPropagation(); oncancel(); return; }
    if (e.key !== 'Tab' || !pane) return;
    const f = [...pane.querySelectorAll<HTMLElement>('button')];
    const i = f.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
  }
  // Entra com mola (passa um pouco do ponto e assenta); sai rápido, sem mola.
  const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function pop(_: Element, o: { out?: boolean } = {}) {
    if (still) return { duration: 0 };
    return o.out
      ? { duration: 150, css: (t: number) => `transform:scale(${0.97 + 0.03 * t});opacity:${t}` }
      : { duration: 600, easing: (t: number) => 1 - Math.exp(-7 * t) * Math.cos(t * 9.5), css: (t: number) => `transform:scale(${0.92 + 0.08 * t});opacity:${Math.min(1, t * 5)}` };
  }
  function fade(_: Element, o: { out?: boolean } = {}) { return { duration: o.out ? 150 : 200, css: (t: number) => `opacity:${t}` }; }
</script>

<svelte:window onkeydowncapture={key} />
<button class="dim" data-glass-skip tabindex="-1" aria-label={cancel} onclick={oncancel} in:fade out:fade={{ out: true }}></button>
<div class="wrap" aria-hidden="false">
  <div class="pane" role="alertdialog" aria-modal="true" aria-labelledby="{id}-t" aria-describedby={body ? `${id}-d` : undefined} bind:this={pane}
    use:glass={{ tint: 0.6, blur: 10, backdrop: 'main' }} in:pop out:pop={{ out: true }}>
    <h2 id="{id}-t">{title}</h2>
    {#if body}<p id="{id}-d">{body}</p>{/if}
    <div class="foot">
      <button class="main" class:destructive onclick={onconfirm}>{confirm}</button>
      <button class="quiet" data-cancel onclick={oncancel}>{cancel}</button>
    </div>
  </div>
</div>

<style>
  .dim { position: fixed; inset: 0; z-index: 40; background: rgb(0 0 0 / 0.38); cursor: default; }
  .wrap { position: fixed; inset: 0; z-index: 41; display: grid; place-items: center; padding: 20px; pointer-events: none; }
  .pane { pointer-events: auto; width: min(320px, 100%); padding: 24px 22px 14px; border-radius: 38px; display: grid; gap: 8px; text-align: center; background: var(--surf); box-shadow: inset 0 0 0 1px var(--line); color: var(--ink); }
  h2 { margin: 0; font-size: 19px; font-weight: 700; letter-spacing: -.02em; }
  p { margin: 0; font-size: 14px; line-height: 1.4; color: var(--dim); }
  .foot { display: grid; gap: 6px; margin-top: 14px; }
  /* Raio dos botões = 38 do painel − 22 de folga + o que falta para a cápsula: cápsula de 48px. */
  .foot button { height: 48px; border-radius: 24px; font-size: 16px; font-weight: 600; letter-spacing: -.01em; }
  .main { background: var(--fill2); color: var(--ink); }
  .main.destructive { color: var(--bad); }
  .quiet { color: var(--dim); }
  .foot button:focus-visible { outline: 2px solid rgb(var(--w) / .5); outline-offset: -2px; }
  .foot button:active { transform: scale(.97); }
</style>
