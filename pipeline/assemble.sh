#!/bin/sh
# Assemble the static site: copy built data into web/data/
set -e
cd "$(dirname "$0")/.."
mkdir -p web/data
cp data/out/species.json data/out/dexes.json data/out/games.json data/out/availability.json web/data/ 2>/dev/null || true
[ -f data/out/gen9.json ] && cp data/out/gen9.json web/data/
rm -rf web/data/enc
cp -r data/out/enc web/data/enc
echo "assembled web/data:"
du -sh web/data