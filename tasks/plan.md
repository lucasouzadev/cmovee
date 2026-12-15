# Plano: lote 6

Spec: `docs/specs/SPEC-lote-6.md` (aprovada pelo dono; decisões registradas nela).

Ordem dos módulos: `reminders-api` → `reminders-client` → `route-glass` → `map-render` → `theme-boot`.

## Verificação por módulo
- `npm run check`, `npx vitest run`, `npm run build`.
- E2E relevante (`npm run e2e` com `ONLY=...`); suíte completa antes do push final.
- Push só no branch `claude/gifted-rubin-x6q8ly`. Nada no `main` sem ordem explícita.

## 1. reminders-api (achados 3, 4, 5, 7, 10)
- URL de confirmação fixa `https://cmovee.ponto.club` por variável de ambiente; `Origin` deixa de ser usado.
- Contador de confirmações por IP e por e-mail no código (1 por e-mail por dia; 5 por IP por hora) como reserva.
- Chave de idempotência com geração e hash do conteúdo.
- Confirmação no mesmo dia não cai em 409.
- Orçamento de tempo com resultado parcial e limite de itens por chamada.
- Testes Vitest e E2E de API com Resend simulado.

## 2. reminders-client (achados 6, 8, 9)
- Hash de título, lugar e prioridade por reserva; `plan()` recria se mudar.
- Idioma e fuso enviados em cada pedido.
- Filtro de ids inválidos antes de fatiar 30.

## 3. route-glass (achados 1, 2)
- `attach()` só usa raios até o `limit` recebido.
- Laço do vidro ignora animações infinitas e remove elementos desconectados.

## 4. map-render (itens "Pulado" do /simplify)
- Medir carga de blocos, memória e quadros por segundo no RJ e em aparelho fraco antes de fechar o desenho do anel.
- Anel de blocos ao redor do usuário; ilhas só para lugares fora do anel.
- `MAP_REACH_M` derivado do alcance real.
- Cache de `placeNames`/`whereAmI` por movimento mínimo.
- `pinMode` e raio de "chegou" compartilhado.
- Cores dos rótulos e do aviso como variáveis CSS por tema.

## 5. theme-boot (itens "Pulado" do /simplify)
- Uma fonte para chave do tema, cores de base e resolução.
- `applyTheme` define `data-theme`, `light` e cor das barras juntos.
- Tabela `TERRAIN` de cores [escuro, claro] em `palette.ts`.
- Rótulo de dia do `DateReel` reaproveitado em `MissionForm`.

## Pendências do dono
- Texto da regra de firewall (proposto; aplicar no painel da Vercel é ação sua).
- Confirmar se o plano da conta tem limite de taxa em regras de firewall.
