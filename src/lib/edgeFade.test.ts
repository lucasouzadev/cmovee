import { describe, expect, test } from 'vitest';
import { FADE_FROM, visibility } from './edgeFade';

describe('borda redonda do mapa', () => {
  const main = { x: 0, z: 0, r: 20 };
  test('dentro do disco tudo aparece; na borda some; no meio do caminho escurece', () => {
    expect(visibility([main], 0, 0)).toBe(1);
    expect(visibility([main], 20 * FADE_FROM, 0)).toBe(1);
    expect(visibility([main], 20, 0)).toBe(0);
    expect(visibility([main], 25, 0)).toBe(0);
    const mid = visibility([main], 20 * (1 + FADE_FROM) / 2, 0);
    expect(mid).toBeGreaterThan(0.3); expect(mid).toBeLessThan(0.7);
  });
  test('é redonda: mesma distância em qualquer direção dá o mesmo escurecimento', () => {
    const d = 18, a = visibility([main], d, 0);
    for (const [x, z] of [[0, d], [-d, 0], [d * Math.SQRT1_2, d * Math.SQRT1_2]]) expect(visibility([main], x, z)).toBeCloseTo(a, 6);
  });
  test('o breu abre onde há outro disco carregado (ilha): a borda do bairro dentro da ilha aparece', () => {
    const isle = { x: 30, z: 0, r: 20 };
    expect(visibility([main], 20, 0)).toBe(0);
    expect(visibility([main, isle], 20, 0)).toBe(1);
    expect(visibility([main, isle], 60, 0)).toBe(0);   // além de tudo continua escuro
  });
  test('disco com raio 0 é ignorado', () => {
    expect(visibility([{ x: 0, z: 0, r: 0 }], 0, 0)).toBe(0);
  });
});
