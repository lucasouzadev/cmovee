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

export type Kind = 'soon' | 'late';
export type Slot = { kind: Kind; at: number };
/** `gen` sobe a cada cancelamento da missão: entra na chave de idempotência, então remarcar cria e-mails novos
 *  em vez de o Resend devolver os ids dos que acabaram de ser cancelados. */
export type Item = { missionId: string; title: string; due: number; place?: string; priority: 1 | 2 | 3; gen?: number };
/** Formato dos ids do Resend: o que não casa nem vai ao servidor nem é aceito por ele. */
export const RESEND_ID = /^[\w-]{20,64}$/;

/** Quando mandar para um prazo: só o que ainda está no futuro (≥ 1 min) e dentro do horizonte do Resend. */
export function slots(due: number, now: number): Slot[] {
  const out: Slot[] = [];
  for (const s of [{ kind: 'soon' as const, at: due - LEAD }, { kind: 'late' as const, at: due }])
    if (s.at >= now + MIN && s.at <= now + HORIZON) out.push(s);
  return out;
}

/** Missões que merecem lembrete: abertas ou em andamento, com prazo ainda por vir. */
export function pending(ms: Mission[], names: (id: string | null) => string | undefined, now: number): Item[] {
  return ms.filter(m => m.status !== 'done' && m.due > now && slots(m.due, now).length)
    .map(m => ({ missionId: m.id, title: m.title, due: m.due, place: names(m.placeId), priority: m.priority }));
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

export function emailFor(kind: Kind, it: Pick<Item, 'title' | 'place' | 'priority' | 'due'>, tz = 'America/Sao_Paulo') {
  const title = clip(it.title.replace(/\s+/g, ' ').trim(), 80), place = it.place ? clip(it.place.trim(), 40) : '';
  const hour = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: tz }).format(it.due);
  const xp = missedXp(it);
  const headline = kind === 'soon' ? `Vence em 1 hora: ${title}` : `Prazo vencido: ${title}`;
  const body = kind === 'soon'
    ? `Sua missão vence às ${hour}${place ? `, em ${place}` : ''}. Concluir a tempo dá +20% de XP.`
    : `O prazo era ${hour}${place ? `, em ${place}` : ''}. Você perde ${xp} XP, mas ainda pode concluir a missão.`;
  const text = `${headline}\n\n${body}\n\nCmovee · https://cmovee.ponto.club\nPara parar de receber, apague o e-mail no seu Perfil.`;
  const html = `<div style="font-family:-apple-system,Segoe UI,sans-serif;max-width:440px;margin:0 auto;padding:24px;color:#111">`
    + `<h2 style="margin:0 0 12px;font-size:20px">${esc(headline)}</h2><p style="margin:0 0 20px;font-size:16px;line-height:1.5">${esc(body)}</p>`
    + `<p style="margin:0;font-size:14px"><a href="https://cmovee.ponto.club">Abrir o Cmovee</a></p>`
    + `<p style="margin:24px 0 0;font-size:12px;color:#777">Para parar de receber, apague o e-mail no seu Perfil.</p></div>`;
  return { subject: headline, text, html };
}

/** Avisos de acontecimento (na hora, sem agendar): a opção de conclusão automática ligada/desligada e o que aconteceu com a missão.
 *  Atraso já tem o seu aviso agendado (`late`); pendência é a trilha ainda com paradas faltando. */
export type EventKind = 'auto_on' | 'auto_off' | 'done' | 'quit' | 'pending';
export const EVENT_KINDS: EventKind[] = ['auto_on', 'auto_off', 'done', 'quit', 'pending'];
export type EventInfo = { title?: string; place?: string; xp?: number; left?: number; next?: string; auto?: boolean };

export function eventEmail(kind: EventKind, info: EventInfo = {}) {
  const title = clip((info.title ?? '').replace(/\s+/g, ' ').trim(), 80), place = info.place ? clip(info.place.trim(), 40) : '';
  const xp = Number.isFinite(info.xp) ? Math.max(0, Math.round(info.xp!)) : 0;
  const left = Number.isFinite(info.left) ? Math.max(0, Math.round(info.left!)) : 0;
  const next = info.next ? clip(info.next.replace(/\s+/g, ' ').trim(), 80) : '';
  let headline: string, body: string;
  switch (kind) {
    case 'auto_on': headline = 'Conclusão automática ligada'; body = 'Agora a missão com lugar é concluída quando você chega e fica alguns segundos. Isso vale com o app aberto. Você pode desligar no Perfil, e os avisos desta opção seguem o mesmo e-mail.'; break;
    case 'auto_off': headline = 'Conclusão automática desligada'; body = 'Voltou a valer o botão Concluir. Você pode ligar de novo no Perfil quando quiser.'; break;
    case 'done': headline = `Missão concluída: ${title}`; body = `${info.auto ? 'Concluída ao chegar' : 'Concluída'}${place ? ` em ${place}` : ''}${xp ? `, +${xp} XP` : ''}.`; break;
    case 'quit': headline = `Você desistiu: ${title}`; body = `A missão foi encerrada${place ? ` em ${place}` : ''}${xp ? `, +${xp} XP (metade, por estar perto)` : ', sem XP'}.`; break;
    case 'pending': headline = `Trilha pendente: ${left === 1 ? 'falta 1 parada' : `faltam ${left} paradas`}`; body = `${next ? `A próxima é ${next}. ` : ''}A trilha só fecha quando todas as paradas forem concluídas.`; break;
  }
  const text = `${headline}\n\n${body}\n\nCmovee · https://cmovee.ponto.club\nPara parar de receber, apague o e-mail no seu Perfil.`;
  const html = `<div style="font-family:-apple-system,Segoe UI,sans-serif;max-width:440px;margin:0 auto;padding:24px;color:#111">`
    + `<h2 style="margin:0 0 12px;font-size:20px">${esc(headline)}</h2><p style="margin:0 0 20px;font-size:16px;line-height:1.5">${esc(body)}</p>`
    + `<p style="margin:0;font-size:14px"><a href="https://cmovee.ponto.club">Abrir o Cmovee</a></p>`
    + `<p style="margin:24px 0 0;font-size:12px;color:#777">Para parar de receber, apague o e-mail no seu Perfil.</p></div>`;
  return { subject: headline, text, html };
}

/** E-mail com o link de confirmação (o endereço só recebe lembretes depois de abrir o link). */
export function confirmEmail(link: string) {
  const subject = 'Confirme seu e-mail no Cmovee';
  const text = `Toque no link para ativar os lembretes de prazo:\n\n${link}\n\nO link vale por 48 horas. Se não foi você, ignore este e-mail: nada será enviado.`;
  const html = `<div style="font-family:-apple-system,Segoe UI,sans-serif;max-width:440px;margin:0 auto;padding:24px;color:#111">`
    + `<h2 style="margin:0 0 12px;font-size:20px">Confirme seu e-mail</h2>`
    + `<p style="margin:0 0 20px;font-size:16px;line-height:1.5">Toque no botão para ativar os lembretes de prazo do Cmovee.</p>`
    + `<p style="margin:0 0 24px"><a href="${esc(link)}" style="display:inline-block;padding:12px 22px;border-radius:24px;background:#ffd60a;color:#111;font-weight:600;text-decoration:none">Confirmar e-mail</a></p>`
    + `<p style="margin:0;font-size:12px;color:#777">O link vale por 48 horas. Se não foi você, ignore este e-mail: nada será enviado.</p></div>`;
  return { subject, text, html };
}

export const validEmail = (s: string) => s.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);

/** Ids de e-mail agendados por missão, guardados no aparelho para poder cancelar. */
export type Booked = Record<string, { due: number; ids: string[] }>;

/** O que fazer para o aparelho ficar em dia: agendar o que falta e cancelar o que mudou ou acabou. */
export function plan(items: Item[], booked: Booked) {
  const live = new Map(items.map(i => [i.missionId, i]));
  const cancel: string[] = [], keep: Booked = {};
  for (const [id, b] of Object.entries(booked)) {
    const it = live.get(id);
    if (it && it.due === b.due) keep[id] = b; else cancel.push(...b.ids);
  }
  return { schedule: items.filter(i => !keep[i.missionId]), cancel, keep };
}
