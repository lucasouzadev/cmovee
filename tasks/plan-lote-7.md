# Plano: lote 7

Spec: `docs/specs/SPEC-lote-7.md`. Ordem: `edge-ring` → `map-names` → `map-density` → `mission-schedule`. Uma fatia = um commit, TDD (teste vermelho primeiro), `check` + `vitest` + `build` por fatia, `npm run e2e:layout` nas que têm tela.

## 1. edge-ring
1. RED: teste de `clampPin` para a posição de baixo e para 360° (extrair a função para `src/lib/edgePin.ts`, pura). GREEN.
2. Afastar chips próximos (relaxamento por ângulo). Teste de não sobreposição.
3. Cenário `mapa: pinos nos quatro lados` em `e2e/layout.mjs`.

## 2. map-names
1. RED: fixtures dão nomes de rua `minor/service` e `poi` com limites. Estender `tiles.ts` (`Label.k`: `rua`, `lugar`) e `osm.ts`.
2. Escolha com prioridade, espaçamento mínimo e teto por tela; deduplicar entre blocos.
3. Desenho: rótulo seguindo a rua, tamanho por classe, cores por tema (`palette.ts`).
4. Captura no `e2e/layout.mjs` (contraste dos rótulos nos dois temas).

## 3. map-density
1. Medir (script `e2e/perf-map.mjs`): blocos, memória, quadros/s; registrar linha de base na spec.
2. `landuse` como chão; ruas de serviço e caminhos; `MAX` por distância com nível de detalhe.
3. Reexecutar medição; se piorar além do orçamento, reduzir.

## 4. mission-schedule
1. RED: `scheduled(m, now)` e migração sem `startAt` (`missions.test.ts`). GREEN.
2. Formulário: campo "Começa às" (DateReel já existe); Tarefas mostra agendadas.
3. Bússola/trilha ignoram agendadas; entram em `startAt`.
4. `reminders`/`api/lembretes.ts`: e-mail em `startAt` (Resend simulado), cancelamento ao reprogramar/concluir.
5. Aviso ao chegar perto com app aberto (toast + vibração) e e2e com relógio simulado.
