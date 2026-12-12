#!/usr/bin/env bash
# Gera o PMTiles do Sudeste (SP, RJ, MG, ES) na VPS e prepara a pasta para servir.
# Uso: bash mapa-vps.sh [pasta-de-saida]   (padrao: ~/mapa)
# Por que aqui: o Planetiler precisa de Java e de varios GB de RAM, e baixa o OSM da Geofabrik.
set -euo pipefail

OUT="${1:-$HOME/mapa}"
HEAP="${HEAP:-6g}"   # ajuste conforme a RAM livre (free -h); minimo ~4g para o Sudeste
mkdir -p "$OUT" && cd "$OUT"

echo "== Recursos =="
free -h | head -n 2
df -h . | tail -n 1

command -v java >/dev/null || { echo "Falta Java 21+: sudo apt install -y openjdk-21-jre-headless"; exit 1; }

if [ ! -f planetiler.jar ]; then
  curl -L -o planetiler.jar https://github.com/onthegomap/planetiler/releases/latest/download/planetiler.jar
fi

# --storage=mmap usa disco em vez de RAM para os dados temporarios (mais lento, mas cabe em VPS pequena)
java -Xmx"$HEAP" -jar planetiler.jar \
  --download \
  --area=brazil \
  --osm-url=https://download.geofabrik.de/south-america/brazil/sudeste-latest.osm.pbf \
  --output=sudeste.pmtiles \
  --storage=mmap \
  --force

ls -lh sudeste.pmtiles
echo "Pronto: $OUT/sudeste.pmtiles"
