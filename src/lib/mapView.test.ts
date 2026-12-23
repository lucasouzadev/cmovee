import { describe, expect, it, test } from 'vitest';
import { FAR_K, PIN_COVER_M, nameId, pinMode, viewMoved, viewReach } from './mapView';

describe('pinos e vista do mapa (lote 6, M4)', () => {
  const at = { distance: 300, arrivedHere: false, d: 100, reach: viewReach(20), onScreen: true };
  test('gota no chão quando está na tela e dentro do que a câmera mostra', () => expect(pinMode(at)).toBe('drop'));
  test('borda quando sai da tela ou passa de FAR_K × o alcance da vista', () => {
    expect(pinMode({ ...at, onScreen: false })).toBe('edge');
    expect(pinMode({ ...at, d: at.reach * FAR_K + 1 })).toBe('edge');
    expect(pinMode({ ...at, d: at.reach * FAR_K })).toBe('drop');
  });
  test('escondido onde você já chegou (anel pulsando) ou quando cobriria a sua seta', () => {
    expect(pinMode({ ...at, arrivedHere: true })).toBe('hidden');
    expect(pinMode({ ...at, distance: PIN_COVER_M })).toBe('hidden');
    expect(pinMode({ ...at, distance: PIN_COVER_M + 1 })).toBe('drop');
  });
  test('alcance da vista acompanha a distância da câmera', () => expect(viewReach(40)).toBe(2 * viewReach(20)));
  test('nomes só recalculam quando a vista andou ≈1 m, girou 0,5° ou a câmera/tela mudou', () => {
    const v = { x: 0, y: 0, turn: 10, pitch: 50, dist: 20, w: 390, h: 844 };
    expect(viewMoved(null, v)).toBe(true);
    expect(viewMoved(v, { ...v, x: 0.6, y: 0.6 })).toBe(false);
    expect(viewMoved(v, { ...v, x: 1 })).toBe(true);
    expect(viewMoved(v, { ...v, turn: 10.4 })).toBe(false);
    expect(viewMoved(v, { ...v, turn: 10.5 })).toBe(true);
    expect(viewMoved({ ...v, turn: 359.8 }, { ...v, turn: 0.1 })).toBe(false);   // cruzar o norte não é giro grande
    expect(viewMoved(v, { ...v, pitch: 51 })).toBe(true);
    expect(viewMoved(v, { ...v, w: 391 })).toBe(true);
  });
});

describe('nameId', () => {
  it('a mesma rua em dois pontos tem chaves diferentes (chave repetida travava todos os nomes na tela)', () => {
    const a = { k: 'rua', t: 'Rua A', x: 0, y: 0 }, b = { ...a, x: 150 };
    expect(nameId(a)).not.toBe(nameId(b));
    expect(nameId(a)).toBe(nameId({ ...a }));
  });
});
