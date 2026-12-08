#!/usr/bin/env python3
"""Build perf/results/dash.json: everything the site's Model tab shows, from the performance data (no new numbers are made
up here; each figure comes from metrics.json, validation.json, versions.json, backlog.json, runs.jsonl or a snapshot).

    python3 backtest/dashboard.py
"""
import gzip, json, os, datetime as dt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PERF = os.path.join(ROOT, "perf")
ME = 1965328
RUN_EVERY_H = 12  # scheduled twice a day (05:17 and 17:17 UTC)


def jl(p, default=None):
    p = os.path.join(PERF, p)
    if not os.path.exists(p):
        return default
    return json.load(gzip.open(p)) if p.endswith(".gz") else json.load(open(p))


def loadj(rel):
    p = os.path.join(ROOT, rel)
    return json.load(gzip.open(p)) if p.endswith(".gz") else json.load(open(p))


def main():
    met = jl("results/metrics.json", {})
    val = jl("results/validation.json", {})
    ver = jl("versions.json", {})
    bl = jl("backlog.json", {})
    runs = []
    rp = os.path.join(PERF, "runs.jsonl")
    if os.path.exists(rp):
        runs = [json.loads(l) for l in open(rp) if l.strip()]
    man = [json.loads(l) for l in open(os.path.join(PERF, "manifest.jsonl")) if l.strip()]
    snaps = [r for r in man if r["type"] == "snapshot" and not r["kind"].startswith("hist-")]  # past seasons: synthetic league
    # league chances (Simulated): FC27's steady chances from every model's latest snapshot per gameweek and source
    league = {}
    latest = {}
    for r in snaps:
        k = (r["kind"], r["gw"], r["model"])
        if k not in latest or r["captured_at"] > latest[k]["captured_at"]:
            latest[k] = r
    for (kind, g, m), r in sorted(latest.items()):
        s = loadj(r["path"])
        lg = (s.get("league") or {}).get("steady", {}).get(str(ME))
        ch = (s.get("league") or {}).get("chase", {}).get(str(ME))
        if lg:
            league.setdefault(kind, {}).setdefault(m, []).append({"gw": g, "captured_at": r["captured_at"], "win": lg[0], "top3": lg[1], "top6": lg[2], "pos": lg[3],
                                                                   "chase": {"win": ch[0], "top3": ch[1], "top6": ch[2]} if ch else None})
    # counts
    preds_saved = sum(1 for r in snaps) * 677
    srcs = met.get("sources", {})
    counts = {k: {"validity": v.get("validity"), "label": v.get("label"), "gameweeks": v.get("gameweeks", []), "player_weeks": (v.get("models", {}).get("baseline-v1", {}).get("all") or {}).get("player_weeks", 0)} for k, v in srcs.items()}
    # missing or insufficient data, stated plainly
    missing = []
    for p in met.get("pending", []):
        missing.append({"what": f"{'Live shadow' if p['source'] == 'live' else 'Backtest'} GW{p['gw']}", "why": p["why"].capitalize() + "; scored automatically once FPL marks it final."})
    if "live" not in srcs:
        missing.append({"what": "Live shadow results", "why": "No live-captured gameweek has finished yet (live capture started before GW15). Until then every result is a backtest."})
    missing += [
        {"what": "GW1-4", "why": "Not scored: the benchmark and the evaluation pool need 4 finished gameweeks before the deadline."},
        {"what": "Odds, injury flags and news in backtests", "why": "Never stored before GW15, so backtests run without them (live shadow has them)."},
        {"what": "Penalty order and FDR before GW12", "why": "FPL doesn't publish past values. The clean backtest removes the penalty order and rebuilds FDR from earlier results; the original backtest (historical data limitations) used today's, so it is never used as evidence."},
        {"what": "FPL's own expected points (benchmark)", "why": "FPL doesn't publish past values; recorded from GW15 in live snapshots."},
        {"what": "Captaincy and league chances", "why": "9 backtest gameweeks can't separate the models (intervals too wide); needs more weeks."},
    ]
    dec = jl("results/decisions.json")
    thr = jl("results/threshold_study.json")
    mdg = jl("results/minutes_diag.json")
    hist = jl("results/history_audit.json")
    now = dt.datetime.now(dt.timezone.utc)
    KEYS = ("xp_mae", "xp_rmse", "xp_spearman", "top20_pts", "cap_pts", "start_brier", "xm_mae", "player_weeks", "gameweeks")

    def slim(k, v):
        if v.get("validity") != "sensitivity":
            return v
        return {**v, "per_gw": {}, "models": {m: {"all": {x: (r.get("all") or {}).get(x) for x in KEYS}} for m, r in v.get("models", {}).items()},
                "compare_by_split": {"all": {p: {"gameweeks": c["gameweeks"], "metrics": {x: c["metrics"][x] for x in KEYS if x in c["metrics"]}} for p, c in (v.get("compare_by_split", {}).get("all") or {}).items()}}}
    srcs = {k: slim(k, v) for k, v in srcs.items()}
    sched = [r for r in runs if r.get("trigger") == "scheduled"]
    dash = {
        "schema": 1, "generated_at": now.isoformat().replace("+00:00", "Z"), "me": ME,
        "versions": ver,
        "validation": {k: val.get(k) for k in ("checked_at", "files", "by_type", "ok", "checks")},
        "runs": {"every_h": RUN_EVERY_H, "schedule": "05:17 and 17:17 UTC", "first_scheduled": "2026-12-06T05:17:00Z", "last": runs[-1] if runs else None,
                 "last_scheduled": sched[-1] if sched else None, "recent": runs[-12:]},
        "counts": counts, "predictions_saved": preds_saved, "snapshots": len(snaps),
        "metrics": {"generated_at": met.get("generated_at"), "level": met.get("level"), "bootstrap": met.get("bootstrap"), "pool": met.get("pool"),
                    "practical": met.get("practical_thresholds"), "sources": {k: {"validity": v.get("validity"), "label": v.get("label"), "gameweeks": v.get("gameweeks"), "models": v.get("models"), "per_gw": v.get("per_gw"),
                    "compare": v.get("compare_by_split", {"all": v.get("compare", {})})} for k, v in srcs.items()}},
        "league": league,
        "backlog": {"recommendation": bl.get("recommendation"), "items": [{k: it.get(k) for k in ("id", "title", "priority", "status", "impact", "confidence", "frequency", "complexity", "auto")} for it in bl.get("items", [])]},
        "missing": missing,
        "decisions": dec,
        "threshold_study": thr,
        "minutes_diag": {k: mdg.get(k) for k in ("source", "players", "gameweeks", "overall", "groups", "decomposition", "error_share", "not_available")} if mdg else None,
        "integrity": {"per_gw": hist.get("per_gw"), "anchor": hist.get("anchor")} if hist else None,
        "testing": jl("testing.json"),  # the testing board (Model → Testing), kept by Claude
        "xpcompare": jl("external/xp_compare.json"),  # FC27 vs Solio vs FFH, pasted by the owner each gameweek
    }
    out = os.path.join(PERF, "results", "dash.json")
    json.dump(dash, open(out, "w"), separators=(",", ":"))
    print(f"dash.json: {os.path.getsize(out) // 1024} KB")


if __name__ == "__main__":
    main()
