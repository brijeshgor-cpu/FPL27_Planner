# Exp-M v0.1: conditional promotion to the live engine (GW15)

**Status:** conditionally promoted. The owner approved it on 2026-12-07 under the pragmatic promotion rule (below).
This is not full scientific validation:
- the 2025/26 sealed test (GW20–38) is untouched;
- the 2025/26 validation window (GW5–19) has not been used for Exp-M.

## What changed
`minutesProfile()` now uses the BL-2 minutes model for every player:
- the start chance, recalibrated with a walk-forward logistic fit on the 6 latest finished gameweeks;
- the chance of coming off the bench, and of 60+ and 80+ minutes;
- minutes if he starts or comes on.

Availability flags, bans, midweek effects and notes are applied as before. Nothing else in the model changed: scoring,
odds, captaincy, transfers, chips and the league simulation are untouched. They see different minutes inputs only.

## Rollback
| Version | Where | How to return to it |
|---|---|---|
| FC27 Baseline v1 (previous live model) | `models/baseline-v1/index.html` (frozen, sha256 in `perf/versions.json`) | Set `MIN_LIVE = false` in `site/src/js/13-model-plus.js`, then run `scripts/deploy.sh`. This takes about 5 minutes. |
| One device only | — | Open the site with `?min=base` (`?min=live` undoes it). That device never records advice, so it can't overwrite the live plan. |
| Automatic fallback | — | If the data for the fit is missing (under 5 finished gameweeks, or a failed fetch), `minutesProfile()` uses the previous model. `FC27.minModel()` (with `?debug`) says which model is in use. |

Recorded advice now carries `minv` (`Exp-M v0.1` or `baseline`), so the scorecards can tell the two models apart.

## Shadow
Baseline v1 keeps running on every live snapshot (`backtest/weekly.sh`, `MODELS` unchanged), on the same inputs as
Exp-M. The Model tab compares them each finished gameweek: baseline (shadow) against Exp-M (live).

## Checks before deploying (2026-12-07, GW15 inputs)
| Check | Result |
|---|---|
| `check_site.cjs`: every sub-tab (27), desktop and iPhone | Passed twice: before the commit and in `deploy.sh`. No script or console errors, no sideways scrolling. |
| Model sum (all players' GW15 xP) | 827.7 → 834.1. The healthy band is 85–115% of actual scoring per match. |
| Time to first screen (local, proxied) | 2.1–2.9 s → 4.0–5.5 s. Fetching every gameweek's stats takes 0.24 s and the fit 0.02 s. The boot cap is 5 s. |
| Deployed site (Worker version b16ab7b1, 2026-12-07) | Uses Exp-M v0.1 with no script errors. `?min=base` shows Baseline v1. Load time from this container: 7.0 s (5.1 s with `?min=base`). The stats fetch takes 0.46 s. |
| Fit | 4,074 player-matches; weights −0.79, 0.65 × logit(raw), +1.27 if he started the last match; bench scale 1.02 |

### FC27's GW15 recommendations, previous model vs Exp-M
| Decision | Baseline v1 | Exp-M v0.1 |
|---|---|---|
| Best XI | Hill over Van Hecke (close call) | Same |
| Captain / vice | Haaland / Barnes (5.8 vs 5.6) | Same (5.7 vs 5.5) |
| Transfer (Model's pick) | Van Hecke → Gabriel, +6.4 over 5 GWs | Same, +6.0 |
| Momentum hold | Keep De Cuyper | Same |
| Bench order | Right (Tavernier first) | Same |
| Free Hit plan | GW18 (+2.9 now) | GW17 (+2.9 now) |
| Low-risk plan | Virgil → Gabriel | Same |
| High-risk plan | Van Hecke → Gabriel | Groß → O.Dango, then Van Hecke → Gabriel (−4) |
| Optimistic plan | Tavernier → Rudoni | Same |

**Why the numbers move:** Exp-M caps a nailed starter's start chance at about 95%, not 97%. It also gives a lower
chance of 60+ minutes (0.91–0.93 rather than 0.97), because early substitutions are counted from each player's own
starts and his position's. Every starter therefore loses 0.1–0.15 xP. The playing time of Van Hecke and Tavernier was
already uncertain. Van Hecke's start chance rises (0.83 → 0.95), but his chance of 60+ minutes is unchanged (0.82).

## Monitoring and rollback criteria (set before any live result)
Each finished gameweek is reviewed from the live shadow snapshots: Exp-M (live) against Baseline v1 (shadow), paired by
gameweek.

**Roll back at once (operational):**
- a script error or a failed `check_site.cjs`;
- the model sum outside the 75–125% band;
- the fit failing on two loads in a row, so the site silently falls back;
- boot time over 8 s on the deployed site.

**Roll back (forecasting), checked from 3 live gameweeks:** Exp-M is worse than Baseline v1 by more than the registered
non-inferiority margin, and the 90% interval excludes zero, on either:
- start Brier (margin 0.0025);
- xP MAE (margin 0.025).

**Review, not automatic, at 3, 6 and 10 live gameweeks:**
- minutes if starting (a known weakness; margin 1.0 minute);
- Spearman (margin 0.01);
- top-20 points (margin 0.1);
- the realised points of every decision where the two models' advice differed: captain, transfers, XI.

## The promotion rule used (owner, GW15)
- credible evidence of improvement in the intended metric;
- no known material regressions;
- reliable data and operational checks;
- a review of FC27's actual recommendations;
- version control and immediate rollback;
- the owner's approval.

Promising but inconclusive evidence leads to a conditional promotion with monitoring, not a delay.

Evidence for Exp-M v0.1, against Baseline v1:

| Data | xP MAE | Start Brier | Minutes if starting |
|---|---|---|---|
| This season's clean backtest | −0.060 | −0.024 | +0.57 (worse) |
| 2024/25 development replay | −0.039 [−0.044, −0.033] | −0.015 | +0.36 (worse) |

Both seasons also show better rankings (Spearman).

The known regression is the starters' minutes in the last column. Exp-M v0.2 targets it.
