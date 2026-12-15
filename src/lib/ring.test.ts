import { describe, expect, test } from 'vitest';
import { dropAt, ISLE_MAX, mapReach, MAP_REACH_M, recenterAt, RING_MAX, RING_MIN, ringRadius, visionAhead } from './ring';
import { advise } from './advisories';

describe('anel de blocos (lote 6, M4)', () => {
  test('alcance da vista cresce com a velocidade: a pé 400 m, carro até 2,5 km', () => {
    expect(visionAhead(0)).toBe(400); expect(visionAhead(null)).toBe(400);
    expect(visionAhead(20)).toBe(900); expect(visionAhead(80)).toBe(2500);
  });
  test('raio do anel: a pé o bairro de sempre, de carro até o máximo medido', () => {
    expect(ringRadius(0)).toBe(RING_MIN);
    expect(ringRadius(1.4)).toBe(RING_MIN);         // caminhada
    expect(ringRadius(80)).toBe(RING_MAX);          // estrada
    const r = [0, 5, 10, 15, 20, 30, 50].map(ringRadius);
    expect(r).toEqual([...r].sort((a, b) => a - b));  // nunca encolhe quando acelera
    expect(r.every(x => x % 50 === 0)).toBe(true);   // degraus de 50 m: velocidade oscilando não refaz o anel
  });
  test('troca o anel antes de chegar na borda; o velho só some fora dele', () => {
    expect(recenterAt(550)).toBeLessThan(550 / 2);
    expect(dropAt(550)).toBeGreaterThan(550);
    expect(recenterAt(1000)).toBeGreaterThan(recenterAt(550));
  });
  test('alcance do mapa derivado do anel e das ilhas, não fixo', () => {
    expect(mapReach(RING_MIN)).toBe(RING_MIN + ISLE_MAX);
    expect(MAP_REACH_M).toBe(RING_MAX + ISLE_MAX);
  });
  test('aviso "longe" usa o alcance que o mapa tem agora', () => {
    const base = { now: 0, gps: 'on' as const, acc: 5, lastFixAt: 0, online: true, rain: null, following: true };
    expect(advise({ ...base, goalDistance: 4800, reach: mapReach(RING_MIN) }).map(a => a.id)).toEqual(['far']);
    expect(advise({ ...base, goalDistance: 4800, reach: mapReach(RING_MAX) }).map(a => a.id)).toEqual([]);
  });
});
