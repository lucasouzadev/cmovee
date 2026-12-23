import { describe, expect, test } from 'vitest';
import { isPanel } from './panel';

const screen = (mouse: boolean) => (q: string) => ({ matches: mouse && q === '(hover: hover) and (pointer: fine)' });

describe('modo painel (computador só acompanha)', () => {
  test('aparelho com mouse é painel', () => expect(isPanel(screen(true))).toBe(true));
  test('celular e tablet (toque) não são', () => expect(isPanel(screen(false))).toBe(false));
  test('sem matchMedia (servidor, teste) não bloqueia nada', () => expect(isPanel(undefined)).toBe(false));
});
