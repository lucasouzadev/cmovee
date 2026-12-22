# Cmovee

Antigo nome de trabalho: Bússola.

Tarefas como missões num mapa de jogo. Uma bússola noturna com o bairro real em 3D aponta para onde cada missão está.
Veja `PROMPT.md` para o escopo, as fases e o que está feito.

## Rodar

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # testes da lógica (giro, sensor, missões, posição, blocos do mapa)
npm run check      # tipos
npm run build      # versão web em dist/
```

Sensor de direção só funciona em HTTPS (iPhone) e em aparelho real. No computador, arraste o disco
ou use as setas ← →.

**Produção:** push no `main` publica em https://cmovee.ponto.club (Vercel). Antes de qualquer push: `npm run check`, `npx vitest run`, `npm run build`.

**Capacitor (iOS/Android):** `npm run sync` gera a web e copia para `ios/` e `android/`.
Precisa de Node 24 ou mais novo. Abrir o projeto iOS exige Mac com Xcode.

## Como está dividido

| Arquivo | Papel |
|---|---|
| `src/lib/geo.ts` | Matemática: menor giro, suavização, rumo, distância, andar. Sem tela, fácil de testar. |
| `src/lib/missions.ts` | Modelo: missão, lugar, condições, travada ou liberada, arco do prazo. |
| `src/lib/city.ts` | Cena 3D (Three.js), carregada à parte: a mesma serve à bússola e ao mapa expandido. |
| `src/lib/MapCard.svelte` | Mapa expandido: cartão que cresce do disco; arrastar, pinça, pinos, norte. |
| `src/lib/tiles.ts` | Blocos do mapa (PMTiles em mapa.ponto.club) → bairro em metros; cache no aparelho. |
| `src/lib/Compass.svelte` | Disco, anel, ícones, arcos, linha até o destino e rastro. |
| `src/lib/heading.ts` | Sensor de direção (iOS e Android) e permissão. |
| `src/App.svelte` | Estado do app, painel de missões, avisos, GPS e sensor. |
| `src/lib/MissionForm.svelte` | Criar e editar missão: título, notas, lugar, prazo e as 4 condições. |
| `src/lib/store.ts` | Salva missões, lugares e posições em `localStorage`; descarta dado estragado. |
| `src/lib/Profile.svelte`, `profile.ts` | Perfil para tela grande: nome, frases, próximas, diário. Sem gráficos. |
| `src/lib/osm.ts`, `areaMesh.ts` | Bairro pela Overpass (reserva dos blocos), tipo `Area`, malhas 3D. |
| `src/lib/game.ts` | XP, nível, sequência de dias, conquistas (calculados do histórico). |
| `src/lib/glass/` | Vidro líquido dos botões (motor MIT de bilalgursen/liquid-glass). |
| `src/lib/geocode.ts` | Endereço → coordenadas (Nominatim/OpenStreetMap), só ao tocar em Buscar. |
| `src/lib/gps.ts` | GPS do navegador (`watchPosition`). |
| `src/lib/mock.ts`, `fixtures.ts` | Ponto de partida antes do 1º sinal do GPS; dados só para testes. |

## Decisões e motivos

- **Svelte 5 + Vite:** pouco código por tela e bundle pequeno; o app roda igual na web e no Capacitor.
- **Capacitor:** um código só para web, iOS e Android. Não roda em relógio, por isso o relógio é um app à parte.
- **Three.js carregado depois:** a bússola responde na hora e continua funcionando se o aparelho não tiver WebGL.
- **Posição em metros (x leste, y norte), rumo e distância calculados:** o mesmo modelo serve para a caminhada simulada
  e para o GPS, que só precisa converter latitude/longitude em metros. Nada na tela muda quando o GPS entrar.
- **GPS e não contagem de passos:** passos acumulam erro a cada curva; o GPS dá a posição com erro de alguns metros.
  Passos podem ajudar em lugar fechado, só no app nativo.
- **Linha reta até o destino:** seguir ruas exige um serviço de rotas. Ainda não existe.
- **Rastro desenhado em escala fixa (1 m = 1,4 unidade, ~215 m no disco):** o rastro é SVG por cima do disco, não faz parte da cena 3D.
- **Chegada a 80 m:** erro típico do GPS em rua é 5–20 m; 80 m evita o aviso falhar perto de prédios altos.
  A constante é `ARRIVED` em `missions.ts`.
- **O primeiro sinal do GPS vira o ponto (0, 0)** das posições; cada lugar salvo guarda latitude/longitude em `localStorage`, só neste aparelho.
  (O modo Exemplo e a caminhada simulada saíram na rodada 2.)
- **Ícone junto da seta a menos de 25 m (`HERE`):** nessa distância o rumo até o lugar é ruído do GPS, e o ícone ficaria pulando no aro.
- **Missões e lugares em `localStorage`, só neste aparelho:** funciona sem internet e sem servidor. O app começa vazio.
- **Telemetria anônima** (Sentry `cmovee-web`/`cmovee-api` e PostHog), só com as variáveis `VITE_SENTRY_DSN`, `VITE_POSTHOG_KEY` e `SENTRY_DSN`: sem título, lugar, coordenada ou e-mail. Eventos em [`docs/analytics.md`](docs/analytics.md).
  A API em Go (fase 8) passa a ser a fonte e o aparelho vira cache. Cada missão concluída guarda `doneAt`, que alimenta o perfil.
- **Apagar missão tira a condição "depois de" de quem dependia dela:** senão a dependente ficaria travada para sempre.
- **Vista escolhida pelo ponteiro, não pelo tamanho da tela:** toque (`pointer: coarse`) abre a bússola; mouse ou controle abre o perfil.
  Um tablet grande ainda é bússola; um notebook pequeno ainda é perfil. A escolha manual ("Ver perfil" / "Abrir bússola") fica salva.
- **Perfil sem dashboard:** frases e um diário em ordem de data, porque número solto não diz o que fazer.
- **Bairro pelos blocos do nosso servidor (rodada 6); Overpass só de reserva** (fora da região ou sem rede), com cache de 3 bairros por 14 dias.
  Recarrega quando você anda 250 m para longe do centro. O crédito exigido pela licença aparece na tela: "© OpenMapTiles © OpenStreetMap" com blocos, "© OpenStreetMap" com Overpass.
- **Só prédios, ruas, água e parques; prédios com altura ×1,5:** da câmera de cima, altura real parece placa no chão. Sem altura no OSM, a altura é estável por id (7 a 13 m).
  Pátios internos (relações multipolígono) ficam de fora por enquanto.
- **Lugar por endereço:** você digita o endereço, escolhe o resultado e o lugar é salvo com latitude/longitude. Alternativa: "Usar onde estou agora".
  A busca só roda ao tocar em Buscar (a regra do Nominatim é 1 pedido por segundo, sem autocompletar). O texto do endereço vai ao serviço do OpenStreetMap.
- **Navegador só rastreia com a tela ligada.** Em segundo plano exige app nativo.

## O que ainda não foi provado

Android, builds nativos (iOS/Android), relógio, uso em segundo plano. No iPhone (dez/2026) o dono testou sensor, GPS e mapa por blocos
na web: funcionam, com os problemas de desempenho tratados na rodada 7. A suíte E2E (Playwright, 20 testes) citada nas rodadas
anteriores **não está no repositório**; só os testes de lógica (`vitest`) estão.

## Rodada de polimento 2 (dez/2026)

- **Sem modo Exemplo.** O app começa vazio e pede a localização com um convite que explica o motivo; os dados de teste ficaram só em `src/lib/fixtures.ts`.
- **Lugares com ícone e cor livres.** Biblioteca Phosphor (peso fill, MIT), com busca e algumas palavras em português; gerada por `node scripts/icons.mjs`. O lugar guarda o desenho do ícone, então a biblioteca grande (~175 KB) só carrega quando você abre a busca. Lugares antigos (tipo fixo) migram sozinhos.
- **Prioridade e XP.** Baixa 10, média 25, alta 50 XP, +20% dentro do prazo. O XP fica gravado na missão concluída. Nível, sequência de dias e conquistas são calculados do histórico (`src/lib/game.ts`).
- **Mapa expandido.** O botão na borda da bússola transforma a tela num cartão (recorte que cresce a partir do disco). Dá para arrastar, aproximar com pinça ou roda, e tocar num pino para ver as missões dali.
- **Liquid Glass.** `src/lib/glass/engine.ts` foi copiado sem mudança de github.com/bilalgursen/liquid-glass (MIT); `dom-snapshot.ts` também, exceto o recorte de canvas (`cropped`: copia só o pedaço do mapa sob o vidro). `dirty.ts` é nosso: fundo vivo sob demanda (abaixo). `layer.ts` é o GlassLayer do React com os hooks trocados por objetos; `action.ts` é o `use:glass` do Svelte. Sem WebGL2, cada botão fica com o próprio CSS.
- **Folhas só na vertical.** O campo de data do iOS empurrava a folha para o lado; agora os campos ficam empilhados e a folha não rola na horizontal.

## Rodada de polimento 3 (dez/2026)

- **Uma linguagem visual só.** Bússola, mapa expandido, folhas e perfil usam as mesmas peças: grupo de linhas (`.group`/`.row` em `app.css`), vidro (`use:glass`), ícone solto colorido do lugar e a mesma seta branca.
- **Mapa expandido = bússola maior.** Gira com o seu rumo, mostra rastro, linha tracejada até o destino e os mesmos ícones. Botões a 20 px da borda, longe da curva do canto.
- **Todo lugar salvo aparece na bússola**; sem missão, fica apagado e sem arco.
- **Folhas de vidro fosco** (motor liquid-glass, `backdrop: 'main'` para não ler o fundo escurecido). Altura anima ao trocar de folha; conteúdo desliza ao entrar/voltar; fecha arrastando. `overflow: clip` evita que o foco role a folha e esconda o cabeçalho.
- **Lugar em sub-folhas:** Nome, Ícone, Cor e Onde fica, cada um na sua folha curta.
- **Avisos como notificação do iOS** (`Notice.svelte`): caem do topo, vidro, arrastar para cima fecha.
- **Momentos:** missão criada (ícone cai na borda da bússola), concluída (+XP voa até o anel do perfil, que pulsa), chegada (onda na seta; avisa uma vez, com folga de 80→130 m), subir de nível (`LevelUp.svelte`, único momento em tela cheia).
- **Botão do mapa** é uma pílula em arco que segue a borda da bússola; a pílula principal ficou maior e mais baixa.

## Rodada de polimento 4 — referências do dono
- **Vidro líquido removido.** O motor (bilalgursen/liquid-glass) desenhava borda brilhante e refração em tudo; no fundo escuro virava "painel desfocado em cima de painel". As folhas seguem as do Spotify: uma superfície translúcida (`--sheet` + `backdrop-filter`), sem borda, sem caixas dentro.
- **Peças comuns** em `app.css`: `.round` (botão redondo com fio fino), `.chip`, `.tiles`/`.tile-btn` (blocos de ação), `.glabel` (rótulo com fio), `.headline` (título em dois tons).
- **Bússola original com dados reais.** Paredes com janelas (UV em metros), algumas janelas acesas, faixa de poeira de volta (névoa a 40%). Nada inventado: o vazio é preenchido com camadas reais do OSM — caminhos de pedestre (tracejado), árvores, areia, estacionamentos, praças, quadras. Cache passou para `bussola.bairros.v3`.

## Rodada 5
- **Vidro líquido de volta, só na interface** (botões redondos, pílula principal, botões do mapa, voltar do perfil). Folhas, avisos e cartões ficam sem. `src/lib/glass/` (engine e dom-snapshot do repositório MIT; `layer.ts` refeito a partir de `glass-layer.tsx`).
- **Reflexo de sol:** a faixa de poeira aponta para o azimute real do sol (`sun.ts`, hora + lugar) e fica fixa no mundo; inclinar o aparelho a desliza (`watchTilt`). O brilho do vidro da bússola fica do lado do sol.
- **Linha-guia na bússola normal:** o lugar seguido, ou o da missão mais urgente (mais clara). No mapa, a mesma regra; a linha para antes da seta e do ícone.
- **Ícones do mapa** nunca cobrem a seta (46 px) nem uns aos outros (40 px).
- Arcos da bússola com pontas arredondadas; anel do perfil corrigido (o `.round svg` global encolhia o anel).

## Rodada 6

- **Botões do mapa "cortados"**: o motor de vidro derretia (COHESION) os botões do cartão do mapa nos botões da tela inicial escondidos embaixo. `COHESION.on = false` em `glass/action.ts`.
- **Reflexo estranho na pílula**: foto do fundo ficava velha depois de abrir/fechar folha. Evento `glass-refresh` (`refreshGlass`) refaz a foto 80 ms e 650 ms depois. Não reproduzido em headless; precisa de teste no iPhone.
- **Cores dos pinos no vidro**: `lib/tint.ts` (`mixHex`, `blendHex`, `arcGlow`). Botão Mapa brilha com os pinos perto; pílula usa a cor da guia; botões e cartão do mapa usam a média dos pinos com missão.
- **Motor de mapa por blocos** (`lib/tiles.ts`): PMTiles z14 de `https://mapa.ponto.club/sudeste.pmtiles` (Planetiler, SP/RJ/MG/ES, 880 MB, nginx atrás do Traefik do Coolify). Converte para `Area` (raio 550 m), cache em memória + IndexedDB (`bussola.blocos.v1`, 24 blocos, 30 dias), adianta o bloco da frente pelo rumo do GPS. Overpass continua de reserva fora da região ou sem rede. Sem árvores soltas (o esquema do bloco não tem). Crédito: © OpenMapTiles © OpenStreetMap.
- Fixtures reais em `src/lib/tiles-fixtures/` (só testes; não entram no bundle).

## Rodada 7 — desempenho do mapa (dez/2026)

Vídeo do dono no iPhone: mapa lento, expandido pesado, abrir/fechar lento, expandido sem acompanhar o giro.
- **Uma cena por vez.** Com o mapa expandido aberto, a bússola continua calculando o rumo (o mapa usa), mas para de desenhar e adia a troca de bairro (`paused`). Medido no Chromium: a bússola fazia ~1100 desenhos WebGL em 2 s por baixo do mapa; agora 0.
- **Mapa expandido nasce uma vez.** A cena do cartão é criada depois da animação de abertura e guardada entre aberturas (`kept` em `MapCard.svelte`). Reabrir: maior travada caiu de ~470 ms para ~150 ms no mesmo teste.
- **Desenha só quando algo muda** (rumo, posição, zoom, tamanho, pinos); parado, ~10 quadros/s para a poeira. Desenhos do mapa em 2 s: 512 → 288.
- **Vidro dos botões do mapa sem `live`.** Ler o canvas WebGL a cada quadro trava a GPU; agora relê no máximo a cada 120 ms.
- **Onboarding** (`Onboarding.svelte`): 3 telas (o disco, lugares e missões, prazo e XP) só para quem chega sem missões nem lugares e ainda não viu (`bussola.intro.v1`); "Pular" ou Esc fecha; "Rever a introdução" no Perfil.
- **Gestos do mapa:** dois dedos giram o mapa (somado ao rumo do sensor) e dão zoom; dois dedos subindo/descendo juntos inclinam a câmera (30°–72°); o modo trava nos primeiros ~12 px para uma pinça não inclinar sem querer; toque duplo aproxima (e volta ao zoom inicial se já perto); tocar no "N" volta ao rumo do aparelho e à inclinação padrão. Provado com toques reais (CDP) no Chromium; falta sentir no dedo, no iPhone.
- **Lembretes por e-mail** (`api/lembretes.ts`, `reminders.ts`, `remindersSync.ts`): e-mail opcional no Perfil. Dois avisos por missão (1 h antes e no prazo), agendados pelo Resend (`scheduled_at`, até 29 dias), sem banco: o app guarda no aparelho os ids para cancelar quando a missão muda, é concluída ou o e-mail é apagado. Domínio `ponto.club` no Resend (região sa-east-1; DKIM em `resend._domainkey`, SPF/retorno em `send` e `rsend`, sem tocar no e-mail da raiz). A chave fica em `RESEND_API_KEY` (segredo da Vercel, cadastrado pelo dono). Remetente `contato@ponto.club`. **Confirmação do e-mail (dupla opção, sem banco):** o endereço só recebe lembretes depois de abrir um link. O servidor manda `?confirmar=<token>` (token assinado com HMAC, 48 h, no máximo um por endereço por dia); abrir o link troca o token por uma *prova* ligada àquele e-mail (`api/_proof.ts`), guardada no aparelho; sem prova válida o endpoint responde 403 e não agenda nada. A chave de assinatura deriva de `RESEND_API_KEY`, com rótulo por uso (token de confirmação nunca vale como prova). Trocar o e-mail no Perfil exige confirmar de novo. **Limites:** o link precisa abrir no mesmo navegador/aparelho do app (o armazenamento é por navegador; no app instalado como atalho do iOS, pode ser outro: abrir o link ali também confirma, mas o outro fica sem e-mail); sem banco, não há "descadastrar" por link no e-mail, só apagar o e-mail no Perfil; sem limite de pedidos por IP (um firewall de taxa na Vercel resolveria).
- **Ilhas no mapa** (`islands.ts`): cada lugar fora do bairro (até 4 km, os 6 mais perto) ganha ~250 m de mapa 3D em volta, montado dos mesmos blocos (cache do aparelho), sem o que já aparece no bairro. Arrastar fica preso ao bairro + ilhas (fora disso só haveria chão vazio); tocar num pino preso na borda desliza até ele. Por quê não um bairro maior: 4 km de prédios na GPU pesariam no celular; 6 ilhas somam cerca de 1,2 vezes o bairro.
- **Novo lugar:** além de "Salvar lugar", um "Salvar e criar missão" discreto abre a missão já com o lugar escolhido (voltar cai no lugar).
- **Perfil com respiro:** margem lateral de 24 a 40 px (respeitando o entalhe), conquistas em grade dentro da margem (antes a faixa rolava até a borda), mais espaço entre blocos; de 900 px para cima, duas colunas (números à esquerda, diário à direita).
- **Prazo vencido custa XP** (`game.ts`, `ledger`): missão que passa do prazo sem estar concluída perde metade do XP base da prioridade, uma vez. O XP total é refeito do histórico em ordem (ganhos na conclusão, perdas no prazo), e a perda para no começo do nível daquele momento: nunca se desce de nível. O perfil mostra o total perdido; com o app aberto, um aviso diz quando um prazo vence.
- **Mapa expandido:** crédito do mapa fora do cartão, centrado embaixo (não cobre o mapa); no selo do norte só a agulha gira, o "N" fica em pé; pino com missão fora da tela ganha um arco colado na borda do cartão, onde a direção dele cruza a borda, com o comprimento pela urgência (`arcSpan`, como na bússola).
- **Vidro que acompanha o fundo, sem peso** (`glass/dirty.ts`). Antes, sem `live`, o vidro só refazia a foto ao tocar nele, e ficava com o mapa velho. Agora segue o Android/React Native (BlurView: refaz quando a tela embaixo se redesenha): o mapa avisa `glassDirty(canvas)` quando o quadro mudou de verdade (giro, arrasto, zoom; a poeira não conta), animações CSS e a abertura do cartão também avisam, e cada vidro só refaz se a área avisada passa por baixo dele, no máximo ~30 vezes por segundo. A foto lê só a raiz próxima (`backdrop: '.card'` no mapa, `'main'` na tela inicial) e só o recorte do canvas sob o botão. Sonda headless: girando o mapa, o vidro mudou em 10 de 10 amostras (antes 1 de 10); parado, nenhuma foto nova; custo do mapa igual (288 desenhos em 2 s). O iOS faz isso no compositor do sistema, que a web não alcança.
- **Posição desliza entre sinais do GPS** (`glide` em `geo.ts`, ~0,35 s) em vez de pular uma vez por segundo; salto acima de 150 m (bairro novo) vai direto.
- **Norte no mapa expandido** (o mapa gira com você) e **crédito OpenMapTiles** na bússola e no mapa.
- **Giro do expandido:** testado com sensor simulado: o mapa acompanha o rumo (norte vai para a esquerda com rumo 90°, para baixo com 180°). No iPhone a causa provável era o desempenho acima. Falta confirmar no aparelho, junto da "seta invertida" (não reproduzida).
- **Ainda não tratado:** reconstrução do bairro a cada 250 m ainda é feita de uma vez (pode engasgar); gestos de girar/inclinar; blocos grandes "chapados" vistos no vídeo (0:44, 0:52, 1:46).
