# Spec: modo painel no computador

**Estado: aprovado pelo dono em 2026-12-22.** Pedido (2026-12-22): telas grandes sem mobilidade não iniciam missões e afins; o app vira algo visual, um painel.

## Objetivo
No computador, a pessoa acompanha; quem age é o celular.

## Suposições (decisões em aberto)
1. "Computador" = aparelho com mouse (`(hover: hover) and (pointer: fine)`), não a largura da janela. Tablet e celular seguem iguais.
2. No painel não há: iniciar, parar ou concluir missão, trilha, rota até um lugar, pedir localização em movimento, avisos de chegada.
3. Ficam: mapa (com os controles de girar e zoom), lista de missões e lugares, progresso/nível/selos, perfil, tema.
4. Criar e editar missões e lugares: **pode**.
5. Juntar os dados do celular com o computador: fora deste trabalho.

## Limite importante
Os dados ficam só no aparelho (`localStorage`). O painel no computador **não mostra o que foi feito no celular** sem conta e sincronização, que são outro projeto (servidor, login, privacidade).

## Critérios de aceite
- Com mouse: nenhum botão de iniciar, parar ou concluir aparece em nenhuma tela; o mapa abre e navega.
- Com toque: nada muda.
- Testes unitários da regra "é painel?" e um teste de navegador para cada um dos dois perfis.

## Limites
- Sempre: check, vitest e build antes do push.
- Perguntar antes: dependência nova, variável na Vercel, qualquer servidor ou conta.
- Nunca: merge ou push no main sem ordem.

## Comandos
`npm run check` · `npx vitest run` · `npm run build` · `npm run e2e`
