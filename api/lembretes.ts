// Agenda e cancela lembretes de prazo pelo Resend. Sem banco: o Resend guarda os envios agendados.
// A chave vem de RESEND_API_KEY (segredo da Vercel); nunca vai para o código nem para o navegador.
import { createHash } from 'node:crypto';
import { confirmEmail, emailFor, eventEmail, EVENT_KINDS, RESEND_ID, slots, toLang, toTz, validEmail, type EventKind, type Item } from '../src/lib/reminders.js';
import { confirmToken, proofFor, proofOk, readConfirmToken } from './_proof.js';
import { report, withSentry } from './_sentry.js';

type Req = { method?: string; headers: Record<string, string | string[] | undefined>; body?: unknown };
type Res = { status(n: number): Res; json(v: unknown): void; setHeader(k: string, v: string): void };

const FROM = 'Cmovee <contato@ponto.club>';
// Quem pode chamar (os previews da Vercel também). O Origin só filtra o navegador: o link do e-mail nunca sai dele.
const ALLOWED = [/^https:\/\/cmovee\.ponto\.club$/, /^https:\/\/cmovee[\w-]*\.vercel\.app$/, /^http:\/\/localhost:\d+$/];
/** Endereço do app nos links dos e-mails: fixo (APP_URL), então um preview ou um site de terceiro não vira destino do link. */
const APP_URL = () => (process.env.APP_URL || 'https://cmovee.ponto.club').replace(/\/+$/, '');
const MAX_ITEMS = 10;
const MAX_CANCEL = 30;
const RETRIES = 3;
/** Orçamento de tempo (ms) para começar trabalho novo: o plano Hobby corta a função em 10 s. O que não couber
 *  volta para o app (missão fora de `booked`, cancelamento em `failed`) e entra na próxima sincronização. */
export const BUDGET_MS = 7000;
const HOUR = 3600e3, DAY = 864e5;
/** Reserva atrás da regra de firewall da Vercel: por instância da função, sem banco. */
const PER_IP_HOUR = 5;

const hits = new Map<string, number[]>();
const recent = (key: string, win: number, now: number) => (hits.get(key) ?? []).filter(t => t > now - win);
function mark(key: string, win: number, now: number) {
  if (hits.size > 5000) hits.clear();   // memória limitada: perder a contagem é melhor que crescer sem fim
  hits.set(key, [...recent(key, win, now), now]);
}
/** Para os testes: começa do zero, como uma instância nova. */
export const resetLimits = () => hits.clear();
/** Resumo do conteúdo para a chave de idempotência: mesma chave só com o mesmo corpo (senão o Resend responde 409). */
const digest = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('base64url').slice(0, 16);

async function handler(req: Req, res: Res) {
  res.setHeader('Cache-Control', 'no-store');
  const t0 = Date.now(), left = () => t0 + BUDGET_MS - Date.now();
  const origin = String(req.headers.origin ?? '');
  if (req.method !== 'POST' || !ALLOWED.some(r => r.test(origin))) return res.status(405).json({ error: 'método ou origem não permitidos' });
  const key = process.env.RESEND_API_KEY;
  if (!key) return res.status(503).json({ error: 'lembretes ainda não configurados' });

  const b = (typeof req.body === 'string' ? safe(req.body) : req.body) as { action?: string; email?: string; proof?: string; token?: string; items?: Item[]; cancel?: string[]; kind?: string; ref?: string; lang?: string; tz?: string; title?: string; place?: string; xp?: number; left?: number; next?: string; auto?: boolean } | undefined;
  const lang = toLang(b?.lang), tz = toTz(b?.tz);   // o e-mail sai no idioma e no fuso de quem usa
  const once = (path: string, init: { body?: unknown; idem?: string } = {}) => fetch(`https://api.resend.com${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.idem ? { 'Idempotency-Key': init.idem } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  // O Resend limita a 2 chamadas por segundo (429) e às vezes falha (5xx): tenta de novo com espera, até 3 vezes.
  // Antes, um cancelamento recusado era ignorado e o e-mail "venceu" saía mesmo com a missão já concluída.
  const call = async (path: string, init: { body?: unknown; idem?: string } = {}) => {
    let r = await once(path, init);
    for (let i = 1; i <= RETRIES && (r.status === 429 || r.status >= 500); i++) {
      const wait = Math.min(2000, Number(r.headers?.get?.('retry-after')) * 1000 || 600 * i);
      if (wait > left()) break;   // sem tempo para esperar: devolve a falha, o app tenta depois
      await new Promise(ok => setTimeout(ok, wait));
      r = await once(path, init);
    }
    return r;
  };

  // 1) Pedir confirmação: manda um link para o endereço. No máximo um por endereço por dia (contador aqui e chave de
  //    idempotência no Resend) e 5 por endereço IP por hora, então ninguém usa isto para encher a caixa de outra pessoa.
  if (b?.action === 'confirm') {
    const to = String(b.email ?? '').trim().toLowerCase();
    if (!validEmail(to)) return res.status(400).json({ error: 'e-mail inválido' });
    const now = Date.now(), ip = clientIp(req.headers);
    if (recent(`ip:${ip}`, HOUR, now).length >= PER_IP_HOUR) return res.status(429).json({ error: 'muitos pedidos, tente mais tarde' });
    mark(`ip:${ip}`, HOUR, now);
    if (recent(`mail:${to}`, DAY, now).length) return res.status(200).json({ sent: true });   // já saiu hoje: não repete
    const m = confirmEmail(`${APP_URL()}/?confirmar=${confirmToken(key, to, now)}`, lang);
    const r = await call('/emails', { idem: `confirm:${to}:${new Date(now).toISOString().slice(0, 10)}`,
      body: { from: FROM, to: [to], reply_to: 'contato@ponto.club', subject: m.subject, html: m.html, text: m.text } });
    if (r.ok) mark(`mail:${to}`, DAY, now);
    else report('resend_confirm_failed', { status: r.status });
    return res.status(r.ok ? 200 : 502).json({ sent: r.ok });
  }
  // 2) Abrir o link: devolve a prova daquele e-mail.
  if (b?.action === 'verify') {
    const to = readConfirmToken(key, String(b.token ?? ''));
    if (!to) return res.status(400).json({ error: 'link inválido ou vencido' });
    return res.status(200).json({ email: to, proof: proofFor(key, to) });
  }

  // 2b) Acontecimento (conclusão automática ligada/desligada, missão concluída, desistência, trilha pendente): um e-mail na hora,
  //     só com a prova do endereço. A chave de idempotência impede repetir o mesmo fato (o `ref` é a missão ou o instante do
  //     toque; sem ele, a hora) e leva o resumo do conteúdo: fato diferente na mesma hora sai, em vez de virar 409.
  if (b?.action === 'event') {
    const to = String(b.email ?? '').trim().toLowerCase();
    if (!validEmail(to)) return res.status(400).json({ error: 'e-mail inválido' });
    if (!proofOk(key, to, String(b.proof ?? ''))) return res.status(403).json({ error: 'e-mail não confirmado' });
    if (!EVENT_KINDS.includes(b.kind as EventKind)) return res.status(400).json({ error: 'evento desconhecido' });
    const kind = b.kind as EventKind, str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : undefined), num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
    const m = eventEmail(kind, { title: str(b.title, 120), place: str(b.place, 80), next: str(b.next, 120), xp: num(b.xp), left: num(b.left), auto: b.auto === true }, lang);
    const ref = str(b.ref, 40)?.replace(/[^\w-]/g, '') || String(Math.floor(Date.now() / 36e5));
    const body = { from: FROM, to: [to], reply_to: 'contato@ponto.club', subject: m.subject, html: m.html, text: m.text };
    const r = await call('/emails', { idem: `ev:${kind}:${ref}:${digest(body)}`, body });
    if (!r.ok) report('resend_event_failed', { status: r.status, kind });
    return res.status(r.ok ? 200 : 502).json({ sent: r.ok });
  }

  // 3) Cancelar: ids de e-mails agendados antes (só ids do formato do Resend).
  //    Um por vez (o limite do Resend é por segundo). 404/409/422 = já saiu ou já foi cancelado: não há o que repetir.
  //    O que o Resend recusar por outro motivo volta em `failed`, e o app guarda para tentar de novo.
  const cancel = Array.isArray(b?.cancel) ? b!.cancel.filter(id => typeof id === 'string' && RESEND_ID.test(id)).slice(0, MAX_CANCEL) : [];
  const failed: string[] = [];
  for (const id of cancel) {
    if (left() <= 0) { failed.push(id); continue; }
    const r = await call(`/emails/${id}/cancel`).catch(() => null);
    if (!r || !(r.ok || [404, 409, 422].includes(r.status))) { failed.push(id); report('resend_cancel_failed', { status: r?.status ?? 0 }); }
  }

  // 4) Agendar: só com a prova do e-mail (quem não confirmou não agenda nada).
  const email = String(b?.email ?? '').trim().toLowerCase();
  const items = Array.isArray(b?.items) ? b!.items.slice(0, MAX_ITEMS) : [];
  const booked: Record<string, string[]> = {};
  if (items.length) {
    if (!validEmail(email)) return res.status(400).json({ error: 'e-mail inválido' });
    if (!proofOk(key, email, String(b?.proof ?? ''))) return res.status(403).json({ error: 'e-mail não confirmado' });
    const now = Date.now();
    // Missão só começa se ainda há orçamento, e nunca fica pela metade (os dois avisos saem juntos ou nenhum conta).
    for (const it of items) {
      if (left() <= 0) break;
      if (typeof it?.missionId !== 'string' || typeof it.title !== 'string' || !Number.isFinite(it.due)) continue;
      const gen = Number.isInteger(it.gen) && it.gen! >= 0 ? it.gen : 0;
      const ids: string[] = [];
      const startAt = Number.isFinite(it.startAt) ? it.startAt : undefined, plan = slots(it.due, now, startAt);
      for (const s of plan) {
        const m = emailFor(s.kind, { title: it.title, place: it.place, priority: it.priority === 1 || it.priority === 3 ? it.priority : 2, due: it.due, startAt }, tz, lang);
        const body = { from: FROM, to: [email], reply_to: 'contato@ponto.club', subject: m.subject, html: m.html, text: m.text, scheduled_at: new Date(s.at).toISOString() };
        const r = await call('/emails', { idem: `${s.kind}:g${gen}:${digest(body)}:${it.missionId.slice(0, 40)}`, body });
        const j = (await r.json().catch(() => ({}))) as { id?: string };
        if (r.ok && j.id) ids.push(j.id);
        else report('resend_schedule_failed', { status: r.status, slot: s.kind });
      }
      if (ids.length === plan.length) booked[it.missionId] = ids;
      // Metade agendada fica fora de `booked`: o app pede de novo e a mesma chave devolve o id que já existe.
    }
  }
  res.status(200).json({ booked, cancelled: cancel.length - failed.length, failed });
}

export default withSentry('lembretes', handler);

function clientIp(h: Req['headers']) {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
  return (one(h['x-real-ip']) || one(h['x-forwarded-for']).split(',')[0]).trim() || 'sem-ip';
}
function safe(s: string) { try { return JSON.parse(s); } catch { return undefined; } }
