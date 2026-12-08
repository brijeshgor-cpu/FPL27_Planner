// xP broken into its parts (diagnostic `diag-xp-components`, review log R-7; registered 2026-12-08 before any result).
//
//   node backtest/xp_components.cjs --kind backtest-clean        (2026/27 clean backtest, GW5-14)
//   node backtest/xp_components.cjs --kind hist-2425-clean       (2024/25 development, GW5-38)
//
// Re-runs the frozen live build (models/exp-m-v0.1/index.html) on each saved clean input bundle, with the page patched in
// memory only (the model file and perf/snapshots are never written) to record every term of the next-gameweek projection:
//   modelPts: appearance, goals, assists, clean sheet, defensive contribution, saves, bonus, goals conceded (after the
//             availability x ban x competition multiplier, as modelPts applies it);
//   scoreCore: modelPts total m, proj total p, blend weight wP, the goal-gap, bps and price extras, and the news, new-manager,
//             note, calibration and context multipliers.
// Checks: the captured xP equals F.gp1 and the saved snapshot's xp; the parts add up to m.
// Actual parts come from FPL's final per-gameweek stats (/api/gwstats/G recorded in a later saved bundle; 2024/25 GW38 from
// the deterministic import cache) under that season's rules, and must add up to FPL's total points.
// Writes perf/results/xp_components/{kind}.json.gz (rows); backtest/xp_components.py scores them. No 2025/26 data is read.
const fs = require("node:fs"), path = require("node:path"), zlib = require("node:zlib"), http = require("node:http");
const { chromium } = require("playwright");
const { servePage, recordingSource, ROOT, PERF } = require("./snapshot.cjs");

const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const KIND = arg("kind", "backtest-clean");
if (!/^(backtest-clean|hist-2425-clean)$/.test(KIND)) throw new Error("--kind backtest-clean or hist-2425-clean (no 2025/26 data)");
const SEASON = KIND === "hist-2425-clean" ? "2024-25" : "2026-27";
const MODEL = "exp-m-v0.1", MODEL_FILE = "models/exp-m-v0.1/index.html", QUERY = "&exp=min";

// ---------- in-memory patches (each must match exactly once; arithmetic of xP is unchanged) ----------
const PATCHES = [
  ["    const dcP = t === 1 ? 0 : poisAtLeast(dc, t === 2 ? 10 : 12);\n    let tot = 0;",
   "    const dcP = t === 1 ? 0 : poisAtLeast(dc, t === 2 ? 10 : 12);\n    let tot = 0; if (window.__CAP && n === 1) { window.__MP[e.id] = { parts: [0, 0, 0, 0, 0, 0, 0, 0], mult: [] }; window.__MPq = null; }"],
  ["        pts += rPlay + r60 + (xg * S.g + xa * 3) * am * share + r60 * S.cs * Math.exp(-conceded) * (o ? 1 : csCal()) + 2 * dcP * share + (t === 1 ? (sv / 3) * share : 0) + bonus90 * Math.sqrt(am) * share - (t <= 2 ? (conceded / 2) * 0.6 * share : 0);",
   "        if (window.__CAP && n === 1) { const __a = [rPlay + r60, xg * S.g * am * share, xa * 3 * am * share, r60 * S.cs * Math.exp(-conceded) * (o ? 1 : csCal()), 2 * dcP * share, t === 1 ? (sv / 3) * share : 0, bonus90 * Math.sqrt(am) * share, -(t <= 2 ? (conceded / 2) * 0.6 * share : 0)]; window.__MPq = window.__MPq || [0, 0, 0, 0, 0, 0, 0, 0]; __a.forEach((v, j) => (window.__MPq[j] += v)); }\n" +
   "        pts += rPlay + r60 + (xg * S.g + xa * 3) * am * share + r60 * S.cs * Math.exp(-conceded) * (o ? 1 : csCal()) + 2 * dcP * share + (t === 1 ? (sv / 3) * share : 0) + bonus90 * Math.sqrt(am) * share - (t <= 2 ? (conceded / 2) * 0.6 * share : 0);"],
  ["      tot += pts * availFor(e, g, i) * (1 - banMiss(e, i)) * compFactor(e, i);\n    }\n    return { total: tot, dcP };",
   "      if (window.__CAP && n === 1 && window.__MP[e.id]) { const __m = availFor(e, g, i) * (1 - banMiss(e, i)) * compFactor(e, i); window.__MP[e.id].mult.push(__m); if (window.__MPq) window.__MPq.forEach((v, j) => (window.__MP[e.id].parts[j] += v * __m)); window.__MPq = null; }\n" +
   "      tot += pts * availFor(e, g, i) * (1 - banMiss(e, i)) * compFactor(e, i);\n    }\n    if (window.__CAP && n === 1 && window.__MP[e.id]) window.__MP[e.id].m = tot;\n    return { total: tot, dcP };"],
  [`  function scoreCore(e, n, TO) {
    const m = modelPts(e, n, TO).total, p = proj(e, n, TO).total;
    const wP = tuneWP(stratHistW()); // your "avoid chasing historical points" priority sets how much form counts
    let sc = (1 - wP) * m + wP * p;
    if (e.element_type >= 3) { const gap = e.goals_scored - (+e.expected_goals || 0); sc += Math.max(-1.5, Math.min(1.5, -gap * 0.25)) * (n / 5); }
    const bps90 = e.minutes >= 270 ? (e.bps / e.minutes) * 90 : 20;
    sc += (bps90 - 20) * 0.03 * n;
    const pm = priceMove(e); if (pm.cls === "up") sc += 0.2; else if (pm.cls === "down") sc -= 0.2;
    if (!LAYER.noRisk) {
      const nw = newsFor(e);
      if (nw.some((x) => x.tone === "neg" && x.strong)) sc *= 0.5; else if (nw.some((x) => x.tone === "neg")) sc *= 0.85;
      if (teamNews(e.team).length) sc *= 0.95; // new manager: some rotation risk
    }
    if (!LAYER.noNote) sc *= noteFactor(e); // your notes
    if (!LAYER.noCal) sc *= calFactor(e) * ctxFactor(e, n, TO); // recalibration from tracked results (position, then fixture/venue/odds/form context)
    return sc;
  }`,
  `  function scoreCore(e, n, TO) {
    const m = modelPts(e, n, TO).total, p = proj(e, n, TO).total;
    const wP = tuneWP(stratHistW()); // your "avoid chasing historical points" priority sets how much form counts
    const R = { m, p, wP, gapT: 0, bpsT: 0, priceT: 0, newsM: 1, mgrM: 1, noteM: 1, calM: 1, ctxM: 1 };
    let sc = (1 - wP) * m + wP * p;
    if (e.element_type >= 3) { const gap = e.goals_scored - (+e.expected_goals || 0); R.gapT = Math.max(-1.5, Math.min(1.5, -gap * 0.25)) * (n / 5); sc += R.gapT; }
    const bps90 = e.minutes >= 270 ? (e.bps / e.minutes) * 90 : 20;
    R.bpsT = (bps90 - 20) * 0.03 * n; sc += R.bpsT;
    const pm = priceMove(e); if (pm.cls === "up") { R.priceT = 0.2; sc += 0.2; } else if (pm.cls === "down") { R.priceT = -0.2; sc -= 0.2; }
    if (!LAYER.noRisk) {
      const nw = newsFor(e);
      if (nw.some((x) => x.tone === "neg" && x.strong)) { R.newsM = 0.5; sc *= 0.5; } else if (nw.some((x) => x.tone === "neg")) { R.newsM = 0.85; sc *= 0.85; }
      if (teamNews(e.team).length) { R.mgrM = 0.95; sc *= 0.95; } // new manager: some rotation risk
    }
    if (!LAYER.noNote) { R.noteM = noteFactor(e); sc *= R.noteM; } // your notes
    if (!LAYER.noCal) { R.calM = calFactor(e); R.ctxM = ctxFactor(e, n, TO); sc *= R.calM * R.ctxM; } // recalibration from tracked results (position, then fixture/venue/odds/form context)
    R.sc = sc; if (window.__CAP && n === 1) window.__SC[e.id] = R;
    return sc;
  }`],
];
function patchedPage() {
  let s = servePage(MODEL_FILE, "window.__XSclear = () => XS.clear();\n  ");
  for (const [a, b] of PATCHES) {
    const k = s.split(a).length - 1; if (k !== 1) throw new Error(`patch matched ${k} times: ${a.slice(0, 70)}`);
    s = s.replace(a, () => b);
  }
  return s;
}

// ---------- actual parts under each season's rules (mirrors backtest/hist_audit.py RULES/rebuild) ----------
const RULES = {
  "2024-25": { goal: { 1: 6, 2: 6, 3: 5, 4: 4 }, defcon: null },
  "2026-27": { goal: { 1: 10, 2: 6, 3: 5, 4: 4 }, defcon: { 2: 10, 3: 12, 4: 12 } },
}[SEASON];
const CS = { 1: 4, 2: 4, 3: 1, 4: 0 };
// gwstats els: 0 min, 1 starts, 2 goals, 3 assists, 4 xg, 5 xa, 6 xgc, 7 cs, 8 gc, 9 saves, 10 bonus, 11 bps, 12 dc, 13 cbi,
// 14 rec, 15 tkl, 16 yc, 17 rc, 18 og, 19 pen saved, 20 pen missed, 21-23 ict, 24 total points, 25 fixture ids
function actualParts(r, t) {
  const m = r[0];
  if (!m) return { parts: [0, 0, 0, 0, 0, 0, 0, 0, 0], pts: r[24], fx: (r[25] || []).length };
  const app = m >= 60 ? 2 : 1, goals = r[2] * RULES.goal[t], assists = r[3] * 3;
  const cs = m >= 60 && r[7] > 0 ? CS[t] : 0;
  const dc = RULES.defcon && RULES.defcon[t] && r[12] >= RULES.defcon[t] ? 2 : 0;
  const saves = t === 1 ? Math.floor(r[9] / 3) : 0, bonus = r[10], conc = t <= 2 ? -Math.floor(r[8] / 2) : 0;
  const other = -r[16] - 3 * r[17] - 2 * r[18] + 5 * r[19] - 2 * r[20]; // cards, own goals, penalties (not projected)
  return { parts: [app, goals, assists, cs, dc, saves, bonus, conc, other], pts: r[24], fx: (r[25] || []).length };
}

const gz = (f) => JSON.parse(zlib.gunzipSync(fs.readFileSync(f)).toString("utf8"));
const firstFile = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => x.endsWith(".json.gz")).sort() : []).map((x) => path.join(dir, x));
// final gwstats for G: from a later saved bundle (hashed in the manifest), else the deterministic import cache
function actualStats(G) {
  const dirs = [];
  for (let h = G + 1; h <= 38; h++) dirs.push(path.join(PERF, "inputs", KIND, "gw" + h));
  if (KIND === "backtest-clean") dirs.push(path.join(PERF, "inputs", "live", "gw" + (G + 1)));
  for (const d of dirs) for (const f of firstFile(d)) {
    const r = gz(f).responses["gwstats/" + G]; if (!r) continue;
    const j = JSON.parse(r.body); if (j && j.final) return { j, from: path.relative(ROOT, f) };
  }
  const c = path.join(ROOT, "backtest", "cache", ...(SEASON === "2024-25" ? ["hist", "2024-25", "bt"] : []), `gs${G}.json`);
  if (fs.existsSync(c)) { const j = JSON.parse(fs.readFileSync(c, "utf8")); if (j.final) return { j, from: path.relative(ROOT, c) }; }
  // last resort (2026/27 only): the final stats saved once by this script with their sha256, so re-runs use the same copy
  const saved = path.join(PERF, "results", "xp_components", "actuals", `gwstats${G}.json`);
  if (fs.existsSync(saved)) { const j = JSON.parse(fs.readFileSync(saved, "utf8")); if (j.final) return { j, from: path.relative(ROOT, saved) }; }
  return null;
}
async function fetchFinal(G) {
  if (SEASON !== "2026-27") return null;
  const x = await fetch(`https://fc27-planner.fc27-fpl.workers.dev/api/gwstats/${G}`, { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!x.ok) return null;
  const body = await x.text(), j = JSON.parse(body); if (!j.final) return null;
  const dir = path.join(PERF, "results", "xp_components", "actuals"); fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `gwstats${G}.json`); if (!fs.existsSync(f)) fs.writeFileSync(f, body);
  return actualStats(G);
}

async function capture(bundleFile) {
  const bundle = gz(bundleFile); bundle.missing = {};
  const src = recordingSource(bundle, null), page0 = patchedPage();
  const srv = http.createServer(async (q, r) => {
    const u = q.url.split("#")[0], p0 = u.split("?")[0];
    if (p0.startsWith("/api/")) { try { const qs = u.includes("?") && p0.includes("standings") ? "?" + u.split("?")[1] : ""; const x = await src(p0.slice(5), qs); r.writeHead(x.status, { "content-type": x.ct }); r.end(x.body); } catch (e) { r.writeHead(500); r.end("{}"); } return; }
    if (p0 === "/" || p0 === "/index.html") { r.writeHead(200, { "content-type": "text/html; charset=utf-8" }); r.end(page0); return; }
    r.writeHead(404); r.end();
  });
  await new Promise((ok) => srv.listen(0, ok));
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.clock.setFixedTime(new Date(Date.parse(bundle.meta.captured_at)));
  try {
    await p.goto(`http://localhost:${srv.address().port}/?debug${QUERY}#players-predict`);
    await p.waitForFunction(() => window.FC27 && window.FC27X, null, { timeout: 240000 });
    await p.waitForTimeout(3000);
    const out = await p.evaluate(async () => {
      const X = window.FC27X, F = window.FC27, E = F.E;
      try { await X.minReady(); } catch (e) { /* none */ } await X.ensureFA([]); try { await X.loadNotes(); } catch (e) { /* none */ } try { await X.modelTune(); } catch (e) { /* none */ }
      const G = X.gwNext(), rows = {};
      window.__XSclear(); window.__MP = {}; window.__SC = {}; window.__CAP = true;
      for (const e of Object.values(E)) { if (!X.hasFx(e, G)) continue; const xp = F.gp1(e); rows[e.id] = { t: e.element_type, team: e.team, xp, mp: window.__MP[e.id] || null, sc: window.__SC[e.id] || null }; }
      window.__CAP = false;
      return { gw: G, rows };
    });
    return { ...out, errs, missing: Object.keys(bundle.missing) };
  } finally { await b.close(); srv.close(); }
}

async function main() {
  const gws = fs.readdirSync(path.join(PERF, "inputs", KIND)).map((d) => +d.slice(2)).filter((g) => g >= 5 && g <= 38 && (!arg("only") || g === +arg("only"))).sort((a, b) => a - b);
  const out = { schema: 1, diagnostic: "diag-xp-components", kind: KIND, season: SEASON, model: MODEL, model_file: MODEL_FILE, generated_by: "backtest/xp_components.cjs",
    part_names: ["appearance", "goals", "assists", "clean_sheet", "defcon", "saves", "bonus", "conceded"], actual_names: ["appearance", "goals", "assists", "clean_sheet", "defcon", "saves", "bonus", "conceded", "other"],
    gameweeks: {}, checks: {} };
  let maxXpDiff = 0, maxSnapDiff = 0, maxPartDiff = 0, tieN = 0, tieBad = 0, tieBadEx = [];
  for (const G of gws) {
    const bf = firstFile(path.join(PERF, "inputs", KIND, "gw" + G))[0]; if (!bf) continue;
    const act = actualStats(G) || (await fetchFinal(G)); if (!act) { console.log(`GW${G}: no final results, skipped`); continue; }
    const cap = await capture(bf);
    if (cap.gw !== G) throw new Error(`GW${G}: page projected GW${cap.gw}`);
    // the saved snapshot of the same model on the same bundle
    // the snapshot must be the one made from this very bundle (same stamp), with the same eligible players (R-7 review, item 1)
    const stamp = path.basename(bf).replace(/\.json\.gz$/, ""), sdir = path.join(PERF, "snapshots", KIND, "gw" + G, stamp); let snap = null;
    for (const f of [MODEL + ".json.gz", MODEL + ".json"]) { const pth = path.join(sdir, f); if (fs.existsSync(pth)) snap = f.endsWith(".gz") ? gz(pth) : JSON.parse(fs.readFileSync(pth, "utf8")); }
    if (!snap) throw new Error(`GW${G}: no ${MODEL} snapshot for bundle ${stamp}`);
    const idsA = Object.keys(cap.rows).sort().join(","), idsB = Object.keys(snap.players).sort().join(",");
    if (idsA !== idsB) throw new Error(`GW${G}: eligible players differ from the snapshot (${Object.keys(cap.rows).length} vs ${Object.keys(snap.players).length})`);
    const rows = {};
    for (const [id, r] of Object.entries(cap.rows)) {
      if (!r.sc || !r.mp) throw new Error(`GW${G} player ${id}: no capture`);
      maxXpDiff = Math.max(maxXpDiff, Math.abs(r.sc.sc - r.xp));
      const ps = r.mp.parts.reduce((a, b) => a + b, 0); maxPartDiff = Math.max(maxPartDiff, Math.abs(ps - r.mp.m));
      maxSnapDiff = Math.max(maxSnapDiff, Math.abs(snap.players[id].xp - +r.xp.toFixed(3))); // stored precision: 3 decimals
      const a = act.j.els[id], A = a ? actualParts(a, r.t) : { parts: [0, 0, 0, 0, 0, 0, 0, 0, 0], pts: 0, fx: 0 };
      if (a && A.fx === 1 || !a) { tieN++; const s = A.parts.reduce((x, y) => x + y, 0); if (s !== A.pts) { tieBad++; if (tieBadEx.length < 10) tieBadEx.push({ gw: G, id, rebuilt: s, fpl: A.pts }); } }
      const R = r.sc;
      rows[id] = { t: r.t, team: r.team, xp: +r.xp.toFixed(6), m: +R.m.toFixed(6), p: +R.p.toFixed(6), wP: +R.wP.toFixed(6), gapT: +R.gapT.toFixed(6), bpsT: +R.bpsT.toFixed(6), priceT: R.priceT,
        mult: +(R.newsM * R.mgrM * R.noteM * R.calM * R.ctxM).toFixed(6), calM: +R.calM.toFixed(6), ctxM: +R.ctxM.toFixed(6), newsM: R.newsM * R.mgrM, noteM: +R.noteM.toFixed(6),
        parts: r.mp.parts.map((v) => +v.toFixed(6)), act: A.parts, pts: A.pts, fx: A.fx, min: a ? a[0] : 0 };
    }
    const actSha = require("node:crypto").createHash("sha256").update(fs.readFileSync(path.join(ROOT, act.from))).digest("hex");
    out.gameweeks[G] = { bundle: path.relative(ROOT, bf), actual_from: act.from, actual_sha256: actSha, players: Object.keys(rows).length, page_errors: cap.errs, missing_requests: cap.missing, snapshot_compared: !!snap, rows };
    console.log(`GW${G}: ${Object.keys(rows).length} players · actuals ${act.from} · errors ${cap.errs.length} · missing ${cap.missing.length}`);
  }
  out.checks = { max_abs_captured_vs_gp1: maxXpDiff, max_abs_snapshot_vs_captured_at_3dp: maxSnapDiff, max_abs_parts_vs_modelPts: maxPartDiff,
    tieout_rows_0_or_1_fixture: tieN, tieout_mismatches: tieBad, tieout_examples: tieBadEx };
  console.log(JSON.stringify(out.checks));
  // hard checks (R-7 review, item 1): any failure stops the diagnostic, nothing is written
  if (maxXpDiff > 1e-6) throw new Error("captured xP differs from gp1 by " + maxXpDiff);
  if (maxSnapDiff > 1e-9) throw new Error("saved snapshot xp differs from captured xP at 3 decimals by " + maxSnapDiff);
  if (maxPartDiff > 1e-9) throw new Error("parts don't add up to modelPts: " + maxPartDiff);
  if (tieBad) throw new Error(tieBad + " rows whose rebuilt points differ from FPL's");
  const dir = path.join(PERF, "results", "xp_components"); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, KIND + ".json.gz"), zlib.gzipSync(JSON.stringify(out), { mtime: 0 }));
}
main().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
