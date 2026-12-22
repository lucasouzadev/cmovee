import type { Fix } from './geo';

export type Hit = { label: string; lat: number; lon: number };
type Feature = { geometry?: { coordinates?: unknown }; properties?: Record<string, string | undefined> };

/** Resposta do Photon → até 5 endereços. Puro: ignora o que vier sem coordenada ou sem nada para mostrar. */
export function parsePhoton(json: unknown): Hit[] {
  const list = (json as { features?: Feature[] } | null)?.features;
  if (!Array.isArray(list)) return [];
  return list.flatMap(f => {
    const [lon, lat] = (Array.isArray(f.geometry?.coordinates) ? f.geometry.coordinates : []) as number[];
    const p = f.properties ?? {};
    const street = [p.street, p.housenumber].filter(Boolean).join(' ');
    const label = [...new Set([p.name, street, p.district, p.city, p.state, p.country].filter(Boolean))].join(', ');
    return Number.isFinite(lat) && Number.isFinite(lon) && label ? [{ label, lat, lon }] : [];
  }).slice(0, 5);
}

/** Endereço do pedido. Com `near`, o que fica perto vem primeiro; a posição vai arredondada (≈1 km), o bastante para isso. */
export function photonUrl(q: string, near?: Fix) {
  const p = new URLSearchParams({ q, limit: '5' });
  if (near) { p.set('lat', near.lat.toFixed(2)); p.set('lon', near.lon.toFixed(2)); }
  return `https://photon.komoot.io/api/?${p}`;
}

/** Sugestões enquanto se digita, pelo Photon (OpenStreetMap), feito para isso. Uso justo: quem chama espera a pausa na digitação. */
export async function searchAddress(q: string, near?: Fix, signal?: AbortSignal): Promise<Hit[]> {
  const res = await fetch(photonUrl(q, near), { signal });
  if (!res.ok) throw new Error(`photon ${res.status}`);
  return parsePhoton(await res.json());
}
