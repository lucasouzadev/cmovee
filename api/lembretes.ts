// Agenda e cancela lembretes de prazo pelo Resend. Sem banco: o Resend guarda os envios agendados.
// A chave vem de RESEND_API_KEY (segredo da Vercel); nunca vai para o código nem para o navegador.
import { emailFor, slots, validEmail, type Item } from '../src/lib/reminders';

type Req = { method?: string; headers: Record<string, string | string[] | undefined>; body?: unknown };
type Res = { status(n: number): Res; json(v: unknown): void; setHeader(k: string, v: string): void };

const FROM = 'Cmovee <contato@ponto.club>';
const ALLOWED = [/^https:\/\/cmovee\.ponto\.club$/, /^https:\/\/cmovee[\w-]*\.vercel\.app$/, /^http:\/\/localhost:\d+$/];
const MAX_ITEMS = 20;

export default async function handler(req: Req, res: Res) {
  res.setHeader('Cache-Control', 'no-store');
  const origin = String(req.headers.origin ?? '');
  if (req.method !== 'POST' || !ALLOWED.some(r => r.test(origin))) return res.status(405).json({ error: 'método ou origem não permitidos' });
  const key = process.env.RESEND_API_KEY;
  if (!key) return res.status(503).json({ error: 'lembretes ainda não configurados' });

  const b = (typeof req.body === 'string' ? safe(req.body) : req.body) as { email?: string; items?: Item[]; cancel?: string[] } | undefined;
  const call = (path: string, init: { body?: unknown; idem?: string } = {}) => fetch(`https://api.resend.com${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.idem ? { 'Idempotency-Key': init.idem } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });

  // Cancelar: ids de e-mails agendados antes (só ids do formato do Resend).
  const cancel = Array.isArray(b?.cancel) ? b!.cancel.filter(id => /^[\w-]{20,64}$/.test(id)).slice(0, 80) : [];
  await Promise.all(cancel.map(id => call(`/emails/${id}/cancel`).catch(() => null)));

  // Agendar.
  const email = String(b?.email ?? '').trim();
  const items = Array.isArray(b?.items) ? b!.items.slice(0, MAX_ITEMS) : [];
  const booked: Record<string, string[]> = {};
  if (items.length) {
    if (!validEmail(email)) return res.status(400).json({ error: 'e-mail inválido' });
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
  res.status(200).json({ booked, cancelled: cancel.length });
}

function safe(s: string) { try { return JSON.parse(s); } catch { return undefined; } }
