<script lang="ts">
  import { glass } from '../glass/action';
  import Morph from './Morph.svelte';

  // Botão de uma ação assíncrona (GlassActionButton da biblioteca, em Svelte): parado → pendente → sucesso (✓ se desenhando) ou erro.
  // `onaction` devolve uma Promise; `true` ou nada = sucesso, `false` ou exceção = erro. Toque durante o trabalho é ignorado.
  // `resetKey` muda → volta ao parado (ex.: o dado que se enviava mudou). `resetAfter` (ms) volta sozinho depois do sucesso.
  type Props = { label: string; pending: string; done: string; failed: string; onaction: () => Promise<boolean | void>; resetKey?: unknown; resetAfter?: number; disabled?: boolean };
  let { label, pending, done, failed, onaction, resetKey, resetAfter = 0, disabled = false }: Props = $props();

  let phase = $state<'idle' | 'pending' | 'success' | 'error'>('idle'), run = 0, pulse = $state(false);
  $effect(() => { void resetKey; run++; phase = 'idle'; });
  async function press() {
    if (phase === 'pending' || phase === 'success' || disabled) return;
    const mine = ++run; phase = 'pending';
    let ok = true;
    try { ok = (await onaction()) !== false; } catch { ok = false; }
    if (mine !== run) return;   // resultado velho: o botão já foi zerado
    phase = ok ? 'success' : 'error';
    if (ok) { pulse = true; setTimeout(() => (pulse = false), 600); if (resetAfter) setTimeout(() => { if (mine === run) phase = 'idle'; }, resetAfter); }
  }
  const text = $derived(phase === 'pending' ? pending : phase === 'success' ? done : phase === 'error' ? failed : label);
</script>

<button type="button" class="act" class:pulse class:ok={phase === 'success'} class:bad={phase === 'error'} aria-busy={phase === 'pending'} aria-disabled={phase === 'pending' || phase === 'success'}
  {disabled} onclick={press} use:glass={{ tint: 0.2 }}>
  <span class="ico" aria-hidden="true">
    {#if phase === 'pending'}<svg class="spin" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" /></svg>
    {:else if phase === 'success'}<svg viewBox="0 0 24 24"><path class="draw" d="M5 12.5l4.5 4.5L19 7.5" /></svg>
    {:else}<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6" /></svg>{/if}
  </span>
  <span class="txt"><Morph {text} /></span>
  <span class="sr" role="status">{phase === 'idle' ? '' : text}</span>
</button>

<style>
  .act { position: relative; display: inline-flex; align-items: center; justify-content: center; gap: 10px; width: 100%; min-height: 48px; padding: 0 22px 0 16px; border-radius: 24px; background: var(--fill2); color: var(--ink); font-size: 15px; font-weight: 600; letter-spacing: -.01em; transition: transform .2s cubic-bezier(.2,1.4,.4,1), color .3s; }
  .act:active { transform: scale(.97); }
  .act:focus-visible { outline: 2px solid rgb(var(--w) / .5); outline-offset: 2px; }
  .act.ok { color: var(--home-ink); }
  .act.bad { color: var(--bad); }
  .act.pulse { animation: swell .6s cubic-bezier(.2,1.3,.4,1); }
  @keyframes swell { 40% { transform: scale(1.04); } }
  .ico { width: 22px; height: 22px; flex: none; }
  .ico svg { width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
  .spin { animation: turn .8s linear infinite; }
  .spin circle { stroke-dasharray: 30 60; }
  @keyframes turn { to { transform: rotate(360deg); } }
  .draw { stroke-dasharray: 24; stroke-dashoffset: 24; animation: draw .4s .05s ease-out forwards; }
  @keyframes draw { to { stroke-dashoffset: 0; } }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  @media (prefers-reduced-motion: reduce) { .spin, .act.pulse { animation: none; } .draw { animation: none; stroke-dashoffset: 0; } }
</style>
