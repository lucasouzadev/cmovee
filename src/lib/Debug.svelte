<script lang="ts">
  // Diagnóstico do rumo (só com ?debug=1). Mede o sensor cru contra o curso do GPS (direção em que você anda de verdade).
  // Tem ouvintes próprios: não mexe no fluxo normal do app.
  import { onMount } from 'svelte';
  import { bearingTo, delta, distTo, norm, toMeters, type Fix } from './geo';

  import type { Bias } from './bias';
  let { target, bias }: { target: number; bias: Bias } = $props();

  type Ori = DeviceOrientationEvent & { webkitCompassHeading?: number; webkitCompassAccuracy?: number };
  let ori = $state({ web: NaN, acc: NaN, alpha: NaN, beta: NaN, gamma: NaN, abs: false });
  let gps = $state({ course: NaN, speed: NaN, mine: NaN, acc: NaN, n: 0 });
  let diffs = $state<number[]>([]);
  const screenAngle = $state(screen.orientation?.angle ?? NaN);

  // Rumo do aparelho como o app o lê (mesma regra de heading.ts, sem somar o ângulo da tela).
  const raw = $derived(Number.isFinite(ori.web) && ori.web >= 0 ? ori.web : Number.isFinite(ori.alpha) && ori.abs ? norm(360 - ori.alpha) : NaN);
  const mean = $derived.by(() => {
    if (!diffs.length) return NaN;
    const x = diffs.reduce((a, d) => a + Math.cos((d * Math.PI) / 180), 0), y = diffs.reduce((a, d) => a + Math.sin((d * Math.PI) / 180), 0);
    return (Math.atan2(y, x) * 180) / Math.PI;
  });
  const spread = $derived(diffs.length > 2 ? Math.max(...diffs.map(d => Math.abs(delta(mean, d)))) : NaN);

  const f = (n: number, d = 0) => (Number.isFinite(n) ? n.toFixed(d) : '–');
  const verdict = $derived.by(() => {
    if (diffs.length < 4) return 'ande em linha reta ~30 m com o celular na mão';
    if (spread > 45) return 'diferença varia muito: depende de como segura o celular';
    const m = Math.abs(mean);
    return m < 25 ? 'rumo OK (diferença pequena)' : m > 155 ? 'RUMO INVERTIDO (~180°)' : `rumo torto em ${f(mean)}°`;
  });

  onMount(() => {
    const name = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
    const onOri = (e: Event) => {
      const o = e as Ori;
      ori = { web: o.webkitCompassHeading ?? NaN, acc: o.webkitCompassAccuracy ?? NaN, alpha: o.alpha ?? NaN, beta: o.beta ?? NaN, gamma: o.gamma ?? NaN, abs: !!o.absolute };
    };
    window.addEventListener(name, onOri);
    let last: Fix | null = null;
    const id = navigator.geolocation?.watchPosition(p => {
      const here = { lat: p.coords.latitude, lon: p.coords.longitude };
      let mine = NaN;
      if (last && distTo(toMeters(here, last), { x: 0, y: 0 }) >= 5) { mine = bearingTo({ x: 0, y: 0 }, toMeters(here, last)); last = here; }   // toMeters(here, last) = vetor de `last` até `here`
      else if (!last) last = here;
      const course = p.coords.heading ?? NaN, speed = p.coords.speed ?? NaN;
      gps = { course, speed, mine: Number.isFinite(mine) ? mine : gps.mine, acc: p.coords.accuracy, n: gps.n + 1 };
      const truth = Number.isFinite(course) && speed >= 1 ? course : mine;
      if (Number.isFinite(truth) && Number.isFinite(raw)) diffs = [...diffs.slice(-11), delta(truth, raw)];
    }, undefined, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
    return () => { window.removeEventListener(name, onOri); if (id !== undefined) navigator.geolocation.clearWatch(id); };
  });
</script>

<pre class="dbg" aria-hidden="true">rumo do app (target)  {f(target)}°
sensor cru            {f(raw)}°   (webkit {f(ori.web)} · alpha {f(ori.alpha)} · abs {ori.abs ? 'sim' : 'não'})
precisão da bússola   {f(ori.acc)}°
inclinação beta/gamma {f(ori.beta)} / {f(ori.gamma)}
ângulo da tela        {f(screenAngle)}
GPS curso / vel       {f(gps.course)}° / {f(gps.speed, 1)} m/s   (n={gps.n}, ±{f(gps.acc)} m)
curso pelos pontos    {f(gps.mine)}°
diferença sensor−GPS  {f(mean)}°  (variação ±{f(spread)}°)
correção aplicada     {f(bias.off, 1)}°  ({bias.n} leituras em movimento)
→ {verdict}</pre>

<style>
  .dbg { position: fixed; left: 6px; right: 6px; bottom: calc(6px + env(safe-area-inset-bottom)); z-index: 99; margin: 0; padding: 8px 10px; border-radius: 12px; pointer-events: none;
    background: #000000d9; color: #9dff9d; font: 10.5px/1.45 ui-monospace, Menlo, monospace; white-space: pre-wrap; }
</style>
