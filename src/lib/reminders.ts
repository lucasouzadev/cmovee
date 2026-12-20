// Lembretes por e-mail: a parte pura (quando enviar, o que dizer). O envio em si fica em api/lembretes.ts.
//
// Dois avisos por missão: 1 h antes do prazo ("vence em 1 h") e na hora ("venceu", com o XP que se perde).
// O Resend agenda o envio por conta própria (scheduled_at, até 30 dias à frente), então não precisamos de
// servidor ligado nem de banco: o app só pede o agendamento e guarda os ids para poder cancelar.
import type { Mission } from './missions.js';
import { missedXp } from './xp.js';

export const LEAD = 3600e3;
/** O Resend só agenda até 30 dias; ficamos 1 dia abaixo. O resto entra quando o app abrir de novo. */
export const HORIZON = 29 * 864e5;
const MIN = 60e3;

export type Kind = 'start' | 'soon' | 'late';
export type Slot = { kind: Kind; at: number };
/** `gen` sobe a cada cancelamento da missão: entra na chave de idempotência, então remarcar cria e-mails novos
 *  em vez de o Resend devolver os ids dos que acabaram de ser cancelados. */
export type Item = { missionId: string; title: string; due: number; startAt?: number; place?: string; priority: 1 | 2 | 3; gen?: number };
/** Formato dos ids do Resend: o que não casa nem vai ao servidor nem é aceito por ele. */
export const RESEND_ID = /^[\w-]{20,64}$/;

/** Quando mandar para um prazo: só o que ainda está no futuro (≥ 1 min) e dentro do horizonte do Resend. */
export function slots(due: number, now: number, startAt?: number): Slot[] {
  const out: Slot[] = [];
  // Início programado: um aviso na hora de começar (só se vier antes do prazo). O e-mail não sabe onde você está: só diz que chegou a hora.
  const begin = startAt !== undefined && startAt < due ? [{ kind: 'start' as const, at: startAt }] : [];
  for (const s of [...begin, { kind: 'soon' as const, at: due - LEAD }, { kind: 'late' as const, at: due }])
    if (s.at >= now + MIN && s.at <= now + HORIZON) out.push(s);
  return out;
}

/** Missões que merecem lembrete: abertas ou em andamento, com prazo ainda por vir. */
export function pending(ms: Mission[], names: (id: string | null) => string | undefined, now: number): Item[] {
  return ms.filter(m => m.status !== 'done' && m.due > now && slots(m.due, now, m.startAt).length)
    .map(m => ({ missionId: m.id, title: m.title, due: m.due, startAt: m.startAt, place: names(m.placeId), priority: m.priority }));
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/** Idiomas do e-mail. O servidor não usa o paraglide (api/ não importa src/paraglide), então os textos ficam aqui. */
export type Lang = 'pt-BR' | 'en' | 'es';
export const LANGS: Lang[] = ['pt-BR', 'en', 'es'];
export const toLang = (v: unknown): Lang => (LANGS.includes(v as Lang) ? (v as Lang) : 'pt-BR');
/** Fuso IANA aceito pelo Intl; o que não for vira o de São Paulo. */
export const toTz = (v: unknown) => {
  if (typeof v !== 'string' || v.length > 64) return 'America/Sao_Paulo';
  try { new Intl.DateTimeFormat('en', { timeZone: v }); return v; } catch { return 'America/Sao_Paulo'; }
};

type Tx = {
  open: string; stop: string;
  start: (t: string) => string; startBody: (hour: string, place: string) => string;
  soon: (t: string) => string; late: (t: string) => string;
  soonBody: (hour: string, place: string) => string; lateBody: (hour: string, place: string, xp: number) => string;
  autoOn: [string, string]; autoOff: [string, string];
  done: (t: string) => string; doneBody: (auto: boolean, place: string, xp: number) => string;
  quit: (t: string) => string; quitBody: (place: string, xp: number) => string;
  pending: (left: number) => string; pendingBody: (next: string) => string;
  confirm: { subject: string; title: string; body: string; button: string; text: string; note: string };
};
const TX: Record<Lang, Tx> = {
  'pt-BR': {
    open: 'Abrir o Cmovee', stop: 'Para parar de receber, apague o e-mail no seu Perfil.',
    start: t => `Hora de começar: ${t}`, startBody: (h, p) => `Sua missão está programada para ${h}${p ? `, em ${p}` : ''}. Ela já está liberada no app.`,
    soon: t => `Vence em 1 hora: ${t}`, late: t => `Prazo vencido: ${t}`,
    soonBody: (h, p) => `Sua missão vence às ${h}${p ? `, em ${p}` : ''}. Concluir a tempo dá +20% de XP.`,
    lateBody: (h, p, xp) => `O prazo era ${h}${p ? `, em ${p}` : ''}. Você perde ${xp} XP, mas ainda pode concluir a missão.`,
    autoOn: ['Conclusão automática ligada', 'Agora a missão com lugar é concluída quando você chega e fica alguns segundos. Isso vale com o app aberto. Você pode desligar no Perfil, e os avisos desta opção seguem o mesmo e-mail.'],
    autoOff: ['Conclusão automática desligada', 'Voltou a valer o botão Concluir. Você pode ligar de novo no Perfil quando quiser.'],
    done: t => `Missão concluída: ${t}`, doneBody: (a, p, xp) => `${a ? 'Concluída ao chegar' : 'Concluída'}${p ? ` em ${p}` : ''}${xp ? `, +${xp} XP` : ''}.`,
    quit: t => `Você desistiu: ${t}`, quitBody: (p, xp) => `A missão foi encerrada${p ? ` em ${p}` : ''}${xp ? `, +${xp} XP (metade, por estar perto)` : ', sem XP'}.`,
    pending: n => `Trilha pendente: ${n === 1 ? 'falta 1 parada' : `faltam ${n} paradas`}`,
    pendingBody: next => `${next ? `A próxima é ${next}. ` : ''}A trilha só fecha quando todas as paradas forem concluídas.`,
    confirm: { subject: 'Confirme seu e-mail no Cmovee', title: 'Confirme seu e-mail', body: 'Toque no botão para ativar os lembretes de prazo do Cmovee.', button: 'Confirmar e-mail',
      text: 'Toque no link para ativar os lembretes de prazo:', note: 'O link vale por 48 horas. Se não foi você, ignore este e-mail: nada será enviado.' },
  },
  en: {
    open: 'Open Cmovee', stop: 'To stop receiving these, remove your e-mail in your Profile.',
    start: t => `Time to start: ${t}`, startBody: (h, p) => `Your mission is scheduled for ${h}${p ? `, at ${p}` : ''}. It is now unlocked in the app.`,
    soon: t => `Due in 1 hour: ${t}`, late: t => `Deadline passed: ${t}`,
    soonBody: (h, p) => `Your mission is due at ${h}${p ? `, at ${p}` : ''}. Finishing on time gives +20% XP.`,
    lateBody: (h, p, xp) => `It was due at ${h}${p ? `, at ${p}` : ''}. You lose ${xp} XP, but you can still complete the mission.`,
    autoOn: ['Auto-complete on', 'A mission with a place now completes when you arrive and stay a few seconds. This works with the app open. You can turn it off in your Profile; notices about it go to this same e-mail.'],
    autoOff: ['Auto-complete off', 'The Complete button is back. You can turn it on again in your Profile anytime.'],
    done: t => `Mission complete: ${t}`, doneBody: (a, p, xp) => `${a ? 'Completed on arrival' : 'Completed'}${p ? ` at ${p}` : ''}${xp ? `, +${xp} XP` : ''}.`,
    quit: t => `You gave up: ${t}`, quitBody: (p, xp) => `The mission was closed${p ? ` at ${p}` : ''}${xp ? `, +${xp} XP (half, for being close)` : ', no XP'}.`,
    pending: n => `Trail pending: ${n === 1 ? '1 stop left' : `${n} stops left`}`,
    pendingBody: next => `${next ? `Next is ${next}. ` : ''}The trail only closes when every stop is done.`,
    confirm: { subject: 'Confirm your e-mail on Cmovee', title: 'Confirm your e-mail', body: 'Tap the button to turn on Cmovee deadline reminders.', button: 'Confirm e-mail',
      text: 'Tap the link to turn on deadline reminders:', note: 'The link is valid for 48 hours. If this wasn’t you, ignore this e-mail: nothing will be sent.' },
  },
  es: {
    open: 'Abrir Cmovee', stop: 'Para dejar de recibirlos, borra el correo en tu Perfil.',
    start: t => `Hora de empezar: ${t}`, startBody: (h, p) => `Tu misión está programada para las ${h}${p ? `, en ${p}` : ''}. Ya está liberada en la app.`,
    soon: t => `Vence en 1 hora: ${t}`, late: t => `Plazo vencido: ${t}`,
    soonBody: (h, p) => `Tu misión vence a las ${h}${p ? `, en ${p}` : ''}. Terminar a tiempo da +20% de XP.`,
    lateBody: (h, p, xp) => `El plazo era a las ${h}${p ? `, en ${p}` : ''}. Pierdes ${xp} XP, pero aún puedes completar la misión.`,
    autoOn: ['Finalización automática activada', 'Ahora la misión con lugar se completa cuando llegas y te quedas unos segundos. Funciona con la app abierta. Puedes desactivarla en tu Perfil; los avisos de esta opción van a este mismo correo.'],
    autoOff: ['Finalización automática desactivada', 'Vuelve a valer el botón Completar. Puedes activarla de nuevo en tu Perfil cuando quieras.'],
    done: t => `Misión completada: ${t}`, doneBody: (a, p, xp) => `${a ? 'Completada al llegar' : 'Completada'}${p ? ` en ${p}` : ''}${xp ? `, +${xp} XP` : ''}.`,
    quit: t => `Desististe: ${t}`, quitBody: (p, xp) => `La misión se cerró${p ? ` en ${p}` : ''}${xp ? `, +${xp} XP (la mitad, por estar cerca)` : ', sin XP'}.`,
    pending: n => `Ruta pendiente: ${n === 1 ? 'falta 1 parada' : `faltan ${n} paradas`}`,
    pendingBody: next => `${next ? `La próxima es ${next}. ` : ''}La ruta solo se cierra cuando todas las paradas estén completadas.`,
    confirm: { subject: 'Confirma tu correo en Cmovee', title: 'Confirma tu correo', body: 'Toca el botón para activar los recordatorios de plazo de Cmovee.', button: 'Confirmar correo',
      text: 'Toca el enlace para activar los recordatorios de plazo:', note: 'El enlace vale por 48 horas. Si no fuiste tú, ignora este correo: no se enviará nada.' },
  },
};

/** Corpo comum (texto e HTML) dos avisos: título, frase, link do app e como parar. */
function wrap(headline: string, body: string, lang: Lang) {
  const t = TX[lang];
  const text = `${headline}\n\n${body}\n\nCmovee · https://cmovee.ponto.club\n${t.stop}`;
  const html = `<div style="font-family:-apple-system,Segoe UI,sans-serif;max-width:440px;margin:0 auto;padding:24px;color:#111">`
    + `<h2 style="margin:0 0 12px;font-size:20px">${esc(headline)}</h2><p style="margin:0 0 20px;font-size:16px;line-height:1.5">${esc(body)}</p>`
    + `<p style="margin:0;font-size:14px"><a href="https://cmovee.ponto.club">${esc(t.open)}</a></p>`
    + `<p style="margin:24px 0 0;font-size:12px;color:#777">${esc(t.stop)}</p></div>`;
  return { subject: headline, text, html };
}

export function emailFor(kind: Kind, it: Pick<Item, 'title' | 'place' | 'priority' | 'due' | 'startAt'>, tz = 'America/Sao_Paulo', lang: Lang = 'pt-BR') {
  const t = TX[lang];
  const title = clip(it.title.replace(/\s+/g, ' ').trim(), 80), place = it.place ? clip(it.place.trim(), 40) : '';
  const fmt = (v: number) => new Intl.DateTimeFormat(lang, { hour: 'numeric', minute: '2-digit', timeZone: tz }).format(v);
  const hour = fmt(it.due);
  if (kind === 'start') return wrap(t.start(title), t.startBody(fmt((it as { startAt?: number }).startAt ?? it.due), place), lang);
  return kind === 'soon' ? wrap(t.soon(title), t.soonBody(hour, place), lang) : wrap(t.late(title), t.lateBody(hour, place, missedXp(it)), lang);
}

/** Avisos de acontecimento (na hora, sem agendar): a opção de conclusão automática ligada/desligada e o que aconteceu com a missão.
 *  Atraso já tem o seu aviso agendado (`late`); pendência é a trilha ainda com paradas faltando. */
export type EventKind = 'auto_on' | 'auto_off' | 'done' | 'quit' | 'pending';
export const EVENT_KINDS: EventKind[] = ['auto_on', 'auto_off', 'done', 'quit', 'pending'];
export type EventInfo = { title?: string; place?: string; xp?: number; left?: number; next?: string; auto?: boolean };

export function eventEmail(kind: EventKind, info: EventInfo = {}, lang: Lang = 'pt-BR') {
  const t = TX[lang];
  const title = clip((info.title ?? '').replace(/\s+/g, ' ').trim(), 80), place = info.place ? clip(info.place.trim(), 40) : '';
  const xp = Number.isFinite(info.xp) ? Math.max(0, Math.round(info.xp!)) : 0;
  const left = Number.isFinite(info.left) ? Math.max(0, Math.round(info.left!)) : 0;
  const next = info.next ? clip(info.next.replace(/\s+/g, ' ').trim(), 80) : '';
  switch (kind) {
    case 'auto_on': return wrap(...t.autoOn, lang);
    case 'auto_off': return wrap(...t.autoOff, lang);
    case 'done': return wrap(t.done(title), t.doneBody(info.auto === true, place, xp), lang);
    case 'quit': return wrap(t.quit(title), t.quitBody(place, xp), lang);
    case 'pending': return wrap(t.pending(left), t.pendingBody(next), lang);
  }
}

/** E-mail com o link de confirmação (o endereço só recebe lembretes depois de abrir o link). */
export function confirmEmail(link: string, lang: Lang = 'pt-BR') {
  const c = TX[lang].confirm;
  const text = `${c.text}\n\n${link}\n\n${c.note}`;
  const html = `<div style="font-family:-apple-system,Segoe UI,sans-serif;max-width:440px;margin:0 auto;padding:24px;color:#111">`
    + `<h2 style="margin:0 0 12px;font-size:20px">${esc(c.title)}</h2>`
    + `<p style="margin:0 0 20px;font-size:16px;line-height:1.5">${esc(c.body)}</p>`
    + `<p style="margin:0 0 24px"><a href="${esc(link)}" style="display:inline-block;padding:12px 22px;border-radius:24px;background:#ffd60a;color:#111;font-weight:600;text-decoration:none">${esc(c.button)}</a></p>`
    + `<p style="margin:0;font-size:12px;color:#777">${esc(c.note)}</p></div>`;
  return { subject: c.subject, text, html };
}

export const validEmail = (s: string) => s.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);

/** Ids de e-mail agendados por missão, guardados no aparelho para poder cancelar.
 *  `sig` resume o que o e-mail diz (título, lugar, prioridade): mudou, refaz. `gen` sobe a cada cancelamento.
 *  Entrada sem ids é uma marca: guarda a geração depois de cancelar, para remarcar não repetir a chave antiga. */
export type Booked = Record<string, { due: number; start?: number; ids: string[]; gen?: number; sig?: string }>;

/** Resumo curto (FNV-1a) do conteúdo do lembrete; igual no navegador e no servidor. */
export function contentSig(it: Pick<Item, 'title' | 'place' | 'priority'>) {
  let h = 0x811c9dc5;
  for (const ch of JSON.stringify([it.title, it.place ?? '', it.priority])) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
  return (h >>> 0).toString(36);
}

/** O que fazer para o aparelho ficar em dia: agendar o que falta e cancelar o que mudou ou acabou. */
export function plan(items: Item[], booked: Booked, now = Date.now()) {
  const live = new Map(items.map(i => [i.missionId, i]));
  const cancel: string[] = [], keep: Booked = {};
  for (const [id, b] of Object.entries(booked)) {
    const it = live.get(id);
    if (b.ids.length && it && it.due === b.due && it.startAt === b.start && b.sig === contentSig(it)) { keep[id] = b; continue; }
    cancel.push(...b.ids);
    // A marca vive enquanto a missão existe ou o prazo antigo ainda pode voltar (desfazer a conclusão).
    if (it || b.due > now) keep[id] = { due: b.due, start: b.start, ids: [], gen: (b.gen ?? 0) + (b.ids.length ? 1 : 0), sig: b.sig };
  }
  const schedule = items.filter(i => !keep[i.missionId]?.ids.length).map(i => ({ ...i, gen: keep[i.missionId]?.gen ?? 0 }));
  return { schedule, cancel, keep };
}
