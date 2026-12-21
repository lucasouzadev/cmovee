# Plano: base extra de prédios para o mapa

Data: 2026-12-21. Status: **proposta, nada executado em produção** (só leituras de verificação). Nenhum passo abaixo toca a VPS, as variáveis da Vercel ou dependências sem o seu OK (ver "Decisões para você").

## 1. Problema, com número

O mapa mostra tudo o que o `sudeste.pmtiles` traz; o vazio vem do dado. Medido em 2026-12-20 nos blocos reais (z14), perto de Gardênia Azul (coordenadas aproximadas):

| Raio | Prédios no tile | Ruas |
|---|---|---|
| 700 m | 22 | 239 |
| 1,5 km | 270 | 1.217 |

Na mesma região, Taquara tem 576 prédios em 700 m. Ou seja, o OSM está mapeado de forma desigual. A fonte atual é OpenStreetMap (extrato Sudeste do Geofabrik) → Planetiler 0.11.2 → OpenMapTiles 3.16, gerado em 11/12/2026 por `scripts/mapa-vps.sh`.

**Objetivo:** onde o OSM não tem prédio, o app desenhar o que existe de fato (pegadas vindas de satélite), sem duplicar onde o OSM já tem, sem piorar o desempenho do celular.

## 2. Fonte escolhida e verificação (2026-12-21)

**Escolhido:** base combinada **VIDA "Google-Microsoft-OSM Open Buildings"** (Source Cooperative). Verifiquei a página, o README e o próprio arquivo:

| Item | O que encontrei |
|---|---|
| Conteúdo | 2,7 bilhões de pegadas: Google V3 (snapshot 2023-10), Microsoft (2024-05) e OSM (2024-05), com rótulo de origem em `bf_source`. Versão 2.0, README alterado em 2026-01-29. |
| Licença da combinada | **ODbL 1.0** (a página diz isso sem alternativa). |
| Licença das origens | Google Open Buildings: CC BY 4.0 e ODbL. **Microsoft: CDLA Permissive 2.0** (corrige o que eu tinha dito antes: não é ODbL). |
| Colunas | `bf_source`, `confidence` (nula nas da Microsoft), `area_in_meters`, `boundary_id`, `s2_id`, `country_iso`. **Sem altura.** |
| Formatos | GeoParquet (por país e por célula S2), FlatGeobuf, **PMTiles** (global, 236 GB, z0–15, MVT). |
| Acesso | `data.source.coop` responde `Accept-Ranges: bytes` e `access-control-allow-origin: *`; um range de 16 bytes voltou `206`. O app consegue ler o PMTiles direto. |
| Tamanho do GeoParquet do Brasil | **Não consegui confirmar**: a listagem não mostrou os arquivos de `BRA` e o caminho que tentei deu 404. O piloto mede. |
| Microsoft, total do Brasil | O repositório não traz total por país nem por estado; só um log de edições (ex.: "Brazil 43M" em 2024-03). Não tenho número do Sudeste. |

**Teste real no mesmo ponto de Gardênia Azul (4 blocos z14 do raio de 700 m):**

| Fonte | Prédios nos 4 blocos | Peso dos blocos |
|---|---|---|
| OSM (nosso `sudeste.pmtiles`) | 19 | ~300 KB (todas as camadas) |
| VIDA (global) | **31.722** | **~2 MB** só de prédios |

Conclusões:
- O vazio é o OSM, confirmado em dado, não só em hipótese.
- O PMTiles global do VIDA **serve para o piloto sem VPS**, mas não para produção: um bloco z14 pesa até 720 KB com 11 mil pegadas (celular não deve baixar isso), traz o OSM de maio de 2024 (duplicaria o nosso, que é de dezembro de 2026) e depende de hospedagem de terceiros.
- Logo, para produção geramos **o nosso `predios-extra.pmtiles`** a partir do GeoParquet: corte por confiança e área mínima, só o Sudeste, sem as pegadas de origem OSM, e dedupe contra o OSM atual.

**Licença a adotar (decisão sua, "a mais recomendada"): ODbL 1.0.** É a da base combinada, a mesma do OSM, e permite o arquivo derivado. Crédito no mapa: "© OpenStreetMap contributors · Google Open Buildings · Microsoft · VIDA". Exigência do ODbL: manter o crédito e, se publicarmos o arquivo derivado, ele sai sob ODbL também. Não é parecer jurídico.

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
| 2 | **Piloto sem VPS**: apontar `VITE_TILES_EXTRA_URL` para o PMTiles global do VIDA (já legível por range) para ver o efeito no app, e gerar um `extra` pequeno (Jacarepaguá + Barra) para medir tamanho e corte | scripts + docs | Dependência de build (DuckDB/tippecanoe) é ferramenta de build, não do app; confirmar | Mapa de teste com o `extra` ligado; fotos antes/depois; contagem de prédios e tempo medidos |
| 3 | **Medir**: prédios no raio, peças, quadros/s e MB no CPU 4× nos mesmos pontos da `medidas-mapa-lote-6.md`; ajustar corte de confiança e `MAX` | repo | Não | Tabela antes/depois em `docs/specs/medidas-mapa-extra.md`; sem queda de quadros além do que já aceitamos (−2…3 fps) |
| 4 | **Gerar e publicar o `extra` do RJ** na VPS (script `scripts/predios-extra-vps.sh`, ao lado de `mapa-vps.sh`) e servir como o arquivo atual | **VPS** | **Sim, obrigatório** | `curl -I` mostra o arquivo e `Accept-Ranges`; leitura por range funciona |
| 5 | Ligar na produção: `VITE_TILES_EXTRA_URL` na Vercel, crédito atualizado, e2e e validação no iPhone | **Vercel** | **Sim, obrigatório** | UI/API/layout verdes; você confirma no celular |
| 6 | Ampliar de RJ para o Sudeste inteiro, se o tamanho e o desempenho permitirem | VPS | Sim | Arquivo final dentro do orçamento de disco |

Ordem de valor: 1 → 2 → 3 mostram o ganho real sem tocar na infraestrutura; só depois 4 e 5.

## 5. Decisões

Respondidas por você em 2026-12-21:
1. Fonte: base combinada (VIDA). ✔
2. Licença: a mais recomendada → ODbL 1.0, com crédito (ver seção 2). ✔
3. Escopo: Sudeste inteiro. ✔
4. Onde gerar: **em aberto.** Depende da VPS (disco e RAM) ou de gerar fora e subir só o arquivo final; ver "Perguntas abertas".
5. Ferramentas de build: **em aberto**, só preciso do seu OK (ver abaixo o que fazem).

Perguntas abertas:
- **Sudeste inteiro** é grande: o piloto estima o tamanho por km² e decidimos se cabe na VPS. Plano B: começar por RJ + SP e ampliar (fatia 6).
- Confirmar a política de corte (ex.: Google com `confidence` ≥ 0,7; Microsoft aceita) olhando o piloto.

**Ferramentas de build (nenhuma entra no app):**
- **DuckDB** (+ extensão `spatial`): motor SQL de um binário só; lê o GeoParquet direto, filtra o Sudeste, aplica corte de confiança e área e remove o que cai em cima de prédio do OSM atual.
- **tippecanoe**: transforma as pegadas filtradas em tiles vetoriais z14 (PMTiles) e descarta/simplifica o que não cabe no bloco.
Alternativa sem instalar nada novo: o próprio Planetiler da VPS com perfil customizado (mais código, mais RAM).

## 6. Riscos e como tratar

| Risco | Efeito | Mitigação |
|---|---|---|
| Pegadas de ML mal alinhadas ou "empastadas" (favelas, telhados) | Mapa mais cheio, porém com formas estranhas | Cortar por confiança; comparar visualmente no piloto; começar só onde o OSM está vazio |
| Mais prédios que `MAX = 3000` / anel de 700 m | Quadros/s cai em celular fraco | Passo 3 mede antes; preferir os mais perto; só então subir limite |
| Tamanho do arquivo (RJ e, depois, Sudeste) | Disco da VPS e custo de banda | Estimar no piloto por m² de cobertura; começar no RJ; compressão do PMTiles |
| Duplicar prédio do OSM | Prédios "dobrados" | Dedupe por interseção no build; teste visual no piloto |
| Fonte/licença mudou ou o hospedeiro some | Bloqueio na publicação | Verificada em 2026-12-21; produção usa cópia nossa, não a do VIDA |
| Snapshot antigo (Google 2023, Microsoft/OSM 2024) | Prédio novo ou demolido fica de fora/sobrando | Aceito; é satélite de data fixa. OSM atual continua prevalecendo |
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
