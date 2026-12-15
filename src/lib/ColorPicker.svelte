<script lang="ts">
  import { untrack } from 'svelte';
  import { m as msg } from '../paraglide/messages.js';
  // Escolher cor (sub-folha): 12 cores que funcionam no escuro + roda de cores de vidro (GlassColorPicker: matiz pelo ângulo,
  // intensidade pela distância do centro) no lugar do seletor do sistema. Arrastar escolhe; setas ajustam (←→ matiz, ↑↓ intensidade).
  let { current, onpick }: { current: string; onpick: (c: string) => void } = $props();
  const SWATCHES = ['#ffd00d', '#ff9f2e', '#ff7a59', '#ff5a5a', '#ff3c82', '#d66bff', '#b98cff', '#7aa2ff', '#4aa8ff', '#2fd0c8', '#28e882', '#d0d0d0'];

  // HSV com brilho cheio: no escuro, cor viva lê melhor.
  const toHex = (h: number, s: number) => {
    const f = (n: number) => { const k = (n + h / 60) % 6; return Math.round(255 * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)))); };
    return '#' + [f(5), f(3), f(1)].map(v => v.toString(16).padStart(2, '0')).join('');
  };
  const fromHex = (hex: string): [number, number] => {
    const n = parseInt(hex.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    const h = d === 0 ? 0 : mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, mx === 0 ? 0 : d / mx];
  };
  let [hue, sat] = $state(untrack(() => fromHex(current)));
  let wheel = $state<HTMLElement>(), drag = false;
  const hex = $derived(toHex(hue, sat));
  function at(e: PointerEvent) {
    if (!wheel) return;
    const r = wheel.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    hue = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
    sat = Math.min(1, Math.hypot(dx, dy) / (r.width / 2));
  }
  const down = (e: PointerEvent) => { drag = true; wheel?.setPointerCapture(e.pointerId); at(e); };
  const move = (e: PointerEvent) => { if (drag) at(e); };
  const up = () => { if (drag) { drag = false; onpick(hex); } };
  function key(e: KeyboardEvent) {
    const d = { ArrowLeft: [-6, 0], ArrowRight: [6, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] }[e.key];
    if (d) { e.preventDefault(); hue = (hue + d[0] + 360) % 360; sat = Math.min(1, Math.max(0, sat + d[1])); }
    else if (e.key === 'Enter') { e.preventDefault(); onpick(hex); }
  }
</script>

<div class="colors" role="radiogroup" aria-label={msg.color_aria()}>
  {#each SWATCHES as c}
    <button role="radio" aria-checked={current === c} class:on={current === c} style="--s:{c}" onclick={() => onpick(c)} aria-label={c}></button>
  {/each}
</div>
<div class="custom">
  <div class="wheel" bind:this={wheel} role="slider" tabindex="0" aria-label={msg.color_wheel()} aria-valuetext={msg.color_hex({ hex })} aria-valuenow={Math.round(hue)} aria-valuemin="0" aria-valuemax="360"
    onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onkeydown={key}>
    <i class="knob" style="left:{50 + Math.cos(hue * Math.PI / 180) * sat * 50}%;top:{50 + Math.sin(hue * Math.PI / 180) * sat * 50}%;--k:{hex}"></i>
  </div>
  <p><i class="dot" style="background:{hex}"></i><b>{msg.color_other()}</b><small>{hex}</small></p>
</div>

<style>
  .colors { display: grid; grid-template-columns: repeat(6, 1fr); gap: 14px; padding: 8px 4px 18px; }
  .colors button { aspect-ratio: 1; border-radius: 50%; background: var(--s); box-shadow: 0 0 0 3px transparent; transition: box-shadow .15s, transform .15s; }
  .colors button.on { box-shadow: 0 0 0 3px #1d1d1d, 0 0 0 5px var(--s); transform: scale(.9); }
  .custom { display: grid; justify-items: center; gap: 10px; padding: 6px 0 10px; }
  /* Vermelho (0°) à direita, girando no sentido horário: o mesmo ângulo da conta (atan2 com y para baixo). */
  .wheel { position: relative; width: min(240px, 100%); aspect-ratio: 1; border-radius: 50%; touch-action: none; cursor: crosshair; outline: 0;
    background: radial-gradient(closest-side, #fff, #fff0), conic-gradient(from 90deg, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00); box-shadow: inset 0 0 0 1px rgb(var(--w) / .14), 0 8px 24px #0004; }
  .wheel:focus-visible { box-shadow: inset 0 0 0 1px rgb(var(--w) / .14), 0 0 0 3px rgb(var(--w) / .4); }
  .knob { position: absolute; width: 28px; height: 28px; margin: -14px 0 0 -14px; border-radius: 50%; background: var(--k); box-shadow: 0 0 0 3px #fff, 0 2px 8px #0008; pointer-events: none; }
  p { display: flex; align-items: center; gap: 10px; margin: 0; color: var(--ink); font-size: 15px; }
  p small { color: var(--dim); font-variant-numeric: tabular-nums; }
  .dot { width: 22px; height: 22px; border-radius: 50%; }
</style>
