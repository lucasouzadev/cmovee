// Geometria do indicador de pino fora da tela (chip e traço na borda do mapa). Pura, para testar sem WebGL.

export type Box = { l: number; r: number; t: number; b: number };
export type Side = 'l' | 'r' | 't' | 'b';
export type Dir = { ux: number; uy: number };

/**
 * Rumo do lugar (dx leste, dy norte, em metros) → direção na tela, com o mapa girado para `turnDeg`
 * (para onde você olha fica para cima). Vale nos 360°, como o anel da bússola.
 */
export function screenDir(dx: number, dy: number, turnDeg: number): Dir {
  const h = (turnDeg * Math.PI) / 180, right = dx * Math.cos(h) - dy * Math.sin(h), fwd = dx * Math.sin(h) + dy * Math.cos(h);
  const m = Math.hypot(right, fwd) || 1;
  return { ux: right / m, uy: -fwd / m };
}

/**
 * A projeção da câmera dá o lado certo à frente, mas um ponto atrás da câmera (lugar às suas costas, a km)
 * sai espelhado para cima: o indicador nunca chegava à borda de baixo. Aí vale o rumo.
 */
export function edgeDir(proj: Dir & { front: boolean }, bearing: Dir): Dir {
  if (proj.front && proj.ux * bearing.ux + proj.uy * bearing.uy > 0) return { ux: proj.ux, uy: proj.uy };
  return bearing;
}

/** Onde a semirreta que sai de c na direção u bate na caixa, e em que lado. */
export function rayToBox(c: { x: number; y: number }, ux: number, uy: number, box: Box) {
  const tx = ux > 1e-6 ? (box.r - c.x) / ux : ux < -1e-6 ? (box.l - c.x) / ux : Infinity;
  const ty = uy > 1e-6 ? (box.b - c.y) / uy : uy < -1e-6 ? (box.t - c.y) / uy : Infinity;
  const t = Math.max(0, Math.min(tx, ty));
  const side: Side = tx < ty ? (ux > 0 ? 'r' : 'l') : (uy > 0 ? 'b' : 't');
  return { x: c.x + ux * t, y: c.y + uy * t, side };
}
