# FC27 Baseline v1: evaluation, weaknesses and first improvement

December 2026, after GW13 (GW14 in progress). **No model code has changed.** This is a proposal for approval.

## 1. Baseline preserved and versioned
- **FC27 Baseline v1** = the site as deployed at commit `3dba524`.
  - Git tag `fc27-baseline-v1` exists locally. The git proxy refuses tag pushes, so the version is also kept on the branch.
  - Frozen build: `baseline/fc27-baseline-v1/index.html`.
- Every later model change is compared against this build, run through the same replay (`backtest/`).

## 2. How it performed on past gameweeks
- **Method: point-in-time replay** (`backtest/replay.cjs`). For each GW G from 5 to 13, the unchanged baseline is run with
  FPL data cut to what existed before G's deadline:
  - season totals, form and match histories rebuilt from GW1…G−1 only;
  - later fixtures unplayed;
  - the browser clock set to 3 hours before the deadline.
  - The baseline's own walk-forward tuning (`modelTune`) re-fits each week on earlier data only.
- **What the replay can't include:** past **bookmaker odds** and **injury flags** weren't stored, so the replay runs
  without them. That's a handicap, so the results understate the live model a little. As a check on the live model, the
  real pre-deadline predictions saved for GW12–13 (`/api/rec`), which had flags and odds, are used.
- **Splits:**
  - tuning GW5–9;
  - validation GW10–13;
  - from GW14, shadow testing live.
- **Evaluation pool:** each week's 200 highest-projected players (chosen with pre-deadline information), so the 400
  players who never play don't flatter the errors.

| Metric (top-200 pool) | Tuning GW5–9 | Validation GW10–13 | Benchmark (last-4 average) |
|---|---|---|---|
| Mean absolute error, points | 2.46 | 2.33 | 2.64 / 2.50 |
| Bias (projected − actual) | +0.33 | +0.30 | +0.47 / +0.44 |
| Rank correlation within GW (Spearman) | 0.23 | 0.25 | 0.13 / 0.16 |
| Average points of the model's top 20 | 4.25 | 5.22 | 3.60 / 4.22 |
| Calibration slope (1 = right) | 0.60 | 1.06 | 0.24 / 0.30 |
| Start-chance Brier score (lower is better) | 0.156 | 0.145 | 0.143 / 0.144 |

What the table shows:
- **The xP ranking adds real value.** It beats the naive benchmark on every points metric in both splits. Its top 20
  outscore the benchmark's by about 0.8 points a player.
- **The calibration slope isn't stable** (0.60 then 1.06). The baseline's own tuning moved the form weight from 0 to 0.3 to
  0.6 between GW11 and GW13. With about 1,500 player-starts, the tuning is chasing noise.
- **Captaincy (on the XI you actually fielded, GW5–13):** the baseline's armband scored 49, the top-xP player in the XI
  scored 57, your own choice 56, and hindsight 108. There's only one real disagreement, in GW13: the chase stance's league
  term (0.8 × (1 − EO), an untested weight) moved the armband from Haaland (5.44 xP) to a 5.37 alternative, costing 8
  points. Nine weeks is too few to judge captaincy, so it isn't one of the three weaknesses, but that weight goes on the test list.

## 3. The three biggest weaknesses affecting decisions

### W1: the league simulation treats rivals as independent (affects the main objective)
- **What it does now:** `titleSim` draws each manager's remaining points independently, so every gap gets the same spread.
- **What happens:** across 5,278 pair-weeks (GW1–13 league picks), the spread of the weekly points gap between two managers
  depends strongly on how many players they share:

| Squad overlap (captain counts double) | SD of weekly gap | Independent model |
|---|---|---|
| Under 30% | 18.9 | 16.3 |
| 30–45% | 17.7 | 16.3 |
| 45–60% | 14.9 | 16.3 |
| 60%+ | 12.2 | 16.3 |

- **Impact:** you're 3rd, 67 points behind the leader, and your XIs overlapped by **83%** over the last 4 gameweeks. Over 25
  gameweeks, the chance of finishing above the leader is **20.5%** under the independent model, but **9–14%** once overlap
  is counted (using the fitted line or the 60%+ band).
  - The independent model **roughly doubles your apparent title chance**, and it hides the main point: only the 17% of
    the team that differs, plus the captaincy, can close the gap.
  - Against the 2nd and 4th managers (gaps of +5 and −1), the two models agree, as expected for small gaps.
- **Held-out test:** a 2-parameter overlap model, fitted on GW2–9, beats the independent model on GW10–13 (log-likelihood
  per pair-week −4.103 against −4.113). Walk-forward, it wins in 6 of 9 gameweeks.

### W2: start chances are overconfident at the top and underconfident at the bottom
- **Reliability** (replay, pool):

| Predicted start chance | Predicted | Started |
|---|---|---|
| 95%+ (n=926) | 99.6% | 92.0% |
| 75–85% | 79.5% | 71.2% |
| Under 40% | 28.9% | 58.9% |

- **Same pattern in the real saved predictions with flags (GW12–13):** 99.5% predicted against 95.3% started (n=105).
- **Against a benchmark:** the Brier score is *worse* than a naive "starts in the last 3 matches" rate, by 0.0078 (90%
  bootstrap interval 0.0022 to 0.0127, resampled by gameweek).
- **Impact:**
  - 9.1% of the model's likely starters (60%+ to start) didn't play at all, carrying 50 xP a week in the pool.
  - No-shows and cameos are 23% of player-weeks and 22% of the squared error (bias +3.1 and +2.1 points).
  - If minutes were known, the error would fall from 2.40 to 2.19 points (an upper limit).

### W3: the top projections are too high, and so are the top haul chances
- **xP bands:**

| Projected xP | Players | Actually scored |
|---|---|---|
| 5–6 | 54 | 4.35 |
| 6+ | 15 | 4.87 |

- **Haul chances of 10–25%:** players given these scored a haul 0–8% of the time (n=86).
- **Bias by position:** midfielders +0.44 a player, forwards +0.30.
- **Impact:** captain picks and transfer targets come from the top of the list, so they're the most overrated (the
  winner's curse). But the high bands hold only 69 players, so the size of the effect is uncertain.

## 4. Ranking the improvements

| Improvement | Fixes | Expected benefit | Complexity | Confidence |
|---|---|---|---|---|
| **A. Overlap-aware league simulation** (2 fitted parameters, manager level) | W1 | **High:** corrects the main objective's estimate and every league-facing decision (Chase/Steady, "best for the league", captain league view) | **Low–medium** | **High:** monotonic effect over 5,278 pair-weeks; wins held-out and walk-forward |
| B. Start-chance recalibration (fitted prior strength + walk-forward isotonic/logistic map) | W2 | Medium–high for xP, bench and buy safety | Low–medium | Medium–high (the CI excludes 0, but the replay has no flags) |
| C. Shrink top-end xP and haul chances (fitted calibration, by position) | W3 | Medium (captaincy, targets) | Low | Medium–low (small n in the top bands; unstable slope) |
| D. Captaincy scored on league-win chance (drop the untested 0.8 EO weight) | GW13 case | Medium | Medium (needs A) | Low so far (9 weeks) |
| E. Full points distributions / match-level simulation | W1, W3 | Unproven beyond A + C | High | Low: not justified yet |

## 5. Recommendation: implement A first
A directly serves the main objective. It's the simplest model that fixes the largest measured error in that objective, it
already beats the baseline out of sample, and it changes no player projection.

### Existing method and its limits
`simBase`/`titleSim` set each manager's mean from his projected best XI (next 5 gameweeks) and season form, with spread
SD × √weeks left plus 2.5 a week of skill uncertainty, all drawn **independently**. `leagueForMoves` and `leagueForCaptains`
add an **assumed** spread (1.5 + 0.6 × xP) for a move.

Limits:
- shared players are ignored;
- every gap has the same spread;
- a differential's value can't be measured;
- the move spread is assumed.

### Proposed maths
Model each manager's weekly score as the shared player outcomes plus his own noise:

  s_i = Σ_p w_ip·X_p + ε_i,  X_p ~ N(μ_p, k·v_p),  ε_i ~ N(0, c/2)

where:
- w_ip is his multiplier on player p (0, 1, 2 or 3; from his latest public picks);
- v_p is player p's weekly points variance from his earlier matches, shrunk towards the pool's variance by n/(n + m);
- k and c are fitted by maximum likelihood on past weekly gaps, which implies
  Var(s_i − s_j) = k·Σ_p (w_ip − w_jp)²·v_p + c.

Notes on the model:
- It's positive-definite by construction, and the captaincy doubling is included.
- First fit, on GW2–9: k = 1.49, c = 26.6. k > 1 absorbs team-mate correlation.
- **Squads drift:** a manager keeps 65% of his 15 after 4 gameweeks (measured), so in later weeks each w_ip decays
  towards the league average at a rate fitted from that persistence.
- The **4-week block persistence** (SD 12.9 a week against 11.5 weekly) is kept by fitting k and c on 4-week sums.
- **Means stay exactly as in the baseline,** so only the spreads and correlations change.

Simulation:
1. Draw the X_p of the owned players (about 150) and each ε_i.
2. Repeat for the remaining weeks with the decayed weights.
3. Rank the managers.

`simMe`/`leagueForMoves`/`leagueForCaptains` then get the variance and covariance from the changed weights, replacing the
assumed 1.5 + 0.6 × xP.

### Required data and availability
- League picks per gameweek (`/api/league-picks`): available for GW1–13. Rivals' current-week picks are hidden until the
  deadline, so last gameweek's picks are used (pre-deadline information only).
- Player points per match (`/api/gwstats`): available.
- Nothing new needs collecting. One addition: log each week's P(win) / P(top 6) from both models, for future calibration.

### Implementation plan
1. **Fit the three parameters** k, c and m (the variance shrinkage, now 4, untested) by walk-forward maximum likelihood.
   The squad decay rate is fitted from persistence. Code goes in `13-model-plus.js` as `ovFit()`, cached per finished
   gameweek like `modelTune`.
2. **`simOv(chase)`** runs alongside `simBase`/`titleSim`, which stay untouched (a store flag, `simModel`).
3. **Shadow mode:** Season → Learning shows both models' win, top-3 and top-6 chances, the fitted parameters and the
   held-out scores. `recordAdvice` logs both forecasts. **No advice changes.**
4. **After the gates pass and you approve:** switch `renderTitleOdds`, the Chase/Steady decision, `simMe`,
   `leagueForMoves` and `leagueForCaptains` to `simOv`. Show "Shared with the leader: X% of your XI" and the gap you
   control.
5. Update CLAUDE.md, deploy through the usual checks, and republish the snapshot.

### Backtesting method
- **Walk-forward over GW5–13:** at each G, parameters are fitted on GW < G only, with squads from the G−1 picks.
- **Scored on:**
  - (a) log-likelihood of every pair's weekly gap in G;
  - (b) coverage of 50% and 80% intervals for the **4-week** gap change (G…G+3);
  - (c) CRPS of my gap to each of the top 6.
- **Splits:**
  - parameters chosen on GW2–9;
  - **validation GW10–13 used once**;
  - then shadow GW14–17 live, judged on the same metrics.
- A season-level P(win) calibration can't be tested: there's one league and one season. That's stated, not hidden.

### Success criteria (all must hold)
1. Validation log-likelihood better than the independent model, with a bootstrap 90% interval (by gameweek) excluding 0.
2. Walk-forward better in at least 6 of 9 gameweeks, **and** better in shadow GW14–17 overall.
3. 80% interval coverage for 4-week gaps between 72% and 88% (independent model shown alongside).
4. Fitted parameters stable: k and c within ±25% between the GW2–9 and GW2–13 fits.
5. No change to any player projection; the site checks and model check pass as now.

### Risks and side effects
- **Lower title chances on screen** (about 10% instead of about 20%) could push towards reckless chasing.
  *Mitigation:* every chase option still shows its xP cost; the Chase/Steady rule becomes "max P(goal)", not "chase when behind".
- **Picks are a week old** (rivals' transfers are hidden until the deadline).
  *Mitigation:* fitted decay; labelled an Estimate.
- **Chips** (a rival's Free Hit or Wildcard) break overlap for a week.
  *Mitigation:* the weeks with chips are kept in the fit; the chips' mean effect stays the baseline Assumption (`CHIP_PTS`) for now.
- **Overfitting:** only 3 parameters, about 5,000 pair-weeks, with a stability check (criterion 4).
- **Performance:** 150 player draws × 29 managers × 8,000 runs is fine in the browser; it's cached per gameweek like `simBase`.

### Rollback
- The baseline functions stay in the code unchanged. The store flag `simModel` = `indep` restores them instantly on any device.
- A full rollback is `git revert` of the change commit, or a redeploy of `baseline/fc27-baseline-v1` / tag `fc27-baseline-v1`.
- Trigger a rollback if a shadow or live week breaks criteria 2 or 3 two weeks running, or if the site checks fail.

## 6. Next in line
Second: **B** (start-chance recalibration), then **C**. Both have their evidence above and are measured with the same
replay. **D** waits for A. **E** isn't justified by the evidence yet.
