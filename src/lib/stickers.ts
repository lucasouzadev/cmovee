// Stickers do Noto Emoji (Google, Apache 2.0), em SVG, extraídos do pacote @svgmoji/noto: ~13 arquivos, ~100 KB, locais.
// Uso contido: só como recompensa (conquistas e o selo do avatar). Ícones de lugar e missão continuam sendo os do app.
export const STICKER: Record<string, string> = {
  footprints: 'footprints', medal: 'medal', crown: 'crown', fire: 'fire', 'calendar-check': 'calendar', lightning: 'bolt',
  mountains: 'mountain', timer: 'stopwatch', 'sun-horizon': 'sunrise', 'moon-stars': 'moon', 'map-trifold': 'map',
};
/** Sticker de uma conquista pelo nome do ícone dela; a estrela se não houver. */
export const stickerOf = (iconName?: string | null) => (iconName && STICKER[iconName]) || 'star';
