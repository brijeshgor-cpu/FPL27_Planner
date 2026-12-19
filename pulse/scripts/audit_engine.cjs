// Nightly news-engine audit. Captures every topic from the live site, replays it through index.html's engine and
// lists likely inconsistencies for a person to judge:
//   split   - two stories that look like one event (similar headlines, both recent, different groups)
//   merge   - a group holding a headline that shares little with its lead
//   lead    - a guide, preview, listing, opinion or live blog leading a Briefing story
//   repeat  - the same story leading two Briefing editions
// node scripts/audit_engine.cjs [--save] [--file snapshot.json.gz]
//   --save  keeps the day's stories as tests/fixtures/YYYY-MM-DD.json.gz, so new test cases can use them.
//   --raw F also writes the raw answers to F (gzip), for before/after replays with --file F.
// Exit code is 0 either way: findings are candidates, not failures. Fixed ones become cases in tests/cases.json.
const { chromium } = require("playwright"); const fs = require("fs"); const zlib = require("zlib"); const path = require("path");
const ROOT = path.join(__dirname, ".."), SITE = "https://pulsenewstoday.uk";
const T = ["top", "uk", "world", "politics", "business", "tech", "ai", "science", "health", "pl", "football", "celebrity", "tvfilm", "culture", "music", "gaming", "fitness", "space", "education", "ev", "deals", "money", "fpl", "transfers", "f1", "cricket", "tennis"];
const args = process.argv.slice(2), save = args.includes("--save"), fileArg = args[args.indexOf("--file") + 1], rawArg = args.includes("--raw") ? args[args.indexOf("--raw") + 1] : "";

async function capture() {
  const out = { at: Date.now(), r: {} };
  await Promise.all([...T.map((t) => "t=" + t), "c=ARS", "c=MUN"].map(async (q) => {
    for (let i = 0; i < 4; i++) { try { const r = await fetch(`${SITE}/api/news?${q}`, { headers: { "User-Agent": "PulseAudit/1.0" } });
      if (r.ok && !r.headers.get("x-pulse-stale")) { out.r[q] = await r.text(); return; } if (r.ok && i === 3) { out.r[q] = await r.text(); return; } } catch {}
      await new Promise((r) => setTimeout(r, 6000)); } }));
  const items = [];
  for (const [q, b] of Object.entries(out.r)) for (const x of JSON.parse(b).items || []) items.push(x);
  return { at: out.at, r: out.r, items };
}

(async () => {
  const snap = fileArg && args.includes("--file") ? JSON.parse(zlib.gunzipSync(fs.readFileSync(fileArg))) : await capture();
  if (!snap.r) { console.log("Snapshot has no raw answers (fixture files only keep items); use a live capture."); process.exit(0); }
  console.log(`Captured ${Object.keys(snap.r).length} feeds, ${snap.items.length} stories at ${new Date(snap.at).toISOString()}`);
  if (save) { const day = new Date(snap.at).toISOString().slice(0, 10), f = path.join(ROOT, "tests", "fixtures", day + ".json.gz");
    fs.writeFileSync(f, zlib.gzipSync(JSON.stringify({ at: snap.at, topics: Object.keys(snap.r).sort(), items: snap.items }))); console.log("Saved", path.relative(ROOT, f)); }

  if (rawArg) fs.writeFileSync(rawArg, zlib.gzipSync(JSON.stringify(snap)));
  const html = fs.readFileSync(process.env.PULSE_HTML || path.join(ROOT, "index.html"), "utf8");
  const b = await chromium.launch(); const ctx = await b.newContext({ serviceWorkers: "block", timezoneId: "Europe/London", viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(([TT, at]) => { Date.now = () => at; localStorage.setItem("pulse:topics2", JSON.stringify(TT)); localStorage.setItem("pulse:clubs", '["ARS","MUN"]'); localStorage.setItem("pulse:seen", "true"); }, [T.slice(1), snap.at]);
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.route("**/*", (r) => { const u = r.request().url();
    if (u.startsWith("https://pulse.test/api/news")) { const q = u.split("?")[1]; return snap.r[q] ? r.fulfill({ contentType: "application/json", body: snap.r[q] }) : r.fulfill({ status: 502, body: "{}" }); }
    if (u.startsWith("https://pulse.test/")) return r.fulfill({ contentType: "text/html", body: html }); return r.abort(); });
  await p.goto("https://pulse.test/?debug#briefing"); await p.waitForTimeout(4000);
  const R = await p.evaluate(() => {
    const { S, sim, isPrev, isOp, isLive } = PULSE, H = 36e5, now = Date.now();
    const eds = [...document.querySelectorAll(".ed")].map((e) => ({ h: e.querySelector("h2")?.textContent || "", xs: [...e.querySelectorAll(".bf h3")].map((h) => h.textContent) }));
    const cs = S.data.clusters, recent = cs.filter((c) => c.items.some((x) => x.date && now - x.date < 24 * H));
    const out = { eds, split: [], merge: [], lead: [], repeat: [] };
    // split: lead headlines that share most of their words, in different groups, within a day of each other.
    for (let i = 0; i < recent.length; i++) for (let j = i + 1; j < recent.length; j++) {
      const a = recent[i], c = recent[j]; if (Math.abs((a.lead.date || 0) - (c.lead.date || 0)) > 24 * H) continue;
      const s = sim(a.lead.w, c.lead.w); if (s >= 0.6 && Math.min(a.lead.w.size, c.lead.w.size) >= 4) out.split.push({ s: +s.toFixed(2), a: a.lead.source + ": " + a.lead.title, b: c.lead.source + ": " + c.lead.title, rank: Math.min(i, j) }); }
    // merge: a group member that shares under 15% of words with the lead and with every other member.
    for (const c of cs.slice(0, 120)) for (const x of c.items) { if (x === c.lead || c.items.length < 2) continue;
      const best = Math.max(...c.items.filter((y) => y !== x).map((y) => sim(x.w, y.w))); if (best < 0.15) out.merge.push({ lead: c.lead.source + ": " + c.lead.title, odd: x.source + ": " + x.title, best: +best.toFixed(2) }); }
    // lead: Briefing headlines that are guides, previews, opinion or live blogs.
    const byTitle = new Map(S.data.list.map((x) => [x.title, x]));
    for (const e of eds) for (const t of e.xs) { const x = byTitle.get(t) || { title: t, link: "" }; const why = isPrev(x) ? "guide/preview/listing" : isOp(x) ? "opinion" : isLive(x) ? "live blog" : ""; if (why) out.lead.push({ ed: e.h, t, why }); }
    // repeat: the same story leading two editions (exact headline, or the same group).
    const seen = new Map(); for (const e of eds) for (const t of e.xs) { const x = byTitle.get(t), k = x ? x.cl : t; if (seen.has(k)) out.repeat.push({ a: seen.get(k), b: e.h, t }); else seen.set(k, e.h); }
    out.split.sort((a, b) => a.rank - b.rank); out.split = out.split.slice(0, 25); out.merge = out.merge.slice(0, 25);
    return out; });
  await b.close();

  const sec = (name, xs, f) => { console.log(`\n${name}: ${xs.length}`); xs.forEach((x) => console.log("  - " + f(x))); };
  console.log("\nBriefing"); R.eds.forEach((e) => { console.log("  " + e.h); e.xs.forEach((t, i) => console.log(`    ${i + 1}. ${t}`)); });
  sec("Possible splits (same event in two groups)", R.split, (x) => `[${x.s}] ${x.a}\n      ${x.b}`);
  sec("Possible wrong merges", R.merge, (x) => `${x.odd}\n      in: ${x.lead}`);
  sec("Non-news leading Briefing", R.lead, (x) => `${x.ed}: ${x.t} (${x.why})`);
  sec("Repeated across editions", R.repeat, (x) => `${x.a} and ${x.b}: ${x.t}`);
  if (errs.length) sec("Page errors", errs, (x) => x);
})();
