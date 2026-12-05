# Model Performance dashboard: review, layout and plan (for approval)

December 2026, after GW13. **Nothing has been built yet.** This covers what FC27 can measure today, what needs building,
what can't be measured reliably, a proposed layout and a phased plan.

---

## 1. What exists today

| Source | What it holds | Period | Pre-deadline? |
|---|---|---|---|
| **Point-in-time replay** (`backtest/replay.cjs`, `replay-ov.cjs`) | Every player's xP, start, 60+ and play chance, expected minutes, haul chance, scoring chance; the captain call on your actual XI; league chances and covariances for both models | GW5–13 (9 GWs, 677 players a week) | Yes, rebuilt. But **no injury flags or bookmaker odds**: they were never stored |
| **Saved advice** (`/api/rec/{gw}`, `recordAdvice`) | Captain, vice, best XI, squad, transfers, holds; ~100 players' xP, start chance, 70+ chance, expected minutes, goal/assist λ, clean-sheet chance, haul chance and context | GW12–15 (GW15 not played). Plans from GW15 only; warnings from GW15 | **Yes**: the Worker refuses writes after the deadline |
| **News calls** (`/api/newsrec`) | Start outlooks with source and flags | From GW12 | Yes |
| **Actual outcomes** (`/api/gwstats`, `/api/league-picks`, manager histories) | Points, minutes, starts, xG/xA, clean sheets, bonus; every league manager's picks and totals | GW1–13 final (GW14 live) | — |
| **Learning loops** | `learnGw`/`calibrate` (error categories vs deserved points), `capLearn`, `xferLearn`, `warnLearn`, `loadNewsCal`, `modelTune` | From GW12 records / GW6 replays | Their *inputs* are pre-deadline |
| **Versions** | Git tag `fc27-baseline-v1` (local), frozen build `baseline/fc27-baseline-v1/`, Exp-A behind `?exp=ov` | — | — |

**The backtest runs offline.** It needs the replay server and a headless browser, so it can't run inside the page. Its
results have to be **saved as a results file** that the page reads.

**Points about the current setup that affect the dashboard:**
- **Exp-A changes no player projection and no decision.** It only changes league chances. So for xP, minutes, captaincy,
  XI and transfers, baseline and experimental are **identical by design**. The dashboard should say "No difference: this
  version doesn't change this", not show two matching lines as if they were a result.
- **Saved predictions cover only ~100 players a week,** and 60+ chances aren't saved (70+ is). The replay covers 677 players.
- **`modelTune` re-fits each week from all past data, not from a single week, but its form weight still jumped 0 → 0.3 → 0.6**
  between GW11 and GW13. That runs against your rule "don't change weights on a single gameweek". The dashboard should
  surface this, and the plan proposes a stability rule (§6, phase 1).

---

## 2. Metric availability

Key:
- ✅ available now (with the period and sample);
- 🛠 needs development;
- ⚠️ can't be calculated reliably.

| Metric | Status | Source and notes | Better is |
|---|---|---|---|
| xP error (MAE) | ✅ | Replay GW5–13 (top-200 pool: 1,800 player-weeks); saved GW12–13 (~200) | lower |
| RMSE | ✅ | Same | lower |
| Prediction bias | ✅ | Same (projected − actual; baseline +0.31 a player) | closer to 0 |
| Starting prediction accuracy | ✅ | Brier score of start chance, plus the hit rate at a 50% cut. Replay and saved | lower Brier / higher hit rate |
| Expected minutes error | ✅ | Replay `xm` and saved `xm`: MAE in minutes | lower |
| 60+ minute probability accuracy | ✅ replay / 🛠 live | Replay has `p60`; saved advice has only `p70`, so add `p60` to the saved record | lower Brier |
| Clean-sheet calibration | 🛠 / ⚠️ before GW12 | Saved `cs` from GW12 (with odds); the replay must capture the model's clean-sheet chance (no odds before GW12, so that period is model-only and labelled) | calibration error closer to 0 |
| Attacking return calibration | 🛠 | Saved goal/assist λ give P(return) = 1 − e^−(λg+λa) from GW12; the replay must capture it too | calibration error closer to 0 |
| Captain average points | ✅ | Replay GW5–13 (captain on your actual XI, armband passes to the vice); saved GW12+ | higher |
| Captain regret | ✅ | Best in the XI with hindsight minus the captain's points; also **ex-ante regret** (best xP − chosen xP). Hindsight regret is mostly luck, so both are shown | lower |
| Net transfer points after hits | 🛠 (GW5–11) / ✅ partial (GW12+) | Saved moves from GW12 (`buys`), all four plans from GW15 (`xsp`), judged by `xferLearn`. For GW5–11, the replay must rebuild the transfer advice: bank and free transfers come from history and the estimator; sale prices from purchase prices and price history | higher |
| Starting XI selection effectiveness | 🛠 (easy) | Replay: the model's best XI from your actual squad, against the XI you fielded and the best XI with hindsight | higher share of the hindsight best |
| Simulated mini-league win chance | ✅ forecast / ⚠️ accuracy | Replay GW5–13 for both models. **The season-end chance can't be checked** (one league, one season); its accuracy is judged on 1–8-week horizons (log score, coverage) | for accuracy: log score higher |
| Simulated top-6 chance | Same | Same | Same |
| Cumulative FPL points, baseline vs experimental | ⚠️ as a full season | A team run by the model for a whole season depends on every earlier transfer, chip and price, too many guesses. Proposed instead: **decision-replay points**: your actual squad each week, the model's captain and XI, plus the realised gain of its transfers over the next 3 GWs. Labelled as such | higher |
| Predicted vs actual by gameweek, error trend, by position | ✅ | Replay and saved | — |
| Probability calibration chart | ✅ start/60+/haul; 🛠 clean sheet/return | Reliability bins with counts | on the diagonal |
| Title chance trend | ✅ from GW5 | Replay origins, then the live shadow each week | — |

**Can't be calculated reliably, and won't be shown as results:**
- A full-season counterfactual team.
- Calibration of the season-end title chance.
- Anything that depends on odds or injury flags before GW12 (they weren't stored).
- Player-level "consistently over-projected" verdicts with fewer than 6 matches (shown only with shrinkage and a sample-size note).
- "Excessive differential risk" as a verdict: there's no ground truth. The dashboard can show realised against expected
  differential returns, labelled.

---

## 3. Proposed layout
**Where it goes:** a new top-level tab, **Model**, with six sub-tabs (your layout). Season keeps Review and Train the
model; Season → Learning moves into Model → Learning, so nothing is shown twice.
- Phones: the bottom bar goes from 6 to 7 icons (about 53 px each on an iPhone; I'll check at 320 px).
- Alternative: Model as a fourth Season sub-tab with its own segmented control. That keeps 6 tabs, but buries it.

Every number carries its **source pill**:
- `Backtest` (replay, rebuilt from data at the deadline);
- `Live shadow` (saved before the deadline);
- `Simulated` (league chances).

Each also shows the sample size and, where there's a comparison, a 90% interval. A comparison with too little evidence
says "Not enough evidence yet" instead of an arrow.

**Filters** (top of Predictions, Decisions and Diagnostics):
- Last 3 / 5 / 10 GWs / Season;
- Period: Backtest GW5–13 · Live shadow GW14+ · All;
- Position.

Both models are always compared on **the same gameweeks and the same players**.

### Overview
- **Header strip:**
  - Live model: Baseline v1.
  - Experimental: Exp-A v0.1.
  - Status pill (Testing / Accepted / Refining / Rejected; Exp-A: Refining).
  - Gameweeks tested, e.g. 9 backtest + 0 live.
  - Player predictions evaluated, e.g. 1,800.
  - Last calibration (the newest of `modelTune`, `calibrate` and `ovFit`, with its gameweek).
- **Four key tiles:**
  - xP error;
  - start accuracy;
  - captain points;
  - league forecast score (the primary objective).

  Each shows the baseline value, the experimental value, the change and its 90% interval. "Overall improvement" is shown
  as **two separate headline results**, primary (league forecasts) and secondary (xP), not one blended score: a blend
  would need weights we can't justify.
- **Comparison table:** the 14 metrics of §2. Columns: baseline, experimental, % change, ▲/▼/=, n, source. A tooltip on
  each name gives the definition, the formula and which direction is better. "=" with "identical by design" where the
  version doesn't touch that area.

### Predictions
Charts (inline SVG, as the rank chart; tap or hover for values):
- predicted vs actual points by gameweek;
- MAE, RMSE and bias trend;
- MAE and bias by position;
- reliability diagrams (start, 60+, haul; clean sheet and return once built).

### Decisions
- **Charts:**
  - captain points over time, baseline vs experimental vs yours vs hindsight best;
  - cumulative net transfer gain;
  - decision-replay points;
  - title and top-6 chance trend.
- **Gameweek decision review** (one card per gameweek, newest first). Each card shows:
  - both models' transfers and captains;
  - XI differences;
  - predicted and actual points;
  - the net difference;
  - the reason for any difference (e.g. "Exp-A only changes league chances").
- **Outcome attribution** per decision:
  - prediction error: the projection missed even on deserved points;
  - unexpected event: a red card, an injury in the match, or a benching after the deadline;
  - normal variance: deserved points agreed with the projection, actual points didn't.

  Then a 2×2: **good decision, unlucky** / **poor decision, lucky** / good-good / poor-poor. A decision is "good" if it had
  the best pre-deadline xP among the options; the outcome is judged on actual points.

### Diagnostics
Weaknesses are detected automatically and ranked by **estimated points impact a gameweek**. Each comes with evidence,
sample size and a recurring/random verdict (does it hold in both halves of the period, with its interval excluding 0?).

| Check | Method | Status |
|---|---|---|
| Players consistently over- or under-projected | Mean residual on deserved and actual points, shrunk by n/(n+6), at least 6 matches | ✅ |
| Position bias | Mean residual by position | ✅ |
| Rotation failures | Players given 75%+ to start who didn't | ✅ |
| Over-reliance on recent form | Residual vs form-minus-points-per-game | 🛠 needs the model parts saved |
| Fixture adjustments | Residual by fixture difficulty and odds bucket (live from GW12; FDR only before) | ✅ / 🛠 |
| Captain mistakes | Ex-ante regret | ✅ |
| Transfer timing | Price change before/after the move; points of the bought player in the weeks waited | 🛠 |
| Differential risk | Differential owned vs league ownership, realised against expected | 🛠, labelled Assumption |
| Probability miscalibration | Calibration error per probability | ✅ |

### Versions
- A permanent registry of each version:
  - number and date;
  - changes and reason;
  - backtest and live results;
  - improvement;
  - limitations;
  - status.

  Seed entries: Baseline v1 (Accepted, live) and Exp-A v0.1 (Refining).
- Compare any two versions on their **common** gameweeks only. If they share none, it says so.

### Learning
The weekly report, generated when a gameweek turns final. It covers:
- what was right and wrong;
- why (the error categories against deserved points);
- recurring or random (the same test as in Diagnostics, across weeks);
- what to investigate;
- the recommended next improvement, from the top-ranked recurring weakness.

It **never changes a weight**. It also includes the current Learning panels (model check, tuning, news calls, the Exp-A shadow).

---

## 4. Data that needs to be added
1. **Bigger pre-deadline record** (`recordAdvice` v3), still refused by the Worker after the deadline:
   - every player with a fixture, not ~100 (about 60 KB a gameweek in KV);
   - add `p60`, P(return) and the model parts (statistical, form, odds, risk);
   - your recommended XI and captain;
   - each version's id;
   - **the experimental version's outputs alongside** (shadow), whatever the flag.
2. **Backtest results file** (`perf/backtest.json`, built from `backtest/`): per version, per gameweek, per player rows plus
   decision rows. It's published with the site. Adding a version means re-running the replay here and committing the file.
3. **Model registry** (`perf/versions.json`, committed): hand-written entries, so every change goes through review.
4. **Transfer replay** for GW5–11 (phase 3): bank, estimated free transfers, sale prices from purchase prices and price
   history. Labelled "rebuilt", since the free-transfer count is an estimate.
5. **Stability rule:** a learned weight may move only if the change holds when the newest gameweek is left out. This
   applies to `modelTune` and `calibrate`, and needs your approval because it changes the live model.

## 5. Data integrity rules (built in)
- Every figure is labelled Backtest, Live shadow or Simulated, with its sample size. Missing metrics show "Not available"
  and the reason, never a stand-in.
- Comparisons use identical gameweeks, players and starting squads.
- An arrow or "better" appears only when the 90% interval excludes no change; otherwise "Not enough evidence".
- Pre-deadline records are never overwritten after the deadline (enforced by the Worker).
- Backtests use only data from before each deadline (the replay harness), and the evaluation pool is chosen with
  pre-deadline information.

## 6. Implementation plan
| Phase | Scope | Size |
|---|---|---|
| **1. Data foundation** | `recordAdvice` v3 (full pool, `p60`, P(return), model parts, version ids, shadow outputs); backtest results export; version registry; the replay captures clean-sheet chance, P(return), the model's XI; stability-rule proposal | M |
| **2. Model tab, Overview, Predictions** | Tab and navigation (7 icons on phones), header strip, tiles, comparison table with tooltips, the four prediction charts, filters | M |
| **3. Decisions** | Captain and XI review, decision-replay points, title-chance trend, outcome attribution 2×2; transfer replay for GW5–11 | L |
| **4. Diagnostics, Versions, Learning** | Weakness detection and ranking, version compare, weekly report (moving the current Learning panels in) | M |
| **5. Checks** | `check_site` covers the new tab; screenshots on iPhone, iPad and desktop, light and dark; CLAUDE.md | S |

Each phase is deployed only after you see it. Nothing in phases 2–4 changes the live model.

## 7. Decisions needed
1. **Placement:** a new **Model** tab (7 icons on phones; recommended), or a Season sub-tab?
2. **Data:** approve recording v3 (full pool + shadow outputs) and the committed results and registry files?
3. **Transfer replay** for GW5–11 (phase 3, the largest piece), or start transfer metrics at GW12 with the saved advice only?
4. **Stability rule** for the learned weights (it changes live behaviour, so it's your call)?
5. **Optional:** a weekly scheduled cloud run that re-runs the backtest after each final gameweek and commits the results
   (no model changes). Otherwise I run it when we meet.
