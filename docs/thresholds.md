# Practical ("worth acting on") thresholds: justification (GW15)

Status: **provisional, retained as proposed** (owner, GW15). They were set before any experimental result was seen,
and they have not been changed after seeing results. Changing one needs the owner's approval, and the change must
be justified by something other than which model it would favour.

A result is **significant** when the 90% paired gameweek-bootstrap interval excludes zero. It is **practical** when
the gain is also at least the threshold. Both are needed before a model is put forward for promotion.

## Statistical side (the same for every threshold)
- 90% intervals, paired by gameweek (players in one gameweek share shocks), 5,000 draws, fixed seed. A nested
  gameweek → club bootstrap is the sensitivity check.
- With 9 clean gameweeks the interval half-width is about 0.017 on xP MAE (baseline vs Exp-M), 0.008 on the start
  Brier, 0.012 on Spearman, 0.15–0.6 on top-20 points (between FC27 versions and against the benchmark) and 1.5–3.3 on captain
  points. A threshold below the half-width can
  never be shown, so captain and decision points need far more gameweeks than accuracy measures.

## Each threshold

| Measure | Threshold | Scale today | Practical reason |
|---|---|---|---|
| xP MAE | 0.05 pts | 2.18 (2.3%) | See the study below: 0.05 is worth about 0.2 line-up points a week on average, and up to about 1.7 near today's error level. Below that, the change is lost in week-to-week noise. |
| xP RMSE | 0.05 pts | ~3.2 | Same scale as MAE, for big misses. |
| \|xP bias\| | 0.10 pts | per player | 0.10 × ~600 pool players ≈ 60 points a gameweek in total, about 6–7% of real scoring: the model check's 85–115% band |
| Ranking (Spearman) | 0.02 | 0.36 | The order is what picks the XI, captain and transfers. In the study, decisions follow ranking much more closely than MAE. |
| Start, 60+, return, haul Brier | 0.005 | 0.16–0.19 | Equivalent to fixing a 10-point miscalibration on half the players (0.1² × 0.5). That's enough to change bench and auto-sub calls. |
| Minutes MAE | 2.0 min | 24 | About 8% of the error, roughly 0.05–0.07 xP a player through appearance points. |
| Top-20 points | 0.20 pts/player | 4.4 | About 2 points a gameweek for an XI drawn from the top, ~80 over a season. |
| Captain points, captain regret | 0.5 pts/GW | 5.4 | ~19 points a season, typically a mini-league place or two near the money. |

New BL-2 measures (P(80+), sub, no-appearance Brier, conditional minutes, minutes RMSE) have **no threshold set**.
They're reported as "significant (no practical threshold set)". Thresholds for them, and for decision points, are
proposals for the owner, to be set before more evidence arrives.

## Does a 0.05 xP error gain change decisions? (`backtest/threshold_study.py`)
**Method (model-neutral, Simulated).** Take the baseline's clean-backtest projections for GW5–13. Add Gaussian noise
of SD σ (0–2 points, 200 draws per σ). Record the xP MAE on the model-free pool and the points scored by decisions
built on the noisy projections:
- the captain on the XI you fielded;
- the line-up from your real squad (best legal XI + captain, FPL auto-subs);
- the top 20.

The results:

| Per 0.05 xP MAE | Near today's error (σ 0→0.5) | Average over the curve | Season (38 GWs, average) |
|---|---|---|---|
| Line-up points | 1.67 / GW | 0.21 / GW | 7.8 |
| Captain points | 0.24 / GW | 0.04 / GW | 1.5 |
| Top-20 points | 0.32 / player | 0.09 / player | 3.3 |

The curve is steep near zero: noise of SD 0.25 raises MAE by only 0.007 but costs 0.54 line-up points a week. Small
errors that reshuffle the order matter far more than their effect on the average error suggests.

**Real model differences** (clean backtest, isolated decisions):
- Exp-S v0.2: MAE −0.013, line-up +1.2/GW (0.0 to 3.0).
- Exp-M v0.1: MAE −0.060, line-up +0.6/GW (0.0 to 1.3), captain 0, transfers +7.3 over the window (1.8 to 12.7).

So MAE gains translate into decisions only loosely. A model with a structured improvement can beat its MAE change, or
fall short of it.

**Conclusion.** Keep 0.05 as the provisional floor for xP error. It is a sensible minimum (about 8 season points on
average, more near the current error). It isn't sufficient on its own, though. A promotion case should also show the
ranking (Spearman ≥ 0.02 or significant) and decision measures (line-up, captain, transfers on the clean backtest and
live shadow) not getting worse. This is a rule for interpreting results, not a change to any threshold.
