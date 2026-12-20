import { describe, expect, test } from 'vitest';
import { screenPath } from './events';
import { appEnvFrom, keepBreadcrumb, normalizePath, redactText, scrubLog, scrubPosthogEvent, scrubSentryEvent, scrubSpan } from './privacy';
import { shouldFireTest } from './test-trigger';

describe('observabilidade: privacidade', () => {
  test('telas viram caminhos fixos, sem id', () => {
    expect(normalizePath('https://cmovee.ponto.club/m/k3J9_aQ2x?confirmar=abc#x')).toBe('/m/:id');
    expect(screenPath('bussola', false, undefined)).toBe('/bussola');
    expect(screenPath('perfil', true, 'edit')).toBe('/mapa/edit');
    expect(normalizePath(screenPath('perfil', false, 'placeNew'))).toBe('/perfil/placeNew');
  });

  test('texto livre perde e-mail, link, token e coordenadas', () => {
    const out = redactText('falhou para a@b.co em -23.55052,-46.633308 https://cmovee.ponto.club/?confirmar=Zx8kL0pQ7rT2vW9yA1bC3dE5');
    for (const bad of ['a@b.co', '23.55052', '46.633308', 'confirmar', 'Zx8kL0pQ']) expect(out).not.toContain(bad);
    expect(out).toContain('<coord>');
  });

  test('evento do Sentry sai sem usuário, request, extra, console e contexto do app', () => {
    const ev = scrubSentryEvent({
      user: { id: 'x', email: 'a@b.co', ip_address: '1.2.3.4' },
      request: { url: 'https://cmovee.ponto.club/api/lembretes', data: '{"email":"a@b.co"}' },
      extra: { mission: 'Pagar aluguel' },
      exception: { values: [{ type: 'Error', value: 'gps at -23.55052,-46.63330', stacktrace: { frames: [{ filename: 'app.js', vars: { title: 'Pagar aluguel' } }] } }] },
      breadcrumbs: [{ category: 'console', message: 'Pagar aluguel' }, { category: 'ui.input' }],
      contexts: { os: { name: 'iOS' }, state: { place: 'Casa' } },
    }) as Record<string, unknown>;
    const json = JSON.stringify(ev);
    for (const bad of ['a@b.co', '1.2.3.4', 'Pagar aluguel', 'Casa', '23.55052']) expect(json).not.toContain(bad);
    expect(ev).not.toHaveProperty('user');
    expect(ev).not.toHaveProperty('request');
    expect(ev.contexts).toEqual({ os: { name: 'iOS' } });
    expect(keepBreadcrumb({ category: 'console' })).toBe(false);
  });

  test('spans e logs sem URL completa nem texto', () => {
    expect(scrubSpan({ name: 'POST https://api.resend.com/emails/abc123def/cancel', attributes: {} }).name).toBe('POST /emails/:id/cancel');
    expect(JSON.stringify(scrubLog({ message: 'falhou a@b.co', attributes: { to: 'a@b.co' } }))).not.toContain('a@b.co');
  });

  test('PostHog sem IP, texto de elemento, UTM e $set', () => {
    const e = scrubPosthogEvent({ event: '$pageview', properties: { $current_url: 'https://cmovee.ponto.club/?confirmar=x', $ip: '1.2.3.4', $el_text: 'Pagar', utm_source: 'x', $os: 'iOS' }, $set: { email: 'a@b.co' } });
    expect(e?.properties).toEqual({ $current_url: '/', $os: 'iOS' });
    expect(e).not.toHaveProperty('$set');
  });

  test('ambiente e gatilho de teste', () => {
    expect(appEnvFrom('production')).toBe('production');
    expect(appEnvFrom('development')).toBe('preview');
    expect(shouldFireTest('?obs-test=1', 'preview')).toBe(true);
    expect(shouldFireTest('?obs-test=1', 'production')).toBe(false);
  });
});
