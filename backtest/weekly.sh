#!/usr/bin/env bash
# FC27 scheduled performance run (approved by the owner, GW15). Safe to run at any time; does nothing it doesn't need to.
#   1. copies the live site's saved pre-deadline records (write-once)
#   2. if the next deadline is within 30 hours and no live snapshot was taken in the last 20 hours (so about two a gameweek: ~30 h and ~6 h before), captures one: every
#      registered model run on the same recorded inputs
#   3. once a gameweek is final, freezes its results and re-computes metrics, diagnostics and the backlog evidence
#   4. validates everything (hashes, deadlines, write-once)
# It never changes model weights, the site's source or the deployed site. Commit and push are done by the caller.
set -euo pipefail
cd "$(dirname "$0")/.."
export NODE_PATH="${NODE_PATH:-$(npm root -g)}"
MODELS="baseline-v1,exp-a-v0.1,exp-s-v0.2"

python3 backtest/export_live_records.py

read -r HRS RECENT < <(python3 - <<'EOF'
import json, urllib.request, datetime as dt, glob, os
r = urllib.request.urlopen(urllib.request.Request("https://fc27-planner.fc27-fpl.workers.dev/api/bootstrap-static/", headers={"User-Agent": "Mozilla/5.0"}), timeout=60)
ev = next((e for e in json.loads(r.read())["events"] if e["is_next"]), None)
now = dt.datetime.now(dt.timezone.utc)
if not ev:
    print(9999, 0); raise SystemExit
dl = dt.datetime.fromisoformat(ev["deadline_time"].replace("Z", "+00:00"))
recent = 0
for f in glob.glob(f"perf/inputs/live/gw{ev['id']}/*.json.gz"):
    s = os.path.basename(f).split(".json")[0]
    t = dt.datetime.strptime(s[:19], "%Y-%m-%dT%H-%M-%S").replace(tzinfo=dt.timezone.utc)
    recent |= (now - t).total_seconds() < 20 * 3600
print(round((dl - now).total_seconds() / 3600, 1), int(recent))
EOF
)
echo "next deadline in ${HRS} h; recent live snapshot: ${RECENT}"
if python3 -c "import sys; h=float('$HRS'); sys.exit(0 if 0 < h <= 30 else 1)" && [ "$RECENT" = "0" ]; then
  node backtest/snapshot.cjs live --models "$MODELS"
fi

python3 backtest/evaluate.py
python3 backtest/validate.py
