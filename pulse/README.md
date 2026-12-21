# Pulse

A personalised daily news briefing at https://pulse-news.fc27-fpl.workers.dev

- `index.html`: the whole page (topics, briefing, saved stories, light/dark). Settings live in the browser's localStorage.
- `src/index.js`: the Cloudflare Worker. It serves the page, `/api/news?t=uk` (one topic) or `?c=ARS` (one club), and
  `/api/sources`. Feeds are read server-side (cached 3–5 minutes); paywalled hosts and items tagged premium/members are
  dropped; 4 days are kept. One topic per request, because a Worker may make only 50 outside requests per call.
- 70+ free sources across 26 topics (new: AI, Space & Astronomy, Fitness & Wellbeing, Music; broad feeds such as BBC Technology are keyword-filtered for them). Gaming: Eurogamer, PlayStation Blog, VGC, The Guardian, and IGN and GamesRadar+ filtered to games (they also cover film and TV). Education covers schools, colleges and universities: BBC, Guardian, Wonkhe (higher education), the Department for Education on GOV.UK, The Conversation and Sky News (keyword-filtered). The FPL topic keeps Premier League stories about injuries, team news, bans and pressers; Transfers, Celebrity and Money filter broader feeds by keyword. A story in two topics shows under the more specific one.
- Settings → Your name personalises the home greeting ("Good morning, Bobby"; morning, afternoon or evening by the clock).
- No topics are selected on a first visit. Settings → Sources lists every outlet (all on by default); switching one off
  filters it out in the browser.
- Top stories: stories are clustered by headline overlap across outlets; more outlets + appearing in the home feeds = bigger.

Deploy from this folder:

    CLOUDFLARE_API_TOKEN=proxy-injected CLOUDFLARE_ACCOUNT_ID=32d4d4bcdb3511c48210e711f67006e0 npx -y wrangler@4.20.0 deploy

Add a source: append `[name, url]` to the topic in `FEEDS` (`src/index.js`), and it appears in Settings → Sources automatically.

## Summaries

Tapping a story opens its key points in place (the lead story opens by itself). `/api/summary?u=…` reads the article
page with an honest user agent, keeps its paragraphs, and asks Workers AI (Llama 3.3 70B, free daily allowance) for a
one-to-two-sentence summary and 3–5 key details, using only facts in the article. Summaries are cached for a week.

- Only hosts in `OK_HOSTS` are fetched, so the endpoint can't be used as an open proxy.
- If the article can't be read (the site refuses, or there's under 600 characters of text), no AI is used: the
  source's own description is shown with the link. The model invented details when given only a one-line description.
- About 29 of 36 sources allow it; Sky News, 9to5Mac, Autocar, France 24, InsideEVs, This is Money and electrive don't.

## Speed
- Every reload gets the latest stories: the Worker serves its copy only if it is under a minute old; otherwise it reads the feeds again (each cached at most 60 s by Cloudflare) and falls back to its copy if that takes over 3 seconds. Responses are `no-store`, so the browser never reuses one. A feed that takes over 4 seconds is skipped for that refresh. Today shows "Updated HH:MM".
- The page keeps the last download on the device (`pulse:cache`, 2 days) and shows it immediately, with "Updating…" until fresh stories arrive. With no copy, each topic is drawn as it arrives.
- Web fonts load without blocking the first paint.

## Story selection
- Club topics read BBC Sport's club feed plus eight general football feeds, keeping headlines that name the club (`CLUB_RE`).
- The same story from different outlets is grouped: near-identical headlines, or an IDF-weighted match of 0.3+ on headline and
  standfirst words. An outlet's own template headlines aren't grouped with each other.
- Briefing sections rank by outlets covering the story, front-page placement and age; injury and team news gets a boost for
  clubs, the Premier League and FPL. One story per group per section. Opened stories show "More coverage" from other outlets.
- Betting promotions and free-stream adverts are dropped (`PROMO`).

## Today (B header + D timeline)
- Greeting and "Updated HH:MM", then a row of rings: All, Top, then each topic and club you follow (grey once its latest
  stories are read). A ring filters the timeline.
- The timeline: one row per story (outlets covering the same story are one row), newest first, grouped Last hour /
  Earlier today / Yesterday / Earlier this week. Time, a dot in the topic colour on a thin line, the headline (larger serif
  when 4+ outlets cover it), source · topic, "n sources" and Save. Tap a row for the AI summary and other coverage.
- All = your topics, plus front-page stories that 2+ outlets cover. Top = front-page stories or ones 3+ outlets cover.
- Stories opened before this visit are hidden, with "n stories you've opened before are hidden · Show". 40 rows, then
  Show more.

## Briefing
The first page (and the first bottom-bar tab), for readers who don't want every minute of news. The day is split into editions (morning
05–12, afternoon 12–17, evening 17–05), newest first, the last four shown. Each edition lists its 5 biggest
stories: grouped stories carried by 2+ independent outlets (required), ranked by independent outlets × 2 + front page
(+2, or +1 for soft news), with soft-news topics (celebrity, TV & film, culture, music, gaming, fitness) × 0.55. Independent
outlets (`c.ind`, from v1.8) count one agency's copies (PA, Reuters, AP, AFP, Bloomberg from the feed's byline, `wire`) and
near-identical headlines (85%+ word overlap) or standfirsts as one. Billboard and Rolling Stone UK are `chk:music` feeds: a
headline with no music, celebrity or performer words that matches AI, Tech or Business moves there (e.g. "TikTok fined by EU": Tech).
placed in the edition in which they broke. Settings → "Open Pulse on" can switch the start page to Latest (the timeline, formerly Today; `#today` still works). Latest shows only stories from midnight today; "Show earlier stories" adds the rest of the last 4 days.
Under each edition, "For you" adds up to 5 stories from your topics that missed the top 5 (each topic's best first, then second stories): 2+
outlets, or team news for a club (or Premier League/FPL) you follow. Broad topics (UK, World, Politics,
Business) and topics already in that edition's top 5 are skipped; a story appears once across the page.
Football topics drop other sports by link path (Sky Sports' football feed carried golf).

## Offline
`/sw.js` (served by the Worker, cache named by build) keeps the page, icons, manifest and fonts; pages load
network-first (5 s) and fall back to the cached copy. Stories come from the device copy (`pulse:cache`), used at
any age when the news service can't be reached, with "Offline · saved HH:MM" in the header. Summaries go to the
`pulse-sum` cache; after each online load `prefetchSums()` fetches the top 8 grouped stories' and the last 6 saved
stories' summaries so they read offline. Going back online reloads the news.

## Your own topics
Topics → "Your own topics" (up to 8): type any word (Apple, Harrow, India) and Pulse follows it like a topic, with its
own ring, colour and place in Briefing's "For you". The Worker answers `q=WORD` (and `q=WORD&p=2`) by filtering every
unfiltered feed of the main topics, plus BBC England/London, the Evening Standard, MyLondon and Harrow Times, to
stories mentioning the word, and adds a Bing News search (its click-tracker links replaced by the real article).
Two requests per word keep each under Cloudflare's 50-subrequest limit. Very local places get fewer stories.

## Versions
Settings → About Pulse shows the version and date, and a Version history list. It started at v1.0 on 17 December
2026. **Every deployed update adds an entry at the top of `VERSIONS` in `index.html`: 0.1 up from the last
(v1.1, v1.2 … v1.9, v2.0), today's date, and one plain line per change.**

## iPhone and iPad
Pull down at the top of Briefing or Latest to refresh (`#ptr`); tapping the current tab scrolls to the top; no tap
highlight or double-tap delay; safe-area padding for landscape notches. From 768px type is larger; from 980px
(iPad landscape) the header and Briefing widen to 1100px with For you as a sticky side column, Latest to 860px.

## Story selection (v1.9)
- **Second-pass grouping** (`mergeSame()` in `prepare()`): two groups from the last 36 hours merge when they share rare names
  (capitalised words; a headline's first word counts only if the other side has it mid-headline), their tf-idf cosine is 0.30+
  (or 0.27+ with name rarity 16+), they broke within 24 hours, and neither group's outlets are all in the other. Template
  headlines (team news, live blogs, "what channel") never merge. On a day's 1,354 groups: 8 merges, all checked correct.
  Precision over recall: a wrong merge hides a story, a missed one only shows it twice.
- **Topic recheck** (`chk:` feeds): Billboard, Rolling Stone UK, NME, Space.com, Men's Health, Women's Health, Runner's World
  and BBC Education. A headline without its topic's words (or celebrity or performer words) moves to AI, TV & Film, Tech,
  Business or Deals when it matches one.
- **Briefing check** (Settings, `briefCheck()`): of the top 5 items in the BBC News and Sky News front-page feeds (feed order
  stands in for front-page order, an assumption), how many a Briefing top 5 covers, directly or via a story naming the same
  people or places, and why the rest don't (one outlet so far, ranked lower, broke before the editions shown, in For you).
  `?debug` exposes `window.PULSE` (read-only) for checks.


## Quiet topics (v2.0)
In Latest, a followed topic with no story in the last 24 hours folds into one "+N Quiet" ring at the end of the bar
(`qset`, `S.quietIds`, kept in `store "quiet"` so a reload doesn't flicker). It's decided only once loading has finished;
the selected ring never folds away. Tapping Quiet shows the quiet topics after it, faded (`.dim`, no caught-up outline);
a quiet topic's page says "Nothing on X today" with Show earlier stories. Closing Quiet while one is selected returns to All.
The caught-up outline (`.seen`: all of a topic's latest 12 stories opened) stays for active topics.

## Briefing stays put (v2.8)
- **Pins:** each story shown in a Briefing edition is pinned on the device (`pulse:pin`: every outlet link → [edition start, time shown], kept 2 days). It stays in that edition even if an earlier outlet joins later or its outlets drop below 2. The top 5 still re-rank; a pinned story pushed out of them is listed after them.
- **Same wording, different story:** in the first grouping pass, two headlines that both name people or places but share none (letters only, first 5 characters, so Iran/Iranian match) need 0.7 headline overlap instead of 0.5. Fixed "death toll rises to…" in India being grouped with US measles. On a day's 1,330 stories it split 8 wrong groups and lost no right ones.

## Briefing quality (v2.9)
- **Opinion** (`isOp`: `/commentisfree/`, `/opinion/`, `/voices/`, `/comment/` links or "Opinion:" headlines) doesn't count as an independent outlet and doesn't lead a story.
- **Live blogs** (`isLive`) don't lead when the group has a news report; otherwise the row is marked "Live".
- **Evergreen guides** (`EVERGREEN`: release dates, how/where to watch, best-of lists, gift guides…) stay in Latest, out of Briefing and For you.
- **Early mornings:** before 9am, the story at the top of the BBC News or Sky News front page joins the open edition with one outlet, marked "Leading on …".
- Pins are only written once every feed has loaded (a half-loaded set could pin a story to the wrong edition).

## Address
- **https://pulsenewstoday.uk** (and www.), a Workers custom domain set in `wrangler.toml` `routes`. The old https://pulse-news.fc27-fpl.workers.dev still works.
- **Link preview:** Open Graph and Twitter tags in `index.html` point to `/og.jpg` (1200×630, `icons/og.jpg`, served by the Worker), so pasting the address in WhatsApp, iMessage, Facebook or X shows a tappable preview card.
- **Exactly 5 (v3.1):** each edition shows its top 5 and nothing else. Pins keep a seen story in its edition and in the running even with one outlet left, but one that bigger news pushes to 6th drops out (it stays in Latest). v3.0's "N more from earlier" fold was removed at the owner's request (clutter).

## Story memory (v3.2)
- Feeds list only their latest 20–50 stories, so a morning story used to fall off by the afternoon: gone from Latest, and its outlet count dropped.
- The Worker now keeps the last 24 hours per request kind (`t=uk`, `c=ARS`, `q=harrow:1`) in a SQLite-backed Durable Object (`Memory`, binding `MEM`, free plan). Each refresh writes only new or edited stories, and returns the live feed plus remembered stories that have dropped off it (`mem: 1`; never marked as front page). Stories first seen over 2 days ago are deleted.
- Speed: no measurable difference (fresh refresh 0.19–0.31 s vs 0.26–0.34 s before). Response field `mem` = stories restored.
- Rollback: `MEMORY_LIVE = false` in `src/index.js`, then deploy.
- Testing: `wrangler deploy -c wrangler.test.toml` makes a separate `pulse-news-test` copy with `MEM_TEST`, where `&drop=N` removes a feed's first N stories to check they come back. Delete it afterwards (`wrangler delete -c wrangler.test.toml`).

## Quick answers (v3.5)
Opening Pulse used to wait for any topic whose saved copy was over a minute old: the server refreshed it from the live
sources (up to 3 seconds, longer with no copy), and refreshing every topic at once queued them for the same processor,
so a cold open took 3–4 seconds to fill. Now (`QUICK_LIVE` in `src/index.js`):
- a copy under a minute old is served as before;
- a copy under 30 minutes old (the edge's, else the last answer kept in story memory, `snap` table) is served at once
  with an `x-pulse-stale` header while the refresh runs in the background; older, it waits up to 0.9 s for the refresh;
- one refresh per feed at a time (`INFLIGHT`);
- the page asks again 3.5 s later for any topic that came back stale and swaps in the fresh copy quietly.
Measured on the live site after a quiet spell (8 topics, 3 clubs): every topic on screen in 1.0–1.2 s, was 3.3–4.3 s.
Rollback: `QUICK_LIVE = false` and deploy.

## Feed quality (v3.7)
- **Deal round-ups** (`isRoundup()` in `src/index.js`): shop price-drop lists ("at $1,999 low", "Deals: …", "$30 off at
  Best Buy", "drops to $1,599 shipped", "% off" with a shop or sale word) are removed from every topic except Deals, and
  US-only ones (dollar prices, US shops) from Deals too. Markets, prices and rebate news ("Bitcoin hits new $60,000 low",
  "Petrol prices drop to £1.30", "up to $7,500 off a new EV") are left alone. Applied to remembered stories too.
  On the day's ~2,000 stories it matched 8, all genuine deals.
- **Undated stories** (ESPN's feed has no dates): story memory gives them the time it first saw them, marked `est`
  and shown with "~" ("~12m ago"). Only once memory has run 2 hours for that feed (anything there at the start could
  be any age), and undated stories still in the feed are never tidied away, so they can't come back looking new.
- Checked: timestamps are each outlet's publication time; identical times are scheduled posts (e.g. 19:00:00).

## News engine fixes (v3.8)
- **One event, one story:** the second grouping pass (`mergeSame`) also merges on one shared rare name when the wording
  is close (cosine 0.35+) and the stories broke within 6 hours ("Glasgow Carnival" / "Irn-Bru Carnival"). An outlet's
  several updates now merge into a group that already has them when the wording is close (0.45+), but never when it's
  all one outlet (series like "Top 10 Picks of the Day"). Calendar words (weekdays, months, Eve, Boxing) and "top",
  "picks", "best" aren't names. On one day's 2,200 groups: carnival, Lampedusa shipwreck, Lutnick hearing, Meta/Ofcom
  and 15 more merged; no wrong merges found.
- **Match previews** (`PREVIEW`, `isPrev()`): TV guides, team news, predicted line-ups never lead a story or count as
  an outlet, like evergreen guides; TV listings and lottery results joined `EVERGREEN`.
- **Sources:** VentureBeat via its Feedburner copy (its site rate-limits the Worker), Phys.org space for Sky at Night
  (406 to every automated request), Auto Express for Carscoops (empty feed), Daily Mail removed (unreachable from
  Cloudflare). Added Ubitennis (Tennis), The Conversation (Education; Health for Fitness, filtered) and Outside (Fitness,
  filtered). The test copy has `/api/probe?u=FEED` to try a feed address from Cloudflare.
- **Weekly source check:** `python3 pulse/scripts/check_sources.py` lists failed sources (only if they fail twice, a
  minute apart), sources with no stories and topics with nothing new in 24 hours; exit code 1 if anything's wrong.
- A topic whose request failed is asked again with the slow ones (a new topic no longer comes up empty).

## Engine checks (v3.9)
- `node tests/run.cjs`: regression tests. `tests/cases.json` holds every inconsistency found and fixed (stories that must
  or must not be grouped, guides and previews, deal round-ups, the topic of trade-feed stories), built from real headlines;
  `tests/fixtures/DAY.json.gz` keeps that day's stories, because grouping depends on the whole day's mix. Server rules are
  tested by running `src/index.js` itself with its imports stubbed.
- `node scripts/audit_engine.cjs [--save]`: captures the live feeds, replays them through `index.html` and lists likely
  splits, wrong merges, non-news leading Briefing and repeats across editions. Findings are candidates for a person to judge;
  each real one is fixed and becomes a case. `--save` keeps the day as a fixture.
- `scripts/deploy.sh [--test]`: runs the tests, then deploys (the test copy with `--test`). It stops if a test fails.
- Rejected (v3.9): measuring the time between two groups from their closest stories instead of their oldest. It joined a
  week of TV listings to an FPL story and a Britney Spears piece to Justin Timberlake's; the tests now guard against it.

## Same-outlet updates (v4.1, evening audit 1)
- An outlet's new version of its own story merges into one group: very close wording (cosine 0.5+), or close wording
  (0.4+) with 3+ shared rare names, within 24 hours, and no conflicting names (each headline naming someone the other
  doesn't: one outlet's Strictly profiles, different game deals and puzzles stay apart). One side must be a single
  outlet's piece and that outlet must be in the other group.
- These merges run as a separate last step after the normal ones. Run together, an update once carried a pair's evidence
  to a bigger group and chained Everton's Fleetwood win into the semi-final draw (caught by the tests).
- Rejected: keeping match coverage ("X vs Y", previews) apart from news in the first pass. It would have fixed Hull City's
  investigation being grouped with Man City v Hull previews, but "vs" is also in match reports and news, and it broke up
  the Liverpool-Spurs result (7 outlets to 1). Hull remains a known limitation.
- `scripts/audit_engine.cjs --raw F` keeps the raw capture for before/after replays (`--file F`).

## UK topic (v4.2)
- The Sun's all-news feed (`/news/feed/`) in UK mixed in world stories (Israel riots, Benidorm, France riots). UK now uses
  its UK-only feed (`/news/uknews/feed/`). `tests/cases.json` "feeds" guards it.
- Story memory: `FORGET` drops a source's stories remembered before a feed change, so old ones don't linger for a day.

## Duplicates and "live" headlines (v4.3, evening audit 2)
- **One article, two addresses.** The Independent renames a page's address as it updates it, so one article came in
  twice and could land in two groups. `prepare()` now treats one outlet's same headline, or the same article number at
  the end of the address (`…-b3105925.html`, Mirror `…-37997541`), as one story and keeps the newest version. Sky's
  `/live/559594` and `/report/559594` share a match number but are different pieces, so a bare number segment doesn't count.
  Side effect (good): with the copies gone, more coverage groups correctly (Maresca, Haaland–Hull, Fernandes, Gakpo).
- **"live" in a headline.** The second pass skipped any group whose first headline contained "live", so Keane and Wright's
  row "live on TV" sat in 3 groups. It now skips only live blogs ("LIVE:", "LIVE!", "live updates/blog/stream/score…").
- **Tried and dropped:** keeping guides ("What cricket is live on Sky Sports and when?") out of news groups. Both versions
  moved real Test coverage into a radio guide or split injury news, so the cricket guide stays in the Keane group for now.
- **Left:** Fernandes in the Independent (names too common that day), the US Christmas storm (BBC vs Al Jazeera share no
  names), France 24's two Senate-nominee versions (close, but under the same-outlet thresholds).
- Tests: a `once` case type (only one copy of a headline may be listed) in `tests/run.cjs`.

## Guardian columns (v4.4, evening audit 3)
- The Guardian signs columns and analysis in the headline ("… who beat the drop | Michael Butler"), outside its
  /commentisfree/ addresses, so `isOp()` missed them and one headed the Briefing's Man Utd story. A Guardian headline
  ending "| First Last" (2–3 capitalised words) now counts as opinion: it isn't chosen as a story's headline and isn't
  counted as an independent outlet. Replays over 5 snapshots: no other Briefing change.
- Tests: a `notLead` case type in `tests/run.cjs`.
- **Left:** the Independent's iPhone 16 settlement explainer vs its news piece (one is a how-to), Auto Express's classic Mini
  gallery vs article, and game-code, darts and opening-hours guides flagged as splits (expected).
