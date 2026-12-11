#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
if [[ ! -f package.json || "$(node -p "require('./package.json').name")" != "trademate-web" ]]; then
  echo "Run this script from the TradeMate web application." >&2
  exit 1
fi
# Initialize vinext's native Cloudflare integration in the disposable
# Workers Builds checkout. This generates vite.config.ts and cloudflare.config.ts.
# Skip vinext's install phase: vinext 1.4.0 currently writes the obsolete
# @cloudflare/vite-plugin@beta dist-tag, which npm no longer resolves.
npx --yes vinext@1.4.0 init --platform=cloudflare --cdn-cache=none --data-cache=none --image-optimization=none --no-prerender --name=trademate --no-install
# Pin the supported v2 release-candidate range before npm resolves packages.
# This follows vinext's current upstream dependency contract and avoids a
# mutable npm dist-tag.
node <<'NODE'
const fs = require('node:fs');
const path = 'package.json';
const manifest = JSON.parse(fs.readFileSync(path, 'utf8'));
const plugin = '@cloudflare/vite-plugin';
if (!manifest.devDependencies || manifest.devDependencies[plugin] !== 'beta') {
  throw new Error(`Expected vinext init to declare ${plugin}@beta; refusing an unexpected dependency state.`);
}
manifest.devDependencies[plugin] = '^2.0.0-rc.0';
fs.writeFileSync(path, JSON.stringify(manifest, null, 2) + '\n');
NODE
# Next standalone output is for Node-hosted deployments. Remove it only from
# this ephemeral Cloudflare checkout; the tracked Next config remains unchanged.
python - <<'PY'
from pathlib import Path
path = Path("next.config.mjs")
source = path.read_text()
setting = "  output: 'standalone'," + chr(10)
if source.count(setting) != 1:
    raise SystemExit("Expected exactly one standalone output setting in next.config.mjs")
path.write_text(source.replace(setting, ""))
PY
npm install --no-audit --no-fund
npm run build:vinext
worker_dir=".cloudflare/output/v1/workers/default/bundle"
# vinext currently places its hashed Worker entry under bundle/_next/static/,
# not at the bundle root. Search only that known Worker-entry location.
worker="$(find "$worker_dir" -type f -path '*/_next/static/worker-entry-*.js' -print -quit)"
if [[ -z "$worker" || ! -s "$worker" ]]; then
  echo "vinext did not emit a hashed Cloudflare Worker entry under $worker_dir/_next/static." >&2
  exit 1
fi
echo "Cloudflare Worker bundle verified: $worker"
