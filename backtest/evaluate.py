#!/usr/bin/env python3
"""FC27 model evaluation (Phase 1 data foundation).

Reads the frozen pre-deadline snapshots in perf/snapshots, freezes each finished gameweek's results in perf/results/outcomes
(write-once, hashed), computes the same metrics for every model and benchmark on identical players and gameweeks, and writes
perf/results/metrics.json. It also refreshes the evidence fields of perf/backlog.json and recommends the next improvement.
It never changes a model, a weight or the site.

    python3 backtest/evaluate.py            # everything available
    python3 backtest/evaluate.py --no-fetch # use only files already on disk

Uncertainty (docs/phase1-data-architecture.md, section 5):
  * Players in the same gameweek share shocks (fixtures, weather, rotation, a team collapsing), so player-weeks are not
    independent. The unit of resampling is the gameweek (cluster bootstrap); a nested gameweek -> club bootstrap is reported
    as a sensitivity check.
  * Comparisons are paired: both models are scored on the same players in the same gameweeks and the gameweek-level
    differences are resampled together.
  * 90% intervals, B = 5000, seed 20261205.
"""
import gzip, hashlib, json, math, os, random, sys, glob, urllib.request, datetime as dt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PERF = os.path.join(ROOT, "perf")
CACHE = os.environ.get("BT_CACHE", os.path.join(ROOT, "backtest", "cache"))
# Past-season mode (validation framework, GW15): `evaluate.py --season 2024-25 --period development --purpose "..."` scores only
# that season's hist-YYYY kinds against that season's results (from the import), writes perf/results/hist/{season}.json, never
# the current-season metrics or backlog, and logs the look in perf/registry/data_use.jsonl. 2025/26 GW20-38 (sealed) refused.
SEASON = sys.argv[sys.argv.index("--season") + 1] if "--season" in sys.argv else None
HKIND = ("hist-" + SEASON[2:4] + SEASON[5:7]) if SEASON else None
PERIODS = {"2024-25": {"development": (1, 38)}, "2025-26": {"train": (1, 4), "validation": (5, 19), "sealed-test": (20, 38)},
           "2023-24": {"prior": (1, 38)}}
if SEASON:
    CACHE = os.path.join(ROOT, "backtest", "cache", "hist", SEASON, "bt")
    PERIOD = sys.argv[sys.argv.index("--period") + 1] if "--period" in sys.argv else None
    if PERIOD not in PERIODS.get(SEASON, {}) or PERIOD == "sealed-test" and "--unseal" not in sys.argv:
        sys.exit(f"--period must be one of {list(PERIODS.get(SEASON, {}))} for {SEASON} (sealed test needs --unseal <candidate>)")
    GW_RANGE = PERIODS[SEASON][PERIOD]
UP = "https://fc27-planner.fc27-fpl.workers.dev/api/"
LEAGUE, ME = 111899, 1965328
SEED, B, LEVEL = 20261205, 5000, 0.90
OI = {"M": 0, "ST": 1, "G": 2, "A": 3, "PTS": 24}
# Practical thresholds: the smallest gain worth acting on. PROPOSED, for the owner to set (labelled as such everywhere).
PRACTICAL = {"xm_mae": 2.0, "p60_brier": 0.005, "ret_brier": 0.005, "haul_brier": 0.005, "xp_mae": 0.05, "xp_rmse": 0.05, "xp_bias_abs": 0.10, "xp_spearman": 0.02, "start_brier": 0.005,
             "top20_pts": 0.20, "cap_pts": 0.50, "cap_regret": 0.50}
LOWER_BETTER = {"xp_mae", "xp_rmse", "xp_bias_abs", "start_brier", "cap_regret", "xm_mae", "p60_brier", "ret_brier", "haul_brier",
                "xm_rmse", "xmS_mae", "xmS_rmse", "xmB_mae", "p80_brier", "sub_brier", "dnp_brier"}
FETCH = "--no-fetch" not in sys.argv and not SEASON


def now():
    return dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z")


def loadj(p):
    return json.load(gzip.open(p)) if p.endswith(".gz") else json.load(open(p))


def ts(x):
    return dt.datetime.fromisoformat(x.replace("Z", "+00:00")).timestamp()


def get(p):
    req = urllib.request.Request(UP + p, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=90) as r:
        return json.loads(r.read())


def write_once(rel, buf, row):
    ab = os.path.join(ROOT, rel)
    if os.path.exists(ab):
        return False
    os.makedirs(os.path.dirname(ab), exist_ok=True)
    with open(ab, "xb") as f:
        f.write(buf)
    row.update(path=rel, sha256=hashlib.sha256(buf).hexdigest(), written_at=now())
    with open(os.path.join(PERF, "manifest.jsonl"), "a") as f:
        f.write(json.dumps(row) + "\n")
    return True


# ---------- results (frozen once final) ----------
def outcome(g):
    rel = f"perf/results/outcomes/gw{g}.json.gz" if not SEASON else f"perf/results/outcomes-hist/{SEASON}/gw{g}.json.gz"
    ab = os.path.join(ROOT, rel)
    if os.path.exists(ab):
        return json.load(gzip.open(ab))
    gs = lp = None
    for f, key in ((f"gs{g}.json", "gs"), (f"lp{g}.json", "lp")):
        p = os.path.join(CACHE, f)
        if os.path.exists(p):
            if key == "gs":
                gs = json.load(open(p))
            else:
                lp = json.load(open(p))
    if FETCH:
        try:
            gs = gs if gs and gs.get("final") else get(f"gwstats/{g}")
            lp = lp or get(f"league-picks/{LEAGUE}/{g}")
        except Exception as e:  # network: try next run
            print(f"GW{g}: results not reachable ({e})")
    if not gs or not gs.get("final"):
        return None
    mine = next((m for m in (lp or {}).get("managers", []) if m["entry"] == ME), None)
    o = {"gw": g, "final": True, "frozen_at": now(), "source": "/api/gwstats (FPL live data, bonus final)" if not SEASON else f"archive {SEASON} (backtest/hist_import.py)",
         "els": {k: [v[OI["M"]], v[OI["ST"]], v[OI["G"]], v[OI["A"]], v[OI["PTS"]]] for k, v in gs["els"].items()},
         "fielded": mine["picks"] if mine else None, "chip": mine.get("chip") if mine else None}
    write_once(rel, gzip.compress(json.dumps(o, sort_keys=True).encode(), mtime=0),
               {"type": "outcome", "gw": g, "final": True, "source": "/api/gwstats + /api/league-picks" if not SEASON else f"archive {SEASON}", **({"season": SEASON} if SEASON else {})})
    return o


def res(o, pid):
    r = o["els"].get(str(pid))
    return (r[0], r[1], r[4]) if r else (0, 0, 0)  # minutes, started, points (absent = didn't play)


def ga(o, pid):
    r = o["els"].get(str(pid))
    return (r[2], r[3]) if r else (0, 0)  # goals, assists


# ---------- snapshots ----------
def snapshots():
    """Latest pre-deadline snapshot per (source, gw, model). Backtest and live are kept apart."""
    man = [json.loads(l) for l in open(os.path.join(PERF, "manifest.jsonl"))]
    best = {}
    for r in man:
        if r.get("type") != "snapshot":
            continue
        if ts(r["captured_at"]) >= ts(r["deadline"]):
            continue  # never use anything captured after the deadline
        if r["kind"].startswith("hist-") != bool(SEASON) or SEASON and not (r["kind"] == HKIND or r["kind"].startswith(HKIND + "-")):
            continue  # past seasons are scored only in --season mode, against their own results (gameweek numbers differ)
        if SEASON and not (GW_RANGE[0] <= r["gw"] <= GW_RANGE[1]):
            continue
        k = (r["kind"], r["gw"], r["model"])
        if k not in best or r["captured_at"] > best[k]["captured_at"]:
            best[k] = r
    return best


def pool_for(g, outs, team):
    """Model-free evaluation pool, fixed before the deadline: every player with a fixture in g who started at least one of
    the 4 finished gameweeks before it. The same players for every model, whichever models are compared."""
    prev = [outs.get(h) for h in range(g - 4, g)]
    if any(p is None for p in prev):
        return None
    return {i for i in team if any(res(p, i)[1] for p in prev)}


def naive(g, outs):
    """bench-naive-v1: last-4 average points and smoothed start share (starts + 0.5) / 5, from finished gameweeks before g only.
    The smoothing keeps a 0-or-1 share from being punished without limit by the Brier score (same form as the GW13 evaluation)."""
    prev = [outs.get(h) for h in range(g - 4, g)]
    if any(p is None for p in prev):
        return None
    ids = set().union(*[set(p["els"]) for p in prev])
    sm = lambda f: (sum(1 for p in prev if f(p)) + 0.5) / 5  # smoothed share of the last 4
    return {int(i): {"xp": sum(res(p, i)[2] for p in prev) / 4, "ps": sm(lambda p: res(p, i)[1]), "xm": sum(res(p, i)[0] for p in prev) / 4,
                     "p60": sm(lambda p: res(p, i)[0] >= 60), "pret": sm(lambda p: sum(ga(p, i)) > 0), "hc": sm(lambda p: res(p, i)[2] >= 10),
                     "p80": sm(lambda p: res(p, i)[0] >= 80), "psub": sm(lambda p: res(p, i)[0] > 0 and not res(p, i)[1]), "pdnp": sm(lambda p: res(p, i)[0] == 0),
                     "xmS": cmean([res(p, i)[0] for p in prev if res(p, i)[1]], 82.0), "xmB": cmean([res(p, i)[0] for p in prev if res(p, i)[0] > 0 and not res(p, i)[1]], 18.0)}
            for i in ids}


def cmean(xs, prior, k=2):
    """Mean of the player's own minutes pulled towards a league-typical value (k pseudo-matches): starters ~82', subs ~18'."""
    return (sum(xs) + k * prior) / (len(xs) + k)


# ---------- sources ----------
# Historical integrity (GW15 audit, docs/historical-integrity.md): "backtest" bundles took price, ownership, penalty order and
# FDR from FPL's current data, so they're "limited". "backtest-clean" replaces all four with genuine pre-deadline values or
# pre-deadline alternatives and is the only backtest that counts as evidence for promoting a model. The others change one
# field each, for the sensitivity tests.
KIND_ORDER = ["backtest-clean", "live", "backtest", "backtest-pit", "backtest-nopens", "backtest-fdrd", "backtest-fdrflat"]
VALIDITY = {"backtest-clean": ("valid", "Backtest, clean: genuine prices and ownership at each deadline, no penalty order, fixture difficulty from earlier results only"),
            "live": ("valid", "Live shadow: captured before a real deadline"),
            "backtest": ("limited", "Backtest, historical data limitations: price, ownership, penalty order and FDR from FPL's current data"),
            "backtest-pit": ("sensitivity", "Sensitivity: genuine prices and ownership only"),
            "backtest-nopens": ("sensitivity", "Sensitivity: penalty and set-piece order removed only"),
            "backtest-fdrd": ("sensitivity", "Sensitivity: fixture difficulty from earlier results only"),
            "backtest-fdrflat": ("sensitivity", "Sensitivity: fixture difficulty removed (all 3)"),
            "hist-2425-clean": ("valid", "Past season 2024/25 (development), clean: genuine price and ownership, no penalty order, FDR from earlier results; no odds, flags or news; synthetic league"),
            "hist-2425": ("limited", "Past season 2024/25, raw rebuild: end-of-season FDR and set-piece order"),
            "hist-2526-clean": ("valid", "Past season 2025/26, clean: genuine price and ownership, no penalty order, FDR from earlier results; no odds, flags or news; synthetic league"),
            "hist-2526": ("limited", "Past season 2025/26, raw rebuild: end-of-season FDR and set-piece order")}


# ---------- metrics ----------
def spearman(a, b):
    def rk(x):
        o = sorted(range(len(x)), key=lambda i: x[i])
        r = [0.0] * len(x)
        i = 0
        while i < len(o):
            j = i
            while j + 1 < len(o) and x[o[j + 1]] == x[o[i]]:
                j += 1
            for k in range(i, j + 1):
                r[o[k]] = (i + j) / 2
            i = j + 1
        return r
    ra, rb = rk(a), rk(b)
    ma, mb = sum(ra) / len(ra), sum(rb) / len(rb)
    num = sum((x - ma) * (y - mb) for x, y in zip(ra, rb))
    den = math.sqrt(sum((x - ma) ** 2 for x in ra) * sum((y - mb) ** 2 for y in rb))
    return num / den if den else 0.0


XP_BINS = [0, 1, 2, 3, 4, 5, 6, 8]
P_BINS = [0, .1, .2, .3, .4, .5, .6, .7, .8, .9]
PROBS = {"ps": lambda m, st, g, a, pts: st, "p60": lambda m, st, g, a, pts: m >= 60, "pret": lambda m, st, g, a, pts: g + a > 0,
         "hc": lambda m, st, g, a, pts: pts >= 10,
         # BL-2 (GW15): the rest of the minutes distribution. Baseline: sub = P(play) - P(start), no appearance = 1 - P(play);
         # P(80+) only from models that output it (Exp-M) and the benchmark.
         "p80": lambda m, st, g, a, pts: m >= 80, "psub": lambda m, st, g, a, pts: m > 0 and not st, "pdnp": lambda m, st, g, a, pts: m == 0}
BRIER_KEY = {"ps": "start_brier", "p60": "p60_brier", "pret": "ret_brier", "hc": "haul_brier", "p80": "p80_brier", "psub": "sub_brier", "pdnp": "dnp_brier"}


def binof(v, edges):
    k = 0
    for j, e in enumerate(edges):
        if v >= e:
            k = j
    return k


def gw_stats(pred, o, pool, team, ptype):
    """Per-gameweek sufficient statistics (sums), so a resample of gameweeks re-weights by players correctly."""
    rows = [(pred[i]["xp"], pred[i].get("ps"), *res(o, i), team.get(i), i) for i in sorted(pool) if i in pred]
    n = len(rows)
    # minutes, positions, calibration bins and probability Brier scores
    s_x = {"xm": [0, 0.0, 0.0, 0.0], "pos": {}, "xpb": {}, "pb": {}}
    for i in sorted(pool):
        if i not in pred:
            continue
        P = dict(pred[i])
        if P.get("pp") is not None:
            P.setdefault("pdnp", 1 - P["pp"])
            if P.get("psub") is None and P.get("ps") is not None:
                P["psub"] = max(0.0, P["pp"] - P["ps"])
        m, st, pts = res(o, i)
        g, a = ga(o, i)
        if P.get("xm") is not None:
            d = P["xm"] - m
            x = s_x["xm"]; x[0] += 1; x[1] += abs(d); x[2] += d * d; x[3] += d
        if st and P.get("xmS") is not None:
            x = s_x.setdefault("xmS", [0, 0.0, 0.0, 0.0]); x[0] += 1; x[1] += abs(P["xmS"] - m); x[2] += (P["xmS"] - m) ** 2; x[3] += P["xmS"] - m
        if m > 0 and not st and P.get("xmB") is not None:
            x = s_x.setdefault("xmB", [0, 0.0]); x[0] += 1; x[1] += abs(P["xmB"] - m)
        t = str(ptype.get(i, 0))
        q = s_x["pos"].setdefault(t, [0, 0.0, 0.0, 0.0]); d = P["xp"] - pts
        q[0] += 1; q[1] += abs(d); q[2] += d * d; q[3] += d
        b = s_x["xpb"].setdefault(str(binof(P["xp"], XP_BINS)), [0, 0.0, 0.0]); b[0] += 1; b[1] += P["xp"]; b[2] += pts
        for k, f in PROBS.items():
            if P.get(k) is None:
                continue
            y = 1 if f(m, st, g, a, pts) else 0
            bb = s_x["pb"].setdefault(k, {}).setdefault(str(binof(P[k], P_BINS)), [0, 0.0, 0])
            bb[0] += 1; bb[1] += P[k]; bb[2] += y
            s_x.setdefault("br_" + k, [0, 0.0]); s_x["br_" + k][0] += 1; s_x["br_" + k][1] += (P[k] - y) ** 2
    e = [r[0] - r[4] for r in rows]
    s = {"n": n, "abs": sum(abs(x) for x in e), "sq": sum(x * x for x in e), "err": sum(e),
         "rho": spearman([r[0] for r in rows], [r[4] for r in rows]) if n > 2 else 0.0,
         "bri": sum((r[1] - r[3]) ** 2 for r in rows if r[1] is not None), "nb": sum(1 for r in rows if r[1] is not None)}
    top = sorted(rows, key=lambda r: (-r[0], r[6]))[:20]
    s["top"], s["nt"] = sum(r[4] for r in top), len(top)
    s.update(s_x)
    s["by_team"] = {}
    for r in rows:
        t = s["by_team"].setdefault(r[5], {"n": 0, "abs": 0.0, "sq": 0.0, "err": 0.0, "bri": 0.0, "nb": 0})
        d = r[0] - r[4]
        t["n"] += 1; t["abs"] += abs(d); t["sq"] += d * d; t["err"] += d
        if r[1] is not None:
            t["bri"] += (r[1] - r[3]) ** 2; t["nb"] += 1
    return s


def agg(stats):
    n = sum(s["n"] for s in stats) or 1
    nb = sum(s["nb"] for s in stats) or 1
    nt = sum(s.get("nt", 0) for s in stats) or 1
    out = {"xp_mae": sum(s["abs"] for s in stats) / n, "xp_rmse": math.sqrt(sum(s["sq"] for s in stats) / n),
           "xp_bias": sum(s["err"] for s in stats) / n, "xp_bias_abs": abs(sum(s["err"] for s in stats) / n),
           "start_brier": sum(s["bri"] for s in stats) / nb}
    if all("rho" in s for s in stats):
        out["xp_spearman"] = sum(s["rho"] for s in stats) / len(stats)
        out["top20_pts"] = sum(s["top"] for s in stats) / nt
    caps = [s for s in stats if "cap" in s]
    if caps:
        out["cap_pts"] = sum(s["cap"] for s in caps) / len(caps)
        out["cap_regret"] = sum(s["reg"] for s in caps) / len(caps)
    xm = [s["xm"] for s in stats if s.get("xm") and s["xm"][0]]
    if xm and len(xm) == len(stats):
        nn = sum(x[0] for x in xm)
        out["xm_mae"] = sum(x[1] for x in xm) / nn
        out["xm_bias"] = sum(x[3] for x in xm) / nn
        out["xm_rmse"] = math.sqrt(sum(x[2] for x in xm) / nn)
    for k in ("xmS", "xmB"):
        c = [s.get(k) for s in stats]
        if all(c) and sum(x[0] for x in c):
            out[k + "_mae"] = sum(x[1] for x in c) / sum(x[0] for x in c)
            if k == "xmS":  # a mean forecast (what xP uses) is judged on RMSE and bias; MAE rewards the median (GW15)
                out["xmS_rmse"] = math.sqrt(sum(x[2] for x in c) / sum(x[0] for x in c))
                out["xmS_bias"] = sum(x[3] for x in c) / sum(x[0] for x in c)
    for k, name in BRIER_KEY.items():
        if k == "ps":
            continue
        b = [s.get("br_" + k) for s in stats]
        if all(b):
            out[name] = sum(x[1] for x in b) / sum(x[0] for x in b)
    return out


def detail(stats):
    """Positions and calibration bins summed over the selected gameweeks (for the dashboard)."""
    pos, xpb, pb = {}, {}, {}
    for s in stats:
        for t, q in s.get("pos", {}).items():
            a = pos.setdefault(t, [0, 0.0, 0.0, 0.0])
            for j in range(4):
                a[j] += q[j]
        for k, q in s.get("xpb", {}).items():
            a = xpb.setdefault(k, [0, 0.0, 0.0])
            for j in range(3):
                a[j] += q[j]
        for p, bins in s.get("pb", {}).items():
            for k, q in bins.items():
                a = pb.setdefault(p, {}).setdefault(k, [0, 0.0, 0])
                for j in range(3):
                    a[j] += q[j]
    r4 = lambda x: round(x, 4)
    return {"pos": {t: {"n": a[0], "mae": r4(a[1] / a[0]), "rmse": r4(math.sqrt(a[2] / a[0])), "bias": r4(a[3] / a[0])} for t, a in sorted(pos.items()) if a[0]},
            "xp_bins": {"edges": XP_BINS, "bins": {k: {"n": a[0], "pred": r4(a[1] / a[0]), "act": r4(a[2] / a[0])} for k, a in sorted(xpb.items(), key=lambda x: int(x[0])) if a[0]}},
            "prob_bins": {"edges": P_BINS, "probs": {p: {k: {"n": a[0], "pred": r4(a[1] / a[0]), "act": r4(a[2] / a[0])} for k, a in sorted(b.items(), key=lambda x: int(x[0])) if a[0]} for p, b in pb.items()}}}


def captain(xi_scores, o, cap, vc):
    """Armband points on the XI actually fielded: captain's points, or the vice's if the captain didn't play."""
    m, _, p = res(o, cap)
    if m == 0 and vc is not None:
        p = res(o, vc)[2]
    best = max(res(o, i)[2] for i in xi_scores)
    return p, best - p


def boot(per_gw, nested=False, seed=SEED):
    """Paired cluster bootstrap. per_gw: list of (statsA, statsB) per gameweek. Returns {metric: [lo, hi]} of A - B."""
    rnd = random.Random(seed)
    G = len(per_gw)
    draws = {}
    for _ in range(B):
        idx = [rnd.randrange(G) for _ in range(G)]
        A, Bb = [], []
        for i in idx:
            a, b = per_gw[i]
            if nested and a.get("by_team"):
                teams = sorted(set(a["by_team"]) & set(b["by_team"]), key=str)
                pick = [teams[rnd.randrange(len(teams))] for _ in teams]
                a = {**{k: sum(a["by_team"][t][k] for t in pick) for k in ("n", "abs", "sq", "err", "bri", "nb")}}
                b = {**{k: sum(b["by_team"][t][k] for t in pick) for k in ("n", "abs", "sq", "err", "bri", "nb")}}
            A.append(a); Bb.append(b)
        ma, mb = agg(A), agg(Bb)
        for k in ma:
            if k in mb:
                draws.setdefault(k, []).append(ma[k] - mb[k])
    lo, hi = (1 - LEVEL) / 2, 1 - (1 - LEVEL) / 2
    return {k: [sorted(v)[int(lo * len(v))], sorted(v)[min(len(v) - 1, int(hi * len(v)))]] for k, v in draws.items()}


def verdict(metric, diff, ci):
    """diff = model - comparator. Significant if the 90% interval excludes 0; practical if the gain beats the threshold."""
    good = -diff if metric in LOWER_BETTER else diff
    lo, hi = ci
    sig = lo > 0 or hi < 0
    thr = PRACTICAL.get(metric)
    if metric == "xp_bias":
        return "n/a (see |bias|)"
    if not sig:
        return "no detectable difference"
    better = good > 0
    if thr is None:
        return ("better" if better else "worse") + ": significant (no practical threshold set)"
    if abs(diff) >= thr:
        return ("better" if better else "worse") + ": significant and practical"
    return ("better" if better else "worse") + ": significant but below the practical threshold"


def main():
    snaps = snapshots()
    gws = sorted({k[1] for k in snaps})
    outs = {}
    for g in range(1, max(gws + [1]) + 1):
        o = outcome(g)
        if o:
            outs[g] = o
    models = sorted({k[2] for k in snaps})
    result = {"generated_at": now(), "level": LEVEL, "bootstrap": {"B": B, "seed": SEED, "unit": "gameweek (paired)",
              "sensitivity": "nested gameweek -> club"}, "practical_thresholds": {"values": PRACTICAL, "status": "Proposed; owner to set"},
              "pool": "model-free: every player with a fixture who started at least one of the 4 finished gameweeks before the deadline (same players for every model)",
              "sources": {}, "completeness": [], "pending": []}
    kinds = sorted({k[0] for k in snaps}, key=lambda k: (KIND_ORDER.index(k) if k in KIND_ORDER else 99, k))
    for kind in kinds:
        per_model = {m: {} for m in models + ["bench-naive-v1", "bench-fpl-ep"]}
        for g in gws:
            if (kind, g, models[0]) not in snaps:
                continue
            o = outs.get(g)
            S = {m: loadj(os.path.join(ROOT, snaps[(kind, g, m)]["path"])) for m in models if (kind, g, m) in snaps}
            for m, s in S.items():
                result["completeness"].append({"source": kind, "gw": g, "model": m, "captured_at": s["captured_at"], "deadline": s["deadline"],
                    "players": len(s["players"]), "errors": len(s.get("errors", [])), "odds": s["state"].get("odds"), "calib": s["state"].get("calib"),
                    "notes": s["state"].get("notes"), "plan_source": s["plan"]["src"],
                    "odds_fetched": (s.get("inputs", {}).get("freshness", {}).get("odds") or {}).get("fetched"),
                    "missing_paths": s.get("inputs", {}).get("freshness", {}).get("missing_paths"), "outcome_final": bool(o)})
            if not o:
                result["pending"].append({"source": kind, "gw": g, "why": "gameweek not final yet"})
                continue
            preds = {m: {int(i): v for i, v in s["players"].items()} for m, s in S.items()}
            nv = naive(g, outs)
            if nv is not None:
                preds["bench-naive-v1"] = nv
            any_s = next(iter(S.values()))
            if all(v.get("epn") is not None for v in list(any_s["players"].values())[:50]):
                preds["bench-fpl-ep"] = {int(i): {"xp": v["epn"], "ps": None} for i, v in any_s["players"].items()}
            team = {int(i): v["team"] for i, v in any_s["players"].items()}
            ptype = {int(i): v["t"] for i, v in any_s["players"].items()}
            pool = pool_for(g, outs, team)
            if pool is None:
                result["pending"].append({"source": kind, "gw": g, "why": "fewer than 4 finished gameweeks before it (no pool)"})
                continue
            fielded = o.get("fielded")
            xi = [x[0] for x in fielded if x[1] > 0] if fielded else None
            for m, p in preds.items():
                st = gw_stats(p, o, pool, team, ptype)
                if xi:
                    if m in S:
                        cf = S[m]["plan"].get("capFielded") or {}
                        cap, vc = cf.get("id"), cf.get("vc")
                    else:
                        order = sorted(xi, key=lambda i: (-(p.get(i, {}).get("xp") or 0), i))
                        cap, vc = order[0], order[1]
                    if cap is not None:
                        st["cap"], st["reg"] = captain(xi, o, cap, vc)
                        st["cap_id"] = cap
                per_model[m][g] = st
        if not any(per_model.values()):
            continue
        va = VALIDITY.get(kind, ("sensitivity", kind))
        src = {"gameweeks": sorted({g for v in per_model.values() for g in v}), "models": {}, "per_gw": {}, "compare": {}, "validity": va[0], "label": va[1]}
        splits = {"all": None, "tuning": range(5, 10), "validation": range(10, 14), "shadow": range(14, 39)}
        for m, d in per_model.items():
            if not d:
                continue
            src["models"][m] = {}
            for sp, rg in splits.items():
                sel = [d[g] for g in sorted(d) if rg is None or g in rg]
                if sel:
                    src["models"][m][sp] = {**{k: round(v, 4) for k, v in agg(sel).items()}, "gameweeks": len(sel), "player_weeks": sum(s["n"] for s in sel), **detail(sel)}
            src["per_gw"][m] = {g: {**{k: round(v, 4) for k, v in agg([s]).items()}, "n": s["n"], "cap_id": s.get("cap_id")} for g, s in sorted(d.items())}
        src["compare_by_split"] = {}
        for sp, rg in splits.items():
            out_sp = {}
            for a in models:
                for bm in ["bench-naive-v1", "bench-fpl-ep"] + [x for x in models if x != a]:
                    common = sorted(g for g in set(per_model[a]) & set(per_model.get(bm, {})) if rg is None or g in rg)
                    if len(common) < 2 or (bm in models and bm < a):
                        continue
                    pairs = [(per_model[a][g], per_model[bm][g]) for g in common]
                    ci, ci2 = boot(pairs), boot(pairs, nested=True)
                    ma, mb = agg([p[0] for p in pairs]), agg([p[1] for p in pairs])
                    out_sp[f"{a} vs {bm}"] = {"gameweeks": common, "metrics": {k: {"diff": round(ma[k] - mb[k], 4), "ci90": [round(x, 4) for x in ci[k]],
                        "ci90_nested": [round(x, 4) for x in ci2[k]] if k in ci2 else None, "verdict": verdict(k, ma[k] - mb[k], ci[k])} for k in ci if k in ma and k in mb}}
                    # forecasts a model makes only in some gameweeks (Exp-M's P(80+) and minutes off the bench need 6 finished
                    # gameweeks of history; before that it falls back to the baseline): compared on the gameweeks both have
                    for k, raw in (("p80_brier", "br_p80"), ("xmB_mae", "xmB")):
                        sub = [pr for pr in pairs if pr[0].get(raw) and pr[1].get(raw)]
                        if len(sub) < 2 or len(sub) == len(pairs):
                            continue
                        c1 = boot(sub)
                        xa, xb = agg([q[0] for q in sub]), agg([q[1] for q in sub])
                        if k in c1 and k in xa and k in xb:
                            out_sp[f"{a} vs {bm}"]["metrics"][k] = {"diff": round(xa[k] - xb[k], 4), "ci90": [round(x, 4) for x in c1[k]], "ci90_nested": None,
                                                                   "verdict": verdict(k, xa[k] - xb[k], c1[k]), "gameweeks": [g for g, pr in zip(common, pairs) if pr in sub]}
            if out_sp:
                src["compare_by_split"][sp] = out_sp
        src["compare"] = src["compare_by_split"].get("all", {})
        result["sources"][kind] = src
    os.makedirs(os.path.join(PERF, "results"), exist_ok=True)
    if SEASON:
        purpose = sys.argv[sys.argv.index("--purpose") + 1] if "--purpose" in sys.argv else "unspecified"
        result.update(season=SEASON, period=PERIOD, gw_range=GW_RANGE)
        os.makedirs(os.path.join(PERF, "results", "hist"), exist_ok=True)
        with open(os.path.join(PERF, "results", "hist", f"{SEASON}-{PERIOD}.json"), "w") as f:
            json.dump(result, f, indent=1, sort_keys=True)
        with open(os.path.join(PERF, "registry", "data_use.jsonl"), "a") as f:
            f.write(json.dumps({"at": now(), "period": f"{SEASON} {PERIOD} GW{GW_RANGE[0]}-{GW_RANGE[1]}", "role": PERIOD, "experiments": models,
                                "purpose": purpose, "looks": 1, "sealed": PERIOD == "sealed-test"}) + "\n")
        for kind, src in result["sources"].items():
            for k, v in src.get("compare", {}).items():
                print(kind, k, {m: (x["diff"], x["ci90"], x["verdict"]) for m, x in v["metrics"].items() if m in ("xp_mae", "xp_spearman", "start_brier", "top20_pts", "cap_pts")})
        print("pending:", len(result["pending"]))
        return
    with open(os.path.join(PERF, "results", "metrics.json"), "w") as f:
        json.dump(result, f, indent=1, sort_keys=True)
    review_backlog(result, outs)
    bt = result["sources"].get("backtest-clean") or result["sources"].get("backtest", {})
    for k, v in bt.get("compare", {}).items():
        print(k, {m: (x["diff"], x["ci90"], x["verdict"]) for m, x in v["metrics"].items() if m in ("xp_mae", "xp_spearman", "start_brier", "top20_pts", "cap_pts")})
    print("pending:", result["pending"])


# ---------- backlog review: evidence only; never implements anything ----------
def review_backlog(result, outs):
    p = os.path.join(PERF, "backlog.json")
    if not os.path.exists(p):
        return
    bl = json.load(open(p))
    srcs = result["sources"]
    latest = max(outs) if outs else None
    for it in bl["items"]:
        ev = it.get("evidence_metric")
        if not ev:
            continue
        sk = ev.get("source", "backtest")
        if sk == "backtest" and "backtest-clean" in srcs:
            sk = "backtest-clean"  # limited backtests are never evidence (owner, GW15)
        src = srcs.get(sk, {})
        cmp_ = src.get("compare", {}).get(ev["compare"], {}).get("metrics", {}).get(ev["metric"]) if ev.get("compare") else None
        val = src.get("models", {}).get(ev.get("model", "baseline-v1"), {}).get("all", {}).get(ev["metric"])
        prev = it.get("auto", {})
        it["auto"] = {"reviewed_after_gw": latest, "reviewed_at": result["generated_at"], "value": val, "source": sk,
                      "vs": ({"diff": cmp_["diff"], "ci90": cmp_["ci90"], "verdict": cmp_["verdict"]} if cmp_ else None),
                      "previous": {k: prev.get(k) for k in ("reviewed_after_gw", "value")} if prev else None}
        if prev.get("value") is not None and val is not None:
            worse = (val > prev["value"]) == (ev["metric"] in LOWER_BETTER)
            it["auto"]["trend"] = "evidence strengthening" if worse else "evidence weakening"
    score = lambda it: (it["impact"] * it["confidence"] * it["frequency"]) / max(1, it["complexity"])
    open_items = [it for it in bl["items"] if it["status"] in ("Open", "Ready to test")]
    open_items.sort(key=score, reverse=True)
    if open_items:
        top = open_items[0]
        bl["recommendation"] = {"after_gw": latest, "at": result["generated_at"], "next": top["id"], "title": top["title"],
            "score": round(score(top), 2), "why": "Highest impact x confidence x frequency / complexity among open items (" + ", ".join("%s %.2f" % (x["id"], score(x)) for x in open_items[:4]) + ").",
            "note": "A recommendation only: nothing is implemented without the owner's approval."}
    with open(p, "w") as f:
        json.dump(bl, f, indent=1)


if __name__ == "__main__":
    main()
