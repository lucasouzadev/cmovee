// Fala com api/lembretes.ts: agenda o que falta e cancela o que mudou. Falhou? Não muda nada, tenta na próxima.
import { plan, type Booked, type Item } from './reminders';

export async function syncReminders(email: string, items: Item[], booked: Booked, post: typeof fetch = fetch): Promise<Booked | null> {
  const { schedule, cancel, keep } = plan(email ? items : [], booked);
  if (!schedule.length && !cancel.length) return null;
  try {
    const r = await post('/api/lembretes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, items: schedule, cancel }) });
    if (!r.ok) return null;
    const j = (await r.json()) as { booked?: Record<string, string[]> };
    const out: Booked = { ...keep };
    for (const it of schedule) { const ids = j.booked?.[it.missionId]; if (ids?.length) out[it.missionId] = { due: it.due, ids }; }
    return out;
  } catch { return null; }
}
