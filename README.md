# Cmovee

Antigo nome de trabalho: Bússola.

Tarefas como missões num mapa de jogo. Uma bússola com cidade 3D aponta para onde cada missão está.
Veja `PROMPT.md` para o escopo completo e as fases.

## Rodar

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # testes da lógica (giro, sensor, missões, posição)
npm run check      # tipos
npm run build      # versão web em dist/
```

Sensor de direção só funciona em HTTPS (iPhone) e em aparelho real. No computador, arraste o disco
ou use as setas ← →.

**Capacitor (iOS/Android):** `npm run sync` gera a web e copia para `ios/` e `android/`.
Precisa de Node 24 ou mais novo. Abrir o projeto iOS exige Mac com Xcode.

## Como está dividido

| Arquivo | Papel |
|---|---|
| `src/lib/geo.ts` | Matemática: menor giro, suavização, rumo, distância, andar. Sem tela, fácil de testar. |
| `src/lib/missions.ts` | Modelo: missão, lugar, condições, travada ou liberada, arco do prazo. |
| `src/lib/city.ts` | Cidade 3D procedural (Three.js), carregada à parte. |
| `src/lib/Compass.svelte` | Disco, anel, ícones, arcos, linha até o destino e rastro. |
| `src/lib/heading.ts` | Sensor de direção (iOS e Android) e permissão. |
| `src/App.svelte` | Estado do app, painel de missões, avisos, caminhada simulada. |
| `src/lib/MissionForm.svelte` | Criar e editar missão: título, notas, lugar, prazo e as 4 condições. |
| `src/lib/store.ts` | Salva missões, lugares e posições em `localStorage`; descarta dado estragado. |
| `src/lib/Profile.svelte`, `profile.ts` | Perfil para tela grande: nome, frases, próximas, diário. Sem gráficos. |
| `src/lib/osm.ts`, `areaMesh.ts` | Baixa o bairro (Overpass/OpenStreetMap), vira metros e depois malhas 3D. |
| `src/lib/geocode.ts` | Endereço → coordenadas (Nominatim/OpenStreetMap), só ao tocar em Buscar. |
| `src/lib/gps.ts` | GPS do navegador (`watchPosition`). |
| `src/lib/mock.ts` | Dados de exemplo. Troque por dados reais na fase 4. |

## Decisões e motivos

- **Svelte 5 + Vite:** pouco código por tela e bundle pequeno; o app roda igual na web e no Capacitor.
- **Capacitor:** um código só para web, iOS e Android. Não roda em relógio, por isso o relógio é um app à parte.
- **Three.js carregado depois:** a bússola responde na hora e continua funcionando se o aparelho não tiver WebGL.
- **Posição em metros (x leste, y norte), rumo e distância calculados:** o mesmo modelo serve para a caminhada simulada
  e para o GPS, que só precisa converter latitude/longitude em metros. Nada na tela muda quando o GPS entrar.
- **GPS e não contagem de passos:** passos acumulam erro a cada curva; o GPS dá a posição com erro de alguns metros.
  Passos podem ajudar em lugar fechado, só no app nativo.
- **Linha reta até o destino:** seguir ruas exige um serviço de rotas. Fica para depois do mapa real.
- **Rastro desenhado em escala fixa (1 m = 1,4 unidade, ~215 m no disco):** a cidade 3D ainda não se move com você;
  ela é inventada. O bairro real vem do OpenStreetMap na fase 4.
- **Chegada a 80 m:** erro típico do GPS em rua é 5–20 m; 80 m evita o aviso falhar perto de prédios altos.
  A constante é `ARRIVED` em `missions.ts`.
- **Caminhada simulada a 30 m/s:** só para testar sem sair de casa. Você anda para onde a bússola aponta,
  então precisa girar para o destino, como no uso real.
- **Dois modos (botão Lugares):** exemplo (posição simulada) e GPS. No GPS o primeiro sinal vira o ponto (0, 0) do mapa;
  você salva cada lugar parado nele ("Salvar aqui") e as coordenadas ficam em `localStorage`, só neste aparelho.
- **Ícone junto da seta a menos de 25 m (`HERE`):** nessa distância o rumo até o lugar é ruído do GPS, e o ícone ficaria pulando no aro.
- **Missões e lugares em `localStorage`, só neste aparelho:** funciona sem internet e sem servidor. A 1ª abertura traz exemplos.
  A API em Go (fase 8) passa a ser a fonte e o aparelho vira cache. Cada missão concluída guarda `doneAt`, que alimenta o perfil.
- **Apagar missão tira a condição "depois de" de quem dependia dela:** senão a dependente ficaria travada para sempre.
- **Vista escolhida pelo ponteiro, não pelo tamanho da tela:** toque (`pointer: coarse`) abre a bússola; mouse ou controle abre o perfil.
  Um tablet grande ainda é bússola; um notebook pequeno ainda é perfil. A escolha manual ("Ver perfil" / "Abrir bússola") fica salva.
- **Perfil sem dashboard:** frases e um diário em ordem de data, porque número solto não diz o que fazer.
- **Bairro baixado na hora, no aparelho (Overpass API), com cache de 3 bairros por 14 dias:** sem servidor nosso, sem chave.
  Recarrega quando você anda 250 m para longe do centro. Sem internet, cai na cidade de exemplo. O crédito "© colaboradores do OpenStreetMap" é exigido pela licença e aparece na tela.
- **Só prédios, ruas, água e parques; prédios com altura ×1,5:** da câmera de cima, altura real parece placa no chão. Sem altura no OSM, a altura é estável por id (7 a 13 m).
  Pátios internos (relações multipolígono) ficam de fora por enquanto.
- **Lugar por endereço:** você digita o endereço, escolhe o resultado e o lugar é salvo com latitude/longitude. Alternativa: "Usar onde estou agora".
  A busca só roda ao tocar em Buscar (a regra do Nominatim é 1 pedido por segundo, sem autocompletar). O texto do endereço vai ao serviço do OpenStreetMap.
- **Exemplos removíveis:** Casa, Academia, Bar e as 5 missões são só demonstração; "Remover os exemplos" limpa tudo (com Desfazer).
- **Navegador só rastreia com a tela ligada.** Em segundo plano exige app nativo.

## O que ainda não foi provado

Sensor real, iPhone, Android, GPS, builds nativos, relógio. Tudo testado até aqui foi em navegador de computador
com sensor simulado.

## Rodada de polimento 2 (dez/2026)

- **Sem modo Exemplo.** O app começa vazio e pede a localização com um convite que explica o motivo; os dados de teste ficaram só em `src/lib/fixtures.ts`.
- **Lugares com ícone e cor livres.** Biblioteca Phosphor (peso fill, MIT), com busca e algumas palavras em português; gerada por `node scripts/icons.mjs`. O lugar guarda o desenho do ícone, então a biblioteca grande (~175 KB) só carrega quando você abre a busca. Lugares antigos (tipo fixo) migram sozinhos.
- **Prioridade e XP.** Baixa 10, média 25, alta 50 XP, +20% dentro do prazo. O XP fica gravado na missão concluída. Nível, sequência de dias e conquistas são calculados do histórico (`src/lib/game.ts`).
- **Mapa expandido.** O botão na borda da bússola transforma a tela num cartão (recorte que cresce a partir do disco). Dá para arrastar, aproximar com pinça ou roda, e tocar num pino para ver as missões dali.
- **Liquid Glass.** `src/lib/glass/engine.ts` e `dom-snapshot.ts` foram copiados sem mudança de github.com/bilalgursen/liquid-glass (MIT). `layer.ts` é o GlassLayer do React com os hooks trocados por objetos; `action.ts` é o `use:glass` do Svelte. Sem WebGL2, cada botão fica com o próprio CSS.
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
