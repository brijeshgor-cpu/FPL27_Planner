# Historical data integrity of the backtests (GW15 audit)

Owner's request (GW15): investigate the use of today's price, ownership, penalty order and FDR in reconstructed
backtests; explain why the leakage check passed; quantify, recover or replace each field; separate valid from limited
backtests; never use contaminated results as evidence.

## What happened and why the leakage check passed
The rebuilt backtest bundles (`perf/inputs/backtest/gw5…14`) take FPL's `bootstrap-static` and `fixtures` from the
cache downloaded in GW14 and cut **gameweek-indexed** data at each deadline (match rows, minutes, points, live stats).
The leakage check (`validate.py leak_check`) inspects exactly that gameweek-indexed data, which was cut correctly, so it
passed. Four **static per-player or per-fixture fields** carry no gameweek date and were left at their GW14 values:
`now_cost` (price), `selected_by_percent` (ownership), the penalty/corner/free-kick order, and each fixture's FDR.

`validate.py` now warns about this on every run and labels the original backtests "historical data limitations".
`evaluate.py` tags every source with a validity: `backtest-clean` and `live` are **valid**, `backtest` is **limited**,
and the single-field variants are **sensitivity**. The backlog's evidence comes from `backtest-clean` (`auto.source`).

## Per field

| Field | What it drives in the model | Recoverable? | Replacement in `backtest-clean` | Measured size |
|---|---|---|---|---|
| Price | Transfer budgets and affordability (`gwBuys`, `seqSearch`, `budgetXI`, `scenPlan`), value per £m, squad value | **Yes**: `element-summary` history `value` at round G | Genuine price at G; players not yet in the game removed | GW5: 362 players differ, MAE £0.086m, max £0.9m, 10 not in the game yet; falls to 0 by GW14 |
| Ownership | News key-player shortlist, sort orders, displays. **Not in xP.** League ownership comes from real league picks | **Yes**: `selected` at G ÷ managers at G | Genuine ownership at G | GW5: MAE 1.08 points, max 43.5; 0.06 by GW14 |
| Penalty order | Captain reasons (+0.12), bench value (+0.15), `role:pens` learning, set-piece panels, npxG display. **Not in xP.** | **No** before GW12 (FPL keeps no history); a genuine copy exists from 22 Nov (`site/data.json` at 138f24b) | Removed (no taker known) | Between 22 Nov and the bundle copy the first-choice taker changed at 2 clubs and 9 players' order changed |
| FDR | **The backtest's 1-GW projection** (no odds then): `fxAttMult`/`fxDefMult`, `proj`; fixture runs, momentum, sell cases, transfer pools, `ctxKeys` | **No** before GW12. FDR unchanged on all 380 fixtures between 22 Nov and the copy | Derived from data before G: club xG for minus xG against per game, shrunk n/(n+4), ranked onto the same rating distribution | Derived FDR differs from FPL's on 199–325 of 380 fixtures |

The recovered values were checked against the genuine 22 Nov anchor: price exact for 93.8% of players (MAE £0.006m);
ownership MAE 0.18 points. Clubs (from each player's latest match before G): 0 mismatches.
(`backtest/history_audit.py`, `perf/results/history_audit.json`.)

## Sensitivity tests (GW5–13, identical inputs except the named fields)
Built with `snapshot.cjs derive` (`backtest/integrity_runs.sh`): 5 variants × 10 gameweeks × 4 models, each a new
write-once bundle that records its source bundle's hash.

Baseline vs benchmark, 90% paired intervals:

| Backtest | Baseline xP MAE | Ranking (Spearman) diff | Top-20 points diff | Exp-M vs baseline xP MAE |
|---|---|---|---|---|
| Original (limited) | 2.179 | +0.064 (0.045 to 0.084) | +0.83 (0.32 to 1.36) | −0.060 (−0.078 to −0.043) |
| Genuine price & ownership only | 2.181 | +0.060 | +0.79 | −0.060 |
| No penalty order only | 2.179 | +0.064 | +0.83 | −0.060 |
| FDR from earlier results only | 2.177 | +0.056 | +0.53 | −0.061 |
| No FDR (all 3) | 2.195 | +0.056 | +0.57 | −0.063 |
| **Clean (all four)** | **2.179** | **+0.053 (0.033 to 0.072)** | **+0.56 (−0.01 to 1.21)** | **−0.060 (−0.077 to −0.044)** |

Findings:
- **FDR is the one that mattered.** Today's FDR, set by FPL with the season's results known, flattered the baseline's
  ranking and top-20 advantage over the benchmark by about 0.3 points a gameweek. On clean data the top-20 edge is
  no longer significant. The xP error edge (−0.09) doesn't change.
- **Price and ownership** moved the ranking slightly (−0.004), via the 10 players who weren't yet in the game at GW5. They
  don't touch xP.
- **Penalty order** changed no accuracy figure. It isn't part of xP; it acts only on captain tie-breaks and bench order.
- **Captaincy:** Exp-M's captain points were 6.33 on the original data and 5.44 on clean (the baseline's 5.44 in both),
  so one captain pick depended on today's FDR. This is why captain comparisons use clean data only.
- **Experimental verdicts don't depend on the contamination:** Exp-M's gain over the baseline is the same in every variant.

## What counts as evidence
- **Valid:** `backtest-clean` (GW5–13 scored, GW14 once final) and `live` (from GW15).
- **Limited:** `backtest`, shown in the Model tab under "Limited data" with a warning, never used for promotion, the
  backlog evidence or Phase 3 decisions.
- **Remaining limits of the clean backtest:** no odds, injury flags, news or Pick Team before GW15 (never stored); penalty
  order unknown, and FDR rebuilt from earlier results, not FPL's own. The live shadow has all of these.
