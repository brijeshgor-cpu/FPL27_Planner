# xP broken into its parts (diagnostic `diag-xp-components`, review log R-7)

Registered 2026-12-08, before any result was computed (`perf/registry/experiments.json`). Diagnosis only: nothing on the
site changed. Any fix below goes through `docs/auto-promotion.md` like any other projection change.

## Question
The live model's next-gameweek xP ran **+0.10 points per player-gameweek** too high on the 2026/27 clean backtest. Which
parts of xP carry that, and are they wrong in 2024/25 too?

## Method
- **Model:** the frozen build `models/exp-m-v0.1/index.html`. Its `scoreCore`, `modelPts` and `proj` are byte-identical to
  the live site's, so the result describes the live model.
- **Capture:** `backtest/xp_components.cjs` re-runs that build on every saved clean input bundle. The page is patched in
  memory only (the model file and `perf/snapshots` are never written). It records every term of each player's
  next-gameweek xP.
- **Actuals:** rebuilt from FPL's final per-gameweek stats under each season's rules (2024/25 had no defensive
  contribution points, and a keeper's goal scored 6). Sources:
  - stats recorded in a later saved bundle;
  - 2026/27 GW14: fetched once, final, and saved to `perf/results/xp_components/actuals/` (sha256 in the rows file);
  - 2024/25 GW38: the deterministic import cache.
- **Double gameweeks:** FPL's gameweek stats are summed over both matches, so per-match thresholds (60 minutes, clean
  sheet, saves ÷ 3, conceded ÷ 2) can't be rebuilt. Those rows (113 in 2024/25, none in 2026/27) stay in the total-xP view
  and are left out of the part view (R-7 review, item 2).
- **Hard checks:** the run stops if any check below fails. The snapshot compared must be the one made from the same bundle,
  with the same players (R-7 review, item 1).
- **Scope:** the clean bundles carry no live odds, so this diagnoses the no-odds scoring path. The odds path (BL-11) needs
  its own test.
- **Pool and intervals:** the same player pool as `evaluate.py` (`pool_for`), and its gameweek-cluster bootstrap settings
  (seed, 5,000 draws, 90%).
- **Data:**
  - 2026/27 clean backtest GW5–14: 3,027 player-weeks;
  - 2024/25 development GW5–38: 10,483 player-weeks.
  - No 2025/26 data was read.

### The split (exact)
xP − points = (1 − wP)(M − points) + wP(P − points) + extras, where:
- M = `modelPts`, the scoring rules applied to xG, xA, clean sheets and so on;
- P = `proj`, form and points per game;
- wP = the blend weight given to the points record (tuned each gameweek: 0.37–0.52 in 2026/27, 0.28–0.45 in 2024/25);
- extras = `scoreCore`'s goal-gap, bps and price terms.

`modelPts` is split further into:
- appearance, goals, assists, clean sheet, defensive contribution, saves, bonus and goals conceded;
- the actual "other": cards, own goals and penalties, which `modelPts` doesn't project, plus the per-match rounding of a
  double gameweek.

## Checks (all passed)
| Check | 2026/27 | 2024/25 |
|---|---|---|
| Captured xP = the model's own `gp1` | exact | exact |
| Captured xP = the saved snapshot's xp (same bundle, same players, at its stored 3 decimals) | exact | exact |
| Parts add up to `modelPts` | 2e-15 | 3e-15 |
| Rebuilt actual points = FPL's total points (every row with 0 or 1 fixture) | 6,716 of 6,716 | 24,233 of 24,233 |
| The split adds up to the xP bias | 2e-6 | 2e-6 |
| Total xP bias matches an independent figure | +0.101 vs `evaluate.py` +0.1009 | +0.002 vs +0.0016 (mean of the saved exp-m-v0.1 snapshots' xp − points over the same pool; `evaluate.py` has no exp-m row for 2024/25) |

The backtest has no saved calibration, news or notes, so the multipliers are 1 here. The live site's position
calibration (`calFactor`) may already offset part of what follows.

## Results (projected − actual, points per player-gameweek, 90% interval)

### Where the total comes from (all positions)
| Term | 2026/27 | 2024/25 | Verdict |
|---|---|---|---|
| **xP total** | +0.101 [−0.037, +0.227] | +0.002 [−0.036, +0.038] | ok |
| from `modelPts` (weighted) | +0.042 | +0.063 [+0.040, +0.086] | watch |
| from `proj` (weighted) | **+0.149** [+0.079, +0.221] | **+0.061** [+0.043, +0.079] | **off** |
| bps term (an adjustment, no actual) | −0.072 | −0.121 | see below |
| price term | −0.021 | 0.000 | – |
| `proj` on its own | **+0.344** [+0.189, +0.504] | **+0.154** [+0.110, +0.199] | **off** |
| `modelPts` on its own | +0.071 [−0.076, +0.180] | +0.102 [+0.064, +0.139] | watch |

So most of 2026/27's +0.10 comes from the points-record half (`proj`), which runs high in both seasons. It is high for
every outfield position (2026/27: DEF +0.34, MID +0.40, FWD +0.36).

The bps term isn't a part with an actual counterpart: its row is simply its average effect. It **lowers** xP, mainly for
keepers and defenders (−0.12 to −0.21), and currently offsets much of `proj`'s excess. But `modelPts`'s own bonus part is
already about right (+0.016), so the bps term is a second, unexplained bonus adjustment. Its apparent usefulness may be a
double count masked by `proj`'s inflation. **Hypothesis open:** re-test it after fix 4. Removing it alone now would make xP
worse.

### Parts of `modelPts` that are off (both seasons, same sign, interval excludes 0, size ≥ 0.03)
These are screening results: many parts × positions were compared, so each must be confirmed by its own forecast experiment
before any change. No part reversed sign between the seasons.
| Part | Position | 2026/27 | 2024/25 | Likely cause |
|---|---|---|---|---|
| Saves | GK | +0.287 [+0.206, +0.368] | +0.358 [+0.320, +0.398] | `modelPts` uses saves/3, but FPL pays floor(saves/3) per match: a keeper making 4 saves projects 1.33 and scores 1 |
| Cards, own goals, penalties (not projected) | DEF, MID, FWD | +0.16, +0.15, +0.11 | +0.14, +0.14, +0.11 | yellow cards are never subtracted |
| Assists | FWD | −0.187 [−0.279, −0.106] | −0.133 [−0.185, −0.080] | FPL awards more assists than xA (rebounds, fouls won, deflections) |
| Goals | DEF | +0.109 [+0.040, +0.173] | +0.037 [+0.006, +0.068] | defenders' goals projected too high |
| Appearance | GK, MID | −0.130, −0.094 | −0.042, −0.032 | the chance of playing (and of 60+ minutes) is too low for players in the pool; check against Exp-M's start calibration |

**Watch** (off in one season only, or under the size):
- assists for defenders and midfielders (off overall: −0.055 · −0.046);
- appearance points for defenders, and overall (−0.080 · −0.024);
- midfielders' clean sheets (slightly low);
- defensive contribution over-projected for midfielders in 2026/27 (+0.07; there is no 2024/25 equivalent);
- bonus for keepers and forwards (2024/25 only).

## What this means for FC27
- **Keepers:** projected about 0.3 points a week too high from saves alone. That inflates keepers in transfers, the bench
  order and the Free Hit squad.
- **Forwards:** short of about 0.15 assist points a week, partly offset by the cards term. Their ranking against
  midfielders is affected.
- **The `proj` half** lifts every outfield player by about 0.1–0.4 points. The levels between positions move, so the
  order changes too, not only the totals.

## Live calibration interacts with these fixes
The backtest ran with every multiplier at 1. The live site applies a learned position factor (`/api/calib`, read
2026-12-08; learned from GW12–13 against the old model's errors). The raw factors are below, applied as
1 + (f − 1) × k/(k + 4) with k = 2 gameweeks, so about a third of each:

| | GK | DEF | MID | FWD |
|---|---|---|---|---|
| Learned f | 0.923 | 0.924 | 0.944 | 0.850 |
| Applied now | 0.974 | 0.975 | 0.981 | 0.950 |

A fix that moves a position's level then meets a factor learned for the old level:
- a saves fix lowers keepers, and the keeper factor lowers them again;
- an assist fix raises forwards, and the forward factor (−5%) pulls them back.

So each fix must say how `calFactor` is reset or relearned for the positions it moves. The backtest gates can't see this.

## Proposed fixes (to test under `docs/auto-promotion.md`; none is live)
1. **Saves:** use the expected value of floor(S/3), with S ~ Poisson(saves per match), instead of S/3. Mechanical, with
   no tuning.
2. **Cards:** subtract expected card points: the player's yellow and red rate per 90, shrunk to his position, × minutes
   share. Own goals and penalty misses at their position rates.
3. **Assists:** scale xA by FPL assists ÷ xA per position, learned only from earlier gameweeks (walk-forward).
4. **`proj` level:** find why form and points per game run high. The first step is to split `proj`'s bias by season
   minutes or games played. `proj` shrinks towards the position average of *regular starters*, so fringe players are pulled up
   towards starters' points per game. The pull to the average is 16 games late in both seasons, so it doesn't explain why
   2026/27 runs higher than 2024/25. Other candidates: points per game counts only appearances, and the minutes scale. Then
   fix the shrink target, or recalibrate the level.
   **Done (R-12, `docs/proj-diagnostic.md`):** the excess sits in fringe players. The shrink target (regular starters'
   points per game) is the main lever; `target_ppm` is the lead for A3.
5. **bps term:** re-test after fixes 1–4. With the inflation removed, it may then over-correct.

Each fix must pass the gates in both clean seasons: MAE better with the interval excluding 0, RMSE not worse, |bias| no more
than 0.02 larger, and captain and XI points no worse than 0.1 a gameweek.

## Reproduce
```bash
node backtest/xp_components.cjs --kind backtest-clean
node backtest/xp_components.cjs --kind hist-2425-clean
python3 backtest/xp_components.py            # -> perf/results/xp_components.json
```
Rows: `perf/results/xp_components/{kind}.json.gz`. The hist run needs the 2024/25 import cache only for GW38's results
(`backtest/hist_import.py`).
