#!/usr/bin/env bash
# Build, check, then deploy. The deploy only runs if every check passes.
#   scripts/deploy.sh            desktop + phone checks
#   scripts/deploy.sh --full     every device, light and dark
set -euo pipefail
cd "$(dirname "$0")/.."
python3 scripts/build_site.py
NODE_PATH="${NODE_PATH:-$(npm root -g)}" node scripts/check_site.cjs "$@"
cd worker
for i in 1 2 3 4; do
  if CLOUDFLARE_API_TOKEN="${CLOUDFLARE_API_TOKEN:-proxy-injected}" CLOUDFLARE_ACCOUNT_ID="${CLOUDFLARE_ACCOUNT_ID:-32d4d4bcdb3511c48210e711f67006e0}" \
     WRANGLER_SEND_METRICS=false npx -y wrangler@4.20.0 deploy; then exit 0; fi
  echo "deploy failed, retrying ($i)"; sleep $((i * 5))
done
exit 1
