# FC27: from an xP model to a league-win decision engine

Review and roadmap, written after GW15 (December 2026). **No model changes have been made.** Everything below is a plan,
to be approved before any code changes.

**Objective:** maximise the probability of winning "Bring It On!" (and of a paid place when the title is out of reach). The
expected points stay as one input, not the goal.

---

## 0. Ground rules for every change

| Rule | How it's enforced |
|---|---|
| **Preserve the baseline** | Today's `scoreCore` / `gwAdvice` / `titleSim` are frozen as `baseline` (tag `model-v15`). New parts run in *shadow mode*: computed and recorded next to the baseline, shown only in Season → Learning, until they're promoted. |
| **Test before deploying** | A candidate is promoted only if it beats the baseline on **held-out, walk-forward** gameweeks (fit on GW1…g−1, predict g). The bootstrap 90% interval of the gain, resampled by gameweek, must exclude zero, and calibration mustn't get worse. |
| **No untested weights** | Every constant is either fitted walk-forward or listed as an Assumption, with a test planned (inventory in §3). |
| **No invented data** | Where an input doesn't exist (past odds, shots, future European fixtures), the feature either waits until we've collected it or says it's missing. |
| **Avoid overfitting to recent weeks** | Few parameters, shrinkage towards priors (n/(n+k), with k fitted rather than chosen), parameters frozen per gameweek, and a check of stability across folds (GW6–10 against GW11–15). |

**The sample is small.** The full per-player data in `OS.gw` covers about 14 finished gameweeks of this season (about 300
players × 14 ≈ 4,000 player-matches with minutes). That's enough to calibrate a probability in broad bins and fit 3–6
parameters, but not a rich model. Earlier seasons from FPL itself are totals only (`history_past`). Per-gameweek data for
past seasons exists publicly (for example, the community archive of FPL gameweek files). Using it would multiply the
backtest sample by about 5, but it's an external source, so I'll only add it if you agree.

---

## 1. Capability review

Status key: ✅ implemented · 🟡 partly · ❌ missing.

### 1. Player points distributions (blank and haul probabilities): 🟡
- **Now:** each player is a single number (`expertScore` → `gp1`/`gp5`). `haulChance` gives P(2+ attacking returns) from a Poisson
  goal rate, or clean sheet × return for defenders. `scoreChance` gives P(goal). There's no blank probability and no full
  distribution. The league simulation treats a manager's week as Normal(mean, SD) with the SD measured from league residuals.
- **Weaknesses:**
  - Captaincy, bench and risk decisions mix a mean with a haul term weighted by hand (`capHaulW`, learned; bench `2 × haul + 0.15 − 0.25`, not learned).
  - FPL points are lumpy (2, 6, 12), not Normal, so the tails, which decide mini-leagues, are wrong.
  - Minutes uncertainty (0, a cameo, 90) isn't carried through into points.
- **Maths:** build a compound distribution per player and gameweek, conditional on the minutes state M ∈ {0, 1–59, 60+} with
  probabilities from `minutesProfile` (pAbsent, pCameo, p60):
  - goals G ~ Poisson(λ_g·m/90), assists A ~ Poisson(λ_a·m/90);
  - clean sheet ~ Bernoulli(P(team concedes 0)) if 60+;
  - goals conceded ~ Poisson(λ_opp) for the −1 per 2;
  - defensive contribution ~ Bernoulli(the player's per-90 hit rate);
  - bonus ~ categorical(0/1/2/3), fitted on how he contributes.

  Then compute the PMF over 0–30 points by exact enumeration (cheap), and from it P(blank) = P(≤2) and P(haul) = P(≥10).
  **Mean-preserving:** the distribution's mean is scaled to equal the existing xP, so the baseline's ranking is untouched
  and only the *shape* is new (this avoids a second, competing mean).
- **Data:** none new. `OS.gw` has minutes, points, xG, xA, xGC, saves, bonus and defensive contribution per match; the odds
  give λ for the next gameweek.
- **Measured by:**
  - ranked probability score and log loss of the PMF against realised points, walk-forward;
  - reliability diagrams for P(blank) and P(haul) in deciles;
  - all three compared with two baselines: Normal(xP, position SD) and the current `haulChance`.
- **Complexity:** medium. **Benefit:** high. It's the foundation for 4, 6 and 7.

### 2. Expected minutes and rotation for each upcoming gameweek: 🟡
- **Now:** `minutesProfile` covers the **next** gameweek. It blends the last 5 matches with season rates as (k + 2s)/(n + 2),
  where the prior strength 2 is untested. It adds availability, midweek effects (×0.85/0.93/0.97, Assumptions, learned
  once there are 8+ cases), notes and `CAL.start`. Later gameweeks use `rStart × availFor` (`predMins`), so the same start
  rate is used every week apart from flag returns.
- **Weaknesses:**
  - no per-week congestion (European weeks, three games in seven days);
  - no persistence (a player benched last week is more likely benched again);
  - the prior strength and midweek multipliers aren't fitted;
  - the learning loop (`learnGw`) shows "benching" and "early sub" as error categories but nothing feeds them back per horizon.
- **Maths:**
  - **Start probability:** a beta-binomial with an empirical-Bayes prior per position and team role. The prior strength
    is fitted by marginal likelihood on past gameweeks, which replaces the fixed 2.
  - **Transition model:** logistic regression for P(start in g+1) on started last week, minutes last week, days of rest,
    a cup or European match in between, the flag and the team's rotation rate. It has a handful of coefficients, fitted
    walk-forward.
  - **Horizon:** chain the transitions for k = 1…5 so uncertainty grows with distance.
  - **Output per gameweek:** P(start), P(60+), P(cameo), P(absent), feeding 1 and 3.
- **Data:** past minutes from `OS.gw` (have) and fixture dates (have). **Future** European and cup dates aren't in our
  feeds (ESPN gives only past or current days). Without them, future congestion is unknown and shows as "unknown", not
  guessed. A fixtures source for European dates would be new data, needing your agreement.
- **Measured by:**
  - Brier score and log loss for start and 60+ at horizons k = 0…4, against the current `minutesProfile` / `predMins`;
  - calibration curves per horizon;
  - the share of `learnGw` errors classed as benching or early sub.
- **Complexity:** medium. **Benefit:** high. Minutes are the largest single error source in the learning categories.

### 3. Multi-gameweek transfer optimisation (rolling and alternative paths): 🟡
- **Now:** `seqSearch` is a beam search over roll / one of the 3 best moves / two moves per week across the Planner horizon
  (3, 5 or 8). It scores the best-XI xP over max(4, N) gameweeks, minus hits, plus 1.2 × `xferRollF()` per extra free
  transfer. `gwXfersHTML` gives four one-week plans, and `leagueForMoves` attaches league chances.
- **Weaknesses:**
  - It maximises the **mean** only.
  - The candidate pool is pruned to the top 3 moves per week, so a two-step pathway (sell A to afford B next week) can be missed.
  - The roll value 1.2 is untested (only its scaling is learned).
  - Price changes aren't in the objective.
  - It doesn't plan chips together with transfers (`chipPlan` is separate).
  - Captaincy is inside the best XI, but bench cover isn't valued.
- **Maths:** sample average approximation:
  1. Draw S scenarios of all players' points over the horizon from 1 + 2 (+ 6 for correlation).
  2. For each candidate transfer path, compute the realised best XI per scenario (with captain and auto-subs).
  3. Score the path by P(league goal) through `simMe`, with mean points as a tie-breaker.

  Search with a wider beam, seeded by the current beam plus "money-enabling" moves. A mixed-integer programme is possible
  but heavy in the browser; the beam with scenario scoring is the practical version. Price change: expected value change
  from FPL's transfer-in/out deltas, applied to the bank only when it's realisable.
- **Data:** none new. Price direction already comes from FPL's projections; only scenario draws are added.
- **Measured by:** a walk-forward replay. From each past gameweek's real squad, bank and free transfers, plan with the data
  available then, and score the realised points of the first move (and path) against:
  - the baseline `seqSearch`;
  - rolling;
  - the greedy `gwBuys`.

  `xferLearn` already records the projected and realised gains: we'd add the new engine's plans there in shadow.
- **Complexity:** high. **Benefit:** medium. The current search is decent, and most of the gain comes via 1, 2 and 7.

### 4. Captaincy on mean, upside, downside and league-win probability: 🟡
- **Now:** among options within max(0.6, strategy) xP of the best, `capScore` = xP × note + `capHaulW` × haul + 0.8 × (1 − EO)
  when chasing (or 0.8 × EO when protecting):
  - `capHaulW` is learned by `capLearn` (replaying weights 0–6);
  - the 0.8 is untested.

  `leagueForCaptains` runs `simMe` with an assumed spread of 1.5 + 0.6 × xP, and says one week rarely moves it.
- **Weaknesses:**
  - no downside term (P(blank));
  - the EO term is hand-weighted;
  - the league view uses an assumed Normal spread, not the captain's real distribution;
  - EO comes from last gameweek's picks, not a prediction of this week's.
- **Maths:**
  - My captain gain against rival r is 2X_c·(1 − 1[r captains c]) − Σ_{c'≠c} X_{c'}·1[r captains c'] (more generally, over EO).
  - With the PMFs from 1 and the shared fixture outcomes from 6, simulate this week and pick c* = argmax P(final rank ≤ goal | c), using `simMe`.
  - This replaces both the haul weight and the EO weight with one objective. Upside, downside and EO all fall out of the simulation.
- **Data:** rivals' past captains, per gameweek, from `api/league-picks/{league}/{gw}` (exists); this week's predicted captains from 5.
- **Measured by:**
  - replay of GW1–15 captaincy decisions: realised captain points, and the change in simulated league-win probability, against the baseline `capScore`;
  - log loss of P(captain hauls) and P(captain blanks).
- **Complexity:** medium (after 1 and 6). **Benefit:** medium to high. Captaincy is the biggest weekly variance lever.

### 5. Rival behaviour and predicted decisions: 🟡 (minimal)
- **Now:**
  - free transfers (`freeTransfers`, an estimate that matched your live count);
  - chips left (`chipsLeft`);
  - a "likely captain" = the highest-xP player in their XI (`renderRivalWatch`);
  - rival squads held fixed for the next 5 weeks in `simBase`, then season form;
  - `CHIP_PTS` (BB 7, TC 5, FH 5, WC 4) assumed.
- **Weaknesses:**
  - Rivals are assumed never to transfer for 5 weeks.
  - The captain prediction ignores each manager's habits (template follower, contrarian, same captain every week).
  - Chip timing isn't predicted.
- **Maths, per manager, from their own history:**
  - **Captain choice:** a multinomial logit, P(c) ∝ exp(β₁·xP rank + β₂·overall ownership + β₃·last week's captain), with
    league-level β and each manager's own β shrunk towards it.
  - **Transfers:** P(k moves | free transfers, bank) from their record (Poisson, shrunk); P(buys j) ∝ exp(γ·[xP5, FPL net transfers in]).
  - **Chips:** a hazard by gameweek (double gameweeks, end of the half).
- **Data:** each rival's picks and transfers per finished gameweek. The picks are available (`league-picks`). Transfer
  histories are a public FPL endpoint per manager (29 calls, cacheable). Not invented, but new fetches.
- **Measured by:**
  - captain top-1 accuracy and log loss, walk-forward, against "highest xP" (baseline);
  - transfer predictions: precision@3 on actual buys;
  - for chips, a Brier score per gameweek.
- **Complexity:** medium to high. **Benefit:** medium. It matters most for EO in captaincy and for late-season covering decisions.

### 6. Correlated player and match simulations: ❌
- **Now:** `titleSim` draws each manager independently: Normal + a skill term. The 4-week residual blocks capture streaks
  but not shared players. Two managers with 12 of the same 15 players are simulated as unrelated, which **overstates**
  how much a differential is needed and misprices template risk.
- **Weakness:** the core of mini-league strategy (overlap, differentials) is invisible to the simulation.
- **Maths:**
  1. Per fixture, draw team goals from the de-margined odds, Poisson λ_home and λ_away (Dixon–Coles low-score
     correction ρ fitted on the season's results).
  2. Allocate goals to players multinomially by on-pitch xG share × the minutes state drawn in 2, and assists by xA share.
  3. Clean sheets and goals conceded follow from the team draw; bonus is drawn per player.
  4. Each manager's score = Σ picks × multiplier, with auto-subs.

  Correlation arises naturally from shared players and shared defences. For weeks beyond the next, λ comes from the model,
  and squads evolve by 5 (or stay fixed as a labelled assumption until 5 exists).
- **Data:** odds for the next gameweek (have); model λ for later (have); rivals' squads (have).
- **Measured by:**
  - on finished gameweeks, the covariance of weekly residuals between pairs of managers against their squad overlap: the
    simulation should reproduce that slope, and the independent model predicts zero;
  - head-to-head "who outscores whom this week" log loss across all 406 manager pairs, walk-forward, against the independent baseline.
- **Complexity:** high (performance: 29 managers × 5,000 sims per week is fine in a Web Worker). **Benefit:** high for every
  league-facing decision.

### 7. Dynamic risk by deficit and gameweeks left: 🟡
- **Now:**
  - `leagueCtx` stance from thresholds (chase if the gap > max(25, 2.5 × weeks left)), all untested;
  - the "Chase" toggle is SD ×1.35 at −0.4 points a week (Assumptions);
  - the goal switches from paid places to the title at 85% top-6.
- **Weakness:** risk appetite is set by hand rather than derived. The right amount of variance depends on the gap, the weeks
  left, the rivals' variance and overlap, and this changes weekly.
- **Maths:** no stance at all. Every decision d (captain, transfer path, chip, bench) is scored by P(rank ≤ goal | d) from the
  simulation in 6. When you're behind, the objective rewards variance automatically: P(X > gap) rises with σ when gap > μ.
  When you're ahead, it penalises variance. The "cost" shown is the xP given up, as now.
- **Data:** none beyond 1 and 6.
- **Measured by:**
  - We can't backtest league wins (one season, one league).
  - **Policy simulation:** run the remaining season in the simulator under "max xP" against "max P(win)" policies, and check P(win) gains with confidence intervals.
  - **Sanity checks:** the derived chase/protect behaviour must match theory (more variance-seeking as the gap per remaining week grows).
  - **In season:** a calibration log of the weekly P(win) forecasts.
- **Complexity:** medium (after 1 and 6). **Benefit:** high late in the season.

### 8. Eye-test observations with confidence and time decay: 🟡
- **Now:**
  - notes with overall calls, categories and text signals;
  - a hard expiry (`until`: this week, 3 weeks, or none);
  - effect sizes as Assumptions (trust +10%, rotation ×0.75 start, injury cap 50%), capped at +20% / −55%;
  - `noteWeight` scales each type by its record (0.5–1.4).
- **Weaknesses:**
  - no confidence level;
  - a step-function expiry instead of decay;
  - starting effect sizes untested;
  - a note can stack with an FPL flag and news for the same fact (double-counting availability, see 10).
- **Maths:**
  - **Effect** on the log scale: w_type × c × exp(−Δgw/τ_type), where c ∈ {0.5, 1, 1.5} is the confidence you give (low/med/high).
  - **Learning:** w and τ by maximum likelihood on noted players' outcomes against the model without the note, shrunk to 0
    until n is large.
  - **Availability notes** combine with flags by min(), not by product.
- **Data:** note history with timestamps (`at`) and the predictions saved with note keys (have). Add a confidence field.
- **Measured by:** a paired test on noted players: did the note move the projection closer to deserved points (and to
  minutes, for selection notes)? Also the win rate by confidence level.
- **Complexity:** low to medium. **Benefit:** low to medium. The sample is small, but it keeps the human touch honest.

### 9. Probability calibration and walk-forward backtesting: 🟡
- **Now:**
  - `calibrate` gives per-position factors against deserved points (shrunk k/(k+4));
  - context buckets (`ctxFactor`);
  - `modelTune` walk-forward on 3 parameters (form weight, pull to mean, points against underlying);
  - `csCal`;
  - news calls with a Brier score;
  - the model-sum check (85–115%).
- **Weaknesses:**
  - Point-error metrics only for xP (MAE about 9.1).
  - No calibration curves for the probabilities the site shows (start, 60+, score, clean sheet, haul, title).
  - No single harness or promotion rule.
  - Past inputs aren't stored, so the odds layer can never be backtested honestly. The odds have been overwritten.
- **Maths:**
  - **Walk-forward harness:** for g = 6…last, freeze the inputs at g, fit on < g, predict g.
  - **Metrics:**
    - MAE and RMSE on points;
    - Spearman rank by position;
    - top-k hit rate;
    - log loss, Brier score and expected calibration error (ECE) for each probability, with reliability diagrams.
  - **Comparison:** a paired bootstrap by gameweek between baseline and candidate.
  - **Recalibration:** where needed, isotonic or Platt scaling on the probability outputs, fitted walk-forward only.
- **Data:** **start storing input snapshots now**: odds, flags, prices and news outlooks per gameweek in KV (`snap:{gw}`),
  so future backtests use what was known at the time. Nothing in the past can be reconstructed except from `OS.gw` and the
  saved `rec` predictions.
- **Measured by:** this is the measuring tool itself. Its own check: the baseline's reported errors must match the existing
  `modelTune` and `learnGw` numbers.
- **Complexity:** medium. **Benefit:** very high. It gates everything else.

### 10. Overlapping inputs and double-counting: ❌ (no systematic check)
- **Now:** some fixes were made one at a time (GW12: odds divided by the team's own xG; GW15: appearance and clean sheet
  points only if he plays). There's no audit.
- **Likely overlaps to test:**
  - **Team strength appears up to 7 times:**
    1. bookmaker λ (next gameweek);
    2. FDR;
    3. `fxAttMult` / `fxDefMult` (recent xG);
    4. `sosA` / `sosD`;
    5. context bucket λ low/mid/high;
    6. context bucket fixture easy/hard;
    7. position × fixture bucket and the opponent's leaky/tight bucket.

    Context factors are learned **one bucket at a time** and then **multiplied**. Easy fixtures and high λ are strongly
    correlated, so the product counts the same effect twice.
  - **Form:**
    - `proj` form weight (tuned);
    - the context form hot/cold bucket;
    - `stratHistW`;
    - the momentum hold rule.
  - **Availability:**
    - FPL flag (`availability`);
    - learned flag rates (`NCAL`);
    - news outlook;
    - injury notes and text signals;
    - `mw-fit`;
    - `CAL.start`.
  - **Bonus:** bonus per 90 in `modelPts`, while `proj`'s points per game already includes bonus.
- **Maths:**
  1. Fit the context buckets **jointly** (a ridge-penalised log-linear model of deserved/projected on all bucket indicators
     together), not as separate marginal ratios.
  2. **Leave-one-layer-out ablation** in the harness: a layer whose removal doesn't hurt held-out error is dropped.
  3. **Calibration slope:** regress realised on projected deviations from the position mean. A slope well below 1 means
     the adjustments overreact (the signature of double-counting).
  4. Availability factors combine by min(), not product.
- **Data:** the saved predictions already include `fd`, `h`, `tf`, `fo`, `pp`, `pen` and `oga`.
- **Measured by:**
  - held-out error and calibration slope, joint against product;
  - ablation table per layer.
- **Complexity:** low to medium. **Benefit:** high (cheap correctness).

### 11. Decision validation (poor decision against unlucky outcome): 🟡
- **Now:**
  - `learnGw` judges players against `deservedPts` (xG-based) and classes errors ("good pick, unlucky", "lucky output", …);
  - `capLearn` replays haul weights by **realised** captain points;
  - `xferLearn` judges transfers by realised points;
  - `warnLearn` by outcomes.
- **Weakness:** the decision reviews reward luck. A captain who scored a deflected goal from 0.1 xG makes a bad weight look good.
  With 15 weeks, noise dominates.
- **Maths:** for each recorded decision,
  - decision quality = E_ex-ante[chosen] − max over alternatives E_ex-ante[alt], using only the information saved before the deadline;
  - luck = realised − expected;
  - "deserved outcome" = the same comparison on `deservedPts` (finishing luck removed).

  Report a 2×2 (good/bad decision × good/bad outcome). Feed the learning loops (`capLearn`, `xferLearn`) with deserved
  outcomes instead of points, which roughly halves the noise. Also flag hindsight information (news that arrived after the deadline).
- **Data:** recorded advice (`rec`), `deservedPts` (have).
- **Measured by:**
  - do the learned weights become more stable across folds (variance of the chosen `capHaulW` by fold)?
  - does decision quality predict future deserved gains better than realised outcomes do?
- **Complexity:** low. **Benefit:** medium. It makes every learning loop less noisy.

---

## 2. Prioritised roadmap

The order is chosen on three grounds: measurement before modelling, foundations before decisions, and cheap correctness
fixes first.

| # | Phase | Work | Why now | Gate to promote | Size |
|---|---|---|---|---|---|
| 1 | **0: Measure** | Walk-forward harness, metrics and reliability diagrams; freeze `baseline`; shadow mode in Season → Learning | Nothing else can be judged without it | Reproduces the current `modelTune` / `learnGw` numbers | M |
| 2 | 0 | Start saving input snapshots per gameweek (odds, flags, prices, outlooks) | Every week not saved is lost for backtests | — (data collection) | S |
| 3 | 0 | Double-counting audit: ablation, calibration slope, joint context fit, min() for availability | Cheap, may fix bias today | Held-out MAE not worse; slope closer to 1 | S–M |
| 4 | 0 | Decision validation (ex-ante quality, deserved outcomes) feeding `capLearn` / `xferLearn` | Cleaner learning signal for all later work | Fold-stability of learned weights improves | S |
| 5 | **1: Distributions** | Per-player points PMF (mean-preserving), P(blank) and P(haul) | Foundation for captaincy, risk and simulation | RPS and log loss beat both baselines; reliability within ±3 pts per decile | M |
| 6 | 1 | Per-gameweek minutes model (empirical-Bayes prior, transitions, horizon) | Largest error source | Brier for start and 60+ better at k = 0 and k = 1–4 | M |
| 7 | **2: League engine** | Correlated match simulation (team goals → players → managers) in a Web Worker | Makes overlap and differentials visible | Reproduces the residual-covariance vs overlap slope; head-to-head log loss beats the independent model | L |
| 8 | 2 | Risk objective: every decision scored by P(goal) | Replaces the hand-set stance and chase toggle | Policy simulation: P(win) gain, CI excludes 0 | M |
| 9 | 2 | Captaincy on P(goal) with the captain's distribution and predicted rival EO | Biggest weekly lever | Replay GW6–15: not worse on deserved captain points; higher simulated P(win) | M |
| 10 | **3: Planning** | Scenario-scored transfer paths (wider beam, price change, chip interplay) | Builds on 5–9 | Walk-forward replay of first moves beats `seqSearch` on deserved gain | L |
| 11 | 3 | Rival behaviour model (captain logit, transfer propensity, chip hazard) | Improves EO and the simulation's future squads | Captain top-1 accuracy and log loss beat "highest xP" | M–L |
| 12 | **4: Human layer** | Notes: confidence, decay, learned w and τ, no stacking with flags | Small sample; best done once the harness exists | Paired test: noted projections closer to deserved | S |

Sizes: S ≈ one session, M ≈ 2–3, L ≈ 4+.

**What changes for you, and when:**
- **Phases 0 and 1:** you see new panels in Season → Learning (calibration, ablation, shadow results). No advice changes until a gate passes.
- **Phase 2:** the first visible change. The captain card and Rivals show "P(win) if you…" from the correlated simulation,
  and the Chase/Steady toggle is replaced by the chosen objective.
- **Phase 3:** the Planner's paths are scored on league chances.

---

## 3. Untested weights in the current model (to fit or test in Phase 0)

| Constant | Where | Status |
|---|---|---|
| Captain league factor 0.8 × EO | `gwAdvice` `capScore` | Untested |
| Chase SD ×1.35, −0.4 pts/wk | `simBase` | Assumption |
| Stance thresholds 25 pts, 2.5 × weeks left | `leagueCtx` | Untested |
| Chip values BB 7, TC 5, FH 5, WC 4 | `CHIP_PTS` | Assumption |
| Manager skill SD 2.5/wk; projection blend 0.65 / 0.35; form pull 0.5 | `simBase` | Untested |
| Start-rate prior strength 2 | `minutesProfile` `blend` | Untested |
| Midweek multipliers 0.85 / 0.93 / 0.97, swap boosts 0.5 / 0.3 | `mwStartEffect` | Assumption, learned from 8+ cases |
| Note effects (trust +10%, rotation ×0.75 / ×0.8, injury cap 50%, text signals) | `NOTE_TAGS`, `NOTE_SIGNALS` | Assumption, scaled by `noteWeight` |
| Roll value 1.2 per extra free transfer | `seqSearch` | Untested (scaling learned) |
| Bench value 2 × haul + 0.15 pens − 0.25 low clean sheet | `gwAdvice` `benchV` | Untested |
| Move spread 1.5 + 0.6 × xP | `leagueForMoves` | Assumption |
| Wildcard −2 pts/wk | `chipPlan` | Assumption |
| Non-penalty xG 0.76 × 0.11 | `npxg90` | Estimate |
| Learned already: form weight, mean-pull, points/underlying (`modelTune`), haul weight (`capLearn`), clean sheets ×1.14 (`csCal`), position and context factors, roll scaling, news bands | — | Learned (walk-forward or replay) |

---

## 4. Decision needed

1. Approve Phase 0 (items 1–4) to start. It changes no advice.
2. Should we add the public archive of past seasons' per-gameweek FPL data? It gives about 5× the backtest sample. It's an external dataset.
3. Should we fetch the rivals' transfer histories (29 public FPL calls, cached) for item 11?
