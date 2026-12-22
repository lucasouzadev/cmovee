// E2E do backend: executa api/lembretes.ts de verdade (TS convertido em ESM temporário) com o Resend simulado.
// Com --prod, também faz 3 consultas que não enviam nada ao site em produção.
import { mkdirSync, readFileSync, writeFileSync, readdirSync, symlinkSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';
import { join } from 'node:path';
const root = fileURLToPath(new URL('..', import.meta.url)), tmp = join(process.argv[2], 'api-build');
for (const [src, dst] of [['api', 'api'], ['src/lib', 'src/lib'], ['src/lib/observability', 'src/lib/observability']]) { mkdirSync(join(tmp, dst), { recursive: true });
  for (const f of readdirSync(join(root, src)).filter(f => /\.ts$/.test(f) && !/test/.test(f))) writeFileSync(join(tmp, dst, f.replace(/\.ts$/, '.js')), stripTypeScriptTypes(readFileSync(join(root, src, f), 'utf8'))); }
writeFileSync(join(tmp, 'package.json'), '{"type":"module"}');
// api/_sentry.ts importa @sentry/node: a cópia temporária usa os node_modules do projeto (sem SENTRY_DSN, nada inicia).
symlinkSync(join(root, 'node_modules'), join(tmp, 'node_modules'), 'dir');
const { default: handler } = await import(join(tmp, 'api/lembretes.js'));
const { confirmToken } = await import(join(tmp, 'api/_proof.js'));
const results = []; const t = async (n, fn) => { try { results.push(['PASS', n, (await fn()) ?? '']); } catch (e) { results.push(['FAIL', n, e.message]); } };
const ok = (c, m) => { if (!c) throw new Error(m); };
const KEY = 're_test_fake_key', ORIGIN = 'https://cmovee.ponto.club';
const sent = []; const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => { const body = init?.body ? JSON.parse(init.body) : null; sent.push({ url: String(url), headers: init?.headers, body });
  return new Response(JSON.stringify({ id: 'em_' + 'x'.repeat(24) + sent.length }), { status: 200 }); };
const call = async (b, { method = 'POST', origin = ORIGIN, key = KEY, ip = '' } = {}) => { if (key) process.env.RESEND_API_KEY = key; else delete process.env.RESEND_API_KEY;
  let code = 200, out; const res = { status(n) { code = n; return res; }, json(v) { out = v; }, setHeader() {} };
  await handler({ method, headers: { origin, ...(ip ? { 'x-real-ip': ip } : {}) }, body: b }, res); return { code, out }; };
await t('API 1 · GET e origem estranha são recusados (405)', async () => { const a = await call(undefined, { method: 'GET' }), b = await call({}, { origin: 'https://evil.example' }); ok(a.code === 405 && b.code === 405, `${a.code}/${b.code}`); });
await t('API 2 · sem RESEND_API_KEY responde 503 (e nada vai ao Resend)', async () => { const n = sent.length, r = await call({ action: 'confirm', email: 'a@b.co' }, { key: '' }); ok(r.code === 503 && sent.length === n, r.code); });
await t('API 3 · confirm: e-mail inválido 400, sem chamar o Resend', async () => { const n = sent.length; const r = await call({ action: 'confirm', email: 'nao-e-email' }); ok(r.code === 400 && sent.length === n, r.code); });
let link;
await t('API 4 · confirm: envia 1 e-mail ao endereço, link do próprio site, chave de idempotência por dia', async () => {
  const r = await call({ action: 'confirm', email: 'Teste@Ex.co' }); ok(r.code === 200 && r.out.sent === true, JSON.stringify(r));
  const m = sent.at(-1); ok(m.url === 'https://api.resend.com/emails', m.url); ok(m.body.to[0] === 'teste@ex.co', 'to ' + m.body.to);
  ok(/^Bearer re_test/.test(m.headers.Authorization), 'sem Authorization'); ok(/^confirm:teste@ex\.co:\d{4}-\d{2}-\d{2}$/.test(m.headers['Idempotency-Key']), m.headers['Idempotency-Key']);
  link = /confirmar=([\w.-]+)/.exec(m.body.html + m.body.text)?.[1]; ok(link, 'sem link no corpo'); ok(m.body.html.includes(ORIGIN + '/?confirmar='), 'link fora do site'); return 'assunto: ' + m.body.subject; });
let proof;
await t('API 5 · verify: token bom devolve e-mail+prova; adulterado/vencido/lixo dão 400', async () => {
  const good = await call({ action: 'verify', token: link }); ok(good.code === 200 && good.out.email === 'teste@ex.co' && good.out.proof, JSON.stringify(good)); proof = good.out.proof;
  const bad = await call({ action: 'verify', token: link.slice(0, -3) + 'AAA' }); const junk = await call({ action: 'verify', token: 'x' }); const old = await call({ action: 'verify', token: confirmToken(KEY, 'a@b.co', Date.now() - 3 * 864e5) });
  ok(bad.code === 400 && junk.code === 400 && old.code === 400, `${bad.code}/${junk.code}/${old.code}`); });
await t('API 6 · agendar sem prova: 403; prova de outro e-mail: 403', async () => {
  const it = [{ missionId: 'm1', title: 'Pagar', due: Date.now() + 5 * 36e5, priority: 2 }]; const n = sent.length;
  const a = await call({ email: 'teste@ex.co', items: it }), b = await call({ email: 'outro@ex.co', proof, items: it }); ok(a.code === 403 && b.code === 403 && sent.length === n, `${a.code}/${b.code}, envios ${sent.length - n}`); });
await t('API 7 · agendar com prova: agenda no Resend (scheduled_at no futuro) e devolve os ids', async () => {
  const n = sent.length, due = Date.now() + 5 * 36e5; const r = await call({ email: 'teste@ex.co', proof, items: [{ missionId: 'm1', title: 'Pagar a conta', due, priority: 3, place: 'Casa' }] });
  ok(r.code === 200 && r.out.booked.m1?.length >= 1, JSON.stringify(r)); const mine = sent.slice(n);
  ok(mine.every(x => new Date(x.body.scheduled_at).getTime() > Date.now() && x.body.to[0] === 'teste@ex.co'), 'scheduled_at/to incorretos'); return `${mine.length} e-mails agendados: ${mine.map(x => x.body.subject).join(' | ')}`; });
await t('API 8 · cancelar: só ids no formato do Resend; lixo é ignorado', async () => {
  const n = sent.length; const r = await call({ cancel: ['em_' + 'y'.repeat(22), '../../etc', 'x'] }); ok(r.code === 200 && sent.length - n === 1 && sent.at(-1).url.endsWith('/cancel'), `${r.code}, chamadas ${sent.length - n}`); });
await t('API 9 · limite: mais de 10 itens é cortado em 10', async () => {
  const n = sent.length, items = Array.from({ length: 30 }, (_, i) => ({ missionId: 'k' + i, title: 't', due: Date.now() + 30 * 36e5, priority: 2 })); const r = await call({ email: 'teste@ex.co', proof, items });
  ok(Object.keys(r.out.booked).length <= 10, 'booked ' + Object.keys(r.out.booked).length); });
await t('API 10 · evento: sem prova 403; com prova envia 1 e-mail na hora, sem scheduled_at', async () => {
  const n = sent.length; const a = await call({ action: 'event', email: 'teste@ex.co', kind: 'auto_on' });
  const b = await call({ action: 'event', email: 'teste@ex.co', proof, kind: 'auto_on' }); const mine = sent.slice(n);
  ok(a.code === 403 && b.code === 200 && mine.length === 1 && !mine[0].body.scheduled_at && /ligada/.test(mine[0].body.subject), `${a.code}/${b.code}, envios ${mine.length}`); return mine[0].body.subject; });
await t('API 11 · confirm vindo de outro site: o link aponta para o domínio do app', async () => {
  const r = await call({ action: 'confirm', email: 'outro@ex.co' }, { origin: 'https://cmovee-evil.vercel.app', ip: '9.9.9.1' }); const m = sent.at(-1);
  ok(r.code === 200 && m.body.text.includes(ORIGIN + '/?confirmar=') && !/evil/.test(m.body.html), `${r.code} ${m.body.text.slice(0, 80)}`); });
await t('API 12 · 6º pedido de confirmação do mesmo IP na hora: 429, sem chamar o Resend', async () => {
  const codes = []; for (let i = 0; i < 6; i++) codes.push((await call({ action: 'confirm', email: `ip${i}@ex.co` }, { ip: '9.9.9.2' })).code);
  const n = sent.length; const last = await call({ action: 'confirm', email: 'ip9@ex.co' }, { ip: '9.9.9.2' });
  ok(codes.slice(0, 5).every(c => c === 200) && codes[5] === 429 && last.code === 429 && sent.length === n, codes.join(',')); });
await t('API 13 · confirm duas vezes no mesmo dia: o segundo responde 200 e não envia de novo', async () => {
  const n = sent.length; const a = await call({ action: 'confirm', email: 'dia@ex.co' }, { ip: '9.9.9.3' }), b = await call({ action: 'confirm', email: 'dia@ex.co' }, { ip: '9.9.9.4' });
  ok(a.code === 200 && b.code === 200 && sent.length - n === 1, `${a.code}/${b.code}, envios ${sent.length - n}`); });
await t('API 14 · agendar em inglês, fuso de Nova York: texto e hora no idioma e no fuso de quem usa', async () => {
  const n = sent.length, due = Date.now() + 5 * 36e5; const r = await call({ email: 'teste@ex.co', proof, lang: 'en', tz: 'America/New_York', items: [{ missionId: 'en1', title: 'Pay', due, priority: 2 }] });
  const local = new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }).format(due); const m = sent.slice(n);
  ok(r.code === 200 && m[0]?.body.subject === 'Due in 1 hour: Pay' && m[0].body.text.includes(`due at ${local}`), m[0]?.body.text?.slice(0, 90)); return m[0].body.text.split('\n')[2]; });
globalThis.fetch = realFetch;
// produção: só leitura/recusas, nada é enviado
if (process.argv.includes('--prod')) {
const prod = async (init) => { const r = await fetch('https://cmovee.ponto.club/api/lembretes', init); return [r.status, (await r.text()).slice(0, 80)]; };
await t('PROD 1 · GET no endpoint (esperado 405 depois do deploy)', async () => { const [s, b] = await prod({}); ok(s === 405, `status ${s} ${b} — a função ainda quebra na produção (falta o merge do branch)`); return `status ${s}`; });
await t('PROD 2 · POST com e-mail inválido (esperado 400, sem enviar nada)', async () => { const [s, b] = await prod({ method: 'POST', headers: { 'content-type': 'application/json', origin: ORIGIN }, body: JSON.stringify({ action: 'confirm', email: 'x' }) }); ok(s === 400, `status ${s} ${b}`); return `status ${s}`; });
await t('PROD 3 · site responde 200 e traz o app', async () => { const r = await fetch('https://cmovee.ponto.club/'); const h = await r.text(); ok(r.status === 200 && /<title>/.test(h), 'status ' + r.status); return `status ${r.status}, ${h.length} bytes`; });
}
for (const [s, n, x] of results) console.log(s.padEnd(4), n, x ? '— ' + x : ''); console.log(`\n${results.filter(r => r[0] === 'PASS').length}/${results.length} PASS`);
process.exit(results.some(r => r[0] === 'FAIL') ? 1 : 0);
