<script lang="ts">
  import { m as msg } from '../paraglide/messages.js';
  import { onMount, type Snippet } from 'svelte';
  import type { createCity as Create } from './city';
  import type { Area } from './osm';
  import { delta, distTo, follow, glide, LAG, SMOOTH, type Pos } from './geo';
  import Icon from './Icon.svelte';
  import { watchTilt } from './heading';
  import { glassDirty } from './glass/dirty';
  import { arcSpan, HERE, type Located, type Mission } from './missions';
  import { arcGlow } from './tint';

  // missions vazio = lugar salvo sem missão: aparece apagado, sem arco (para você ver que ele existe).
  export type Spot = { place: Located; missions: Mission[]; locked: boolean };
  type Props = {
    spots: Spot[]; area: Area | null; areaPos: Pos; me: Pos; path: Pos[] | null; route: Located | null; now: number; target: number; heading: number; live: boolean; hint: [string, string]; children?: Snippet; pop?: { id: string; n: number } | null; pulse?: number; sun?: number;
    /** Mapa expandido aberto por cima: o rumo continua andando (o mapa usa), mas a cena 3D para de desenhar. */
    paused?: boolean;
    bright?: boolean;
    onturn: (deg: number) => void; ondrag: () => void; ontap: () => void; onpick: (s: Spot) => void; onexpand: () => void;
  };
  let { spots, area, areaPos, me, path, route, now, target, heading = $bindable(), live, hint, children, pop = null, pulse = 0, sun = 0, paused = false, bright = false, onturn, ondrag, ontap, onpick, onexpand }: Props = $props();

  // Coordenadas medidas no vídeo de referência: quadro 1170 × 1234, disco em (585, 590).
  const W = 1170, H = 1234, CX = 585, CY = 590, R = 403;
  const TICKS = 48;

  let lagged = $state(0); // rumo atrasado dos ícones
  let canvas: HTMLCanvasElement, disc: HTMLDivElement;
  let city: ReturnType<typeof Create> | undefined;
  let ready = $state(false);
  // Bairro novo (ou volta ao exemplo): reconstrói a cena uma vez.
  // Com o mapa aberto por cima, a troca de bairro espera: ninguém vê, e reconstruir agora pesaria no mapa.
  let built: Area | null | undefined;
  let tone: boolean | undefined;
  $effect(() => { if (ready && tone !== bright) { tone = bright; city?.setTheme(bright); } });
  $effect(() => { if (ready && !paused && area !== built) { built = area; city?.setArea(area); } });
  // Onde estou desenhado: desliza até a medida do GPS em vez de pular (ver glide).
  let shown: Pos = { x: 0, y: 0 };   // vira a posição real quando a cena nasce (onMount)

  const at = (deg: number, r: number) => {
    const a = (deg * Math.PI) / 180;
    return { x: CX + Math.sin(a) * r, y: CY - Math.cos(a) * r };
  };
  const arc = (mid: number, span: number, r: number) => {
    const a = at(mid - span / 2, r), b = at(mid + span / 2, r);
    return `M${a.x} ${a.y}A${r} ${r} 0 0 1 ${b.x} ${b.y}`;
  };
  // Rota pelas ruas (o que falta andar), projetada pela mesma câmera da cidade do disco: a linha cai em cima das ruas 3D.
  // O resultado vem em px do canvas e é levado para o desenho (viewBox W×H) pela posição do canvas dentro da camada.
  let roadPts = $state(''), over = $state<SVGSVGElement>();
  // Onde o canvas fica dentro da camada: medido só quando o tamanho muda. Ler getBoundingClientRect a cada quadro forçava
  // o navegador a refazer o layout em todo giro (era parte da "lentidão" da linha no celular).
  let rel = { x: 0, y: 0, k: 1 };
  function measureRoad() {
    if (!over || !canvas) return;
    const o = over.getBoundingClientRect(), c = canvas.getBoundingClientRect();
    rel = { x: c.left - o.left, y: c.top - o.top, k: W / (o.width || W) };
  }
  $effect(() => {
    if (!over) return;
    const ro = new ResizeObserver(() => { measureRoad(); drawRoad(); });
    ro.observe(over); if (canvas) ro.observe(canvas);
    return () => ro.disconnect();
  });
  function drawRoad() {
    if (!city || !over || !path || path.length < 2) { if (roadPts) roadPts = ''; return; }
    let out = '';
    for (const p of path) { const q = city.project(p.x, p.y); if (q.front) out += `${((rel.x + q.x) * rel.k).toFixed(1)},${((rel.y + q.y) * rel.k).toFixed(1)} `; }
    if (out !== roadPts) roadPts = out;
  }
  $effect(() => { void path; void ready; measureRoad(); drawRoad(); });
  // Lugares onde estou: ícones lado a lado logo abaixo da seta, sem arco nem linha.
  const hereSpots = $derived(spots.filter(s => s.place.distance <= HERE));
  const farSpots = $derived(spots.filter(s => s.place.distance > HERE));
  const hereAt = (s: Spot) => ({ x: CX + (hereSpots.indexOf(s) - (hereSpots.length - 1) / 2) * 84, y: CY + 128 });
  const soonest = (s: Spot) => Math.min(...s.missions.map(m => m.due));
  // Linha-guia: o lugar que você segue; sem seguir nada, o lugar com a missão mais urgente (mais clara).
  const guide = $derived(route ?? farSpots.filter(s => s.missions.length && !s.locked).sort((a, b) => soonest(a) - soonest(b))[0]?.place ?? null);
  // Botão do mapa: uma pílula que é um pedaço de arco, colada na curva da bússola (de 124° a 156°, fora das letras).
  const MAP_R = 506, MAP_A = 128, MAP_B = 152;
  const arcAt = (r: number, a0 = MAP_A, a1 = MAP_B) => { const a = at(a0, r), b = at(a1, r); return `M${a.x} ${a.y}A${r} ${r} 0 0 1 ${b.x} ${b.y}`; };
  const mapArc = arcAt(MAP_R);
  // Texto num arco de baixo: o caminho vai da direita para a esquerda, senão as letras ficam de cabeça para baixo.
  const mapText = (() => { const a = at(MAP_B, MAP_R), b = at(MAP_A, MAP_R); return `M${a.x} ${a.y}A${MAP_R} ${MAP_R} 0 0 0 ${b.x} ${b.y}`; })();

  // Cores dos pins refletidas no botão do mapa: cada pin com missão ilumina o trecho do arco mais perto dele.
  const mapGlow = $derived(arcGlow(spots.filter(s => s.missions.length).map(s => {
    const d = ((s.place.bearing - lagged - (MAP_A + MAP_B) / 2 + 540) % 360) - 180;
    return { color: s.place.color, d };
  }), MAP_B - MAP_A));
  const mapEnds = (() => { const a = at(MAP_A, MAP_R), b = at(MAP_B, MAP_R); return { x1: a.x, y1: a.y, x2: b.x, y2: b.y }; })();

  onMount(() => {
    const ro = new ResizeObserver(() => city?.resize(canvas.clientWidth));
    ro.observe(canvas);
    let gone = false;
    // Three.js carrega à parte: a bússola já responde antes, e sobrevive sem WebGL.
    import('./city').then(({ createCity }) => {
      if (gone) return;
      city = createCity(canvas);
      city.resize(canvas.clientWidth);
      shown = { x: areaPos.x, y: areaPos.y };
      city.frame(heading, 0, shown, light());
      ready = true;
    }).catch(() => {});

    const still = matchMedia('(prefers-reduced-motion:reduce)');
    // Inclinar o celular move o reflexo, como luz batendo no vidro. Suavizado para não tremer.
    const unTilt = watchTilt((x, y) => { want = [x, y]; });
    let last = performance.now(), drawn = 0, raf = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      const turning = Math.abs(delta(heading, target)) > 0.05;
      if (turning) heading = still.matches ? target : follow(heading, target, dt, live ? SMOOTH : 0.09);
      if (Math.abs(delta(lagged, heading)) > 0.05) lagged = still.matches ? heading : follow(lagged, heading, dt, LAG);
      // Girando: todo quadro. Parado: ~20 por segundo, só para a poeira, e poupa bateria.
      if (paused) return;
      if (!still.matches) { tilt = [tilt[0] + (want[0] - tilt[0]) * Math.min(1, dt * 4), tilt[1] + (want[1] - tilt[1]) * Math.min(1, dt * 4)]; }
      const moving = distTo(shown, areaPos) > 0.05;
      if (moving) shown = still.matches ? { x: areaPos.x, y: areaPos.y } : glide(shown, areaPos, dt);
      if (turning || moving || (!still.matches && t - drawn > 50)) { city?.frame(heading, still.matches ? 0 : t / 1000, shown, light()); drawn = t; if (turning || moving) drawRoad(); }
      // Só giro e deslocamento sujam o vidro; a poeira sozinha não vale uma foto nova.
      if (city && (turning || moving)) glassDirty(canvas);
    };
    raf = requestAnimationFrame(loop);
    return () => { gone = true; cancelAnimationFrame(raf); ro.disconnect(); unTilt(); city?.dispose(); };
  });

  // Reflexo: a faixa de poeira aponta para o sol (fixa no mundo, então corre pelo vidro quando você gira)
  // e escorrega um pouco com a inclinação. O brilho do vidro fica no lado do sol.
  let tilt = $state<[number, number]>([0, 0]), want: [number, number] = [0, 0];
  const light = () => ({ az: sun, tx: tilt[0] / 45, ty: tilt[1] / 45 });
  const glare = $derived.by(() => {
    const a = ((sun - heading) * Math.PI) / 180;
    return { x: 50 + 34 * Math.sin(a) - tilt[0] * 0.25, y: 50 - 34 * Math.cos(a) - tilt[1] * 0.25 };
  });

  let grab: { a: number; x: number; y: number; moved: boolean } | null = null;
  const angle = (e: PointerEvent) => {
    const b = disc.getBoundingClientRect();
    return (Math.atan2(e.clientX - b.x - b.width / 2, b.y + b.height / 2 - e.clientY) * 180) / Math.PI;
  };
  function down(e: PointerEvent) {
    grab = { a: angle(e), x: e.clientX, y: e.clientY, moved: false };
    disc.setPointerCapture(e.pointerId);
  }
  function move(e: PointerEvent) {
    if (!grab) return;
    if (!grab.moved) {
      if (Math.hypot(e.clientX - grab.x, e.clientY - grab.y) < 6) return;
      grab.moved = true;
      ondrag();
    }
    const a = angle(e);
    onturn(target - delta(grab.a, a));
    grab.a = a;
  }
  function up() {
    if (grab && !grab.moved) ontap();
    grab = null;
  }
  function key(e: KeyboardEvent) {
    const step = e.key === 'ArrowRight' ? 10 : e.key === 'ArrowLeft' ? -10 : 0;
    if (step) { e.preventDefault(); ondrag(); onturn(target + step); }
    else if (e.key === 'Enter') ontap();
  }
</script>

<div class="stage">
  <svg class="layer" viewBox="0 0 {W} {H}" aria-hidden="true">
    {#each { length: TICKS } as _, i}
      {#if i % 12}
        <line x1={CX} x2={CX} y1={CY - 413} y2={CY - 433} transform="rotate({(i * 360) / TICKS - heading} {CX} {CY})" />
      {/if}
    {/each}
    {#each ['N', 'E', 'S', 'W'] as c, i}
      {@const p = at(i * 90 - heading, 446)}
      <text class="card" x={p.x} y={p.y}>{c}</text>
    {/each}
    <g class="hint" class:gone={live} transform="rotate(-17 265 150)">
      <text x="122" y="150">{hint[0]}</text>
      <text x="122" y="202">{hint[1]}</text>
      <path d="M338 176c36-16 64 2 58 46m-15-18 14 20 16-19" />
    </g>
  </svg>

  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <div class="disc" bind:this={disc} role="application" tabindex="0" aria-label={msg.compass_aria()}
    onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={() => (grab = null)} onkeydown={key}>
    <canvas bind:this={canvas} aria-hidden="true"></canvas>
    <div class="blur"></div>
    <div class="glass" style="--gx:{glare.x}%;--gy:{glare.y}%"></div>
  </div>

  <svg class="layer" bind:this={over} viewBox="0 0 {W} {H}" aria-hidden="true">
    <defs>
      <linearGradient id="me" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="543" y2="614">
        <stop offset="0" stop-color="#fff" /><stop offset=".5" stop-color="#f4f4f4" /><stop offset="1" stop-color="#cfcfcf" />
      </linearGradient>
      <radialGradient id="halo"><stop offset="0" stop-color="#fff" stop-opacity=".16" /><stop offset="1" stop-color="#fff" stop-opacity="0" /></radialGradient>
    </defs>
    <clipPath id="rim"><circle cx={CX} cy={CY} r={R - 8} /></clipPath>
    {#if roadPts && route}
      <polyline class="road" points={roadPts} clip-path="url(#rim)" style="stroke:{route.color}" />
      <polyline class="road-core" points={roadPts} clip-path="url(#rim)" />
    {:else if guide && guide.distance > HERE}
      {@const a = at(guide.bearing - lagged, 70)}
      {@const b = at(guide.bearing - lagged, 266)}
      <line class="route" class:soft={!route} x1={a.x} y1={a.y} x2={b.x} y2={b.y} style="stroke:{guide.color}" />
    {/if}
    {#each farSpots.filter(s => s.missions.length) as s (s.place.id)}
      <path class="arc" class:off={s.locked} d={arc(s.place.bearing - lagged, arcSpan(soonest(s), now), 383)} style="stroke:{s.place.color}" />
    {/each}
    <ellipse cx={CX} cy="612" rx="76" ry="38" fill="url(#halo)" />
    {#key pulse}{#if pulse}<circle class="pulse" cx={CX} cy={CY} r="60" />{/if}{/key}
    <path d="M585 560 552.500 597h65z" fill="url(#me)" stroke="url(#me)" stroke-width="33" stroke-linejoin="round" />
  </svg>

  {#each spots as s (s.place.id)}
    {@const p = s.place.distance <= HERE ? hereAt(s) : at(s.place.bearing - lagged, 305)}
    <button class="spot" class:off={s.locked && s.missions.length} class:quiet={!s.missions.length} style="left:{(p.x / W) * 100}%;top:{(p.y / H) * 100}%;color:{s.place.color}"
      onclick={() => onpick(s)} aria-label={msg.place_missions_aria({ name: s.place.name, count: s.missions.length ? msg.missions_n({ count: s.missions.length }) : msg.none_word() })}>
      {#key pop?.id === s.place.id ? pop.n : 0}<i class:popped={pop?.id === s.place.id}><Icon d={s.place.icon} /></i>{/key}
    </button>
  {/each}

  <!-- Abre o mapa grande: pílula curva que segue a borda da bússola. -->
  <svg class="layer maplayer" viewBox="0 0 {W} {H}">
    <defs>
      <path id="maptext" d={mapText} />
      <linearGradient id="mapglow" gradientUnits="userSpaceOnUse" x1={mapEnds.x1} y1={mapEnds.y1} x2={mapEnds.x2} y2={mapEnds.y2}>
        <stop offset="0" stop-color="#fff" stop-opacity=".12" />
        {#each mapGlow as g}<stop offset={g.t} stop-color={g.color} stop-opacity={(0.9 * g.w).toFixed(2)} />{/each}
        <stop offset="1" stop-color="#fff" stop-opacity=".12" />
      </linearGradient>
    </defs>
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <g class="mapbtn" role="button" tabindex="0" aria-label={msg.map_open()} onclick={onexpand} onkeydown={e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onexpand())}>
      <path d={mapArc} class="hit" />
      {#if mapGlow.length}<path d={mapArc} class="glow" style="stroke:url(#mapglow)" />{/if}
      <path d={mapArc} class="rim" style={mapGlow.length ? 'stroke:url(#mapglow)' : ''} />
      <path d={mapArc} class="body" />
      <text dy="11"><textPath href="#maptext" startOffset="50%">{msg.map_word()}</textPath></text>
    </g>
  </svg>

  {#if children}<div class="below">{@render children()}</div>{/if}
</div>

<style>
  .stage { position: relative; width: min(100vw, 560px, 94svh); aspect-ratio: 1170 / 1234; container-type: inline-size; flex: none; }
  .layer { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
  line { stroke: #393939; stroke-width: 3; }
  .card { fill: #545454; font: 500 38px 'Inter', -apple-system, system-ui, sans-serif; text-anchor: middle; dominant-baseline: central; }
  .hint { transition: opacity .5s; }
  .hint.gone { opacity: 0; }
  .hint text { fill: #4b4b4b; font: 400 66px 'Reenie Beanie', cursive; letter-spacing: 1px; }
  .hint path { fill: none; stroke: #4b4b4b; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
  .arc { fill: none; stroke-width: 10; stroke-linecap: round; }
  /* Rota: faixa cheia na cor do lugar, com um fio claro no meio (o jeito dos mapas convencionais). */
  .road { fill: none; stroke-width: 14; stroke-linecap: round; stroke-linejoin: round; opacity: .9; }
  .road-core { fill: none; stroke: rgb(var(--w) / 0.69); stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 1 16; }
  /* Linha-guia: sai da seta e para antes do ícone, para nunca passar por cima dos dois. */
  line.route { stroke-width: 5; stroke-linecap: round; stroke-dasharray: 0.1 14; opacity: .85; }
  line.route.soft { opacity: .45; }
  .off { opacity: .35; }

  .disc { position: absolute; left: 15.556%; top: 15.154%; width: 68.889%; aspect-ratio: 1; border-radius: 50%; overflow: hidden; background: #1b1b1b; touch-action: none; cursor: grab; isolation: isolate; }
  .disc:active { cursor: grabbing; }
  canvas, .blur, .glass { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  /* Foco curto: o topo (longe) desfoca, como no vídeo */
  .blur { -webkit-backdrop-filter: blur(1.6px); backdrop-filter: blur(1.6px); -webkit-mask: linear-gradient(#000 6%, transparent 34%); mask: linear-gradient(#000 6%, transparent 34%); }
  .glass { border-radius: 50%;
    background:
      radial-gradient(40% 26% at var(--gx, 66%) var(--gy, 4%), #d9c29a24, transparent),
      radial-gradient(circle at 50% 50%, transparent 58%, rgb(var(--w) / 0.05) 66%, rgb(var(--w) / 0.19) 71%),
      linear-gradient(transparent 46%, #00000048 80%, #00000060);
    box-shadow: inset 0 0 0 1px rgb(var(--w) / 0.08), inset 0 1px 1px rgb(var(--w) / 0.31); }

  .spot { position: absolute; width: 44px; height: 44px; margin: -22px; display: grid; place-items: center; z-index: 1; }
  .spot i { display: block; width: 5.1cqw; height: 5.1cqw; transition: transform .18s; }
  .spot:active i { transform: scale(.86); }

  .spot.quiet i { opacity: .7; }
  .popped { animation: popin .7s cubic-bezier(.2,1.6,.4,1); }
  @keyframes popin { 0% { transform: translateY(-40px) scale(.2); opacity: 0; } 60% { opacity: 1; } }
  .pulse { fill: none; stroke: #fff; stroke-width: 4; animation: ripple 1.4s cubic-bezier(.1,.6,.3,1) 2 both; transform-origin: 585px 590px; }
  @keyframes ripple { from { transform: scale(.6); opacity: .8; } to { transform: scale(5.5); opacity: 0; } }
  .maplayer { z-index: 2; }
  .mapbtn { pointer-events: auto; cursor: pointer; outline: none; }
  .mapbtn path { fill: none; stroke-linecap: round; }
  .mapbtn .hit { stroke: transparent; stroke-width: 150; }
  /* Mesma peça dos botões redondos: fundo escuro e fio fino, curvada na borda da bússola. */
  .mapbtn .rim { stroke: rgb(var(--w) / 0.12); stroke-width: 66; transition: stroke-width .2s; }
  .mapbtn .glow { stroke-width: 84; opacity: .32; pointer-events: none; }
  .mapbtn .body { stroke: #161616; stroke-width: 62; transition: stroke-width .2s; }
  .mapbtn:active .body { stroke-width: 56; } .mapbtn:active .rim { stroke-width: 60; }
  .mapbtn:focus-visible .rim { stroke: rgb(var(--w) / 0.38); }
  .mapbtn text { fill: #cfcfcf; font: 600 31px 'Inter', -apple-system, system-ui, sans-serif; text-anchor: middle; letter-spacing: -.01em; pointer-events: none; }
  .below { position: absolute; left: 0; right: 0; top: 89.465%; display: flex; justify-content: center; }
</style>
