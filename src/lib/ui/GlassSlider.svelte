<script lang="ts">
  import { glass } from '../glass/action';

  // Controle deslizante de vidro (GlassSlider e RangeSlider da biblioteca, em um só): `lo` sozinho é um slider comum;
  // com `hi` é um intervalo de duas pontas que nunca se cruzam. Arrastar, ou setas (←→ 1 passo, PageUp/Down 6, Home/End).
  // Cada ponta é um `role=slider` com valor, mínimo e máximo; a trilha entre elas acende.
  type Props = { lo: number; hi?: number; min?: number; max?: number; step?: number; label: string; labelHi?: string; format?: (v: number) => string; disabled?: boolean };
  let { lo = $bindable(), hi = $bindable(), min = 0, max = 100, step = 1, label, labelHi = label, format = (v: number) => String(v), disabled = false }: Props = $props();

  let track = $state<HTMLElement>(), drag = $state<'lo' | 'hi' | null>(null);
  const range = $derived(hi !== undefined);
  const pct = (v: number) => ((v - min) / (max - min)) * 100;
  const snap = (v: number) => Math.min(max, Math.max(min, Math.round(v / step) * step));
  function set(which: 'lo' | 'hi', v: number) {
    if (which === 'lo') lo = snap(range ? Math.min(v, hi! - step) : v);
    else hi = snap(Math.max(v, lo + step));
  }
  function at(e: PointerEvent) {
    if (!track || !drag) return;
    const r = track.getBoundingClientRect();
    set(drag, min + ((e.clientX - r.left) / r.width) * (max - min));
  }
  function down(e: PointerEvent, which: 'lo' | 'hi') { if (disabled) return; drag = which; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }
  function key(e: KeyboardEvent, which: 'lo' | 'hi') {
    const v = which === 'lo' ? lo : hi!, big = step * 6;
    const d = { ArrowRight: step, ArrowUp: step, ArrowLeft: -step, ArrowDown: -step, PageUp: big, PageDown: -big }[e.key];
    if (d !== undefined) { e.preventDefault(); set(which, v + d); }
    else if (e.key === 'Home') { e.preventDefault(); set(which, min); }
    else if (e.key === 'End') { e.preventDefault(); set(which, max); }
  }
</script>

<div class="sl" class:off={disabled}>
  <div class="track" bind:this={track} onpointermove={e => drag && at(e)} onpointerup={() => (drag = null)} onpointercancel={() => (drag = null)} role="presentation">
    <i class="fill" style="left:{range ? pct(lo) : 0}%;right:{100 - pct(range ? hi! : lo)}%"></i>
    <button type="button" class="thumb" class:drag={drag === 'lo'} style="left:{pct(lo)}%" role="slider" aria-label={label} aria-valuemin={min} aria-valuemax={range ? hi! - step : max} aria-valuenow={lo} aria-valuetext={format(lo)} {disabled}
      onpointerdown={e => down(e, 'lo')} onkeydown={e => key(e, 'lo')} use:glass={{ tint: 0.3, pull: false, slack: { x: 40, fixedWidth: true } }}></button>
    {#if range}
      <button type="button" class="thumb" class:drag={drag === 'hi'} style="left:{pct(hi!)}%" role="slider" aria-label={labelHi} aria-valuemin={lo + step} aria-valuemax={max} aria-valuenow={hi} aria-valuetext={format(hi!)} {disabled}
        onpointerdown={e => down(e, 'hi')} onkeydown={e => key(e, 'hi')} use:glass={{ tint: 0.3, pull: false, slack: { x: 40, fixedWidth: true } }}></button>
    {/if}
  </div>
</div>

<style>
  .sl { padding: 14px 14px 6px; touch-action: none; }
  .sl.off { opacity: .35; }
  .track { position: relative; height: 6px; border-radius: 3px; background: var(--fill2); }
  .fill { position: absolute; top: 0; bottom: 0; border-radius: 3px; background: var(--home); }
  .thumb { position: absolute; top: 50%; width: 34px; height: 26px; margin: -13px 0 0 -17px; border-radius: 13px; background: #fff; box-shadow: 0 2px 8px #0006, inset 0 0 0 1px rgb(0 0 0 / .08); transition: transform .2s cubic-bezier(.2,1.4,.4,1); touch-action: none; }
  .thumb.drag { transform: scale(1.06); }
  .thumb:focus-visible { outline: 2px solid rgb(var(--w) / .5); outline-offset: 3px; }
</style>
