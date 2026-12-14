<script lang="ts">
  import Morph from './Morph.svelte';

  // Contador (GlassCounter da biblioteca): ao aparecer, o número sobe de 0 até o valor, e a cada mudança depois ele
  // rola até o novo (os dígitos giram no Morph). Leitores de tela ouvem só o valor final, nunca os passos.
  let { value, ms = 700 }: { value: number; ms?: number } = $props();
  const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let shown = $state(0);
  $effect(() => {
    const to = value, from = shown;
    if (still || from === to) { shown = to; return; }
    const t0 = performance.now();
    let raf = requestAnimationFrame(function step(t) {
      const k = Math.min(1, (t - t0) / ms);
      shown = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(raf);
  });
</script>

<span role="img" aria-label={String(value)}><span aria-hidden="true"><Morph text={String(shown)} /></span></span>
