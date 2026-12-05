#!/usr/bin/env python3
"""Transfer replay data audit (Phase 1): is FC27's pre-deadline state for GW5-11 reliable enough to replay?

For each gameweek G it rebuilds the state you had at G's deadline from public FPL data and checks it against FPL's own
records:
  * squad, bench order, captain and vice  <- your picks for G-1 (and G's picks for what you then fielded)
  * bank                                  <- entry history, G-1 (bank after G-1's transfers)
  * purchase prices                       <- transfers list (element_in_cost; includes the wildcard) and GW1 prices
  * prices at the deadline                <- each player's element-summary 'value' at his last match before G
  * sale prices                           <- FPL's rule: purchase + floor((price - purchase) / 2) when the price rose
  * free transfers                        <- FPL's rule (1 a week, max 5, chips keep the count), anchored on two facts
  * hits, chips                           <- entry history and chips
Consistency checks: squad value (sum of prices) + bank vs FPL's recorded team value; transfers in = squad change;
hits vs free transfers. Writes perf/results/transfer-audit.json. Uses no data from after G's deadline except FPL's
records of G-1 and the moves made for G, which are used only to check.
"""
import json, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
C = os.path.join(ROOT, "backtest", "cache", "http")
ME = 1965328
rd = lambda f: json.load(open(os.path.join(C, f)))


def main():
    hist = rd(f"_api_entry_{ME}_history_")
    H = {r["event"]: r for r in hist["current"]}
    chips = {c["event"]: c["name"] for c in hist["chips"]}
    tr = rd(f"_api_entry_{ME}_transfers_")
    picks = {}
    for g in range(1, 15):
        f = f"_api_entry_{ME}_event_{g}_picks_"
        if os.path.exists(os.path.join(C, f)):
            picks[g] = rd(f)
        else:
            lp = os.path.join(ROOT, "backtest", "cache", f"lp{g}.json")
            if os.path.exists(lp):
                m = next(x for x in json.load(open(lp))["managers"] if x["entry"] == ME)
                picks[g] = {"picks": [{"element": p[0], "multiplier": p[1], "position": k + 1} for k, p in enumerate(m["picks"])], "active_chip": m.get("chip")}
    # free transfers by FPL's rule; anchors: owner's count 3 before GW12 (CLAUDE.md), FPL's my-team limit 1 before GW15
    ft, FT = None, {}
    for g in range(2, 16):
        prev = H.get(g - 1, {})
        if g == 2:
            ft = 1
        else:
            used = 0 if chips.get(g - 1) in ("wildcard", "freehit") else prev.get("event_transfers", 0)
            ft = min(5, max(0, ft - used) + 1) if chips.get(g - 1) not in ("wildcard", "freehit") else ft
        FT[g] = ft
    anchors = {12: 3, 15: 1}
    ft_ok = all(FT.get(g) == v for g, v in anchors.items())
    summ = {}
    def price_before(el, g):
        f = os.path.join(C, f"_api_element_summary_{el}_")
        if not os.path.exists(f):
            return None, "no element-summary cached"
        h = [r for r in json.load(open(f))["history"] if r["round"] < g]
        if not h:
            return None, "no match before G"
        return h[-1]["value"], "last match before the deadline"
    def price_at_round(el, g):
        f = os.path.join(C, f"_api_element_summary_{el}_")
        if not os.path.exists(f):
            return None
        h = [r for r in json.load(open(f))["history"] if r["round"] >= g]
        return h[0]["value"] if h else None
    # purchase prices: the latest transfer in before G, else the GW1 price
    def bought(el, g):
        t = [x for x in tr if x["element_in"] == el and x["event"] < g]
        if t:
            t.sort(key=lambda x: x["time"])
            return t[-1]["element_in_cost"], f"transfer GW{t[-1]['event']}"
        p = price_at_round(el, 1)
        return p, "GW1 price (initial squad)"
    rows = []
    for g in range(5, 15):
        if g - 1 not in picks:
            rows.append({"gw": g, "reliable": False, "why": f"no picks for GW{g - 1}"})
            continue
        squad = [p["element"] for p in picks[g - 1]["picks"]]
        bank = H[g - 1]["bank"]
        issues, notes = [], []
        prices, sale, miss = {}, {}, []
        for el in squad:
            pn, how = price_before(el, g)
            pb, bh = bought(el, g)
            if pn is None or pb is None:
                miss.append(el)
                continue
            prices[el] = pn
            sale[el] = pb + (pn - pb) // 2 if pn > pb else pn
        value_rebuilt = sum(prices.values()) + bank if not miss else None
        value_fpl = H[g - 1]["value"]
        dv = value_rebuilt - value_fpl if value_rebuilt is not None else None
        if miss:
            issues.append(f"prices missing for {miss}")
        elif abs(dv) > 3:
            issues.append(f"rebuilt team value off by {dv / 10:+.1f}m (price changes between the last match and the deadline)")
        elif dv:
            notes.append(f"rebuilt team value off by {dv / 10:+.1f}m (an overnight price change)")
        moved_in = sorted(x["element_in"] for x in tr if x["event"] == g)
        nxt = [p["element"] for p in picks.get(g, {}).get("picks", [])]
        if nxt:
            diff_in = sorted(set(nxt) - set(squad))
            if chips.get(g) != "freehit" and diff_in != sorted(set(moved_in) - set(squad)):
                issues.append("squad change doesn't match the transfers list")
        hits = H.get(g, {}).get("event_transfers_cost", 0)
        exp_hits = max(0, H.get(g, {}).get("event_transfers", 0) - FT[g]) * 4 if chips.get(g) not in ("wildcard", "freehit") else 0
        if g in H and hits != exp_hits:
            issues.append(f"hits {hits} vs {exp_hits} from the free-transfer count")
        xi = [p["element"] for p in picks[g - 1]["picks"][:11]]
        rows.append({"gw": g, "reliable": not issues, "issues": issues, "notes": notes,
                     "state_before_deadline": {"squad": squad, "bench_order": squad[11:], "bank": bank, "ft": FT[g], "ft_source": "rule (Estimate)",
                                               "chip_played_in_G": chips.get(g), "chips_left_first_half": [c for c in ("wildcard", "freehit", "bboost", "3xc") if c not in [v for k, v in chips.items() if k < g]],
                                               "sale_prices": sale, "prices": prices},
                     "checks": {"value_rebuilt": value_rebuilt, "value_fpl": value_fpl, "value_diff": dv, "moves_for_G": len(moved_in), "hits": hits, "hits_expected": exp_hits}})
    # sale-price rule against FPL's own figures (Pick Team in the latest live bundle)
    import glob, gzip
    sale_check = None
    bl = sorted(glob.glob(os.path.join(ROOT, "perf", "inputs", "live", "gw*", "*.json.gz")))
    if bl:
        bun = json.load(gzip.open(bl[-1]))
        g = bun["meta"]["gw"]
        mt = json.loads(bun["responses"].get("my-team", {}).get("body") or "{}")
        if mt.get("picks"):
            res = []
            for pk in mt["picks"]:
                pb, _ = bought(pk["element"], g)
                pn, _ = price_before(pk["element"], g)
                sp = None if pb is None or pn is None else (pb + (pn - pb) // 2 if pn > pb else pn)
                res.append(pb == pk["purchase_price"] and sp == pk["selling_price"])
            sale_check = {"gw": g, "bundle": os.path.relpath(bl[-1], ROOT), "players": len(res), "match": sum(res)}
    print("sale/purchase prices vs FPL Pick Team:", sale_check)
    out = {"entry": ME, "free_transfer_anchors": {"rule_matches": ft_ok, "anchors": anchors, "rule": FT}, "sale_price_check": sale_check,
           "limitations": [
               "Prices at the deadline are the price at the player's last match before it: an overnight change between that match and the deadline can be 0.1m off (checked against FPL's recorded team value).",
               "Free transfers come from FPL's rule (1 a week, max 5, wildcard and free hit keep the count), checked against two facts: 3 before GW12 (owner) and 1 before GW15 (FPL Pick Team).",
               "Pre-deadline injury flags, news, odds and Pick Team for GW5-11 were never stored, so a replay can use only the rebuilt inputs (as in the backtest snapshots).",
               "Rivals' moves are known only after each deadline; they're outcomes, never inputs."],
           "gameweeks": rows}
    os.makedirs(os.path.join(ROOT, "perf", "results"), exist_ok=True)
    json.dump(out, open(os.path.join(ROOT, "perf", "results", "transfer-audit.json"), "w"), indent=1)
    print("free-transfer rule matches anchors:", ft_ok, FT)
    for r in rows:
        print(r["gw"], "reliable" if r["reliable"] else "UNRELIABLE", r.get("issues") or "", r.get("notes") or "", r.get("checks", {}).get("value_diff"), "ft", r.get("state_before_deadline", {}).get("ft"))


if __name__ == "__main__":
    sys.exit(main())
