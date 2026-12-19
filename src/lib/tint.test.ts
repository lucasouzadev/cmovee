import { describe as suite, it, expect } from 'vitest';
import { inkOn, contrastHex } from './tint';

// Lote 6 (teste de interface): o ícone branco sobre o pino amarelo ou laranja dava 1,5–2:1 e sumia. A tinta do ícone agora
// é a que mais contrasta com a cor do lugar, qualquer que seja a cor escolhida.
suite('tinta do ícone sobre a cor do lugar', () => {
  it('cor clara ganha tinta escura; cor que aguenta branco (3:1) continua com branco', () => {
    expect(inkOn('#ffd00d')).toBe('#111111'); expect(inkOn('#ff9f2e')).toBe('#111111'); expect(inkOn('#4aa8ff')).toBe('#111111');
    expect(inkOn('#ff3c82')).toBe('#ffffff'); expect(inkOn('#5b2bd6')).toBe('#ffffff'); expect(inkOn('#1f3a8a')).toBe('#ffffff');
  });
  it('as doze cores do seletor passam de 3:1 com a tinta escolhida', () => {
    for (const c of ['#ffd00d', '#ff9f2e', '#ff7a59', '#ff5a5a', '#ff3c82', '#d66bff', '#b98cff', '#7aa2ff', '#4aa8ff', '#2fd0c8', '#28e882', '#d0d0d0'])
      expect(contrastHex(inkOn(c), c), c).toBeGreaterThanOrEqual(3);
  });
  it('cor inválida não quebra', () => { expect(['#111111', '#ffffff']).toContain(inkOn('')); });
});
