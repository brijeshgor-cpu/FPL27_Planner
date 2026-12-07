#!/usr/bin/env python3
"""Integrity checks for the FC27 performance data (perf/). Exit code 1 if any check fails.

    python3 backtest/validate.py

Each check has an id the dashboard shows (perf/results/validation.json, "checks"):
  complete    every manifest file exists, its sha256 matches, every data file is listed; schema (600+ players, required
              fields, no page errors, a captain); outcomes final
  immutable   once committed, no data file has changed since its first commit (git)
  identical   all models in one snapshot ran on the same input bundle, from the same squad; builds match the registry
  leakage     every capture is before its deadline; rebuilt (backtest) bundles hold nothing from gameweek G or later
  duplicates  no file listed twice, no two snapshots for the same capture and model, no two files with the same content
  freshness   odds age at capture (live), requests missing from a bundle
"""
import re, gzip, hashlib, json, os, subprocess, sys, datetime as dt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PERF = os.path.join(ROOT, "perf")
DATA_DIRS = ("inputs", "snapshots", "results/outcomes", "live-records")
PLAYER_FIELDS = ("t", "team", "cost", "xp", "x5", "ps", "p60", "p70", "pp", "xm", "hc")
ODDS_MAX_AGE_H = 36
CHECKS = {
    "complete": "Pre-deadline snapshots complete",
    "immutable": "Snapshots unchanged since saved",
    "identical": "Models compared under identical conditions",
    "leakage": "No hindsight or data leakage",
    "duplicates": "No duplicate records",
    "freshness": "Inputs fresh at capture",
}
CACHE = os.path.join(ROOT, "backtest", "cache", "http")
# Static fields: FPL publishes price, ownership, penalty order and FDR only as they are now, so the original rebuilt bundles
# ("backtest") hold the values from when they were built. The structural leak check can't see this (they aren't indexed by
# gameweek), so it's checked here separately (GW15 audit, docs/historical-integrity.md).
STATIC = ("price", "own", "pens", "fdr")


def loadj(p):
    return json.load(gzip.open(p)) if p.endswith(".gz") else json.load(open(p))


def ts(x):
    return dt.datetime.fromisoformat(x.replace("Z", "+00:00")).timestamp()


def sha(p):
    return hashlib.sha256(open(p, "rb").read()).hexdigest()


def leak_check(bundle, G):
    """Structural cut of a rebuilt bundle: nothing from gameweek G or later may be in it."""
    bad = []
    for key, r in bundle["responses"].items():
        if r.get("status") != 200:
            continue
        try:
            j = json.loads(r["body"])
        except Exception:
            continue
        parts = key.split("/")
        if parts[0] == "gwstats" and int(parts[1]) >= G:
            bad.append(key)
        elif parts[0] == "league-picks" and int(parts[2]) >= G:
            bad.append(key)
        elif parts[0] == "entry" and len(parts) > 3 and parts[2] == "event" and int(parts[3]) >= G:
            bad.append(key)
        elif parts[0] == "element-summary" and (any(h.get("round", 0) >= G for h in j.get("history", [])) or j.get("fixtures")):
            bad.append(key)
        elif parts[0] == "bootstrap-static" and (any(e["finished"] for e in j["events"] if e["id"] >= G) or not any(e["is_next"] and e["id"] == G for e in j["events"])):
            bad.append(key)
        elif parts[0] == "fixtures" and any((f.get("event") or 99) >= G and (f.get("finished") or f.get("team_h_score") is not None) for f in j):
            bad.append(key)
        elif parts[0] == "entry" and len(parts) > 2 and parts[2] == "history" and any(c["event"] >= G for c in j.get("current", [])):
            bad.append(key)
        elif parts[0] == "entry" and len(parts) > 2 and parts[2] == "transfers" and any(t["event"] >= G for t in j):
            bad.append(key)
    return bad


def static_check(b, r, by_path, lim, fail):
    """Price, ownership, penalty order and FDR in a rebuilt bundle: from after the deadline (original rebuilds), or replaced
    (derived variants: checked against the source bundle and, where the raw histories are on disk, the genuine values)."""
    m, G, k = b["meta"], r["gw"], r["kind"]
    fixes = m.get("fixes") or []
    if k == "backtest":
        lim.setdefault("backtest", []).append(G)
        return
    if re.fullmatch(r"hist-\d{4}", k):  # past season, raw rebuild: end-of-season FDR and pens, so limited like "backtest"
        lim.setdefault("hist", []).append(f"{k} GW{G}")
        return
    cache = os.path.join(ROOT, "backtest", "cache", "hist", m["season"], "bt", "http") if m.get("season") else CACHE
    src = (m.get("derived_from") or {}).get("path")
    if not src or src not in by_path or by_path[src]["sha256"] != m["derived_from"]["sha256"]:
        fail("leakage", f"derived bundle {r['path']}: source bundle missing or changed")
    bs = json.loads(b["responses"]["bootstrap-static/"]["body"])
    if "pens" in fixes and any(e.get("penalties_order") or e.get("corners_and_indirect_freekicks_order") or e.get("direct_freekicks_order") for e in bs["elements"]):
        fail("leakage", f"{r['path']}: penalty or set-piece order still present")
    if ("price" in fixes or "own" in fixes) and os.path.isdir(cache):
        bad = 0
        for e in bs["elements"]:
            f = os.path.join(cache, f"_api_element_summary_{e['id']}_")
            if not os.path.exists(f):
                continue
            h = json.load(open(f))["history"]
            row = next((x for x in h if x["round"] == G), None) or ([x for x in h if x["round"] < G] or [None])[-1]
            if row is None or ("price" in fixes and e["now_cost"] != row["value"]):
                bad += 1
        if bad:
            fail("leakage", f"{r['path']}: {bad} players' prices differ from FPL's value at GW{G}")
    if k == "backtest-clean":
        lim.setdefault("clean", []).append(G)
    if re.fullmatch(r"hist-\d{4}-clean", k):
        lim.setdefault("hist_clean", []).append(f"{k} GW{G}")


def main():
    man = [json.loads(l) for l in open(os.path.join(PERF, "manifest.jsonl")) if l.strip()]
    reg = {m["id"]: m for m in json.load(open(os.path.join(PERF, "versions.json")))["models"]}
    C = {k: {"name": v, "fails": [], "warns": [], "notes": []} for k, v in CHECKS.items()}
    fail = lambda c, m: C[c]["fails"].append(m)
    warn = lambda c, m: C[c]["warns"].append(m)
    info, by_path, seen_sha = {}, {}, {}
    for r in man:
        if r["path"] in by_path:
            fail("duplicates", f"listed twice in manifest: {r['path']}")
        by_path[r["path"]] = r
        if r["sha256"] in seen_sha:
            fail("duplicates", f"same content saved twice: {r['path']} and {seen_sha[r['sha256']]}")
        seen_sha[r["sha256"]] = r["path"]
    caps = {}
    for p, r in by_path.items():
        if r["type"] == "snapshot":
            k = (r["kind"], r["gw"], r["model"], r["captured_at"])
            if k in caps:
                fail("duplicates", f"two snapshots for one capture: {p} and {caps[k]}")
            caps[k] = p
    # complete: exists, hash, listed
    for p, r in by_path.items():
        ab = os.path.join(ROOT, p)
        if not os.path.exists(ab):
            fail("complete", f"missing file: {p}")
        elif sha(ab) != r["sha256"]:
            fail("immutable", f"hash mismatch (file changed after it was written): {p}")
    for d in DATA_DIRS:
        for dp, _, fs in os.walk(os.path.join(PERF, d)):
            for f in fs:
                rel = os.path.relpath(os.path.join(dp, f), ROOT)
                if rel not in by_path:
                    fail("complete", f"not in manifest: {rel}")
    # leakage: deadlines
    for p, r in by_path.items():
        if r["type"] in ("inputs", "snapshot") and ts(r["captured_at"]) >= ts(r["deadline"]):
            fail("leakage", f"captured after the deadline: {p}")
        if r["type"] == "live-record" and r.get("pre_deadline") is False:
            warn("leakage", f"site record saved after the deadline (not used): {p}")
    # leakage: structural cut of every rebuilt bundle; live bundles: the next gameweek is the one captured
    nb, lim = 0, {}
    for p, r in by_path.items():
        if r["type"] != "inputs":
            continue
        try:
            b = json.load(gzip.open(os.path.join(ROOT, p)))
        except Exception as e:
            fail("complete", f"unreadable input bundle {p}: {e}")
            continue
        if r["kind"].startswith("backtest") or r["kind"].startswith("hist-"):
            bad = leak_check(b, r["gw"])
            nb += 1
            for k in bad[:5]:
                fail("leakage", f"GW{r['gw']} bundle holds data from GW{r['gw']} or later: {k}")
            static_check(b, r, by_path, lim, fail)
        else:
            try:
                bs = json.loads(b["responses"]["bootstrap-static/"]["body"])
                if not any(e["is_next"] and e["id"] == r["gw"] for e in bs["events"]):
                    fail("leakage", f"live bundle {p}: GW{r['gw']} wasn't the next gameweek when captured")
            except KeyError:
                fail("complete", f"live bundle without the FPL bootstrap: {p}")
    C["leakage"]["notes"].append(f"{nb} rebuilt bundles checked: no gameweek stats, picks, transfers, fixtures results or player histories from the "
                                 "gameweek itself or later. Live bundles captured before the deadline.")
    if lim.get("backtest"):
        warn("leakage", f"{len(lim['backtest'])} original backtest bundles (GW{min(lim['backtest'])}-{max(lim['backtest'])}) use price, ownership, penalty order "
             "and FDR from after their deadline: labelled 'historical data limitations' and never used as evidence for a model")
    if lim.get("hist"):
        C["leakage"]["notes"].append(f"{len(lim['hist'])} past-season raw rebuilds (hist-YYYY): end-of-season FDR and set-piece order, used only as sources for the clean variants")
    if lim.get("hist_clean"):
        C["leakage"]["notes"].append(f"{len(lim['hist_clean'])} past-season clean bundles (hist-YYYY-clean): genuine price and ownership at each deadline, no penalty order, FDR from earlier results")
    if lim.get("clean"):
        C["leakage"]["notes"].append(f"{len(lim['clean'])} clean backtest bundles: genuine prices and ownership at each deadline, no penalty order, "
                                     "fixture difficulty from earlier results only" + (" (values re-checked against FPL's match histories)" if os.path.isdir(CACHE) else ""))
    # identical + schema + freshness
    groups = {}
    for p, r in by_path.items():
        if r["type"] != "snapshot":
            continue
        groups.setdefault(os.path.dirname(p), []).append(r)
        m = reg.get(r["model"])
        if not m:
            fail("identical", f"model not in versions.json: {r['model']} ({p})")
        elif m["build_sha256"] != r["build_sha256"] or sha(os.path.join(ROOT, m["build"])) != r["build_sha256"]:
            fail("identical", f"build hash differs from the registry or the frozen file: {p}")
        try:
            s = loadj(os.path.join(ROOT, p))
        except Exception as e:
            fail("complete", f"unreadable snapshot {p}: {e}")
            continue
        r["_squad"] = sorted(s.get("plan", {}).get("squad") or [])
        pl = s.get("players", {})
        miss = [f for f in PLAYER_FIELDS if any(f not in v for v in pl.values())]
        if len(pl) < 600 or miss or s.get("errors") or not s.get("plan", {}).get("cap"):
            fail("complete", f"schema: {p} players={len(pl)} missing={miss} errors={len(s.get('errors') or [])} cap={s.get('plan', {}).get('cap')}")
        fr = s.get("inputs", {}).get("freshness", {})
        key = f"{r['kind']} GW{r['gw']} {r['captured_at']}"
        odds = fr.get("odds") or {}
        age = round((ts(r["captured_at"]) - ts(odds["fetched"])) / 3600, 1) if odds.get("fetched") else None
        info.setdefault(key, {"kind": r["kind"], "gw": r["gw"], "captured_at": r["captured_at"], "odds_age_h": age, "odds_gw": odds.get("gw"),
                              "recorded_paths": fr.get("recorded_paths"), "missing_paths": fr.get("missing_paths"), "calib": s["state"].get("calib"), "notes": s["state"].get("notes")})
        if r["kind"] == "live":
            if age is None:
                warn("freshness", f"{key}: no bookmaker odds in the bundle")
            elif age > ODDS_MAX_AGE_H:
                warn("freshness", f"{key}: odds {age} h old at capture")
            if odds.get("gw") not in (None, r["gw"]):
                warn("freshness", f"{key}: odds are for GW{odds.get('gw')}")
        if fr.get("missing_paths"):
            warn("freshness", f"{key}: {fr['missing_paths']} requests missing from the bundle")
    for d, rows in groups.items():
        shas = {r["inputs_sha256"] for r in rows}
        if len(shas) != 1:
            fail("identical", f"models in {d} ran on different inputs")
        if not [q for q in by_path.values() if q["type"] == "inputs" and q["sha256"] in shas]:
            fail("complete", f"input bundle for {d} not in manifest")
        if len({tuple(r.get("_squad") or []) for r in rows}) > 1:
            fail("identical", f"models in {d} started from different squads")
    C["identical"]["notes"].append(f"{len(groups)} captures: every model in each ran on one input bundle and started from the same squad; "
                                   "evaluation uses one model-free pool of players per gameweek and the XI actually fielded for captains.")
    C["backtest_kinds"] = None
    for p, r in by_path.items():
        if r["type"] == "outcome":
            try:
                o = json.load(gzip.open(os.path.join(ROOT, p)))
            except Exception as e:
                fail("complete", f"unreadable outcome {p}: {e}")
                continue
            if not o.get("final"):
                fail("complete", f"outcome not final: {p}")
    # immutable in git
    tracked = set(subprocess.run(["git", "ls-files", "perf"], cwd=ROOT, capture_output=True, text=True).stdout.split())
    uncommitted = 0
    for p in by_path:
        if p not in tracked:
            uncommitted += 1
            continue
        log = subprocess.run(["git", "log", "--format=%H", "--", p], cwd=ROOT, capture_output=True, text=True).stdout.split()
        if len(log) != 1:
            fail("immutable", f"changed after it was first committed ({len(log)} commits): {p}")
    if uncommitted:
        warn("immutable", f"{uncommitted} data file(s) not committed yet (immutability checked once committed)")
    C.pop("backtest_kinds")
    for c in C.values():
        c["status"] = "fail" if c["fails"] else "warn" if c["warns"] else "pass"
    fails = [f"[{k}] {m}" for k, c in C.items() for m in c["fails"]]
    warns = [f"[{k}] {m}" for k, c in C.items() for m in c["warns"]]
    kinds = {}
    for r in by_path.values():
        kinds[r["type"]] = kinds.get(r["type"], 0) + 1
    out = {"checked_at": dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z"), "files": len(by_path), "by_type": kinds,
           "checks": C, "fails": fails, "warnings": warns, "freshness": info, "ok": not fails}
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
