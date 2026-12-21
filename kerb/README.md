# Kerb

**One step further.** An endless, mobile-first road-crossing arcade game in plain HTML, CSS and JavaScript
(Canvas 2D, ES modules, no libraries, no build step, no backend).

## Play
- Tap to hop forward. Swipe to move in any direction. Optional on-screen pad in Settings.
- Desktop: arrow keys or WASD, Space to hop forward, Esc or P to pause, Enter to try again.
- Score: 1 point a new row, +3 a near miss (plus a streak bonus), +5 for a tough crossing, +10 for a new environment.
  The momentum multiplier (×1, ×1.5, ×2, ×3, ×4) applies to rows, near misses and crossings.

Modes: Classic, Daily Crossing (same seeded crossing for everyone, first finished run is official), Rush Hour,
Night Shift, Precision (120 moves) and Zen (no camera, three difficulty levels, a hit sends you back; never counts
towards records).

## Run locally
```
python3 -m http.server 8080        # then open http://localhost:8080
npm test                           # node --test, no dependencies
npm run sim                        # bot comparison (30 seeds per strategy)
```
ES modules need a web server: opening `index.html` from the file system won't work.

## Deploy to GitHub Pages
Publish the `kerb/` folder as-is (Settings → Pages → deploy from a branch, or copy it to a `gh-pages` branch). All
paths are relative. The service worker (`sw.js`) caches the app shell, so it plays offline after the first visit; bump
`CACHE` in `sw.js` when you ship changes. `manifest.webmanifest` and the icons make it installable (Add to Home Screen).

## Layout
| Folder | System |
|---|---|
| `src/core/config.js` | constants (grid, timestep, hop time, hitbox) |
| `src/core/rng.js` | seeded random numbers, daily seed and number |
| `src/core/lanes.js` | traffic engine (lights via a flow clock), railway timetable engine, river platforms |
| `src/core/collision.js` | hit tests, swept collision, river support and drift |
| `src/core/pathfind.js` | time-aware path search (validator and test bot) |
| `src/core/biomes.js` | environments, vehicle types, lane classes |
| `src/core/difficulty.js` | difficulty engine |
| `src/core/generator.js` | procedural generator with validation |
| `src/core/world.js` | row store: generate ahead, prune behind |
| `src/core/camera.js` | camera follow and forward pressure |
| `src/core/scoring.js` | score, momentum, near-miss streaks |
| `src/core/modes.js` | game modes |
| `src/core/game.js` | fixed-timestep simulation tying it together (no DOM) |
| `src/render/` | Canvas renderer, characters |
| `src/app/` | game loop, screens and HUD (`main.js`), input, audio, save, statistics and achievements |
| `tests/` | unit and simulation tests, test bots |

The core has no DOM access, so the same code runs in the browser, in Node tests and in a future native wrapper
(Capacitor or a WebView). See `DESIGN.md` for the decisions behind it and `CHANGELOG.md` for what changed.
