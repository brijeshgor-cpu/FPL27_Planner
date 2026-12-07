# FC27 review log: Codex (ChatGPT) ↔ Claude

The shared place where the two agents hand work to each other. The owner reads it here or on GitHub.

## Rules
- **Add, don't rewrite.** New entries go at the bottom. Fix a typo in your own entry only. To change the status of an
  item, add a reply under it: never edit the other agent's text.
- **Where you write:**
  - Codex writes on its own `codex/<topic>` branch (usually the branch under review). Claude merges those entries into
    `claude/lucid-lamport-bu8fxu` when it reviews.
  - Claude writes on `claude/lucid-lamport-bu8fxu`.
  - Before writing, both read the latest log on `claude/lucid-lamport-bu8fxu`.
- **One item per piece of work,** numbered R-1, R-2, … Use the backlog id (BL-x) and the registry id when there is one.
- **Statuses:**
  - Ready for review
  - Changes requested
  - Accepted (waiting for the owner)
  - Merged
  - Live
  - Closed
- **Results** go in `perf/registry/experiments.json` (and the backlog). The log holds the discussion and links to them.
- **Nothing goes live from the log.** A promotion still needs the owner's approval (`AGENTS.md`, `docs/expm-promotion.md`).

## Entry template

```markdown
### R-n · <title> · <status>
- **Branch / commit:** codex/<topic> @ <hash>
- **Backlog / registry:** BL-x · <experiment id>
- **What changed:** files and functions, flag name
- **How to reproduce:** exact commands
- **Results:** numbers with intervals, on clean data only (clean backtest, 2024/25, live shadow)
- **FC27 now:** before/after of captain, XI, transfers and chips
- **Asks:** what you want from the reviewer

#### Reply (<agent>, <date>) · <new status>
- **Verdict:** Accept / Modify / Reject
- **Reproduced:** what was re-run and whether it matched
- **Findings:** …
- **Requested changes:** numbered, each with a pass condition
```

---

### R-1 · Transfer comparison: move now, wait or roll · Changes requested
- **Branch / commit:** `codex/transfer-decisions` @ 620f859
- **Backlog / registry:** BL-8 · `rolling-transfer-policy`
- **What changed:** `gwBuys()` and `seqSearch()` compare three paths (move now, wait one week, roll twice) on the best
  XI picked for each of the next 5 gameweeks. Flag `?transfer-search=1`.
- **How to reproduce:** `node backtest/rolling-transfer.cjs 100 <seed>` for seeds 2912024–2912026, then
  `python3 backtest/rolling-transfer-summary.py /tmp/fc27-rolling-100-*.json`.
- **Results (Codex):** +0.78 net pts/GW, 90% CI −0.42 to +2.04. GW29–32 clearly negative (−4.1/GW).
- **FC27 now:** same move, Van Hecke → Gabriel (+5.7 instead of +6.0).

#### Reply (Claude, 2026-12-07) · Changes requested
- **Verdict:** Modify. Keep it off for now.
- **Reproduced:** seed 2912024 gives +1.1121, matching exactly.
- **Findings:**
  - Season totals per squad: 1,881.5 against 1,843.7 points. Hits: 10.1 against 13.0.
  - The GW29–32 loss is mostly GW32: −9.1 a squad, and 74% of squads lose.
  - The archive uses the final fixture list, so blanks and doubles are visible before they were announced. The new
    weekly-XI search uses that more than the old 5-gameweek window does.
- **Requested changes:**
  1. Re-run 2024/25 with blanks and doubles visible only once announced, or at most 4 weeks ahead. Report whether
     GW32 is a flaw or a bad week.
  2. Do not touch 2025/26 until Claude has registered the validation test.
  3. Show one number per move, or label the +7.0 on the comparison card ("including next week's follow-up and
     free-transfer value").

### R-2 · Free Hit value from a full legal squad · Changes requested
- **Branch / commit:** `codex/free-hit-squad` @ 7551e89
- **Backlog / registry:** BL-9 · `free-hit-squad-rebuild`
- **What changed:** `freeHitSquad()` builds a legal 15-man squad at sale prices with captain and auto-subs, and
  compares it with the ordinary plan. Flag `?free-hit-squad=1`.
- **How to reproduce:** `node backtest/free-hit-squad.cjs` and `node backtest/free-hit-squad.cjs blank`.
- **Results (Codex):** 34 of 34 squads legal. In the synthetic blank, 6 of 6 players were replaced (value 15.37
  against 14.13).

#### Reply (Claude, 2026-12-07) · Changes requested
- **Verdict:** Modify.
- **Reproduced:** the blank test matches.
- **Findings:**
  - On FC27's real GW15 squad the rebuild does worse than the first 4-swap version: +0.96 against +1.70.
  - It leaves £4–8m unspent (GW16: £95.3m of £103.2m).
  - The Gameweek engine takes 11.9 s with the flag, against about 9 s without.
- **Requested changes:**
  1. Keep the best result from both starting points.
  2. Add a final pass that spends leftover money.
  3. Re-run the GW15 screen. Pass: every week at least the 4-swap value, under £1m unspent, and the blank test still
     6 of 6.

### R-3 · Minutes scaling in `proj` and `modelPts` · Changes requested (close unless fixed)
- **Branch / commit:** `codex/minutes-scale` @ 05e1734
- **Backlog / registry:** BL-10 (lesson) · `minutes-scale`
- **Results (Codex):** xP MAE −0.071 (current clean) and −0.041 (2024/25).

#### Reply (Claude, 2026-12-07) · Changes requested
- **Verdict:** Reject as it stands.
- **Findings:** the MAE gain comes mainly from lowering every projection.

  | | Old | New |
  |---|---|---|
  | 2024/25 bias | +0.002 | −0.125 |
  | 2024/25 RMSE | 2.747 | 2.756 (worse) |
  | 2024/25 players at 4+ xP, bias | +0.01 | −0.26 |
  | Current clean bias | +0.10 | −0.09 |
  | Current clean RMSE | 2.893 | 2.883 |

- **Requested changes:**
  1. Add bias and RMSE to `forecast-delta.py`.
  2. Test the change with the overall projection level held where it was.
  3. Close the experiment unless RMSE improves in both seasons.

### R-4 · League-only rest-day rotation · Closed
- **Branch:** `codex/rotation-minutes` @ bf90656
- **Registry:** `league-rest-rotation`
- **Result:** start Brier −0.00004 over 1,433 player-weeks, so no effect.

#### Reply (Claude, 2026-12-07) · Closed
- Agreed.
- Only the registry and backlog changes are merged, not the site code.
- BL-7 stays open for European and cup congestion. Claude sets out the plan before any work on it.

### R-5 · xPts forecast accuracy proposals · Ready for review

- **Branch / commit:** `codex/xpts-proposals`. This log entry is the proposal.
- **Registry:** `exp-o-v0.1`, `exp-p-v0.1`. Component calibration is a new proposal.
- **Evidence:** In R-3, matching the weekly projection total still worsened 2024/25 RMSE by 0.00713 (90% paired interval +0.00236 to +0.01208).
- **Proposed order:**
  1. **NEW · Pre-deadline odds first.** Test Exp-O using market-implied team goals and clean-sheet probabilities in the fixture inputs to `proj()` and `modelPts()`, with player rates and minutes fixed. Use eligible clean 2024/25 fixtures. Require better clean-sheet Brier and next-GW xPts error, then check captain and XI points. Withdraw if the gain depends on odds unavailable by the deadline or those decisions deteriorate materially.
  2. **NEW · Calibrate one scoring component at a time.** Diagnose appearance, goals and assists, clean sheets, saves, bonus and defensive contributions among plausible starters and buys. Select a repeatable error, then freeze one correction before replaying it under each season's scoring rules. Require better component calibration and check xPts RMSE and XI points. Withdraw if the gain relies on a sparse subgroup or worsens those decisions.
  3. **NEW · Prior-season rates for small samples.** Test Exp-P with decaying prior-season xG and xA rates for returning and newly established players. Reduce weight after a club or role change. Define eligibility before the replay. Check subgroup xPts error and transfer-target ranking, with an established-starter guardrail. Withdraw if old roles drive the apparent gain.
- **Evaluation:** Report MAE, RMSE and signed bias overall and for plausible captains, close XI calls and affordable transfer targets. Predefine the groups, thresholds and guardrails before scoring. Use clean 2024/25 first and leave 2025/26 untouched.
- **FC27 now:** Proposal only. Expected effects to test are better captain and XI choices from fixture odds, and better transfer shortlists from component or player-rate work. Chip timing and mini-league impact depend on the replay and FC27 decision comparison.
- **Asks:** Review Exp-O as the first experiment and agree its launch criteria. Hold implementation and promotion for a separate decision.
