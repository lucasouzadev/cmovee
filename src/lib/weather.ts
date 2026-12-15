// Chuva agora no ponto do usuário, pela Open-Meteo (gratuita, sem chave). Só roda com uma missão sendo seguida.
// Privacidade: a posição sai arredondada a 2 casas (~1 km) e não leva nada que identifique a pessoa.
export const rainUrl = (lat: number, lon: number) =>
  `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lon.toFixed(2)}&current=precipitation&timezone=auto`;

/** mm/h agora, ou null se a consulta falhar (sem rede, limite, resposta estranha): sem dado, sem aviso. */
export async function fetchRain(lat: number, lon: number, get: typeof fetch = fetch, ms = 6000): Promise<number | null> {
  try {
    const r = await get(rainUrl(lat, lon), { signal: AbortSignal.timeout(ms) });
    if (!r.ok) return null;
    const v = (await r.json())?.current?.precipitation;
    return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
  } catch { return null; }
}
