// Rotas pelas ruas, calculadas no aparelho, sobre as mesmas ruas que o mapa já baixou (tiles).
// Nada sai do celular: o grafo é montado das linhas de rua e o caminho mais curto sai de um A*.
// Coordenadas em metros no referencial do bairro (x leste, y norte), as mesmas de `Area`.
import type { Pos } from './geo';

type Line = [number, number][];
export type Graph = { x: Float64Array; y: Float64Array; adj: number[][]; segs: [number, number][]; grid: Map<string, number[]>; comp: Int32Array; main: number };
export type Route = {
  /** Pontos do caminho, do começo ao fim. Se `partial`, o último ponto é o destino fora das ruas carregadas (trecho reto). */
  pts: Pos[];
  /** Metros totais (rua + trecho reto final). */
  length: number;
  /** O destino está fora do mapa carregado: a rota vai pela rua até o ponto mais perto e segue reta. */
  partial: boolean;
};

const SNAP = 1.5;          // vértices a menos disto viram o mesmo cruzamento (os tiles cortam as ruas nas bordas)
const JOIN = 6;            // ponta solta a menos disto de outra rua é ligada nela (cruzamento em T simplificado no tile)
const CELL = 25;           // grade espacial para achar segmentos perto
const ON_ROAD = 60;        // destino a mais disto da rua mais perto = fora do mapa carregado

const key = (cx: number, cy: number) => `${cx},${cy}`;

/** Monta o grafo de ruas. `lines` = ruas e calçadas/caminhos, em metros. */
export function buildGraph(lines: Line[]): Graph {
  const xs: number[] = [], ys: number[] = [], adj: number[][] = [];
  const nodeGrid = new Map<string, number[]>();
  const node = (x: number, y: number) => {
    const cx = Math.floor(x / SNAP), cy = Math.floor(y / SNAP);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++)
      for (const n of nodeGrid.get(key(cx + i, cy + j)) ?? []) if (Math.hypot(xs[n] - x, ys[n] - y) <= SNAP) return n;
    const n = xs.length; xs.push(x); ys.push(y); adj.push([]);
    const k = key(cx, cy); (nodeGrid.get(k) ?? nodeGrid.set(k, []).get(k)!).push(n);
    return n;
  };
  const link = (a: number, b: number) => { if (a !== b && !adj[a].includes(b)) { adj[a].push(b); adj[b].push(a); } };
  for (const l of lines) {
    let prev = -1;
    for (const [x, y] of l) { const n = node(x, y); if (prev >= 0) link(prev, n); prev = n; }
  }
  // Segmentos na grade, para ligar pontas soltas e para achar a rua mais perto de um ponto.
  const segs: [number, number][] = [];
  for (let a = 0; a < adj.length; a++) for (const b of adj[a]) if (a < b) segs.push([a, b]);
  const grid = new Map<string, number[]>();
  const index = (s: number) => {
    const [a, b] = segs[s];
    const x0 = Math.floor(Math.min(xs[a], xs[b]) / CELL), x1 = Math.floor(Math.max(xs[a], xs[b]) / CELL);
    const y0 = Math.floor(Math.min(ys[a], ys[b]) / CELL), y1 = Math.floor(Math.max(ys[a], ys[b]) / CELL);
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) { const k = key(i, j); (grid.get(k) ?? grid.set(k, []).get(k)!).push(s); }
  };
  segs.forEach((_, s) => index(s));
  const g: Graph = { x: Float64Array.from(xs), y: Float64Array.from(ys), adj, segs, grid, comp: new Int32Array(0), main: -1 };
  // Cruzamento em T que o tile simplificou: a ponta solta encosta na rua do lado, mas sem vértice em comum.
  const loose = adj.map((a, n) => (a.length === 1 ? n : -1)).filter(n => n >= 0);
  const extra: [number, number, number][] = [];
  for (const n of loose) {
    const hit = nearest(g, xs[n], ys[n], JOIN, s => !segs[s].includes(n) && !adj[n].some(m => segs[s].includes(m)));
    if (hit) extra.push([n, hit.a, hit.b]);
  }
  for (const [n, a, b] of extra) { link(n, Math.hypot(xs[n] - xs[a], ys[n] - ys[a]) < Math.hypot(xs[n] - xs[b], ys[n] - ys[b]) ? a : b); }
  // Pedaços conectados: o mapa corta ruas na borda e traz trechos soltos (calçada, acesso de garagem).
  // Início e fim se prendem ao maior pedaço, senão a rota cai num trecho isolado e não chega a lugar nenhum.
  const comp = new Int32Array(adj.length).fill(-1), size: number[] = [];
  for (let n = 0; n < adj.length; n++) {
    if (comp[n] >= 0) continue;
    const c = size.length, stack = [n]; comp[n] = c; let k = 0;
    while (stack.length) { const m = stack.pop()!; k++; for (const o of adj[m]) if (comp[o] < 0) { comp[o] = c; stack.push(o); } }
    size.push(k);
  }
  g.comp = comp; g.main = size.indexOf(Math.max(...size, 0));
  return g;
}

/** Segmento mais perto de (x, y) até `max` metros: as duas pontas, o ponto projetado e a fração t ao longo. */
function nearest(g: Graph, x: number, y: number, max: number, ok: (s: number) => boolean = () => true) {
  let best: { a: number; b: number; px: number; py: number; d: number } | null = null;
  const r = Math.ceil(max / CELL), cx = Math.floor(x / CELL), cy = Math.floor(y / CELL), seen = new Set<number>();
  for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (const s of g.grid.get(key(cx + i, cy + j)) ?? []) {
    if (seen.has(s) || !ok(s)) continue; seen.add(s);
    const [a, b] = g.segs[s];
    const ax = g.x[a], ay = g.y[a], dx = g.x[b] - ax, dy = g.y[b] - ay, L = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L));
    const px = ax + t * dx, py = ay + t * dy, d = Math.hypot(x - px, y - py);
    if (d <= max && (!best || d < best.d)) best = { a, b, px, py, d };
  }
  return best;
}

/** Raios de busca da rua mais perto: começa perto (barato) e abre aos poucos. */
const RINGS = [40, 120, 300];
/** Rua mais perto, buscando cada vez mais longe, sem nunca passar de `limit` (um destino a 250 m da rua não "cai" nela). */
function attach(g: Graph, p: Pos, limit: number) {
  const big = (s: number) => g.comp[g.segs[s][0]] === g.main;
  for (const r of [...RINGS.filter(r => r < limit), limit]) { const h = nearest(g, p.x, p.y, r, big); if (h) return h; }
  return null;
}

/** Ponto de rua mais perto do destino (para destinos fora do mapa): o vértice com menor distância. */
function closestNode(g: Graph, p: Pos) {
  let best = -1, d = Infinity;
  for (let n = 0; n < g.x.length; n++) { const e = Math.hypot(g.x[n] - p.x, g.y[n] - p.y); if (e < d && g.comp[n] === g.main) { d = e; best = n; } }
  return best;
}

/** Caminho mais curto de `from` até `to` pelas ruas (A*). null se não há rua perto de você. */
export function findRoute(g: Graph, from: Pos, to: Pos): Route | null {
  if (!g.x.length) return null;
  const s = attach(g, from, 400);
  if (!s) return null;
  let e = attach(g, to, ON_ROAD);
  let partial = false;
  if (!e) {    // destino fora das ruas carregadas: vai até o vértice mais perto dele e segue reto
    const n = closestNode(g, to);
    if (n < 0) return null;
    e = { a: n, b: n, px: g.x[n], py: g.y[n], d: Math.hypot(g.x[n] - to.x, g.y[n] - to.y) };
    partial = true;
  }
  // Nós virtuais: início (S) e fim (E) projetados nas ruas, ligados às pontas do segmento onde caem.
  const N = g.x.length, S = N, E = N + 1;
  const X = (n: number) => (n === S ? s.px : n === E ? e!.px : g.x[n]);
  const Y = (n: number) => (n === S ? s.py : n === E ? e!.py : g.y[n]);
  const d = (a: number, b: number) => Math.hypot(X(a) - X(b), Y(a) - Y(b));
  const toEnd = new Set([e.a, e.b]);
  const near = (n: number): number[] => {
    const out = n === S ? [s.a, s.b] : g.adj[n].slice();
    if (toEnd.has(n)) out.push(E);
    return out;
  };
  // Início e fim no mesmo segmento: caminho direto pela rua.
  const same = (s.a === e.a && s.b === e.b) || (s.a === e.b && s.b === e.a);
  const gScore = new Map<number, number>([[S, 0]]), came = new Map<number, number>();
  const heap: [number, number][] = [[d(S, E), S]];
  const push = (f: number, n: number) => { heap.push([f, n]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  if (same) { came.set(E, S); gScore.set(E, d(S, E)); }
  else while (heap.length) {
    const [, n] = pop();
    if (n === E) break;
    const gn = gScore.get(n)!;
    for (const m of near(n)) {
      const t = gn + d(n, m);
      if (t < (gScore.get(m) ?? Infinity)) { gScore.set(m, t); came.set(m, n); push(t + d(m, E), m); }
    }
  }
  if (!came.has(E)) return null;
  const pts: Pos[] = [];
  for (let n: number | undefined = E; n !== undefined; n = came.get(n)) pts.push({ x: X(n), y: Y(n) });
  pts.reverse();
  if (partial) pts.push({ x: to.x, y: to.y });
  return { pts, length: lengthOf(pts), partial };
}

export const lengthOf = (pts: Pos[]) => pts.reduce((a, p, i) => (i ? a + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0), 0);

/** O que falta da rota a partir de onde estou: corta o trecho já andado. `off` = quanto estou fora da rota (m). */
export function remaining(r: Route, me: Pos): { pts: Pos[]; off: number; left: number } {
  let best = { i: 0, px: r.pts[0].x, py: r.pts[0].y, d: Infinity };
  for (let i = 0; i < r.pts.length - 1; i++) {
    const a = r.pts[i], b = r.pts[i + 1], dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((me.x - a.x) * dx + (me.y - a.y) * dy) / L));
    const px = a.x + t * dx, py = a.y + t * dy, d = Math.hypot(me.x - px, me.y - py);
    if (d < best.d) best = { i, px, py, d };
  }
  const pts = [{ x: best.px, y: best.py }, ...r.pts.slice(best.i + 1)];
  return { pts, off: best.d, left: lengthOf(pts) };
}

/** Quando refazer a rota: saiu mais que isto do caminho. */
export const OFF_ROUTE = 30;
