# Medidas: prédios extras (piloto com a base global da VIDA)

Data: 2026-12-21. Navegador headless com GPU por software (SwiftShader) e CPU 4× mais lenta (`THROTTLE=4 node scripts/medir-quadros.mjs`), mapa aberto, parado e arrastando 3 s. Serve para comparar versões, não como promessa de FPS no celular. Fonte extra: PMTiles global da VIDA lido por HTTP range (sem filtro próprio, ainda).

| Lugar | Extra | Mapa pronto (ms) | FPS parado | FPS arrastando | Heap JS (MB) |
|---|---|---|---|---|---|
| Gardênia Azul | não | 4711 | 60 | 33 | 21 |
| Gardênia Azul | sim | 7568 | 53 | 19 | 29 |
| Cidade de Deus | não | 5153 | 60 | 24 | 17 |
| Cidade de Deus | sim | 6157 | 48 | 22 | 35 |
| Copacabana | não | 5910 | 55 | 28 | 30 |
| Copacabana | sim | 7163 | 49 | 24 | 25 |

Leitura: com o extra o mapa demora +1 a +2,9 s para ficar pronto, parado perde 6 a 12 fps e arrastando perde 2 a 14 fps (pior caso, Gardênia). A rodada tem uma execução por célula, então a diferença de poucos fps está dentro do ruído; a de Gardênia (33 → 19) não. Parte do tempo é baixar até 2–5 MB do arquivo global, que o arquivo próprio, filtrado, deve reduzir (a medir).

## Rodada 2: arquivo filtrado (piloto RJ oeste) e teto de pegadas extras

Arquivo próprio gerado em 2026-12-21 com DuckDB (corte: origem ≠ OSM, confiança ≥ 0,7 ou nula, área ≥ 12 m²) e tippecanoe (z14, camada `building`, sem atributos): **156.194 pegadas num retângulo de ~15 × 17 km (Jacarepaguá, Barra, Taquara) → 1,9 MB, 49 blocos, maior bloco 283 KB** (média ~39 KB). Cálculo do Brasil: 147 partições GeoParquet, 18,6 GB no total (a do RJ/SP-leste tem 927 MB e 7,1 milhões de pegadas).

Mesmas condições da rodada 1 (CPU 4×, GPU por software, uma execução por célula). Linha de base e variantes medidas na mesma sessão:

| Lugar | Variante | Mapa pronto (ms) | FPS parado | FPS arrastando |
|---|---|---|---|---|
| Gardênia | sem extra | 1823 | 60 | 32 |
| Gardênia | extra, sem teto | 5360 | 51 | 24 |
| Gardênia | extra, teto 400 | 5646 | 55 | 26 |
| Gardênia | extra, teto 1000 | 2592 | 52 | 26 |
| Cidade de Deus | sem extra | 4706 | 60 | 35 |
| Cidade de Deus | extra, sem teto | 5608 | 43 | 18 |
| Cidade de Deus | extra, teto 400 | 5427 | 51 | 24 |
| Cidade de Deus | extra, teto 1000 | 5151 | 47 | 18 |
| Taquara | sem extra | 4525 | 52 | 25 |
| Taquara | extra, sem teto | 6819 | 45 | 21 |
| Taquara | extra, teto 400 | 5128 | 47 | 22 |
| Taquara | extra, teto 1000 | 6687 | 46 | 20 |

Leitura: o peso do arquivo deixou de ser o problema (1,9 MB para a região toda). O custo que sobra é desenhar: mesmo com teto de 400 pegadas o mapa perde ~3–9 fps parado e ~3–11 arrastando, acima do −2 a −3 fps aceito nos lotes anteriores. O teto 400 e o 1000 não se distinguem com uma execução por célula (ruído). Como os prédios são uma malha única por bairro, o custo vem de vértices por prédio (paredes, janelas acesas e contorno em linha). Próximo passo medido: desenhar as pegadas extras de forma mais barata (sem janelas e sem contorno) e repetir.

## Rodada 3: pegada extra "lite" (sem janelas acesas nem contorno em linha) — hipótese refutada

Mesmas condições, linha de base medida na mesma sessão. Cada célula: FPS parado / arrastando.

| Lugar | sem extra | lite, teto 1000 | lite, teto 3000 |
|---|---|---|---|
| Gardênia | 60 / 25 | 51 / 21 | 52 / 20 |
| Cidade de Deus | 60 / 29 | 44 / 13 | 47 / 17 |
| Taquara | 50 / 22 | 43 / 14 | 43 / 16 |

Leitura: tirar janelas e contorno **não melhorou** (parece até pior; está dentro do ruído de uma execução por célula) e o teto 1000 vs 3000 também não se distingue. Ou seja, o custo não escala com o número de vértices que cortei. O desenho "lite" foi revertido (mudava o visual sem ganho medido).

O que isso sugere, sem prova: (1) o ponto de partida dos lugares vazios (Gardênia: 22 prédios) é uma cena quase sem geometria, e qualquer bairro cheio custa isso no aparelho emulado: Copacabana (875 prédios) já dava 55 / 28 na rodada 1; (2) a GPU por software (SwiftShader) tem gargalos que um celular real não tem. Só um aparelho real decide se -6 fps parado e -6 a -12 arrastando incomodam. Este método não resolve mais do que isso.
