# Changelog

## 0.1.0 — first playable build (2026-12-19)

### Phase 1: foundations
- Architecture: engine (no DOM) separate from data and UI; ES modules, no build step; Node runs the same engine for tests.
- Central state: one JSON-serialisable object (`newState`), including the RNG state, so saves restore exactly.
- Seeded RNG (mulberry32) for reproducible careers, Daily Mandate seeds and test runs.
- Six indicators, detailed economy, six public services, monthly turn loop, 60-month terms.
- Event schema (`js/data/scenarios/_h.js`) and the first scenario packs.

### Phase 2: core systems
- Consequence engine: delayed, probabilistic follow-ups re-checked when due, so later decisions can avert them.
- Cabinet of eight with competence, loyalty, ambition, integrity, popularity, ideology and experience; advice, leaks,
  resignations, rows, leadership plots; reshuffles with a settling-in penalty and grudges.
- Annual budget: seven levers, a projection, lagged spending effects, markets refusing deficits over 10% of GDP.
- Parliament: seats, factions reacting to decision tags, rebel votes, confidence votes, leadership challenges.
- Eight voter groups; voting intention separate from approval; a simulated opposition.
- Seven invented outlets with slanted headlines; about one in three satirical.

### Phase 3: elections, legacy and modes
- Pre-election brief, campaign events, weighted seat simulation and an animated election night.
- Legacy score (eight components, separate from approval), 14 titles, written assessment, then-vs-now table.
- Crisis Mode (six scenarios) and Daily Mandate (date seed, shareable result; scoring isolated in `dailyScore` for a
  future leaderboard).
- Saves: autosave each month, multiple slots, export/import text; PWA manifest and offline service worker.
- Developer diagnostics.

### Balancing (1,200-career runs)
- Vote shares were 82% vs 8% → flatter logistic group model, seat exponent 2.4, smaller ideology affinity.
- Events repeated up to 18 times → lifetime caps per event and storyline; repeats now at most 3.
- No leadership challenges ever → loyalty now tracks the poll gap, term length and grudges.
- Approval ran away for good governments → rising public expectations.
- Debt spiral produced NaN → capped risk premium and borrowing rate, market refusal of reckless budgets, a forced
  bailout event.
- Test harness tied each strategy to one difficulty → difficulty cycles independently.
- Titles: People's Champion and Iron Treasurer never appeared → thresholds widened; all 14 now occur.

### UI fixes from browser checks (iPhone, desktop, light and dark)
- Whole game screen re-faded on every render → fade only on new cards.
- Phone top bar overcrowded → party chip hidden under 560px.
- Cards in grids were offset by the stacked-card margin → reset inside grids.
- Minister ideology labels read "Far left" in mainstream parties → Left wing / Centre-left / Centre / Centre-right / Right wing.
- Wide charts scaled their text up → chart width follows the screen.
