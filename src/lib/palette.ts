// Paleta do mapa 3D e da bússola nos dois temas. As cores do desenho são escritas para o escuro (cinzas quentes sobre
// quase preto); no claro, cada canal troca de lado: o que era sombra vira papel, o que era luz vira grafite, e a
// relação entre as peças (rua mais clara que o chão, prédio mais claro que a rua) se inverte junto, como num negativo.
export const pal = { light: false };

const mix = (v: number) => 0.965 - v * 0.8;   // 0 (preto) → 0,965 (papel); 1 (branco) → 0,165 (grafite)
export const lightOf = (c: number) => {
  const r = Math.round(mix(((c >> 16) & 255) / 255) * 255), g = Math.round(mix(((c >> 8) & 255) / 255) * 255), b = Math.round(mix((c & 255) / 255) * 255);
  return (r << 16) | (g << 8) | b;
};
/** A cor como deve aparecer no tema atual. */
/** `l`: cor própria para o claro (o negativo só serve de reserva): mapa claro não é o escuro invertido; rua clara sobre chão cinza, prédio mais escuro que o chão. */
export const tone = (c: number, l?: number) => (pal.light ? (l ?? lightOf(c)) : c);
