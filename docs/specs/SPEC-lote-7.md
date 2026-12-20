# Spec: Lote 7 — mapa mais cheio, nomes de ruas e lugares, arco que dá a volta, missão programada

Status: DECISÕES RESPONDIDAS, AGUARDANDO APROVAÇÃO DA SPEC. Nada aqui foi implementado.
Origem: QA do dono em aparelho (capturas IMG_9017/9018 e gravação de 20/12/2026, Barra/Marapendi, RJ).

## Mapa de capacidades

| Módulo | Responsabilidade | Depende de |
|---|---|---|
| `map-density` | Desenhar mais do mundo real (prédios, ruas, terreno) sem engasgar celular fraco | — |
| `map-names` | Nomes de rua (todas as classes), estabelecimentos, praias, mar, morros | — |
| `edge-ring` | Indicador de pino fora da tela dá a volta inteira, sem sobrepor rótulos | — |
| `mission-schedule` | `startAt` na missão: "academia às 15h"; aviso ao chegar perto | `reminders` |

Ordem: `edge-ring` (bug, pequeno) → `map-names` → `map-density` → `mission-schedule`.
Motivo: o arco é defeito visível e isolado; nomes e densidade mexem no mesmo motor (`tiles.ts`) e a densidade precisa de medição; a programação é feature nova e a única que toca e-mail.

## O que já se sabe (investigado, não suposto)
- Os blocos (`sudeste.pmtiles`, z14) trazem `poi` (centenas de nomes por bloco: restaurante, academia, farmácia, escola…), `housenumber`, `transportation_name` (ruas `minor`, `tertiary`, `service`), `landuse`, `water_name`, `aeroway`. Hoje `tiles.ts` só lê `place`, `water_name`, `park`, `mountain_peak` e vias `motorway…secondary`. **Os dados já estão no arquivo: não precisa mexer na VPS.**
- Limites atuais: `MAX = 1800` itens por tipo, raio do anel 550–1000 m (`ring.ts`). Num bloco da Barra há só 3 prédios no OSM; parte do "vazio" é falta de dado no OpenStreetMap e não se resolve no app. O que o app pode: desenhar o que existe (ruas pequenas, quadras `landuse`, lotes, árvores, números de casa) e tirar o corte.
- O "arco" é a barra vermelha ao lado do chip do pino de borda. O chip é preso a um retângulo (`clampPin` em `MapCard.svelte`) com margem grande embaixo (`b: h − EDGE − 60`) e em cima (chip "onde estou"): nunca fica na borda de baixo e só desliza em três lados. Dois chips próximos se sobrepõem (visto: "14 m" sobre o pino do restaurante).

## Objetivo e critérios de aceite

### edge-ring
- Pino fora da tela percorre as quatro bordas e os cantos, como na bússola; ângulo do pino = posição na borda.
- Dois chips próximos se afastam (sem sobrepor chip nem rótulo de distância).
- Nenhum chip sob botões do topo, chip "onde estou", painel do lugar ou crédito.
- Teste unitário de `clampPin`/afastamento (borda de baixo alcançada; 360° monotônico) + cenário em `e2e/layout.mjs` com pinos nos quatro lados.

### map-names
- Ruas: todas as classes nomeadas (`minor`, `service`, `tertiary`…), com prioridade e espaçamento mínimo para não poluir; rótulo acompanha a rua, legível (nunca de cabeça para baixo).
- Lugares: `poi` nomeados por prioridade de `rank`/classe (comércio, saúde, ensino, lazer), só em zoom próximo; limite de rótulos na tela.
- Água e relevo: mar/baía/lagoa (`water_name`), praia (`landcover sand` com nome vizinho), morros.
- Cores de rótulo por tema continuam vindo de `palette.ts` (contraste ≥ 4,5 pelo `e2e/layout`).
- Testes: `tiles.test.ts` com os `.mvt` de `tiles-fixtures` (conta e escolhe nomes; limites; deduplicação na borda de blocos).

### map-density
- Medir antes: tempo de carga de blocos, memória e quadros/s no RJ em aparelho fraco (já exigido no lote 6, item "map-render").
- Desenhar: `landuse` (residencial/comercial/industrial) como chão sutil, mais caminhos e ruas de serviço, lotes, árvores; subir `MAX` por prioridade de distância, não corte seco.
- Orçamento: não piorar quadros/s medidos; se piorar, nível de detalhe por distância (perto tudo, longe só massa).
- Honestidade: onde o OSM não tem prédio, o app não inventa prédio.

### mission-schedule
- `Mission.startAt?: number` ("começa às"). Criar/editar missão com data e hora de início, além do prazo (`due`).
- Antes de `startAt` a missão fica "em espera" (a mesma trava das condições, com cadeado): aparece em Tarefas com "começa hoje às HH:MM" e a bússola/mapa/trilha/chegada automática a ignoram. Em `startAt` libera sozinha. (Decisão de implementação: reaproveitar o estado "locked" em vez de esconder a missão.)
- Com o app aberto: toast + vibração em `startAt` ("Hora de começar") e, já na hora, ao chegar a ≤300 m do lugar ("Perto de X"); uma vez cada, e sem repetir se o app foi reaberto mais de 30 min depois da hora.
- Aviso ao chegar perto: com o app aberto, toast + vibração (mesmo raio das condições de chegada que já existem).
- Aviso por e-mail (decisão sua): reaproveita `reminders` (Resend): um terceiro slot `start` (além de "em breve"/"atrasada") enviado em `startAt`, reagendado se `startAt` mudar; usuário sem e-mail confirmado não recebe, sem erro. E-mail não sabe de proximidade: avisa que está na hora.
- Fuso e idioma como nos lembretes atuais; reprogramar ou concluir cancela o e-mail pendente.
- Testes: regra pura (`agendada`/`ativa` por horário), migração de missões antigas sem `startAt`, `reminders` com hora, cenário e2e com relógio simulado.

## Comandos
```
Check:  npm run check      Testes: npx vitest run      Build: npm run build
E2E:    npm run e2e        Visual: npm run e2e:layout  Jornada: node e2e/jornada.mjs <url> <pasta>
```

## Limites
- **Sempre:** check + vitest + build antes de push; testes com Resend simulado; chave do Resend só como segredo da Vercel; `npm run e2e:layout` nos módulos com tela.
- **Perguntar antes:** adicionar dependência, mudar variáveis de ambiente na Vercel, regras de firewall, `maxDuration`/plano, tocar na VPS.
- **Nunca:** push no `main` ou PR sem ordem; e-mail real sem OK; chave em código ou chat; pular teste para ficar verde.

## Fora do escopo (decidido)
- Notificação nativa com app fechado e localização em segundo plano (exige plugin do Capacitor; fica para um lote próprio se o e-mail não bastar).
- Gerar dados que o OSM não tem; mudar o arquivo de blocos na VPS.

## Riscos
- Densidade e nomes custam memória e quadros/s em celular fraco → medir primeiro, orçamento por distância.
- Rótulos de rua em 3D com inclinação: legibilidade → fatia própria com captura.
- E-mail na hora marcada não prova proximidade → texto do e-mail não promete isso.

## Seguimento (fora deste lote)
- **Aviso com o app fechado (notificação local + localização em segundo plano):** exige configurar plugin(s) do Capacitor (o projeto só tem `@capacitor/core` e `android` hoje, sem plugin de notificação/geolocalização). Dono pediu para guardar como seguimento da issue; entra só em lote próprio, com aprovação da dependência.
