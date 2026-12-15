import { describe as suite, it, expect } from 'vitest';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';
suite('i18n', () => {
  it('plural por idioma', () => {
    expect(m.missions_n({ count: 1 })).toBe('1 missão'); expect(m.missions_n({ count: 3 })).toBe('3 missões');
    expect(m.missions_n({ count: 1 }, { locale: 'en' })).toBe('1 mission'); expect(m.missions_n({ count: 3 }, { locale: 'en' })).toBe('3 missions');
  });
  it('idiomas: pt-BR, en, es', () => { expect([...locales]).toEqual(['pt-BR', 'en', 'es']); });
});

import { readFileSync } from 'node:fs';
import { timeLeft } from './missions';
import { turnHint, meters } from './geo';
const load = (l: string) => Object.keys(JSON.parse(readFileSync(`messages/${l}.json`, 'utf8'))).filter(k => k !== '$schema').sort();
suite('i18n · catálogo', () => {
  it('os três idiomas têm exatamente as mesmas mensagens', () => {
    const pt = load('pt-BR'); expect(load('en')).toEqual(pt); expect(load('es')).toEqual(pt);
  });
  it('nenhuma tradução ficou vazia', () => {
    for (const l of ['en', 'es']) for (const [k, v] of Object.entries(JSON.parse(readFileSync(`messages/${l}.json`, 'utf8')))) if (k !== '$schema') expect(JSON.stringify(v).length, `${l}.${k}`).toBeGreaterThan(2);
  });
  it('funções de texto seguem o idioma pedido', () => {
    expect(turnHint(0)).toBe('Em frente'); expect(meters(1250)).toBe('1,3 km'); expect(timeLeft(Date.now() + 90 * 6e4, Date.now())).toMatch(/^1 h 3\d min$|^1 h 30 min$/);
  });
});
