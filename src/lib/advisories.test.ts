import { describe, expect, it } from 'vitest';
import { advise, GPS_LOST_MS, MAP_REACH_M, type AdviceInput } from './advisories';
import { fetchRain, rainUrl } from './weather';

const base: AdviceInput = { now: 100000, gps: 'on', acc: 8, lastFixAt: 99000, goalDistance: 500, online: true, rain: null, following: true };
const ids = (o: Partial<AdviceInput>) => advise({ ...base, ...o }).map(a => a.id);

describe('advise', () => {
  it('tudo normal: nenhum aviso', () => expect(ids({})).toEqual([]));
  it('GPS fraco acima de 60 m, não abaixo', () => { expect(ids({ acc: 61 })).toEqual(['gps_weak']); expect(ids({ acc: 60 })).toEqual([]); });
  it('GPS perdido (sem leitura há mais de 20 s) vence o fraco', () => expect(ids({ acc: 200, lastFixAt: base.now - GPS_LOST_MS - 1 })).toEqual(['gps_lost']));
  it('GPS negado ou pedindo permissão não vira "perdido"', () => { expect(ids({ gps: 'denied', lastFixAt: 1 })).toEqual([]); expect(ids({ gps: 'wait', lastFixAt: null })).toEqual([]); });
  it('sem internet; 2g ou rtt alto é lenta; online normal não avisa', () => {
    expect(ids({ online: false })).toEqual(['offline']);
    expect(ids({ netType: '2g' })).toEqual(['slow']); expect(ids({ rtt: 2000 })).toEqual(['slow']); expect(ids({ netType: '4g', rtt: 80 })).toEqual([]);
    expect(ids({ online: false, netType: '2g' })).toEqual(['offline']);
  });
  it('destino além do alcance do mapa', () => { expect(ids({ goalDistance: MAP_REACH_M + 1 })).toEqual(['far']); expect(ids({ goalDistance: MAP_REACH_M })).toEqual([]); expect(ids({ goalDistance: null })).toEqual([]); });
  it('chuva só avisa seguindo uma missão e a partir de 0,2 mm/h', () => {
    expect(ids({ rain: 1.4 })).toEqual(['rain']); expect(ids({ rain: 0.1 })).toEqual([]); expect(ids({ rain: 3, following: false })).toEqual([]); expect(ids({ rain: null })).toEqual([]);
  });
  it('ordem: o que impede de se orientar vem antes', () => expect(ids({ lastFixAt: 1, online: false, goalDistance: 9000, rain: 2 })).toEqual(['gps_lost', 'offline', 'far', 'rain']));
});

describe('fetchRain', () => {
  const ok = (v: unknown) => (async () => ({ ok: true, json: async () => ({ current: { precipitation: v } }) })) as unknown as typeof fetch;
  it('arredonda a posição a 2 casas na consulta', () => expect(rainUrl(-22.97112, -43.18221)).toContain('latitude=-22.97&longitude=-43.18'));
  it('devolve mm/h; erro, resposta ruim ou valor negativo viram null', async () => {
    expect(await fetchRain(0, 0, ok(1.5))).toBe(1.5);
    expect(await fetchRain(0, 0, ok('x'))).toBeNull(); expect(await fetchRain(0, 0, ok(-1))).toBeNull();
    expect(await fetchRain(0, 0, (async () => { throw new Error('rede'); }) as unknown as typeof fetch)).toBeNull();
    expect(await fetchRain(0, 0, (async () => ({ ok: false })) as unknown as typeof fetch)).toBeNull();
  });
});
