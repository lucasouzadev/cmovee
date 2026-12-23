import { getLocale } from '../paraglide/runtime.js';
import type { Fix } from './geo';

/** `approx`: o mapa não tem o número da porta; o ponto é o da rua e o número é o que foi digitado. */
export type Hit = { label: string; lat: number; lon: number; approx?: boolean };
type Result = { lat?: string; lon?: string; name?: string; display_name?: string; address?: Record<string, string | undefined> };

/** Número da porta escrito na busca (", 135" ou "rua x 135"). CEP não conta, nem o número que faz parte do nome da rua ("Rua 10"). */
function typedNumber(q: string, road: string) {
  const n = q.match(/(?:,\s*(?:n[º°o.]*\s*)?|\s)(\d{1,5}[a-z]?)(?=\s*(?:,|$))/i)?.[1];
  return n && !road.split(/\s+/).includes(n) ? n : undefined;
}

/** Resposta do Nominatim → até 5 endereços. Puro: ignora o que vier sem coordenada. */
export function parseNominatim(json: unknown, q = ''): Hit[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((r: Result) => {
    const lat = parseFloat(r.lat ?? ''), lon = parseFloat(r.lon ?? '');
    const a = r.address ?? {};
    const road = a.road ?? a.pedestrian ?? a.footway ?? a.path;
    const number = a.house_number ?? (road ? typedNumber(q, road) : undefined);
    const parts = [r.name !== road ? r.name : '', road && [road, number].filter(Boolean).join(' '),
      a.neighbourhood ?? a.quarter, a.suburb ?? a.city_district, a.city ?? a.town ?? a.village ?? a.municipality, a.state, a.postcode];
    const label = [...new Set(parts.filter(Boolean))].join(', ') || r.display_name;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !label) return [];
    return [{ label, lat, lon, ...(number && !a.house_number ? { approx: true } : {}) }];
  }).slice(0, 5);
}

/** Busca um endereço no Nominatim (OpenStreetMap). Só no toque em Buscar ou Enter: a regra de uso deles é 1 pedido por segundo e sem autocompletar.
 *  Com `near`, resultados perto de você vêm primeiro (viewbox sem "bounded": prefere, não obriga). */
export async function searchAddress(q: string, near?: Fix, signal?: AbortSignal): Promise<Hit[]> {
  const p = new URLSearchParams({ format: 'jsonv2', addressdetails: '1', q, limit: '5', 'accept-language': getLocale() });
  if (near) { const d = 0.4; p.set('viewbox', `${near.lon - d},${near.lat + d},${near.lon + d},${near.lat - d}`); }
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${p}`, { signal });
  if (!res.ok) throw new Error(`nominatim ${res.status}`);
  return parseNominatim(await res.json(), q);
}
