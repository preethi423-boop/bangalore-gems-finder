#!/usr/bin/env bash
set -euo pipefail

ZONE="${1:-southern}"
mkdir -p ./tiles

if [ "$ZONE" = "india" ]; then
  PBF="india-latest.osm.pbf"
  URL="https://download.geofabrik.de/asia/india-latest.osm.pbf"
  OUT="india.pmtiles"
else
  PBF="southern-zone-latest.osm.pbf"
  URL="https://download.geofabrik.de/asia/india/southern-zone-latest.osm.pbf"
  OUT="southern.pmtiles"
fi

echo "Downloading $URL..."
curl -L -C - -o "./tiles/$PBF" "$URL"

echo "Building ./tiles/$OUT via Planetiler..."
docker run --rm -e "JAVA_TOOL_OPTIONS=-Xmx4g"   -v "$(pwd)/tiles:/data"   ghcr.io/onthegomap/planetiler:latest   --download   --osm-path="/data/$PBF"   --output="/data/$OUT"   --force

echo "Done! Created ./tiles/$OUT"
