import { delta, norm, type Pos } from './geo';

/** Rua fina demais (caminho, beco) não serve de referência para virar o mapa. */
const MIN_W = 3;
/** Só vale a rua que está a esta distância (m) de você. */
const REACH = 120;

/**
 * Para onde virar o mapa ao abri-lo: o rumo (graus a partir do norte) da rua mais perto de `at`, no sentido que fica mais
 * perto de onde o aparelho aponta (`heading`). Assim a rua aparece "em pé" na tela em vez de atravessada, e quem abre o mapa
 * distraído, de lado, não acha que o mapa está errado. Sem rua por perto devolve null (o mapa segue o aparelho).
 */
export function streetAxis(roads: { pts: [number, number][]; w: number }[], at: Pos, heading: number): number | null {
  let best = Infinity, bearing = 0;
  for (const r of roads) {
    if (r.w < MIN_W) continue;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, ay] = r.pts[i], [bx, by] = r.pts[i + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
      if (!l2) continue;
      const t = Math.max(0, Math.min(1, ((at.x - ax) * dx + (at.y - ay) * dy) / l2));
      const d = Math.hypot(at.x - (ax + dx * t), at.y - (ay + dy * t));
      if (d < best) { best = d; bearing = norm((Math.atan2(dx, dy) * 180) / Math.PI); }
    }
  }
  if (best > REACH) return null;
  const other = norm(bearing + 180);
  return Math.abs(delta(heading, bearing)) <= Math.abs(delta(heading, other)) ? bearing : other;
}
