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
  const vars = (sel: string): Record<string, string> => { const m = new RegExp(sel.replace(/[[\]'()]/g, '\\$&') + '\\{([^}]*)\\}').exec(css); return Object.fromEntries([...(m?.[1] ?? '').matchAll(/--([\w-]+):([^;]+)/g)].map(x => [x[1], x[2].trim()])); };
  // --bg vem de theme.ts (BASE), posto no <head> pelo build
  const dark: Record<string, string> = { ...vars(':root'), bg: BASE.dark }, light: Record<string, string> = { ...dark, ...vars(":root[data-theme='light']"), bg: BASE.light };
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

import { runInNewContext } from 'node:vm';
import { applyTheme, BASE, bootScript, chromeColor, THEME_KEY, themeHead } from './theme';

// M5: chave, cores base e regra de resolução vêm de theme.ts; index.html, app.css e chrome.ts não repetem.
suite('tema em uma fonte (lote 6, M5)', () => {
  /** Página falsa, só com o que o tema toca: <html>, a meta theme-color, localStorage e matchMedia. */
  function page(stored: unknown, systemLight: boolean) {
    let meta = { name: 'theme-color', content: '', getAttribute(k: string) { return k === 'content' ? this.content : null; }, setAttribute(_: string, v: string) { this.content = v; }, replaceWith(m: any) { meta = m; } };
    const listeners: (() => void)[] = [];
    const doc = {
      documentElement: { dataset: {} as Record<string, string>, style: { backgroundColor: '' } },
      querySelector: () => meta, createElement: () => ({ name: '', content: '', getAttribute(k: string) { return k === 'content' ? this.content : null; } }), head: { append() {} },
    };
    const env = { document: doc, localStorage: { getItem: (k: string) => (k === THEME_KEY && stored !== undefined ? JSON.stringify(stored) : null) },
      matchMedia: () => ({ matches: systemLight, addEventListener: (_: string, f: () => void) => listeners.push(f), removeEventListener() {} }) };
    return { env, doc, meta: () => meta };
  }
  it('o script do <head> resolve como resolve(): escolha fixa vence o sistema; sem escolha, segue o sistema', () => {
    for (const [stored, sys, want] of [['light', false, 'light'], ['dark', true, 'dark'], [undefined, true, 'light'], ['auto', false, 'dark']] as const) {
      const p = page(stored, sys);
      runInNewContext(bootScript(), p.env);
      expect(p.doc.documentElement.dataset.theme).toBe(want);
      expect(p.doc.documentElement.style.backgroundColor).toBe(BASE[want]);
      expect(p.meta().content).toBe(BASE[want]);
    }
  });
  it('o <head> gerado leva a meta, as cores base (--bg) e o script; as cores saem de BASE', () => {
    const h = themeHead();
    expect(h).toContain(`<meta name="theme-color" content="${BASE.dark}">`);
    expect(h).toContain(`--bg:${BASE.dark}`); expect(h).toContain(`--bg:${BASE.light}`);
    expect(h).toContain(bootScript());
  });
  it('barras do sistema na cor base de cada tema', () => {
    expect(chromeColor(false, {})).toBe(BASE.dark);
    expect(chromeColor(true, {})).toBe(BASE.light);
  });
  it('applyTheme põe data-theme, avisa `light` e pinta as barras juntos', () => {
    const p = page('light', false);
    Object.assign(globalThis, p.env);
    let got: boolean | null = null;
    const stop = applyTheme('light', l => { got = l; });
    expect(p.doc.documentElement.dataset.theme).toBe('light');
    expect(got).toBe(true);
    expect(p.meta().content).toBe(BASE.light);
    expect(p.doc.documentElement.style.backgroundColor).toBe(BASE.light);
    stop();
    for (const k of Object.keys(p.env)) delete (globalThis as any)[k];
  });
  it('nenhum outro arquivo repete as cores base nem a chave do tema', () => {
    const read = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
    for (const f of ['../../index.html', '../app.css', '../App.svelte']) {
      const s = read(f).replace(/color: #0c0c0c|stroke: #0c0c0c|solid #0c0c0c/g, '');   // tinta escura sobre o amarelo não é a cor base
      expect(s, f).not.toMatch(new RegExp(`${BASE.dark}|${BASE.light}|${THEME_KEY.replace(/\./g, '\\.')}`, 'i'));
    }
  });
});

import { paint, TERRAIN } from './palette';
suite('tabela TERRAIN (lote 6, M5)', () => {
  it('cada peça do terreno tem [escuro, claro], e paint segue o tema', () => {
    for (const [k, v] of Object.entries(TERRAIN)) { expect(v, k).toHaveLength(2); expect(v.every(n => Number.isInteger(n) && n >= 0 && n <= 0xffffff), k).toBe(true); }
    pal.light = false; expect(paint('water')).toBe(TERRAIN.water[0]);
    pal.light = true; expect(paint('water')).toBe(TERRAIN.water[1]);
    pal.light = false;
  });
  it('o desenho do mapa não escreve cores soltas: tudo passa pela tabela', () => {
    for (const f of ['./areaMesh.ts', './city.ts']) expect(readFileSync(new URL(f, import.meta.url), 'utf8'), f).not.toMatch(/tone\([^)]*0x/);
  });
});
