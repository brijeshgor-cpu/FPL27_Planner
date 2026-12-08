// Why does proj (form and points per game) run high? Diagnostic `diag-proj-level` (review log R-12, plan R-9 step 2;
// registered 2026-12-08 before any result).
//
//   node backtest/proj_diag.cjs --kind backtest-clean | hist-2425-clean
//
// Re-runs the frozen live build (models/exp-m-v0.1/index.html) on each saved clean bundle, patched in memory only, and records
// proj()'s inputs for the next gameweek: form, points per game, games (gpN), the form weight, the pull k, the raw blend, the
// position target (regular starters' mean points per game) and the shrunk base; the minutes scale (recent average, expected
// minutes, minutes per appearance, mf); the fixtures' sum of difficulty factors and the availability x ban x competition
// product. backtest/proj_diag.py recomputes proj exactly from these, then with each suspected cause removed.
// Writes perf/results/proj_diag/{kind}.json.gz. Actual points come from the R-7 rows (same pool and results).
const fs = require("node:fs"), path = require("node:path"), zlib = require("node:zlib"), http = require("node:http");
const { chromium } = require("playwright");
const { servePage, recordingSource, ROOT, PERF } = require("./snapshot.cjs");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const KIND = arg("kind", "backtest-clean");
if (!/^(backtest-clean|hist-2425-clean)$/.test(KIND)) throw new Error("--kind backtest-clean or hist-2425-clean (no 2025/26 data)");
const MODEL = "exp-m-v0.1", MODEL_FILE = "models/exp-m-v0.1/index.html", QUERY = "&exp=min";
const PATCHES = [
  ["        p += Math.min(base, 2) + Math.max(0, base - 2) * fac; // the fixture scales his returns, not his appearance points",
   "        p += Math.min(base, 2) + Math.max(0, base - 2) * fac; // the fixture scales his returns, not his appearance points\n        if (window.__CAP && n === 1 && i === 0) { window.__PJ[e.id].nfx += 1; window.__PJ[e.id].sumFac += fac; }"],
  ["    const mf = LAYER.noRisk ? 1 : Math.min(1, mf0 / mpa);",
   "    const mf = LAYER.noRisk ? 1 : Math.min(1, mf0 / mpa);\n    if (window.__CAP && n === 1) window.__PJ[e.id] = { form: parseFloat(e.form) || 0, ppg, gpN, fw, k: tuneK(), raw, target: posMean(e.element_type).ppg, base, miAvg: mi.avg, xMins: mp ? mp.xMins : null, apps, mpa, mf0, mf, nfx: 0, sumFac: 0, mrest: null, p: null };"],
  ["      per.push(p * availFor(e, g, i) * mf * (1 - banMiss(e, i)) * compFactor(e, i));\n    }",
   "      per.push(p * availFor(e, g, i) * mf * (1 - banMiss(e, i)) * compFactor(e, i));\n      if (window.__CAP && n === 1 && i === 0) window.__PJ[e.id].mrest = availFor(e, g, i) * (1 - banMiss(e, i)) * compFactor(e, i);\n    }\n    if (window.__CAP && n === 1) window.__PJ[e.id].p = per.reduce((a, b) => a + b, 0);"],
];
function patchedPage() {
  let s = servePage(MODEL_FILE, "window.__XSclear = () => XS.clear(); window.__proj1 = (e) => proj(e, 1, gwTO()).total;\n  ");
  for (const [a, b] of PATCHES) { const k = s.split(a).length - 1; if (k !== 1) throw new Error(`patch matched ${k} times: ${a.slice(0, 70)}`); s = s.replace(a, () => b); }
  return s;
}
const gz = (f) => JSON.parse(zlib.gunzipSync(fs.readFileSync(f)).toString("utf8"));
const files = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => x.endsWith(".json.gz")).sort() : []).map((x) => path.join(dir, x));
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
    return { ...(await p.evaluate(async () => {
      const X = window.FC27X, F = window.FC27, E = F.E;
      try { await X.minReady(); } catch (e) { /* none */ } await X.ensureFA([]); try { await X.loadNotes(); } catch (e) { /* none */ } try { await X.modelTune(); } catch (e) { /* none */ }
      const G = X.gwNext(), rows = {};
      window.__XSclear(); window.__PJ = {}; window.__CAP = true;
      for (const e of Object.values(E)) {
        if (!X.hasFx(e, G)) continue;
        const total = window.__proj1(e), q = window.__PJ[e.id];
        rows[e.id] = { t: e.element_type, minutes: e.minutes, starts: e.starts, tp: e.total_points, total, ...q };
      }
      window.__CAP = false;
      // alternative shrink targets, computed from the same players as posMean (450+ minutes) and from everyone who played
      const pos = {};
      for (const t of [1, 2, 3, 4]) {
        const reg = Object.values(E).filter((e) => e.element_type === t && e.minutes >= 450), all = Object.values(E).filter((e) => e.element_type === t && e.minutes > 0);
        const ppm = (L) => { const pts = L.reduce((a, e) => a + e.total_points, 0), m = L.reduce((a, e) => a + e.minutes, 0); return m ? pts / m : 0; };
        pos[t] = { regPpg: reg.length ? reg.reduce((a, e) => a + (+e.points_per_game || 0), 0) / reg.length : 3, regPtsPerMin: ppm(reg), allPtsPerMin: ppm(all), nReg: reg.length, nAll: all.length };
      }
      return { gw: G, rows, pos };
    })), errs, missing: Object.keys(bundle.missing) };
  } finally { await b.close(); srv.close(); }
}
async function main() {
  const gws = fs.readdirSync(path.join(PERF, "inputs", KIND)).map((d) => +d.slice(2)).filter((g) => g >= 5 && g <= 38 && (!arg("only") || g === +arg("only"))).sort((a, b) => a - b);
  const out = { schema: 1, diagnostic: "diag-proj-level", kind: KIND, model: MODEL, model_file: MODEL_FILE, generated_by: "backtest/proj_diag.cjs", gameweeks: {} };
  let maxDiff = 0;
  for (const G of gws) {
    const bf = files(path.join(PERF, "inputs", KIND, "gw" + G))[0]; if (!bf) continue;
    const cap = await capture(bf);
    if (cap.gw !== G) throw new Error(`GW${G}: page projected GW${cap.gw}`);
    for (const [id, r] of Object.entries(cap.rows)) { if (r.p == null) throw new Error(`GW${G} ${id}: no capture`); maxDiff = Math.max(maxDiff, Math.abs(r.p - r.total)); }
    if (cap.errs.length || cap.missing.length) throw new Error(`GW${G}: page errors ${cap.errs.length}, missing ${cap.missing.length}`);
    out.gameweeks[G] = { bundle: path.relative(ROOT, bf), pos: cap.pos, rows: cap.rows };
    console.log(`GW${G}: ${Object.keys(cap.rows).length} players`);
  }
  if (maxDiff > 1e-9) throw new Error("captured proj differs from proj(): " + maxDiff);
  out.checks = { max_abs_captured_vs_proj: maxDiff };
  const dir = path.join(PERF, "results", "proj_diag"); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, KIND + ".json.gz"), zlib.gzipSync(JSON.stringify(out), { mtime: 0 }));
  console.log(JSON.stringify(out.checks));
}
main().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
