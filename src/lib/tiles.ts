import { PMTiles } from 'pmtiles';
import { VectorTile, classifyRings, type VectorTileFeature } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { toMeters, type Fix } from './geo';
import type { Area, Label, Ring } from './osm';
import { RING_MIN } from './ring';

// Motor de mapa por blocos. O mundo vem num arquivo PMTiles (um arquivo só, na VPS) e o app lê pedaços dele
// por HTTP Range: só os blocos ao redor de você, nunca a cidade inteira. Cada bloco de zoom 14 tem ~2,3 km
// de lado. Os blocos ficam no aparelho (memória e IndexedDB), então voltar ao mesmo lugar não usa rede e o
// bairro abre mesmo sem sinal. Quem anda ganha o bloco da frente antes de chegar (`warmAhead`).
// Fonte dos dados: © OpenMapTiles © OpenStreetMap contributors.

/** Segundo arquivo de blocos, só de prédios (pegadas de satélite onde o OSM não tem). Opcional: sem ele o mapa é o de sempre. */
export const TILES_EXTRA_URL: string | null = import.meta.env.MODE === 'test' ? null : (import.meta.env.VITE_TILES_EXTRA_URL ?? null);
export const TILES_URL: string | null = import.meta.env.MODE === 'test' ? null : (import.meta.env.VITE_TILES_URL ?? 'https://mapa.ponto.club/sudeste.pmtiles');
export const Z = 14;
export const TILE_RADIUS = RING_MIN;   // metros ao redor de você parado ou a pé (o anel cresce com a velocidade: ring.ts)
const MAX = 3000;                 // limite de prédios, ruas e caminhos: celular fraco não engasga
/** Distância entre repetições do mesmo nome de rua (m). */
const STREET_GAP = 150, STREET_MIN = 100;
const NAME_R = 1500;            // nomes valem de mais longe que o desenho: um bairro vizinho é referência mesmo sem prédios
const KEEP = 24, TTL = 30 * 864e5;  // blocos guardados no aparelho e por quanto tempo

type Tile = { z: number; x: number; y: number };
type Getter = (t: Tile, signal?: AbortSignal) => Promise<Uint8Array | null>;

// ---------------------------------------------------------------- geometria dos blocos
const N = (z: number) => 2 ** z;
export const tileOf = (lat: number, lon: number, z = Z): Tile => {
  const n = N(z), r = (lat * Math.PI) / 180;
  const x = Math.floor(((lon + 180) / 360) * n);
  const y = Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n);
  return { z, x: Math.min(n - 1, Math.max(0, x)), y: Math.min(n - 1, Math.max(0, y)) };
};
export const lonAt = (z: number, x: number) => (x / N(z)) * 360 - 180;
export const latAt = (z: number, y: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / N(z)))) * 180) / Math.PI;

/** Blocos que o círculo de `radius` metros ao redor de `c` toca (1 a 4, quase sempre). */
export function tilesAround(c: Fix, radius = TILE_RADIUS, z = Z): Tile[] {
  const dLat = radius / 110540, dLon = radius / (111320 * Math.cos((c.lat * Math.PI) / 180));
  const a = tileOf(c.lat + dLat, c.lon - dLon, z), b = tileOf(c.lat - dLat, c.lon + dLon, z);
  const out: Tile[] = [];
  for (let x = a.x; x <= b.x; x++) for (let y = a.y; y <= b.y; y++) out.push({ z, x, y });
  return out;
}

// ---------------------------------------------------------------- conversão: bloco vetorial → Area
const ROAD_W: Record<string, number> = { motorway: 14, trunk: 12, primary: 10, secondary: 8, tertiary: 7, minor: 6, service: 3.5, busway: 5, raceway: 8 };
const RIVER_W: Record<string, number> = { river: 9, canal: 9, stream: 3 };
// Zonas de uso do solo: chão com tom próprio, para o bairro não ser um vazio liso onde o OSM não tem prédio.
const ZONE = new Set(['residential', 'commercial', 'retail', 'industrial', 'school', 'university', 'college', 'hospital', 'military', 'railway', 'quarry', 'construction', 'garages']);
const GREEN = new Set(['park', 'garden', 'playground', 'cemetery', 'village_green', 'recreation_ground']);
/** Classes de `poi` que valem um nome na tela (OpenMapTiles). O resto (ponto de ônibus, bicicletário, abrigo…) é ruído. */
const PLACE = new Set(['hospital', 'school', 'college', 'university', 'library', 'museum', 'attraction', 'theme_park', 'stadium', 'sports_centre', 'pitch', 'swimming', 'park',
  'restaurant', 'fast_food', 'cafe', 'bar', 'beer', 'bakery', 'ice_cream', 'grocery', 'shop', 'clothing_store', 'pharmacy', 'doctors', 'bank', 'fuel', 'cinema', 'theatre', 'lodging',
  'place_of_worship', 'police', 'town_hall', 'post', 'railway', 'office', 'cemetery', 'zoo', 'aquarium', 'harbour', 'ferry_terminal', 'gym', 'fitness_centre']);
export const isPlaceClass = (c: string) => PLACE.has(c);
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Altura: o bloco traz `render_height`; sem dado no OSM ele vem 5 (padrão) ou 0, então varia de forma estável. */
function heightOf(h: unknown, seed: number) {
  const v = typeof h === 'number' ? h : 0;
  const m = v > 5 ? v : 6 + (seed % 5) * 1.4;
  return Math.min(150, Math.max(3, m));
}

/** A segunda fonte não sabe a altura: desenha baixo (1 pavimento, 3 a 4,2 m) em vez de inventar andares. */
const extraHeight = (seed: number) => 3 + (seed % 3) * 0.6;

/** Pegada da segunda fonte que vale desenhar: não é cópia do OSM (já temos o nosso, mais novo), tem confiança e não é um barraco minúsculo. */
const EXTRA_MIN_CONF = 0.7, EXTRA_MIN_AREA = 12;
/** Quantas pegadas extras entram por bairro (as mais perto). Desenhar milhares custa quadros no celular; medido em docs/specs/medidas-mapa-extra.md. */
export const EXTRA_MAX = Number(import.meta.env.VITE_EXTRA_MAX ?? 1000);
const extraTrusted = (p: Record<string, number | string | boolean>) =>
  p.bf_source !== 'osm' && (typeof p.confidence !== 'number' || p.confidence >= EXTRA_MIN_CONF) && (typeof p.area_in_meters !== 'number' || p.area_in_meters >= EXTRA_MIN_AREA);

type Parts = Pick<Area, 'buildings' | 'roads' | 'water' | 'rivers' | 'parks'> & Required<Pick<Area, 'paths' | 'sand' | 'lots' | 'zones' | 'pitches' | 'names'>>;
export const emptyParts = (): Parts => ({ buildings: [], roads: [], water: [], rivers: [], parks: [], paths: [], sand: [], lots: [], zones: [], pitches: [], names: [] });

/**
 * Um bloco (MVT já descomprimido) → peças do bairro em metros, relativas a `center`. Só fica o que está a
 * até `radius` metros de você; o resto do bloco (a maior parte) é descartado já aqui, sem virar objeto.
 */
export function parseTile(data: Uint8Array, t: Tile, center: Fix, radius = TILE_RADIUS, kind: 'osm' | 'extra' = 'osm'): Parts {
  const out = emptyParts();
  const tile = new VectorTile(new PbfReader(data));
  const lon0 = lonAt(t.z, t.x), lonW = lonAt(t.z, t.x + 1) - lon0;
  // Ponto do bloco (unidades da grade) → metros. A longitude é linear; a latitude pede a fórmula de Mercator.
  const pt = (ext: number, px: number, py: number): [number, number] => {
    const m = toMeters({ lat: latAt(t.z, t.y + py / ext), lon: lon0 + (px / ext) * lonW }, center);
    return [r1(m.x), r1(m.y)];
  };
  const near = (r: Ring, slack = 0) => { for (const p of r) if (Math.hypot(p[0], p[1]) <= radius + slack) return true; return false; };
  const ring = (g: { x: number; y: number }[], ext: number): Ring => {
    const n = g.length > 1 && g[0].x === g[g.length - 1].x && g[0].y === g[g.length - 1].y ? g.length - 1 : g.length;
    const r: Ring = [];
    for (let i = 0; i < n; i++) r.push(pt(ext, g[i].x, g[i].y));
    return r;
  };
  /** Polígonos da feature, só o contorno externo (furos não aparecem na bússola). */
  const polys = (f: VectorTileFeature) => classifyRings(f.loadGeometry()).map(p => ring(p[0], f.extent)).filter(r => r.length >= 3 && near(r));
  const lines = (f: VectorTileFeature) => f.loadGeometry().map(l => l.map(p => pt(f.extent, p.x, p.y))).filter(l => l.length >= 2 && near(l));
  const each = (name: string, fn: (f: VectorTileFeature, p: Record<string, number | string | boolean>) => void) => {
    const l = tile.layers[name];
    if (l) for (let i = 0; i < l.length; i++) { const f = l.feature(i); fn(f, f.properties); }
  };

  if (kind === 'extra') {
    // Bloco da segunda fonte: só prédios. A camada tem outro nome (ex.: goog_msft_osm_building_footprints) e não traz altura.
    const name = Object.keys(tile.layers).find(n => /building/.test(n));
    if (!name) return out;
    const l = tile.layers[name];
    for (let i = 0; i < l.length; i++) {
      const f = l.feature(i), p = f.properties;
      if (f.type !== 3 || !extraTrusted(p)) continue;
      for (const r of polys(f)) out.buildings.push({ ring: r, h: extraHeight(Math.abs(Math.round(r[0][0] * 7 + r[0][1] * 13))) });
    }
    return out;
  }
  each('building', (f, p) => {
    if (f.type !== 3) return;
    for (const r of polys(f)) out.buildings.push({ ring: r, h: heightOf(p.render_height, Math.abs(Math.round(r[0][0] * 7 + r[0][1] * 13))) });
  });
  each('transportation', (f, p) => {
    if (p.brunnel === 'tunnel') return;               // túnel não aparece na superfície
    const c = String(p.class);
    if (f.type === 3) { if (c === 'path' || c === 'pedestrian') out.lots.push(...polys(f)); return; }
    if (f.type !== 2) return;
    if (c === 'path' || c === 'track') out.paths.push(...lines(f));
    else if (ROAD_W[c]) for (const l of lines(f)) out.roads.push({ pts: l, w: ROAD_W[c] });
  });
  each('water', (f, p) => {
    if (f.type !== 3) return;
    (p.class === 'swimming_pool' ? out.pitches : out.water).push(...polys(f));
  });
  each('waterway', (f, p) => {
    const w = RIVER_W[String(p.class)];
    if (f.type !== 2 || !w || p.brunnel === 'tunnel') return;
    for (const l of lines(f)) out.rivers.push({ pts: l, w });
  });
  each('landcover', (f, p) => {
    if (f.type !== 3) return;
    const c = String(p.class);
    if (c === 'sand') out.sand.push(...polys(f));
    else if (c === 'grass' || c === 'wood' || c === 'wetland') out.parks.push(...polys(f));
  });
  each('landuse', (f, p) => {
    if (f.type !== 3) return;
    const c = String(p.class);
    if (GREEN.has(c)) out.parks.push(...polys(f));
    else if (ZONE.has(c)) out.zones.push(...polys(f));
    else if (c === 'pitch' || c === 'track' || c === 'stadium') out.pitches.push(...polys(f));
  });
  // Nomes: o que diz ao usuário "isto aqui é a praia / o morro / o bairro", mesmo onde o mapa é só chão.
  const BAIRRO = new Set(['suburb', 'quarter', 'neighbourhood', 'village', 'hamlet', 'town', 'city', 'island']);
  const VIA = new Set(['motorway', 'trunk', 'primary', 'secondary']);
  const RUA = new Set(['tertiary', 'minor', 'service', 'living_street', 'pedestrian']);
  const nameOf = (p: Record<string, number | string | boolean>) => {
    const n = p['name:pt'] ?? p.name;
    return typeof n === 'string' && n.length > 1 && n.length <= 40 ? n : '';
  };
  const label = (k: Label['k'], f: VectorTileFeature, t: string, reach = Math.max(radius, NAME_R)) => {
    const g = f.loadGeometry().filter(l => l.length)[0];
    if (!g) return;
    const q = g[Math.floor(g.length / 2)], [x, y] = pt(f.extent, q.x, q.y);
    if (Math.hypot(x, y) <= reach) out.names.push({ t, k, x, y });
  };
  /** Rua: o nome se repete a cada ~STREET_GAP m ao longo do trecho (e em cada pedaço dele), para o nome não sumir "mais atrás". */
  const streetLabels = (k: 'rua' | 'via', f: VectorTileFeature, t: string, reach: number) => {
    for (const g of f.loadGeometry()) {
      if (g.length < 2) continue;
      const m = g.map(q => pt(f.extent, q.x, q.y));
      const total = m.reduce((a, q, i) => a + (i ? Math.hypot(q[0] - m[i - 1][0], q[1] - m[i - 1][1]) : 0), 0);
      const n = Math.max(1, Math.round(total / STREET_GAP));
      for (let j = 0; j < n; j++) {
        let want = ((j + 0.5) / n) * total, i = 1;
        while (i < m.length - 1 && want > Math.hypot(m[i][0] - m[i - 1][0], m[i][1] - m[i - 1][1])) { want -= Math.hypot(m[i][0] - m[i - 1][0], m[i][1] - m[i - 1][1]); i++; }
        const seg = Math.hypot(m[i][0] - m[i - 1][0], m[i][1] - m[i - 1][1]) || 1, u = Math.min(1, want / seg);
        const x = r1(m[i - 1][0] + (m[i][0] - m[i - 1][0]) * u), y = r1(m[i - 1][1] + (m[i][1] - m[i - 1][1]) * u);
        if (Math.hypot(x, y) <= reach) out.names.push({ t, k, x, y });
      }
    }
  };
  each('place', (f, p) => { const n = nameOf(p); if (n && BAIRRO.has(String(p.class))) label('bairro', f, n); });
  each('water_name', (f, p) => { const n = nameOf(p); if (n) label('agua', f, n); });
  each('park', (f, p) => { const n = nameOf(p); if (n && f.type === 1) label('verde', f, n); });
  each('mountain_peak', (f, p) => { const n = nameOf(p); if (n) label('morro', f, n); });
  each('transportation_name', (f, p) => {
    const n = nameOf(p), c = String(p.class);
    if (!n || f.type !== 2 || p.brunnel === 'tunnel') return;
    if (VIA.has(c)) streetLabels('via', f, n, Math.max(radius, NAME_R)); else if (RUA.has(c)) streetLabels('rua', f, n, radius);
  });
  // Estabelecimentos: só o que ajuda a se orientar. Ponto de ônibus, bicicletário e banco de praça são ruído.
  each('poi', (f, p) => { const n = nameOf(p); if (n && f.type === 1 && isPlaceClass(String(p.class))) label('lugar', f, n, radius); });
  return out;
}

const dist = (r: Ring) => (r.length ? Math.hypot(r[0][0], r[0][1]) : Infinity);
/** Mesma peça lida em dois blocos (a borda dos blocos se repete por alguns metros) vira uma só. */
function dedupe<T>(list: T[], key: (v: T) => string): T[] {
  const seen = new Set<string>();
  return list.filter(v => { const k = key(v); if (seen.has(k)) return false; seen.add(k); return true; });
}
const rk = (r: Ring) => `${r.length}:${r[0][0]},${r[0][1]}`;

type Bld = { ring: Ring; h: number };
const bbox = (r: Ring) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of r) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return { a, b, c, d }; };
const centroid = (r: Ring): [number, number] => [r.reduce((s, q) => s + q[0], 0) / r.length, r.reduce((s, q) => s + q[1], 0) / r.length];
function inside(pt: [number, number], r: Ring) {
  let w = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) w = !w;
  }
  return w;
}
/**
 * Tira da segunda fonte a pegada que já existe no OSM (uma em cima da outra): o centro de uma dentro da outra, ou caixas que
 * se cobrem em boa parte. O que sobra é o que o OSM não tem. Grade de 40 m para não comparar tudo com tudo.
 */
export function dropCovered(extra: Bld[], osm: Bld[]): Bld[] {
  if (!osm.length) return extra;
  const CELL = 40, grid = new Map<string, { b: Bld; box: ReturnType<typeof bbox>; c: [number, number] }[]>();
  const cells = (bx: ReturnType<typeof bbox>) => { const o: string[] = []; for (let x = Math.floor(bx.a / CELL); x <= Math.floor(bx.c / CELL); x++) for (let y = Math.floor(bx.b / CELL); y <= Math.floor(bx.d / CELL); y++) o.push(`${x},${y}`); return o; };
  for (const b of osm) { const box = bbox(b.ring), e = { b, box, c: centroid(b.ring) }; for (const k of cells(box)) (grid.get(k) ?? grid.set(k, []).get(k)!).push(e); }
  return extra.filter(x => {
    const box = bbox(x.ring), c = centroid(x.ring), area = (box.c - box.a) * (box.d - box.b);
    for (const k of cells(box)) for (const o of grid.get(k) ?? []) {
      if (inside(c, o.b.ring) || inside(o.c, x.ring)) return false;
      const w = Math.min(box.c, o.box.c) - Math.max(box.a, o.box.a), h = Math.min(box.d, o.box.d) - Math.max(box.b, o.box.b);
      const small = Math.min(area, (o.box.c - o.box.a) * (o.box.d - o.box.b));
      if (w > 0 && h > 0 && small > 0 && (w * h) / small > 0.4) return false;
    }
    return true;
  });
}

/** Teto de nomes por tipo: ruas e lugares são muitos e, juntos, expulsariam bairro e avenida da lista (cada tipo tem a sua cota). */
const NAME_CAP: Record<Label['k'], number> = { bairro: 60, agua: 60, verde: 60, morro: 60, via: 60, rua: 140, lugar: 120 };
function pickNames(all: Label[]): Label[] {
  const by = new Map<Label['k'], Label[]>();
  const street = (n: Label) => n.k === 'rua' || n.k === 'via';
  const sorted = [...dedupe(all.filter(n => !street(n)), n => `${n.k}:${n.t}`), ...all.filter(street)]
    .sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
  const placed: Label[] = [];
  for (const n of sorted) {
    // Rua: o mesmo nome repete, mas nunca a menos de STREET_MIN m de outro igual (o mesmo trecho lido em dois blocos).
    if (street(n) && placed.some(o => o.k === n.k && o.t === n.t && Math.hypot(o.x - n.x, o.y - n.y) < STREET_MIN)) continue;
    const l = by.get(n.k) ?? []; if (l.length < NAME_CAP[n.k]) { l.push(n); placed.push(n); by.set(n.k, l); }
  }
  return [...by.values()].flat();
}

/** Junta as peças de vários blocos, tira repetidas e deixa só as mais perto de você, dentro do limite. */
export function merge(parts: Parts[], center: Fix, at = Date.now(), radius = TILE_RADIUS): Area {
  const all = emptyParts();
  for (const p of parts) for (const k of Object.keys(all) as (keyof Parts)[]) (all[k] as unknown[]).push(...(p[k] as unknown[]));
  const cap = <T>(l: T[], d: (v: T) => number, n = MAX) => l.sort((a, b) => d(a) - d(b)).slice(0, n);
  return {
    center, at, radius, credit: 'OpenMapTiles',
    buildings: cap(dedupe(all.buildings, b => rk(b.ring)), b => dist(b.ring)),
    roads: cap(dedupe(all.roads, r => rk(r.pts)), r => dist(r.pts)),
    paths: cap(dedupe(all.paths, rk), dist),
    water: cap(dedupe(all.water, rk), dist, 300),
    rivers: cap(dedupe(all.rivers, r => rk(r.pts)), r => dist(r.pts), 300),
    parks: cap(dedupe(all.parks, rk), dist, 400),
    sand: cap(dedupe(all.sand, rk), dist, 200),
    lots: cap(dedupe(all.lots, rk), dist, 200),
    zones: cap(dedupe(all.zones, rk), dist, 300),
    pitches: cap(dedupe(all.pitches, rk), dist, 300),
    names: pickNames(all.names),
    trees: [],   // o bloco não traz árvores soltas; árvores aparecem só nos bairros vindos da Overpass
  };
}

// ---------------------------------------------------------------- bloco → bytes (memória, aparelho, rede)
const mem = new Map<string, Uint8Array | null>();
const flying = new Map<string, Promise<Uint8Array | null>>();
const keyOf = (t: Tile) => `${t.z}/${t.x}/${t.y}`;

let pm: PMTiles | null = null;
let override: Getter | null = null, overrideExtra: Getter | null = null;
/** Para testes: troca a rede por uma função (a do arquivo extra é o 2º argumento). `null` volta ao normal. */
export function useTileGetter(g: Getter | null, extra: Getter | null = null) { override = g; overrideExtra = extra; mem.clear(); flying.clear(); }
export const tilesOn = () => !!override || !!TILES_URL;
const extraOn = () => !!overrideExtra || !!TILES_EXTRA_URL;

const DB = 'bussola.blocos.v1';
let db: Promise<IDBDatabase | null> | undefined;
function open(): Promise<IDBDatabase | null> {
  db ??= new Promise(res => {
    if (typeof indexedDB === 'undefined') return res(null);
    const rq = indexedDB.open(DB, 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore('t', { keyPath: 'k' });
    rq.onsuccess = () => res(rq.result);
    rq.onerror = rq.onblocked = () => res(null);
  });
  return db;
}
const tx = <T>(d: IDBDatabase, mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) =>
  new Promise<T | undefined>(res => { try { const r = f(d.transaction('t', mode).objectStore('t')); r.onsuccess = () => res(r.result); r.onerror = () => res(undefined); } catch { res(undefined); } });

async function stored(k: string): Promise<Uint8Array | null | undefined> {
  const d = await open();
  const v = d && (await tx<{ k: string; at: number; data: Uint8Array | null } | undefined>(d, 'readonly', s => s.get(k)));
  return v && Date.now() - v.at < TTL ? v.data : undefined;
}
async function keep(k: string, data: Uint8Array | null) {
  const d = await open();
  if (!d) return;
  await tx(d, 'readwrite', s => s.put({ k, at: Date.now(), data }));
  const all = (await tx<{ k: string; at: number }[]>(d, 'readonly', s => s.getAll() as IDBRequest<{ k: string; at: number }[]>)) ?? [];
  for (const old of all.sort((a, b) => b.at - a.at).slice(KEEP)) await tx(d, 'readwrite', s => s.delete(old.k));
}

let pmExtra: PMTiles | null = null;
async function fromNet(t: Tile, signal?: AbortSignal, extra = false): Promise<Uint8Array | null> {
  if (extra ? overrideExtra : override) return (extra ? overrideExtra : override)!(t, signal);
  let src = extra ? pmExtra : pm;
  if (!src) { src = new PMTiles(extra ? TILES_EXTRA_URL! : TILES_URL!); if (extra) pmExtra = src; else pm = src; }
  const r = await src.getZxy(t.z, t.x, t.y, signal);
  return r ? new Uint8Array(r.data) : null;      // sem bloco: fora da região do arquivo (ou mar aberto)
}

/** Bytes do bloco: memória → aparelho → rede. `null` = não há bloco ali. */
export function tileData(t: Tile, signal?: AbortSignal, extra = false): Promise<Uint8Array | null> {
  const k = (extra ? 'x/' : '') + keyOf(t);
  if (mem.has(k)) { const v = mem.get(k)!; mem.delete(k); mem.set(k, v); return Promise.resolve(v); }
  let p = flying.get(k);
  if (!p) {
    p = (async () => {
      let v = await stored(k);
      if (v === undefined) { v = await fromNet(t, signal, extra); void keep(k, v); }
      mem.set(k, v);
      if (mem.size > 12) mem.delete(mem.keys().next().value!);
      return v;
    })().finally(() => flying.delete(k));
    flying.set(k, p);
  }
  return p;
}

/**
 * O bairro ao redor de `center`, montado dos blocos. `null` quando não há dado (fora da região do arquivo)
 * ou o bairro veio vazio: quem chama tenta outra fonte. Erros de rede sobem.
 */
export async function areaFromTiles(center: Fix, signal?: AbortSignal, radius = TILE_RADIUS): Promise<Area | null> {
  const want = tilesAround(center, radius);
  const got = await Promise.all(want.map(t => tileData(t, signal)));
  const parts = got.map((d, i) => (d ? parseTile(d, want[i], center, radius) : null)).filter((p): p is Parts => !!p);
  if (!parts.length) return null;
  // Segunda fonte (opcional): prédios que o OSM não tem. Se falhar ou não houver, o mapa segue só com o OSM.
  let more = 0;
  if (extraOn()) {
    const ex = await Promise.all(want.map(t => tileData(t, signal, true).catch(() => null)));
    const osm = parts.flatMap(p => p.buildings);
    const add = dropCovered(ex.flatMap((d, i) => (d ? parseTile(d, want[i], center, radius, 'extra').buildings : [])), osm)
      .sort((a, b) => dist(a.ring) - dist(b.ring)).slice(0, EXTRA_MAX);
    if (add.length) { parts.push({ ...emptyParts(), buildings: add }); more = add.length; }
  }
  const area = merge(parts, center, Date.now(), radius);
  if (more) area.credit = 'OpenMapTiles · Google · Microsoft · VIDA';
  if (!area.buildings.length && !area.roads.length) return null;
  area.info = `mapa.ponto.club: ${want.length} ${want.length > 1 ? 'blocos' : 'bloco'}`;
  return area;
}

export { visionAhead } from './ring';

/**
 * Adianta o bloco da frente: quem anda para `bearing` (graus) vai precisar do bloco que está ~`ahead` metros
 * adiante. Baixa em silêncio, uma vez; se falhar, nada acontece (o bloco é pedido de novo quando for preciso).
 */
export function warmAhead(c: Fix, bearing: number, ahead = 700) {
  if (!tilesOn()) return;
  const a = (bearing * Math.PI) / 180;
  const f: Fix = { lat: c.lat + (Math.cos(a) * ahead) / 110540, lon: c.lon + (Math.sin(a) * ahead) / (111320 * Math.cos((c.lat * Math.PI) / 180)) };
  for (const t of tilesAround(f, 120)) if (!mem.has(keyOf(t))) void tileData(t).catch(() => {});
}
