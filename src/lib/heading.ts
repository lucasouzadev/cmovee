import { norm } from './geo';

type CompassEvent = DeviceOrientationEvent & { webkitCompassHeading?: number };
type Permission = { requestPermission?: () => Promise<'granted' | 'denied'> };

/** iOS entrega o rumo pronto; o Android entrega alpha no sentido oposto. */
export function readHeading(e: CompassEvent, screenAngle: number): number | null {
  if (typeof e.webkitCompassHeading === 'number' && e.webkitCompassHeading >= 0) return norm(e.webkitCompassHeading + screenAngle);
  if (e.absolute && e.alpha !== null) return norm(360 - e.alpha + screenAngle);
  return null;
}

/** Chame dentro de um toque: o iOS só libera o sensor assim. Rejeita se não houver sensor. */
export async function startCompass(onHeading: (deg: number) => void): Promise<() => void> {
  if (typeof DeviceOrientationEvent === 'undefined') throw new Error('no-sensor');
  const ask = (DeviceOrientationEvent as unknown as Permission).requestPermission;
  if (ask && (await ask.call(DeviceOrientationEvent)) !== 'granted') throw new Error('denied');

  const name = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
  return new Promise((resolve, reject) => {
    const stop = () => window.removeEventListener(name, listen as EventListener);
    const timer = setTimeout(() => { stop(); reject(new Error('no-sensor')); }, 2000);
    const listen = (e: Event) => {
      const deg = readHeading(e as CompassEvent, screen.orientation?.angle ?? 0);
      if (deg === null) return;
      clearTimeout(timer);
      onHeading(deg);
      resolve(stop);
    };
    window.addEventListener(name, listen as EventListener);
  });
}

/** Inclinação do aparelho (graus): x = para os lados (gamma), y = para frente e trás (beta, 0 = na mão, ~40°).
 *  Usa o mesmo evento da bússola; no iOS a permissão já foi pedida por startCompass. */
export function watchTilt(onTilt: (x: number, y: number) => void): () => void {
  const listen = (e: DeviceOrientationEvent) => {
    if (e.beta === null || e.gamma === null) return;
    onTilt(Math.max(-45, Math.min(45, e.gamma)), Math.max(-45, Math.min(45, e.beta - 40)));
  };
  window.addEventListener('deviceorientation', listen);
  return () => window.removeEventListener('deviceorientation', listen);
}
