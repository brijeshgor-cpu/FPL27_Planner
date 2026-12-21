// Regression tests for the news engine (v3.8+). Every inconsistency found and fixed becomes a case in cases.json.
//   node pulse/tests/run.cjs            exit 1 if any case fails
// group:   two headlines from a day's fixture must (same: true) or must not (same: false) end up in one story;
//          with notLead: true, headline a must not be its story's headline (columns, analysis);
//          with once: true, a and b are one outlet's versions of one article and only one of them may be listed;
// notNews: headlines that must (expect: true) or must not be treated as guides/previews/listings (isPrev);
// roundup: whether the server keeps a headline in a topic (deal round-up filter in src/index.js).
const { chromium } = require("playwright"); const fs = require("fs"); const zlib = require("zlib"); const path = require("path");
const ROOT = path.join(__dirname, ".."), cases = JSON.parse(fs.readFileSync(path.join(__dirname, "cases.json"), "utf8"));
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
let fails = 0; const say = (ok, what) => { if (!ok) fails++; console.log((ok ? "  ok   " : "  FAIL ") + what); };

// Server rules: run the Worker's own source here (imports stubbed) and use its functions.
function serverRules() {
  const src = fs.readFileSync(path.join(ROOT, "src", "index.js"), "utf8").replace(/^import .*$/gm, "").replace(/^export default /m, "const __worker = ").replace(/^export /gm, "");
  return new Function("DurableObject", "PAGE_SRC", "ICON180", "ICON192", "ICON512", "OG", src + "\nreturn { isRoundup, usOnly, chkTopic, FILTERS, FEEDS };")(class {}, "", "", "", "", "");
}

(async () => {
  const { isRoundup, usOnly, chkTopic, FILTERS, FEEDS } = serverRules();
  console.log("Feeds (server)");
  for (const c of cases.feeds || []) { const urls = (FEEDS[c.topic] || []).map((f) => f[1]); say(!urls.some((u) => u.includes(c.not)), `${c.topic} doesn't use ${c.not} (${c.why})`); }
  console.log("Topic of trade-feed stories (server)");
  for (const c of cases.topic || []) { const got = chkTopic(c.title, c.from, FILTERS[c.from === "celebrity" ? "celeb" : c.from === "gaming" ? "games" : c.from]); say(got === c.expect, `${c.from} -> ${c.expect}${got === c.expect ? "" : " (got " + got + ")"}: ${c.title.slice(0, 60)}`); }
  console.log("Deal round-ups (server)");
  for (const c of cases.roundup) { const keep = !isRoundup(c.title) || (c.topic === "deals" && !usOnly(c.title)); say(keep === c.keep, `${c.keep ? "keep" : "drop"} in ${c.topic}: ${c.title.slice(0, 70)}`); }

  const b = await chromium.launch(); const days = [...new Set(cases.group.map((c) => c.day))];
  for (const day of days) {
    const fx = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, "fixtures", day + ".json.gz"))));
    const ctx = await b.newContext({ serviceWorkers: "block" });
    await ctx.addInitScript((at) => { Date.now = () => at; localStorage.setItem("pulse:seen", "true"); localStorage.setItem("pulse:topics2", "[]"); }, fx.at);
    const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
    await p.route("**/*", (r) => r.request().url().startsWith("https://pulse.test/") && !r.request().url().includes("/api/") ? r.fulfill({ contentType: "text/html", body: html }) : r.fulfill({ status: 404, body: "" }));
    await p.goto("https://pulse.test/?debug#settings"); await p.waitForFunction(() => window.PULSE);
    const res = await p.evaluate(([items, gs, nn]) => {
      const S = PULSE.S; S.raw = { fetched: Date.now(), items }; PULSE.prepare();
      const find = (t) => S.data.list.find((x) => x.title.startsWith(t) || x.title.includes(t));
      return { g: gs.map((c) => { if (c.once) { const k = S.data.list.filter((x) => x.title.includes(c.a) || x.title.includes(c.b)).length; return { found: k > 0, same: k === 1, k }; }
        if (c.notLead) { const a = find(c.a); return { found: !!a, same: !!a && a.cl.lead !== a }; }
        const a = find(c.a), b = find(c.b); return { found: !!(a && b), same: !!(a && b && a.cl === b.cl) }; }), n: nn.map((c) => PULSE.isPrev({ title: c.title, link: "" })) };
    }, [fx.items, cases.group.filter((c) => c.day === day), day === days[0] ? cases.notNews : []]);
    if (day === days[0]) { console.log("Guides, previews and listings (page)"); cases.notNews.forEach((c, i) => say(res.n[i] === c.expect, `${c.expect ? "not news" : "news    "}: ${c.title.slice(0, 70)}`)); }
    console.log(`Grouping, ${day} (${fx.items.length} stories)`);
    cases.group.filter((c) => c.day === day).forEach((c, i) => { const r = res.g[i];
      if (c.notLead) return say(r.found && r.same, `not lead: "${c.a.slice(0, 60)}"${r.found ? "" : " (headline not in fixture)"}`);
      if (c.once) return say(r.same, `once : "${c.a.slice(0, 40)}" / "${c.b.slice(0, 40)}" (listed ${r.k}×)`);
      say(r.found && r.same === c.same, `${c.same ? "same " : "apart"}: "${c.a.slice(0, 40)}" / "${c.b.slice(0, 40)}"${r.found ? "" : " (headline not in fixture)"}`); });
    if (errs.length) say(false, "page errors: " + errs.join("; "));
    await ctx.close();
  }
  await b.close();
  console.log(fails ? `\n${fails} failed` : "\nAll passed"); process.exit(fails ? 1 : 0);
})();
