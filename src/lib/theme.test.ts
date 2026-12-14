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
