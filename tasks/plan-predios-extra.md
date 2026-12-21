# Plano: base extra de prédios para o mapa

Data: 2026-12-21. Status: **proposta, nada executado**. Nenhum passo abaixo toca a VPS, as variáveis da Vercel ou dependências sem o seu OK (ver "Decisões para você").

## 1. Problema, com número

O mapa mostra tudo o que o `sudeste.pmtiles` traz; o vazio vem do dado. Medido em 2026-12-20 nos blocos reais (z14), perto de Gardênia Azul (coordenadas aproximadas):

| Raio | Prédios no tile | Ruas |
|---|---|---|
| 700 m | 22 | 239 |
| 1,5 km | 270 | 1.217 |

Na mesma região, Taquara tem 576 prédios em 700 m. Ou seja, o OSM está mapeado de forma desigual. A fonte atual é OpenStreetMap (extrato Sudeste do Geofabrik) → Planetiler 0.11.2 → OpenMapTiles 3.16, gerado em 11/12/2026 por `scripts/mapa-vps.sh`.

**Objetivo:** onde o OSM não tem prédio, o app desenhar o que existe de fato (pegadas vindas de satélite), sem duplicar onde o OSM já tem, sem piorar o desempenho do celular.

## 2. Fontes candidatas (a confirmar na hora de executar; não verifiquei disponibilidade atual)

| Fonte | Licença (conforme eu sei) | Observação |
|---|---|---|
| Microsoft Global ML Building Footprints | ODbL | Cobre o Brasil; altura quase sempre ausente. |
| Google Open Buildings v3 | CC BY 4.0 | Cobre o Brasil; tem nota de confiança por prédio (permite cortar o ruído). |
| Cópia combinada Google + Microsoft + OSM (ex.: VIDA, em GeoParquet no Source Cooperative) | ODbL (verificar) | Já vem deduplicada entre as fontes; reduz o trabalho. |

Em todas: pegadas de ML são mais "borradas" que as do OSM (cantos arredondados, prédios colados em favelas, deslocamento de alguns metros) e **não têm altura**. O app já varia a altura de forma estável quando o dado não traz (`tiles.ts`), então continua valendo.

## 3. Desenho recomendado: segundo PMTiles, só de prédios

**Não mexer no `sudeste.pmtiles`.** Gerar um arquivo à parte, `predios-extra.pmtiles`, com uma camada `building` (mesmo nome e atributos que o app já lê), e o app lê os dois.

Por quê:
- Risco baixo: o arquivo atual e o `mapa-vps.sh` ficam intactos; se der errado, o app volta a ler só o primeiro (reversível por configuração).
- Regerar o Sudeste com fonte extra dentro do Planetiler exige perfil Java customizado; é mais código e mais RAM na VPS.
- Dá para atualizar OSM e pegadas em ritmos diferentes.

Descartado: mesclar no cliente (mais bytes e CPU no celular) e usar só RJ no primeiro passo sem plano de ampliação (ver fatias).

### 3.1 Dedupe contra o OSM, no build (não no celular)
No build, descartar a pegada de ML que intersecta (área ≥ ~30%) um prédio do OSM. Assim o app não ganha trabalho: o `extra` só traz o que o OSM não tem. Ferramenta sugerida: **DuckDB com extensão spatial** (lê GeoParquet e o PBF/GeoJSON do OSM, faz a anti-junção por interseção) e **tippecanoe** (gera o MBTiles/PMTiles z14 com a camada `building`). Ambos rodam no build offline, não no app.

### 3.2 Lado do app
- `tiles.ts`: ler um segundo `PMTiles` (`VITE_TILES_EXTRA_URL`, opcional; ausente = comportamento de hoje) e juntar os `buildings` dos dois blocos antes de `merge`.
- Marcar a origem (`src: 'osm' | 'extra'`) só se for útil para o desenho; começar sem.
- Atribuição: o crédito do mapa (hoje "© OpenMapTiles © OpenStreetMap") passa a citar a fonte extra e a licença.
- Cuidado com orçamento: `MAX = 3000` peças e o anel parado de 700 m já foram calibrados. Mais prédios nas áreas vazias podem estourar o teto; a seleção de `merge` precisa preferir os prédios mais perto do centro (confirmar) e o desempenho deve ser remedido (`scripts/medir-quadros.mjs`, CPU 4×).

## 4. Fatias (cada uma com teste e commit próprios)

| # | Fatia | Onde | Pergunta antes? | Pronto quando |
|---|---|---|---|---|
| 0 | Decisões abaixo respondidas; confirmar licença e fonte | — | **Sim** | Você escolheu fonte, escopo e onde gerar |
| 1 | **App aceita segundo PMTiles** (TDD): `VITE_TILES_EXTRA_URL` opcional, junção dos prédios dos dois blocos, falha do extra não derruba o mapa | repo | Sim, variável de ambiente na Vercel só no passo 4 | vitest com fixtures dos dois blocos; sem a variável, nada muda |
| 2 | **Piloto local, sem VPS**: gerar o `extra` só para um retângulo pequeno (Jacarepaguá + Barra) neste container ou na sua máquina e servir de um arquivo de teste | scripts + docs | Dependência de build (DuckDB/tippecanoe) é ferramenta de build, não do app; confirmar | Mapa de teste com o `extra` ligado; fotos antes/depois; contagem de prédios e tempo medidos |
| 3 | **Medir**: prédios no raio, peças, quadros/s e MB no CPU 4× nos mesmos pontos da `medidas-mapa-lote-6.md`; ajustar corte de confiança e `MAX` | repo | Não | Tabela antes/depois em `docs/specs/medidas-mapa-extra.md`; sem queda de quadros além do que já aceitamos (−2…3 fps) |
| 4 | **Gerar e publicar o `extra` do RJ** na VPS (script `scripts/predios-extra-vps.sh`, ao lado de `mapa-vps.sh`) e servir como o arquivo atual | **VPS** | **Sim, obrigatório** | `curl -I` mostra o arquivo e `Accept-Ranges`; leitura por range funciona |
| 5 | Ligar na produção: `VITE_TILES_EXTRA_URL` na Vercel, crédito atualizado, e2e e validação no iPhone | **Vercel** | **Sim, obrigatório** | UI/API/layout verdes; você confirma no celular |
| 6 | Ampliar de RJ para o Sudeste inteiro, se o tamanho e o desempenho permitirem | VPS | Sim | Arquivo final dentro do orçamento de disco |

Ordem de valor: 1 → 2 → 3 mostram o ganho real sem tocar na infraestrutura; só depois 4 e 5.

## 5. Decisões para você

1. **Fonte:** Google Open Buildings (com nota de confiança), Microsoft, ou a base combinada (menos trabalho de dedupe)? Recomendo a **combinada**, se a licença e a cobertura do RJ se confirmarem.
2. **Licença e crédito:** aceitar ODbL/CC BY e citar a fonte no crédito do mapa? (Não é aconselhamento jurídico: confirme os termos antes do passo 5.)
3. **Escopo inicial:** só o estado do RJ (recomendado) ou o Sudeste inteiro?
4. **Onde gerar:** na VPS (precisa de espaço em disco e RAM; me diga os valores de `df -h` e `free -h`, ou autorize eu pedir) ou na sua máquina, subindo só o arquivo final?
5. **Dependências de build** (DuckDB, tippecanoe): ok instalar no container para o piloto?

## 6. Riscos e como tratar

| Risco | Efeito | Mitigação |
|---|---|---|
| Pegadas de ML mal alinhadas ou "empastadas" (favelas, telhados) | Mapa mais cheio, porém com formas estranhas | Cortar por confiança; comparar visualmente no piloto; começar só onde o OSM está vazio |
| Mais prédios que `MAX = 3000` / anel de 700 m | Quadros/s cai em celular fraco | Passo 3 mede antes; preferir os mais perto; só então subir limite |
| Tamanho do arquivo (RJ e, depois, Sudeste) | Disco da VPS e custo de banda | Estimar no piloto por m² de cobertura; começar no RJ; compressão do PMTiles |
| Duplicar prédio do OSM | Prédios "dobrados" | Dedupe por interseção no build; teste visual no piloto |
| Fonte/licença mudou | Bloqueio na publicação | Passo 0 confirma; nada vai à produção antes |
| VPS fora do ar ou arquivo extra lento | Mapa sem os prédios extras | Passo 1: falha do extra é ignorada, o mapa abre só com o OSM |

## 7. Reversão

- App: remover `VITE_TILES_EXTRA_URL` na Vercel volta ao comportamento de hoje (sem redeploy de código).
- VPS: o `extra` é um arquivo separado; apagar ou deixar de servir não afeta o `sudeste.pmtiles`.

## 8. Fora deste plano

Altura real dos prédios (nenhuma das fontes confiáveis traz), rótulos de rua curvos, nomes de mar e praia, e notificação nativa com o app fechado (seguimentos já anotados em `SPEC-lote-7.md`).

## 9. Como saberemos que deu certo

- Em Gardênia Azul (700 m), prédios visíveis sobem de ~22 para a ordem de centenas, sem duplicar os do OSM.
- Taquara e Copacabana não pioram: mesma contagem de peças ±5% e quadros/s dentro do aceito.
- Falha do arquivo extra não afeta o mapa.
- Crédito da fonte aparece no mapa.
