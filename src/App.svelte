<script module lang="ts">
  import { m as msg } from './paraglide/messages.js';
  import { getLocale } from './paraglide/runtime.js';
  document.documentElement.lang = getLocale();
  export function fadeIn(_: Element) { return { duration: 260, css: (t: number) => `opacity:${t}` }; }
</script>

<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { track, trackScreen } from './lib/observability/analytics';
  import { screenPath } from './lib/observability/events';
  import Compass, { type Spot } from './lib/Compass.svelte';
  import { delta, meters, norm, turnHint, distTo, bearingTo, toMeters, type Fix, type Pos } from './lib/geo';
  import { startGps, type GpsFix } from './lib/gps';
  import { advise, type Advice } from './lib/advisories';
  import { fetchRain } from './lib/weather';
  import { creditOf, loadArea, RADIUS, type Area } from './lib/osm';
  import { warmAhead } from './lib/tiles';
  import { dropAt, mapReach, recenterAt, RING_MIN, ringRadius, visionAhead } from './lib/ring';
  import { loadAuto, saveAuto, loadSeen, saveSeen, loadAvatar, loadBooked, loadOwed, saveOwed, loadDefs, loadMail, mailActive, saveBooked, saveMail, loadMissions, loadName, loadPlaces, loadView, saveAvatar, saveDefs, saveMissions, saveName, savePlaces, saveView } from './lib/store';
  import { startCompass } from './lib/heading';
  import { apply, decay, learn, MIN_SPEED, NO_BIAS } from './lib/bias';
  import { buildGraph, findRoute, remaining, OFF_ROUTE, type Route } from './lib/route';
  import { sunPosition } from './lib/sun';
  import { glass, refreshGlass, remeasureGlass } from './lib/glass/action';
  import { blendHex, mixHex } from './lib/tint';
  import Icon from './lib/Icon.svelte';
  import { panel } from './lib/panel';
  import EmptyArt from './lib/EmptyArt.svelte';
  import AddressSearch from './lib/AddressSearch.svelte';
  import MissionForm, { type Keep } from './lib/MissionForm.svelte';
  import IconPicker from './lib/IconPicker.svelte';
  import ColorPicker from './lib/ColorPicker.svelte';
  import WherePicker from './lib/WherePicker.svelte';
  import Profile from './lib/Profile.svelte';
  import MapCard from './lib/MapCard.svelte';
  // Painel de diagnóstico do rumo: só com ?debug=1 na URL; carregado à parte, fora do bundle normal.
  const debug = new URLSearchParams(location.search).has('debug');
  const loadDebug = debug ? import('./lib/Debug.svelte') : null;
  import Sheet from './lib/Sheet.svelte';
  import Tasks from './lib/Tasks.svelte';
  import Trail from './lib/Trail.svelte';
  import { applyTheme, chromeColor, initialLight, loadPref, savePref, setChrome, type Pref } from './lib/theme';
  import Morph from './lib/ui/Morph.svelte';
  import SlideConfirm from './lib/ui/SlideConfirm.svelte';
  import GlassDialog from './lib/ui/GlassDialog.svelte';
  import GlassDropdownMenu from './lib/ui/GlassDropdownMenu.svelte';
  import { toFix } from './lib/islands';
  import { type Note } from './lib/Notice.svelte';
  import Toaster from './lib/ui/Toaster.svelte';
  import Onboarding from './lib/Onboarding.svelte';
  import LevelUp from './lib/LevelUp.svelte';
  import { compassCapable } from './lib/profile';
  import { levelOf, missedXp, titleOf, totalXp } from './lib/game';
  import { pending, validEmail, type Item } from './lib/reminders';
  import { confirmToken, notifyEvent, syncReminders } from './lib/remindersSync';
  import type { EventInfo, EventKind } from './lib/reminders';
  import { BASIC } from './lib/iconsBasic';
  import { ARRIVED, DWELL, arrivedNow, startAlerts, HERE, PRIORITIES, describe, locked, met, timeLeft, uid, xpFor, quitXp, missing, rulesSummary, trailAdd, trailDrop, trailMove, trailNext, trailOf, endOfDay, purgeToday, type Mission, type PlaceDef, type World } from './lib/missions';
  import { locate, start as origin } from './lib/mock';

  let missions = $state(loadMissions() ?? []);
  // Lugares "só de hoje" de dias anteriores (sem missão aberta) saem ao abrir o app.
  let defs = $state<PlaceDef[]>(purgeToday(loadDefs() ?? [], loadMissions() ?? [], Date.now()));
  let view = $state<'bussola' | 'perfil'>(loadView() ?? (compassCapable() ? 'bussola' : 'perfil'));
  let tasksOpen = $state(false);
  let themePref = $state<Pref>(loadPref());
  let light = $state(initialLight());   // tema resolvido (claro?): o mapa 3D e a bússola trocam de paleta
  // As barras já saem na cor certa (folha aberta escurece, mapa é escuro) quando o tema muda: nada de um quadro na cor base.
  $effect(() => { const p = themePref; savePref(p); return applyTheme(p, v => (light = v), l => untrack(() => barColor(l))); });
  let seenLight: boolean | undefined;
  $effect(() => { const l = light; if (seenLight !== undefined && seenLight !== l) remeasureGlass(); seenLight = l; });
  // iOS rola a página por baixo (teclado, foco): o <main> é fixo e a rolagem do documento volta a zero, senão a bússola sai do centro.
  $effect(() => {
    const back = () => { if (scrollY || scrollX) scrollTo(0, 0); };
    addEventListener('scroll', back, { passive: true }); visualViewport?.addEventListener('resize', back); addEventListener('focusout', () => setTimeout(back, 60));
    return () => { removeEventListener('scroll', back); visualViewport?.removeEventListener('resize', back); };
  });
  let name = $state(loadName());
  let avatar = $state(loadAvatar());
  let mail = $state(loadMail());
  const email = $derived(mail.email);
  const mailOn = $derived(mailActive(mail));
  // Boas-vindas só para quem chega sem nada (sem missões nem lugares) e ainda não viu; dá para rever no Perfil.
  let intro = $state(!loadSeen() && !(loadMissions()?.length) && !Object.keys(loadPlaces()).length);
  const endIntro = () => { intro = false; saveSeen(); };
  let now = $state(Date.now());
  let target = $state(0), heading = $state(0);
  // Rumo cru do sensor e o desvio dele em relação ao GPS (aprendido em movimento; ver bias.ts).
  let raw = NaN, lastFix = 0;
  let bias = $state(NO_BIAS);
  let me = $state<Pos>(origin);
  let trail = $state<Pos[]>([origin]);

  // Folhas empilhadas. Cada lugar se edita em sub-folhas curtas (nome, ícone, cor, onde fica), em vez de um formulário gigante.
  // target null = o rascunho do lugar novo; senão, o id do lugar salvo.
  type Panel =
    | { k: 'missions'; place: string } | { k: 'places' } | { k: 'trail' } | { k: 'place'; id: string } | { k: 'placeNew' }
    | { k: 'pName' | 'pIcon' | 'pColor' | 'pWhere'; target: string | null }
    | { k: 'edit'; mission: Mission | null; preset: string; keep?: Keep };
  let stack = $state<Panel[]>([]);
  const top = $derived(stack.at(-1));
  let dir = $state(1);   // 1 = entrando numa sub-folha, -1 = voltando (o conteúdo desliza para o lado certo)
  const push = (p: Panel) => { dir = 1; stack = [...stack, p]; };
  const pop = () => { dir = -1; stack = stack.slice(0, -1); };
  const closeAll = () => (stack = []);
  let openId = $state<string | null>(null);
  const saved = $derived(defs.filter(d => !d.until));   // lugares de "só hoje" não entram na lista
  const wideQ = matchMedia('(min-width: 820px)');
  let wide = $state(wideQ.matches);
  let mapFrom = $state<DOMRect | null>(null), mapOpen = $state(false);
  // One `$pageview` per screen: fixed words only (view, map, sheet kind), never a mission or place id.
  const screen = $derived(screenPath(view, mapOpen, top?.k));
  $effect(() => trackScreen(screen));

  type Draft = { name: string; iconName: string; icon: string; color: string; address?: string; at?: Fix };
  const blank = (): Draft => { const b = BASIC[BASIC.length - 1]; return { name: '', iconName: b.icon, icon: b.path, color: '#b98cff' }; };
  let draft = $state<Draft>(blank());

  // Avisos e celebrações.
  let notes = $state<Note[]>([]);   // pilha de avisos: o mais novo na frente, no máximo 3
  let levelUp = $state<number | null>(null);
  let pop_ = $state<{ id: string; n: number } | null>(null);   // ícone que acabou de ganhar missão: cai na borda da bússola
  let pulse = $state(0);                                       // onda saindo da seta ao chegar
  let flyXp = $state<{ n: number; xp: number } | null>(null);  // "+25" voando até o anel do perfil
  let ringBump = $state(0);

  let gps = $state<'ask' | 'wait' | 'on' | 'denied' | 'unavailable'>('ask');
  let fix = $state<GpsFix | null>(null);
  let lastFixAt = $state<number | null>(null);
  // Avisos de percurso: internet (online/lenta), chuva e o que o GPS está entregando.
  let online = $state(typeof navigator === 'undefined' || navigator.onLine !== false);
  let net = $state<{ type?: string; rtt?: number }>({});
  let rain = $state<number | null>(null);
  let anchor = $state<Fix | null>(null);
  let stored = $state<Record<string, Fix>>(Object.fromEntries(Object.entries(loadPlaces()).filter(([id]) => defs.some(d => d.id === id))));
  let area = $state<Area | null>(null);
  let areaMsg = $state('');
  let areaBusy = false, areaRetry = 0;
  let areaErr = $state(false);
  let stopGps: (() => void) | undefined;
  let sensor = $state<'off' | 'on' | 'missing' | 'denied'>('off');
  let stop: (() => void) | undefined;

  const known = $derived(anchor ? defs.filter(d => stored[d.id]).map(d => ({ id: d.id, name: d.name, icon: d.icon, color: d.color, ...toMeters(stored[d.id], anchor!) })) : []);
  const places = $derived(locate(known, me));
  const world = $derived<World>({ missions, places, now: new Date(now) });
  const open = $derived(missions.filter(m => m.status !== 'done').sort((a, b) => b.priority - a.priority || a.due - b.due));
  const active = $derived(open.find(m => m.status === 'active'));
  // Próxima parada da trilha, para o mapa mostrar (apagada) o que vem depois.
  const nextStep = $derived(active ? trailNext(missions, world, active) : undefined);
  // Todo lugar salvo aparece na bússola. Sem missão, fica apagado e sem arco.
  const spots = $derived.by<Spot[]>(() =>
    places.map(place => {
      const list = open.filter(m => m.placeId === place.id);
      return { place, missions: list, locked: list.length > 0 && list.every(m => locked(m, world)) };
    }));
  const def = (id: string | null) => defs.find(d => d.id === id);
  const located = (id: string) => places.find(p => p.id === id);
  const placeOf = (m: Mission) => located(m.placeId ?? '');
  const listPlace = $derived(top?.k === 'missions' ? top.place : null);
  const here = $derived(located(listPlace ?? ''));
  const shown = $derived(listPlace === 'all' ? open : open.filter(m => m.placeId === listPlace));
  const goal = $derived(active && placeOf(active));
  // Lugares com missão concluída hoje: o mapa mostra o pino deles com ✓ e apagado.
  const doneToday = $derived(missions.filter(m => m.status === 'done' && !m.quit && (m.doneAt ?? 0) >= new Date(now).setHours(0, 0, 0, 0) && m.placeId).map(m => m.placeId!));
  const nextPlace = $derived(nextStep && active?.step ? placeOf(nextStep) ?? null : null);
  // O vidro da interface toma o tom dos pins: a pílula, o do lugar que você segue (ou o da missão mais urgente);
  // os botões, a mistura de todos os pins com missão. Escurecido, para continuar sendo vidro e não um botão colorido.
  const urgent = (s: Spot) => Math.min(...s.missions.map(m => m.due));
  const guideColor = $derived(goal?.color ?? spots.filter(s => s.missions.length && !s.locked && s.place.distance > HERE).sort((a, b) => urgent(a) - urgent(b))[0]?.place.color ?? null);
  const pinMix = $derived(blendHex(spots.filter(s => s.missions.length).map(s => s.place.color)));
  const glassTone = (c: string | null) => (c ? { tintColor: light ? mixHex(c, '#ffffff', 0.55) : mixHex(c, '#000000', 0.58) } : undefined);
  const turn = $derived(goal ? delta(heading, goal.bearing) : 0);
  const hint = $derived<[string, string]>(panel || sensor === 'missing' || sensor === 'denied' ? [msg.hint_drag_1(), msg.hint_drag_2()] : [msg.hint_turn_1(), msg.hint_turn_2()]);
  const arrived = $derived(!!goal && goal.distance <= ARRIVED);
  const label = $derived(
    active ? (goal ? (arrived ? msg.pill_arrived({ name: goal.name }) : `${turnHint(turn)} · ${meters(goal.distance)}`) : active.title)
    : open.length ? msg.missions_n({ count: open.length }) : msg.create_mission());
  const xp = $derived(totalXp(missions, now));
  const lv = $derived(levelOf(xp));
  const status = $derived({
    ask: msg.gps_ask(), wait: msg.gps_wait(),
    on: [fix ? msg.gps_acc({ m: Math.round(fix.acc) }) : '', areaMsg].filter(Boolean).join(' · '),
    denied: msg.gps_denied(), unavailable: msg.gps_unavailable(),
  }[gps]);
  const dot = $derived(gps === 'denied' || gps === 'unavailable' || areaErr ? 'bad' : gps === 'on' && area ? 'ok' : 'wait');
  const initials = $derived(name.match(/\p{L}+/gu)?.slice(0, 2).map(w => w[0].toUpperCase()).join('') ?? '');
  const RING = 2 * Math.PI * 22;
  // Lugar que uma sub-folha está editando (rascunho ou salvo), com os mesmos campos.
  const editing = $derived.by<Draft | null>(() => {
    if (!top || !('target' in top)) return null;
    if (top.target === null) return draft;
    const d = def(top.target);
    return d ? { name: d.name, iconName: d.iconName, icon: d.icon, color: d.color, address: d.address } : null;
  });

  $effect(() => saveMissions($state.snapshot(missions)));
  // Folhas abertas por cima do mapa; ao marcar um ponto (parada só de hoje) é o contrário: o mapa fica por cima da folha.
  $effect(() => { document.body.classList.toggle('over-map', mapOpen && !picking); });
  $effect(() => saveDefs($state.snapshot(defs)));
  $effect(() => saveName(name));
  $effect(() => saveMail($state.snapshot(mail)));
  // Link do e-mail de confirmação (?confirmar=token): troca o token pela prova e limpa o endereço da barra.
  onMount(async () => {
    const token = new URLSearchParams(location.search).get('confirmar');
    if (!token) return;
    history.replaceState(null, '', location.pathname);
    const r = await confirmToken(token);
    if (r) { mail = { email: r.email, proof: r.proof, proofEmail: r.email }; say({ title: msg.mail_ok_title(), body: msg.mail_ok_body() }); }
    else say({ title: msg.mail_old_title(), body: msg.mail_old_body() });
  });

  // Lembretes por e-mail: com e-mail salvo, o servidor agenda "vence em 1 h" e "venceu" pelo Resend.
  // Refaz só quando o conjunto de prazos ou o e-mail muda, 3 s depois da última edição. Sem e-mail, cancela o que havia.
  const remindKey = $derived(JSON.stringify([mailOn ? email : '', mail.proof, pending(missions, id => def(id)?.name, Math.floor(now / 6e4) * 6e4)]));
  $effect(() => {
    const key = remindKey;
    const t = setTimeout(async () => {
      const [to, proof, items] = JSON.parse(key) as [string, string, Item[]];
      const r = await syncReminders(validEmail(to) ? to : '', proof, items, loadBooked(), fetch, loadOwed());
      if (r) { saveBooked(r.booked); saveOwed(r.owed); }
    }, 800);   // curto: concluir a missão tem que cancelar o "venceu" antes de qualquer fechar de app
    return () => clearTimeout(t);
  });
  $effect(() => saveAvatar(avatar));
  // Folha, mapa ou nível abrindo/fechando: depois da animação o vidro refaz a foto do que está atrás dele.
  $effect(() => {
    void stack.length; void top?.k; void mapOpen; void levelUp; void view;
    const t = [setTimeout(refreshGlass, 80), setTimeout(refreshGlass, 650)];
    return () => t.forEach(clearTimeout);
  });
  const barColor = (l: boolean) => chromeColor(l, { map: mapOpen, dim: !!levelUp || !!(top && !wide && view === 'bussola') });
  $effect(() => setChrome(barColor(light)));
  $effect(() => {
    const read = () => { const c = (navigator as unknown as { connection?: { effectiveType?: string; rtt?: number } }).connection; net = { type: c?.effectiveType, rtt: c?.rtt }; online = navigator.onLine !== false; };
    read();
    const c = (navigator as unknown as { connection?: EventTarget }).connection;
    addEventListener('online', read); addEventListener('offline', read); c?.addEventListener('change', read);
    return () => { removeEventListener('online', read); removeEventListener('offline', read); c?.removeEventListener('change', read); };
  });
  // Chuva: só consulta com missão sendo seguida e internet, a cada 10 min (e logo ao começar a seguir).
  $effect(() => {
    if (!active || !online || !anchor) { rain = null; return; }
    // Posição lida sem seguir o GPS: senão cada leitura (1 Hz) refaria a consulta; ela refaz só quando começa/pausa ou a rede volta.
    const a = anchor, at = untrack(() => ({ lat: fix?.lat ?? a.lat, lon: fix?.lon ?? a.lon }));
    let live = true;
    const run = () => fetchRain(at.lat, at.lon).then(v => { if (live) rain = v; });
    void run(); const t = setInterval(run, 600000);
    return () => { live = false; clearInterval(t); };
  });
  const advice = $derived(advise({ now, gps, acc: fix?.acc ?? null, lastFixAt, goalDistance: goal?.distance ?? null, online, netType: net.type, rtt: net.rtt, rain, following: !!active, reach: mapReach(area?.radius ?? RADIUS) }));
  const adviceText = (a: Advice) => ({
    gps_lost: () => msg.advice_gps_lost({ n: a.n ?? 0 }), gps_weak: () => msg.advice_gps_weak({ n: a.n ?? 0 }), offline: () => msg.advice_offline(), slow: () => msg.advice_slow(),
    far: () => msg.advice_far({ km: meters(a.n ?? 0) }), rain: () => msg.advice_rain(),
  }[a.id]());
  // Mostra o mais importante; avisa uma vez (toque de vibração leve) quando um novo aparece.
  const adviceTop = $derived(advice[0] ?? null);
  let seenAdvice = '';
  $effect(() => { const id = adviceTop?.id ?? ''; if (id && id !== seenAdvice && adviceTop?.level === 'warn') navigator.vibrate?.(20); seenAdvice = id; });
  $effect(() => { if (top?.k === 'missions' && !shown.length) pop(); });

  onMount(() => {
    const onWide = () => (wide = wideQ.matches);
    wideQ.addEventListener('change', onWide);
    const t = setInterval(() => (now = Date.now()), 1000);
    navigator.permissions?.query({ name: 'geolocation' }).then(s => { if (s.state === 'granted') useGps(); }).catch(() => {}).finally(() => (settled = true));
    const late = setTimeout(endSplash, 3000);   // sem bairro em 3 s (rede lenta): mostra o que tiver
    return () => { clearInterval(t); clearTimeout(late); stop?.(); stopGps?.(); wideQ.removeEventListener('change', onWide); };
  });

  // Abertura (index.html): sai quando há algo útil para ver — o bairro real, um erro, o convite do GPS,
  // a introdução ou outra tela que não a bússola. Nunca a cidade de exemplo.
  let settled = $state(false);
  function endSplash() {
    const s = document.getElementById('splash');
    if (!s || s.dataset.ending) return;
    s.dataset.ending = '1';
    s.classList.add('out');
    setTimeout(() => s.remove(), 400);
  }
  $effect(() => { if (area || areaErr || intro || view !== 'bussola' || (settled && gps !== 'wait' && gps !== 'on')) endSplash(); });

  // Chegada com folga: avisa ao entrar em 80 m e só "desarma" depois de sair de 130 m.
  // Antes, o GPS oscilando na borda repetia o aviso a cada poucos segundos.
  let armed = true, arrivedFor: string | null = null;
  $effect(() => {
    if (!active || !goal) { armed = true; arrivedFor = null; return; }
    if (arrivedFor !== active.id) { armed = true; arrivedFor = active.id; }
    if (armed && goal.distance <= ARRIVED) {
      armed = false;
      navigator.vibrate?.([40, 60, 40]);
      pulse++;
      say({ title: msg.n_arrived_title({ name: goal.name }), body: msg.n_arrived_body({ title: active.title }), icon: goal.icon, color: goal.color });
    } else if (!armed && goal.distance > 130) armed = true;
  });
  let wasAligned = false;
  $effect(() => {
    const ok = !!goal && Math.abs(turn) <= 8;
    if (ok && !wasAligned) navigator.vibrate?.(30);
    wasAligned = ok;
  });

  async function useSensor() {
    if (sensor === 'on') return;
    try { stop = await startCompass(deg => { raw = deg; target = apply(deg, bias); }); sensor = 'on'; }
    catch (e) { sensor = (e as Error).message === 'no-sensor' ? 'missing' : 'denied'; }
  }
  function manual() { stop?.(); stop = undefined; if (sensor === 'on') sensor = 'off'; }

  async function ensureArea(f: GpsFix) {
    if (f.acc > 120) { areaMsg = msg.area_wait_gps(); return; }
    // Anel de blocos (ring.ts): andou o bastante do centro, monta o próximo com o raio da velocidade de agora.
    // O anel atual fica na tela até o novo chegar; só some se você já saiu dele (senão mostraria o bairro errado).
    // Bairro da Overpass (reserva) não diz o raio: troca no mesmo passo de sempre e some ao passar dos 300 m dele.
    const off = area ? distTo(toMeters(f, area.center), { x: 0, y: 0 }) : Infinity, r = area?.radius;
    if (off < recenterAt(r ?? RING_MIN)) return;
    if (off > dropAt(r ?? RADIUS)) area = null;
    if (areaBusy || Date.now() < areaRetry) return;
    areaBusy = true; if (!area) areaMsg = msg.area_loading();
    try { area = await loadArea(f, undefined, ringRadius(f.speed)); areaMsg = ''; areaErr = false; }
    catch { areaErr = true; areaMsg = msg.area_fail(); areaRetry = Date.now() + 30000; }
    finally { areaBusy = false; }
    if (fix) ensureArea(fix);
  }
  // Sol de verdade (hora + lugar): a luz da bússola cai do lado dele.
  const sun = $derived(sunPosition(fix?.lat ?? -23.55, fix?.lon ?? -46.63, new Date(now)).azimuth);
  const areaPos = $derived<Pos>(area && fix ? toMeters(fix, area.center) : { x: 0, y: 0 });

  // Rota pelas ruas até a missão seguida, calculada aqui mesmo sobre as ruas do bairro (route.ts).
  // Refaz quando muda o destino, o bairro, ou quando você sai mais de 30 m do caminho.
  const graph = $derived(area ? buildGraph([...area.roads.map(r => r.pts), ...(area.paths ?? [])]) : null);
  let route = $state<Route | null>(null), routeFor = '', routeAt = 0;
  const inArea = (p: Pos) => ({ x: areaPos.x + p.x - me.x, y: areaPos.y + p.y - me.y });
  $effect(() => {
    const g = graph, dest = goal, here = areaPos;
    if (!g || !dest || dest.distance <= ARRIVED) { route = null; routeFor = ''; return; }
    const id = `${dest.id}|${area?.at}`;
    const off = route && routeFor === id ? remaining(route, here).off : Infinity;
    if (routeFor === id && off <= OFF_ROUTE) return;
    if (routeFor === id && Date.now() - routeAt < 4000) return;      // saiu do caminho: no máximo uma rota nova a cada 4 s
    route = untrack(() => findRoute(g, here, inArea(dest))); routeFor = id; routeAt = Date.now();
  });
  // O que falta andar (o trecho já percorrido some), no referencial do bairro.
  const path = $derived(route ? remaining(route, areaPos) : null);

  function onFix(f: GpsFix) {
    ensureArea(f);
    fix = f; gps = 'on'; lastFixAt = Date.now();
    const dt = lastFix ? (Date.now() - lastFix) / 1000 : 0; lastFix = Date.now();
    bias = sensor === 'on' && (f.speed ?? 0) >= MIN_SPEED ? learn(bias, raw, f.course, f.speed, f.acc) : decay(bias, dt);
    anchor ??= { lat: f.lat, lon: f.lon };
    me = toMeters(f, anchor);
    if (distTo(me, trail[trail.length - 1]) >= 8) {
      const last = trail[trail.length - 1];
      // Rumo do movimento (GPS, não a bússola): adianta o bloco para onde a pessoa está indo.
      if (last && trail.length > 1) warmAhead(f, bearingTo(last, me), visionAhead(f.speed));
      trail = [...trail.slice(-199), me];
    }
  }
  function useGps() {
    if (stopGps) return;
    gps = 'wait';
    stopGps = startGps(onFix, e => { gps = e; if (e === 'denied') { stopGps?.(); stopGps = undefined; } });
  }

  // Prazo vencendo com o app aberto: avisa uma vez por missão (ao abrir o app, as já vencidas não viram aviso).
  const overdue = new Set<string>();
  let seeded = false;
  $effect(() => {
    const late = missions.filter(m => m.status !== 'done' && m.due <= now);
    if (!seeded) { late.forEach(m => overdue.add(m.id)); seeded = true; return; }
    for (const m of late) {
      if (overdue.has(m.id)) continue;
      overdue.add(m.id);
      const p = def(m.placeId);
      say({ title: msg.n_overdue_title(), body: `${m.title} · −${missedXp(m)} XP`, icon: p?.icon, color: p?.color });
    }
  });
  let noteSeq = 0;
  const hush = (id: number) => (notes = notes.filter(x => x.id !== id));
  function say(n: Omit<Note, 'id'>, ms = 4200) {
    const id = ++noteSeq;
    notes = [...notes, { ...n, id }].slice(-3);
    setTimeout(() => hush(id), n.undo ? 6000 : ms);
  }

  function saveMission(m: Mission) {
    const i = missions.findIndex(x => x.id === m.id);
    if (i < 0) missions.push(m); else missions[i] = m;
    pop();
    const p = def(m.placeId);
    if (i < 0) {
      track('mission_created', { source: 'form', priority: m.priority, has_place: !!m.placeId, has_rules: m.conditions.length > 0 });
      if (m.placeId) pop_ = { id: m.placeId, n: (pop_?.n ?? 0) + 1 };
      navigator.vibrate?.(20);
      say({ title: msg.n_created_title(), body: `${m.title}${p ? ` · ${p.name}` : ''} · ${msg.n_worth({ xp: PRIORITIES[m.priority - 1].xp })}`, icon: p?.icon, color: p?.color });
    } else say({ title: msg.n_saved_title(), body: m.title, icon: p?.icon, color: p?.color });
  }
  // Apagar missão e remover lugar pedem confirmação num diálogo (o aviso com Desfazer continua depois).
  let sure = $state<{ k: 'mission'; m: Mission } | { k: 'place'; id: string; name: string } | null>(null);
  function deleteMission(m: Mission) {
    const i = missions.findIndex(x => x.id === m.id);
    if (i < 0) return;
    const [gone] = missions.splice(i, 1);
    missions.forEach(x => (x.conditions = x.conditions.filter(c => !(c.kind === 'after' && c.missionId === gone.id))));
    closeAll();
    say({ title: msg.n_deleted_title(), body: gone.title, undo: () => { missions.splice(Math.min(i, missions.length), 0, gone); } });
  }
  // Mudança vinda de uma sub-folha: vai para o rascunho ou direto para o lugar salvo.
  function patch(target: string | null, p: Partial<Draft>) {
    if (target === null) { Object.assign(draft, p); return; }
    const { at, ...rest } = p;
    defs = defs.map(d => (d.id === target ? { ...d, ...rest } : d));
    if (at) { stored = { ...stored, [target]: at }; savePlaces(stored); }
  }
  function saveDraft(andMission = false) {
    if (!draft.at) return;
    const id = uid();
    const fallback = draft.address?.split(',')[0].trim() || BASIC.find(b => b.icon === draft.iconName)?.label || msg.place_new();
    defs.push({ id, name: draft.name.trim() || fallback, iconName: draft.iconName, icon: draft.icon, color: draft.color, ...(draft.address ? { address: draft.address } : {}) });
    stored = { ...stored, [id]: draft.at }; savePlaces(stored);
    pop_ = { id, n: (pop_?.n ?? 0) + 1 };
    // Com missão: o lugar fica na pilha embaixo (voltar da missão cai nele) e a missão já abre com ele escolhido.
    const back = stack.at(-2);
    if (back?.k === 'edit') { dir = -1; stack = [...stack.slice(0, -2), { ...back, preset: id }]; }   // veio do formulário de missão: volta a ele, já com o lugar novo escolhido
    else { dir = 1; stack = [...stack.slice(0, -1), { k: 'place', id }, ...(andMission ? [{ k: 'edit' as const, mission: null, preset: id }] : [])]; }
    say({ title: msg.n_place_saved(), body: defs.at(-1)!.name, icon: draft.icon, color: draft.color });
  }
  // "Adicionar lugar" no formulário de missão: guarda o que já foi preenchido na própria folha da pilha e abre o lugar novo.
  function addPlaceFromForm(keep: Keep) {
    const t = stack.at(-1);
    if (t?.k !== 'edit') return;
    draft = blank();
    stack = [...stack.slice(0, -1), { ...t, keep }]; push({ k: 'placeNew' });
  }
  function placeFrom(h: { label: string; lat: number; lon: number }) {
    draft = { ...blank(), name: h.label.split(',')[0], address: h.label, at: { lat: h.lat, lon: h.lon } };
    dir = 1; stack = top?.k === 'places' ? [...stack, { k: 'placeNew' }] : [{ k: 'placeNew' }];
  }
  const newMission = (preset = '') => push({ k: 'edit', mission: null, preset });
  function removePlace(id: string) {
    const before = $state.snapshot({ defs, stored });
    defs = defs.filter(d => d.id !== id);
    const next = { ...stored }; delete next[id]; stored = next; savePlaces(next);
    pop();
    say({ title: msg.n_place_removed(), body: before.defs.find(d => d.id === id)?.name, undo: () => { defs = before.defs; stored = before.stored; savePlaces(before.stored); } });
  }
  function start(m: Mission) {
    if (panel) return;
    missions.forEach(x => { if (x.status === 'active') x.status = 'open'; });
    m.status = 'active';
    closeAll();
  }
  // Concluir ao chegar (desligado por padrão): dentro do raio do lugar por alguns segundos, com GPS confiável, a missão fecha sozinha.
  // Só vale com o app aberto (a web não lê o GPS em segundo plano). Com e-mail confirmado, cada fato vira um aviso (notify).
  let auto = $state(loadAuto());
  $effect(() => saveAuto(auto));
  function notify(kind: EventKind, info: EventInfo = {}, ref = '') {
    const toggle = kind === 'auto_on' || kind === 'auto_off';
    if ((!toggle && !auto) || !mailOn || !validEmail(email)) return;   // os fatos da missão só avisam com a opção ligada; ligar/desligar avisa sempre
    void notifyEvent(email, mail.proof, kind, info, ref);
  }
  // O instante do toque é a identidade do aviso: ligar, desligar e ligar de novo na mesma hora manda os três.
  const setAuto = (v: boolean) => { auto = v; notify(v ? 'auto_on' : 'auto_off', {}, String(Date.now())); };
  // Missão programada: avisa (toast + vibração) quando a hora chega e quando você chega perto do lugar, uma vez cada.
  const alerted = new Set<string>();
  $effect(() => {
    void now;
    const list = panel ? [] : startAlerts(missions, world, alerted);
    untrack(() => {
      for (const { m, kind } of list) {
        const p = def(m.placeId);
        navigator.vibrate?.([30, 50, 30]);
        say(kind === 'near' && p
          ? { title: msg.n_near_title({ place: p.name }), body: msg.n_near_body({ title: m.title }), icon: p.icon, color: p.color }
          : { title: msg.n_start_title(), body: m.title, icon: p?.icon, color: p?.color }, 6000);
      }
    });
  });
  const inside = new Map<string, number>();   // desde quando cada missão está dentro do raio
  $effect(() => {
    void now;
    const list = auto && !panel ? arrivedNow(missions, world, fix?.acc ?? Infinity) : [];
    untrack(() => {
      const ids = new Set(list.map(m => m.id));
      for (const id of [...inside.keys()]) if (!ids.has(id)) inside.delete(id);
      const t = Date.now();
      for (const m of list) {
        const since = inside.get(m.id) ?? (inside.set(m.id, t), t);
        if (t - since >= DWELL) { inside.delete(m.id); void close(m, false, true); }
      }
    });
  });
  /** Fecha a missão: concluir (XP cheio) ou desistir (metade perto do objetivo, senão nada). Puxa a próxima da trilha. */
  async function close(m: Mission, quit = false, byArrival = false) {
    if (panel) return;
    const before = m.status, level = lv.level;
    const shut = new Set(open.filter(x => locked(x, world)).map(x => x.id));
    const at = Date.now();
    const gain = quit ? quitXp(m, placeOf(m)?.distance, at) : xpFor(m, at);
    m.status = 'done'; m.doneAt = at; m.xp = gain; if (quit) m.quit = true;
    track('mission_completed', { quit, by_arrival: byArrival, on_time: at <= m.due });
    const freed = quit ? undefined : open.find(x => shut.has(x.id) && !locked(x, world));
    const up = levelOf(totalXp(missions, at)).level;
    const p = def(m.placeId);
    navigator.vibrate?.(quit ? 30 : [20, 40, 20]);
    // Trilha: fechar a parada ativa puxa o próximo passo livre (e desfazer devolve).
    const wasActive = before === 'active', next = m.step && wasActive ? trailNext(missions, world, m) : undefined;
    if (next) { missions.forEach(x => { if (x.status === 'active') x.status = 'open'; }); next.status = 'active'; }
    const undone = () => { m.status = before; delete m.doneAt; delete m.xp; delete m.quit; if (next) next.status = 'open'; };
    const tail = next ? msg.tail_next({ title: next.title }) : freed ? msg.tail_freed({ title: freed.title }) : '';
    // E-mails do fato: concluída ou desistência; e, se a trilha ainda tem paradas, pendência.
    notify(quit ? 'quit' : 'done', { title: m.title, place: p?.name, xp: gain, auto: byArrival }, m.id);
    const stops = trailOf(missions);
    if (m.step && stops.length) notify('pending', { left: stops.length, next: (next ?? stops[0]).title }, `${m.id}-p`);
    say(quit
      ? { title: msg.n_quit_title(), body: `${m.title}${gain ? msg.n_quit_half() : ''}${tail}`, xp: gain || undefined, icon: p?.icon, color: p?.color, undo: undone }
      : { title: byArrival ? msg.n_auto_title() : msg.n_done_title(), body: `${m.title}${tail}`, xp: gain, icon: p?.icon, color: p?.color, undo: undone });
    if (!gain) return;
    // O XP voa até o anel do perfil; quando chega, o anel pulsa e enche.
    await tick();
    flyXp = { n: (flyXp?.n ?? 0) + 1, xp: gain };
    setTimeout(() => { ringBump++; if (up > level) setTimeout(() => (levelUp = up), 350); }, 900);
  }
  const complete = (m: Mission) => close(m);
  // Desistir abre um "deslize para confirmar": um esbarrão não fecha a missão.
  let quitting = $state<string | null>(null);
  const quit = (m: Mission) => (quitting = quitting === m.id ? null : m.id);
  function pill() {
    if (open.length) { openId = active?.id ?? open[0]?.id ?? null; dir = 1; stack = [{ k: 'missions', place: 'all' }]; }
    else kinds = !kinds;
  }
  // "Criar missão" abre antes um painelzinho que brota do botão: Diária (missão com prazo) ou Trilha (parada de hoje).
  let kinds = $state(false);
  const chooseDaily = () => { kinds = false; dir = 1; stack = [{ k: 'edit', mission: null, preset: '' }]; };
  const chooseTrail = () => { kinds = false; openTrail(); };
  function pick(id: string) {
    const list = open.filter(m => m.placeId === id);
    dir = 1;
    if (!list.length) { stack = [{ k: 'place', id }]; return; }
    openId = (list.find(m => m.status === 'active') ?? list.find(m => !locked(m, world)) ?? list[0])?.id ?? null;
    stack = [{ k: 'missions', place: id }];
  }
  // Parada "só de hoje": título + aqui agora ou um ponto marcado no mapa. Vira um lugar que some amanhã e uma missão na trilha.
  let quick = $state<{ title: string; where: 'here' | 'map' | null }>({ title: '', where: null });
  let quickAt: Fix | null = null, picking = $state(false);
  const openTrail = () => { dir = 1; stack = [...stack.filter(p => p.k !== 'trail'), { k: 'trail' }]; };
  function quickHere() { if (!fix) return; quickAt = { lat: fix.lat, lon: fix.lon }; quick.where = 'here'; }
  function quickMap() { mapFrom = null; picking = true; mapOpen = true; }
  function quickPicked(a: Pos) { if (!area) return; quickAt = toFix(a, area.center); quick.where = 'map'; }
  function quickAdd() {
    const title = quick.title.trim();
    if (!title || !quickAt) return;
    const id = uid(), b = BASIC[BASIC.length - 1], until = endOfDay(now);
    defs.push({ id, name: title, iconName: b.icon, icon: b.path, color: '#5ad1c8', until });
    stored = { ...stored, [id]: quickAt }; savePlaces(stored);
    const m: Mission = { id: uid(), title, notes: '', placeId: id, due: until, conditions: [], status: 'open', priority: 2 };
    missions.push(m); trailAdd(missions, missions.at(-1)!);
    track('mission_created', { source: 'quick', priority: 2, has_place: true, has_rules: false });
    quick = { title: '', where: null }; quickAt = null;
    say({ title: msg.n_trail_title(), body: title, icon: b.path, color: '#5ad1c8' });
  }
  const onTrail = (m: Mission, op: 'add' | 'drop' | 'up' | 'down') => (op === 'add' ? trailAdd(missions, m) : op === 'drop' ? trailDrop(m) : trailMove(missions, m, op === 'up' ? -1 : 1));
  function expand() {
    mapFrom = document.querySelector('.disc')?.getBoundingClientRect() ?? null;
    closeAll(); mapOpen = true;
  }
  const go = (v: 'bussola' | 'perfil') => { view = v; stack = []; saveView(v); };

  // Voo do XP: do aviso (topo) até o botão do perfil (canto), em arco.
  function fly(node: HTMLElement) {
    const to = document.querySelector('.me-btn')?.getBoundingClientRect();
    const from = document.querySelector('.notice')?.getBoundingClientRect();
    if (!to || !from) { queueMicrotask(() => (flyXp = null)); return; }
    const x0 = from.left + 64, y0 = from.top + from.height / 2, x1 = to.left + to.width / 2, y1 = to.top + to.height / 2;
    const a = node.animate([
      { transform: `translate(${x0}px, ${y0}px) scale(.6)`, opacity: 0 },
      { transform: `translate(${(x0 + x1) / 2}px, ${y0 + 90}px) scale(1.15)`, opacity: 1, offset: 0.45 },
      { transform: `translate(${x1}px, ${y1}px) scale(.3)`, opacity: 0.2 },
    ], { duration: 900, easing: 'cubic-bezier(.5,0,.3,1)' });
    // Acabou: o "+30" sai do DOM (antes ficava parado em cima do avatar, com fill: forwards). Ele também tem data-glass-skip:
    // o vidro nunca o fotografa, então não há o que refazer (refazer a página toda custava um engasgo justo nessa hora).
    const done = () => { flyXp = null; };
    a.finished.then(done, done);
  }

  // Conteúdo da folha desliza ao entrar/voltar de sub-folha, curto e suave.
  function shift(_: Element, o: { d: number; out?: boolean }) {
    return { duration: 240, easing: (t: number) => 1 - Math.pow(1 - t, 3), css: (t: number) => `transform: translateX(${(1 - t) * 28 * (o.out ? -o.d : o.d)}px); opacity:${t}` };
  }

  const head = $derived.by(() => {
    if (!top) return { title: '' };
    switch (top.k) {
      case 'missions': return { title: here?.name ?? def(listPlace)?.name ?? msg.head_missions(), sub: here ? meters(here.distance) : `${shown.length}` };
      case 'trail': { const n = trailOf(missions).length; return { title: msg.head_trail(), sub: n ? `${n}` : undefined }; }
      case 'places': return { title: msg.head_places(), sub: saved.length ? `${saved.length}` : undefined };
      case 'place': { const p = located(top.id); return { title: def(top.id)?.name ?? msg.head_place(), sub: p ? meters(p.distance) : undefined }; }
      case 'placeNew': return { title: msg.place_new() };
      case 'pName': return { title: msg.head_name() };
      case 'pIcon': return { title: msg.head_icon() };
      case 'pColor': return { title: msg.head_color() };
      case 'pWhere': return { title: msg.head_where() };
      case 'edit': return { title: top.mission ? msg.head_edit() : msg.head_new() };
    }
  });
</script>

<svelte:window onkeydown={e => { if (e.key === 'Escape') { if (mapOpen || levelUp) return; if (stack.length) { e.preventDefault(); pop(); } } }} />

{#if view === 'perfil'}
  <Profile {missions} places={defs} auto={auto} onauto={setAuto} {now} {name} {avatar} {email} confirmed={mailOn} onintro={() => (intro = true)} onemail={v => (mail = { ...mail, email: v })} onname={v => (name = v)} onavatar={v => (avatar = v)} theme={themePref} ontheme={p => (themePref = p)} oncompass={() => go('bussola')} ontasks={() => (tasksOpen = true)} />
  {#if tasksOpen}
    <Tasks {missions} places={defs} {world} {now} onback={() => (tasksOpen = false)} onnew={() => newMission('')}
      onstart={m => { tasksOpen = false; start(m); }} onstop={m => (m.status = 'open')} ontrail={openTrail} onopen={m => push({ k: 'edit', mission: m, preset: '' })} />
  {/if}
{:else}
<main class:aside={wide && !!top} class:under={mapOpen}>
  <button class="me-btn round" use:glass={{ tint: 0.2, optics: glassTone(pinMix), backdrop: 'main' }} onclick={() => go('perfil')} aria-label={msg.me_aria({ level: lv.level, title: titleOf(lv.level) })}>
    {#key ringBump}
      <svg class="ring" viewBox="0 0 48 48" aria-hidden="true" class:bump={ringBump > 0}><circle cx="24" cy="24" r="22" class="track" /><circle cx="24" cy="24" r="22" class="fill" style="stroke-dasharray:{RING};stroke-dashoffset:{RING * (1 - lv.progress)}" /></svg>
    {/key}
    {#if avatar}<img src={avatar} alt="" />{:else if initials}<span>{initials}</span>{:else}<span class="anon"><Icon name="footprints" /></span>{/if}
    <b>{lv.level}</b>
  </button>
  <button class="places-btn round" use:glass={{ tint: 0.2, optics: glassTone(pinMix), backdrop: 'main' }} onclick={() => { dir = 1; stack = top?.k === 'places' ? [] : [{ k: 'places' }]; }} aria-label={msg.head_places()} aria-expanded={top?.k === 'places'}>
    <Icon name="map-pin" />
    <i class={dot}></i>
  </button>

  <Compass {spots} {area} {areaPos} {now} {target} bind:heading live={sensor === 'on'} {hint} {me} path={path?.pts ?? null} route={goal ?? null} pop={pop_} {pulse} {sun} paused={mapOpen} bright={light}
    onturn={d => (target = norm(d))} ondrag={manual} ontap={useSensor} onpick={s => pick(s.place.id)} onexpand={expand} />

  {#if gps === 'ask' || gps === 'denied'}
    <div class="invite" role="dialog" aria-label={msg.invite_aria()}>
      <i><Icon name="navigation-arrow" /></i>
      <h2>{gps === 'denied' ? msg.invite_blocked_h() : msg.invite_h()}</h2>
      <p>{gps === 'denied' ? msg.invite_blocked_p() : msg.invite_p()}</p>
      <button class="btn primary" style="--c:var(--home)" onclick={() => { stopGps = undefined; useGps(); }}>{gps === 'denied' ? msg.retry() : msg.allow_loc()}</button>
    </div>
  {:else}
    <!-- Pílula principal: maior e mais baixa, no espaço vazio entre a bússola e a borda. -->
    <button class="pill" class:goal={!!goal} class:arrived style="--c:{goal?.color ?? 'var(--ink)'}" use:glass={{ tint: 0.24, optics: glassTone(guideColor), backdrop: 'main' }} onclick={pill}>
      {#if goal}<i><Icon d={goal.icon} /></i>{:else if !open.length}<i class="plus"><Icon name="plus" /></i>{/if}
      <span><Morph text={label} /></span>
    </button>
    <GlassDropdownMenu open={kinds} label={msg.kind_aria()} onclose={() => (kinds = false)} tone={glassTone(guideColor)}
      style="left:0;right:0;margin-inline:auto;bottom:calc(max(6svh, 40px) + 58px + 10px + env(safe-area-inset-bottom));width:min(300px, calc(100vw - 32px))"
      items={[{ label: msg.kind_daily(), sub: msg.kind_daily_sub(), run: chooseDaily }, { label: msg.kind_trail(), sub: msg.kind_trail_sub(), run: chooseTrail }]} />
  {/if}
  {#if area}<p class="osm">{creditOf(area)}</p>{/if}
</main>
{#if adviceTop && !intro}
  <aside class="advice" class:warn={adviceTop.level === 'warn'} role="status" aria-live="polite" data-advice={adviceTop.id}>{adviceText(adviceTop)}</aside>
{/if}
{/if}

{#if top}
  {#if !wide}<button class="scrim" onclick={closeAll} aria-label={msg.close()} tabindex="-1" transition:fadeIn></button>{/if}
  <Sheet {wide} title={head.title} sub={head.sub} depth={stack.length} tall={top.k === 'pIcon'} back={stack.length > 1 ? pop : undefined} onclose={closeAll}>
    {#snippet action()}
      {#if top?.k === 'missions'}
        <button class="add" onclick={() => newMission(listPlace === 'all' ? '' : listPlace ?? '')} aria-label={msg.head_new()}>{msg.add_new_f()}</button>
      {:else if top?.k === 'places'}
        <button class="add" onclick={() => { draft = blank(); push({ k: 'placeNew' }); }} aria-label={msg.place_new()}>{msg.add_new_m()}</button>
      {/if}
    {/snippet}

    {#key stack.length + (top?.k ?? '')}
    <div class="pane" in:shift={{ d: dir }}>
    {#if top.k === 'trail'}
      <Trail {missions} places={defs} {world} {now} bind:quick canHere={!!fix} ontrail={onTrail} onstart={start} onstop={m => (m.status = 'open')}
        onopen={m => push({ k: 'edit', mission: m, preset: '' })} onhere={quickHere} onmap={quickMap} onadd={quickAdd} />
    {:else if top.k === 'missions'}
      {#if listPlace === 'all'}
        {@const n = trailOf(missions).length}
        <button class="row trail-link" onclick={openTrail}><i><Icon name="footprints" /></i><span><b>{msg.head_trail()}</b><small>{n ? msg.trail_stops({ count: n }) : msg.trail_hint()}</small></span><span class="end"><span class="chev"></span></span></button>
      {/if}
      <div class="group">
        {#each shown as m (m.id)}
          {@const off = locked(m, world)}
          {@const d = def(m.placeId)}
          {@const isOpen = openId === m.id}
          {@const late = m.due < now}
          <div class="mission" class:isOpen style="--c:{d?.color ?? 'var(--none)'}">
            <button class="row" onclick={() => (openId = isOpen ? null : m.id)} aria-expanded={isOpen}>
              <i class:off>{#if off}<Icon name="lock-simple" />{:else}<Icon d={d?.icon} />{/if}</i>
              <span><b>{m.title}</b><small>{m.status === 'active' ? msg.following() : ''}{listPlace === 'all' ? `${d?.name ?? msg.no_place()} · ` : ''}<em data-p={m.priority}>{PRIORITIES[m.priority - 1].label}</em></small></span>
              <span class="end" class:late>{timeLeft(m.due, now)}</span>
            </button>
            {#if isOpen}
              <div class="more">
                {#if m.notes}<p class="notes">{m.notes}</p>{/if}
                {#each m.conditions as c}
                  <p class="cond" class:ok={met(c, world)}>{met(c, world) ? '✓' : '✕'} {describe(c, world)}</p>
                {/each}
                {#if off}<p class="cond">{msg.missing({ what: missing(m, world) })}</p>{/if}
                <div class="acts tiles">
                  {#if !off && !panel}
                    {#if m.placeId || m.status === 'active'}<button class="tile-btn" onclick={() => (m.status === 'active' ? (m.status = 'open') : start(m))}><Icon name={m.status === 'active' ? 'stop' : 'navigation-arrow'} />{m.status === 'active' ? msg.stop() : msg.follow()}</button>{/if}
                    <button class="tile-btn primary btn-done" style="--c:var(--home)" onclick={() => complete(m)}><Icon name="check" />{msg.finish({ xp: xpFor(m, now) })}</button>
                  {/if}
                  <button class="tile-btn" onclick={() => push({ k: 'edit', mission: m, preset: '' })} aria-label={msg.edit_aria({ title: m.title })}><Icon name="pencil-simple" />{msg.edit()}</button>
                  {#if m.status === 'active' && !panel}
                    {@const q = quitXp(m, placeOf(m)?.distance, now)}
                    <button class="tile-btn quit" class:arm={quitting === m.id} aria-expanded={quitting === m.id} onclick={() => quit(m)} aria-label={msg.quit_aria({ title: m.title })}><Icon name="flag" />{quitting === m.id ? msg.cancel() : msg.quit()}</button>
                  {/if}
                </div>
                {#if m.status === 'active' && quitting === m.id}
                  {@const q = quitXp(m, placeOf(m)?.distance, now)}
                  <div class="slidewrap"><SlideConfirm label={q ? msg.slide_quit_xp({ xp: q }) : msg.slide_quit_0()} onconfirm={() => { quitting = null; close(m, true); }} /></div>
                {/if}
              </div>
            {/if}
          </div>
        {/each}
      </div>

    {:else if top.k === 'places'}
      <p class="status"><i class="d {dot}"></i>{status}</p>
      <div class="find"><AddressSearch near={fix ?? undefined} onpick={placeFrom} /></div>
      {#if saved.length}
        <div class="group">
          {#each saved as d (d.id)}
            {@const p = located(d.id)}
            {@const n = open.filter(m => m.placeId === d.id).length}
            <button class="row" style="--c:{d.color}" onclick={() => push({ k: 'place', id: d.id })}>
              <i><Icon d={d.icon} /></i>
              <span><b>{d.name}</b><small>{n ? msg.missions_n({ count: n }) : msg.no_missions()}{p ? ` · ${meters(p.distance)}` : ''}</small></span>
              <span class="end"><span class="chev"></span></span>
            </button>
          {/each}
        </div>
      {:else}
        <div class="empty">
          <EmptyArt kind="places" />
          <p>{msg.places_empty()}</p>
          <button class="btn primary" style="--c:var(--home)" onclick={() => { draft = blank(); push({ k: 'placeNew' }); }}>{msg.save_first_place()}</button>
        </div>
      {/if}

    {:else if top.k === 'place'}
      {@const d = def(top.id)}
      {@const count = open.filter(m => m.placeId === top.id).length}
      {#if d}
        <div class="hero" style="--c:{d.color}">
          <i><Icon d={d.icon} /></i>
          <p>{d.address ?? (stored[d.id] ? msg.pos_saved_here() : msg.pos_none())}</p>
        </div>
        <button class="btn primary full" style="--c:{d.color}" onclick={() => newMission(d.id)}>{msg.create_here()}</button>
        {#if count}
          <div class="group gap">
            <button class="row" onclick={() => pick(d.id)}><i><Icon name="calendar-check" /></i><span><b>{msg.missions_here()}</b></span><span class="end">{count}<span class="chev"></span></span></button>
          </div>
        {/if}
        <span class="glabel">{msg.customize()}</span>
        <div class="group">
          <button class="row" onclick={() => push({ k: 'pName', target: d.id })}><i><Icon name="text-aa" /></i><span><b>{msg.head_name()}</b></span><span class="end"><span class="val">{d.name}</span><span class="chev"></span></span></button>
          <button class="row" style="--c:{d.color}" onclick={() => push({ k: 'pIcon', target: d.id })}><i><Icon d={d.icon} /></i><span><b>{msg.head_icon()}</b></span><span class="end"><span class="chev"></span></span></button>
          <button class="row" onclick={() => push({ k: 'pColor', target: d.id })}><i class="sw" style="--s:{d.color}"></i><span><b>{msg.head_color()}</b></span><span class="end"><span class="chev"></span></span></button>
          <button class="row" onclick={() => push({ k: 'pWhere', target: d.id })}><i><Icon name="map-pin" /></i><span><b>{msg.head_where()}</b><small>{d.address ?? msg.pos_saved()}</small></span><span class="end"><span class="chev"></span></span></button>
        </div>
        <div class="group gap">
          <button class="row danger" style="--c:var(--bad)" onclick={() => (sure = { k: 'place', id: d.id, name: d.name })}><i><Icon name="trash" /></i><span><b>{msg.remove_place()}</b></span><span class="end"></span></button>
        </div>
      {/if}

    {:else if top.k === 'placeNew'}
      <div class="who" style="--c:{draft.color}">
        <button class="tile" onclick={() => push({ k: 'pIcon', target: null })} aria-label={msg.swap_icon()}><Icon d={draft.icon} /></button>
        <input class="field big" bind:value={draft.name} placeholder={msg.place_name_ph()} maxlength="40" aria-label={msg.place_name_ph()} />
      </div>
      <div class="group gap">
        <button class="row" style="--c:{draft.color}" onclick={() => push({ k: 'pIcon', target: null })}><i><Icon d={draft.icon} /></i><span><b>{msg.head_icon()}</b></span><span class="end"><span class="chev"></span></span></button>
        <button class="row" onclick={() => push({ k: 'pColor', target: null })}><i class="sw" style="--s:{draft.color}"></i><span><b>{msg.head_color()}</b></span><span class="end"><span class="chev"></span></span></button>
        <button class="row" class:need={!draft.at} onclick={() => push({ k: 'pWhere', target: null })}>
          <i><Icon name="map-pin" /></i><span><b>{msg.head_where()}</b><small>{draft.address ?? (draft.at ? msg.where_here() : msg.required())}</small></span><span class="end"><span class="chev"></span></span>
        </button>
      </div>

    {:else if top.k === 'pName' && editing}
      {@const t = top.target}
      <!-- svelte-ignore a11y_autofocus -->
      <input class="field big" value={editing.name} oninput={e => patch(t, { name: e.currentTarget.value })} onkeydown={e => e.key === 'Enter' && pop()} maxlength="40" aria-label={msg.head_name()} autofocus />

    {:else if top.k === 'pIcon' && editing}
      {@const t = top.target}
      <IconPicker current={editing.iconName} color={editing.color} onpick={(n, d, c) => { patch(t, { iconName: n, icon: d, ...(c && t === null && !draft.name ? { color: c } : {}) }); pop(); }} />

    {:else if top.k === 'pColor' && editing}
      {@const t = top.target}
      <ColorPicker current={editing.color} onpick={c => { patch(t, { color: c }); pop(); }} />

    {:else if top.k === 'pWhere' && editing}
      {@const t = top.target}
      <WherePicker {fix} onpick={(h, isHere) => { patch(t, { at: { lat: h.lat, lon: h.lon }, address: isHere ? undefined : h.label }); pop(); }} />

    {:else if top.k === 'edit'}
      <MissionForm mission={top.mission} preset={top.preset} keep={top.keep} {missions} places={defs} onsave={saveMission} onaddplace={addPlaceFromForm} />
    {/if}
    </div>
    {/key}

    {#snippet footer()}
      {#if top?.k === 'placeNew'}
        {#if draft.at}
          <!-- Criar missão é opcional: salvar sozinho continua a ação principal. -->
          <button class="btn primary full" style="--c:{draft.color}" onclick={() => saveDraft()}>{msg.save_place()}</button>
          {#if stack.at(-2)?.k !== 'edit'}<button class="btn quiet full" onclick={() => saveDraft(true)}>{msg.save_and_mission()}</button>{/if}
        {:else}
          <button class="btn primary full" style="--c:{draft.color}" disabled>{msg.pick_where()}</button>
        {/if}
      {:else if top?.k === 'pName'}
        <button class="btn full" onclick={pop}>{msg.ok()}</button>
      {:else if top?.k === 'edit'}
        {@const m = top.mission}
        <div class="btns">
          {#if m}<button class="btn danger" onclick={() => (sure = { k: 'mission', m })}>{msg.delete()}</button>{/if}
          <button type="submit" form="mf" class="btn primary" style="--c:var(--home)">{m ? msg.save() : msg.create_mission()}</button>
        </div>
      {/if}
    {/snippet}
  </Sheet>
{/if}

{#if intro}<Onboarding ondone={endIntro} />{/if}
{#if loadDebug}{#await loadDebug then m}<m.default {target} {bias} />{/await}{/if}

{#if mapOpen}
  <MapCard bright={light} {area} {areaPos} {me} {heading} {places} missions={open} {world} {now} route={goal ?? null} path={path?.pts ?? null} next={nextPlace} doneIds={doneToday} from={mapFrom}
    onfound={placeFrom}
    onplace={a => { if (!area) return; draft = { ...blank(), at: toFix(a, area.center) }; dir = 1; stack = [{ k: 'placeNew' }]; }}
    pick={picking ? quickPicked : null} onclose={() => { mapOpen = false; picking = false; }} onstart={m => start(m)} oncomplete={complete} onquit={m => close(m, true)} onnew={id => { dir = 1; stack = [{ k: 'edit', mission: null, preset: id }]; }} />
{/if}

{#if sure}
  <GlassDialog destructive title={sure.k === 'mission' ? msg.del_mission_title() : msg.del_place_title()}
    body={sure.k === 'mission' ? msg.del_mission_body({ title: sure.m.title }) : msg.del_place_body({ name: sure.name })}
    confirm={sure.k === 'mission' ? msg.delete() : msg.remove_place()} cancel={msg.cancel()}
    oncancel={() => (sure = null)} onconfirm={() => { const s = sure; sure = null; if (s?.k === 'mission') deleteMission(s.m); else if (s) removePlace(s.id); }} />
{/if}

<Toaster {notes} onclose={hush} />
{#if flyXp}
  {#key flyXp.n}<b class="xpfly" data-glass-skip use:fly aria-hidden="true">+{flyXp.xp}</b>{/key}
{/if}
{#if levelUp}
  <LevelUp level={levelUp} onclose={() => (levelUp = null)} />
{/if}


<style>
  main { position: fixed; inset: 0; display: grid; place-items: center; overflow: hidden; padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); transition: padding-right .3s cubic-bezier(.2,.8,.2,1); }
  main.aside { padding-right: 416px; }
  main.under .me-btn, main.under .places-btn { visibility: hidden; }
  .me-btn, .places-btn { position: fixed; z-index: 1; top: calc(12px + env(safe-area-inset-top)); width: 52px; height: 52px; }
  .me-btn { left: calc(14px + env(safe-area-inset-left)); }
  .places-btn { right: calc(14px + env(safe-area-inset-right)); }
  /* Tamanho do ícone aqui (estilo da tela): o do componente Icon ganharia do CSS global. */
  .places-btn :global(svg), .acts :global(svg) { width: 22px; height: 22px; }
  .places-btn i { position: absolute; top: 12px; right: 12px; width: 8px; height: 8px; border-radius: 50%; box-shadow: 0 0 0 2.5px #161616; }
  /* O anel ocupa o botão inteiro (o .round global encolhia todo svg para 22 px e o anel saía do círculo). */
  .me-btn svg.ring { position: absolute; inset: 0; width: 100%; height: 100%; transform: rotate(-90deg); overflow: visible; }
  .me-btn svg.ring.bump { animation: bump .7s cubic-bezier(.2,1.6,.4,1); }
  @keyframes bump { 40% { transform: rotate(-90deg) scale(1.12); } }
  .me-btn circle { fill: none; stroke-width: 2.5; }
  .me-btn .track { stroke: transparent; }
  .me-btn .fill { stroke: var(--home); stroke-linecap: round; transition: stroke-dashoffset .9s cubic-bezier(.2,.8,.2,1); }
  .me-btn img, .me-btn span { width: 40px; height: 40px; border-radius: 50%; object-fit: cover; }
  .me-btn span { display: grid; place-items: center; background: #262626; font-size: 15px; font-weight: 600; color: #cfcfcf; }   /* disco escuro nos dois temas: iniciais claras fixas */
  .me-btn .anon { padding: 10px; color: var(--dim); background: none; }
  .me-btn .anon :global(svg) { width: 100%; height: 100%; }
  .me-btn b { position: absolute; right: -4px; bottom: -4px; min-width: 20px; height: 20px; padding: 0 5px; border-radius: 10px; background: var(--home); color: #111; font-size: 11px; font-weight: 700; line-height: 20px; text-align: center; box-shadow: 0 0 0 3px var(--bg); }
  i.ok { background: var(--bar); }
  i.wait { background: #c9a227; animation: blink 1.4s infinite; }
  i.bad { background: #ff5a5a; }
  @keyframes blink { 50% { opacity: .35; } }
  /* O aviso é da bússola: no mesmo nível dos botões dela (z 1), por baixo de cortina, folha, mapa e diálogo. Com z 30 ele ficava por cima da folha
     quando ela subia até ele (aparelho baixo, folha cheia) e escondia "Voltar", "Fechar" e o título. */
  .advice { position: fixed; z-index: 1; left: 50%; transform: translateX(-50%); top: calc(env(safe-area-inset-top) + 86px); width: max-content; max-width: min(340px, calc(100vw - 32px)); padding: 9px 14px; border-radius: 16px; text-align: center; font-size: 13px; line-height: 1.3; color: var(--ink); background: var(--sheet); box-shadow: inset 0 0 0 1px var(--line), 0 6px 20px #0004; pointer-events: none; backdrop-filter: blur(10px); }
  .advice.warn { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--warn) 53%, transparent), 0 6px 20px #0004; }
  .osm { position: fixed; left: 0; right: 0; bottom: calc(4px + env(safe-area-inset-bottom)); margin: 0; text-align: center; font-size: 10px; color: var(--faint); pointer-events: none; }

  /* Pílula principal: escura com fio fino; a cor entra só no ícone (o lugar que você segue). */
  .pill { position: fixed; z-index: 1; left: 50%; bottom: calc(max(6svh, 40px) + env(safe-area-inset-bottom)); translate: -50% 0; display: flex; align-items: center; justify-content: center; gap: 10px; height: 58px; width: max-content; min-width: 200px; max-width: calc(100vw - 32px); padding: 0 28px 0 22px; border-radius: 29px;
    background: var(--surf); color: var(--ink); font-size: 17px; font-weight: 600; letter-spacing: -.02em; line-height: 1; white-space: nowrap; font-variant-numeric: tabular-nums; box-shadow: inset 0 0 0 1px var(--line); transition: transform .2s cubic-bezier(.2,1.4,.4,1), box-shadow .3s; }
  .pill:active { transform: scale(.96); }
  .pill > span { overflow: hidden; min-width: 0; }
  .pill i { width: 22px; height: 22px; flex: none; display: block; color: var(--c-ink, var(--c)); }
  .pill .plus { width: 26px; height: 26px; padding: 5px; border-radius: 50%; background: var(--home); color: #111; }
  .pill.goal { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c) 45%, transparent); }
  .pill.arrived { animation: glow 1.6s ease-in-out 3; }
  @keyframes glow { 50% { box-shadow: inset 0 0 0 1.5px var(--c); transform: scale(1.03); } }

  .invite { position: fixed; z-index: 2; left: 8px; right: 8px; bottom: calc(8px + env(safe-area-inset-bottom) * .3); max-width: 560px; margin: 0 auto; padding: 26px 20px 18px; border-radius: 30px;
    background: var(--sheet); -webkit-backdrop-filter: blur(40px) saturate(1.8); backdrop-filter: blur(40px) saturate(1.8); animation: up .45s cubic-bezier(.2,.9,.3,1.05); }
  @keyframes up { from { transform: translateY(110%); } }
  .invite i { display: block; width: 28px; height: 28px; margin-bottom: 14px; color: var(--home-ink); }
  .invite h2 { font-size: 24px; font-weight: 700; letter-spacing: -.03em; line-height: 1.15; }
  .invite p { margin: 8px 0 20px; font-size: 15px; font-weight: 400; color: var(--dim); }
  .invite .btn { width: 100%; }

  .pane { will-change: transform; }
  .mission { position: relative; border-radius: 14px; transition: background .25s; }
  .mission.isOpen { background: var(--fill); }
  .mission.isOpen .row:active { background: none; }
  .row i.off { opacity: .45; }
  .row em { font-style: normal; }
  .row em[data-p='3'] { color: var(--bad); } .row em[data-p='2'] { color: var(--prio-mid); }
  .more { padding: 0 10px 10px 50px; display: flex; flex-direction: column; gap: 4px; animation: open .28s cubic-bezier(.2,.8,.2,1); }
  @keyframes open { from { opacity: 0; transform: translateY(-6px); } }
  .notes { font-size: 15px; font-weight: 400; color: var(--ink2); margin-bottom: 4px; }
  .cond { font-size: 14px; font-weight: 400; color: var(--dim); }
  .cond.ok { color: var(--ink2); }
  .acts { margin: 10px 0 0 -40px; }

  .status { display: flex; align-items: center; gap: 8px; margin: 0 0 8px; font-size: 13px; font-weight: 400; color: var(--dim); }
  .status .d { flex: none; width: 7px; height: 7px; border-radius: 50%; }
  .find { margin-bottom: 14px; }
  .empty { padding: 12px 0 4px; text-align: center; }
  .empty p { color: var(--dim); font-weight: 400; font-size: 15px; margin-bottom: 18px; }
  .empty .btn { width: 100%; }
  /* Topo do lugar: ícone solto na cor do lugar, endereço embaixo. Sem caixa, sem brilho. */
  .hero { display: flex; align-items: center; gap: 14px; padding: 2px 0 18px; }
  .hero i { flex: none; width: 34px; height: 34px; color: var(--c-ink, var(--c)); }
  .hero p { font-size: 14px; font-weight: 400; color: var(--dim); line-height: 1.35; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .gap { margin-top: 10px; }
  .val { max-width: 140px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .sw { width: 20px !important; height: 20px !important; border-radius: 50%; background: var(--s); }
  .row.need small { color: var(--prio-mid); }
  .who { display: flex; gap: 12px; align-items: center; margin-bottom: 6px; }
  .tile { flex: none; width: 50px; height: 50px; padding: 12px; border-radius: 14px; color: var(--c-ink, var(--c)); background: var(--fill); }
  .big { font-size: 19px; font-weight: 600; min-height: 50px; }
  .full { width: 100%; }

  .xpfly { position: fixed; z-index: 12; left: 0; top: 0; margin: -14px 0 0 -24px; padding: 4px 10px; border-radius: 14px; background: var(--home); color: #111; font-size: 15px; font-weight: 700; pointer-events: none; }
</style>
