#!/usr/bin/env python3
"""Phase 3: decision review and transfer replay -> perf/results/decisions.json (the Model tab's Decisions sub-tab).

Two kinds of result, never mixed:
  * Isolated decision comparisons (per gameweek, every model on the SAME real pre-deadline squad, bank and free transfers):
    captain, starting XI and bench (with FPL's automatic subs), transfers against rolling (net of hits), regret against the
    best choice in hindsight, risk (spread, worst week, paired 90% intervals) and the mini-league effect of the armband.
  * Full-season strategy simulation (Simulated): one common decision policy driven by each model's own projections, from
    the real squad before GW5, carrying the simulated squad, bank and free transfers forward week by week.

Only reliable replay periods are used: the clean backtest (genuine prices at each deadline, see docs/historical-integrity.md)
and live shadow gameweeks, for gameweeks whose replay state passed backtest/transfer_audit.py. Original "backtest"
snapshots (historical data limitations) are never used here.

    python3 backtest/decisions.py
"""
import gzip, json, math, os, random, sys

sys.argv.append("--no-fetch")  # evaluate's results loader: frozen outcomes only here
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import evaluate as E  # noqa: E402

ROOT, PERF = E.ROOT, E.PERF
ME = E.ME
SOURCES = ["backtest-clean", "live"]  # reliable sources only
BENCH = "bench-naive-v1"
SEED, B = 20261205, 5000
# Assumptions of the replay (stated on the tab): shared by every model so only the projections differ
POLICY = {"buy_start": 0.7, "move_gain5": 1.5, "max_moves": 2, "bench_gain1": 0.4, "window": 5}


def pts(o, i):
    return E.res(o, i)[2]


def mins(o, i):
    return E.res(o, i)[0]


FORMS = [(d, m, 10 - d - m) for d in range(3, 6) for m in range(2, 6) if 1 <= 10 - d - m <= 3]


def best_xi(squad, val, t):
    """Best legal XI (1 GK, 3-5 DEF, 2-5 MID, 1-3 FWD) by val; ties broken by id so it's deterministic."""
    by = {p: sorted([i for i in squad if t[i] == p], key=lambda i: (-val(i), i)) for p in (1, 2, 3, 4)}
    if not by[1]:
        return None
    best, bs = None, -1e9
    for d, m, f in FORMS:
        if len(by[2]) < d or len(by[3]) < m or len(by[4]) < f:
            continue
        xi = [by[1][0]] + by[2][:d] + by[3][:m] + by[4][:f]
        s = sum(val(i) for i in xi)
        if s > bs + 1e-9:
            best, bs = xi, s
    return best


def legal(xi, t):
    c = {p: sum(1 for i in xi if t[i] == p) for p in (1, 2, 3, 4)}
    return c[1] == 1 and c[2] >= 3 and c[3] >= 2 and c[4] >= 1


def auto_subs(xi, bench, o, t):
    """FPL's automatic substitutions: a starter with 0 minutes is replaced by the first bench player in order who played and
    keeps the formation legal (keeper for keeper)."""
    xi, used = list(xi), set()
    for k, i in enumerate(list(xi)):
        if mins(o, i) > 0:
            continue
        for b in bench:
            if b in used or mins(o, b) == 0:
                continue
            if (t[i] == 1) != (t[b] == 1):
                continue
            trial = xi[:k] + [b] + xi[k + 1:]
            if legal(trial, t):
                xi, used = trial, used | {b}
                break
    return xi


def lineup_pts(squad, xi, cap, vc, val, o, t, bench=None):
    """Points of a line-up decision: XI after automatic subs + the armband (captain, or vice if the captain didn't play)."""
    bench = bench if bench is not None else sorted([i for i in squad if i not in xi], key=lambda i: (t[i] != 1, -val(i), i))
    # FPL's bench: the keeper is always slot 1 and only replaces the keeper; outfield subs in the model's order
    fin = auto_subs(xi, bench, o, t)
    xi_p = sum(pts(o, i) for i in fin)
    arm = pts(o, cap) if mins(o, cap) > 0 else (pts(o, vc) if vc is not None and mins(o, vc) > 0 else 0)
    return xi_p, arm


def hindsight_lineup(squad, o, t):
    xi = best_xi(squad, lambda i: pts(o, i), t)
    return sum(pts(o, i) for i in xi), max(pts(o, i) for i in xi)


def boot_diff(a, b, seed=SEED):
    """Paired gameweek bootstrap of mean(a) - mean(b): 90% interval."""
    n = len(a)
    if n < 2:
        return None
    rng = random.Random(seed)
    d = [x - y for x, y in zip(a, b)]
    ms = sorted(sum(d[rng.randrange(n)] for _ in range(n)) / n for _ in range(B))
    return [round(ms[int(0.05 * B)], 3), round(ms[int(0.95 * B) - 1], 3)]


def sd(xs):
    if len(xs) < 2:
        return None
    m = sum(xs) / len(xs)
    return math.sqrt(sum((x - m) ** 2 for x in xs) / (len(xs) - 1))


def league_armband(g):
    """Mean armband points of the other league managers in g (captain's points x (multiplier - 1)), from the league picks."""
    lp = None
    p = os.path.join(E.CACHE, f"lp{g}.json")
    if os.path.exists(p):
        lp = json.load(open(p))
    else:
        try:
            lp = E.get(f"league-picks/{E.LEAGUE}/{g}")
        except Exception:
            return None, None
    o = E.outcome(g)
    if not lp or not o:
        return None, None
    vals, caps = [], {}
    for m in lp.get("managers", []):
        if m["entry"] == ME:
            continue
        c = next((x for x in m["picks"] if x[1] >= 2), None)
        if c:
            vals.append(pts(o, c[0]) * (c[1] - 1))
            caps[c[0]] = caps.get(c[0], 0) + 1
    n = len(vals)
    return (sum(vals) / n if n else None), {k: round(v / n, 3) for k, v in caps.items()} if n else None


def audit_state():
    a = json.load(open(os.path.join(PERF, "results", "transfer-audit.json")))
    return {g["gw"]: g for g in a["gameweeks"]}


def window(g, outs):
    w = []
    for h in range(g, g + POLICY["window"]):
        if h in outs:
            w.append(h)
        else:
            break
    return w


def realised_raw(moves, ws, outs):
    """Points in minus points out (ignores whether either would have started): shown only as a cross-check."""
    return sum(pts(outs[h], m[1]) - pts(outs[h], m[0]) for h in ws for m in moves) - sum(m[2] for m in moves)


def apply_moves(squad, moves):
    sq = list(squad)
    for a, b, *_ in moves:
        sq[sq.index(a)] = b
    return sq


def line_rule(squad, val, o, t):
    """The line-up a model would pick from a squad with its projections val, scored after automatic subs and the armband."""
    xi = best_xi(squad, val, t)
    cap, vc = sorted(xi, key=lambda i: (-val(i), i))[:2]
    a, b = lineup_pts(squad, xi, cap, vc, val, o, t)
    return a + b


def realised(squad, moves, ws, outs, vals, t):
    """Starting-XI-aware value of the moves over the window: each week, the line-up the same model would pick (its own
    projections for that week) from the squad with the moves minus without them, after automatic subs and the armband,
    less hits. Players bought are held for the whole window (no later moves), the same for every model."""
    post = apply_moves(squad, moves)
    return sum(line_rule(post, vals(h), outs[h], t) - line_rule(squad, vals(h), outs[h], t) for h in ws) - sum(m[2] for m in moves)


def greedy_moves(squad, bank, ft, sale, cost, team, t, x5, ps, pool, max_moves, gain_min):
    """Common transfer rule: up to min(ft, max_moves) free moves, each the best same-position swap by projected 5-GW gain,
    affordable (bank + sale price), at most 3 per club, buys projected to start >= POLICY buy_start, made only if the gain
    beats gain_min (the value of keeping a free transfer: an Assumption shared by every model)."""
    squad, bank, moves = list(squad), bank, []
    for _ in range(min(ft, max_moves)):
        clubs = {}
        for i in squad:
            clubs[team.get(i)] = clubs.get(team.get(i), 0) + 1
        best = None
        for o_ in squad:
            budget = bank + sale(o_)
            for i in pool:
                if i in squad or t.get(i) != t[o_] or cost.get(i) is None or cost[i] > budget or ps(i) < POLICY["buy_start"]:
                    continue
                if clubs.get(team.get(i), 0) - (team.get(i) == team.get(o_)) >= 3:
                    continue
                gn = x5(i) - x5(o_)
                if best is None or gn > best[0] + 1e-9 or (abs(gn - best[0]) < 1e-9 and (o_, i) < (best[1], best[2])):
                    best = (gn, o_, i)
        if not best or best[0] < gain_min:
            break
        gn, o_, i = best
        bank += sale(o_) - cost[i]
        squad[squad.index(o_)] = i
        moves.append((o_, i, 0, round(gn, 3)))
    return squad, bank, moves


def isolated(kind, snaps, outs, aud):
    models = sorted({k[2] for k in snaps if k[0] == kind})
    gws = sorted({k[1] for k in snaps if k[0] == kind and k[1] in outs and aud.get(k[1], {}).get("reliable")})
    rows = {m: {} for m in models + [BENCH, "you"]}
    excluded = []
    vcache = {}

    def vals_for(m):
        """Model m's 1-GW projections for week h (its own pre-deadline snapshot for h; the benchmark's last-4 average)."""
        def v(h):
            if (m, h) not in vcache:
                if m == BENCH:
                    nv = E.naive(h, outs) or {}
                    vcache[(m, h)] = {i: x["xp"] for i, x in nv.items()}
                elif (kind, h, m) in snaps:
                    vcache[(m, h)] = {int(i): x["xp"] for i, x in E.loadj(os.path.join(ROOT, snaps[(kind, h, m)]["path"]))["players"].items()}
                else:
                    vcache[(m, h)] = {}
            d = vcache[(m, h)]
            return lambda i: d.get(i, 0)
        return v

    for g in gws:
        o = outs[g]
        S = {m: E.loadj(os.path.join(ROOT, snaps[(kind, g, m)]["path"])) for m in models if (kind, g, m) in snaps}
        base = S.get("baseline-v1") or next(iter(S.values()))
        squad = base["plan"]["squad"]
        if any(s["plan"]["squad"] != squad for s in S.values()):
            excluded.append({"gw": g, "why": "models saw different squads"})
            continue
        st = aud[g]["state_before_deadline"]
        if sorted(squad) != sorted(st["squad"]):
            excluded.append({"gw": g, "why": "replay squad differs from the audited squad"})
            continue
        P = base["players"]
        t = {int(i): v["t"] for i, v in P.items()}
        team = {int(i): v["team"] for i, v in P.items()}
        cost = {int(i): v["cost"] for i, v in P.items()}
        sale = lambda i: st["sale_prices"].get(str(i), cost.get(i, 0))
        nv = E.naive(g, outs) or {}
        ws = window(g, outs)
        best_xi_p, best_arm = hindsight_lineup(squad, o, t)
        la, eo = league_armband(g)
        # hindsight best single free move over the same window (for regret)
        # hindsight: line-ups picked on actual points; best single free move over the same window (regret is measured on this scale)
        hind = lambda sq: sum(sum(hindsight_lineup(sq, outs[h], t)) for h in ws)
        h0 = hind(squad)
        hs, bank = 0, st["bank"]  # rolling (no move) is always available
        for o_ in squad:
            for i in P:
                i = int(i)
                if i in squad or t[i] != t[o_] or cost[i] > bank + sale(o_) or sum(pts(outs[h], i) for h in ws) <= 0:
                    continue
                if sum(1 for j in squad if team[j] == team[i] and j != o_) >= 3:
                    continue
                hs = max(hs, hind(apply_moves(squad, [(o_, i)])) - h0)
        dec = {}
        for m in models + [BENCH, "you"]:
            if m in S:
                pl = S[m]["plan"]
                xv = {int(i): v["xp"] for i, v in S[m]["players"].items()}
                val = lambda i, xv=xv: xv.get(i, 0)
                xi, cap, vc = pl["xi"], pl["cap"], pl["vc"]
                moves = [(x["out"], x["inn"], x.get("hit", 0), x.get("gain")) for x in pl.get("xfers", [])]
                proj = round(sum(x[3] or 0 for x in moves), 3)
            elif m == BENCH:
                if not nv:
                    continue
                val = lambda i: (nv.get(i) or {}).get("xp", 0)
                xi = best_xi(squad, val, t)
                cap, vc = sorted(xi, key=lambda i: (-val(i), i))[:2]
                pool = [int(i) for i in P]
                _, _, moves = greedy_moves(squad, bank, st["ft"], sale, cost, team, t, lambda i: 5 * val(i), lambda i: (nv.get(i) or {}).get("ps", 0), pool,
                                           st["ft"], POLICY["bench_gain1"] * 5)
                proj = round(sum(x[3] for x in moves), 3)
            else:  # what you actually fielded and did (Fact), for reference
                fp = o.get("fielded")
                if not fp:
                    continue
                val = lambda i: 0
                xi = [x[0] for x in fp if x[1] > 0]
                cap = next(x[0] for x in fp if x[1] >= 2)
                vc = None
                moves, proj = None, None
            bench = [x[0] for x in o["fielded"] if x[1] == 0] if m == "you" else None
            xi_p, arm = lineup_pts(squad, xi, cap, vc, val, o, t, bench)
            d = {"xi": xi_p, "arm": arm, "lineup": xi_p + arm, "regret_lineup": best_xi_p + best_arm - xi_p - arm, "regret_cap": best_arm - arm,
                 "regret_xi": best_xi_p - xi_p, "cap": cap, "vc": vc, "cap_pts": pts(o, cap), "cap_eo": (eo or {}).get(cap, 0.0) if eo else None,
                 "league_arm": None if la is None else round(arm - la, 3)}
            if moves is not None:
                vals = vals_for(m)
                r = realised(squad, moves, ws, outs, vals, t)
                hv = hind(apply_moves(squad, moves)) - h0 - sum(x[2] for x in moves)
                d.update({"moves": [[a, b, h] for a, b, h, _ in moves], "hits": sum(x[2] for x in moves), "proj": proj, "xfer": r, "xfer_w": len(ws),
                          "xfer_1": realised(squad, moves, ws[:1], outs, vals, t), "xfer_raw": realised_raw(moves, ws, outs), "regret_xfer": round(hs - hv, 2)})
            dec[m] = d
            rows[m][g] = d
        rows.setdefault("_meta", {})[g] = {"window": ws, "hindsight_lineup": best_xi_p + best_arm, "hindsight_xfer": hs, "league_arm_mean": la,
                                           "ft": st["ft"], "bank": st["bank"], "chip": st["chip_played_in_G"]}
    meta = rows.pop("_meta", {})
    # summaries and paired intervals against the baseline and the benchmark
    summ, cmp = {}, {}
    metrics = ["lineup", "arm", "xi", "regret_lineup", "regret_cap", "regret_xi", "league_arm", "xfer", "xfer_1", "xfer_raw", "regret_xfer"]
    for m, d in rows.items():
        if not d:
            continue
        s = {}
        for k in metrics:
            xs = [v[k] for v in d.values() if v.get(k) is not None]
            if xs:
                s[k] = {"mean": round(sum(xs) / len(xs), 3), "total": round(sum(xs), 2), "sd": None if sd(xs) is None else round(sd(xs), 3),
                        "worst": round(min(xs) if not k.startswith("regret") else max(xs), 2), "n": len(xs)}
        cum, run = [], 0.0
        for g in sorted(d):
            run += d[g]["lineup"] + (d[g].get("xfer_1") or 0)
            cum.append([g, round(run, 2)])
        s["cumulative"] = cum
        summ[m] = s
    for a in rows:
        for bm in ("baseline-v1", BENCH):
            if a == bm or a == "you" or not rows.get(bm) or not rows[a]:
                continue
            common = sorted(set(rows[a]) & set(rows[bm]))
            out = {}
            for k in metrics:
                pa = [(rows[a][g].get(k), rows[bm][g].get(k)) for g in common]
                pa = [p for p in pa if p[0] is not None and p[1] is not None]
                if len(pa) < 2:
                    continue
                xa, xb = [p[0] for p in pa], [p[1] for p in pa]
                diff = (sum(xa) - sum(xb)) / len(pa)
                lower = k.startswith("regret")
                out[k] = {"diff": round(diff, 3), "ci90": boot_diff(xa, xb), "won": sum(1 for x, y in pa if (x < y if lower else x > y)),
                          "lost": sum(1 for x, y in pa if (x > y if lower else x < y)), "n": len(pa)}
            cmp[f"{a} vs {bm}"] = out
    return {"gameweeks": sorted(meta), "excluded": excluded, "per_gw": {m: {str(g): v for g, v in d.items()} for m, d in rows.items() if d},
            "meta": {str(g): v for g, v in meta.items()}, "summary": summ, "compare": cmp}


def season_sim(kind, snaps, outs, aud):
    """Full-season strategy simulation (Simulated): from the real state before the first reliable gameweek, each model's own
    projections drive one shared policy: up to POLICY max_moves free transfers a week (gain over 5 GWs >= move_gain5), no
    hits, no chips, best legal XI and captain by the model's 1-GW projection, FPL's automatic subs and sale-price rule."""
    models = sorted({k[2] for k in snaps if k[0] == kind})
    gws = sorted(g for g in {k[1] for k in snaps if k[0] == kind} if g in outs and aud.get(g, {}).get("reliable"))
    if not gws:
        return None
    # consecutive run from the first gameweek
    run = [gws[0]]
    for g in gws[1:]:
        if g == run[-1] + 1:
            run.append(g)
    g0 = run[0]
    st0 = aud[g0]["state_before_deadline"]
    out = {"gameweeks": run, "start": {"gw": g0, "squad": st0["squad"], "bank": st0["bank"], "ft": st0["ft"]}, "policy": POLICY, "models": {}}
    for m in models + [BENCH]:
        squad, bank, ft = list(st0["squad"]), st0["bank"], st0["ft"]
        bought = {i: None for i in squad}  # purchase price; None = original squad (audited sale price at the start)
        sale0 = {int(k): v for k, v in st0["sale_prices"].items()}
        weeks, total = [], 0
        for g in run:
            o = outs[g]
            ref = E.loadj(os.path.join(ROOT, snaps[(kind, g, "baseline-v1")]["path"]))
            P = ref["players"]
            t = {int(i): v["t"] for i, v in P.items()}
            team = {int(i): v["team"] for i, v in P.items()}
            cost = {int(i): v["cost"] for i, v in P.items()}
            if m == BENCH:
                nv = E.naive(g, outs)
                if not nv:
                    break
                xp = lambda i, nv=nv: (nv.get(i) or {}).get("xp", 0)
                x5 = lambda i, xp=xp: 5 * xp(i)
                ps = lambda i, nv=nv: (nv.get(i) or {}).get("ps", 0)
            else:
                s = E.loadj(os.path.join(ROOT, snaps[(kind, g, m)]["path"]))
                pp = {int(i): v for i, v in s["players"].items()}
                xp = lambda i, pp=pp: (pp.get(i) or {}).get("xp", 0)
                x5 = lambda i, pp=pp: (pp.get(i) or {}).get("x5", 0)
                ps = lambda i, pp=pp: (pp.get(i) or {}).get("ps", 0)

            def sale(i):
                if bought.get(i) is None:
                    return sale0.get(i, cost.get(i, 0))
                b, c = bought[i], cost.get(i, bought[i])
                return c if c <= b else b + (c - b) // 2  # FPL: half the rise, rounded down

            squad2, bank2, moves = greedy_moves(squad, bank, ft, sale, cost, team, t, x5, ps, [int(i) for i in P], POLICY["max_moves"], POLICY["move_gain5"])
            for a, b, _, _ in moves:
                bought.pop(a, None)
                bought[b] = cost[b]
            squad, bank = squad2, bank2
            ft = min(5, ft - len(moves) + 1)
            xi = best_xi(squad, xp, t)
            cap, vc = sorted(xi, key=lambda i: (-xp(i), i))[:2]
            xi_p, arm = lineup_pts(squad, xi, cap, vc, xp, o, t)
            total += xi_p + arm
            weeks.append({"gw": g, "pts": xi_p + arm, "total": total, "moves": [[a, b] for a, b, _, _ in moves], "cap": cap, "bank": bank, "ft_next": ft})
        out["models"][m] = {"total": total, "weeks": weeks}
    # your actual points over the same weeks (Fact, includes your hits and chips) for context
    you, tot = [], 0
    for g in run:
        lp = os.path.join(E.CACHE, f"lp{g}.json")
        o = outs[g]
        fp = o.get("fielded")
        if not fp:
            break
        ref = E.loadj(os.path.join(ROOT, snaps[(kind, g, "baseline-v1")]["path"]))
        t = {int(i): v["t"] for i, v in ref["players"].items()}
        xi = [x[0] for x in fp if x[1] > 0]
        cap = next(x[0] for x in fp if x[1] >= 2)
        xi_p, arm = lineup_pts([x[0] for x in fp], xi, cap, None, lambda i: 0, o, t, [x[0] for x in fp if x[1] == 0])
        tot += xi_p + arm
        you.append({"gw": g, "pts": xi_p + arm, "total": tot})
    out["you_lineup_before_hits"] = you
    return out


def main():
    snaps = E.snapshots()
    outs = {g: o for g in range(1, 39) if (o := E.outcome(g))}
    aud = audit_state()
    res = {"generated_at": E.now(), "policy": POLICY, "bootstrap": {"B": B, "seed": SEED, "level": 0.9, "unit": "gameweek (paired)"},
           "labels": {"isolated": "Isolated decision comparison: every model decides on the same real squad each gameweek; results are what those players scored (Backtest or Live shadow).",
                      "season": "Full-season strategy simulation (Simulated): one shared decision policy driven by each model's own projections, carrying its own squad forward."},
           "excluded_sources": {"backtest": "historical data limitations (today's price, ownership, penalty order and FDR): not used for decisions"},
           "sources": {}}
    for kind in SOURCES:
        if not any(k[0] == kind for k in snaps):
            continue
        iso = isolated(kind, snaps, outs, aud)
        if not iso["gameweeks"]:
            res["sources"][kind] = {"isolated": None, "season": None, "why": "no finished gameweek yet"}
            continue
        res["sources"][kind] = {"isolated": iso, "season": season_sim(kind, snaps, outs, aud) if kind != "live" else None}
    p = os.path.join(PERF, "results", "decisions.json")
    json.dump(res, open(p, "w"), separators=(",", ":"), sort_keys=True)
    for kind, v in res["sources"].items():
        iso = v.get("isolated")
        if not iso:
            continue
        print(kind, "GWs", iso["gameweeks"])
        for m, s in iso["summary"].items():
            print(f"  {m:16s} lineup {s.get('lineup', {}).get('mean')}  arm {s.get('arm', {}).get('mean')}  regretL {s.get('regret_lineup', {}).get('mean')}  xfer {s.get('xfer', {}).get('mean')}  xfer1 {s.get('xfer_1', {}).get('mean')}  vsLeagueArm {s.get('league_arm', {}).get('mean')}")
        for k, c in iso["compare"].items():
            print("  ", k, {x: (y["diff"], y["ci90"]) for x, y in c.items() if x in ("lineup", "arm", "xfer", "xfer_1")})
        if v.get("season"):
            print("  season:", {m: x["total"] for m, x in v["season"]["models"].items()}, "you:", (v["season"]["you_lineup_before_hits"] or [{}])[-1].get("total"))


if __name__ == "__main__":
    main()
