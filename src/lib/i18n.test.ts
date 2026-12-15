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

import { dayLabel } from './dayLabel';
// Lote 6, M5: o rolo de prazo (DateReel) e o resumo do formulário (MissionForm) escreviam o dia cada um do seu
// jeito ("seg, 15 dez" num, "15 de dez." no outro; "Ontem" só num). Uma função só, nos dois lugares.
suite('rótulo de dia (lote 6, M5)', () => {
  const now = new Date(2026, 11, 15, 10, 0).getTime();
  const at = (dd: number) => new Date(2026, 11, dd, 18, 30).getTime();
  it('hoje, amanhã e ontem por nome, no idioma pedido', () => {
    expect(dayLabel(at(15), now, 'pt-BR')).toBe('Hoje');
    expect(dayLabel(at(16), now, 'pt-BR')).toBe('Amanhã');
    expect(dayLabel(at(14), now, 'en')).toBe('Yesterday');
  });
  it('outros dias: dia da semana, dia e mês, sem pontos de abreviação', () => {
    const s = dayLabel(at(20), now, 'pt-BR');
    expect(s).toMatch(/dom/); expect(s).toMatch(/20/); expect(s).not.toMatch(/\./);
  });
  it('o rolo e o formulário usam a mesma função', () => {
    for (const f of ['./ui/DateReel.svelte', './MissionForm.svelte']) {
      const src = readFileSync(new URL(f, import.meta.url), 'utf8');
      expect(src, f).toMatch(/dayLabel\(/); expect(src, f).not.toMatch(/msg\.tomorrow\(\)/);
    }
  });
});
