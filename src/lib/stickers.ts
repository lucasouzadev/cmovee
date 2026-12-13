// Adesivos do Cmovee: desenhados aqui, em SVG, sem biblioteca de emoji nem de terceiros (os ícones são o Phosphor do app, MIT).
// Cada adesivo é um recorte (die-cut): contorno branco grosso, corpo colorido com degradê, ícone em relevo, brilho e sombra.
export type Shape = 'circle' | 'squircle' | 'burst' | 'shield' | 'hex' | 'pill' | 'star';
export type Spec = { shape: Shape; a: string; b: string; ink: string; icon: string };

export const SPEC: Record<string, Spec> = {
  first:   { shape: 'circle',   a: '#ffe14d', b: '#ffb800', ink: '#2a1d00', icon: 'footprints' },
  ten:     { shape: 'burst',    a: '#ff9a7a', b: '#ff5a36', ink: '#fff6f0', icon: 'medal' },
  fifty:   { shape: 'shield',   a: '#c9a6ff', b: '#8a55f0', ink: '#fff', icon: 'crown' },
  streak3: { shape: 'circle',   a: '#ff6aa0', b: '#e0185f', ink: '#fff', icon: 'fire' },
  streak7: { shape: 'squircle', a: '#7cc4ff', b: '#2f86e6', ink: '#fff', icon: 'calendar-check' },
  busy:    { shape: 'star',     a: '#fff27a', b: '#ffc400', ink: '#2a1d00', icon: 'lightning' },
  hard:    { shape: 'squircle', a: '#ffbe5c', b: '#f07a00', ink: '#2b1500', icon: 'mountains' },
  ontime:  { shape: 'circle',   a: '#9db8ff', b: '#4f6fe0', ink: '#fff', icon: 'timer' },
  early:   { shape: 'pill',     a: '#ffd86b', b: '#ff8a3d', ink: '#3a1a00', icon: 'sun-horizon' },
  night:   { shape: 'circle',   a: '#4b4f9e', b: '#1f2160', ink: '#ffe58a', icon: 'moon-stars' },
  map:     { shape: 'hex',      a: '#7be08a', b: '#27b055', ink: '#06280f', icon: 'map-trifold' },
  compass: { shape: 'circle',   a: '#fff1b0', b: '#e8b400', ink: '#3a2a00', icon: 'compass' },
};

const poly = (pts: [number, number][]) => 'M' + pts.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L') + 'Z';
const ring = (n: number, r: (t: number) => number) => poly(Array.from({ length: n }, (_, i) => { const t = (i / n) * 2 * Math.PI - Math.PI / 2, k = r(t); return [60 + k * Math.cos(t), 60 + k * Math.sin(t)] as [number, number]; }));

// Formas em um quadrado 120×120; o corpo é desenhado com borda da mesma cor (cantos arredondados).
export const PATH: Record<Shape, string> = {
  circle: 'M60 8a52 52 0 1 0 0 104 52 52 0 1 0 0-104z',
  squircle: 'M38 8h44a30 30 0 0 1 30 30v44a30 30 0 0 1-30 30H38A30 30 0 0 1 8 82V38A30 30 0 0 1 38 8z',
  burst: ring(180, t => 50 + 5 * Math.cos(12 * t)),
  shield: 'M60 8l46 14v34c0 28-18 46-46 56C32 102 14 84 14 56V22z',
  hex: ring(6, () => 54),
  pill: 'M40 26h40a34 34 0 0 1 0 68H40a34 34 0 0 1 0-68z',
  star: ring(16, t => (Math.round(((t + Math.PI / 2) / (2 * Math.PI)) * 16) % 2 === 0 ? 54 : 40)),
};
