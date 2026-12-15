<script module lang="ts">
  import { m as msg } from '../paraglide/messages.js';
  export type Note = { id: number; title: string; body?: string; icon?: string; color?: string; xp?: number; undo?: () => void };
</script>

<script lang="ts">
  import Icon from './Icon.svelte';

  // Aviso no jeito de uma notificação do iOS: cai do topo, vidro, ícone do app, título, texto e "agora".
  // Some sozinho, ou arrastando para cima. Um toque na ação (Desfazer) age sem fechar antes.
  // depth: 0 = o da frente; os de trás aparecem por baixo dele, menores (a pilha de notificações do iOS).
  let { note, depth = 0, onclose }: { note: Note; depth?: number; onclose: () => void } = $props();

  let dy = $state(0), drag = $state<number | null>(null);
  function down(e: PointerEvent) {
    if ((e.target as HTMLElement).closest('button')) return;
    drag = e.clientY; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) { if (drag !== null) { const d = e.clientY - drag; dy = d < 0 ? d : d * 0.25; } }
  function up() { if (drag === null) return; drag = null; if (dy < -40) onclose(); else dy = 0; }

  function drop(_: Element) {
    return { duration: 520, easing: (t: number) => 1 - Math.pow(1 - t, 3) * Math.cos(t * Math.PI * 0.9),
      css: (t: number) => `transform: translateY(${(1 - t) * -140}%) scale(${0.9 + 0.1 * t}); opacity:${Math.min(1, t * 3)}` };
  }
  function lift(_: Element) {
    return { duration: 280, css: (t: number) => `transform: translateY(calc(${(1 - t) * -130}% + ${t * dy}px)) scale(${0.94 + 0.06 * t}); opacity:${t}` };
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="notice" data-glass-skip role="status" aria-live="polite" in:drop out:lift class:back={depth > 0} style:--d={depth} inert={depth > 0} style:transform={dy ? `translateY(${dy}px)` : undefined} class:moving={drag !== null}
  onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
  <i class="app" style="--c:{note.color ?? 'var(--home)'}"><Icon d={note.icon} name={note.icon ? undefined : 'compass'} /></i>
  <div class="txt">
    <p class="top"><b>{note.title}</b><time>agora</time></p>
    {#if note.body || note.xp}
      <p class="body">{#if note.xp}<em>+{note.xp} XP</em>{/if}{note.body ?? ''}</p>
    {/if}
  </div>
  {#if note.undo}<button onclick={() => { note.undo?.(); onclose(); }}>{msg.undo()}</button>{/if}
</div>

<style>
  /* Aviso acompanha o tema: escuro no escuro, claro no claro (texto e fundo sempre contrastam). */
  .notice { --nb: #2a2a2ac4; --nb2: #3a3a3ad8; --em: var(--home); }
  :global(:root[data-theme='light']) .notice { --nb: #fbfbfaec; --nb2: #ececeaf0; --em: #8a6a00; }
  .notice { position: fixed; top: calc(8px + env(safe-area-inset-top)); left: 8px; right: 8px; max-width: 440px; margin: 0 auto;
    display: grid; grid-template-columns: 38px 1fr auto; align-items: center; gap: 12px; padding: 12px 12px 12px 14px; border-radius: 24px;
    background: var(--nb); -webkit-backdrop-filter: blur(30px) saturate(1.8); backdrop-filter: blur(30px) saturate(1.8);
    box-shadow: 0 10px 30px #0006, 0 0 0 1px rgb(var(--w) / .08); touch-action: none; cursor: grab; transition: transform .3s cubic-bezier(.2,.8,.2,1), translate .4s cubic-bezier(.3,1.3,.4,1), scale .4s cubic-bezier(.3,1.3,.4,1), opacity .3s;
    z-index: calc(9 - var(--d, 0)); translate: 0 calc(var(--d, 0) * 14px); scale: calc(1 - var(--d, 0) * .06); }
  /* Os de trás: só a borda de baixo aparece, sem texto competindo com o da frente. */
  .notice.back { opacity: calc(1 - var(--d) * .25); pointer-events: none; background: var(--nb2); }
  .notice.back > * { opacity: 0; transition: opacity .2s; }
  .notice.moving { transition: none; }
  /* Ícone como app do iOS: quadrado na cor do lugar, desenho escuro. */
  .app { width: 38px; height: 38px; padding: 8px; border-radius: 10px; color: #111; background: var(--c); }
  .txt { min-width: 0; }
  .top { display: flex; align-items: baseline; gap: 8px; }
  .top b { flex: 1; min-width: 0; font-size: 15px; font-weight: 600; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  time { flex: none; font-size: 12px; font-weight: 400; color: var(--dim); }
  .body { margin-top: 1px; font-size: 14px; font-weight: 400; color: var(--ink2); line-height: 1.3; }
  em { font-style: normal; font-weight: 600; color: var(--em); margin-right: 6px; font-variant-numeric: tabular-nums; }
  button { min-height: 34px; padding: 0 14px; border-radius: 17px; background: rgb(var(--w) / 0.12); font-size: 14px; font-weight: 600; }
</style>
