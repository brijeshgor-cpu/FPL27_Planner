# Phase 3: decision review and transfer replay (GW15)

Model tab → Decisions, from `perf/results/decisions.json` (built by `backtest/decisions.py` in every scheduled run and
carried in `dash.json`). Read-only: it never changes the model or a decision.

## Which data is used
- **Backtest (clean)**, GW5–13 now, GW14 once final. **Live shadow** from GW15 once final.
- The original backtest has historical data limitations (`docs/historical-integrity.md`) and is never used here.
- Each gameweek's replay state (squad, bank, free transfers, sale prices) must pass `backtest/transfer_audit.py`. All of
  GW5–14 pass; a failing gameweek would be listed as left out.

## Two kinds of result, never mixed
**Isolated decision comparison** (labelled Backtest or Live shadow). Every model decides on the **same real squad**
each gameweek: your squad, bank and free transfers before that deadline.
- **Captain and vice:** armband points (the vice's if the captain didn't play).
- **Starting XI and bench:** XI points after FPL's automatic subs (keeper for keeper, legal formation, bench in the
  model's order).
- **Transfers vs rolling:** each move is judged on the line-up. Each week, the XI and captain the same model would pick
  with the moves minus without them, using its own projection for that week, after auto-subs, less hits, for up to 5
  finished gameweeks. Players bought are kept, with no later moves. The raw points-in minus points-out is kept as a
  cross-check (`xfer_raw`); it flatters selling bench players who never play.
- **Net points after hits:** hits are subtracted from the transfer value.
- **Regret:** hindsight best line-up (best legal XI and captain on actual points) minus the pick; captain regret;
  transfer regret against the best single free move in hindsight over the same window, on hindsight line-ups.
- **Cumulative decision points:** line-up plus that week's transfer effect, as a running total.
- **Risk and uncertainty:** week-to-week SD, worst week, weeks won–lost, and paired 90% gameweek-bootstrap intervals
  against the baseline and the benchmark. No practical threshold is set for decision points (owner to set).
- **Mini-league effect:** armband points minus the average armband of the other league managers that week (their real
  captains), plus each snapshot's league chances (Simulated).
- **Benchmark:** last-4 average points. It captains its top two and moves when a swap gains 0.4+ points a week.
- **Your actual:** shown for reference only, labelled. Your fielded XI already includes your own transfers, so it isn't
  a same-squad comparison.

**Full-season strategy simulation** (labelled Simulated). From the real squad before GW5 (sale prices from the audit),
each model's own projections drive **one shared policy**, and each carries its own squad, bank and free transfers
forward:
- up to 2 free moves a week when the projected 5-GW gain is 1.5+;
- buys must be 70%+ to start;
- no hits, no chips;
- the best XI and captain by that week's projection;
- FPL's sale-price rule (half the rise, rounded down) and automatic subs.

These rules are Assumptions, the same for every model. It shows one path per model, so there are no intervals. The
models' own planners (hits, chips, sequence search) aren't replayed: that needs the whole site re-run on each simulated
squad, a possible Phase 3b.

## First results (clean backtest, GW5–13, per gameweek)

| | Baseline | Exp-S v0.2 | Exp-M v0.1 | Benchmark |
|---|---|---|---|---|
| Line-up points | 54.7 | 55.9 | 55.2 | 52.8 |
| Armband points | 5.4 | 6.3 | 5.4 | 4.2 |
| Transfers vs rolling (to 5 GWs, net) | −7.2 | −4.1 | +0.1 | −1.3 |
| Line-up regret | 10.6 | 9.3 | 10.0 | 12.4 |
| Armband vs league average | −0.4 | +0.5 | −0.4 | −1.6 |
| Simulated season GW5–13 | 463 | 476 | 468 | 458 |

**Paired differences** (90% intervals): baseline vs benchmark: line-up +1.9 (−3.1 to +7.1), transfers −5.9 (−14.6 to
+3.3): no detectable difference on 9 gameweeks.

**Exp-S vs baseline:**
- line-up +1.2 (0.0 to +3.0);
- transfers that week +2.8 (+1.1 to +4.7).

**Exp-M vs baseline:** line-up +0.6 (0.0 to +1.3), transfers +7.3 (+1.8 to +12.7).

**The baseline's transfers lost points** in this replay. Most of it is one injury the backtest couldn't see, plus
ordinary variance:
- a midfielder bought at GW5 and again at GW6 then missed 4 matches (no injury flags or news before GW15);
- a goalkeeper swap;
- a 1-for-1 midfield swap.

The live shadow, with flags and news, is the real test.
