import { getLocale } from '../paraglide/runtime.js';
import type { Fix } from './geo';

export type Hit = { label: string; lat: number; lon: number };

/** Resposta do Nominatim → até 5 endereços. Puro: ignora o que vier sem coordenada. */
export function parseNominatim(json: unknown): Hit[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((r: { display_name?: string; lat?: string; lon?: string }) => {
    const lat = parseFloat(r.lat ?? ''), lon = parseFloat(r.lon ?? '');
    return Number.isFinite(lat) && Number.isFinite(lon) && r.display_name ? [{ label: r.display_name, lat, lon }] : [];
  }).slice(0, 5);
}

/** Busca um endereço no Nominatim (OpenStreetMap). Só no toque em Buscar: a regra de uso deles é 1 pedido por segundo e sem autocompletar.
 *  Com `near`, resultados perto de você vêm primeiro (viewbox sem "bounded": prefere, não obriga). */
export async function searchAddress(q: string, near?: Fix, signal?: AbortSignal): Promise<Hit[]> {
  const p = new URLSearchParams({ format: 'jsonv2', q, limit: '5', 'accept-language': getLocale() });
  if (near) { const d = 0.4; p.set('viewbox', `${near.lon - d},${near.lat + d},${near.lon + d},${near.lat - d}`); }
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${p}`, { signal });
  if (!res.ok) throw new Error(`nominatim ${res.status}`);
  return parseNominatim(await res.json());
}
