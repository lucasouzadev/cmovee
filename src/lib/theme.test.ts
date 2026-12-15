import { describe as suite, it, expect } from 'vitest';
import { resolve } from './theme';
import { lightOf, pal, tone } from './palette';

suite('tema', () => {
  it('auto segue o sistema; claro e escuro ignoram o sistema', () => {
    expect(resolve('auto', true)).toBe(true);
    expect(resolve('auto', false)).toBe(false);
    expect(resolve('light', false)).toBe(true);
    expect(resolve('dark', true)).toBe(false);
  });
  it('a paleta inverte: preto vira papel, branco vira grafite', () => {
    const papel = lightOf(0x000000), grafite = lightOf(0xffffff);
    expect(papel >> 16).toBeGreaterThan(0xee);
    expect(grafite >> 16).toBeLessThan(0x32);
  });
  it('preserva a ordem: o que era mais claro continua mais contrastado com o fundo', () => {
    expect(lightOf(0x202020) & 255).toBeGreaterThan(lightOf(0x808080) & 255);
  });
  it('tone só troca a cor no tema claro', () => {
    pal.light = false; expect(tone(0x123456)).toBe(0x123456);
    pal.light = true; expect(tone(0x123456)).not.toBe(0x123456);
    pal.light = false;
  });
});

import { readFileSync } from 'node:fs';
// Cores dos rótulos do mapa e do aviso de atenção: variáveis por tema em app.css, legíveis sobre o fundo de cada tema.
suite('cores do mapa por tema (lote 6, M4)', () => {
  const css = readFileSync(new URL('../app.css', import.meta.url), 'utf8');
  const vars = (sel: string) => { const m = new RegExp(sel.replace(/[[\]'()]/g, '\\$&') + '\\{([^}]*)\\}').exec(css); return Object.fromEntries([...(m?.[1] ?? '').matchAll(/--([\w-]+):([^;]+)/g)].map(x => [x[1], x[2].trim()])); };
  const dark = vars(':root'), light = { ...dark, ...vars(":root[data-theme='light']") };
  const lum = (hex: string) => { const n = parseInt(hex.slice(1, 7), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const [nome, t] of [['escuro', dark], ['claro', light]] as const) {
    it(`${nome}: água e verde dos rótulos com contraste de texto (≥ 4,5) sobre o fundo`, () => {
      expect(t['map-water'], 'sem --map-water').toMatch(/^#[0-9a-f]{6}$/i);
      expect(ratio(t['map-water'], t.bg)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(t['map-green'], t.bg)).toBeGreaterThanOrEqual(4.5);
    });
    it(`${nome}: borda do aviso de atenção visível (≥ 3) sobre o fundo`, () => {
      expect(ratio(t.warn, t.bg)).toBeGreaterThanOrEqual(3);
    });
  }
});
