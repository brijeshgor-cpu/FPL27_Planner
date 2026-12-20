// Pulse: a personalised daily news dashboard.
// The Worker serves the page and reads free-to-read RSS/Atom feeds server-side (browsers can't, because of CORS).
import { DurableObject } from "cloudflare:workers";
import PAGE_SRC from "../index.html";
import ICON180 from "../icons/icon-180.png";
import ICON192 from "../icons/icon-192.png";
import ICON512 from "../icons/icon-512.png";
import OG from "../icons/og.jpg";
const ICONS = { "/apple-touch-icon.png": ICON180, "/icon-180.png": ICON180, "/icon-192.png": ICON192, "/icon-512.png": ICON512 };
// Offline: the service worker keeps the page, icons and fonts, and every summary you've read (or that was fetched
// ahead for the Briefing). Stories themselves come from the page's own copy on the device.
const SW = `const C = "pulse-__B__", SHELL = ["/", "/icon-192.png", "/apple-touch-icon.png", "/manifest.webmanifest"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(C).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("pulse-") && k !== C && k !== "pulse-sum").map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
const put = (name, req, res) => { if (res && (res.ok || res.type === "opaque")) { const cp = res.clone(); caches.open(name).then((c) => c.put(req, cp)); } return res; };
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET") return;
  if (r.mode === "navigate") { e.respondWith(Promise.race([fetch(r).then((res) => put(C, "/", res)), new Promise((_, no) => setTimeout(no, 5000))]).catch(() => caches.match("/", { cacheName: C }).then((m) => m || caches.match("/")))); return; }
  if (u.origin === location.origin && u.pathname === "/api/summary") { e.respondWith(fetch(r).then((res) => put("pulse-sum", r, res)).catch(() => caches.match(r, { cacheName: "pulse-sum" }).then((m) => m || Response.json({ error: "offline" })))); return; }
  if (u.origin === location.origin && u.pathname.startsWith("/api/")) return;
  if (u.origin === location.origin || /fonts\\.(googleapis|gstatic)\\.com$/.test(u.hostname)) e.respondWith(caches.match(r).then((m) => m || fetch(r).then((res) => put(C, r, res))));
});`;
const MANIFEST = JSON.stringify({ name: "Pulse News", short_name: "Pulse News", description: "The day at a glance.", start_url: "/", scope: "/", display: "standalone",
  background_color: "#FAFAF8", theme_color: "#FAFAF8", icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" }] });
// A build id from the page's text, so open pages can tell when a new version is live and reload.
const BUILD = [...PAGE_SRC].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7).toString(36);
const PAGE = PAGE_SRC.replace("__BUILD__", BUILD);

const BBC = (p) => `https://feeds.bbci.co.uk/${p}/rss.xml`;
const GU = (p) => `https://www.theguardian.com/${p}/rss`;
const SKY = (p) => `https://feeds.skynews.com/feeds/rss/${p}.xml`;

const IND = (p) => `https://www.independent.co.uk/${p}/rss`;
const NPR = (n) => `https://feeds.npr.org/${n}/rss.xml`;
const SKYS = (n) => `https://www.skysports.com/rss/${n}`;
const SUNF = "https://www.thesun.co.uk/sport/football/feed/", MAILF = "https://www.dailymail.co.uk/sport/football/index.rss";
const STDF = "https://www.standard.co.uk/sport/football/rss", MIRF = "https://www.mirror.co.uk/sport/football/?service=rss";
// Only sources that are free to read. No Times, Telegraph, FT, Athletic, Verge (metered), Wired or New Scientist.
// Each topic is fetched in its own request (the Worker may make 50 outside requests per call).
const FEEDS = {
  top: [["BBC News", BBC("news")], ["Sky News", SKY("home")], ["The Guardian", GU("uk")], ["The Independent", "https://www.independent.co.uk/rss"]],
  uk: [["BBC News", BBC("news/uk")], ["Sky News", SKY("uk")], ["The Guardian", GU("uk-news")], ["The Independent", IND("news/uk")], ["Evening Standard", "https://www.standard.co.uk/news/uk/rss"],
    ["The Sun", "https://www.thesun.co.uk/news/uknews/feed/"]], // UK-only feed (v4.2): /news/feed/ mixes in world stories
  world: [["BBC News", BBC("news/world")], ["Al Jazeera", "https://www.aljazeera.com/xml/rss/all.xml"], ["The Guardian", GU("world")], ["Sky News", SKY("world")],
    ["The Independent", IND("news/world")], ["NPR", NPR(1004)], ["DW", "https://rss.dw.com/rdf/rss-en-world"], ["France 24", "https://www.france24.com/en/rss"],
    ["Euronews", "https://www.euronews.com/rss"], ["CBS News", "https://www.cbsnews.com/latest/rss/world"]],
  politics: [["BBC News", BBC("news/politics")], ["Sky News", SKY("politics")], ["The Guardian", GU("politics")], ["The Independent", IND("news/uk/politics")], ["NPR", NPR(1014)]],
  business: [["BBC News", BBC("news/business")], ["The Guardian", GU("uk/business")], ["Sky News", SKY("business")], ["The Independent", IND("news/business")],
    ["CNBC", "https://www.cnbc.com/id/10001147/device/rss/rss.html"], ["City AM", "https://www.cityam.com/feed/"], ["This is Money", "https://www.thisismoney.co.uk/money/index.rss"]],
  tech: [["BBC News", BBC("news/technology")], ["Ars Technica", "https://feeds.arstechnica.com/arstechnica/index"], ["Engadget", "https://www.engadget.com/rss.xml"],
    ["The Guardian", GU("uk/technology")], ["TechCrunch", "https://techcrunch.com/feed/"], ["9to5Mac", "https://9to5mac.com/feed/"], ["NPR", NPR(1019)]],
  ev: [["Electrek", "https://electrek.co/feed/"], ["InsideEVs", "https://insideevs.com/rss/news/all/"], ["CleanTechnica", "https://cleantechnica.com/feed/"],
    ["electrive", "https://www.electrive.com/feed/"], ["Autocar", "https://www.autocar.co.uk/rss"], ["The Drive", "https://www.thedrive.com/feed"], ["Auto Express", "https://www.autoexpress.co.uk/feed/all"]],
  science: [["BBC News", BBC("news/science_and_environment")], ["The Guardian", GU("science")], ["ScienceDaily", "https://www.sciencedaily.com/rss/all.xml"],
    ["Phys.org", "https://phys.org/rss-feed/"], ["NASA", "https://www.nasa.gov/feed/"], ["The Independent", IND("news/science")]],
  health: [["BBC News", BBC("news/health")], ["The Guardian", GU("society/health")], ["NPR", NPR(1128)], ["Medical Xpress", "https://medicalxpress.com/rss-feed/"], ["The Independent", IND("news/health")]],
  ai: [["The Guardian", GU("technology/artificialintelligenceai"), "ai"], ["TechCrunch", "https://techcrunch.com/category/artificial-intelligence/feed/"],
    ["MIT Technology Review", "https://www.technologyreview.com/topic/artificial-intelligence/feed"], ["Ars Technica", "https://arstechnica.com/ai/feed/"],
    ["VentureBeat", "https://feeds.feedburner.com/venturebeat/SZYF", "ai"], ["BBC News", BBC("news/technology"), "ai"]],
  space: [["NASA", "https://www.nasa.gov/news-release/feed/"], ["Space.com", "https://www.space.com/feeds/all", "chk:space"], ["The Guardian", GU("science/space"), "space"],
    ["ESA", "https://www.esa.int/rssfeed/Our_Activities/Space_Science"], ["Universe Today", "https://www.universetoday.com/feed/"],
    ["BBC News", BBC("news/science_and_environment"), "space"], ["Phys.org", "https://phys.org/rss-feed/space-news/"]],
  fitness: [["The Guardian", GU("lifeandstyle/health-and-wellbeing")], ["Men's Health", "https://www.menshealth.com/uk/rss/all.xml/", "chk:fitness"],
    ["Women's Health", "https://www.womenshealthmag.com/uk/rss/all.xml/", "chk:fitness"], ["Runner's World", "https://www.runnersworld.com/uk/rss/all.xml/", "chk:fitness"],
    ["The Independent", IND("life-style/health-and-families")], ["BBC News", BBC("news/health"), "fitness"],
    ["The Conversation", "https://theconversation.com/uk/health/articles.atom", "chk:fitness"], ["Outside", "https://www.outsideonline.com/feed/", "chk:fitness"]],
  music: [["The Guardian", GU("music")], ["NME", "https://www.nme.com/feed", "chk:music"], ["Pitchfork", "https://pitchfork.com/feed/feed-news/rss"],
    ["Billboard", "https://www.billboard.com/feed/", "chk:music"], ["Rolling Stone UK", "https://www.rollingstone.co.uk/feed", "chk:music"], ["The Independent", IND("arts-entertainment/music")],
    ["BBC News", BBC("news/entertainment_and_arts"), "music"]],
  // Gaming: consoles (PlayStation, Xbox, Nintendo) and PC.
  gaming: [["The Guardian", GU("games")], ["Eurogamer", "https://www.eurogamer.net/feed"], ["PlayStation Blog", "https://blog.playstation.com/feed/"],
    ["VGC", "https://www.videogameschronicle.com/feed/"], ["IGN", "https://feeds.feedburner.com/ign/all", "games"], ["GamesRadar+", "https://www.gamesradar.com/rss/", "games"]],
  // Education: schools, colleges and universities, plus Department for Education announcements.
  education: [["BBC News", BBC("news/education"), "chk:education"], ["The Guardian", GU("education")], ["Sky News", SKY("uk")  , "education"],
    ["Wonkhe", "https://wonkhe.com/feed/"], ["The Conversation", "https://theconversation.com/uk/education/articles.atom"],
    ["GOV.UK (DfE)", "https://www.gov.uk/search/news-and-communications.atom?organisations%5B%5D=department-for-education"],
    ["The Conversation", "https://theconversation.com/uk/education/articles.atom"]],
  football: [["BBC Sport", BBC("sport/football")], ["The Guardian", GU("football")], ["Sky Sports", SKYS(12040)], ["The Independent", IND("sport/football")],
    ["ESPN", "https://www.espn.com/espn/rss/soccer/news"], ["Evening Standard", "https://www.standard.co.uk/sport/football/rss"], ["FourFourTwo", "https://www.fourfourtwo.com/feeds.xml"],
    ["Mirror", "https://www.mirror.co.uk/sport/football/?service=rss"], ["The Sun", SUNF]],
  pl: [["BBC Sport", BBC("sport/football/premier-league")], ["The Guardian", GU("football/premierleague")], ["Sky Sports", SKYS(11661)], ["The Independent", IND("sport/football/premier-league")]],
  fpl: [["Fantasy Football Scout", "https://www.fantasyfootballscout.co.uk/feed/"], ["AllAboutFPL", "https://allaboutfpl.com/feed/"],
    // Team news from the Premier League feeds, kept only when it matters for FPL (injuries, team news, bans, pressers).
    ["BBC Sport", BBC("sport/football/premier-league"), "fpl"], ["Sky Sports", SKYS(11661), "fpl"], ["The Independent", IND("sport/football/premier-league"), "fpl"],
    ["The Guardian", GU("football/premierleague"), "fpl"], ["Evening Standard", STDF, "fpl"], ["Mirror", MIRF, "fpl"]],
  f1: [["BBC Sport", BBC("sport/formula1")], ["Sky Sports", SKYS(12433)], ["The Guardian", GU("sport/formulaone")], ["ESPN", "https://www.espn.com/espn/rss/f1/news"],
    ["Crash.net", "https://www.crash.net/rss/f1"], ["GPFans", "https://www.gpfans.com/en/rss.xml"]],
  cricket: [["BBC Sport", BBC("sport/cricket")], ["The Guardian", GU("sport/cricket")], ["Sky Sports", SKYS(12123)], ["The Independent", IND("sport/cricket")]],
  tennis: [["BBC Sport", BBC("sport/tennis")], ["The Guardian", GU("sport/tennis")], ["Sky Sports", SKYS(12110)], ["ESPN", "https://www.espn.com/espn/rss/tennis/news"], ["The Independent", IND("sport/tennis")], ["Ubitennis", "https://www.ubitennis.net/feed/"]],
  culture: [["BBC News", BBC("news/entertainment_and_arts")], ["The Guardian", GU("uk/culture")], ["NME", "https://www.nme.com/feed"], ["Variety", "https://variety.com/feed/"]],
  celebrity: [["BBC News", BBC("news/entertainment_and_arts"), "celeb"], ["Sky News", SKY("entertainment")],
    ["Evening Standard", "https://www.standard.co.uk/showbiz/celebrity-news/rss"], ["Metro", "https://metro.co.uk/entertainment/showbiz/feed/"], ["Mirror", "https://www.mirror.co.uk/3am/celebrity-news/?service=rss"],
    ["The Sun", "https://www.thesun.co.uk/tvandshowbiz/feed/"]],
  tvfilm: [["The Guardian", GU("tv-and-radio")], ["The Guardian", GU("film")], ["Variety", "https://variety.com/feed/"], ["Radio Times", "https://www.radiotimes.com/feed/"],
    ["Digital Spy", "https://www.digitalspy.com/rss/tv.xml"], ["Digital Spy", "https://www.digitalspy.com/rss/movies.xml"]],
  transfers: [["BBC Sport", BBC("sport/football"), "transfers"], ["Sky Sports", SKYS(12040), "transfers"],
    ["The Independent", IND("sport/football"), "transfers"], ["Evening Standard", "https://www.standard.co.uk/sport/football/rss", "transfers"],
    ["ESPN", "https://www.espn.com/espn/rss/soccer/news", "transfers"], ["The Sun", SUNF, "transfers"], ["Mirror", "https://www.mirror.co.uk/sport/football/transfer-news/?service=rss"]],
  money: [["This is Money", "https://www.thisismoney.co.uk/money/index.rss"], ["The Guardian", GU("money")],
    ["The Independent", IND("money")], ["BBC News", BBC("news/business"), "money"]],
  deals: [["HotUKDeals", "https://www.hotukdeals.com/rss/hot"], ["IndyBest", IND("extras/indybest")], ["Mirror", "https://www.mirror.co.uk/money/shopping-deals/?service=rss"]],
};
const TR_RE = /\b(transfers?|sign(s|ed|ing)? for|signing|bids?|loan|fee|swoop|talks|target(s|ed)?|move for|release clause|gossip|january window|contract extension|new contract)\b/i;
const CELEB_RE = /\b(star|actor|actress|singer|celebrity|celeb|presenter|strictly|i'm a celebrity|love island|royal|prince|princess|wedding|divorce|married|engaged|baby|dies|died|tribute|award)\b/i;
const MONEY_RE = /\b(savings?|mortgages?|pensions?|energy bills?|bills?|price cap|tax|interest rates?|inflation|wages?|pay|rent|benefits?|isa|bank|households?|consumers?|cost of living|prices?)\b/i;
const EDU_RE = /\b(schools?|pupils?|teachers?|headteachers?|universit(y|ies)|students?|tuition|ofsted|ofqual|gcses?|a-levels?|exams?|nurser(y|ies)|childcare|education|apprenticeships?|graduates?|send pupils|free school meals)\b/i;
// IGN and GamesRadar+ also cover film and TV: keep only stories about games.
const GAME_RE = /\b(games?|gaming|gamers?|playstation|ps5|ps4|psn|xbox|nintendo|switch 2|steam|dlc|console|esports|game pass|gta|fortnite|minecraft|call of duty|fifa|ea sports fc|zelda|mario|pok[eé]mon|halo|elden ring|silksong|cyberpunk|patch|remaster(ed)?|speedrun|trophies|indie)\b/i;
const AI_RE = /\b(ai|a\.i\.|artificial intelligence|chatgpt|openai|anthropic|claude|gemini|copilot|llms?|chatbots?|machine learning|deepfakes?|nvidia|deepmind)\b/i;
const SPACE_RE = /\b(space|nasa|esa|spacex|rocket|astronaut|moon|lunar|mars|planet|asteroid|comet|galaxy|telescope|orbit|satellite|meteor|eclipse|aurora|northern lights|solar|star|black hole|iss)\b/i;
const FIT_RE = /\b(exercises?|fitness|workouts?|gym|running|runners?|marathon|walking|steps|diet|sleep|wellbeing|well-being|mental health|weight|obesity|strength|strong(er|est)?|athlet\w*|muscles?|training|lifting|cardio|stretch\w*|protein|yoga|pilates|nutrition|healthy|body)\b/i;
const MUSIC_RE = /\b(music|musicians?|albums?|singles?|singers?|bands?|rappers?|rap|concerts?|tours?|festivals?|songs?|playlists?|soundtrack|vinyl|gigs?|setlist|glastonbury|eurovision|brit awards|grammys?|chart|song|gig|orchestra|pop star)\b/i;
const FILTERS = { ai: AI_RE, space: SPACE_RE, fitness: FIT_RE, music: MUSIC_RE, transfers: TR_RE, celeb: CELEB_RE, money: MONEY_RE, education: EDU_RE, games: GAME_RE };
const FPL_RE = /\b(fpl|fantasy|injur\w*|team news|press conference|ruled out|fitness|hamstring|knock|suspen\w*|banned|line-?up|starting xi|rotation)\b/i;
const CLUBS = { ARS: "arsenal", AVL: "aston-villa", BOU: "afc-bournemouth", BRE: "brentford", BHA: "brighton-and-hove-albion", CHE: "chelsea",
  COV: "coventry-city", CRY: "crystal-palace", EVE: "everton", FUL: "fulham", HUL: "hull-city", IPS: "ipswich-town", LEE: "leeds-united", LIV: "liverpool",
  MCI: "manchester-city", MUN: "manchester-united", NEW: "newcastle-united", NFO: "nottingham-forest", TOT: "tottenham-hotspur", SUN: "sunderland" };
const CLUB_RE = { ARS: "arsenal|gunners", AVL: "aston villa|villa", BOU: "bournemouth|cherries", BRE: "brentford", BHA: "brighton", CHE: "chelsea",
  COV: "coventry", CRY: "crystal palace", EVE: "everton|toffees", FUL: "fulham", HUL: "hull city|hull", IPS: "ipswich", LEE: "leeds", LIV: "liverpool|anfield",
  MCI: "man city|manchester city|guardiola", MUN: "man utd|man united|manchester united|old trafford", NEW: "newcastle|magpies", NFO: "nottingham forest|forest",
  TOT: "tottenham|spurs", SUN: "sunderland" };
const CLUB_FEEDS = [["The Guardian", GU("football")], ["Sky Sports", SKYS(12040)], ["The Independent", IND("sport/football")], ["Evening Standard", STDF],
  ["Mirror", MIRF], ["ESPN", "https://www.espn.com/espn/rss/soccer/news"], ["The Sun", SUNF]];
// Betting promotions and tips aren't news.
const PROMO = /free bets?|bet builder|betting tips|odds boost|best betting|bookmaker offers?|sign-?up offer|live streams?\b.*\bfree|for free:? live stream|\| (boyle|bet365|paddy power|sky bet|william hill|betfred)/i;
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

// Agency copy (PA, Reuters, AP, AFP) runs in many papers at once: the app counts each agency's copies as one outlet.
const WIRE_RE = /\b(PA Media|PA|Press Association|Reuters|Associated Press|AP|AFP|Agence France-Presse|Bloomberg)\b/;
const WIRE_NAME = (w) => /^(PA|Press)/.test(w) ? "PA" : /^(AP|Assoc)/.test(w) ? "AP" : /^(AFP|Agence)/.test(w) ? "AFP" : w;
function parse(xml, source, topic) {
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  return items.slice(0, 30).map((it, pos) => {
    let link = text(raw(it, "link"));
    if (!link) { const l = (it.match(/<link[^>]*rel=["']alternate["'][^>]*>/i) || it.match(/<link[^>]*>/i) || [""])[0]; link = attr(l, "href"); }
    const cats = (it.match(/<category[^>]*>[\s\S]*?<\/category>/gi) || []).map(text).join(" ") + " " + (it.match(/<category[^>]*term=["'][^"']+/gi) || []).join(" ");
    let summary = text(raw(it, "description") || raw(it, "summary") || raw(it, "content") || raw(it, "content:encoded"));
    if (summary.length > 260) summary = summary.slice(0, 250).replace(/\s+\S*$/, "") + "…";
    let date = Date.parse(text(raw(it, "pubDate") || raw(it, "published") || raw(it, "updated") || raw(it, "dc:date"))) || null;
    // Some feeds publish future or wrongly zoned times: over 10 minutes ahead means unknown, a little ahead means now.
    if (date && date > Date.now() + 6e5) date = null; else if (date > Date.now()) date = Date.now();
    const by = text(raw(it, "dc:creator") || raw(it, "author") || "") + " " + summary.slice(0, 60), wm = by.match(WIRE_RE);
    return { topic, source, pos, wire: wm ? WIRE_NAME(wm[1]) : undefined, title: text(raw(it, "title")), link: link.replace(/#.*$/, "").replace(/\?at_medium.*$/, ""), summary, date, img: image(it), paid: PAYWALL_TAGS.test(cats) };
  }).filter((x) => x.title && /^https:\/\//.test(x.link) && !x.paid && !PAYWALL_HOSTS.test(x.link)
    && !/bbc\.co\.uk\/(sounds|iplayer|programmes)|\/video\/|\/av\//.test(x.link) && !PROMO.test(x.title));
}

// Trade and magazine feeds (Billboard, Rolling Stone, NME, Space.com, Men's Health…) also cover the business around their field. When the headline has none of the
// topic's words but clearly belongs to AI, Tech or Business, the story moves there (e.g. "TikTok fined by EU": Tech).
const SCREEN_RE = /\b(movies?|films?|trailer|teaser|box office|netflix|disney\+|disney plus|prime video|apple tv|hbo|marvel|mcu|avengers|star wars|tv series|tv shows?|season \d+|episodes?|sitcom|box set|where to watch|how to watch|watch [^,.:;]{2,40} online|paramount\+|peacock|hulu|showtime|crime drama|drama series|spin-?off series)(?!\w)/i;
const DEALS_RE = /\b(gifts?|gift ideas|deals?|black friday|cyber monday|discounts?|\d+% off|buying guide|recommended by our|expert testers|tried and tested|best buys?)\b/i;
const RETOPIC = [[AI_RE, "ai"], [SCREEN_RE, "tvfilm"], [/\b(tiktok|meta|facebook|instagram|whatsapp|snapchat|twitter|youtube|google|apple|microsoft|amazon|social media|app store|smartphones?|online safety|data protection)\b/i, "tech"],
  [/\b(fined?|fines|antitrust|competition watchdog|regulators?|mergers?|acquisitions?|acquires|takeover|shares|stock|earnings|profits?|revenue|layoffs|job cuts|ipo|valuation)\b/i, "business"], [DEALS_RE, "deals"]];
// Deal round-ups (v3.7): shop price-drop lists ("e-bike at $1,999 low", "Deals: …", "$30 off at Best Buy") aren't news.
// Only the Deals topic keeps them, and never US-only ones (dollar prices, US shops). Markets news ("Bitcoin hits new
// $60,000 low") and offers like "up to $7,500 off a new EV" with no shop or sale word are left alone.
const DP = "[$£€]\\d[\\d,.]*k?";
const ROUNDUP = [new RegExp(`\\b(?:at|new) (?:all-time )?${DP} (?:all-time )?lows?\\b`, "i"), /\b(?:lowest price ever|all-time low|green deals|doorbusters)\b/i, /^deals?\s*[:|]/i, new RegExp(`${DP} (?:exclusive )?savings\\b`, "i"), new RegExp(`\\bdrops to ${DP}(?: shipped)?\\b`, "i")];
const D_OFF = new RegExp(`(?:\\b\\d{1,2}% off|${DP} off(?![-\\w]))`, "i"), D_SHOP = /\b(sale|deals?|amazon|walmart|best buy|target|currys|argos|john lewis|prime day|discounts?|savings|price)\b/i;
const D_FIN = /\b(bitcoin|crypto|pound|sterling|dollar|euro|yen|shares?|stocks?|markets?|ftse|nasdaq|dow|oil|gold|bonds?|interest rates?|inflation|prices|petrol|diesel|energy bills?|house)\b/i;
const isRoundup = (t) => !D_FIN.test(t) && (ROUNDUP.some((r) => r.test(t)) || (D_OFF.test(t) && D_SHOP.test(t)));
const usOnly = (t) => (/\$\d/.test(t) && !/£/.test(t)) || /\b(walmart|best buy|costco)\b/i.test(t);
const FOOTY_T = new Set(["football", "pl", "fpl", "transfers"]);
const OTHER_SPORT = /\/(golf|cricket|tennis|f1|formula-?1|motorsport|rugby(-union|-league)?|boxing|darts|snooker|nfl|nba|horse-racing|racing|cycling|athletics|mma|ufc)\//i;
// A trade feed's story keeps its topic when the headline has the topic's words or a person in it; otherwise it moves (tests/run.cjs).
const chkTopic = (title, topic, own) => { if (own.test(title) || CELEB_RE.test(title) || /\b(stars|comedians?|actors?|rappers?|bands?)\b/i.test(title)) return topic;
  const t = RETOPIC.find(([re]) => re.test(title)); return t ? t[1] : topic; };
async function feed(source, url, topic, only) {
  try {
    const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; PulseNews/1.0)", Accept: "application/rss+xml, application/atom+xml, application/xml;q=0.9, */*;q=0.8" }, cf: { cacheTtl: 60, cacheEverything: true }, signal: AbortSignal.timeout(4000) });
    if (!r.ok) return { source, topic, error: r.status, items: [] };
    let items = parse(await r.text(), source, topic);
    // General sports feeds (Sky Sports' among them) slip other sports into football; their links give them away.
    if (FOOTY_T.has(topic) || topic.startsWith("club:")) items = items.filter((x) => !OTHER_SPORT.test(x.link));
    items = items.filter((x) => !isRoundup(x.title) || (topic === "deals" && !usOnly(x.title)));
    if (only?.startsWith("kw:")) { const re = new RegExp(`\\b${only.slice(3).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i"); items = items.filter((x) => re.test(x.title + " " + x.summary)); }
    else if (only?.startsWith("club:")) { const re = new RegExp(`\\b(${CLUB_RE[only.slice(5)]})\\b`, "i"); items = items.filter((x) => re.test(x.title)); }
    else if (only?.startsWith("chk:")) { const own = FILTERS[only.slice(4)];
      for (const x of items) x.topic = chkTopic(x.title, x.topic, own); }
    else if (only) { const re = only === "fpl" ? FPL_RE : FILTERS[only]; items = items.filter((x) => !(/^(ai|space)$/.test(only) && /\/live\//.test(x.link)) && re.test(x.title + " " + x.summary)); }
    return { source, topic, items };
  } catch (e) { return { source, topic, error: "unreachable", items: [] }; }
}

// One topic (t=uk) or one club (c=ARS) per request, so each stays under the subrequest limit and caches for everyone.
// Your own topics (q=Apple): Pulse's own main feeds filtered to the word, plus a Bing News search for the rest.
const KW_TOPICS = ["top", "uk", "world", "politics", "business", "tech", "science", "health", "education", "football", "culture", "celebrity", "money", "ai", "music", "gaming"];
// The first 3 unfiltered feeds of each main topic, plus London and local papers for place names (Harrow…).
const KW_LOCAL = [["BBC News", BBC("news/england")], ["BBC News", BBC("news/england/london")], ["Evening Standard", "https://www.standard.co.uk/news/rss"],
  ["MyLondon", "https://www.mylondon.news/news/?service=rss"], ["Harrow Times", "https://www.harrowtimes.co.uk/news/rss/"]];
// Every unfiltered feed of the main topics, in two halves (each request stays under the 50-subrequest limit):
// p=1 is Bing + local + the first half, p=2 the second half.
const KW_ALL = [...new Map([...KW_LOCAL, ...KW_TOPICS.flatMap((t) => FEEDS[t].filter((f) => !f[2]))].map((f) => [f[1], f])).values()];
const KW_PART = [KW_ALL.slice(0, 40), KW_ALL.slice(40, 84)];
async function search(q, part) {
  const topic = "q:" + q, kw = "kw:" + q;
  return Promise.all([...(part === 2 ? [] : [searchBing(q, topic)]), ...KW_PART[part === 2 ? 1 : 0].map(([s, u]) => feed(s, u, topic, kw))]);
}
async function searchBing(q, topic) {
  try {
    const r = await fetch(`https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&mkt=en-GB&setlang=en-GB`, { headers: { "User-Agent": "Mozilla/5.0 (compatible; PulseNews/1.0)" }, cf: { cacheTtl: 300, cacheEverything: true }, signal: AbortSignal.timeout(5000) });
    if (!r.ok) return { source: "Bing News", topic, error: r.status, items: [] };
    // Bing wraps each link in a click-tracker (http://www.bing.com/news/apiclick.aspx?…&url=…): use the real one.
    const src = new Map();
    const xml = (await r.text()).replace(/<item[\s>][\s\S]*?<\/item>/gi, (it) => {
      let link = decode(raw(it, "link")); try { const u = new URL(link); if (u.searchParams.get("url")) link = u.searchParams.get("url"); } catch (e) {}
      src.set(link.replace(/#.*$/, ""), text(raw(it, "News:Source")));
      return it.replace(/<link>[\s\S]*?<\/link>/i, `<link>${link.replace(/&/g, "&amp;")}</link>`);
    });
    const host = (l) => { try { return new URL(l).hostname.replace(/^www\./, ""); } catch (e) { return "News"; } };
    const items = parse(xml, "Bing News", topic).map((x) => ({ ...x, source: (src.get(x.link) || host(x.link)).replace(/ on MSN$/, "") }))
      .filter((x) => !PAYWALL_HOSTS.test(x.link) && !PROMO.test(x.title));
    return { source: "Bing News", topic, items };
  } catch (e) { return { source: "Bing News", topic, error: "unreachable", items: [] }; }
}
async function news(url) {
  const t = url.searchParams.get("t"), c = url.searchParams.get("c"), q = (url.searchParams.get("q") || "").trim().slice(0, 40);
  if (q) { const res = await search(q, Number(url.searchParams.get("p")) || 1), since = Date.now() - 4 * 864e5;
    return { fetched: Date.now(), items: res.flatMap((r) => r.items).filter((x) => !x.date || x.date >= since), failed: res.filter((r) => r.error && r.source === "Bing News").map((r) => r.source) }; }
  const jobs = FEEDS[t] ? FEEDS[t].map(([s, u, only]) => feed(s, u, t, only)) : CLUBS[c] ? [feed("BBC Sport", BBC(`sport/football/teams/${CLUBS[c]}`), "club:" + c), ...CLUB_FEEDS.map(([s, u]) => feed(s, u, "club:" + c, "club:" + c))] : [];
  const res = await Promise.all(jobs);
  const since = Date.now() - 4 * 864e5;
  return { fetched: Date.now(), items: res.flatMap((r) => r.items).filter((x) => !x.date || x.date >= since), failed: res.filter((r) => r.error).map((r) => r.source) };
}
// Every source, with the topics it covers (Settings → Sources).
function sources() {
  const m = {};
  for (const [t, l] of Object.entries(FEEDS)) for (const [s, , only] of l) if (t !== "top") (m[s] ||= new Set()).add(t);
  for (const [s] of [["BBC Sport"], ...CLUB_FEEDS]) m[s].add("clubs");
  return Object.entries(m).map(([name, ts]) => ({ name, topics: [...ts] })).sort((a, b) => a.name.localeCompare(b.name));
}

// ---------- Summaries: read the article, ask Workers AI for the key facts, cache for a week ----------
export const KW_COUNT = () => KW_ALL.length;
const OK_HOSTS = /(^|\.)(mylondon\.news|harrowtimes\.co\.uk|techcrunch\.com|technologyreview\.com|venturebeat\.com|nasa\.gov|space\.com|esa\.int|universetoday\.com|skyatnightmagazine\.com|autoexpress\.co\.uk|ubitennis\.net|outsideonline\.com|menshealth\.com|womenshealthmag\.com|runnersworld\.com|nme\.com|pitchfork\.com|billboard\.com|rollingstone\.co\.uk|eurogamer\.net|playstation\.com|videogameschronicle\.com|ign\.com|gamesradar\.com|purexbox\.com|nintendolife\.com|theverge\.com|wonkhe\.com|schoolsweek\.co\.uk|feweek\.co\.uk|gov\.uk|theconversation\.com|bbc\.co\.uk|bbc\.com|theguardian\.com|sky\.com|skysports\.com|independent\.co\.uk|standard\.co\.uk|aljazeera\.com|npr\.org|dw\.com|france24\.com|euronews\.com|cbsnews\.com|cnbc\.com|cityam\.com|thisismoney\.co\.uk|arstechnica\.com|engadget\.com|techcrunch\.com|9to5mac\.com|electrek\.co|insideevs\.com|cleantechnica\.com|electrive\.com|autocar\.co\.uk|thedrive\.com|carscoops\.com|sciencedaily\.com|phys\.org|nasa\.gov|medicalxpress\.com|espn\.com|fourfourtwo\.com|mirror\.co\.uk|crash\.net|gpfans\.com|nme\.com|variety\.com|fantasyfootballscout\.co\.uk|allaboutfpl\.com|metro\.co\.uk|thesun\.co\.uk|dailymail\.co\.uk|digitalspy\.com|radiotimes\.com|empireonline\.com|moneysavingexpert\.com|hotukdeals\.com|latestdeals\.co\.uk)$/;
const JUNK = /cookie|subscribe|newsletter|sign up|sign in|advertis|copyright|all rights reserved|follow us|download the app|privacy|terms of|share this|read more:|^image:|getty images|^related/i;
async function articleText(u) {
  try {
    const r = await fetch(u, { headers: { "User-Agent": "Mozilla/5.0 (compatible; PulseNews/1.0)", Accept: "text/html" }, cf: { cacheTtl: 3600, cacheEverything: true } });
    if (!r.ok) return "";
    let h = (await r.text()).replace(/<(script|style|noscript|svg|figure|nav|footer|aside)[\s\S]*?<\/\1>/gi, " ");
    const art = h.match(/<article[\s\S]*<\/article>/i); if (art && art[0].length > 2000) h = art[0];
    const ps = (h.match(/<p[\s>][\s\S]*?<\/p>/gi) || []).map(text).filter((t) => t.length > 50 && !JUNK.test(t));
    return [...new Set(ps)].join("\n").slice(0, 7000);
  } catch (e) { return ""; }
}
async function summarise(env, u, title, desc) {
  let body = await articleText(u);
  // No AI on a one-line description: the model fills gaps with guesses. Show the source's own words instead.
  if (body.length < 600) return { summary: "", points: [], full: false };
  const prompt = `Headline: ${title}\n\nArticle:\n${body}`;
  const out = await env.AI.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", { temperature: 0.2, max_tokens: 420, messages: [
    { role: "system", content: "You summarise news articles for a busy reader in British English. Use only facts stated in the article: never add, guess or give opinions. Reply in exactly this format:\nSUMMARY: one or two plain sentences giving the core of the story.\n- key detail (who, what, numbers, dates, quotes in brief, what happens next)\n- key detail\nGive 3 to 5 key details, each one short line. If the article is short, give fewer. No other text." },
    { role: "user", content: prompt } ] });
  const t = String(out?.response || "");
  const summary = (t.match(/SUMMARY:\s*(.+)/i) || [])[1]?.trim() || "";
  const points = t.split("\n").map((l) => l.trim()).filter((l) => /^[-•*]\s+/.test(l)).map((l) => l.replace(/^[-•*]\s+/, "")).slice(0, 5);
  if (!summary && !points.length) return { error: "no summary" };
  return { summary, points, full: true, model: "Llama 3.3 70B (Workers AI)" };
}

// ---------- Story memory (v3.2): the last 24 hours of every feed request, kept on the server ----------
// Feeds only list their latest 20–50 stories, so on a busy day a morning story falls off them by the afternoon: it
// vanished from Latest and its outlet count dropped. Each request kind (t=uk, c=ARS, q=harrow) has its own small
// SQLite store (a Durable Object). Every refresh adds the stories it hasn't seen, updates edited headlines, and returns
// the live feed plus anything from the last 24 hours that has since dropped off it (marked mem: 1, so it never counts
// as on a front page). Only new or edited stories are written. Rollback: MEMORY_LIVE = false and deploy.
const MEMORY_LIVE = true;
const H24 = 864e5;
// When a source's feed changes, forget its stories remembered before the change (v4.2: The Sun's all-news feed had put
// world stories under UK; without this they'd have stayed for up to a day).
const FORGET = [{ source: "The Sun", topic: "uk", before: Date.parse("2026-12-20T14:48:00Z") }];
const forgot = (x, seen) => FORGET.some((f) => x.source === f.source && x.topic === f.topic && seen < f.before);
export class Memory extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.sql = ctx.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS items (link TEXT PRIMARY KEY, seen INTEGER, date INTEGER, sig TEXT, data TEXT)");
    this.sql.exec("CREATE INDEX IF NOT EXISTS items_seen ON items(seen)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS snap (id INTEGER PRIMARY KEY, at INTEGER, body TEXT)");
  }
  // The last finished answer for this feed, served at once when a live refresh is slow (v3.5).
  peek() { const r = this.sql.exec("SELECT at, body FROM snap WHERE id = 1").toArray()[0]; return r ? { at: r.at, body: r.body } : null; }
  merge(items, now, head) {
    const sig = (x) => [x.title, x.summary, x.img || "", x.topic].join("\u0001");
    const rows = this.sql.exec("SELECT link, seen, sig, data FROM items WHERE seen > ?", now - 2 * H24).toArray();
    const mem = new Map(rows.map((r) => [r.link, r])), live = new Set();
    for (const x of items) {
      live.add(x.link); const r = mem.get(x.link), s = sig(x), { pos, ...keep } = x;
      if (!r) this.sql.exec("INSERT OR REPLACE INTO items (link, seen, date, sig, data) VALUES (?, ?, ?, ?, ?)", x.link, now, x.date || null, s, JSON.stringify(keep));
      else if (r.sig !== s) this.sql.exec("UPDATE items SET sig = ?, date = ?, data = ? WHERE link = ?", s, x.date || null, JSON.stringify(keep), x.link);
    }
    // Undated stories (ESPN's feed has none) take the time memory first saw them, marked est, but only once memory has
    // run 2 hours for this feed: anything there at the start could be any age, so it stays undated (v3.7).
    let born = this.sql.exec("SELECT at FROM snap WHERE id = 2").toArray()[0]?.at;
    if (!born) { born = now; this.sql.exec("INSERT OR REPLACE INTO snap (id, at, body) VALUES (2, ?, '')", now); }
    const est = (link) => { const r = mem.get(link), t = r ? r.seen : now; return t > born + (this.env?.MEM_TEST ? 6e4 : 2 * 36e5) ? t : null; };
    const out = items.map((x) => { if (x.date) return x; const t = est(x.link); return t ? { ...x, date: t, est: 1 } : x; });
    for (const r of rows) if (!live.has(r.link)) { const x = JSON.parse(r.data); if ((x.date || r.seen) > now - H24 && !forgot(x, r.seen) && (!isRoundup(x.title) || (x.topic === "deals" && !usOnly(x.title)))) { const t = !x.date && est(r.link); out.push(t ? { ...x, date: t, est: 1, mem: 1 } : { ...x, mem: 1 }); } }
    // Tidy up now and then: anything first seen over 2 days ago.
    if (Math.random() < 0.03) {
      this.sql.exec("DELETE FROM items WHERE seen < ? AND date IS NOT NULL", now - 2 * H24);
      for (const r of this.sql.exec("SELECT link FROM items WHERE seen < ? AND date IS NULL", now - 2 * H24).toArray()) if (!live.has(r.link)) this.sql.exec("DELETE FROM items WHERE link = ?", r.link);
    }
    if (head) this.sql.exec("INSERT OR REPLACE INTO snap (id, at, body) VALUES (1, ?, ?)", now, JSON.stringify({ ...head, items: out, mem: out.length - items.length }));
    return out;
  }
}
const memKey = (url) => { const t = url.searchParams.get("t"), c = url.searchParams.get("c"), q = (url.searchParams.get("q") || "").trim().toLowerCase().slice(0, 40);
  return t ? "t:" + t : c ? "c:" + c : q ? "q:" + q + ":" + (Number(url.searchParams.get("p")) || 1) : ""; };
async function remember(env, url, body) {
  const k = memKey(url);
  if (!MEMORY_LIVE || !env.MEM || !k || !body?.items) return body;
  try {
    const stub = env.MEM.get(env.MEM.idFromName(k));
    const { items: _i, ...head } = body;
    const items = await Promise.race([stub.merge(body.items, Date.now(), QUICK_LIVE ? head : null), new Promise((r) => setTimeout(() => r(null), 1500))]);
    if (Array.isArray(items)) return { ...body, items, mem: items.length - body.items.length };
  } catch (e) {}
  return body;
}

// Quick answers (v3.5): a copy under a minute old is served as is. An older one (the edge's, else story memory's)
// under QUICK_AGE is served at once, marked x-pulse-stale, while the refresh runs in the background; the page asks
// again a few seconds later. Older than that, wait up to QUICK_MS for the refresh before falling back to the copy.
// One refresh per feed at a time (refreshing every topic at once queues them for the same processor).
// Rollback: QUICK_LIVE = false + deploy (back to waiting up to 3 seconds, and the full refresh on a miss).
const QUICK_LIVE = true, QUICK_MS = 900, QUICK_AGE = 30 * 60e3;
const INFLIGHT = new Map();
async function peekMem(env, url) {
  const k = memKey(url); if (!env.MEM || !k) return null;
  try { const r = await Promise.race([env.MEM.get(env.MEM.idFromName(k)).peek(), new Promise((r) => setTimeout(() => r(null), 800))]); return r && Date.now() - r.at < H24 ? r : null; } catch (e) { return null; }
}
const json = (o, ttl) => new Response(JSON.stringify(o), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": `public, max-age=${ttl}` } });

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    // Test copy only: try a feed address (v3.8 source fixes).
    if (env.MEM_TEST && url.pathname === "/api/probe") {
      const r = await feed("probe", url.searchParams.get("u"), url.searchParams.get("t") || "x"), ds = r.items.map((x) => x.date || 0);
      return Response.json({ error: r.error || null, n: r.items.length, newestH: ds.length ? +((Date.now() - Math.max(...ds)) / 36e5).toFixed(1) : null, sample: r.items.slice(0, 2).map((x) => x.title) });
    }
    if (url.pathname === "/api/news") {
      // Every reload gets the latest: a copy under a minute old is served as is; an older one is refreshed now, and
      // served only if the refresh takes over 3 seconds (the refresh then finishes in the background).
      const cache = caches.default, key = new Request(url.toString() + (url.search ? "&" : "?") + "v=10");
      // Test copy only (MEM_TEST set in wrangler.test.toml): &drop=N removes the feed's first N stories, as if they had fallen off it.
      const live = async () => { const b = await news(url), n = env.MEM_TEST ? Number(url.searchParams.get("drop")) || 0 : 0; if (n) b.items = b.items.slice(n); return b; };
      const refresh = async () => { const body = JSON.stringify(await remember(env, url, await live())); await cache.put(key, new Response(body, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=86400", "x-at": String(Date.now()) } })); return body; };
      const out = (body, old) => new Response(body, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...(old ? { "x-pulse-stale": "1" } : {}) } });
      const hit = await cache.match(key);
      if (hit && Date.now() - Number(hit.headers.get("x-at") || 0) < 60e3) return out(hit.body);
      if (!QUICK_LIVE) {
        if (hit) { const stale = await hit.text(), fresh = refresh().catch(() => null); ctx.waitUntil(fresh); return out((await Promise.race([fresh, new Promise((r) => setTimeout(r, 3000))])) || stale); }
        return out(await refresh());
      }
      const kk = key.url;
      let fresh = INFLIGHT.get(kk);
      if (!fresh) { fresh = refresh().catch(() => null).finally(() => INFLIGHT.delete(kk)); INFLIGHT.set(kk, fresh); }
      ctx.waitUntil(fresh);
      const old = hit ? hit.text().then((body) => ({ at: Number(hit.headers.get("x-at") || 0), body })) : peekMem(env, url);
      const o = await old;
      if (o && Date.now() - o.at < QUICK_AGE) return out(o.body, true);
      const quick = await Promise.race([fresh, new Promise((r) => setTimeout(r, QUICK_MS))]);
      if (quick) return out(quick);
      if (o) return out(o.body, true);
      const body = await fresh; if (body) return out(body);
      return new Response(JSON.stringify({ error: "unavailable" }), { status: 502, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
    }
    if (url.pathname === "/api/summary") {
      const u = url.searchParams.get("u") || "";
      let host = ""; try { host = new URL(u).hostname; } catch (e) {}
      if (!/^https:\/\//.test(u) || !OK_HOSTS.test(host)) return json({ error: "source not allowed" }, 60);
      const cache = caches.default, key = new Request("https://pulse-cache/summary/v2?u=" + encodeURIComponent(u));
      const hit = await cache.match(key); if (hit) return hit;
      let res; try { res = await summarise(env, u, (url.searchParams.get("t") || "").slice(0, 300), (url.searchParams.get("d") || "").slice(0, 600)); } catch (e) { res = { error: "summary failed" }; }
      const resp = json(res, res.error ? 60 : res.full ? 7 * 86400 : 3600);
      if (!res.error) ctx.waitUntil(cache.put(key, resp.clone()));
      return resp;
    }
    // Link preview picture for WhatsApp, iMessage, Facebook, X (1200×630).
    if (url.pathname === "/og.jpg") return new Response(OG, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=86400" } });
    if (ICONS[url.pathname]) return new Response(ICONS[url.pathname], { headers: { "content-type": "image/png", "cache-control": "public, max-age=604800" } });
    if (url.pathname === "/manifest.webmanifest") return new Response(MANIFEST, { headers: { "content-type": "application/manifest+json", "cache-control": "public, max-age=86400" } });
    if (url.pathname === "/sw.js") return new Response(SW.replace("__B__", BUILD), { headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-cache" } });
    if (url.pathname === "/api/build") return new Response(JSON.stringify({ b: BUILD }), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
    if (url.pathname === "/api/sources") return json(sources(), 3600);
    if (url.pathname === "/" || url.pathname === "/index.html")
      return new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
    return new Response("Not found", { status: 404 });
  },
};
