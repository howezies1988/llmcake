#!/bin/sh
# Build the front page, WASM praise matcher, and claim bench into web/dist.
# / is the React site. /app/ is the Vue claim bench.
set -eu
root=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
cd "$root"

if command -v go >/dev/null 2>&1; then
  sh scripts/build-wasm.sh
fi

npm --prefix site run build
node scripts/generate-seo.mjs site/dist
if [ -n "${PAGES_BASE:-}" ] && [ -z "${VITE_STATIC_MODE:-}" ]; then
  VITE_STATIC_MODE=1 npm --prefix web run build
elif [ "${VITE_STATIC_MODE:-}" = "1" ]; then
  npm --prefix web run build
else
  npm --prefix web run build
fi
# Cake Link claims always read the browser wardrobe catalog, including when
# the same Vue build is served by local llmcake serve.
node scripts/generate-static-catalog.mjs

stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
cp -R site/dist/. "$stage/"
mkdir -p "$stage/app"
cp -R web/dist-app/. "$stage/app/"
rm -rf web/dist
mkdir -p web/dist
cp -R "$stage"/. web/dist/

node scripts/generate-404.mjs web/dist
