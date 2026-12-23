<script lang="ts" module>
  import { panel } from './panel';
  import AddressSearch from './AddressSearch.svelte';
  import type { Hit } from './geocode';
  import { m as msg } from '../paraglide/messages.js';
  import type { createCity as Create } from './city';
  import type { Area, Label } from './osm';
  // O mapa 3D do cartão nasce uma vez e fica guardado (canvas + cena): reabrir o cartão não recompila
  // shaders nem reconstrói o bairro. Enquanto o cartão está fechado, ele não desenha nada.
  type Kept = { canvas: HTMLCanvasElement; city: ReturnType<typeof Create>; area: Area | null | undefined; bright?: boolean };
  let kept: Kept | null = null;
</script>

<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { creditOf } from './osm';
  import { delta, distTo, glide, meters, type Pos } from './geo';
  import { streetAxis } from './streetAxis';
  import { placeAlong, rimLength, rimParam, rimPath } from './rim';
  import { ARRIVED, arcSpan, locked, quitXp, timeLeft, PRIORITIES, xpFor, type Located, type Mission, type World } from './missions';
  import Icon from './Icon.svelte';
  import SlideConfirm from './ui/SlideConfirm.svelte';
  import { glass } from './glass/action';
  import { glassDirty, glassHold } from './glass/dirty';
  import { clampView, ISLE, ISLE_COUNT, ISLE_MAX, isleKey, loadIsle, toFix, trimIsle, type Disk } from './islands';
  import { blendHex, inkOn, mixHex } from './tint';
  import { edgeDir, rayToBox, screenDir } from './edgePin';
  import { FAR_K, pinMode, viewMoved, viewReach, type PinMode, type ViewSig, nameId } from './mapView';

  // Mapa grande. A tela vira um cartão: ele nasce do disco da bússola e cresce até quase a tela toda,
  // com uma borda escura em volta (não é tela cheia; é a própria tela "virando" cartão).
  type Props = {
    area: Area | null; areaPos: Pos; me: Pos; heading: number; places: Located[]; missions: Mission[]; world: World; now: number; route: Located | null; path?: Pos[] | null; next?: Located | null; doneIds?: string[];
    from: DOMRect | null; onclose: () => void; onstart: (m: Mission) => void; oncomplete: (m: Mission) => void; onquit?: (m: Mission) => void; onnew: (placeId: string) => void; onplace?: (at: Pos) => void; onfound?: (h: Hit) => void;
    /** Modo marcar: tocar no mapa escolhe um ponto (metros do bairro) e o botão confirma. */
    pick?: ((at: Pos) => void) | null;
    bright?: boolean;
  };
  let { area, areaPos, me, heading, places, missions, world, now, route, path = null, next = null, doneIds = [], from, onclose, onstart, oncomplete, onquit, onnew, onplace, onfound, pick = null, bright = false }: Props = $props();

  let card: HTMLDivElement, stage: HTMLDivElement, dim: HTMLDivElement, host: HTMLDivElement, canvas: HTMLCanvasElement | undefined;
  let city: ReturnType<typeof Create> | undefined;
  let ready = $state(false);
  let spin = $state(0);                          // quanto girei à mão, somado ao rumo do sensor (0 = segue o sensor)
  const turned = $derived(heading + spin);
  // Ao abrir, vira o mapa para a rua mais perto (no sentido que o aparelho já aponta): a rua aparece em pé, não atravessada.
  // Depois disso o mapa continua girando com o aparelho; o botão do norte volta a seguir só o sensor.
  let aligned = false;
  $effect(() => {
    if (aligned || !area) return;
    aligned = true;
    untrack(() => { const a = streetAxis(area!.roads, areaPos, heading); if (a !== null) spin = delta(heading, a); });
  });
  let pan = $state<Pos>({ x: 0, y: 0 });         // quanto arrastei, em metros (0 = centrado em mim)
  let picked = $state<string | null>(null);
  let spot = $state<Pos | null>(null), spotAt = $state<{ x: number; y: number; front: boolean } | null>(null);
  // Cada lugar: onde cai na tela (x, y; front = diante da câmera) e para que lado fica a partir do centro (ux, uy).
  let roadPts = $state('');
  let where = $state<{ bairro: string; perto: string }>({ bairro: '', perto: '' });
  let names = $state.raw<(Label & { id: string })[]>([]);
  let namedAt: ViewSig | null = null, namedPool: Label[] | null = null;   // vista e lista de nomes da última vez que os nomes foram feitos
  let pins = $state<{ id: string; x: number; y: number; front: boolean; ux: number; uy: number; d: number; reach: number }[]>([]);
  let cen = $state({ x: 0, y: 0 });              // centro da vista na tela (de onde saem as direções)
  let mine = $state({ x: 0, y: 0, front: true });
  const centered = $derived(Math.hypot(pan.x, pan.y) < 1);
  // Lugar no bairro = onde estou no bairro + (lugar − eu).
  const inArea = (p: Pos) => ({ x: areaPos.x + p.x - me.x, y: areaPos.y + p.y - me.y });
  const sel = $derived(places.find(p => p.id === picked));
  // Desistir pede um segundo toque (vira "Confirmar") para um esbarrão não fechar a missão.
  let quitting = $state<string | null>(null);
  const quit = (m: Mission) => (quitting = quitting === m.id ? null : m.id);   // abre (ou fecha) o deslizar para confirmar
  // Seguindo uma missão: só o pino dela (e o que você tocou). Os outros somem para não competir com o caminho.
  const vis = $derived(route ? places.filter(p => p.id === route.id || p.id === next?.id || p.id === picked) : places);
  const selMissions = $derived(sel ? missions.filter(m => m.status !== 'done' && m.placeId === sel.id) : []);
  const withMissions = (id: string) => missions.some(m => m.status !== 'done' && m.placeId === id);
  const due = (id: string) => Math.min(...missions.filter(m => m.status !== 'done' && m.placeId === id).map(m => m.due));

  // Tema: a paleta do mapa acompanha o app (antes do bairro, que é montado já com a cor certa).
  $effect(() => { if (ready && kept && kept.bright !== bright) { kept.bright = bright; city?.setTheme(bright); } });
  // Bairro novo: só reconstrói se mudou desde a última vez que este mapa o montou.
  // Quanto o chip "onde estou" ocupa do topo (muda com o bairro, a rua e a área segura do aparelho): os pinos de borda começam abaixo dele.
  $effect(() => { panelTop = panelEl ? panelEl.offsetTop : Infinity; });
  // Controles do topo (voltar, norte, recentrar) e o chip "onde estou": o pino de borda desvia deles em vez de ficar escondido embaixo.
  let blocks = $state<{ l: number; t: number; r: number; b: number }[]>([]);
  function measure() {
    if (!card) return;
    const o = card.getBoundingClientRect();
    blocks = [...card.querySelectorAll('.top button, .hud button, .where, .seek .pill')].map(e => { const r = e.getBoundingClientRect(); return { l: r.left - o.left, t: r.top - o.top, r: r.right - o.left, b: r.bottom - o.top }; });
  }
  $effect(() => { void where.bairro; void where.perto; void canvas; requestAnimationFrame(measure); });
  $effect(() => { void where.bairro; void where.perto; whereBottom = whereEl ? whereEl.offsetTop + whereEl.offsetHeight : 0; });
  $effect(() => { if (ready && kept && kept.area !== area) { kept.area = area; city?.setArea(area); } });

  // Ilhas: lugares fora do bairro (até 4 km, os 6 mais perto) ganham ~250 m de mapa em volta.
  // Mais longe que isso, a ilha só é baixada quando você pede para ir até lá (asked).
  const R = $derived(area?.radius ?? 550);
  let asked = $state<string[]>([]);
  const outside = $derived(area ? places.map(p => ({ p, off: inArea(p) })).map(o => ({ ...o, d: Math.hypot(o.off.x, o.off.y) })).filter(o => o.d > R - 60).sort((a, b) => a.d - b.d) : []);
  const wanted = $derived.by(() => {
    if (!area) return [];
    const near = outside.filter(o => o.d < ISLE_MAX).slice(0, ISLE_COUNT);
    return [...near, ...outside.filter(o => asked.includes(o.p.id) && !near.includes(o))]
      .map(({ p, off }) => { const f = toFix(off, area.center); return { id: p.id, off, fix: f, key: `${isleKey(f)}@${isleKey(area.center)}` }; });
  });
  const wantSig = $derived(wanted.map(w => w.key).join('|'));
  let isles = $state<(Disk & { id: string })[]>([]);
  let isleNames = $state.raw<Label[]>([]);     // nomes das ilhas, já em metros do bairro
  // Todos os nomes numa lista só, sem repetir (a borda de um bloco aparece em dois), calculada quando o bairro ou as ilhas mudam, não a cada quadro.
  // Rua e avenida repetem o nome ao longo do trecho; só some a cópia a menos de 100 m de outra igual (mesmo trecho em dois blocos).
  const pool = $derived.by(() => {
    const seen = new Set<string>(), kept: Label[] = [];
    for (const n of [...(area?.names ?? []), ...isleNames]) {
      if (n.k === 'rua' || n.k === 'via') { if (kept.some(o => o.k === n.k && o.t === n.t && Math.hypot(o.x - n.x, o.y - n.y) < 100)) continue; }
      else { const k = `${n.k}:${n.t}`; if (seen.has(k)) continue; seen.add(k); }
      kept.push(n);
    }
    return kept.sort((a, b) => RANK[a.k] - RANK[b.k]);
  });
  $effect(() => {
    void wantSig;   // só refaz quando o conjunto de ilhas muda (não a cada passo do GPS)
    if (!ready || !city) return;
    const [list, r] = untrack(() => [wanted, R] as const);
    let stop = false;
    Promise.all(list.map(w => loadIsle(w.fix).then(a => (a ? { ...w, area: trimIsle(a, w.off, r) } : null)))).then(got => {
      if (stop || !city) return;
      const ok = got.filter(g => !!g);
      city.setIslands(ok.map(g => ({ key: g.key, area: g.area, x: g.off.x, y: g.off.y })));
      isles = ok.map(g => ({ id: g.id, x: g.off.x, y: g.off.y, r: ISLE }));
      isleNames = ok.flatMap(g => g.area.names ?? []);
      // Pediu para ir a um lugar cuja ilha ainda não existia: agora existe, vai.
      if (waiting) { const p = places.find(x => x.id === waiting); waiting = null; if (p && ok.some(g => g.id === p.id)) goTo(p); }
    });
    return () => { stop = true; };
  });
  // Onde dá para arrastar: o bairro e as ilhas. Fora disso só haveria chão vazio.
  const disks = $derived<Disk[]>([{ x: 0, y: 0, r: R }, ...isles]);
  const limit = (p: Pos) => { const v = clampView({ x: areaPos.x + p.x, y: areaPos.y + p.y }, disks); return { x: v.x - areaPos.x, y: v.y - areaPos.y }; };

  // Tocar num pino preso na borda (ou num destino da faixa de baixo) leva até ele, deslizando.
  let flying = 0;
  let waiting = $state<string | null>(null);     // ilha pedida, ainda baixando
  function fly(to: Pos) {
    cancelAnimationFrame(flying);
    const from = { ...pan }, t0 = performance.now(), T = Math.min(1100, 500 + Math.hypot(to.x - pan.x, to.y - pan.y) / 10);
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / T), e = 1 - Math.pow(1 - k, 3);
      pan = { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e };
      if (k < 1) flying = requestAnimationFrame(step);
    };
    flying = requestAnimationFrame(step);
  }
  function goTo(p: Located) {
    picked = p.id;
    const a = inArea(p);
    if (disks.some(d => Math.hypot(a.x - d.x, a.y - d.y) <= d.r)) { waiting = null; fly({ x: a.x - areaPos.x, y: a.y - areaPos.y }); return; }
    if (!asked.includes(p.id)) asked = [...asked, p.id];   // longe demais para ter ilha: baixa agora e vai quando chegar
    waiting = p.id;
  }
  function tapPin(p: Located, edge: boolean) {
    if (edge) return goTo(p);
    picked = picked === p.id ? null : p.id;
  }

  onMount(() => {
    let gone = false, raf = 0, last = 0, drawn = 0, was = '';
    let ro: ResizeObserver | undefined;
    let shown: Pos = { x: areaPos.x, y: areaPos.y };   // onde estou desenhado (desliza até o GPS)
    const size = () => { if (canvas) city?.resize(canvas.clientWidth, canvas.clientHeight); };
    const attach = (k: Kept) => {
      canvas = k.canvas; city = k.city;
      host.appendChild(canvas);
      ro = new ResizeObserver(size); ro.observe(canvas);
      city.zoom(fit()); size();
      ready = true;
    };
    // Primeira vez: a cena pesada (shaders, malhas do bairro) só é montada depois que o cartão abriu,
    // para a animação não engasgar. Das outras vezes ela já existe e aparece na hora.
    const opened = grow(true);
    if (kept) attach(kept);
    else opened.then(() => import('./city')).then(({ createCity }) => {
      if (gone) return;
      const c = document.createElement('canvas');
      host.appendChild(c);
      kept = { canvas: c, city: createCity(c, { map: true }), area: undefined };
      attach(kept);
    }).catch(() => {});
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (!city || !canvas || t - last < 33) return;   // ~30 quadros por segundo bastam para arrastar e girar
      const dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      shown = glide(shown, areaPos, dt);
      const view = { x: shown.x + pan.x, y: shown.y + pan.y };
      // Nada mudou (rumo, lugar, zoom, tamanho, pinos): só a poeira anda, ~10 quadros por segundo.
      const sig = `${turned.toFixed(2)}|${city.pitch.toFixed(1)}|${view.x.toFixed(2)}|${view.y.toFixed(2)}|${city.dist}|${canvas.clientWidth}x${canvas.clientHeight}|${places.length}|${path?.length ?? 0}|${path?.[0]?.x.toFixed(1) ?? ''}|${spot?.x ?? ''},${spot?.y ?? ''}`;
      if (sig === was && t - drawn < 100) return;
      const changed = sig !== was;
      was = sig; drawn = t;
      // Mesmo mapa da bússola: gira com o seu rumo (para onde você olha fica para cima).
      city.frame(turned, t / 1000, view);
      // O vidro dos botões refaz a foto só quando o mapa embaixo mudou de verdade (não pela poeira).
      if (changed) glassDirty(canvas);
      // Direção de cada lugar pela própria cena: projeto um ponto no chão a poucos metros do centro, na reta até o lugar.
      // Uma reta no chão continua reta na tela, então isso dá o lado certo mesmo para quem está a km (atrás da câmera ou além da névoa).
      const c = city.project(view.x, view.y), L = viewReach(city.dist);
      cen = { x: c.x, y: c.y };
      pins = vis.map(p => {
        const a = inArea(p), q = city!.project(a.x, a.y);
        const dx = a.x - view.x, dy = a.y - view.y, d = Math.hypot(dx, dy), k = d > L ? L / d : 1;
        const n = d > 1 ? city!.project(view.x + dx * k, view.y + dy * k) : { x: c.x, y: c.y - 1, front: true };
        const m = Math.hypot(n.x - c.x, n.y - c.y) || 1;
        // Atrás da câmera a projeção sai espelhada: aí a direção vem do rumo (edgeDir), e o indicador dá a volta inteira.
        const dir = edgeDir({ ux: (n.x - c.x) / m, uy: (n.y - c.y) / m, front: n.front }, screenDir(dx, dy, turned));
        // `d` e `reach` vão para pinMode: além de FAR_K × o alcance da vista, o pino vira marcador de borda.
        return { id: p.id, x: q.x, y: q.y, front: q.front, ux: dir.ux, uy: dir.uy, d, reach: L };
      });
      mine = city.project(shown.x, shown.y);
      // Nomes e "onde estou" só quando a vista andou ≈1 m ou girou 0,5° (viewMoved): parado, nada é refeito.
      const vs = { x: view.x, y: view.y, turn: turned, pitch: city.pitch, dist: city.dist, w: canvas.clientWidth, h: canvas.clientHeight };
      if (viewMoved(namedAt, vs) || namedPool !== pool) { namedAt = vs; namedPool = pool; names = placeNames(city, view); where = whereAmI(view); }
      spotAt = spot ? city.project(spot.x, spot.y) : null;
      // Rota pelas ruas, projetada a cada quadro; pontos atrás da câmera cortam a linha.
      roadPts = path ? path.map(p => city!.project(p.x, p.y)).filter(q => q.front).map(q => `${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' ') : '';
    };
    raf = requestAnimationFrame(loop);
    // Fecha: solta o canvas da página, mas guarda a cena para a próxima abertura.
    return () => { gone = true; cancelAnimationFrame(raf); ro?.disconnect(); canvas?.remove(); };
  });

  // Abre e fecha como a própria bússola crescendo: um círculo do tamanho do disco se abre até cobrir o cartão,
  // enquanto o mapa dentro dele sai de um zoom leve (parece a esfera chegando perto) e o fundo escurece. Fechar é o inverso.
  // Só transform, opacity e clip-path (a GPU compõe; nada de layout por quadro), e o vidro só refaz a foto no fim.
  let closing = $state(false);
  function grow(open: boolean): Promise<void> {
    if (!from || matchMedia('(prefers-reduced-motion:reduce)').matches) { if (!open) onclose(); return Promise.resolve(); }
    const c = card.getBoundingClientRect();
    const cx = from.left + from.width / 2 - c.left, cy = from.top + from.height / 2 - c.top, r = from.width / 2;
    const R = Math.max(Math.hypot(cx, cy), Math.hypot(c.width - cx, cy), Math.hypot(cx, c.height - cy), Math.hypot(c.width - cx, c.height - cy));
    const disc = `circle(${r}px at ${cx}px ${cy}px)`, full = `circle(${R}px at ${cx}px ${cy}px)`;
    stage.style.transformOrigin = `${cx}px ${cy}px`;
    const o: KeyframeAnimationOptions = { duration: open ? 520 : 380, easing: open ? 'cubic-bezier(.25,.8,.25,1)' : 'cubic-bezier(.45,0,.7,.4)', fill: 'forwards' };
    const all = [
      card.animate({ clipPath: open ? [disc, full] : [full, disc] }, o),
      stage.animate({ transform: open ? ['scale(1.22)', 'none'] : ['none', 'scale(1.22)'] }, o),
      dim.animate({ opacity: open ? [0, 1] : [1, 0] }, o),
    ];
    const done = glassHold();   // nenhuma foto do vidro durante a animação; uma só no fim
    return Promise.all(all.map(a => a.finished)).then(() => { done(); if (!open) onclose(); }, done);
  }
  function close() { if (closing) return; closing = true; picked = null; grow(false); }

  // Arrastar move o mapa; pinça (dois dedos) ou roda do mouse aproximam.
  const pts = new Map<number, { x: number; y: number }>();
  let pinch: { d: number; dist: number; ang: number; midY: number; d0: number; ang0: number; mid0: number; mode: '' | 'view' | 'tilt' } | null = null, moved = 0, lastTap = { t: 0, x: 0, y: 0 };
  const pair = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), ang: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI, midY: (a.y + b.y) / 2, dy: 0 }; };
  function down(e: PointerEvent) {
    if ((e.target as HTMLElement).closest('button')) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = 0;
    if (pts.size === 2 && city) { const q = pair(); pinch = { d: q.d, dist: city.dist, ang: q.ang, midY: q.midY, d0: q.d, ang0: q.ang, mid0: q.midY, mode: '' }; }
  }
  function move(e: PointerEvent) {
    const p = pts.get(e.pointerId);
    if (!p || !city) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved += Math.abs(dx) + Math.abs(dy);
    if (pts.size === 2 && pinch) {
      const q = pair();
      // Dois dedos: afastar/girar a mão = zoom e giro; subir/descer juntos = inclinar. O modo trava nos primeiros ~12 px.
      if (!pinch.mode) {
        const arc = (Math.abs(((q.ang - pinch.ang0 + 540) % 360) - 180) * Math.PI / 180) * (q.d / 2);
        const dz = Math.abs(q.d - pinch.d0), dm = Math.abs(q.midY - pinch.mid0);
        if (Math.max(dz, arc, dm) > 12) pinch.mode = dm > Math.max(dz, arc) ? 'tilt' : 'view';
      }
      if (pinch.mode === 'tilt') city.tilt(city.pitch - (q.midY - pinch.midY) * 0.25);
      else {
        city.zoom(Math.min(40, Math.max(4, pinch.dist * pinch.d / Math.max(1, q.d))));
        const da = ((q.ang - pinch.ang + 540) % 360) - 180;
        if (Math.abs(da) < 40) spin = (spin - da) % 360;   // salto grande = os dedos trocaram de lugar, ignora
      }
      pinch.ang = q.ang;
      pinch.midY = q.midY;
    } else if (pts.size === 1) {
      // O mapa está girado pelo rumo: converte o arrasto da tela para leste/norte antes de mover.
      const k = city.metersPerPx(), h = (turned * Math.PI) / 180;
      const rx = Math.cos(h), ry = -Math.sin(h), ux = Math.sin(h), uy = Math.cos(h);
      const up = dy * k / Math.sin((city.pitch * Math.PI) / 180);   // a câmera inclinada encurta o eixo para a frente
      cancelAnimationFrame(flying);
      pan = limit({ x: pan.x - dx * k * rx + up * ux, y: pan.y - dx * k * ry + up * uy });
    }
  }
  function up(e: PointerEvent) {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (!pts.size && moved < 6) {
      picked = null;   // toque no vazio fecha o painel do pino
      if (pick && city && canvas) { const r = canvas.getBoundingClientRect(); spot = city.unproject(e.clientX - r.left, e.clientY - r.top) ?? spot; }
      // Toque duplo (dois toques perto no tempo e no espaço): aproxima; já bem perto, volta ao zoom inicial.
      const n = performance.now();
      if (city && n - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) {
        // No computador o zoom tem roda e botões: o duplo clique cria um lugar onde você apontou.
        if (panel && !pick && onplace && canvas) {
          const r = canvas.getBoundingClientRect(), at = city.unproject(e.clientX - r.left, e.clientY - r.top);
          lastTap = { t: 0, x: 0, y: 0 };
          if (at) onplace(at);
          return;
        }
        const to = city.dist > 8 ? city.dist * 0.55 : fit();
        zoomTo(Math.min(40, Math.max(4, to)));
        lastTap = { t: 0, x: 0, y: 0 };
      } else lastTap = { t: n, x: e.clientX, y: e.clientY };
    }
  }
  function wheel(e: WheelEvent) { e.preventDefault(); if (city) city.zoom(Math.min(40, Math.max(4, city.dist * Math.exp(e.deltaY * 0.0015)))); }
  function center() { pan = { x: 0, y: 0 }; city?.zoom(fit()); }
  // Zoom suave (toque duplo): ~250 ms, sem salto.
  let zooming = 0;
  function zoomTo(to: number) {
    if (!city) return;
    cancelAnimationFrame(zooming);
    const from = city.dist, t0 = performance.now();
    const step = (t: number) => { const k = Math.min(1, (t - t0) / 250); city?.zoom(from + (to - from) * (1 - Math.pow(1 - k, 3))); if (k < 1) zooming = requestAnimationFrame(step); };
    zooming = requestAnimationFrame(step);
  }
  // Zoom inicial: cabe o lugar mais longe até 800 m (mínimo ~250 m em volta). 1 unidade = 32 m; 2,2 ≈ altura visível da câmera.
  function fit() {
    const far = Math.max(250, ...places.filter(p => p.distance <= 800).map(p => p.distance * 1.25));
    return Math.min(40, Math.max(6, (far / 32) * 2.2));
  }
  // Pino fora da tela fica preso na borda, menor, para você saber para que lado está.
  // "Fora" = atrás da câmera ou além do cartão; aí o lugar vem da direção (ux, uy) a partir do centro, não da projeção.
  const EDGE = 34;
  /** Raio do canto do cartão (CSS .card), o do traço e o do chip derivam dele. */
  const CARD_R = 44;
  /** Afastamento do centro do chip até a borda do cartão, e meia largura / meia altura dele (para desviar de controles e de outros chips). */
  const CHIP_IN = 38, CHIP_W = 34, CHIP_H = 31;
  /** Folga entre o chip "onde estou" e o centro de um pino de borda (meio disco de 30 px, mais ar). */
  const WHERE_ROOM = 26;
  let whereEl = $state<HTMLElement>();
  let whereBottom = $state(0);
  // Painel do lugar aberto ocupa o rodapé; em tela baixa ele cobria o pino escolhido. O topo dele vira o limite de baixo dos pinos.
  let panelEl = $state<HTMLElement>();
  let panelTop = $state(Infinity);
  const ray = rayToBox;
  // Nomes na tela: o mais importante primeiro (bairro, água, morro, parque, avenida); um nome que cai em cima de outro já escrito some.
  const RANK: Record<Label['k'], number> = { bairro: 0, agua: 1, morro: 2, verde: 3, via: 4, lugar: 5, rua: 6 };
  // Quantos de cada tipo cabem na tela: rua e lugar são muitos e não podem tomar o lugar de bairro, água e avenida.
  const SHOW_MAX: Record<Label['k'], number> = { bairro: 3, agua: 3, morro: 2, verde: 3, via: 4, lugar: 5, rua: 7 };
  const SEE = 900, NGAP = 84;
  function placeNames(c: NonNullable<typeof city>, v: Pos) {
    const all = pool.filter(n => distTo(n, v) < SEE);   // `pool` já vem na ordem de importância
    const out: (Label & { id: string })[] = [], count: Partial<Record<Label['k'], number>> = {};
    for (const n of all) {
      if ((count[n.k] ?? 0) >= SHOW_MAX[n.k]) continue;
      const q = c.project(n.x, n.y);
      if (!q.front || q.x < 24 || q.x > (canvas?.clientWidth ?? 0) - 24 || q.y < 90 || q.y > (canvas?.clientHeight ?? 0) - 120) continue;
      if (out.some(o => Math.abs(o.x - q.x) < NGAP * (o.t.length + n.t.length) / 24 && Math.abs(o.y - q.y) < 16)) continue;
      out.push({ id: nameId(n), t: n.t, k: n.k, x: q.x, y: q.y }); count[n.k] = (count[n.k] ?? 0) + 1;
      if (out.length >= 14) break;
    }
    return out;
  }

  // "Onde estou": o bairro mais perto do centro da vista e, se houver, a água, o morro ou o parque colado nele. Dá referência mesmo onde a tela mostra só chão.
  function whereAmI(v: Pos) {
    let bairro = '', perto = '', db = 1500, dp = 350;
    for (const n of pool) {
      const d = distTo(n, v);
      if (n.k === 'bairro') { if (d < db) { db = d; bairro = n.t; } } else if (n.k !== 'via' && n.k !== 'rua' && n.k !== 'lugar' && d < dp) { dp = d; perto = n.t; }
    }
    return where.bairro === bairro && where.perto === perto ? where : { bairro, perto };
  }

  const clampPin = (p: { id: string; x: number; y: number; front: boolean; ux: number; uy: number; d: number; reach: number }) => {
    const w = canvas?.clientWidth ?? 0, h = canvas?.clientHeight ?? 0;
    // longe dos botões de cima, do chip "onde estou" (um pino de borda parado sob ele ficava escondido) e da faixa de baixo
    const box = { l: EDGE, r: w - EDGE, t: Math.max(EDGE + 70, whereBottom + WHERE_ROOM), b: Math.min(h - EDGE - 60, panelTop - 52) };
    const out = p.d > p.reach * FAR_K || !p.front || p.x < 0 || p.x > w || p.y < 0 || p.y > h;
    if (!out) {
      const x = Math.min(box.r, Math.max(box.l, p.x)), y = Math.min(box.b, Math.max(box.t, p.y));
      return { x, y, edge: x !== p.x || y !== p.y, out };
    }
    const c = { x: Math.min(box.r, Math.max(box.l, cen.x)), y: Math.min(box.b, Math.max(box.t, cen.y)) };
    const hit = ray(c, p.ux, p.uy, box);
    return { x: hit.x, y: hit.y, edge: true, out };
  };

  // Posição final de cada ícone: preso na borda se estiver fora, afastado da seta (KEEP) e dos outros ícones (GAP).
  // Assim o ícone nunca cobre você nem a linha-guia; um lugar a poucos metros fica logo abaixo da seta, como na bússola.
  const KEEP = 46, GAP = 40, GAP_SQUASH = 0.68;   // 40 / 0,68 ≈ 59 px na vertical
  const layout = $derived.by(() => {
    const out = new Map<string, { x: number; y: number; edge: boolean; out: boolean; ux: number; uy: number; mode: PinMode }>();
    const list = pins.map(p => {
      const c = clampPin(p), place = places.find(x => x.id === p.id);
      const mode = pinMode({ distance: place?.distance ?? Infinity, arrivedHere: here?.id === p.id, d: p.d, reach: p.reach, onScreen: !c.edge });
      return { id: p.id, ux: p.ux, uy: p.uy, mode, d: p.d, fixed: false, ...c };
    });
    const shown = list.filter(a => a.mode !== 'hidden');   // pino escondido não empurra os outros
    // Pino fora da vista anda pelo contorno arredondado do cartão, todo ele (cantos curvos incluídos), como o anel da bússola.
    // O lugar pedido é onde a direção dele cruza o contorno; se ali há um controle ou outro chip, escorrega até o ponto livre mais perto.
    {
      const w = canvas?.clientWidth ?? 0, h = canvas?.clientHeight ?? 0;
      if (w && h) {
        const g = { w, h, inset: CHIP_IN, radius: CHIP_IN + CARD_R };
        const bottom = Math.min(h - EDGE - 60, panelTop - 52);
        const c = { x: Math.min(w - CHIP_IN, Math.max(CHIP_IN, cen.x)), y: Math.min(h - CHIP_IN, Math.max(CHIP_IN, cen.y)) };
        const box = { l: CHIP_IN, r: w - CHIP_IN, t: CHIP_IN, b: h - CHIP_IN };
        const outs = shown.filter(a => a.out).sort((a, b) => a.d - b.d);   // o mais perto tem a vez primeiro
        const wants = outs.map(a => ({ id: a.id, s: rimParam(g, ray(c, a.ux, a.uy, box)) }));
        const free = (q: { x: number; y: number }) => q.y <= bottom && !blocks.some(r => q.x > r.l - CHIP_W && q.x < r.r + CHIP_W && q.y > r.t - CHIP_H && q.y < r.b + CHIP_H);
        const put = placeAlong(g, wants, free, (a, b) => Math.abs(a.x - b.x) < CHIP_W * 2 && Math.abs(a.y - b.y) < CHIP_H * 2);
        for (const a of outs) { const q = put.get(a.id)!; a.x = q.x; a.y = q.y; a.edge = true; a.fixed = true; }
      }
    }
    for (let pass = 0; pass < 4; pass++) {
      for (const a of shown) {
        if (a.fixed) continue;
        if (mine.front) {
          const dx = a.x - mine.x, dy = a.y - mine.y, d = Math.hypot(dx, dy);
          if (d < KEEP) { const ux = d > 2 ? dx / d : 0, uy = d > 2 ? dy / d : 1; a.x = mine.x + ux * KEEP; a.y = mine.y + uy * KEEP; }
        }
        for (const b of shown) {
          if (a === b || b.fixed) continue;
          // O chip de borda é alto (bolinha + distância embaixo): empilhado na vertical pede mais folga que lado a lado.
          const dx = b.x - a.x, dy = (b.y - a.y) * GAP_SQUASH, d = Math.hypot(dx, dy);
          if (d >= GAP) continue;
          const ux = d > 1 ? dx / d : 1, uy = d > 1 ? dy / d : 0, push = (GAP - d) / 2;
          a.x -= ux * push; a.y -= (uy * push) / GAP_SQUASH; b.x += ux * push; b.y += (uy * push) / GAP_SQUASH;
        }
      }
    }
    // O afastamento pode empurrar um chip de borda para fora da tela (o "5,1 km" de um chip largo passava da borda): volta para dentro.
    const w = canvas?.clientWidth ?? 0, h = canvas?.clientHeight ?? 0;
    if (w && h) for (const a of shown) if (a.edge && !a.fixed) { a.x = Math.min(w - EDGE - 6, Math.max(EDGE + 6, a.x)); a.y = Math.min(h - EDGE, Math.max(EDGE, a.y)); }
    for (const a of list) out.set(a.id, a);
    return out;
  });
  // Arcos de borda, como os da bússola: pino com missão fora da tela ganha um traço colado na borda do cartão,
  // no ponto em que a direção dele cruza a borda; o comprimento cresce com a urgência (arcSpan, em graus → px).
  // Só para lugares realmente fora da vista, e na direção real deles (a mesma do pino na borda).
  // O traço anda pelo contorno arredondado do cartão (rim.ts): passa pelos quatro cantos curvos, como o anel da bússola,
  // em vez de parar a 48 px de cada canto numa reta.
  const RIM = 7, PX_PER_DEG = 5;
  const rims = $derived.by(() => {
    const lay = layout;   // lido antes de tudo: é ele que faz isto ser refeito (o canvas não é reativo)
    const w = canvas?.clientWidth ?? 0, h = canvas?.clientHeight ?? 0;
    if (!w || !h) return [];
    const g = { w, h, inset: RIM, radius: CARD_R };
    const out: { id: string; color: string; off: boolean; d: string }[] = [];
    const c = { x: Math.min(w - RIM, Math.max(RIM, cen.x)), y: Math.min(h - RIM, Math.max(RIM, cen.y)) };
    for (const p of vis) {
      const at = lay.get(p.id);
      if (!at?.out || !withMissions(p.id)) continue;
      const ms = missions.filter(m => m.status !== 'done' && m.placeId === p.id);
      const half = Math.min((arcSpan(due(p.id), now) * PX_PER_DEG) / 2, rimLength(g) / 2 - 1);
      // Onde a direção dele cruza a caixa do traço; dali, o ponto mais perto do contorno arredondado.
      const hit = ray(c, at.ux, at.uy, { l: RIM, r: w - RIM, t: RIM, b: h - RIM });
      out.push({ id: p.id, color: p.color, off: ms.every(m => locked(m, world)), d: rimPath(g, rimParam(g, hit), half) });
    }
    return out;
  });

  // Faixa de destinos longe (fora do bairro): os com missão primeiro, depois o mais perto. Tocar leva até a ilha.
  const far = $derived(route ? [] : outside.map(o => o.p).sort((a, b) => Number(withMissions(b.id)) - Number(withMissions(a.id)) || a.distance - b.distance).slice(0, 8));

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
  // Sempre vidro escuro com ícone claro, também no tema claro: o mapa fica cinza no claro e ícone escuro sumia nele.
  const tone = $derived.by(() => { const c = blendHex(places.filter(p => withMissions(p.id)).map(p => p.color)); return { tintColor: c ? mixHex(c, '#000000', 0.58) : '#1a1a1a' }; });

  // Chegou ao lugar seguido: o pino dele vira um anel pulsando em volta de você.
  const here = $derived(route && route.distance <= ARRIVED ? route : null);
  // Concluído hoje e sem missão aberta: o pino ganha ✓ e apaga.
  const isDone = (id: string) => !withMissions(id) && doneIds.includes(id);

  // Painel do pino entra de baixo.
  function rise(_: Element) { return { duration: 260, easing: cubicOut, css: (t: number) => `transform: translateY(${(1 - t) * 110}%); opacity:${t}` }; }
</script>

<div class="dim" bind:this={dim} aria-hidden="true"></div>
<div class="card" class:closing bind:this={card} role="dialog" aria-modal="true" aria-label={msg.map_word()}>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="stage" bind:this={stage} onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} onwheel={wheel}>
    <div class="gl" bind:this={host}></div>
    {#if !area}<p class="wait">{ready ? msg.map_wait() : ''}</p>{/if}

    <!-- Mesmas peças da bússola: rastro pontilhado, linha tracejada até o destino, ícones soltos e a seta branca. -->
    <svg class="over" aria-hidden="true">
      <defs><linearGradient id="pin-shade" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".38" /><stop offset=".45" stop-color="#fff" stop-opacity="0" /><stop offset="1" stop-color="#000" stop-opacity=".35" /></linearGradient></defs>
      {#each rims as r (r.id)}
        <path class="rim" class:off={r.off} d={r.d} style="stroke:{r.color}" />
      {/each}
      {#if pick}
        <!-- marcando um ponto: sem rota nem guia, só o mapa e os pinos de referência -->
      {:else if roadPts && route}
        <polyline class="road" points={roadPts} style="stroke:{route.color}" />
        <polyline class="road-core" points={roadPts} />
      {:else if guideLine && guide}
        <line class="route" class:soft={!route} x1={guideLine.x1} y1={guideLine.y1} x2={guideLine.x2} y2={guideLine.y2} style="stroke:{guide.color}" />
      {/if}
    </svg>
    {#if where.bairro}
      <div class="where" role="status" bind:this={whereEl}><b>{where.bairro}</b>{#if where.perto}<small>{where.perto}</small>{/if}</div>
    {/if}
    {#each names as n (n.id)}
      <span class="nm {n.k}" style="left:{n.x}px;top:{n.y}px" aria-hidden="true">{n.t}</span>
    {/each}
    {#each pins as pin (pin.id)}
      {@const p = places.find(x => x.id === pin.id)}
      {@const at = layout.get(pin.id)}
      {#if p && at}
        {#if at.mode !== 'hidden'}
        <button class="pin" class:on={picked === p.id} class:chip={at.mode === 'edge'} class:quiet={!withMissions(p.id)} class:done={isDone(p.id)} style="left:{at.x}px;top:{at.y}px;color:{p.color};--on:{inkOn(p.color)};--a:{Math.atan2(at.ux, -at.uy)}rad"
          onclick={() => tapPin(p, at.edge)} aria-label="{p.name}, {meters(p.distance)}{isDone(p.id) ? msg.pin_done() : ''}">
          {#if at.mode === 'edge'}
            <span class="dot" aria-hidden="true"><i>{#if isDone(p.id)}<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>{:else}<Icon d={p.icon} />{/if}</i></span>
            <small class="far">{meters(p.distance)}</small>
          {:else}
          <!-- Mesmo volume da seta: corpo na cor do lugar, luz de cima, sombra no chão. -->
          <svg class="drop" viewBox="0 0 40 52" aria-hidden="true">
            <ellipse cx="20" cy="49" rx="9" ry="3" fill="#000" opacity=".45" />
            <path d="M20 48C20 48 4 32 4 19a16 16 0 1 1 32 0c0 13-16 29-16 29z" fill="currentColor" />
            <path d="M20 48C20 48 4 32 4 19a16 16 0 1 1 32 0c0 13-16 29-16 29z" fill="url(#pin-shade)" />
            <ellipse cx="15" cy="10" rx="7" ry="4" fill="#fff" opacity=".28" />
          </svg>
          <i>{#if isDone(p.id)}<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>{:else}<Icon d={p.icon} />{/if}</i>
          {/if}
        </button>
        {/if}
      {/if}
    {/each}
    {#if pick && spot && spotAt?.front}
      <svg class="spot" style="left:{spotAt.x}px;top:{spotAt.y}px" viewBox="0 0 40 52" aria-hidden="true">
        <ellipse cx="20" cy="49" rx="9" ry="3" fill="#000" opacity=".45" />
        <path d="M20 48C20 48 4 32 4 19a16 16 0 1 1 32 0c0 13-16 29-16 29z" fill="#f4f4f4" />
        <path d="M20 48C20 48 4 32 4 19a16 16 0 1 1 32 0c0 13-16 29-16 29z" fill="url(#pin-shade)" />
        <circle cx="20" cy="19" r="6" fill="var(--home)" stroke="#0c0c0c" stroke-width="2" />
      </svg>
    {/if}
    {#if here && mine.front}
      <div class="here" style="left:{mine.x}px;top:{mine.y}px;--c:{here.color}" role="status">
        <span class="ring"></span><span class="ring late"></span>
        <button class="tag" onclick={() => tapPin(here, false)} aria-label={msg.here_aria({ name: here.name })}><b>{msg.here_tag()}</b><small>{here.name}</small></button>
      </div>
    {/if}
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
    <!-- Vidro sem `live`: relê o mapa no máximo a cada 120 ms em vez de todo quadro (ler o WebGL trava a GPU). -->
    <button class="g round" use:glass={{ tint: 0.15, optics: tone, backdrop: '.card' }} onclick={close} aria-label={msg.map_close()}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
    </button>
    <!-- Norte: o mapa gira com você, então isto mostra para que lado fica o norte. -->
    <!-- Só a agulha gira; a letra fica sempre em pé para ler. -->
    <button class="north" onclick={() => { spin = 0; city?.tilt(51.5); }} aria-label={msg.north_aria()}><span class="needle" style="transform:rotate({-turned}deg)"><i></i></span><b>N</b></button>
    <button class="g round" class:off={centered} use:glass={{ tint: 0.15, optics: tone, backdrop: '.card' }} onclick={center} aria-label={msg.recenter()}>
      <Icon name="crosshair" />
    </button>
  </div>
  <!-- Mouse e touchpad não têm dois dedos para girar: estes botões fazem o giro e o zoom (só com ponteiro fino). -->
  <div class="hud">
    <button onclick={() => (spin = (spin + 15) % 360)} aria-label={msg.rotate_left()}>↺</button>
    <button onclick={() => (spin = (spin - 15) % 360)} aria-label={msg.rotate_right()}>↻</button>
    <button onclick={() => city && zoomTo(Math.max(4, city.dist * 0.75))} aria-label={msg.zoom_in()}>+</button>
    <button onclick={() => city && zoomTo(Math.min(40, city.dist / 0.75))} aria-label={msg.zoom_out()}>−</button>
  </div>

  <!-- No computador há espaço e teclado: buscar um endereço abre o lugar novo já preenchido. -->
  {#if panel && onfound && !pick}<div class="seek on-dark"><AddressSearch near={area?.center} onpick={onfound} look={{ tint: 0.15, optics: tone, backdrop: '.card' }} /></div>{/if}

  {#if sel}
    <div class="panel" bind:this={panelEl} transition:rise style="--c:{sel.color}">
      <div class="head">
        <i><Icon d={sel.icon} /></i>
        <div><b>{sel.name}</b><small>{meters(sel.distance)} daqui</small></div>
        <button class="x" onclick={() => (picked = null)} aria-label={msg.close()}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>
      {#each selMissions as m (m.id)}
        {@const off = locked(m, world)}
        <div class="m">
          <!-- O título só aparece na trilha (onde a ordem importa) ou quando a missão está travada; fora disso repetiria o lugar. -->
          {#if m.step || off || panel}
            <div class="mt"><b>{m.title}</b><small><span class:late={m.due < now}>{timeLeft(m.due, now)}</span> · <span data-p={m.priority}>{PRIORITIES[m.priority - 1].label}</span></small></div>
          {/if}
          {#if off || !panel}
          <div class="acts">
            {#if off}
              <span class="lock" title={msg.not_unlocked()}><Icon name="lock-simple" /></span>
            {:else}
              {#if m.status !== 'active'}<button class="chip" onclick={() => onstart(m)}>{msg.follow()}</button>{/if}
              <button class="chip on" style="--c:var(--home)" onclick={() => oncomplete(m)}>{msg.finish({ xp: xpFor(m, now) })}</button>
              {#if m.status === 'active' && onquit}
                <button class="chip quit" class:arm={quitting === m.id} aria-expanded={quitting === m.id} onclick={() => quit(m)}>{quitting === m.id ? msg.cancel() : msg.quit()}</button>
              {/if}
            {/if}
          </div>
          {/if}
          {#if !off && m.status === 'active' && onquit && quitting === m.id}
            {@const q = quitXp(m, sel.distance, now)}
            <div class="slidewrap"><SlideConfirm label={q ? msg.slide_quit_xp({ xp: q }) : msg.slide_quit_0()} onconfirm={() => { quitting = null; onquit(m); }} /></div>
          {/if}
        </div>
      {:else}
        <p class="none">{msg.map_none()}</p>
      {/each}
      <!-- Criar direto do mapa: a folha de missão abre por cima do cartão, já com este lugar escolhido. -->
      <button class="btn primary full new" style="--c:{sel.color}" onclick={() => onnew(sel.id)}>{msg.new_here()}</button>
    </div>
  {:else if pick}
    <div class="marking">
      <p>{spot ? msg.pick_tap_again() : msg.pick_tap()}</p>
      <button class="btn primary full" style="--c:var(--home)" disabled={!spot} onclick={() => { if (spot) { pick?.(spot); close(); } }}>{msg.use_spot()}</button>
    </div>
  {:else if far.length}
    <nav class="far" aria-label={msg.far_aria()}>
      {#each far as p (p.id)}
        <button style="--c:{p.color}" class:quiet={!withMissions(p.id)} onclick={() => goTo(p)}>
          <i><Icon d={p.icon} /></i><span><b>{p.name}</b><small>{waiting === p.id ? msg.loading() : meters(p.distance)}</small></span>
        </button>
      {/each}
    </nav>
  {:else}
    <p class="hint">{places.length ? msg.pins_hint() : msg.pins_empty()}</p>
  {/if}
</div>
<!-- Crédito fora do cartão, centrado e na mesma linha visual da dica: não cobre o mapa. -->
{#if area}<p class="credit">{creditOf(area)}</p>{/if}

<style>
  .dim { position: fixed; inset: 0; z-index: 6; background: #050505; animation: fade .3s; }
  @keyframes fade { from { opacity: 0; } }
  .card { position: fixed; z-index: 7; inset: calc(8px + env(safe-area-inset-top)) 10px calc(26px + env(safe-area-inset-bottom)); border-radius: 44px; overflow: hidden;
    background: #111; clip-path: inset(0 round 44px); }
  @media (min-width: 820px) { .card { inset: 24px 24px 40px; max-width: 1100px; margin: 0 auto; } .credit { bottom: 14px; } }
  /* No computador o mapa usa a janela toda. */
  @media (min-width: 820px) and (hover: hover) and (pointer: fine) { .card { inset: 16px 16px 36px; max-width: none; } }
  .stage { position: absolute; inset: 0; touch-action: none; cursor: grab; will-change: transform; }
  /* Botões e faixa entram depois que o círculo abriu e somem logo ao fechar (o vidro deles só é refeito no fim). */
  .top, .hud, .far, .hint { animation: fade .2s .44s backwards; transition: opacity .12s; }
  .closing .top, .closing .hud, .closing .far, .closing .hint, .closing .panel { opacity: 0; }
  .stage:active { cursor: grabbing; }
  .gl, .gl :global(canvas) { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .wait { position: absolute; left: 0; right: 0; top: 50%; text-align: center; color: #d4d4d4; font-size: 14px; pointer-events: none; }

  .over { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible; }
  .road { fill: none; stroke-width: 7; stroke-linecap: round; stroke-linejoin: round; opacity: .92; }
  .road-core { fill: none; stroke: rgb(var(--w) / 0.69); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: .5 8; }
  line.route { stroke-width: 3; stroke-linecap: round; stroke-dasharray: 0.1 9; opacity: .9; }
  line.route.soft { opacity: .5; }
  path.rim { fill: none; stroke-width: 6; stroke-linecap: round; stroke-linejoin: round; opacity: .9; }
  path.rim.off { opacity: .35; }
  /* Ponta da gota no lugar exato; alvo de toque de 48px. */
  .where { position: absolute; top: calc(env(safe-area-inset-top, 0px) + 78px); left: 50%; transform: translateX(-50%); display: grid; justify-items: center; gap: 1px; max-width: 60%; padding: 5px 12px; border-radius: 14px; background: color-mix(in srgb, var(--bg, #000) 62%, transparent); backdrop-filter: blur(8px); pointer-events: none; z-index: 2; text-align: center; }
  .where b { font-size: 12px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: var(--ink); }
  .where small { font-size: 10.5px; opacity: .65; color: var(--ink); }
  .nm { position: absolute; transform: translate(-50%, -50%); max-width: 150px; text-align: center; font-size: 10.5px; font-weight: 600; letter-spacing: .04em; line-height: 1.15; color: var(--ink); opacity: .72; pointer-events: none; text-shadow: 0 0 3px var(--bg, #000), 0 0 6px var(--bg, #000); z-index: 0; }
  .nm.bairro { font-size: 12px; letter-spacing: .12em; text-transform: uppercase; opacity: .82; }
  .nm.agua { font-style: italic; color: var(--map-water); }
  .nm.verde, .nm.morro { color: var(--map-green); }
  .nm.via { font-size: 9.5px; font-weight: 500; opacity: .55; }
  .nm.rua { font-size: 9px; font-weight: 500; opacity: .5; letter-spacing: .02em; }
  .nm.lugar { font-size: 10px; font-weight: 600; opacity: .8; }
  .pin { position: absolute; width: 48px; height: 56px; margin: -52px 0 0 -24px; display: grid; place-items: start center; z-index: 1; transform-origin: 50% 92%; transition: transform .2s cubic-bezier(.2,1.4,.4,1), opacity .2s; }
  .drop { position: absolute; left: 6px; top: 2px; width: 36px; height: 47px; overflow: visible; filter: drop-shadow(0 3px 5px #0009); }
  .pin i { position: relative; margin-top: 9px; width: 18px; height: 18px; color: var(--on, #fff);   /* tinta que contrasta com a cor do lugar */ filter: drop-shadow(0 1px 1px #0006); }
  .pin i svg { width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
  /* Pinos sempre opacos: o estado vem da cor, não de transparência. */
  .pin.quiet .drop { filter: saturate(.7) drop-shadow(0 3px 5px #0009); }
  .pin.done .drop { filter: saturate(.4) drop-shadow(0 3px 5px #0009); }
  .pin.on { transform: scale(1.25); z-index: 2; }
  /* Marcador de borda: lugar fora do que a câmera mostra. Disco pequeno na cor do lugar, seta apontando o rumo e a distância escrita:
     nunca confunde com a gota 3D de um lugar que está ali na vista. */
  .pin.chip { width: auto; min-width: 48px; height: auto; margin: 0; transform: translate(-50%, -50%); padding: 0; background: none; overflow: visible; display: flex; flex-direction: column; align-items: center; gap: 3px; transform-origin: 50% 50%; }
  .pin.chip .dot { position: relative; flex: none; width: 30px; height: 30px; border-radius: 50%; background: currentColor; box-shadow: 0 0 0 2px #000a, 0 3px 8px #0009; display: grid; place-items: center; }
  .pin.chip .dot::after { content: ''; position: absolute; left: 50%; top: 50%; width: 0; height: 0; border-left: 6px solid transparent; border-right: 6px solid transparent; border-bottom: 9px solid currentColor; margin: -4.5px 0 0 -6px; transform: rotate(var(--a)) translateY(-24px); filter: drop-shadow(0 0 1px #000); }
  .pin.chip .dot i { margin: 0; width: 16px; height: 16px; }
  .pin.chip .far { position: static; transform: none; white-space: nowrap; font: 600 11px/1 inherit; color: #fff; padding: 3px 7px; border-radius: 99px; background: #000b; font-variant-numeric: tabular-nums; }
  .pin.chip.quiet { opacity: .85; }
  /* "Você está aqui": dois anéis na cor do lugar saindo de você, rótulo acima. */
  .here { position: absolute; width: 0; height: 0; pointer-events: none; z-index: 1; }
  .ring { position: absolute; left: -40px; top: -40px; width: 80px; height: 80px; border-radius: 50%; border: 3px solid var(--c); animation: ring 2s cubic-bezier(.2,.6,.4,1) infinite; }
  .ring.late { animation-delay: 1s; }
  @keyframes ring { from { transform: scale(.35); opacity: .9; } to { transform: scale(1.4); opacity: 0; } }
  .here .tag { pointer-events: auto; position: absolute; left: 50%; bottom: 34px; transform: translateX(-50%); white-space: nowrap; text-align: center; padding: 5px 11px; border-radius: 99px;
    background: color-mix(in srgb, var(--c) 82%, #000); box-shadow: 0 4px 14px #0008; font: 600 12px/1.2 inherit; }
  .here b { display: block; }
  .here .tag, .here small { color: #fff; text-shadow: 0 1px 2px #0008; }
  .here small { display: block; font-weight: 400; font-size: 11px; opacity: .85; }
  @media (prefers-reduced-motion: reduce) { .ring { animation: none; opacity: .5; } .ring.late { display: none; } }
  .me { position: absolute; width: 44px; height: 40px; margin: -24px 0 0 -22px; pointer-events: none; overflow: visible; }
  .vignette { position: absolute; inset: 0; pointer-events: none;
    background: radial-gradient(60% 18% at 64% 0%, #b39a7620, transparent), linear-gradient(#00000070, transparent 22%, transparent 70%, #00000080);
    border-radius: inherit; }
  /* Longe da curva do canto (raio 44): os botões não são cortados. */
  .hud { display: none; position: absolute; z-index: 3; top: 76px; right: 24px; gap: 6px; }
  .hud button { width: 36px; height: 36px; border-radius: 50%; background: color-mix(in srgb, #000 62%, transparent); color: #f1f1f1; font-size: 18px; line-height: 1; box-shadow: inset 0 0 0 1px #fff2; }
  .hud button:hover { background: color-mix(in srgb, #000 82%, transparent); }
  @media (hover: hover) and (pointer: fine) { .hud { display: grid; } }
  /* Busca do computador: no topo e no centro, na linha do voltar; o norte e o chip "onde estou" descem para baixo dela. */
  .seek { position: absolute; z-index: 3; top: 20px; left: 50%; translate: -50% 0; width: min(340px, calc(100% - 160px)); }
  .seek :global(.pill) { border-radius: 999px; background: #161616e6; box-shadow: inset 0 0 0 1px #ffffff24; }
  .seek :global(.field) { display: block; min-height: 48px; padding: 0 20px; border-radius: 999px; background: transparent; color: #f4f4f4; }
  .seek :global(.field::placeholder) { color: #cfcfcf; }
  .seek :global(.group) { margin-top: 52px; background: #111e; border-radius: 16px; padding: 4px; }
  .seek :global(.msg:not(.approx)) { margin-top: 52px; text-align: center; }
  .card:has(.seek) .north { translate: 0 56px; }
  .card:has(.seek) .where { top: calc(env(safe-area-inset-top, 0px) + 118px); }
  .top { position: absolute; z-index: 3; top: 20px; left: 20px; right: 20px; display: flex; justify-content: space-between; pointer-events: none; }
  .g { pointer-events: auto; transition: opacity .2s; color: #f4f4f4; }
  .g :global(svg) { width: 22px; height: 22px; }
  .g svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
  .g.off { opacity: .45; }
  .north { position: relative; pointer-events: auto; padding: 0; align-self: center; width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center;
    background: #0a0a0acc; box-shadow: 0 0 0 1px #ffffff1f; }
  .needle { position: absolute; inset: 0; will-change: transform; }
  .north b { font-size: 11px; font-weight: 600; color: #f1f1f1; letter-spacing: .02em; }
  .north i { position: absolute; top: -3px; left: 50%; margin-left: -4px; border: 4px solid transparent; border-bottom: 7px solid #ff5a4f; border-top: 0; }
  .credit { position: fixed; z-index: 7; left: 0; right: 0; bottom: calc(6px + env(safe-area-inset-bottom)); text-align: center; font-size: 10px; color: var(--faint);
    pointer-events: none; animation: fade .3s; }

  .spot { position: absolute; width: 36px; height: 47px; margin: -47px 0 0 -18px; pointer-events: none; z-index: 2; overflow: visible; filter: drop-shadow(0 3px 5px #0009); animation: drop .25s cubic-bezier(.2,1.4,.4,1); }
  @keyframes drop { from { transform: translateY(-14px); opacity: 0; } }
  .marking { position: absolute; z-index: 3; left: 20px; right: 20px; bottom: 20px; display: grid; gap: 10px; text-align: center; }
  .marking p { margin: 0; font-size: 13px; color: #ececec; text-shadow: 0 1px 6px #000; }
  .hint { position: absolute; left: 0; right: 0; bottom: 22px; text-align: center; font-size: 13px; color: #e2e2e2; pointer-events: none; text-shadow: 0 1px 6px #000; }
  .far { position: absolute; z-index: 3; left: 0; right: 0; bottom: 14px; display: flex; gap: 8px; padding: 0 18px; overflow-x: auto; scrollbar-width: none; }
  .far::-webkit-scrollbar { display: none; }
  .far button { color: #f4f4f4; flex: none; display: flex; align-items: center; gap: 8px; height: 46px; padding: 0 14px 0 10px; border-radius: 23px;
    background: #0d0d0dd9; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c) 45%, transparent); text-align: left; }
  .far button.quiet { box-shadow: inset 0 0 0 1px #ffffff1f; }
  .far i { width: 22px; height: 22px; color: var(--c-ink, var(--c)); }
  .far b { display: block; font-size: 13px; font-weight: 600; max-width: 120px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .far small { display: block; font-size: 11px; color: #b4b4b4; font-variant-numeric: tabular-nums; }
  .panel { position: absolute; z-index: 3; left: 8px; right: 8px; bottom: 8px; max-height: 55%; overflow-y: auto; padding: 16px 16px 10px; border-radius: 36px; color: var(--ink); /* 44 do cartão − 8 de folga: curvas concêntricas */
    background: var(--sheet); -webkit-backdrop-filter: blur(40px) saturate(1.8); backdrop-filter: blur(40px) saturate(1.8); }
  .head { display: grid; grid-template-columns: 40px 1fr 40px; gap: 12px; align-items: center; padding: 0 0 8px 4px; }
  .late { color: var(--bad); }
  .head i { width: 40px; height: 40px; padding: 6px; color: var(--c-ink, var(--c)); }
  .head b { display: block; font-size: 20px; font-weight: 700; letter-spacing: -.025em; }
  .head small { font-size: 13px; color: var(--dim); }
  .x { width: 32px; height: 32px; justify-self: end; display: grid; place-items: center; border-radius: 50%; background: var(--fill2); color: var(--ink2); }
  .x svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
  .m { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 12px 4px; border-top: 1px solid var(--line); }
  .mt { width: 100%; min-width: 0; text-align: center; }
  .acts { width: 100%; display: flex; justify-content: center; gap: 8px; }
  .acts .chip { flex: 1 1 0; max-width: 190px; justify-content: center; }
  .mt b { display: block; font-weight: 500; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .mt small { display: block; font-size: 12px; color: var(--dim); font-variant-numeric: tabular-nums; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .mt [data-p='3'] { color: var(--bad); } .mt [data-p='2'] { color: var(--prio-mid); }
  .m .chip { min-height: 40px; padding: 0 14px; font-size: 14px; }
  .lock { width: 20px; height: 20px; color: var(--faint); }
  .new { width: 100%; margin: 8px 0 6px; }
  .none { padding: 8px 4px 6px; color: var(--dim); font-size: 14px; font-weight: 400; }
  .chip.quit.arm { background: #ff6b5a26; color: #ff8a7a; }
  .slidewrap { width: 100%; }
</style>
