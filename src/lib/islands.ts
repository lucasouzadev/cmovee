// Ilhas: um pedaço do mapa 3D (~250 m) em volta de cada lugar salvo fora do bairro.
//
// Por quê: montar um bairro inteiro até cada lugar seria pesado (km² de prédios na GPU); sem nada,
// arrastar até um lugar distante mostraria chão vazio. A ilha é o meio-termo: só onde importa,
// a partir dos mesmos blocos do bairro (cache do aparelho), e o arraste fica preso ao bairro + ilhas.
import type { Fix, Pos } from './geo';
import type { Area } from './osm';
import { areaFromTiles, tilesOn } from './tiles';

/** Raio de cada ilha, em metros. */
export const ISLE = 250;
/** Ilhas só até esta distância do bairro (mais longe, arrastar até lá não faz sentido). */
export const ISLE_MAX = 4000;
/** No máximo tantas ilhas ao mesmo tempo, as mais perto primeiro. */
export const ISLE_COUNT = 6;

/** Ponto em metros (leste, norte) a partir de `o` → latitude/longitude. Inverso de `toMeters`. */
export const toFix = (p: Pos, o: Fix): Fix => ({
  lat: o.lat + p.y / 110540,
  lon: o.lon + p.x / (111320 * Math.cos((o.lat * Math.PI) / 180)),
});

const cache = new Map<string, Promise<Area | null>>();
/** Chave por ~10 m: o mesmo lugar não baixa duas vezes; mudou de lugar, baixa de novo. */
export const isleKey = (f: Fix) => `${f.lat.toFixed(4)},${f.lon.toFixed(4)}`;

/** A ilha em volta de `f`, montada dos blocos (memória → aparelho → rede). `null` sem dado ou sem blocos. */
export function loadIsle(f: Fix): Promise<Area | null> {
  if (!tilesOn()) return Promise.resolve(null);
  const k = isleKey(f);
  let p = cache.get(k);
  if (!p) {
    p = areaFromTiles(f, undefined, ISLE).catch(() => null);
    cache.set(k, p);
    void p.then(a => { if (!a) cache.delete(k); });   // falhou: tenta de novo na próxima abertura
    if (cache.size > 24) cache.delete(cache.keys().next().value!);
  }
  return p;
}

/**
 * Tira da ilha o que já está no bairro (senão os prédios aparecem duas vezes, um dentro do outro).
 * `off` = centro da ilha no bairro (metros); `r` = raio do bairro. Cada peça fica se o centro dela cai fora.
 */
export function trimIsle(a: Area, off: Pos, r: number): Area {
  const out = (ring: [number, number][]) => {
    if (!ring.length) return false;
    let x = 0, y = 0;
    for (const [px, py] of ring) { x += px; y += py; }
    return Math.hypot(x / ring.length + off.x, y / ring.length + off.y) > r;
  };
  return {
    ...a,
    buildings: a.buildings.filter(b => out(b.ring)),
    roads: a.roads.filter(b => out(b.pts)),
    water: a.water.filter(out), rivers: a.rivers.filter(b => out(b.pts)), parks: a.parks.filter(out),
    paths: a.paths?.filter(out), sand: a.sand?.filter(out), lots: a.lots?.filter(out), pitches: a.pitches?.filter(out),
    trees: a.trees?.filter(t => out([t])),
    names: a.names?.map(n => ({ ...n, x: n.x + off.x, y: n.y + off.y })).filter(n => Math.hypot(n.x, n.y) > r),   // em metros do bairro
  };
}

export type Disk = { x: number; y: number; r: number };
/** Prende o centro da vista dentro do bairro ou de uma ilha: fora de todos, vai para a borda do disco mais perto. */
export function clampView(v: Pos, disks: Disk[]): Pos {
  let best: Pos | null = null, bestD = Infinity;
  for (const d of disks) {
    const dx = v.x - d.x, dy = v.y - d.y, n = Math.hypot(dx, dy);
    if (n <= d.r) return v;
    const gap = n - d.r;
    if (gap < bestD) { bestD = gap; best = { x: d.x + (dx / n) * d.r, y: d.y + (dy / n) * d.r }; }
  }
  return best ?? v;
}
