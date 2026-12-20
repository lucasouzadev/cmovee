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
