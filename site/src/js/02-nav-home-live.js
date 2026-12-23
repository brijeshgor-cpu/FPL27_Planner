  // ---------- routing: six tabs, each with sub-tabs ----------
  // Each sub-tab draws one of the original views (src) and then shows or hides its sections (show / hide rules:
  // "#id" or ".class" selectors, or a RegExp on the section heading). inject adds a section from another view.
  // The original view keeps running in full, so background saves and the learning loops work as before.
  const NAV = [
    { id: "home", name: "Home", q: "What do I need to know right now?", subs: [
      { id: "week", name: "This week", src: "overview", hideIn: [["#future", /^(Best targets by position|What the top 6 have)/]],
        fold: ["#gwStats", /^Your squad risk check/],
        inject: [{ id: "homePhase", before: ".kpis", html: () => `<div class="panel hp-panel" id="homePhase"><p class="empty">Checking where the gameweek is…</p></div>`, run: () => fillHomePhase() },
          { id: "homeJump", after: ".kpis", html: () => homeJumpHTML() },
          { id: "rankChart", after: "#homeJump", html: () => rankChartHTML() }] }] },
    { id: "gameweek", name: "Gameweek", q: "What should I do before the deadline?", subs: [
      { id: "decision", name: "Decision & team", src: "gw", hide: ["#gwXfers"],
        inject: [{ id: "capShort", after: ".adv", html: () => `<div class="panel" id="capShort"><div class="panel-head"><h3>GW${gwNext} captaincy shortlist</h3></div><p class="empty">Working out each player's chance of scoring…</p></div>`, run: () => renderCaptaincy() }] },
      { id: "transfers", name: "Transfers", src: "gw", show: [".ed-sum", "#gwXfers"], title: () => `GW${gwNext} transfers to make`,
        inject: [{ id: "xferPrice", after: "#gwXfers", html: () => `<div class="panel" id="xferPrice">${xferPriceHTML()}</div>` }] },
      { id: "planner", name: "Planner", src: "planner", hide: [/^Captain shortlist/, "#top10"], fold: ["#cmpPanel", "#stratPanel"],
        // Your GW priorities: moved here from Home, under the planner's tiles (owner, GW15)
        inject: [{ id: "homePri", after: ".plan-sum", html: () => `<div class="panel" id="homePri"><p class="empty">Working out your GW${gwNext} priorities…</p></div>`, run: () => fillHomePri() },
          // Your strategy: moved here from Train the model (owner, GW15)
          { id: "stratPanel", after: "#chipPlan", html: () => `<div class="panel" id="stratPanel">${strategyPanelHTML()}</div>`, run: () => { const r = () => { const sp = $("#stratPanel"); if (sp) { sp.innerHTML = strategyPanelHTML(); wireStrategy(sp, r); } }; const sp = $("#stratPanel"); if (sp) wireStrategy(sp, r); } }] },
      { id: "news", name: "Team news", src: "news", hide: ["#nwLearn"] }] },
    { id: "players", name: "Players", q: "Who's worth having?", subs: [
      { id: "predictions", name: "Predictions", src: "predict" },
      { id: "form", name: "On form", src: "form" },
      { id: "stats", name: "Opta stats", src: "opta" },
      { id: "leaders", name: "Stat leaders", src: "insights", show: ["#xgiTop", "#defTop", /^Goals vs expected/, /bonus points system/], title: "Stat leaders",
        inject: [{ id: "statIns", after: "top", html: () => `<div class="panel" id="statIns"><p class="empty">Reading the season's underlying numbers…</p></div>`, run: () => renderStatIns().catch(() => {}) }] },
      { id: "targets", name: "Value & prices", src: "insights", show: ["#valueChart", "#setPieces", "#priceWatch", "#minSec"], title: "Value, prices and minutes", fold: ["#minSec"] }] },
    { id: "fixtures", name: "Fixtures", q: "Which teams and matches should I target?", subs: [
      { id: "fixtures", name: "Fixtures", src: "fixtures", pre: () => { FXS.mode = "all"; }, hideSel: [".panel-head .pr-mode"] },
      { id: "compare", name: "Compare teams", src: "fixtures", pre: () => { FXS.mode = "compare"; }, hideSel: [".panel-head .pr-mode"], title: "Compare two teams" },
      { id: "form", name: "Form & clean sheets", src: "insights", show: ["#teamForm", "#csGrid"], title: "Team form and clean sheets" },
      { id: "odds", name: "Odds", src: "odds" },
      { id: "matches", name: "Matches", src: "matches" },
      { id: "rest", name: "Rest days", src: "rest" }] },
    { id: "league", name: "League", q: "How am I doing against my rivals?", subs: [
      { id: "standings", name: "Standings", src: "league", fold: [/^Gameweek winners/] },
      { id: "rivals", name: "Rivals", src: "league", fold: [/^Gameweek points/] },
      { id: "top", name: "Top managers", src: "insights", show: ["#t10moves"], title: "Top managers",
        inject: [{ id: "top10", after: "top", html: () => `<div class="panel" id="top10"><p class="empty">Loading the top 10's squads…</p></div>`, run: () => renderTop10(baseSquad().map((p) => p[0])) }] }] },
    { id: "season", name: "Season", q: "How are my decisions and the model doing?", subs: [
      { id: "review", name: "Review", src: "insights", show: ["#insSummary", "#adviceScore", "#trMade", "#capCost", "#luck", ".tbl-wrap"], title: "Season review", fold: ["#trMade", "#capCost", "#luck"] },
      { id: "history", name: "League history", src: "history" }] },
    // Model performance dashboard (Phase 2, GW15). On phones it shares the Season icon (bn), so the bottom bar keeps six items;
    // a Season | Model switch at the start of the sub-tabs moves between them.
    { id: "model", name: "Model", bn: "season", q: "How well is the model predicting, and is the experiment better?", subs: [
      { id: "overview", name: "Overview", src: "model" }, { id: "how", name: "How it works", src: "model" }, { id: "testing", name: "Testing", src: "model" }, { id: "predictions", name: "Predictions", src: "model" },
      { id: "decisions", name: "Decisions", src: "model" },
      { id: "learning", name: "Learning", src: "train", show: [".tr-top", "#learning"], title: "What the model has learned",
        inject: [{ id: "modelCheck", after: ".tr-top", html: () => `<div class="panel" id="modelCheck"><p class="empty">Adding up every player's projection…</p></div>`, run: () => renderModelCheck() },
          { id: "modelTune", after: "#modelCheck", html: () => `<div class="panel" id="modelTune">${modelTuneHTML()}</div>`, run: () => loadNotes().then(() => { const b = $("#modelTune"); if (b) b.innerHTML = modelTuneHTML(); }).catch(() => {}) },
          { id: "ovShadow", after: "#modelTune", html: () => (OVX() ? `<div class="panel" id="ovShadow">${ovShadowHTML()}</div>` : ""), run: () => { if (!OVX()) return; const p = OVP_P || (ovEnsure(), OVP_P); if (p) p.then(() => { const b = $("#ovShadow"); if (b) b.innerHTML = ovShadowHTML(); }); } },
          { id: "nwLearn", after: "#learning", html: () => `<div class="panel" id="nwLearn">${newsLearnHTML()}</div>`, run: () => (NCAL ? Promise.resolve() : loadNewsCal()).then(() => { const b = $("#nwLearn"); if (b) b.innerHTML = newsLearnHTML(); }).catch(() => {}) }] }, { id: "backlog", name: "Backlog & versions", src: "model" }] },
  ];
  // old addresses (bookmarks and links inside the site) go to the new home of each section
  const NAV_ALIAS = { overview: "home", gw: "gameweek-decision", news: "gameweek-news", planner: "gameweek-planner", analysis: "league-rivals",
    predict: "players-predictions", opta: "players-stats", insights: "season-review", matches: "fixtures-matches", train: "gameweek-planner", "season-train": "gameweek-planner", "season-learning": "model-learning", odds: "fixtures-odds",
    // Model tab, six sub-tabs merged into four (owner, GW15)
    "model-diagnostics": "model-predictions", "model-versions": "model-backlog" };
  const RENDER = () => ({ overview: renderOverview, gw: renderGw, news: renderNews, train: renderTrain, league: renderLeague, planner: renderPlanner,
    predict: renderPredict, form: renderForm, opta: renderOpta, insights: renderInsights, fixtures: renderFixtures, matches: renderMatches, odds: renderOdds, model: renderModel, history: renderHistory, rest: renderRest });
  let CUR = null, CUR_TAB = null, navObs = null;
  let OPEN_PID = null;
  const FOLD = new Set(store.get("fold", []));
  // One player page everywhere: anything with data-pid opens his Opta player page.
  function openPlayer(id) { const h = `#players-stats-${id}`; if (location.hash === h) route(); else location.hash = h; }
  document.addEventListener("click", (ev) => {
    const t = ev.target.closest("[data-pid]"); if (!t || ev.target.closest("a[href], button, input, select, label") && !t.matches("button, a")) return;
    ev.preventDefault(); openPlayer(+t.dataset.pid);
  });
  // Phones: the brand row hides while scrolling down and comes back on the way up, so tabs and sub-tabs stay in reach.
  // Phones: scrolling down hides the header's top row (search, deadline) and keeps the tab pills; scrolling up brings
  // it back. It needs 40px of travel in one direction before it switches, so iOS bounce and small jitters don't toggle it.
  { let anchor = 0, slim = false, lastY = scrollY;
    const topH = () => { const r = document.querySelector(".bar-inner"); document.documentElement.style.setProperty("--hdr-top", (r ? r.offsetHeight : 0) + "px"); };
    topH(); addEventListener("resize", topH);
    addEventListener("scroll", () => {
      const y = Math.max(0, scrollY), dir = y > lastY ? 1 : y < lastY ? -1 : 0; lastY = y;
      if (!dir) return;
      if (y < 80) { if (slim) { slim = false; document.body.classList.remove("hdr-slim"); } anchor = y; return; }
      if ((dir > 0 && slim) || (dir < 0 && !slim)) { anchor = y; return; }
      if (Math.abs(y - anchor) < 40) return;
      if (dir > 0 && !PHONE.matches) return;
      slim = dir > 0; if (slim) topH(); document.body.classList.toggle("hdr-slim", slim); anchor = y;
    }, { passive: true }); }
  // Player search in the header.
  function wireSearch() {
    const q = $("#psq"), r = $("#psr"); if (!q || q.dataset.w) return; q.dataset.w = 1;
    const nn = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    let hits = [], on = 0;
    const draw = () => {
      const v = nn(q.value.trim()); if (v.length < 2) { r.hidden = true; return; }
      const mine = new Set(baseSquad().map((p) => p[0]));
      hits = Object.values(E).map((e) => { const w = nn(e.web_name), f = nn(e.first_name + " " + e.second_name); const sc = w.startsWith(v) ? 3 : f.split(" ").some((x) => x.startsWith(v)) ? 2 : f.includes(v) || w.includes(v) ? 1 : 0; return { e, sc }; })
        .filter((x) => x.sc).sort((a, b) => b.sc - a.sc || b.e.total_points - a.e.total_points).slice(0, 8).map((x) => x.e);
      on = 0;
      r.innerHTML = hits.length ? hits.map((e, i) => `<button type="button" data-hit="${e.id}" class="${i === on ? "on" : ""}"><span><strong>${esc(e.web_name)}</strong>${mine.has(e.id) ? ' <span class="pill acc">Yours</span>' : ""}</span><small>${esc(T[e.team]?.short)} ${POSN(e)} · £${price(e.now_cost)}m · ${e.total_points} pts</small></button>`).join("") : `<div class="none">No player matches “${esc(q.value)}”.</div>`;
      // On phones the list is pinned to the screen edges under the search box, so it never runs off the side.
      r.style.top = PHONE.matches ? `${Math.round(q.getBoundingClientRect().bottom + 6)}px` : "";
      r.hidden = false;
      r.querySelectorAll("[data-hit]").forEach((b) => b.addEventListener("mousedown", (ev) => { ev.preventDefault(); go(+b.dataset.hit); }));
    };
    const go = (id) => { q.value = ""; r.hidden = true; q.blur(); openPlayer(id); };
    q.addEventListener("input", draw);
    q.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") { q.value = ""; r.hidden = true; return; }
      if (!hits.length || r.hidden) return;
      if (ev.key === "ArrowDown" || ev.key === "ArrowUp") { ev.preventDefault(); on = (on + (ev.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length; r.querySelectorAll("[data-hit]").forEach((b, i) => b.classList.toggle("on", i === on)); }
      if (ev.key === "Enter") { ev.preventDefault(); go(hits[on].id); }
    });
    q.addEventListener("blur", () => setTimeout(() => (r.hidden = true), 150));
  }
  function route() {
    let h = (location.hash || "#home").slice(1); h = NAV_ALIAS[h] || h;
    const [tid, sid, pid] = h.split("-");
    OPEN_PID = tid === "players" && sid === "stats" && +pid ? +pid : null;
    const tab = NAV.find((t) => t.id === tid) || NAV[0];
    const sub = tab.subs.find((x) => x.id === sid) || tab.subs.find((x) => x.id === store.get("sub:" + tab.id, "")) || tab.subs[0];
    store.set("sub:" + tab.id, sub.id);
    CUR = sub; CUR_TAB = tab; view = sub.src;
    // The player search lives on the Players tab only (owner, GW15).
    document.body.classList.toggle("tab-players", tab.id === "players"); if (tab.id !== "players") { const q = $("#psq"), r = $("#psr"); if (q) q.value = ""; if (r) r.hidden = true; }
    document.querySelectorAll(".tabs a, .bnav a").forEach((a) => { if (a.dataset.t === (a.closest(".bnav") && tab.bn ? tab.bn : tab.id)) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    const pair = tab.id === "season" || tab.id === "model" ? `<span class="sn-pair"><a href="#season" ${tab.id === "season" ? 'aria-current="page"' : ""}>Season</a><a href="#model" ${tab.id === "model" ? 'aria-current="page"' : ""}>Model</a></span>` : "";
    $("#subnav").innerHTML = tab.subs.length > 1 ? `<div class="sn-pills" role="navigation" aria-label="${esc(tab.name)} sections">${pair}${tab.subs.map((x) => `<a href="#${tab.id}-${x.id}" ${x === sub ? 'aria-current="page"' : ""}>${esc(x.name)}</a>`).join("")}</div><p class="sn-q">${esc(tab.q)}</p>` : `<p class="sn-q">${esc(tab.q)}</p>`;
    const act = $("#subnav .sn-pills a[aria-current]"); if (act) { const box = act.parentElement; box.scrollLeft = act.offsetLeft - (box.clientWidth - act.offsetWidth) / 2; }
    document.body.classList.remove("hdr-slim");
    if (sub.pre) sub.pre();
    if (!navObs) { let q = false; navObs = new MutationObserver(() => { if (q) return; q = true; requestAnimationFrame(() => { q = false; applyNav(); }); }); navObs.observe($("#app"), { childList: true, subtree: true }); }
    RENDER()[sub.src]();
    applyNav();
  }
  // Show or hide each section of the drawn view for the current sub-tab, and add sections from other views.
  function applyNav() {
    const S = CUR, sec = $("#app > section.view"); if (!S || !sec) return;
    if (S.title) { const t = typeof S.title === "function" ? S.title() : S.title, h = sec.querySelector(":scope > .panel-head h2"); if (h && h.textContent !== t) h.textContent = t; }
    (S.inject || []).forEach((j) => {
      if (document.getElementById(j.id)) return;
      const at = j.before ? sec.querySelector(j.before) : j.after === "top" ? sec.querySelector(":scope > .panel-head") : sec.querySelector(j.after); if (!at) return;
      at.insertAdjacentHTML(j.before ? "beforebegin" : "afterend", j.html()); if (j.run) Promise.resolve().then(j.run).catch(() => {});
    });
    const head = (el) => { const h = el.matches("h2, h3, summary") ? el : el.querySelector("h2, h3, summary"); return h ? h.textContent.trim() : ""; };
    const hit = (el, list) => list.some((r) => (typeof r === "string" ? el.matches(r) : r.test(head(el))));
    const injected = new Set((S.inject || []).map((j) => j.id));
    let prevKept = true;
    [...sec.children].forEach((c, i) => {
      const parts = c.matches(".grid-2, .ed-grid") && !(S.show || []).some((r) => typeof r === "string" && c.matches(r)) ? [...c.children] : [c];
      let any = false;
      parts.forEach((b) => {
        let keep;
        if (i === 0 && b === c && c.matches(".panel-head")) keep = true;
        else if (b.matches("p.fresh, p.empty, .err, p.tbl-desc")) keep = true;
        else if (b.matches("p.note, p.lede")) keep = prevKept;
        else if (injected.has(b.id)) keep = true;
        else if (S.show) keep = hit(b, S.show);
        else keep = !(S.hide && hit(b, S.hide));
        b.classList.toggle("nv-off", !keep); any = any || keep;
        if (!b.matches("p.note, p.lede, p.fresh")) prevKept = keep;
      });
      if (parts.length > 1 || parts[0] !== c) c.classList.toggle("nv-off", !any);
    });
    (S.hideSel || []).forEach((q) => sec.querySelectorAll(q).forEach((x) => x.classList.add("nv-off")));
    // Long reference sections start folded to their heading; Show opens them (remembered on this device).
    (S.fold || []).forEach((r) => {
      const cands = typeof r === "string" ? [...sec.querySelectorAll(r)] : [...sec.querySelectorAll(".panel")].filter((pn) => { const h = pn.querySelector(":scope > .panel-head h2, :scope > .panel-head h3"); return h && r.test(h.textContent.trim()); });
      cands.forEach((pn) => {
        const hd = pn.querySelector(":scope > .panel-head"); if (!hd) return;
        const key = S.id + ":" + (pn.id || (hd.querySelector("h2, h3") || hd).textContent.trim().slice(0, 40)), open = FOLD.has(key);
        pn.classList.add("nv-fold"); pn.classList.toggle("open", open);
        let b = hd.querySelector(":scope > .fold-btn");
        if (!b) { b = document.createElement("button"); b.type = "button"; b.className = "fold-btn"; hd.appendChild(b);
          b.addEventListener("click", () => { if (FOLD.has(key)) FOLD.delete(key); else FOLD.add(key); store.set("fold", [...FOLD]); applyNav(); }); }
        const txt = open ? "Hide" : "Show"; if (b.textContent !== txt) b.textContent = txt;
      });
    });
    (S.hideIn || []).forEach(([scope, re]) => { const sc = sec.querySelector(scope); if (!sc) return;
      sc.querySelectorAll("h2, h3").forEach((h) => { if (!re.test(h.textContent.trim())) return; const pnl = h.closest(".panel"); if (pnl && pnl !== sc && sc.contains(pnl)) pnl.classList.add("nv-off"); }); });
    tblDesc(sec);
    sec.querySelectorAll(":scope > p.tbl-desc").forEach((p) => p.classList.toggle("nv-off", !p.nextElementSibling || p.nextElementSibling.classList.contains("nv-off")));
    compactRows(sec);
  }
  // ---------- Table descriptions (owner, GW16): every table says what one row is, where the numbers come from, the period
  // and how to read the key columns, in a visible line under its heading (not a tooltip: phones have no hover and compact
  // rows hide the headers). h: heading RegExp (panel-head h2/h3 or a details summary); s: a table selector when the table
  // has no heading of its own. l: the label(s) for what drives the numbers.
  const TBL_DESC = [
    // Gameweek → Planner
    { h: /^Squad$/, l: ["Fact"], d: () => `One row per player in the squad you're planning with (your FPL team plus any moves you've added). Price, sale price and price change are FPL's; Starts, Mins, xG, xA and xGI are season totals from FPL's Opta data; FPL xPts is FPL's own expected points for GW${gwNext}.` },
    { h: /^Players to target/, l: ["Fact", "Projection"], d: () => `The strongest players you don't own, by position, ranked by the model's projected points over the next 5 gameweeks (Proj). xG, xA, xGI, saves and defensive contributions are per 90 minutes this season; Next 5 shows the fixtures coloured by FPL difficulty (green easy, red hard); Why gives the reason he stands out.` },
    // Players
    { h: /^On form now$/, l: ["Fact", "Projection"], d: () => `Players you don't own who started 2+ of their club's last 3 gameweeks and averaged 5+ points. Last 3 and Returns are their points and goals/assists in those games; xGI is the expected goals + assists behind them, to show whether the form is backed; Next 3 is fixture difficulty; xP 5 GWs is the model's projection; League own is how many in your league have him; Verdict is the buy call.` },
    { s: "#osTable table.os-tbl, #osTable > .tbl-wrap table", l: ["Fact"], d: () => `One row per player (or club, with Teams), summed over the gameweeks, venue and fixture filters you've set, from FPL's Opta match data. Switch Total, Per app, Per start or Per 90 to compare players with different minutes; tap a column header to sort and a row to open the player.` },
    { h: /^Goals vs expected goals/, l: ["Fact"], d: () => `Midfielders and forwards with ${minMins()}+ minutes this season. Goals is what they scored; xG is what their chances were worth (Opta's expected goals, penalties included); Gap is goals minus xG. A big positive gap tends to cool off; a big negative gap often turns into goals. Ownership shows who in FPL and in your league has them.` },
    // Fixtures
    { h: /^Your players' fixtures/, l: ["Fact"], d: () => `One row per player in your squad. Each cell is his club's opponent that gameweek (H home, A away), coloured by FPL's difficulty rating from 1 (easiest, green) to 5 (hardest, red); Avg FDR is the average over the range.` },
    { h: /^Rotation$/, l: ["Fact"], d: () => `One row per club you pick above. Each cell is that gameweek's opponent, coloured by FPL difficulty (1 easy, 5 hard); the highlighted cell is the easier fixture of the two that week, the one to start if you own a player from each club. Avg FDR is the average over the range.` },
    { s: "#teamCompare table", l: ["Fact"], d: () => `The two clubs side by side this season, from FPL results and its Opta data: results, goals, expected goals for and against, clean sheets and defensive actions, then the next gameweek's odds and fixtures.` },
    { h: /^Clean sheet chances, next 5/, l: ["Projection"], d: () => `Each cell is that club's chance of keeping a clean sheet in the gameweek. GW${gwNext} uses the bookmakers' odds (margin removed); later weeks blend the club's recent expected goals against with the opponent's recent expected goals for, adjusted for home and away. Avg is the average over the 5 weeks; best defensive run first.` },
    { h: /^Market projected goals/, l: ["Projection"], d: () => `One row per player with anytime-goalscorer odds for GW${gwNext}, from the bookmakers with their margin removed. prGOALS: his expected goals in the match. 1+: his chance to score if he starts. Share: his part of his team's expected goals. Start: the model's chance he starts. With minutes: the market chance combined with that start chance. Model: FC27's own chance to score, for comparison.` },
    { h: /^Full result odds/, l: ["Projection"], d: () => `One row per GW${gwNext} match from the latest bookmaker odds, margin removed: the chance of a home win, draw or away win, each side's clean sheet chance and each side's chance to score.` },
    // League
    { h: /: standings$/, l: ["Fact"], d: () => `One row per manager in the league, from FPL. GW${gwCur} is their latest gameweek score and Total their season total; vs You is the gap to you; Captain is their armband, Chips the chips used this half, Hits the points spent on extra transfers and Bench pts the points left on their bench. On phones the last column switches between these.` },
    { h: /^Who can make big moves/, l: ["Fact", "Estimate"], d: () => `One row per manager: how much they can change before the next deadline. Free transfers are estimated from their public history (FPL hides moves until the deadline); Bank, Value and Hits are from FPL; Chips left are the chips still to play this half; Watch flags 3+ free transfers, £5m+ in the bank, or a Bench Boost or Wildcard still in hand.` },
    { h: /^Players your rivals rely on/, l: ["Projection"], d: () => `One row per player the managers around you start and you don't. Started by: which of them start him. GW${gwNext} xP: the model's projection. Their EO: their average multiplier for him (a captain counts double). Swing: the points that group gains on you on average if he scores his projection. Buy check: whether he passes the site's buy safety check (fit, a regular starter, 45+ minutes last match).` },
    { h: /^Head to head$/, l: ["Fact"], d: () => `You against the rival you pick, from FPL: league position, points, average and best and worst gameweeks, overall rank, squad value and bank, transfers and points lost to hits. Difference is your number minus theirs (green where you're ahead).` },
    { h: /^Chips$/, s0: ".h2h", l: ["Fact"], d: () => `Each FPL chip for you and the rival: the gameweek it was played, or still available this half.` },
    { h: /^Your players: top-10 ownership/, l: ["Fact", "Projection"], d: () => `One row per player in your squad after your planned transfers: how many of the league's top 10 own him, and the model's projected points for GW${gwNext}. Low ownership on a strong projection is an edge; high ownership is cover.` },
    { h: /^Players they have that you don't/, l: ["Fact", "Projection"], d: () => `Players owned by 2 or more of the league's top 10 that you don't have (tick the box to include those only one owns). Owned by: how many of the 10. GW${gwNext}: his fixture. Proj: the model's projected points. FPL xP: FPL's own expected points.` },
    { h: /^What the top 10 bought and sold/, l: ["Fact"], d: () => `The transfers the league's top 10 made for the gameweek, from FPL: the most bought and sold players first, then one row per manager with their moves in and out and any hit taken.` },
    // Season
    { s: "table.ins-tbl", l: ["Fact"], d: () => `One row per finished gameweek, from FPL: the player most captained across all of FPL and what he scored, the gameweek's top scorer, how many managers in your league owned and captained them, and what you did.` },
    { h: /^Season by season$/, l: ["Fact"], d: () => `One row per season for the manager you choose: their finish among today's league members (FPL keeps no past league tables, so earlier seasons are rebuilt and former members are missing), their points, the gap to that season's winner and their overall rank.` },
    { h: /^Past winners$/, l: ["Fact"], d: () => `One row per season: the league winner among today's members, their points and winning margin, the runner-up, how many managers played that season, and where you finished.` },
    { h: /^All-time table$/, l: ["Fact"], d: () => `One row per manager across every season they've played: titles, top-3 and top-6 (paid) finishes, best finish, and average finish as a share of the league (lower is better), so different league sizes compare fairly.` },
    { h: /^Chip plan/, l: ["Projection"], d: () => `One row per chip you still have; each cell is the points the model expects that chip to add in that gameweek. Bench Boost: your bench's projected points. Triple Captain: your best captain's projection. Free Hit: the best one-week squad you could afford minus your best XI. Wildcard: the best 5-week squad minus yours, less 2 a week. The ticked week is the best plan (one chip a week).` },
    { h: /^Penalty and set-piece takers/, l: ["Fact"], d: () => `One row per club, from FPL's set-piece order: the first- and second-choice penalty takers, and who takes corners and indirect free kicks, and direct free kicks. A first-choice penalty taker earns extra expected points the model adds.` },
    // Model
    { h: /^Settings tuned on past gameweeks/, l: ["Backtest"], d: () => `One row per setting the model learns: its old value, the value that predicted best when every past start was replayed using only earlier matches, and what it does. Re-run after each finished gameweek.` },
    { h: /^How the start calls did/, l: ["Fact"], d: () => `One row per kind of start call (from news, FPL's flag or the model) and band of predicted chance: how many calls, the average chance given, how often those players actually started, and the gap between the two (Off by). Close to zero means the calls are well calibrated.` },
    { h: /^Model improvement backlog/, l: ["Fact"], d: () => `One row per proposed improvement to the model: its priority, where it stands, its score for impact, confidence, frequency and complexity (I · C · F · X, each 1–5), and the latest evidence for or against it.` },
    { h: /^Model comparison$/, l: ["Backtest"], d: () => `One row per accuracy measure, for each model making the same predictions with only the data available before each deadline. Lower is better for errors; the last columns are the differences between models with a 90% interval.` },
    { h: /^Nested intervals/, l: ["Backtest"], d: () => `The same differences between models, with intervals that resample gameweeks and then clubs within each gameweek, so a club-wide shock (a red card, a thrashing) widens them. If an interval excludes zero, the difference is real.` },
    { h: /^Bias and sample by position/, l: ["Backtest"], d: () => `For each model and position: how many players were scored (n) and the bias, projected minus actual points (above zero means the model projects too high).` },
    { h: /^Gameweek by gameweek$/, l: ["Backtest"], d: () => `One row per gameweek in the test: how many players were scored and each model's error, bias and ranking accuracy (or, for decisions, the points each model's choices scored that week).` },
    { h: /^Paired differences$/, l: ["Backtest"], d: () => `One row per pair of models deciding on the same squad: the points per gameweek one gains over the other for the line-up, the armband and transfers, with a 90% interval and the weeks won and lost.` },
    { h: /^Risk and uncertainty$/, l: ["Backtest"], d: () => `One row per model: how much its results swing from week to week (SD), its worst line-up week, its worst transfer and its worst regret (points behind the best choice it could have made).` },
    { h: /^Mini-league chances$/, l: ["Simulated"], d: () => `One row per model: your chances of winning the league, finishing top 3 and top 6 (the paid places), and your average finish, from 8,000 simulated seasons to GW38.` },
    { h: /^Registered models$/, l: ["Fact"], d: () => `One row per frozen model version: whether it's live, in shadow or experimental, what it changes, how many prediction snapshots it has and its build hash.` },
  ];
  function tblDesc(sec) {
    const labH = (l) => `<span class="lab ${{ Fact: "lab-fact", Projection: "lab-proj" }[l] || "lab-asm"}">${l}</span>`;
    const put = (at, t) => { const nx = at.nextElementSibling; if (nx && nx.classList.contains("tbl-desc")) return;
      let txt; try { txt = t.d(); } catch { return; }
      at.insertAdjacentHTML("afterend", html(t, txt)); };
    const html = (t, txt) => `<p class="tbl-desc">${(t.l || []).map(labH).join(" ")} ${esc(txt)}</p>`;
    TBL_DESC.forEach((t) => {
      if (t.h) sec.querySelectorAll(".panel-head h2, .panel-head h3, details > summary").forEach((h) => {
        if (!t.h.test(h.textContent.trim())) return;
        const at = h.matches("summary") ? h : h.closest(".panel-head");
        const box = at.parentElement; if (!box || !box.querySelector("table")) return;
        if (t.s0 && !box.parentElement?.querySelector(t.s0)) return;
        put(at, t);
      });
      else sec.querySelectorAll(t.s).forEach((tb) => { const w = tb.closest(".tbl-wrap") || tb, pv = w.previousElementSibling;
        if (pv && pv.classList.contains("tbl-desc")) return;
        let txt; try { txt = t.d(); } catch { return; }
        w.insertAdjacentHTML("beforebegin", html(t, txt)); });
    });
  }
  // Phones: big tables become two-line rows (name; team, position, price, next 3 fixtures; the sorted value and a
  // start-chance dot). A table opts in with class "cmpct" and data-cl (the value's label); each row carries
  // data-pid and data-cv. Tapping a row opens the player page. Desktop and iPad keep the full table.
  const PHONE = window.matchMedia("(max-width: 700px)");
  PHONE.addEventListener?.("change", () => applyNav());
  function compactRows(root) {
    if (!PHONE.matches) return;
    root.querySelectorAll(".cmpct").forEach((c) => {
      const pidOf = (x) => x.dataset.cid || x.dataset.pid, items = [...c.querySelectorAll("[data-cv]")].filter(pidOf), sig = items.map((x) => pidOf(x) + ":" + x.dataset.cv).join(",");
      const nx = c.nextElementSibling;
      if (nx && nx.classList.contains("crows") && nx.dataset.sig === sig) return;
      if (nx && nx.classList.contains("crows")) nx.remove();
      const lbl = c.dataset.cl || "";
      const html = items.map((x) => {
        const e = E[+pidOf(x)]; if (!e) return "";
        const mine = x.matches(".mine, .me") || x.dataset.mine === "1";
        let dot = ""; try { const p = minutesProfile(e).pStart; dot = `<i class="sdot ${p >= 0.75 ? "g" : p >= 0.45 ? "o" : "r"}" title="Start chance ${pct(p)}"></i>`; } catch (er) { /* no profile */ }
        const tiles = [0, 1, 2].map((k) => { const fx = (teamFx[e.team] || {})[gwNext + k] || []; return fx.length ? `<span class="ct fdr${Math.max(...fx.map((f) => f.fdr))}">${fx.map((f) => (f.home ? tShort(f.opp).toUpperCase() : tShort(f.opp).toLowerCase()).slice(0, 3)).join("+")}</span>` : `<span class="ct x-bl">–</span>`; }).join("");
        return `<div class="crow ${mine ? "mine" : ""}" data-pid="${e.id}" role="link" tabindex="0"><span class="crow-a"><b>${esc(e.web_name)}${x.dataset.rk ? ` <small class="note">#${x.dataset.rk}</small>` : ""}</b><small>${tShort(e.team)} · ${POSN(e)} · £${price(e.now_cost)}m <span class="cts" title="Next 3 fixtures: capitals at home, lower case away">${tiles}</span></small></span><span class="crow-v"><b>${esc(x.dataset.cv)}</b><small>${dot}${esc(x.dataset.cl || lbl)}</small></span></div>`;
      }).join("");
      c.insertAdjacentHTML("afterend", `<div class="crows" data-sig="${esc(sig)}">${html}</div>`);
    });
  }
  // ---------- Light or dark: Auto (follows the device), Light or Dark, remembered on this device ----------
  const THEME_ICON = {
    auto: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/></svg>',
    light: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="currentColor"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></g></svg>',
    dark: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="currentColor"/></svg>' };
  const THEME_NAME = { auto: "Auto (follows your device)", light: "Light", dark: "Dark" };
  function applyTheme(t) {
    if (t === "auto") document.documentElement.removeAttribute("data-theme"); else document.documentElement.setAttribute("data-theme", t);
    const b = $("#themeBtn"); if (b) { b.innerHTML = THEME_ICON[t]; b.title = b.ariaLabel = `Colour theme: ${THEME_NAME[t]}. Tap to change`; }
  }
  function wireTheme() {
    applyTheme(store.get("theme", "auto"));
    $("#themeBtn")?.addEventListener("click", () => { const order = ["auto", "light", "dark"], t = order[(order.indexOf(store.get("theme", "auto")) + 1) % 3]; store.set("theme", t); applyTheme(t); });
  }
  // ---------- Home: your overall rank, gameweek by gameweek ----------
  function rankChartHTML() {
    const h = (myM.history || []).filter((r) => r[6] > 0).map((r) => ({ g: r[0], r: r[6], pts: r[1] - r[4] }));
    if (h.length < 2) return "";
    const W = 640, H = 190, L = 58, Rm = 16, T = 16, B = 28, lo = Math.log10(Math.min(...h.map((x) => x.r)) * 0.8), hi = Math.log10(Math.max(...h.map((x) => x.r)) * 1.25);
    const X = (g) => L + ((g - h[0].g) / Math.max(1, h[h.length - 1].g - h[0].g)) * (W - L - Rm), Y = (r) => T + ((Math.log10(r) - lo) / (hi - lo)) * (H - T - B);
    const ticks = []; for (let e = Math.floor(lo); e <= Math.ceil(hi); e++) [1, 2, 5].forEach((m) => { const v = m * 10 ** e; if (Math.log10(v) >= lo && Math.log10(v) <= hi) ticks.push(v); });
    const short = (v) => (v >= 1e6 ? (v / 1e6).toFixed(v % 1e6 ? 1 : 0) + "m" : v >= 1e3 ? Math.round(v / 1e3) + "k" : String(v));
    const best = h.reduce((a, x) => (x.r < a.r ? x : a)), now = h[h.length - 1], prev = h[h.length - 2], mv = prev.r - now.r;
    const ev = D.events.find((e) => e.id === now.g), live = ev && !ev.finished;
    const path = h.map((x, i) => `${i ? "L" : "M"}${X(x.g).toFixed(1)},${Y(x.r).toFixed(1)}`).join("");
    const svg = `<svg viewBox="0 0 ${W} ${H}" class="rk-svg" role="img" aria-label="Overall rank by gameweek">
      ${ticks.map((v) => `<line x1="${L}" x2="${W - Rm}" y1="${Y(v)}" y2="${Y(v)}" class="rk-grid"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end" class="rk-ax">${short(v)}</text>`).join("")}
      ${h.map((x) => `<text x="${X(x.g)}" y="${H - 8}" text-anchor="middle" class="rk-ax">${x.g}</text>`).join("")}
      <path d="${path} L${X(now.g)},${H - B} L${X(h[0].g)},${H - B} Z" class="rk-area"/><path d="${path}" class="rk-line"/>
      ${h.map((x) => `<circle cx="${X(x.g)}" cy="${Y(x.r)}" r="${x === now ? 5 : 3}" class="rk-dot ${x === now ? "now" : ""}"><title>GW${x.g}: ${fmt(x.r)} (${x.pts} pts)</title></circle>`).join("")}
    </svg>`;
    return `<div class="panel" id="rankChart"><div class="panel-head"><h2>Overall rank</h2><span class="note">${fmt(now.r)}${live ? " (live)" : ""} · <span class="${mv > 0 ? "up" : mv < 0 ? "down" : ""}">${mv > 0 ? "▲ " + fmt(mv) : mv < 0 ? "▼ " + fmt(-mv) : "no change"}</span> since GW${prev.g} · best ${fmt(best.r)} in GW${best.g}</span></div>${svg}
      <p class="note">Higher is better; the scale is logarithmic, so a climb from 200k to 100k looks as big as one from 20k to 10k. Points are after hits.</p></div>`;
  }
  // ---------- Season → Learning: do the model's numbers still add up? ----------
  // Every player's GW projection added together should match what FPL players really score in a gameweek, per match
  // played. Far off means the calibration has drifted (the GW12 check found 81 projected against 56 for a squad).
  async function renderModelCheck() {
    const box = $("#modelCheck"); if (!box) return;
    const fin = D.events.filter((e) => e.finished).map((e) => e.id).slice(-3);
    const nFx = (g) => D.fixtures.filter((f) => f[1] === g).length;
    const act = [];
    for (const g of fin) { try { const r = await fetch(`api/gwstats/${g}`); if (!r.ok) continue; const j = await r.json(); const by = { 1: 0, 2: 0, 3: 0, 4: 0 }; let t = 0; Object.entries(j.els || {}).forEach(([id, v]) => { t += v[OI.PTS]; if (E[id]) by[E[id].element_type] += v[OI.PTS]; }); act.push({ g, t, by, n: nFx(g) }); } catch (e) { /* skip */ } }
    if (!document.body.contains(box)) return;
    const proj = { 1: 0, 2: 0, 3: 0, 4: 0 }; let pt = 0; Object.values(E).forEach((e) => { const v = gp1(e); pt += v; proj[e.element_type] += v; });
    const nNext = nFx(gwNext) || 10;
    if (!act.length) { box.innerHTML = `<div class="panel-head"><h2>Model check</h2></div><p class="note">Needs finished gameweeks from the live site.</p>`; return; }
    const aPer = act.reduce((a, x) => a + x.t / x.n, 0) / act.length, pPer = pt / nNext, ratio = pPer / aPer;
    const ok = ratio >= 0.85 && ratio <= 1.15, POS = { 1: "Goalkeepers", 2: "Defenders", 3: "Midfielders", 4: "Forwards" };
    const rows = [1, 2, 3, 4].map((t) => { const a = act.reduce((s0, x) => s0 + x.by[t] / x.n, 0) / act.length, pp = proj[t] / nNext, r0 = pp / a; return `<tr><td>${POS[t]}</td><td class="n">${(pp * nNext).toFixed(0)}</td><td class="n">${(a * nNext).toFixed(0)}</td><td class="n ${r0 < 0.8 || r0 > 1.2 ? "down" : ""}"><strong>${Math.round(r0 * 100)}%</strong></td></tr>`; }).join("");
    box.innerHTML = `<div class="panel-head"><h2>Model check: do the numbers add up?</h2><span class="note">Every player's GW${gwNext} projection added together, against what was really scored</span></div>
      <ul class="insights">${insLi(ok ? "good" : "bad", ok ? `The projections add up: ${Math.round(ratio * 100)}% of real scoring` : `The projections are ${ratio > 1 ? "too high" : "too low"}: ${Math.round(ratio * 100)}% of real scoring`, "Projection",
        `All players together project ${pt.toFixed(0)} points for GW${gwNext} (${nNext} matches), ${pPer.toFixed(1)} a match. Over GW${act.map((x) => x.g).join(", GW")}, FPL players really scored ${aPer.toFixed(1)} a match (${act.map((x) => `GW${x.g} ${x.t}`).join(", ")}). ${ok ? "Within 15%, so captain, transfer and bench calls stand on a sound scale." : "More than 15% out: every projection on the site is off by about that much, so compare players with each other, not with an absolute target, until it's recalibrated."}`,
        "projections cover the players likely to play; a gameweek with many red cards, penalties or own goals scores differently.")}</ul>
      <div class="tbl-wrap"><table class="cards-sm"><thead><tr><th>Position</th><th class="n">Projected GW${gwNext}</th><th class="n">Real (average, same number of matches)</th><th class="n">Projected vs real</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="note">Within 85–115% is healthy. A position far out on its own points to that part of the model (clean sheets for defenders and keepers, goals and assists for attackers).</p>`;
  }
  // ---------- Home changes with the gameweek: deadline checklist, live gameweek, or planning ----------
  function gwPhase() {
    const now = Date.now(), nx = D.events.find((e) => e.id === gwNext), cur = D.events.find((e) => e.id === gwCur);
    const dl = nx ? Date.parse(nx.deadline) : 0;
    if (dl > now && dl - now <= 24 * 3600e3) return "deadline";
    if (cur && Date.parse(cur.deadline) <= now && !cur.finished) return "live";
    return "plan";
  }
  let LIVE_TIMER = 0;
  async function fillHomePhase() {
    const box = $("#homePhase"); if (!box) return;
    const ph = gwPhase();
    box.classList.toggle("is-live", ph === "live");
    if (ph === "live") {
      const [lp, gs] = await Promise.all([leaguePicksFor(gwCur).catch(() => null), liveGwStats(gwCur)]);
      let g = gs;
      // Live refresh (owner, GW15): new FPL live stats every 90 seconds while Home is open and visible; a row whose
      // points went up flashes green.
      const draw = (flash) => {
        if (!document.body.contains(box)) return;
        const before = {}; if (flash) box.querySelectorAll("tr[data-en]").forEach((r) => (before[r.dataset.en] = +r.dataset.p));
        box.innerHTML = homeLiveHTML(lp, g); box.querySelector("#liveAll")?.addEventListener("click", () => { LIVE_ALL = !LIVE_ALL; draw(); });
        if (flash) box.querySelectorAll("tr[data-en]").forEach((r) => { if (before[r.dataset.en] != null && +r.dataset.p > before[r.dataset.en]) r.classList.add("flash"); });
        const st = box.querySelector(".lv-upd"); if (st) st.textContent = `· updated ${new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
      };
      draw();
      clearInterval(LIVE_TIMER);
      LIVE_TIMER = setInterval(async () => {
        if (!document.body.contains(box)) { clearInterval(LIVE_TIMER); return; }
        if (document.visibilityState !== "visible") return;
        const n = await liveGwStats(gwCur); if (n && n.els) { g = n; draw(true); }
      }, 90e3);
      return;
    }
    if (ph === "plan") { box.innerHTML = homePlanHTML(); return; }
    box.innerHTML = `<p class="empty">Checking your FPL team against the advice for GW${gwNext}…</p>`;
    if (OFF === undefined) await loadOfficial().catch(() => null);
    if (!GWE.eng) GWE.eng = await gwEngine().catch(() => null);
    GWE.diff = await planDiff(GWE.eng).catch(() => null);
    if (!document.body.contains(box)) return;
    drawChecklist(box);
  }
  // The checklist ticks itself from your FPL Pick Team (via the GW engine's advice) where it can; you tick the rest.
  function drawChecklist(box) {
    const eng = GWE.eng, A = eng ? eng.adv : [], key = "chk:" + gwNext, mine = store.get(key, {});
    const R = { bad: 3, warn: 2, "": 1, info: 1, good: 0 }, by = (sec) => A.filter((x) => x.sec === sec).sort((a, b) => (R[b.k] ?? 1) - (R[a.k] ?? 1));
    const strip = (h) => String(h || "").replace(/<[^>]+>/g, "");
    const rows = [];
    if (eng) {
      const risk = by("risk"), bad = risk.filter((x) => x.k === "bad" || x.k === "warn");
      rows.push(bad.length ? { id: "risk", st: bad[0].k === "bad" ? "bad" : "warn", t: bad[0].t + (bad.length > 1 ? ` (+${bad.length - 1} more)` : ""), d: bad[0].d, lab: bad[0].lab, href: "#gameweek-news", go: "Team news" }
        : { id: "risk", st: "ok", t: "Your XI is fit and starting", d: risk[0] ? risk[0].d : "", lab: "Projection" });
      const xi = by("xi")[0]; if (xi) rows.push({ id: "xi", st: xi.k === "good" ? "ok" : "warn", t: xi.t, d: xi.d, lab: xi.lab, href: "#gameweek-decision", go: "Decision & team" });
      const cap = A.find((x) => x.sec === "cap" && x.capId); if (cap) rows.push({ id: "cap", st: cap.k === "good" ? "ok" : "warn", t: cap.t, d: cap.d, lab: cap.lab, href: "#gameweek-decision", go: "Decision & team" });
      const bw = by("bench").filter((x) => x.k === "warn");
      rows.push(bw.length ? { id: "bench", st: "warn", t: bw[0].t, d: bw[0].d, lab: bw[0].lab, href: "#gameweek-decision", go: "Decision & team" } : { id: "bench", st: "ok", t: "Bench order is right", d: (by("bench")[0] || {}).d || "", lab: "Projection" });
      const made = OFF ? OFF.made || 0 : 0, acts = A.filter((x) => x.sec === "buy" && x.act), roll = A.find((x) => x.sec === "buy" && !x.act && !x.hold);
      rows.push(made ? { id: "xfer", st: "ok", t: `${made} transfer${made > 1 ? "s" : ""} made on FPL`, d: acts.length ? `The model would still add: ${strip(acts[0].t)}.` : "No further move adds enough to be worth it.", lab: "Fact" }
        : acts.length ? { id: "xfer", st: "warn", t: acts[0].t, d: acts[0].d, lab: acts[0].lab, href: "#gameweek-transfers", go: "Transfers" }
        : { id: "xfer", st: "ok", t: roll ? roll.t : "No transfer needed", d: roll ? roll.d : "", lab: roll ? roll.lab : "Projection" });
      const chip = by("chip"), use = chip.find((x) => x.k === "warn");
      rows.push(use ? { id: "chip", st: "warn", t: use.t, d: use.d, lab: use.lab, href: "#gameweek-decision", go: "Chips" } : { id: "chip", st: "ok", t: "No chip this week", d: chip.map((x) => strip(x.t)).join(" · "), lab: "Projection" });
    }
    // Deadline re-check: changes since the plan (planDiff), first in the list
    const df = GWE.diff;
    if (df) {
      const when = new Date(df.at).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", hour: "2-digit", minute: "2-digit" });
      const src = df.from === "seen" ? `the plan you marked as seen (${when})` : `the plan saved ${when}`;
      rows.unshift(df.items.length
        ? { id: "recheck", st: df.items.some((x) => x.k === "bad") ? "bad" : "warn", seen: true, lab: "Projection",
            t: `${df.items.length} change${df.items.length > 1 ? "s" : ""} since your plan`,
            d: `<ul class="rc-list">${df.items.map((x) => `<li class="rc-${x.k || "warn"}"><b>${x.t}</b> ${x.d}${x.go ? ` <a href="${x.go}">›</a>` : ""}</li>`).join("")}</ul><span class="note">Compared with ${src}. Tick when you've acted on it: the current plan becomes the reference.</span>` }
        : { id: "recheck", st: "ok", lab: "Projection", t: "No changes since your plan", d: `Captain, XI, transfers, bench and chips match ${src}, and no flags changed.` });
    }
    rows.unshift({ id: "news", st: "warn", manual: true, t: "Team news checked", d: "Read the press conferences and check \"Your players: will they start?\" for late doubts.", lab: "Assumption", href: "#gameweek-news", go: "Team news" });
    rows.forEach((r) => { if (r.st !== "ok" && !r.seen && mine[r.id]) { r.st = "ok"; r.you = true; } });
    const done = rows.filter((r) => r.st === "ok").length, n = rows.length, left = n - done, C = 2 * Math.PI * 26;
    navBadge(left);
    const ev = D.events.find((e) => e.id === gwNext), dl = ev ? new Date(ev.deadline).toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" }) : "";
    const tag = (r) => r.you ? `<span class="lab lab-fact">You checked</span>` : r.st === "bad" ? `<span class="lab hp-fix">Fix</span>` : r.st === "warn" ? `<span class="lab hp-chk">Check</span>` : `<span class="lab ${{ Fact: "lab-fact", Projection: "lab-proj", Assumption: "lab-asm" }[r.lab] || "lab-proj"}">${r.lab}</span>`;
    box.innerHTML = `<div class="hp-head"><svg class="hp-ring" viewBox="0 0 62 62" aria-hidden="true"><circle cx="31" cy="31" r="26" fill="none" stroke="var(--surface-2)" stroke-width="7"/><circle cx="31" cy="31" r="26" fill="none" stroke="var(--accent)" stroke-width="7" stroke-linecap="round" transform="rotate(-90 31 31)" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - done / n)).toFixed(1)}"/><text x="31" y="36" text-anchor="middle">${done}/${n}</text></svg>
      <div><h2>${left ? `Ready for GW${gwNext}?` : `All set for GW${gwNext}`}</h2><p class="note">${left ? `${left} thing${left > 1 ? "s" : ""} to check before the ${dl} deadline` : "Nothing left to check. Good luck!"}</p></div></div>
      <ul class="hp-list">${rows.map((r) => `<li class="hp-item ${r.st}"><button type="button" class="hp-tick" data-chk="${r.id}" aria-label="${r.st === "ok" ? "Done" : "Mark as checked"}" ${r.st === "ok" && !r.you ? "disabled" : ""}>✓</button>
        <div><div class="t">${r.t} ${tag(r)}</div>${r.d ? `<div class="d">${r.d}</div>` : ""}${r.st !== "ok" && r.href ? `<a class="hp-go" href="${r.href}">${r.go} →</a>` : ""}</div></li>`).join("")}</ul>
      <p class="note">${eng ? `Checked against your FPL Pick Team${OFF && OFF.fetched ? ` from ${new Date(OFF.fetched).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : ""}. Items tick themselves when your FPL team matches the advice; tick the rest once you've looked.` : "Your FPL team couldn't be loaded, so only the manual checks are shown."}</p>`;
    box.querySelectorAll("[data-chk]").forEach((b) => b.addEventListener("click", () => { if (b.dataset.chk === "recheck") { planSeen(); planDiff(GWE.eng).then((d) => { GWE.diff = d; drawChecklist(box); }).catch(() => {}); return; } const m = store.get(key, {}); m[b.dataset.chk] = !m[b.dataset.chk]; store.set(key, m); drawChecklist(box); }));
  }
  // During a gameweek: your points against the league, as FPL reports them.
  // ---------- Live gameweek: provisional bonus, automatic subs, vice-captain and hits ----------
  // FPL's league table lags during a gameweek, so each manager's score is rebuilt from their picks and FPL's live
  // player stats (/api/gwstats, with each fixture's status in fxs).
  async function liveGwStats(gw) { try { const r = await fetch(`api/gwstats/${gw}`, { cache: "no-store" }); return r.ok ? await r.json() : null; } catch (e) { return null; } }
  function liveEngine(gw, gs) {
    const fxs = {}; D.fixtures.filter((f) => f[1] === gw).forEach((f) => (fxs[f[0]] = { st: f[8], fin: f[7], bc: f[7] }));
    (gs && gs.fxs || []).forEach(([id, st, fin, bc]) => (fxs[id] = { st, fin, bc }));
    const tFx = {}; D.fixtures.filter((f) => f[1] === gw).forEach((f) => { (tFx[f[2]] ||= []).push(f[0]); (tFx[f[3]] ||= []).push(f[0]); });
    const els = (gs && gs.els) || {};
    // Provisional bonus: 3-2-1 on BPS (ties share, as FPL does), shown apart from the points (fixed GW15):
    // - only once a match is past the hour: 6 minutes in, a BPS of 4 had been worth 2 bonus points;
    // - never where FPL has already added it: once a match is provisionally finished its bonus stat is filled and is
    //   already in the players' points, so adding it again double-counted.
    const prov = {}, byFx = {}, fxMax = {}, fxB = {};
    Object.entries(els).forEach(([id, r]) => { const f = r[OI.FX] || []; if (f.length === 1) { (byFx[f[0]] ||= []).push([+id, r[OI.BPS]]); fxMax[f[0]] = Math.max(fxMax[f[0]] || 0, r[OI.M]); if (r[OI.B] > 0) fxB[f[0]] = 1; } });
    Object.entries(byFx).forEach(([fid, list]) => {
      const fx = fxs[fid]; if (!fx || !fx.st || fx.bc || fxB[fid] || (fxMax[fid] || 0) < 60) return;
      let given = 0;
      for (const v of [...new Set(list.map((x) => x[1]))].sort((a, b) => b - a)) {
        if (given >= 3) break; const award = 3 - given, grp = list.filter((x) => x[1] === v);
        grp.forEach(([id]) => (prov[id] = award)); given += grp.length;
      }
    });
    const mins = (id) => (els[id] ? els[id][OI.M] : 0), pts = (id) => (els[id] ? els[id][OI.PTS] : 0);
    const fxOf = (id) => tFx[E[id]?.team] || [];
    const done = (id) => fxOf(id).every((f) => fxs[f] && fxs[f].fin);
    const started = (id) => fxOf(id).some((f) => fxs[f] && fxs[f].st);
    const out = (id) => mins(id) === 0 && done(id);
    const typ = (id) => E[id]?.element_type || 0;
    function score(mgr) {
      const pk = (mgr.picks || []).map(([el, mult, vc]) => ({ el, mult, vc }));
      if (!pk.length) return null;
      const bb = mgr.chip === "bboost", subs = [];
      let xi = pk.slice(0, 11).map((p) => ({ ...p }));
      if (!bb) {
        const bench = pk.slice(11).map((p) => ({ ...p }));
        xi.forEach((p, k) => {
          if (!out(p.el)) return;
          for (const b of bench) {
            if (b.used || mins(b.el) === 0 || (typ(p.el) === 1) !== (typ(b.el) === 1)) continue;
            const c = [0, 0, 0, 0, 0]; xi.forEach((q, j) => c[typ(j === k ? b.el : q.el)]++);
            if (c[1] !== 1 || c[2] < 3 || c[3] < 2 || c[4] < 1) continue;
            b.used = true; subs.push([p.el, b.el]); xi[k] = { ...b }; break;
          }
        });
      }
      const counted = (bb ? pk.map((p) => ({ ...p })) : xi).map((p) => ({ ...p, m: 1 }));
      const cap = pk.find((p) => p.mult >= 2), vice = pk.find((p) => p.vc);
      const capOut = cap && out(cap.el), who = capOut ? vice : cap;
      const tgt = who && counted.find((p) => p.el === who.el);
      if (tgt && !(capOut && out(tgt.el))) tgt.m = cap ? cap.mult : 2;
      const bonus = counted.reduce((a, p) => a + (prov[p.el] || 0) * p.m, 0);
      const raw = counted.reduce((a, p) => a + pts(p.el) * p.m, 0);
      return { pts: raw - (mgr.cost || 0), raw, bonus, withB: raw + bonus - (mgr.cost || 0), hits: mgr.cost || 0, subs, left: counted.filter((p) => fxOf(p.el).length && !done(p.el)).length,
        playing: counted.filter((p) => started(p.el) && !done(p.el)).length, cap: tgt ? tgt.el : cap ? cap.el : null, capViceIn: !!capOut && !!tgt,
        capState: tgt ? (done(tgt.el) ? "done" : started(tgt.el) ? "playing" : "to play") : "" };
    }
    return { score, prov, anyStarted: Object.values(fxs).some((f) => f.st) };
  }
  let LIVE_ALL = false;
  function homeLiveHTML(lp, gs) {
    const meRow0 = members.find((x) => x.entry === me); if (!meRow0) return "";
    const LE = liveEngine(gwCur, gs), sc = {};
    (lp && lp.managers || []).forEach((m) => { const r = LE.score(m); if (r) sc[m.entry] = r; });
    const has = gs && Object.keys(sc).length > members.length / 2;
    const ms = members.map((x) => { const r = has ? sc[x.entry] : null, gw = r ? r.pts : x.event_total; return { ...x, r, event_total: gw, total: x.total - x.event_total + gw }; });
    const meRow = ms.find((x) => x.entry === me);
    const byGw = [...ms].sort((a, b) => b.event_total - a.event_total), gwRank = byGw.findIndex((x) => x.entry === me) + 1;
    const avg = ms.reduce((a, x) => a + x.event_total, 0) / ms.length;
    const sorted = [...ms].sort((a, b) => b.total - a.total), i = sorted.findIndex((x) => x.entry === me);
    sorted.forEach((x, k) => (x.rank = k + 1));
    const near = LIVE_ALL ? sorted : [...new Set([sorted[0], ...sorted.slice(Math.max(0, i - 2), i + 3)])].filter(Boolean);
    const nm = (id) => esc(E[id]?.web_name || "?"), mr = meRow.r;
    const capTxt = (r) => (r && r.cap ? `${nm(r.cap)}${r.capViceIn ? " (vice)" : ""} <span class="note">${r.capState === "done" ? "played" : r.capState === "playing" ? "playing" : "to play"}</span>` : "–");
    // what still to come: your captain against the rivals' around you
    const cmpR = near.filter((x) => x.entry !== me && x.r).slice(0, 4);
    const edge = mr ? cmpR.filter((x) => x.r.cap !== mr.cap && x.r.capState === "done" && mr.capState !== "done") : [];
    const behind = mr ? cmpR.filter((x) => x.r.cap !== mr.cap && mr.capState === "done" && x.r.capState !== "done") : [];
    const lines = [];
    if (mr) {
      lines.push(`${mr.left} of your players still to play${mr.playing ? ` (${mr.playing} on the pitch now)` : ""}; captain ${capTxt(mr)}.`);
      if (edge.length) lines.push(`${edge.map((x) => esc(x.player_name.split(" ")[0])).join(", ")}: their captain has played and yours hasn't, so you have the last say.`);
      if (behind.length) lines.push(`${behind.map((x) => esc(x.player_name.split(" ")[0])).join(", ")}: your captain has played and theirs hasn't, so they can still catch up.`);
      if (mr.subs.length) lines.push(`Automatic subs: ${mr.subs.map(([a, b]) => `${nm(b)} for ${nm(a)}`).join(", ")}.`);
      if (mr.bonus) lines.push(`Provisional bonus: +${mr.bonus} if it holds (${mr.withB} in all), from matches past the hour. FPL adds it when each match finishes.`);
    }
    return `<div class="panel-head"><h2>GW${gwCur} live</h2><span class="note">${has ? "FPL's live points with automatic subs, vice-captain cover and hits; provisional bonus shown separately" : "As FPL's league table reports it"}. Updates every 90 seconds <span class="lv-upd"></span></span></div>
      <div class="hp-live"><div><span class="k">Your GW${gwCur} points</span><strong>${meRow.event_total}</strong><span class="note">${!LE.anyStarted ? "No match has kicked off yet" : `${ordinal(gwRank)} of ${ms.length} this gameweek · league average ${avg.toFixed(0)}`}</span></div>
        ${lines.length ? `<ul class="hp-lines">${lines.map((l) => `<li>${l}</li>`).join("")}</ul>` : ""}</div>
      <div class="tbl-wrap"><table class="hp-tbl"><thead><tr><th>Manager</th><th class="n">GW${gwCur}</th><th class="n" title="Players still to play">Left</th><th>Captain</th><th class="n">Total</th><th class="n">vs you</th></tr></thead><tbody>${near.map((x) => `<tr class="${x.entry === me ? "me" : ""}" data-en="${x.entry}" data-p="${x.event_total}"><td>${x.rank}. ${esc(x.player_name)}${x.r && x.r.hits ? ` <small class="note">−${x.r.hits}</small>` : ""}</td><td class="n"><strong>${x.event_total}</strong></td><td class="n">${x.r ? x.r.left : "–"}</td><td>${capTxt(x.r)}</td><td class="n">${fmt(x.total)}</td><td class="n ${x.total - meRow.total > 0 ? "down" : x.total - meRow.total < 0 ? "up" : ""}">${x.entry === me ? "–" : sign(x.total - meRow.total)}</td></tr>`).join("")}</tbody></table></div>
      <p class="note"><button class="btn sm" id="liveAll">${LIVE_ALL ? "Show the managers around you" : `Show all ${ms.length}`}</button> <a href="#fixtures-matches">Your players' minutes and points, match by match →</a> · <a href="#league-rivals">Rivals →</a></p>
      <p class="note">Live estimate <span class="lab lab-proj">Projection</span>: the points are FPL's live points (bonus included once FPL adds it, when a match finishes); provisional bonus is worked out from BPS for matches past the hour and not counted until then; a substitute only comes on once his own match has been played.</p>`;
  }
  // Between gameweeks: how the last one went and when to plan the next.
  function homePlanHTML() {
    const meRow = members.find((x) => x.entry === me); if (!meRow) return "";
    const avg = members.reduce((a, x) => a + x.event_total, 0) / members.length, gwRank = 1 + members.filter((x) => x.event_total > meRow.event_total).length;
    const ev = D.events.find((e) => e.id === gwNext), dl = ev ? new Date(ev.deadline).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
    const d = meRow.event_total - avg;
    return `<div class="panel-head"><h2>GW${gwCur} done: ${meRow.event_total} points</h2><span class="note">GW${gwNext} deadline ${dl}</span></div>
      <p>${d >= 0 ? `${d.toFixed(0)} above` : `${(-d).toFixed(0)} below`} the league average, ${ordinal(gwRank)} of ${members.length} this gameweek. The deadline checklist appears here 24 hours before the GW${gwNext} deadline.</p>
      <p class="note"><a href="#season-review">How the advice did →</a> · <a href="#gameweek-transfers">Plan GW${gwNext} transfers →</a></p>`;
  }
  // Home: the top 3 things to act on for the next deadline, from the GW engine's advice (owner's design, GW15).
  // Hidden in the last 24 hours, when the deadline checklist above covers the same ground.
  async function fillHomePri() {
    const box = $("#homePri"); if (!box) return;
    if (gwPhase() === "deadline") { box.hidden = true; return; }
    if (OFF === undefined) await loadOfficial().catch(() => null);
    if (!GWE.eng) GWE.eng = await gwEngine().catch(() => null);
    if (!document.body.contains(box)) return;
    const A = GWE.eng ? GWE.eng.adv : [], R = { bad: 3, warn: 2, info: 1, "": 1, good: 0 }, rows = [];
    const cap = A.find((x) => x.sec === "cap" && x.capId); if (cap) rows.push({ ic: "C", cls: "cap", x: cap, href: "#gameweek-decision" });
    const buy = A.find((x) => x.sec === "buy" && x.act) || A.find((x) => x.sec === "buy"); if (buy) rows.push({ ic: "⇄", cls: "xfer", x: buy, href: "#gameweek-transfers" });
    const wr = (x) => { const r = x.jw ? warnRate(x.jw.y) : null; return r != null && r < 0.4 && x.k !== "bad" ? -1 : 0; }; // learned: types that keep being wrong drop down
    const risk = A.filter((x) => (x.k === "bad" || x.k === "warn") && x.sec !== "cap" && x !== buy).sort((a, b) => wr(b) - wr(a) || (R[b.k] ?? 1) - (R[a.k] ?? 1))[0];
    if (risk) rows.push({ ic: "!", cls: risk.k === "bad" ? "bad" : "warn", x: risk, href: risk.sec === "risk" ? "#gameweek-news" : "#gameweek-decision" });
    // On form (owner, GW15): a player you don't own who's on form and the model rates a buy (strict buy check, top 10 in
    // his position on 5-GW xP), shown only if swapping him in is affordable and lifts your best XI's 5-GW xP by 1+.
    try {
      await ensureFormData();
      const B = GWE.base, buyId = buy && buy.act ? buy.act.inn : null;
      if (B && document.body.contains(box)) {
        const ids = [...B.ids], base5 = bestXI(ids, gp5).sum, tc = {}; ids.forEach((id) => (tc[E[id].team] = (tc[E[id].team] || 0) + 1));
        let best = null;
        formRows().filter((r) => r.k === "good" && r.bs.ok && r.e.id !== buyId).forEach((r) => ids.forEach((id) => {
          const o = E[id]; if (o.element_type !== r.e.element_type || r.e.now_cost > B.bank + (B.sell[id] ?? o.now_cost) || ((tc[r.e.team] || 0) - (o.team === r.e.team ? 1 : 0)) >= 3) return;
          const g = bestXI(ids.map((x) => (x === id ? r.e.id : x)), gp5).sum - base5;
          if (g >= 1 && (!best || g > best.g)) best = { r, out: o, g };
        }));
        if (best) { const r = best.r;
          rows.push({ ic: "↑", cls: "form", href: "#players-form", x: { t: `On form: ${r.e.web_name} (${tShort(r.e.team)}, £${price(r.e.now_cost)}m) for ${best.out.web_name}`, lab: "Projection",
            d: `${r.s.pts} pts in his last ${r.n}: ${r.line.replace(/ in his last \d+/, "")}. The swap adds ${best.g.toFixed(1)} xP over 5 GWs to your best XI${B.unlimited ? "" : !B.ft ? " (it would cost a hit)" : buy && buy.act && B.ft <= 1 ? "; with one free transfer it's an alternative to the move above, not as well as it" : ""}; ${Math.round(r.lo * 100)}% of your league own him.` } }); }
      }
    } catch (e) { /* on-form data unavailable */ }
    if (!document.body.contains(box)) return;
    const strip = (h) => String(h || "").replace(/<[^>]+>/g, "");
    const lab = (l) => l ? `<span class="lab ${{ Fact: "lab-fact", Projection: "lab-proj", Assumption: "lab-asm" }[l] || "lab-proj"}">${l}</span>` : "";
    box.innerHTML = `<div class="panel-head"><h3>Your GW${gwNext} priorities</h3><span class="note">From the gameweek engine · tap for the detail</span></div>
      ${rows.length ? `<ul class="pri-list">${rows.map((r) => `<li><a class="pri-row" href="${r.href}"><span class="pri-ic ${r.cls}" aria-hidden="true">${r.ic}</span><span class="pri-txt"><b>${strip(r.x.t)}</b> ${lab(r.x.lab)}${r.x.d ? `<small>${strip(r.x.d).slice(0, 110)}${strip(r.x.d).length > 110 ? "…" : ""}</small>` : ""}</span><span class="pri-go" aria-hidden="true">›</span></a></li>`).join("")}</ul>`
        : `<p class="empty">The gameweek engine couldn't load. Open <a href="#gameweek-decision">Decision &amp; team</a>.</p>`}`;
  }
  // Home: quick links to the places you act from, with a live fact on each.
  function homeJumpHTML() {
    const meRow = members.find((x) => x.entry === me), sorted = [...members].sort((a, b) => a.rank - b.rank), lead = sorted[0];
    const gap = meRow && lead && lead.entry !== me ? `${lead.total - meRow.total} behind ${esc(lead.player_name.split(" ")[0])}` : "You lead the league";
    const ev = D.events.find((e) => e.id === gwNext);
    const dl = ev ? new Date(ev.deadline).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
    const flagged = baseSquad().map((p) => E[p[0]]).filter((e) => e && (e.status !== "a" || (e.chance_of_playing_next_round != null && e.chance_of_playing_next_round < 100))).length;
    const card = (href, k, t, n) => `<a href="${href}"><span class="k">${k}</span><strong>${t}</strong><span class="note">${n}</span></a>`;
    return `<div class="home-jump" id="homeJump">
      ${card("#gameweek-decision", `GW${gwNext} decision`, "Captain, line-up and chips", dl ? `Deadline ${dl}` : "")}
      ${card("#gameweek-news", "Team news", flagged ? `${flagged} of your players flagged` : "No FPL flags in your squad", "Will your players start?")}
      ${card("#league-rivals", "League", meRow ? `${ordinal(meRow.rank)} of ${members.length}` : "Standings", gap)}
      ${card("#fixtures-odds", "Odds", "Who to target this gameweek", "Goals, clean sheets and scorers")}
    </div>`;
  }

  // Phone bottom bar (owner, GW15): a red count on Gameweek for things that need you (red warnings; unchecked deadline items).
  function navBadge(n) { const b = $("#bnavBdg"); if (!b) return; b.hidden = !n; b.textContent = n > 9 ? "9+" : String(n || ""); }
  // Swipe left or right on a phone to move between a tab's sub-tabs; not from inside anything that scrolls sideways,
  // a form control or the pitch.
  function wireSwipe() {
    // Real phones: a swipe often ends in touchcancel (when the browser starts scrolling) and arcs with the thumb, so
    // track the last touch point, judge on touchend or touchcancel, and allow up to ~35° off horizontal. Taps on the
    // pitch, buttons and charts still work: a swipe never fires a click. Only form fields and sideways-scrolling areas
    // keep the gesture for themselves.
    let x0 = 0, y0 = 0, x1 = 0, y1 = 0, t0 = 0, ok = false;
    const app = $("#app");
    // ?swipedebug shows what each touch did, to diagnose a real phone (remembered until ?swipedebug=0).
    try { const q = location.search.match(/swipedebug(=0)?/); if (q) store.set("swdbg", !q[1]); } catch (e) { /* no storage */ }
    let dbg = null; const log = (m) => { if (!store.get("swdbg", false)) return; if (!dbg) { dbg = document.createElement("div"); dbg.id = "swDbg"; dbg.style.cssText = "position:fixed;left:8px;right:8px;top:70px;z-index:99;background:#000c;color:#fff;font:12px/1.4 monospace;padding:6px 8px;border-radius:8px;pointer-events:none;white-space:pre-wrap"; document.body.appendChild(dbg); } HIST.push(m); if (HIST.length > 6) HIST.shift(); dbg.textContent = `${HIST.join("\n")}\nphone=${PHONE.matches} w=${innerWidth} tab=${CUR_TAB && CUR_TAB.id}/${CUR && CUR.id} moves=${nMove}`; };
    const HIST = []; let nMove = 0;
    const blocked = (t) => { let el = t; while (el && el !== app) { if (el.matches && el.matches("input, select, textarea, .psr")) { log("start blocked: form field"); return true; } if (el.scrollWidth > el.clientWidth + 4 && /(auto|scroll)/.test(getComputedStyle(el).overflowX)) { log(`start blocked: scrolls sideways (${el.className || el.tagName})`); return true; } el = el.parentElement; } return false; };
    app.addEventListener("touchstart", (ev) => {
      ok = false; if (!PHONE.matches || ev.touches.length !== 1) { log(`start ignored: phone=${PHONE.matches} touches=${ev.touches.length}`); return; }
      if (blocked(ev.target)) return;
      x0 = x1 = ev.touches[0].clientX; y0 = y1 = ev.touches[0].clientY; t0 = Date.now(); ok = true; nMove = 0; log(`start ${Math.round(x0)},${Math.round(y0)} on ${ev.target.className || ev.target.tagName}`);
    }, { passive: true });
    app.addEventListener("touchmove", (ev) => { if (ok && ev.touches.length === 1) { x1 = ev.touches[0].clientX; y1 = ev.touches[0].clientY; nMove++; } else if (ok) { ok = false; log("move: second finger, stopped"); } }, { passive: true });
    const end = (ev) => {
      if (!ok || !CUR_TAB || CUR_TAB.subs.length < 2) { log(`${ev.type}: not tracking (ok=${ok})`); return; } ok = false;
      const t = ev.changedTouches && ev.changedTouches[0]; if (t) { x1 = t.clientX; y1 = t.clientY; }
      const dx = x1 - x0, dy = y1 - y0;
      log(`${ev.type}: dx=${Math.round(dx)} dy=${Math.round(dy)} t=${Date.now() - t0}ms`);
      if (Math.abs(dx) < 50 || Math.abs(dx) < 1.4 * Math.abs(dy) || Date.now() - t0 > 900) return;
      if (x0 < 18 || x0 > innerWidth - 18) return; // the screen edge belongs to the browser's back/forward swipe
      go(dx);
    };
    let lastSwipe = 0;
    const go = (dx) => {
      if (!CUR_TAB || CUR_TAB.subs.length < 2 || Date.now() - lastSwipe < 500) return;
      const i = CUR_TAB.subs.indexOf(CUR), j = i + (dx < 0 ? 1 : -1);
      if (j < 0 || j >= CUR_TAB.subs.length) {   // the end of the row: say so and bounce, so it doesn't feel broken
        lastSwipe = Date.now(); log(dx > 0 ? "swiped right: already on the first sub-tab" : "swiped left: already on the last sub-tab");
        const c = dx > 0 ? "sw-end-r" : "sw-end-l"; document.body.classList.add(c); setTimeout(() => document.body.classList.remove(c), 320); return;
      }
      lastSwipe = Date.now(); log(`→ ${CUR_TAB.subs[j].name}`);
      document.body.classList.add(dx < 0 ? "sw-l" : "sw-r"); setTimeout(() => document.body.classList.remove("sw-l", "sw-r"), 260);
      location.hash = `#${CUR_TAB.id}-${CUR_TAB.subs[j].id}`; window.scrollTo(0, 0);
    };
    app.addEventListener("touchend", end, { passive: true });
    app.addEventListener("touchcancel", end, { passive: true });
    // Pointer events too: with touch-action pan-y, iOS delivers the whole horizontal movement to pointer events even when
    // it stops sending touchmove. Whichever source sees the swipe first wins (one move per gesture).
    let p = null;
    app.addEventListener("pointerdown", (ev) => { if (ev.pointerType !== "touch" || !PHONE.matches) return; p = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, t: Date.now(), n: 0, ok: !blocked(ev.target) }; log(`pointer down ${Math.round(ev.clientX)},${Math.round(ev.clientY)}`); }, { passive: true });
    app.addEventListener("pointermove", (ev) => { if (p && ev.pointerId === p.id) { p.x1 = ev.clientX; p.y1 = ev.clientY; p.n++; } }, { passive: true });
    const pend = (ev) => {
      if (!p || ev.pointerId !== p.id) return; const q = p; p = null;
      const dx = (ev.clientX || q.x1 || q.x) - q.x, dy = (ev.clientY || q.y1 || q.y) - q.y;
      log(`pointer ${ev.type}: dx=${Math.round(dx)} dy=${Math.round(dy)} t=${Date.now() - q.t}ms moves=${q.n}`);
      if (!q.ok || Date.now() - lastSwipe < 500) return;
      if (Math.abs(dx) < 50 || Math.abs(dx) < 1.4 * Math.abs(dy) || Date.now() - q.t > 900 || q.x < 18 || q.x > innerWidth - 18) return;
      go(dx);
    };
    app.addEventListener("pointerup", pend, { passive: true });
    app.addEventListener("pointercancel", pend, { passive: true });
  }
  // Header: the gameweek stage (owner, GW15). Nine stages, from FPL's events and fixtures; during a gameweek the fixture
  // states are refreshed from /api/gwstats every 2 minutes, so Live / In progress / Finalising move without a reload.
  const STAGES = {
    upcoming: ["Upcoming", "Upcoming", "Between gameweeks: preparing for the next deadline"],
    approaching: ["Deadline approaching", "Deadline <24h", "Less than 24 hours until the deadline"],
    soon: ["Deadline soon", "Deadline soon", "Less than 60 minutes until the deadline"],
    locked: ["Locked", "Locked", "Deadline passed, waiting for FPL to update: the page reloads itself every 3 minutes"],
    ready: ["Ready", "Ready", "Teams and rival selections are available, awaiting kick-off"],
    live: ["Live", "Live", "Matches are being played now"],
    progress: ["In progress", "In progress", "Between matches, with more fixtures to come"],
    finalising: ["Finalising", "Finalising", "All matches finished, awaiting final bonus points and automatic substitutions"],
    complete: ["Complete", "Complete", "All points and gameweek results confirmed"],
  };
  let STG_FX = null, STG_AT = 0; const BOOT_AT = Date.now();
  function gwStage(now = Date.now()) {
    const nx = D.events.find((e) => e.id === gwNext), cur = D.events.find((e) => e.id === gwCur);
    const dlN = nx ? Date.parse(nx.deadline) : Infinity, left = dlN - now;
    if (nx && left <= 0) return { k: "locked", gw: gwNext };
    if (left <= 3600e3) return { k: "soon", gw: gwNext, left };
    if (left <= 24 * 3600e3) return { k: "approaching", gw: gwNext, left };
    const fx = (D.fixtures || []).filter((f) => f[1] === gwCur);
    const live = STG_FX && STG_FX.gw === gwCur ? new Map(STG_FX.fxs.map((f) => [f[0], f])) : null;
    const stOf = (f) => { const l = live && live.get(f[0]); return l ? { s: !!l[1], p: !!l[2], f: !!l[3] } : { s: !!f[8], p: !!f[7], f: !!f[7] }; };
    if (cur && Date.parse(cur.deadline) <= now && !(cur.finished && cur.data_checked)) {
      const S = fx.map(stOf), started = S.filter((x) => x.s).length, played = S.filter((x) => x.p).length, n = fx.length;
      const nextKo = fx.filter((f, i) => !S[i].s && f[6]).map((f) => Date.parse(f[6])).sort((a, b) => a - b)[0];
      const base = { gw: gwCur, played, n, nextKo, left };
      if (!started) return { k: "ready", ...base };
      if (played === n || cur.finished) return { k: "finalising", ...base };
      if (S.some((x) => x.s && !x.p)) return { k: "live", ...base };
      return { k: "progress", ...base };
    }
    const lastKo = Math.max(0, ...fx.map((f) => (f[6] ? Date.parse(f[6]) : 0)));
    if (cur && cur.finished && now - lastKo < 48 * 3600e3) return { k: "complete", gw: gwCur, left };
    return { k: "upcoming", gw: gwNext, left };
  }
  const durTxt = (ms, secs) => { const d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5), mi = Math.floor((ms % 36e5) / 6e4);
    return d > 0 ? `${d}d ${h}h ${mi}m` : h > 0 || !secs ? `${h}h ${mi}m${secs ? ` ${Math.floor((ms % 6e4) / 1000)}s` : ""}` : `${mi}m ${Math.floor((ms % 6e4) / 1000)}s`; };
  function tick() {
    const g = gwStage(), L = STAGES[g.k], lb = $("#dlLbl"), cd = $("#countdown");
    if (["ready", "live", "progress", "finalising"].includes(g.k) && Date.now() - STG_AT > 120e3) {
      STG_AT = Date.now(); liveGwStats(gwCur).then((j) => { if (j && j.fxs) STG_FX = { gw: gwCur, fxs: j.fxs }; }).catch(() => {});
    }
    const html = `<span class="stg-dot" aria-hidden="true"></span><span class="stg-l">GW${g.gw} ${L[0]}</span><span class="stg-s">GW${g.gw} ${L[1]}</span>`;
    if (lb.dataset.k !== g.k + g.gw) { lb.innerHTML = html; lb.dataset.k = g.k + g.gw; lb.className = "lbl stg stg-" + g.k; lb.title = L[2]; }
    let t;
    // Locked: FPL hasn't moved on yet. Reload by itself every 3 minutes while the page is open (at most 20 times).
    if (g.k === "locked" && document.visibilityState === "visible" && Date.now() - BOOT_AT > 180e3 && !document.activeElement?.matches("input, textarea")) {
      let n = 0; try { n = +sessionStorage.getItem("lockReload") || 0; } catch (e) { /* private mode */ }
      if (n < 20) { try { sessionStorage.setItem("lockReload", n + 1); } catch (e) { /* private mode */ } location.reload(); return; }
    }
    if (g.k === "locked") t = "Updating soon";
    else if (g.k === "ready") t = g.nextKo ? `Kick-off ${g.nextKo - Date.now() > 0 ? "in " + durTxt(g.nextKo - Date.now()) : "now"}` : "Awaiting kick-off";
    else if (g.k === "live" || g.k === "progress") t = `${g.played} of ${g.n} played`;
    else if (g.k === "finalising") t = "Bonus pending";
    else if (g.k === "complete" || g.k === "upcoming") t = g.left === Infinity ? "Season over" : `GW${gwNext} in ${durTxt(g.left)}`;
    else t = durTxt(g.left, true);
    cd.classList.toggle("urgent", g.left > 0 && g.left < 3 * 3600e3);
    cd.textContent = t;
  }
  function freshness() {
    const mins = Math.round((Date.now() - new Date(D.generated_at)) / 6e4);
    const when = mins < 1 ? "just now" : mins < 60 ? `${mins} min ago` : mins < 1440 ? `${Math.round(mins / 60)} h ago` : new Date(D.generated_at).toLocaleString("en-GB");
    const gwState = `GW${gwCur} ${D.events.find((e) => e.id === gwCur)?.finished ? "finished" : "in progress"}.`;
    const odT = FA.odds && FA.odds.fetched ? ` Bookmaker odds refreshed ${new Date(FA.odds.fetched).toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}.` : "";
    if (D.source === "live") return `<p class="fresh">Live from the official FPL API, loaded at ${new Date(D.generated_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}. Reload the page for the latest. ${gwState}${odT}</p>`;
    return `<p class="fresh">Saved snapshot from the official FPL API, taken ${when}${D.liveError ? ` (live data unavailable: ${esc(D.liveError)})` : ""}. ${gwState}</p>`;
  }

