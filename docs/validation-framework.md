# Historical validation framework (GW15)

Agreed with the independent reviewer (ChatGPT) and the owner at GW15. Status: **investigation done, framework
registered, nothing implemented in any model**. The live decision engine is unchanged.

Audit script: `backtest/hist_audit.py` → `perf/results/hist_audit.json`. Registry: `perf/registry/experiments.json`. Data-use
log: `perf/registry/data_use.jsonl`.

## 1. Data availability (verified GW15)

**Sources:**
- **Archive:** `vaastav/Fantasy-Premier-League` (public GitHub): `data/{season}/gws/merged_gw.csv` (one row per player per
  fixture, including 0-minute rows), `fixtures.csv`, `teams.csv` and `players_raw.csv` (an end-of-season snapshot).
- **Odds:** football-data.co.uk `mmz4281/{2425,2526}/E0.csv`.

| Input | 2024/25 | 2025/26 | Point-in-time? | Use |
|---|---|---|---|---|
| Minutes, starts (incl. 0-minute rows) | ✓ 27,605 rows, 804 players | ✓ 29,757 rows, 841 players | per match | yes |
| Goals, assists, xG, xA, xGI, xGC, saves, cards, bonus, BPS | ✓ | ✓ | per match | yes |
| Defensive contributions (CBI, tackles, recoveries, DC count) | ✗ | ✓ | per match | 2025/26 only |
| Price (`value`) | ✓ (varies for 516 players) | ✓ (600) | per round | yes |
| Ownership (`selected`), transfers in/out | ✓ (801) | ✓ (840) | per round | yes |
| Club at match time | ✓ via fixture + `was_home` | ✓ | per match | 0 mismatches with the `team` column |
| Fixtures, kick-offs, scores, double and blank gameweeks | ✓ (DGW 24, 25, 32, 33; BGW 15, 29, 34) | ✓ (DGW 26, 33, 36; BGW 31, 34) | yes | yes; deadline = first kick-off − 90 min (checked on 2026/27: exact for all 16 deadlines) |
| FDR | end-of-season values | end-of-season values | **no** | never: derived from earlier results, as in the clean backtest |
| Injury flags, news, chance of playing | ✗ (end-of-season snapshot only) | ✗ | no | none |
| Penalty and set-piece order | ✗ (end-of-season only) | ✗ | no | none |
| FPL's own `xP` column | ✓ | ✓ | timing unknown | never as an input; diagnostic at most |
| 1X2, over/under 2.5, Asian handicap odds (pre-closing and closing) | ✓ 380/380 | ✓ 380/380 (Pinnacle 210) | date-level only (section 3) | Exp-O, under the timing rule |
| Anytime goalscorer odds | ✗ | ✗ | – | none |
| Midweek cup and European minutes | not checked | not checked | – | unverified; ESPN only read live so far |
| FC27's squads, rivals' picks, the league | ✗ (FPL serves current-season picks only) | ✗ | – | historical decision tests are Simulated |

**Archive integrity:**
- complete for 38 gameweeks in both seasons;
- every fixture assigned to a gameweek;
- clubs consistent at match time;
- FPL's points rebuilt exactly from the stats (section 2).

The archive is third-party, so these checks are re-run on every import.

## 2. Scoring-rule compatibility

The points were rebuilt from each match's stats under each season's published rules (bonus taken as recorded):

| Season | Rules | Rows rebuilt exactly |
|---|---|---|
| 2024/25 | no defensive contributions; assistant manager chip (322 manager rows, dropped) | 27,282 of 27,283 (the one miss: −1 with 0 minutes, a booking on the bench) |
| 2025/26 | defensive contributions: +2 at 10 CBIT (DEF) or 12 CBIRT (MID/FWD) | 29,756 of 29,757 (the same kind of miss) |

- **The keeper goal value can't be checked:** no keeper scored in either season.
- **Assist and BPS changes in 2025/26 are data-level:** they're already in the recorded assists and bonus.
- **Each season is scored on its own actual points, under its own rules.** Nothing is converted between seasons.

The model needs no code change for 2024/25:
- `modelPts` builds defensive contribution points from `defensive_contribution_per_90`, which is 0 when the stat
  doesn't exist, so 2024/25 gets no defensive contribution points;
- the form part uses that season's own points.

**Where rules matter beyond projections:**
- chips (2024/25: one set plus the assistant manager chip; 2025/26 on: two sets, one per half);
- the rolling simulation's chip rules follow each season.

Models whose gain depends on defensive contributions can only show it in 2025/26.

## 3. Historical odds: timing rule

football-data.co.uk states that pre-closing odds are collected on **Friday afternoons for weekend games and Tuesday
afternoons for midweek games**. There is no per-row timestamp. The audit classifies each fixture by comparing its
collection date with the FPL deadline date (UK):

| | 2024/25 | 2025/26 |
|---|---|---|
| Collected a day or more before the deadline | 261 fixtures | 210 fixtures |
| Collected on the deadline day (Friday-evening openers, Tuesday deadlines): **unverified** | 108 | 163 |
| Collected after the deadline (rearranged midweek games inside a weekend round) | 11 | 7 |
| Gameweeks fully usable / partly / diagnostic only | 21 / 6 / 11 | 19 / 2 / 17 |
| Usable by split | train 21 | train 6 · validation 6 · sealed test 7 |

**Rules:**
- Pre-closing odds only, and only where every fixture of the gameweek was collected before the deadline date.
- Closing odds are never inputs.
- Unverified fixtures are diagnostic only.
- Pre-closing to closing moved the home-win probability by 2.1 points on average (90th percentile 4.4 points). Leakage
  would be modest, but it's real.
- "Before the deadline date" rests on the provider's stated schedule, not a timestamp. That's an **Assumption**, put to
  the reviewer.
- **Planned check:** once 2026/27 GW15 is final, compare football-data's 2026/27 pre-closing odds with the odds the
  Worker captured at known times in the live bundles.

## 4. Walk-forward design

**Periods (registry `periods`):**

| Period | Use | Gameweeks scored |
|---|---|---|
| 2024/25 GW1–38 | training and development | GW5–38 (34) |
| 2025/26 GW1–4 | warm-up (not scored) | – |
| 2025/26 GW5–19 | validation (approved GW15; was GW11–19) | 15 |
| 2025/26 GW20–38 | **sealed test** | 19 |
| 2023/24 → 2024/25 → 2025/26 | Exp-P's own prior chain | as above |
| 2026/27 clean backtest GW5–13 | development (already used repeatedly) | 9 |
| 2026/27 from GW15 | live shadow (stage 3) | growing |

**Rules:**
- **Inside every period the replay is walk-forward:** a model sees only data before each deadline. That covers its
  predefined learning (modelTune, Exp-M recalibration).
- **Scoring starts at GW5:** the evaluation pool needs 4 earlier gameweeks.
- **Learning loops that read stored advice are off historically:** `/api/calib`, `/api/rec` and news calls were never
  stored, so they're tested live only.
- **The sealed test:**
  - Architecture, hyperparameters, promotion criteria and evaluation code are frozen first, as a hashed model build and
    a tagged commit.
  - It's opened once per candidate version, with an entry in `data_use.jsonl`.
  - A candidate that fails can't be re-tuned and re-tested on it.
- **Boundaries:**
  - Isolated transfer windows are truncated at the period's last gameweek (a GW17 decision is judged on GW17–19 in
    validation).
  - The rolling simulation runs continuously, but points are credited to the period they're scored in. The squad that
    enters GW20 carries no test-period outcomes.
- **Validation-overfitting control:**
  - Every evaluation on validation or test data is logged, with the experiment version.
  - Results report how many looks the period has had.
  - After 3 versions of one experiment family have been checked on validation, the family needs the sealed test before
    any further validation-driven change.

## 5. Statistical limitations

- **Gameweeks are the unit of evidence.** Players, squads and managers in one gameweek share the same matches, so
  intervals resample whole gameweeks (and matches within them as a check). Validation has 9 gameweeks, about the
  power we have now: the xP MAE interval half-width is about 0.017. The sealed test has 19 (about 0.012).
- **Counter-proposal (open):** validation could be 2025/26 GW5–19 (15 gameweeks). GW1–10 adds little as training,
  because no current model fits parameters across seasons. Exp-P is the exception, and it can train on 2024/25 with
  2023/24 as its prior season.
- **Decision measures stay underpowered on one season of history.** On the clean backtest, line-up interval half-widths
  are about 0.7–5 points a week. Stage 2 uses 2024/25 plus validation, and pools both historical seasons once the sealed
  test is opened.
- **More squads in the rolling simulation reduce path noise, not outcome noise.** Every squad plays the same gameweeks,
  so beyond some number of squads the interval stops shrinking.
  - **Stopping rule:** double the squad count while the paired difference moves by more than 10% of its interval
    half-width.
  - We expect convergence well before 300–500 squads; the run will show it.
- **One season of each rule set.** Results on 2024/25 and 2025/26 may not carry over to 2026/27 (promoted clubs, rule
  changes). The live shadow is the check.
- **What history can't test:** injury and news handling, odds on the deadline day, anytime-scorer markets and midweek
  minutes. These remain live-only evidence.

## 6. Computational requirements (measured GW15)

**Measured:**
- One model on one gameweek bundle takes about 5 s (Playwright, 4 cores, 15 GB). That includes browser start-up.
- A bundle is about 0.4 MB compressed, and each model's snapshot about 30–36 KB.

**Estimates:**

| Job | Runs | Estimate |
|---|---|---|
| Historical forecasting replay, 2 seasons × 38 gameweeks × 5 models | 380 | about 30 min single-threaded, about 10 min on 4 workers; about 40 MB in `perf/` |
| One integrity or odds variant | +380 | the same again |
| Rolling simulation, 20–30 squads (development) | about 11,000 model runs | about 4 h on 4 workers |
| Rolling simulation, 100 squads | about 38,000 | about 13 h on 4 workers |
| Rolling simulation, 300–500 squads | 0.1–0.2 million | 40–65 h on 4 workers: not feasible without a change |

At ~5 s a run, 300–500 squads is infeasible. The fix is to compute each gameweek's projections once per model (they
don't depend on the squad) and run only the squad-specific plan per squad, in one long-lived browser page. That should
bring a run under 1 s; to be measured before committing to 100+ squads.

**Engineering for the import:** convert the archive into the FPL-shaped cache the existing rebuild already reads
(`BT_CACHE`): `bootstrap-static`, `fixtures`, `element-summary` per player and `gs{g}.json`. A synthetic entry and
league stand in for the squad, since no picks exist historically. Then reuse `snapshot.cjs backtest` and `derive` as
they are. New kinds: `hist-2425` and `hist-2526`, plus `-odds` variants for Exp-O.

## 7. Squad sampling for the rolling simulation

**Historical squads:** sampled from **genuine pre-deadline ownership** (`selected` at GW1, so template-like, as real
rivals are) under the real rules: £100m, 2-5-5-3, 3 per club. They're stratified so the sample is diverse in:
- budget left;
- formation;
- premium structure (0, 1 or 2 players over £10m);
- injury exposure;
- free transfers and chips (set by rule).

**FC27 and its real rivals** exist only in 2026/27. They join the forward live-shadow simulation from GW15, where real
squads, flags and news exist. Historically there's no FC27 squad to include.

## 8. Promotion framework (registry `promotion`)

- **Stage 1, forecasting:**
  - The experiment's registered primary measures, Holm-adjusted within the stage.
  - Outcomes: IMPROVED (interval excludes 0), PRACTICAL (and estimate ≥ threshold), CONFIRMED PRACTICAL (lower bound ≥
    threshold), NO DIFFERENCE, WORSE.
- **Stage 2, decisions:** tested only if stage 1 passes. Measures: line-up points and rolling-simulation net points. A
  decision threshold must be set before stage-2 results exist (owner).
- **Stage 3, live shadow:**
  - Forecasting experiments use non-inferiority:
    - PASS if the upper bound of the deterioration is below the margin;
    - FAIL if the deterioration is significant and beyond the margin;
    - otherwise INCONCLUSIVE.
  - No significant deterioration is never read as PASS.
  - Margins, set now and before any stage-3 test: half of each practical threshold (xP MAE 0.025, Spearman 0.01, start
    Brier 0.0025, minutes MAE 1.0, top-20 0.1, line-up 0.5 a week, captain 0.25 a week).
  - Experiments meant to improve mini-league strategy need superiority.
- **Multiplicity:**
  - Gatekeeping across stages, plus Holm within a stage's primaries.
  - Secondary measures are descriptive only.
  - No Bonferroni across correlated measures.
- **Never automatic:** promotion is the owner's decision.

## 9. Approved changes and the import (GW15, second review)

The reviewer's decisions, all recorded in `perf/registry/experiments.json`:
- **Validation** is 2025/26 GW5–19 (15 gameweeks), after a GW1–4 warm-up. GW20–38 stays the sealed test. Exp-P keeps its
  own prior chain: 2023/24 → 2024/25 → 2025/26.
- **Odds classes:** Verified (a genuine pre-deadline timestamp: live bundles from GW15), Assumed (the documented
  collection date precedes the deadline date) and Diagnostic. Assumed-odds results are always reported apart from
  verified live ones. Exp-O compares three arms: no odds, assumed odds and verified odds.
- **Margins:** half of each practical threshold. Line-up is 0.25 points a week, and net transfers 0.25 points a week
  are added.
- **Separate statuses:** forecasting, decisions and mini-league strategy are each PASS, FAIL or INCONCLUSIVE. Forecasting
  non-inferiority never stands in for the other two.
- **Live reviews:** at 3, 6, 10 and 15 live gameweeks. The first formal promotion review is at 6, and it's a review, not
  eligibility.
- **Version limit:** three validation-driven versions in one family trigger an independent methodological review (freeze,
  abandon or justify). Promising experiments are combined on development and validation data, so the sealed test is
  opened once, for one frozen combined candidate.

### The import (`backtest/hist_import.py`, `backtest/hist_runs.sh`)
- **Output:** an FPL-shaped cache per season in `backtest/cache/hist/{season}/bt/`, git-ignored and rebuilt from the
  archive. Every input bundle records every response, so `perf/` alone reproduces a run.
- **Determinism:** re-running gives identical bytes. The digest of all files is in `import_manifest.json` and in each
  bundle's `meta.import_digest`.
- **Replay:** `snapshot.cjs backtest --season S` writes kind `hist-YYYY` (raw: end-of-season FDR and set-piece order). It
  is only the source for `derive --kind hist-YYYY-clean`, which uses genuine price and ownership at the deadline, no
  set-piece order, and FDR from earlier results.
- **The frozen model builds run unchanged** on these bundles.
- **Cleared at import** (end-of-season values, not point-in-time):
  - status, news and chance of playing;
  - FPL's own projections;
  - set-piece order;
  - team strength and table fields.
- **Missing fields:**
  - past-season history per player (`history_past`: display only, not in projections);
  - odds, news, flags, notes and calibration (as in the current clean backtest).
- **Fixture assignment:** gameweek assignments are final ones. A postponed match moved into a double gameweek sits there
  even before it was announced. This is a minor point-in-time limit, listed and not corrected.
- **Synthetic league:** 8 squads drawn from genuine GW1 ownership let the page run. League outputs from past seasons are
  never evidence, so Exp-A isn't replayed historically.

**Guards:**
- `snapshot.cjs` refuses 2025/26 GW20–38 (replay, derive and rerun) without `--unseal <candidate>` and a logged sealed
  entry.
- `evaluate.py` scores past seasons only in `--season S --period P` mode:
  - against that season's own results (outcomes in `perf/results/outcomes-hist/{season}/`);
  - writing `perf/results/hist/{season}-{period}.json`;
  - logging the look in `data_use.jsonl`.
- The current-season evaluation, decisions, dashboard and backlog ignore `hist-*` kinds. Checked: current-season
  metrics are byte-identical apart from the timestamp.
- `validate.py` applies the leakage check to past-season bundles and checks the clean variants' prices against that
  season's histories.

### Squad realism (`backtest/squad_realism.py`)
Squads are drawn by sampling without replacement with weight ownership^a (genuine GW1 ownership), under £100m, 2-5-5-3
and 3 per club, then compared with the 29 real league squads at this season's GW1:

| GW1 squad structure | Real league | Plain ownership draw (first version) | a = 1.6, spend ≥ £99.0m |
|---|---|---|---|
| Premiums (£10m+) | 1.4 (SD 0.6) | 1.4 | 1.4 (0.5) |
| Squad cost | 997.4 (5.5) | 997.4 | 997.8 (3.6) |
| Clubs used | 9.3 (1.1) | 9.6 | 9.8 (1.2) |
| From the 30 most owned | **10.5 (1.4)** | **13.5** | 10.3 (1.5) |
| Players at £4.5m or less | 3.9 (1.5) | 4.7 | 4.0 (1.5) |

The first version was legal but too template-heavy. The calibrated one matches on every measure to within about half
an SD, with slightly more clubs.

**Limits:**
- It's calibrated on one mini-league, whose managers are more engaged than the average FPL manager.
- Ownership is FPL-wide.
- Behaviour after GW1 (transfers, hits, chips) comes from the engine being tested, not from real managers.

### First development replay: 2024/25 (GW5–38, 34 gameweeks, `hist-2425-clean`)
Frozen models only, with no model changed. This is an infrastructure check, logged in `data_use.jsonl`.

**Run quality:**
- 0 script errors and 0 missing responses.
- The integrity check passes: leakage cut, and prices checked against the season's histories.
- Reruns are byte-identical (GW10, two models).
- Timing: about 17 minutes single-threaded (raw rebuild plus three models on the clean bundle).

| Measure | Benchmark | Live model | Exp-S v0.2 | Exp-M v0.1 |
|---|---|---|---|---|
| xP MAE | 2.108 | 1.945 | 1.943 | **1.906** |
| Ranking (Spearman) | 0.349 | 0.440 | 0.440 | **0.453** |
| Start Brier | 0.196 | 0.194 | 0.194 | **0.180** |
| 60+ Brier | 0.188 | 0.192 | 0.192 | **0.176** |
| Minutes MAE | **25.5** | 26.3 | 26.3 | 26.0 |
| Minutes if starting (MAE) | 9.38 | **8.53** | 8.53 | 8.89 |
| Top-20 points per player | 4.04 | 4.86 | 4.85 | 4.87 |

**The live model vs the benchmark:**
- xP MAE −0.163 (−0.191 to −0.137);
- Spearman +0.091;
- top-20 +0.82 (+0.46 to +1.23);
- all significant and practical, and stronger than on this season's 9 gameweeks.

**Exp-M v0.1 vs the live model:**
- xP MAE −0.039 (−0.044 to −0.033): IMPROVED but **below the 0.05 threshold** (this season: −0.060).
- Start Brier −0.015 and 60+ Brier −0.016: PRACTICAL.
- Spearman +0.013: IMPROVED, below threshold.
- Minutes RMSE −1.6.
- Minutes if starting +0.36: **worse**, the same regular-starter loss as this season.
- The pattern replicates on a second season. The size of the xP gain doesn't fully.

**Exp-S v0.2:** −0.002, negligible.

### Minimum detectable improvement (decision measures)

**Method:**
- MDE = (1.645 + 0.842) × SD of the paired per-gameweek difference ÷ √n, for 90% two-sided intervals with 80% power.
- SDs come from this season's clean decision replay (9 gameweeks), so each is uncertain by about ±25%.
- Similar models (Exp-M vs the live model) differ in few weeks, which gives a small SD. Models that disagree more often
  have a larger one.

| Measure (points per gameweek) | Paired SD | 15 (validation) | 19 (sealed test) | 34 (2024/25) | 49 (dev + validation) |
|---|---|---|---|---|---|
| Line-up, similar models (Exp-M vs live, differ in 22% of weeks) | 1.33 | 0.86 | 0.76 | 0.57 | 0.47 |
| Line-up, more different (Exp-S vs live) | 2.99 | 1.92 | 1.71 | 1.28 | 1.06 |
| Line-up, model vs benchmark | 9.98 | 6.41 | 5.69 | 4.26 | 3.55 |
| Captain (Exp-S vs live, differ in 11% of weeks) | 2.67 | 1.71 | 1.52 | 1.14 | 0.95 |
| Transfers, that week's line-up effect (Exp-S vs live) | 3.38 | 2.17 | 1.93 | 1.44 | 1.20 |
| Transfers, that week's effect (Exp-M vs live) | 8.15 | 5.23 | 4.65 | 3.48 | 2.90 |

**What follows:**
- **Captain:** a 0.5-point gain needs about 175 gameweeks. Historical captain comparisons need many squads (the rolling
  simulation), not just more gameweeks. Different squads own different players, so they add partly independent captain
  decisions, but they share each week's outcomes.
- **Line-up non-inferiority at a 0.25 margin** needs about 175 gameweeks even for similar models. In the live shadow (6–15
  gameweeks) it will be **INCONCLUSIVE** unless the models pick the same XI almost every week.
- **Decision statuses will mostly be INCONCLUSIVE from live data.** Their evidence has to come from the historical
  rolling simulation.
