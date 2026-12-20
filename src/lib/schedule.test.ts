import { describe, expect, test } from 'vitest';
import { isScheduled, locked, missing, startsIn, withoutScheduled, type Mission, type World } from './missions';

const H = 3.6e6, now = Date.UTC(2026, 11, 20, 12, 0);
const mk = (id: string, extra: Partial<Mission> = {}): Mission => ({ id, title: id, notes: '', placeId: null, due: now + 5 * H, conditions: [], status: 'open', priority: 2, ...extra });

describe('missão programada (startAt)', () => {
  test('sem startAt a missão nunca é agendada (missões antigas seguem como estavam)', () => {
    expect(isScheduled(mk('a'), now)).toBe(false);
  });
  test('startAt no futuro: agendada; no passado ou agora: ativa', () => {
    expect(isScheduled(mk('a', { startAt: now + 3 * H }), now)).toBe(true);
    expect(isScheduled(mk('a', { startAt: now }), now)).toBe(false);
    expect(isScheduled(mk('a', { startAt: now - 1 }), now)).toBe(false);
  });
  test('concluída nunca é agendada', () => {
    expect(isScheduled(mk('a', { startAt: now + H, status: 'done' }), now)).toBe(false);
  });
  test('withoutScheduled tira as agendadas e mantém a ordem das demais', () => {
    const l = [mk('a'), mk('b', { startAt: now + H }), mk('c', { startAt: now - H })];
    expect(withoutScheduled(l, now).map(m => m.id)).toEqual(['a', 'c']);
  });
  test('startsIn: ms até começar, ou 0 se já começou ou não tem hora', () => {
    expect(startsIn(mk('a', { startAt: now + 90 * 6e4 }), now)).toBe(90 * 6e4);
    expect(startsIn(mk('a', { startAt: now - 5 }), now)).toBe(0);
    expect(startsIn(mk('a'), now)).toBe(0);
  });
});

describe('agendada = em espera, como uma condição (a bússola, o mapa e a trilha já tratam missão em espera)', () => {
  const world = (ms: Mission[]): World => ({ missions: ms, places: [], now: new Date(now) });
  test('locked: agendada fica em espera; no horário, libera sozinha', () => {
    const m = mk('a', { startAt: now + H });
    expect(locked(m, world([m]))).toBe(true);
    expect(locked(m, { ...world([m]), now: new Date(now + H) })).toBe(false);
  });
  test('missing diz a hora em que começa, antes das outras condições', () => {
    const m = mk('a', { startAt: now + 3 * H, conditions: [{ kind: 'weekdays', days: [] }] });
    expect(missing(m, world([m]))).toMatch(/\d{1,2}:\d{2}/);
  });
  test('sem startAt nada muda: locked só olha as condições', () => {
    expect(locked(mk('a'), world([]))).toBe(false);
  });
});

// --- e-mail na hora de começar ---
import { contentSig, emailFor, pending, plan, slots } from './reminders';

describe('lembrete de início (missão programada)', () => {
  const D = 864e5;
  test('slots: com startAt no futuro entra o aviso "start" antes dos de prazo, em ordem de hora', () => {
    expect(slots(now + 6 * H, now, now + 2 * H).map(s => s.kind)).toEqual(['start', 'soon', 'late']);
    expect(slots(now + 6 * H, now, now + 2 * H)[0].at).toBe(now + 2 * H);
  });
  test('slots: sem startAt, startAt vencido, depois do prazo ou além do horizonte do Resend não agenda início', () => {
    expect(slots(now + 6 * H, now).map(s => s.kind)).toEqual(['soon', 'late']);
    expect(slots(now + 6 * H, now, now - H).map(s => s.kind)).toEqual(['soon', 'late']);
    expect(slots(now + 6 * H, now, now + 7 * H).map(s => s.kind)).toEqual(['soon', 'late']);
    expect(slots(now + 40 * D, now, now + 35 * D)).toEqual([]);
  });
  test('e-mail do início: assunto e texto nos três idiomas, sem prometer proximidade', () => {
    const it = { title: 'Academia', place: 'Smart Fit', priority: 2 as const, due: now + 5 * H };
    expect(emailFor('start', it, 'America/Sao_Paulo', 'pt-BR').subject).toBe('Hora de começar: Academia');
    expect(emailFor('start', it, 'America/Sao_Paulo', 'en').subject).toBe('Time to start: Academia');
    expect(emailFor('start', it, 'America/Sao_Paulo', 'es').subject).toBe('Hora de empezar: Academia');
    const t = emailFor('start', it, 'America/Sao_Paulo', 'pt-BR').text;
    expect(t).toMatch(/Smart Fit/); expect(t).not.toMatch(/perto|chegou/i);
  });
  test('pending leva o startAt; plan reagenda quando o início muda e mantém quando não muda', () => {
    const m: Mission = { ...mk('a', { startAt: now + 2 * H }) };
    const [i] = pending([m], () => undefined, now);
    expect(i.startAt).toBe(now + 2 * H);
    const booked = { a: { due: i.due, start: i.startAt, ids: ['x'.repeat(24)], sig: contentSig(i) } };
    expect(plan([i], booked, now)).toMatchObject({ cancel: [], schedule: [] });
    const moved = plan([{ ...i, startAt: now + 3 * H }], booked, now);
    expect(moved.cancel).toEqual(['x'.repeat(24)]); expect(moved.schedule).toHaveLength(1);
    const dropped = plan([{ ...i, startAt: undefined }], booked, now);
    expect(dropped.cancel).toHaveLength(1);
  });
});

import { startAlerts, NEAR_START } from './missions';
describe('startAlerts — aviso com o app aberto', () => {
  const base = { id: 'a', title: 'Academia', status: 'open', priority: 2, conditions: [], placeId: 'g', startAt: 1000 } as any;
  const w = (now: number, dist: number) => ({ missions: [], places: [{ id: 'g', distance: dist }], now: new Date(now) }) as any;
  test('antes da hora não avisa nada', () => expect(startAlerts([base], w(900, 10), new Set())).toEqual([]));
  test('na hora e longe: avisa "start" uma vez', () => {
    const seen = new Set<string>();
    expect(startAlerts([base], w(1000, NEAR_START + 500), seen).map(a => a.kind)).toEqual(['start']);
    expect(startAlerts([base], w(1001, NEAR_START + 500), seen)).toEqual([]);
  });
  test('depois da hora, ao chegar perto: avisa "near" uma vez', () => {
    const seen = new Set<string>();
    startAlerts([base], w(1000, 2000), seen);
    expect(startAlerts([base], w(1005, NEAR_START - 1), seen).map(a => a.kind)).toEqual(['near']);
    expect(startAlerts([base], w(1006, 5), seen)).toEqual([]);
  });
  test('hora marcada há horas (reabriu o app): não avisa', () => {
    expect(startAlerts([base], w(1000 + 3 * 3.6e6, 5000), new Set())).toEqual([]);
  });
  test('missão concluída ou sem startAt não avisa', () => {
    expect(startAlerts([{ ...base, status: 'done' }, { ...base, startAt: undefined }], w(2000, 5), new Set())).toEqual([]);
  });
});
