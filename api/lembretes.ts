// Agenda e cancela lembretes de prazo pelo Resend. Sem banco: o Resend guarda os envios agendados.
// A chave vem de RESEND_API_KEY (segredo da Vercel); nunca vai para o código nem para o navegador.
import { confirmEmail, emailFor, eventEmail, EVENT_KINDS, slots, validEmail, type EventKind, type Item } from '../src/lib/reminders.js';
import { confirmToken, proofFor, proofOk, readConfirmToken } from './_proof.js';

type Req = { method?: string; headers: Record<string, string | string[] | undefined>; body?: unknown };
type Res = { status(n: number): Res; json(v: unknown): void; setHeader(k: string, v: string): void };

const FROM = 'Cmovee <contato@ponto.club>';
const ALLOWED = [/^https:\/\/cmovee\.ponto\.club$/, /^https:\/\/cmovee[\w-]*\.vercel\.app$/, /^http:\/\/localhost:\d+$/];
const MAX_ITEMS = 20;
const MAX_CANCEL = 30;
const RETRIES = 3;

export default async function handler(req: Req, res: Res) {
  res.setHeader('Cache-Control', 'no-store');
  const origin = String(req.headers.origin ?? '');
  if (req.method !== 'POST' || !ALLOWED.some(r => r.test(origin))) return res.status(405).json({ error: 'método ou origem não permitidos' });
  const key = process.env.RESEND_API_KEY;
  if (!key) return res.status(503).json({ error: 'lembretes ainda não configurados' });

  const b = (typeof req.body === 'string' ? safe(req.body) : req.body) as { action?: string; email?: string; proof?: string; token?: string; items?: Item[]; cancel?: string[]; kind?: string; ref?: string; title?: string; place?: string; xp?: number; left?: number; next?: string; auto?: boolean } | undefined;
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
      await new Promise(ok => setTimeout(ok, wait));
      r = await once(path, init);
    }
    return r;
  };

  // 1) Pedir confirmação: manda um link para o endereço. No máximo um por endereço por dia (chave de idempotência),
  //    então ninguém consegue usar isto para encher a caixa de outra pessoa.
  if (b?.action === 'confirm') {
    const to = String(b.email ?? '').trim().toLowerCase();
    if (!validEmail(to)) return res.status(400).json({ error: 'e-mail inválido' });
    const link = `${origin}/?confirmar=${confirmToken(key, to)}`;
    const m = confirmEmail(link);
    const r = await call('/emails', { idem: `confirm:${to}:${new Date().toISOString().slice(0, 10)}`,
      body: { from: FROM, to: [to], reply_to: 'contato@ponto.club', subject: m.subject, html: m.html, text: m.text } });
    return res.status(r.ok ? 200 : 502).json({ sent: r.ok });
  }
  // 2) Abrir o link: devolve a prova daquele e-mail.
  if (b?.action === 'verify') {
    const to = readConfirmToken(key, String(b.token ?? ''));
    if (!to) return res.status(400).json({ error: 'link inválido ou vencido' });
    return res.status(200).json({ email: to, proof: proofFor(key, to) });
  }

  // 2b) Acontecimento (conclusão automática ligada/desligada, missão concluída, desistência, trilha pendente): um e-mail na hora,
  //     só com a prova do endereço. A chave de idempotência impede repetir o mesmo fato (o `ref` é a missão; sem ele, a hora).
  if (b?.action === 'event') {
    const to = String(b.email ?? '').trim().toLowerCase();
    if (!validEmail(to)) return res.status(400).json({ error: 'e-mail inválido' });
    if (!proofOk(key, to, String(b.proof ?? ''))) return res.status(403).json({ error: 'e-mail não confirmado' });
    if (!EVENT_KINDS.includes(b.kind as EventKind)) return res.status(400).json({ error: 'evento desconhecido' });
    const kind = b.kind as EventKind, str = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : undefined), num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
    const m = eventEmail(kind, { title: str(b.title, 120), place: str(b.place, 80), next: str(b.next, 120), xp: num(b.xp), left: num(b.left), auto: b.auto === true });
    const ref = str(b.ref, 40)?.replace(/[^\w-]/g, '') || String(Math.floor(Date.now() / 36e5));
    const r = await call('/emails', { idem: `ev:${kind}:${ref}:${to}`.slice(0, 256), body: { from: FROM, to: [to], reply_to: 'contato@ponto.club', subject: m.subject, html: m.html, text: m.text } });
    return res.status(r.ok ? 200 : 502).json({ sent: r.ok });
  }

  // 3) Cancelar: ids de e-mails agendados antes (só ids do formato do Resend).
  //    Um por vez (o limite do Resend é por segundo). 404/409/422 = já saiu ou já foi cancelado: não há o que repetir.
  //    O que o Resend recusar por outro motivo volta em `failed`, e o app guarda para tentar de novo.
  const cancel = Array.isArray(b?.cancel) ? b!.cancel.filter(id => /^[\w-]{20,64}$/.test(id)).slice(0, MAX_CANCEL) : [];
  const failed: string[] = [];
  for (const id of cancel) {
    const r = await call(`/emails/${id}/cancel`).catch(() => null);
    if (!r || !(r.ok || [404, 409, 422].includes(r.status))) failed.push(id);
  }

  // 4) Agendar: só com a prova do e-mail (quem não confirmou não agenda nada).
  const email = String(b?.email ?? '').trim().toLowerCase();
  const items = Array.isArray(b?.items) ? b!.items.slice(0, MAX_ITEMS) : [];
  const booked: Record<string, string[]> = {};
  if (items.length) {
    if (!validEmail(email)) return res.status(400).json({ error: 'e-mail inválido' });
    if (!proofOk(key, email, String(b?.proof ?? ''))) return res.status(403).json({ error: 'e-mail não confirmado' });
    const now = Date.now();
    for (const it of items) {
      if (typeof it?.missionId !== 'string' || typeof it.title !== 'string' || !Number.isFinite(it.due)) continue;
      const ids: string[] = [];
      for (const s of slots(it.due, now)) {
        const m = emailFor(s.kind, { title: it.title, place: it.place, priority: it.priority === 1 || it.priority === 3 ? it.priority : 2, due: it.due });
        const r = await call('/emails', { idem: `${it.missionId}:${it.due}:${s.kind}:${email}`.slice(0, 256),
          body: { from: FROM, to: [email], reply_to: 'contato@ponto.club', subject: m.subject, html: m.html, text: m.text, scheduled_at: new Date(s.at).toISOString() } });
        const j = (await r.json().catch(() => ({}))) as { id?: string };
        if (r.ok && j.id) ids.push(j.id);
      }
      if (ids.length) booked[it.missionId] = ids;
    }
  }
  res.status(200).json({ booked, cancelled: cancel.length - failed.length, failed });
}

function safe(s: string) { try { return JSON.parse(s); } catch { return undefined; } }
