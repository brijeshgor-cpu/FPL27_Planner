# FC27 delivery roadmap: 7–28 December 2026 (GW15–GW18)

Rule: every cycle ends in a live improvement, a better decision tool, a closed experiment with a decision, or necessary
infrastructure. Promotion follows the owner's pragmatic rule (`docs/expm-promotion.md`). The sealed test stays closed.

| When | Deliverable | Kind | Done when |
|---|---|---|---|
| Mon 7 Dec | Exp-M v0.1 live; Baseline v1 kept as rollback and run in shadow; monitoring and rollback criteria | Live improvement | Deployed and checked |
| Mon 7 Dec | Exp-M v0.2 closed: the starter-minutes "loss" is an MAE artefact; v0.1 has the better RMSE and bias | Closed experiment | Registry updated; RMSE and bias added to the evaluation |
| Mon 7 Dec | Exp-C diagnostics: no top-rank over-confidence; low-end haul chances under-stated | Closed hypothesis | Registry updated |
| Mon 7 Dec (done) | **Deadline re-check**: 3 hours before each deadline, a scheduled run re-runs the GW engine on the latest FPL flags and team news and compares it with the plan. It flags any change to the XI, captain, transfer or bench. | Decision tool | Live in Home's deadline checklist. Scheduled push runs 3 hours before the GW15–18 deadlines, and each run schedules the next. |
| Sun 13 Dec | First live shadow gameweek: Exp-M vs Baseline v1 (GW15) | Monitoring | Model tab shows GW15 |
| by Thu 17 Dec | **Christmas rotation**: days of rest and fixture congestion added to the start chance. Test on the 2024/25 Christmas and midweek rounds, then decide on conditional promotion before GW17. | Live improvement (conditional) | Backtest done, decision made |
| by Sat 19 Dec | **Rolling transfer simulator v1** (2024/25, realistic squads): tests the roll value, the 1.5-point move threshold and hits. It is built on the Exp-M engine. | Infrastructure and decision | Recommended thresholds |
| by Wed 23 Dec | Transfer-rule change, if the simulator shows a credible gain: conditional promotion with the FC27 recommendation diff | Live improvement (conditional) | The owner decides |
| by Sat 26 Dec | Chip plan for the Christmas rounds: Free Hit (currently planned for GW17) and Bench Boost windows re-checked with Exp-M minutes | Decision | Plan confirmed or moved |
| Sun 27 Dec | 3-live-gameweek review of Exp-M against the rollback criteria | Monitoring | Keep or roll back |
| as time allows | Haul-probability recalibration (isotonic, 2024/25), small | Experiment | Decision recorded |

Deferred, not blocking the work above:
- Exp-O (historical odds);
- Exp-P (priors);
- correlated league simulation (Exp-A);
- the 2025/26 validation look and the sealed test, run once for a combined candidate.
