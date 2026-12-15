// Anel de blocos ao redor do usuário (lote 6, M4): o mapa 3D carrega um disco em volta de você, refaz o disco
// quando você anda, e solta o que ficou para trás. Quem anda rápido ganha um disco maior.
// Medido no RJ (docs/specs/medidas-mapa-lote-6.md): a 1000 m já são 4 blocos (400–700 KB) e ~1500 prédios em
// Copacabana e na Tijuca; de 1500 m em diante o limite de 1800 prédios corta tudo e só cresce o custo de montar.
// Lugares salvos fora do anel continuam como ilhas (islands.ts).
// Sem importações: as regras daqui servem a App, tiles, islands e advisories sem puxar o leitor de blocos.

/** Raio do anel a pé ou parado (m): o bairro de sempre. A bússola mostra ~215 m, então sobra margem. */
export const RING_MIN = 550;
/** Raio máximo do anel (m): acima disso o limite de prédios corta e o custo de montar só cresce (medição no RJ). */
export const RING_MAX = 1000;
/** Ilhas só até esta distância do anel (mais longe, arrastar até lá não faz sentido). */
export const ISLE_MAX = 4000;

/** Quão à frente o mapa já carrega: ~45 s de caminho na velocidade atual (m/s), de 400 m (a pé, parado) a 2,5 km (carro, moto). */
export const visionAhead = (speed: number | null | undefined) => Math.round(Math.min(2500, Math.max(400, (speed ?? 0) * 45)));

/** Raio do anel na velocidade atual: 80% da vista à frente, em degraus de 50 m (velocidade oscilando não refaz o anel).
 *  A pé, de ônibus ou de moto na cidade fica no bairro de sempre; cresce em via rápida. */
export const ringRadius = (speed: number | null | undefined) =>
  Math.min(RING_MAX, Math.max(RING_MIN, Math.round((visionAhead(speed) * 0.8) / 50) * 50));

/** Andou mais que isto do centro do anel: monta o próximo (o atual continua na tela até o novo chegar). */
export const recenterAt = (radius: number) => radius * 0.45;
/** Saiu do anel de vez: some, em vez de mostrar o bairro errado. */
export const dropAt = (radius: number) => radius + 30;

/** Até onde o mapa mostra algo: o anel mais as ilhas dos lugares salvos. Além disso, só a bússola aponta. */
export const mapReach = (radius: number) => radius + ISLE_MAX;
/** Maior alcance possível (anel no máximo). */
export const MAP_REACH_M = mapReach(RING_MAX);
