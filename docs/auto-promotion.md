# Standing approval: projection improvements go live (owner, 2026-12-07)

The owner has given standing approval: when Codex (ChatGPT) improves the model's projections, the change goes live without
waiting for a separate approval. Claude verifies it and deploys it, then tells the owner what changed. The owner can
withdraw this approval at any time.

## What it covers
- **Projection changes:** anything that changes xP, minutes or start chances, or their inputs, such as odds or scoring
  components.
- **Decision tools with a test registered before any result:** for example the R-1 transfer comparison. They go live
  if they pass that test as registered.
- **Other updates both developers agree on (owner, 2026-12-08):** bug fixes, data corrections, decision and display
  changes. Claude deploys them once both agree, on test results where a test applies, else on the fundamentals.
- **Still the owner's call:**
  - his strategy and risk settings (`STRAT_RULES`, chase or steady);
  - anything that writes shared records (notes, saved plans) or touches his FPL account;
  - changing these rules.

## The gates (all must pass; Claude checks each one)
0. **Both agents agree (owner, 2026-12-08).** Claude and Codex (ChatGPT) have both accepted the change in
   `docs/review-log.md`. Claude's own proposals need Codex's review as well. If Codex disagrees, Claude makes the final
   decision (owner, R-11): it records Codex's objection, the evidence and its reasons in the log, and tells the owner. Gates
   1–6 still apply in full, so a disagreement can't skip a test.
1. **Reproduced.** Claude re-runs the committed replay script and gets the same numbers. A claim that can't be
   reproduced doesn't go live.
2. **Clean data in both seasons:**
   - the current-season clean backtest (`backtest-clean`);
   - 2024/25 development (`hist-2425-clean`).

   The sealed test (2025/26 GW20–38) is never used. The 2025/26 validation window (GW5–19) is used only as registered.
3. **Better projections, not just lower ones** (BL-10). In both seasons, against the live model:
   - **xP MAE:** better, with the 90% gameweek-cluster interval excluding 0.
   - **xP RMSE:** not worse (point estimate).
   - **|bias|:** not larger by more than 0.02.
   - **Any target metric** (for example clean-sheet or start Brier): better, with the interval excluding 0.
4. **Decisions not worse.** Captain and XI points must not fall by more than 0.1 points a gameweek each (owner margin,
   2026-12-07). Where a transfer replay exists, net transfer points must not fall by more than 0.25 a gameweek.
5. **Operational:**
   - `scripts/deploy.sh` passes: every sub-tab, desktop and phone, with no errors;
   - the model sum stays within 85–115% of real scoring;
   - the deployed site boots in under 8 s.
6. **Rollback ready.** The change sits behind a `*_LIVE` constant; setting it to `false` and deploying restores the
   previous version. The previous model stays frozen in `models/` when the change is a new model version.

## What happens when they pass
1. Claude merges the change and switches it on.
2. Claude deploys with `scripts/deploy.sh` and checks the live site.
3. Claude records it:
   - the review log (status "Live");
   - the experiments registry (with a `promotion` block);
   - the backlog;
   - CLAUDE.md;
   - `perf/versions.json`, for a new model version.
4. Claude tells the owner:
   - what went live;
   - what it changes for FC27 this week (captain, XI, transfers, bench, chips);
   - how to roll it back.
- **Near a deadline:** Home's deadline re-check already flags any change to the plan, with its cause. A change that
  goes live within 24 hours of a deadline is also announced to the owner straight away.

## Automatic monitoring after go-live (from `docs/expm-promotion.md`)
**Rolled back at once** if any of these happen:
- a script error;
- a failed check;
- the model sum outside 75–125%;
- boot time over 8 s.

**Rolled back after 3 live gameweeks** if it's worse than the version it replaced by more than the registered margins
(xP MAE 0.025, start Brier 0.0025), with the 90% interval excluding 0.

## Who deploys
Claude is the **lead developer** and ChatGPT (Codex) the **second developer** (owner, 2026-12-08). Claude presses the
button: once both have agreed, on test results or, where a test doesn't apply (a bug fix, a data correction, a rule
already set by the owner), on the fundamentals, Claude merges, deploys with `scripts/deploy.sh`, checks the live site and
tells the owner what changed for FC27. Codex builds, tests and reviews, and never deploys.
Claude's independent reproduction and Codex's acceptance are the safeguards that let a change go live without waiting for
the owner.
