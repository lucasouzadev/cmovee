import { describe, expect, test } from 'vitest';
import { infiniteAnim, motionTracker } from './dirty';

// A2: o laço do vidro não pode girar para sempre por causa de uma animação infinita (ponto do GPS piscando)
// nem por um elemento que saiu da página no meio da transição (o "fim" nunca chega).
describe('A2: laço do vidro', () => {
  const el = (connected = true) => ({ isConnected: connected }) as unknown as Element;

  test('animação infinita não entra no laço', () => {
    const soiled: Element[] = [], m = motionTracker(e => soiled.push(e));
    m.start(el(), true);
    expect(m.size()).toBe(0);
    expect(m.tick()).toBe(false);   // nada se move: o laço para
    expect(soiled).toEqual([]);
  });
  test('elemento desconectado sai do laço no quadro seguinte', () => {
    const soiled: Element[] = [], m = motionTracker(e => soiled.push(e));
    const a = el(), b = el();
    m.start(a, false); m.start(b, false);
    expect(m.tick()).toBe(true); expect(soiled).toEqual([a, b]);
    (b as any).isConnected = false;
    soiled.length = 0;
    expect(m.tick()).toBe(true); expect(soiled).toEqual([a]);
    m.end(a);
    expect(m.tick()).toBe(false);
  });
  test('início e fim contados por elemento (duas transições no mesmo elemento)', () => {
    const m = motionTracker(() => {}), a = el();
    m.start(a, false); m.start(a, false); m.end(a);
    expect(m.size()).toBe(1);
    m.end(a);
    expect(m.size()).toBe(0);
  });
  test('infiniteAnim: lê a contagem da animação pelo nome, na mesma posição da lista', () => {
    expect(infiniteAnim('ring', 'infinite', 'ring')).toBe(true);
    expect(infiniteAnim('pop, ring', '1, infinite', 'ring')).toBe(true);
    expect(infiniteAnim('pop, ring', '1, infinite', 'pop')).toBe(false);
    expect(infiniteAnim('a, b', 'infinite', 'b')).toBe(true);   // lista curta se repete
    expect(infiniteAnim('a', '3', 'zzz')).toBe(false);
  });
});
