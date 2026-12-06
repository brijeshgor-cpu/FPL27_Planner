# BL-2: start probability recalibration and the minutes model (Exp-M v0.1)

Status: **experimental, not live** (approved for experimental development, GW15). Flag `?exp=min` (or store
`minModel = "m1"`); frozen build `models/exp-m-v0.1/`. With the flag off the site is unchanged (checked: the current
build with flags off equals `baseline-v1` exactly). Promotion needs live shadow evidence and the owner's approval.

## 1. Why the baseline's minutes trail the benchmark (`backtest/minutes_diag.py`)
Clean backtest GW5–13, 2,714 player-gameweeks (model-free pool). Average miss in minutes (MAE); bias = expected − actual.

| | Baseline | Exp-M v0.1 | Benchmark (last-4 average) |
|---|---|---|---|
| All: MAE | 24.09 | 23.62 | 23.47 |
| All: bias | +2.7 | −1.5 | +4.4 |
| All: RMSE | 32.83 | **30.44** | 32.81 |

**Where the baseline's error comes from:**
- **Starters:** minutes are right when he starts: 83.9 expected vs 82.6 played. The error is in *whether* he starts.
- **Didn't play vs came off the bench:** it can't tell them apart. Players who didn't play had a 52.7% start chance; those
  who came off the bench had 49.7%.
- **Error share (minutes per player-week):** starters 11.8, subs 3.8, didn't play 8.5.
- **Overconfident at the top:** the 90%+ start band predicted 99.2% and started 91.4%. Regulars' bias is +7.6, fringe
  players' −8.5.

Breakdowns (MAE: baseline / Exp-M / benchmark):
- **Position:** GK 10.5 / 12.4 / 9.1 · DEF 25.5 / 25.7 / 24.8 · MID 25.4 / 23.9 / 24.8 · FWD 22.7 / 22.4 / 22.7.
- **Role (starts in last 4):** regular 14.6 / 18.1 / 14.1 · rotation 32.8 / 28.7 / 31.8 · fringe 30.8 / 27.5 / 30.6.
- **Start chance band, recent minutes, rest days, club rotation and club:** in `perf/results/minutes_diag.json` and
  Model → Diagnostics.
- **Rest days:** no detectable effect (league fixtures only).
- **Rotation:** clubs that rotate less show more positive bias (the model under-reads their stability).

**Not available historically** (so not broken down):
- injury status: FPL overwrites flags, and they're stored only from GW15 in live bundles;
- midweek involvement: ESPN minutes were read live only;
- cup and European congestion.

The live shadow carries all three from GW15.

**Why MAE flatters the benchmark:** MAE rewards a median forecast (90 for a regular, 0 for a fringe player). A calibrated
probability (a regular at 92%) loses on MAE but wins on squared error and Brier scores. On RMSE the baseline and
benchmark tie (32.83 vs 32.81).

## 2. The method (Exp-M v0.1, `site/src/js/13-model-plus.js`, applied in `minutesProfile`)
For each player, from club match rows before the deadline (a 0-minute row when the club played without him):

1. **Raw rates.** Start, bench appearance, 60+ and 80+ shares, recency-weighted (0.75^k over the last 8 club matches).
   They're pulled to his season shares with weight 2.
2. **Walk-forward recalibration of P(start).** A logistic fit on the last 6 finished gameweeks only. Features:
   logit(raw), started last match. Newton steps with step-halving, ridge 0.05 towards the identity.
3. **P(sub appearance).** The bench share scaled by the observed/predicted ratio (clamped 0.6–1.5).
4. **P(no appearance)** = 1 − P(start) − P(sub).
5. **Conditional minutes.** Expected minutes if starting and if coming on, plus the q60/q80 shares among starts. Each
   is pulled to the position's league figures (weight 3). P(60+) and P(80+) = P(start) × q.
6. **Unchanged from the live model:** availability (flags), midweek effects and notes, applied as before.

It needs 6 finished gameweeks: at GW5 it falls back to the baseline exactly.

## 3. Results on identical periods (clean backtest, 90% paired intervals)
Exp-M minus baseline (negative is better for errors):

| Measure | Difference | 90% interval | Verdict |
|---|---|---|---|
| xP MAE | −0.060 | −0.077 to −0.044 (nested −0.081 to −0.039) | **better, significant and practical** |
| Ranking (Spearman) | +0.024 | +0.013 to +0.036 | **better, significant and practical** |
| Start Brier | −0.024 | −0.033 to −0.016 | **better, significant and practical** |
| 60+ Brier | −0.025 | −0.032 to −0.018 | better, significant and practical |
| No-appearance Brier | −0.015 | −0.021 to −0.008 | better, significant |
| Sub appearance Brier | −0.003 | −0.006 to −0.001 | better, significant (small) |
| Minutes RMSE | −2.40 | −3.29 to −1.53 | better, significant |
| Minutes MAE | −0.47 | −0.98 to +0.05 | no detectable difference |
| Minutes if he starts (MAE) | +0.57 | +0.41 to +0.74 | **worse** (pulled to the position average) |
| Top-20 points | −0.04 | −0.19 to +0.09 | no detectable difference |

- **Same direction in both splits:** tuning GW5–9 and validation GW10–13 (xP MAE −0.065 and −0.054; start Brier −0.028
  and −0.020).
- **Same size in every integrity variant:** −0.060 to −0.063.

**Against the benchmark:**
- Exp-M beats it on start Brier (−0.022), P(60+) (−0.019), P(80+) (−0.018, GW6–13), sub (−0.009), no appearance
  (−0.008), minutes RMSE (−2.37), minutes if starting (−0.28) and off the bench (−0.34, GW6–13). The baseline didn't
  beat it on start Brier.
- Minutes MAE is still level with the benchmark: +0.15 (−0.28 to +0.64).

**Calibration of P(start)** (predicted → started):
- 90%+ band: 93.5% → 90.8% (baseline 99.2% → 91.4%);
- 80–90%: 85.7% → 83.1% (baseline 82.5% → 66.8%);
- 10–20%: 15.5% → 19.5% (baseline 17.8% → 34.6%).

## 4. Effect on decisions (`backtest/decisions.py`, isolated, clean backtest, GW5–13)
Exp-M minus baseline, per gameweek, from the same real squads:
- **Line-up (XI + armband):** +0.56 (0.0 to +1.3), won 4, lost 0.
- **Captain:** 0.00 (same armband every week).
- **Transfers vs rolling (line-up value to 5 GWs, net of hits):** +7.3 (+1.8 to +12.7). Example: it avoided the GW5–6 buy
  who then missed 4 matches. Note: no injury news in backtests.
- **Transfers, that gameweek:** +1.2 (−2.9 to +5.3).
- **Simulated season** (shared policy, GW5–13): 468 vs 463.

## 5. Weak points and next steps
- **Weaker for regulars and keepers on MAE.** The pull to the position average costs conditional-minutes accuracy for
  nailed starters (minutes if starting +0.57). A v0.2 could shrink less for players with 6+ consecutive starts. That's
  a proposal, not done.
- **Unverified with flags and news.** It hasn't yet been tested with injury flags and midweek minutes: the live shadow
  (every scheduled snapshot runs `exp-m-v0.1`) will show it.
- **Small sample.** 9 gameweeks; decision differences have wide intervals.
- **Not deployed:** Exp-M stays off in the live decision engine until the owner approves.
