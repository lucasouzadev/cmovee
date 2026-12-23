import { describe as suite, expect, test, vi } from 'vitest';
import { bearingTo, delta, distTo, follow, glide, toMeters, norm, SMOOTH, turnHint, walk } from './geo';
import { readHeading } from './heading';
import { buildGraph, findRoute, remaining } from './route';
import { apply, decay, learn, NO_BIAS } from './bias';
import { parseNominatim, readQuery, searchAddress } from './geocode';
import { normalizePath } from './observability/privacy';
import { buildArea } from './areaMesh';
import { creditOf, loadArea, parseOverpass, query } from './osm';
import { dayLabel, journal, summary } from './profile';
import { loadDefs, loadMissions, saveMissions } from './store';
import { curve, halftone, levels, sharpen } from './halftone';
import { ARRIVED, arcSpan, locked, met, timeLeft, trailAdd, trailMove, trailNext, trailOf, endOfDay, purgeToday, xpFor, quitXp, missing, rulesSummary, type Mission, type World } from './missions';
import { done as gameDone, totalXp as totalXpOf } from './game';
import { badges, ledger, levelOf, missedXp, streak, titleOf, week } from './game';
import { locate, start } from './mock';
import { missions, places } from './fixtures';
import { clampView, toFix, trimIsle } from './islands';
import { contentSig, emailFor, plan, slots, validEmail } from './reminders';
import { syncReminders } from './remindersSync';

const world = (): World => ({ missions: missions(0), places: locate(places, start), now: new Date(2026, 11, 10, 15) });

suite('giro', () => {
  test('cruza o norte pelo caminho curto', () => {
    expect(delta(350, 10)).toBe(20);
    expect(delta(10, 350)).toBe(-20);
    let h = 350;
    for (let i = 0; i < 120; i++) h = follow(h, 10, 1 / 60, 0.12);
    expect(norm(h)).toBeCloseTo(10, 1);
    expect(h).toBeGreaterThan(350);
  });
  test('sensor tremendo de ±3° (6° no total) oscila menos de 2°', () => {
    let h = 90, seed = 1;
    const seen: number[] = [];
    for (let i = 0; i < 600; i++) {
      seed = (seed * 16807) % 2147483647;
      h = follow(h, 90 + ((seed / 2147483647) * 6 - 3), 1 / 60, SMOOTH);
      if (i > 60) seen.push(h);
    }
    expect(Math.max(...seen.map((v, i) => Math.abs(v - (seen[i - 1] ?? v))))).toBeLessThan(0.35);
    expect(Math.max(...seen) - Math.min(...seen)).toBeLessThan(2);
  });
  test('texto da direção', () => {
    expect(turnHint(5)).toBe('Em frente');
    expect(turnHint(40)).toBe('40° à direita');
    expect(turnHint(-40)).toBe('40° à esquerda');
  });
});

suite('sensor', () => {
  test('iOS e Android', () => {
    expect(readHeading({ webkitCompassHeading: 90 } as never, 0)).toBe(90);
    expect(readHeading({ absolute: true, alpha: 270 } as never, 0)).toBe(90);
    expect(readHeading({ absolute: false, alpha: 270 } as never, 0)).toBeNull();
  });
});

suite('missões', () => {
  test('trava até concluir a anterior', () => {
    const w = world(), dinner = w.missions.find(m => m.id === 'm2')!;
    expect(locked(dinner, w)).toBe(true);
    w.missions.find(m => m.id === 'm1')!.status = 'done';
    expect(locked(dinner, w)).toBe(false);
  });
  test('horário que vira a noite, dia e local', () => {
    const w = world();
    expect(met({ kind: 'hours', from: 22, to: 6 }, w)).toBe(false);
    expect(met({ kind: 'hours', from: 14, to: 18 }, w)).toBe(true);
    expect(met({ kind: 'weekdays', days: [4] }, w)).toBe(true);
    expect(met({ kind: 'at', placeId: 'casa' }, w)).toBe(true);
    expect(met({ kind: 'at', placeId: 'bar' }, w)).toBe(false);
  });
  test('arco encolhe com o prazo', () => {
    expect(arcSpan(3.6e6, 0)).toBeLessThan(arcSpan(7.2e6, 0));
    expect(arcSpan(-1, 0)).toBe(4);
    expect(timeLeft(5.4e6, 0)).toBe('1 h 30 min');
    expect(timeLeft(0, 6e5)).toBe('Atrasada 10 min');
  });
  test('critério da fase: 5+ missões, 3+ lugares, uma travada e uma sem lugar', () => {
    const w = world();
    expect(w.missions.length).toBeGreaterThanOrEqual(5);
    expect(new Set(w.missions.map(m => m.placeId).filter(Boolean)).size).toBeGreaterThanOrEqual(3);
    expect(w.missions.some(m => locked(m, w))).toBe(true);
    expect(w.missions.some(m => m.placeId === null)).toBe(true);
  });
});

suite('posição', () => {
  test('rumo e distância entre dois pontos', () => {
    expect(bearingTo({ x: 0, y: 0 }, { x: 0, y: 10 })).toBe(0);
    expect(bearingTo({ x: 0, y: 0 }, { x: 10, y: 0 })).toBe(90);
    expect(bearingTo({ x: 0, y: 0 }, { x: -10, y: -10 })).toBeCloseTo(225, 6);
    expect(distTo({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });
  test('lugares de exemplo ficam onde o desenho original os colocava', () => {
    const [casa, academia, bar] = locate(places, start);
    expect(Math.round(casa.bearing)).toBe(94);
    expect(Math.round(casa.distance)).toBe(60);
    expect(Math.round(academia.bearing)).toBe(150);
    expect(Math.round(academia.distance)).toBe(850);
    expect(Math.round(bar.bearing)).toBe(265);
    expect(Math.round(bar.distance)).toBe(1400);
  });
  test('andar na direção do lugar encurta a distância até chegar', () => {
    const academia = places[1];
    let me = start;
    for (let i = 0; i < 100 && distTo(me, academia) > ARRIVED; i++) me = walk(me, bearingTo(me, academia), 10);
    expect(distTo(me, academia)).toBeLessThanOrEqual(ARRIVED);
    expect(distTo(me, academia)).toBeGreaterThan(ARRIVED - 10 - 1e-6);
  });
  test('chegar libera a condição "estar em"', () => {
    const w = world();
    expect(met({ kind: 'at', placeId: 'academia' }, w)).toBe(false);
    w.places = locate(places, walk(start, 150, 800));
    expect(met({ kind: 'at', placeId: 'academia' }, w)).toBe(true);
  });
});

suite('GPS', () => {
  test('latitude/longitude viram metros', () => {
    const o = { lat: -23.55, lon: -46.63 };
    const n = toMeters({ lat: o.lat + 0.001, lon: o.lon }, o);   // ~110 m ao norte
    expect(n.x).toBeCloseTo(0, 6);
    expect(n.y).toBeGreaterThan(105);
    expect(n.y).toBeLessThan(115);
    const e = toMeters({ lat: o.lat, lon: o.lon + 0.001 }, o);   // ~102 m a leste em -23°
    expect(e.x).toBeGreaterThan(98);
    expect(e.x).toBeLessThan(108);
    expect(bearingTo({ x: 0, y: 0 }, toMeters({ lat: o.lat + 0.001, lon: o.lon + 0.001 }, o))).toBeGreaterThan(40);
  });
});

suite('salvar no aparelho', () => {
  const fake = () => {
    const mem = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) });
    return mem;
  };
  test('nunca salvou → null; salvou → volta igual, com doneAt', () => {
    fake();
    expect(loadMissions()).toBeNull();
    const list = missions(0);
    list[0].status = 'done';
    list[0].doneAt = 123;
    saveMissions(list);
    expect(loadMissions()).toEqual(list);
  });
  test('dado estragado é descartado, não trava', () => {
    const mem = fake();
    mem.set('bussola.missoes.v1', JSON.stringify([{ id: 'x' }, null, { id: 'ok', title: 'a', due: 1, status: 'open', conditions: [] }]));
    expect(loadMissions()?.map(m => m.id)).toEqual(['ok']);
    mem.set('bussola.missoes.v1', '{lixo');
    expect(loadMissions()).toBeNull();
    mem.set('bussola.lugares-defs.v1', JSON.stringify([{ id: 'a', name: 'A', type: 'gym' }, { id: 'b', name: 'B', type: 'xx' }]));
    // Lugar da versão antiga (só "tipo") vira ícone + cor; tipo desconhecido é descartado.
    expect(loadDefs()?.map(p => [p.id, p.iconName])).toEqual([['a', 'barbell']]);
  });
});

suite('perfil', () => {
  const NOW = new Date(2026, 11, 10, 15).getTime();
  const H = 3.6e6;
  const done = (id: string, ago: number, placeId: string | null = null) =>
    ({ id, title: id, notes: '', placeId, due: NOW, conditions: [], status: 'done' as const, doneAt: NOW - ago, priority: 2 as const });

  test('frases: semana, hoje, abertas e atrasadas', () => {
    const list = [done('a', 1 * H), done('b', 30 * H), done('velha', 10 * 24 * H),
      { ...missions(NOW)[0], due: NOW - H }, missions(NOW)[1]];
    expect(summary(list, NOW)).toEqual(['2 missões concluídas nos últimos 7 dias, 1 hoje.', '2 em aberto, 1 atrasada.']);
    expect(summary([], NOW)).toEqual(['Nenhuma missão concluída nos últimos 7 dias.', 'Nada em aberto.']);
    expect(summary([done('x', H)], NOW)[0]).toBe('1 missão concluída nos últimos 7 dias, 1 hoje.');
  });
  test('diário: mais recente primeiro, agrupado por dia', () => {
    const j = journal([done('antiga', 50 * H), done('nova', 1 * H, 'casa'), done('meio', 2 * H)], examplesDefs, NOW);
    expect(j).toHaveLength(2);
    expect(j[0].label).toBe('Hoje');
    expect(['Hoje', 'Ontem']).not.toContain(j[1].label);   // 2 dias atrás vira data
    expect(j[0].items.map(i => i.id)).toEqual(['nova', 'meio']);
    expect(j[0].items[0].place).toBe('Casa');
    expect(dayLabel(NOW - 24 * H, NOW)).toBe('Ontem');
  });
});
const examplesDefs = places.map(({ id, name, icon, color }) => ({ id, name, icon, color, iconName: 'x' }));

suite('bairro (OpenStreetMap)', () => {
  const C = { lat: -23.55, lon: -46.63 };
  const sq = (dlat: number, dlon: number, s = 0.0002) => [
    { lat: C.lat + dlat, lon: C.lon + dlon }, { lat: C.lat + dlat, lon: C.lon + dlon + s },
    { lat: C.lat + dlat + s, lon: C.lon + dlon + s }, { lat: C.lat + dlat + s, lon: C.lon + dlon },
    { lat: C.lat + dlat, lon: C.lon + dlon }];
  const json: Parameters<typeof parseOverpass>[0] = { elements: [
    { id: 1, tags: { building: 'yes', height: '25 m' }, geometry: sq(0.0005, 0.0005) },
    { id: 2, tags: { building: 'house', 'building:levels': '3' }, geometry: sq(-0.0006, 0.0003) },
    { id: 3, tags: { building: 'yes' }, geometry: sq(0.001, -0.001) },
    { id: 4, tags: { building: 'yes' }, geometry: sq(0.0002, 0.0002).slice(0, 3) },            // aberto: descartado
    { id: 5, tags: { highway: 'residential' }, geometry: [{ lat: C.lat, lon: C.lon - 0.002 }, { lat: C.lat, lon: C.lon + 0.002 }] },
    { id: 6, tags: { highway: 'footway' }, geometry: [{ lat: C.lat, lon: C.lon }, { lat: C.lat + 0.001, lon: C.lon }] },   // caminho: vira tracejado, não rua
    { id: 7, tags: { natural: 'water' }, geometry: sq(-0.002, -0.002, 0.0008) },
    { id: 8, tags: { waterway: 'river' }, geometry: [{ lat: C.lat - 0.003, lon: C.lon }, { lat: C.lat - 0.003, lon: C.lon + 0.003 }] },
    { id: 9, tags: { leisure: 'park' }, geometry: sq(0.002, 0.002, 0.0006) },
  ] };

  test('classifica, mede e ordena', () => {
    const a = parseOverpass(json, C, 1);
    expect(a.buildings).toHaveLength(3);
    const tall = a.buildings.find(b => b.h === 25)!;                      // height="25 m"
    expect(tall).toBeTruthy();
    expect(a.buildings.some(b => Math.abs(b.h - 9.6) < 1e-9)).toBe(true); // 3 pavimentos × 3,2 m
    expect(tall.ring).toHaveLength(4);                                    // anel sem o ponto repetido
    expect(tall.ring[0][0]).toBeGreaterThan(40);                          // ~51 m a leste
    expect(tall.ring[0][1]).toBeGreaterThan(50);                          // ~55 m ao norte
    expect(a.roads).toHaveLength(1);
    expect(a.roads[0].w).toBe(6);
    expect(a.water).toHaveLength(1);
    expect(a.rivers).toHaveLength(1);
    expect(a.parks).toHaveLength(1);
    expect(a.paths).toHaveLength(1);
    const dist = a.buildings.map(b => Math.hypot(...b.ring[0]));
    expect(dist).toEqual([...dist].sort((x, y) => x - y));               // mais perto primeiro
  });
  test('consulta pede só o que usamos', () => {
    const q = query(C, 400);
    expect(q).toContain('around:400,-23.550000,-46.630000');
    expect(q).toContain('["building"]');
    expect(q).toContain('out geom');
  });
  test('geometria 3D sai sem NaN', () => {
    const g = buildArea(parseOverpass(json, C, 1));
    // parque + contorno, água, ruas finas + bordas, caminho tracejado, paredes, tetos, quinas; sem textura não há postes
    expect(g.children.length).toBe(9);
    const solid = g.children.find(c => (c as import('three').Mesh).geometry.getAttribute('color')) as import('three').Mesh;
    const col = solid.geometry.getAttribute('color').array;
    expect(Math.max(...col)).toBeGreaterThan(Math.min(...col));   // teto e parede em tons diferentes
    for (const m of g.children as import('three').Mesh[]) {
      const p = m.geometry.attributes.position.array;
      expect(p.length).toBeGreaterThan(0);
      expect([...p].every(Number.isFinite)).toBe(true);
    }
  });
});

suite('busca de endereço (Nominatim)', () => {
  const rua = { lat: '-22.96', lon: '-43.36', name: 'Avenida das Lagoas', address: { road: 'Avenida das Lagoas', neighbourhood: 'Vila Nova Esperança', suburb: 'Gardênia Azul', city: 'Rio de Janeiro', state: 'Rio de Janeiro', postcode: '22765-000' } };
  test('mostra rua, número, bairro, cidade e CEP', () => {
    const [h] = parseNominatim([{ ...rua, address: { ...rua.address, house_number: '135' } }], 'avenida das lagoas, 135');
    expect(h.label).toBe('Avenida das Lagoas 135, Vila Nova Esperança, Gardênia Azul, Rio de Janeiro, 22765-000');
    expect(h.approx).toBeFalsy();
  });
  test('sem número no mapa, usa o digitado e marca o ponto como aproximado', () => {
    for (const q of ['avenida das lagoas, 135', 'avenida das lagoas 135', 'av das lagoas, nº 135, rio']) {
      const [h] = parseNominatim([rua], q);
      expect(h.label.split(',')[0]).toBe('Avenida das Lagoas 135');
      expect(h.approx).toBe('rua');
    }
  });
  test('não confunde CEP nem número do nome da rua com número da porta', () => {
    expect(parseNominatim([rua], 'avenida das lagoas 22765-000')[0].label.split(',')[0]).toBe('Avenida das Lagoas');
    expect(parseNominatim([{ ...rua, name: 'Rua 10', address: { road: 'Rua 10' } }], 'rua 10')[0].label).toBe('Rua 10');
  });
  test('estabelecimento vem com o nome e o endereço; lixo é ignorado', () => {
    expect(parseNominatim([{ ...rua, name: 'Padaria Sol' }])[0].label.startsWith('Padaria Sol, Avenida das Lagoas, ')).toBe(true);
    expect(parseNominatim([{ lat: '1', lon: '2', display_name: 'Só o texto' }])[0].label).toBe('Só o texto');
    expect(parseNominatim({ erro: 1 })).toEqual([]);
    expect(parseNominatim(Array.from({ length: 9 }, () => ({ display_name: 'x', lat: '1', lon: '2' })))).toHaveLength(5);
  });
});

suite('busca por CEP e endereço escrito de qualquer jeito', () => {
  const via = { cep: '22765-455', logradouro: 'Avenida das Lagoas', bairro: 'Gardênia Azul', localidade: 'Rio de Janeiro', uf: 'RJ' };
  const ponto = [{ lat: '-22.96', lon: '-43.36', address: { road: 'Avenida das Lagoas', suburb: 'Gardênia Azul', city: 'Rio de Janeiro' } }];
  const servidor = (cep: unknown, mapa: unknown[] = [ponto]) => {
    const urls: URL[] = [], fila = [...mapa];
    vi.stubGlobal('fetch', vi.fn(async (u: string) => { urls.push(new URL(u)); return { ok: true, json: async () => (u.includes('viacep') ? cep : fila.length > 1 ? fila.shift() : fila[0]) }; }));
    return urls;
  };
  test('reconhece o CEP em qualquer formato, com ou sem número', () => {
    for (const q of ['22765455', '22765-455', '22765 455', '22.765-455', 'CEP 22765455', 'cep: 22765-455']) expect(readQuery(q)).toMatchObject({ cep: '22765455', number: undefined });
    for (const q of ['22765455 135', '22765-455, 135', '22765-455 nº 135', '22765455, número 135', '135, 22765-455', 'av das lagoas 135 22765-455', '22765-455 135 apto 301'])
      expect(readQuery(q), q).toMatchObject({ cep: '22765455', number: '135' });
  });
  test('sem CEP, abre abreviações e tira "nº" e complementos', () => {
    expect(readQuery('av. das lagoas, nº 135, apto 301')).toEqual({ cep: undefined, number: '135', text: 'avenida das lagoas, 135' });
    expect(readQuery('r das flores 10 bloco B').text).toBe('rua das flores 10');
    expect(readQuery('Casa Shopping').text).toBe('Casa Shopping');
  });
  test('CEP traz o endereço do ViaCEP e o ponto do mapa, só no Brasil', async () => {
    const urls = servidor(via);
    const [h] = await searchAddress('22765455 135');
    expect(h).toEqual({ label: 'Avenida das Lagoas 135, Gardênia Azul, Rio de Janeiro, RJ, 22765-455', lat: -22.96, lon: -43.36, approx: 'rua' });
    expect(urls[0].href).toBe('https://viacep.com.br/ws/22765455/json/');
    expect(urls[1].searchParams.get('countrycodes')).toBe('br');
    expect(urls[1].searchParams.get('q')).toBe('Avenida das Lagoas, Rio de Janeiro, RJ');
  });
  test('rua fora do mapa: cai no bairro e avisa', async () => {
    servidor(via, [[], ponto]);
    expect((await searchAddress('22765455'))[0].approx).toBe('bairro');
  });
  test('CEP inexistente nunca vira lugar de outro país', async () => {
    const urls = servidor({ erro: 'true' });
    await expect(searchAddress('22765000')).rejects.toThrow('cep');
    expect(urls).toHaveLength(1);
  });
  test('o CEP não vai para a telemetria', () => {
    expect(normalizePath('https://viacep.com.br/ws/22765455/json/')).not.toContain('22765455');
  });
});

suite('carregar bairro', () => {
  const C = { lat: -23.55, lon: -46.63 };
  const ok = { elements: [{ id: 1, tags: { highway: 'residential' }, geometry: [{ lat: C.lat, lon: C.lon }, { lat: C.lat, lon: C.lon + 0.001 }] }] };
  const setup = (replies: unknown[]) => {
    const mem = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) });
    const f = vi.fn(async () => ({ ok: true, json: async () => replies.shift() }));
    vi.stubGlobal('fetch', f);
    return { f, mem };
  };
  test('servidor com "remark" e lista vazia é falha: tenta o próximo e guarda o bom', async () => {
    const { f, mem } = setup([{ elements: [], remark: 'runtime error: Query timed out' }, ok]);
    const a = await loadArea(C);
    expect(f).toHaveBeenCalledTimes(2);
    expect(a.roads).toHaveLength(1);
    expect(JSON.parse(mem.get('bussola.bairros.v3')!)).toHaveLength(1);
  });
  test('todos os servidores vazios: falha (não finge bairro vazio) e não guarda cache', async () => {
    const { mem } = setup([{ elements: [] }, { elements: [] }, { elements: [] }]);
    await expect(loadArea(C)).rejects.toThrow(/0 elementos/);
    expect(mem.get('bussola.bairros.v3')).toBeUndefined();
  });
  test('mesmo lugar de novo usa o cache, sem rede', async () => {
    const { f } = setup([ok]);
    await loadArea(C);
    await loadArea({ lat: C.lat + 0.0005, lon: C.lon });   // ~55 m depois
    expect(f).toHaveBeenCalledTimes(1);
  });
});

suite('jogo', () => {
  const NOW = new Date(2026, 11, 10, 15).getTime(), D = 864e5;
  const d = (ago: number, xp: number, priority: 1 | 2 | 3 = 2) =>
    ({ id: String(Math.random()), title: 't', notes: '', placeId: null, due: NOW, conditions: [], status: 'done' as const, doneAt: NOW - ago, xp, priority });
  test('XP: prioridade define a base; dentro do prazo vale +20%', () => {
    expect(xpFor({ priority: 1, due: 10 }, 5)).toBe(12);
    expect(xpFor({ priority: 3, due: 10 }, 20)).toBe(50);
  });
  test('nível sobe com degraus crescentes', () => {
    expect(levelOf(0).level).toBe(1);
    expect(levelOf(99).level).toBe(1);
    expect(levelOf(100).level).toBe(2);
    expect(levelOf(250)).toMatchObject({ level: 3, into: 0 });
    expect(titleOf(1)).toBe('Recruta');
    expect(titleOf(7)).toBe('Explorador');
  });
  test('prazo vencido: perde metade da base, uma vez, sem descer de nível', () => {
    const open = (due: number, priority: 1 | 2 | 3 = 2) =>
      ({ id: String(Math.random()), title: 't', notes: '', placeId: null, due, conditions: [], status: 'open' as const, priority });
    expect(missedXp({ priority: 3 })).toBe(25);
    // 30 XP ganhos, depois uma missão média vence: 30 − 13 = 17 (nível 1 começa em 0).
    expect(ledger([d(2 * D, 30), open(NOW - D)], NOW)).toEqual({ total: 17, lost: 13 });
    // Prazo ainda não venceu: nada perdido.
    expect(ledger([d(2 * D, 30), open(NOW + D)], NOW).lost).toBe(0);
    // No nível 2 com 110 XP (começa em 100): a perda de 25 para em 100.
    expect(ledger([d(2 * D, 110), open(NOW - D, 3)], NOW)).toEqual({ total: 100, lost: 10 });
    // Concluída atrasada: ganha a base e perdeu metade quando venceu; vencer antes do primeiro XP não tira nada.
    const late = { ...d(0, 25), due: NOW - D };
    expect(ledger([late], NOW)).toEqual({ total: 25, lost: 0 });
    expect(ledger([d(3 * D, 40), late], NOW)).toEqual({ total: 52, lost: 13 });
  });
  test('sequência: dias seguidos, atual e recorde', () => {
    const s = streak([d(0, 10), d(D, 10), d(2 * D, 10), d(5 * D, 10), d(6 * D, 10)], NOW);
    expect(s).toEqual({ current: 3, best: 3 });
    expect(streak([d(3 * D, 10)], NOW).current).toBe(0);
  });
  test('semana e conquistas saem do histórico', () => {
    const list = [d(0, 30, 3), d(D, 12)];
    expect(week(list, NOW)).toEqual([0, 0, 0, 0, 0, 12, 30]);
    const b = badges(list, [], NOW);
    expect(b.find(x => x.id === 'first')?.got).toBe(true);
    expect(b.find(x => x.id === 'ten')?.got).toBe(false);
  });
});

suite('glide (posição suavizada entre sinais do GPS)', () => {
  test('anda parte do caminho a cada quadro e chega perto em ~1 s', () => {
    let p = { x: 0, y: 0 };
    const to = { x: 10, y: -20 };
    const one = glide(p, to, 1 / 60);
    expect(one.x).toBeGreaterThan(0); expect(one.x).toBeLessThan(1);
    for (let i = 0; i < 60; i++) p = glide(p, to, 1 / 60);
    expect(distTo(p, to)).toBeLessThan(1.5);
  });
  test('salto grande (bairro novo) vai direto', () => {
    expect(glide({ x: 0, y: 0 }, { x: 300, y: 0 }, 1 / 60)).toEqual({ x: 300, y: 0 });
  });
});

suite('crédito do mapa', () => {
  test('blocos pedem OpenMapTiles além do OpenStreetMap; Overpass só OpenStreetMap', () => {
    const base = { center: { lat: 0, lon: 0 }, at: 0, buildings: [], roads: [], water: [], rivers: [], parks: [] };
    expect(creditOf({ ...base, credit: 'OpenMapTiles' })).toBe('© OpenMapTiles © OpenStreetMap');
    expect(creditOf(base)).toBe('© OpenStreetMap');
  });
});

suite('ilhas', () => {
  test('toFix desfaz toMeters', () => {
    const o = { lat: -23.56, lon: -46.65 }, f = toFix({ x: 1200, y: -800 }, o), m = toMeters(f, o);
    expect(m.x).toBeCloseTo(1200, 0); expect(m.y).toBeCloseTo(-800, 0);
  });
  test('arraste fica no bairro ou numa ilha', () => {
    const disks = [{ x: 0, y: 0, r: 550 }, { x: 2000, y: 0, r: 250 }];
    expect(clampView({ x: 100, y: 100 }, disks)).toEqual({ x: 100, y: 100 });
    expect(clampView({ x: 2100, y: 0 }, disks)).toEqual({ x: 2100, y: 0 });
    expect(clampView({ x: 0, y: 900 }, disks)).toEqual({ x: 0, y: 550 });
    expect(clampView({ x: 1700, y: 0 }, disks)).toEqual({ x: 1750, y: 0 });   // mais perto da ilha que do bairro
  });
  test('ilha perde o que já está no bairro', () => {
    const sq = (x: number, y: number): [number, number][] => [[x - 5, y - 5], [x + 5, y - 5], [x + 5, y + 5], [x - 5, y + 5]];
    const a = { center: { lat: 0, lon: 0 }, at: 0, buildings: [{ ring: sq(-200, 0), h: 10 }, { ring: sq(100, 0), h: 10 }], roads: [], water: [], rivers: [], parks: [] };
    // Ilha 700 m a leste de um bairro de 550 m: o prédio 200 m a oeste dela (500 m do centro) já está no bairro.
    expect(trimIsle(a, { x: 700, y: 0 }, 550).buildings).toHaveLength(1);
  });
});

suite('lembretes', () => {
  const NOW = 1_800_000_000_000, H = 3600e3, D = 864e5;
  test('dois horários, só os que ainda vêm e cabem em 29 dias', () => {
    expect(slots(NOW + 3 * H, NOW).map(s => s.kind)).toEqual(['soon', 'late']);
    expect(slots(NOW + 30 * 60e3, NOW).map(s => s.kind)).toEqual(['late']);   // 1 h antes já passou
    expect(slots(NOW - H, NOW)).toEqual([]);
    expect(slots(NOW + 40 * D, NOW)).toEqual([]);                              // além do que o Resend agenda
  });
  test('texto: escapa HTML, corta título e diz o XP em jogo', () => {
    const m = emailFor('late', { title: '<b>x</b>'.repeat(30), place: 'Casa', priority: 3, due: NOW });
    expect(m.html).not.toContain('<b>x');
    expect(m.subject.length).toBeLessThan(100);
    expect(m.text).toContain('25 XP');
    expect(emailFor('soon', { title: 'Pagar', priority: 2, due: NOW }).subject).toBe('Vence em 1 hora: Pagar');
  });
  test('e-mail válido', () => { expect(validEmail('a@b.co')).toBe(true); expect(validEmail('a@b')).toBe(false); expect(validEmail('a b@c.com')).toBe(false); });
  test('plano: agenda o novo, mantém o igual, cancela o que mudou ou sumiu', () => {
    const it = (id: string, due: number) => ({ missionId: id, title: id, due, priority: 2 as const });
    const a = it('a', NOW + 5 * H), b = it('b', NOW + 9 * H);
    const p = plan([a, b], { a: { due: a.due, ids: ['x1'], sig: contentSig(a) }, b: { due: NOW + 8 * H, ids: ['y1', 'y2'], sig: contentSig(b) }, c: { due: NOW + 3 * H, ids: ['z1'] } }, NOW);
    expect(p.schedule.map(i => i.missionId)).toEqual(['b']);
    expect(p.cancel.sort()).toEqual(['y1', 'y2', 'z1']);
    expect(p.keep.a.ids).toEqual(['x1']);
    expect(p.keep.c).toMatchObject({ ids: [], gen: 1 });   // marca: se a missão voltar, a chave é outra
  });
  test('sincronizar: sem e-mail cancela tudo; falha de rede não perde o que havia', async () => {
    const it = { missionId: 'a', title: 'a', due: NOW + 5 * H, priority: 2 as const };
    const ID = 'em_' + '1'.repeat(24);
    let sent: any = null;
    const ok = (async (_u: any, init: any) => { sent = JSON.parse(init.body); return { ok: true, json: async () => ({ booked: { a: [ID] } }) }; }) as unknown as typeof fetch;
    expect(await syncReminders('a@b.co', 'prova', [it], {}, ok)).toEqual({ booked: { a: { due: it.due, ids: [ID], gen: 0, sig: contentSig(it) } }, owed: [] });
    expect(sent.items).toHaveLength(1); expect(sent.proof).toBe('prova');
    expect((await syncReminders('', '', [it], { a: { due: it.due, ids: [ID] } }, ok))!.booked.a.ids).toEqual([]);
    expect(sent.cancel).toEqual([ID]);
    // cancelamento recusado pelo Resend: o id continua devido e volta no próximo pedido
    const bad = (async () => ({ ok: true, json: async () => ({ booked: {}, failed: [ID] }) })) as unknown as typeof fetch;
    const r = await syncReminders('', '', [], { a: { due: it.due, ids: [ID] } }, bad);
    expect(r!.owed).toEqual([ID]);
    await syncReminders('', '', [], {}, ok, r!.owed);
    expect(sent.cancel).toEqual([ID]);
    expect(await syncReminders('a@b.co', 'prova', [it], {}, (async () => { throw new Error('rede'); }) as unknown as typeof fetch)).toBeNull();
  });
});

suite('trilha do dia', () => {
  const mk = (id: string, step?: number, status: Mission['status'] = 'open'): Mission => ({ id, title: id, notes: '', placeId: null, due: 0, conditions: [], status, priority: 2, step });
  const w = (missions: ReturnType<typeof mk>[]): World => ({ missions, places: [], now: new Date() });
  test('ordena por passo, ignora concluídas e fora da trilha', () => {
    const ms = [mk('b', 2), mk('a', 1), mk('x'), mk('d', 3, 'done')];
    expect(trailOf(ms).map(m => m.id)).toEqual(['a', 'b']);
  });
  test('adicionar vai para o fim; mover troca com o vizinho', () => {
    const ms = [mk('a', 1), mk('b', 2), mk('c')];
    trailAdd(ms, ms[2]); expect(ms[2].step).toBe(3);
    trailMove(ms, ms[2], -1); expect(trailOf(ms).map(m => m.id)).toEqual(['a', 'c', 'b']);
    trailMove(ms, ms[0], -1); expect(trailOf(ms).map(m => m.id)).toEqual(['a', 'c', 'b']);
  });
  test('o próximo passo pula o que está esperando condição', () => {
    const a = mk('a', 1, 'active'), b = { ...mk('b', 2), conditions: [{ kind: 'after' as const, missionId: 'zzz' }] }, c = mk('c', 3);
    expect(trailNext([a, b, c], w([a, b, c]), a)?.id).toBe('c');
  });
});

suite('correção do rumo pelo GPS', () => {
  test('aprende o desvio em movimento e o aplica ao sensor', () => {
    let b = NO_BIAS;
    for (let i = 0; i < 30; i++) b = learn(b, 343 + (i % 3) - 1, 313, 8, 10);          // sensor ~30° acima do GPS
    expect(b.off).toBeGreaterThan(28); expect(b.off).toBeLessThan(32);
    expect(apply(343, b)).toBeGreaterThan(311); expect(apply(343, b)).toBeLessThan(315);
  });
  test('funciona na virada do norte (350° contra 10°)', () => {
    const b = learn(NO_BIAS, 5, 340, 10, 8);                                        // sensor 5, GPS 340: +25
    expect(b.off).toBeCloseTo(25, 0); expect(apply(5, b)).toBeCloseTo(340, 0);
  });
  test('ignora leitura lenta, imprecisa, sem curso ou absurda', () => {
    expect(learn(NO_BIAS, 100, 80, 1, 5)).toBe(NO_BIAS);
    expect(learn(NO_BIAS, 100, 80, 9, 60)).toBe(NO_BIAS);
    expect(learn(NO_BIAS, 100, null, 9, 5)).toBe(NO_BIAS);
    expect(learn(NO_BIAS, 200, 80, 9, 5)).toBe(NO_BIAS);
  });
  test('um salto brusco depois de várias leituras não puxa a estimativa', () => {
    let b = NO_BIAS; for (let i = 0; i < 6; i++) b = learn(b, 130, 100, 9, 5);
    expect(learn(b, 100, 120, 9, 5)).toBe(b);
  });
  test('parado, o desvio some pela metade a cada 3 minutos', () => {
    const b = { off: 30, n: 10 };
    expect(decay(b, 180).off).toBeCloseTo(15, 5); expect(decay(b, 0)).toEqual(b);
  });
});

suite('desistir e condições', () => {
  const m = { priority: 2 as const, due: Date.now() + 36e5 };
  test('perto do objetivo vale metade; longe ou sem lugar, nada', () => {
    const full = xpFor(m, Date.now());
    expect(quitXp(m, 120, Date.now())).toBe(Math.round(full / 2));
    expect(quitXp(m, 151, Date.now())).toBe(0);
    expect(quitXp(m, undefined, Date.now())).toBe(0);
  });
  test('desistência dá XP mas não conta conquista nem dias seguidos', () => {
    const at = Date.now();
    const q: Mission = { id: 'q', title: 'q', notes: '', placeId: null, due: at + 1, conditions: [], status: 'done', priority: 2, doneAt: at, xp: 12, quit: true };
    expect(gameDone([q])).toHaveLength(0);
    expect(totalXpOf([q], at)).toBe(12);
  });
  test('frase das condições e o que falta', () => {
    const w: World = { missions: [{ id: 'p', title: 'Pagar', notes: '', placeId: null, due: 0, conditions: [], status: 'open', priority: 2 }], places: [], now: new Date(2026, 11, 14, 7) };
    const cs = [{ kind: 'weekdays' as const, days: [1, 3] }, { kind: 'hours' as const, from: 8, to: 18 }, { kind: 'after' as const, missionId: 'p' }];
    expect(rulesSummary(cs, w)).toBe('Libera seg, qua · 8h–18h · depois de “Pagar”');
    const x: Mission = { id: 'x', title: 'x', notes: '', placeId: null, due: 0, conditions: [cs[1]], status: 'open', priority: 2 };
    expect(missing(x, w)).toBe('Entre 8h e 18h');
  });
});

suite('rotas pelas ruas', () => {
  // Grade de 3×3 quarteirões de 100 m: ruas em x = 0,100,200,300 e y = 0,100,200,300.
  const lines: [number, number][][] = [];
  for (let k = 0; k <= 300; k += 100) { lines.push([[k, 0], [k, 150], [k, 300]]); lines.push([[0, k], [150, k], [300, k]]); }
  const g = buildGraph(lines);
  test('vai pelas ruas (Manhattan), não em linha reta', () => {
    const r = findRoute(g, { x: 5, y: 2 }, { x: 295, y: 298 })!;
    expect(r.partial).toBe(false);
    expect(r.length).toBeGreaterThan(575); expect(r.length).toBeLessThan(605);
    expect(r.pts.at(-1)!.y).toBeCloseTo(300, 0);
  });
  test('liga cruzamento em T sem vértice em comum e junta pontas cortadas pelo tile', () => {
    const g2 = buildGraph([[[0, 0], [200, 0]], [[100, 4], [100, 100]], [[200.8, 0.6], [300, 0]]]);
    const r = findRoute(g2, { x: 100, y: 95 }, { x: 290, y: 0 })!;
    expect(r).not.toBeNull(); expect(r.length).toBeLessThan(300);
  });
  test('destino fora do mapa: vai pela rua até o ponto mais perto e segue reto', () => {
    const r = findRoute(g, { x: 0, y: 0 }, { x: 1300, y: 300 })!;
    expect(r.partial).toBe(true); expect(r.pts.at(-2)!.x).toBeCloseTo(300, 0); expect(r.pts.at(-1)).toEqual({ x: 1300, y: 300 });
  });
  test('o trecho andado some e "fora da rota" é medido', () => {
    const r = findRoute(g, { x: 0, y: 0 }, { x: 0, y: 300 })!;
    const left = remaining(r, { x: 0, y: 120 });
    expect(left.left).toBeCloseTo(180, 0); expect(left.off).toBeCloseTo(0, 5);
    expect(remaining(r, { x: 50, y: 120 }).off).toBeCloseTo(50, 0);
  });
});

suite('lugar só de hoje', () => {
  const now = new Date(2026, 11, 14, 15).getTime();
  const d = (id: string, until?: number) => ({ id, name: id, iconName: 'map-pin', icon: '', color: '#fff', ...(until ? { until } : {}) });
  const m = (placeId: string, status: Mission['status']): Mission => ({ id: 'm' + placeId, title: 't', notes: '', placeId, due: now, conditions: [], status, priority: 2 });
  test('fim do dia é 23:59 local', () => { const e = new Date(endOfDay(now)); expect([e.getDate(), e.getHours(), e.getMinutes()]).toEqual([14, 23, 59]); });
  test('vencido e sem missão aberta sai; salvo, de hoje ou ainda em uso fica', () => {
    const ontem = now - 864e5;
    const kept = purgeToday([d('salvo'), d('hoje', endOfDay(now)), d('velho', ontem), d('usado', ontem), d('feito', ontem)], [m('usado', 'open'), m('feito', 'done')], now).map(x => x.id);
    expect(kept).toEqual(['salvo', 'hoje', 'usado']);
  });
});

suite('meio-tom (halftone)', () => {
  const grid = (w: number, h: number, f: (x: number, y: number) => number) => Float32Array.from({ length: w * h }, (_, i) => f(i % w, Math.floor(i / w)));
  const mean = (a: Uint8Array) => a.reduce((x, y) => x + y, 0) / a.length / 255;
  test('preto não tem ponto e branco cobre tudo', () => {
    expect(halftone(grid(32, 32, () => 0), 32, 32, 4).every(b => b === 0)).toBe(true);
    expect(halftone(grid(32, 32, () => 1), 32, 32, 4).every(b => b >= 250)).toBe(true);
  });
  test('a área de tinta acompanha o brilho (cinza médio ≈ metade)', () => {
    const m = mean(halftone(grid(64, 64, () => 0.5), 64, 64, 4));
    expect(m).toBeGreaterThan(0.38); expect(m).toBeLessThan(0.62);
  });
  test('rampa: o lado claro tem bem mais tinta que o escuro', () => {
    const o = halftone(grid(64, 64, x => x / 63), 64, 64, 4), at = (a: number, b: number) => o.filter((_, i) => i % 64 >= a && i % 64 < b).reduce((s, v) => s + v, 0);
    expect(at(48, 64)).toBeGreaterThan(at(0, 16) * 4);
  });
  test('a grade é regular: dois pontos iguais em células iguais', () => {
    const o = halftone(grid(64, 64, () => 0.3), 64, 64, 4), row = Array.from(o.slice(20 * 64, 21 * 64));
    expect(new Set(row).size).toBeGreaterThan(1);   // há pontos e papel na mesma linha
  });
  test('níveis: um pixel estourado não achata a foto; extremos viram 0 e 1', () => {
    const l = grid(100, 10, x => 0.3 + (x / 99) * 0.2); l[0] = 0; l[1] = 1;
    levels(l);
    const mid = l[500 + 50]; expect(mid).toBeGreaterThan(0.3); expect(mid).toBeLessThan(0.7);
    expect(Math.max(...l)).toBe(1); expect(Math.min(...l)).toBe(0);
  });
  test('curva em S: preserva 0, 0,5 e 1 e afasta o meio-tom', () => {
    expect(curve(0)).toBe(0); expect(curve(1)).toBeCloseTo(1); expect(curve(0.5)).toBeCloseTo(0.5);
    expect(curve(0.25)).toBeLessThan(0.25); expect(curve(0.75)).toBeGreaterThan(0.75);
  });
  test('nitidez: acentua a borda e não mexe em área lisa', () => {
    const l = grid(16, 4, x => (x < 8 ? 0.3 : 0.7)); sharpen(l, 16, 4);
    expect(l[1 * 16 + 7]).toBeLessThan(0.3); expect(l[1 * 16 + 8]).toBeGreaterThan(0.7);
    expect(l[1 * 16 + 2]).toBeCloseTo(0.3, 2);
  });
});

import { arrivedNow, AUTO_ACC } from './missions';
import { eventEmail } from './reminders';

suite('conclusão ao chegar', () => {
  const mk = (id: string, placeId: string | null, extra: Partial<Mission> = {}): Mission => ({ id, title: id, notes: '', placeId, due: 1e13, conditions: [], status: 'open', priority: 2, ...extra });
  const world = (ms: Mission[], d: Record<string, number>): World => ({ missions: ms, places: Object.entries(d).map(([id, distance]) => ({ id, name: id, distance }) as any), now: new Date('2026-01-07T12:00:00') });
  test('só fecha dentro do raio, com lugar e GPS confiável', () => {
    const ms = [mk('a', 'p'), mk('b', 'q'), mk('c', null)];
    const w = world(ms, { p: ARRIVED - 1, q: ARRIVED + 20 });
    expect(arrivedNow(ms, w, 10).map(m => m.id)).toEqual(['a']);
    expect(arrivedNow(ms, w, AUTO_ACC + 1)).toEqual([]);       // GPS ruim: "cheguei" pode ser palpite
    expect(arrivedNow(ms, w, NaN)).toEqual([]);
  });
  test('condição pendente trava, e concluídas não voltam', () => {
    const ms = [mk('a', 'p', { conditions: [{ kind: 'hours', from: 20, to: 22 }] }), mk('b', 'p', { status: 'done' })];
    expect(arrivedNow(ms, world(ms, { p: 5 }), 5)).toEqual([]);
  });
  test('na trilha só a parada da vez fecha; chegar numa parada futura não pula as anteriores', () => {
    const ms = [mk('um', 'p', { step: 1 }), mk('dois', 'q', { step: 2 })];
    expect(arrivedNow(ms, world(ms, { p: 500, q: 10 }), 5)).toEqual([]);
    expect(arrivedNow(ms, world(ms, { p: 10, q: 10 }), 5).map(m => m.id)).toEqual(['um']);
  });
  test('e-mails de acontecimento: assunto e corpo por tipo, texto escapado', () => {
    expect(eventEmail('auto_on').subject).toMatch(/ligada/);
    expect(eventEmail('auto_off').subject).toMatch(/desligada/);
    const d = eventEmail('done', { title: 'Pagar <b>', place: 'Casa', xp: 30, auto: true });
    expect(d.subject).toBe('Missão concluída: Pagar <b>'); expect(d.text).toMatch(/Concluída ao chegar em Casa, \+30 XP/); expect(d.html).not.toContain('<b>');
    expect(eventEmail('quit', { title: 'x', xp: 0 }).text).toMatch(/sem XP/);
    const p = eventEmail('pending', { left: 2, next: 'Treino' }); expect(p.subject).toBe('Trilha pendente: faltam 2 paradas'); expect(p.text).toMatch(/próxima é Treino/);
    expect(eventEmail('pending', { left: 1 }).subject).toMatch(/falta 1 parada/);
  });
});

import { confirmEmail, eventEmail as eventEmailL, type Booked } from './reminders';
import { notifyEvent, askConfirmation } from './remindersSync';

suite('lote 6: lembretes no cliente', () => {
  const NOW = 1_800_000_000_000, H = 3600e3;
  const it = (id: string, due: number, title = id) => ({ missionId: id, title, due, priority: 2 as const });
  const bookedOf = (i: ReturnType<typeof it>, ids: string[], gen = 0): Booked => ({ [i.missionId]: { due: i.due, ids, gen, sig: contentSig(i) } });

  test('A6: renomear com o mesmo prazo cancela e reagenda (geração nova)', () => {
    const a = it('a', NOW + 5 * H, 'Pagar');
    const p = plan([{ ...a, title: 'Pagar a luz' }], bookedOf(a, ['x1', 'x2']), NOW);
    expect(p.cancel).toEqual(['x1', 'x2']);
    expect(p.schedule).toEqual([{ ...a, title: 'Pagar a luz', gen: 1 }]);
  });
  test('A6: lugar ou prioridade diferente também conta; igual mantém', () => {
    const a = { ...it('a', NOW + 5 * H), place: 'Casa' };
    expect(plan([{ ...a, place: 'Escola' }], bookedOf(a, ['x1']), NOW).cancel).toEqual(['x1']);
    expect(plan([{ ...a, priority: 3 }], bookedOf(a, ['x1']), NOW).cancel).toEqual(['x1']);
    expect(plan([a], bookedOf(a, ['x1']), NOW)).toMatchObject({ cancel: [], schedule: [] });
  });
  test('A3: concluir → desfazer → remarcar usa geração nova (o Resend não devolve os ids cancelados)', () => {
    const a = it('a', NOW + 5 * H);
    const done = plan([], bookedOf(a, ['x1', 'x2']), NOW);              // concluiu: a missão some da lista
    expect(done.cancel).toEqual(['x1', 'x2']);
    expect(done.keep.a).toMatchObject({ ids: [], gen: 1 });             // marca guarda a geração
    const back = plan([a], done.keep, NOW);                             // desfez
    expect(back.cancel).toEqual([]);
    expect(back.schedule).toEqual([{ ...a, gen: 1 }]);
  });
  test('A3: marca some quando o prazo antigo passou', () => {
    const a = it('a', NOW + 5 * H);
    expect(plan([], { a: { due: a.due, ids: [], gen: 2 } }, NOW + 6 * H).keep).toEqual({});
  });
  test('A3: sincronizar guarda geração e assinatura; falha ao agendar mantém a marca', async () => {
    const a = it('a', NOW + 5 * H);
    const ok = (async () => ({ ok: true, json: async () => ({ booked: { a: ['id_' + 'n'.repeat(20)] } }) })) as unknown as typeof fetch;
    const r = await syncReminders('a@b.co', 'p', [a], { a: { due: a.due, ids: [], gen: 1 } }, ok, [], { lang: 'pt-BR', tz: 'America/Sao_Paulo' });
    expect(r!.booked.a).toEqual({ due: a.due, ids: ['id_' + 'n'.repeat(20)], gen: 1, sig: contentSig(a) });
    const none = (async () => ({ ok: true, json: async () => ({ booked: {} }) })) as unknown as typeof fetch;
    const r2 = await syncReminders('a@b.co', 'p', [a], { a: { due: a.due, ids: [], gen: 1 } }, none, [], { lang: 'pt-BR', tz: 'America/Sao_Paulo' });
    expect(r2!.booked.a).toMatchObject({ ids: [], gen: 1 });
  });
  test('A9: 31 ids com um inválido no índice 0: nada fica preso em owed', async () => {
    const ids = ['lixo', ...Array.from({ length: 30 }, (_, i) => `em_${String(i).padStart(24, '0')}`)];
    let sent: any = null;
    const ok = (async (_u: any, init: any) => { sent = JSON.parse(init.body); return { ok: true, json: async () => ({ booked: {}, failed: [] }) }; }) as unknown as typeof fetch;
    const r = await syncReminders('', '', [], {}, ok, ids);
    expect(sent.cancel).toHaveLength(30);
    expect(sent.cancel).not.toContain('lixo');
    expect(r!.owed).toEqual([]);
  });
  test('A8: o pedido leva idioma e fuso', async () => {
    const bodies: any[] = [];
    const ok = (async (_u: any, init: any) => { bodies.push(JSON.parse(init.body)); return { ok: true, json: async () => ({ booked: {} }) }; }) as unknown as typeof fetch;
    const loc = { lang: 'en', tz: 'America/New_York' };
    await syncReminders('a@b.co', 'p', [it('a', NOW + 5 * H)], {}, ok, [], loc);
    await notifyEvent('a@b.co', 'p', 'done', {}, 'm1', ok, loc);
    await askConfirmation('a@b.co', ok, loc);
    for (const b of bodies) expect(b).toMatchObject(loc);
  });
  test('A8: texto e hora no idioma e fuso de quem usa', () => {
    const due = Date.UTC(2026, 11, 15, 19);   // 14:00 em Nova York
    const en = emailFor('soon', { title: 'Pay', priority: 2, due }, 'America/New_York', 'en');
    expect(en.subject).toBe('Due in 1 hour: Pay');
    expect(en.text).toMatch(/due at 2:00\sPM/);
    expect(emailFor('late', { title: 'Pagar', priority: 2, due }, 'America/New_York', 'es').subject).toBe('Plazo vencido: Pagar');
    expect(emailFor('soon', { title: 'Pagar', priority: 2, due }, 'America/Sao_Paulo', 'pt-BR').text).toMatch(/vence às 16:00/);
    expect(eventEmailL('auto_on', {}, 'en').subject).toBe('Auto-complete on');
    expect(confirmEmail('https://x/?c=1', 'es').subject).toBe('Confirma tu correo en Cmovee');
  });
});
