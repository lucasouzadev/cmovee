import { afterEach, describe, expect, test, vi } from 'vitest';
import handler, { BUDGET_MS, resetLimits } from '../../api/lembretes.js';
import { confirmToken, proofFor, proofOk, readConfirmToken } from '../../api/_proof.js';

function run(body: unknown, origin = 'https://cmovee.ponto.club', method = 'POST') {
  let code = 0, out: any;
  const res = { status(n: number) { code = n; return res; }, json(v: unknown) { out = v; }, setHeader() {} };
  return handler({ method, headers: { origin }, body } as any, res as any).then(() => ({ code, out }));
}
const proofOfA = () => proofFor('k', 'a@b.co');
const item = { missionId: 'm1', title: 'Pagar', due: Date.now() + 5 * 3600e3, priority: 2 };

describe('api/lembretes', () => {
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.RESEND_API_KEY; resetLimits(); });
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
  test('missão programada: agenda três e-mails (início, 1 h antes, prazo), o primeiro na hora de começar', async () => {
    process.env.RESEND_API_KEY = 'k';
    let n = 0; const calls: any[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: any) => { calls.push({ url, init }); return { ok: true, json: async () => ({ id: `id-${++n}-xxxxxxxxxxxxxxxxxxxx` }) }; }));
    const startAt = Date.now() + 2 * 3600e3;
    const r = await run({ email: 'A@b.co', proof: proofOfA(), items: [{ ...item, startAt }] });
    expect(r.out.booked.m1).toHaveLength(3);
    const bodies = calls.map(c => JSON.parse(c.init.body));
    expect(bodies[0].subject).toMatch(/^Hora de começar: Pagar/);
    expect(bodies[0].scheduled_at).toBe(new Date(startAt).toISOString());
    expect(calls[0].init.headers['Idempotency-Key']).toMatch(/^start:/);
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
    expect(readConfirmToken('k', t, now + 47 * 3600e3)).toBe('a@b.co');   // 48 h no mínimo
    expect(readConfirmToken('k', t, now + 73 * 3600e3)).toBeNull();       // 72 h no máximo
    expect(confirmToken('k', 'a@b.co', now + 3600e3)).toBe(t);   // mesmo dia, mesmo token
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
    expect(calls[0].init.headers['Idempotency-Key']).toMatch(/^ev:done:m1:[\w-]{16}$/);
  });
});

// Resend simulado com idempotência de verdade: mesma chave + mesmo corpo devolve o mesmo id; corpo diferente, 409.
function fakeResend(delay = 0) {
  const keys = new Map<string, { body: string; id: string }>(), sent: any[] = [], cancelled = new Set<string>();
  let n = 0;
  const f = vi.fn(async (url: string, init: any) => {
    if (delay) vi.setSystemTime(Date.now() + delay);
    const res = (status: number, j: unknown) => ({ ok: status < 300, status, headers: { get: () => null }, json: async () => j });
    if (url.endsWith('/cancel')) { cancelled.add(url.split('/')[4]); return res(200, {}); }
    const key = init.headers['Idempotency-Key'];
    const prev = key && keys.get(key);
    if (prev) return prev.body === init.body ? res(200, { id: prev.id }) : res(409, { name: 'invalid_idempotent_request' });
    const id = `em_${String(++n).padStart(24, '0')}`;
    if (key) keys.set(key, { body: init.body, id });
    sent.push({ id, key, body: JSON.parse(init.body) });
    return res(200, { id });
  });
  return { f, sent, cancelled };
}
function runIp(body: unknown, ip: string, origin = 'https://cmovee.ponto.club') {
  let code = 0, out: any;
  const res = { status(n: number) { code = n; return res; }, json(v: unknown) { out = v; }, setHeader() {} };
  return handler({ method: 'POST', headers: { origin, 'x-real-ip': ip }, body } as any, res as any).then(() => ({ code, out }));
}

describe('lote 6: api/lembretes', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); delete process.env.RESEND_API_KEY; delete process.env.APP_URL; resetLimits(); });

  test('A5: o link de confirmação sai do domínio canônico, nunca do Origin', async () => {
    process.env.RESEND_API_KEY = 'k';
    const r = fakeResend(); vi.stubGlobal('fetch', r.f);
    expect((await run({ action: 'confirm', email: 'a@b.co' }, 'https://cmovee-evil.vercel.app')).code).toBe(200);
    expect(r.sent[0].body.text).toContain('https://cmovee.ponto.club/?confirmar=');
    expect(r.sent[0].body.html).not.toContain('evil');
    // a URL do app vem de variável de ambiente
    process.env.APP_URL = 'https://outro.ponto.club'; resetLimits();
    await run({ action: 'confirm', email: 'c@d.co' }, 'https://cmovee-evil.vercel.app');
    expect(r.sent[1].body.text).toContain('https://outro.ponto.club/?confirmar=');
  });
  test('A5: o 6º pedido de confirmação do mesmo endereço IP na hora é recusado (429), sem chamar o Resend', async () => {
    process.env.RESEND_API_KEY = 'k';
    const r = fakeResend(); vi.stubGlobal('fetch', r.f);
    for (let i = 0; i < 5; i++) expect((await runIp({ action: 'confirm', email: `x${i}@b.co` }, '1.2.3.4')).code).toBe(200);
    expect((await runIp({ action: 'confirm', email: 'x9@b.co' }, '1.2.3.4')).code).toBe(429);
    expect(r.sent).toHaveLength(5);
    expect((await runIp({ action: 'confirm', email: 'x9@b.co' }, '5.6.7.8')).code).toBe(200);   // outro endereço segue livre
  });
  test('A5: um e-mail de confirmação por endereço por dia, mesmo pedindo de novo', async () => {
    process.env.RESEND_API_KEY = 'k';
    const r = fakeResend(); vi.stubGlobal('fetch', r.f);
    await runIp({ action: 'confirm', email: 'a@b.co' }, '1.1.1.1');
    const again = await runIp({ action: 'confirm', email: 'a@b.co' }, '2.2.2.2');
    expect(again.code).toBe(200); expect(again.out.sent).toBe(true);
    expect(r.sent).toHaveLength(1);
  });
  test('A4: dois "confirm" no mesmo dia, em instâncias diferentes: o segundo responde 200, não 502', async () => {
    process.env.RESEND_API_KEY = 'k';
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-15T09:00:00Z'));
    const r = fakeResend(); vi.stubGlobal('fetch', r.f);
    expect((await run({ action: 'confirm', email: 'a@b.co' })).code).toBe(200);
    resetLimits(); vi.setSystemTime(new Date('2026-12-15T15:30:00Z'));   // outra instância da função, horas depois
    const b = await run({ action: 'confirm', email: 'a@b.co' });
    expect(b.code).toBe(200); expect(b.out.sent).toBe(true);
  });
  test('A3: cancelar e remarcar a mesma missão com nova geração cria e-mails novos', async () => {
    process.env.RESEND_API_KEY = 'k';
    const r = fakeResend(); vi.stubGlobal('fetch', r.f);
    const first = await run({ email: 'a@b.co', proof: proofOfA(), items: [{ ...item, gen: 0 }] });
    await run({ cancel: first.out.booked.m1 });
    const again = await run({ email: 'a@b.co', proof: proofOfA(), items: [{ ...item, gen: 1 }] });
    expect(again.out.booked.m1).toHaveLength(2);
    for (const id of again.out.booked.m1) expect(r.cancelled.has(id)).toBe(false);
  });
  test('A3/A10: mesmo prazo com conteúdo diferente não cai em 409 (a chave leva o hash do conteúdo)', async () => {
    process.env.RESEND_API_KEY = 'k';
    const r = fakeResend(); vi.stubGlobal('fetch', r.f);
    await run({ email: 'a@b.co', proof: proofOfA(), items: [item] });
    const renamed = await run({ email: 'a@b.co', proof: proofOfA(), items: [{ ...item, title: 'Pagar a luz' }] });
    expect(renamed.out.booked.m1).toHaveLength(2);
    expect(r.sent.slice(-2).every(s => /Pagar a luz/.test(s.body.subject))).toBe(true);
  });
  test('A10: ligar, desligar e ligar de novo na mesma hora envia a confirmação final', async () => {
    process.env.RESEND_API_KEY = 'k';
    const r = fakeResend(); vi.stubGlobal('fetch', r.f);
    const ev = (kind: string, ref: string) => run({ action: 'event', email: 'a@b.co', proof: proofOfA(), kind, ref });
    expect((await ev('auto_on', '1')).out.sent).toBe(true);
    expect((await ev('auto_off', '2')).out.sent).toBe(true);
    expect((await ev('auto_on', '3')).out.sent).toBe(true);
    expect(r.sent.map(s => s.body.subject)).toEqual(['Conclusão automática ligada', 'Conclusão automática desligada', 'Conclusão automática ligada']);
  });
  test('A10: evento sem ref com conteúdo diferente na mesma hora sai (nada de 409 virando "não enviado")', async () => {
    process.env.RESEND_API_KEY = 'k';
    const r = fakeResend(); vi.stubGlobal('fetch', r.f);
    const ev = (left: number) => run({ action: 'event', email: 'a@b.co', proof: proofOfA(), kind: 'pending', left });
    expect((await ev(3)).out.sent).toBe(true);
    expect((await ev(2)).out.sent).toBe(true);
    expect(r.sent).toHaveLength(2);
  });
  test('A7: 15 missões com Resend lento: resposta dentro do orçamento, com o parcial agendado', async () => {
    process.env.RESEND_API_KEY = 'k';
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-15T09:00:00Z'));
    const r = fakeResend(900); vi.stubGlobal('fetch', r.f);
    const items = Array.from({ length: 15 }, (_, i) => ({ missionId: `m${i}`, title: `t${i}`, due: Date.now() + (5 + i) * 3600e3, priority: 2 }));
    const t0 = Date.now();
    const out = await run({ email: 'a@b.co', proof: proofOfA(), items });
    expect(out.code).toBe(200);
    expect(Date.now() - t0).toBeLessThanOrEqual(BUDGET_MS + 2 * 900);
    const n = Object.keys(out.out.booked).length;
    expect(n).toBeGreaterThan(0); expect(n).toBeLessThan(15);
    for (const ids of Object.values(out.out.booked) as string[][]) expect(ids).toHaveLength(2);   // missão nunca fica pela metade
  });
  test('A7: cancelamentos que não couberam no orçamento voltam em "failed"', async () => {
    process.env.RESEND_API_KEY = 'k';
    vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-12-15T09:00:00Z'));
    const r = fakeResend(900); vi.stubGlobal('fetch', r.f);
    const ids = Array.from({ length: 30 }, (_, i) => `em_${String(i).padStart(24, 'c')}`);
    const out = await run({ cancel: ids });
    expect(r.cancelled.size + out.out.failed.length).toBe(30);
    expect(out.out.failed.length).toBeGreaterThan(0);
  });
});
