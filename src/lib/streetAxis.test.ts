import { describe, expect, test } from 'vitest';
import { streetAxis } from './streetAxis';

const road = (pts: [number, number][], w = 6) => ({ pts, w });
// x = leste, y = norte, em metros
const leste = road([[-100, 0], [100, 0]]);       // rua que corre de oeste a leste
const norte = road([[0, -100], [0, 100]]);       // rua que corre de sul a norte

describe('rumo da rua mais perto', () => {
  test('rua leste-oeste: devolve 90° ou 270°, o que ficar mais perto de onde o aparelho aponta', () => {
    expect(streetAxis([leste], { x: 0, y: 5 }, 80)).toBeCloseTo(90, 5);
    expect(streetAxis([leste], { x: 0, y: 5 }, 100)).toBeCloseTo(90, 5);
    expect(streetAxis([leste], { x: 0, y: 5 }, 260)).toBeCloseTo(270, 5);
  });
  test('rua norte-sul: 0° ou 180°', () => {
    expect(streetAxis([norte], { x: 4, y: 0 }, 20)).toBeCloseTo(0, 5);
    expect(streetAxis([norte], { x: 4, y: 0 }, 170)).toBeCloseTo(180, 5);
    expect(streetAxis([norte], { x: 4, y: 0 }, 350)).toBeCloseTo(0, 5);   // vira pelo lado curto
  });
  test('escolhe a rua mais perto, não a mais comprida', () => {
    expect(streetAxis([leste, norte], { x: 30, y: 3 }, 0)).toBeCloseTo(90, 5);
  });
  test('rua diagonal NE-SW: 45° ou 225°', () => {
    const d = road([[-50, -50], [50, 50]]);
    expect(streetAxis([d], { x: 3, y: -3 }, 10)).toBeCloseTo(45, 4);
  });
  test('sem rua por perto (ou só caminho fino) devolve nada e deixa como está', () => {
    expect(streetAxis([], { x: 0, y: 0 }, 0)).toBeNull();
    expect(streetAxis([leste], { x: 0, y: 300 }, 0)).toBeNull();
    expect(streetAxis([road([[-100, 0], [100, 0]], 1.5)], { x: 0, y: 3 }, 0)).toBeNull();
  });
});
