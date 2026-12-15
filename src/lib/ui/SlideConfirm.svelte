<script lang="ts">
  import { m as msg } from '../../paraglide/messages.js';
  // Deslizar para confirmar (GlassSlideToConfirm, em Svelte): para ações que não dá para desfazer sem querer.
  // Arrastar o botão até o fim confirma; soltar antes volta com mola. Teclado: Enter ou espaço no botão confirma.
  let { label, onconfirm, color = '#ff6b5a' }: { label: string; onconfirm: () => void; color?: string } = $props();

  let track = $state<HTMLElement>(), knob = $state<HTMLElement>();
  let x = $state(0), drag = $state<{ x0: number; max: number } | null>(null), done = $state(false);
  const max = () => (track && knob ? track.clientWidth - knob.offsetWidth - 8 : 1);
  const k = $derived(x / Math.max(1, max()));

  function down(e: PointerEvent) { if (done) return; drag = { x0: e.clientX - x, max: max() }; knob?.setPointerCapture(e.pointerId); }
  function move(e: PointerEvent) { if (drag) x = Math.min(drag.max, Math.max(0, e.clientX - drag.x0)); }
  function up() {
    if (!drag) return;
    const end = x >= drag.max * 0.9; drag = null;
    if (end) finish(); else x = 0;
  }
  function finish() { x = max(); done = true; setTimeout(onconfirm, 180); }
</script>

<div class="slide" bind:this={track} style="--c:{color};--k:{k}" class:dragging={drag !== null}>
  <span class="text" aria-hidden="true">{label}</span>
  <button bind:this={knob} class="knob" style="transform:translateX({x}px)" aria-label={msg.slide_aria({ label })}
    onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}
    onkeydown={e => { if ((e.key === 'Enter' || e.key === ' ') && !done) { e.preventDefault(); finish(); } }}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d={done ? 'M5 12.5l4.5 4.5L19 7.5' : 'M9 6l6 6-6 6'} /></svg>
  </button>
</div>

<style>
  .slide { position: relative; height: 56px; border-radius: 28px; padding: 4px; touch-action: none; user-select: none; -webkit-user-select: none;
    background: color-mix(in srgb, var(--c) calc(14% + var(--k) * 40%), rgb(var(--w) / 0.05)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c) 35%, transparent); }
  .text { position: absolute; inset: 0; display: grid; place-items: center; padding: 0 60px; text-align: center; white-space: nowrap; font-size: 15px; font-weight: 600; color: var(--c);
    opacity: calc(1 - var(--k) * 1.4); pointer-events: none;
    background: linear-gradient(90deg, var(--c) 40%, #fff 50%, var(--c) 60%) 0 0 / 300% 100%; -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
    animation: shine 2.4s linear infinite; }
  @keyframes shine { from { background-position: 100% 0; } to { background-position: -50% 0; } }
  .knob { position: relative; z-index: 1; width: 48px; height: 48px; border-radius: 24px; display: grid; place-items: center; cursor: grab;
    background: radial-gradient(120% 90% at 50% 15%, #fff, #e8e8e8 55%, #cfcfcf); color: #111; box-shadow: 0 3px 10px #0007;
    transition: transform .45s cubic-bezier(.3,1.4,.4,1), width .2s; }
  .dragging .knob { transition: width .2s; cursor: grabbing; width: 56px; }
  .knob svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
  .knob:focus-visible { outline: 2px solid rgb(var(--w) / 0.5); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) { .text { animation: none; -webkit-text-fill-color: var(--c); } .knob { transition: none; } }
</style>
