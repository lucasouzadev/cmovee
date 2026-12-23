// Regras do mapa que não dependem da tela: como cada pino aparece e quando vale recalcular os nomes.

/** Pino a menos disto de você (m) cobriria a sua seta: some. Menor que o raio de chegada (missions.ARRIVED):
 *  a casa a 60 m continua com pino; só a missão seguida some ao chegar, trocada pelo anel que pulsa. */
export const PIN_COVER_M = 12;
/** Além de FAR_K × o alcance da vista, o pino vira marcador de borda (senão perto e longe parecem iguais). */
export const FAR_K = 1.6;
/** Até onde a câmera mostra o chão (m) para uma distância de câmera `dist`. */
export const viewReach = (dist: number) => dist * 32 * 0.3;

export type PinMode = 'drop' | 'edge' | 'hidden';
/** Um só lugar decide o pino: gota no chão, marcador na borda ou escondido. */
export function pinMode(p: { distance: number; arrivedHere: boolean; d: number; reach: number; onScreen: boolean }): PinMode {
  if (p.arrivedHere || p.distance <= PIN_COVER_M) return 'hidden';
  return !p.onScreen || p.d > p.reach * FAR_K ? 'edge' : 'drop';
}

/** Estado da câmera que muda o que os nomes mostram. */
export type ViewSig = { x: number; y: number; turn: number; pitch: number; dist: number; w: number; h: number };
const MOVE_M = 1, TURN_DEG = 0.5;
/** A vista mudou o bastante para refazer nomes e "onde estou"? Abaixo disso, a mesma lista serve (nada é criado por quadro). */
export function viewMoved(a: ViewSig | null, b: ViewSig) {
  if (!a) return true;
  const turn = Math.abs((((b.turn - a.turn) % 360) + 540) % 360 - 180);
  return Math.hypot(b.x - a.x, b.y - a.y) >= MOVE_M || turn >= TURN_DEG || a.pitch !== b.pitch || a.dist !== b.dist || a.w !== b.w || a.h !== b.h;
}

/** Chave de um nome na tela. A rua repete o nome ao longo do trecho: só o texto não serve (chave repetida derruba a lista toda). */
export const nameId = (n: { k: string; t: string; x: number; y: number }) => `${n.k}:${n.t}:${n.x},${n.y}`;
