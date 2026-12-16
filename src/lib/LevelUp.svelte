<script lang="ts">
  import { m as msg } from '../paraglide/messages.js';
  import { onMount } from 'svelte';
  import { titleOf } from './game';

  // Subir de nível é o único momento grande: cobre a tela por alguns segundos, com o número contando,
  // o anel enchendo e faíscas douradas. O resto (XP, missão criada, chegada) é pequeno de propósito.
  let { level, onclose }: { level: number; onclose: () => void } = $props();
  // svelte-ignore state_referenced_locally
  let shown = $state(level - 1);   // começa no nível anterior e conta até o novo
  const RING = 2 * Math.PI * 70;
  let fill = $state(0);
  // Faíscas: posições fixas por nível (sem Math.random na renderização, para não mudar a cada quadro).
  const sparks = Array.from({ length: 26 }, (_, i) => {
    const a = (i / 26) * Math.PI * 2 + (i % 3) * 0.3;
    const r = 120 + ((i * 37) % 90);
    return { x: Math.cos(a) * r, y: Math.sin(a) * r, d: (i % 5) * 60, s: 3 + (i % 4) * 2 };
  });

  onMount(() => {
    navigator.vibrate?.([30, 50, 30, 50, 80]);
    const t1 = setTimeout(() => (fill = 1), 120);
    const t2 = setTimeout(() => (shown = level), 650);
    const t3 = setTimeout(onclose, 4200);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  });

  function pop(_: Element) { return { duration: 520, easing: (t: number) => 1 - Math.pow(1 - t, 3) * Math.cos(t * Math.PI * 0.8), css: (t: number) => `transform: scale(${0.7 + 0.3 * t}); opacity:${t}` }; }
  function fadeBg(_: Element) { return { duration: 350, css: (t: number) => `opacity:${t}` }; }
</script>

<button class="veil" onclick={onclose} transition:fadeBg aria-label={msg.close()}></button>
<div class="card on-dark" role="alertdialog" aria-label={msg.lv_aria({ level })} transition:pop>
  <div class="ring">
    <svg viewBox="0 0 160 160" aria-hidden="true">
      <circle cx="80" cy="80" r="70" class="track" />
      <circle cx="80" cy="80" r="70" class="fill" style="stroke-dasharray:{RING};stroke-dashoffset:{RING * (1 - fill)}" />
    </svg>
    {#key shown}<b class="num">{shown}</b>{/key}
    {#each sparks as s}
      <i class="spark" style="--x:{s.x}px;--y:{s.y}px;--d:{s.d}ms;--s:{s.s}px"></i>
    {/each}
  </div>
  <h2 class="headline"><span>{msg.lv_headline({ level })}</span>{titleOf(level)}</h2>
  <p class="sub">{msg.lv_sub()}</p>
  <button class="btn primary" style="--c:var(--home)" onclick={onclose}>{msg.go_on()}</button>
</div>

<style>
  /* Sem cartão: a tela escurece e o número ocupa o centro. Só a cor do nível (amarelo) e o branco. */
  .veil { position: fixed; inset: 0; z-index: 10; background: #000000e8; cursor: default; }
  .card { position: fixed; z-index: 11; left: 50%; top: 50%; width: min(340px, calc(100vw - 40px)); translate: -50% -52%; text-align: center; }
  .ring { position: relative; width: 168px; height: 168px; margin: 0 auto 28px; display: grid; place-items: center; }
  .ring svg { position: absolute; inset: 0; transform: rotate(-90deg); overflow: visible; }
  circle { fill: none; stroke-width: 4; }
  .track { stroke: rgb(var(--w) / 0.08); }
  .fill { stroke: var(--home); stroke-linecap: round; transition: stroke-dashoffset 1.1s cubic-bezier(.3,.7,.2,1); }
  .num { font-size: 80px; font-weight: 700; letter-spacing: -.05em; font-variant-numeric: tabular-nums; animation: bump .5s cubic-bezier(.2,1.6,.4,1); }
  @keyframes bump { from { transform: scale(.4); opacity: 0; } }
  .spark { position: absolute; left: 50%; top: 50%; width: var(--s); height: var(--s); margin: calc(var(--s) / -2); border-radius: 50%; background: var(--home); opacity: 0;
    animation: burst 1.4s cubic-bezier(.1,.7,.3,1) calc(600ms + var(--d)) both; }
  @keyframes burst { 0% { opacity: 1; transform: translate(0, 0) scale(.4); } 70% { opacity: .9; } 100% { opacity: 0; transform: translate(var(--x), var(--y)) scale(1); } }
  .headline { font-size: 36px; }
  .sub { margin: 12px 0 28px; font-size: 15px; font-weight: 400; color: var(--dim); }
  .btn { width: 100%; }
</style>
