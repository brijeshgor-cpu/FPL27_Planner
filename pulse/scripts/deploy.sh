#!/usr/bin/env bash
# Run the engine tests, then deploy Pulse. --test deploys the test copy (pulse-news-test) instead of the live site.
set -e
cd "$(dirname "$0")/.."
node tests/run.cjs
CFG=(); [ "$1" = "--test" ] && CFG=(-c wrangler.test.toml)
for i in 1 2 3; do
  if CLOUDFLARE_API_TOKEN=${CLOUDFLARE_API_TOKEN:-proxy-injected} CLOUDFLARE_ACCOUNT_ID=${CLOUDFLARE_ACCOUNT_ID:-32d4d4bcdb3511c48210e711f67006e0} \
     WRANGLER_SEND_METRICS=false npx -y wrangler@4.20.0 deploy "${CFG[@]}" 2>&1 | grep -q "Deployed"; then echo deployed; exit 0; fi
  sleep 3
done
echo "deploy failed"; exit 1
