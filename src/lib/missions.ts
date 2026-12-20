import { m as msg } from '../paraglide/messages.js';
import { BASE_XP } from './xp.js';
import { dayLabel } from './dayLabel';

// Posição em metros (x leste, y norte) a partir de um ponto de origem. Hoje a minha posição é
// simulada; no GPS (fase 3) o mesmo modelo recebe latitude/longitude convertidas para metros.
// icon = desenho do ícone (atributo d de um <path>, Phosphor 256×256); color = cor do lugar em hex.
export type Place = { id: string; name: string; icon: string; color: string; x: number; y: number };
/** Lugar visto de onde eu estou agora. */
export type Located = Place & { bearing: number; distance: number };

export type Condition =
  | { kind: 'hours'; from: number; to: number }
  | { kind: 'weekdays'; days: number[] }
  | { kind: 'at'; placeId: string }
  | { kind: 'after'; missionId: string };

export type Mission = {
  id: string; title: string; notes: string;
  placeId: string | null; due: number;
  /** Hora de começar (missão programada: "academia às 15h"). Antes dela a missão fica agendada, fora da bússola e da trilha. Sem valor = vale já. */
  startAt?: number;
  conditions: Condition[]; status: 'open' | 'active' | 'done';
  doneAt?: number; // quando foi concluída; o perfil usa isto no diário
  /** Fechada por desistência (status 'done' + quit): não conta conquista nem dias seguidos. */
  quit?: boolean;
  /** 1 baixa, 2 média, 3 alta. Define quanto XP a missão vale. */
  priority: Priority;
  /** Posição na trilha do dia (1, 2, 3…). Sem valor = fora da trilha. */
  step?: number;
  xp?: number;     // XP ganho ao concluir (fica gravado: mudar a regra depois não mexe no passado)
};
export type Priority = 1 | 2 | 3;
export const PRIORITIES: { p: Priority; label: string; xp: number }[] = [
  { p: 1, get label() { return msg.prio_low(); }, xp: BASE_XP[1] }, { p: 2, get label() { return msg.prio_mid(); }, xp: BASE_XP[2] }, { p: 3, get label() { return msg.prio_high(); }, xp: BASE_XP[3] },
];
/** XP de uma missão concluída: base pela prioridade, +20% se foi dentro do prazo. */
export function xpFor(m: Pick<Mission, 'priority' | 'due'>, doneAt: number) {
  const base = PRIORITIES.find(x => x.p === m.priority)?.xp ?? 25;
  return Math.round(doneAt <= m.due ? base * 1.2 : base);
}

/** Lugar sem posição: nome, ícone (nome Phosphor + desenho) e cor. A posição vem do GPS ou do endereço. */
/** until: lugar "só de hoje" (parada rápida da trilha); some depois desse instante, se nenhuma missão aberta ainda o usa. */
export type PlaceDef = { id: string; name: string; iconName: string; icon: string; color: string; address?: string; until?: number };
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export type World = { missions: Mission[]; places: Located[]; now: Date };

/** Distância (m) a partir da qual conta como "cheguei". */
export const ARRIVED = 80;
/** Tempo parado dentro do raio de chegada antes de concluir sozinho: o GPS oscila e passar na porta não vale. */
export const DWELL = 8000;
/** Pior precisão (m) do GPS com que ainda dá para concluir sozinho: acima disso "cheguei" pode ser um palpite. */
export const AUTO_ACC = 50;
/** Abaixo disto o rumo até o lugar é só ruído do GPS: o ícone sai do aro e fica junto da seta. */
export const HERE = 25;
const wd = (d: number) => [msg.wd0, msg.wd1, msg.wd2, msg.wd3, msg.wd4, msg.wd5, msg.wd6][d]();

export function met(c: Condition, w: World): boolean {
  switch (c.kind) {
    case 'hours': {
      const h = w.now.getHours();
      return c.from <= c.to ? h >= c.from && h < c.to : h >= c.from || h < c.to;
    }
    case 'weekdays': return c.days.includes(w.now.getDay());
    case 'at': return (w.places.find(p => p.id === c.placeId)?.distance ?? Infinity) <= ARRIVED;
    case 'after': return w.missions.find(m => m.id === c.missionId)?.status === 'done';
  }
}

export function describe(c: Condition, w: World): string {
  switch (c.kind) {
    case 'hours': return msg.cond_hours({ from: c.from, to: c.to });
    case 'weekdays': return c.days.map(wd).join(', ');
    case 'at': return msg.cond_at({ name: w.places.find(p => p.id === c.placeId)?.name ?? '?' });
    case 'after': return msg.cond_after({ title: w.missions.find(m => m.id === c.missionId)?.title ?? '?' });
  }
}

export const locked = (m: Mission, w: World) => isScheduled(m, w.now.getTime()) || !m.conditions.every(c => met(c, w));

/** Até esta distância do lugar, desistir ainda vale metade do XP: você foi até lá. */
export const NEAR_QUIT = 150;
/** XP de desistir: metade do que valeria agora, só perto do objetivo (missão sem lugar não tem "perto"). */
export const quitXp = (m: Pick<Mission, 'priority' | 'due'>, distance: number | undefined, at: number) =>
  distance !== undefined && distance <= NEAR_QUIT ? Math.round(xpFor(m, at) / 2) : 0;

/** Primeira condição que ainda falta, em palavras ("Entre 8h e 18h"), para dizer por que a missão está bloqueada. */
export const missing = (m: Mission, w: World) => {
  if (isScheduled(m, w.now.getTime())) return msg.starts_at({ when: startText(m.startAt!, w.now.getTime()) });
  const c = m.conditions.find(c => !met(c, w)); return c ? describe(c, w) : '';
};
/** "Hoje, 15:00" / "Amanhã, 08:30": mesmo texto do resumo do prazo no formulário. */
export const startText = (t: number, now: number) => { const d = new Date(t); return `${dayLabel(t, now)}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/** Resumo das condições numa frase: "Libera seg, qua · 8h–18h · depois de “Pagar”". */
export function rulesSummary(cs: Condition[], w: World) {
  const p: string[] = [];
  for (const c of cs) {
    if (c.kind === 'weekdays') p.push(c.days.map(wd).join(', '));
    else if (c.kind === 'hours') p.push(`${c.from}h–${c.to}h`);
    else if (c.kind === 'after') p.push(msg.rules_after({ title: w.missions.find(m => m.id === c.missionId)?.title ?? '?' }));
    else p.push(msg.rules_at({ name: w.places.find(pl => pl.id === c.placeId)?.name ?? msg.rules_place() }));
  }
  return p.length ? msg.rules_lead({ rules: p.join(' · ') }) : '';
}

// Trilha do dia: a fila ordenada das missões que você quer fazer hoje. Só o primeiro passo livre fica ativo;
// concluir um puxa o próximo. Mora na própria missão (`step`), então não há segunda lista para ficar fora de sincronia.
export const trailOf = (ms: Mission[]) => ms.filter(m => m.step && m.status !== 'done').sort((a, b) => a.step! - b.step!);
export function trailAdd(ms: Mission[], m: Mission) { m.step = Math.max(0, ...ms.map(x => x.step ?? 0)) + 1; }
export function trailDrop(m: Mission) { delete m.step; }
/** Troca de lugar com o vizinho (dir -1 sobe, +1 desce). */
export function trailMove(ms: Mission[], m: Mission, dir: -1 | 1) {
  const t = trailOf(ms), i = t.indexOf(m), o = t[i + dir];
  if (i < 0 || !o) return;
  [m.step, o.step] = [o.step, m.step];
}
/** Próximo passo da trilha que dá para fazer agora (pula o que está esperando condição). */
export const trailNext = (ms: Mission[], w: World, not?: Mission) => trailOf(ms).find(m => m !== not && !locked(m, w));

/** Missões que a "conclusão ao chegar" pode fechar agora: dentro do raio do lugar, sem condição pendente e com o GPS confiável.
 *  Na trilha só vale a parada da vez (a primeira livre); chegar numa parada futura não pula as anteriores. */
export function arrivedNow(ms: Mission[], w: World, acc: number): Mission[] {
  if (!(acc <= AUTO_ACC)) return [];
  const head = trailNext(ms, w);
  return ms.filter(m => m.status !== 'done' && !!m.placeId && !locked(m, w) && (w.places.find(p => p.id === m.placeId)?.distance ?? Infinity) <= ARRIVED && (!m.step || m === head));
}

/** Ainda não chegou a hora de começar: a missão aparece só em Tarefas, com a hora. */
export const isScheduled = (m: Pick<Mission, 'startAt' | 'status'>, now: number) => m.status !== 'done' && m.startAt !== undefined && m.startAt > now;
/** A lista sem as agendadas: é o que a bússola, o mapa e a trilha enxergam. */
export const withoutScheduled = <T extends Pick<Mission, 'startAt' | 'status'>>(ms: T[], now: number) => ms.filter(m => !isScheduled(m, now));
/** Quanto falta (ms) para começar; 0 se já começou ou não tem hora. */
export const startsIn = (m: Pick<Mission, 'startAt'>, now: number) => Math.max(0, (m.startAt ?? 0) - now);

/** Fim do dia de `t` (23:59:59.999 local). */
export const endOfDay = (t: number) => new Date(t).setHours(23, 59, 59, 999);
/** Lugares "só de hoje" vencidos e sem missão aberta saem da lista. */
export const purgeToday = (defs: PlaceDef[], ms: Mission[], now: number) =>
  defs.filter(d => !d.until || d.until >= now || ms.some(m => m.placeId === d.id && m.status !== 'done'));

/** Tempo restante → abertura do arco em graus. Raiz: a última hora ainda fica visível. */
export function arcSpan(due: number, now: number) {
  const hours = Math.max(0, (due - now) / 3.6e6);
  return 4 + 17 * Math.sqrt(Math.min(hours, 12) / 12);
}

export function timeLeft(due: number, now: number) {
  const min = Math.ceil(Math.abs(due - now) / 6e4);
  const t = min < 60 ? msg.t_min({ n: min })
    : min < 1440 ? (min % 60 ? msg.t_hm({ h: Math.floor(min / 60), m: min % 60 }) : msg.t_h({ h: Math.floor(min / 60) }))
    : msg.t_d({ n: Math.floor(min / 1440) });
  return due < now ? msg.t_late({ t }) : t;
}

/** Perto o bastante do lugar para o app avisar "já pode começar" (m). Maior que ARRIVED: é um aviso, não uma chegada. */
export const NEAR_START = 300;
/** Passada esta janela da hora marcada, o aviso 'é hora' já não serve (ex.: reabriu o app à noite): não repete. */
const START_WINDOW = 30 * 60e3;
export type StartAlert = { m: Mission; kind: 'start' | 'near' };
/** Avisos de missão programada com o app aberto: um "é hora" quando startAt chega e um "perto" quando, já na hora,
 *  você chega perto do lugar. `seen` guarda o que já foi dito ('id:start' / 'id:near') para não repetir a cada tick. */
export function startAlerts(ms: Mission[], w: World, seen: Set<string>): StartAlert[] {
  const t = w.now.getTime(), out: StartAlert[] = [];
  for (const m of ms) {
    if (m.status === 'done' || m.startAt === undefined || m.startAt > t) continue;
    const dist = m.placeId ? w.places.find(p => p.id === m.placeId)?.distance : undefined;
    if (dist !== undefined && dist <= NEAR_START) {
      // Já está perto na hora: um aviso só ("perto"), sem o "é hora" antes dele.
      seen.add(`${m.id}:start`);
      if (!seen.has(`${m.id}:near`)) { seen.add(`${m.id}:near`); out.push({ m, kind: 'near' }); }
    } else if (!seen.has(`${m.id}:start`)) { seen.add(`${m.id}:start`); if (t - m.startAt <= START_WINDOW) out.push({ m, kind: 'start' }); }
  }
  return out;
}
