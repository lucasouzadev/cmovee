<script lang="ts">
  import { paintField, paintPhoto } from './dither';

  // Tela tramada (dithering) que preenche o pai. `src` = foto (vira duas tintas); sem foto, o relevo de mapa.
  // `cell` = tamanho do ponto em px de tela. Redesenha só quando algo muda (cor, foto, tamanho), nunca por quadro.
  type Props = { ink: string; src?: string; paper?: string | null; cell?: number; fade?: boolean; seed?: number; cx?: number; cy?: number; gain?: number };
  let { ink, src = '', paper = null, cell = 2, fade = false, seed = 7, cx = 0.72, cy = 0.5, gain = 1 }: Props = $props();

  let cv = $state<HTMLCanvasElement>();
  let box = $state({ w: 0, h: 0 });
  $effect(() => {
    if (!cv) return;
    const ro = new ResizeObserver(([e]) => { const w = Math.round(e.contentRect.width / cell), h = Math.round(e.contentRect.height / cell); if (w !== box.w || h !== box.h) box = { w, h }; });
    ro.observe(cv.parentElement!);
    return () => ro.disconnect();
  });
  $effect(() => {
    const { w, h } = box;
    if (!cv || w < 4 || h < 4) return;
    const c = cv, a = { ink, paper, fade, seed, cx, cy, gain };
    if (!src) { paintField(c, w, h, a.ink, { seed: a.seed, cx: a.cx, cy: a.cy }); return; }
    let gone = false;
    const img = new Image();
    img.onload = () => { if (!gone) paintPhoto(c, w, h, img, { light: a.ink, dark: a.paper, fade: a.fade, gain: a.gain }); };
    img.src = src;
    return () => { gone = true; };
  });
</script>

<canvas bind:this={cv} aria-hidden="true"></canvas>

<style>canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; image-rendering: pixelated; }</style>
