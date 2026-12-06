#!/usr/bin/env python3
"""Does a small gain in xP error change decisions? -> perf/results/threshold_study.json

Model-neutral test (no model is favoured and no threshold is tuned on results): take the baseline's clean-backtest
projections, add Gaussian noise of known size, and measure how much the error (MAE, on the model-free evaluation pool)
rises and how many points the decisions built on the noisy projections lose:
  * captain on the XI you fielded (armband points, vice if the captain didn't play),
  * line-up from your real pre-deadline squad (best legal XI and captain by the projections, FPL's automatic subs),
  * top-20 (mean actual points of the 20 highest projected players in the pool).
The slope of points against MAE gives the decision value of 0.05 xP MAE. Noise is random, so a model's real error
improvement may be worth more or less than this (structured errors move rankings differently); stated in the doc.

    python3 backtest/threshold_study.py
"""
import json, os, random, sys

sys.argv.append("--no-fetch")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import evaluate as E  # noqa: E402
import decisions as D  # noqa: E402

KIND, MODEL = "backtest-clean", "baseline-v1"
SIGMAS = [0.0, 0.25, 0.5, 0.75, 1.0, 1.5, 2.0]
DRAWS, SEED = 200, 20261205


def main():
    snaps = E.snapshots()
    outs = {g: o for g in range(1, 39) if (o := E.outcome(g))}
    aud = D.audit_state()
    gws = sorted(g for (k, g, m) in snaps if k == KIND and m == MODEL and g in outs and aud.get(g, {}).get("reliable"))
    data = []
    for g in gws:
        s = E.loadj(os.path.join(E.ROOT, snaps[(KIND, g, MODEL)]["path"]))
        P = {int(i): v for i, v in s["players"].items()}
        team = {i: v["team"] for i, v in P.items()}
        t = {i: v["t"] for i, v in P.items()}
        pool = sorted(E.pool_for(g, outs, team) or [])
        o = outs[g]
        fp = o.get("fielded")
        data.append({"g": g, "P": P, "t": t, "pool": [i for i in pool if i in P], "o": o, "squad": s["plan"]["squad"],
                     "xi_f": [x[0] for x in fp if x[1] > 0] if fp else None})
    rng = random.Random(SEED)
    rows = []
    for sg in SIGMAS:
        acc = {"mae": 0.0, "cap": 0.0, "line": 0.0, "top20": 0.0}
        nd = DRAWS if sg > 0 else 1
        for _ in range(nd):
            for d in data:
                noisy = {i: v["xp"] + (rng.gauss(0, sg) if sg else 0) for i, v in d["P"].items()}
                val = lambda i: noisy.get(i, 0)
                o = d["o"]
                acc["mae"] += sum(abs(noisy[i] - D.pts(o, i)) for i in d["pool"]) / len(d["pool"])
                if d["xi_f"]:
                    c, v = sorted(d["xi_f"], key=lambda i: (-val(i), i))[:2]
                    acc["cap"] += D.pts(o, c) if D.mins(o, c) > 0 else (D.pts(o, v) if D.mins(o, v) > 0 else 0)
                acc["line"] += D.line_rule(d["squad"], val, o, d["t"])
                top = sorted(d["pool"], key=lambda i: (-val(i), i))[:20]
                acc["top20"] += sum(D.pts(o, i) for i in top) / 20
        n = nd * len(data)
        rows.append({"sigma": sg, **{k: round(v / n, 4) for k, v in acc.items()}})
    # least-squares slope of each decision measure on MAE (points per 1.0 MAE), then per 0.05
    xs = [r["mae"] for r in rows]
    mx = sum(xs) / len(xs)
    slope = {}
    for k in ("cap", "line", "top20"):
        ys = [r[k] for r in rows]
        my = sum(ys) / len(ys)
        b = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / sum((x - mx) ** 2 for x in xs)
        slope[k] = {"per_1_mae": round(b, 3), "per_0_05_mae": round(b * 0.05, 4)}
    # local slope near the model's own error (no noise -> sigma 0.5): small MAE changes move rankings a lot
    r0, r1 = rows[0], next(r for r in rows if r["sigma"] == 0.5)
    local = {k: round((r1[k] - r0[k]) / (r1["mae"] - r0["mae"]) * 0.05, 3) for k in ("cap", "line", "top20")}
    # season scale: 38 gameweeks
    out = {"generated_at": E.now(), "source": KIND, "model": MODEL, "gameweeks": gws, "draws": DRAWS, "seed": SEED, "curve": rows, "slope": slope, "local_per_0_05": local,
           "season_per_0_05": {k: round(v["per_0_05_mae"] * 38, 2) for k, v in slope.items()},
           "note": "Random noise added to the baseline's projections; points lost per unit of extra MAE. A Simulated sensitivity, not a model comparison."}
    json.dump(out, open(os.path.join(E.PERF, "results", "threshold_study.json"), "w"), indent=1)
    for r in rows:
        print(r)
    print("local per 0.05", local, "slope", slope, "season", out["season_per_0_05"])


if __name__ == "__main__":
    main()
