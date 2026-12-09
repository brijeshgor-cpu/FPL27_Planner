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
MODELS="baseline-v1,exp-a-v0.1,exp-s-v0.2,exp-m-v0.1"
# Run log (perf/runs.jsonl): one line per run, written even when a step fails, so the Model tab can show a failed run; a
# missed run shows as no line (the tab warns when the last scheduled run is over 13 hours old).
RUN_AT=$(date -u +%Y-%m-%dT%H:%M:%SZ); STEP=start; SNAP="not due"; N0=$(wc -l < perf/manifest.jsonl)
finish() {
  code=$?
  [ "$STEP" = "validate" ] || python3 backtest/validate.py > /dev/null 2>&1 || true  # the log always carries this run's validation
  python3 - "$RUN_AT" "$STEP" "$code" "$SNAP" "$N0" "${FC27_RUN:-manual}" <<'PY' || true
import json, sys, datetime as dt
at, step, code, snap, n0, trig = sys.argv[1:7]
n1 = sum(1 for _ in open("perf/manifest.jsonl"))
try:
    v = json.load(open("perf/results/validation.json"))
    vs = {"ok": v.get("ok"), "checked_at": v.get("checked_at"), "fails": len(v.get("fails", [])), "warnings": len(v.get("warnings", []))}
except Exception:
    vs = None
row = {"at": at, "finished_at": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "trigger": trig,
       "status": "ok" if code == "0" else "failed", "failed_step": None if code == "0" else step, "snapshot": snap,
       "new_files": n1 - int(n0), "validation": vs}
open("perf/runs.jsonl", "a").write(json.dumps(row) + "\n")
PY
  python3 backtest/dashboard.py || true
  exit $code
}
trap finish EXIT

STEP="copy site records"; python3 backtest/export_live_records.py

STEP="check deadline"
read -r HRS RECENT NGW < <(python3 - <<'EOF'
import json, urllib.request, datetime as dt, glob, os
r = urllib.request.urlopen(urllib.request.Request("https://fc27-planner.fc27-fpl.workers.dev/api/bootstrap-static/", headers={"User-Agent": "Mozilla/5.0"}), timeout=60)
ev = next((e for e in json.loads(r.read())["events"] if e["is_next"]), None)
now = dt.datetime.now(dt.timezone.utc)
if not ev:
    print(9999, 0, 0); raise SystemExit
dl = dt.datetime.fromisoformat(ev["deadline_time"].replace("Z", "+00:00"))
recent = 0
for f in glob.glob(f"perf/inputs/live/gw{ev['id']}/*.json.gz"):
    s = os.path.basename(f).split(".json")[0]
    t = dt.datetime.strptime(s[:19], "%Y-%m-%dT%H-%M-%S").replace(tzinfo=dt.timezone.utc)
    recent |= (now - t).total_seconds() < 20 * 3600
print(round((dl - now).total_seconds() / 3600, 1), int(recent), ev["id"])
EOF
)
echo "next deadline: GW${NGW} in ${HRS} h; recent live snapshot: ${RECENT}"
if python3 -c "import sys; h=float('$HRS'); sys.exit(0 if 0 < h <= 30 else 1)" && [ "$RECENT" = "0" ]; then
  STEP="live snapshot"; node backtest/snapshot.cjs live --models "$MODELS"; SNAP="taken (GW${NGW} deadline in ${HRS} h)"
elif [ "$RECENT" = "1" ]; then SNAP="skipped: one taken in the last 20 h"
else SNAP="not due (GW${NGW} deadline in ${HRS} h)"
fi

STEP="evaluate"; python3 backtest/evaluate.py
STEP="decisions"; python3 backtest/decisions.py   # Phase 3 decision replay (clean backtest and live shadow only)
STEP="threshold study"; python3 backtest/threshold_study.py
STEP="minutes diagnostics"; python3 backtest/minutes_diag.py --source backtest-clean > /dev/null || echo "minutes diagnostics skipped (needs the local cache)"
STEP="validate"; python3 backtest/validate.py
