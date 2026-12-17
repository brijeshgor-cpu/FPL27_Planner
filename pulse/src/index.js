// Pulse: a personalised daily news dashboard.
// The Worker serves the page and reads free-to-read RSS/Atom feeds server-side (browsers can't, because of CORS).
import PAGE from "../index.html";

const BBC = (p) => `https://feeds.bbci.co.uk/${p}/rss.xml`;
const GU = (p) => `https://www.theguardian.com/${p}/rss`;
const SKY = (p) => `https://feeds.skynews.com/feeds/rss/${p}.xml`;

// Only sources that are free to read. No Times, Telegraph, FT, Athletic, Verge (metered) or Wired.
const FEEDS = {
  top: [["BBC News", BBC("news")], ["Sky News", SKY("home")], ["The Guardian", GU("uk")]],
  uk: [["BBC News", BBC("news/uk")], ["Sky News", SKY("uk")], ["The Guardian", GU("uk-news")]],
  world: [["BBC News", BBC("news/world")], ["Al Jazeera", "https://www.aljazeera.com/xml/rss/all.xml"], ["The Guardian", GU("world")], ["Sky News", SKY("world")]],
  politics: [["BBC News", BBC("news/politics")], ["Sky News", SKY("politics")], ["The Guardian", GU("politics")]],
  business: [["BBC News", BBC("news/business")], ["The Guardian", GU("uk/business")], ["Sky News", SKY("business")]],
  tech: [["BBC News", BBC("news/technology")], ["Ars Technica", "https://feeds.arstechnica.com/arstechnica/index"], ["Engadget", "https://www.engadget.com/rss.xml"], ["The Guardian", GU("uk/technology")]],
  ev: [["Electrek", "https://electrek.co/feed/"], ["InsideEVs", "https://insideevs.com/rss/news/all/"], ["CleanTechnica", "https://cleantechnica.com/feed/"]],
  science: [["BBC News", BBC("news/science_and_environment")], ["The Guardian", GU("science")]],
  health: [["BBC News", BBC("news/health")], ["The Guardian", GU("society/health")]],
  football: [["BBC Sport", BBC("sport/football")], ["The Guardian", GU("football")], ["Sky Sports", "https://www.skysports.com/rss/12040"]],
  pl: [["BBC Sport", BBC("sport/football/premier-league")], ["The Guardian", GU("football/premierleague")], ["Sky Sports", "https://www.skysports.com/rss/11661"]],
  fpl: [["Fantasy Football Scout", "https://www.fantasyfootballscout.co.uk/feed/"], ["Fantasy Football Pundit", "https://www.fantasyfootballpundit.com/feed/"], ["r/FantasyPL", "https://www.reddit.com/r/FantasyPL/top/.rss?t=day"]],
  f1: [["BBC Sport", BBC("sport/formula1")], ["Sky Sports", "https://www.skysports.com/rss/12433"], ["The Guardian", GU("sport/formulaone")]],
  cricket: [["BBC Sport", BBC("sport/cricket")], ["The Guardian", GU("sport/cricket")]],
  rugby: [["BBC Sport", BBC("sport/rugby-union")], ["The Guardian", GU("sport/rugby-union")]],
  tennis: [["BBC Sport", BBC("sport/tennis")], ["The Guardian", GU("sport/tennis")]],
  culture: [["BBC News", BBC("news/entertainment_and_arts")], ["The Guardian", GU("culture")]],
};
const CLUBS = { ARS: "arsenal", AVL: "aston-villa", BOU: "afc-bournemouth", BRE: "brentford", BHA: "brighton-and-hove-albion", CHE: "chelsea",
  COV: "coventry-city", CRY: "crystal-palace", EVE: "everton", FUL: "fulham", HUL: "hull-city", IPS: "ipswich-town", LEE: "leeds-united", LIV: "liverpool",
  MCI: "manchester-city", MUN: "manchester-united", NEW: "newcastle-united", NFO: "nottingham-forest", TOT: "tottenham-hotspur", SUN: "sunderland" };
const PAYWALL_HOSTS = /(thetimes|telegraph|ft\.com|theathletic|nytimes|wsj\.com|economist|bloomberg|thesundaytimes|wired\.com|theverge)/i;
const PAYWALL_TAGS = /\b(premium|members?|subscriber|subscription|paywall)\b/i;

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", mdash: "—", ndash: "–", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", pound: "£", euro: "€" };
const decode = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] === "#" ? String.fromCodePoint(parseInt(e[1] === "x" || e[1] === "X" ? e.slice(2) : e.slice(1), e[1] === "x" || e[1] === "X" ? 16 : 10)) : (ENT[e.toLowerCase()] ?? m));
const cdata = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
const raw = (it, name) => { const m = it.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i")); return m ? cdata(m[1]) : ""; };
const text = (h) => decode(decode(h).replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const attr = (tagSrc, a) => { const m = tagSrc.match(new RegExp(`${a}=["']([^"']+)["']`, "i")); return m ? decode(m[1]) : ""; };

function image(it) {
  let best = "", bw = 0;
  for (const t of it.match(/<media:(?:thumbnail|content)[^>]*>/gi) || []) {
    const u = attr(t, "url"), w = +attr(t, "width") || 1, ty = attr(t, "type") + attr(t, "medium");
    if (u && (!ty || /image/i.test(ty)) && w >= bw) { best = u; bw = w; }
  }
  if (!best) { const e = (it.match(/<enclosure[^>]*>/i) || [""])[0]; if (/image/i.test(attr(e, "type"))) best = attr(e, "url"); }
  if (!best) { const h = decode(cdata(it)); const m = h.match(/<img[^>]+src=["']([^"']+)["']/i); if (m) best = m[1]; }
  if (best.includes("ichef.bbci.co.uk")) best = best.replace(/\/(standard|branded_news|branded_sport)\/\d+\//, "/$1/480/");
  return /^https:\/\//.test(best) ? best : "";
}

function parse(xml, source, topic) {
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  return items.slice(0, 30).map((it) => {
    let link = text(raw(it, "link"));
    if (!link) { const l = (it.match(/<link[^>]*rel=["']alternate["'][^>]*>/i) || it.match(/<link[^>]*>/i) || [""])[0]; link = attr(l, "href"); }
    const cats = (it.match(/<category[^>]*>[\s\S]*?<\/category>/gi) || []).map(text).join(" ") + " " + (it.match(/<category[^>]*term=["'][^"']+/gi) || []).join(" ");
    let summary = text(raw(it, "description") || raw(it, "summary") || raw(it, "content") || raw(it, "content:encoded"));
    if (source === "r/FantasyPL") summary = summary.replace(/submitted by .*$/i, "").trim();
    if (summary.length > 260) summary = summary.slice(0, 250).replace(/\s+\S*$/, "") + "…";
    const date = Date.parse(text(raw(it, "pubDate") || raw(it, "published") || raw(it, "updated") || raw(it, "dc:date"))) || null;
    return { topic, source, title: text(raw(it, "title")), link: link.replace(/#.*$/, "").replace(/\?at_medium.*$/, ""), summary, date, img: image(it), paid: PAYWALL_TAGS.test(cats) };
  }).filter((x) => x.title && /^https:\/\//.test(x.link) && !x.paid && !PAYWALL_HOSTS.test(x.link)
    && !/bbc\.co\.uk\/(sounds|iplayer|programmes)|\/video\/|\/av\//.test(x.link));
}

async function feed(source, url, topic) {
  try {
    const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; PulseNews/1.0)", Accept: "application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.8" }, cf: { cacheTtl: 300, cacheEverything: true } });
    if (!r.ok) return { source, topic, error: r.status, items: [] };
    return { source, topic, items: parse(await r.text(), source, topic) };
  } catch (e) { return { source, topic, error: "unreachable", items: [] }; }
}

async function news(url) {
  const topics = (url.searchParams.get("t") || "uk,world,football,tech").split(",").filter((t) => FEEDS[t]);
  if (!topics.includes("top")) topics.unshift("top");
  const clubs = (url.searchParams.get("c") || "").split(",").filter((c) => CLUBS[c]).slice(0, 6);
  const jobs = [...topics.flatMap((t) => FEEDS[t].map(([s, u]) => feed(s, u, t))),
    ...clubs.map((c) => feed("BBC Sport", BBC(`sport/football/teams/${CLUBS[c]}`), "club:" + c))];
  const res = await Promise.all(jobs);
  const since = Date.now() - 4 * 864e5;
  const items = res.flatMap((r) => r.items).filter((x) => !x.date || x.date >= since);
  return { fetched: Date.now(), items, failed: res.filter((r) => r.error).map((r) => `${r.source} (${r.topic})`) };
}

const json = (o, ttl) => new Response(JSON.stringify(o), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": `public, max-age=${ttl}` } });

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === "/api/news") {
      const cache = caches.default, key = new Request(url.toString());
      const hit = await cache.match(key); if (hit) return hit;
      const resp = json(await news(url), 180);
      ctx.waitUntil(cache.put(key, resp.clone()));
      return resp;
    }
    if (url.pathname === "/" || url.pathname === "/index.html")
      return new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
    return new Response("Not found", { status: 404 });
  },
};
