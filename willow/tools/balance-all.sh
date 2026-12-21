#!/bin/sh
# Every automated batter at once, one process each. Usage: tools/balance-all.sh [innings]
cd "$(dirname "$0")/.." && for b in random guard block timing skilled expert; do node tools/balance.mjs "${1:-150}" $b & done; wait
