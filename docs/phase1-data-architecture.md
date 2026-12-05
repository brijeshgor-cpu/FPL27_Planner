# Phase 1: data foundation for the Model Performance dashboard

December 2026, before the GW15 deadline (GW14 in progress). This is the report you asked for before Phase 2.

## 0. The live decision engine is unchanged
- **Nothing was deployed.** The live site is still the build frozen as FC27 Baseline v1 (`models/baseline-v1/index.html`,
  sha256 `6c5cd665…`, the same file as `baseline/fc27-baseline-v1/`).
- **Site source:** the only change is the experimental stability rule in `site/src/js/13-model-plus.js`, behind a flag
  (`?exp=stab`, or store `tuneRule = "stab"`). Without the flag it runs exactly as before:
  - the replay samples carry one extra field, `g`, that nothing reads;
  - the "already tuned" check also compares whether a stored tune came from the rule.
  - `check_site` passed on the new build (model check 90%, all 21 sub-tabs, desktop and iPhone).
- **Phase 1 runs outside the site.** It runs the models offline, in a headless browser, on recorded inputs. The site
  doesn't record or show anything new yet. The plan's "`recordAdvice` v3" (a bigger record saved by the live site) has
  been replaced by this offline capture:
  - it records more (every player, every model, the exact inputs);
  - it needs no site change or deploy;
  - it can't touch the live decision.

## 1. Architecture

```
FPL / Worker API ──► snapshot.cjs ──► perf/inputs/{kind}/gw{G}/{stamp}.json.gz      input bundle: every API response the
   (live, before      (headless                                                      models asked for, recorded once
    the deadline)      Chromium,      perf/snapshots/{kind}/gw{G}/{stamp}/{model}    each model's outputs on that bundle
                       clock fixed)                                                  (.json, or .json.gz from now on)
FPL results ───────► evaluate.py ───► perf/results/outcomes/gw{G}.json.gz           frozen once the gameweek is final
   (/api/gwstats,                     perf/results/metrics.json                      metrics, CIs, verdicts (regenerated)
    league picks)                     perf/backlog.json  (auto evidence + recommendation only)
Live site KV ──────► export_live_records.py ► perf/live-records/{recs,newsrecs,calib}/…   the site's own saved records
All of the above ──► validate.py ───► perf/results/validation.json                  integrity report (exit 1 on failure)
                     perf/manifest.jsonl  append-only: path, sha256, type, gw, model, build and input hashes, times
                     perf/versions.json   model registry (hand-edited, reviewed)
                     models/{id}/index.html  frozen model builds (one file per version)
```

- **kind:** `live` is captured before a real deadline. `backtest` is rebuilt from data before a past deadline
  (`backtest/README.md`). The two are kept separate in every metric.
- **Models registered:**

  | Model | What it is | Status |
  |---|---|---|
  | `baseline-v1` | The live model | Accepted, live |
  | `exp-a-v0.1` | Overlap-aware league simulation | Refining |
  | `exp-s-v0.1` | Stability rule, anchored on the first fit | Superseded, kept for the record |
  | `exp-s-v0.2` | Stability rule, starting from the defaults | Experimental, awaiting your review |
  | `bench-naive-v1` | Highest naive expected points: last-4 average, independent of every FC27 model | Benchmark |
  | `bench-fpl-ep` | FPL's own `ep_next` | Benchmark, from GW15 only, because FPL doesn't publish past values |

- **Separation:** each experimental model is its own frozen file with its own flag. The live build has every flag off,
  and the experiments never write to the Worker. Exp-A and Exp-S are separate experiments, so each effect can be measured
  on its own.

## 2. Historical data availability

| Data | GW1–4 | GW5–11 | GW12–13 | GW14 | GW15 on | How it's used |
|---|---|---|---|---|---|---|
| Player stats per gameweek (`/api/gwstats`) | ✓ | ✓ | ✓ | after it's final | ✓ | Rebuilds, outcomes |
| League picks, all 29 managers | ✓ | ✓ | ✓ | ✓ | after each deadline | League model, fielded XI |
| Your history: bank, value, transfers, hits, chips | ✓ | ✓ | ✓ | ✓ | ✓ | Transfer replay |
| Purchase and sale prices | Rebuilt | Rebuilt, checked | Rebuilt | Rebuilt | FPL Pick Team | Transfer replay |
| Free transfers | Rule | Rule | Rule, checked against your count of 3 | Rule | FPL | Transfer replay |
| Pre-deadline injury flags and news | ✗ | ✗ | Saved predictions only | Saved predictions only | ✓ live bundle | Live only |
| Bookmaker and scorer odds | ✗ | ✗ | ✗ (only inside saved predictions) | ✗ | ✓ live bundle | Live only |
| Site's saved predictions (`/api/rec`), about 100 players | ✗ | ✗ | ✓ | ✓ | ✓ | Live-record metrics |
| Saved plans and warnings (`xsp`, `wn`) | ✗ | ✗ | ✗ | ✗ | ✓ | Transfer and warning review |
| Full pre-deadline model outputs, all models | Rebuilt (backtest) for GW5–14 | | | | ✓ live snapshots | All metrics |
| FPL `ep_next` | ✗ | ✗ | ✗ | ✗ | ✓ | `bench-fpl-ep` |

- **GW1–4** can't be scored: the benchmark and the pool need 4 finished gameweeks before the deadline, and the model needs
  6 to tune.
- **GW5–13** are scored as rebuilt backtests: no odds, flags, news, notes or Pick Team, as in the baseline evaluation.
- **GW14:** a backtest snapshot is saved and will be scored when the gameweek is final.
- **GW15:** the first live snapshots (two captures, 22:12 and 22:22 UTC, odds 11 hours old) are saved, and will be scored
  after GW15.

## 3. Snapshot methodology
1. **One input bundle per capture.** For a live capture, every API request any model makes is fetched once and recorded:
   status, body and time. Every model then reads that recording, so all models see byte-identical inputs. Owner-only
   endpoints are never recorded.
2. **Frozen builds.** Each model is a fixed HTML file. Its sha256 is stored in the registry and in every manifest row. A
   small read-only harness (`window.FC27X`) is added when the file is served, not written into it.
3. **Fixed clock.** A live capture runs at the actual time. A backtest runs 3 hours before the deadline. A re-run uses the
   bundle's capture time.
4. **Seeds.** titleSim 20260, simMe 4242, and Exp-A draws on the same seeds. The model uses no `Math.random`.
5. **Timestamped, versioned, write-once:**
   - files are named by capture time and opened with the exclusive-create flag (`wx`/`xb`), so an existing file can't be
     overwritten;
   - every file is listed with its sha256 in the append-only `perf/manifest.jsonl`;
   - a live capture refuses to run after the deadline;
   - once committed, `validate.py` fails if git shows a data file changed after its first commit.
6. **Adding a model later** (`snapshot.cjs add`):
   - it runs on the same saved bundle;
   - it refuses if the new model asks for anything the bundle doesn't hold, rather than fetching it now with hindsight.
   - This happened once: Exp-S on the first GW15 bundle wanted two player histories that weren't recorded, so it wasn't
     added there. The second GW15 capture holds all models.
7. **Reproducibility, proven twice:**
   - the GW15 live bundle re-run (`rerun`) gave byte-identical players, plan, league chances and state for both models;
   - a fresh rebuild of GW9 in a scratch copy gave identical outputs.

**Each snapshot holds, for all 677 players with a fixture:**
- xP for 1 and 5 gameweeks;
- start, 60+ and 70+ minutes, play and cameo chances, and expected minutes;
- haul chance, scoring chance, goal and assist λ, P(return) and clean sheet chance;
- the model's layer parts;
- FPL's `ep_next`, price, status and chance of playing.

**It also holds:**
- **The plan:** squad, bank, free transfers, best XI, captain, vice and candidates, transfers with gain and hits, chip
  advice and warnings.
- **The captain on the XI you actually fielded** (backtest only, for scoring).
- **League chances** for all 29 managers, steady and chase.
- **The state:** tune parameters, the Exp-S path, calibration, notes and whether odds were present.
- **Freshness:** the odds' fetch time, recorded and missing requests.

## 4. Benchmark and evaluation design
- **Same conditions:**
  - every model is scored on the same gameweeks and the same players;
  - the backtest starts each model from the same squad: your squad before each deadline;
  - captains are judged on the XI you actually fielded.
- **Evaluation pool:**
  - **Model-free:** every player with a fixture who started at least one of the 4 finished gameweeks before the deadline,
    about 300 a week (2,714 player-weeks, GW5–13).
  - **First version:** it used the union of each model's top 200. Adding Exp-S then moved the baseline's own MAE from
    2.331 to 2.335, so that version was replaced. A model's score must not depend on what it's compared with.
- **Benchmark (`bench-naive-v1`), deliberately simple and independent:**
  - xP is the last-4 average points;
  - start chance is (starts + 0.5) / 5, smoothed so a 0-or-1 share isn't punished without limit by the Brier score;
  - it captains the highest xP in the fielded XI.
- **Metrics:**
  - xP: MAE, RMSE, bias and |bias|;
  - rank correlation within each gameweek;
  - average points of the top 20 by xP;
  - start-chance Brier score;
  - captain points and regret on the fielded XI.

  Transfer and league metrics come in Phases 2–3.

## 5. Uncertainty: why 90%, and how correlation is handled
- **Correlation:**
  - **Within a gameweek, players share shocks:** fixtures, rotation, a team collapsing, a goal-fest. So 2,714
    player-weeks are not 2,714 independent observations.
  - **The unit of resampling is the gameweek** (cluster bootstrap, B = 5,000, seed 20261205). Comparisons are paired: both
    models' gameweek totals are resampled together, so shared luck cancels.
  - **Sensitivity check:** a nested bootstrap (gameweeks, then clubs within each gameweek) captures team-level correlation
    too. Its intervals are reported beside the main ones and are about 25–60% wider.
- **Why 90%:**
  - With 9 gameweeks, a 95% interval is so wide that almost nothing practical could ever pass.
  - These decisions are reversible: a version can be rolled back the next week.
  - 90% balances false alarms (1 in 20 per side) against missing real gains.
  - The nested intervals and the practical thresholds guard against over-reading a single 90% result.
- **Statistical against practical:**
  - **"Significant":** the 90% interval excludes zero.
  - **"Practical":** the gain also beats a threshold for the smallest change worth acting on. These thresholds are
    **Proposed: please set them.** xP MAE 0.05, RMSE 0.05, |bias| 0.10, rank correlation 0.02, top-20 0.2 points a
    player, Brier 0.005, captain 0.5 points a week.
  - **Verdicts:** "better/worse: significant and practical", "significant but below the practical threshold", or "no
    detectable difference".

**Results, backtest GW5–13 (tuning GW5–9 / validation GW10–13):**

| Metric | Baseline v1 | Exp-S v0.2 | Benchmark | Baseline − benchmark (90% CI) | Verdict |
|---|---|---|---|---|---|
| xP MAE | 2.18 (2.22 / 2.13) | 2.19 | 2.27 | −0.09 (−0.15 to −0.03) | Better, practical |
| xP RMSE | 2.89 | 2.89 | 3.12 | −0.24 (−0.29 to −0.19) | Better, practical |
| xP bias | +0.23 | +0.25 | +0.19 | |bias| +0.04 (−0.08 to +0.16) | No difference |
| Rank correlation | 0.37 (0.36 / 0.39) | 0.37 | 0.31 | +0.06 (+0.05 to +0.08) | Better, practical |
| Top-20 points a player | 4.68 (4.25 / 5.23) | 4.71 | 3.85 | +0.83 (+0.32 to +1.36) | Better, practical |
| Start Brier | 0.185 | 0.185 | 0.182 | +0.003 (−0.001 to +0.006) | No difference |
| Captain points a week | 5.4 | 6.3 | 4.3 | +1.1 (−2.2 to +4.4) | No difference (9 weeks) |

Exp-A is identical to the baseline on all of these by design (it only changes league chances).

**Correction to the GW13 evaluation:**
- **What it said:** the start chances were *worse* than a naive rate (Brier +0.0078, CI excluding 0).
- **What's true:** that held only on the baseline's own top 200 against a last-3 rate. On the model-free pool and the
  benchmark here, the difference is +0.003 (−0.001 to +0.006): not detectable.
- **The overconfidence itself is confirmed:** 95%+ predicted, 92.0% started (n = 926). BL-2 has been updated.

## 6. Transfer replay (GW5–11): data audit
`backtest/transfer_audit.py`, results in `perf/results/transfer-audit.json`:
- **Team value:** rebuilt as the sum of each player's price at his last match before the deadline, plus bank. It
  **matches FPL's recorded team value exactly in every gameweek, GW5–14** (difference 0).
- **Purchase and sale prices:** the transfers list (which includes the GW3 wildcard), plus GW1 prices and FPL's sale rule.
  They **match FPL's Pick Team for all 15 players at GW15**.
- **Free transfers:** FPL's rule (1 a week, at most 5, wildcard and free hit keep the count). It **matches both facts we
  have:** 3 before GW12 (your count) and 1 before GW15 (FPL).
- **Squad changes and hits:** squad changes match the transfers list each week, and hits match the free-transfer count.
- **Chips:** BB GW1, WC GW3, TC GW4; the Free Hit is unused.
- **Verdict: GW5–14 are reliable for a transfer replay.** No period has to be excluded.
- **What a replay can't use:** pre-deadline flags, news, odds and Pick Team for GW5–11, which were never stored. It can
  use only the rebuilt inputs, labelled as such.
- **Possible error:** a price change between a player's last match and the deadline would make the price 0.1m off. The
  value check found none.

## 7. Stability rule (experimental only: Exp-S)
**Problem:** `modelTune` re-picks three settings each week by grid search on every replayed start:
- the form weight (fw);
- the pull to the position average (k);
- the points-against-underlying balance (a).

Its form weight jumped 0 → 0.6 → 0 → 0.3 → 0.6 over GW9–13 on about 1,000–1,600 starts.

**Rule:** let the current settings be θ and the new best fit on all replayed starts up to gameweek c be θ̂. Settings move to
θ̂ only if both hold:
1. **It holds without the newest gameweek:** on the starts before gameweek c, err(θ̂) < err(θ). A change driven by one
   week fails.
2. **The gain is real:** the mean squared-error gain Δ = (1/n) Σ_i [(ŷ_i(θ) − y_i)² − (ŷ_i(θ̂) − y_i)²] exceeds 2 standard
   errors. The SE is clustered by gameweek: with D_g the summed gain in gameweek g and m gameweeks,
   SE = √(m/(m−1) · Σ_g (D_g − D̄)²) / n.

Otherwise θ stays. It walks forward from the first gameweek with 400+ starts and starts from the hand-set defaults the model
used before tuning existed (fw 0.3, k 6, a 0.45).

**Versions:**
- **v0.1** started from the first fit (GW7, the noisiest) and then never moved, so it was anchored on noise.
- **v0.2** starts from the defaults.
- Both are kept and their results are the same: v0.2's first move, from the defaults to (fw 0, k 16, a 1), passed easily
  (gain 0.129, SE 0.020). No later move passed:
  - GW8: doesn't hold without GW8;
  - GW9–12: gain 0.03–0.06 against an SE of 0.05–0.08.

**With and without the rule, GW5–13:**

| | Without (baseline) | With (Exp-S v0.2) | Difference (90% CI) |
|---|---|---|---|
| Setting changes, GW8–13 | 5 | 0 | |
| xP MAE | 2.179 | 2.194 | +0.015 (+0.008 to +0.021): significant, but under a third of the 0.05 practical threshold |
| Rank correlation | 0.373 | 0.367 | −0.006: significant, not practical |
| Top-20 points | 4.68 | 4.71 | No detectable difference |
| Captain points a week | 5.4 | 6.3 | +0.9 (0 to +2.7): one disagreement (GW13), no detectable difference |

**Reading it:**
- The rule costs a little accuracy, about 0.015 points a player.
- In return it stops the settings from flipping week to week.
- The baseline's re-fitting still wins slightly in-sample, because it re-fits on the very data it's scored against.
- The rule's case is consistency of advice, not accuracy.
- **It isn't applied to the live model.** Your decision is needed.
- **Scope:** `modelTune` only. `calibrate` and the context buckets already shrink by sample size. Applying the rule there
  is a follow-up once they have live history.

## 8. Validation checks (`backtest/validate.py`, run by every scheduled run)
1. Every manifest file exists and its sha256 matches.
2. Every data file is in the manifest: nothing added by hand.
3. Every capture is before its deadline. Saved site records after the deadline are excluded.
4. All models in one snapshot share the same input bundle.
5. Each model build matches the registry and the frozen file.
6. Schema: 600+ players, required fields, no page errors, a captain chosen.
7. Once committed, a data file never changes (checked in git).
8. Frozen outcomes are final.
9. Freshness: the odds' age at capture (warning over 36 hours or for the wrong gameweek), and missing requests.

**Current result:** 80 files, 0 failures. The only warning was "not committed yet", and it clears with this commit.

## 9. Scheduled run
- **What runs:** `backtest/weekly.sh`, from a scheduled cloud session twice a day (05:17 and 17:17 UTC). Each run:
  - copies the site's saved records;
  - captures a live snapshot when the deadline is within 30 hours and none was taken in the last 20, so about two a
    gameweek;
  - freezes results once a gameweek is final;
  - re-computes metrics and the backlog evidence;
  - validates, then commits `perf/` to the development branch.
- **What it never does:** change weights, the site's source or the deploy.

## 10. Model Improvement Backlog (`perf/backlog.json`)
- **Contents:** six items (BL-1 to BL-6), each with every field you asked for:
  - description, evidence, frequency, impact, confidence;
  - proposed solution, complexity, priority, status, validation.
- **After each final gameweek:** `evaluate.py` refreshes each item's `auto` evidence (value, comparison, trend) and the
  recommendation. The score is impact × confidence × frequency ÷ complexity over open items.
- **Recommendation now: BL-2**, start-chance recalibration. A recommendation only: nothing is implemented without your
  approval.

## 11. Limitations
- **Few gameweeks:** 9 backtest gameweeks (GW5–13). Captain and league metrics can't separate models yet.
- **Backtests lack odds, flags, news and notes.** Live snapshots from GW15 have them, so backtest and live are reported
  separately.
- **GW14 and GW15 are pending:** not final yet.
- **FPL's `ep_next` benchmark** exists only from GW15.
- **The site's own saved records** (GW12–15) cover about 100 players a week, and only the last save before each deadline
  survives in the Worker. Copies kept from now on are frozen.
- **Rebuilt backtests use current values for a few fields:** penalty order, FDR, ownership and prices (as in the baseline
  evaluation). None of these drives xP much.
- **The practical thresholds are proposals,** waiting for you to set them.
- **Storage:** about 1.5 MB a gameweek in git from now on, with snapshots gzipped.

## 12. Reproducing
```
node backtest/snapshot.cjs backtest --gw 9                     # rebuild + all models (needs backtest/cache, README)
node backtest/snapshot.cjs live                                # before a deadline
node backtest/snapshot.cjs rerun --bundle perf/inputs/…gz      # reproducibility check
node backtest/snapshot.cjs add --bundle perf/inputs/…gz --models exp-s-v0.2
python3 backtest/evaluate.py && python3 backtest/validate.py && python3 backtest/transfer_audit.py
```

## 13. Phase 2: the Model tab (GW15)

The site has a Model tab (Overview, Predictions, Decisions, Diagnostics, Versions, Learning) drawn from
`perf/results/dash.json`, which `backtest/dashboard.py` builds at the end of every `weekly.sh` run. Nothing in it is
computed in the browser beyond plotting, and nothing in it changes the model.

- **Run log:** `perf/runs.jsonl` gets one line per run (trigger, status, failed step, snapshot decision, new files, this
  run's validation), written by a shell `trap` even when a step fails. The tab shows a red warning for a failed scheduled
  run and an amber "missed" warning when the last scheduled run is over 13 hours old.
- **Validation** now reports each check separately (`complete`, `immutable`, `identical`, `leakage`, `duplicates`,
  `freshness`), with a structural leak check of every rebuilt bundle (no gameweek stats, picks, transfers, results or
  player histories from the gameweek or later) and a duplicate check (same path, same content, or two snapshots for one
  capture and model). Tested: four planted leaks caught; a repeat run adds no files; a tampered file fails the run.
- **More measures:** expected minutes error and bias; Brier scores for 60+ minutes, a return and a 10+ haul; error by
  position; predicted vs actual by xP band; reliability bins for each probability; each split (all, tuning, validation).
- **Delivery:** the Worker's `/api/perf` proxies the committed file from the branch (5-minute cache); until that Worker
  is deployed, the page reads the same file from raw.githubusercontent.com.
