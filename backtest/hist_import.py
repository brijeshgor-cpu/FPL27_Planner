#!/usr/bin/env python3
"""Historical import (validation framework, GW15): turns the public archive for a past season into the FPL-shaped cache
the existing replay reads (backtest/snapshot.cjs backtest --season S), so the frozen model builds run on it unchanged.

  python3 backtest/hist_import.py 2024-25 [2025-26 ...]      -> backtest/cache/hist/{season}/bt/ (git-ignored)

Input: backtest/cache/hist/{season}/merged_gw.csv, fixtures.csv, teams.csv, players_raw.csv (vaastav archive; downloaded
by hist_audit.py, or here if missing). Output, all deterministic (same input -> same bytes; sha256 per file in
bt/import_manifest.json):
  http/_api_bootstrap_static_   events (deadline = first kick-off - 90 min), teams, elements (players_raw, AM rows dropped)
  http/_api_fixtures_           fixtures.csv, stats parsed
  http/_api_element_summary_N_  history = the archive's rows for N (same field names as FPL), fixtures [], history_past []
  gs{g}.json                    the Worker's /api/gwstats/{g} layout, players with minutes only (as FPL's live data)
  http/_api_entry_*_, _api_leagues_classic_*_, lp{g}.json   a SYNTHETIC league so the page runs (section below)

What is cleared because it is end-of-season, not point-in-time (never guessed):
  - element status/news/chance of playing, ep_next/ep_this, penalty and set-piece order (the replay's derive step clears
    pens again and rebuilds price, ownership and FDR at each deadline);
  - team strength, position, points, W-D-L (set to 0, as FPL's strength fields are this season).
Synthetic league: 8 squads drawn from genuine GW1 ownership (`selected` in round 1) under the real rules (100.0m,
2-5-5-3, 3 per club), held all season, captain = most-owned starter. Labelled synthetic; league outputs from historical
bundles are never evidence. Entry ids reuse the site's fixed ids so the page runs; names are synthetic.
"""
import ast, csv, datetime as dt, hashlib, json, os, random, sys, urllib.request
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HIST = os.path.join(ROOT, "backtest", "cache", "hist")
TPL = os.path.join(ROOT, "backtest", "cache", "http")  # current-season responses: used only as shape templates
VA = "https://raw.githubusercontent.com/vaastav/Fantasy-Premier-League/master/data/{s}/{f}"
ENTRY, LEAGUE, SEED = 1965328, 111899, 20250
GS_COLS = ["minutes", "starts", "goals_scored", "assists", "expected_goals", "expected_assists", "expected_goals_conceded",
           "clean_sheets", "goals_conceded", "saves", "bonus", "bps", "defensive_contribution", "clearances_blocks_interceptions",
           "recoveries", "tackles", "yellow_cards", "red_cards", "own_goals", "penalties_saved", "penalties_missed", "influence",
           "creativity", "threat", "total_points"]


def src(season, f):
    p = os.path.join(HIST, season, f)
    if not os.path.exists(p) or os.path.getsize(p) == 0:
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with urllib.request.urlopen(urllib.request.Request(VA.format(s=season, f=("gws/" if f == "merged_gw.csv" else "") + f),
                                                           headers={"User-Agent": "Mozilla/5.0"}), timeout=60) as r:
            open(p, "wb").write(r.read())
    with open(p, encoding="utf-8-sig", errors="replace") as fh:
        return list(csv.DictReader(fh))


def tpl(name):
    return json.load(open(os.path.join(TPL, name)))


def conv(v, like):
    """Convert a CSV string to the type the FPL API uses for that field (taken from a template value)."""
    if v is None or v == "":
        return "" if isinstance(like, str) else None
    if isinstance(like, bool):
        return v in ("True", "true", "1")
    if isinstance(like, int):
        try:
            return int(float(v))
        except ValueError:
            return None
    if isinstance(like, float):
        return float(v)
    if v in ("True", "False"):
        return v == "True"
    return v


def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return 0.0


def legal_squad(rng, pool, budget=1000):
    """Ownership-weighted draw of a legal 15 (2 GK, 5 DEF, 5 MID, 3 FWD, <=3 per club, cost <= budget)."""
    need = {1: 2, 2: 5, 3: 5, 4: 3}
    for _ in range(2000):
        picked, club, cost, left = [], defaultdict(int), 0, dict(need)
        order = sorted(pool, key=lambda p: -p["own"] * rng.random() ** 0.5)
        for p in order:
            t = p["t"]
            if left[t] == 0 or club[p["team"]] >= 3:
                continue
            slots_after = sum(left.values()) - 1
            if cost + p["cost"] + slots_after * 40 > budget:
                continue
            picked.append(p); club[p["team"]] += 1; cost += p["cost"]; left[t] -= 1
            if not sum(left.values()):
                return picked, budget - cost
    raise RuntimeError("no legal squad found")


def xi_of(squad):
    by = defaultdict(list)
    for p in sorted(squad, key=lambda p: -p["own"]):
        by[p["t"]].append(p)
    xi = [by[1][0]] + by[2][:3] + by[3][:2] + by[4][:1]
    rest = [p for p in sorted(squad, key=lambda p: -p["own"]) if p not in xi and p["t"] != 1]
    xi += rest[:4]
    bench = [by[1][1]] + [p for p in rest[4:]]
    return xi, bench


def build(season):
    out = os.path.join(HIST, season, "bt")
    http = os.path.join(out, "http")
    os.makedirs(http, exist_ok=True)
    mg, fx, tm, pr = (src(season, f) for f in ("merged_gw.csv", "fixtures.csv", "teams.csv", "players_raw.csv"))
    boot_t, fx_t, es_t = tpl("_api_bootstrap_static_"), tpl("_api_fixtures_"), tpl("_api_element_summary_100_")
    files = {}

    def put(rel, obj):
        b = json.dumps(obj, separators=(",", ":"), sort_keys=True).encode()
        open(os.path.join(out, rel), "wb").write(b)
        files[rel] = hashlib.sha256(b).hexdigest()

    # fixtures
    fxk = fx_t[0]
    fixtures = []
    for r in fx:
        f = {k: conv(r.get(k), fxk[k]) for k in fxk if k != "stats"}
        f["stats"] = ast.literal_eval(r["stats"]) if r.get("stats") else []
        f["event"] = int(r["event"]) if r.get("event") else None
        for k in ("team_h_score", "team_a_score"):
            f[k] = int(float(r[k])) if r.get(k) not in (None, "") else None
        fixtures.append(f)
    fixtures.sort(key=lambda f: f["id"])
    put("http/_api_fixtures_", fixtures)

    # events: deadline = first kick-off - 90 minutes (checked exact on 2026/27)
    first = defaultdict(list)
    for f in fixtures:
        if f["event"] and f["kickoff_time"]:
            first[f["event"]].append(f["kickoff_time"])
    ev_t = boot_t["events"][0]
    events = []
    for g in range(1, 39):
        dl = dt.datetime.fromisoformat(min(first[g]).replace("Z", "+00:00")) - dt.timedelta(minutes=90)
        e = {k: None for k in ev_t}
        e.update({"id": g, "name": f"Gameweek {g}", "deadline_time": dl.strftime("%Y-%m-%dT%H:%M:%SZ"), "deadline_time_epoch": int(dl.timestamp()),
                  "deadline_time_game_offset": 0, "finished": True, "data_checked": True, "is_previous": False, "is_current": False, "is_next": False,
                  "released": True, "can_enter": False, "can_manage": False, "chip_plays": [], "overrides": {"rules": {}, "scoring": {}, "element_types": [], "pick_multiplier": None},
                  "cup_leagues_created": False, "h2h_ko_matches_created": False, "transfers_made": 0, "ranked_count": 0})
        events.append(e)

    # teams: identity only; strength and table fields are end-of-season, so zeroed
    tk = boot_t["teams"][0]
    teams = []
    for r in tm:
        t = {k: conv(r.get(k), tk[k]) for k in tk}
        for k in ("strength", "strength_overall_home", "strength_overall_away", "strength_attack_home", "strength_attack_away",
                  "strength_defence_home", "strength_defence_away", "position", "points", "played", "win", "draw", "loss"):
            t[k] = 0
        t["form"] = None
        teams.append(t)

    # elements (AM = element_type 5 dropped)
    ek = boot_t["elements"][0]
    elements = []
    for r in pr:
        if r.get("element_type") == "5":
            continue
        e = {k: conv(r.get(k), ek[k]) for k in ek}
        e.update({"status": "a", "news": "", "news_added": None, "chance_of_playing_next_round": None, "chance_of_playing_this_round": None,
                  "ep_next": None, "ep_this": None, "penalties_order": None, "corners_and_indirect_freekicks_order": None, "direct_freekicks_order": None,
                  "penalties_text": "", "corners_and_indirect_freekicks_text": "", "direct_freekicks_text": "", "price_change_projections": None,
                  "price_change_calibrating": None, "price_change_hourly_rate": None, "price_change_locked_until": None})
        elements.append(e)
    elements.sort(key=lambda e: e["id"])
    ids = {e["id"] for e in elements}
    boot = {k: v for k, v in boot_t.items()}
    boot.update({"events": events, "teams": teams, "elements": elements, "total_players": 0})
    put("http/_api_bootstrap_static_", boot)

    # element-summary and gwstats
    hk = es_t["history"][0]
    hist = defaultdict(list)
    gs = defaultdict(dict)
    for r in mg:
        eid = int(r["element"])
        if eid not in ids or r.get("position") == "AM":
            continue
        h = {k: conv(r.get(k), hk[k]) for k in hk}
        for k in ("defensive_contribution", "clearances_blocks_interceptions", "recoveries", "tackles"):
            if r.get(k) in (None, ""):
                h[k] = 0
        hist[eid].append(h)
        if num(r["minutes"]) > 0:
            g = int(r["GW"]); row = gs[g].get(str(eid))
            vals = [num(r.get(c)) for c in GS_COLS]
            if row is None:
                gs[g][str(eid)] = vals + [[int(r["fixture"])]]
            else:
                for i, v in enumerate(vals):
                    row[i] += v
                row[25].append(int(r["fixture"]))
    for eid in sorted(ids):
        rows = sorted(hist.get(eid, []), key=lambda h: (h["round"], h["kickoff_time"] or "", h["fixture"]))
        put(f"http/_api_element_summary_{eid}_", {"history": rows, "fixtures": [], "history_past": []})
    for g in range(1, 39):
        els = {}
        for k, v in sorted(gs[g].items(), key=lambda kv: int(kv[0])):
            els[k] = [int(x) if float(x).is_integer() and i not in (4, 5, 6, 21, 22, 23) else round(x, 2) for i, x in enumerate(v[:25])] + [v[25]]
        put(f"gs{g}.json", {"gw": g, "final": True, "els": els})

    # synthetic league from genuine GW1 ownership
    r1 = {}
    for r in mg:
        if r["GW"] == "1" and r.get("position") != "AM" and int(r["element"]) in ids:
            r1[int(r["element"])] = r
    etype = {e["id"]: e["element_type"] for e in elements}
    pool = [{"id": i, "t": etype[i], "team": int(next(f["team_h"] if r["was_home"] == "True" else f["team_a"] for f in fixtures if f["id"] == int(r["fixture"]))),
             "cost": int(num(r["value"])), "own": num(r["selected"])} for i, r in sorted(r1.items())]
    rng = random.Random(SEED)
    pts = defaultdict(float)
    for g in range(1, 39):
        for k, v in gs[g].items():
            pts[(int(k), g)] = v[24]
    mgrs = []
    for n in range(8):
        sq, bank = legal_squad(rng, pool)
        xi, bench = xi_of(sq)
        cap = max(xi, key=lambda p: p["own"])
        vc = sorted(xi, key=lambda p: -p["own"])[1]
        mgrs.append({"entry": ENTRY if n == 0 else 900000 + n, "squad": xi + bench, "cap": cap["id"], "vc": vc["id"], "bank": bank})
    for g in range(1, 39):
        lp = {"gw": g, "finished": True, "managers": []}
        for m in mgrs:
            lp["managers"].append({"entry": m["entry"], "name": f"Synthetic manager {m['entry'] % 100}", "team": f"Synthetic squad {m['entry'] % 100}", "chip": None,
                                   "picks": [[p["id"], (2 if p["id"] == m["cap"] else 1) if i < 11 else 0] for i, p in enumerate(m["squad"])]})
        put(f"lp{g}.json", lp)
    standings = {"league": {"id": LEAGUE, "name": "Synthetic historical league", "admin_entry": ENTRY, "closed": True, "code_privacy": "p", "created": None,
                            "cup_league": None, "has_cup": False, "league_type": "x", "max_entries": None, "rank": None, "scoring": "c", "start_event": 1},
                 "standings": {"has_next": False, "page": 1, "results": []}, "last_updated_data": None, "new_entries": {"has_next": False, "page": 1, "results": []}}
    for m in mgrs:
        cur, tot = [], 0
        for g in range(1, 39):
            p = sum(pts[(x["id"], g)] * ((2 if x["id"] == m["cap"] else 1) if i < 11 else 0) for i, x in enumerate(m["squad"]))
            tot += p
            cur.append({"event": g, "points": int(p), "total_points": int(tot), "rank": None, "rank_sort": None, "overall_rank": None, "percentile_rank": None,
                        "overall_rank_percentage": None, "bank": m["bank"], "value": 1000 - m["bank"], "event_transfers": 0, "event_transfers_cost": 0, "points_on_bench": 0})
            put(f"http/_api_entry_{m['entry']}_event_{g}_picks_", {"active_chip": None, "automatic_subs": [], "entry_history": cur[-1],
                 "picks": [{"element": x["id"], "position": i + 1, "multiplier": (2 if x["id"] == m["cap"] else 1) if i < 11 else 0,
                            "is_captain": x["id"] == m["cap"], "is_vice_captain": x["id"] == m["vc"], "element_type": x["t"]} for i, x in enumerate(m["squad"])]})
        put(f"http/_api_entry_{m['entry']}_history_", {"current": cur, "past": [], "chips": []})
        put(f"http/_api_entry_{m['entry']}_transfers_", [])
        put(f"http/_api_entry_{m['entry']}_", {"id": m["entry"], "joined_time": None, "started_event": 1, "favourite_team": None, "player_first_name": "Synthetic",
             "player_last_name": f"manager {m['entry'] % 100}", "player_region_id": None, "player_region_name": None, "player_region_iso_code_short": None,
             "player_region_iso_code_long": None, "years_active": None, "current_event": 38, "leagues": {"classic": [{"id": LEAGUE, "name": "Synthetic historical league"}], "h2h": [], "cup": {}, "cup_matches": []},
             "name": f"Synthetic squad {m['entry'] % 100}", "name_change_blocked": False, "entered_events": list(range(1, 39)), "kit": None,
             "last_deadline_bank": m["bank"], "last_deadline_value": 1000 - m["bank"], "last_deadline_total_transfers": 0, "club_badge_src": None,
             "summary_overall_points": int(tot), "summary_event_points": 0, "summary_event_rank": None, "summary_overall_rank": None})
        standings["standings"]["results"].append({"club_badge_src": None, "entry": m["entry"], "entry_name": f"Synthetic squad {m['entry'] % 100}", "event_total": 0,
                                                  "last_rank": 1, "player_name": f"Synthetic manager {m['entry'] % 100}", "rank": 1, "rank_sort": 1, "total": int(tot)})
    put(f"http/_api_leagues_classic_{LEAGUE}_standings_", standings)

    man = {"season": season, "source": "vaastav/Fantasy-Premier-League data/" + season, "seed": SEED,
           "inputs_sha256": {f: hashlib.sha256(open(os.path.join(HIST, season, f), "rb").read()).hexdigest() for f in ("merged_gw.csv", "fixtures.csv", "teams.csv", "players_raw.csv")},
           "counts": {"elements": len(elements), "fixtures": len(fixtures), "element_summaries": len(ids), "gs_rows": {g: len(gs[g]) for g in range(1, 39)}},
           "files_sha256": dict(sorted(files.items()))}
    man["digest"] = hashlib.sha256(json.dumps(man["files_sha256"], sort_keys=True).encode()).hexdigest()
    json.dump(man, open(os.path.join(out, "import_manifest.json"), "w"), indent=1)
    print(season, "files", len(files), "digest", man["digest"][:16], "elements", len(elements), "fixtures", len(fixtures))
    return man


if __name__ == "__main__":
    for s in sys.argv[1:] or ["2024-25", "2025-26"]:
        build(s)
