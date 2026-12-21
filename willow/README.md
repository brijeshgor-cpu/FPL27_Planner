# Willow

One bat. One wicket. How long can you last? A physics-based cricket game in plain HTML, CSS and JavaScript, with no build step and no dependencies.

- **Play:** serve this folder (`npm run serve`) and open it. It works on GitHub Pages as it is, installs as an app and plays offline.
- **Physics lab:** `lab.html`. Tune constants, repeat a ball, step it, read the collision.
- **Test:** `npm test` (physics, bowling and balance), and `node tests/e2e.cjs http://localhost:8080/` with the server running (needs Playwright).
- **Balance:** `npm run balance` plays the automated batters. `npm run bowling` reports the delivery distributions.

| Folder | What is in it |
|---|---|
| `src/config.js` | Every physical constant, the zones and pitch types |
| `src/physics/` | Bat and its controller, swept collision, wicket, zones, one-ball world |
| `src/game/` | Bowling, difficulty, innings rules, modes, statistics, saving. No browser code, so it can be packaged or run in Node |
| `src/ui/` | Renderer, batter animation, input, sound, screens, lab |
| `tools/`, `tests/` | Automated batters, reports and tests |

The bat drives the batter's animation, never the reverse. Nothing in `src/ui/` can affect a result. Decisions and test results are in `CHANGELOG.md`.
