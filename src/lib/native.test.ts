import { describe, expect, test } from 'vitest';
import { blockNative } from './native';

const field = { closest: (s: string) => (s.includes('input') ? {} : null) }, mapa = { closest: () => null };
function fire(type: string, target: unknown, extra: object = {}) {
  const handlers = new Map<string, (e: unknown) => void>();
  blockNative({ addEventListener: (t: string, h: (e: unknown) => void) => handlers.set(t, h) } as unknown as Document);
  let stopped = false;
  handlers.get(type)?.({ target, preventDefault: () => { stopped = true; }, ...extra });
  return stopped;
}

describe('o navegador não interfere no aplicativo', () => {
  test('menu do botão direito / toque longo, seleção, arrastar e zoom da página ficam bloqueados', () => {
    for (const t of ['contextmenu', 'selectstart', 'dragstart', 'gesturestart']) expect(fire(t, mapa)).toBe(true);
    expect(fire('wheel', mapa, { ctrlKey: true })).toBe(true);
  });
  test('rolagem comum continua livre', () => expect(fire('wheel', mapa, { ctrlKey: false })).toBe(false));
  test('campos de texto continuam com colar, copiar e selecionar', () => {
    for (const t of ['contextmenu', 'selectstart']) expect(fire(t, field)).toBe(false);
  });
});
