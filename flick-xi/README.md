# Flick XI

*Every flick counts.* A mobile-first, physics-based tabletop football game in plain HTML, CSS and JavaScript (Canvas 2D, ES modules, no build step, no dependencies).

## Play
- Open `index.html` through any static server (`python3 -m http.server` in this folder), or GitHub Pages. ES modules don't load from `file://`.
- Select one of your discs, pull back (further = more power), aim and release. Releasing inside the disc, a second finger, right-click or Esc cancels.
- Keyboard: `1`–`5` select a piece, arrows aim (Shift for fine) and set power, Space flicks, Esc cancels or pauses.

## What's in this release (Phases 1–2, plus Training Ground)
| Area | Status |
|---|---|
| 3-a-side and 5-a-side, balanced separately (pitch, disc size, goal width, box) | Done |
| All formations: 3v3 `1-1`, `2-0`, `0-2`; 5v5 `2-1-1`, `1-2-1`, `1-1-2`, `3-0-1`, `2-0-2`, `0-3-1` | Done |
| Custom deterministic physics (fixed 1/120 s step × 4 substeps) | Done |
| Flick controls: touch, mouse, stylus (pointer events), cancel, limited preview | Done |
| Turns, 20 s turn clock, kick-offs, own goals, box limit | Done |
| Match lengths: first to 1/3/5 (with a flick cap), 20 flicks, 3 minutes | Done |
| Arcade and Tactical rules (pass-and-move, counter flick, controlled spin, attributes) | Done |
| AI: Beginner → Legendary, physics search, no cheating | Done |
| Quick Match, Local Multiplayer, Training Ground (4 drills, full-trajectory assist) | Done |
| Match statistics, full-time screen, records per configuration with filters | Done |
| Save and resume an unfinished match; PWA (offline after first load) | Done |
| Light and dark mode, sound, haptics, reduced motion | Done |
| Career, Cup, Daily Finish, Survival, Penalties, achievements, cosmetics | Phases 3–4 (listed as coming in Game modes) |
| Online multiplayer | Phase 6 (needs an authoritative server) |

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
| `app.js` | Screens, input controller, game loop. |

The physics, match and AI modules run headless in Node, which is how the tests and balancing simulations work. That separation is also the base for an authoritative server later (Phase 6): the server would run `match.js` + `physics.js` and accept only `(piece, angle, power, spin)` inputs.

## Tests
```
node tests/run.mjs        # 37 unit and rule tests
node tests/sim.mjs        # AI-vs-AI balancing (≈ 10 min); `quick` for a short run
```
Results and balancing decisions: `docs/CHANGELOG.md`; raw numbers: `docs/sim-results.json`.
