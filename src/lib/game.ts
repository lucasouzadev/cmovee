import { m as msg } from '../paraglide/messages.js';
import { PRIORITIES, type Mission, type PlaceDef } from './missions.js';
import { missedXp } from './xp.js';

// Camada de jogo: XP vem das missões concluídas (cada uma guarda o seu `xp`), nível vem do XP total.
const DAY = 864e5;
const dayOf = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** XP para sair do nível n e chegar ao n+1: cresce devagar (100, 150, 200…), então subir nunca trava. */
export const stepXp = (level: number) => 100 + 50 * (level - 1);

export function levelOf(total: number) {
  let level = 1, left = total;
  while (left >= stepXp(level)) { left -= stepXp(level); level++; }
  return { level, into: left, need: stepXp(level), progress: left / stepXp(level) };
}

const TITLES: [number, () => string][] = [[1, msg.title_recruit], [3, msg.title_scout], [6, msg.title_explorer], [10, msg.title_pioneer], [15, msg.title_cartographer], [21, msg.title_legend]];
export const titleOf = (level: number) => [...TITLES].reverse().find(([l]) => level >= l)![1]();

/** Concluídas de verdade (desistências ficam de fora de conquistas e dias seguidos). */
export const done = (ms: Mission[]) => ms.filter(m => m.status === 'done' && m.doneAt && !m.quit);
/** Tudo que fechou e pode ter dado XP (inclui desistência perto do objetivo). */
export const closed = (ms: Mission[]) => ms.filter(m => m.status === 'done' && m.doneAt);
export const totalXp = (ms: Mission[], now = Date.now()) => ledger(ms, now).total;

export { missedXp };

/** Início (XP total) do nível em que `total` está. */
const floorOf = (total: number) => total - levelOf(total).into;

/**
 * Livro de XP, refeito do histórico (nada guardado à parte, como as conquistas):
 * ganhos na hora de concluir, perdas na hora do prazo de cada missão que venceu sem estar concluída.
 * A perda nunca desce de nível: para no começo do nível em que você está naquele momento.
 */
export function ledger(ms: Mission[], now: number) {
  const ev: [number, number][] = [];   // [quando, +ganho | -perda]; perda depois de ganho no mesmo instante
  for (const m of ms) {
    if (m.status === 'done' && m.doneAt) ev.push([m.doneAt, m.xp ?? 0]);
    const late = m.status === 'done' && m.doneAt ? m.doneAt > m.due : true;
    if (late && m.due <= now) ev.push([m.due, -missedXp(m)]);
  }
  ev.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  let total = 0, lost = 0;
  for (const [, v] of ev) {
    if (v >= 0) { total += v; continue; }
    const next = Math.max(floorOf(total), total + v);
    lost += total - next; total = next;
  }
  return { total, lost };
}

/** Dias seguidos com pelo menos uma missão concluída. `current` conta até hoje (ou ontem, se hoje ainda não teve). */
export function streak(ms: Mission[], now: number) {
  const days = [...new Set(done(ms).map(m => dayOf(m.doneAt!)))].sort((a, b) => a - b);
  let best = 0, run = 0, prev = -Infinity;
  for (const d of days) { run = Math.round((d - prev) / DAY) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = d; }
  const today = dayOf(now), last = days[days.length - 1];
  const current = last === today || last === today - DAY ? run : 0;
  return { current, best };
}

/** XP de cada um dos últimos 7 dias, do mais antigo (índice 0) para hoje (6). */
export function week(ms: Mission[], now: number) {
  const today = dayOf(now), out = Array(7).fill(0) as number[];
  for (const m of closed(ms)) {
    const i = 6 - Math.round((today - dayOf(m.doneAt!)) / DAY);
    if (i >= 0 && i < 7) out[i] += m.xp ?? 0;
  }
  return out;
}

export type Badge = { id: string; name: string; hint: string; got: boolean; icon: string };

/** Conquistas: todas calculadas do histórico, nada guardado à parte (não dá para ficarem fora de sincronia). */
export function badges(ms: Mission[], places: PlaceDef[], now: number): Badge[] {
  const d = done(ms);
  const perDay = new Map<number, number>();
  for (const m of d) perDay.set(dayOf(m.doneAt!), (perDay.get(dayOf(m.doneAt!)) ?? 0) + 1);
  const hour = (m: Mission) => new Date(m.doneAt!).getHours();
  const s = streak(ms, now);
  const list: [string, string, string, boolean, string][] = [
    ['first', msg.b_first(), msg.b_first_hint(), d.length >= 1, 'footprints'],
    ['ten', msg.b_ten(), msg.b_ten_hint(), d.length >= 10, 'medal'],
    ['fifty', msg.b_fifty(), msg.b_fifty_hint(), d.length >= 50, 'crown'],
    ['streak3', msg.b_streak3(), msg.b_streak3_hint(), s.best >= 3, 'fire'],
    ['streak7', msg.b_streak7(), msg.b_streak7_hint(), s.best >= 7, 'calendar-check'],
    ['busy', msg.b_busy(), msg.b_busy_hint(), [...perDay.values()].some(n => n >= 5), 'lightning'],
    ['hard', msg.b_hard(), msg.b_hard_hint(), d.filter(m => m.priority === 3).length >= 5, 'mountains'],
    ['ontime', msg.b_ontime(), msg.b_ontime_hint(), d.filter(m => m.doneAt! <= m.due).length >= 10, 'timer'],
    ['early', msg.b_early(), msg.b_early_hint(), d.some(m => hour(m) < 8 && hour(m) >= 4), 'sun-horizon'],
    ['night', msg.b_night(), msg.b_night_hint(), d.some(m => hour(m) >= 22 || hour(m) < 4), 'moon-stars'],
    ['map', msg.b_map(), msg.b_map_hint(), places.length >= 5, 'map-trifold'],
  ];
  return list.map(([id, name, hint, got, icon]) => ({ id, name, hint, got, icon }));
}
