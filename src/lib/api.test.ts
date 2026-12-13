import { afterEach, describe, expect, test, vi } from 'vitest';
import handler from '../../api/lembretes';

function run(body: unknown, origin = 'https://cmovee.ponto.club', method = 'POST') {
  let code = 0, out: any;
  const res = { status(n: number) { code = n; return res; }, json(v: unknown) { out = v; }, setHeader() {} };
  return handler({ method, headers: { origin }, body } as any, res as any).then(() => ({ code, out }));
}
const item = { missionId: 'm1', title: 'Pagar', due: Date.now() + 5 * 3600e3, priority: 2 };

describe('api/lembretes', () => {
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.RESEND_API_KEY; });
  test('recusa origem estranha e método errado', async () => {
    process.env.RESEND_API_KEY = 'k';
    expect((await run({}, 'https://evil.example')).code).toBe(405);
    expect((await run({}, 'https://cmovee.ponto.club', 'GET')).code).toBe(405);
  });
  test('sem chave: 503, nada é enviado', async () => {
    const f = vi.fn(); vi.stubGlobal('fetch', f);
    expect((await run({ email: 'a@b.co', items: [item] })).code).toBe(503);
    expect(f).not.toHaveBeenCalled();
  });
  test('agenda dois e-mails com chave de idempotência e devolve os ids', async () => {
    process.env.RESEND_API_KEY = 'k';
    let n = 0; const calls: any[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: any) => { calls.push({ url, init }); return { ok: true, json: async () => ({ id: `id-${++n}-xxxxxxxxxxxxxxxxxxxx` }) }; }));
    const r = await run({ email: 'a@b.co', items: [item] });
    expect(r.code).toBe(200);
    expect(r.out.booked.m1).toHaveLength(2);
    expect(calls).toHaveLength(2);
    expect(calls[0].init.headers.Authorization).toBe('Bearer k');
    expect(calls[0].init.headers['Idempotency-Key']).toContain('m1');
    const b = JSON.parse(calls[0].init.body);
    expect(b.to).toEqual(['a@b.co']); expect(b.scheduled_at).toMatch(/Z$/);
  });
  test('e-mail inválido: 400; cancelar só aceita ids no formato do Resend', async () => {
    process.env.RESEND_API_KEY = 'k';
    const f = vi.fn(async () => ({ ok: true, json: async () => ({}) })); vi.stubGlobal('fetch', f);
    expect((await run({ email: 'nope', items: [item] })).code).toBe(400);
    await run({ cancel: ['../../domains', 'abcdefghijklmnopqrstu'] });
    expect(f).toHaveBeenCalledTimes(1);
    expect((f.mock.calls[0] as any)[0]).toBe('https://api.resend.com/emails/abcdefghijklmnopqrstu/cancel');
  });
});
