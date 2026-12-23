import { getLocale } from '../paraglide/runtime.js';
import type { Fix } from './geo';

/** `approx`: o ponto é o da rua (o mapa não tem o número da porta) ou só o do bairro. */
export type Hit = { label: string; lat: number; lon: number; approx?: 'rua' | 'bairro' };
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
    return [{ label, lat, lon, ...(number && !a.house_number ? { approx: 'rua' as const } : {}) }];
  }).slice(0, 5);
}

const CEP = /(?:cep\s*:?\s*)?(?<!\d)(\d{2})[.\s]?(\d{3})[-.\s]?(\d{3})(?!\d)/i;
const ABREV: Record<string, string> = { av: 'avenida', r: 'rua', estr: 'estrada', est: 'estrada', pç: 'praça', pc: 'praça', rod: 'rodovia', al: 'alameda', trav: 'travessa', tv: 'travessa' };

/** O que foi digitado, em qualquer formato: CEP (com ou sem separação), número da porta e o texto limpo para o mapa. */
export function readQuery(q: string) {
  const m = q.match(CEP);
  let text = (m ? q.replace(m[0], ' ') : q)
    .replace(/[\s,]+(?:apto?|apartamento|bloco|bl|casa|sala|loja)\.?\s*(?:\d+\w?|[a-z])(?=\s*(?:,|$))/gi, '')
    .replace(/(?:\bn[º°]|\bn\.|\bn[uú]mero\b|\bn(?=\s*\d))\s*(?=\d)/gi, '')
    .replace(/\s+/g, ' ').replace(/^[\s,]+|[\s,]+$/g, '');
  text = text.replace(/^([a-zç]+)\.?(?=\s)/i, (w, k) => ABREV[k.toLowerCase()] ?? w);
  // Com CEP, o que sobra com dígitos é o número; sem CEP, só vale depois de vírgula ou no fim.
  const number = m ? text.match(/(?<!\d)\d{1,5}[a-z]?(?![\w])/gi)?.pop() : text.match(/(?:,\s*|\s)(\d{1,5}[a-z]?)(?=\s*(?:,|$))/i)?.[1];
  return { cep: m ? m[1] + m[2] + m[3] : undefined, number, text };
}

/** Busca no Nominatim (OpenStreetMap). Só no toque em Buscar ou Enter: a regra de uso deles é 1 pedido por segundo e sem autocompletar.
 *  Com `near`, resultados perto de você vêm primeiro (viewbox sem "bounded": prefere, não obriga). */
async function nominatim(q: string, near?: Fix, signal?: AbortSignal, extra: Record<string, string> = {}): Promise<unknown> {
  const p = new URLSearchParams({ format: 'jsonv2', addressdetails: '1', q, limit: '5', 'accept-language': getLocale(), ...extra });
  if (near) { const d = 0.4; p.set('viewbox', `${near.lon - d},${near.lat + d},${near.lon + d},${near.lat - d}`); }
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${p}`, { signal });
  if (!res.ok) throw new Error(`nominatim ${res.status}`);
  return res.json();
}
const pause = () => new Promise(r => setTimeout(r, 1100));

type Via = { erro?: unknown; cep?: string; logradouro?: string; bairro?: string; localidade?: string; uf?: string };

/** CEP: o ViaCEP diz a rua, o bairro e a cidade; o mapa diz onde fica. Nunca procura o número do CEP no mundo todo. */
async function byCep(cep: string, number: string | undefined, near?: Fix, signal?: AbortSignal): Promise<Hit[]> {
  const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`, { signal });
  if (!res.ok) throw new Error(`viacep ${res.status}`);
  const v = (await res.json()) as Via;
  if (v.erro || !v.localidade) throw new Error('cep');
  const find = async (parts: (string | undefined)[]) => {
    const list = await nominatim(parts.filter(Boolean).join(', '), near, signal, { countrycodes: 'br' });
    return Array.isArray(list) ? (list as Result[]) : [];
  };
  let list = await find([v.logradouro, v.logradouro ? '' : v.bairro, v.localidade, v.uf]), area = !v.logradouro;
  if (!list.length && v.logradouro) { await pause(); list = await find([v.bairro, v.localidade, v.uf]); area = true; }
  // A mesma rua passa por vários bairros: prefere o trecho do bairro do CEP.
  const r = list.find(x => x.address?.suburb === v.bairro) ?? list[0];
  const lat = parseFloat(r?.lat ?? ''), lon = parseFloat(r?.lon ?? '');
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [];
  const street = [v.logradouro, v.logradouro ? number : ''].filter(Boolean).join(' ');
  const label = [street, v.bairro, v.localidade, v.uf, v.cep].filter(Boolean).join(', ');
  const exact = !area && number && r.address?.house_number === number;
  return [{ label, lat, lon, ...(area ? { approx: 'bairro' as const } : exact ? {} : { approx: 'rua' as const }) }];
}

export async function searchAddress(q: string, near?: Fix, signal?: AbortSignal): Promise<Hit[]> {
  const { cep, number, text } = readQuery(q);
  if (cep) return byCep(cep, number, near, signal);
  let hits = parseNominatim(await nominatim(text, near, signal), text);
  // Número que o mapa não conhece pode zerar a busca: tenta a rua sozinha e mantém o número digitado.
  if (!hits.length && number) {
    await pause();
    const street = text.replace(new RegExp(`[\\s,]+${number}(?=\\s*(?:,|$))`, 'i'), '');
    hits = parseNominatim(await nominatim(street, near, signal), text);
  }
  return hits;
}
