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
