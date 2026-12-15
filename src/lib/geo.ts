import { getLocale } from '../paraglide/runtime.js';
import { m as msg } from '../paraglide/messages.js';
export const norm = (d: number) => ((d % 360) + 360) % 360;

/** Menor giro de a até b, entre -180 e 180. Evita a volta completa ao cruzar o norte. */
export const delta = (a: number, b: number) => norm(b - a + 180) - 180;

/** Segue o alvo com suavização independente da taxa de quadros. tau em segundos. */
export const follow = (current: number, target: number, dt: number, tau: number) =>
  current + delta(current, target) * (1 - Math.exp(-dt / tau));

/** Posição desenhada indo até a medida, sem pulo: o GPS chega ~1 vez por segundo, a tela desenha 30–60.
 *  Acima de `snap` metros (bairro novo, GPS que salta) vai direto, para não "voar" pelo mapa. */
export const GLIDE = 0.35;
export function glide(cur: Pos, to: Pos, dt: number, tau = GLIDE, snap = 150): Pos {
  const dx = to.x - cur.x, dy = to.y - cur.y;
  if (Math.hypot(dx, dy) > snap) return { x: to.x, y: to.y };
  const k = 1 - Math.exp(-dt / tau);
  return { x: cur.x + dx * k, y: cur.y + dy * k };
}

/** Quanto maior, mais estável e mais lento. Aumente se o ponteiro tremer. */
export const SMOOTH = 0.28;

/** Ícones chegam depois do anel: é o atraso que dá peso ao giro. */
export const LAG = 0.22;

export function turnHint(d: number) {
  const a = Math.round(Math.abs(d));
  if (a <= 8) return msg.turn_ahead();
  if (a >= 172) return msg.turn_back();
  return d > 0 ? msg.turn_right({ a }) : msg.turn_left({ a });
}

export const meters = (m: number) =>
  m < 1000 ? `${Math.round(m)} m` : `${new Intl.NumberFormat(getLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(m / 1000)} km`;

export type Pos = { x: number; y: number }; // metros: x = leste, y = norte

/** Rumo de a até b em graus (0 = norte, 90 = leste). */
export const bearingTo = (a: Pos, b: Pos) => norm((Math.atan2(b.x - a.x, b.y - a.y) * 180) / Math.PI);

export const distTo = (a: Pos, b: Pos) => Math.hypot(b.x - a.x, b.y - a.y);

/** Anda `m` metros na direção `deg`. */
export const walk = (p: Pos, deg: number, m: number): Pos => {
  const a = (deg * Math.PI) / 180;
  return { x: p.x + Math.sin(a) * m, y: p.y + Math.cos(a) * m };
};

export type Fix = { lat: number; lon: number };

/** Latitude/longitude → metros a partir de `o`. Plano local: erro ~0,5% em até alguns km, de sobra aqui. */
export const toMeters = (p: Fix, o: Fix): Pos => ({
  x: (p.lon - o.lon) * 111320 * Math.cos((o.lat * Math.PI) / 180),
  y: (p.lat - o.lat) * 110540,
});
