// FC27 snapshot pipeline (Phase 1 data foundation).
//
//   node backtest/snapshot.cjs live [--models baseline-v1,exp-a-v0.1]
//       Records the live inputs (every /api response the models ask for) into an input bundle and runs each frozen model
//       build on that same bundle, before the deadline. Refuses to run after the next deadline.
//   node backtest/snapshot.cjs backtest --gw 9 [--models ...]
//       Same, with inputs rebuilt as they stood before GW9's deadline (see backtest/README.md). Labelled "rebuilt".
//   node backtest/snapshot.cjs rerun --bundle perf/inputs/.../x.json.gz [--models ...] [--out dir]
//       Re-runs models on a saved bundle (reproducibility check; never writes into perf/snapshots).
//   node backtest/snapshot.cjs add --bundle perf/inputs/.../x.json.gz --models exp-s-v0.1
//       Runs a model that wasn't in the original snapshot on the same saved bundle (identical inputs) and adds its
//       snapshot beside the others. Refuses if any request is missing from the bundle, or if the snapshot exists.
//   node backtest/snapshot.cjs derive --bundle perf/inputs/backtest/gwG/x.json.gz --fix price,own,pens,fdr --kind backtest-clean [--models ...]
//       Historical-integrity variant of a rebuilt bundle (GW15 audit, docs/historical-integrity.md): replaces the fields the
//       rebuild took from FPL's current data. price/own: the genuine values at G's deadline (element-summary 'value' and
//       'selected' for round G; players not yet in the game removed). pens: penalty and set-piece order removed (FPL keeps no
//       history). fdr: fixture difficulty derived from results before G only (deriveFdr). Everything else is the source
//       bundle byte for byte, so the difference isolates these fields. Written as its own kind, never mixed with "backtest".
//
// Every file is written once (never overwritten), hashed (sha256) and listed in perf/manifest.jsonl.
// No live model code is changed by this: model builds are frozen copies in models/<id>/index.html.
const http = require("node:http"), fs = require("node:fs"), path = require("node:path"), zlib = require("node:zlib"), crypto = require("node:crypto");
const { chromium } = require("playwright");
try { const { EnvHttpProxyAgent, setGlobalDispatcher } = require("undici"); setGlobalDispatcher(new EnvHttpProxyAgent()); } catch (e) { /* direct */ }

const ROOT = path.resolve(__dirname, ".."), PERF = path.join(ROOT, "perf"), UP = "https://fc27-planner.fc27-fpl.workers.dev";
let CACHE = process.env.BT_CACHE || path.join(ROOT, "backtest", "cache"); // historical raw data (gitignored)
// Past seasons (validation framework, GW15): backtest/hist_import.py builds an FPL-shaped cache per season. The sealed test
// (2025/26 GW20-38) is refused unless --unseal names a frozen candidate registered in perf/registry and logged in data_use.jsonl.
const SEASON_CACHE = (s) => path.join(ROOT, "backtest", "cache", "hist", s, "bt");
const histKind = (s) => "hist-" + s.slice(2, 4) + s.slice(5, 7);
function sealedGuard(season, G) {
  if (season !== "2025-26" || G < 20) return;
  const cand = arg("unseal"); if (!cand) throw new Error("2025/26 GW20-38 is the sealed test: refused (pass --unseal <frozen candidate id>)");
  const log = fs.readFileSync(path.join(PERF, "registry", "data_use.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  if (!log.some((r) => r.sealed === true && (r.experiments || []).includes(cand))) throw new Error("no sealed-test entry for " + cand + " in perf/registry/data_use.jsonl");
}
const MODELS = { "baseline-v1": { file: "models/baseline-v1/index.html", query: "" }, "exp-a-v0.1": { file: "models/exp-a-v0.1/index.html", query: "&exp=ov" },
  "exp-s-v0.1": { file: "models/exp-s-v0.1/index.html", query: "&exp=stab" },
  "exp-s-v0.2": { file: "models/exp-s-v0.2/index.html", query: "&exp=stab" },
  "exp-m-v0.1": { file: "models/exp-m-v0.1/index.html", query: "&exp=min" } };
const SCHEMA = 1, SEED_NOTE = "titleSim seed 20260, simMe seed 4242, Exp-A draws seed 20260/4242; no Math.random in the model";
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const mode = process.argv[2];

// ---------- harness injection: exposes internals read-only; applied when serving, the model file itself is unchanged ----------
const INJ_ANCHOR = "if (/[?&]debug\\b/.test(location.search)) window.FC27 = {";
const INJ = `if (/[?&]debug\\b/.test(location.search)) window.FC27X = { minReady: () => (typeof minExpEnsure === "function" ? minExpEnsure() : null), minState: () => (typeof MXD !== "undefined" && MXD && MXD.ok ? { ver: MXD.ver, w: MXD.w, subK: MXD.subK, n: MXD.n, P: MXD.P, last: MXD.last } : null), ensureFA: (a) => ensureFA(a), modelTune: () => modelTune(), gwTO: () => gwTO(), gp5: (e) => gp5(e), haulChance: (e) => haulChance(e), scoreChance: (e, t) => scoreChance(e, t), hasFx: (e, g) => (teamFx[e.team][g] || []).length > 0, gwNext: () => gwNext, gwCur: () => gwCur, me: () => me, titleSim: (c) => titleSim(c), bestXI: (ids) => bestXI(ids), loadNotes: () => loadNotes(), loadOfficial: () => loadOfficial(), CAL: () => CAL, notesN: () => Object.keys(NOTES || {}).length,
  plan: async (fielded) => { let eng = null; try { eng = await gwEngine(); } catch (e) { eng = null; } let src = "engine"; if (!eng) { src = "rebuilt"; if (!GWE.base) gwBuild(null); const B = GWE.base; eng = { base: B, adv: gwAdvice({ ids: [...B.ids], cap: B.cap, vc: B.vc, xf: [] }) }; }
    const B = eng.base, adv = eng.adv, cap = adv.find((x) => x.sec === "cap" && x.capId), bx = bestXI(B.ids);
    let capF = null; if (fielded && fielded.length === 15) { try { const a2 = gwAdvice({ ids: fielded, cap: fielded[0], vc: fielded[1], xf: [] }), c2 = a2.find((x) => x.sec === "cap" && x.capId); capF = c2 ? { id: c2.capId, vc: c2.vcId, cands: c2.capCands } : null; } catch (e) { capF = { err: e.message }; } }
    return { src, squad: [...B.ids], bank: B.bank ?? null, ft: B.ft ?? null, xi: [...bx.ids], cap: cap ? cap.capId : null, vc: cap ? cap.vcId : null, capC: cap ? cap.capCands : null, capStance: cap ? cap.capStance : null,
      xfers: adv.filter((x) => x.act && x.act.a === "xfer").map((x) => ({ out: x.act.out, inn: x.act.inn, gain: +(+x.act.gain).toFixed(3), hit: x.act.hit || 0 })), chips: adv.filter((x) => x.sec === "chip").map((x) => String(x.t || "").replace(/<[^>]+>/g, "").slice(0, 160)), warnings: adv.filter((x) => x.k === "bad").length, capFielded: capF }; } };\n  `;
function servePage(file, extra) {
  let s = fs.readFileSync(path.join(ROOT, file), "utf8");
  if (s.split(INJ_ANCHOR).length !== 2) throw new Error("harness anchor not found in " + file);
  return s.replace(INJ_ANCHOR, INJ + (extra || "") + INJ_ANCHOR);
}

// ---------- input sources ----------
async function upstream(u) {
  for (let i = 0; i < 4; i++) {
    try { const x = await fetch(UP + u, { headers: { "User-Agent": "Mozilla/5.0" } }); return { status: x.status, ct: x.headers.get("content-type") || "application/json", body: Buffer.from(await x.arrayBuffer()).toString("utf8"), at: Date.now() }; }
    catch (e) { await new Promise((r) => setTimeout(r, 1500 * (i + 1))); }
  }
  return { status: 599, ct: "text/plain", body: "upstream unreachable", at: Date.now() };
}
const rj = (o, status = 200) => ({ status, ct: "application/json", body: JSON.stringify(o), at: Date.now() });
// Historical rebuild for GW G (inputs as they stood before its deadline); needs gs{g}.json, lp{g}.json and cache/ (backtest/README.md).
function rebuiltSource(G) {
  const OI = { M: 0, ST: 1, G: 2, A: 3, XG: 4, XA: 5, XGC: 6, CS: 7, GC: 8, SV: 9, B: 10, BPS: 11, DC: 12, YC: 16, RC: 17, PTS: 24 };
  const rd = (f) => JSON.parse(fs.readFileSync(path.join(CACHE, f)));
  const GS = {}; for (let g = 1; g < G; g++) GS[g] = rd(`gs${g}.json`);
  const cached = async (u) => { const f = path.join(CACHE, "http", u.replace(/[^a-z0-9]/gi, "_")); if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f)); const r = await upstream(u); if (r.status === 200) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, r.body); return JSON.parse(r.body); } return null; };
  let BOOT = null;
  async function boot() {
    const b = JSON.parse(JSON.stringify(await cached("/api/bootstrap-static/")));
    b.events.forEach((e) => { e.finished = e.id < G; e.data_checked = e.id < G; e.is_current = e.id === G - 1; e.is_next = e.id === G; e.is_previous = e.id === G - 2; });
    const S = {};
    for (let g = 1; g < G; g++) for (const [id, r] of Object.entries(GS[g].els)) { const s = (S[id] ||= { m: 0, st: 0, g: 0, a: 0, xg: 0, xa: 0, xgc: 0, cs: 0, gc: 0, sv: 0, b: 0, bps: 0, dc: 0, yc: 0, rc: 0, pts: 0, apps: 0, last: {} });
      s.m += r[OI.M]; s.st += r[OI.ST]; s.g += r[OI.G]; s.a += r[OI.A]; s.xg += r[OI.XG]; s.xa += r[OI.XA]; s.xgc += r[OI.XGC]; s.cs += r[OI.CS]; s.gc += r[OI.GC]; s.sv += r[OI.SV]; s.b += r[OI.B]; s.bps += r[OI.BPS]; s.dc += r[OI.DC]; s.yc += r[OI.YC]; s.rc += r[OI.RC]; s.pts += r[OI.PTS]; if (r[OI.M] > 0) s.apps++; s.last[g] = r[OI.PTS]; }
    const p90 = (v, m) => (m ? +((v * 90) / m).toFixed(2) : 0);
    b.elements.forEach((e) => { const s = S[e.id] || { m: 0, st: 0, g: 0, a: 0, xg: 0, xa: 0, xgc: 0, cs: 0, gc: 0, sv: 0, b: 0, bps: 0, dc: 0, yc: 0, rc: 0, pts: 0, apps: 0, last: {} };
      const l4 = [G - 1, G - 2, G - 3, G - 4].filter((g) => g >= 1), fo = l4.length ? l4.reduce((a, g) => a + (s.last[g] || 0), 0) / l4.length : 0;
      Object.assign(e, { minutes: s.m, starts: s.st, goals_scored: s.g, assists: s.a, expected_goals: s.xg.toFixed(2), expected_assists: s.xa.toFixed(2), expected_goal_involvements: (s.xg + s.xa).toFixed(2), expected_goals_conceded: s.xgc.toFixed(2), clean_sheets: s.cs, goals_conceded: s.gc, bonus: s.b, bps: s.bps, defensive_contribution: s.dc, yellow_cards: s.yc, red_cards: s.rc, total_points: s.pts, event_points: s.last[G - 1] || 0, form: fo.toFixed(1), points_per_game: (s.apps ? s.pts / s.apps : 0).toFixed(1), expected_goals_per_90: p90(s.xg, s.m), expected_assists_per_90: p90(s.xa, s.m), expected_goal_involvements_per_90: p90(s.xg + s.xa, s.m), expected_goals_conceded_per_90: p90(s.xgc, s.m), saves_per_90: p90(s.sv, s.m), defensive_contribution_per_90: p90(s.dc, s.m), status: "a", news: "", news_added: null, chance_of_playing_next_round: null, chance_of_playing_this_round: null, ep_next: null, ep_this: null, transfers_in_event: 0, transfers_out_event: 0, cost_change_event: 0, price_change_projections: null }); });
    return b;
  }
  return async (p) => {
    let m;
    if (p === "bootstrap-static/") return rj((BOOT ||= await boot()));
    if (p === "fixtures/") { const f = JSON.parse(JSON.stringify(await cached("/api/fixtures/"))); f.forEach((x) => { if (x.event >= G || x.event == null) Object.assign(x, { finished: false, started: false, finished_provisional: false, team_h_score: null, team_a_score: null, stats: [] }); }); return rj(f); }
    if ((m = /^entry\/(\d+)\/history\/$/.exec(p))) { const h = JSON.parse(JSON.stringify(await cached("/api/" + p))); h.current = h.current.filter((c) => c.event < G); h.chips = h.chips.filter((c) => c.event < G); return rj(h); }
    if ((m = /^entry\/(\d+)\/event\/(\d+)\/picks\/$/.exec(p))) { if (+m[2] >= G) return rj({}, 404); const j = await cached("/api/" + p); return j ? rj(j) : rj({}, 404); }
    if ((m = /^entry\/(\d+)\/transfers\/$/.exec(p))) { const j = (await cached("/api/" + p)) || []; return rj(j.filter((t) => t.event < G)); }
    if ((m = /^entry\/(\d+)\/$/.exec(p))) return rj(await cached("/api/" + p));
    if (/^leagues-classic\/(\d+)\/standings\//.test(p)) { const j = JSON.parse(JSON.stringify(await cached("/api/" + p)));
      for (const s of j.standings.results) { const h = await cached(`/api/entry/${s.entry}/history/`); const c = h.current.filter((c) => c.event < G); s.total = c.length ? c[c.length - 1].total_points : 0; s.event_total = c.length ? c[c.length - 1].points : 0; }
      const rs = [...j.standings.results].sort((a, b) => b.total - a.total); rs.forEach((s, i) => { s.rank = i + 1; s.last_rank = i + 1; }); j.standings.results = rs; return rj(j); }
    if ((m = /^element-summary\/(\d+)\/$/.exec(p))) { const j = JSON.parse(JSON.stringify((await cached("/api/" + p)) || { history: [], fixtures: [], history_past: [] })); j.history = (j.history || []).filter((x) => x.round < G); j.fixtures = []; return rj(j); }
    if ((m = /^gwstats\/(\d+)\/?$/.exec(p))) return +m[1] >= G ? rj({ error: "future" }, 404) : rj(GS[+m[1]] || rd(`gs${m[1]}.json`));
    if ((m = /^league-picks\/(\d+)\/(\d+)\/?$/.exec(p))) return +m[2] >= G ? rj({ error: "future" }, 404) : rj(rd(`lp${m[2]}.json`));
    if ((m = /^(gwplayers|gw)\/(\d+)\/?$/.exec(p))) { if (+m[2] >= G) return rj({ error: "future" }, 404); const j = await cached("/api/" + p); return j ? rj(j) : rj({}, 404); }
    // Never stored historically: odds, scorers, midweek, news, notes, calibration, strategy, saved advice, Pick Team.
    return rj({ error: "not available historically" }, 404);
  };
}

// ---------- historical-integrity variants (derive mode) ----------
// FDR from data before the deadline: each club's xG difference per game over gameweeks 1..G-1 (players' xG for, keepers' xG
// against, as the site's team profile does), shrunk towards 0 by games/(games + 4), ranked, and given FPL's usual spread of
// ratings (the count of clubs at each level in the source bundle's own FDR, which is a distribution, not a club's rating).
function deriveFdr(resp, G, els) {
  const team = {}, gk = {}; els.forEach((e) => { team[e.id] = e.team; gk[e.id] = e.element_type === 1; });
  const S = {}; for (let t = 1; t <= 20; t++) S[t] = { f: 0, a: 0, n: 0 };
  for (let g = 1; g < G; g++) { const r = resp[`gwstats/${g}`]; if (!r || r.status !== 200) continue; const j = JSON.parse(r.body), seen = {};
    for (const [id, row] of Object.entries(j.els || {})) { const t = team[id]; if (!t) continue; S[t].f += row[4] || 0; if (row[0] > 0 && row[6] && gk[id]) S[t].a += row[6]; if (row[0] > 0) seen[t] = 1; }
    Object.keys(seen).forEach((t) => S[t].n++); }
  const str = Object.entries(S).map(([t, s]) => [+t, s.n ? ((s.f - s.a) / s.n) * (s.n / (s.n + 4)) : 0]).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  return str;
}
function deriveBundle(src, fixes, cacheDir) {
  const b = JSON.parse(JSON.stringify(src)), G = b.meta.gw, resp = b.responses, bs = JSON.parse(resp["bootstrap-static/"].body), changed = {};
  const es = (id) => { const f = path.join(cacheDir, "http", `_api_element_summary_${id}_`); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f)) : null; };
  if (fixes.includes("price") || fixes.includes("own")) {
    const at = {}; bs.elements.forEach((e) => { const j = es(e.id); if (!j) return; const rows = j.history.filter((h) => h.round === G); const r = rows[0] || j.history.filter((h) => h.round < G).slice(-1)[0]; if (r) at[e.id] = r; });
    const mgrs = Object.values(at).reduce((a, r) => a + r.selected, 0) / 15, before = bs.elements.length;
    bs.elements = bs.elements.filter((e) => at[e.id]); changed.removed_not_in_game = before - bs.elements.length;
    let np = 0, no = 0;
    bs.elements.forEach((e) => { const r = at[e.id];
      if (fixes.includes("price") && e.now_cost !== r.value) { np++; e.now_cost = r.value; } if (fixes.includes("price")) { e.cost_change_event = 0; e.cost_change_start = 0; e.cost_change_event_fall = 0; e.cost_change_start_fall = 0; }
      if (fixes.includes("own")) { const v = ((100 * r.selected) / mgrs).toFixed(1); if (e.selected_by_percent !== v) no++; e.selected_by_percent = v; } });
    changed.price = np; changed.own = no; changed.managers_at_G = Math.round(mgrs);
  }
  if (fixes.includes("pens")) { let n = 0; bs.elements.forEach((e) => { if (e.penalties_order || e.corners_and_indirect_freekicks_order || e.direct_freekicks_order) n++; e.penalties_order = null; e.corners_and_indirect_freekicks_order = null; e.direct_freekicks_order = null; e.penalties_text = ""; e.corners_and_indirect_freekicks_text = ""; e.direct_freekicks_text = ""; }); changed.pens_cleared = n; }
  if (fixes.includes("fdr")) {
    const fx = JSON.parse(resp["fixtures/"].body);
    // distribution of ratings: per club, the difficulty others face against it (most common value)
    const lv = {}; fx.forEach((f) => { (lv[f.team_a] ||= []).push(f.team_h_difficulty); (lv[f.team_h] ||= []).push(f.team_a_difficulty); });
    const mode = (a) => { const c = {}; a.forEach((x) => (c[x] = (c[x] || 0) + 1)); return +Object.entries(c).sort((x, y) => y[1] - x[1] || y[0] - x[0])[0][0]; };
    const dist = Object.values(lv).map(mode).sort((a, b) => b - a); // strongest first
    const rank = deriveFdr(resp, G, JSON.parse(resp["bootstrap-static/"].body).elements), rate = {}; rank.forEach(([t], i) => (rate[t] = dist[i]));
    let n = 0; fx.forEach((f) => { const h = rate[f.team_a], a = rate[f.team_h]; if (f.team_h_difficulty !== h || f.team_a_difficulty !== a) n++; f.team_h_difficulty = h; f.team_a_difficulty = a; });
    resp["fixtures/"] = { ...resp["fixtures/"], body: JSON.stringify(fx) }; changed.fdr_fixtures = n; changed.fdr_rating = rate;
  }
  if (fixes.includes("fdrflat")) { // FDR excluded: every fixture rated 3 (no fixture information at all)
    const fx = JSON.parse(resp["fixtures/"].body); let n = 0; fx.forEach((f) => { if (f.team_h_difficulty !== 3 || f.team_a_difficulty !== 3) n++; f.team_h_difficulty = 3; f.team_a_difficulty = 3; });
    resp["fixtures/"] = { ...resp["fixtures/"], body: JSON.stringify(fx) }; changed.fdr_fixtures = n;
  }
  resp["bootstrap-static/"] = { ...resp["bootstrap-static/"], body: JSON.stringify(bs) };
  return { b, changed };
}
// Live: record each response once; later requests (and the other models) get the recorded copy, so every model sees identical inputs.
// Owner-only and write endpoints are never recorded or forwarded.
const NEVER = /^owner-check/;
function recordingSource(bundle, live) {
  return async (p, q) => {
    const key = p + (q || "");
    if (bundle.responses[key]) return bundle.responses[key];
    if (!live) { bundle.missing[key] = (bundle.missing[key] || 0) + 1; return rj({ error: "not in bundle" }, 404); }
    if (NEVER.test(p)) return rj({ error: "not recorded" }, 404);
    const r = typeof live === "function" ? await live(p) : await upstream("/api/" + key);
    bundle.responses[key] = r; return r;
  };
}

// ---------- the extraction run inside the page (identical for every model) ----------
async function runModel(modelId, source, clockMs, fielded) {
  const M = MODELS[modelId]; if (!M) throw new Error("unknown model " + modelId);
  const page0 = servePage(M.file);
  const srv = http.createServer(async (q, r) => {
    const u = q.url.split("#")[0], p0 = u.split("?")[0];
    if (p0.startsWith("/api/")) { try { const qs = u.includes("?") && p0.includes("standings") ? "?" + u.split("?")[1] : ""; const x = await source(p0.slice(5), qs); r.writeHead(x.status, { "content-type": x.ct }); r.end(x.body); } catch (e) { r.writeHead(500); r.end("{}"); } return; }
    if (p0 === "/" || p0 === "/index.html") { r.writeHead(200, { "content-type": "text/html; charset=utf-8" }); r.end(page0); return; }
    r.writeHead(404); r.end();
  });
  await new Promise((ok) => srv.listen(0, ok));
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }), p = await ctx.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(e.message));
  await p.clock.setFixedTime(new Date(clockMs));
  try {
    await p.goto(`http://localhost:${srv.address().port}/?debug${M.query}#players-predict`);
    await p.waitForFunction(() => window.FC27 && window.FC27X, null, { timeout: 240000 });
    await p.waitForTimeout(3000);
    const out = await p.evaluate(async ([modelId, fielded]) => {
      const X = window.FC27X, F = window.FC27, E = F.E;
      try { await X.minReady(); } catch (e) { /* not this build */ } await X.ensureFA([]); try { await X.loadNotes(); } catch (e) { /* none */ } try { await X.modelTune(); } catch (e) { /* none */ }
      let ov = null; if (F.ovFit) { if (/exp=ov/.test(location.search)) { ov = await F.ovFit(); F.ovSet(ov); } else F.ovSet(null); }
      const G = X.gwNext(), TO = X.gwTO(), players = {};
      for (const e of Object.values(E)) {
        if (!X.hasFx(e, G)) continue;
        const mp = F.minutesProfile(e); let sc = null; try { sc = X.scoreChance(e, TO); } catch (x) { /* none */ }
        const share = Math.min(1, mp.xMinsIfStart / 90) * mp.pStart, xg = (+e.expected_goals_per_90 || 0) * share, tf = sc && xg > 0.01 ? sc.lam / xg : 1;
        const la = (+e.expected_assists_per_90 || 0) * share * tf, lg = sc ? sc.lam : 0, o = TO[e.team];
        let parts = null; try { const lb = F.layerBreakdown(e); parts = lb && typeof lb === "object" ? JSON.parse(JSON.stringify(lb, (k, v) => (typeof v === "number" ? +v.toFixed(3) : v))) : null; } catch (x) { parts = null; }
        players[e.id] = { t: e.element_type, team: e.team, cost: e.now_cost, st: e.status, cop: e.chance_of_playing_next_round, epn: e.ep_next == null ? null : +e.ep_next,
          xp: +F.gp1(e).toFixed(3), x5: +X.gp5(e).toFixed(3), ps: +mp.pStart.toFixed(3), p60: +mp.p60.toFixed(3), p70: +mp.p70.toFixed(3), pp: +mp.pPlay.toFixed(3), pc: +mp.pCameo.toFixed(3),
          xmS: +mp.xMinsIfStart.toFixed(1), xm: +mp.xMins.toFixed(1), p80: mp.p80 == null ? null : +mp.p80.toFixed(3), psub: +(mp.pSub ?? mp.pCameo).toFixed(3), xmB: mp.xMinsIfSub == null ? null : +mp.xMinsIfSub.toFixed(1), hc: +X.haulChance(e).toFixed(4), pg: sc ? +sc.p.toFixed(4) : null, lg: +lg.toFixed(4), la: +la.toFixed(4),
          pret: +(1 - Math.exp(-(lg + la))).toFixed(4), cs: o && o.cs != null ? +o.cs.toFixed(4) : null, parts };
      }
      const plan = await X.plan(fielded);
      const lg = {}; for (const ch of [false, true]) { const r = X.titleSim(ch); lg[ch ? "chase" : "steady"] = Object.fromEntries(r.ms.map((x, i) => [x.entry, [+r.win[i].toFixed(4), +r.top3[i].toFixed(4), +r.top6[i].toFixed(4), +r.pos[i].toFixed(3)]])); }
      const oddsOK = !!(TO && Object.keys(TO).length && Object.values(TO).some((x) => x && x.cs != null));
      return { gw: G, gwCur: X.gwCur(), me: X.me(), players, plan, league: lg, ov: ov && { k: ov.k, c: ov.c, rho: ov.rho, d: ov.d, m: ov.m, g: ov.g, n: ov.n, flat: ov.flat },
        state: { minx: X.minState ? X.minState() : null, tune: F.btp ? F.btp() : null, calib: !!X.CAL(), notes: X.notesN(), odds: oddsOK, source: F.D.source } };
    }, [modelId, fielded || null]);
    return { out, errs };
  } finally { await b.close(); srv.close(); }
}

// ---------- writing (append-only) ----------
function writeOnce(rel, buf) {
  const abs = path.join(ROOT, rel);
  if (fs.existsSync(abs)) throw new Error("refusing to overwrite " + rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, buf, { flag: "wx" });
  return sha(buf);
}
const manifest = (row) => fs.appendFileSync(path.join(PERF, "manifest.jsonl"), JSON.stringify(row) + "\n");

async function main() {
  const models = (arg("models", "baseline-v1,exp-a-v0.1")).split(",");
  const builds = Object.fromEntries(models.map((m) => [m, sha(fs.readFileSync(path.join(ROOT, MODELS[m].file)))]));
  let kind, G, deadline, clock, bundle, live;
  if (mode === "live") {
    const bs = JSON.parse((await upstream("/api/bootstrap-static/")).body), nx = bs.events.find((e) => e.is_next);
    if (!nx) throw new Error("no next gameweek");
    kind = "live"; G = nx.id; deadline = Date.parse(nx.deadline_time); clock = Date.now();
    if (clock >= deadline) throw new Error("deadline passed: refusing to snapshot");
    bundle = { meta: { kind, gw: G, captured_at: new Date(clock).toISOString(), deadline: nx.deadline_time }, responses: {}, missing: {} }; live = true;
  } else if (mode === "backtest") {
    G = +arg("gw"); const season = arg("season"); if (season) { if (!/^20\d\d-\d\d$/.test(season)) throw new Error("--season like 2024-25"); sealedGuard(season, G); CACHE = SEASON_CACHE(season); }
    const bs = JSON.parse(fs.readFileSync(path.join(CACHE, "http", "_api_bootstrap_static_"))), ev = bs.events.find((e) => e.id === G);
    kind = season ? histKind(season) : "backtest"; deadline = Date.parse(ev.deadline_time); clock = deadline - 3 * 3600e3;
    bundle = { meta: { kind, gw: G, captured_at: new Date(clock).toISOString(), deadline: ev.deadline_time, ...(season ? { season, import_digest: JSON.parse(fs.readFileSync(path.join(CACHE, "import_manifest.json"))).digest } : {}),
      note: season ? `past season ${season} rebuilt from the public archive (backtest/hist_import.py) with data before the deadline: no odds, injury flags, news, notes or Pick Team; synthetic league` : "rebuilt from data before the deadline: no odds, injury flags, news, notes or Pick Team" }, responses: {}, missing: {} }; live = rebuiltSource(G);
  } else if (mode === "rerun" || mode === "add") {
    const f = arg("bundle"); bundle = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.resolve(f)))); bundle.missing = {};
    kind = bundle.meta.kind; G = bundle.meta.gw; deadline = Date.parse(bundle.meta.deadline); clock = Date.parse(bundle.meta.captured_at); live = null;
    if (bundle.meta.season) { sealedGuard(bundle.meta.season, G); CACHE = SEASON_CACHE(bundle.meta.season); }
  } else if (mode === "derive") {
    const f = arg("bundle"), src = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.resolve(f)))), fixes = arg("fix", "").split(",").filter(Boolean), K = arg("kind");
    const hist = /^hist-\d{4}$/.test(src.meta.kind);
    if (src.meta.kind !== "backtest" && !hist) throw new Error("derive works on rebuilt backtest bundles only");
    if (hist ? !(K && K.startsWith(src.meta.kind + "-") && /^hist-\d{4}-[a-z0-9-]+$/.test(K)) : !K || !/^backtest-[a-z0-9-]+$/.test(K)) throw new Error("--kind backtest-<name> (or hist-YYYY-<name> for a past season) required");
    if (hist) { sealedGuard(src.meta.season, src.meta.gw); CACHE = SEASON_CACHE(src.meta.season); }
    const inRel0 = path.relative(ROOT, path.resolve(f)), inSha0 = sha(fs.readFileSync(path.resolve(f)));
    const row0 = fs.readFileSync(path.join(PERF, "manifest.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).find((r) => r.path === inRel0);
    if (!row0 || row0.sha256 !== inSha0) throw new Error("source bundle not in the manifest or changed: " + inRel0);
    const d = deriveBundle(src, fixes, CACHE); bundle = d.b; bundle.missing = {};
    kind = K; G = bundle.meta.gw; deadline = Date.parse(bundle.meta.deadline); clock = Date.parse(bundle.meta.captured_at);
    // requests the source bundle never recorded (the corrected prices change which players a plan looks at) are rebuilt with
    // the same pre-deadline cut as the original backtest, and recorded into the new bundle
    live = rebuiltSource(G);
    bundle.meta = { ...bundle.meta, kind, derived_from: { path: inRel0, sha256: inSha0 }, fixes, changed: d.changed,
      note: bundle.meta.note + ". Historical-integrity variant: " + fixes.join(", ") + " replaced (backtest/snapshot.cjs derive)" };
    console.log(`derive GW${G} ${K}:`, JSON.stringify({ ...d.changed, fdr_rating: undefined }));
  } else throw new Error("usage: snapshot.cjs live|backtest --gw N|rerun --bundle f|add|derive");
  // fielded XI for the backtest captain-on-your-XI check: your picks for G are public only after the deadline, so they're used only
  // to evaluate the captain choice given the XI you fielded, never as an input to any projection.
  let fielded = null; if (/^backtest/.test(kind)) { try { const lp = JSON.parse(fs.readFileSync(path.join(CACHE, `lp${G}.json`))); fielded = lp.managers.find((m) => m.entry === 1965328).picks.map((x) => x[0]); } catch (e) { fielded = null; } }
  const stamp = bundle.meta.captured_at.replace(/[:.]/g, "-"), results = {};
  for (const m of models) {
    const src = recordingSource(bundle, live);
    const { out, errs } = await runModel(m, src, clock, fielded);
    results[m] = { schema: SCHEMA, kind, gw: G, captured_at: bundle.meta.captured_at, deadline: bundle.meta.deadline, model: { id: m, build_sha256: builds[m], query: MODELS[m].query }, seed: SEED_NOTE, errors: errs, ...out };
    console.log(`${kind} GW${G} ${m}: ${Object.keys(out.players).length} players, captain ${out.plan.cap}, xfers ${out.plan.xfers.length}, errors ${errs.length}`);
  }
  const bundleBuf = zlib.gzipSync(Buffer.from(JSON.stringify({ meta: bundle.meta, responses: bundle.responses })));
  const bundleSha = sha(bundleBuf);
  const fresh = (() => { const o = bundle.responses["odds"]; let odds = null; try { const j = JSON.parse(o.body); odds = { fetched: j.fetched ? new Date(j.fetched).toISOString() : null, gw: j.gw ?? null }; } catch (e) { odds = null; }
    return { odds, recorded_paths: Object.keys(bundle.responses).length, missing_paths: Object.keys(bundle.missing).length, not_available: Object.entries(bundle.responses).filter(([, r]) => r.status === 404).map(([k]) => k).slice(0, 40) }; })();
  if (mode === "add") {
    if (Object.keys(bundle.missing).length) throw new Error("requests missing from the bundle, not added: " + JSON.stringify(bundle.missing));
    const inRel = path.relative(ROOT, path.resolve(arg("bundle"))), inSha = sha(fs.readFileSync(path.resolve(arg("bundle"))));
    const loadJ = (f) => { const b = fs.readFileSync(f); return JSON.parse(f.endsWith(".gz") ? zlib.gunzipSync(b) : b); };
    const row = fs.readFileSync(path.join(PERF, "manifest.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).find((r) => r.path === inRel);
    if (!row || row.sha256 !== inSha) throw new Error("bundle not in the manifest or changed: " + inRel);
    const fresh0 = loadJ(path.join(ROOT, fs.readFileSync(path.join(PERF, "manifest.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).find((r) => r.type === "snapshot" && r.inputs_sha256 === inSha).path)).inputs.freshness;
    for (const [m, r] of Object.entries(results)) {
      r.inputs = { bundle: inRel, sha256: inSha, freshness: fresh0, added_later: new Date().toISOString() };
      const rel = `perf/snapshots/${kind}/gw${G}/${stamp}/${m}.json.gz`;
      manifest({ path: rel, sha256: writeOnce(rel, zlib.gzipSync(Buffer.from(JSON.stringify(r)))), type: "snapshot", kind, gw: G, model: m, build_sha256: builds[m], inputs_sha256: inSha, captured_at: bundle.meta.captured_at, deadline: bundle.meta.deadline, written_at: new Date().toISOString(), added_later: true });
    }
    return;
  }
  if (mode === "rerun") { const dir = arg("out", "/tmp/fc27-rerun"); fs.mkdirSync(dir, { recursive: true }); for (const [m, r] of Object.entries(results)) fs.writeFileSync(path.join(dir, m + ".json"), JSON.stringify(r)); console.log("rerun written to", dir, "missing", JSON.stringify(bundle.missing)); return; }
  const inRel = `perf/inputs/${kind}/gw${G}/${stamp}.json.gz`;
  manifest({ path: inRel, sha256: writeOnce(inRel, bundleBuf), type: "inputs", kind, gw: G, captured_at: bundle.meta.captured_at, deadline: bundle.meta.deadline, written_at: new Date().toISOString() });
  for (const [m, r] of Object.entries(results)) {
    r.inputs = { bundle: inRel, sha256: bundleSha, freshness: fresh };
    const rel = `perf/snapshots/${kind}/gw${G}/${stamp}/${m}.json.gz`;
    manifest({ path: rel, sha256: writeOnce(rel, zlib.gzipSync(Buffer.from(JSON.stringify(r)))), type: "snapshot", kind, gw: G, model: m, build_sha256: builds[m], inputs_sha256: bundleSha, captured_at: bundle.meta.captured_at, deadline: bundle.meta.deadline, written_at: new Date().toISOString() });
  }
}
// Other tools (backtest/xp_components.cjs) reuse the page harness without running a capture.
module.exports = { servePage, MODELS, recordingSource, ROOT, PERF, SEASON_CACHE, sealedGuard };
if (require.main === module) main().catch((e) => { console.error("FAILED:", e.message); process.exit(1); });
