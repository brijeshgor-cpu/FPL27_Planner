# Flick XI

*Every flick counts.* A mobile-first, physics-based tabletop football game in plain HTML, CSS and JavaScript (Canvas 2D, ES modules, no build step, no dependencies).

## Play
- Open `index.html` through any static server (`python3 -m http.server` in this folder), or GitHub Pages. ES modules don't load from `file://`.
- Select one of your discs, pull back (further = more power), aim and release. Releasing inside the disc, a second finger, right-click or Esc cancels.
- Keyboard: `1`–`5` select a piece, arrows aim (Shift for fine) and set power, Space flicks, Esc cancels or pauses.

## What's in this release (Phases 1–6)
| Area | Status |
|---|---|
| 3-a-side and 5-a-side, balanced separately (pitch, disc size, goal width, box, kick-off spacing) | Done |
| All formations: 3v3 `1-1`, `2-0`, `0-2`; 5v5 `2-1-1`, `1-2-1`, `1-1-2`, `3-0-1`, `2-0-2`, `0-3-1` | Done |
| Custom deterministic physics (fixed 1/120 s step × 4 substeps), interpolated rendering | Done |
| Arcade and Tactical rules, AI Beginner → Legendary (search runs in a Web Worker) | Done |
| Quick Match, Local Multiplayer, Training Ground | Done |
| **Career:** five divisions of ten clubs, 18-match double round robin, promotion and relegation, a cup each season, history, trophies; separate 3v3 and 5v5 saves | Done |
| **Cup Competition:** QF, SF, final; level matches go to golden goal, then penalties | Done |
| **Survival:** win in a row, the opposition steps up every two wins | Done |
| **Penalty Shootout:** hidden keeper dive, then the shot; both move together in the real physics | Done |
| **Daily Finish:** one seeded puzzle a day per team size, checked solvable by a physics search before it's shown; streaks, solution replay | Done |
| Achievements (15), unlockable pitches (9) and disc designs (5), statistics across modes | Done |
| PWA, offline, light/dark, sound, haptics, reduced motion, keyboard play, screen-reader announcements | Done |
| App-store packaging | Documented (`docs/packaging.md`) |
| Online multiplayer | Referee engine done and tested (`server/referee.mjs`); hosting not deployed (`docs/online-architecture.md`) |

## Architecture (`src/`)
| File | Responsibility |
|---|---|
| `config.js` | Formats, formations, materials, attributes, match lengths. Pure data; `PHYSICS_VERSION`. |
| `physics.js` | Circle bodies, collisions, walls, posts, nets, goal detection, ray cast for the aim preview. No DOM, no randomness. |
| `match.js` | Team building, turn management, rules (bonus flicks, box limit, forfeits), statistics, save/resume. No DOM. |
| `ai.js` | Candidate generation, physics play-outs, position evaluation, lookahead, execution error. Runs as a generator so the browser stays responsive. |
| `render.js` | Canvas drawing only. |
| `audio.js` | Synthesised sounds and haptics. |
| `storage.js` | Preferences, per-configuration records, active match (localStorage). |
| `penalty.js` | Shootout rules, hidden keeper dive, AI taker and keeper. |
| `career.js` | Leagues, fixtures, simulated results, cup, promotion and relegation, history. No DOM. |
| `daily.js` | Daily Finish: seeded layouts, objectives, physics solver. |
| `progress.js` | Achievements and cosmetic unlocks. |
| `ai-worker.js` | Web Worker that runs the AI search and Daily Finish generation off the main thread. |
| `app.js` | Screens, input controller, game loop, modes. |
| `../server/referee.mjs` | Authoritative referee for online play: validates inputs, simulates, hashes, replays. |

The physics, match and AI modules run headless in Node, which is how the tests, the balancing simulations and the online referee work: the referee runs `match.js` + `physics.js` and accepts only `(piece, angle, power, spin)` inputs.

## Tests
```
node tests/run.mjs        # 51 unit, rule, mode and referee tests
node tests/sim.mjs        # AI-vs-AI balancing (≈ 10 min); `quick` for a short run
```
Results and balancing decisions: `docs/CHANGELOG.md`; raw numbers: `docs/sim-results.json`.
