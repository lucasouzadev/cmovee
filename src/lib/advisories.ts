// Avisos simples de percurso, como num app de corrida: sem "vire à esquerda", só o que explica por que o mapa ou a linha podem não estar
// como o usuário espera (destino longe demais, GPS fraco ou perdido, internet ruim, chuva). Função pura: recebe o estado, devolve a lista.
export type AdviceId = 'gps_lost' | 'gps_weak' | 'offline' | 'slow' | 'far' | 'rain';
export type Advice = { id: AdviceId; level: 'warn' | 'info'; n?: number };

/** Até onde o mapa carrega (m) a partir do usuário: além disso o destino só aparece na bússola e como ilha. Ajustado pelo lote do mapa. */
export const MAP_REACH_M = 6000;
export const GPS_WEAK_M = 60;       // precisão pior que isso: a posição pode saltar vários metros
export const GPS_LOST_MS = 20000;   // sem leitura há tanto tempo: túnel, garagem ou prédio alto
export const RAIN_MM = 0.2;         // mm/h a partir de quando é chuva de verdade

export type AdviceInput = {
  now: number;
  gps: 'ask' | 'wait' | 'on' | 'denied' | 'unavailable';
  acc: number | null;               // precisão da última leitura (m)
  lastFixAt: number | null;         // quando chegou a última leitura
  goalDistance: number | null;      // distância ao destino seguido (m); null se não segue nada
  online: boolean;
  netType?: string;                 // navigator.connection.effectiveType
  rtt?: number;                     // navigator.connection.rtt (ms)
  rain: number | null;              // mm/h agora no ponto; null se não sabemos
  following: boolean;               // há missão sendo seguida (chuva só importa com o usuário a caminho)
};

/** Do mais importante ao menos: o que impede de se orientar vem antes do que só incomoda. */
export function advise(s: AdviceInput): Advice[] {
  const out: Advice[] = [];
  if (s.gps === 'on' && s.lastFixAt != null && s.now - s.lastFixAt > GPS_LOST_MS) out.push({ id: 'gps_lost', level: 'warn', n: Math.round((s.now - s.lastFixAt) / 1000) });
  else if (s.gps === 'on' && s.acc != null && s.acc > GPS_WEAK_M) out.push({ id: 'gps_weak', level: 'warn', n: Math.round(s.acc) });
  if (!s.online) out.push({ id: 'offline', level: 'warn' });
  else if (s.netType === 'slow-2g' || s.netType === '2g' || (s.rtt != null && s.rtt > 1500)) out.push({ id: 'slow', level: 'info' });
  if (s.goalDistance != null && s.goalDistance > MAP_REACH_M) out.push({ id: 'far', level: 'info', n: s.goalDistance });
  if (s.following && s.rain != null && s.rain >= RAIN_MM) out.push({ id: 'rain', level: 'info', n: s.rain });
  return out;
}
