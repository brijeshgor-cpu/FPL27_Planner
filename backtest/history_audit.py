#!/usr/bin/env python3
"""Historical data integrity audit (owner's request, GW15): the four player/fixture fields that rebuilt backtest bundles
take from FPL's *current* data because FPL doesn't publish them per gameweek: price (now_cost), overall ownership
(selected_by_percent), penalty order (penalties_order) and fixture difficulty (team_h/a_difficulty).

For every rebuilt bundle (perf/inputs/backtest/gwG) it compares the value in the bundle with the genuine pre-deadline value
where one can be recovered:
  price      element-summary history 'value' for round G (the price at G's deadline; FPL fixes it then)
  ownership  element-summary history 'selected' for round G / managers at G (sum of 'selected' over all players / 15)
  pens, FDR  only one genuine pre-deadline copy exists: site/data.json as committed on 22 Nov 2026 (before GW12's
             deadline); every earlier commit of that file is scanned too
Also checks each player's club (from his match rows) against the club in the bundle.

    python3 backtest/history_audit.py      -> perf/results/history_audit.json
"""
import gzip, json, os, subprocess, statistics as st

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
C = os.path.join(ROOT, "backtest", "cache", "http")


def es(i):
    p = os.path.join(C, f"_api_element_summary_{i}_")
    return json.load(open(p)) if os.path.exists(p) else None


def bundles():
    base = os.path.join(ROOT, "perf", "inputs", "backtest")
    for g in sorted(os.listdir(base), key=lambda x: int(x[2:])):
        for f in sorted(os.listdir(os.path.join(base, g))):
            yield int(g[2:]), json.load(gzip.open(os.path.join(base, g, f)))


def hist_values(G, ids):
    """price and selected count at G's deadline, from the round-G match row (or the latest earlier row if he had no G match)."""
    price, sel, exact = {}, {}, {}
    for i in ids:
        j = es(i)
        if not j:
            continue
        rows = [h for h in j["history"] if h["round"] == G] or [h for h in j["history"] if h["round"] < G][-1:]
        if rows:
            price[i], sel[i], exact[i] = rows[0]["value"], rows[0]["selected"], rows[0]["round"] == G
    return price, sel, exact


def data_json_versions():
    out = []
    log = subprocess.run(["git", "log", "--format=%H %cI", "--", "site/data.json"], cwd=ROOT, capture_output=True, text=True).stdout.split("\n")
    for line in log:
        if not line.strip():
            continue
        h, t = line.split()
        try:
            d = json.loads(subprocess.run(["git", "show", f"{h}:site/data.json"], cwd=ROOT, capture_output=True, text=True).stdout)
        except Exception:
            continue
        out.append((t, h, d))
    return out


def main():
    res = {"fields": {}, "per_gw": {}, "anchor": None}
    versions = data_json_versions()
    # the earliest genuine copy per next-gameweek
    anchors = {}
    for t, h, d in versions:
        anchors.setdefault(d["next_gw"], (t, h, d))
    per = {}
    for G, b in bundles():
        bs = json.loads(b["responses"]["bootstrap-static/"]["body"])
        fx = json.loads(b["responses"]["fixtures/"]["body"]) if "fixtures/" in b["responses"] else []
        els = {e["id"]: e for e in bs["elements"]}
        price, sel, exact = hist_values(G, els)
        mgrs = sum(sel.values()) / 15 if sel else None
        dp = [els[i]["now_cost"] - price[i] for i in price]
        do = [float(els[i]["selected_by_percent"]) - 100 * sel[i] / mgrs for i in sel]
        # players in the bundle who weren't in the game yet at G (no match row up to G)
        notyet = [i for i in els if i not in price]
        # club check: the club in his rows before G, from the fixture's home/away side
        fxt = {f["id"]: (f["team_h"], f["team_a"]) for f in fx}
        moved = []
        for i, e in els.items():
            j = es(i)
            if not j:
                continue
            rows = [h for h in j["history"] if h["round"] < G and h["fixture"] in fxt]
            if rows:  # his club in his latest match before G
                h = rows[-1]
                if fxt[h["fixture"]][0 if h["was_home"] else 1] != e["team"]:
                    moved.append(i)
        per[G] = {
            "players": len(els), "recovered_price": len(price), "exact_round_rows": sum(exact.values()),
            "price_diff_players": sum(1 for x in dp if x), "price_mae_m": round(st.mean(abs(x) for x in dp) / 10, 3) if dp else None,
            "price_max_m": round(max((abs(x) for x in dp), default=0) / 10, 1),
            "price_bias_m": round(st.mean(dp) / 10, 3) if dp else None,
            "managers_at_G": round(mgrs) if mgrs else None,
            "own_mae_pts": round(st.mean(abs(x) for x in do), 2) if do else None, "own_max_pts": round(max((abs(x) for x in do), default=0), 1),
            "own_diff_over_5pts": sum(1 for x in do if abs(x) > 5),
            "not_in_game_yet": len(notyet), "club_mismatch": len(moved),
        }
    res["per_gw"] = per
    # genuine anchor (GW12) vs the GW12 bundle and vs today: pens and FDR
    if 12 in anchors:
        t, h, d = anchors[12]
        F = d["element_fields"]
        ix = {k: F.index(k) for k in ("id", "team", "now_cost", "selected_by_percent", "penalties_order")}
        A = {r[ix["id"]]: r for r in d["elements"]}
        bs12 = None
        for G, b in bundles():
            if G == 12:
                bs12 = json.loads(b["responses"]["bootstrap-static/"]["body"]); fx12 = json.loads(b["responses"]["fixtures/"]["body"])
        els = {e["id"]: e for e in bs12["elements"]}
        taker = lambda get, team: sorted(i for i in get if get[i][0] == team and get[i][1] == 1)
        a_p = {i: (r[ix["team"]], r[ix["penalties_order"]]) for i, r in A.items()}
        b_p = {i: (e["team"], e["penalties_order"]) for i, e in els.items()}
        pen_changed = [t for t in range(1, 21) if taker(a_p, t) != taker(b_p, t)]
        pen_any = sum(1 for i in a_p if i in b_p and (a_p[i][1] or None) != (b_p[i][1] or None))
        fa = {f[0]: (f[4], f[5]) for f in d["fixtures"]}
        fb = {f["id"]: (f["team_h_difficulty"], f["team_a_difficulty"]) for f in fx12}
        fdr_changed = [k for k in fa if k in fb and fa[k] != fb[k]]
        fdr_size = [abs(fa[k][0] - fb[k][0]) + abs(fa[k][1] - fb[k][1]) for k in fdr_changed]
        # price/ownership: anchor (22 Nov) vs reconstruction at G=12 (27 Nov deadline): tests the reconstruction itself
        price, sel, exact = hist_values(12, A)
        mg = sum(sel.values()) / 15
        pm = [A[i][ix["now_cost"]] - price[i] for i in price]
        om = [float(A[i][ix["selected_by_percent"]]) - 100 * sel[i] / mg for i in sel]
        res["anchor"] = {"source": f"site/data.json at commit {h[:7]} ({t}), before the GW12 deadline (27 Nov)", "next_gw": 12,
                         "pens_first_choice_changed_teams": pen_changed, "pens_any_order_changed_players": pen_any,
                         "fdr_fixtures": len(fa), "fdr_changed_fixtures": len(fdr_changed), "fdr_changed_size": fdr_size,
                         "fdr_changed_gws": sorted({next(f[1] for f in d["fixtures"] if f[0] == k) for k in fdr_changed}),
                         "recon_price_exact_share": round(sum(1 for x in pm if x == 0) / len(pm), 3), "recon_price_mae_m": round(st.mean(abs(x) for x in pm) / 10, 3),
                         "recon_own_mae_pts": round(st.mean(abs(x) for x in om), 2), "recon_own_max_pts": round(max(abs(x) for x in om), 1)}
    res["data_json_versions"] = [{"at": t, "commit": h[:7], "next_gw": d.get("next_gw")} for t, h, d in versions]
    out = os.path.join(ROOT, "perf", "results", "history_audit.json")
    json.dump(res, open(out, "w"), indent=1)
    print(json.dumps(res, indent=1)[:4000])


if __name__ == "__main__":
    main()
