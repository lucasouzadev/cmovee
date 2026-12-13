import type { Fix } from './geo';

export type GpsFix = Fix & { acc: number; course?: number | null; speed?: number | null };
export type GpsError = 'denied' | 'unavailable';

/** Acompanha o GPS. Devolve a função que para. Só funciona em HTTPS (ou localhost). */
export function startGps(onFix: (f: GpsFix) => void, onError: (e: GpsError) => void): () => void {
  if (!('geolocation' in navigator)) { onError('unavailable'); return () => {}; }
  const id = navigator.geolocation.watchPosition(
    p => onFix({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, course: p.coords.heading, speed: p.coords.speed }),
    e => onError(e.code === 1 ? 'denied' : 'unavailable'),
    { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
  return () => navigator.geolocation.clearWatch(id);
}
