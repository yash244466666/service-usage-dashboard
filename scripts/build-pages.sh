#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if [ ! -d node_modules ]; then
  echo "Installing dependencies..."
  npm ci --no-audit --no-fund
fi

# The dynamic API route cannot run on GitHub Pages. The page itself runs the
# same pure pipeline in the browser, so move the API route aside for the static
# build only, then put it back.
api_dir="src/app/api"
stash_dir="$(mktemp -d)"

restore_api() {
  if [ -d "$stash_dir/api" ]; then
    rm -rf "$api_dir"
    mkdir -p "$(dirname "$api_dir")"
    mv "$stash_dir/api" "$api_dir"
  fi
  rmdir "$stash_dir" 2>/dev/null || true
}
trap restore_api EXIT

# Start from a clean build so stale dev route types cannot leak into the
# static export's typecheck.
rm -rf .next out .next-pages
if [ -d "$api_dir" ]; then
  mv "$api_dir" "$stash_dir/api"
fi

GITHUB_PAGES=true NEXT_PUBLIC_STATIC_EXPORT=1 \
  ./node_modules/.bin/next build

mkdir -p out
touch out/.nojekyll

if [ ! -f out/index.html ]; then
  echo "Static export did not produce out/index.html." >&2
  exit 1
fi

echo
echo "Static export written to out/"
echo "Base path: /service-usage-dashboard"
