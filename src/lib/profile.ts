import { getLocale } from '../paraglide/runtime.js';
import { m as msg } from '../paraglide/messages.js';
import type { Mission, PlaceDef } from './missions';

const DAY = 864e5;
const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** Frases simples, sem gráficos: o que foi feito e o que falta. */
export function summary(missions: Mission[], now: number): string[] {
  const done = missions.filter(m => m.status === 'done' && m.doneAt && !m.quit);
  const week = done.filter(m => now - m.doneAt! < 7 * DAY).length;
  const today = done.filter(m => m.doneAt! >= startOfDay(now)).length;
  const open = missions.filter(m => m.status !== 'done');
  const late = open.filter(m => m.due < now).length;

  const a = week
    ? `${n(week, 'missão concluída', 'missões concluídas')} nos últimos 7 dias${today ? `, ${today} hoje` : ''}.`
    : 'Nenhuma missão concluída nos últimos 7 dias.';
  const b = open.length
    ? `${n(open.length, 'em aberto', 'em aberto')}${late ? `, ${n(late, 'atrasada', 'atrasadas')}` : ''}.`
    : 'Nada em aberto.';
  return [a, b];
}

export type Day = { label: string; items: { id: string; title: string; place: string; time: string; quit?: boolean }[] };

export function dayLabel(t: number, now: number) {
  const diff = Math.round((startOfDay(now) - startOfDay(t)) / DAY);
  if (diff === 0) return msg.today();
  if (diff === 1) return msg.yesterday();
  return new Date(t).toLocaleDateString(getLocale(), { weekday: 'short', day: 'numeric', month: 'short' }).replace('.', '');
}

/** Diário: concluídas, mais recentes primeiro, agrupadas por dia. */
export function journal(missions: Mission[], places: PlaceDef[], now: number, limit = 50): Day[] {
  const done = missions.filter(m => m.status === 'done' && m.doneAt).sort((a, b) => b.doneAt! - a.doneAt!).slice(0, limit);
  const days: Day[] = [];
  for (const m of done) {
    const label = dayLabel(m.doneAt!, now);
    let day = days[days.length - 1];
    if (!day || day.label !== label) days.push((day = { label, items: [] }));
    day.items.push({
      id: m.id, title: m.title, quit: m.quit,
      place: places.find(p => p.id === m.placeId)?.name ?? '',
      time: new Date(m.doneAt!).toLocaleTimeString(getLocale(), { hour: '2-digit', minute: '2-digit' }),
    });
  }
  return days;
}

/** Bússola só faz sentido onde o aparelho anda com você e tem toque: celular, tablet, relógio.
 *  Computador, notebook e TV (ponteiro fino ou nenhum) abrem o perfil. */
export const compassCapable = () =>
  typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
