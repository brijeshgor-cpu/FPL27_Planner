"""Scores the proj replay (diagnostic `diag-proj-level`, review log R-12; registered 2026-12-08 before any result).

    python3 backtest/proj_diag.py     # reads perf/results/proj_diag/*.json.gz and the R-7 rows; writes perf/results/proj_diag.json

proj = (n_fx * min(base, 2) + max(0, base - 2) * sum_fac) * mf * rest, base = shrink(raw, target, gpN / (gpN + k)),
raw = fw * form + (1 - fw) * ppg, mf = min(1, max(recent avg, xMins) / mins per appearance). Every input is captured from the
frozen build, so each variant below is recomputed exactly; the 'as is' variant must equal the captured proj (checked).
Rows, results and pool are R-7's (perf/results/xp_components/{kind}.json.gz, evaluate.py pool_for); proj must match them.

Variants (one cause removed at a time):
  registered (registry entry): no_shrink (base = raw); mins_recent (below).
  pre-specified in this scorer before any result, not in the registry entry: target_ppm (shrink towards the position's points per minute, everyone who played,
               x his own minutes per appearance, instead of regular starters' points per game); mins_recent (minutes scale
               from the recent average alone, not the larger of it and expected minutes); club_game_rate (points per club
               gameweek instead of per appearance, target the same rate for 450+ minute players, no minutes scale).
  exploratory (added after the 2026/27 result was seen; reported as such): form0 (form weight 0: points per game only);
  ppm_recent (target_ppm and mins_recent together, a lead for Codex's A3 candidate).
Each variant is also reported on total xP: xP is linear in proj (the R-7 split reconciles to 2e-6), so
xP_v = xP + mult x wP x (proj_v - proj). The gates judge xP, and the bps term already offsets part of proj's excess.
Rule (registered): a bucket is OFF when its 90% gameweek-cluster interval excludes 0 in both seasons and |bias| >= 0.10
(proj alone). A cause is supported when its variant brings every OFF bucket inside +/-0.05 in both seasons without
making any other bucket OFF.
"""
import gzip, json, os, random, sys, math, datetime as dt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "backtest"))
sys.argv = [sys.argv[0], "--no-fetch"]
import evaluate as EV  # noqa: E402
from xp_components import KINDS, outs_for  # noqa: E402

SEED, B, LEVEL = EV.SEED, EV.B, EV.LEVEL
OFF_SIZE, FIX_SIZE = 0.10, 0.05
VARIANTS = ["as_is", "no_shrink", "target_ppm", "mins_recent", "club_game_rate", "form0", "ppm_recent"]
REGISTERED = {"no_shrink", "mins_recent"}  # named in the registry entry
PRESPECIFIED = {"target_ppm", "club_game_rate"}  # written into this scorer before any result, not in the registry entry
POS = {1: "GK", 2: "DEF", 3: "MID", 4: "FWD"}


def band(x, cuts, names):
    for c, n in zip(cuts, names):
        if x < c:
            return n
    return names[-1]


def buckets(q, F):
    ms = q["minutes"] / (90 * F) if F else 0
    ss = q["starts"] / F if F else 0
    apps = q["tp"] / q["ppg"] if q["ppg"] > 0 else q["starts"]
    return {
        "all": "all",
        "position": POS[q["t"]],
        "minutes_share": band(ms, [0.4, 0.7], ["<40%", "40-70%", "70%+"]),
        "starts_share": band(ss, [0.4, 0.7], ["<40%", "40-70%", "70%+"]),
        "appearances": band(apps, [5, 10], ["1-4", "5-9", "10+"]),
        "ppg_band": band(q["ppg"], [3, 4.5, 6], ["<3", "3-4.5", "4.5-6", "6+"]),
    }


def proj_from(q, raw=None, target=None, mf=None, rest=None):
    raw = q["raw"] if raw is None else raw
    target = q["target"] if target is None else target
    gpN = q["gpN"]
    w = gpN / (gpN + q["k"])
    base = w * raw + (1 - w) * target
    mf = q["mf"] if mf is None else mf
    rest = q["mrest"] if rest is None else rest
    return (q["nfx"] * min(base, 2) + max(0.0, base - 2) * q["sumFac"]) * mf * rest


def variants(q, pos, F, club_target):
    ppg, form = q["ppg"], q["form"]
    out = {"as_is": proj_from(q)}
    w = q["gpN"] / (q["gpN"] + q["k"])
    nb = q["raw"]  # no shrink: base = raw
    out["no_shrink"] = (q["nfx"] * min(nb, 2) + max(0.0, nb - 2) * q["sumFac"]) * q["mf"] * q["mrest"]
    out["target_ppm"] = proj_from(q, target=pos[str(q["t"])]["allPtsPerMin"] * q["mpa"])
    out["mins_recent"] = proj_from(q, mf=min(1.0, (q["miAvg"] or 0) / q["mpa"]))
    rate = q["tp"] / F if F else 0
    out["club_game_rate"] = proj_from(q, raw=(q["fw"] * form + (1 - q["fw"]) * rate) or 0, target=club_target[q["t"]], mf=1.0)
    out["form0"] = proj_from(q, raw=ppg)
    tq = pos[str(q["t"])]["allPtsPerMin"] * q["mpa"]
    out["ppm_recent"] = proj_from(q, target=tq, mf=min(1.0, (q["miAvg"] or 0) / q["mpa"]))
    return out


def run(kind):
    label, tmpl = KINDS[kind]
    r7 = json.load(gzip.open(os.path.join(ROOT, "perf", "results", "xp_components", kind + ".json.gz")))
    pd = json.load(gzip.open(os.path.join(ROOT, "perf", "results", "proj_diag", kind + ".json.gz")))
    outs = outs_for(tmpl)
    per_gw, maxd, maxr7, n_rows = {}, 0.0, 0.0, 0
    for gs, G in pd["gameweeks"].items():
        g, F = int(gs), int(gs) - 1
        R = r7["gameweeks"][gs]["rows"]
        pool = EV.pool_for(g, outs, {int(i): 1 for i in R})
        if pool is None:
            continue
        club_target = {}
        for t in POS:
            L = [q for q in G["rows"].values() if q["t"] == t and q["minutes"] >= 450]
            club_target[t] = sum(q["tp"] / F for q in L) / len(L) if L else 0
        acc = {}
        for i in sorted(pool):
            r, q = R.get(str(i)), G["rows"].get(str(i))
            if r is None:
                continue
            if q is None:
                sys.exit(f"{kind} GW{g} {i}: in the R-7 rows but not the proj capture")
            assert r["mult"] == 1, (kind, g, i)  # clean bundles: no calibration, news or notes
            maxr7 = max(maxr7, abs(q["p"] - r["p"]))  # R-7 rows store proj to 6 decimals
            v = variants(q, G["pos"], F, club_target)
            maxd = max(maxd, abs(v["as_is"] - q["p"]))
            pts = r["pts"]
            n_rows += 1
            for dim, b in buckets(q, F).items():
                a = acc.setdefault((dim, b), {})
                e0 = r["xp"] + r["mult"] * r["wP"] * (v["as_is"] - r["p"]) - pts
                for name, x in v.items():
                    ex = r["xp"] + r["mult"] * r["wP"] * (x - r["p"]) - pts
                    # xpd: paired change in absolute xP error against the model as is (negative = better), for its interval
                    for nm, e in ((name, x - pts), ("xp:" + name, ex), ("xpd:" + name, abs(ex) - abs(e0))):
                        s = a.setdefault(nm, [0, 0.0, 0.0, 0.0])
                        s[0] += 1; s[1] += e; s[2] += abs(e); s[3] += e * e
        per_gw[g] = acc
    if maxd > 1e-9 or maxr7 > 5.1e-7:
        sys.exit(f"{kind}: recomputed proj differs from the capture ({maxd}) or the R-7 rows ({maxr7})")
    gws = sorted(per_gw)
    rnd = random.Random(SEED)
    draws = {}
    for _ in range(B):
        idx = [gws[rnd.randrange(len(gws))] for _ in gws]
        tot = {}
        for g in idx:
            for key, a in per_gw[g].items():
                for name, s in a.items():
                    t = tot.setdefault((key, name), [0, 0.0]); t[0] += s[0]; t[1] += s[1]
        for k2, (n, s) in tot.items():
            draws.setdefault(k2, []).append(s / n)
    lo, hi = (1 - LEVEL) / 2, 1 - (1 - LEVEL) / 2
    res = {}
    keys = sorted({k for g in gws for k in per_gw[g]})
    for key in keys:
        for name in VARIANTS + ["xp:" + v for v in VARIANTS] + ["xpd:" + v for v in VARIANTS[1:]]:
            n = sum(per_gw[g].get(key, {}).get(name, [0])[0] for g in gws)
            if not n:
                continue
            s = [sum(per_gw[g].get(key, {}).get(name, [0, 0, 0, 0])[j] for g in gws) for j in (1, 2, 3)]
            d = sorted(draws.get((key, name), [0]))
            res.setdefault(f"{key[0]}:{key[1]}", {})[name] = {
                "bias": round(s[0] / n, 4), "ci90": [round(d[int(lo * len(d))], 4), round(d[min(len(d) - 1, int(hi * len(d)))], 4)],
                "mae": round(s[1] / n, 4), "rmse": round(math.sqrt(s[2] / n), 4), "n": n}
    return {"label": label, "gameweeks": gws, "player_weeks": n_rows, "max_recompute_error": maxd, "max_vs_r7_rows": maxr7, "results": res}


def main():
    out = {"diagnostic": "diag-proj-level", "review_log": "R-12", "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(),
           "model": "exp-m-v0.1 (frozen build; its proj is identical to the live site's)", "pool": "evaluate.py pool_for (R-7 rows)",
           "bootstrap": {"seed": SEED, "draws": B, "level": LEVEL, "cluster": "gameweek"},
           "rule": f"OFF: proj-alone bucket bias with the 90% interval excluding 0 in both seasons and |bias| >= {OFF_SIZE}. A cause is supported when its variant brings every OFF bucket within +/-{FIX_SIZE} in both seasons and makes no other bucket OFF.",
           "registered_variants": sorted(REGISTERED), "prespecified_variants": sorted(PRESPECIFIED), "exploratory_variants": ["form0", "ppm_recent"], "seasons": {}}
    for k in KINDS:
        out["seasons"][k] = run(k)
    S = [out["seasons"][k]["results"] for k in KINDS]

    def is_off(name, b):
        return all(name in s.get(b, {}) and (s[b][name]["ci90"][0] > 0 or s[b][name]["ci90"][1] < 0) and abs(s[b][name]["bias"]) >= OFF_SIZE for s in S)
    allb = sorted(set(S[0]) & set(S[1]))
    off = [b for b in allb if is_off("as_is", b)]
    verdict = {"off_buckets": off, "variants": {}}
    for name in VARIANTS[1:]:
        fixed = [b for b in off if all(abs(s[b][name]["bias"]) <= FIX_SIZE for s in S)]
        new_off = [b for b in allb if b not in off and is_off(name, b)]
        verdict["variants"][name] = {"status": "registered" if name in REGISTERED else "pre-specified" if name in PRESPECIFIED else "exploratory", "off_fixed": fixed, "off_left": [b for b in off if b not in fixed],
                                     "new_off": new_off, "supported": bool(off) and len(fixed) == len(off) and not new_off}
    verdict["xp_view"] = {name: {k: {m: S[j]["all:all"]["xp:" + name][m] for m in ("bias", "mae", "rmse")} | ({"mae_change": S[j]["all:all"]["xpd:" + name]["bias"], "mae_change_ci90": S[j]["all:all"]["xpd:" + name]["ci90"]} if name != "as_is" else {}) for j, k in enumerate(KINDS)} for name in VARIANTS}
    out["verdict"] = verdict
    with open(os.path.join(ROOT, "perf", "results", "proj_diag.json"), "w") as f:
        json.dump(out, f, indent=1)
    for b in allb:
        print(f"{b:24s}" + "  ".join(f"{n[:9]:>9s} {S[0][b][n]['bias']:+.3f}/{S[1][b][n]['bias']:+.3f}" for n in VARIANTS) + ("  OFF" if b in off else ""))
    print(json.dumps(verdict, indent=1))
    for k in KINDS:
        print(k, out["seasons"][k]["player_weeks"], "recompute error", out["seasons"][k]["max_recompute_error"])


if __name__ == "__main__":
    main()
