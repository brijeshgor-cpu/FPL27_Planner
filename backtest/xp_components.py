"""Scores the xP part-by-part capture (diagnostic `diag-xp-components`, review log R-7; registered 2026-12-08 before results).

    python3 backtest/xp_components.py            # reads perf/results/xp_components/{backtest-clean,hist-2425-clean}.json.gz

Same player pool as evaluate.py (pool_for: a fixture in G and a start in one of the 4 finished gameweeks before it) and the
same gameweek-cluster bootstrap settings (SEED, B, LEVEL imported from evaluate.py). Writes perf/results/xp_components.json.

Two views, both per player-gameweek, projected minus actual (positive = projected too high):
  A. xP bias, split exactly:  xP - pts = (1-wP)(M - pts) + wP(P - pts) + extras,
     where M = multiplier x modelPts, P = multiplier x proj, extras = multiplier x (goal-gap + bps + price terms).
  B. modelPts by part (multiplier applied): appearance, goals, assists, clean sheet, defensive contribution, saves, bonus,
     goals conceded, minus actual "other" (cards, own goals, penalties), which modelPts doesn't project. Sums to M - pts.
Rule (registered): a part is OFF when its 90% interval excludes 0 in both clean seasons and |bias| >= 0.03; WATCH when that
holds in one season only.
"""
import gzip, json, os, random, sys, datetime as dt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "backtest"))
sys.argv = [sys.argv[0], "--no-fetch"]  # evaluate.py reads argv at import; current-season mode, no network
import evaluate as EV  # noqa: E402

SEED, B, LEVEL = EV.SEED, EV.B, EV.LEVEL
MIN_SIZE = 0.03
KINDS = {"backtest-clean": ("2026/27 clean backtest", "perf/results/outcomes/gw{g}.json.gz"),
         "hist-2425-clean": ("2024/25 development", "perf/results/outcomes-hist/2024-25/gw{g}.json.gz")}
PARTS = ["appearance", "goals", "assists", "clean_sheet", "defcon", "saves", "bonus", "conceded"]
POS = {"1": "GK", "2": "DEF", "3": "MID", "4": "FWD", "all": "All"}


def outs_for(tmpl):
    o = {}
    for g in range(1, 39):
        p = os.path.join(ROOT, tmpl.format(g=g))
        if os.path.exists(p):
            o[g] = json.load(gzip.open(p))
    return o


def metrics(r):
    """Per-row projected-minus-actual for every reported quantity."""
    mult, wP = r["mult"], r["wP"]
    M, P = mult * r["m"], mult * r["p"]
    ext = {"goal_gap": mult * r["gapT"], "bps_term": mult * r["bpsT"], "price_term": mult * r["priceT"]}
    pts = r["pts"]
    d = {"xp": r["xp"] - pts, "w_modelPts": (1 - wP) * (M - pts), "w_proj": wP * (P - pts),
         **{"x_" + k: v for k, v in ext.items()}, "modelPts_alone": M - pts, "proj_alone": P - pts,
         "mult_effect": r["xp"] - r["xp"] / mult if mult else 0.0}
    for j, k in enumerate(PARTS):
        d["p_" + k] = mult * r["parts"][j] - r["act"][j]
    # actual "other" = FPL points not covered by the eight parts (cards, own goals, penalties; in a double gameweek also the
    # per-match rounding of saves/3 and conceded/2 that totals can't rebuild), so the split adds up to FPL's points exactly
    d["p_other_not_projected"] = -(pts - sum(r["act"][:8]))
    d["_recon"] = d["xp"] - (d["w_modelPts"] + d["w_proj"] + sum(d["x_" + k] for k in ext))
    d["_recon_parts"] = d["modelPts_alone"] - sum(d["p_" + k] for k in PARTS) - d["p_other_not_projected"]
    return d


def run(kind):
    label, tmpl = KINDS[kind]
    f = os.path.join(ROOT, "perf", "results", "xp_components", kind + ".json.gz")
    cap = json.load(gzip.open(f))
    if cap["checks"]["tieout_mismatches"]:
        sys.exit(f"{kind}: actual points don't rebuild ({cap['checks']['tieout_examples']}); fix before scoring")
    outs = outs_for(tmpl)
    per_gw = {}  # gw -> pos -> metric -> [n, sum]
    recon = 0.0
    for gs, G in cap["gameweeks"].items():
        g = int(gs)
        pool = EV.pool_for(g, outs, {int(i): 1 for i in G["rows"]})
        if pool is None:
            continue
        acc = {}
        for i in sorted(pool):
            r = G["rows"].get(str(i))
            if r is None:
                continue
            # the pool's results must be the outcome file's points (same source evaluate.py scores)
            assert EV.res(outs[g], i)[2] == r["pts"], (kind, g, i)
            d = metrics(r)
            recon = max(recon, abs(d.pop("_recon")), abs(d.pop("_recon_parts")))
            for pos in (str(r["t"]), "all"):
                a = acc.setdefault(pos, {})
                for k, v in d.items():
                    s = a.setdefault(k, [0, 0.0]); s[0] += 1; s[1] += v
        per_gw[g] = acc
    gws = sorted(per_gw)
    rnd = random.Random(SEED)
    draws = {}
    for _ in range(B):
        idx = [gws[rnd.randrange(len(gws))] for _ in gws]
        tot = {}
        for g in idx:
            for pos, a in per_gw[g].items():
                for k, (n, s) in a.items():
                    t = tot.setdefault((pos, k), [0, 0.0]); t[0] += n; t[1] += s
        for key, (n, s) in tot.items():
            draws.setdefault(key, []).append(s / n)
    lo, hi = (1 - LEVEL) / 2, 1 - (1 - LEVEL) / 2
    res = {}
    for pos in POS:
        for k in per_gw[gws[0]].get("all", {}):
            n = sum(per_gw[g].get(pos, {}).get(k, [0, 0])[0] for g in gws)
            s = sum(per_gw[g].get(pos, {}).get(k, [0, 0.0])[1] for g in gws)
            if not n:
                continue
            v = sorted(draws.get((pos, k), [0]))
            res.setdefault(POS[pos], {})[k] = {"bias": round(s / n, 4), "ci90": [round(v[int(lo * len(v))], 4), round(v[min(len(v) - 1, int(hi * len(v)))], 4)], "n": n}
    return {"label": label, "gameweeks": gws, "player_weeks": res["All"]["xp"]["n"], "max_reconciliation_error": recon,
            "capture_checks": cap["checks"], "results": res}


def main():
    out = {"diagnostic": "diag-xp-components", "review_log": "R-7", "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(),
           "model": "exp-m-v0.1 (frozen build; its projection code is identical to the live site's)",
           "pool": "evaluate.py pool_for", "bootstrap": {"seed": SEED, "draws": B, "level": LEVEL, "cluster": "gameweek"},
           "rule": f"OFF: 90% interval excludes 0 in both seasons and |bias| >= {MIN_SIZE}; WATCH: in one season only",
           "seasons": {}}
    for k in KINDS:
        out["seasons"][k] = run(k)
    S = out["seasons"]
    verdict = {}
    for pos in POS.values():
        for key in S["backtest-clean"]["results"].get(pos, {}):
            hits = []
            for k in KINDS:
                x = S[k]["results"].get(pos, {}).get(key)
                hits.append(bool(x) and (x["ci90"][0] > 0 or x["ci90"][1] < 0) and abs(x["bias"]) >= MIN_SIZE)
            verdict.setdefault(pos, {})[key] = "OFF" if all(hits) else "WATCH" if any(hits) else "ok"
    out["verdict"] = verdict
    with open(os.path.join(ROOT, "perf", "results", "xp_components.json"), "w") as f:
        json.dump(out, f, indent=1)
    for pos in ("All", "GK", "DEF", "MID", "FWD"):
        print(f"\n== {pos}")
        for key in S["backtest-clean"]["results"][pos]:
            cells = [f"{S[k]['results'][pos][key]['bias']:+.3f} [{S[k]['results'][pos][key]['ci90'][0]:+.3f},{S[k]['results'][pos][key]['ci90'][1]:+.3f}]" if key in S[k]["results"].get(pos, {}) else "-" for k in KINDS]
            print(f"{key:24s} {cells[0]:28s} {cells[1]:28s} {verdict[pos][key]}")
    for k in KINDS:
        print(k, "player-weeks", S[k]["player_weeks"], "reconciliation", S[k]["max_reconciliation_error"])


if __name__ == "__main__":
    main()
