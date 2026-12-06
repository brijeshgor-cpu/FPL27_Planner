#!/usr/bin/env python3
"""BL-2 diagnosis (owner, GW15): why the model's expected minutes lose to the naive benchmark.

Breaks the expected-minutes error of every model and the benchmark down by position, club, predicted start chance, recent
playing time, regular vs rotation player, fixture congestion (days since the club's previous league match), club rotation
(how many starters the manager changed per match, measured before the deadline), and injury flag / midweek involvement where
the data exists (live captures only: never stored for past gameweeks). Same model-free pool and gameweeks as evaluate.py.

    python3 backtest/minutes_diag.py [--source backtest-clean]   -> perf/results/minutes_diag.json
"""
import json, os, sys, datetime as dt, gzip
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import evaluate as ev

SRC = sys.argv[sys.argv.index("--source") + 1] if "--source" in sys.argv else "backtest-clean"


def band(v, edges, labels):
    for e, l in zip(edges, labels):
        if v < e:
            return l
    return labels[-1]


def main():
    snaps = ev.snapshots()
    outs = {g: ev.outcome(g) for g in range(1, 15)}
    outs = {g: o for g, o in outs.items() if o}
    models = sorted({k[2] for k in snaps if k[0] == SRC})
    rows = []
    for g in sorted({k[1] for k in snaps if k[0] == SRC}):
        o = outs.get(g)
        if not o or (SRC, g, models[0]) not in snaps:
            continue
        S = {m: ev.loadj(os.path.join(ev.ROOT, snaps[(SRC, g, m)]["path"])) for m in models if (SRC, g, m) in snaps}
        any_s = next(iter(S.values()))
        team = {int(i): v["team"] for i, v in any_s["players"].items()}
        pool = ev.pool_for(g, outs, team)
        nv = ev.naive(g, outs)
        if pool is None or nv is None:
            continue
        b = json.load(gzip.open(os.path.join(ev.ROOT, any_s["inputs"]["bundle"])))
        fx = json.loads(b["responses"]["fixtures/"]["body"])
        kt = lambda f: dt.datetime.fromisoformat(f["kickoff_time"].replace("Z", "+00:00"))
        # rest: days between the club's previous league match and its match in g (congestion proxy; midweek cups not stored)
        rest, prevfx = {}, {}
        for t in range(1, 21):
            mine = sorted([f for f in fx if t in (f["team_h"], f["team_a"]) and f.get("kickoff_time")], key=kt)
            cur = [f for f in mine if f["event"] == g]
            before = [f for f in mine if f["event"] and f["event"] < g]
            if cur and before:
                rest[t] = (kt(cur[0]) - kt(before[-1])).days
        # club rotation before the deadline: average number of the club's starters changed between consecutive gameweeks (g-4..g-1)
        rot = {}
        for t in range(1, 21):
            xi = [{int(i) for i, r in outs[h]["els"].items() if r[1] and team.get(int(i)) == t} for h in range(g - 4, g) if h in outs]
            ch = [len(a - b) for a, b in zip(xi[1:], xi[:-1]) if a and b]
            rot[t] = sum(ch) / len(ch) if ch else None
        for i in pool:
            m, s, pts = ev.res(o, i)
            last4 = [ev.res(outs[h], i) for h in range(g - 4, g)]
            rmin = sum(x[0] for x in last4) / 4
            st4 = sum(1 for x in last4 if x[1])
            p = any_s["players"].get(str(i))
            if not p:
                continue
            r = {"gw": g, "id": i, "t": p["t"], "team": p["team"], "min": m, "start": s, "rmin": rmin, "st4": st4, "rest": rest.get(p["team"]), "rot": rot.get(p["team"]),
                 "st": p.get("st"), "bench": {"xm": nv[i]["xm"] if i in nv else 0, "ps": nv[i]["ps"] if i in nv else 0.1}}
            for k, sk in S.items():
                q = sk["players"].get(str(i), {})
                r[k] = {"xm": q.get("xm", 0), "ps": q.get("ps", 0), "pp": q.get("pp", 0), "xmS": q.get("xmS", 0), "p60": q.get("p60", 0)}
            rows.append(r)
    base = "baseline-v1"
    groups = {
        "position": lambda r: {1: "GK", 2: "DEF", 3: "MID", 4: "FWD"}[r["t"]],
        "club": lambda r: r["team"],
        "start chance (model)": lambda r: band(r[base]["ps"], [0.1, 0.4, 0.7, 0.9], ["<10%", "10-40%", "40-70%", "70-90%", "90%+"]),
        "recent minutes (last 4 avg)": lambda r: band(r["rmin"], [1, 30, 60, 80], ["0", "1-29", "30-59", "60-79", "80+"]),
        "role (starts in last 4)": lambda r: {4: "regular (4 of 4)", 3: "rotation (2-3)", 2: "rotation (2-3)", 1: "fringe (0-1)", 0: "fringe (0-1)"}[r["st4"]],
        "rest before the match (days)": lambda r: "unknown" if r["rest"] is None else band(r["rest"], [5, 7], ["4 or fewer", "5-6", "7+"]),
        "club rotation (starters changed per match)": lambda r: "unknown" if r["rot"] is None else band(r["rot"], [1, 2, 3], ["<1", "1-2", "2-3", "3+"]),
    }
    def stat(rs, key):
        if key == "bench":
            e = [r["bench"]["xm"] - r["min"] for r in rs]
        else:
            e = [r[key]["xm"] - r["min"] for r in rs]
        return {"mae": round(sum(abs(x) for x in e) / len(e), 2), "bias": round(sum(e) / len(e), 2)}
    out = {"source": SRC, "players": len(rows), "gameweeks": sorted({r["gw"] for r in rows}), "overall": {}, "groups": {}, "decomposition": {}}
    for k in models + ["bench"]:
        out["overall"][k] = stat(rows, k)
    for gname, f in groups.items():
        d = {}
        for r in rows:
            d.setdefault(str(f(r)), []).append(r)
        out["groups"][gname] = {lab: {"n": len(rs), **{k: stat(rs, k) for k in models + ["bench"]}} for lab, rs in sorted(d.items(), key=lambda x: str(x[0]))}
    # where the baseline's error comes from: start chance vs minutes once he plays
    st = [r for r in rows if r["start"]]
    ns = [r for r in rows if not r["start"]]
    sub = [r for r in ns if r["min"] > 0]
    dnp = [r for r in ns if r["min"] == 0]
    for k in models:
        out["decomposition"][k] = {
            "starters": {"n": len(st), "mean_pred_start": round(sum(r[k]["ps"] for r in st) / len(st), 3), "mean_xm": round(sum(r[k]["xm"] for r in st) / len(st), 1),
                         "mean_xm_if_start": round(sum(r[k]["xmS"] for r in st) / len(st), 1), "mean_actual": round(sum(r["min"] for r in st) / len(st), 1)},
            "came_off_bench": {"n": len(sub), "mean_pred_start": round(sum(r[k]["ps"] for r in sub) / len(sub), 3), "mean_xm": round(sum(r[k]["xm"] for r in sub) / len(sub), 1), "mean_actual": round(sum(r["min"] for r in sub) / len(sub), 1)},
            "did_not_play": {"n": len(dnp), "mean_pred_start": round(sum(r[k]["ps"] for r in dnp) / len(dnp), 3), "mean_xm": round(sum(r[k]["xm"] for r in dnp) / len(dnp), 1)},
            "bench_benchmark": {"starters_xm": round(sum(r["bench"]["xm"] for r in st) / len(st), 1), "sub_xm": round(sum(r["bench"]["xm"] for r in sub) / len(sub), 1), "dnp_xm": round(sum(r["bench"]["xm"] for r in dnp) / len(dnp), 1)},
        }
    # error contributions (sum of absolute error by outcome type)
    tot = lambda rs, k: sum(abs((r[k]["xm"] if k != "bench" else r["bench"]["xm"]) - r["min"]) for r in rs)
    out["error_share"] = {k: {"starters": round(tot(st, k) / len(rows), 2), "subs": round(tot(sub, k) / len(rows), 2), "dnp": round(tot(dnp, k) / len(rows), 2)} for k in models + ["bench"]}
    out["not_available"] = {"injury flags": "Not stored for past gameweeks (FPL overwrites them); the live shadow has them from GW15.",
                            "midweek involvement": "European and cup minutes were only read live (ESPN, cached 30 minutes); stored in live bundles from GW15.",
                            "rest days": "League fixtures only; midweek cup and European matches aren't in the historical data."}
    json.dump(out, open(os.path.join(ev.ROOT, "perf", "results", "minutes_diag.json"), "w"), indent=1)
    print(json.dumps({k: out[k] for k in ("players", "overall", "decomposition", "error_share")}, indent=1))
    for gname, d in out["groups"].items():
        print("\n" + gname)
        for lab, v in d.items():
            em = v.get("exp-m-v0.1")
            print(f"  {lab:22} n={v['n']:5}  base {v[base]['mae']:5} ({v[base]['bias']:+6})" + (f"  exp-m {em['mae']:5} ({em['bias']:+6})" if em else "") + f"  bench {v['bench']['mae']:5} ({v['bench']['bias']:+6})")


if __name__ == "__main__":
    main()
