# Spec: Lote 6 — lembretes seguros, vidro leve, mapa de verdade, tema em uma fonte

Status: DECISÕES RESPONDIDAS, AGUARDANDO APROVAÇÃO DA SPEC. Nada aqui foi implementado.

## Mapa de capacidades (Phase 0)

O pedido junta 5 capacidades que dá para entregar e testar separadas.

| Módulo | Responsabilidade | Depende de |
|---|---|---|
| `reminders-api` | Endpoint `api/lembretes.ts`: segurança, idempotência, tempo de execução | — |
| `reminders-client` | `src/lib/reminders.ts` e `remindersSync.ts`: plano, idioma/fuso, contabilidade de cancelados | `reminders-api` |
| `route-glass` | `route.ts` (destino fora das ruas) e `glass/dirty.ts` (laço que nunca para) | — |
| `map-render` | Visão de renderização do RJ, alcance, nomes e pinos eficientes, cores dos rótulos por tema | — |
| `theme-boot` | Uma só fonte para tema (index.html, theme.ts, chrome.ts, paleta do terreno) | `map-render` (cores dos rótulos) |

Ordem: `reminders-api` → `reminders-client` → `route-glass` → `map-render` → `theme-boot`.
Motivo: o primeiro tem risco de segurança e de lembrete que nunca sai; o último é o que mais depende dos outros.

## Objetivo
Fechar o que ficou aberto depois do lote 5: 10 achados do code review, os itens "Pulado" do `/simplify`, e a renderização do mapa estilo jogo que você pediu (RJ inteiro, visão que cresce com a velocidade). Usuário final: pessoa que roda o app a pé, de moto, ônibus ou carro no RJ.

## Comandos
```
Check:  npm run check
Testes: npx vitest run
Build:  npm run build
E2E:    npm run e2e                      (UI + API; ONLY='UI 13' filtra)
Jornada: node e2e/jornada.mjs <url> <pasta>   (SCHEMES=dark,light)
```
Antes de qualquer push: check, vitest, build. Push só no branch `claude/gifted-rubin-x6q8ly`; `main` só por ordem sua.

## Estrutura
```
api/                 endpoints Vercel (não importam src/paraglide)
src/lib/             regras puras e motores (reminders, route, tiles, islands, palette…)
src/lib/glass/       motor de vidro
src/lib/ui/          componentes
e2e/                 ui.mjs, api.mjs, jornada.mjs
docs/specs/          esta spec
```

## Estilo
Comentários em pt-BR explicando o porquê; regras puras testáveis fora de componentes; constantes nomeadas em vez de números soltos.
```ts
/** Até onde o mapa carrega (m) a partir do usuário. */
export const MAP_REACH_M = 6000;
```

## Módulos

### M1 `reminders-api` (achados 3, 4, 5, 7, 10)
- **A5 Segurança:** o link de confirmação sai de uma URL fixa (variável de ambiente), nunca do `Origin`. O regex `cmovee[\w-]*.vercel.app` é removido ou restrito. Limite de pedidos por endereço e por origem.
  - Aceite: POST `confirm` com `Origin: https://cmovee-evil.vercel.app` gera link para o domínio canônico; sem o limite, o 6º pedido por minuto é recusado (429).
- **A3 Reagendar após cancelar:** a chave de idempotência inclui uma geração que muda depois do cancelamento.
  - Aceite: concluir → desfazer → remarcar a mesma missão cria e-mails novos (ids diferentes dos cancelados).
- **A4 Reenvio no mesmo dia:** o token passa a ser determinístico por dia, ou a chave deixa de depender do corpo.
  - Aceite: dois `confirm` seguidos no mesmo dia: o segundo responde 200, não 502.
- **A10 Eventos sem `ref`:** a chave inclui hash do conteúdo; um envio deduplicado só vira `sent: true` se o conteúdo for igual.
  - Aceite: ligar, desligar, ligar a conclusão automática na mesma hora envia a confirmação final.
- **A7 Tempo de execução:** limite de itens por chamada e orçamento de tempo; devolve resultado parcial com `booked` do que conseguiu.
  - Aceite: 15 missões com Resend simulado lento: a resposta chega dentro do orçamento e o cliente guarda o parcial.

### M2 `reminders-client` (achados 6, 8, 9)
- **A6:** cada reserva guarda hash de título, lugar e prioridade; `plan()` recria se mudar, não só o `due`.
  - Aceite: renomear uma missão com o mesmo prazo recancela e reagenda; o e-mail sai com o título novo.
- **A8:** o cliente manda idioma e fuso; o servidor formata hora e texto nesses valores (pt-BR, en, es).
  - Aceite: usuário em inglês, fuso de Nova York: "due at 2:00 PM" no horário local.
- **A9:** o cliente filtra ids inválidos antes de fatiar 30; ids inválidos saem de `owed`.
  - Aceite: lista de 31 com um id inválido no índice 0: nada fica preso em `owed`.

### M3 `route-glass` (achados 1, 2)
- **A1:** `attach()` só usa raios até o `limit` recebido.
  - Aceite: destino a 250 m da rua mais perto com limite 60 → `partial = true` e trecho final reto.
- **A2:** o laço do vidro ignora animações infinitas e remove elementos desconectados.
  - Aceite: com o ponto de espera do GPS piscando, o vidro para de refazer a foto (0 quadros redesenhados em 2 s parado).

### M4 `map-render` (itens "Pulado")
- Visão de renderização do RJ inteiro: carregar em anel ao redor do usuário, soltar o que ficou para trás, alcance que cresce com a velocidade (`visionAhead`); `MAP_REACH_M` derivado do alcance real em vez de 6000 fixo; ilhas continuam para lugares fora do anel.
- `placeNames`/`whereAmI`: recalcular só quando a vista andou o bastante (≈1 m ou 0,5°), sem criar objetos por quadro.
- Pinos: um só `pinMode` (gota, borda ou escondido) e um raio de "chegou" compartilhado com a lógica de chegada, no lugar de `p.distance > 12` e `L * 1.6` soltos.
- Cores dos rótulos (`.nm.*`) e do aviso de atenção como variáveis CSS por tema.
  - Aceite: renderização medida no RJ (Copacabana, Tijuca, Barra) em carga de blocos e quadros por segundo; rótulos legíveis no claro e no escuro; E2E de jornada cobre o chip de bairro.

### M5 `theme-boot` (itens "Pulado")
- Uma só fonte para chave do tema, cores de base e regra de resolução (hoje em `index.html`, `theme.ts`, `chrome.ts`, `app.css`); `applyTheme` define `data-theme`, `light` e cor das barras juntos.
- Tabela única `TERRAIN` de cores [escuro, claro] em `palette.ts`.
- Reaproveitar o rótulo de dia do `DateReel` em `MissionForm`.
  - Aceite: trocar uma cor base em um lugar muda os quatro; UI 13c continua passando.

## Testes
Vitest para regras puras (idempotência, plano de lembretes, `attach`, `visionAhead`, filtros de ids); E2E de API para M1 com Resend simulado (nada real é enviado); E2E de UI e jornada para M3–M5. Cada achado ganha um teste que falha antes da correção.

## Limites
- **Sempre:** check + vitest + build antes de push; chave do Resend só como segredo da Vercel; testes com Resend simulado.
- **Perguntar antes:** adicionar dependência, mudar variáveis de ambiente na Vercel, regras de firewall, mudar `maxDuration`/plano, tocar na VPS (`mapa-tiles`).
- **Nunca:** push no `main` ou PR sem ordem; enviar e-mail real sem OK; colocar a chave em código ou chat; pular teste para ficar verde.

## Critérios de sucesso
1. Os 10 achados têm teste que falhava e passa.
2. Link de confirmação nunca aponta para domínio de terceiro.
3. Um lembrete cancelado e remarcado sempre sai.
4. Mapa do RJ: anel carregando e soltando sem travar; medida e registrada.
5. Tema: uma fonte; sem quadro escuro ao abrir no claro.
6. `npm run e2e` completo e jornada (claro e escuro) passam.

## Não verificado até aqui
iPhone real (barras do Safari, GPS, toque), Resend real, Open-Meteo real, produção, desempenho do mapa em aparelho fraco.

## Decisões do dono (respondidas)
1. **Link de confirmação:** URL fixa `https://cmovee.ponto.club`, em variável de ambiente; o `Origin` deixa de ser usado. Previews da Vercel mandam o link para produção.
2. **Limite de pedidos:** os dois. Regra de firewall da Vercel como barreira principal (eu proponho o texto; você aprova no painel) e contador por e-mail no código como reserva.
3. **Idempotência:** chave com geração (sobe a cada cancelamento) + hash do conteúdo.
4. **Tempo da função:** resultado parcial com orçamento de tempo e menos itens por chamada; serve ao plano Hobby (10 s) e ao Pro. O cliente completa na sincronização seguinte.
5. **Idioma e fuso:** o app envia os dois em cada pedido; o servidor formata nesses valores.
6. **Mapa:** anel de blocos ao redor do usuário, solta o que ficou para trás, alcance cresce com a velocidade; ilhas só para lugares fora do anel. Medir carga, memória e quadros por segundo no RJ e em aparelho fraco.
7. **Ordem:** `reminders-api` → `reminders-client` → `route-glass` → `map-render` → `theme-boot`.
8. **Itens estruturais do /simplify:** todos entram (módulos `map-render` e `theme-boot`).

## Perguntas ainda abertas
- Aprovar esta spec e o mapa de capacidades? Só depois disso começo o plano (`tasks/plan.md`) e as tarefas.
- Valor do limite de pedidos (sugestão: 5 confirmações por IP por hora e 1 por e-mail por dia, como hoje) e texto da regra de firewall: confirmo com você antes de propor no painel.
