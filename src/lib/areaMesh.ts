import * as THREE from 'three';
import { tone } from './palette';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Area, Ring } from './osm';

/** Escala: 1 unidade de cena = 32 m, então o disco mostra ~150 m ao redor. */
export const S = 1 / 32;
/** Altura exagerada em 1,5×: com a câmera de cima, prédios na altura real parecem placas no chão. */
const RISE = 1.5;
/** Torres altas tapariam a seta e o resto do bairro: no desenho, nenhum prédio passa de 30 m. */
const CAP = 30;

const shapeOf = (ring: Ring) => new THREE.Shape(ring.map(([x, y]) => new THREE.Vector2(x * S, y * S)));
// Extrude + rotateX(-90°): (x, y, profundidade) → (x, altura, -y). Então y do desenho = norte, e norte fica em -z.
const flat = (ring: Ring, y: number) => new THREE.ShapeGeometry(shapeOf(ring)).rotateX(-Math.PI / 2).translate(0, y, 0);

/** Linha com largura: um retângulo por trecho. Simples e barato; cantos ficam sobrepostos, o que no escuro não aparece. */
function strip(pts: Ring, w: number, y: number) {
  const pos: number[] = [];
  const hw = (w * S) / 2;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const dx = (bx - ax) * S, dy = (by - ay) * S, len = Math.hypot(dx, dy);
    if (len < 1e-6) continue;
    const nx = (-dy / len) * hw, ny = (dx / len) * hw;           // normal no plano (leste, norte)
    const A = [ax * S + nx, ay * S + ny], B = [ax * S - nx, ay * S - ny], C = [bx * S + nx, by * S + ny], D = [bx * S - nx, by * S - ny];
    for (const p of [A, B, C, C, B, D]) pos.push(p[0], y, -p[1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

const merge = (list: THREE.BufferGeometry[]) =>
  list.length ? mergeGeometries(list.map(g => (g.index ? g.toNonIndexed() : g)).map(g => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); return g; })) : null;

// Tons: à noite a rua é o que tem luz. Rua clara sobre chão escuro; prédio com teto claro e parede escura com janelas.
const ROOF = 0x7c7c7c;
const wallTop = () => new THREE.Color(tone(0x5a5a5a, 0xb9b8b3)), wallBase = () => new THREE.Color(tone(0x222222, 0x8f8e8a));
const BAY = 4.5, FLOOR = 3.2;   // uma janela a cada 4,5 m de parede, um andar a cada 3,2 m

/** Desenho de um módulo de fachada (um andar × uma janela): parede branca, janela escura, friso entre andares.
 *  Multiplicado pela cor do vértice (escuro embaixo, médio em cima). Quem tem tela (city.ts) cria a textura. */
export function drawWindow(c: CanvasRenderingContext2D) {
  c.fillStyle = '#fff'; c.fillRect(0, 0, 64, 64);
  c.fillStyle = '#3a3a3a'; c.fillRect(16, 18, 32, 28);
  c.fillStyle = '#d8d8d8'; c.fillRect(0, 60, 64, 4);
}

/** Linha com largura deslocada para o lado (borda de rua). */
function edge(pts: Ring, w: number, off: number, y: number) {
  const pos: number[] = [];
  const hw = (w * S) / 2;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const dx = (bx - ax) * S, dy = (by - ay) * S, len = Math.hypot(dx, dy);
    if (len < 1e-6) continue;
    const ux = -dy / len, uy = dx / len, o = off * S;
    const A = [ax * S + ux * (o + hw), ay * S + uy * (o + hw)], B = [ax * S + ux * (o - hw), ay * S + uy * (o - hw)];
    const C = [bx * S + ux * (o + hw), by * S + uy * (o + hw)], D = [bx * S + ux * (o - hw), by * S + uy * (o - hw)];
    for (const p of [A, B, C, C, B, D]) pos.push(p[0], y, -p[1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/** Caminho de pedestre: tracejado (3 m sim, 2 m não). */
function dashed(pts: Ring, w: number, y: number) {
  const out: Ring[] = [];
  let on = true, left = 3, cur: Ring = [pts[0]];
  for (let i = 0; i < pts.length - 1; i++) {
    let [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    let len = Math.hypot(bx - ax, by - ay);
    while (len > 0) {
      const step = Math.min(left, len), t = step / len;
      const nx = ax + (bx - ax) * t, ny = ay + (by - ay) * t;
      if (on) cur.push([nx, ny]);
      ax = nx; ay = ny; len -= step; left -= step;
      if (left <= 1e-6) {
        if (on && cur.length > 1) out.push(cur);
        on = !on; left = on ? 3 : 2; cur = [[ax, ay]];
      }
    }
  }
  if (on && cur.length > 1) out.push(cur);
  return out.map(r => strip(r, w, y));
}

/** Contorno fino de um polígono (praça, quadra, estacionamento). */
function outline(rings: Ring[], y: number) {
  const pos: number[] = [];
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    const [ax, ay] = r[i], [bx, by] = r[(i + 1) % r.length];
    pos.push(ax * S, y, -ay * S, bx * S, y, -by * S);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

/** Prédios: paredes com janelas (UV em metros), teto plano claro e contorno nas quinas. */
function buildings(list: Area['buildings']) {
  const pos: number[] = [], uv: number[] = [], col: number[] = [], lines: number[] = [], lit: number[] = [];
  const roofs: THREE.BufferGeometry[] = [];
  const top = CAP * S * RISE * 0.8, c = new THREE.Color(), WALL_TOP = wallTop(), WALL_BASE = wallBase();
  list.forEach((b, k) => {
    const hm = Math.min(b.h, CAP), H = hm * S * RISE;
    const r = b.ring;
    const shade = (y: number) => { c.copy(WALL_BASE).lerp(WALL_TOP, Math.min(1, y / top)); return [c.r, c.g, c.b]; };
    let u = 0;
    for (let i = 0; i < r.length; i++) {
      const [ax, ay] = r[i], [bx, by] = r[(i + 1) % r.length];
      const len = Math.hypot(bx - ax, by - ay);
      if (len < 0.5) continue;
      const P = [[ax * S, 0, -ay * S], [bx * S, 0, -by * S], [bx * S, H, -by * S], [ax * S, H, -ay * S]];
      const u0 = u / BAY, u1 = (u + len) / BAY, v1 = hm / FLOOR;
      const UV = [[u0, 0], [u1, 0], [u1, v1], [u0, v1]];
      for (const j of [0, 1, 2, 0, 2, 3]) { pos.push(...P[j]); uv.push(...UV[j]); col.push(...shade(P[j][1])); }
      lines.push(ax * S, H, -ay * S, bx * S, H, -by * S, ax * S, 0, -ay * S, ax * S, H, -ay * S);
      // Algumas janelas acesas (posição estável: depende do prédio e da parede). Detalhe de desenho, não dado.
      for (let f = 1; f < Math.floor(hm / FLOOR); f++) for (let w = 0; w < Math.floor(len / BAY); w++) {
        if (((k * 73 + i * 31 + f * 17 + w * 7) % 23) !== 0) continue;
        const t = (w + 0.5) * BAY / len, fy = (f + 0.5) * FLOOR * S * RISE;
        lit.push((ax + (bx - ax) * t) * S, fy, -(ay + (by - ay) * t) * S);
      }
      u += len;
    }
    try { roofs.push(flat(r, H + 0.001)); } catch { /* polígono inválido: fica sem teto */ }
  });
  return { pos, uv, col, lines, lit, roofs };
}

/** Bairro → um grupo (chão, ruas, caminhos, árvores, prédios, postes). Centro do bairro = origem do grupo. */
export function buildArea(area: Area, spark?: THREE.Texture, facade?: THREE.Texture): THREE.Group {
  const group = new THREE.Group();
  const put = (geoms: THREE.BufferGeometry[], mat: THREE.Material) => {
    const g = merge(geoms);
    if (g) group.add(new THREE.Mesh(g, mat));
    return g;
  };
  const basic = (c: number) => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide });
  const thin = (g: THREE.BufferGeometry, color: number, opacity: number) => g.getAttribute('position').count && group.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity })));
  const sand = area.sand ?? [], lots = area.lots ?? [], pitches = area.pitches ?? [], paths = area.paths ?? [], trees = area.trees ?? [];

  // Chão: areia, parques, estacionamentos e quadras, cada um num tom; contornos finos separam um do outro.
  put(sand.map(r => flat(r, 0.003)), basic(tone(0x3b362b, 0xe8e0cd)));
  put(area.parks.map(r => flat(r, 0.004)), basic(tone(0x1d2b1f, 0xd6dccb)));
  put(lots.map(r => flat(r, 0.005)), basic(tone(0x242424, 0xdddcd7)));
  put(pitches.map(r => flat(r, 0.006)), basic(tone(0x1f1f1f, 0xd1d7c8)));
  thin(outline([...area.parks, ...lots], 0.008), tone(0x6a6a6a, 0xa3a99b), 0.5);
  thin(outline(pitches, 0.009), tone(0x9a9a9a, 0x7f8b78), 0.7);
  const waters: THREE.BufferGeometry[] = [...area.water.map(r => flat(r, 0.006)), ...area.rivers.map(r => strip(r.pts, r.w, 0.006))];
  put(waters, basic(tone(0x0c1a26, 0xb9c6d0)));

  // Ruas: asfalto + duas bordas finas (calçada), como as faixas da cidade de exemplo.
  put(area.roads.filter(r => r.w < 8).map(r => strip(r.pts, r.w, 0.012)), basic(tone(0x3e3e3e, 0xf7f6f3)));
  put(area.roads.filter(r => r.w >= 8).map(r => strip(r.pts, r.w, 0.014)), basic(tone(0x4c4c4c, 0xffffff)));
  put(area.roads.filter(r => r.w >= 5).flatMap(r => [edge(r.pts, 0.5, r.w / 2 + 1.2, 0.016), edge(r.pts, 0.5, -r.w / 2 - 1.2, 0.016)]), basic(tone(0x5e5e5e, 0xc4c3be)));
  put(paths.flatMap(p => dashed(p, 1.1, 0.013)), basic(tone(0x4a4a4a, 0xcbcac4)));

  // Árvores do mapa: copa baixa e escura, como as da praça do exemplo.
  if (trees.length) {
    const crowns: THREE.BufferGeometry[] = [];
    for (const [x, y] of trees.slice(0, 1200)) {
      const k = 0.85 + ((Math.abs(x * 7 + y * 13) % 10) / 30);
      crowns.push(new THREE.IcosahedronGeometry(2.6 * S * k).scale(1, 1.15, 1).translate(x * S, 5.2 * S, -y * S).toNonIndexed(),
        new THREE.CylinderGeometry(0.15 * S, 0.25 * S, 4 * S, 4).translate(x * S, 2 * S, -y * S).toNonIndexed());
    }
    const g = merge(crowns);
    if (g) { g.computeVertexNormals(); group.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: tone(0x2c2c2c, 0xd2d1cc) }))); }
  }

  const b = buildings(area.buildings);
  if (b.pos.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
    group.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: facade ?? null, vertexColors: true, side: THREE.DoubleSide })));
    put(b.roofs, new THREE.MeshLambertMaterial({ color: tone(ROOF, 0xcfcec9), side: THREE.DoubleSide }));
    const l = new THREE.BufferGeometry();
    l.setAttribute('position', new THREE.Float32BufferAttribute(b.lines, 3));
    thin(l, tone(0xbdbdbd, 0x5f5e5a), 0.3);
  }

  if (spark) {
    // Postes: um ponto de luz a cada ~28 m de rua.
    const lamps: number[] = [];
    for (const r of area.roads) {
      let left = 0;
      for (let i = 0; i < r.pts.length - 1 && lamps.length < 4500; i++) {
        const [ax, ay] = r.pts[i], [bx, by] = r.pts[i + 1];
        const len = Math.hypot(bx - ax, by - ay);
        for (let d = left; d < len; d += 28) {
          const t = d / len;
          lamps.push((ax + (bx - ax) * t) * S, 0.06, -(ay + (by - ay) * t) * S);
        }
        left = (left - len) % 28; if (left < 0) left += 28;
      }
    }
    const dots = (xyz: number[], size: number, color: number, opacity: number) => {
      if (!xyz.length) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
      const pts = new THREE.Points(g, new THREE.PointsMaterial({ map: spark, size, color, transparent: true, opacity, depthWrite: false }));
      pts.frustumCulled = false;
      group.add(pts);
    };
    dots(lamps, 0.1, tone(0xffe9cf, 0xe0a94a), 0.9);
    dots(b.lit, 0.07, tone(0xffd7a0, 0xe0a94a), 0.85);
  }
  return group;
}

export function disposeGroup(g: THREE.Group) {
  g.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); });
  g.removeFromParent();
}
