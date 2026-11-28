# BG27 Wordhunt

Daily themed word search (well-known themes from around the world, picked at random each day, no repeat within 30 days): an 8x8 grid with 8 words, a new theme every day, random daily difficulty, a timer, day/night
mode and a global leaderboard (same rules as BG27 WordRush: Today, Weekly, Monthly, All-time; nicknames owned by
device, link codes for other devices).

Live: https://bg27-wordhunt.pages.dev (Cloudflare Pages, advanced mode `_worker.js`, KV binding `HUNT` →
namespace `BG27_HUNT` 5a19fdf4fe624427b6d354e4ace5c5b4).

- `src/logic.js`: themes, daily theme/difficulty, the seeded grid generator, points and ranking. Shared by the page
  and the Worker, so the server re-creates the board to check every score.
- `src/page.html`: the game. `src/worker.js`: the page and the `/api/*` leaderboard.
- Build: `node build.mjs` → `dist/_worker.js` (and `preview.html`).
- Deploy (wrangler's asset upload fails behind the sandbox proxy, so post the worker directly):
  `curl -X POST https://api.cloudflare.com/client/v4/accounts/<acct>/pages/projects/bg27-wordhunt/deployments
  -F manifest={} -F branch=main -F "_worker.js=@dist/_worker.js;type=application/javascript"`
- Local test: `wrangler pages dev dist --kv HUNT`.
