#!/usr/bin/env bash
# Historical-integrity variants of every rebuilt backtest bundle (GW15 audit; docs/historical-integrity.md). Idempotent:
# a variant already in the manifest for a gameweek is skipped.
set -euo pipefail
cd "$(dirname "$0")/.."
export NODE_PATH="${NODE_PATH:-$(npm root -g)}"
MODELS="${MODELS:-baseline-v1,exp-a-v0.1,exp-s-v0.2,exp-m-v0.1}"
declare -A V=( [backtest-pit]="price,own" [backtest-nopens]="pens" [backtest-fdrd]="fdr" [backtest-fdrflat]="fdrflat" [backtest-clean]="price,own,pens,fdr" )
for f in perf/inputs/backtest/gw*/*.json.gz; do
  g=$(basename "$(dirname "$f")")
  for k in "${!V[@]}"; do
    if grep -q "\"path\":\"perf/inputs/$k/$g/" perf/manifest.jsonl; then continue; fi
    node backtest/snapshot.cjs derive --bundle "$f" --fix "${V[$k]}" --kind "$k" --models "$MODELS" | grep -E "derive|errors [1-9]" || true
  done
done
