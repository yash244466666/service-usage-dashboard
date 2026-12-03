#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 20.9 or newer is required." >&2
  exit 1
fi

node -e '
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 20 || (major === 20 && minor < 9)) {
    console.error("Node.js 20.9 or newer is required. Found " + process.versions.node + ".");
    process.exit(1);
  }
'

if [ ! -d node_modules ]; then
  echo "Installing dependencies..."
  if [ -f package-lock.json ]; then
    npm ci --no-audit --no-fund
  else
    npm install --no-audit --no-fund
  fi
fi

echo "Building the dashboard..."
npm run build

PORT="${PORT:-3000}"
echo
echo "Service Pulse: http://localhost:${PORT}"
echo
exec npm run start -- --port "${PORT}"
