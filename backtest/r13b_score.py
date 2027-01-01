"""R-13 (b) shadow scorer: one fixture signal vs the live stacked context factor (perf/registry/experiments.json,
r13-ctx-calibration, method frozen 2026-12-23 with its amendment). Offline: no change to the site.

  python3 backtest/r13b_score.py --score 17            # walk-forward: learn on GW12-16, score GW17
  python3 backtest/r13b_score.py --score 16 --dry-run  # plumbing test on a training week (never evidence)

Inputs (fetched once, then read from perf/results/r13b/inputs/): the Worker's /api/recs (advice saved before each
deadline; writes are refused after it), /api/gw/{g} (each player's match: mins, pts, xG, xA, xGC, saves, bonus, defcon,
starts), FPL fixtures/ (events for the 'event' class) and bootstrap-static (club, position, status).
Arm A = recorded xp (live, with the stacked ctxFactor in force at the deadline). Arm B = A / stacked factor recomputed
from the row's saved context with that calib. Arm C = B x the candidate factor learned walk-forward.
Implementation notes, fixed before GW17 is scored:
- 'event' rows follow learnGw: a red card, own goal or missed penalty in the gameweek, or started, under 45 minutes and
  status i/d/s in bootstrap-static at run time (the site's learning reads the same live status). The status map used is
  saved with the inputs, so a re-run reproduces it.
- Inputs are fetched fresh on the first scored run of a week and kept in perf/results/r13b/inputs/gw{g}/ (dry runs
  in gw{g}-dry/); statuses for training and scored rows are saved with the output (Codex, 29 Dec).
- The calib in force: GW17 = perf/registry/r13b_calib_live_2026-12-23.json (sha256 in the review log); later weeks =
  the snapshot named by --calib, taken before that deadline.
- FC27 captain and XI: best legal XI (1 GK, 3+ DEF, 2+ MID, 1+ FWD) from the recorded 15 by each arm's xp, captain the
  highest xp, vice the next; armband passes to the vice if the captain played 0 minutes; points as scored, no auto-subs.
"""
import argparse, gzip, hashlib, json, math, pathlib, random, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "perf/results/r13b"
WORKER = "https://fc27-planner.fc27-fpl.workers.dev/"
FPL = "https://fantasy.premierleague.com/api/"
SCORE = {1: dict(g=10, cs=4), 2: dict(g=6, cs=4), 3: dict(g=5, cs=1), 4: dict(g=4, cs=0)}


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read())


INPUTS = OUT / "inputs"


def cached(name, url, refresh=False):
    p = INPUTS / (name + ".json.gz")
    if p.exists() and not refresh:
        return json.loads(gzip.decompress(p.read_bytes()))
    data = get(url)
    p.parent.mkdir(parents=True, exist_ok=True)
    raw = json.dumps(data, sort_keys=True)
    p.write_bytes(gzip.compress(raw.encode(), mtime=0))
    return json.loads(raw)  # same key order as a re-run from the cache, so the bootstrap draws match


def deserved(t, a):  # deservedPts() in 10-rivals-strategy-learning.js
    mins, _, xg, xa, xgc, saves, bonus, defcon = a[:8]
    S = SCORE[t]
    p = 2 if mins >= 60 else 1 if mins > 0 else 0
    p += xg * S["g"] + xa * 3
    if mins >= 60 and S["cs"]:
        p += S["cs"] * math.exp(-xgc)
    if t <= 2:
        p -= 0.5 * xgc
    if t >= 2 and defcon >= (10 if t == 2 else 12):
        p += 2
    if t == 1:
        p += saves / 3
    return p + 0.5 * bonus


def ctx_keys(c):  # ctxKeys()
    k = []
    fd = c.get("fd")
    if fd is not None:
        k.append("fdr:easy" if fd <= 2 else "fdr:mid" if fd == 3 else "fdr:hard")
    if c.get("h") is not None:
        k.append("venue:home" if c["h"] else "venue:away")
    tf = c.get("tf")
    if tf is not None:
        k.append("odds:low" if tf < 1.2 else "odds:mid" if tf <= 1.8 else "odds:high")
    if c.get("fo") is not None and c.get("pp") is not None:
        k.append("form:hot" if c["fo"] - c["pp"] >= 2 else "form:cold" if c["pp"] - c["fo"] >= 2 else "form:normal")
    if c.get("pen"):
        k.append("role:pens")
    if c.get("t") is not None and fd is not None:
        k.append(("def" if c["t"] <= 2 else "att") + ("-hard" if fd >= 4 else "-easy" if fd <= 2 else "-mid"))
    oga = c.get("oga")
    if oga is not None and (oga >= 2 or oga <= 0.75):
        k.append("opp:leaky" if oga >= 2 else "opp:tight")
    return k


def stacked(c, calib):  # ctxFactor() at n = 1
    k = 1.0
    for key in ctx_keys(c):
        v = (calib.get("ctx") or {}).get(key)
        if v and v[0] >= 25:
            k *= v[1]
    return max(0.85, min(1.15, k))


def bucket(c):
    if c.get("t") is None or c.get("fd") is None:
        return None
    return ("def" if c["t"] <= 2 else "att") + ("-hard" if c["fd"] >= 4 else "-easy" if c["fd"] <= 2 else "-mid")


def week_rows(g, recs, boot, fx, refresh):
    rec = recs.get(str(g))
    if not rec or rec.get("v", 0) < 2:
        return None
    gd = cached(f"gw{g}", WORKER + f"api/gw/{g}", refresh)
    if not gd.get("final"):
        raise SystemExit(f"GW{g} is not final yet")
    team = {str(e["id"]): e["team"] for e in boot["elements"]}
    status = {str(e["id"]): e["status"] for e in boot["elements"]}
    fxs = [f for f in fx if f["event"] == g]
    played = {f["team_h"] for f in fxs if f["team_h_score"] is not None} | {f["team_a"] for f in fxs if f["team_h_score"] is not None}
    ev = set()
    for f in fxs:
        for s in f.get("stats") or []:
            if s["identifier"] in ("red_cards", "own_goals", "penalties_missed"):
                ev |= {str(x["element"]) for x in s["h"] + s["a"]}
    rows = []
    for pid, pr in (rec.get("preds") or {}).items():
        if not isinstance(pr, dict) or team.get(pid) not in played:
            continue
        a = gd["els"].get(pid) or [0] * 9
        t = pr.get("t")
        started, mins = a[8] > 0, a[0]
        event = pid in ev or (started and mins < 45 and status.get(pid) in ("i", "d", "s"))
        rows.append(dict(id=int(pid), g=g, t=t, pr=pr, pts=a[1], des=deserved(t, a), mins=mins, event=event))
    return rows


def learn(train):
    """Candidate factors from training rows (frozen method)."""
    use = [r for r in train if not r["event"]]
    f = {}
    for t in (1, 2, 3, 4):
        xs = [r for r in use if r["t"] == t]
        if len(xs) >= 30:
            f[t] = max(0.85, min(1.15, sum(r["des"] for r in xs) / max(1, sum(r["pr"]["xp"] for r in xs))))
    acc = {}
    for r in use:
        b = bucket(r["pr"])
        if b:
            c = acc.setdefault(b, [0, 0.0, 0.0])
            c[0] += 1
            c[1] += r["pr"]["xp"] * f.get(r["t"], 1)
            c[2] += r["des"]
    raw = {}
    for b, (n, p, d) in acc.items():
        ratio = (d + 2) / (p + 2)
        raw[b] = 1 + (ratio - 1) * n / (n + 50) if n >= 25 else 1.0
    w = [raw.get(bucket(r["pr"]), 1.0) for r in train]
    mean = sum(w) / len(w)
    fin = {b: max(0.92, min(1.08, v / mean)) for b, v in raw.items()}
    return dict(f_pos=f, buckets={b: dict(n=acc[b][0], raw=round(raw[b], 4), final=round(fin[b], 4)) for b in acc}, centre=round(mean, 4))


def fc27(rec, arm, pts, mins, types):
    sq = rec["squad"]
    best = None
    gks = [i for i in sq if types[i] == 1]
    out = [i for i in sq if types[i] != 1]
    import itertools
    for gk in gks:
        for combo in itertools.combinations(out, 10):
            c = [types[i] for i in combo]
            if c.count(2) < 3 or c.count(3) < 2 or c.count(4) < 1:
                continue
            v = arm[gk] + sum(arm[i] for i in combo)
            if best is None or v > best[0]:
                best = (v, [gk, *combo])
    xi = best[1]
    cap, vice = sorted(xi, key=lambda i: (-arm[i], i))[:2]
    armband = cap if mins.get(cap, 0) > 0 else vice
    return sum(pts.get(i, 0) for i in xi) + pts.get(armband, 0), cap, armband


def metrics(rows, key):
    e = [r[key] - r["pts"] for r in rows]
    n = len(e)
    return dict(n=n, mae=sum(map(abs, e)) / n, rmse=math.sqrt(sum(x * x for x in e) / n), bias=sum(e) / n)


def boot_ci(rows, a, b, draws=10000, seed=17):
    """Players resampled within each gameweek; MAE(b) - MAE(a)."""
    rng = random.Random(seed)
    by = {}
    for r in rows:
        by.setdefault(r["g"], []).append(abs(r[b] - r["pts"]) - abs(r[a] - r["pts"]))
    ds = []
    for _ in range(draws):
        tot = cnt = 0
        for xs in by.values():
            for _ in xs:
                tot += xs[rng.randrange(len(xs))]
                cnt += 1
        ds.append(tot / cnt)
    ds.sort()
    return [ds[int(0.05 * draws)], ds[int(0.95 * draws) - 1]]


def pool(gws):
    """Pooled report over scored weeks (amendment 23 Dec): player-level interval (conditional on the weeks), gameweek-block
    bootstrap (sensitivity), per-week sign check and FC27 differences."""
    weeks = [json.loads((OUT / f"gw{g}.json").read_text()) for g in gws]
    rows = [dict(g=w["gw"], pts=r[2], des=r[3], A=r[4], B=r[5], C=r[6]) for w in weeks for r in w["rows_scored"]]
    m = {k: {q: round(v, 4) for q, v in metrics(rows, k).items()} for k in "ABC"}
    rng = random.Random(17)
    blocks = []
    for _ in range(10000):
        pick = [rng.choice(gws) for _ in gws]
        sel = [r for g in pick for r in rows if r["g"] == g]
        blocks.append(sum(abs(r["C"] - r["pts"]) - abs(r["A"] - r["pts"]) for r in sel) / len(sel))
    blocks.sort()
    per = [dict(gw=w["gw"], rows=w["rows"], c_minus_a_mae=round(w["metrics"]["C"]["mae"] - w["metrics"]["A"]["mae"], 4),
                c_minus_b_mae=round(w["metrics"]["C"]["mae"] - w["metrics"]["B"]["mae"], 4),
                c_minus_a_rmse=round(w["metrics"]["C"]["rmse"] - w["metrics"]["A"]["rmse"], 4),
                abs_bias=[abs(w["metrics"][k]["bias"]) for k in "AC"],
                fc27_points_c_minus_a=w["fc27"]["C"]["points"] - w["fc27"]["A"]["points"],
                captain_same=w["fc27"]["C"]["captain_effective"] == w["fc27"]["A"]["captain_effective"]) for w in weeks]
    ci = [round(x, 4) for x in boot_ci(rows, "A", "C")]
    res = dict(experiment="r13-ctx-calibration", gws=gws, rows=len(rows), metrics=m,
               c_minus_a=dict(mae=round(m["C"]["mae"] - m["A"]["mae"], 4), ci90_players_conditional_on_weeks=ci,
                              ci90_gameweek_blocks=[round(blocks[500], 4), round(blocks[9499], 4)],
                              rmse=round(m["C"]["rmse"] - m["A"]["rmse"], 4), abs_bias=round(abs(m["C"]["bias"]) - abs(m["A"]["bias"]), 4)),
               c_minus_b_mae=round(m["C"]["mae"] - m["B"]["mae"], 4), per_week=per,
               sign_consistent=all(p["c_minus_a_mae"] < 0 for p in per),
               fc27_points_per_gw=round(sum(p["fc27_points_c_minus_a"] for p in per) / len(per), 3))
    res["verdict"] = ("pass" if ci[1] < 0 and res["c_minus_a"]["rmse"] <= 0 and res["c_minus_a"]["abs_bias"] <= 0.02
                      and res["fc27_points_per_gw"] >= -0.1 and res["sign_consistent"] and res["c_minus_a"]["ci90_gameweek_blocks"][1] <= 0
                      else "insufficient" if ci[0] < 0 <= ci[1] or not res["sign_consistent"] else "fail")
    (OUT / f"pooled-gw{gws[0]}-{gws[-1]}.json").write_text(json.dumps(res, indent=1) + "\n")
    print(json.dumps({k: res[k] for k in ("rows", "metrics", "c_minus_a", "c_minus_b_mae", "sign_consistent", "fc27_points_per_gw", "verdict")}, indent=1))
    for p in per:
        print(p)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--score", type=int)
    ap.add_argument("--pool", type=int, nargs="+")
    ap.add_argument("--first", type=int, default=12)
    ap.add_argument("--calib", default="perf/registry/r13b_calib_live_2026-12-23.json")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--refresh", action="store_true")
    a = ap.parse_args()
    if a.pool:
        return pool(a.pool)
    g = a.score
    global INPUTS
    INPUTS = OUT / "inputs" / (f"gw{g}-dry" if a.dry_run else f"gw{g}")  # each scored week keeps its own inputs
    if not a.dry_run and not (INPUTS / "recs.json.gz").exists():
        a.refresh = True  # the first scored run fetches fresh inputs
    if not a.dry_run and g < 17:
        raise SystemExit("GW12-16 are training data only (registration); use --dry-run")
    recs = cached("recs", WORKER + "api/recs", a.refresh)
    boot = cached("bootstrap", FPL + "bootstrap-static/", a.refresh)
    fx = cached("fixtures", FPL + "fixtures/", a.refresh)
    cal_path = ROOT / a.calib
    calib = json.loads(cal_path.read_text())
    train = [r for h in range(a.first, g) for r in (week_rows(h, recs, boot, fx, a.refresh) or [])]
    test = week_rows(g, recs, boot, fx, a.refresh)
    cand = learn(train)
    st = {str(e["id"]): e["status"] for e in boot["elements"]}
    fb = {b: v["final"] for b, v in cand["buckets"].items()}
    for r in test:
        r["A"] = r["pr"]["xp"]
        r["B"] = r["A"] / stacked(r["pr"], calib)
        r["C"] = r["B"] * fb.get(bucket(r["pr"]), 1.0)
    types = {r["id"]: r["t"] for r in test}
    rec = recs[str(g)]
    pts = {r["id"]: r["pts"] for r in test}
    mins = {r["id"]: r["mins"] for r in test}
    fcv = {k: fc27(rec, {r["id"]: r[k] for r in test}, pts, mins, types) for k in "ABC"}
    res = dict(
        experiment="r13-ctx-calibration", gw=g, dry_run=a.dry_run, label="Dry run on a training week: not evidence" if a.dry_run else "Live shadow, walk-forward",
        train_gws=list(range(a.first, g)), train_rows=len(train), rows=len(test),
        calib=dict(path=a.calib, sha256=hashlib.sha256(cal_path.read_bytes()).hexdigest(), at=calib.get("at")),
        record_at=rec.get("at"), candidate=cand,
        metrics={k: {m: round(v, 4) for m, v in metrics(test, k).items()} for k in "ABC"},
        metrics_deserved={k: round(sum(abs(r[k] - r["des"]) for r in test) / len(test), 4) for k in "ABC"},
        c_minus_a=dict(mae_ci90_conditional_on_weeks=[round(x, 4) for x in boot_ci(test, "A", "C")]),
        c_minus_b=dict(mae_ci90_conditional_on_weeks=[round(x, 4) for x in boot_ci(test, "B", "C")]),
        fc27={k: dict(points=v[0], captain_selected=v[1], captain_effective=v[2]) for k, v in fcv.items()},
        status_used={str(r["id"]): st.get(str(r["id"])) for r in train + test},
        rows_scored=[[r["id"], r["t"], r["pts"], round(r["des"], 4), round(r["A"], 4), round(r["B"], 4), round(r["C"], 4)] for r in test],
    )
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"gw{g}{'-dry' if a.dry_run else ''}.json").write_text(json.dumps(res, indent=1, ensure_ascii=False) + "\n")
    m = res["metrics"]
    print(res["label"], f"GW{g}: {len(test)} rows, trained on {len(train)}")
    for k in "ABC":
        print(k, m[k])
    print("C-A MAE", round(m["C"]["mae"] - m["A"]["mae"], 4), res["c_minus_a"], "C-B MAE", round(m["C"]["mae"] - m["B"]["mae"], 4))
    print("FC27", res["fc27"])


if __name__ == "__main__":
    main()
