# Standing approval: projection improvements go live (owner, 2026-12-07)

The owner has given standing approval: when Codex (ChatGPT) improves the model's projections, the change goes live without
waiting for a separate approval. Claude verifies it and deploys it, then tells the owner what changed. The owner can
withdraw this approval at any time.

## What it covers
- **Projection changes:** anything that changes xP, minutes or start chances, or their inputs, such as odds or scoring
  components.
- **Decision tools with a test registered before any result:** for example the R-1 transfer comparison. They go live
  if they pass that test as registered.
- **Not covered:**
  - mini-league strategy and risk settings;
  - league chances;
  - anything that writes shared records;
  - changing these rules.

  Those still need the owner.

## The gates (all must pass; Claude checks each one)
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
Codex prepares the change, its replay and its log entry, but doesn't deploy. Claude's independent reproduction is the
safeguard that lets the change go live without waiting for the owner.

## BL-11 data readiness (2026-12-07)

**Current-season odds exist. A scored second-season comparison is still pending.** At development head
`8532af9`, both manifest-verified live input bundles are for GW15. Their December 5 captures
(22:12 and 22:22 UTC) contain the same successful odds response, fetched December 5 at 11:05 UTC,
before the December 12 at 13:30 UTC deadline. Count them as **one gameweek and one odds payload**.
The other events in that payload include fixtures outside GW15.

All 10 scheduled GW15 fixtures matched a pre-deadline 1X2 market. Nine also had over/under 2.5.
Manchester City–Chelsea had 1X2 alone. Record that distinction when comparing the live fallback
with a replay that requires both markets.

The manifest contains no later live input gameweek and the repository has no final GW15 outcome file.
The public `/api/perf` also reported no finished live gameweek. The ten earlier `backtest-clean` bundles
(GW5–14) still contain no odds. There are **zero scored current-season gameweeks with verified odds**
for this test at the time of the audit. A single future scored week would establish a paired observation,
but cannot support the gameweek-cluster interval required above.

For BL-11, use clean 2024/25 to develop the mapping from team odds to attacking and defensive points and
the bonus boost. Freeze the candidate before evaluating finished current-season captures. Keep live
1X2-only fixtures identifiable and keep the verified live result distinct from the assumed-timing historical
odds arm. Report MAE, RMSE, signed bias and captain/XI effects under the gates above. No coefficients or
promotion gates changed in this audit.
