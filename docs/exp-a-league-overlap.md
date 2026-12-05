# Exp-A: overlap-aware league simulation. Results and recommendation

December 2026, after GW13 (GW14 in progress). **Not deployed.** The code is on the development branch behind a flag
(`?exp=ov`, or store `simModel` = `ov`). With the flag off, the site behaves exactly as FC27 Baseline v1. The site checks
passed with the flag off, and the replay confirmed identical projections and captains.

**Recommendation: REFINE** (reasons in §8).

---

## 1. What changed, and what didn't
- **New file:** `site/src/js/12b-league-ov.js`.
- **Four one-line hooks**, each returning early only when the flag is on and the fit exists:
  - `titleSim` (10), so Rivals' chances of winning;
  - `simMe`, `leagueForMoves` and `leagueForCaptains` (13), so league chances on transfer plans and the captain "League view".
- **One Season → Learning panel** (`#ovShadow`), drawn only with the flag: both models side by side.
- **Unchanged:** `expertScore`, minutes, captain choice, transfer selection, bench and chips. `leagueForMoves` only labels
  the plans ("Best for the league"); it never chooses the transfer. **Means are untouched:** Exp-A takes `simBase`'s
  means and changes only the spread and correlation.

## 2. The model

### Weekly score
Manager i's weekly score is `s_i = Σ_p w_ip·X_p + ε_i`, where:

| Symbol | Meaning | Source |
|---|---|---|
| w_ip | multiplier on player p (0 bench, 1, 2 captain, 3 Triple Captain) | the manager's latest public picks (`squadOf`), at most a week old |
| X_p | player p's weekly points, shared by all his owners: N(μ_p, k·v_p) | — |
| v_p | p's weekly points variance from his appearances (minutes > 0), shrunk to the pool variance V0: (n·var + m·V0)/(n + m) | `/api/gwstats` |
| ε_i | the manager's own noise (automatic subs, hits, timing): N(0, c/2) | — |

So `Var(s_i − s_j) = k·Σ_p (w_ip − w_jp)²·v_p + c`.

### Over h weeks
- **Squad drift:** a manager keeps a share `a_t = d^(t+1)` of today's players, so a shared player is still shared with
  chance a_t². Week t's covariance is `a_t²·C + (1 − a_t²)·X`:
  - C is the one-week matrix above;
  - X is the league's typical covariance (average variance on the diagonal, average covariance off it).

  It's a mix of two positive semi-definite matrices, so it stays valid.
- **Persistence** (runs of good or bad weeks): the sum is scaled by `1 + (h − 1)·ρ`.
- **Drawing outcomes:** draws use a Cholesky factor of the 29 × 29 covariance, 8,000 draws with a fixed seed.
- **Chase option:** the baseline Assumption is carried over: your variance ×1.35², and −0.4 points a week (already in
  `simBase`).
- **Moves and captains:** your weights change (−mult for the player sold and +mult for the one bought, for 5 weeks; the
  captain ±1 for 1 week). These real ownership weights replace the baseline's assumed spread `1.5 + 0.6·xP` and its
  league-ownership formula.

### Parameters (all fitted on finished gameweeks before the deadline)
| Parameter | Method | Latest fit (GW1–13) | Walk-forward range (fits before GW5…GW13) |
|---|---|---|---|
| k | Gaussian maximum likelihood on weekly pair gaps (grid, then a fine grid) | 1.35 | 2.10 → 1.43 |
| c | same | 16 | 0 – 16 (often at the boundary 0) |
| ρ | (4-week block variance ÷ 4 × weekly − 1)/3 | 0.084 | 0.046 – 0.137 |
| d | (share of the 15 kept 4 GWs later)^¼ | 0.894 | 0.85 – 0.90 (default 0.9 before enough data) |
| m | choice of 2/4/8 on the validation origins | 4 (pre-registered; validation slightly preferred 8, §5) | — |

Notes on the fits:
- k > 1 means the shared-player effect is larger than player variance alone explains. Team-mates' correlation, which
  isn't modelled separately, ends up in k.
- **Robustness:** a manager with no picks gets the league's typical row; if the fit fails (under 4 finished gameweeks or
  missing data), the baseline is used.

### Data sources
- `/api/league-picks/{league}/{gw}`: every manager's picks for GW1–13.
- `/api/gwstats/{gw}`: each player's points and minutes.
- Manager histories: actual league totals, which are the target.

Nothing was estimated or invented. Past injury flags and bookmaker odds weren't stored, so the replay has none (as before).

## 3. Backtest design
- **Point-in-time replay** (`backtest/replay-ov.cjs`) of the experimental build for origins G = 5…13. The site sees data
  only up to G−1: totals, histories, picks and player stats; the clock is 3 hours before the deadline; and Exp-A is fitted
  inside the page on GW < G.
- **Horizons:** h = 1, 2, 4, 8 weeks, and to GW13, where the actual totals exist (35 origin × horizon cases).
- **Splits:**
  - **Training:** each origin's own past (walk-forward fit).
  - **Validation:** origins GW5–8, used to choose m and the structural variants.
  - **Test:** origins GW9–13.
  - Disclosure: a preliminary weekly check before this work had already looked at GW10–13 (one weekly log-likelihood,
    m = 4 fixed then), and the squad-drift formula was corrected after a sanity check on live data (it had made every squad
    converge to the template). Neither used test results to tune, but the test set isn't perfectly untouched.
- **Comparison models:**
  - `base` (Baseline v1);
  - `m4` (Exp-A);
  - **`flat`**, a control: fitted independent spreads with the same ρ but no overlap. It tests whether any gain comes from
    counting shared players or just from re-fitting the spread.
  - Validation also covered m2, m8, no drift (d = 1) and no persistence (ρ = 0).
- **Metrics:**
  - log score of every pair's points gap (406 pairs a case);
  - the same for **your gaps to the top 6** (the decisions that matter);
  - Brier score of who's ahead;
  - 50% and 80% interval coverage;
  - log loss for the actual leader;
  - Brier score for top-6 membership;
  - log score of your actual rank.
- **Uncertainty:** paired bootstrap over the 5 test origins.
- **Gameweek types:** GW1–13 had **no blank or double gameweeks** (all 10 fixtures, no team twice: Fact), so those can't
  be tested. There were post-international-break weeks (GW6, GW11) and one midweek gameweek (GW13, 4 days after GW12).
  GW14 (3 days) isn't finished.

## 4. Unchanged by design (verified)
| Area | Result |
|---|---|
| Expected points accuracy | identical: max difference 0.0000 across 677 players × 9 replayed gameweeks |
| Starting and minutes accuracy | identical (same check) |
| Captaincy decisions | identical captain in all 9 gameweeks (Exp-A changes only the "League view" text) |
| Transfer decisions and net points | identical moves, so a net gain of 0. Only the "Best for the league" label on the 4 plans can change |

## 5. League-chance results

**Validation (origins GW5–8, 17 cases).** Higher log score is better; lower Brier score and log loss are better.

| Model | Pair log score | Your gaps to the top 6 | 80% coverage | Leader log loss | Top-6 Brier |
|---|---|---|---|---|---|
| base | −4.898 | −4.912 | 0.89 | 1.647 | 0.0837 |
| flat | −4.882 | −4.884 | 0.88 | 1.647 | 0.0832 |
| m4 | −4.892 | −4.816 | 0.89 | 1.780 | 0.0833 |
| m8 | −4.885 | −4.812 | 0.88 | 1.768 | 0.0834 |
| no drift | −4.890 | −4.767 | 0.88 | 1.933 | 0.0846 |
| no persistence | **−4.868** | −4.820 | 0.83 | 1.732 | 0.0836 |

The pre-set selection rule (best pair log score) picks "no persistence", but that variant is worse on your own gaps in
the test (below). The differences between variants are a few hundredths, within noise.

**Test (origins GW9–13, 13 cases):**

| Model | Pair log score | Your gaps to the top 6 | Brier | 80% coverage | Leader log loss | Top-6 Brier | Your-rank log loss |
|---|---|---|---|---|---|---|---|
| base | −4.533 | −4.611 | 0.0619 | 0.89 | 0.732 | 0.0582 | 2.051 |
| flat (control) | **−4.507** | **−4.603** | 0.0614 | 0.86 | 0.721 | 0.0581 | 2.034 |
| **m4 (Exp-A)** | −4.509 | −4.608 | **0.0611** | 0.85 | 0.703 | 0.0583 | **2.007** |
| no persistence | −4.507 | −4.627 | 0.0611 | 0.83 | **0.693** | 0.0587 | 2.010 |

**Exp-A against the baseline** (paired over test origins; 90% bootstrap interval):

| Metric | Change | Interval | Origins better |
|---|---|---|---|
| Pair log score | **+0.024 (better)** | [+0.016, +0.033] | 5/5 |
| Your gaps to the top 6 | +0.005 | [−0.116, +0.116] | 3/5 |
| Pairwise Brier | −1.1% (better) | excludes 0 | 5/5 |
| Leader log loss | −3.4% (better) | includes 0 | 4/5 |
| Top-6 Brier | +0.3% (worse) | includes 0 | 2/5 |
| Your-rank log loss | −2.1% (better) | includes 0 | 3/5 |

**By how much two managers share (test):**

| Overlap | Pairs | base | flat | **m4** |
|---|---|---|---|---|
| 60%+ (like you and the leader) | 561 | −4.471 (80%: 0.91) | −4.437 (0.89) | **−4.399 (0.82)** |
| 40–60% | 2,907 | −4.546 (0.89) | −4.521 (0.86) | **−4.512 (0.84)** |
| Under 40% | 1,810 | −4.533 (0.89) | **−4.507** (0.86) | −4.539 (0.88) |

**One week ahead (pair / your gaps):**
- Exp-A beats the baseline in 7 of 9 origins on pairs and 7 of 9 on your gaps.
- It loses on your gaps in GW10 and GW12.
- Post-break weeks: GW6 and GW11 are both better.
- Midweek GW13: better on your gaps, but the flat control is better on pairs.

**What this means:**
1. **Most of the gain against the baseline is a spread correction, not the overlap.** The baseline's 80% intervals hold
   the outcome 89% of the time (too wide: the untested 2.5-a-week skill term plus 4-week block SD). The flat control,
   which only re-fits the spread, gets **all** of Exp-A's pairwise gain (+0.026 against +0.024).
2. **The overlap does what it should where it matters.** For pairs sharing 60%+ of their XI, which includes you and the
   leader, Exp-A is clearly best and its coverage (0.82) is close to the 0.80 target. For low-overlap pairs it's worse
   than the flat control and too wide: one k scales shared and unshared players alike.
3. **Season-long chances (GW38) can't be tested:** one league, one season, 13 gameweeks played.

## 6. Stress tests (live data, GW14, steady option)
| Scenario | Baseline: your win / top 6 / leader | Exp-A: your win / top 6 / leader |
|---|---|---|
| Current | 7.8% / 76.4% / 77% | 9.1% / 70.2% / 67% |
| Injury to a shared template player (Haaland, in 26 of 29 XIs) | 7.7 / 76.6 / 77 | 9.0 / 70.5 / 66 |
| Injury to the leader's best differential (B. Fernandes) | 8.1 / 76.7 / 76 | 9.4 / 70.5 / 66 |
| Injury to your best differential (Barnes) | 7.6 / 76.3 / 78 | 8.8 / 70.1 / 68 |
| Heavy rotation (all player variance ×1.5) | unchanged | 10.1 / 63.1 / 55 |
| Squad churn up (weekly retention 0.75) | unchanged | 9.5 / 69.7 / 66 |
| No churn (retention 1.0) | unchanged | 5.5 / 77.3 / 72 |
| Tactical shift (k −25%) | unchanged | 8.0 / 75.5 / 75 |
| **Persistence ρ = 0** | unchanged | **3.3 / 88.8 / 93** |
| **Persistence ρ × 2** | unchanged | **10.3 / 61.1 / 52** |
| Leader's picks missing | 7.7 / 76.4 / 77 | 9.3 / 70.5 / 68 (fallback works) |
| Over-performers' variance ×0.6 (6 players 2+ goals above xG) | unchanged | 9.0 / 70.7 / 67 |
| Fit unavailable | 7.8 / 76.4 / 77 | 7.8 / 76.4 / 77 (falls back to the baseline) |

What the stress tests show:
- **Injuries behave sensibly.** A shared player's injury changes nothing in either model; differentials move the chances
  in the right direction. These effects come through the shared means (`gp5`), not the new spread.
- **Returning players:** a player with few appearances gets a variance pulled towards the pool's (m = 4). Their extra
  minutes risk isn't in v_p (appearances only), which is a known gap.
- **Unexpected tactical changes:** not modelled. The variance comes from history, and k −25% moves your title chance by about 1 point.
- **The main weakness is persistence ρ.** It's fitted from 3 four-week blocks at 0.070, with a 90% bootstrap interval
  [0.013, 0.130] over managers. Within that interval your title chance runs from about 4% to about 10%, and your top-6
  chance from about 85% to about 63%. The season-long numbers depend on ρ more than on the overlap. The baseline has the
  same problem through its untested skill term (2.5 a week).

## 7. Decisions affected (replay GW5–13)
- **Chase or Steady:** same advice in 8 of 9 weeks (GW5: Steady → Chase).
  - **But Exp-A inflates the chase benefit.** For example, GW13: chasing lifts your title chance from 7.5% to 14.4%, against
    6.9% to 8.4% in the baseline.
  - The cause: the carried-over Assumption (your variance ×1.35²) adds noise that isn't shared with the leader, and in a
    correlated model that's exactly what closes gaps.
  - The real ways to add it (differentials, captain) cost xP the model doesn't charge here. **This is a weakness
    introduced:** it could push towards reckless chasing.
- **Captain "League view":** same order of options. Exp-A sometimes adds "Best for the league" (GW7, GW10) on differences
  of 0.1–0.3 percentage points. With 3,000 draws and the Cholesky factor changing per option, that's **within simulation
  noise**, so these labels are **worse** (false precision).
- **Better:**
  - The view says outright when a captain is shared: Haaland is in 26 of 29 XIs, so he gains nothing on the leader.
  - Gap forecasts to the leader are tighter and still well calibrated one week ahead. For example, from GW11 the gap was
    74, the forecast 78 ± 12.5 (Exp-A) against ± 19.3 (baseline), and the actual result 75. From GW8: 38 ± 11.1 against
    ± 21.8; actual 31.
- **Worse:** GW10 and GW12, one week ahead: your gaps were scored worse than by the baseline (log score −4.53 against
  −4.33; −4.74 against −4.50). From GW9 over 5 weeks: the leader went 34 points further clear than forecast, at z 0.68
  against 0.54 in the baseline.

## 8. Challenging the findings
- **Overfitting:** only 3 fitted parameters and about 5,000 pair-weeks, so overfitting is low. But k drifts from 2.1 to
  1.4 as data accumulates (criterion 4 of the proposal, ±25%, fails: −20% from GW8 to GW13 but −32% from GW5), and c sits
  at its boundary of 0 in 4 of 9 fits.
- **Hindsight:** the drift correction and m were set without test results, and every input is point-in-time. The test set
  overlapped a preliminary check (disclosed above).
- **Random variance:** pair-weeks aren't independent: 406 pairs share the same 29 managers and the same weeks. The honest
  sample is 5 test origins. Only the pairwise log score and Brier score clear that bar, and **the flat control matches
  them**, so they can't be credited to the overlap.
- **Against the proposal's success criteria:**
  1. Validation log-likelihood better, interval excluding 0: **met** for pairs, **not met** for your gaps.
  2. Better in at least 6 of 9 weeks: **met** one week ahead (7/9). Shadow GW14–17 is not yet run.
  3. 80% coverage between 72% and 88%: **met** (0.85 test).
  4. Stable parameters: **not met.**
  5. No projection change: **met.**

**REFINE.** The overlap effect is real and helps exactly where your title race sits (high-overlap pairs). But the overall
gain against the baseline is matched by a simpler spread re-fit. The season-long numbers depend on a weakly estimated ρ,
and the change introduces two weaknesses: an inflated chase benefit, and noise-level "Best for the league" labels.

## 9. Refinements before re-testing (each judged on the same origins and the GW14–17 shadow)
1. **Separate the spread fix from the overlap:** fit the baseline's variance level (the flat control) as its own
   candidate. It's simpler and gets the pairwise gain.
2. **Split k into shared and unshared parts** (k_s, k_u) to fix the low-overlap pairs. One extra parameter.
3. **Carry ρ's uncertainty:** draw ρ from its bootstrap distribution in each simulation, instead of one point value.
   Season chances then show their real width.
4. **Replace the chase rule** (variance ×1.35²) with the actual differential moves and their xP cost, or show chase
   chances only as a range.
5. **Common random numbers and a significance test** for "Best for the league": label only when the difference is more
   than 2 simulation standard errors.
6. **Run the shadow for GW14–17,** saving both models' forecasts before each deadline, as a truly untouched test.

## 10. Reproducing
`backtest/`:
- `replay-ov.cjs` (point-in-time replay of the experimental build);
- `evov.py`, `evov2.py`, `evov3.py` (scoring);
- `stress.js` (stress tests).

Rollback: the flag is off by default. Removing `12b-league-ov.js` and the four marked hook lines restores Baseline v1
exactly. Baseline v1 is frozen at `baseline/fc27-baseline-v1/`.
