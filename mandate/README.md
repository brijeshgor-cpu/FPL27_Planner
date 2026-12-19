# MANDATE

*Power is temporary. Your decisions aren't.*

A political strategy game in plain HTML, CSS and JavaScript. You lead a fictional country through monthly briefings,
budgets, reshuffles, crises and elections. Every country, party, politician and publication is invented.

## Run it

No build step and no dependencies.

```sh
cd mandate
python3 -m http.server 8000     # or: npm run serve
# open http://localhost:8000
```

ES modules need a web server: opening `index.html` from disk won't work.

**GitHub Pages:** publish the `mandate/` folder as it is. All paths are relative, the service worker caches the
shell for offline play, and the manifest makes it installable on phones.

## Modes

| Mode | What it is |
|---|---|
| Campaign | Random country, your party and manifesto, 60-month terms until you lose, are ousted or step down |
| Crisis | Start inside one of six crises (recession, debt, healthcare collapse, hung parliament, energy, strikes) with 24 months to reach a goal |
| Daily Mandate | 12 months from a seed shared by everyone that day; same country, same events, a shareable score |

## Testing and balance

```sh
node test/simulate.mjs 1200     # or: npm test (1,000 careers)
```

Plays full careers with eight bot strategies across all ideologies and difficulties, using the same engine as the game,
and writes `test/last-report.json`. See `docs/DESIGN.md` for the latest results.

## Developer diagnostics

Open with `?diag`, or tap the version number on the title screen five times. The diagnostics sheet shows the seed,
event weights and why each was eligible, pending consequences, indicator causes, the economic calculation and the
election probability.

## Files

```
index.html, css/style.css       page and design system
js/engine/                       simulation (no DOM): rng, core, economy, cabinet, politics, events, news, legacy, state, game
js/data/                         content: world, modes, scenarios/*.js (177 events, 45 storylines)
js/ui/                           app.js (all screens), charts.js, store.js (saves)
test/                            strategies.js, simulate.mjs
docs/DESIGN.md                   architecture and simulation design decisions
CHANGELOG.md                     development log
```
