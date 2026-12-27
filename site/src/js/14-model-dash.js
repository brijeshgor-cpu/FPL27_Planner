
  // =====================================================================================
  // Model tab (Model Performance dashboard, GW15): four sub-tabs (owner, GW15): Overview, Predictions (with the
  // expected-minutes breakdown), Decisions, and Backlog & versions. Reads only the committed performance data (perf/results/dash.json, built by
  // backtest/dashboard.py after every scheduled run): it never changes the model, its weights or a decision.
  // Every figure is labelled Backtest (rebuilt from data before each past deadline), Live shadow (captured before a real
  // deadline) or Simulated (league chances).
  // =====================================================================================
  const MD_RAW = "https://raw.githubusercontent.com/brijeshgor-cpu/FPL27_Planner/claude/lucid-lamport-bu8fxu/perf/results/dash.json";
  let MD = null, MD_ERR = null, MD_FROM = null, MD_P = null;
  // Sources (GW15 integrity audit): the clean backtest is the default and the only backtest used as evidence; the original
  // backtest is shown as "historical data limitations" (today's price, ownership, penalty order and FDR).
  const MD_CLEAN = "backtest-clean";
  const MDS = { src: store.get("mdSrc2", MD_CLEAN), split: store.get("mdSplit", "all"), prob: store.get("mdProb", "ps"), exp: store.get("mdExp", "exp-m-v0.1") };
  function loadPerf() {
    if (MD_P) return MD_P;
    const get = (u) => fetch(u, { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status)))).then((j) => { if (!j || j.schema !== 1) throw new Error("unexpected data"); return j; });
    MD_P = get("api/perf").then((j) => { MD_FROM = "site"; return j; })
      .catch(() => get(MD_RAW).then((j) => { MD_FROM = "repository"; return j; }))
      .then((j) => { MD = j; MD_ERR = null; return j; })
      .catch((e) => { MD_ERR = e.message || "unavailable"; MD_P = null; return null; });
    return MD_P;
  }
  const M_BASE = "baseline-v1", M_BENCH = "bench-naive-v1";
  const M_NAME = { "baseline-v1": "Baseline v1", "exp-a-v0.1": "Exp-A v0.1", "exp-s-v0.1": "Exp-S v0.1", "exp-s-v0.2": "Exp-S v0.2", "exp-m-v0.1": "Exp-M v0.1", "bench-naive-v1": "Benchmark", "bench-fpl-ep": "FPL's xP" };
  const M_SHORT = { "baseline-v1": "Base", "exp-a-v0.1": "Exp-A", "exp-s-v0.1": "Exp-S", "exp-s-v0.2": "Exp-S", "exp-m-v0.1": "Exp-M", "bench-naive-v1": "Bench", "bench-fpl-ep": "FPL" };
  const mdNm = (m) => `<span class="md-long">${esc(M_NAME[m] || m)}</span><span class="md-short">${esc(M_SHORT[m] || m)}</span>`;
  const M_COL = (m) => (m === M_BASE ? "var(--m-base)" : m === M_BENCH || m === "bench-fpl-ep" ? "var(--m-bench)" : "var(--m-exp)");
  const M_DASH = (m) => (m === M_BENCH || m === "bench-fpl-ep" ? "6 4" : "");
  // metric catalogue: name, how to show it, which way is better, and the plain-English tooltip
  const MET = {
    xp_mae: { n: "xP error", u: "pts", d: 2, lo: 1, tip: "Mean absolute error: the average gap between projected and actual points, per player per gameweek. Lower is better." },
    xp_rmse: { n: "xP error (RMSE)", u: "pts", d: 2, lo: 1, tip: "Root mean squared error: like the average gap, but big misses count more. Lower is better." },
    xp_bias: { n: "xP bias", u: "pts", d: 2, lo: 0, sign: 1, tip: "Projected minus actual on average. Positive means the model projects too high. Closest to 0 is best." },
    xp_spearman: { n: "Ranking quality", u: "", d: 3, lo: 0, tip: "Rank correlation within each gameweek between projected and actual points (1 = perfect order, 0 = none). Higher is better." },
    top20_pts: { n: "Top-20 points", u: "pts", d: 2, lo: 0, tip: "Average points actually scored by the 20 players the model ranked highest each gameweek. Higher is better." },
    xm_mae: { n: "Minutes error", u: "min", d: 1, lo: 1, tip: "Average gap between expected and actual minutes, per player per gameweek. Lower is better." },
    xm_bias: { n: "Minutes bias", u: "min", d: 1, lo: 0, sign: 1, tip: "Expected minus actual minutes on average. Positive means too many minutes expected." },
    start_brier: { n: "Start chance", u: "Brier", d: 3, lo: 1, tip: "Brier score of the chance to start (average squared gap between the chance and what happened; 0 is perfect). Lower is better." },
    p60_brier: { n: "60+ minutes chance", u: "Brier", d: 3, lo: 1, tip: "Brier score of the chance to play 60+ minutes. Lower is better." },
    ret_brier: { n: "Return chance", u: "Brier", d: 3, lo: 1, tip: "Brier score of the chance of a goal or assist. Lower is better." },
    haul_brier: { n: "Haul chance (10+)", u: "Brier", d: 3, lo: 1, tip: "Brier score of the chance of 10+ points. Lower is better." },
    xm_rmse: { n: "Minutes error (RMSE)", u: "min", d: 1, lo: 1, tip: "Root mean squared minutes error: big misses (a nailed starter who didn't play) count more. Lower is better." },
    xmS_mae: { n: "Minutes if he starts", u: "min", d: 1, lo: 1, tip: "Average miss of the expected minutes for players who started. Lower is better." },
    xmB_mae: { n: "Minutes off the bench", u: "min", d: 1, lo: 1, tip: "Average miss of the expected minutes for players who came on. Lower is better." },
    p80_brier: { n: "80+ minutes chance", u: "Brier", d: 3, lo: 1, tip: "Brier score of the chance to play 80+ minutes. Lower is better." },
    sub_brier: { n: "Sub appearance chance", u: "Brier", d: 3, lo: 1, tip: "Brier score of the chance to come off the bench (baseline: chance to play minus chance to start). Lower is better." },
    dnp_brier: { n: "No appearance chance", u: "Brier", d: 3, lo: 1, tip: "Brier score of the chance not to play at all. Lower is better." },
    cap_pts: { n: "Captain points", u: "pts/GW", d: 1, lo: 0, tip: "Points of the model's captain on the XI you actually fielded (the vice's if the captain didn't play), per gameweek. Higher is better." },
    cap_regret: { n: "Captain regret", u: "pts/GW", d: 1, lo: 1, tip: "Best possible captain in that XI minus the model's captain, per gameweek. Lower is better." },
  };
  const SPLITS = { all: "All gameweeks", tuning: "Tuning GW5–9", validation: "Validation GW10–13" };
  const PROBS = { ps: ["Start", "starting"], p60: ["60+ minutes", "playing 60+ minutes"], pret: ["Return", "a goal or assist"], hc: ["Haul 10+", "10+ points"], p80: ["80+", "playing 80+ minutes"], psub: ["Sub", "coming off the bench"], pdnp: ["No app.", "not playing"] };
  const POS4 = { 1: "GK", 2: "DEF", 3: "MID", 4: "FWD" };
  const mdFx = (v, d) => (v == null || !isFinite(v) ? "–" : (+v).toFixed(d));
  const mdPct = (v, d = 0) => (v == null ? "–" : (v * 100).toFixed(d) + "%");
  const mdLab = (k) => `<span class="lab md-lab md-${k}">${{ bt: "Backtest", btl: "Backtest · data limitations", live: "Live shadow", sim: "Simulated", fact: "Fact" }[k]}</span>`;
  const isBT = (k = MDS.src) => /^backtest/.test(k);
  const srcLab = (k = MDS.src) => mdLab(k === "live" ? "live" : k === "backtest" ? "btl" : "bt");
  const limitedNote = () => (MDS.src === "backtest" ? `<ul class="insights md-alert"><li class="warn"><div><div class="t">Historical data limitations: not used as evidence</div><div class="d">These backtests took price, ownership, penalty order and fixture difficulty from FPL's current data, not the values before each deadline. The ranking and top-20 edges they show run high (fixture difficulty from after the event). Shown for comparison only; the clean backtest is the evidence.</div></div></li></ul>` : "");
  const mdAgo = (iso) => { const m = Math.round((Date.now() - Date.parse(iso)) / 6e4); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
  const mdWhen = (iso) => new Date(iso).toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const srcOf = () => (MD && MD.metrics.sources[MDS.src]) || null;
  const mrow = (m, split) => { const s = srcOf(); return s && s.models && s.models[m] ? s.models[m][split || MDS.split] : null; };
  // a vs b, oriented as a − b whichever way round it was stored
  function mdCmp(a, b, split) {
    const s = srcOf(), c = s && s.compare && s.compare[split || MDS.split]; if (!c) return null;
    const flip = (v) => v.replace(/^better/, "§").replace(/^worse/, "better").replace(/^§/, "worse");
    if (c[`${a} vs ${b}`]) return c[`${a} vs ${b}`];
    const r = c[`${b} vs ${a}`]; if (!r) return null;
    const m = {}; Object.entries(r.metrics).forEach(([k, v]) => { m[k] = { diff: -v.diff, ci90: [-v.ci90[1], -v.ci90[0]], ci90_nested: v.ci90_nested ? [-v.ci90_nested[1], -v.ci90_nested[0]] : null, verdict: flip(v.verdict) }; });
    return { gameweeks: r.gameweeks, metrics: m };
  }
  function verdictChip(v, k) {
    if (!v || k === "xp_bias" || k === "xm_bias") return `<span class="vd vd-n">–</span>`;
    const t = v.verdict;
    if (/no detectable/.test(t)) return `<span class="vd vd-n" title="The 90% interval includes no difference">No clear difference</span>`;
    const good = /^better/.test(t), prac = /practical$/.test(t) && !/below/.test(t);
    return `<span class="vd ${good ? (prac ? "vd-g" : "vd-gs") : prac ? "vd-b" : "vd-bs"}" title="${esc(t)}">${good ? "Better" : "Worse"}${prac ? "" : ", small"}</span>`;
  }
  const diffTxt = (v, k) => { if (!v) return "–"; const d = MET[k] ? MET[k].d : 2; const s = (x) => (x > 0 ? "+" : "") + (+x).toFixed(d); return `${s(v.diff)} <small class="note">(${s(v.ci90[0])} to ${s(v.ci90[1])})</small>`; };
  // same-by-design: a model whose per-gameweek numbers match the baseline's exactly
  function sameAsBase(m) { const s = srcOf(); if (!s || !s.per_gw[m] || !s.per_gw[M_BASE]) return false; return JSON.stringify(Object.values(s.per_gw[m]).map((x) => [x.xp_mae, x.start_brier])) === JSON.stringify(Object.values(s.per_gw[M_BASE]).map((x) => [x.xp_mae, x.start_brier])); }

  // ---------- run status: failed, missed or due ----------
  function runState() {
    const R = MD.runs || {}, last = R.last_scheduled, now = Date.now(), first = Date.parse(R.first_scheduled || 0);
    if (!last) return now < first + 3600e3 ? { k: "info", t: `First scheduled run ${mdWhen(R.first_scheduled)}`, d: "Runs twice a day (05:17 and 17:17 UTC). Until then the data comes from manual runs." }
      : { k: "bad", t: "Scheduled run missed", d: `No scheduled run has reported since the first one was due (${mdWhen(R.first_scheduled)}). Check the scheduled task.` };
    const age = (now - Date.parse(last.finished_at || last.at)) / 3600e3;
    if (last.status !== "ok") return { k: "bad", t: `Last scheduled run failed (${esc(last.failed_step || "unknown step")})`, d: `${mdWhen(last.at)}. Nothing from that run was used. Validation: ${last.validation ? (last.validation.ok ? "passed" : last.validation.fails + " failure(s)") : "not run"}.` };
    if (age > (R.every_h || 12) + 1) return { k: "warn", t: "Scheduled run missed", d: `The last one finished ${mdAgo(last.finished_at)} (${mdWhen(last.finished_at)}); one is due every ${R.every_h || 12} hours.` };
    return { k: "good", t: `Last scheduled run OK, ${mdAgo(last.finished_at)}`, d: `${mdWhen(last.finished_at)} · snapshot ${esc(last.snapshot)} · ${last.new_files} new file(s).` };
  }
  // the owner's seven data foundation checks, each with its evidence
  function dataChecks() {
    const C = (MD.validation && MD.validation.checks) || {}, st = (k) => (C[k] ? C[k].status : "warn"), det = (k) => (C[k] ? [...C[k].fails, ...C[k].warns, ...(C[k].notes || [])] : ["Not checked yet."]);
    const worst = (...ks) => (ks.some((k) => st(k) === "fail") ? "fail" : ks.some((k) => st(k) === "warn") ? "warn" : "pass");
    const rs = runState(), R = MD.runs || {}, recent = R.recent || [];
    return [
      { s: worst("complete", "immutable"), n: "Pre-deadline snapshots complete and immutable", d: `${fmt(MD.snapshots)} model snapshots and ${fmt(MD.validation.files)} files, each hashed; none changed since it was saved.`, x: [...det("complete"), ...det("immutable")] },
      { s: st("identical"), n: "All models evaluated under identical conditions", d: "Same input bundle, same starting squad, same players and gameweeks for every model.", x: det("identical") },
      { s: st("leakage"), n: "No hindsight bias or data leakage", d: "Every capture before its deadline; rebuilt bundles hold nothing from the gameweek or later. One documented exception (below).", x: det("leakage") },
      { s: rs.k === "good" ? "pass" : rs.k === "info" ? "info" : "fail", n: "Scheduled runs complete successfully", d: rs.t + ". " + rs.d, x: recent.slice().reverse().map((r) => `${mdWhen(r.at)} · ${r.trigger} · ${r.status}${r.failed_step ? " at " + r.failed_step : ""} · snapshot ${r.snapshot} · ${r.new_files} new file(s)`) },
      { s: st("duplicates"), n: "Repeated runs create no duplicate records", d: "Files are write-once; a repeat run adds nothing (tested: second run, 0 new files). The evaluation uses one capture per gameweek and model.", x: det("duplicates") },
      { s: st("freshness"), n: "Inputs fresh at capture", d: "Odds age and missing requests for every capture.", x: [...det("freshness"), ...Object.values(MD.validation.freshness || {}).filter((f) => f.kind === "live").map((f) => `Live GW${f.gw} ${mdWhen(f.captured_at)}: odds ${f.odds_age_h} h old, ${f.recorded_paths} requests recorded, ${f.missing_paths} missing`)] },
      { s: "info", n: "Missing or insufficient data", d: `${MD.missing.length} items, listed below. Nothing is filled in with estimates.`, x: MD.missing.map((m) => `${m.what}: ${m.why}`) },
    ];
  }
  const DOT = { pass: "good", warn: "warn", fail: "bad", info: "info" };
  function checksHTML() {
    return `<ul class="md-checks">${dataChecks().map((c) => `<li class="${DOT[c.s]}"><details><summary><span class="md-dot"></span><b>${esc(c.n)}</b> <span class="md-st">${{ pass: "Pass", warn: "Warning", fail: "Fail", info: "Info" }[c.s]}</span></summary>
      <p class="d">${c.d}</p>${c.x && c.x.length ? `<ul class="md-x">${c.x.slice(0, 14).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}</details></li>`).join("")}</ul>`;
  }

  // ---------- charts (SVG, drawn at the box's real width; hover shows the values) ----------
  const CH = {};
  function chartBox(id, h, spec, legend) { CH[id] = { h, spec }; return `<div class="md-chart" data-mdc="${id}" style="height:${h}px" role="img" aria-label="${esc(spec.alt || "")}"></div>${legend || ""}`; }
  const legendHTML = (ms) => `<div class="md-leg" title="Where lines or dots coincide, the models gave the same figure; hover to see each">${ms.map((m) => `<span><i style="border-color:${M_COL(m)};${M_DASH(m) ? "border-top-style:dashed" : ""}"></i>${esc(M_NAME[m] || m)}</span>`).join("")}</div>`;
  function mdScale(d0, d1, r0, r1) { const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0); return (v) => r0 + (v - d0) * k; }
  function niceTicks(lo, hi, n = 4) { const st = Math.pow(10, Math.floor(Math.log10((hi - lo) / n || 1))), err = ((hi - lo) / n) / st, step = st * (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1); const t = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) t.push(+v.toFixed(6)); return t; }
  // spec: { type: "line" | "scatter" | "bars", series: [{ m, pts: [[x, y, label?]] }], xs?: [labels], yFmt, xFmt, y0?, diag?, alt }
  function drawChart(el) {
    const c = CH[el.dataset.mdc]; if (!c) return; const S = c.spec, W = Math.max(260, el.clientWidth), H = c.h, L = 44, R = 12, T = 10, B = 28;
    const all = S.series.flatMap((s) => s.pts.map((p) => p[1])).filter((v) => v != null && isFinite(v));
    if (!all.length) { el.innerHTML = `<p class="empty">No data for this selection.</p>`; return; }
    let lo = S.y0 != null ? Math.min(S.y0, ...all) : Math.min(...all), hi = Math.max(...all); if (S.diag) { lo = Math.min(lo, S.xMin ?? lo); hi = Math.max(hi, S.xMax ?? hi); }
    const pad = (hi - lo) * 0.08 || 0.5; lo = S.y0 != null && S.y0 >= lo ? lo : lo - pad; hi += pad;
    const ticks = niceTicks(lo, hi), y = mdScale(lo, hi, H - B, T);
    let xs, x;
    if (S.type === "bars" || S.cat) { xs = S.xs; const bw = (W - L - R) / xs.length; x = (i) => L + bw * (i + 0.5); }
    else { const xv = S.series.flatMap((s) => s.pts.map((p) => p[0])); const x0 = S.xMin ?? Math.min(...xv), x1 = S.xMax ?? Math.max(...xv); x = mdScale(x0, x1, L + 6, W - R - 6); xs = S.xTicks || niceTicks(x0, x1, 5); }
    let g = ticks.map((t) => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" class="md-grid"/><text x="${L - 6}" y="${y(t) + 4}" text-anchor="end" class="md-ax">${S.yFmt ? S.yFmt(t) : t}</text>`).join("");
    g += (S.type === "bars" || S.cat ? xs.map((lb, i) => `<text x="${x(i)}" y="${H - 8}" text-anchor="middle" class="md-ax">${esc(lb)}</text>`) : xs.filter((t, i) => i % Math.max(1, Math.ceil((xs.length * 40) / (W - L - R))) === 0).map((t) => `<text x="${x(t)}" y="${H - 8}" text-anchor="middle" class="md-ax">${S.xFmt ? S.xFmt(t) : t}</text>`)).join("");
    if (S.diag) { const a = Math.max(lo, S.xMin ?? lo), b = Math.min(hi, S.xMax ?? hi); g += `<line x1="${x(a)}" y1="${y(a)}" x2="${x(b)}" y2="${y(b)}" class="md-diag"/>`; }
    if (S.zero && lo < 0 && hi > 0) g += `<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" class="md-zero"/>`;
    const hov = [];
    if (S.type === "bars") {
      const n = S.series.length, gw = (W - L - R) / xs.length, bw = Math.min(18, (gw * 0.7) / n);
      S.series.forEach((s, j) => s.pts.forEach((p, i) => { if (p[1] == null) return; const cx = x(i) + (j - (n - 1) / 2) * (bw + 2), y1 = y(Math.max(0, lo)), y2 = y(p[1]);
        g += `<rect x="${cx - bw / 2}" y="${Math.min(y1, y2)}" width="${bw}" height="${Math.max(1, Math.abs(y1 - y2))}" rx="3" fill="${M_COL(s.m)}" ${M_DASH(s.m) ? `fill-opacity=".55" stroke="${M_COL(s.m)}" stroke-dasharray="3 2"` : ""}/>`;
        hov.push({ px: cx, py: y2, t: `${M_NAME[s.m] || s.m} · ${xs[i]}: ${p[2] || p[1]}` }); }));
    } else {
      S.series.forEach((s) => {
        const P = s.pts.filter((p) => p[1] != null).map((p) => [S.cat ? x(p[0]) : x(p[0]), y(p[1]), p]);
        if (S.type === "line" && P.length > 1) g += `<path d="${P.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join("")}" fill="none" stroke="${M_COL(s.m)}" stroke-width="2" ${M_DASH(s.m) ? `stroke-dasharray="${M_DASH(s.m)}"` : ""} stroke-linejoin="round"/>`;
        P.forEach((p) => { g += `<circle cx="${p[0]}" cy="${p[1]}" r="${S.type === "scatter" ? Math.max(3.5, Math.min(7, 2 + Math.sqrt(p[2][3] || 16) / 3)) : 3.5}" ${S.type === "scatter" && s.m !== M_BASE ? `fill="none" stroke="${M_COL(s.m)}" stroke-width="2.5"` : `fill="${M_COL(s.m)}" stroke="var(--surface)" stroke-width="2"`}/>`;
          hov.push({ px: p[0], py: p[1], xv: p[2][0], m: s.m, t: p[2][2] || `${M_NAME[s.m] || s.m}: ${p[2][1]}` }); });
      });
    }
    el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${g}<line class="md-xh" x1="0" x2="0" y1="${T}" y2="${H - B}" visibility="hidden"/></svg><div class="md-tip" hidden></div>`;
    const svg = el.querySelector("svg"), tip = el.querySelector(".md-tip"), xh = el.querySelector(".md-xh");
    const move = (ev) => {
      const r = svg.getBoundingClientRect(), mx = ev.clientX - r.left, my = ev.clientY - r.top;
      let pick;
      if (S.type === "line") { let bx = null, bd = 1e9; hov.forEach((h) => { const d = Math.abs(h.px - mx); if (d < bd) { bd = d; bx = h.px; } }); pick = bd < 40 ? hov.filter((h) => Math.abs(h.px - bx) < 0.5) : []; }
      else { let b = null, bd = 30; hov.forEach((h) => { const d = Math.hypot(h.px - mx, h.py - my); if (d < bd) { bd = d; b = h; } }); pick = b ? hov.filter((h) => Math.hypot(h.px - b.px, h.py - b.py) < 4) : []; }
      if (!pick.length) { tip.hidden = true; xh.setAttribute("visibility", "hidden"); return; }
      if (S.type === "line") { xh.setAttribute("x1", pick[0].px); xh.setAttribute("x2", pick[0].px); xh.setAttribute("visibility", "visible"); }
      tip.innerHTML = (S.type === "line" && S.xFmt ? `<b>${esc(String(S.xFmt(pick[0].xv)))}</b><br>` : "") + pick.map((h) => esc(h.t)).join("<br>"); tip.hidden = false;
      const tw = tip.offsetWidth, left = Math.min(Math.max(4, pick[0].px + 12), W - tw - 4); tip.style.left = (pick[0].px + 12 + tw > W ? Math.max(4, pick[0].px - tw - 12) : left) + "px"; tip.style.top = Math.max(0, Math.min(...pick.map((h) => h.py)) - 10) + "px";
    };
    svg.addEventListener("pointermove", move); svg.addEventListener("pointerdown", move); svg.addEventListener("pointerleave", () => { tip.hidden = true; xh.setAttribute("visibility", "hidden"); });
  }
  let MD_RZ = null;
  function drawCharts() { document.querySelectorAll("[data-mdc]").forEach(drawChart); }
  window.addEventListener("resize", () => { clearTimeout(MD_RZ); MD_RZ = setTimeout(() => { if (view === "model") drawCharts(); }, 150); });

  // ---------- the view ----------
  async function renderModel() {
    const app = $("#app"), sub = CUR ? CUR.id : "overview", title = { overview: "Model performance", how: "How the model works", testing: "What we're testing", predictions: "Prediction accuracy", decisions: "Decision quality", backlog: "Backlog & versions" }[sub] || "Model";
    app.innerHTML = `<section class="view md"><div class="panel-head"><h2>${title}</h2></div><p class="empty">Loading the performance data…</p></section>`;
    await loadPerf(); if (view !== "model") return;
    if (sub === "how") { // the tuned weights arrive with loadNotes(); draw now, redraw once they're in
      const draw = () => { if (view === "model" && CUR && CUR.id === "how") app.innerHTML = `<section class="view md"><div class="panel-head"><h2>${title}</h2></div>${mdHow()}</section>`; };
      draw(); loadNotes().then(draw).catch(() => {}); return;
    }
    if (sub === "testing") { // the testing board (perf/testing.json via dash.json); owner GW15
      app.innerHTML = `<section class="view md"><div class="panel-head"><h2>${title}</h2>${MD && MD.testing ? `<span class="note">Board updated ${mdAgo(MD.testing.updated)} · ${mdWhen(MD.testing.updated)}</span>` : ""}</div>${mdTesting()}</section>`;
      return;
    }
    if (!MD) { app.innerHTML = `<section class="view md"><div class="panel-head"><h2>${title}</h2></div><div class="panel"><p class="err">The performance data couldn't be loaded (${esc(MD_ERR || "unknown error")}). Nothing is shown rather than old or made-up figures. Reload to try again.</p></div></section>`; return; }
    // four sub-tabs (owner, GW15): the minutes breakdown sits under Predictions; Learning and Versions are one page
    const body = { overview: mdOverview, predictions: () => mdPredictions() + mdMinutes(), decisions: mdDecisions, backlog: () => mdLearning() + mdVersions() }[sub] || mdOverview;
    app.innerHTML = `<section class="view md"><div class="panel-head"><h2>${title}</h2><span class="note">Data built ${mdAgo(MD.generated_at)} · ${mdWhen(MD.generated_at)}${MD_FROM === "repository" ? " · read from the repository" : ""}</span></div>${body()}</section>`;
    wireModel(); drawCharts();
  }
  function wireModel() {
    $("#app").querySelectorAll("[data-mds]").forEach((b) => b.addEventListener("click", () => { const [k, v] = b.dataset.mds.split(":"); MDS[k] = v; store.set(k === "src" ? "mdSrc2" : "md" + k[0].toUpperCase() + k.slice(1), v); renderModel(); }));
  }
  const mdSeg = (k, opts, label) => `<div class="seg md-seg" role="group" aria-label="${esc(label)}">${Object.entries(opts).map(([v, n]) => `<button type="button" data-mds="${k}:${v}" aria-pressed="${MDS[k] === v}">${esc(n)}</button>`).join("")}</div>`;
  function filters(withSplit = true) {
    const live = MD.metrics.sources.live, liveN = live ? live.gameweeks.length : 0;
    return `<div class="md-filters">${mdSeg("src", { [MD_CLEAN]: "Backtest", live: `Live shadow${liveN ? "" : " (0)"}`, backtest: "Limited data" }, "Source")}${withSplit && isBT() ? mdSeg("split", { all: "All", tuning: "Tuning", validation: "Validation" }, "Gameweeks") : ""}</div>`;
  }
  function noLive() {
    const lv = MD.league && MD.league.live, caps = lv ? Object.values(lv)[0] : [];
    return `<div class="panel md-empty"><p><b>No live shadow results yet.</b> Live capture started before the GW15 deadline: ${caps && caps.length ? caps.map((c) => `GW${c.gw} saved ${mdWhen(c.captured_at)}`).join(", ") : "nothing saved yet"}. Each live gameweek is scored automatically once FPL marks it final, so the first live shadow results arrive after GW15. Backtest results are shown under Backtest.</p></div>`;
  }
  const expM = () => (MDS.exp && mrow(MDS.exp, "all") ? MDS.exp : "exp-m-v0.1");
  const verName = (id) => { const v = (MD.versions.models || []).find((x) => x.id === id); return v ? v.name : M_NAME[id] || id; };

  function mdOverview() {
    const V = MD.versions.models || [], live = V.find((v) => v.role === "live"), exps = V.filter((v) => v.role === "experimental" && !/^Superseded/.test(v.status));
    const rs = runState(), val = MD.validation, nf = val.ok, bt = MD.metrics.sources[MD_CLEAN] || MD.metrics.sources.backtest, live_ = MD.metrics.sources.live;
    const keepSrc = MDS.src; MDS.src = MD.metrics.sources[MD_CLEAN] ? MD_CLEAN : "backtest";
    try { return overviewBody(rs, val, nf, bt, live_); } finally { MDS.src = keepSrc; }
  }
  function overviewBody(rs, val, nf, bt, live_) {
    const V = MD.versions.models || [], live = V.find((v) => v.role === "live"), exps = V.filter((v) => v.role === "experimental" && !/^Superseded/.test(v.status));
    const B = bt && bt.models[M_BASE] && bt.models[M_BASE].all, N = bt && bt.models[M_BENCH] && bt.models[M_BENCH].all, X = bt && bt.models[expM()] && bt.models[expM()].all;
    const cB = bt ? (bt.compare.all || {})[`${M_BASE} vs ${M_BENCH}`] : null;
    // headline accuracy is the live model's (Exp-M v0.1 from GW15), not the rollback baseline's
    const LV = live ? live.id : M_BASE, LB = bt && bt.models[LV] && bt.models[LV].all, cL = bt ? (bt.compare.all || {})[`${LV} vs ${M_BENCH}`] : null;
    const vdL = (k) => (cL ? verdictChip(cL.metrics[k], k) : "");
    const lgB = MD.league.live && MD.league.live[M_BASE], lgA = MD.league.live && MD.league.live["exp-a-v0.1"], lb = lgB && lgB[lgB.length - 1], la = lgA && lgA[lgA.length - 1];
    const rec = MD.backlog && MD.backlog.recommendation, recIt = rec && MD.backlog.items.find((i) => i.id === rec.next);
    const tile = (k, v, s, lab) => `<div class="kpi"><span class="k">${k}</span><span class="v">${v}</span><span class="s">${s}</span>${lab || ""}</div>`;
    const vd = (k) => (cB ? verdictChip(cB.metrics[k], k) : "");
    const statusBanner = rs.k === "bad" || rs.k === "warn" || !nf ? `<ul class="insights md-alert"><li class="${!nf || rs.k === "bad" ? "bad" : "warn"}"><div><div class="t">${!nf ? "Validation failed: results are not trustworthy until fixed" : rs.t}</div><div class="d">${!nf ? esc((val.checks && Object.values(val.checks).flatMap((c) => c.fails).slice(0, 3).join(" · ")) || "") : rs.d}</div></div></li></ul>` : "";
    return `${statusBanner}
      <div class="md-strip">
        <div><span class="k">Live model</span><b>${esc(live ? M_NAME[live.id] || live.name : "–")} <span class="pill ok">${live && /^Conditionally/.test(live.status) ? "Live · conditional" : "Live"}</span></b>${V.filter((v) => v.role === "shadow").map((v) => `<span class="s">Shadow: ${esc(M_NAME[v.id] || v.name)} (rollback)</span>`).join("")}</div>
        <div><span class="k">Experimental</span>${exps.map((e) => `<b>${esc(M_NAME[e.id] || e.name)} <span class="pill">${esc(e.status.replace(/\s*\(.*\)$/, ""))}</span></b>`).join("")}</div>
        <div><span class="k">Validation</span><b class="${nf ? "md-ok" : "md-bad"}">${nf ? "Passed" : "Failed"}</b><span class="s">${fmt(val.files)} files · ${mdWhen(val.checked_at)}</span></div>
        <div><span class="k">Scheduled run</span><b class="md-${rs.k}">${esc(rs.t)}</b></div>
      </div>
      <div class="kpis md-kpis">
        ${tile("Gameweeks evaluated", bt ? bt.gameweeks.length : 0, `GW${bt ? bt.gameweeks[0] + "–" + bt.gameweeks[bt.gameweeks.length - 1] : "–"} backtest · ${live_ ? live_.gameweeks.length : 0} live shadow`, mdLab("bt"))}
        ${tile("Player predictions evaluated", fmt(B ? B.player_weeks : 0), `per model · ${fmt(MD.predictions_saved)} saved in ${MD.snapshots} snapshots`, mdLab("bt"))}
        ${tile("xP accuracy", LB ? mdFx(LB.xp_mae, 2) : "–", `${esc(M_NAME[LV] || LV)} (live), average miss, points · benchmark ${N ? mdFx(N.xp_mae, 2) : "–"}`, vdL("xp_mae"))}
        ${tile("Start-chance accuracy", LB ? mdFx(LB.start_brier, 3) : "–", `${esc(M_NAME[LV] || LV)} (live), Brier score, lower is better · benchmark ${N ? mdFx(N.start_brier, 3) : "–"}`, vdL("start_brier"))}
        ${tile("Mini-league win chance", lb ? mdPct(lb.win, 1) : "–", lb ? `top 3 ${mdPct(lb.top3)} · top 6 ${mdPct(lb.top6)} · GW${lb.gw}` : "no live capture yet", mdLab("sim"))}
      </div>
      <div class="panel"><div class="panel-head"><h3>Baseline vs experimental vs benchmark</h3>${mdLab("bt")}</div>
        <p class="lede">The same ${bt ? bt.gameweeks.length : 0} gameweeks and ${fmt(B ? B.player_weeks : 0)} player predictions for every model, each made with only the data available before that deadline.</p>
        ${bt ? headTable(["xp_mae", "xp_spearman", "top20_pts", "xm_mae", "start_brier", "cap_pts"], "all", "backtest", true) : noLive()}
        <p class="note">Verdicts compare each model with the benchmark (a simple last-4-gameweeks average) on 90% intervals resampled by gameweek. "Small" means real but under the practical threshold (thresholds are proposals awaiting your approval). Exp-A changes only league chances, so its player predictions equal the baseline's by design. Full detail in Predictions.</p></div>
      <div class="grid-2">
        <div class="panel"><div class="panel-head"><h3>Mini-league chances</h3>${mdLab("sim")}</div>${lb ? `
          <table class="md-tbl"><thead><tr><th>Model</th><th class="n">Win</th><th class="n">Top 3</th><th class="n">Top 6</th><th class="n md-xb">Avg finish</th></tr></thead><tbody>
          <tr><td><i class="md-sw" style="background:var(--m-base)"></i>Baseline v1 <small class="note">live</small></td><td class="n"><b>${mdPct(lb.win, 1)}</b></td><td class="n">${mdPct(lb.top3)}</td><td class="n">${mdPct(lb.top6)}</td><td class="n md-xb">${mdFx(lb.pos, 1)}</td></tr>
          ${la ? `<tr><td><i class="md-sw" style="background:var(--m-exp)"></i>Exp-A v0.1 <small class="note">refining</small></td><td class="n"><b>${mdPct(la.win, 1)}</b></td><td class="n">${mdPct(la.top3)}</td><td class="n">${mdPct(la.top6)}</td><td class="n md-xb">${mdFx(la.pos, 1)}</td></tr>` : ""}</tbody></table>
          <p class="note">8,000 simulated seasons to GW38 from the GW${lb.gw} snapshot (${mdWhen(lb.captured_at)}), steady strategy. Exp-A shares player outcomes between managers; its backtest verdict was "refine" and its chase figures are known to run high (chase: ${mdPct(la ? la.chase.win : null, 1)} vs ${mdPct(lb.chase.win, 1)}). These are simulations, not results: no model can yet be judged on league outcomes.</p>` : `<p class="empty">No live capture yet.</p>`}</div>
        <div class="panel"><div class="panel-head"><h3>Next recommended improvement</h3></div>${rec && recIt ? `
          <ul class="insights"><li class="info"><div><div class="t">${esc(rec.next)}: ${esc(rec.title)} <span class="lab lab-asm">Recommendation</span></div>
          <div class="d">Priority ${esc(recIt.priority)} · impact ${recIt.impact}/5 · confidence ${recIt.confidence}/5 · frequency ${recIt.frequency}/5 · complexity ${recIt.complexity}/5. ${recIt.auto && recIt.auto.vs ? `Latest evidence: ${esc(MET[(recIt.auto && "start_brier") || ""] ? "start chance Brier" : "")} ${recIt.auto.value != null ? mdFx(recIt.auto.value, 3) : ""} vs benchmark ${recIt.auto.vs.diff > 0 ? "+" : ""}${mdFx(recIt.auto.vs.diff, 4)} (${mdFx(recIt.auto.vs.ci90[0], 4)} to ${mdFx(recIt.auto.vs.ci90[1], 4)}).` : ""}</div>
          <div class="unc"><b>Main uncertainty:</b> 9 backtest gameweeks without injury flags; the live shadow (from GW15) will confirm or weaken it. A recommendation only: nothing changes without your approval.</div></div></li></ul>
          <p class="note">Re-ranked after every finished gameweek: impact × confidence × frequency ÷ complexity over open items. ${rec.after_gw ? `Last review after GW${rec.after_gw}.` : ""} Full list in Learning.</p>` : `<p class="empty">No recommendation yet.</p>`}</div>
      </div>
      ${integrityHTML()}
      <div class="panel"><div class="panel-head"><h3>Data foundation checks</h3></div>${checksHTML()}</div>
      <details class="md-more"><summary>How these numbers are calculated</summary>${methodHTML()}</details>`;
  }
  function methodHTML() {
    const M = MD.metrics, th = (M.practical && M.practical.values) || {};
    return `<div class="md-method">
      <p><b>Pool:</b> ${esc(M.pool || "")}. <b>Benchmark:</b> a player's last-4-gameweek average points, smoothed start share; it captains the highest in the XI you fielded. Independent of every FC27 model.</p>
      <p><b>Uncertainty:</b> players in the same gameweek share shocks (fixtures, rotation, a team collapsing), so the ${M.bootstrap ? M.bootstrap.B : ""}-draw bootstrap resamples whole gameweeks, paired between models (seed ${M.bootstrap ? M.bootstrap.seed : ""}). A nested gameweek → club bootstrap is the sensitivity check (25–60% wider). <b>90% intervals:</b> with ~9 gameweeks a 95% interval would block almost every real gain, and a version can be rolled back the next week.</p>
      <p><b>Statistical vs practical:</b> "significant" means the 90% interval excludes no difference; "practical" means the gain also beats a minimum worth acting on. Proposed minimums (<b>awaiting your approval</b>): ${Object.entries(th).filter(([k]) => MET[k]).map(([k, v]) => `${MET[k].n} ${v}`).join(" · ")}.</p>
      <p><b>Labels:</b> ${mdLab("bt")} rebuilt from data before each past deadline (no odds, flags or news) · ${mdLab("live")} captured before a real deadline, scored after · ${mdLab("sim")} simulated league chances.</p></div>`;
  }
  // compact comparison table (Overview) and the full one (Predictions)
  function headTable(keys, split, src, compact) {
    const ex = expM(), ms = [M_BASE, ex, M_BENCH].filter((m) => mrow(m, split)), cB = mdCmp(M_BASE, M_BENCH, split), cX = mdCmp(ex, M_BASE, split), same = sameAsBase(ex);
    return `<div class="tbl-wrap"><table class="md-tbl md-cmp${compact ? " md-compact" : ""}"><thead><tr><th>Measure</th>${ms.map((m) => `<th class="n"><i class="md-sw" style="background:${M_COL(m)}"></i>${mdNm(m)}</th>`).join("")}<th>${mdNm(M_BASE)} vs ${mdNm(M_BENCH)}</th><th class="md-xb">${mdNm(ex)} vs ${mdNm(M_BASE)}</th></tr></thead><tbody>
      ${keys.filter((k) => ms.some((m) => mrow(m, split)[k] != null)).map((k) => `<tr><td><span class="md-mn" title="${esc(MET[k].tip)}">${esc(MET[k].n)}</span> <small class="note">${MET[k].u}</small></td>
        ${ms.map((m) => { const v = mrow(m, split)[k]; return `<td class="n">${v == null ? `<small class="note">not modelled</small>` : (MET[k].sign && v > 0 ? "+" : "") + mdFx(v, MET[k].d)}</td>`; }).join("")}
        <td>${cB ? verdictChip(cB.metrics[k], k) : ""} <small class="md-ci">${cB && cB.metrics[k] ? diffTxt(cB.metrics[k], k) : ""}</small></td>
        <td class="md-xb">${same ? `<small class="note">same by design</small>` : `${cX ? verdictChip(cX.metrics[k], k) : ""} <small class="md-ci">${cX && cX.metrics[k] ? diffTxt(cX.metrics[k], k) : ""}</small>`}</td></tr>`).join("")}
      </tbody></table></div>`;
  }

  function mdPredictions() {
    const s = srcOf();
    if (!s) return filters() + noLive();
    const ex = expM(), ms = [M_BASE, ex, M_BENCH].filter((m) => s.models[m]), split = isBT() ? MDS.split : "all";
    const rg = { all: null, tuning: [5, 9], validation: [10, 13] }[split], inR = (g) => !rg || (g >= rg[0] && g <= rg[1]);
    const gws = s.gameweeks.filter(inR), lab = srcLab();
    const expOpts = {}; Object.keys(s.models).filter((m) => /^exp-/.test(m)).forEach((m) => (expOpts[m] = M_NAME[m] || m));
    const pg = (m) => s.per_gw[m] || {};
    // cumulative: running average error and running total of top-20 points
    const cum = (m, k, avg) => { let t = 0, n = 0; return gws.map((g) => { const r = pg(m)[g]; if (!r || r[k] == null) return [g, null]; const w = avg ? r.n : 1; t += r[k] * w; n += w; return [g, avg ? t / n : t, `${M_NAME[m]}: ${(avg ? t / n : t).toFixed(2)}`]; }); };
    const lineGW = (id, opts) => chartBox(id, 210, { type: "line", alt: opts.alt, xFmt: (g) => "GW" + g, xTicks: gws, yFmt: (v) => (+v).toFixed(opts.d ?? 1), zero: opts.zero, series: ms.map((m) => ({ m, pts: opts.pts(m) })) }, legendHTML(ms));
    const xb = (m) => { const r = s.models[m][split]; return r && r.xp_bins ? Object.values(r.xp_bins.bins).map((b) => [b.pred, b.act, `${M_NAME[m]}: projected ${b.pred.toFixed(2)}, scored ${b.act.toFixed(2)} (${b.n} players)`, b.n]) : []; };
    const pb = (m) => { const r = s.models[m][split]; const b = r && r.prob_bins && r.prob_bins.probs[MDS.prob]; return b ? Object.values(b).map((q) => [q.pred, q.act, `${M_NAME[m]}: predicted ${mdPct(q.pred)}, happened ${mdPct(q.act)} (${q.n})`, q.n]) : []; };
    const posKeys = ["1", "2", "3", "4"];
    const posPts = (m, f) => posKeys.map((t, i) => { const r = s.models[m][split], q = r && r.pos && r.pos[t]; return [i, q ? q[f] : null, q ? `${(q[f] > 0 && f === "bias" ? "+" : "")}${q[f].toFixed(2)} pts (n=${q.n})` : ""]; });
    const probHas = (m) => { const r = s.models[m][split]; return !!(r && r.prob_bins && r.prob_bins.probs[MDS.prob]); };
    const perGwRows = gws.map((g) => `<tr><td>GW${g}</td>${ms.map((m) => { const r = pg(m)[g] || {}; return `<td class="n">${mdFx(r.xp_mae, 2)}</td><td class="n">${r.xp_bias != null ? (r.xp_bias > 0 ? "+" : "") + mdFx(r.xp_bias, 2) : "–"}</td><td class="n">${mdFx(r.xp_spearman, 2)}</td>`; }).join("")}<td class="n">${(pg(M_BASE)[g] || {}).n || "–"}</td></tr>`).join("");
    return `${filters()}${limitedNote()}
      ${Object.keys(expOpts).length > 1 ? `<div class="md-filters"><span class="note">Experimental model:</span>${mdSeg("exp", expOpts, "Experimental model")}</div>` : ""}
      <p class="lede">${gws.length} gameweeks (GW${gws[0]}–${gws[gws.length - 1]}) · ${fmt(s.models[M_BASE][split] ? s.models[M_BASE][split].player_weeks : 0)} player predictions per model · ${lab}${sameAsBase(ex) ? ` · ${esc(M_NAME[ex])} makes the same player predictions as the baseline by design (it changes league chances only).` : ""}</p>
      <div class="panel"><div class="panel-head"><h3>Model comparison</h3>${lab}</div>
        ${headTable(Object.keys(MET), split, MDS.src)}
        <p class="note">Hover or tap a measure's name for what it means. Differences are the first model minus the second, with the 90% interval in brackets (paired, resampled by gameweek). "Not modelled": the benchmark has no such forecast.</p>
        <details class="md-more"><summary>Nested intervals (gameweek → club) and method</summary>${nestedHTML(split)}${methodHTML()}</details></div>
      <div class="grid-2">
        <div class="panel"><div class="panel-head"><h3>Cumulative xP error</h3>${lab}</div><p class="note">Running average miss in points, gameweek by gameweek. Lower is better.</p>
          ${lineGW("mdCumMae", { alt: "Running average xP error by gameweek", d: 2, pts: (m) => cum(m, "xp_mae", true) })}</div>
        <div class="panel"><div class="panel-head"><h3>Cumulative top-20 points</h3>${lab}</div><p class="note">Running total of the average points scored by each model's top 20 picks. Higher is better.</p>
          ${lineGW("mdCumTop", { alt: "Running total of top-20 points by gameweek", d: 0, pts: (m) => cum(m, "top20_pts", false) })}</div>
      </div>
      <div class="grid-2">
        <div class="panel"><div class="panel-head"><h3>Predicted vs actual points</h3>${lab}</div><p class="note">Players grouped by projected xP: average projected (across) against average scored (up). On the dashed diagonal is perfect; below it means too high. Dot size shows how many players.</p>
          ${chartBox("mdPva", 240, { type: "scatter", alt: "Predicted against actual points by xP band", diag: true, y0: 0, xMin: 0, xMax: 9, yFmt: (v) => (+v).toFixed(0), xFmt: (v) => (+v).toFixed(0), xTicks: [0, 2, 4, 6, 8], series: ms.map((m) => ({ m, pts: xb(m) })) }, legendHTML(ms))}</div>
        <div class="panel"><div class="panel-head"><h3>Prediction error trend</h3>${lab}</div><p class="note">Each gameweek's average miss (points). Spikes are hard gameweeks for every model; the gap between lines is what matters.</p>
          ${lineGW("mdErrGw", { alt: "xP error by gameweek", d: 2, pts: (m) => gws.map((g) => [g, (pg(m)[g] || {}).xp_mae ?? null, `${M_NAME[m]}: ${mdFx((pg(m)[g] || {}).xp_mae, 2)} pts`]) })}
          <details class="md-more"><summary>Bias by gameweek</summary>${lineGW("mdBiasGw", { alt: "xP bias by gameweek", d: 1, zero: true, pts: (m) => gws.map((g) => [g, (pg(m)[g] || {}).xp_bias ?? null, `${M_NAME[m]}: ${mdFx((pg(m)[g] || {}).xp_bias, 2)} pts`]) })}<p class="note">Projected minus actual: above 0 means too high.</p></details></div>
      </div>
      <div class="grid-2">
        <div class="panel"><div class="panel-head"><h3>Accuracy by position</h3>${lab}</div><p class="note">Average miss in points by position. Forwards are hardest: fewer, more volatile returns.</p>
          ${chartBox("mdPos", 210, { type: "bars", alt: "xP error by position", y0: 0, xs: posKeys.map((t) => POS4[t]), yFmt: (v) => (+v).toFixed(1), series: ms.map((m) => ({ m, pts: posPts(m, "mae") })) }, legendHTML(ms))}
          <details class="md-more"><summary>Bias and sample by position</summary><div class="tbl-wrap"><table class="md-tbl"><thead><tr><th>Model</th>${posKeys.map((t) => `<th class="n">${POS4[t]}</th>`).join("")}</tr></thead><tbody>
            ${ms.map((m) => `<tr><td>${esc(M_NAME[m])}</td>${posKeys.map((t) => { const q = (s.models[m][split].pos || {})[t]; return `<td class="n">${q ? `${q.bias > 0 ? "+" : ""}${q.bias.toFixed(2)} <small class="note">n=${q.n}</small>` : "–"}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div><p class="note">Bias: projected minus actual points.</p></details></div>
        <div class="panel"><div class="panel-head"><h3>Probability calibration</h3>${lab}</div>
          <div class="md-filters">${mdSeg("prob", Object.fromEntries(Object.entries(PROBS).map(([k, v]) => [k, v[0]])), "Probability")}</div>
          <p class="note">When the model says X% for ${PROBS[MDS.prob][1]}, how often did it happen? On the diagonal is well calibrated; below it, too confident.</p>
          ${chartBox("mdCal", 240, { type: "scatter", alt: "Probability calibration", diag: true, y0: 0, xMin: 0, xMax: 1, yFmt: (v) => Math.round(v * 100) + "%", xFmt: (v) => Math.round(v * 100) + "%", xTicks: [0, 0.25, 0.5, 0.75, 1], series: ms.filter(probHas).map((m) => ({ m, pts: pb(m) })) }, legendHTML(ms.filter(probHas)))}</div>
      </div>
      <details class="md-more panel"><summary>Gameweek by gameweek</summary><div class="tbl-wrap"><table class="md-tbl"><thead><tr><th></th>${ms.map((m) => `<th class="n" colspan="3">${esc(M_NAME[m])}</th>`).join("")}<th class="n">Players</th></tr>
        <tr><th>GW</th>${ms.map(() => `<th class="n">Error</th><th class="n">Bias</th><th class="n">Rank</th>`).join("")}<th></th></tr></thead><tbody>${perGwRows}</tbody></table></div></details>`;
  }
  function nestedHTML(split) {
    const ex = expM(), cB = mdCmp(M_BASE, M_BENCH, split), cX = mdCmp(ex, M_BASE, split);
    const row = (c, k) => (c && c.metrics[k] && c.metrics[k].ci90_nested ? `${c.metrics[k].ci90_nested.map((v) => (v > 0 ? "+" : "") + v.toFixed(MET[k] ? MET[k].d : 2)).join(" to ")}` : "–");
    return `<div class="tbl-wrap"><table class="md-tbl"><thead><tr><th>Measure</th><th>Baseline vs benchmark</th><th>${esc(M_NAME[ex])} vs baseline</th></tr></thead><tbody>
      ${["xp_mae", "xp_rmse", "xp_bias_abs", "start_brier"].filter((k) => MET[k] || k === "xp_bias_abs").map((k) => `<tr><td>${MET[k] ? MET[k].n : "|xP bias|"}</td><td>${row(cB, k)}</td><td>${row(cX, k)}</td></tr>`).join("")}</tbody></table></div>
      <p class="note">Nested intervals resample gameweeks, then clubs within each gameweek, so team-level shocks count too. Available for the measures summed per club.</p>`;
  }

  // ---------- Historical data integrity (Overview) ----------
  function integrityHTML() {
    const S = MD.metrics.sources, ks = ["backtest-clean", "backtest", "backtest-pit", "backtest-nopens", "backtest-fdrd", "backtest-fdrflat"].filter((k) => S[k]);
    if (!ks.length) return "";
    const nm = { "backtest-clean": "Clean (evidence)", backtest: "Original (limited)", "backtest-pit": "Genuine price & ownership only", "backtest-nopens": "No penalty order only", "backtest-fdrd": "FDR from earlier results only", "backtest-fdrflat": "No FDR (all 3)" };
    const cmp = (k, a, b) => { const c = (S[k].compare_by_split || {}).all || S[k].compare || {}; const r = c[`${a} vs ${b}`]; if (r) return r.metrics; const q = c[`${b} vs ${a}`]; if (!q) return null; const m = {}; Object.entries(q.metrics).forEach(([x, v]) => (m[x] = { diff: -v.diff, ci90: [-v.ci90[1], -v.ci90[0]] })); return m; };
    const cell = (m, k) => (m && m[k] ? `${m[k].diff > 0 ? "+" : ""}${mdFx(m[k].diff, MET[k].d)} <small class="note">(${mdFx(m[k].ci90[0], MET[k].d)} to ${mdFx(m[k].ci90[1], MET[k].d)})</small>` : "–");
    const A = MD.integrity && MD.integrity.anchor, P = MD.integrity && MD.integrity.per_gw;
    const g5 = P && P["5"], g14 = P && P["14"];
    return `<div class="panel"><div class="panel-head"><h3>Historical data integrity</h3>${mdLab("bt")}</div>
      <p class="lede">The original backtests took four fields from FPL's current data instead of their values before each deadline: price, ownership, penalty order and fixture difficulty (FDR). The leakage check passed because it inspects only gameweek-dated data (matches, minutes, points), which was cut correctly; these four are static fields with no date. Each was replaced and the backtests re-run on identical inputs otherwise.</p>
      <div class="tbl-wrap"><table class="md-tbl"><thead><tr><th>Backtest</th><th class="n">Baseline xP error</th><th>Baseline vs benchmark: ranking</th><th>Baseline vs benchmark: top-20 pts</th><th class="md-xb">Exp-M vs baseline: xP error</th></tr></thead><tbody>
      ${ks.map((k) => { const B = (S[k].models[M_BASE] || {}).all || {}; const c1 = cmp(k, M_BASE, M_BENCH), c2 = cmp(k, "exp-m-v0.1", M_BASE); return `<tr${k === MD_CLEAN ? ' class="md-hl"' : ""}><td><b>${esc(nm[k])}</b></td><td class="n">${mdFx(B.xp_mae, 3)}</td><td>${cell(c1, "xp_spearman")}</td><td>${cell(c1, "top20_pts")}</td><td class="md-xb">${cell(c2, "xp_mae")}</td></tr>`; }).join("")}</tbody></table></div>
      <p class="note">What each field touches: <b>FDR</b> drives the backtest's 1-GW projection (no odds then), fixture runs, momentum and sell cases, so today's FDR (set after results were known) flattered the ranking and top-20 edges. <b>Price</b> sets budgets and which buys are affordable (GW5: ${g5 ? `${g5.price_diff_players} players differed, average £${g5.price_mae_m}m` : "–"}; GW14: ${g14 ? g14.price_diff_players : "–"}). <b>Ownership</b> only picks the news shortlist and sort orders (league ownership comes from the real league picks). <b>Penalty order</b> affects captain reasons and bench order, not xP, so removing it changes no accuracy figure. Genuine prices and ownership were recovered from FPL's per-match history; penalty order and FDR before GW12 can't be recovered${A ? ` (from the 22 Nov copy: penalty takers changed at ${A.pens_first_choice_changed_teams.length} clubs, FDR unchanged on all ${A.fdr_fixtures} fixtures)` : ""}.</p></div>`;
  }

  // ---------- Decisions (Phase 3) ----------
  const dName = (m) => (m === "you" ? "Your actual" : M_NAME[m] || m);
  const pn = (id) => (id && typeof E !== "undefined" && E[id] ? esc(E[id].web_name) : id ? "#" + id : "–");
  // Model → How it works (owner, GW15): the live engine in plain words. Values are read from the running code, so the page
  // can't drift from what the model does; it needs no performance data.
  function mdHow() {
    const on = (b) => `<span class="lab md-lab md-${b ? "live" : "sim"}">${b ? "Live" : "Off (rolled back)"}</span>`, f2 = (v) => (+v).toFixed(2);
    const wP = tuneWP(stratHistW()), live = MD && (MD.versions.models || []).find((v) => v.role === "live");
    const card = (t, d, lbl = "") => `<li class="info"><div><div class="t">${t}</div><div class="d">${d}</div>${lbl ? `<div class="unc">${lbl}</div>` : ""}</div></li>`;
    const tuned = btOK() ? "tuned on past gameweeks" : "the default until the tuning on past gameweeks has run";
    return `<div class="panel md-sum"><div class="panel-head"><h3>The model in one line</h3>${live ? `<span class="note">Live version: ${esc(live.name || live.id)}</span>` : ""}</div>
      <p>For every player the model works out <b>expected points (xP)</b> for each of the next gameweeks: what he should score if he plays, times the chance he plays. Every decision on the site (captain, starting XI, bench, transfers, chips) is then a search for the option with the most expected points over the planning horizon, with your mini-league position deciding how much risk to take when options are close.</p></div>
    <div class="panel"><div class="panel-head"><h3>1. What goes in</h3></div><ul class="insights">
      ${card("FPL data, refreshed on every load", "Players, prices, flags, fixtures, your squad, bank and free transfers (from Pick Team), and every player's match-by-match stats (minutes, goals, assists, xG, xA, clean sheets, defensive contributions, bonus) for the season.")}
      ${card("Bookmaker odds", "Match results and goal totals, with the bookmaker's margin removed, give each team's expected goals and clean sheet chance for the next gameweek. Anytime-scorer odds are shown alongside. They refresh daily at about 11am UK time and 3 days and 1 day before each deadline.")}
      ${card("Team news, midweek matches and your notes", "BBC and Guardian news feeds, Champions League, Europa League and cup line-ups (a full midweek game lowers the chance of starting at the weekend), and your own notes, added on each player's page.")}
      ${card("Not available for free", "Shots, big chances, key passes and box touches aren't in FPL's data, so the model doesn't guess them.", mdLab("fact"))}
    </ul></div>
    <div class="panel"><div class="panel-head"><h3>2. Expected points if he plays</h3></div><ul class="insights">
      ${card("Two estimates, blended", `<b>Underlying numbers</b> (${Math.round((1 - wP) * 100)}%): FPL's scoring rules applied to his xG and xA per 90, clean sheets from his team's expected goals against, defensive contributions, saves and bonus. <b>Points record</b> (${100 - Math.round((1 - wP) * 100)}%): recent form and points per game. The split comes from your strategy setting, tuned on past gameweeks.`)}
      ${card("Pulled towards the average", `Small samples are shrunk towards the average regular starter in his position (xG and xA by minutes / (minutes + 900); form by games / (games + ${tuneK()})), so one big haul or a quiet spell doesn't swing him much. Form counts ${Math.round(tuneFormW() * 100)}% against points per game, a weight ${tuned}.`)}
      ${card("Fixtures", `Next gameweek: the odds, compared with his team's own normal level (so team strength isn't counted twice). Later weeks: fixture difficulty blended with the opponent's recent xG for and against. Clean sheet chances on those weeks are scaled ×${f2(csCal())} to match how often they were really kept (${tuned}).`)}
      ${card("Adjusted by results", "Each position's projections are recalibrated against what players actually earned, and context corrections learn whether easy fixtures, home games, penalty takers or leaky opponents were under- or over-rated. Both are small and capped.")}
    </ul></div>
    <div class="panel"><div class="panel-head"><h3>3. Will he play?</h3></div><ul class="insights">
      ${card(`Minutes: Exp-M v0.1 ${on(MIN_LIVE)}`, "Separate chances that he starts, comes off the bench, plays 60+ and 80+ minutes, or doesn't appear, learned from his recent matches. Appearance and clean sheet points only count when he plays. The previous minutes model (Baseline v1) runs alongside as a shadow and is the rollback.")}
      ${card(`Suspensions aren't selection calls ${on(BAN_FIX_LIVE)}`, "Matches a player missed through a ban (a red card, or the 5th or 10th yellow) are left out of his recent minutes, so a suspended starter coming back isn't read as dropped. Example: Thiago's GW11–13 ban had counted as three matches unused (68% to start).", `Switched off on 27 Dec, your call after it failed the backtest in all three seasons: it over-corrected players back from a ban (R-14)`)}
      ${card("Availability, bans and news", "FPL's injury flags (with what flags like 75% really meant in past gameweeks), suspensions, team news since the flag, and midweek rotation. Strong negative news halves his xP.")}
      ${card("Your notes", "Tags such as trust (+10%), rotation, injury, avoid (never suggested as a buy) and hold (never sold), plus phrases like 'on pens' or 'knock'. Every recommendation that a note changes says so.")}
    </ul></div>
    <div class="panel"><div class="panel-head"><h3>4. The decisions</h3></div><ul class="insights">
      ${card("Captain and vice", `Every option within ${f2(Math.max(stratDiff(), 0.6))} xP of the best is compared, not just the top two: xP + ${capHaulW()} × haul chance (the weight is learned from results after 4 gameweeks), plus a league factor${stratDiff() <= 0 ? " (off: your differentials setting is Off)" : ": when chasing, captains your rivals haven't picked; when protecting a lead, the popular one"}. The vice is a dependable starter.`)}
      ${card("Starting XI and bench", "The strongest legal XI by xP. The bench is ordered by points if called on, with credit for haul chance and penalties and a penalty for a defender whose team is under 30% to keep a clean sheet. A higher-ceiling order is shown when it costs little.")}
      ${card(`Transfers: move now, wait or roll ${on(TRANSFER_SEARCH_ENABLED)}`, `Compares moving now, waiting a week and rolling, on the best XI for each of the next 5 gameweeks, less hits and with credit for free transfers kept. Buys must pass the buy check: fit, starting ${Math.round(stratNailed() * 100)}%+ of matches, 45+ minutes in his last match and ${minMins()}+ minutes this season. A player who just returned and has an easy next fixture is kept for a week.`, `${mdLab("bt")} +1.41 points a gameweek over the old one-week pick (2025/26 GW5–19 validation)`)}
      ${card(`Chips ${on(FREE_HIT_SQUAD_ENABLED)}`, "Each chip left is valued week by week to the end of its window, and the best week is planned (one chip a week). The Free Hit is valued with a full legal squad within your budget, with captain and automatic subs, against the plan without it.")}
      ${card("Mini-league", "8,000 simulated seasons give your chances of the title and the paid places. When the xP difference between options is small, the plan leans to the one that helps those chances: differentials when chasing, cover when protecting.")}
    </ul></div>
    <div class="panel"><div class="panel-head"><h3>5. How it learns and stays safe</h3></div><ul class="insights">
      ${card("Every plan is saved and scored", "The plan is saved before each deadline. Afterwards the site checks the captain, transfers, warnings, bench order and team-news calls against what happened, and feeds the lessons back into the weights above.")}
      ${card("Changes are tested before going live", "A new version must beat the live model on clean past data in two seasons (error, spread and bias), with captain and XI decisions no worse. It goes live behind a switch, so it can be rolled back at once. Accuracy and decision results are on the other Model tabs.")}
    </ul></div>${MD ? "" : `<p class="note">Live version details couldn't be loaded; the description above comes from the running site.</p>`}`;
  }
  // Model → Testing (owner, GW15): what Claude and Codex are testing, the timetable, results as they arrive and the
  // decision on each (go live or not). Reads perf/testing.json (through dash.json), which Claude keeps current; the page
  // never works anything out itself, except which steps are late (due date passed, not done).
  const TS_STAGE = { planned: ["Planned", "q"], testing: ["Being tested", "t"], review: ["Under review", "t"], agreed: ["Agreed, going live", "g"],
    live: ["Live", "g"], watching: ["Live · being watched", "g"], paused: ["On hold", "q"], rejected: ["Not used", "x"], closed: ["Closed", "x"] };
  const TS_VERD = { live: ["Live", "g"], pending: ["Decision pending", "t"], rejected: ["Not used", "x"], closed: ["Closed", "x"], agreed: ["Agreed", "g"] };
  const tsDay = (d) => (d ? new Date(d + (d.length === 10 ? "T12:00:00Z" : "")).toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" }) : "No date");
  const tsLate = (st) => !st.done && st.due && Date.parse(st.due + "T23:59:00Z") < Date.now();
  const tsPill = (m, k) => (m[k] ? `<span class="ts-pill ts-${m[k][1]}">${esc(m[k][0])}</span>` : "");
  // FC27 against Solio and FFH (owner, GW15): the pasted numbers per gameweek, and once "actual" is filled in, each source's
  // average miss and bias (and a 50/50 blend of the two sites with FC27). Bold: both sites differ from FC27 by 0.6+ the same way.
  function xpCompareHTML() {
    const X = MD && MD.xpcompare, G = X && X.gameweeks; if (!G) return "";
    const S = [["fc27", "FC27"], ["solio", "Solio"], ["ffh", "FFH"]], f = (v) => (v == null ? "–" : (+v).toFixed(1));
    return Object.keys(G).sort((a, b) => b - a).map((gw) => {
      const P = G[gw].players || {}, names = Object.keys(P), hasA = names.some((n) => P[n].actual != null);
      const blend = (x) => (x.fc27 != null && x.solio != null && x.ffh != null ? (x.fc27 + (x.solio + x.ffh) / 2) / 2 : null);
      const flag = (x) => x.solio != null && x.ffh != null && ((x.solio - x.fc27 >= 0.6 && x.ffh - x.fc27 >= 0.6) || (x.fc27 - x.solio >= 0.6 && x.fc27 - x.ffh >= 0.6));
      const rows = names.map((n) => { const x = P[n], fl = flag(x); return `<tr><td>${esc(n)}</td>${S.map(([k]) => `<td class="n">${k === "fc27" && fl ? `<b>${f(x[k])}</b>` : f(x[k])}</td>`).join("")}${hasA ? `<td class="n">${f(blend(x))}</td><td class="n"><b>${f(x.actual)}</b></td>` : ""}</tr>`; }).join("");
      const xi = G[gw].xi || [], sum = (k) => xi.reduce((a, n) => a + (P[n] && P[n][k] != null ? +P[n][k] : 0), 0);
      const tot = xi.length ? `<tr class="ts-tot"><td>Starting XI</td>${S.map(([k]) => `<td class="n">${sum(k).toFixed(1)}</td>`).join("")}${hasA ? `<td class="n">–</td><td class="n">${sum("actual").toFixed(0)}</td>` : ""}</tr>` : "";
      let score = "";
      if (hasA) {
        const sc = [...S.map(([k, l]) => [l, (x) => x[k]]), ["Blend", blend]].map(([l, g]) => { const L = names.map((n) => P[n]).filter((x) => x.actual != null && g(x) != null && x.played !== false); const e = L.map((x) => g(x) - x.actual); return { l, n: L.length, mae: e.reduce((a, v) => a + Math.abs(v), 0) / (L.length || 1), bias: e.reduce((a, v) => a + v, 0) / (L.length || 1) }; });
        const best = sc.reduce((a, b) => (b.mae < a.mae ? b : a));
        score = `<p class="note"><b>Average miss</b> (lower is better): ${sc.map((x) => `${x.l} ${x.mae.toFixed(2)}${x === best ? " ✓" : ""}`).join(" · ")}. <b>Bias</b> (+ projects too high): ${sc.map((x) => `${x.l} ${(x.bias > 0 ? "+" : "") + x.bias.toFixed(2)}`).join(" · ")}. One gameweek of ${sc[0].n} players is mostly luck: the verdict comes after about 4 gameweeks.</p>`;
      }
      return `<div class="ts-h">GW${gw}${hasA ? " · scored" : " · waiting for results"}</div>
        <div class="tbl-wrap"><table class="ts-xpc"><thead><tr><th>Player</th>${S.map(([, l]) => `<th class="n">${l}</th>`).join("")}${hasA ? `<th class="n">Blend</th><th class="n">Actual</th>` : ""}</tr></thead><tbody>${rows}${tot}</tbody></table></div>
        <p class="note">Expected points for that gameweek (captain not doubled). <b>Bold</b> FC27: Solio and FFH both differ from it by 0.6+ the same way.${G[gw].source_note ? " " + esc(G[gw].source_note) : ""}</p>${score}`;
    }).join("");
  }
  function tsCard(it, open) {
    const steps = it.steps || [], res = it.results || [], dec = it.decisions || [];
    const stepH = steps.length ? `<ol class="ts-steps">${steps.map((st) => `<li class="${st.done ? "done" : tsLate(st) ? "late" : ""}"><span class="ts-tick" aria-hidden="true">${st.done ? "✓" : ""}</span><span class="ts-sw">${esc(st.what)}${st.note ? `<span class="ts-note">${esc(st.note)}</span>` : ""}</span><span class="ts-who">${esc(st.who || "")}</span><span class="ts-due">${st.done ? "Done" : tsLate(st) ? "Late · " + tsDay(st.due) : tsDay(st.due)}</span></li>`).join("")}</ol>` : "";
    const resH = res.length ? `<div class="ts-h">Results</div><ul class="ts-list">${res.slice().reverse().map((r) => `<li><span class="ts-d">${tsDay(r.date)}</span> ${esc(r.text)} ${r.label ? mdLab({ Backtest: "bt", Fact: "fact", Live: "live", Simulated: "sim" }[r.label] || "bt") : ""}</li>`).join("")}</ul>` : `<div class="ts-h">Results</div><p class="note">None yet.</p>`;
    const decH = dec.length ? `<div class="ts-h">Decisions</div><ul class="ts-list">${dec.slice().reverse().map((x) => `<li>${tsPill(TS_VERD, x.verdict)} <span class="ts-d">${tsDay(x.date)} · ${esc(x.by || "")}</span> ${esc(x.text)}</li>`).join("")}</ul>` : "";
    const links = [it.log ? `Review log ${esc(it.log)}` : "", it.doc ? `<code>${esc(it.doc)}</code>` : ""].filter(Boolean).join(" · ");
    return `<details class="panel ts-card"${open ? " open" : ""}><summary><span class="ts-ttl">${esc(it.title)}</span>${tsPill(TS_STAGE, it.stage)}</summary>
      <p>${esc(it.what)}</p>${it.why ? `<p class="note"><b>Why it matters:</b> ${esc(it.why)}</p>` : ""}
      ${it.who ? `<p class="note"><b>Who:</b> ${esc(it.who)}</p>` : ""}${stepH}${it.id === "ext-compare" ? xpCompareHTML() : ""}${resH}${decH}
      ${it.next ? `<p class="ts-next"><b>Next:</b> ${esc(it.next)}</p>` : ""}${links ? `<p class="note">${links}</p>` : ""}</details>`;
  }
  function mdTesting() {
    const T = MD && MD.testing;
    if (!T || !T.items) return `<div class="panel"><p class="err">The testing board couldn't be loaded${MD_ERR ? ` (${esc(MD_ERR)})` : ""}. Reload to try again.</p></div>`;
    const I = T.items, by = (ks) => I.filter((it) => ks.includes(it.stage));
    const active = by(["testing", "review", "agreed", "planned"]), live = by(["live", "watching"]), hold = by(["paused"]), done = by(["rejected", "closed"]);
    const pendingDec = I.filter((it) => (it.decisions || []).some((d) => d.verdict === "pending") && !["rejected", "closed"].includes(it.stage)).length;
    const lateN = I.reduce((a, it) => a + (it.steps || []).filter(tsLate).length, 0);
    const tile = (v, l) => `<div class="ts-tile"><b>${v}</b><span>${l}</span></div>`;
    // the timetable: every step not done, plus the FPL deadlines, in date order (late steps first)
    const now = Date.now(), rows = [];
    I.forEach((it) => (it.steps || []).forEach((st) => { if (!st.done && st.due) rows.push({ t: Date.parse(st.due + "T12:00:00Z"), late: tsLate(st), h: `<b>${esc(st.what)}</b><span class="ts-note">${esc(it.title)} · ${esc(st.who || "")}</span>` }); }));
    (T.deadlines || []).forEach((d) => { const t = Date.parse(d.at); if (t > now) rows.push({ t, dl: true, h: `<b>GW${d.gw} deadline</b><span class="ts-note">${new Date(t).toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" })} UK time</span>` }); });
    rows.sort((a, b) => a.t - b.t);
    const undated = I.flatMap((it) => (it.steps || []).filter((st) => !st.done && !st.due).map((st) => `${esc(st.what)} (${esc(it.title)})`));
    const tl = `<ol class="ts-tl">${rows.map((r) => `<li class="${r.dl ? "dl" : r.late ? "late" : ""}"><span class="ts-due">${r.late ? "Late · " : ""}${tsDay(new Date(r.t).toISOString())}</span><span class="ts-sw">${r.h}</span></li>`).join("")}</ol>${undated.length ? `<p class="note">No date yet: ${undated.join("; ")}.</p>` : ""}`;
    const sec = (h, L, open) => (L.length ? `<h3 class="ts-sec">${h}</h3>${L.map((it) => tsCard(it, open)).join("")}` : "");
    return `<div class="panel md-sum"><div class="panel-head"><h3>At a glance</h3></div>
      <div class="ts-tiles">${tile(active.length, "being tested or planned")}${tile(pendingDec, "waiting on a decision")}${tile(live.length, "live")}${tile(done.length, "tested, not used")}</div>
      <p>Every change to the model is tested on past seasons before it goes live. Codex (ChatGPT) and Claude both have to agree; Claude then puts it live and tells you what changes for FC27. Your strategy and risk settings and the league chances stay your call.${lateN ? ` <b class="ts-latet">${lateN} step${lateN > 1 ? "s are" : " is"} late.</b>` : ""}</p></div>
    <div class="panel"><div class="panel-head"><h3>Coming up</h3><span class="note">Test steps and FPL deadlines</span></div>${tl}</div>
    ${sec("Being tested", active, true)}${sec("Live", live, false)}${sec("On hold", hold, false)}${sec("Tested and not used", done, false)}`;
  }
  // Summary at the top of Model → Decisions (owner, GW15): what the section means and what the live engine does now.
  function mdDecSummary() {
    const R = MD.decisions, I = R && R.sources[MD_CLEAN] && R.sources[MD_CLEAN].isolated, ex = expM();
    const x = I && I.compare[`${ex} vs ${M_BASE}`], sg = (v, d = 1) => (v > 0 ? "+" : "") + mdFx(v, d);
    const fx = (k) => x && x[k] && x[k].ci90 ? `${sg(x[k].diff, 2)} pts a gameweek (90% interval ${mdFx(x[k].ci90[0], 2)} to ${mdFx(x[k].ci90[1], 2)})` : "not scored yet";
    const on = (b) => (b ? "live" : "off (rollback)");
    return `<div class="panel md-sum"><div class="panel-head"><h3>What this section shows</h3></div>
      <p>Good projections only matter if they lead to better choices. This section takes your <b>real squad before each deadline</b> and lets each model version make the same decisions: <b>captain</b>, <b>starting XI</b> (with automatic subs) and <b>transfers</b> (judged on the line-up points they add over up to 5 gameweeks, less hits, against rolling). It then scores them on what actually happened, so every gameweek is a fair, like-for-like test. It also shows <b>regret</b> (points left on the table with hindsight), <b>risk</b> (how much results swing) and the <b>armband against the league's real captains</b>.</p>
      <p class="note">Sources: Backtest uses the clean replay only (prices, ownership and fixtures as they were at the time); Live shadow scores each gameweek once FPL marks it final; the full-season run is labelled Simulated. This section only measures: it never changes the advice.</p>
      <p class="note">How the live model makes each of these decisions is set out under <a href="#model-how">Model → How it works</a>.</p>
      <p class="note"><b>So far (clean backtest):</b> ${esc(verName(ex))} against Baseline v1: line-up ${fx("lineup")}; transfers ${fx("xfer")}. ${mdLab("bt")}</p></div>`;
  }
  function mdDecisions() { return mdDecSummary() + mdDecBody(); }
  function mdDecBody() {
    const R = MD.decisions, src = MDS.src === "live" ? "live" : MD_CLEAN;
    const srcSeg = `<div class="md-filters">${mdSeg("src", { [MD_CLEAN]: "Backtest", live: "Live shadow" }, "Source")}</div>`;
    if (!R) return `<div class="panel md-empty"><p>The decision replay hasn't been built yet (backtest/decisions.py runs with every scheduled run).</p></div>`;
    const S = R.sources[src], I = S && S.isolated;
    if (MDS.src === "backtest") return srcSeg + `<div class="panel md-empty"><p><b>Not shown for the limited backtest.</b> ${esc(R.excluded_sources.backtest)}. Choose Backtest (clean) or Live shadow.</p></div>`;
    if (!I) return srcSeg + `<div class="panel md-empty"><p><b>No ${src === "live" ? "live shadow" : "backtest"} decisions scored yet.</b> ${src === "live" ? "Each live gameweek is scored once FPL marks it final (the first is GW15)." : ""}</p></div>`;
    const ex = expM(), ms = Object.keys(I.summary).filter((m) => m !== "you"), msC = [M_BASE, ex, M_BENCH].filter((m) => I.summary[m]);
    const lab = src === "live" ? mdLab("live") : mdLab("bt"), gws = I.gameweeks, sm = (m, k) => (I.summary[m] && I.summary[m][k]) || {};
    const c = (a, b) => I.compare[`${a} vs ${b}`];
    const dcell = (x, d = 2, lower) => { if (!x) return "–"; const sig = x.ci90 && (x.ci90[0] > 0 || x.ci90[1] < 0), good = lower ? x.diff < 0 : x.diff > 0; return `<span class="${sig ? (good ? "md-ok" : "md-bad") : ""}">${x.diff > 0 ? "+" : ""}${mdFx(x.diff, d)}</span> <small class="note">(${x.ci90 ? mdFx(x.ci90[0], d) + " to " + mdFx(x.ci90[1], d) : "–"}) · ${x.won}–${x.lost}</small>`; };
    const ROWS = [["lineup", "Line-up points (XI + armband)", 0], ["arm", "Armband points", 0], ["xi", "XI points after auto-subs", 0], ["xfer", "Transfers vs rolling, net of hits (to 5 GWs)", 0], ["xfer_1", "Transfers vs rolling, that gameweek", 0], ["league_arm", "Armband vs league average", 0], ["regret_lineup", "Line-up regret (hindsight best − pick)", 1], ["regret_cap", "Captain regret", 1], ["regret_xfer", "Transfer regret (vs best single move)", 1]];
    const tbl = `<div class="tbl-wrap"><table class="md-tbl"><thead><tr><th>Per gameweek</th>${ms.map((m) => `<th class="n"><i class="md-sw" style="background:${M_COL(m)}"></i>${mdNm(m)}</th>`).join("")}<th class="n md-xb">${dName("you")}</th></tr></thead><tbody>
      ${ROWS.map(([k, n, lo]) => `<tr><td>${esc(n)}</td>${ms.map((m) => `<td class="n">${mdFx(sm(m, k).mean, 1)}</td>`).join("")}<td class="n md-xb">${sm("you", k).mean != null ? mdFx(sm("you", k).mean, 1) : "–"}</td></tr>`).join("")}</tbody></table></div>`;
    const cmpRows = [[ex, M_BASE], [M_BASE, M_BENCH], [ex, M_BENCH]].filter(([a, b]) => c(a, b));
    const cmpTbl = `<div class="tbl-wrap"><table class="md-tbl"><thead><tr><th>Comparison</th>${["lineup", "arm", "xfer", "xfer_1", "regret_lineup"].map((k) => `<th>${esc(ROWS.find((r) => r[0] === k)[1])}</th>`).join("")}</tr></thead><tbody>
      ${cmpRows.map(([a, b]) => { const x = c(a, b); return `<tr><td>${mdNm(a)} vs ${mdNm(b)}</td>${["lineup", "arm", "xfer", "xfer_1", "regret_lineup"].map((k) => `<td>${dcell(x[k], 2, /^regret/.test(k))}</td>`).join("")}</tr>`; }).join("")}</tbody></table></div>`;
    const cum = (m) => (I.summary[m].cumulative || []).map(([g, v]) => [g, v, `${dName(m)}: ${v} pts`]);
    const riskRows = ms.map((m) => `<tr><td>${mdNm(m)}</td><td class="n">${mdFx(sm(m, "lineup").sd, 1)}</td><td class="n">${mdFx(sm(m, "lineup").worst, 0)}</td><td class="n">${mdFx(sm(m, "xfer").sd, 1)}</td><td class="n">${mdFx(sm(m, "xfer").worst, 0)}</td><td class="n">${mdFx(sm(m, "regret_lineup").worst, 0)}</td></tr>`).join("");
    const pg = (m, g) => (I.per_gw[m] || {})[g] || {};
    const gwRows = gws.map((g) => { const mt = I.meta[g] || {}; return `<tr><td>GW${g}</td>${msC.map((m) => { const r = pg(m, g); return `<td>${pn(r.cap)} <small class="note">${r.cap_pts ?? "–"}</small></td><td class="n">${r.lineup ?? "–"}</td><td><small>${(r.moves || []).map(([o, i]) => `${pn(o)}→${pn(i)}`).join(", ") || "roll"}</small> <small class="note">${r.xfer != null ? (r.xfer > 0 ? "+" : "") + r.xfer : ""}</small></td>`; }).join("")}<td class="n">${mt.hindsight_lineup ?? "–"}</td><td class="n">${mt.league_arm_mean != null ? mdFx(mt.league_arm_mean, 1) : "–"}</td></tr>`; }).join("");
    const SS = S.season, smod = SS ? Object.keys(SS.models) : [];
    const simCum = (m) => SS.models[m].weeks.map((w) => [w.gw, w.total, `${dName(m)}: ${w.total} pts (${w.pts} that week${w.moves.length ? ", " + w.moves.map(([o, i]) => `${pn(o)}→${pn(i)}`).join(", ") : ""})`]);
    const lgB = (MD.league[src === "live" ? "live" : MD_CLEAN] || MD.league.backtest || {})[M_BASE];
    const T = MD.threshold_study;
    return `${srcSeg}
      <div class="md-filters"><span class="note">Experimental model:</span>${mdSeg("exp", Object.fromEntries(ms.filter((m) => /^exp-/.test(m)).map((m) => [m, M_NAME[m] || m])), "Experimental model")}</div>
      <p class="lede">${gws.length} gameweeks (GW${gws[0]}–${gws[gws.length - 1]}) · ${lab} · replay periods whose squad, bank, free transfers and sale prices passed the audit only. ${I.excluded.length ? `Left out: ${I.excluded.map((x) => `GW${x.gw} (${esc(x.why)})`).join(", ")}.` : ""}</p>
      <div class="panel"><div class="panel-head"><h3>Isolated decision comparison</h3>${lab}</div>
        <p class="note">${esc(R.labels.isolated)} Every model starts each gameweek from your real squad before the deadline, so each week is a separate test of the same decision.</p>
        ${tbl}
        <p class="note">Transfers are judged on the line-up: each week, the XI and captain the same model would pick with the moves minus without them, after automatic subs, less hits, for up to 5 finished gameweeks (players kept, no later moves). Your actual line-up is shown for reference only: it already includes your own transfers, so it isn't a same-squad comparison. The benchmark (last-4 average) moves only when its gain beats ${R.policy.bench_gain1} points a week.</p></div>
      <div class="panel"><div class="panel-head"><h3>Paired differences</h3>${lab}</div>${cmpTbl}
        <p class="note">Points per gameweek, first minus second, with the 90% interval (paired, resampled by gameweek) and weeks won–lost. Green or red only when the interval excludes zero. No practical threshold is set for decision points yet; the captain threshold (${(MD.metrics.practical && MD.metrics.practical.values.cap_pts) || 0.5} pts) is the nearest. With ${gws.length} gameweeks only large differences can show.</p></div>
      <div class="grid-2">
        <div class="panel"><div class="panel-head"><h3>Cumulative decision points</h3>${lab}</div><p class="note">Running total of line-up points plus each week's transfer effect, from the same squads.</p>
          ${chartBox("mdDecCum", 220, { type: "line", alt: "Cumulative decision points", xFmt: (g) => "GW" + g, xTicks: gws, yFmt: (v) => (+v).toFixed(0), series: msC.map((m) => ({ m, pts: cum(m) })) }, legendHTML(msC))}</div>
        <div class="panel"><div class="panel-head"><h3>Risk and uncertainty</h3>${lab}</div>
          <div class="tbl-wrap"><table class="md-tbl"><thead><tr><th>Model</th><th class="n">Line-up SD</th><th class="n">Worst week</th><th class="n">Transfer SD</th><th class="n">Worst transfer</th><th class="n">Worst regret</th></tr></thead><tbody>${riskRows}</tbody></table></div>
          <p class="note">SD: spread from week to week. Transfer results swing far more than line-ups (one injured buy can cost 15+ points; e.g. a GW5–6 buy who then missed 4 matches, an injury the backtest can't see without flags or news).</p></div>
      </div>
      <div class="grid-2">
        <div class="panel"><div class="panel-head"><h3>Mini-league effect</h3>${lab}</div>
          <p class="note">Armband points minus the average armband of the other ${""}league managers that week (their real captains). Positive means the captain gained ground on the league.</p>
          <div class="tbl-wrap"><table class="md-tbl"><thead><tr><th>Model</th><th class="n">Per GW</th><th class="n">Total</th></tr></thead><tbody>${ms.concat(["you"]).filter((m) => sm(m, "league_arm").mean != null).map((m) => `<tr><td>${m === "you" ? esc(dName(m)) : mdNm(m)}</td><td class="n">${(sm(m, "league_arm").mean > 0 ? "+" : "") + mdFx(sm(m, "league_arm").mean, 2)}</td><td class="n">${(sm(m, "league_arm").total > 0 ? "+" : "") + mdFx(sm(m, "league_arm").total, 1)}</td></tr>`).join("")}</tbody></table></div>
          ${lgB && lgB.length ? `<p class="note">${mdLab("sim")} League chances from each snapshot (baseline, steady): ${lgB.slice(-4).map((x) => `GW${x.gw} win ${mdPct(x.win, 1)}, top 6 ${mdPct(x.top6)}`).join(" · ")}.</p>` : ""}</div>
        <div class="panel"><div class="panel-head"><h3>Does a small accuracy gain change decisions?</h3>${mdLab("sim")}</div>${T ? `
          <p class="note">Random noise added to the baseline's projections (${T.draws} draws, GW${T.gameweeks[0]}–${T.gameweeks[T.gameweeks.length - 1]}), measuring points lost as the xP error grows. Model-neutral: no model is favoured.</p>
          <div class="tbl-wrap"><table class="md-tbl"><thead><tr><th>Per 0.05 xP error</th><th class="n">Near today's error</th><th class="n">Average over the curve</th><th class="n">Season (38 GWs, average)</th></tr></thead><tbody>
          ${[["line", "Line-up points"], ["cap", "Captain points"], ["top20", "Top-20 points"]].map(([k, n]) => `<tr><td>${n}</td><td class="n">${mdFx(-T.local_per_0_05[k], 2)}</td><td class="n">${mdFx(-T.slope[k].per_0_05_mae, 2)}</td><td class="n">${mdFx(-T.season_per_0_05[k], 1)}</td></tr>`).join("")}</tbody></table></div>
          <p class="note">Small errors that reshuffle the order cost far more than the average error shows: noise of SD 0.25 raises the error by only ${mdFx(T.curve[1].mae - T.curve[0].mae, 3)} but costs ${mdFx(T.curve[0].line - T.curve[1].line, 2)} line-up points a week. So the 0.05 threshold is a reasonable floor for the error measure, but ranking and decision measures matter more.</p>` : `<p class="empty">Not computed yet.</p>`}</div>
      </div>
      ${SS ? `<div class="panel"><div class="panel-head"><h3>Full-season strategy simulation</h3>${mdLab("sim")}</div>
        <p class="note">${esc(R.labels.season)} From your real squad before GW${SS.start.gw} (bank £${(SS.start.bank / 10).toFixed(1)}m, ${SS.start.ft} free transfers), GW${SS.gameweeks[0]}–${SS.gameweeks[SS.gameweeks.length - 1]}. Shared policy (Assumptions): up to ${SS.policy.max_moves} free moves a week when the 5-GW gain is ${SS.policy.move_gain5}+ points, buys ${Math.round(SS.policy.buy_start * 100)}%+ to start, no hits, no chips; FPL's sale-price rule and automatic subs.</p>
        ${chartBox("mdSim", 220, { type: "line", alt: "Simulated season points", xFmt: (g) => "GW" + g, xTicks: SS.gameweeks, yFmt: (v) => (+v).toFixed(0), series: smod.filter((m) => msC.includes(m)).map((m) => ({ m, pts: simCum(m) })) }, legendHTML(smod.filter((m) => msC.includes(m))))}
        <div class="tbl-wrap"><table class="md-tbl"><thead><tr><th>Model</th><th class="n">Points</th><th class="n">Moves</th></tr></thead><tbody>${smod.map((m) => `<tr><td>${mdNm(m)}</td><td class="n"><b>${SS.models[m].total}</b></td><td class="n">${SS.models[m].weeks.reduce((a, w) => a + w.moves.length, 0)}</td></tr>`).join("")}
          ${SS.you_lineup_before_hits.length ? `<tr><td>${esc(dName("you"))} <small class="note">${mdLab("fact")} your real season, with your own transfers and chips, before hits</small></td><td class="n">${SS.you_lineup_before_hits[SS.you_lineup_before_hits.length - 1].total}</td><td class="n">–</td></tr>` : ""}</tbody></table></div>
        <p class="note">One path per model, so no interval: it shows how the projections compound when a squad is carried forward, not a significance test. The models' own planners (hits, chips, sequence search) are not replayed here: that needs the full site re-run on each simulated squad.</p></div>` : ""}
      <details class="md-more panel"><summary>Gameweek by gameweek</summary><div class="tbl-wrap"><table class="md-tbl"><thead><tr><th></th>${msC.map((m) => `<th colspan="3">${esc(M_NAME[m] || m)}</th>`).join("")}<th class="n">Best</th><th class="n">League arm.</th></tr>
        <tr><th>GW</th>${msC.map(() => `<th>Captain (pts)</th><th class="n">Line-up</th><th>Moves (net)</th>`).join("")}<th class="n">hindsight</th><th class="n">avg</th></tr></thead><tbody>${gwRows}</tbody></table></div></details>`;
  }
  function mdMinutes() { // the expected-minutes breakdown (was the Diagnostics sub-tab)
    const Q = MD.minutes_diag;
    const minutes = Q ? (() => {
      const ms = Object.keys(Q.overall).filter((m) => m === M_BASE || m === "exp-m-v0.1" || m === "bench"), nmQ = (m) => (m === "bench" ? "Benchmark" : M_NAME[m] || m);
      const grp = (g) => { const d = Q.groups[g] || {}; return `<tr class="md-grp"><td colspan="${1 + ms.length}"><b>${esc(g[0].toUpperCase() + g.slice(1))}</b></td></tr>` + Object.entries(d).map(([lab, v]) => `<tr><td>${esc(lab)} <small class="note">n=${v.n}</small></td>${ms.map((m) => (v[m] ? `<td class="n">${mdFx(v[m].mae, 1)} <small class="note">${v[m].bias > 0 ? "+" : ""}${mdFx(v[m].bias, 1)}</small></td>` : "<td>–</td>")).join("")}</tr>`).join(""); };
      const D = Q.decomposition || {};
      return `<div class="panel"><div class="panel-head"><h3>Expected minutes: where the errors are (BL-2)</h3>${mdLab("bt")}</div>
        <p class="lede">${fmt(Q.players)} player-gameweeks, GW${Q.gameweeks[0]}–${Q.gameweeks[Q.gameweeks.length - 1]}, clean backtest. Average miss in minutes (bias: expected minus actual).</p>
        <div class="tbl-wrap"><table class="md-tbl"><thead><tr><th>Group</th>${ms.map((m) => `<th class="n">${esc(nmQ(m))}</th>`).join("")}</tr></thead><tbody>
          <tr><td><b>All</b></td>${ms.map((m) => `<td class="n"><b>${mdFx(Q.overall[m].mae, 2)}</b> <small class="note">${Q.overall[m].bias > 0 ? "+" : ""}${mdFx(Q.overall[m].bias, 1)}</small></td>`).join("")}</tr>
          ${["position", "start chance (model)", "role (starts in last 4)", "recent minutes (last 4 avg)", "rest before the match (days)", "club rotation (starters changed per match)"].filter((g) => Q.groups[g]).map(grp).join("")}</tbody></table></div>
        ${D[M_BASE] ? `<p class="note"><b>Why the baseline trails:</b> it can't tell who'll come off the bench from who won't play: those who didn't play had a ${mdPct(D[M_BASE].did_not_play.mean_pred_start)} start chance, those who came on ${mdPct(D[M_BASE].came_off_bench.mean_pred_start)}. Minutes once he starts are right (${D[M_BASE].starters.mean_xm_if_start} expected, ${D[M_BASE].starters.mean_actual} played). ${D["exp-m-v0.1"] ? `Exp-M: ${mdPct(D["exp-m-v0.1"].did_not_play.mean_pred_start)} and ${mdPct(D["exp-m-v0.1"].came_off_bench.mean_pred_start)}, bias removed.` : ""} The average miss rewards a median forecast (90 for a regular, 0 for a fringe player), so a calibrated chance can lose on it while winning on squared error and Brier scores.</p>` : ""}
        <p class="note">Not available historically: ${Object.entries(Q.not_available || {}).map(([k, v]) => `<b>${esc(k)}</b>: ${esc(v)}`).join(" · ")}</p></div>`;
    })() : "";
    return minutes;
  }
  function mdVersions() {
    const V = MD.versions.models || [], Bm = MD.versions.benchmarks || [];
    const snapN = (id) => ["backtest", "live"].map((k) => ((MD.league[k] || {})[id] || []).length);
    return `<div class="panel"><div class="panel-head"><h3>Registered models</h3>${mdLab("fact")}</div><div class="tbl-wrap"><table class="md-tbl"><thead><tr><th>Model</th><th>Status</th><th>What changes</th><th class="n">Snapshots</th><th>Build</th></tr></thead><tbody>
      ${V.map((v) => { const n = snapN(v.id); return `<tr><td><b>${esc(v.name)}</b><br><small class="note">${esc(v.id)}${v.role === "live" ? " · live build" : v.role === "shadow" ? " · rollback build, run in shadow" : v.query ? " · flag " + esc(v.query.replace("&", "?")) : ""}</small></td><td><span class="pill ${v.role === "live" ? "ok" : ""}">${esc(v.status)}</span></td><td><small>${esc(v.changes || "")}</small></td><td class="n">${n[0]} backtest<br>${n[1]} live</td><td><code>${esc((v.build_sha256 || "").slice(0, 10))}</code></td></tr>`; }).join("")}
      ${Bm.map((b) => `<tr><td><b>${esc(b.name)}</b><br><small class="note">${esc(b.id)} · benchmark</small></td><td><span class="pill">Benchmark</span></td><td><small>${esc(b.definition)}</small></td><td class="n">–</td><td>–</td></tr>`).join("")}</tbody></table></div>
      <p class="note">Each version is a frozen copy of the site with its own hash. The live build runs Exp-M v0.1 (conditional promotion, GW15); the other experimental flags are off, and Baseline v1 is kept as the rollback and run in shadow. A version changes status only with your approval.</p></div>`;
  }
  function mdLearning() {
    const L = MD.backlog || {}, rec = L.recommendation;
    return `${rec ? `<ul class="insights"><li class="info"><div><div class="t">Next: ${esc(rec.next)} ${esc(rec.title)} <span class="lab lab-asm">Recommendation</span></div><div class="d">${esc(rec.why)}</div><div class="unc"><b>Main uncertainty:</b> evidence from 9 backtest gameweeks; the live shadow will confirm or weaken it. ${esc(rec.note)}</div></div></li></ul>` : ""}
      <div class="panel"><div class="panel-head"><h3>Model improvement backlog</h3><span class="note">Reviewed after every finished gameweek</span></div><div class="tbl-wrap"><table class="md-tbl"><thead><tr><th>Item</th><th>Priority</th><th>Status</th><th class="n" title="Impact · confidence · frequency · complexity, each 1–5">I · C · F · X</th><th>Latest evidence</th></tr></thead><tbody>
      ${(L.items || []).map((i) => `<tr><td><b>${esc(i.id)}</b> ${esc(i.title)}</td><td>${esc(i.priority)}</td><td><small>${esc(i.status)}</small></td><td class="n">${i.impact} · ${i.confidence} · ${i.frequency} · ${i.complexity}</td><td><small>${i.auto && i.auto.vs ? `${(i.auto.vs.diff > 0 ? "+" : "") + i.auto.vs.diff} vs benchmark (${i.auto.vs.ci90.join(" to ")}): ${esc(i.auto.vs.verdict)}` : i.auto && i.auto.value != null ? `value ${i.auto.value}` : "–"}</small></td></tr>`).join("")}</tbody></table></div>
      <p class="note">I · C · F · X: impact, confidence, frequency and complexity, each 1–5. The ranking (impact × confidence × frequency ÷ complexity) only recommends; nothing is implemented without your approval. The site's own learning panels (calibration, captain and news learning) are in Model → Learning.</p></div>`;
  }
})();
