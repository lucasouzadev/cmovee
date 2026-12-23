/**
 * Modo painel: aparelho com mouse fica parado, então só acompanha. Vê, cria e edita; iniciar, parar e concluir missões
 * são coisas do celular. A largura da janela não conta (tablet anda com a pessoa).
 */
type Match = (q: string) => { matches: boolean };
export const isPanel = (match: Match | undefined) => !!match?.('(hover: hover) and (pointer: fine)').matches;
export const panel = isPanel(typeof matchMedia === 'function' ? q => matchMedia(q) : undefined);
