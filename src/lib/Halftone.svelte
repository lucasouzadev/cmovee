<script lang="ts">
  import { paintField, paintPhoto } from './halftone';

  // Tela em meio-tom (halftone) que preenche o pai. `src` = foto; sem foto, o globo.
  // `cell` = tamanho do ponto em px de tela (1 = um ponto por pixel). Redesenha só quando algo muda (cor, foto, tamanho), nunca por quadro.
  type Props = { ink: string; src?: string; paper?: string | null; cell?: number; pitch?: number; seed?: number; cx?: number; cy?: number; gain?: number };
  let { ink, src = '', paper = null, cell = 2, pitch = 3, seed = 7, cx = 0.72, cy = 0.5, gain = 1 }: Props = $props();

  let cv = $state<HTMLCanvasElement>();
  // Em tema claro, sem papel próprio, a tinta é escura sobre claro: a foto inverte (sombra = ponto grande).
  let lightNow = $state(typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light');
  $effect(() => {
    const mo = new MutationObserver(() => (lightNow = document.documentElement.dataset.theme === 'light'));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  });
  const dpr = () => Math.min(3, Math.max(1, Math.round(globalThis.devicePixelRatio || 1)));
  let box = $state({ w: 0, h: 0 });
  $effect(() => {
    if (!cv) return;
    // Foto: um pixel do canvas por pixel do APARELHO (antes era por pixel de CSS, e no iPhone 3× o avatar saía borrado).
    const ro = new ResizeObserver(([e]) => { const d = src ? dpr() : 1, w = Math.round(e.contentRect.width * d / cell), h = Math.round(e.contentRect.height * d / cell); if (w !== box.w || h !== box.h) box = { w, h }; });
    ro.observe(cv.parentElement!);
    return () => ro.disconnect();
  });
  $effect(() => {
    const { w, h } = box;
    if (!cv || w < 4 || h < 4) return;
    const c = cv, a = { ink, paper, seed, cx, cy, gain, pitch, invert: lightNow && !paper };
    if (!src) { paintField(c, w, h, a.ink, { seed: a.seed, cx: a.cx, cy: a.cy }); return; }
    let gone = false;
    const img = new Image();
    img.onload = () => { if (!gone) paintPhoto(c, w, h, img, { light: a.ink, dark: a.paper, gain: a.gain, pitch: a.pitch * dpr(), invert: a.invert }); };
    img.src = src;
    return () => { gone = true; };
  });
</script>

<canvas bind:this={cv} aria-hidden="true"></canvas>

<style>canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }</style>
