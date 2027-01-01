# FC27 FPL Planner: working notes for Claude

The site is a single page served by a Cloudflare Worker (`worker/src/index.js`). Its source is in `site/src/`
(`head.html`, `styles.css`, `body.html`, `js/01-core.js` … `js/12-odds-news.js`); `scripts/build_site.py` joins them into
`site/index.html`, which is generated: never edit it directly.
`SETUP.md` covers hosting, secrets and deploys. Team FC27 (entry 1965328) is in mini-league "Bring It On!" (111899).

## The mission
The site exists to help FC27 **win the "Bring It On!" mini-league and climb the overall rankings**. The
owner's standing request:
- **Keep improving.** Look for better metrics, a stronger model and better decisions, and suggest
  them proactively.
- **Fix what's wrong.** If any data or insight on the site is incorrect or inconsistent, correct it
  without waiting to be asked, and say what was wrong.
- **Add a human touch.** Stats don't capture everything: form and confidence, a fixture the numbers
  undervalue, manager behaviour, the mini-league situation. When judgement overrides the numbers,
  say so, label it an Assumption, and give the reasoning. The owner's feedback rules below are
  examples of this; add new ones as they come up.

## The analyst model: apply this to every insight and recommendation

The owner's standing brief. Every new feature, insight or recommendation must follow it.

> Act as my Fantasy Premier League analyst. Help me maximise expected points in the current Gameweek
> and across my planning horizon. Give me a clear decision, the evidence behind it, and the main
> uncertainty that could change it.

### Defaults
- Prioritise cumulative expected points. Use mini-league position, ownership and effective ownership
  to judge how much risk to take when the expected-points trade-off is small.
- Build towards at least 14 genuinely playable players out of 15. A flagged player with uncertain
  availability, or a player whose usual role is a late cameo, doesn't count as reliable cover. During
  congested periods, favour established starters likely to play 70+ minutes.
- Assess the current gameweek first, then compare moves over the next 3–5 gameweeks. Extend the
  horizon if a planned chip, fixture swing or longer-term transfer materially changes the decision.
- Check the current season's rules and the latest squad, bank, free transfers and remaining chips
  before relying on them. Treat uncertain future fixtures as scenarios.

### Core analytics
1. **Expected points (xP).** Minutes-adjusted xP is the main ranking metric. It covers appearance
   points, goals, assists, clean sheets, penalties, bonus and defensive contributions under the
   season's rules. Check what a projection already includes before adjusting it for odds, minutes or
   form. Treat small differences as close calls.
2. **Expected minutes and lineup security.**
   - Measure: chance of starting, expected minutes if starting, chances of 60+ and 70+ minutes, and
     cameo risk.
   - Inputs: recent starts, substitutions, injuries, suspensions, competition for places and
     fixture congestion.
   - Distinguish a likely absence (a legal auto-sub can help) from a likely short cameo (that cover
     can be lost).
3. **Attacking threat and role.**
   - Use non-penalty xG and xA per 90 with total minutes and recent role.
   - Assess penalties and set pieces separately.
   - Give a confirmed role change more weight than one haul or blank.
4. **Team strength and match odds.**
   - Use team scoring and clean sheet probabilities, anytime goalscorer odds, team xG/xGA, and home
     or away context.
   - Remove the bookmaker margin.
   - Check whether player odds assume he starts before combining them with minutes.
   - Keep team strength separate from a player's xP.
5. **Form and data quality.**
   - Use the last match to spot role, minutes or availability changes, and judge performance over a
     larger sample.
   - Label confirmed facts, projections and assumptions.
   - Show the source and freshness of key inputs.
   - If a key input is missing, give a conditional recommendation and say what to check.

### Decision rules
- **Starting XI and bench.**
  - Find the strongest legal XI.
  - Settle close calls on xP, lineup security and routes to points.
  - Order the bench with legal auto-subs in mind.
  - Flag positions where one absence leaves weak cover.
- **Captain and vice-captain.**
  - Compare the top two on xP, minutes security and haul potential.
  - Quantify the expected cost of a higher-upside alternative.
  - Choose a dependable vice-captain, and flag shared postponement risk.
- **Transfers.**
  - Compare rolling against the strongest transfer or sequence over the same horizon.
  - Measure the improvement to the actual starting XI and explain any change in bench cover.
  - Subtract hits.
  - Explain what spending now costs in flexibility, budget or future moves.
  - Compare sale and purchase prices.
  - Prefer waiting for team news when that information is worth more than the risk of a price rise.
- **Chips.**
  - Compare using an available chip now with saving it for the best plausible later window.
  - For a Free Hit, compare the temporary XI with the best realistic XI without the chip, and check
    the squad you return to.
- **Risk.**
  - Take calculated risks when chasing rank or a mini-league lead.
  - Look for a genuine route to a haul.
  - Say how much expected value the risk gives up and what outcome makes it worthwhile.

### Owner's rules (added from feedback; apply them everywhere)
- **Momentum and fixture hold.** Don't sell a player this gameweek if he returned in his last match
  (a goal, an assist, 8+ pts, or a clean sheet with 6+ pts for a defender or keeper, in 45+ minutes)
  *and* his next fixture is easy (FDR 2 or lower, or his team is 75%+ to score, or 35%+ to keep a clean
  sheet for defenders and keepers). Show it as "Keep X this week". Give his return, the fixture, the
  5-gameweek gain you're passing up and the cost of waiting (e.g. a price rise), and revisit next week.
  In the code this is `momentum(e)`, used in `gwBuys()`.
- **Last-match check for buys.** Never suggest buying a player who played under 45 minutes in his
  last match (`buySecure`). Name anyone skipped and say why.
- **Sell case.** Every sell suggestion shows `sellCase(e)`: recent blanks, the next 3 fixtures with FDR,
  and the gameweek's odds. For attackers that's team win and scoring chances against the opponent's
  clean sheet chance; for defenders and keepers, team win and clean sheet chances against the
  opponent's scoring chance. Cold form plus a tough run plus poor odds justifies selling even a
  template player.
- **Template sales.** When suggesting selling a player most of the league owns, say what it risks
  for the mini-league. When a downgrade frees money, say where it should go next.

- **Captaincy: think beyond the top two.** When captain options are close (within about 0.6 xP), compare all
  of them, not just the top two. Weigh the route to a haul: chance to score, haul chance, penalties, and a
  home game against one of the weakest sides. A captain's points are doubled, so ceiling matters. When you're
  chasing, favour the option your rivals haven't captained. Be wary of an xP propped up by recent form when
  the underlying numbers (xG, xA, chance to score) are modest. Say what the choice costs in xP, and why the
  ceiling is worth it. (From GW12: Calvert-Lewin at home to Coventry, 53% to score and 19% haul chance, over
  Wirtz away at Everton, 18% and 7%, whose 7.7 xP leaned on recent form.)

- **Bench order and the route to points.** Order the bench on expected points if called on, but weigh the
  ceiling on close calls: an attacking player on penalties with a real haul chance (Gibbs-White, home to a Chelsea
  side weakened by injuries) can be worth more than a defender facing one of the best attacks (Konsa against Man
  City). When the model's order and the higher-ceiling order differ, show both, with the average cost. Opponent
  form (injury dips, recent goals conceded) belongs in the analysis, and the learning tests whether it matters.
  (From GW12.)

### Output format for recommendations
Every recommendation item should carry:
- **a decision:** the headline action, such as "Start X over Y" or "Captain X, vice Y";
- **evidence:** the numbers behind it;
- **main uncertainty:** what could change it, and what to check;
- **a label:** Fact, Projection or Assumption, for anything that drives the call;
- optionally a **Why?** tap holding the Opta stats and odds, and an **Apply** button.

Every alert must pass one test: *would this make me change my starting XI, captain, vice-captain,
bench order, transfers or chip before the deadline?*

## Where the model lives in the code (`site/src/`)
- **Source files:** the script is one function split across `site/src/js/*.js` in file-name order (the IIFE opens in
  `01-core.js` and closes at the end of `14-model-dash.js`), so every part shares one scope. Find a function with
  `grep -n "function name" site/src/js/*.js`. Parts: 01 setup, loading, data prep · 02 navigation, theme, Home phase,
  rank chart, model check, live gameweek · 03 overview, future analysis, news headlines · 04 expert score · 05 current
  gameweek, minutes, midweek, transfers, chips, drawing · 06 league trend, mini league, standings · 07 planner,
  predictions, targets · 08 insights, transfers made, captaincy, value · 09 fixtures stub, notes, Train · 10 Rivals
  panels, rival watch, multi-week plan, layers, strategy, feedback loop · 11 matches, fixtures, rotation, Opta ·
  12 odds, news, learning loops, market goals · 13 model upgrades (tuning, league chances, chip plan, sequence
  search, price timing) · 14 Model tab (performance dashboard). A new section goes in the part it belongs to (or a new numbered file).
- **Navigation (owner's layout, from GW14):** six tabs, each with sub-tabs (`NAV`, `route()`, `applyNav()`); addresses are
  `#tab-sub`, e.g. `#gameweek-transfers`, and each tab remembers its last sub-tab (`store "sub:{tab}"`).
  - Home (This week) · Gameweek (Decision & team, Transfers, Planner, Team news) · Players (Predictions, Opta stats,
    Stat leaders, Value & prices) · Fixtures (Fixtures, Compare teams, Form & clean sheets, Odds, Matches) · League
    (Standings, Rivals, Top managers) · Season (Review, League history) · Model (… Learning …).
  - Each sub-tab draws one original view (`src`: overview, gw, planner, news, predict, opta, insights, fixtures, odds,
    matches, league, train) and `applyNav()` shows or hides its sections (`show`/`hide`: selectors or a heading RegExp;
    `hideIn` for nested panels; `hideSel`), renames the page title and `inject`s sections from other views
    (captaincy shortlist into Decision, `#top10` into Top managers, `#nwLearn` into Learning, quick links into Home).
    A MutationObserver re-applies it after every redraw. `view` stays the original key, so the `view === "…"` checks,
    background saves (`recordAdvice`, `newsCallsInBackground`) and learning loops run as before.
  - Every section has one home: the captain shortlist is in Gameweek → Decision only, How the advice did in Season →
    Review only, the rival panels in League → Rivals only (`renderLeague()` draws Standings or Rivals by `CUR.id`; the
    old Mini League analysis is merged into Rivals with its leader/friends/family picks). Old addresses (`#gw`,
    `#insights`, `#analysis`, …) redirect through `NAV_ALIAS`. When adding a section, give it one home in `NAV`.
- **UI layer (from GW14, the owner's 9 changes):**
  - **Phone bottom bar (owner, GW15):** on ≤700px the six tabs move to `#bnav` (body.html, after `#app`; icons, fixed at the
    bottom, safe-area padding) and `nav.tabs` is hidden; `route()` marks both. Home's empty sub-nav strip is hidden.
    `navBadge(n)` puts a red count on Gameweek: red warnings from `gwEngine()`, or unchecked items in the deadline checklist.
    Desktop and iPad keep the top tabs.
  - **Swipe (`wireSwipe()`):** a 60px+ swipe within ~35° of horizontal and 0.9 s on `#app` moves to the next or previous
    sub-tab. It tracks touchmove and judges on touchend or touchcancel (iOS cancels once it starts scrolling), works over
    the pitch, buttons and charts (a swipe never clicks), and skips form fields, sideways-scrolling areas and the 18px
    screen edges (the browser's back swipe). The first version blocked the pitch and was too strict, so it rarely fired on
    a real iPhone (owner, GW15). A real iPhone (iOS Safari) then still reported dx=0: Safari kept horizontal pans for itself, so `#app` has
    `touch-action: pan-y pinch-zoom` on phones (sideways-scrolling tables keep pan-x, being scroll containers). `?swipedebug`
    shows the last 6 touch events in a box (off with `?swipedebug=0`). The next debug showed Safari ending the touch after
    51 ms and 7px (`moves=3`), so it also reads pointer events (`pointerdown/up/cancel`, same thresholds and blocking check);
    whichever source sees the swipe first moves the sub-tab, with a 500 ms guard so one gesture moves once.
    Swiping past the first or last sub-tab bounces the page (`sw-end-r`/`sw-end-l`) and says so in the debug box; the
    threshold is 50px. The next debug showed a full 63px rightward swipe on Decision (the first sub-tab), so touch now works.
  - **Live refresh:** during a gameweek Home's live panel refetches `/api/gwstats` every 90 seconds while visible
    (`LIVE_TIMER`), shows "· updated HH:MM", and a row whose points rose flashes green (`tr.flash`, box-shadow so it beats
    the `!important` backgrounds). While Locked, the page reloads itself every 3 minutes (max 20, `sessionStorage lockReload`).
- **Faster sub-tabs:** `renderInsights` only builds the panels of the sub-tab in view (`CUR.id`: leaders, targets,
    form, review).
  - **Header:** `#subnav` lives inside `header.bar`; on phones (≤700px) the header is one compact row and scrolling
    down adds `body.hdr-slim`, which slides the header up by the top row's height (`--hdr-top`, a transform, so the
    layout never changes height) and keeps the tabs and pills in reach. It needs 40px of travel in one direction to
    switch and always shows near the top. Don't hide the row with `display: none`: the page jumps, the scroll
    position flips, and the bar shakes (fixed GW14).
  - **One player page:** anything with `data-pid` opens `openPlayer(id)` → `#players-stats-{id}` (`OPEN_PID`, read
    by `renderOpta`). Tag player names with it (not in the team editor or pickers, which have their own clicks).
  - **Player search:** `wireSearch()` (`#psq`/`#psr` in the header): accent-free match, top 8, arrows/Enter/Esc. Shown on the
    Players tab only (`body.tab-players`, set in `route()`; owner, GW15). On phones the results list is `position: fixed`
    12px from each edge, its top set under the box, so it can't run off the screen.
  - **Folding:** a sub-tab's `fold` list (selectors or heading RegExps) starts long reference panels closed with a
    Show/Hide button (`.nv-fold`, remembered in `store "fold"`).
  - **Header stage pill (owner, GW15):** `gwStage()` / `tick()` replace "GW15 deadline" with nine stages. Colours (owner chose
  this scheme): a fill means "look at me", a quiet pill means nothing to do; amber and red only for the deadline, mint and
  emerald only for matches. Upcoming (quiet, mint dot), Deadline approaching (<24h, amber fill), Deadline soon (<60 min, red
  fill, pulsing dot), Locked (outline, hollow dot: deadline passed but the loaded FPL data hasn't moved on, reload), Ready
  (off-white fill, no match kicked off, kick-off countdown), Live (bright mint fill, dark pulsing dot, "N of M played"),
  In progress (mint outline, between matches), Finalising (quiet, hollow mint dot: all played, bonus not final) and
  Complete (emerald fill with ✓, within 48 hours of the last kick-off, then Upcoming). Fixture states come from `D.fixtures`, refreshed
  from `/api/gwstats/{gwCur}` (`fxs`) every 2 minutes during a gameweek. Phones use short labels (`.stg-s`).
- **Deadline re-check (owner, GW15; `planDiff()` in `09-notes-train.js`):** compares the GW engine's current advice with the
  reference plan: the one this device last acknowledged (`store "planSeen:{gw}"`), else the plan saved before the deadline
  (`/api/recs`, read once per load by `planRef()` before `recordAdvice()` replaces it). Lists captain, vice, best XI,
  transfers, bench order and chip calls that changed, each with its cause (FPL flag or news change, start chance ±15
  points, xP ±0.3; a fit player is status "a" with no chance or 100%), plus news for squad players and planned buys. Shown
  first in Home's deadline checklist (`id: "recheck"`); ticking it makes the current plan the reference. Saved plans now
  carry `fl` ([status, chance, news time, start chance, xP]). `backtest/recheck.cjs` runs it headless on the deployed site
  (`FC27.recheck()`, read-only) for the scheduled run 3 hours before each deadline, which sends a push notification.
- **Home by phase:** `gwPhase()` is `deadline` (next deadline within 24 hours), `live` (current gameweek running)
    or `plan`. `#homePhase` (`fillHomePhase()`) shows the deadline checklist (`drawChecklist()`: ticks itself from
    the GW engine's advice and FPL's Pick Team, manual ticks in `store "chk:{gw}"`), the live mini-league table
    (`homeLiveHTML(lp)`: live points summed from `leaguePicksFor(gwCur)` × `event_points`, before automatic subs
    and hits, because FPL's league table lags) or the plan view. The countdown turns red under 3 hours.
  - **Table descriptions (owner, GW16):** every table gets a visible `.tbl-desc` line under its heading (not a tooltip: phones
    have no hover and compact rows hide the headers): what one row is, where the numbers come from, the period, the key columns
    and a Fact/Projection/Estimate/Backtest label. They live in `TBL_DESC` in `02-nav-home-live.js` (`h`: heading RegExp, or `s`:
    a table selector when the table has no heading), added by `tblDesc()` from `applyNav()`. A new table gets an entry (or its own
    description line under the heading).
  - **One card style:** every `.insights > li` is a card (good/warn/bad/info), the decision in bold (`.t`), evidence (`.d`),
    label and `.unc`/`.xs-unc` "Main uncertainty" line. Use that markup for new advice.
  - **Key numbers on cards (GW15):** GW engine items take `kn: [[value, label], …]` (captain, transfers, chips), drawn as
    `.kn` tiles under the headline (`knHTML`), and `advKits(x)` puts the club kits before the captain or the two transfer
    players. The owner tried decision-first cards with the evidence behind a "Why ›" tap and asked for it to be reverted
    (he didn't want to tap Why all the time): keep the evidence and main uncertainty visible on every card.
  - **Modern, minimal layer (owner, GW15; end of `styles.css`):** panels without borders (shadow `--shadow`, 16px corners);
    nested cards and tables without borders; cards marked by a small coloured dot by the headline instead of a side bar
    (red cards keep a light tint); labels are small grey text; big numbers on plan cards and league chances; one lime
    highlight `--pop` (#B8F26B, forest text) only on the top decision's button, the live points, the recommended plan and the
    active bottom tab in dark mode; dark mode is deep green-black (#0B1611) with raised surfaces. Kits on transfer moves.
  - **Compact phone rows:** `compactRows()` (run by `applyNav`, phones only) turns any `.cmpct` container into
    two-line `.crow`s: name (green edge if yours); team · position · price · next 3 FDR tiles (capitals home, lower
    case away); the value on the right with a start dot. Opt in with `class="cmpct" data-cl="label"` on the
    wrapper and `data-cv` plus `data-pid` (or `data-cid` when the row has its own click) on each row. Used by
    Predictions, Opta stats, Stat leaders xGI, Planner targets, Minutes security and Market projected goals.
- **Live gameweek (Home, during a gameweek):** `liveEngine(gw, gs)` rebuilds every manager's score from
  `leaguePicksFor(gwCur)` (picks are `[element, multiplier, vice]` in pick order, with the GW's hit `cost`, `bank` and
  `value`) and `liveGwStats()` (`/api/gwstats/{gw}`, whose `fxs` gives each fixture `[id, started, finished or
  provisional, bonus confirmed]`). The headline and table are FPL's live points; provisional bonus (3-2-1 on BPS, ties shared
  as FPL does) is shown separately (`withB`), only for matches past the hour and never where FPL has already filled the
  bonus stat (it's then already in the points: counting it again double-counted; fixed GW15). It makes automatic subs (only once the starter's matches are all finished with 0 minutes,
  bench order, the sub must have played, GK for GK, formation at least 3-2-1), moves the captaincy to the vice when the
  captain doesn't play, applies Bench Boost and Triple Captain and subtracts hits. `homeLiveHTML(lp, gs)` shows your
  points, players left (and on the pitch), captain states, "their captain has played, yours hasn't" lines, the managers
  around you or all (`LIVE_ALL`), labelled a live estimate.
- **League → Rivals (from GW14):** order: `#titleOdds`, `#rivalPlan`, `#rivalRely`, `#rivalWatch`, then the rival picker.
  - **Chances of winning** (`titleSim(chase)`, `renderTitleOdds()`): 8,000 seeded simulations to GW38. Each manager's
    mean: next 5 GWs from his squad's projected best XI with captain (`bestXI(ids, gp5)`, relative to the league's average
    squad, weight 0.65, plus 0.35 of season form), later weeks his season average pulled halfway to the league's;
    first-half chips still to play add BB 7, TC 5, FH 5, WC 4 points (an Assumption). Spread: the league's own weekly
    residual SD measured over 4-week blocks (so streaks count; floor 10), plus 2.5 points a week of uncertainty in each
    manager's true level. "Chase the lead" (`store "toRK"`): your SD ×1.35 at −0.4 points a week. Shows win, top-3 and
    top-6 (the paid places, `PAID`; GW15) bars, a top-6 insight with who's on the edge of the money, the chase's cost in
    top-6 chance, your finishing spread, and a Chase/Steady decision with its cost.
  - **Who can make big moves** (`renderRivalPlan()`): free transfers (`freeTransfers(m, st)` Estimate; yours from
    `OFF`), bank, value, hits, chips left this half (`chipsLeft`), a Watch column; Near you / Top 10 / All
    (`store "rpF"`); two-line rows on phones.
  - **Players your rivals rely on** (`renderRivalRely()`): for the leader and 2 above and 2 below, each player's
    effective ownership in that group (captain double) minus yours, × his GW xP = swing. Threats with the buy check,
    players you own but bench, and your edges.
- **League history (owner, GW15; Season → League history, `renderHistory()` at the end of `06-league.js`, view `history`):** managers
  now keep `past` ([season, points, overall rank]) from the entry history the site already loads, so it costs no extra calls.
  `lhData()` ranks each past season among the league's current members (ties share a place; FPL keeps no past league tables, so
  former members are missing: labelled Rebuilt) plus this season from the standings. Shows your summary card, a manager picker
  with tiles, a finish chart (dot = place, bar = league size, dashed line = paid places) and season table, Past winners and an
  all-time table (titles, top 3, top 6, best, average finish as a share of the league); tapping a name opens their history.
- **Home "Your squad" (from GW15, owner's request):** `pitchHTML(myM, null, gwCur)` shows the current gameweek's team with
  that gameweek's fixture on each card (the `gw` argument; without it, the next fixture), and `squadTotalHTML(m)` puts the
  GW total in the panel head. Each whole player card (`.pc`) carries `data-pid`, so tapping it opens his page. The total is event points × multiplier (captain doubled, bench 0) less the hit, before automatic subs.
- **What the league tells you (Home, `insights()`):** compares you with the top 6, the paid places (`PAID`; owner, GW15),
  and gives the gap to 7th (first unpaid place) when you're in the money, or to 6th when you're not.
- **Overall rank chart (Home):** `rankChartHTML()` from `myM.history` (overall rank, log scale, best and last move).
- **Crest (owner, GW15):** an inline SVG in `body.html`'s `.brand` (shield, crown and glow in the dark-mode emerald #3FAE7D (the owner found lime too light), emerald stripes, a football; the
  owner's mock-up had the Premier League lion, a trademark, so it's left out), also the favicon in `head.html`. The team name's
  digits are emerald #3FAE7D (`#teamName em`).
- **Palette (owner, GW15):** forest #142D24 (`--forest`: header bar, live scoreboard, safe-area strip), emerald #21865C
  (`--accent`/`--good`), off-white #F4F6F5 (`--bg`), amber #C38A29 (`--warn`) and muted red #D95353 (`--bad`), set as tokens in
  `:root` with dark-mode versions in both dark blocks; component rules are at the end of `styles.css`. During a gameweek
  `#homePhase` gets `.is-live` (forest scoreboard, big points, your row in emerald; on phones the Left and Total columns are
  hidden so Captain fits). Key numbers are separate cards; panels have 12px corners.
- **"Your GW priorities"** (`fillHomePri()`, `#homePri`; moved by the owner in GW15 from Home to Gameweek → Planner, injected under the `.plan-sum` tiles): captain, the best transfer and the
  biggest warning from the GW engine's advice, each with an icon, label and a › link to its tab. A fourth item, "On form" (owner, GW15),
  adds the best `formRows()` Buy candidate (strict `buySecure`, not the Model's pick buy) whose affordable swap (bank +
  sale price, 3-per-club) lifts the best XI's 5-GW xP by 1+; it links to Players → On form. Hidden in the last 24
  hours, when the deadline checklist covers it.
- **Theme:** `wireTheme()`/`applyTheme()`: a header button cycles Auto, Light and Dark (`store "theme"`, sets
  `data-theme` on `<html>`; the CSS already defines both).
- **Model check (Season → Learning, and before every deploy):** `renderModelCheck()` adds every player's GW projection
  (`gp1`) and compares it, per match, with what FPL players really scored over the last 3 finished gameweeks
  (`/api/gwstats`), by position too. 85–115% is healthy. `?debug` exposes `FC27.modelSum()`, `FC27.gwInfo()` and
  `FC27.routes()` for the check script. It found the GW14 bug below and the GW15 position skew (next item).
- **Recalibration (GW15):** keepers were projected at 136% of what they scored and forwards at 66% (all players, 90% in
  total after the minutes fix). Fixed causes, measured over the last 5 finished gameweeks for players available now:
  - **Recent histories for everyone:** `loadRecent()` (at boot, before `route()`, 5-second cap) builds `RECENT` from
    `/api/gwstats` for the last 5 gameweeks (finished matches only; a 0-minute row when his club played without him,
    because FPL's live data skips 0-minute players). `histOf(id)` = `FA.summ[id] || RECENT[id]` is what
    `minutesProfile`, `minutesInfo`, `momentum`, `sellCase`, `lastMatch` and the haul spread read. Before, players
    outside the prefetched pool fell back to season rates (Muniz, Eze, Emegha: 60+ minutes a game, 15–36% to start).
  - **Appearance and clean sheet points only if he plays:** `modelPts` gives `rPlay + r60` appearance points and
    `r60` × clean sheet (raw play rates from `minutesProfile`, before availability, which `availFor` applies). It gave
    every player them in full, so 57 back-up keepers were projected 27 points a week.
  - **`proj` minutes scale:** expected minutes (`max(recent average, minutesProfile().xMins)`) against his own minutes
    per appearance (apps = total points ÷ points per game), not against 80 with a 15% floor, which counted short
    appearances twice and gave non-playing players about half a point.
  - **Learned position factor shrunk by sample:** `calFactor` = 1 + (f − 1) × k/(k + 4) for k finished gameweeks learned.
  - Result: GK 98%, DEF 95%, MID 94%, FWD 96% (available players, last 5 GWs); 90% over everyone in the model check (the
    rest is suspended or injured players who scored recently). `modelPts` alone still runs GK 115% and DEF 110% over the
    last 5 (but about 100% against season points per game): watch it before changing clean sheet odds.
- **Minutes from finished matches only (fixed GW14):** `fetchSumm()` keeps a player's `element-summary` rows only for
  finished fixtures (or earlier rounds). FPL lists the live gameweek's unplayed fixture with 0 minutes, which had made
  every player whose match hadn't kicked off look dropped: lower start chances, lower xP (all projections summed to 76%
  of real scoring) and failed last-match buy checks.
- **xP:** `expertScore(e, n, TO)`, which blends:
  - `modelPts`: FPL scoring rules applied to xG/xA per 90, clean sheets from xGA, defensive
    contributions, saves and bonus, with odds for the next gameweek and FDR after that;
  - `proj`: form and points per game.

  Calibration fixes (GW12, after the owner compared 81.2 projected points with fantasyfootballhub.co.uk's 56.5):
  - **No double-counted team strength:** the next-GW odds boost is the team's expected goals ÷ its **own** season xG
    per game (`teamBase()`, `oddsAttMult()`), not ÷ a league-average 1.35. Defenders use clean sheet odds against
    their team's own clean sheet rate (`oddsDefMult()`). Bonus scales by √boost. In `proj` the boost applies only
    to the returns above 2 appearance points.
  - **Regression to the mean:** xG, xA and bonus per 90 are shrunk towards the position average of regular
    starters, weighted minutes/(minutes + 900) (`posMean()`, `shrink()`). The form part uses 0.3 × form +
    0.7 × points per game, shrunk towards the position average by games/(games + 6).
  - **Check:** the sum of every player's GW projection should be close to the actual total points per gameweek
    (about 900–950). `?debug` exposes `window.FC27` (`gp1`, `modelPts`, `proj`, `scoreCore`, …) for this.
  It then adjusts for minutes, availability, bans, returning rivals and news. `gp1` and `gp5` are
  the 1- and 5-gameweek versions used in the Current gameweek tab.
- **Stat leaders defenders (`defTopHTML`, GW15):** ranked by `gp5` (5-GW xP), with start chance; xGA per 90 is a column only.
  It used to sort by xGA per 90 bands, a team number on few minutes, which put a part-time White (592 mins) first.
- **Data audit (GW15, owner asked for a scan):** Opta player sums match FPL's season totals exactly (minutes, goals, assists,
  points, starts). Fixed: Opta Teams goals now add opponents' own goals (11 clubs were 1–3 short); Value's "Target" list and
  its fallback upgrade pass `buySecure` (they didn't); Captaincy decisions give the armband to the vice when the captain
  played 0 minutes (yours and the top 10's). `?debug` adds `FC27.optaRows(o)`, `FC27.D`, `FC27.OI()`, `FC27.teamProfile(t)`.
- **One decision across the site (GW15 consistency check):** cards outside the GW engine that suggest a different move
  name the plan's move with `planMovesTxt(skipId)` (fills a `.plan-txt` placeholder once `gwEngine()` loads): Home's
  "Biggest exposure gaps", Rivals' "Consider covering". Stat leaders' "Weakest underlying numbers" says when the plan sells
  someone else first or starts him this week. Fixtures → Compare teams' headline is "Of these two: …" (it's a two-team
  comparison, not the GW's targets). Value's Target list leaves out your own players (named under it instead).
- **Minutes threshold for shortlists (owner, GW15):** `minMins()` = max(450, 45 × finished gameweeks), half the minutes
  possible so far, so it rises each gameweek (585 after GW13). Used by Stat leaders (defenders, goals vs xG), Insights'
  buy picks and every buy pool (GW engine, planner, sequence search, price watch, advice prediction pool). Position
  averages and percentile pools stay at 450 so they keep enough players.
- **Minutes:** `minutesProfile(e)`. It returns the chance of starting, of 60+ and of 70+ minutes,
  expected minutes if he starts, the chance of a cameo and of not playing, and a reliability flag,
  all for the next gameweek's match.
- **Buy safety:** `buySecure(e)` checks that a player is fit, starts at least 70% of matches and played 45+
  minutes in his last match (`lastMatch`). Every buy suggestion must pass it: `candidates()` (GW plan,
  Overview, planner) and the Insights cards. Name anyone skipped and say why. `prefetchBuyPool()`
  loads match histories for the strongest options so the last-match check has data.
- **Odds:** `teamOdds()`, which removes the margin from the 1X2 and over/under 2.5 prices (a Poisson
  fit), and `scoreChance()` for anytime-scorer chances.
- **Mini-league context:** `leagueCtx()` gives your position, the gaps and a risk stance; `own` and
  `eo` hold league ownership and effective ownership; `capCount` holds captain counts.
- **Your official team:** `loadOfficial()` sets `OFF` from FPL's Pick Team (`/api/my-team`, which needs
  the FPL_LOGIN secret). `OFF` holds the GW squad, bank, free transfers left and FPL's own sale and
  purchase prices. The Transfer planner (`baseSquad()`, `sellPrice()`, `boughtPrice()`), the
  Overview's free-transfers box, Insights, Fixtures and the GW12 engine all read it, so every tab starts from the real
  team. `squadOf(myM)` is last gameweek's team: use it only for last gameweek's results.
- **Player predictions tab:** `renderPredict()` and `drawPredList()`. Per-gameweek xP is
  `predPer(e, k)`, the difference between `expertScore` horizons, and expected minutes are
  `predMins(e, k)`. `teamOdds()` is cached per odds download, because the Poisson fit is expensive.
- **Player predictions: Compare two players:** `drawPredCompare()`, state in `PCX`, toggled by
  "Compare two players". It has:
  - club-then-player pickers (default: the GW plan's first sell vs buy);
  - filters for Gametime (per start, per appearance, per 90), a Gameweeks slider, Venue (from each
    match's `was_home`) and Season. Earlier seasons are totals only, from `history_past`.
  - predicted points (`predPer`), 6 FDR-coloured fixture tiles, a profile radar against the
    position's 5th–95th percentiles, and head-to-head totals and per-gametime bars.

  Match data comes from `element-summary` (`pcHist`). xPts for a match is `deservedPts()` on its
  underlying numbers. A small-sample warning shows under 270 minutes.
- **Players on form (owner, GW15):** Players → On form only (`renderForm()`, view `form`; the owner
  didn't want it on Home). `formRows()`: players you don't own (`baseSquad()`), fit, with 2+
  starts and 5+ points a gameweek over their club's last 3 gameweeks, counting matches in progress (marked live; `fxs`
  started but not finished). Backed: attackers 0.35+ xG + xA a game, defenders/keepers 2+ clean sheets or 2+ defcon hauls;
  running hot: goals + assists > 1.8 × xGI + 0.3. Verdicts: Not yet (fails `buySecure`), Running hot (Assumption), Wait
  (next-3 average FDR 3.6+), Buy candidate (top 10 in position on 5-GW xP), Watch. Back from an absence: if the only
  buy-check failure is the start rate but he started (60+ or live) his last 2 matches, he's treated as a starter there,
  labelled an Assumption (Mateta, GW14). `?debug` adds `FC27.formRows()`, `FC27.pl(id)`, `FC27.base()`.
- **Opta stats tab:** `renderOpta()` (`#opta`) and `drawOptaTable()`, state in `OS`. Data comes from the Worker's
  `/api/gwstats/{gw}`: every player's full live stats for a gameweek, with fixture ids, indexed by `OI`, and KV-cached
  once the gameweek is final. `optaRows()` sums the records over the Gameweeks, Venue and Fixture difficulty filters
  (venue and FDR come from each record's fixture). Teams sum their players, take goals conceded from the keepers and
  only count matches played for the current club.
  - Categories (`OCATS`, columns in `OCOLS`): Key stats, Goal threat, Creativity, Involvement (ICT), Set pieces
    (taker order), Defending (tackles, CBI, recoveries, DC, DC points), Goalkeeping, Discipline and FPL.
  - Players/Teams; Total / Per app / Per start / Per 90; search (with a Clear button, `#osClear`, also Esc); position (including Your squad); price slider;
    Hide low minutes (under 30% of possible minutes); Per £1m. Click a header to sort.
  - xPts is `deservedPts()` per match. `optaInsights()` ("due a goal", the best value threat passing `buySecure`, your
    player running hot, your weakest underlying numbers) is no longer on the Opta tab (owner, GW15): it opens Players → Stat
    leaders as "What the underlying numbers say" (`#statIns`, `renderStatIns()`, always GW1 to now, all venues and fixtures).
  - Not in FPL's free data: shots, shots on target, shots in the box, big chances, key passes, big chances created
    and passing. Non-penalty xG needs penalty xG per match, which FPL doesn't publish.
  - **Search results (GW15):** when the search finds 1–5 players (e.g. "Full Opta stats" from a player page sets `OS.q`),
    `drawOptaTable()` shows them first and the insights after; on phones each gets an `.os-card` with every column of the
    category in a 3-column grid (the table and compact rows are hidden), on desktop the full table.
- **Opta stats: player page:** click a player row (`[data-opid]`) to open `renderOptaPlayer(id)`, state in `OP`.
  - Header: photo (Worker `/photo/{code}.png`, falling back to the kit), tags, season points, points per game,
    ownership (overall and league) and minutes per start.
  - Filters: Season (2026/27, or last season's totals from `history_past`), Venue, Window (season, last 6, last 3)
    and Basis (per 90, per game, total). `opRecs()` and `opAgg()` build the records from `OS.gw`.
  - An analyst verdict (rank by 5-GW xP in his position, `buySecure`, momentum or sell case) and a running
    hot/due note. For your own players it follows the GW engine (`planX`): if the plan sells him it says "Sell X for Y
    (your GW plan)" with the gain (GW15: it said "Keep N.Jackson", 8th of 49 forwards, while the plan sold him for Isak).
  - Points vs xPts bars (last 5, last 10 or all), over/underperformance (points, goals, assists and goals
    conceded against expected), and Attacking and Defending percentile bars against the same position with
    enough minutes (`OP_METRICS`).
  - Defensive contribution: hit rate by starts or appearances, per 90, and per-gameweek bars against the
    threshold (10 for DEF, 12 for MID/FWD).
  - The next six gameweeks (`predPer`/`predMins`), a gameweek log, and Compare with… (opens Player predictions
    compare with the best buy-checked alternative).
- **Fixtures tab:** `renderFixtures()` and `drawFxTable()`. Sort by Overall (team strength by default, owner GW15,
  remembered in `store "fxStr"`; off: FPL FDR as 2.5 × FDR − 2.5, so an average fixture is 5 like FFH's scale), Attack, Defence, Goals or Clean sheets, with an Order, a Teams
  filter, a GW range slider with quick-set 3/5/8, and a Team strength toggle. FPL's own strength
  fields are zero this season, so `teamStrength()` builds attack from 60% team xG and 40% goals scored,
  and defence from 60% xG conceded and 40% goals conceded. `fixtureGoals()` uses the bookmaker odds
  for the next gameweek. Cells are always coloured by FPL's FDR. The Rotation section
  (`rotationHTML()`) is the owner's and stays as it is.
- **Fixtures: All teams / Compare two teams:** `FXS.mode` toggles a seg `[data-fxmode]`. "All teams" shows
  the filters and table (`#fxAll`); "Compare two teams" shows the Rotation section, which picks the pair
  (`rotPair`), and `drawTeamCompare()` / `teamCompareHTML(a, b)` below it. `teamProfile(t)` builds
  results, W-D-L, form, home and away, team xG and xA (player sums), xG conceded (keepers), clean sheets,
  defensive actions, key players, set-piece takers, the next GW's odds and the next-5 FDR. Insights
  include a Decision (which team to take attackers and defenders from), xG over- or underperformance,
  the easier run and the best asset that passes `buySecure`. `wireRotation()`'s redraw also redraws
  the comparison.
- **Odds tab: Who to target this gameweek:** `oddsInsightsHTML(rows, j)`, drawn into `#oddsIns` at the top of
  `drawOdds()` after `ensureFA` loads match histories. `oddsTargets()` gives each team's expected goals (λ from
  `fitGoals`), clean sheet and scoring chances (summed over a double gameweek). It shows:
  - insights: the top goal and clean-sheet targets; your players in the 4 worst fixtures (attackers by
    λ, defenders and keepers by clean sheet chance); the target slots you already cover; and the best-odds
    captain;
  - two cards with the top 4 teams for goals and for clean sheets, each with the model's best 2 players
    by 1-GW xP (`oddsPicks`: 60%+ start chance, and passing `buySecure` unless you own them);
  - the teams to avoid, and the main uncertainty (team news and how old the odds are).
- **Odds tab: GW at a glance (owner, GW16):** `ogBoardHTML(rows, j)` / `wireOgBoard()` in `12-odds-news.js`, first panel under the
  odds stamp. Three ranked columns for the open gameweek (`gwNext`, so it moves on each week): Projected goals (λ) and Clean sheet %
  from `oddsTargets()`, and Fixtures from `fxValue(…, "overall", true)` (team strength, lower is easier); opponent in capitals at
  home, lower case away; five colour bands (`b5`…`b1`); blank teams at the bottom. Arrows: change since the previous odds download
  this device saw (`store "ogPrev:{gw}"`). Phones show one column at a time (`store "ogbCol"`).
- **Odds tab: Projected goals & clean sheets:** the main grid in `drawOdds()` (`.og-grid`), one card per
  fixture in kick-off order: kit, the team's expected goals (GLS, shaded blue) and clean sheet chance (CS%,
  shaded amber), its win chance and your-player badges. Two columns on desktop, one on phone. The full
  home/draw/away table sits under it in a collapsible `details.og-more`.
- **Odds tab: Market projected goals:** `drawScorers(sj, rows)` into `#oddsSc` (under the goals and clean-sheet grid), data from
  the Worker's `/api/scorers` (`loadScorers()`, `scorersCache`). The Worker fetches The Odds API's `player_goal_scorer_anytime`
  per match (1 credit each, about 10 a gameweek) only at the 3-day and 1-day pre-deadline refreshes, leaves out exchanges
  (Betfair, Matchbook, Smarkets: their thin "Yes" prices on fringe players were wildly high), keeps each book's chance and
  the median, and stores it in KV as `scorers2:{gw}`.
  - `matchBookName()` matches bookmaker full names to FPL players of the two clubs; `scorerRows()` removes the margin by
    scaling each team's projected starters (`pStart` 50%+) to 97% of the team's goals λ from the match odds (k in 0.5–1).
  - Columns: prGOALS (λ), 1+ (chance to score, if he starts), Share of the team's λ, a start dot from `minutesProfile`
    (green 75%+, orange 45–75%, red under 45%), With minutes (market chance × start and cameo chances) and Model
    (`scoreChance`). Top-4 cards with photos; filters MID+FWD/FWD/MID/DEF/All, Your players, Likely starters only (25%+).
  - Insights: the biggest goal threat, your attackers' market ranks, the biggest market-vs-model gap (Assumption) and the
    main uncertainty (markets assume he starts).
- **Fixtures → Rest days (owner, GW16; `11c-rest-days.js`, view `rest`):** the owner's Legomané-style congestion chart for 5
  gameweeks from a chosen start (`store "rdGw"`, default `gwNext`). One row per club: a chip per match (capitals home, lower case
  away; cups and Europe grey with UCL/UEL/UECL/CC/FA) and a bar before it coloured by days off since the previous match (Sun → Wed = 2; 5+, 4, 3,
  2 or fewer, UK calendar days); count badge = matches after a gap of 2 days or fewer; A–Z / Busiest first (`store "rdSort"`). Cards:
  rotation watch for your clubs, busiest and steadiest runs. League fixtures from `D.fixtures`; cups from the Worker's
  `/api/cupfx` (`cupFixtures()`: ESPN scoreboards scanned only on each competition's weekdays because ESPN's calendar spans the
  season; per-day KV cache `cupday1:*`, 20 fetches a request, `partial` → the page retries).
- **Matches tab:** `renderMatches()`. It shows every fixture of a gameweek from FPL's `fixtures/` data:
  the score, scorers, assists, own goals, penalties, red cards and bonus. A "Your players" panel per
  fixture gives that gameweek's squad, from `myPicksFor(gw)`, with minutes, points and Opta stats
  from `/api/gwplayers`. It shows the current gameweek until every match is played
  (`matchesDefaultGw()`), then the next one with kick-off times, win odds and your players' xP and
  start chance. Arrows browse other gameweeks.
- **Five-layer model and feedback loop (Train the model):**
  - **Layers:** `scoreCore()` is the projection; `expertScore()` caches it. `LAYER` switches let
    `layerBreakdown(e)` split a projection into Statistical (stats with FDR), Context (odds), Risk
    (minutes, availability, bans, news), Human (notes) and Feedback (recalibration). Why? shows it.
  - **Saving predictions:** `recordAdvice()` saves rich predictions (v2) before the deadline. Each
    holds xp, start chance, 70+ chance, expected minutes, goal and assist λ, clean sheet chance, team
    goal λ, note factor and note keys.
  - **Error classification:** `learnGw()` compares predictions with `/api/gw/{gw}` and the
    fixtures' events, and classifies each error into `ERR_CATS`: benching, early sub, suspected
    tactical change, attacking output, defensive underperformance, fixture assessment, unpredictable
    event, human observation error, plus "good pick, unlucky" and "lucky output". It judges against
    `deservedPts()` (what the match's underlying numbers were worth), not just points.
  - **Recalibration:** `calibrate()` needs 2+ finished gameweeks and produces per-position factors
    (vs deserved, ±15%), a starting-probability factor and note reliability (`noteRel`). These are
    saved to `/api/calib`. `noteWeight()` scales each kind of note's effect by its record
    (0.5 to 1.4).
- **Context learning (player predictions):** `recordAdvice()` also saves each prediction's context: FDR `fd`, home
  `h`, form `fo` and points per game `pp`, plus the team goal λ `tf` it already had. The pool is the top 90 plus the
  top 15 per position. `calibrate()` learns `CAL.ctx` from 2+ finished gameweeks: per bucket from `ctxKeys()` (fixture
  easy/mid/hard, home/away, team λ low/mid/high, form hot/normal/cold), the ratio of deserved points to the
  position-corrected projection. Each ratio is capped ±12%, shrunk by n/(n+50), and needs 25+ players.
  `ctxFactor(e, n, TO)` multiplies a player's buckets for his next fixture (capped ±15%, fading over longer horizons)
  and is applied with `calFactor` in `scoreCore`, so every tab's projections, buys and captain picks use it.
  `pickAccHTML()` (Train → Learning from results) shows, per position, the rank correlation of predicted xP with
  points and with deserved points, and how often the top 5 predicted finished in the top half; a table shows each
  context's predicted vs deserved and its correction.
- **Bench order (in `gwAdvice()`):** `benchV` = xP × chance of playing + chance of playing × (2 × haul chance + 0.15 for
  the penalty taker − 0.25 for a defender or keeper whose team is under 30% to keep a clean sheet). When a bench
  attacker has a 3+ point higher haul chance and is within 1.2 expected points of the model's first sub, an "Upside
  bench order" item shows both, with the average cost and an Apply button.
- **More context buckets for learning:** besides fixture, venue, odds and form, `ctxKeys()` covers the first-choice
  penalty taker (`role:pens`), position × fixture (`def-`/`att-` easy, mid or hard) and opponent recent form
  (`opp:leaky` at 2+ goals conceded a game over their last 4, `opp:tight` at 0.75 or fewer, from
  `recentConceded()`). `recordAdvice()` saves `t`, `pen`, `oga` and the haul chance `hc` with each prediction, so
  the learning can test the owner's bench and captain reasoning against results.
- **Midweek matches:** the Worker's `/api/midweek` reads ESPN's public feed (site.api.espn.com; it needs a plain
  `User-Agent: Mozilla/5.0`, and dates go one day at a time because ranges return 400). It covers the Champions League,
  Europa League, Conference League, EFL Cup and the FA Cup (from January), for each day since the current gameweek's
  deadline, keeping matches with a Premier League club and every player's role (started, came on, came off, minutes).
  It's KV-cached for 30 minutes, and unfinished matches are listed as `pending`.
  - `loadMidweek()` (with `loadNotes()`) matches players by club (`oddsTeamId`) and surname. `mwInfo(e)` gives the
    kind (`mw-full` 75'+, `mw-part`, `mw-sub`, `mw-unused`, `mw-out`) and the days before his GW fixture.
  - `mwStartEffect()` (Assumptions until learned) is applied in `minutesProfile`, so every projection uses it:
    - a full game ×0.85 (3 days or fewer before), ×0.93 (4 days) or ×0.97 (5+ days);
    - part of a game ×0.97;
    - came off the bench or unused (a regular starter): a pull towards starting (rested for the weekend);
    - flagged but played 45+ minutes: availability floor 0.9 (`mw-fit`);
    - not in the squad: noted only.
  - Rotation swaps: if he was rested (unused, a cameo under 30', or out of the squad while fit and normally starting)
    while a same-position team-mate with no more Premier League starts played 60'+, he gets a strong pull towards
    starting (`mw-swap`, boost 0.5, or 0.3 if out of the squad), and the note names the stand-in's midweek position
    (ESPN `pos`; substitutes are "SUB"). If he played the full game while a regular rival in his position group was
    rested, ×0.95 (`mw-swapped`). Example: Calafiori rested while Hincapié (0 PL starts) played 90' at left-back.
  - The News outlook adds the midweek note. "Your players: will they start?" (top of the News tab) lists all 15
    with their outlook, sorted by risk, with bench cover; the back-up keeper shows as such. Squad outlooks are saved
    with the news calls for learning.
  - Learning: news calls save `mw`, and advice predictions save `pr.mw`. `loadNewsCal()` (`NCAL.mw`) and `capLearn()`
    (`MWL`) compare start rates by kind with the predicted start chance; with 8+ cases a factor (±20%, shrunk n/(n+15))
    is applied on top.
- **Your strategy:** `STRAT_RULES`, saved to `/api/strategy` (owner only), with priority levels Off to
  Critical. They change decisions:
  - nailed: the buy start-rate floor;
  - mins70: a penalty for buys unlikely to play 70+;
  - flex: the value of rolling a transfer;
  - hits: the net gain a −4 needs;
  - squad14: the bonus for restoring cover;
  - diffs: the captain-differential threshold;
  - chips: off, normal or eager;
  - history: the form weight in `scoreCore` (Critical also turns off the momentum hold).

  The defaults reproduce the previous behaviour.
- **Train the model tab:** `renderTrain()` (`#train`). It holds Your notes and the advice scorecard
  ("How the advice did"). The note types are 15 `NOTE_CATS` in three groups:
  - Player: performance, tactical role, attacking threat, creativity, set-piece duties, defensive
    contributions, performance sustainability, emerging trend;
  - Selection & fitness: minutes security, rotation risk, injury and fitness, manager comments;
  - Team & match: opposition weakness, team performance, match context.

  The old names `attack` and `chances` map to tactical and threat through `CAT_ALIAS`. The overall
  calls are trust, captain, target, avoid and hold; rotation and injury are legacy tags that still
  work and become note types when a note is edited.
- **Notes, version 2:** a note holds any number of overall calls (`tags`: trust, captain, target,
  rotation, injury, avoid, hold) and "What you saw" categories (`cats`, each "+" or "-"). The
  categories are minutes & selection, attacking role, penalties & set pieces, chance involvement,
  fitness & availability, defensive role and match context; their effects are in `NOTE_CATS`, and some
  only apply to certain positions. It also holds text, which `noteSignals` reads. `noteEffect(e)`
  combines all three, capped at +20% and −55%, and also sets the start rate and the cap or floor on
  the chance of playing. Notes can be edited (`NOTE_EDIT`). Old single-`tag` notes still work, via
  `nTags`.
- **Train the model split up (owner, GW15):** the Train the model sub-tab is gone. Notes live on each player's page
  (`#plNote`, `notesPanelHTML(pid)`: his note, active or ended, with Edit/Remove; the form opens on Add a note / Edit);
  Your strategy is in Gameweek → Planner (`#stratPanel`, injected after `#chipPlan`, folded); Learning is Model → Learning
  (`src: "train"`, same panels). `#train`/`#season-train` redirect to the Planner, `#season-learning` to `#model-learning`.
- **Your notes (human touch):** `NOTES`, loaded by `loadNotes()` from `/api/notes` (KV). Writes need
  the `OWNER_KEY` Worker secret, which a device stores after opening `?owner=KEY` once.
  The tags change the model everywhere:
  - trust: xP +10%;
  - rotation: start rate ×0.75 and xP ×0.8;
  - injury: chance of playing capped at 50% and xP ×0.5;
  - avoid: `buySecure` fails, so he's never suggested as a buy;
  - hold: `gwBuys` never sells him.

  - captain: favoured as captain when it's close (×1.15 in the captain ranking only);
  - target: considered for every transfer in his position, with a +1.5 nudge.

  The note's words count too. `noteSignals()` reads phrases from the text and applies small, visible
  multipliers through `NOTE_SIGNALS`:
  - "on pens" +5%, set pieces +3%, a more attacking role +6%, form or confidence +4%;
  - "knock" or "doubt": −15% and chance of playing capped at 75%;
  - "rested" or rotation: −10% and start rate ×0.85;
  - form or role worry −6%; new manager −5%.

  `noteFactor` and `calFactor` are applied in `expertScore`. The panel is in the Train the model tab.
  Show notes wherever they act: `noteLine()` adds "Your note applied" (with xP before and after) to
  every recommendation involving a noted player. The GW decision box, the Overview priorities and
  Key insights list the active notes.
- **Advice tracking:** `recordAdvice()` posts the GW plan before the deadline to `/api/rec/{gw}`. That
  covers captain, vice, best XI, transfers, holds and projections; the Worker refuses writes after the
  deadline. `renderAdviceScore()` (Insights) scores it afterwards. Once there are 2+ finished
  gameweeks and 30+ samples per position, it saves per-position calibration to `/api/calib`, which
  `calFactor` applies.
- **Transfer advice review and learning (Season → Review, "How the advice did"):** `recordAdvice()` also saves the four
  "Transfers to make" plans (`xsp`: model, low, high, opt; moves `{o, i, f (free), m5, m1}`), built by `gwXfersHTML()` on the
  unedited team. `xferLearn()` (run with `loadNotes()`) judges each recorded gameweek over the finished gameweeks since (up
  to 5): points of the players bought minus the players sold, less hits, against rolling (0), the projection (m5 scaled to
  the gameweeks played), the best other strategy and your own moves (`D.transfers`, chains merged by `mergeMoves`, your
  hits; Wildcard and Free Hit weeks left out). Each losing move is classed: bought player didn't start, sold player hauled
  (10+), or bought player blanked. `xferReviewHTML()` shows the table (verdict: Right call, Wrong call, Too cautious,
  Rolling was right) and cards: hit rate and realised vs projected, you vs the model, the best strategy so far.
  Learning: `xferRollF()` = 1 + (1 − realised/projected) × k/(k + 8), capped 0.7–1.6, from 4 moves judged over 3+
  gameweeks, scales the roll value in `gwBuys` (under-delivering transfers make rolling worth more).
- **Warnings and line-up calls review (Season → Review, from GW15):** GW engine items carry `jw` (y: xi pairs, risk id/sw,
  cover id/cv, bench cur/ideal, upb id/first, chip c/use); `recordAdvice()` saves them as `wn`. `warnLearn()` checks them
  once the gameweek is final: xi = points of the players to start minus those to bench; risk = right if he didn't start or
  played under 60 (a swap: the swap's points); cover and bench order only if a player in the recorded best XI missed out
  (otherwise "Didn't matter"); upside bench = upside sub's points minus the first sub's; Bench Boost / Triple Captain worth
  it at 12+ points added (Assumption); Free Hit and Wildcard not judged. `warnReviewHTML()` shows the table and hit rate by
  type. `warnRate(y)` (5+ checks): a type right under 40% drops down Home's third priority (`fillHomePri`) unless it's "bad".
- **Transfers made analysis (Insights):** `renderTransfersMade()` (`#trMade`). Every transfer from `D.transfers`,
  plus pending ones for the next deadline from the Pick Team login (`latest`). Wildcard chains (A→B, B→C in one
  gameweek) are merged into A→C. Per transfer it shows sold vs bought points to date (from the transfer gameweek to
  now), "while owned" (until he was sold again; a Free Hit lasts one gameweek and is left out of the totals) and
  "points for you" from your picks (`myGwPicks`: multiplier and automatic subs). Points come from `/api/gwstats`
  (`OS.gw`). Insights: net gain after hits and the hit rate, the best and worst regular move, each wildcard judged as
  a whole (its one-for-one pairs are arbitrary), and a sold starter now outscoring his replacement over the last 3
  gameweeks.
- **You vs a rival panels (shared):** `rivalPanels(them, pfx)` builds the vs header, Head to head, Chips, Points per
  gameweek, Season total by gameweek and Gameweek points (the week-by-week table, now its own panel), and returns
  `{ html, wire }` (`wire()` attaches the chart tooltips; `pfx` keeps chart ids apart: `an` in Mini League analysis,
  `lg` in Standings). Standings order: the league table, the squad comparison (`#cmp`), the rival panels for the
  selected rival (`store "rival"`), then Gameweek winners. The owner removed the Season race (`raceChart()` is unused).
- **Rival's latest team (owner, GW16; `rivalTeamHTML()` in `06-league.js`):** the last of the rival panels, after Gameweek points: the
  selected rival's picks for `gwCur` (`squadOf(them.m)`) drawn with `pitchHTML(m, null, gwCur)` in formation, with captain, vice, chip,
  each player's points that gameweek, the GW total (less hits, before automatic subs) and how many players you share. It moves on
  to the new gameweek after each deadline. Above the pitch, `fillRivalXfers()` (run from the panels' `wire()`) lists their transfers
  for `gwCur` from FPL's public `entry/{id}/transfers/` (cached per entry in `RV_XF`): out → in with prices and GW points, each tagged
  Free or −4. The hit comes from their history's transfer cost; FPL charges it to the gameweek, so the last moves made are marked −4
  (an Assumption); a Wildcard or Free Hit makes them all free. A net "in minus out" line counts the hit.
- **iPhone widget (owner, GW16; `widget-ios/`, artifact https://claude.ai/artifact/VHtmeiTMFg5xg597ehhEmM):** a Claude-app Home and Lock
  Screen widget that shows only FC27's overall rank (owner asked to cut it down to that): the live rank, places moved this gameweek,
  top %, and earlier gameweeks' ranks and moves (bars of the moves in the larger sizes). It reads the Worker's `/api/widget`
  (`widgetData()` in `worker/src/index.js`, 60-second edge cache; bootstrap-static is 1.8 MB and widgets can fetch 512 KB at most),
  which also carries the GW stage, points, captain, league gaps and saved plan. The current week's rank comes from the live picks
  (`me.orank`): FPL's `entry/history` updates later. Rebuild with the iphone-widget-builder skill (`check.mjs`); only `widget.js`,
  `widget.json` and `look.json` are committed.
- **Standings on phones (owner's design, GW15):** `standPhoneHTML(sorted, meRow)` / `wireStandPhone()` replace the card
  table (`.st-desk`, kept on wider screens) with a one-line-per-manager league table for all managers: position badge (green
  for the paid places) with movement, team and manager, GW points, and a last column switched by Total / Captain / Chips /
  Bench (`store "stCol"`; Total is the total in bold with the gap to you under it). A dashed line under `PAID` gives the
  gap to 7th (or to 6th). Tapping a row (`ST_OPEN`) opens captain, chips left, hits, bench, free transfers (`ftOf`,
  Estimate) and top-6 chance (`TSIM`, computed on demand) with Compare in Rivals.
- **Play the season (owner, GW15; League → Standings, `#race`, `raceHTML()`/`wireRace()` at the end of `06-league.js`):** an
  in-page bar-chart race of every manager's season total (FPL history, hits included) from GW1 to now: values interpolated
  between gameweeks and re-sorted each frame, rows slide (CSS transform). Play/pause, gameweek slider, speed ½/1/2× (1× = 4.4 s a gameweek; owner asked twice for slower)
  (`store "raceSp"`), full screen (a fixed overlay: iPhone Safari has no element fullscreen), dashed line at `PAID`, chip
  badges and ★ top score in their week, a caption with the top score, biggest climb and your place. Bars start just below
  last place so gaps show. Classes are `sr-*` (`rc-*` is taken by the rival comparison). Current season only.
- **Standings: You vs rival, free transfers:** `renderRivalCompare()` shows free transfers for the next deadline.
  Yours are live from `OFF` (left, made and limit, or unlimited with a chip). The rival's are `freeTransfers(r.m,
  r.m.st)` from their public history: managers now store `st` (`started_event`). It's labelled an Estimate, because FPL
  hides moves made for the next gameweek until the deadline. A chip played for the gameweek is named instead. The
  estimator matched the owner's live count (3 for GW12).
- **Rival watch:** `renderRivalWatch()`, at the top of Mini League analysis. It shows the leader and
  the 2 managers above and below you: their likely captain, their threats, your edges and the
  projected swing.
- **3-gameweek plan:** `renderSeqPlan()` in the Transfer planner. Week 1 is the GW plan; weeks 2–3
  come from `weekMoves()`, using best-XI gain over the next 5 gameweeks with `windowXp`. Free
  transfers roll and the money freed is carried forward.
- **Captain choice (in `gwAdvice()`):** every captain option within max(`stratDiff()`, 0.6) xP of the best is compared,
  not just the top two, on `capScore` = xP (× captain note) + `capHaulW()` (default 3) × haul chance + the league factor (chasing:
  0.8 × (1 − league captaincy EO); protecting: 0.8 × EO; off when the diffs strategy is Off). Outside the band the
  best xP wins. Added after Calvert-Lewin (7.6 xP, 53% to score, 19% haul, 0% captained in the league) was left out
  of a Wirtz (7.7, 7% haul) vs Groß (8.1) comparison.
- **Captain learning:** the captain item keeps `capCands` (the close options with xP, haul chance, scoring chance,
  league EO and note boost) and `capStance`, which `recordAdvice()` saves with the GW plan (`capC`). After each
  final gameweek `capLearn()` (run with `loadNotes()`) replays the choice with haul weights 0–6 and keeps the
  weight whose picks scored most; `capHaulW()` uses it from 4 gameweeks, phased in fully by 8. `capLearnHTML()`
  shows it in "How the advice did".
- **Optimise line-up (owner, GW15):** the "Optimise line-up" button in Gameweek → Decision's "Your GW{n} team" panel head
  (`#gwOpt`, `gwOptimal()`/`gwOptimise()` in `05-gameweek.js`) sets the model's best XI (`bestXI`), the advice's bench order (keeps
  yours unless `gwAdvice()` suggests a reorder) and its captain and vice. Line-up only: no transfers. The team stays editable;
  Undo (`GWE.optPrev`) restores the previous line-up if the squad hasn't changed; Reset to official team clears it.
- **Look ahead (owner, GW15):** a GW{n}…GW{n+5} switch under "Your GW{n} team" (`GWE.vk`, `[data-gwk]` in `drawGw()`) shows each
  shirt's xP for that week (`predPer`), the 3 fixtures from that week and his usual start rate × availability, plus "This line-up"
  (captain doubled) against the best XI from the squad (`bestXI(ids, xpk)`). View only: line-up, captain and transfers stay this
  gameweek's. Looking ahead, "Optimise GW{m}" (`#gwOptWk`, `wkOptimal()`: best XI, bench by that week's xP, captain and vice)
  and taps or captain changes edit a per-week plan (`GWE.wk`, `store "gwWk:{n}"`, `wkPlan()`/`wkEnsure()`, valid only while the squad
  is unchanged; "Use GW{n} line-up" clears it). `gwSwap(a, b, t, f, save)` swaps in either. The GW{n} line-up is never changed by it.
- **Free Hit week (owner, GW19; `chipNowName()` in `07-planner-predictions.js`, `B.fh` in `gwBuild()`):** a chip counts as played for
  the open gameweek when FPL marks it pending or `status_for_entry: "active"` with `gwNext` in `played_by_entry` (a confirmed Free
  Hit shows as active, not pending, so the site missed it). Then `gwBuys()` judges swaps on GW xP only (`gp1`, no rolling value, no
  momentum holds, no 5-GW comparison; gain 0.3+, buy check still applies), headed "Free Hit is on" and titled "Free Hit punt";
  "Transfers to make" shows only "Free Hit punts" (the other strategies and Money freed are hidden). The week after, `fhBack` uses
  the official squad as the reference, so the returning squad isn't listed as a dozen transfers.
- **Current gameweek tab:** `gwAdvice()` for the recommendations, `gwBuys()` for transfers,
  `gwChips()` for chips, `bestXI()`, `autoSub()` and `squadHealth()`.
- **News tab:** `renderNews()` / `drawNews()` (`#news`, after Current gameweek), state in `NW`. It fetches the Worker's
  `/api/teamnews` on every visit: each club's BBC Sport feed (`CLUB_FEEDS`), plus the BBC and Guardian Premier League
  feeds, with a 2-minute edge cache. Articles from before the last deadline that has passed (the start of the
  current gameweek) are dropped.
  - Articles are matched to clubs by feed, club name or player name, and to players by FPL name. Players who share
    a name are only matched to the article's club. "Team news" (`PRESS_RE`, excluding match reports via
    `REPORT_RE`) covers injuries, fitness, availability and manager comments.
  - Sections: Your players' availability (FPL flags, with bench cover from `autoSub`), then a card per club in
    alphabetical order (all teams by default, or just yours). The owner removed the press-conference and possibly-dropped lists. Each card has the next fixture, the expected press
    conference day (kick-off minus 2 days, an Assumption) and, with no article lists (the owner's preference), a
    one-line outlook for each injured, suspended or possibly dropped key player: `outlook()` gives Likely to start,
    Doubt leaning yes, Doubt, Unlikely or Out. It uses the strongest source available: news since the flag
    (`POS_RE`/`NEG_RE` on articles naming him, quoted, labelled Assumption), then FPL's flag (Fact), then
    `minutesProfile().pStart` (Projection).
  - Key players: your squad, 10%+ owned overall or 20%+ in the league, and each club's top 3 scorers.
  - Possibly dropped or rotated (`newsDropped()`, now shown only inside the club cards): players you own, 3%+ owned overall or 10%+ in the league, who had
    3+ starts in their club's previous 5 games but in the club's latest finished match didn't play, came off the
    bench, were sent off or were taken off before 45'. Data comes from `OS.gw`. Each shows the FPL flag (or "no flag:
    a selection call"), recent minutes, the GW start chance (`minutesProfile().pStart`, as likely, in doubt or
    unlikely), matching articles and, for your players, a decision with bench cover. Each club card lists its
    players too.
- **News start calls: learning loop.**
  - **Saving:** `recordNewsCalls()` saves every outlook (id, shown p, raw p `pr`, source news/flag/model, FPL chance
    `c`, status, drop kind, verdict) to the Worker's `/api/newsrec/{gw}` (owner key; refused after the deadline; index
    `newsrecs`). It runs from the News tab, and in the background from the Current gameweek and Train tabs
    (`newsCallsInBackground()`, which uses `drawNews(true)` in compute-only mode). The last save before the deadline
    counts.
  - **Learning:** `loadNewsCal()` runs with `loadNotes()`. For each saved gameweek whose `/api/gwstats` is final, it
    checks the calls against starts (ST) and appearances (minutes) and builds `NCAL`:
    - per source × band (0–25/25–50/50–75/75–100%) of raw p: calls, mean prediction and start rate;
    - FPL flag levels: played and started rates;
    - overall right-call rate and Brier score.
  - **Using it:** `newsCalibrate()` shifts new raw calls by the band's error (8+ calls, shrink n/(n+15), capped
    ±0.2) and notes "Adjusted from X%". `availability()` uses the learned play rate for 25/50/75% flags (8+ calls,
    blended with FPL's %), so the xP model learns too.
  - **Scorecard:** `newsLearnHTML()` (`#nwLearn`) shows calls checked, right-call rate, Brier score, the calibration
    table, the flag rates, the biggest misses and the save status.
- **Transfers to make (Current gameweek, bottom):** `gwXfersHTML(st)` (`#gwXfers`), cached in `GWE.xs`. Four plans for
  the team as edited:
  - **Model's pick:** `gwBuys()` unchanged.
  - **Low risk (`SCEN`):** xP × 70+-minute security plus 6 × league ownership, so it avoids selling template players.
    Buys must be 85%+ to start and 60%+ to play 70+. No hits.
  - **High risk:** (gp5 + 1.5 × gp1) × (1 − 0.55 × league ownership). Buys are owned by 20% or less of the league.
    One −4 is allowed.
  - **Optimistic:** xP if he starts, blended with form × fixtures. One −4 is allowed.

  `scenPlan()` runs the greedy best-XI search (like `gwBuys`) with each strategy's value function. All buys pass
  `buySecure`; momentum holds and hold notes are respected. Guard rails: a free move may cost at most 1.5 model xP
  (gp5), and a −4 must gain 4+ on the model. Each card shows the decision, the moves with `sellCase` and the
  template-sale risk, the model's xP, GW gain, hits, the league ownership of buys, the bank, and the cost against the
  Model's pick. It also gives the main uncertainty, the Money freed next step (`scenNext`, excluding players just
  sold) and Apply (`gwTransfer` for each move). `leagueCtx()` says which strategy to lean to.
- **Model upgrades (owner, GW15: "adopt all"; `13-model-plus.js`):**
  - **Tuned on past gameweeks (`modelTune()`, run with `loadNotes()`, stored in `store "bt1"`, re-run when a new gameweek
    finishes):** replays every start (60+ min) from `/api/gwstats` using only earlier matches and picks the form weight
    (`tuneFormW`, was 0.3), the pull to the position average (`tuneK`, was 6 games) and the points-vs-underlying balance
    (`tuneWP` moves `stratHistW()` towards the best value by `conf` = evidence × 0.7). First run (GW13): form 60%, 16 games,
    35% → 41% applied; error 9.24 → 9.11.
  - **Clean sheets (`csCal`):** the FDR-path chance (team's earlier xGC × `DEF_MULT`) against what happened: expected 23%,
    kept 28%, so ×1.14 on weeks after the next (the next gameweek keeps the bookmaker odds). The full model check stayed at
    GK 101%, DEF 96%, so the old GK/DEF over-projection of `modelPts` alone isn't clean sheets.
  - **Opponent-adjusted stats (`sosA`/`sosD`):** xG and xA per 90 ÷ how much the defences he faced concede, xGC ÷ how much the
    attacks faced score (minutes-weighted, shrunk n/(n+6), capped 0.85–1.18). **Recent team strength (`fxAttMult`/`fxDefMult`):**
    fixtures after the next use ½ FDR + ½ opponent's recent xG for/against (0.88 per week decay, home ×1.1).
    Shown in Season → Learning (`#modelTune`, `modelTuneHTML()`).
  - **League chances (`simMe(chase, {mu, v})`):** `titleSim` is split into `simBase()` (cached means and spreads) and the draw;
    `simMe` simulates only your finish with a fixed seed, so options differ only by the move. Goal: the title once top-6 is
    85%+, else the paid places (`leagueBase()`). Each "Transfers to make" plan shows its league chances and a "Best for the
    league" pill (`leagueForMoves`: mean = net 5-GW xP; spread from exposure change vs league ownership, weekly points SD
    1.5 + 0.6 × xP, an Assumption). The captain item adds a "League view" (`leagueForCaptains`); one week's captain
    rarely moves it by 0.5%, and the text says so.
  - **Chip plan (`chipPlan()`, `renderChipPlan()`, `#chipPlan` in Gameweek → Planner):** for each chip left, its value each
    week to the end of the chip window (max 6): BB bench xP, TC best captain xP, FH best one-week XI your value buys
    (`budgetXI`) minus your best XI, WC best 5-week squad minus yours less 2 a week (Assumption). The best assignment (one
    chip a week; first-half chips are lost unused) is ticked. `gwChips()` follows it ("plan it for GWx") and adds an
    expiry warning in the last 4 weeks.
  - **Free Hit from a full legal squad (Codex, BL-9; live from GW15, owner approved):** `freeHitSquad()` in `chipPlan()` and
    `freeHitXI()`. It searches from your squad and from scratch-built squads (budget at sale prices, 3 per club, playable
    reserves), adds a pass that spends leftover money (kept only if it scores at least as well), and values the squad with
    captain, vice and simulated automatic subs (128 draws, the same for every candidate). It compares that with the
    ordinary plan (this week's transfer and hit included). `FREE_HIT_SQUAD_LIVE` (rollback: false); `?free-hit-squad=0` shows
    the old XI-only value on one device, and that device doesn't save advice. GW15: save it (+2.2), plan GW18.
  - **Sequence search (`seqSearch(cur, bank, ft, sellFor, k0, nW)`):** the plan follows the Planner's projection window (`store "horizon"`: 3, 5 or 8 weeks, owner GW15; it was always 3). Weeks 2–N come from searching roll / one of the 3 best moves /
    two moves each week (25 sequences for 3 weeks; longer plans keep the best 25 or 12 states a week), scored by best XI over the next max(4, N) gameweeks − hits + 1.2 × `xferRollF()` per extra
    free transfer left. It shows the gain over the old greedy plan and the next-best sequences.
  - **Transfer comparison (Codex R-1, BL-8; live from GW15 under the standing approval):** `gwBuys()` calls
    `seqSearch(..., compare = true)`, which scores three paths on the best XI picked for each of the next 5 gameweeks: move now
    (with next week's follow-up), wait one week, and roll both weeks, net of hits and the value of the free transfers left. It
    respects momentum holds, hold notes and `buySecure`; a hit needs `stratHit()`. "Moving now leads…" / "Keep the transfer this
    week" card. Evidence: registered 2025/26 GW5–19 validation +1.41 pts/GW (90% CI +0.16 to +2.93), reproduced by Claude.
    `TRANSFER_SEARCH_LIVE` (rollback: false); `?transfer-search=0` shows the old greedy pick on one device, which doesn't save advice.
  - **Price timing:** each plan card has a Price timing line (`priceTxt`), and Gameweek → Transfers adds `#xferPrice`
    (`xferPriceHTML()`): your players about to fall or rise, and strong buys about to rise, from FPL's price projections.
- **Experimental, not live: Exp-A overlap-aware league simulation (GW14; `12b-league-ov.js`).** Behind a flag (`?exp=ov` or
  store `simModel` = `ov`); off, the site is exactly FC27 Baseline v1 (frozen in `baseline/fc27-baseline-v1/`). Manager scores share
  player outcomes (Var(gap) = k·Σ(w_i − w_j)²·v_p + c; squad drift d, persistence ρ; fitted by `ovFit()` on finished gameweeks).
  Hooks (one line each, flag only): `titleSim`, `simMe`, `leagueForMoves`, `leagueForCaptains`; shadow panel `#ovShadow` in
  Season → Learning. Backtest (`backtest/replay-ov.cjs`, point-in-time, origins GW5–13): verdict REFINE, see
  `docs/exp-a-league-overlap.md`. Don't deploy it or make it the default without the owner's approval.
- **Experimental, not live: Exp-S stability rule for `modelTune` (GW15; `13-model-plus.js`, `stabRule()`).** Behind a flag
  (`?exp=stab` or store `tuneRule` = `stab`); off, the site runs as before. The settings move to a new best fit only if it
  still beats the current ones without the newest gameweek and its gain is over 2 gameweek-clustered SEs (walk-forward
  from the defaults 0.3/6/0.45). Backtest GW5–13: 0 setting changes after GW7 (baseline 5), xP MAE +0.015 (below the
  practical threshold). Don't make it live without the owner's approval (`docs/phase1-data-architecture.md` §7).
- **Model performance data (Phase 1, GW15; `docs/phase1-data-architecture.md`):** frozen model builds in `models/{id}/`,
  registry `perf/versions.json`; `backtest/snapshot.cjs` (live / backtest / rerun / add) records each capture's inputs
  once into `perf/inputs/` and every model's outputs into `perf/snapshots/` (write-once, sha256 in the append-only
  `perf/manifest.jsonl`); `evaluate.py` (benchmark `bench-naive-v1`, model-free pool, paired gameweek-cluster bootstrap,
  90% CIs, proposed practical thresholds) writes `perf/results/metrics.json` and refreshes `perf/backlog.json`'s evidence and
  recommendation (never implements anything); `validate.py` checks integrity; `transfer_audit.py` checks the GW5–14 replay
  state; `backtest/weekly.sh` is the scheduled run (twice a day; commits `perf/` only). Never edit or delete a file listed
  in the manifest. A new model version gets a new `models/` folder and registry entry, then `snapshot.cjs add` on the saved bundles.
- **Model tab (`14-model-dash.js`, view `model`):** a seventh top tab with six sub-tabs (owner, GW15): Overview, How it works
  (`mdHow()`, owner GW15: the live engine in plain words, inputs → xP → minutes → decisions → learning; its numbers and Live/Off
  labels are read from the running code (`MIN_LIVE`, `TRANSFER_SEARCH_ENABLED`, `FREE_HIT_SQUAD_ENABLED`, `capHaulW()`, `stratDiff()`,
  `tuneWP`, `tuneFormW`, `tuneK`, `csCal`, `stratNailed`, `minMins`) and it needs no perf data; update its text when the model changes),
  Predictions
  (with the expected-minutes breakdown, `mdMinutes()`), Decisions, and Backlog & versions (`mdLearning()` + `mdVersions()`). The
  old Diagnostics, Versions and Learning addresses redirect (`NAV_ALIAS`). On phones it shares the Season icon (`bn: "season"` in
  `NAV`) so the bottom bar keeps six items, and a Season | Model switch (`.sn-pair`) starts the sub-tab strip. It reads only
  `perf/results/dash.json` (built by `backtest/dashboard.py` at the end of every `weekly.sh` run) through the Worker's `/api/perf`
  (5-minute cache), falling back to the raw GitHub file; it never changes the model. Labels: Backtest / Live shadow / Simulated.
  Overview's accuracy tiles show the live model (`role: "live"` in `perf/versions.json`, Exp-M v0.1 from GW15): xP average miss and
  start-chance Brier (minutes MAE rewards guessing 0 or 90, so it isn't the headline). Charts are inline SVG (`drawChart`),
  colours `--m-base`/`--m-exp`/`--m-bench`, benchmark dashed. Locally `check_site.cjs` serves `/api/perf` from the working copy.
- **Model → Testing (owner, GW15: "see at a high level what is being tested, timeframes, results and decisions"):**
  `mdTesting()` draws `perf/testing.json` (through `dashboard.py` → `dash.json` → `/api/perf`): tiles, a "Coming up"
  timetable (open steps and FPL deadlines; past-due steps show as Late), then cards by stage (being tested, live, on hold,
  not used) with steps, results (labelled), decisions and the next step. **Keep it current:** whenever a test moves (a step
  done, a result, a decision, a new date or a new test), edit `perf/testing.json` in plain words (update `updated`), run
  `python3 backtest/dashboard.py` and commit and push; the site shows it within 5 minutes, no deploy needed.
- **xP part by part (R-7, GW15; `docs/xp-components.md`):** `backtest/xp_components.cjs` re-runs the frozen live build on the
  clean bundles, patched in memory, to record every term of next-GW xP (`modelPts` parts, `proj`, blend, extras, multipliers);
  `backtest/xp_components.py` scores it against actual parts (`perf/results/xp_components.json`). Found: `proj` runs high
  (+0.34 alone in 2026/27), keeper saves +0.3 (saves/3 vs floor), cards never subtracted (~+0.12), forward assists −0.15,
  defender goals high; the bps term offsets `proj` (double-count hypothesis open). Fixes go to Codex under the gates; any fix
  that moves a position's level must reset or relearn `calFactor`.
- **Why `proj` runs high (R-12, `docs/proj-diagnostic.md`):** `backtest/proj_diag.cjs` captures `proj`'s inputs from the
  frozen build; `backtest/proj_diag.py` recomputes it with one cause removed at a time (on `proj` alone and on total xP).
  The excess is in fringe players: the pull to *regular starters'* points per game lifts them (under 40% of minutes +0.78 /
  +0.47). Lead fix for Codex's A3: pull towards position points per minute × own minutes per appearance (`target_ppm`): xP
  MAE −0.053 / −0.015, RMSE better, but 2024/25 bias −0.022. A combined candidate must test the bps term with it.
- **Price term out of xP (R-13, live 2026-12-08):** `scoreCore` no longer adds ±0.2 for a projected price move
  (`PRICE_FIX_LIVE`; one device `?price-xp=1` shows the old term and never saves advice). Price timing stays in transfer
  advice. Next (R-13 b, `r13-ctx-calibration`): `ctxFactor` on residuals after `calFactor`, one fixture signal, centred,
  ±8% cap, registered before scoring GW15–16.
- **Suspensions in minutes (R-14): ROLLED BACK 2026-12-27 (owner's decision).** `banAll()`/`banSet()` in `03-overview-news.js` find
  ban gameweeks (red = next 3 club matches, 5th yellow by GW19 = 1, 10th by GW32 = 2) and, when on, `histOf` and Exp-M's `mxRows` leave
  them out. It went live on 9 Dec for Thiago (68% → 96% to start) before testing; Codex's A5 backtest (R-15, reproduced by Claude) failed
  in all three seasons: players back from a ban went from about −0.5 under-projected to +0.7 over, MAE worse with CIs above 0, bias past
  the allowance. `BAN_FIX_LIVE = false`; one device `?ban-fix=1` shows it (never saves advice). `FC27.bans()` still lists bans. A new
  version (e.g. a second-yellow red as 1 match) needs its own registration and test.
- **Historical data integrity (GW15, `docs/historical-integrity.md`):** the original backtests took price, ownership, penalty
  order and FDR from FPL's current data (static fields, which the gameweek-dated leakage check can't see). `snapshot.cjs derive`
  builds variants from them (`backtest/integrity_runs.sh`): `backtest-clean` (genuine price and ownership at G from
  `element-summary`, no penalty order, FDR from earlier xG) is the **only backtest used as evidence**; `backtest` is "limited";
  `backtest-pit/-nopens/-fdrd/-fdrflat` are sensitivity tests. `evaluate.py` tags each source's `validity`; `validate.py`
  checks derived bundles against their source's hash. Today's FDR flattered the baseline's ranking/top-20 edge by ~0.3 pts.
- **Thresholds (`docs/thresholds.md`):** provisional, never tuned on results. `threshold_study.py` (noise added to the
  baseline's projections) prices 0.05 xP MAE at ~0.2 line-up points a week on average, ~1.7 near today's error.
- **Exp-M v0.1 minutes model: LIVE from GW15 (owner approved a conditional promotion; `docs/expm-promotion.md`).** `13-model-plus.js`
  `minExpEnsure`/`minExpRaw`, applied at the end of `minutesProfile` (`MIN_LIVE = true`). Separate P(start) (walk-forward
  logistic recalibration), P(sub), P(60+), P(80+), P(no appearance), minutes if starting / off the bench. Falls back to the
  previous model if under 5 finished gameweeks or the fetch fails. Rollback: `MIN_LIVE = false` + deploy; one device: `?min=base`
  (it never records advice). Baseline v1 (`models/baseline-v1/`) runs in shadow in `weekly.sh`; `perf/versions.json` roles
  live/shadow. Recorded advice carries `minv`. Rollback criteria (start Brier, xP MAE vs margins from 3 live GWs) in the doc.
  Evidence: clean backtest xP MAE −0.060, start Brier −0.024; 2024/25 −0.039 and −0.015; transfers +7.3 pts/GW (decision replay).
  Its "minutes if starting" MAE loss is a scoring-rule effect (MAE rewards the median, 90; it predicts the mean that xP needs,
  with better RMSE and bias), so Exp-M v0.2 was closed; `evaluate.py` adds `xmS_rmse`/`xmS_bias`.
- **Codex experiments (GW15, reviewed by Claude; entries with a `review` block in `perf/registry/experiments.json`):** merged into the site only when
  live (Free Hit, transfer comparison); the rest stays on the `codex/*` branches. `rolling-transfer-policy` (BL-8: live after the registered
  2025/26 validation), `free-hit-squad-rebuild` (BL-9: live), `minutes-scale` (rejected: its MAE gain is a downward level
  shift; 2024/25 bias −0.125, RMSE worse), `league-rest-rotation` (closed, negative), `exp-o-v0.1` (odds
  help team forecasts but worsen player xP; lead BL-11 on the odds-to-points mapping). Lesson (BL-10): judge any xP change on bias
  and RMSE as well as MAE, because skewed points let a lower forecast win on MAE.
- **Act on the dates (owner, 2026-12-23):** every open step on the Testing board (`perf/testing.json`) is done on its due date,
  not later. A daily scheduled check (08:41 UK) reads the board: Claude does its own steps that are due, chases Codex in
  `docs/review-log.md` for theirs, and re-dates with a reason only when a step truly can't be done (a missed step shows as
  Late). R-13 (b) was registered 13 days late, which cost its GW15–16 scoring window; that's why this rule exists.
- **Hand-over log (`docs/review-log.md`, owner GW15):** Codex and Claude record work and reviews there. Items are R-n, each
  entry is added at the bottom, and neither agent edits the other's text. Codex writes on its `codex/*` branch, and Claude
  merges its entries when reviewing. When the owner says Codex has updated, read the log on every `codex/*` branch, re-run
  what's claimed and reply under the item.
- **Roles (owner, 2026-12-08):** Claude is the lead developer and presses the button: once Claude and Codex both agree (on
  test results, or on the fundamentals where no test applies), Claude merges, deploys, checks the live site and tells the
  owner what changed for FC27. Codex (ChatGPT) is the second developer: it builds, tests and reviews, and never deploys. Still
  the owner's: his strategy and risk settings, writes to shared records or his FPL account, and these rules.
- **Decisions where both agents agree (owner, 2026-12-08):** a model or advice change is decided only when Claude and Codex
  (ChatGPT) have both accepted it in `docs/review-log.md`, Claude's own proposals included. If Codex disagrees, Claude has the final
  decision (owner, R-11): record Codex's objection in its own words, the evidence on both sides and the reason in a
  "Decision (Claude)" reply. Projection changes still pass every R-6 gate, and tell the owner whenever you overrule Codex.
- **Standing approval for projection improvements (owner, 2026-12-07; `docs/auto-promotion.md`):** a Codex change that improves
  projections goes live without waiting for the owner, once Claude reproduces it and it passes every gate:
  - better in both clean seasons: xP MAE better with the 90% CI excluding 0, RMSE not worse, |bias| not more than 0.02
    larger, and any target metric better;
  - captain and XI points not worse by more than 0.1 a gameweek;
  - `deploy.sh` passes, the model sum is within 85–115% and boot is under 8 s;
  - there's a `*_LIVE` rollback.

  Claude deploys, records it and tells the owner what changed for FC27. Decision tools with a test registered before any
  result (R-1) follow the same path. Strategy and risk settings, league chances and shared-record writes still need the
  owner.
- **Delivery (owner, GW15):** pragmatic promotion (credible gain in the intended metric, no material regression, checks,
  FC27 recommendation diff, rollback, owner approval); conditional promotion when promising. Roadmap `docs/roadmap-gw15.md`.
- **Phase 3 Decisions (Model → Decisions; `backtest/decisions.py` → `perf/results/decisions.json`, `docs/phase3-decisions.md`):**
  isolated comparisons on the same real squad each gameweek (captain, XI with auto-subs, transfers judged on the line-up to 5
  GWs net of hits, regret, risk, armband vs league) and a separately labelled Simulated full-season run with one shared
  policy. Clean backtest and live shadow only. The Model tab's source filter defaults to the clean backtest ("Limited data"
  shows the original with a warning); Diagnostics shows the minutes breakdown. Decisions opens with "What this section shows" (`mdDecSummary()`: what is compared, the sources, the clean-backtest headline and a link to How it works).
- **Historical validation framework (GW15, agreed with the independent reviewer; `docs/validation-framework.md`):**
  `backtest/hist_audit.py` checks the public 2024/25 and 2025/26 archives (vaastav/Fantasy-Premier-League; FPL points
  rebuild exactly under each season's rules) and football-data.co.uk odds (pre-closing only, and only where collected
  before the deadline date). Splits: 2024/25 training; 2025/26 GW1–4 warm-up, GW5–19 validation (approved GW15), GW20–38 a
  **sealed test** opened once per frozen candidate. Experiments are registered before testing in
  `perf/registry/experiments.json`. Every look at validation or test data goes in the append-only
  `perf/registry/data_use.jsonl`. Promotion is in three stages (forecasting, decisions, live shadow non-inferiority with
  the registered margins) and never automatic.
  - **Import (GW15):** `backtest/hist_import.py` builds an FPL-shaped cache per season (deterministic, git-ignored).
    `backtest/hist_runs.sh S from to` replays it with `snapshot.cjs backtest --season S`, giving kind `hist-YYYY` (raw,
    a derive source only) and then `hist-YYYY-clean`. The sealed test is refused without `--unseal`.
  - **Scoring:** `evaluate.py --season S --period P` scores past seasons only against their own results, writing
    `perf/results/hist/` and logging the look. The current-season tools ignore `hist-*`.
  - **Done so far:** 2024/25 GW5–38 replayed (development). Exp-M v0.1 improves xP by −0.039 there, below the
    threshold, and start Brier by −0.015.
  - **Squad realism:** `squad_realism.py` (ownership^1.6, spend at least £99.0m).
- **Solio and FFH comparison (owner, GW15):** the owner pastes Solio Analytics' and Fantasy Football Hub's xP before each
  deadline. Record them in `perf/external/xp_compare.json` (with FC27's `gp1` at the time), and once the gameweek is final score
  FC27, Solio, FFH and a 50/50 blend against real points (Testing board item `ext-compare`). Comparison only: the owner chose to
  leave the live model as it is.
- **Data you can't get for free:** penalty-box touches, shots, chances created, duels and manager
  comments aren't in FPL's free data, so say so instead of guessing. FPL's xG includes penalties;
  non-penalty xG is estimated by taking about 0.76 xG off per penalty for the first-choice taker.

## Working rules
- Edit `site/src/`, then run `scripts/deploy.sh` (or `--full` for every device in light and dark). It builds, runs
  `scripts/check_site.cjs` (every sub-tab from `FC27.routes()`: no script or console errors, no sideways scrolling, no
  empty page, and the model check within 75–125%, warning outside 85–115%) and only deploys if that passes. Then look
  at anything new on desktop, iPad and iPhone in light and dark mode.
- Commit and push to the development branch, then republish the claude.ai snapshot artifact
  (https://claude.ai/artifact/VtRnD4EKUNtXr9d6Xc35si) with `files: {"data.json": "site/data.json"}`.
- Everything refreshes on every reload except the bookmaker odds, which refresh daily at about 11am UK time and 3 days and 1 day
  before each deadline.
