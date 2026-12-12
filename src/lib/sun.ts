// Onde está o sol agora (azimute e altura), a partir da hora e do lugar. Fórmula simplificada da NOAA:
// erro de menos de 1°, o bastante para a luz na bússola cair do lado certo.
const rad = Math.PI / 180;

/** azimuth: graus a partir do norte, sentido horário. altitude: graus acima do horizonte (negativo = noite). */
export function sunPosition(lat: number, lon: number, date = new Date()): { azimuth: number; altitude: number } {
  const day = date.getTime() / 86400000 + 2440587.5 - 2451545;          // dias desde J2000
  const g = (357.529 + 0.98560028 * day) * rad;                          // anomalia média
  const q = 280.459 + 0.98564736 * day;                                  // longitude média
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;    // longitude eclíptica
  const e = (23.439 - 0.00000036 * day) * rad;                           // inclinação da Terra
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * day) % 24;
  const H = ((gmst * 15 + lon) * rad - ra);                              // ângulo horário
  const φ = lat * rad;
  const alt = Math.asin(Math.sin(φ) * Math.sin(dec) + Math.cos(φ) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(φ) - Math.sin(φ) * Math.cos(H));
  return { azimuth: ((az / rad) % 360 + 360) % 360, altitude: alt / rad };
}
