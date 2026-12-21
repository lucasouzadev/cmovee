import { distTo, toMeters, type Fix } from './geo';
import { areaFromTiles, tilesOn } from './tiles';

/** Bairro em metros, relativo a `center`. x = leste, y = norte. */
export type Ring = [number, number][];
/** Nome escrito no mapa: bairro, água, parque, morro, avenida, rua pequena ou estabelecimento. `x`,`y` em metros a partir de `center`. */
export type Label = { t: string; k: 'bairro' | 'agua' | 'verde' | 'morro' | 'via' | 'rua' | 'lugar'; x: number; y: number };

export type Area = {
  info?: string;
  center: Fix; at: number;           // `at`: quando foi baixado (ms)
  radius?: number;                   // metros de dado ao redor de `center` (Overpass: 300; blocos: 550)
  credit?: string;                   // fonte extra exigida pela licença (blocos: OpenMapTiles)
  /** `lite`: pegada de satélite (segunda fonte), desenhada mais barata: sem janelas acesas e sem contorno em linha. */
  buildings: { ring: Ring; h: number; lite?: boolean }[];
  roads: { pts: Ring; w: number }[];
  water: Ring[]; rivers: { pts: Ring; w: number }[]; parks: Ring[];
  // Detalhes reais que enchem o vazio onde o OSM tem poucos prédios (versão 3 do cache).
  paths?: Ring[]; trees?: [number, number][]; sand?: Ring[]; lots?: Ring[]; zones?: Ring[]; pitches?: Ring[];
  names?: Label[];
};

/** Crédito que a licença exige na tela: sempre o OpenStreetMap, e quem gerou os blocos quando vierem deles. */
export const creditOf = (a: Area) => (a.credit ? `© ${a.credit} © OpenStreetMap` : '© OpenStreetMap');

export const RADIUS = 300;           // metros ao redor de você
const MAX = 1800;                    // limite de prédios e de ruas: celular fraco não engasga

type Way = { id: number; type?: string; lat?: number; lon?: number; tags?: Record<string, string>; geometry?: { lat: number; lon: number }[] };
const PATHS = ['footway', 'path', 'cycleway', 'steps', 'track', 'bridleway', 'corridor'];

const ROAD_W: Record<string, number> = {
  motorway: 14, trunk: 12, primary: 10, secondary: 8, tertiary: 7, unclassified: 6, residential: 6,
  living_street: 5, service: 3.5, pedestrian: 5, motorway_link: 7, trunk_link: 6, primary_link: 6, secondary_link: 5, tertiary_link: 5,
};

const r1 = (n: number) => Math.round(n * 10) / 10;

function buildingHeight(t: Record<string, string>, id: number) {
  const meters = parseFloat(t.height ?? '');
  const levels = parseFloat(t['building:levels'] ?? '');
  // Sem dado no OSM: altura plausível e estável (depende do id, então não muda a cada abertura).
  const h = Number.isFinite(meters) ? meters : Number.isFinite(levels) ? levels * 3.2 : 7 + (id % 5) * 1.6;
  return Math.min(150, Math.max(3, h));
}

/** Resposta do Overpass (`out geom`) → bairro em metros. Puro: não usa rede nem tela. */
export function parseOverpass(json: { elements?: Way[] }, center: Fix, at = Date.now()): Area {
  const area: Area = { center, at, buildings: [], roads: [], water: [], rivers: [], parks: [], paths: [], trees: [], sand: [], lots: [], pitches: [] };
  const line = (w: Way): Ring => (w.geometry ?? []).map(p => {
    const m = toMeters({ lat: p.lat, lon: p.lon }, center);
    return [r1(m.x), r1(m.y)] as [number, number];
  });
  const dist = (r: Ring) => (r.length ? Math.hypot(r[0][0], r[0][1]) : Infinity);

  for (const w of json.elements ?? []) {
    const t = w.tags ?? {};
    if (w.type === 'node') {
      if (t.natural === 'tree' && w.lat != null && w.lon != null && area.trees!.length < MAX) {
        const m = toMeters({ lat: w.lat, lon: w.lon }, center);
        area.trees!.push([r1(m.x), r1(m.y)]);
      }
      continue;
    }
    const pts = line(w);
    if (pts.length < 2) continue;
    const closed = pts.length >= 4 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1];
    if (t.building && closed) area.buildings.push({ ring: pts.slice(0, -1), h: buildingHeight(t, w.id) });
    else if (t.highway && ROAD_W[t.highway] && t.area !== 'yes') area.roads.push({ pts, w: ROAD_W[t.highway] });
    else if (t.highway && PATHS.includes(t.highway)) area.paths!.push(pts);
    else if (closed && (t.natural === 'beach' || t.natural === 'sand')) area.sand!.push(pts.slice(0, -1));
    else if (closed && (t.amenity === 'parking' || (t.highway === 'pedestrian' && t.area === 'yes') || t.place === 'square')) area.lots!.push(pts.slice(0, -1));
    else if (closed && (t.leisure === 'pitch' || t.leisure === 'swimming_pool' || t.leisure === 'track')) area.pitches!.push(pts.slice(0, -1));
    else if (closed && (t.natural === 'water' || t.waterway === 'riverbank' || t.landuse === 'reservoir')) area.water.push(pts.slice(0, -1));
    else if (t.waterway === 'river' || t.waterway === 'canal' || t.waterway === 'stream') area.rivers.push({ pts, w: t.waterway === 'stream' ? 3 : 9 });
    else if (closed && (['park', 'garden', 'playground'].includes(t.leisure) || ['grass', 'forest', 'recreation_ground', 'meadow'].includes(t.landuse) || ['wood', 'grass', 'scrub', 'grassland'].includes(t.natural)))
      area.parks.push(pts.slice(0, -1));
  }
  // Se passar do limite, fica o que está mais perto de você.
  area.buildings = area.buildings.sort((a, b) => dist(a.ring) - dist(b.ring)).slice(0, MAX);
  area.roads = area.roads.sort((a, b) => dist(a.pts) - dist(b.pts)).slice(0, MAX);
  area.paths = area.paths!.sort((a, b) => dist(a) - dist(b)).slice(0, MAX);
  return area;
}

// Servidores públicos e gratuitos: ficam lotados com frequência. Por isso são três, com limite de tempo cada um.
const SERVERS = ['https://overpass.openstreetmap.fr/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];

export function query(c: Fix, r = RADIUS) {
  const a = `(around:${r},${c.lat.toFixed(6)},${c.lon.toFixed(6)})`;
  return `[out:json][timeout:25];(way["building"]${a};way["highway"]${a};way["natural"="water"]${a};way["waterway"~"river|canal|stream|riverbank"]${a};way["leisure"~"park|garden|playground|pitch|swimming_pool|track"]${a};way["landuse"~"grass|forest|recreation_ground|meadow|reservoir"]${a};way["natural"~"beach|sand|wood|scrub|grassland"]${a};way["amenity"="parking"]${a};way["place"="square"]${a};node["natural"="tree"]${a};);out geom;`;
}

// Cache: até 3 bairros no aparelho, 14 dias. Abrir o app no mesmo lugar não gasta rede.
const KEY = 'bussola.bairros.v3', TTL = 14 * 864e5;
function readCache(): Area[] {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
function writeCache(list: Area[]) {
  for (let keep = list.length; keep >= 0; keep--) {
    try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, keep))); return; } catch { /* cota cheia: tenta com menos */ }
  }
}

/** `radius`: raio do anel de blocos (ring.ts); a Overpass, reserva, traz sempre os 300 m de sempre. */
export async function loadArea(center: Fix, signal?: AbortSignal, radius?: number): Promise<Area> {
  // 1º: os blocos do arquivo de mapa (rápido, cabem no aparelho, sem limite de uso). Sem bloco ali ou sem
  // rede para ele, cai na Overpass como antes: o mapa só some se as duas fontes falharem.
  if (tilesOn()) {
    try { const a = await areaFromTiles(center, signal, radius); if (a) return a; }
    catch (e) { if (signal?.aborted) throw e; }
  }
  const now = Date.now();
  const cache = readCache().filter(a => now - a.at < TTL);
  const hit = cache.find(a => distTo(toMeters(center, a.center), { x: 0, y: 0 }) < 150);
  if (hit) return hit;

  let last: unknown, empty: Area | undefined;
  for (const url of SERVERS) {
    const host = new URL(url).host;
    try {
      const res = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(query(center)),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(`${host} respondeu ${res.status}`);
      const json = await res.json();
      const n = json.elements?.length ?? 0;
      // Servidor sobrecarregado responde 200 com `remark` e lista vazia: é falha, não "bairro vazio". Tenta o próximo.
      if (json.remark && !n) throw new Error(`${host}: ${String(json.remark).slice(0, 80)}`);
      const area = parseOverpass(json, center, now);
      area.info = `${host}: ${n} elementos recebidos`;
      if (area.buildings.length || area.roads.length) {
        writeCache([area, ...cache].slice(0, 3));
        return area;
      }
      // Vazio sem aviso é suspeito (região movimentada nunca é vazia): confere no outro servidor antes de aceitar.
      empty ??= area;
    } catch (e) { last = e; if (signal?.aborted) break; }
  }
  // Todos vazios ou com erro: não finge que o bairro não tem nada. Quem chama mostra o aviso e tenta de novo depois.
  if (empty) throw new Error(empty.info);
  throw last;
}
