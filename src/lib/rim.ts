// Contorno arredondado do cartão do mapa, para o traço de "lugar fora da vista" andar por ele inteiro, cantos curvos incluídos
// (como o anel da bússola). Pura, para testar sem WebGL. Medido em px a partir do canto de cima à esquerda, no sentido horário.

export type RimGeom = { w: number; h: number; /** afastamento do traço até a borda do cartão */ inset: number; /** raio do canto do cartão */ radius: number };

const geo = (g: RimGeom) => {
  const x0 = g.inset, y0 = g.inset, x1 = g.w - g.inset, y1 = g.h - g.inset;
  // O traço é paralelo à borda: o raio dele é o do cartão menos o afastamento (nunca maior que meia lateral).
  const R = Math.max(0, Math.min(g.radius - g.inset, (x1 - x0) / 2, (y1 - y0) / 2));
  const a = x1 - x0 - 2 * R, b = y1 - y0 - 2 * R, q = (Math.PI * R) / 2;
  return { x0, y0, x1, y1, R, a, b, q, L: 2 * a + 2 * b + 4 * q };
};

export const rimLength = (g: RimGeom) => geo(g).L;

/** Ponto do contorno a `s` px do começo da reta de cima (dá a volta: s fora de [0, L) é reduzido). */
export function rimAt(g: RimGeom, s0: number) {
  const { x0, y0, x1, y1, R, a, b, q, L } = geo(g);
  let s = ((s0 % L) + L) % L;
  if (s < a) return { x: x0 + R + s, y: y0 };
  s -= a;
  if (s < q) { const t = s / R; return { x: x1 - R + R * Math.sin(t), y: y0 + R - R * Math.cos(t) }; }
  s -= q;
  if (s < b) return { x: x1, y: y0 + R + s };
  s -= b;
  if (s < q) { const t = s / R; return { x: x1 - R + R * Math.cos(t), y: y1 - R + R * Math.sin(t) }; }
  s -= q;
  if (s < a) return { x: x1 - R - s, y: y1 };
  s -= a;
  if (s < q) { const t = s / R; return { x: x0 + R - R * Math.sin(t), y: y1 - R + R * Math.cos(t) }; }
  s -= q;
  if (s < b) return { x: x0, y: y1 - R - s };
  s -= b;
  const t = s / R;
  return { x: x0 + R - R * Math.cos(t), y: y0 + R - R * Math.sin(t) };
}

/** Posição no contorno do ponto dele mais perto de p (p pode estar em cima da quina do retângulo, fora da curva). */
export function rimParam(g: RimGeom, p: { x: number; y: number }) {
  const { x0, y0, x1, y1, R, a, b, q } = geo(g);
  const cx = Math.min(x1 - R, Math.max(x0 + R, p.x)), cy = Math.min(y1 - R, Math.max(y0 + R, p.y));
  const inX = p.x >= x0 + R && p.x <= x1 - R, inY = p.y >= y0 + R && p.y <= y1 - R;
  if (!inX && !inY) {   // zona de canto: o ângulo em volta do centro do canto
    const right = p.x > cx, bottom = p.y > cy, ang = Math.atan2(p.y - cy, p.x - cx);
    // t = ângulo percorrido dentro do canto, 0..π/2, no sentido horário
    if (right && !bottom) return a + (ang + Math.PI / 2) * R;
    if (right && bottom) return a + q + b + ang * R;
    if (!right && bottom) return 2 * a + 2 * q + b + (ang - Math.PI / 2) * R;
    const t = ang > 0 ? ang - Math.PI : ang + Math.PI;   // canto de cima à esquerda: de π (esquerda) a 3π/2 (cima)
    return 2 * a + 3 * q + 2 * b + t * R;
  }
  if (inX && inY) {   // dentro: o lado mais perto
    const d = [p.y - y0, x1 - p.x, y1 - p.y, p.x - x0], m = Math.min(...d);
    if (m === d[0]) return Math.min(a, Math.max(0, p.x - (x0 + R)));
    if (m === d[1]) return a + q + Math.min(b, Math.max(0, p.y - (y0 + R)));
    if (m === d[2]) return a + q + b + q + Math.min(a, Math.max(0, x1 - R - p.x));
    return 2 * a + 3 * q + b + Math.min(b, Math.max(0, y1 - R - p.y));
  }
  if (inX) return p.y < (y0 + y1) / 2 ? p.x - (x0 + R) : a + 2 * q + b + (x1 - R - p.x);
  return p.x > (x0 + x1) / 2 ? a + q + (p.y - (y0 + R)) : 2 * a + 3 * q + b + (y1 - R - p.y);
}

/** Caminho SVG do traço de comprimento 2·half centrado em sMid, andando pelo contorno (passa pelos cantos). */
export function rimPath(g: RimGeom, sMid: number, half: number, step = 3) {
  const n = Math.max(2, Math.ceil((2 * half) / step));
  let d = '';
  for (let i = 0; i <= n; i++) {
    const p = rimAt(g, sMid - half + (2 * half * i) / n);
    d += `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
  }
  return d;
}

/**
 * Põe cada chip no contorno, o mais perto possível de onde ele quer (`s`), pulando o que não cabe:
 * `ok` recusa pontos em cima de controles; `clash` recusa pontos em cima de chips já postos (a ordem da lista é a prioridade).
 * Devolve onde cada um ficou. Sem lugar livre, fica onde pediu.
 */
export function placeAlong(g: RimGeom, wants: { id: string; s: number }[], ok: (p: { x: number; y: number }) => boolean, clash: (a: { x: number; y: number }, b: { x: number; y: number }) => boolean, step = 4) {
  const L = rimLength(g), out = new Map<string, { s: number; x: number; y: number }>();
  for (const w of wants) {
    let pick: { s: number; x: number; y: number } | null = null;
    for (let k = 0; k <= L / 2 / step && !pick; k++) {
      for (const sign of k ? [1, -1] : [1]) {
        const s = w.s + sign * k * step, p = rimAt(g, s);
        if (ok(p) && [...out.values()].every(q => !clash(p, q))) { pick = { s, ...p }; break; }
      }
    }
    out.set(w.id, pick ?? { s: w.s, ...rimAt(g, w.s) });
  }
  return out;
}
