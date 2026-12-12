// Dados de teste (só os testes usam). O app em si começa vazio.
import type { Mission, Place } from './missions';
import { BASIC } from './iconsBasic';
const ic = (n: string) => BASIC.find(b => b.icon === n)!;

export const places: Place[] = [
  { id: 'casa', name: 'Casa', icon: ic('house').path, color: ic('house').color, x: 60, y: -4 },
  { id: 'academia', name: 'Academia', icon: ic('barbell').path, color: ic('barbell').color, x: 425, y: -736 },
  { id: 'bar', name: 'Bar', icon: ic('martini').path, color: ic('martini').color, x: -1395, y: -122 },
];

export function missions(now = Date.now()): Mission[] {
  const h = (n: number) => now + n * 3.6e6;
  return [
    { id: 'm1', title: 'Treino de costas', notes: '45 minutos. Levar a toalha.', placeId: 'academia', due: h(11), conditions: [], status: 'open', priority: 3 },
    { id: 'm2', title: 'Preparar o jantar', notes: 'Só depois do treino.', placeId: 'casa', due: h(13), conditions: [{ kind: 'after', missionId: 'm1' }], status: 'open', priority: 2 },
    { id: 'm3', title: 'Regar as plantas', notes: 'As da janela pegam mais sol.', placeId: 'casa', due: h(12), conditions: [{ kind: 'at', placeId: 'casa' }], status: 'open', priority: 1 },
    { id: 'm4', title: 'Encontrar a turma', notes: 'Mesa reservada no fundo.', placeId: 'bar', due: h(10), conditions: [], status: 'open', priority: 2 },
    { id: 'm5', title: 'Ligar para a família', notes: 'De qualquer lugar.', placeId: null, due: h(26), conditions: [], status: 'open', priority: 2 },
  ];
}
