// Fala com api/lembretes.ts: agenda o que falta e cancela o que mudou. Falhou? Não muda nada, tenta na próxima.
import { getLocale } from '../paraglide/runtime.js';
import { track } from './observability/analytics';
import { contentSig, plan, RESEND_ID, type Booked, type EventInfo, type EventKind, type Item } from './reminders';

/** Idioma e fuso de quem usa: o servidor escreve o e-mail e a hora neles. */
export type Loc = { lang: string; tz: string };
const here = (): Loc => ({ lang: getLocale(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
/** Quantos cancelamentos o servidor aceita por pedido (MAX_CANCEL em api/lembretes.ts). */
const CANCEL_PER_CALL = 30;

/** `owed` = ids cujo cancelamento o Resend recusou antes: entram de novo no pedido até valerem. Devolve o que está agendado e o que ainda se deve cancelar. */
export async function syncReminders(email: string, proof: string, items: Item[], booked: Booked, post: typeof fetch = fetch, owed: string[] = [], loc: Loc = here()): Promise<{ booked: Booked; owed: string[] } | null> {
  const { schedule, cancel, keep } = plan(email ? items : [], booked);
  // Id fora do formato o servidor descarta sem dizer: filtrar antes de fatiar, senão ele ocupa vaga e fica preso em `owed`.
  const all = [...new Set([...cancel, ...owed])].filter(id => RESEND_ID.test(id));
  if (!schedule.length && !all.length && JSON.stringify(keep) === JSON.stringify(booked)) return null;
  if (!schedule.length && !all.length) return { booked: keep, owed: [] };
  try {
    const r = await post('/api/lembretes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, proof, items: schedule, cancel: all, ...loc }) });
    if (schedule.length) track('reminder_scheduled', { ok: r.ok, missions: schedule.length });
    if (!r.ok) return null;
    const j = (await r.json()) as { booked?: Record<string, string[]>; failed?: string[] };
    const out: Booked = { ...keep };
    for (const it of schedule) { const ids = j.booked?.[it.missionId]; if (ids?.length) out[it.missionId] = { due: it.due, start: it.startAt, ids, gen: it.gen ?? 0, sig: contentSig(it) }; }
    // Só o que o servidor tentou (os primeiros 30) e falhou, mais o que nem coube nesse pedido, continua devido.
    const failed = new Set(j.failed ?? []);
    return { booked: out, owed: all.filter((id, i) => failed.has(id) || i >= CANCEL_PER_CALL) };
  } catch {
    if (schedule.length) track('reminder_scheduled', { ok: false, missions: schedule.length });
    return null;
  }
}

const send = async (body: unknown, post: typeof fetch) => {
  try {
    const r = await post('/api/lembretes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: r.ok, data: (await r.json().catch(() => ({}))) as Record<string, string> };
  } catch { return { ok: false, data: {} as Record<string, string> }; }
};
/** Pede o e-mail com o link de confirmação. */
export const askConfirmation = async (email: string, post: typeof fetch = fetch, loc: Loc = here()) => (await send({ action: 'confirm', email, ...loc }, post)).ok;
/** Troca o token do link pela prova daquele e-mail. */
export async function confirmToken(token: string, post: typeof fetch = fetch) {
  const r = await send({ action: 'verify', token }, post);
  return r.ok && r.data.email && r.data.proof ? { email: r.data.email, proof: r.data.proof } : null;
}
/** Avisa por e-mail um acontecimento (ligou/desligou a conclusão automática, concluiu, desistiu, trilha pendente). Falhar não muda nada no app. */
export const notifyEvent = async (email: string, proof: string, kind: EventKind, info: EventInfo = {}, ref = '', post: typeof fetch = fetch, loc: Loc = here()) =>
  (await send({ action: 'event', email, proof, kind, ref, ...info, ...loc }, post)).ok;
