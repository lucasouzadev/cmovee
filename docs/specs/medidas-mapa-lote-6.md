# Medidas do mapa no RJ (lote 6, M4)

Data: 2026-12-15. Blocos reais de `mapa.ponto.club/sudeste.pmtiles`, zoom 14.

## 1. Carga de blocos por raio (Node, `MEDIR=1 npx vitest run scripts/medir-mapa.test.ts`)

"Montar" = ler os blocos e juntar as peças (`parseTile` + `merge`), na máquina de desenvolvimento.
Prédios e ruas já com o limite de 1800 de `merge`; "Peças total" é o que os blocos trazem antes do limite.

| Lugar | Raio (m) | Blocos | KB | Rede fria (ms) | Montar (ms) | Prédios | Ruas | Peças total |
|---|---|---|---|---|---|---|---|---|
| Copacabana | 550 | 1 | 240 | 1286 | 29 | 484 | 51 | 636 |
| Copacabana | 1000 | 4 | 424 | 784 | 51 | 1494 | 175 | 1995 |
| Copacabana | 1500 | 6 | 1074 | 587 | 80 | 1800 | 367 | 4275 |
| Copacabana | 2500 | 9 | 1600 | 577 | 174 | 1800 | 1613 | 19858 |
| Tijuca | 550 | 1 | 197 | 299 | 14 | 668 | 270 | 1063 |
| Tijuca | 1000 | 4 | 676 | 295 | 37 | 1508 | 626 | 2482 |
| Tijuca | 1500 | 9 | 1348 | 924 | 99 | 1800 | 1216 | 5747 |
| Tijuca | 2500 | 9 | 1348 | (cache) | 106 | 1800 | 1800 | 11081 |
| Barra | 550 | 2 | 252 | 436 | 10 | 70 | 384 | 781 |
| Barra | 1000 | 4 | 409 | 152 | 20 | 325 | 977 | 1933 |
| Barra | 1500 | 6 | 559 | 170 | 28 | 697 | 1724 | 3630 |
| Barra | 2500 | 12 | 812 | 637 | 50 | 1368 | 1800 | 6618 |

**Leitura:** a partir de 1500 m o limite de 1800 prédios já corta em Copacabana e na Tijuca: o anel maior só
custa mais blocos e mais tempo de montar, sem mostrar mais prédios. Por isso o anel vai de **550 m** (a pé,
ônibus, moto na cidade) a **1000 m** (via rápida, ≥ ~25 m/s), em `src/lib/ring.ts`.

## 2. Quadros e memória no navegador (`node scripts/medir-quadros.mjs <url>`)

Chromium sem cabeça, 390×844, **GPU por software (SwiftShader)**: os quadros aqui são piores que num celular
real com GPU; servem para comparar lugares e versões. "CPU 4×" usa `Emulation.setCPUThrottlingRate` como
aproximação de aparelho fraco. "Mapa pronto" conta do toque no mapa até o chip de bairro aparecer, com rede
fria (contexto novo, sem IndexedDB). 25 m/s: velocidade injetada no GPS para o anel de 1000 m.

| Lugar | Velocidade | CPU | Mapa pronto (ms) | FPS parado | FPS arrastando | Heap JS (MB) |
|---|---|---|---|---|---|---|
| Copacabana | 0 m/s | 1× | 1517 | 60 | 50 | 27 |
| Tijuca | 0 m/s | 1× | 3484 | 51 | 44 | 34 |
| Barra | 0 m/s | 1× | 3266 | 60 | 48 | 23 |
| Copacabana | 0 m/s | 4× | 4916 | 54 | 32 | 17 |
| Tijuca | 0 m/s | 4× | 5257 | 50 | 27 | 21 |
| Barra | 0 m/s | 4× | 5736 | 53 | 29 | 20 |
| Copacabana | 25 m/s | 4× | 5912 | 51 | 29 | 28 |
| Tijuca | 25 m/s | 4× | 6150 | 50 | 23 | 31 |
| Barra | 25 m/s | 4× | 6229 | 51 | 26 | 26 |

**Leitura:** com CPU 4× mais lenta, arrastar cai para 23–32 quadros; o anel de 1000 m custa ~3–5 quadros e
~10 MB a mais que o de 550 m. Parado, o mapa não redesenha à toa (50–54).

## Não verificado
- Celular fraco de verdade (GPU real, memória do sistema, aquecimento).
- Troca de anel em movimento contínuo (GPS andando de carro): o anel atual fica na tela até o novo chegar,
  mas o custo da troca no meio do arraste não foi medido.
