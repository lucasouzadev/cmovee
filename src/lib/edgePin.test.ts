import { describe, expect, it } from 'vitest';
import { edgeDir, rayToBox, screenDir, type Box } from './edgePin';

const near = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);
const box: Box = { l: 7, r: 383, t: 7, b: 700 };

describe('screenDir: rumo do lugar → direção na tela (o mapa gira com o seu rumo)', () => {
  it('norte fica para cima quando você olha para o norte', () => {
    const d = screenDir(0, 100, 0); near(d.ux, 0); near(d.uy, -1);
  });
  it('leste fica à direita, sul embaixo, oeste à esquerda', () => {
    const e = screenDir(100, 0, 0), s = screenDir(0, -100, 0), w = screenDir(-100, 0, 0);
    near(e.ux, 1); near(e.uy, 0); near(s.ux, 0); near(s.uy, 1); near(w.ux, -1);
  });
  it('olhando para o leste (90°), o leste fica para cima e o norte à esquerda', () => {
    const e = screenDir(100, 0, 90), n = screenDir(0, 100, 90);
    near(e.ux, 0); near(e.uy, -1); near(n.ux, -1); near(n.uy, 0);
  });
});

describe('edgeDir: a projeção só vale à frente da câmera', () => {
  const bearing = { ux: 0, uy: 1 };   // lugar atrás de você
  it('usa a projeção quando o ponto está à frente e concorda com o rumo', () => {
    expect(edgeDir({ ux: 0.1, uy: 0.99, front: true }, bearing)).toEqual({ ux: 0.1, uy: 0.99 });
  });
  it('cai no rumo quando o ponto está atrás da câmera (a projeção sai espelhada, para cima)', () => {
    expect(edgeDir({ ux: 0, uy: -1, front: false }, bearing)).toEqual(bearing);
  });
  it('cai no rumo quando a projeção aponta para o lado contrário', () => {
    expect(edgeDir({ ux: 0, uy: -1, front: true }, bearing)).toEqual(bearing);
  });
});

describe('rayToBox: o indicador percorre as quatro bordas', () => {
  const c = { x: 195, y: 420 };
  it('cada rumo de 10 em 10° bate na caixa, e todos os quatro lados aparecem (inclusive embaixo)', () => {
    const sides = new Set<string>();
    for (let a = 0; a < 360; a += 10) {
      const r = (a * Math.PI) / 180, hit = rayToBox(c, Math.sin(r), -Math.cos(r), box);
      sides.add(hit.side);
      expect(hit.x).toBeGreaterThanOrEqual(box.l - 1e-6); expect(hit.x).toBeLessThanOrEqual(box.r + 1e-6);
      expect(hit.y).toBeGreaterThanOrEqual(box.t - 1e-6); expect(hit.y).toBeLessThanOrEqual(box.b + 1e-6);
    }
    expect([...sides].sort()).toEqual(['b', 'l', 'r', 't']);
  });
  it('um lugar exatamente atrás de você (sul) cai no meio da borda de baixo', () => {
    const hit = rayToBox(c, 0, 1, box); expect(hit.side).toBe('b'); near(hit.x, 195); near(hit.y, 700);
  });
});
