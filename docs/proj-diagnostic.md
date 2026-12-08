# Why does `proj` run high? (diagnostic `diag-proj-level`, review log R-12)

Registered 2026-12-08, before any result was computed (`perf/registry/experiments.json`, with one amendment that labels the
variants, made after the 2026/27 result and before the 2024/25 result). This is diagnosis only, and nothing on the site
changed. It is step 2 of the R-9 plan. Codex's combined candidate (A3) builds on it.

## Question
R-7 found that `proj` (the form and points-per-game half of xP) runs high on its own:
- 2026/27: +0.34 per player-gameweek;
- 2024/25: +0.15.

Which players carry that, and which part of `proj` causes it?

## Method
- **Model:** the frozen build `models/exp-m-v0.1/index.html`. Its `proj` is identical to the live site's.
- **Capture:** `backtest/proj_diag.cjs` re-runs that build on every clean input bundle, patched in memory only. For each
  player it records every input of the next gameweek's `proj`:
  - form, points per game, games (`gpN`), the form weight and the pull to the average (k);
  - the raw blend, the shrink target (regular starters' mean points per game) and the shrunk base;
  - the minutes scale: the recent average, expected minutes, minutes per appearance and `mf`;
  - the fixtures' difficulty factors, and availability × ban × competition.
- **Recompute:** `proj = (fixtures × min(base, 2) + max(0, base − 2) × Σ difficulty) × mf × availability`. The "as is"
  value equals the page's own `proj` exactly:
  - 0 difference in 2026/27, 2e-15 in 2024/25;
  - it matches the R-7 rows to their stored 6 decimals.
- **Pool, results and intervals:** R-7's rows, so the player pool is `evaluate.py`'s `pool_for` and the bootstrap is the
  same gameweek-cluster bootstrap (seed, 5,000 draws, 90%).
- **Data:**
  - 2026/27 clean backtest GW5–14: 3,027 player-weeks;
  - 2024/25 development GW5–38: 10,483 player-weeks;
  - no 2025/26 data was used.
- **Total xP view:** xP is linear in `proj` (R-7's split reconciles to 2e-6), so each variant's xP is
  xP + wP × (proj_variant − proj). This lets us score each variant on the measures the gates use: MAE, RMSE and bias.
  The paired MAE change has its own interval.

### Variants (one cause removed at a time)
| Variant | What changes | Status |
|---|---|---|
| `no_shrink` | base = raw (no pull to the average) | registered |
| `mins_recent` | minutes scale from the recent average only, not the larger of it and expected minutes | registered |
| `target_ppm` | pull towards the position's points per minute (everyone who played) × the player's own minutes per appearance, instead of regular starters' points per game | pre-specified in the scorer before any result, not in the registry entry |
| `club_game_rate` | points per club gameweek instead of per appearance; target the same rate for 450+ minute players; no minutes scale | pre-specified (as above) |
| `form0` | form weight 0 (points per game only) | exploratory (added after the 2026/27 result) |
| `ppm_recent` | `target_ppm` and `mins_recent` together | exploratory (as above) |

**Rule (registered):**
- A bucket is **off** when, for `proj` alone, its 90% interval excludes 0 in both seasons and |bias| ≥ 0.10.
- A cause is **supported** when its variant brings every off bucket within ±0.05 in both seasons and makes no other bucket
  off.

## Results

### Verdict under the registered rule: no single cause is supported
These buckets are off in both seasons:
- all players;
- under 40% of minutes, and 40–70%;
- under 40% of starts, and 40–70%;
- 1–4 and 5–9 appearances;
- points per game under 3;
- defenders and midfielders.

No variant clears all of them:
- `no_shrink` fixes three, but makes points per game 4.5–6 and 6+ off: +0.91/+0.85 and +2.14/+1.38.
- `target_ppm` gets close on most buckets, but leaves them between +0.05 and +0.25. It also makes points per game 4.5–6 off.

**Wording.** The rule is not loosened after the fact. "No cause supported" means no *single* removal explains the whole
pattern. It does not mean the pattern is unclear.

### Where the excess sits (`proj` alone, projected − actual, 2026/27 / 2024/25)
| Bucket | As is | `no_shrink` | `target_ppm` | `mins_recent` | `ppm_recent` |
|---|---|---|---|---|---|
| All | **+0.34 / +0.15** | −0.03 / +0.02 | +0.09 / +0.09 | +0.19 / +0.03 | −0.03 / −0.02 |
| Minutes under 40% | **+0.78 / +0.47** | −0.31 / −0.04 | −0.03 / +0.13 | +0.42 / +0.29 | −0.28 / −0.01 |
| Minutes 40–70% | **+0.51 / +0.17** | −0.05 / −0.02 | +0.13 / +0.08 | +0.31 / +0.02 | −0.04 / −0.07 |
| Minutes 70%+ | +0.07 / −0.05 | +0.10 / +0.10 | +0.12 / +0.09 | +0.03 / −0.12 | +0.08 / +0.01 |
| Points per game under 3 | **+0.48 / +0.24** | −0.54 / −0.19 | +0.03 / +0.09 | +0.28 / +0.10 | −0.12 / −0.03 |
| Points per game 4.5–6 | +0.30 / +0.22 | +0.91 / +0.85 | +0.34 / +0.36 | +0.22 / +0.09 | +0.27 / +0.23 |
| Points per game 6+ | +0.77 / +0.02 | +2.14 / +1.38 | +0.77 / +0.25 | +0.66 / −0.09 | +0.67 / +0.14 |
| GK | +0.03 / +0.25 | −0.03 / +0.23 | +0.01 / +0.27 | −0.01 / +0.17 | −0.03 / +0.19 |
| DEF | **+0.34 / +0.15** | +0.03 / +0.05 | +0.14 / +0.08 | +0.18 / +0.04 | +0.01 / −0.02 |
| MID | **+0.40 / +0.10** | −0.05 / −0.05 | +0.09 / +0.04 | +0.24 / −0.03 | −0.04 / −0.09 |
| FWD | +0.36 / +0.36 | −0.17 / +0.14 | +0.00 / +0.29 | +0.18 / +0.19 | −0.14 / +0.13 |

Bold rows are off in both seasons. Bucket sizes and every interval are in `perf/results/proj_diag.json`.

### What it shows
1. **The excess is in fringe players, not regulars.**
   - Players under 40% of minutes: +0.78 / +0.47.
   - Players with 70%+ of minutes: +0.07 / −0.05.
2. **The shrink target is the main lever.** `proj` pulls every player towards the points per game of *regular starters*,
   which lifts squad players and rotation risks.
   - Pulling towards the position's points per minute, scaled to the player's own minutes per appearance (`target_ppm`),
     takes the fringe from +0.78 / +0.47 to −0.03 / +0.13.
   - Removing the pull altogether (`no_shrink`) over-corrects the fringe in 2026/27 (−0.31). It also badly
     over-projects high scorers (+2.14 / +1.38 at 6+ points per game), because nothing pulls a hot streak back. So the
     pull is needed; its target is wrong.
3. **The minutes scale adds a little.** Taking the larger of the recent average and expected minutes lifts players.
   Using the recent average alone helps mostly in 2024/25.
4. **Form and points per club game aren't the cause.**
   - Form weight 0 changes nothing (±0.02).
   - Points per club gameweek makes things worse.
5. **Separate finding: high scorers aren't pulled back enough.** Points per game 4.5–6 runs +0.30 / +0.22 as is. It
   becomes off under `target_ppm` (+0.34 / +0.36), because that variant lowers the target for everyone. A fix should pull the
   top end harder. A larger k, or a target that doesn't fall for regular starters, are the obvious candidates. These are
   hypotheses, not tested here.
6. **Keepers in 2024/25 (+0.25)** aren't explained by any variant. R-7's saves finding applies to `modelPts`, not to `proj`.
   This one stays open.

### On total xP (what the gates judge)
| Variant | 2026/27 xP MAE change [90%] | RMSE | bias | 2024/25 xP MAE change [90%] | RMSE | bias |
|---|---|---|---|---|---|---|
| As is | (2.1298) | 2.8932 | +0.101 | (1.9062) | 2.7468 | +0.002 |
| `target_ppm` | −0.053 [−0.072, −0.034] | 2.8723 | −0.008 | −0.015 [−0.020, −0.010] | 2.7420 | −0.022 |
| `ppm_recent` | −0.063 [−0.079, −0.048] | 2.8809 | −0.060 | −0.029 [−0.035, −0.023] | 2.7438 | −0.065 |
| `no_shrink` | −0.053 [−0.076, −0.030] | 2.9059 | −0.059 | −0.021 [−0.026, −0.015] | 2.7486 | −0.049 |
| `mins_recent` | −0.018 [−0.023, −0.013] | 2.8992 | +0.035 | −0.017 [−0.019, −0.014] | 2.7475 | −0.046 |
| `club_game_rate` | +0.058 [+0.039, +0.076] | 2.9244 | +0.134 | +0.007 [−0.005, +0.019] | 2.7580 | −0.018 |
| `form0` | +0.002 | 2.8924 | +0.106 | +0.000 | 2.7462 | +0.004 |

The "as is" row (bias +0.1009 / +0.0016, 2024/25 RMSE 2.7468) reproduces R-7 and `evaluate.py` exactly.

xP is exactly linear in `proj`: `scoreCore` has no floor or cap after the blend. But this screen holds the tuned weights
(wP, k, form weight) at today's values. With a new target, `modelTune` will retune them, so A3 must run with the retune.

Against the R-6 gates, as a screen only (the decision checks and both-season reproduction come in A3):
- **`target_ppm` is the lead.**
  - MAE is better in both seasons, with the intervals excluding 0.
  - RMSE is better in both seasons.
  - Every position improves or holds: FWD −0.10 / −0.03, MID −0.06 / −0.02, DEF −0.04 / −0.01, GK ±0.00.
  - In 2026/27, |bias| falls from 0.101 to 0.008.
  - In 2024/25, |bias| grows from 0.0016 to 0.0218 (+0.0202). That is just over the 0.02 limit, so on its own it would
    narrowly fail the bias gate.
- **`no_shrink`** fails: RMSE is worse in both seasons.
- **`mins_recent` and `ppm_recent`** fail on 2024/25 bias (−0.046, −0.065).

**What this means for A3.** Every fix found so far lowers xP:
- `proj`'s target;
- saves (floor);
- cards.

Combined, they will overshoot negative in 2024/25 (R-7's combined candidate did: −0.077). The term that currently
offsets `proj`'s excess is the bps term (−0.07 / −0.12). R-7 left open whether it is a double count of `modelPts`'s own
bonus. So the combined candidate should test the bps term (off, or halved) as an arm alongside the `proj` fix. It should
not tune a level constant on the results.

## Suggested fix for A3 (a proposal for Codex to review, A2)
1. **Shrink target:** the position's points per minute (450+ minutes, or everyone who played; report both) × the player's own
   minutes per appearance.
   - This is `target_ppm`.
   - It is mechanical: no new constant, no tuning.
2. **Arms:**
   - baseline;
   - `target_ppm` alone;
   - saves;
   - cards;
   - combined;
   - combined + assists;
   - combined with the bps term off;
   - combined with the bps term halved.

   Each arm is registered before scoring, with **one named primary candidate**. The others are sensitivity arms, and none
   can be promoted instead of it without a new registration. The suggested primary pool is everyone who played (the one
   screened here).
3. **Calibration:** `calFactor` reset for the positions that move (defenders, midfielders, forwards; keepers if saves are in).
4. **Not now:**
   - `no_shrink` (worse RMSE, and it inflates high scorers);
   - `club_game_rate`;
   - `form0`;
   - pulling high scorers back harder (point 5): a separate hypothesis, to register on its own.

## Reproduce
```bash
node backtest/proj_diag.cjs --kind backtest-clean
node backtest/proj_diag.cjs --kind hist-2425-clean
python3 backtest/proj_diag.py         # -> perf/results/proj_diag.json
```
The scorer needs R-7's rows (`perf/results/xp_components/*.json.gz`, from `backtest/xp_components.cjs`) and the outcome
files used by `evaluate.py`. Captures are written to `perf/results/proj_diag/{kind}.json.gz`.
