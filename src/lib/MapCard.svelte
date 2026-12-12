<script lang="ts">
  import { onMount } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import type { createCity as Create } from './city';
  import type { Area } from './osm';
  import { meters, type Pos } from './geo';
  import { locked, timeLeft, PRIORITIES, xpFor, type Located, type Mission, type World } from './missions';
  import Icon from './Icon.svelte';
  import { glass } from './glass/action';
  import { blendHex, mixHex } from './tint';

  // Mapa grande. A tela vira um cartão: ele nasce do disco da bússola e cresce até quase a tela toda,
  // com uma borda escura em volta (não é tela cheia; é a própria tela "virando" cartão).
  type Props = {
    area: Area | null; areaPos: Pos; me: Pos; heading: number; places: Located[]; missions: Mission[]; world: World; now: number; route: Located | null; trail: Pos[];
    from: DOMRect | null; onclose: () => void; onstart: (m: Mission) => void; oncomplete: (m: Mission) => void;
  };
  let { area, areaPos, me, heading, places, missions, world, now, route, trail, from, onclose, onstart, oncomplete }: Props = $props();

  let card: HTMLDivElement, canvas: HTMLCanvasElement;
  let city: ReturnType<typeof Create> | undefined;
  let ready = $state(false);
  let pan = $state<Pos>({ x: 0, y: 0 });         // quanto arrastei, em metros (0 = centrado em mim)
  let picked = $state<string | null>(null);
  let pins = $state<{ id: string; x: number; y: number; front: boolean }[]>([]);
  let mine = $state({ x: 0, y: 0, front: true });
  let trailPts = $state('');
  const centered = $derived(Math.hypot(pan.x, pan.y) < 1);
  const view = $derived<Pos>({ x: areaPos.x + pan.x, y: areaPos.y + pan.y });
  // Lugar no bairro = onde estou no bairro + (lugar − eu).
  const inArea = (p: Pos) => ({ x: areaPos.x + p.x - me.x, y: areaPos.y + p.y - me.y });
  const sel = $derived(places.find(p => p.id === picked));
  const selMissions = $derived(sel ? missions.filter(m => m.status !== 'done' && m.placeId === sel.id) : []);
  const withMissions = (id: string) => missions.some(m => m.status !== 'done' && m.placeId === id);
  const due = (id: string) => Math.min(...missions.filter(m => m.status !== 'done' && m.placeId === id).map(m => m.due));

  $effect(() => { if (ready) city?.setArea(area); });

  onMount(() => {
    let gone = false, raf = 0, last = 0;
    const size = () => city?.resize(canvas.clientWidth, canvas.clientHeight);
    const ro = new ResizeObserver(size);
    ro.observe(canvas);
    import('./city').then(({ createCity }) => {
      if (gone) return;
      city = createCity(canvas, { map: true });
      city.zoom(fit());
      size();
      ready = true;
    }).catch(() => {});
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (!city || t - last < 33) return;   // ~30 quadros por segundo bastam para arrastar e para a poeira
      last = t;
      // Mesmo mapa da bússola: gira com o seu rumo (para onde você olha fica para cima).
      city.frame(heading, t / 1000, view);
      pins = places.map(p => { const a = inArea(p); return { id: p.id, ...city!.project(a.x, a.y) }; });
      mine = city.project(areaPos.x, areaPos.y);
      trailPts = trail.map(p => { const a = inArea(p), q = city!.project(a.x, a.y); return `${q.x.toFixed(1)},${q.y.toFixed(1)}`; }).join(' ');
    };
    raf = requestAnimationFrame(loop);
    grow(true);
    return () => { gone = true; cancelAnimationFrame(raf); ro.disconnect(); city?.dispose(); };
  });

  // Abre e fecha: recorte (clip-path) do tamanho do disco até o cartão inteiro, e de volta.
  let closing = false;
  function grow(open: boolean) {
    if (!from || matchMedia('(prefers-reduced-motion:reduce)').matches) { if (!open) onclose(); return; }
    const c = card.getBoundingClientRect();
    const r = from.width / 2;
    const disc = `inset(${from.top - c.top}px ${c.right - from.right}px ${c.bottom - from.bottom}px ${from.left - c.left}px round ${r}px)`;
    const full = 'inset(0px 0px 0px 0px round 44px)';
    const a = card.animate({ clipPath: open ? [disc, full] : [full, disc] }, { duration: open ? 460 : 340, easing: open ? 'cubic-bezier(.2,.8,.2,1)' : 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' });
    if (!open) a.onfinish = onclose;
  }
  function close() { if (closing) return; closing = true; picked = null; grow(false); }

  // Arrastar move o mapa; pinça (dois dedos) ou roda do mouse aproximam.
  const pts = new Map<number, { x: number; y: number }>();
  let pinch: { d: number; dist: number } | null = null, moved = 0;
  function down(e: PointerEvent) {
    if ((e.target as HTMLElement).closest('button')) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = 0;
    if (pts.size === 2 && city) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), dist: city.dist }; }
  }
  function move(e: PointerEvent) {
    const p = pts.get(e.pointerId);
    if (!p || !city) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved += Math.abs(dx) + Math.abs(dy);
    if (pts.size === 2 && pinch) {
      const [a, b] = [...pts.values()];
      city.zoom(Math.min(40, Math.max(4, pinch.dist * pinch.d / Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)))));
    } else if (pts.size === 1) {
      // O mapa está girado pelo rumo: converte o arrasto da tela para leste/norte antes de mover.
      const k = city.metersPerPx(), h = (heading * Math.PI) / 180;
      const rx = Math.cos(h), ry = -Math.sin(h), ux = Math.sin(h), uy = Math.cos(h);
      const up = dy * k * 1.3;   // 1,3: a câmera inclinada encurta o eixo para a frente
      pan = { x: pan.x - dx * k * rx + up * ux, y: pan.y - dx * k * ry + up * uy };
    }
  }
  function up(e: PointerEvent) {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (!pts.size && moved < 6) picked = null;   // toque no vazio fecha o painel do pino
  }
  function wheel(e: WheelEvent) { e.preventDefault(); if (city) city.zoom(Math.min(40, Math.max(4, city.dist * Math.exp(e.deltaY * 0.0015)))); }
  function center() { pan = { x: 0, y: 0 }; city?.zoom(fit()); }
  // Zoom inicial: cabe o lugar mais longe até 800 m (mínimo ~250 m em volta). 1 unidade = 32 m; 2,2 ≈ altura visível da câmera.
  function fit() {
    const far = Math.max(250, ...places.filter(p => p.distance <= 800).map(p => p.distance * 1.25));
    return Math.min(40, Math.max(6, (far / 32) * 2.2));
  }
  // Pino fora da tela fica preso na borda, menor, para você saber para que lado está.
  const EDGE = 34;
  const clampPin = (x: number, y: number) => {
    const w = canvas?.clientWidth ?? 0, h = canvas?.clientHeight ?? 0;
    const cx = Math.min(w - EDGE, Math.max(EDGE, x)), cy = Math.min(h - EDGE - 60, Math.max(EDGE + 70, y));
    return { x: cx, y: cy, edge: cx !== x || cy !== y };
  };

  // Posição final de cada ícone: preso na borda se estiver fora, afastado da seta (KEEP) e dos outros ícones (GAP).
  // Assim o ícone nunca cobre você nem a linha-guia; um lugar a poucos metros fica logo abaixo da seta, como na bússola.
  const KEEP = 46, GAP = 40;
  const layout = $derived.by(() => {
    const out = new Map<string, { x: number; y: number; edge: boolean }>();
    const list = pins.filter(p => p.front).map(p => ({ id: p.id, ...clampPin(p.x, p.y) }));
    for (let pass = 0; pass < 4; pass++) {
      for (const a of list) {
        if (mine.front) {
          const dx = a.x - mine.x, dy = a.y - mine.y, d = Math.hypot(dx, dy);
          if (d < KEEP) { const ux = d > 2 ? dx / d : 0, uy = d > 2 ? dy / d : 1; a.x = mine.x + ux * KEEP; a.y = mine.y + uy * KEEP; }
        }
        for (const b of list) {
          if (a === b) continue;
          const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
          if (d >= GAP) continue;
          const ux = d > 1 ? dx / d : 1, uy = d > 1 ? dy / d : 0, push = (GAP - d) / 2;
          a.x -= ux * push; a.y -= uy * push; b.x += ux * push; b.y += uy * push;
        }
      }
    }
    for (const a of list) out.set(a.id, a);
    return out;
  });
  // Linha-guia igual à da bússola: o lugar seguido; sem seguir, o da missão mais urgente.
  const guide = $derived(route ?? places.filter(p => withMissions(p.id)).sort((a, b) => due(a.id) - due(b.id))[0] ?? null);
  const guideLine = $derived.by(() => {
    const at = guide && layout.get(guide.id);
    if (!at || !mine.front) return null;
    const dx = at.x - mine.x, dy = at.y - mine.y, d = Math.hypot(dx, dy);
    if (d < 60) return null;
    const ux = dx / d, uy = dy / d;
    return { x1: mine.x + ux * 26, y1: mine.y + uy * 26, x2: at.x - ux * 24, y2: at.y - uy * 24 };   // para antes da seta e do ícone
  });

  // O vidro dos botões toma o tom dos pins com missão, como na bússola.
  const tone = $derived.by(() => { const c = blendHex(places.filter(p => withMissions(p.id)).map(p => p.color)); return c ? { tintColor: mixHex(c, '#000000', 0.58) } : undefined; });

  // Painel do pino entra de baixo.
  function rise(_: Element) { return { duration: 260, easing: cubicOut, css: (t: number) => `transform: translateY(${(1 - t) * 110}%); opacity:${t}` }; }
</script>

<div class="dim" aria-hidden="true"></div>
<div class="card" bind:this={card} role="dialog" aria-modal="true" aria-label="Mapa">
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="stage" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onwheel={wheel}>
    <canvas bind:this={canvas}></canvas>
    {#if !area}<p class="wait">{ready ? 'Esperando o mapa do bairro…' : ''}</p>{/if}

    <!-- Mesmas peças da bússola: rastro pontilhado, linha tracejada até o destino, ícones soltos e a seta branca. -->
    <svg class="over" aria-hidden="true">
      {#if trailPts}<polyline class="trail" points={trailPts} />{/if}
      {#if guideLine && guide}
        <line class="route" class:soft={!route} x1={guideLine.x1} y1={guideLine.y1} x2={guideLine.x2} y2={guideLine.y2} style="stroke:{guide.color}" />
      {/if}
    </svg>
    {#each pins as pin (pin.id)}
      {@const p = places.find(x => x.id === pin.id)}
      {@const at = layout.get(pin.id)}
      {#if p && pin.front && at}
        <button class="pin" class:on={picked === p.id} class:edge={at.edge} class:quiet={!withMissions(p.id)} style="left:{at.x}px;top:{at.y}px;color:{p.color}"
          onclick={() => (picked = picked === p.id ? null : p.id)} aria-label="{p.name}, {meters(p.distance)}">
          <i><Icon d={p.icon} /></i>
        </button>
      {/if}
    {/each}
    {#if mine.front}
      <svg class="me" style="left:{mine.x}px;top:{mine.y}px" viewBox="0 0 120 110" aria-hidden="true">
        <defs><linearGradient id="mg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" /><stop offset="1" stop-color="#cfcfcf" /></linearGradient>
          <radialGradient id="mh"><stop offset="0" stop-color="#fff" stop-opacity=".18" /><stop offset="1" stop-color="#fff" stop-opacity="0" /></radialGradient></defs>
        <ellipse cx="60" cy="74" rx="56" ry="28" fill="url(#mh)" />
        <path d="M60 22 27.500 59h65z" fill="url(#mg)" stroke="url(#mg)" stroke-width="33" stroke-linejoin="round" />
      </svg>
    {/if}
    <div class="vignette" aria-hidden="true"></div>
  </div>

  <div class="top">
    <button class="g round" use:glass={{ tint: 0.15, live: true, optics: tone }} onclick={close} aria-label="Fechar mapa">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
    </button>
    <button class="g round" class:off={centered} use:glass={{ tint: 0.15, live: true, optics: tone }} onclick={center} aria-label="Voltar para onde estou">
      <Icon name="crosshair" />
    </button>
  </div>

  {#if sel}
    <div class="panel" transition:rise style="--c:{sel.color}">
      <div class="head">
        <i><Icon d={sel.icon} /></i>
        <div><b>{sel.name}</b><small>{meters(sel.distance)} daqui</small></div>
        <button class="x" onclick={() => (picked = null)} aria-label="Fechar">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>
      {#each selMissions as m (m.id)}
        {@const off = locked(m, world)}
        <div class="m">
          <div class="mt"><b>{m.title}</b><small><span class:late={m.due < now}>{timeLeft(m.due, now)}</span> · <span data-p={m.priority}>{PRIORITIES[m.priority - 1].label}</span></small></div>
          {#if off}
            <span class="lock" title="Ainda não liberada"><Icon name="lock-simple" /></span>
          {:else}
            <button class="chip" onclick={() => onstart(m)}>{m.status === 'active' ? 'Seguindo' : 'Seguir'}</button>
            <button class="chip on" style="--c:var(--home)" onclick={() => oncomplete(m)}>Concluir +{xpFor(m, now)}</button>
          {/if}
        </div>
      {:else}
        <p class="none">Nenhuma missão aqui.</p>
      {/each}
    </div>
  {:else}
    <p class="hint">{places.length ? 'Toque num pino para ver as missões' : 'Salve lugares para vê-los no mapa'}</p>
  {/if}
</div>

<style>
  .dim { position: fixed; inset: 0; z-index: 6; background: #050505; animation: fade .3s; }
  @keyframes fade { from { opacity: 0; } }
  .card { position: fixed; z-index: 7; inset: calc(8px + env(safe-area-inset-top)) 10px calc(10px + env(safe-area-inset-bottom)); border-radius: 44px; overflow: hidden;
    background: #111; clip-path: inset(0 round 44px); }
  @media (min-width: 820px) { .card { inset: 24px; max-width: 1100px; margin: 0 auto; } }
  .stage { position: absolute; inset: 0; touch-action: none; cursor: grab; }
  .stage:active { cursor: grabbing; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .wait { position: absolute; left: 0; right: 0; top: 50%; text-align: center; color: var(--dim); font-size: 14px; pointer-events: none; }

  .over { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
  .trail { fill: none; stroke: #ffffff55; stroke-width: 1.6; stroke-linecap: round; stroke-dasharray: .5 5; }
  line.route { stroke-width: 3; stroke-linecap: round; stroke-dasharray: 0.1 9; opacity: .9; }
  line.route.soft { opacity: .5; }
  .pin { position: absolute; width: 48px; height: 48px; margin: -24px; display: grid; place-items: center; z-index: 1; transition: transform .2s cubic-bezier(.2,1.4,.4,1); }
  .pin i { width: 26px; height: 26px; filter: drop-shadow(0 2px 6px #000) drop-shadow(0 0 1px #000); }
  .pin.quiet i { opacity: .55; filter: saturate(.6) drop-shadow(0 2px 6px #000); }
  .pin.on { transform: scale(1.3); z-index: 2; }
  .pin.on::after { content: ''; position: absolute; inset: 6px; border-radius: 50%; box-shadow: 0 0 0 2px currentColor; opacity: .5; }
  .pin.edge { transform: scale(.8); opacity: .8; }
  .me { position: absolute; width: 44px; height: 40px; margin: -24px 0 0 -22px; pointer-events: none; overflow: visible; }
  .vignette { position: absolute; inset: 0; pointer-events: none;
    background: radial-gradient(60% 18% at 64% 0%, #b39a7620, transparent), linear-gradient(#00000070, transparent 22%, transparent 70%, #00000080);
    border-radius: inherit; }
  /* Longe da curva do canto (raio 44): os botões não são cortados. */
  .top { position: absolute; top: 20px; left: 20px; right: 20px; display: flex; justify-content: space-between; pointer-events: none; }
  .g { pointer-events: auto; transition: opacity .2s; }
  .g :global(svg) { width: 22px; height: 22px; }
  .g svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .g.off { opacity: .45; }

  .hint { position: absolute; left: 0; right: 0; bottom: 22px; text-align: center; font-size: 13px; color: #8a8a8a; pointer-events: none; text-shadow: 0 1px 6px #000; }
  .panel { position: absolute; left: 8px; right: 8px; bottom: 8px; max-height: 55%; overflow-y: auto; padding: 16px 16px 10px; border-radius: 30px;
    background: var(--sheet); -webkit-backdrop-filter: blur(40px) saturate(1.8); backdrop-filter: blur(40px) saturate(1.8); }
  .head { display: grid; grid-template-columns: 40px 1fr 40px; gap: 12px; align-items: center; padding: 0 0 8px 4px; }
  .late { color: #ff7a6b; }
  .head i { width: 40px; height: 40px; padding: 6px; color: var(--c); }
  .head b { display: block; font-size: 20px; font-weight: 700; letter-spacing: -.025em; }
  .head small { font-size: 13px; color: var(--dim); }
  .x { width: 32px; height: 32px; justify-self: end; display: grid; place-items: center; border-radius: 50%; background: var(--fill2); color: #d0d0d0; }
  .x svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
  .m { display: flex; align-items: center; gap: 8px; padding: 10px 4px; border-top: 1px solid var(--line); }
  .mt { flex: 1; min-width: 0; }
  .mt b { display: block; font-weight: 500; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .mt small { display: block; font-size: 12px; color: var(--dim); font-variant-numeric: tabular-nums; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .mt [data-p='3'] { color: #ff7a7a; } .mt [data-p='2'] { color: #e8c24a; }
  .m .chip { min-height: 36px; padding: 0 14px; font-size: 14px; flex: none; }
  .lock { width: 20px; height: 20px; color: #6a6a6a; }
  .none { padding: 8px 4px 6px; color: var(--dim); font-size: 14px; font-weight: 400; }
</style>
