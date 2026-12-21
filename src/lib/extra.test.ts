import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, test } from 'vitest';
import { buildings } from './areaMesh';
import { areaFromTiles, dropCovered, EXTRA_MAX, latAt, lonAt, parseTile, useTileGetter } from './tiles';

// Bloco real da base combinada (Google + Microsoft + OSM, VIDA, ODbL) em Jacarepaguá: 2070 pegadas.
const extra = new Uint8Array(readFileSync(new URL('./tiles-fixtures/extra-14-6218-9266.mvt', import.meta.url)));
const t = { z: 14, x: 6218, y: 9266 };
const mid = { lat: latAt(14, 9266.5), lon: lonAt(14, 6218.5) };
afterEach(() => useTileGetter(null));

const sq = (x: number, y: number, s = 10): [number, number][] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];

describe('prédios extras (segunda fonte)', () => {
  test('lê as pegadas do bloco extra, dentro do raio, com altura válida (a fonte não tem altura)', () => {
    const p = parseTile(extra, t, mid, 900, 'extra');
    expect(p.buildings.length).toBeGreaterThan(300);
    for (const b of p.buildings) { expect(b.h).toBeGreaterThanOrEqual(3); expect(b.h).toBeLessThanOrEqual(150); expect(b.ring.length).toBeGreaterThanOrEqual(3); }
    // só prédios: o bloco extra não tem ruas, água etc.
    expect(p.roads.length + p.water.length + p.parks.length + p.names.length).toBe(0);
  });
  test('descarta o que não é confiável: confiança baixa e pegadas que já vêm do OSM', () => {
    const all = parseTile(extra, t, mid, 5000, 'extra').buildings.length;
    expect(all).toBeLessThan(2070);                    // alguma coisa foi cortada (OSM, confiança baixa, minúsculas)
    expect(all).toBeGreaterThan(500);
  });
  test('dropCovered: tira a pegada extra que cai em cima de prédio do OSM, mantém as outras', () => {
    const osm = [{ ring: sq(0, 0, 20), h: 8 }];
    const ex = [
      { ring: sq(5, 5, 6), h: 6 },       // dentro do prédio do OSM
      { ring: sq(-3, -3, 30), h: 6 },    // maior, cobre o prédio do OSM
      { ring: sq(100, 100), h: 6 },      // longe: fica
      { ring: sq(21, 0), h: 6 },         // vizinho encostado, sem sobrepor: fica
    ];
    const out = dropCovered(ex, osm);
    expect(out.map(b => b.ring[0].join(','))).toEqual(['100,100', '21,0']);
  });
  test('areaFromTiles com extra: soma os prédios que o OSM não tem e cita a fonte no crédito', async () => {
    const osm = new Uint8Array(readFileSync(new URL('./tiles-fixtures/barra-14-6219-9266.mvt', import.meta.url)));   // o OSM tem o bloco (ruas, água) mas quase nenhum prédio ali
    useTileGetter(async () => osm, async () => extra);
    const a = await areaFromTiles(mid, undefined, 700);
    expect(a).not.toBeNull();
    expect(a!.buildings.length).toBeGreaterThan(300);
    expect(a!.buildings.length).toBeLessThanOrEqual(EXTRA_MAX + 50);   // o OSM do bloco de teste tem poucos; o resto é o teto do extra
    expect(a!.credit).toMatch(/Google/);
  });
  test('falha ou ausência do arquivo extra não derruba o mapa: segue só com o OSM', async () => {
    const osm = new Uint8Array(readFileSync(new URL('./tiles-fixtures/barra-14-6219-9266.mvt', import.meta.url)));
    const c = { lat: latAt(14, 9266.5), lon: lonAt(14, 6219.5) };
    useTileGetter(async () => osm, async () => { throw new Error('rede'); });
    const a = await areaFromTiles(c, undefined, 700);
    expect(a).not.toBeNull();
    expect(a!.credit).toBe('OpenMapTiles');
  });
});

describe('prédio extra é desenhado mais barato', () => {
  const ring = [[0, 0], [20, 0], [20, 20], [0, 20]] as [number, number][];
  test('sem contorno em linha e sem janelas acesas; a parede e o teto continuam', () => {
    const cheio = buildings([{ ring, h: 40 }]), lite = buildings([{ ring, h: 40, lite: true }]);
    expect(cheio.lines.length).toBeGreaterThan(0); expect(cheio.lit.length).toBeGreaterThan(0);
    expect(lite.lines.length).toBe(0); expect(lite.lit.length).toBe(0);
    expect(lite.pos.length).toBe(cheio.pos.length); expect(lite.roofs.length).toBe(1);
  });
  test('o parser marca as pegadas da segunda fonte como lite; o OSM não', () => {
    expect(parseTile(extra, t, mid, 900, 'extra').buildings.every(b => b.lite === true)).toBe(true);
  });
});
