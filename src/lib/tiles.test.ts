import { readFileSync } from 'node:fs';
import { describe, expect, test, afterEach } from 'vitest';
import { areaFromTiles, isPlaceClass, visionAhead, latAt, lonAt, merge, parseTile, tileOf, tilesAround, useTileGetter } from './tiles';

const load = (n: string) => new Uint8Array(readFileSync(new URL(`./tiles-fixtures/${n}`, import.meta.url)));
const paulista = { z: 14, x: 6068, y: 9295 }, barra = { z: 14, x: 6219, y: 9266 };
const mid = (t: { z: number; x: number; y: number }) => ({ lat: latAt(t.z, t.y + 0.5), lon: lonAt(t.z, t.x + 0.5) });
afterEach(() => useTileGetter(null));

describe('blocos de mapa', () => {
  test('ponto → bloco e de volta', () => {
    const c = mid(paulista);
    expect(tileOf(c.lat, c.lon)).toEqual(paulista);
    expect(tilesAround(c, 100)).toEqual([paulista]);
    expect(tilesAround({ lat: latAt(14, 9295), lon: lonAt(14, 6068) }, 200).length).toBe(4);   // canto: 4 blocos
  });
  test('Paulista: prédios, ruas, caminhos, dentro do raio e com alturas válidas', () => {
    const p = parseTile(load('paulista-14-6068-9295.mvt'), paulista, mid(paulista), 550);
    expect(p.buildings.length).toBeGreaterThan(200);
    expect(p.roads.length).toBeGreaterThan(50);
    expect(p.paths.length).toBeGreaterThan(0);
    for (const b of p.buildings) { expect(b.h).toBeGreaterThanOrEqual(3); expect(b.h).toBeLessThanOrEqual(150); expect(b.ring.length).toBeGreaterThanOrEqual(3); }
    const far = Math.max(...p.roads.flatMap(r => r.pts.map(q => Math.hypot(q[0], q[1]))));
    expect(far).toBeLessThan(2500);   // linhas só são mantidas se tocam o raio; nada na casa dos km
  });
  test('Barra: lê sem erro e acha água ou verde', () => {
    const p = parseTile(load('barra-14-6219-9266.mvt'), barra, mid(barra), 1200);
    expect(p.water.length + p.parks.length + p.rivers.length).toBeGreaterThan(0);
  });
  test('nomes: bairro, água e avenida em metros, sem repetir', () => {
    const c = mid(barra), p = parseTile(load('barra-14-6219-9266.mvt'), barra, c, 3000);
    const m = merge([p, p], c, 0, 3000).names ?? [];
    expect(m.some(n => n.k === 'bairro' && n.t === 'Rio das Pedras')).toBe(true);
    expect(m.some(n => n.k === 'agua' && /Lagoa/.test(n.t))).toBe(true);
    const once = m.filter(n => n.k !== 'rua' && n.k !== 'via');   // ruas repetem o nome ao longo do trecho
    expect(new Set(once.map(n => `${n.k}:${n.t}`)).size).toBe(once.length);
    for (const n of m) expect(Math.hypot(n.x, n.y)).toBeLessThanOrEqual(3000);
    const sp = merge([parseTile(load('paulista-14-6068-9295.mvt'), paulista, mid(paulista), 900)], mid(paulista), 0, 900).names ?? [];
    expect(sp.some(n => n.k === 'via')).toBe(true);
  });
  test('nomes: a rua repete o nome ao longo do trecho, sem amontoar', () => {
    const c = mid(paulista), p = parseTile(load('paulista-14-6068-9295.mvt'), paulista, c, 900);
    const m = (merge([p], c, 0, 900).names ?? []).filter(n => n.k === 'rua' || n.k === 'via');
    const by = new Map<string, typeof m>();
    for (const n of m) by.set(`${n.k}:${n.t}`, [...(by.get(`${n.k}:${n.t}`) ?? []), n]);
    const repeated = [...by.values()].filter(l => l.length > 1);
    expect(repeated.length).toBeGreaterThan(0);                       // a mesma rua aparece em mais de um ponto
    for (const l of repeated) for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++)
      expect(Math.hypot(l[i].x - l[j].x, l[i].y - l[j].y)).toBeGreaterThanOrEqual(100);   // mas nunca colado
  });
  test('nomes: ruas pequenas e estabelecimentos aparecem, sem afogar bairros e avenidas', () => {
    const c = mid(paulista), p = parseTile(load('paulista-14-6068-9295.mvt'), paulista, c, 900);
    const m = merge([p], c, 0, 900).names ?? [];
    const ruas = m.filter(n => n.k === 'rua'), lugares = m.filter(n => n.k === 'lugar');
    expect(ruas.length).toBeGreaterThan(10);              // minor/tertiary/service, não só as avenidas
    expect(lugares.length).toBeGreaterThan(10);           // academia, farmácia, restaurante…
    expect(ruas.length).toBeLessThanOrEqual(140); expect(lugares.length).toBeLessThanOrEqual(120);
    expect(m.some(n => n.k === 'via')).toBe(true);        // avenidas continuam
    expect(m.some(n => n.k === 'bairro')).toBe(true);     // e bairros não foram expulsos pelo volume
    for (const n of lugares) expect(Math.hypot(n.x, n.y)).toBeLessThanOrEqual(900);
    const once = m.filter(n => n.k !== 'rua' && n.k !== 'via');
    expect(new Set(once.map(n => `${n.k}:${n.t}`)).size).toBe(once.length);
  });
  test('nomes de lugar: só o que ajuda a se orientar (sem ponto de ônibus nem bicicletário)', () => {
    const c = mid(paulista), p = parseTile(load('paulista-14-6068-9295.mvt'), paulista, c, 900);
    expect(p.names.filter(n => n.k === 'lugar').length).toBeGreaterThan(0);
    expect(isPlaceClass('bus')).toBe(false); expect(isPlaceClass('bicycle_parking')).toBe(false);
    expect(isPlaceClass('hospital')).toBe(true); expect(isPlaceClass('restaurant')).toBe(true);
  });
  test('zonas de uso do solo viram chão com tom (residencial, comercial, escola…)', () => {
    const sp = parseTile(load('paulista-14-6068-9295.mvt'), paulista, mid(paulista), 900);
    expect(sp.zones.length).toBeGreaterThan(5);
    expect(merge([sp], mid(paulista), 0, 900).zones?.length).toBeLessThanOrEqual(300);
    const br = parseTile(load('barra-14-6219-9266.mvt'), barra, mid(barra), 3000);
    expect(br.zones.length).toBeGreaterThan(0);
  });
  test('visão cresce com a velocidade: a pé 400 m, carro até 2,5 km', () => {
    expect(visionAhead(null)).toBe(400); expect(visionAhead(1.4)).toBe(400); expect(visionAhead(8)).toBe(360 < 400 ? 400 : 360);
    expect(visionAhead(14)).toBe(630); expect(visionAhead(100)).toBe(2500);
  });
  test('juntar: tira repetidos e respeita o limite', () => {
    const c = mid(paulista), p = parseTile(load('paulista-14-6068-9295.mvt'), paulista, c, 550);
    const a = merge([p, p], c, 0), b = merge([p], c, 0);
    expect(a.buildings.length).toBe(b.buildings.length);
    expect(a.buildings.length).toBeLessThanOrEqual(3000);
    const d = a.buildings.map(x => Math.hypot(...x.ring[0]));
    expect([...d].sort((x, y) => x - y)).toEqual(d);   // mais perto primeiro
  });
  test('areaFromTiles: monta o bairro; sem bloco devolve null', async () => {
    const c = mid(paulista);
    useTileGetter(async t => (t.x === paulista.x && t.y === paulista.y ? load('paulista-14-6068-9295.mvt') : null));
    const a = await areaFromTiles(c, undefined, 300);
    expect(a?.buildings.length).toBeGreaterThan(0);
    expect(a?.info).toContain('mapa.ponto.club');
    useTileGetter(async () => null);
    expect(await areaFromTiles({ lat: -23.3, lon: -46.1 })).toBeNull();
  });
});
