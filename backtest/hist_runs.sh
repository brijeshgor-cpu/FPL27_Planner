#!/usr/bin/env bash
# Past-season replays (validation framework, GW15; docs/validation-framework.md). Idempotent: a gameweek already in the
# manifest is skipped. Usage: backtest/hist_runs.sh 2024-25 5 38
#   1. raw rebuild (kind hist-YYYY, baseline only: the source for the clean variant, never evidence);
#   2. clean variant (hist-YYYY-clean: genuine price and ownership at the deadline, no set-piece order, FDR from earlier
#      results), every frozen model in $MODELS. Exp-A is left out: its outputs are league-only and the league is synthetic.
# 2025/26 GW20-38 is the sealed test: snapshot.cjs refuses it without --unseal.
set -euo pipefail
cd "$(dirname "$0")/.."
export NODE_PATH="${NODE_PATH:-$(npm root -g)}"
S="$1"; FROM="${2:-5}"; TO="${3:-38}"; K="hist-${S:2:2}${S:5:2}"
MODELS="${MODELS:-baseline-v1,exp-s-v0.2,exp-m-v0.1}"
[ -f "backtest/cache/hist/$S/bt/import_manifest.json" ] || python3 backtest/hist_import.py "$S"
for g in $(seq "$FROM" "$TO"); do
  if ! grep -q "\"path\":\"perf/inputs/$K/gw$g/" perf/manifest.jsonl; then
    node backtest/snapshot.cjs backtest --season "$S" --gw "$g" --models baseline-v1 2>&1 | grep -E "^$K|FAILED|errors [1-9]" || true
  fi
  if ! grep -q "\"path\":\"perf/inputs/$K-clean/gw$g/" perf/manifest.jsonl; then
    f=$(grep -o "\"path\":\"perf/inputs/$K/gw$g/[^\"]*\"" perf/manifest.jsonl | tail -1 | cut -d'"' -f4)
    node backtest/snapshot.cjs derive --bundle "$f" --fix price,own,pens,fdr --kind "$K-clean" --models "$MODELS" 2>&1 | grep -E "^$K|FAILED|errors [1-9]" || true
  fi
done
