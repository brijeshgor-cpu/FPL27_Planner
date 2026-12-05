# Backtest harness (FC27 Baseline v1)

`replay.cjs G` serves the **unchanged** baseline site with FPL data cut to what existed before gameweek G's deadline. It
then reads every player's projection, start chance and haul chance, plus the baseline's captain call on the XI actually
fielded in G. This is a point-in-time replay.

## How the data is cut
- **Season totals and form:** rebuilt from `/api/gwstats/1..G-1`.
- **Fixtures:** gameweeks G and later are marked unplayed.
- **Histories and picks:** manager histories, picks and transfers are cut at G-1, and so is each player's `element-summary`.
- **Calendar:** the browser clock is set to 3 hours before G's deadline.

## Not available historically, so withheld
These are withheld rather than guessed:
- bookmaker odds and scorer odds;
- FPL injury flags and news (every player is treated as fit);
- midweek matches;
- notes, learned calibration and strategy;
- Pick Team.

Some current values leak through: penalty order, FDR ratings, ownership and prices. None of these drives xP much.

## Running it
1. Fetch the stats and league picks into the script's directory:
   ```
   for g in $(seq 1 13); do
     curl -s https://fc27-planner.fc27-fpl.workers.dev/api/gwstats/$g -o gs$g.json
     curl -s https://fc27-planner.fc27-fpl.workers.dev/api/league-picks/111899/$g -o lp$g.json
   done
   ```
   Also fetch `recs.json` from `/api/recs`. Upstream responses are cached in `cache/`.
2. Build a harness copy of the site: `baseline/fc27-baseline-v1/index.html` with one debug line that exposes internals as
   `window.FC27X`. The baseline itself is never edited.
3. Replay each gameweek: `HTML=harness.html node replay.cjs G` for G = 5–13.
4. Score the results: `python3 ev.py`, `ev2.py`, `ev3.py`, `ev4.py`.

## Data splits
- **Tuning:** GW5–9 (GW2–9 for league parameters).
- **Validation:** GW10–13, used once.
- **Shadow:** GW14 onwards, live.

## Phase 1 performance data (from GW15)
`snapshot.cjs` replaces `replay.cjs` for new work: it runs every frozen build in `models/` on one recorded input bundle and
writes write-once files listed in `perf/manifest.jsonl`. Then `evaluate.py`, `validate.py` and `transfer_audit.py`.
See `docs/phase1-data-architecture.md`. The scheduled run is `weekly.sh`.
