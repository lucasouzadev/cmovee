// Medição do mapa por blocos no RJ (lote 6, M4): quanto custa carregar um anel de cada tamanho.
// Só roda com MEDIR=1 (usa a rede: mapa.ponto.club). Uso: MEDIR=1 npx vitest run scripts/medir-mapa.test.ts
import { PMTiles } from 'pmtiles';
import { describe, expect, test } from 'vitest';
import { merge, parseTile, tilesAround } from '../src/lib/tiles';

const URL = 'https://mapa.ponto.club/sudeste.pmtiles';
const LUGARES = { Copacabana: { lat: -22.9711, lon: -43.1822 }, Tijuca: { lat: -22.9249, lon: -43.2326 }, Barra: { lat: -23.0004, lon: -43.3659 } };
const RAIOS = [550, 1000, 1500, 2500];

describe.runIf(process.env.MEDIR)('medir mapa no RJ', () => {
  test('carga de blocos por raio', async () => {
    const pm = new PMTiles(URL), cache = new Map<string, Uint8Array | null>();
    const get = async (t: { z: number; x: number; y: number }) => {
      const k = `${t.z}/${t.x}/${t.y}`;
      if (!cache.has(k)) { const r = await pm.getZxy(t.z, t.x, t.y); cache.set(k, r ? new Uint8Array(r.data) : null); }
      return cache.get(k)!;
    };
    const rows: string[] = ['| Lugar | Raio (m) | Blocos | KB | Rede fria (ms) | Montar (ms) | Prédios | Ruas | Peças total |', '|---|---|---|---|---|---|---|---|---|'];
    for (const [nome, c] of Object.entries(LUGARES)) for (const r of RAIOS) {
      const want = tilesAround(c, r);
      const t0 = performance.now();
      const fresh = want.filter(t => !cache.has(`${t.z}/${t.x}/${t.y}`)).length;
      const data = await Promise.all(want.map(get));
      const t1 = performance.now();
      const parts = data.map((d, i) => (d ? parseTile(d, want[i], c, r) : null)).filter(p => !!p);
      const area = merge(parts, c, Date.now(), r);
      const t2 = performance.now();
      const kb = data.reduce((a, d) => a + (d?.length ?? 0), 0) / 1024;
      const raw = parts.reduce((a, p) => a + p.buildings.length + p.roads.length + p.paths.length + p.parks.length + p.water.length, 0);
      rows.push(`| ${nome} | ${r} | ${want.length} | ${kb.toFixed(0)} | ${fresh ? (t1 - t0).toFixed(0) : '(cache)'} | ${(t2 - t1).toFixed(0)} | ${area.buildings.length} | ${area.roads.length} | ${raw} |`);
    }
    process.stdout.write('\n' + rows.join('\n') + '\n');
    expect(rows.length).toBeGreaterThan(2);
  }, 120_000);
});
