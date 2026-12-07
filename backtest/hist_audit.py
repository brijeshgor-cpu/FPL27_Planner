#!/usr/bin/env python3
"""Historical data audit for the 2024/25 and 2025/26 seasons (validation framework, GW15).

Read-only investigation: what a historical replay could use, and whether it can be trusted. It runs no model and
scores no forecast, so it never touches the sealed test as an evaluation (the sealed period's actual points are read
here only to check the data itself: scoring-rule reconstruction and completeness).

Sources (downloaded into backtest/cache/hist/, git-ignored):
  - vaastav/Fantasy-Premier-League (public GitHub archive): data/{season}/gws/merged_gw.csv, fixtures.csv, teams.csv
  - football-data.co.uk: mmz4281/{yy}{yy}/E0.csv (match odds), notes.txt
Writes perf/results/hist_audit.json (not a manifest file; rewritten on each run).
"""
import csv, json, os, sys, urllib.request, datetime as dt
from collections import Counter, defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "backtest", "cache", "hist")
OUT = os.path.join(ROOT, "perf", "results", "hist_audit.json")
VA = "https://raw.githubusercontent.com/vaastav/Fantasy-Premier-League/master/data/{s}/{f}"
FD = "https://www.football-data.co.uk/mmz4281/{y}/E0.csv"
SEASONS = {"2023-24": "2324", "2024-25": "2425", "2025-26": "2526"}
# Split agreed with the reviewer (GW15). The sealed test is never scored before a frozen candidate exists.
SPLITS = {"2023-24": [(1, 38, "exp-p-prior")], "2024-25": [(1, 38, "train")], "2025-26": [(1, 4, "warm-up"), (5, 19, "validation"), (20, 38, "sealed-test")]}

# FPL scoring by season. Values are the published rules; the reconstruction below checks them against total_points.
BASE = {"min1": 1, "min60": 2, "goal": {"GK": 10, "DEF": 6, "MID": 5, "FWD": 4}, "assist": 3,
        "cs": {"GK": 4, "DEF": 4, "MID": 1, "FWD": 0}, "gc2": {"GK": -1, "DEF": -1}, "save3": 1, "pen_save": 5,
        "pen_miss": -2, "yc": -1, "rc": -3, "og": -2}
RULES = {
    "2023-24": {**BASE, "goal": {"GK": 6, "DEF": 6, "MID": 5, "FWD": 4}, "defcon": None},
    "2024-25": {**BASE, "goal": {"GK": 6, "DEF": 6, "MID": 5, "FWD": 4}, "defcon": None},
    "2025-26": {**BASE, "defcon": {"DEF": 10, "MID": 12, "FWD": 12, "pts": 2}},
}


def get(url, dest):
    if not os.path.exists(dest) or os.path.getsize(dest) == 0:
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=60) as r, open(dest, "wb") as f:
            f.write(r.read())
    return dest


def rows(path):
    with open(path, encoding="utf-8-sig", errors="replace") as f:
        return list(csv.DictReader(f))


def num(x, d=0.0):
    try:
        return float(x)
    except (TypeError, ValueError):
        return d


def t(x):
    return dt.datetime.fromisoformat(x.replace("Z", "+00:00"))


def rebuild(r, rules, pos):
    """FPL points for one player-match from its stats under a season's rules (bonus taken as recorded)."""
    m = num(r["minutes"])
    if m <= 0:
        return 0.0
    p = rules["min60"] if m >= 60 else rules["min1"]
    p += num(r["goals_scored"]) * rules["goal"][pos] + num(r["assists"]) * rules["assist"]
    if m >= 60 and num(r["clean_sheets"]) > 0:
        p += rules["cs"][pos]
    if pos in rules["gc2"]:
        p += (int(num(r["goals_conceded"])) // 2) * rules["gc2"][pos]
    if pos == "GK":
        p += (int(num(r["saves"])) // 3) * rules["save3"]
    p += num(r["penalties_saved"]) * rules["pen_save"] + num(r["penalties_missed"]) * rules["pen_miss"]
    p += num(r["yellow_cards"]) * rules["yc"] + num(r["red_cards"]) * rules["rc"] + num(r["own_goals"]) * rules["og"]
    dc = rules["defcon"]
    if dc and pos in dc and num(r.get("defensive_contribution")) >= dc[pos]:
        p += dc["pts"]
    return p + num(r["bonus"])


FD_NAMES = {"Man United": "Man Utd", "Tottenham": "Spurs", "Nott'm Forest": "Nott'm Forest", "Leicester": "Leicester",
            "Ipswich": "Ipswich", "Southampton": "Southampton", "Wolves": "Wolves", "Newcastle": "Newcastle",
            "Man City": "Man City"}


def audit(season):
    yy = SEASONS[season]
    mg = rows(get(VA.format(s=season, f="gws/merged_gw.csv"), os.path.join(CACHE, season, "merged_gw.csv")))
    fx = rows(get(VA.format(s=season, f="fixtures.csv"), os.path.join(CACHE, season, "fixtures.csv")))
    tm = rows(get(VA.format(s=season, f="teams.csv"), os.path.join(CACHE, season, "teams.csv")))
    od = rows(get(FD.format(y=yy), os.path.join(CACHE, season, "E0.csv")))
    tname = {int(x["id"]): x["name"] for x in tm}
    fxid = {int(x["id"]): x for x in fx}
    res = {"season": season, "sources": {"archive": "vaastav/Fantasy-Premier-League data/" + season,
                                         "odds": "football-data.co.uk mmz4281/" + yy + "/E0.csv"}}

    # --- completeness
    gws = sorted({int(r["GW"]) for r in mg})
    per_gw = Counter(int(r["GW"]) for r in mg)
    fx_gw = Counter(int(x["event"]) for x in fx if x.get("event"))
    teams_gw = defaultdict(Counter)
    for x in fx:
        if x.get("event"):
            teams_gw[int(x["event"])][int(x["team_h"])] += 1; teams_gw[int(x["event"])][int(x["team_a"])] += 1
    dgw = {g: sum(1 for v in c.values() if v > 1) for g, c in teams_gw.items()}
    bgw = {g: 20 - len(c) for g, c in teams_gw.items()}
    managers = sum(1 for r in mg if r["position"] == "AM")
    res["completeness"] = {
        "rows": len(mg), "gameweeks": [gws[0], gws[-1], len(gws)], "players": len({r["element"] for r in mg}),
        "fixtures": len(fx), "fixtures_without_gw": sum(1 for x in fx if not x.get("event")),
        "rows_per_gw_min_max": [min(per_gw.values()), max(per_gw.values())],
        "zero_minute_rows": sum(1 for r in mg if num(r["minutes"]) == 0),
        "double_gw_teams": {g: v for g, v in sorted(dgw.items()) if v}, "blank_gw_teams": {g: v for g, v in sorted(bgw.items()) if v},
        "assistant_manager_rows": managers,
        "columns": list(mg[0].keys()),
    }

    # --- club at match time: the archive's `team` column vs the club given by the fixture and was_home
    bad, moved = 0, set()
    for r in mg:
        f = fxid.get(int(num(r["fixture"])))
        if not f:
            continue
        club = tname[int(f["team_h"])] if r["was_home"] in ("True", "true", "1") else tname[int(f["team_a"])]
        if club != r["team"]:
            bad += 1; moved.add(r["element"])
    res["club_at_match_time"] = {"rows_where_team_column_differs": bad, "players_affected": len(moved),
                                 "note": "derive the club from fixture + was_home, never from the team column"}

    # --- point-in-time fields
    by = defaultdict(list)
    for r in mg:
        by[r["element"]].append((int(r["GW"]), num(r["value"]), num(r["selected"])))
    vary_v = sum(1 for v in by.values() if len({x[1] for x in v}) > 1)
    vary_s = sum(1 for v in by.values() if len({x[2] for x in v}) > 1)
    res["point_in_time"] = {"players_price_varies": vary_v, "players_ownership_varies": vary_s, "players": len(by),
                            "fdr_in_fixtures_file": "end-of-season values: not usable (derive from earlier results)"}

    # --- scoring-rule reconstruction
    rules = RULES[season]
    exact, tot, resid = Counter(), Counter(), defaultdict(Counter)
    examples = []
    for r in mg:
        pos = r["position"]
        if pos == "AM":
            continue
        d = num(r["total_points"]) - rebuild(r, rules, pos)
        tot[pos] += 1
        if abs(d) < 1e-9:
            exact[pos] += 1
        else:
            resid[pos][d] += 1
            if len(examples) < 8:
                examples.append({k: r[k] for k in ("name", "position", "GW", "minutes", "goals_scored", "assists", "clean_sheets",
                                                   "goals_conceded", "saves", "bonus", "total_points")} | {"diff": d})
    res["scoring"] = {
        "rules": {k: v for k, v in rules.items()},
        "exact_share": {p: round(exact[p] / tot[p], 5) for p in tot}, "rows": dict(tot),
        "residuals": {p: dict(c.most_common(6)) for p, c in resid.items()}, "examples": examples,
    }
    if season == "2025-26":
        # the GK goal value is the one rule the archive can tell apart: try the old value too
        alt = {**rules, "goal": {**rules["goal"], "GK": 6}}
        g = [r for r in mg if r["position"] == "GK" and num(r["goals_scored"]) > 0]
        res["scoring"]["gk_goal_check"] = {"rows": len(g), "match_10": sum(1 for r in g if rebuild(r, rules, "GK") == num(r["total_points"])),
                                           "match_6": sum(1 for r in g if rebuild(r, alt, "GK") == num(r["total_points"]))}

    # --- odds: match to FPL fixtures, timing against the FPL deadline
    first_ko = defaultdict(list)
    for x in fx:
        if x.get("event") and x.get("kickoff_time"):
            first_ko[int(x["event"])].append(t(x["kickoff_time"]))
    deadline = {g: min(v) - dt.timedelta(minutes=90) for g, v in first_ko.items()}  # FPL: 90 min before the first kick-off
    key = {}
    for x in fx:
        if x.get("kickoff_time"):
            key[(tname[int(x["team_h"])], tname[int(x["team_a"])])] = x
    fdn = lambda n: FD_NAMES.get(n, n)
    matched, unmatched, timing, by_gw = 0, [], Counter(), defaultdict(Counter)
    move = []
    for o in od:
        k = (fdn(o["HomeTeam"]), fdn(o["AwayTeam"]))
        f = key.get(k)
        if not f:
            unmatched.append(k); continue
        matched += 1
        g = int(f["event"]); ko = t(f["kickoff_time"]); dl = deadline[g]
        # football-data notes: pre-closing odds are collected Friday afternoon for weekend games and Tuesday afternoon for
        # midweek games. No per-row timestamp, so only the collection DATE is known.
        wd = ko.weekday()  # Mon=0
        if wd in (4, 5, 6, 0):  # Fri-Mon: weekend round, collected on the Friday on or before kick-off
            back = (wd - 4) % 7
        else:  # Tue-Thu: midweek, collected on the Tuesday
            back = wd - 1
        coll = (ko - dt.timedelta(days=back)).date()
        dld = dl.date()
        c = "before_deadline_day" if coll < dld else ("deadline_day_unverified" if coll == dld else "after_deadline")
        timing[c] += 1; by_gw[g][c] += 1
        try:
            h, dd, a = (num(o["AvgH"]), num(o["AvgD"]), num(o["AvgA"]))
            hc, dc_, ac = (num(o["AvgCH"]), num(o["AvgCD"]), num(o["AvgCA"]))
            if min(h, dd, a, hc, dc_, ac) > 1:
                s1, s2 = 1 / h + 1 / dd + 1 / a, 1 / hc + 1 / dc_ + 1 / ac
                move.append(abs((1 / h) / s1 - (1 / hc) / s2))
        except KeyError:
            pass
    gw_class = {}
    for g, c in by_gw.items():
        gw_class[g] = "usable" if set(c) == {"before_deadline_day"} else ("partly_usable" if c["before_deadline_day"] else "diagnostic_only")
    cov = lambda col: sum(1 for o in od if o.get(col, "").strip())
    res["odds"] = {
        "rows": len(od), "matched_to_fpl": matched, "unmatched": unmatched[:10],
        "coverage": {c: cov(c) for c in ("AvgH", "Avg>2.5", "AHh", "AvgCH", "PSH", "B365H")},
        "fixture_timing": dict(timing), "gameweeks": dict(Counter(gw_class.values())),
        "gw_class": {g: gw_class[g] for g in sorted(gw_class)},
        "pre_to_closing_home_prob_move": {"mean": round(sum(move) / len(move), 4) if move else None,
                                          "p90": round(sorted(move)[int(0.9 * len(move))], 4) if move else None},
        "rule": "pre-closing (Friday/Tuesday) odds only, and only where the collection date is before the deadline date; closing odds never as inputs",
    }
    res["splits"] = SPLITS[season]
    return res


def main():
    out = {"generated": dt.datetime.now(dt.timezone.utc).replace(microsecond=0, tzinfo=None).isoformat() + "Z", "seasons": {}}
    for s in SEASONS:
        out["seasons"][s] = audit(s)
        print(s, "ok", file=sys.stderr)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(out, open(OUT, "w"), indent=1, default=str)
    print(json.dumps({s: {k: v for k, v in d.items() if k in ("completeness", "club_at_match_time", "point_in_time", "scoring", "odds")}
                      for s, d in out["seasons"].items()}, indent=1, default=str)[:9000])


if __name__ == "__main__":
    main()
