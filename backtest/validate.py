#!/usr/bin/env python3
"""Integrity checks for the FC27 performance data (perf/). Exit code 1 if any check fails.

    python3 backtest/validate.py

Checks:
  1. hash       every manifest row's file exists and its sha256 matches
  2. listed     every data file under perf/ is in the manifest (nothing added by hand)
  3. deadline   inputs, snapshots and live records were captured before the gameweek's deadline
  4. inputs     every model in one snapshot ran on the same input bundle (same sha256 as the bundle file)
  5. build      each snapshot's model build hash matches perf/versions.json and the frozen file in models/
  6. schema     required fields present, 600+ players, no page errors, a captain chosen
  7. immutable  in git, every data file was added in one commit and never changed afterwards
  8. outcomes   frozen results are final
  9. freshness  odds age at capture (live), what was missing from each bundle
"""
import gzip, hashlib, json, os, subprocess, sys, datetime as dt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PERF = os.path.join(ROOT, "perf")
DATA_DIRS = ("inputs", "snapshots", "results/outcomes", "live-records")
PLAYER_FIELDS = ("t", "team", "cost", "xp", "x5", "ps", "p60", "p70", "pp", "xm", "hc")
ODDS_MAX_AGE_H = 36


def loadj(p):
    return json.load(gzip.open(p)) if p.endswith(".gz") else json.load(open(p))


def ts(x):
    return dt.datetime.fromisoformat(x.replace("Z", "+00:00")).timestamp()


def sha(p):
    return hashlib.sha256(open(p, "rb").read()).hexdigest()


def main():
    man = [json.loads(l) for l in open(os.path.join(PERF, "manifest.jsonl")) if l.strip()]
    reg = {m["id"]: m for m in json.load(open(os.path.join(PERF, "versions.json")))["models"]}
    fails, warns, info = [], [], {}
    by_path = {}
    for r in man:
        if r["path"] in by_path:
            fails.append(f"listed twice in manifest: {r['path']}")
        by_path[r["path"]] = r
    # 1. hash
    for p, r in by_path.items():
        ab = os.path.join(ROOT, p)
        if not os.path.exists(ab):
            fails.append(f"missing file: {p}")
        elif sha(ab) != r["sha256"]:
            fails.append(f"hash mismatch (file changed after it was written): {p}")
    # 2. listed
    for d in DATA_DIRS:
        for dp, _, fs in os.walk(os.path.join(PERF, d)):
            for f in fs:
                rel = os.path.relpath(os.path.join(dp, f), ROOT)
                if rel not in by_path:
                    fails.append(f"not in manifest: {rel}")
    # 3. deadline
    for p, r in by_path.items():
        if r["type"] in ("inputs", "snapshot") and ts(r["captured_at"]) >= ts(r["deadline"]):
            fails.append(f"captured after the deadline: {p}")
        if r["type"] == "live-record" and r.get("pre_deadline") is False:
            warns.append(f"live record saved after the deadline (excluded from evaluation): {p}")
    # 4/5/6. snapshots
    groups = {}
    for p, r in by_path.items():
        if r["type"] != "snapshot":
            continue
        groups.setdefault(os.path.dirname(p), []).append(r)
        m = reg.get(r["model"])
        if not m:
            fails.append(f"model not in versions.json: {r['model']} ({p})")
        elif m["build_sha256"] != r["build_sha256"] or sha(os.path.join(ROOT, m["build"])) != r["build_sha256"]:
            fails.append(f"build hash differs from the registry or the frozen file: {p}")
        try:
            s = loadj(os.path.join(ROOT, p))
        except Exception as e:
            fails.append(f"unreadable snapshot {p}: {e}")
            continue
        pl = s.get("players", {})
        miss = [f for f in PLAYER_FIELDS if any(f not in v for v in pl.values())]
        if len(pl) < 600 or miss or s.get("errors") or not s.get("plan", {}).get("cap"):
            fails.append(f"schema: {p} players={len(pl)} missing={miss} errors={len(s.get('errors') or [])} cap={s.get('plan', {}).get('cap')}")
        fr = s.get("inputs", {}).get("freshness", {})
        key = f"{r['kind']} GW{r['gw']} {r['captured_at']}"
        odds = fr.get("odds") or {}
        age = round((ts(r["captured_at"]) - ts(odds["fetched"])) / 3600, 1) if odds.get("fetched") else None
        info.setdefault(key, {"odds_age_h": age, "odds_gw": odds.get("gw"), "recorded_paths": fr.get("recorded_paths"),
                              "missing_paths": fr.get("missing_paths"), "not_available": fr.get("not_available"),
                              "calib": s["state"].get("calib"), "notes": s["state"].get("notes")})
        if r["kind"] == "live":
            if age is None:
                warns.append(f"{key}: no bookmaker odds in the bundle")
            elif age > ODDS_MAX_AGE_H:
                warns.append(f"{key}: odds {age} h old at capture")
            if odds.get("gw") not in (None, r["gw"]):
                warns.append(f"{key}: odds are for GW{odds.get('gw')}")
        if fr.get("missing_paths"):
            warns.append(f"{key}: {fr['missing_paths']} requests missing from the bundle")
    for d, rows in groups.items():
        shas = {r["inputs_sha256"] for r in rows}
        if len(shas) != 1:
            fails.append(f"models in {d} ran on different inputs")
        bundle = [q for q in by_path.values() if q["type"] == "inputs" and q["sha256"] in shas]
        if not bundle:
            fails.append(f"input bundle for {d} not in manifest")
    # 8. outcomes
    for p, r in by_path.items():
        if r["type"] == "outcome":
            o = json.load(gzip.open(os.path.join(ROOT, p)))
            if not o.get("final"):
                fails.append(f"outcome not final: {p}")
    # 7. immutable in git
    tracked = set(subprocess.run(["git", "ls-files", "perf"], cwd=ROOT, capture_output=True, text=True).stdout.split())
    uncommitted = 0
    for p in by_path:
        if p not in tracked:
            uncommitted += 1
            continue
        log = subprocess.run(["git", "log", "--format=%H", "--", p], cwd=ROOT, capture_output=True, text=True).stdout.split()
        if len(log) != 1:
            fails.append(f"changed after it was first committed ({len(log)} commits): {p}")
    if uncommitted:
        warns.append(f"{uncommitted} data file(s) not committed yet (immutability checked once committed)")
    out = {"checked_at": dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z"), "files": len(by_path),
           "fails": fails, "warnings": warns, "freshness": info, "ok": not fails}
    os.makedirs(os.path.join(PERF, "results"), exist_ok=True)
    json.dump(out, open(os.path.join(PERF, "results", "validation.json"), "w"), indent=1, sort_keys=True)
    print(f"validated {len(by_path)} files: {len(fails)} failure(s), {len(warns)} warning(s)")
    for x in fails:
        print("FAIL", x)
    for x in warns:
        print("warn", x)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
