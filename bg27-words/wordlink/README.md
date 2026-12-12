# BG27 WordLink

A daily Boggle-style word game: one 4×4 grid a day, the same for everyone, 3 minutes, one go.
Live at https://bg27-wordlink.pages.dev (Cloudflare Pages project `bg27-wordlink`, KV binding `BG27_WW`).
It's not on the word-arcade landing page yet (owner's request).

## Files
- `src/base.html`: the page head and core styles (tiles, board, word result, overlays).
- `src/extra.css`: header menu, home card, dialogs, leaderboard, shuffle and finish buttons.
- `src/body.html`: markup and game script (`__LAUNCH__` and `__BOARDS__` are filled in by the build).
- `src/_worker.js`: server. Board, score posting (re-checks every word and its score), daily, weekly, monthly
  and all-time leaderboards, nicknames and link codes.
- `src/gen.js`, `scripts/pre.cjs`: board generator. `src/boards.txt` holds 1099 days from 2026-12-10 (grid #1), 17 characters
  a day: 16 letters and a hex digit for the 2× tile. Each is the richest of 30 seeded candidates (minimum 187 words).
  Don't regenerate it: that would change boards already played.
- `src/words.txt`: the ENABLE word list (public domain), 3–16 letters.

## Rules in the code
- Letter mix: only E A I O S T R N L may repeat (at most twice), at most 3 repeated letters, at most one of
  Q J X Z K V W, 5–7 vowels, at least 4 of R S T N L D.
- Scoring: letter values plus a length bonus; the 2× tile doubles its letter. The client and server share `bestScore`.
- All-time leaderboard: one row per player (same name = same player), total points, games and best game, kept in the KV key `players` as scores come in.
- Shuffle is free (up to 50 per round). Finish ends the round early and posts the score.
- `?reset` clears today's grid on that device so it can be replayed; the server still keeps only the first posted score.
- Tile feedback (`tileFx`): a found word hops along its path in green, a non-word shakes red, a repeat shakes amber. Shuffle shakes the whole board and the tiles tumble in.

## Build, test, deploy (run from this folder)
```
python3 scripts/build.py          # dist/index.html and a self-contained dist/_worker.js
node scripts/serve.mjs &          # local server on :8787 with in-memory KV
node scripts/e2e.cjs              # Playwright: words over 3 shuffles, Finish, post, home
node scripts/reset.cjs            # ?reset makes today playable again
node scripts/fx.cjs               # screenshots of the tile feedback (fx-ok, fx-dup, fx-bad .png)
python3 scripts/deploy.py         # Pages deployments API (production)
```
The worker embeds the page and dictionary: the separately uploaded asset files weren't served (GW15 fix).
