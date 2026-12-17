# Pulse

A personalised daily news briefing at https://pulse-news.fc27-fpl.workers.dev

- `index.html`: the whole page (topics, briefing, saved stories, light/dark). Settings live in the browser's localStorage.
- `src/index.js`: the Cloudflare Worker. It serves the page and `/api/news?t=uk,world&c=ARS` which reads free-to-read
  RSS/Atom feeds server-side (cached 3–5 minutes), drops paywalled hosts and items tagged premium/members, and keeps 4 days.
- Top stories: stories are clustered by headline overlap across outlets; more outlets + appearing in the home feeds = bigger.

Deploy from this folder:

    CLOUDFLARE_API_TOKEN=proxy-injected CLOUDFLARE_ACCOUNT_ID=32d4d4bcdb3511c48210e711f67006e0 npx -y wrangler@4.20.0 deploy

Add a source: append `[name, url]` to the topic in `FEEDS` (`src/index.js`), and update the topic's source line in `TOPICS` (`index.html`).
