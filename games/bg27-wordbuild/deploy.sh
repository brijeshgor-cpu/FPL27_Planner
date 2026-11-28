#!/bin/sh
# Bundles the game into dist/_worker.js and deploys it to Cloudflare Pages (project bg27-wordbuild)
# through the API, without the asset upload step. Needs CLOUDFLARE_API_TOKEN (proxy-injected in Claude sessions).
set -e
cd "$(dirname "$0")"
A=32d4d4bcdb3511c48210e711f67006e0
mkdir -p dist
cp public/game.js dist/game.txt; cp public/words.js dist/words.txt
npx -y esbuild@0.24.0 worker-entry.js --bundle --format=esm --minify --outfile=dist/_worker.js \
  --loader:.html=text --loader:.txt=text
curl -s -X POST "https://api.cloudflare.com/client/v4/accounts/$A/pages/projects/bg27-wordbuild/deployments" \
  -H "Authorization: Bearer ${CLOUDFLARE_API_TOKEN:-proxy-injected}" \
  -F manifest='{}' -F branch=main -F "_worker.js=@dist/_worker.js;filename=_worker.js;type=application/javascript+module"
