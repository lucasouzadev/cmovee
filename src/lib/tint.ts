// Cores dos pins refletidas na interface (vidro e botão do mapa). Tudo em hex #rrggbb.
const rgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  const f = h.length === 3 ? h.split('').map(c => c + c).join('') : h.slice(0, 6);
  return [0, 2, 4].map(i => parseInt(f.slice(i, i + 2), 16) || 0) as [number, number, number];
};
const hex = (c: number[]) => '#' + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');

/** `amount` (0–1) de `base` misturado em `color`: escurece a cor do pin para virar o tom do vidro. */
export function mixHex(color: string, base: string, amount: number): string {
  const a = rgb(color), b = rgb(base);
  return hex(a.map((v, i) => v + (b[i] - v) * amount));
}

/** Média das cores: o tom que o conjunto dos pins dá ao vidro. */
export function blendHex(colors: string[]): string | null {
  if (!colors.length) return null;
  const sum = colors.map(rgb).reduce((s, c) => [s[0] + c[0], s[1] + c[1], s[2] + c[2]], [0, 0, 0]);
  return hex(sum.map(v => v / colors.length));
}

/**
 * Brilho do pin no arco do botão do mapa: o pin a `d` graus do centro do botão ilumina o trecho mais
 * perto dele; `w` cai com a distância (0–1). Sai ordenado pelo ponto do arco (`t`, 0 a 1).
 */
export function arcGlow(pins: { color: string; d: number }[], span = 24, reach = 50) {
  return pins
    .map(p => ({ color: p.color, w: Math.exp(-(p.d * p.d) / (2 * (reach / 1.6) ** 2)), t: Math.max(0, Math.min(1, 0.5 + p.d / (span * 2.5))) }))
    .filter(p => p.w > 0.06)
    .sort((a, b) => a.t - b.t);
}

const lum = (c: [number, number, number]) => {
  const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** Razão de contraste WCAG entre duas cores #rrggbb. */
export const contrastHex = (a: string, b: string) => {
  const la = lum(rgb(a)), lb = lum(rgb(b));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};
/** Tinta do ícone dentro do pino do lugar: branca enquanto passar de 3:1 (como sempre foi), escura quando a cor é clara demais.
 *  Branco fixo sumia no amarelo e no laranja (1,4 a 2:1). */
export const inkOn = (color: string) => (contrastHex('#ffffff', color) >= 3 ? '#ffffff' : '#111111');
