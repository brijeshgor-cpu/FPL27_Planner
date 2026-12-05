// Pre-deploy check: serves the built site (worker/public) locally, with /api, kits and photos from the live Worker,
// then opens every sub-tab on a desktop and a phone (add --full for iPad and a small phone, light and dark).
// Fails on a script error, a console error, sideways scrolling or an empty page, and when the model's projections
// stop adding up (all players' GW projections against what FPL players really score per match).
//   node scripts/check_site.cjs [--full] [--live https://site/]
// Needs Playwright (preinstalled in Claude's cloud sessions). Exit code 1 means don't deploy.
const http = require("node:http"), fs = require("node:fs"), path = require("node:path");
const { chromium, devices } = require("playwright");
try { const { EnvHttpProxyAgent, setGlobalDispatcher } = require("undici"); setGlobalDispatcher(new EnvHttpProxyAgent()); } catch (e) { /* no proxy needed */ }
const args = process.argv.slice(2), FULL = args.includes("--full"), LIVE_I = args.indexOf("--live");
const UPSTREAM = "https://fc27-planner.fc27-fpl.workers.dev";
const ROOT = path.join(__dirname, "..", "worker", "public");

function serve() {
  return new Promise((res) => {
    const srv = http.createServer(async (q, r) => {
      const u = q.url.split("#")[0], p0 = u.split("?")[0];
      // the Model tab's data: the Worker serves the committed perf/results/dash.json; locally, the working copy
      if (p0 === "/api/perf") { fs.readFile(path.join(ROOT, "..", "..", "perf", "results", "dash.json"), (e, d) => { r.writeHead(e ? 404 : 200, { "content-type": "application/json" }); r.end(e ? "{}" : d); }); return; }
      if (p0.startsWith("/api/") || p0.startsWith("/kit/") || p0.startsWith("/photo/")) {
        try { const x = await fetch(UPSTREAM + u, { headers: { "User-Agent": "Mozilla/5.0" } }); r.writeHead(x.status, { "content-type": x.headers.get("content-type") || "application/octet-stream" }); r.end(Buffer.from(await x.arrayBuffer())); }
        catch (e) { r.writeHead(502); r.end("{}"); }
        return;
      }
      const f = path.join(ROOT, p0 === "/" ? "index.html" : p0);
      if (!f.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
      fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); } else { r.writeHead(200, { "content-type": f.endsWith(".json") ? "application/json" : "text/html" }); r.end(d); } });
    });
    srv.listen(0, () => res(srv));
  });
}

(async () => {
  const srv = LIVE_I >= 0 ? null : await serve();
  const BASE = LIVE_I >= 0 ? args[LIVE_I + 1].replace(/\/?$/, "/") : `http://localhost:${srv.address().port}/`;
  const runs = [["desktop", { viewport: { width: 1366, height: 900 } }, "light"], ["iphone", devices["iPhone 13"], "dark"]];
  if (FULL) runs.push(["ipad", devices["iPad (gen 7)"], "dark"], ["iphone-se", devices["iPhone SE"], "light"], ["desktop-dark", { viewport: { width: 1366, height: 900 } }, "dark"]);
  const fails = [], warns = [];
  const b = await chromium.launch();
  let routes = null;
  for (const [name, opts, scheme] of runs) {
    const ctx = await b.newContext({ ...opts, colorScheme: scheme }), p = await ctx.newPage();
    let cur = "boot";
    p.on("pageerror", (e) => fails.push(`${name} ${cur}: script error: ${e.message}`));
    p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|favicon/.test(m.text())) fails.push(`${name} ${cur}: console error: ${m.text().slice(0, 200)}`); });
    await p.goto(BASE + "?debug#home", { waitUntil: "domcontentloaded" });
    await p.waitForFunction(() => window.FC27 && document.querySelector("#app section.view"), null, { timeout: 60000 }).catch(() => fails.push(`${name}: the site never finished loading`));
    if (!routes) routes = await p.evaluate(() => window.FC27 ? window.FC27.routes() : []);
    for (const h of routes) {
      cur = "#" + h;
      await p.evaluate((x) => (location.hash = x), h);
      await p.waitForTimeout(h === "home-week" ? 4000 : 3500);
      const st = await p.evaluate(() => ({ ow: document.documentElement.scrollWidth - innerWidth, txt: (document.querySelector("#app section.view")?.innerText || "").trim().length, err: !!document.querySelector("#app .err") }));
      if (st.ow > 1) fails.push(`${name} ${cur}: page scrolls sideways by ${st.ow}px`);
      if (st.txt < 40) fails.push(`${name} ${cur}: the page is empty`);
      if (st.err) warns.push(`${name} ${cur}: shows an error box`);
    }
    if (name === "desktop") {
      // Model check: every player's next-GW projection, per match, against the last 3 finished gameweeks.
      const m = await p.evaluate(async () => {
        const F = window.FC27, G = F.gwInfo();
        let per = 0, n = 0;
        for (const g of G.fin) { const j = await (await fetch(`api/gwstats/${g}`)).json(); let t = 0; Object.values(j.els || {}).forEach((v) => (t += v[24])); if (G.nFx[g]) { per += t / G.nFx[g]; n++; } }
        const k = G.nFx[G.next] || 10;
        return { proj: F.modelSum(), actual: n ? (per / n) * k : null };
      }).catch((e) => ({ err: String(e) }));
      if (m.err || m.actual == null) warns.push("model check skipped: " + (m.err || "no finished gameweeks"));
      else { const r = m.proj / m.actual; const line = `model check: projections add up to ${m.proj.toFixed(0)} against ${m.actual.toFixed(0)} really scored a gameweek (${Math.round(r * 100)}%)`;
        console.log(line); if (r < 0.75 || r > 1.25) fails.push(line + ": outside 75–125%"); else if (r < 0.85 || r > 1.15) warns.push(line + ": outside the healthy 85–115%"); }
    }
    console.log(`${name}: ${routes.length} sub-tabs checked`);
    await ctx.close();
  }
  await b.close(); if (srv) srv.close();
  warns.forEach((w) => console.log("WARN " + w));
  if (fails.length) { fails.forEach((f) => console.log("FAIL " + f)); console.log(`\n${fails.length} problem(s): don't deploy.`); process.exit(1); }
  console.log("All checks passed.");
})().catch((e) => { console.error("FAIL check crashed: " + e.message); process.exit(1); });
