# Pulse

A personalised daily news briefing at https://pulse-news.fc27-fpl.workers.dev

- `index.html`: the whole page (topics, briefing, saved stories, light/dark). Settings live in the browser's localStorage.
- `src/index.js`: the Cloudflare Worker. It serves the page, `/api/news?t=uk` (one topic) or `?c=ARS` (one club), and
  `/api/sources`. Feeds are read server-side (cached 3–5 minutes); paywalled hosts and items tagged premium/members are
  dropped; 4 days are kept. One topic per request, because a Worker may make only 50 outside requests per call.
- 42 free sources across 16 topics. The FPL topic adds Premier League stories about injuries, team news, bans and pressers.
- Settings → Your name personalises the home greeting ("Good morning, Bobby"; morning, afternoon or evening by the clock).
- No topics are selected on a first visit. Settings → Sources lists every outlet (all on by default); switching one off
  filters it out in the browser.
- Top stories: stories are clustered by headline overlap across outlets; more outlets + appearing in the home feeds = bigger.

Deploy from this folder:

    CLOUDFLARE_API_TOKEN=proxy-injected CLOUDFLARE_ACCOUNT_ID=32d4d4bcdb3511c48210e711f67006e0 npx -y wrangler@4.20.0 deploy

Add a source: append `[name, url]` to the topic in `FEEDS` (`src/index.js`), and it appears in Settings → Sources automatically.
