# MANDATE — design notes

How the game is built and why the simulation works the way it does.

## 1. Architecture

| Layer | Files | Rule |
|---|---|---|
| Engine | `js/engine/*.js` | Pure functions over one state object. No DOM, no `Math.random`. Runs in Node and the browser. |
| Data | `js/data/world.js`, `modes.js`, `scenarios/*.js` | Content only. Adding a scenario never touches the engine. |
| UI | `js/ui/app.js`, `charts.js`, `store.js` | Reads state, calls the public API in `game.js`, re-renders. |

`game.js` is the only API the UI and tests use: `newCareer`, `beginMonth`, `choose`, `proceed`, `endMonth`,
`submitBudget`, `reshuffle`, `callElection`, `runElection`, `endCareer`, and so on.

## 2. State

One plain JSON object (`state.js → newState`). It holds the RNG state (`s.rng`), so a save restores the exact future:
the same choices give the same results. Anything derived (manifesto definitions, labels) is looked up by id, never
stored as functions. Saves carry `SAVE_VERSION` for migrations.

## 3. The month

1. Pending consequences that are due are re-checked and may fire (or be averted).
2. Cabinet behaviour: ministers may leak, threaten to resign, row or plot.
3. Forced events: bailout when debt passes 150% of GDP or the risk premium 5.5 points; confidence votes after defeats.
4. Up to two briefings are drawn (weighted, see §5). Budget month once a year.
5. The player decides; immediate effects apply, delayed ones are queued.
6. Economy, services, indicators, opposition and polling update.
7. Headlines are written; autosave.

## 4. Simulation rules

**Indicators are not budgets of points.** Each moves a fraction of the way toward a target computed from the state
(the economy from growth, inflation, unemployment and confidence; services from effective spending and staffing;
approval from all of them). Decisions mostly change the underlying state, so effects persist and interact.
`nudge()` gives diminishing movement near 0 and 100.

**Approval vs expectations.** Approval responds to indicators relative to `s.expect`, which rises slowly toward what the
public has experienced. Good governments must keep improving; a honeymoon fades; term fatigue grows. This removed
runaway 90%+ approval in testing.

**Economy.** Spending works through lagged "effective" spending (one-eighth closer each month). Growth comes from
productivity, a global cycle, fiscal impulse and tax drag; unemployment follows growth (Okun); an independent central
bank sets rates from inflation; debt raises a market risk premium (capped at 9 points) and the average borrowing cost
(0.3–18%). Revenue has a Laffer-style turn at high rates. Costs in events are written for a 2,000bn economy and scaled.

**No exploits.** Budgets with a deficit over 10% of GDP are refused by markets. Emergency spending draws reserves, then
debt with a credibility hit. Repeating the same kind of decision within 12 months has diminishing effect (0.82ⁿ).

**Voting intention ≠ approval.** Each of eight groups votes by a logistic function of its approval, ideological
affinity, credibility, manifesto delivery, opposition strength and fatigue. Seats use a cube-style law (exponent 2.4).

**Party.** Eight factions react to the tags on each decision (+4 liked, −5 disliked). Loyalty follows factions,
approval, majority, the poll gap, sackings and term length. Low loyalty brings rebellions, confidence votes and
leadership challenges.

**Cabinet.** Competence scales event effects (good ministers amplify gains and soften losses). New ministers have a
three-month settling penalty. Ambitious, disloyal ministers plot; low integrity means scandal risk. Sacking costs
loyalty in proportion to the minister's popularity and faction.

## 5. Event schema

Every scenario is `ev(id, category, minTurn, title, text, options, extra)` in `js/data/scenarios/_h.js`.

| Field | Meaning |
|---|---|
| `when(s)` | eligibility |
| `weight` / `w(s)` | base weight or function of state |
| `cool`, `once`, `max` | cooldown in months; one-off; lifetime cap |
| `story` | storyline group (repeat penalty) |
| `role` | minister who advises; their attributes scale effects |
| option `fx` | immediate effects (indicators, econ, services, groups, cost, annual commitments, seats…) |
| option `later` | `[{in, p, ev | fx}]` delayed consequences; `p` may be a function re-checked when due |
| option `tags` | read by factions, diminishing returns and legacy |
| option `lean`, `vote` | ideological position; needs a Commons vote |

Selection weight = base × eligibility × cooldown × category repetition × storyline penalty. Diagnostics shows every
weight. `scenarios/index.js` validates duplicate ids and unknown follow-up targets at load.

**Library:** 177 events (169 playable, the rest dynamic or forced), 45 storylines in 25 connected groups,
77 with delayed consequences.

Players see qualitative hints only (`hintsFor`: "costly", "popular with pensioners", "risky"), never numbers, before
deciding.

## 6. Legacy

Separate from approval. Eight components scored 0–100 against the country you inherited (50 = unchanged): economy .18,
services .18, fiscal .12, stability .10, influence .08, manifesto .14, integrity .10, long-term .10. Short careers are
shrunk toward 50. Titles come from the pattern of components, not the score alone.

## 7. Visual system

Deep navy, off-white and muted gold; green/amber/red only for performance. Newsreader for headlines and the
wordmark, Inter for data. Light and dark themes (system default, manual toggle). Bottom bar on phones, sidebar from
900px. Progressive disclosure: background, party reaction and minister advice sit behind taps. Reduced motion is
respected; buttons are 44px+.

## 8. Balance results (1,200 careers, final build)

| Strategy | Election win % | Survive 1st term % | Legacy | Months |
|---|---|---|---|---|
| Popularity-first | 59.9 | 98.7 | 45.4 | 143 |
| Fiscal responsibility | 48.0 | 82.7 | 57.8 | 102 |
| Public service investment | 62.2 | 96.7 | 63.5 | 150 |
| Political survival | 64.9 | 94.0 | 53.9 | 139 |
| Manifesto-focused | 67.2 | 93.3 | 59.5 | 158 |
| Random | 34.9 | 92.0 | 52.9 | 88 |
| Balanced (visible hints only) | 73.7 | 98.0 | 67.1 | 191 |
| Balanced (reads hidden effects) | 75.0 | 99.3 | 69.7 | 211 |

- Ideologies: election wins 62.3–64.9%, legacy 56.4–60.4. No built-in advantage.
- Difficulty: easy 75% / normal 63% / hard 39% election wins. Legacy is similar because it measures improvement on
  what you inherited.
- Economy: inflation P90 5%, unemployment P90 8.4%, end debt P10–P90 42–108% of GDP; indicators at 5 or 95 in 0.3% of months.
- Repetition: no non-recurring event more than 3 times in a career.
- All 14 legacy titles occur.

**Judgement calls.**
- Balanced play scores best. That's intended: the game rewards good all-round government. It doesn't guarantee
  success (it still loses one election in four), and the hints-only bot is close behind, so reading the hidden
  effects isn't required.
- Popularity-first wins elections but leaves the weakest legacy: the two scores measure different things by design.
- Fiscal hawks lose more first terms; austerity is politically hard, which matches the brief's "no easy route".

## 9. Adding content

1. Add an `ev(...)` to the relevant pack in `js/data/scenarios/`.
2. Use tokens (`{country}`, `{min}`, `{rival}` …) instead of names.
3. Run `node test/simulate.mjs 400`; check the repetition and extremes sections.
