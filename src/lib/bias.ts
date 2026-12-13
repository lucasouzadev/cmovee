import { delta, norm } from './geo';

// Correção do rumo da bússola pelo GPS. O sensor do celular erra por um desvio quase fixo (metal do carro, celular inclinado),
// e o GPS em movimento sabe para onde você anda de verdade. Em movimento medimos "sensor − curso do GPS" e suavizamos;
// parado, o desvio é aplicado ao sensor e some devagar (outro jeito de segurar o aparelho = outro desvio).

export type Bias = { off: number; n: number };
export const NO_BIAS: Bias = { off: 0, n: 0 };
export const MIN_SPEED = 3;       // m/s: abaixo disso o curso do GPS é ruído
export const MAX_ACC = 25;        // m: GPS pior que isso não serve de régua
export const MAX_OFF = 60;        // °: diferença maior que isso é outro problema (celular de lado, curva), não desvio
export const ALPHA = 0.15;        // peso de cada medida nova
export const HALF_LIFE = 180;     // s: parado, o desvio cai pela metade a cada 3 minutos

/** Nova estimativa a partir de uma leitura (sensor e curso em graus). Devolve a mesma se a leitura não serve. */
export function learn(b: Bias, sensor: number, course: number | null | undefined, speed: number | null | undefined, acc: number): Bias {
  if (!Number.isFinite(sensor) || course == null || !Number.isFinite(course) || !(speed != null && speed >= MIN_SPEED) || !(acc <= MAX_ACC)) return b;
  const d = delta(course, sensor);                       // sensor − curso, de −180 a 180
  if (Math.abs(d) > MAX_OFF) return b;
  if (b.n >= 3 && Math.abs(d - b.off) > 40) return b;    // salto brusco: GPS torto naquele instante
  return { off: b.n === 0 ? d : b.off + (d - b.off) * ALPHA, n: b.n + 1 };
}
/** Parado: o desvio vai a zero com o tempo (`seconds` desde a leitura anterior). */
export const decay = (b: Bias, seconds: number): Bias => (b.n ? { off: b.off * 0.5 ** (Math.max(0, seconds) / HALF_LIFE), n: b.n } : b);
export const apply = (sensor: number, b: Bias) => norm(sensor - b.off);
