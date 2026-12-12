// Gera src/lib/icons.json: os ícones Phosphor (peso "fill", MIT) com nome, etiquetas e o desenho (path).
// Roda à mão quando atualizar o pacote: `node scripts/icons.mjs`. Marcas ficam de fora (não são lugares).
import { icons } from '@phosphor-icons/core';
import { readFileSync, writeFileSync } from 'node:fs';
const dir = new URL('../node_modules/@phosphor-icons/core/assets/fill/', import.meta.url);
const out = [];
for (const i of icons) {
  if (i.categories.includes('brands')) continue;
  const svg = readFileSync(new URL(`${i.name}-fill.svg`, dir), 'utf8');
  const d = [...svg.matchAll(/<path d="([^"]+)"/g)].map(m => m[1]).join(' ');
  if (!d || svg.includes('<circle') || svg.includes('<rect')) { if (!d) continue; }
  out.push([i.name, [...new Set([...i.tags, ...i.categories])].filter(t => !t.startsWith('*')).join(' '), d]);
}
writeFileSync(new URL('../src/lib/icons.json', import.meta.url), JSON.stringify(out));
console.log(out.length, 'ícones');

// Atalhos do seletor de lugar e ícones da interface: só estes vão no pacote principal.
const byName = Object.fromEntries(out.map(([n, , d]) => [n, d]));
const BASIC = [['house', 'Casa', '#ffd00d'], ['briefcase', 'Trabalho', '#4aa8ff'], ['barbell', 'Academia', '#ff3c82'], ['basket', 'Mercado', '#ff9f2e'], ['martini', 'Bar', '#28e882'], ['coffee', 'Café', '#c8a27a'], ['fork-knife', 'Restaurante', '#ff7a59'], ['graduation-cap', 'Escola', '#7aa2ff'], ['tree', 'Parque', '#5ad17a'], ['first-aid', 'Saúde', '#ff5a5a'], ['book-open', 'Estudo', '#b98cff'], ['map-pin', 'Outro', '#d0d0d0']];
writeFileSync(new URL('../src/lib/iconsBasic.ts', import.meta.url),
  '// Gerado por scripts/icons.mjs (Phosphor, peso fill, MIT). Atalhos que aparecem primeiro no seletor.\n' +
  '// Ficam fora do pacote grande para o app desenhar os lugares sem carregar a biblioteca inteira.\n' +
  'export type IconPick = { icon: string; label: string; color: string; path: string };\nexport const BASIC: IconPick[] = [\n' +
  BASIC.map(([n, l, c]) => `  { icon: '${n}', label: '${l}', color: '${c}', path: '${byName[n]}' },`).join('\n') + '\n];\n');
const UI = ['footprints', 'medal', 'crown', 'fire', 'calendar-check', 'lightning', 'mountains', 'timer', 'sun-horizon', 'moon-stars', 'map-trifold', 'corners-out', 'crosshair', 'navigation-arrow', 'trophy', 'camera', 'magnifying-glass', 'lock-simple', 'star', 'compass', 'map-pin', 'check', 'pencil-simple', 'plus', 'trash', 'stop', 'text-aa', 'palette', 'arrow-up-right', 'sparkle'];
writeFileSync(new URL('../src/lib/uiIcons.ts', import.meta.url),
  '// Gerado por scripts/icons.mjs (Phosphor, peso fill, MIT): ícones da interface (conquistas, botões).\n' +
  'export const UI: Record<string, string> = {\n' + UI.map(n => `  '${n}': '${byName[n]}',`).join('\n') + '\n};\n');
