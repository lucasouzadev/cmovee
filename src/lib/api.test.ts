import { afterEach, describe, expect, test, vi } from 'vitest';
import handler from '../../api/lembretes.js';
import { confirmToken, proofFor, proofOk, readConfirmToken } from '../../api/_proof.js';

function run(body: unknown, origin = 'https://cmovee.ponto.club', method = 'POST') {
  let code = 0, out: any;
  const res = { status(n: number) { code = n; return res; }, json(v: unknown) { out = v; }, setHeader() {} };
  return handler({ method, headers: { origin }, body } as any, res as any).then(() => ({ code, out }));
}
const proofOfA = () => proofFor('k', 'a@b.co');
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
    expect((await run({ email: 'a@b.co', proof: 'x', items: [item] })).code).toBe(503);
    expect(f).not.toHaveBeenCalled();
  });
  test('agenda dois e-mails com chave de idempotência e devolve os ids', async () => {
    process.env.RESEND_API_KEY = 'k';
    let n = 0; const calls: any[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: any) => { calls.push({ url, init }); return { ok: true, json: async () => ({ id: `id-${++n}-xxxxxxxxxxxxxxxxxxxx` }) }; }));
    const r = await run({ email: 'A@b.co', proof: proofOfA(), items: [item] });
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
    expect((await run({ email: 'nope', proof: 'x', items: [item] })).code).toBe(400);
    await run({ cancel: ['../../domains', 'abcdefghijklmnopqrstu'] });
    expect(f).toHaveBeenCalledTimes(1);
    expect((f.mock.calls[0] as any)[0]).toBe('https://api.resend.com/emails/abcdefghijklmnopqrstu/cancel');
  });

  test('cancelar: 429 do Resend é repetido; o que não cancela volta em "failed"', async () => {
    process.env.RESEND_API_KEY = 'k';
    const hits: Record<string, number> = {};
    const A = 'a'.repeat(24), B = 'b'.repeat(24), C = 'c'.repeat(24);
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const id = url.split('/')[4]; hits[id] = (hits[id] ?? 0) + 1;
      const h = { get: () => '0.01' };
      if (id === A) return { ok: hits[id] > 1, status: hits[id] > 1 ? 200 : 429, headers: h, json: async () => ({}) };   // 429 e depois passa
      if (id === B) return { ok: false, status: 422, headers: h, json: async () => ({}) };                              // já enviado: nada a repetir
      return { ok: false, status: 429, headers: h, json: async () => ({}) };                                          // nunca passa
    }));
    const r = await run({ cancel: [A, B, C] });
    expect(r.code).toBe(200);
    expect(hits[A]).toBe(2); expect(hits[B]).toBe(1); expect(hits[C]).toBe(4);
    expect(r.out.failed).toEqual([C]); expect(r.out.cancelled).toBe(2);
  });

  test('sem prova (ou prova de outro e-mail): 403, nada é agendado', async () => {
    process.env.RESEND_API_KEY = 'k';
    const f = vi.fn(async () => ({ ok: true, json: async () => ({ id: 'x'.repeat(24) }) })); vi.stubGlobal('fetch', f);
    expect((await run({ email: 'a@b.co', items: [item] })).code).toBe(403);
    expect((await run({ email: 'vitima@b.co', proof: proofOfA(), items: [item] })).code).toBe(403);
    expect(f).not.toHaveBeenCalled();
  });
  test('confirmar: manda um link assinado, uma vez por endereço por dia', async () => {
    process.env.RESEND_API_KEY = 'k';
    const calls: any[] = [];
    vi.stubGlobal('fetch', vi.fn(async (u: string, init: any) => { calls.push(init); return { ok: true, json: async () => ({}) }; }));
    expect((await run({ action: 'confirm', email: 'a@b.co' })).code).toBe(200);
    const b = JSON.parse(calls[0].body);
    expect(b.to).toEqual(['a@b.co']);
    expect(calls[0].headers['Idempotency-Key']).toMatch(/^confirm:a@b\.co:\d{4}-\d{2}-\d{2}$/);
    const token = /confirmar=([\w.-]+)/.exec(b.text)![1];
    expect(b.text).toContain('https://cmovee.ponto.club/?confirmar=');
    // abrir o link devolve a prova daquele e-mail, e a prova vale para agendar
    const v = await run({ action: 'verify', token });
    expect(v.out).toEqual({ email: 'a@b.co', proof: proofOfA() });
    expect((await run({ action: 'confirm', email: 'nope' })).code).toBe(400);
    expect((await run({ action: 'verify', token: 'lixo' })).code).toBe(400);
  });
});

describe('prova do e-mail', () => {
  const now = 1_800_000_000_000;
  test('token: ida e volta, vencido, adulterado e de outra chave', () => {
    const t = confirmToken('k', 'A@B.co', now);
    expect(readConfirmToken('k', t, now + 1000)).toBe('a@b.co');
    expect(readConfirmToken('k', t, now + 49 * 3600e3)).toBeNull();       // passou de 48 h
    const [e, exp, sig] = t.split('.');
    expect(readConfirmToken('k', `${Buffer.from('outro@b.co').toString('base64url')}.${exp}.${sig}`, now)).toBeNull();
    expect(readConfirmToken('k', `${e}.${Number(exp) + 99999}.${sig}`, now)).toBeNull();
    expect(readConfirmToken('outra', t, now)).toBeNull();
  });
  test('prova: só serve para o próprio e-mail, e token de confirmação não vira prova', () => {
    const p = proofFor('k', 'a@b.co');
    expect(proofOk('k', 'A@b.co', p)).toBe(true);
    expect(proofOk('k', 'x@b.co', p)).toBe(false);
    expect(proofOk('k', 'a@b.co', confirmToken('k', 'a@b.co', now).split('.')[2])).toBe(false);
    expect(proofOk('k', 'a@b.co', '')).toBe(false);
  });
  test('evento: exige prova, valida o tipo, manda na hora (sem agendar) e a idempotência segue a missão', async () => {
    process.env.RESEND_API_KEY = 'k';
    const calls: any[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: any) => { calls.push({ url, init }); return { ok: true, json: async () => ({ id: 'x' }) }; }));
    expect((await run({ action: 'event', email: 'a@b.co', proof: 'ruim', kind: 'done' })).code).toBe(403);
    expect((await run({ action: 'event', email: 'a@b.co', proof: proofOfA(), kind: 'hack' })).code).toBe(400);
    expect(calls).toHaveLength(0);
    const r = await run({ action: 'event', email: 'A@b.co', proof: proofOfA(), kind: 'done', ref: 'm1', title: 'Pagar', place: 'Casa', xp: 30, auto: true });
    expect(r.code).toBe(200); expect(r.out.sent).toBe(true);
    const b = JSON.parse(calls[0].init.body);
    expect(b.to).toEqual(['a@b.co']); expect(b.scheduled_at).toBeUndefined(); expect(b.subject).toBe('Missão concluída: Pagar');
    expect(calls[0].init.headers['Idempotency-Key']).toBe('ev:done:m1:a@b.co');
  });
});
