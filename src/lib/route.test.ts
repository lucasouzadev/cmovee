import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { latAt, lonAt, parseTile } from './tiles';
import { buildGraph, findRoute } from './route';

// Ruas de verdade (tile da Paulista): o grafo precisa ficar conectado o bastante para rotear de canto a canto.
test('Paulista: rota pelas ruas reais, conectada e rápida', () => {
  const t = { z: 14, x: 6068, y: 9295 }, c = { lat: latAt(14, t.y + 0.5), lon: lonAt(14, t.x + 0.5) };
  const p = parseTile(new Uint8Array(readFileSync(new URL('./tiles-fixtures/paulista-14-6068-9295.mvt', import.meta.url))), t, c, 900);
  const t0 = performance.now();
  const g = buildGraph([...p.roads.map(r => r.pts), ...p.paths]);
  const t1 = performance.now();
  let ok = 0, ratio = 0; const tries = [[-600, -600, 600, 600], [-600, 600, 600, -600], [0, -700, 0, 700], [-700, 0, 700, 0], [-300, -200, 400, 350]];
  for (const [ax, ay, bx, by] of tries) { const r = findRoute(g, { x: ax, y: ay }, { x: bx, y: by }); if (r && !r.partial) { ok++; ratio = Math.max(ratio, r.length / Math.hypot(bx - ax, by - ay)); } }
  const t2 = performance.now();
  console.log(`nós ${g.x.length}, segmentos ${g.segs.length}, grafo ${(t1 - t0).toFixed(0)} ms, ${tries.length} rotas ${(t2 - t1).toFixed(0)} ms, ${ok} completas, desvio máx ×${ratio.toFixed(2)}`);
  expect(ok).toBe(tries.length);
  expect(ratio).toBeLessThan(1.8);
  expect(t1 - t0 + (t2 - t1)).toBeLessThan(1500);
});
