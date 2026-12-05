#!/usr/bin/env python3
"""Copy the live site's saved pre-deadline records into perf/ (write-once, hashed, in perf/manifest.jsonl).

The site saves its GW plan (/api/recs), its start calls (/api/newsrecs) and its learned calibration (/api/calib) in the
Worker's KV, where each gameweek's record is replaced until the deadline. This keeps a frozen copy of every version we
see, named by the record's own save time ("at"), so a later version never overwrites an earlier one.

    python3 backtest/export_live_records.py
"""
import gzip, hashlib, json, os, sys, urllib.request, datetime as dt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UP = "https://fc27-planner.fc27-fpl.workers.dev/api/"


def get(p):
    req = urllib.request.Request(UP + p, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read())


def iso(ms):
    return dt.datetime.fromtimestamp(ms / 1000, dt.timezone.utc).isoformat().replace("+00:00", "Z")


def write_once(rel, buf, row):
    ab = os.path.join(ROOT, rel)
    if os.path.exists(ab):
        return False
    os.makedirs(os.path.dirname(ab), exist_ok=True)
    with open(ab, "xb") as f:
        f.write(buf)
    row.update(path=rel, sha256=hashlib.sha256(buf).hexdigest(), written_at=dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z"))
    with open(os.path.join(ROOT, "perf", "manifest.jsonl"), "a") as f:
        f.write(json.dumps(row) + "\n")
    return True


def main():
    boot = get("bootstrap-static/")
    dl = {e["id"]: e["deadline_time"] for e in boot["events"]}
    added = 0
    for kind, ep in (("recs", "recs"), ("newsrecs", "newsrecs")):
        for g, rec in sorted(get(ep).items(), key=lambda x: int(x[0])):
            g = int(g)
            at = rec.get("at")
            if not at:
                continue
            ok_time = at < dt.datetime.fromisoformat(dl[g].replace("Z", "+00:00")).timestamp() * 1000
            rel = f"perf/live-records/{kind}/gw{g}/{iso(at).replace(':', '-').replace('.', '-')}.json"
            row = {"type": "live-record", "kind": kind, "gw": g, "captured_at": iso(at), "deadline": dl[g], "pre_deadline": ok_time,
                   "source": "/api/" + ep}
            added += write_once(rel, json.dumps(rec, sort_keys=True).encode(), row)
    cal = get("calib")
    if cal.get("at"):
        rel = f"perf/live-records/calib/{iso(cal['at']).replace(':', '-').replace('.', '-')}.json"
        added += write_once(rel, json.dumps(cal, sort_keys=True).encode(),
                            {"type": "live-record", "kind": "calib", "gw": max(cal.get("gws") or [0]), "captured_at": iso(cal["at"]), "source": "/api/calib"})
    print(f"live records: {added} new file(s)")


if __name__ == "__main__":
    sys.exit(main())
