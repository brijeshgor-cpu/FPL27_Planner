# FC27 Planner

A live FPL planner for **FC27** (entry 1965328) and the **Bring It On!** mini-league (111899).

- `scripts/fetch_data.py` pulls the official FPL API (`fantasy.premierleague.com/api/`) into `site/data.json`.
- `site/src/` holds the app's source: `head.html`, `styles.css`, `body.html` and the script in numbered parts under `js/`. `scripts/build_site.py` joins them into `site/index.html` (one page, generated: don't edit it) and `worker/public/`.
- `worker/src/index.js` is a Cloudflare Worker that serves the page and passes a fixed list of read-only FPL API calls through `/api/`, so **the page loads live data every time it is opened or reloaded**. (The FPL API blocks direct browser requests.)
- If live data can't be reached, the page falls back to the saved snapshot in `data.json` and says so.

## Deploy on Cloudflare (free)

Live at **https://fc27-planner.fc27-fpl.workers.dev**.

The page and the data snapshot are bundled into the Worker as text (see `wrangler.toml`), so there is no separate asset upload. To redeploy after changing `site/src/`:

```sh
scripts/deploy.sh          # build, check every sub-tab on desktop and phone, then deploy
scripts/deploy.sh --full   # the same, on desktop, iPad and two phones in light and dark
```

The check (`scripts/check_site.cjs`, needs Playwright) fails on any script or console error, sideways scrolling, an empty
sub-tab, or projections that no longer add up to what FPL players really score; the deploy only runs if it passes.

Data is fetched live from FPL on every page load (nothing is cached), so redeploying is only needed for page changes.
The only exceptions: bookmaker odds refresh 3 days and 1 day before each deadline, and each league member's squad for a
finished gameweek (used by Insights) is stored once because it can no longer change; the league table itself is always live.
To limit who can open it, add Cloudflare Access (Zero Trust → Access → Applications) with the emails you want to allow.

## Run locally

```sh
python3 scripts/fetch_data.py && python3 scripts/build_site.py
npx wrangler dev   # live mode at http://localhost:8787
# or snapshot only: cd dist && python3 -m http.server 8000
```

To use it for another team or league, set `FPL_ENTRY_ID` / `FPL_LEAGUE_ID` env vars for the fetch script.

## Licence

Copyright (c) 2026 brijeshgor-cpu. All rights reserved. No copying, reuse or redistribution without written permission: see [LICENSE](LICENSE).
