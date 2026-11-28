# BG27 Wordstack

Daily word-link puzzle: 16 words, four hidden groups of four, getting harder from gold (straightforward) to cyan,
pink and purple (wordplay). Four mistakes and it's over; "One away…" when three of four belong together. Words and
links are drawn at random each day from a bank of ~110 categories (no category repeats within 14 days), and the
generator only keeps a day whose 16 words split into the four groups in exactly one way.

Live: https://bg27-wordstack.pages.dev (Cloudflare Pages, advanced mode `_worker.js`, KV binding `STACK` →
namespace `BG27_STACK` 3b1b9762aa1344b5bd47175553a51dcf).

- Leaderboard: the same code and rules as BG27 Wordhunt (Today, Weekly, Monthly, All-time; nicknames owned by device,
  link codes). Today ranks by groups solved, then fewest mistakes, then time.
- Points: 600 for 30 seconds or quicker, then 500 (1:00), 400 (1:30), 300 (2:00), 200 (3:00), 100 slower; −50 per
  mistake (a solve scores at least 50). Not solving scores 0.
- Colours: BG27 WordRush "Retro Arcade" palette, light by default. Rules only open from the ? button.
- `src/logic.js`: category bank, daily generator, points and ranking (shared by page and Worker, so the server
  re-creates the puzzle to check every score). `src/page.html`: the game. `src/worker.js`: page and `/api/*`.
- Build: `node build.mjs` → `dist/_worker.js`.
- Deploy: `curl -X POST https://api.cloudflare.com/client/v4/accounts/<acct>/pages/projects/bg27-wordstack/deployments
  -H "Authorization: Bearer proxy-injected" --form-string manifest={} --form-string branch=main
  -F "_worker.js=@dist/_worker.js;filename=_worker.js;type=application/javascript+module"`
