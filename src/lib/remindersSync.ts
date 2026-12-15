// Fala com api/lembretes.ts: agenda o que falta e cancela o que mudou. Falhou? Não muda nada, tenta na próxima.
import { plan, type Booked, type EventInfo, type EventKind, type Item } from './reminders';

/** `owed` = ids cujo cancelamento o Resend recusou antes: entram de novo no pedido até valerem. Devolve o que está agendado e o que ainda se deve cancelar. */
export async function syncReminders(email: string, proof: string, items: Item[], booked: Booked, post: typeof fetch = fetch, owed: string[] = []): Promise<{ booked: Booked; owed: string[] } | null> {
  const { schedule, cancel, keep } = plan(email ? items : [], booked);
  const all = [...new Set([...cancel, ...owed])];
  if (!schedule.length && !all.length) return null;
  try {
    const r = await post('/api/lembretes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, proof, items: schedule, cancel: all }) });
    if (!r.ok) return null;
    const j = (await r.json()) as { booked?: Record<string, string[]>; failed?: string[] };
    const out: Booked = { ...keep };
    for (const it of schedule) { const ids = j.booked?.[it.missionId]; if (ids?.length) out[it.missionId] = { due: it.due, ids }; }
    // Só o que o servidor tentou (os primeiros 30) e falhou, mais o que nem coube nesse pedido, continua devido.
    const failed = new Set(j.failed ?? []);
    return { booked: out, owed: all.filter((id, i) => failed.has(id) || i >= 30) };
  } catch { return null; }
}

const send = async (body: unknown, post: typeof fetch) => {
  try {
    const r = await post('/api/lembretes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: r.ok, data: (await r.json().catch(() => ({}))) as Record<string, string> };
  } catch { return { ok: false, data: {} as Record<string, string> }; }
};
/** Pede o e-mail com o link de confirmação. */
export const askConfirmation = async (email: string, post: typeof fetch = fetch) => (await send({ action: 'confirm', email }, post)).ok;
/** Troca o token do link pela prova daquele e-mail. */
export async function confirmToken(token: string, post: typeof fetch = fetch) {
  const r = await send({ action: 'verify', token }, post);
  return r.ok && r.data.email && r.data.proof ? { email: r.data.email, proof: r.data.proof } : null;
}
/** Avisa por e-mail um acontecimento (ligou/desligou a conclusão automática, concluiu, desistiu, trilha pendente). Falhar não muda nada no app. */
export const notifyEvent = async (email: string, proof: string, kind: EventKind, info: EventInfo = {}, ref = '', post: typeof fetch = fetch) =>
  (await send({ action: 'event', email, proof, kind, ref, ...info }, post)).ok;
