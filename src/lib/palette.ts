// Paleta do mapa 3D e da bússola nos dois temas. As cores do desenho são escritas para o escuro (cinzas quentes sobre
// quase preto); no claro, cada canal troca de lado: o que era sombra vira papel, o que era luz vira grafite, e a
// relação entre as peças (rua mais clara que o chão, prédio mais claro que a rua) se inverte junto, como num negativo.
export const pal = { light: false };

const mix = (v: number) => 0.965 - v * 0.8;   // 0 (preto) → 0,965 (papel); 1 (branco) → 0,165 (grafite)
export const lightOf = (c: number) => {
  const r = Math.round(mix(((c >> 16) & 255) / 255) * 255), g = Math.round(mix(((c >> 8) & 255) / 255) * 255), b = Math.round(mix((c & 255) / 255) * 255);
  return (r << 16) | (g << 8) | b;
};
/** A cor como deve aparecer no tema atual. `l`: cor própria para o claro (o negativo só serve de reserva): mapa claro não é o escuro invertido; rua clara sobre chão cinza, prédio mais escuro que o chão. */
export const tone = (c: number, l?: number) => (pal.light ? (l ?? lightOf(c)) : c);

/** Cores do terreno do mapa 3D: [escuro, claro]. Uma tabela só; o desenho (areaMesh, city) pede pelo nome.
 *  O claro não é o escuro invertido: rua clara sobre chão cinza, prédio mais escuro que o chão. */
export const TERRAIN = {
  wallTop: [0x5a5a5a, 0xb9b8b3], wallBase: [0x222222, 0x8f8e8a],
  roof: [0x7c7c7c, 0xcfcec9], roofLine: [0xbdbdbd, 0x5f5e5a],
  sand: [0x3b362b, 0xe8e0cd], park: [0x1d2b1f, 0xd6dccb], lot: [0x242424, 0xdddcd7], pitch: [0x1f1f1f, 0xd1d7c8],
  lotLine: [0x6a6a6a, 0xa3a99b], pitchLine: [0x9a9a9a, 0x7f8b78],
  zone: [0x2d2d31, 0xd7d6d0],
  water: [0x0c1a26, 0xb9c6d0],
  street: [0x3e3e3e, 0xf7f6f3], avenue: [0x4c4c4c, 0xffffff], curb: [0x5e5e5e, 0xc4c3be], path: [0x4a4a4a, 0xcbcac4],
  tree: [0x2c2c2c, 0xd2d1cc], lamp: [0xffe9cf, 0xe0a94a], window: [0xffd7a0, 0xe0a94a],
  haze: [0x464544, 0xe7e6e2], ground: [0x232323, 0xe2e1dd], groundEmpty: [0x3a3a3a, 0xdddbd6],
} as const satisfies Record<string, readonly [number, number]>;
export type Terrain = keyof typeof TERRAIN;
/** A cor da peça `k` do terreno no tema atual. */
export const paint = (k: Terrain) => tone(TERRAIN[k][0], TERRAIN[k][1]);
