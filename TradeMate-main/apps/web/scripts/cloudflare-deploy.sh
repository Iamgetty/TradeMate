#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

WORKER_NAME="${TRADEMATE_WORKER_NAME:-trademate-staging}"
API_ORIGIN="${TRADEMATE_API_ORIGIN:-https://api.trademate.cfd}"

if [[ "$WORKER_NAME" != "trademate-staging" && "$WORKER_NAME" != "trademate" ]]; then
  echo "Unsupported TradeMate Worker name: $WORKER_NAME" >&2
  exit 2
fi
if [[ "$API_ORIGIN" != https://* ]]; then
  echo "TRADEMATE_API_ORIGIN must be an HTTPS origin." >&2
  exit 2
fi
if [[ -z "${CLOUDFLARE_API_TOKEN:-}" || -z "${CLOUDFLARE_ACCOUNT_ID:-}" ]]; then
  echo "Cloudflare deployment credentials are not configured." >&2
  exit 1
fi

# Use the exact build implementation exercised by CI. It initializes vinext
# with --no-install, replaces the obsolete @cloudflare/vite-plugin@beta tag,
# installs dependencies, builds the Worker bundle and verifies its entrypoint.
# This avoids maintaining a second, divergent vinext initialization path here.
bash scripts/cloudflare-build.sh

# The generated Wrangler config is explicitly named for the selected Worker.
# cf deploy does not support --keep-vars, so restore the ASSETS and API-origin
# bindings after upload using the selected Worker name and API origin.
npx cf deploy --force

settings_json="$(TRADEMATE_API_ORIGIN="$API_ORIGIN" python - <<'PY'
import json
import os
print(json.dumps({"bindings":[
    {"name":"ASSETS","type":"assets"},
    {"name":"TRADEMATE_API_ORIGIN","type":"plain_text","text":os.environ["TRADEMATE_API_ORIGIN"]}
]}))
PY
)"
response="$(curl --fail --silent --show-error \
  --request PATCH \
  "https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/workers/scripts/${WORKER_NAME}/settings" \
  --header "Authorization: Bearer ${CLOUDFLARE_API_TOKEN}" \
  --form "settings=${settings_json};type=application/json")"
python -c 'import json,sys; result=json.load(sys.stdin); assert result.get("success") is True, result.get("errors")' <<< "$response"
echo "Worker $WORKER_NAME API origin binding verified: $API_ORIGIN"
