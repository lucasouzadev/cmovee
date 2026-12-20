import { describe, expect, test } from 'vitest';
import { rimAt, rimLength, rimParam, rimPath, type RimGeom } from './rim';

// Cartão 300×600, traço a 7 px da borda, canto de 44 px → raio do traço 37.
const g: RimGeom = { w: 300, h: 600, inset: 7, radius: 44 };
const R = 37;

describe('rim — traço que acompanha o contorno arredondado do cartão', () => {
  test('perímetro = retas + quatro cantos', () => {
    expect(rimLength(g)).toBeCloseTo(2 * (286 - 2 * R) + 2 * (586 - 2 * R) + 2 * Math.PI * R, 4);
  });
  test('o início é o começo da reta de cima, e o meio da reta de cima fica a `inset` do topo', () => {
    expect(rimAt(g, 0)).toEqual({ x: 7 + R, y: 7 });
    const a = 286 - 2 * R;
    const m = rimAt(g, a / 2);
    expect(m.y).toBeCloseTo(7, 6); expect(m.x).toBeCloseTo(150, 6);
  });
  test('todo ponto do contorno está sobre ele: nas retas a `inset`, nos cantos a R do centro do canto', () => {
    const L = rimLength(g);
    for (let s = 0; s < L; s += 7.3) {
      const p = rimAt(g, s);
      const onStraight = Math.abs(p.x - 7) < 1e-6 || Math.abs(p.x - 293) < 1e-6 || Math.abs(p.y - 7) < 1e-6 || Math.abs(p.y - 593) < 1e-6;
      if (onStraight) continue;
      const cx = p.x < 150 ? 7 + R : 293 - R, cy = p.y < 300 ? 7 + R : 593 - R;
      expect(Math.hypot(p.x - cx, p.y - cy)).toBeCloseTo(R, 4);
    }
  });
  test('rimParam devolve o s do ponto mais perto, inclusive na quina (fora do canto arredondado)', () => {
    for (let s = 3; s < rimLength(g); s += 11) {
      const p = rimAt(g, s);
      expect(rimParam(g, p)).toBeCloseTo(s, 3);
    }
    // quina do retângulo, onde uma semirreta para o canto superior direito bate: cai no meio do arco do canto
    const s = rimParam(g, { x: 293, y: 7 });
    const p = rimAt(g, s);
    expect(Math.hypot(p.x - (293 - R), p.y - (7 + R))).toBeCloseTo(R, 4);
    expect(p.x).toBeGreaterThan(293 - R); expect(p.y).toBeLessThan(7 + R);
  });
  test('o traço passa pelo canto: pontos antes e depois do canto, todos sobre o contorno e sem saltos', () => {
    const d = rimPath(g, rimParam(g, { x: 293, y: 7 }), 40);
    const pts = [...d.matchAll(/(-?\d+\.?\d*) (-?\d+\.?\d*)/g)].map(m => ({ x: +m[1], y: +m[2] }));
    expect(pts.length).toBeGreaterThan(10);
    for (let i = 1; i < pts.length; i++) expect(Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)).toBeLessThan(6);
    expect(pts[0].y).toBeCloseTo(7, 0);                       // começa na reta de cima
    expect(pts[pts.length - 1].x).toBeCloseTo(293, 0);        // termina na reta da direita
  });
  test('dá a volta: um traço perto do fim do perímetro continua no começo', () => {
    const L = rimLength(g);
    const d = rimPath(g, L - 2, 30);
    expect(d.startsWith('M')).toBe(true);
    expect(d.split('L').length).toBeGreaterThan(10);
  });
});

import { placeAlong } from './rim';
describe('placeAlong — chips pelo contorno, sem cair em controles nem uns nos outros', () => {
  const g2: RimGeom = { w: 300, h: 600, inset: 38, radius: 82 };
  const clash = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.abs(a.x - b.x) < 70 && Math.abs(a.y - b.y) < 60;
  test('sem obstáculo, cada um fica onde pediu', () => {
    const s = rimParam(g2, { x: 262, y: 300 });
    const out = placeAlong(g2, [{ id: 'a', s }], () => true, clash);
    expect(out.get('a')!.s).toBeCloseTo(s, 6);
  });
  test('dois no mesmo lugar: o segundo escorrega pelo contorno até não bater no primeiro', () => {
    const s = rimParam(g2, { x: 262, y: 300 });
    const out = placeAlong(g2, [{ id: 'a', s }, { id: 'b', s }], () => true, clash);
    const a = out.get('a')!, b = out.get('b')!;
    expect(clash(a, b)).toBe(false);
    expect(Math.abs(a.s - b.s)).toBeLessThan(80);
  });
  test('zona proibida (botão no canto): o chip pedido ali vai para o ponto livre mais perto, que pode estar depois do canto', () => {
    const want = rimParam(g2, { x: 38, y: 38 });
    const ok = (p: { x: number; y: number }) => !(p.x < 110 && p.y < 110);
    const p = placeAlong(g2, [{ id: 'a', s: want }], ok, clash).get('a')!;
    expect(ok(p)).toBe(true);
    expect(Math.hypot(p.x - 38, p.y - 38)).toBeLessThan(160);
  });
  test('o chip percorre o canto curvo: pedidos na diagonal ficam no arco, não na reta', () => {
    const want = rimParam(g2, { x: 262, y: 562 });
    const p = placeAlong(g2, [{ id: 'a', s: want }], () => true, clash).get('a')!;
    expect(p.x).toBeLessThan(262 - 1); expect(p.y).toBeLessThan(562 - 1);
    expect(Math.hypot(p.x - (262 - 44), p.y - (562 - 44))).toBeCloseTo(44, 3);
  });
});
