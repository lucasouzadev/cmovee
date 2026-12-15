// XP base por prioridade e a perda por prazo vencido. Fica num módulo puro (sem textos traduzidos) porque o
// servidor dos lembretes (api/) também importa: ali não existe o Paraglide.
export const BASE_XP: Record<1 | 2 | 3, number> = { 1: 10, 2: 25, 3: 50 };
/** Perda por prazo vencido: metade do XP base da prioridade, uma vez só por missão. */
export const missedXp = (m: { priority: 1 | 2 | 3 }) => Math.round((BASE_XP[m.priority] ?? 25) / 2);
