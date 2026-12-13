// Stickers 3D (Fluent Emoji 3D, Microsoft, MIT): ~35 imagens WebP de 128 px em public/stickers/, com a licença junto.
// Ficam no app (nada de rede, funciona offline no Capacitor) e pesam ~200 KB no total; só carrega a que aparece.
// Cada ícone de lugar ou conquista tem um sticker correspondente; sem correspondência, o pino.
export const STICKER: Record<string, string> = {
  // lugares (nome do ícone Phosphor → sticker)
  house: 'house', briefcase: 'briefcase', barbell: 'muscle', basket: 'cart', martini: 'cocktail', coffee: 'coffee',
  'fork-knife': 'food', 'graduation-cap': 'school', tree: 'tree', 'first-aid': 'health', 'book-open': 'books', 'map-pin': 'pin',
  // conquistas
  footprints: 'footprints', medal: 'medal', crown: 'crown', fire: 'fire', 'calendar-check': 'calendar', lightning: 'bolt',
  mountains: 'mountain', timer: 'stopwatch', 'sun-horizon': 'sunrise', 'moon-stars': 'moon', 'map-trifold': 'map',
};
/** Sticker de um ícone (lugar ou conquista); o pino se não houver. */
export const stickerOf = (iconName?: string | null) => (iconName && STICKER[iconName]) || 'pin';
