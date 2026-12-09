
  // =====================================================================================
  // Model upgrades (owner, GW15: "adopt all"): settings tuned on past gameweeks, clean sheet calibration,
  // opponent-adjusted stats and recent team strength, moves judged by your league chances, a chip plan,
  // a searched multi-week plan and price timing on the transfer plans.
  // =====================================================================================

  // ---- Tuned settings (modelTune). Until a tune exists every accessor returns the old fixed value. ----
  let BTP = store.get("bt1", null);
  const btOK = () => !!(BTP && BTP.v === 1);
  const tuneFormW = () => (btOK() ? BTP.fw : 0.3);
  const tuneK = () => (btOK() ? BTP.k : 6);
  // Weight of the form part (proj) against the underlying-numbers part (modelPts): your strategy's setting, moved
  // towards what predicted best, by how much evidence there is.
  const tuneWP = (w) => (btOK() && BTP.a != null ? Math.max(0.2, Math.min(0.7, w + (BTP.a - 0.45) * BTP.conf)) : w);
  const csCal = () => (btOK() && BTP.cs ? BTP.cs : 1);
  const sosA = (e) => (btOK() && BTP.sos && BTP.sos[e.id] ? BTP.sos[e.id][0] : 1);
  const sosD = (e) => (btOK() && BTP.sos && BTP.sos[e.id] ? BTP.sos[e.id][1] : 1);
  // Fixtures after the next gameweek: half FPL's FDR, half the opponent's recent strength (xG for and against, recent
  // matches weighted more), with home advantage. Until learned, FDR alone.
  const HOME_ADV = 1.1;
  function fxAttMult(f) {
    const r = btOK() && BTP.tr && BTP.tr[f.opp]; if (!r) return FDR_MULT[f.fdr];
    const v = Math.min(1.5, Math.max(0.6, r[1] * (f.home ? HOME_ADV : 1 / HOME_ADV)));
    return 0.5 * FDR_MULT[f.fdr] + 0.5 * v;
  }
  function fxDefMult(f) {
    const r = btOK() && BTP.tr && BTP.tr[f.opp]; if (!r) return DEF_MULT[f.fdr];
    const v = Math.min(1.6, Math.max(0.6, r[0] * (f.home ? 1 / HOME_ADV : HOME_ADV)));
    return 0.5 * DEF_MULT[f.fdr] + 0.5 * v;
  }

  // ---- Experimental, not live: the stability rule for the tuned settings (Exp-S; flag ?exp=stab or store tuneRule = "stab").
  // Walk-forward from the first gameweek with 400+ replayed starts, starting from the hand-set defaults the model used
  // before tuning existed (form 0.3, pull 6 games, balance 0.45; v0.1 started from the first fit, the noisiest one, and
  // then never moved). The settings move to the new best fit only if
  // (1) the new fit still beats the current settings with the newest gameweek left out, and (2) its gain in squared error
  // over all replayed starts is more than 2 standard errors, clustered by gameweek. Otherwise the current settings stay.
  // Off by default: the live model is unchanged (docs/phase1-data-architecture.md, section 7).
  const STAB_VER = "Exp-S v0.2";
  const STABX = () => { try { return /[?&]exp=([^&#]*,)?stab\b/.test(location.search) || store.get("tuneRule", "") === "stab"; } catch (e) { return false; } };
  const TGRID = []; [0, 0.15, 0.3, 0.45, 0.6].forEach((fw) => [2, 4, 6, 10, 16].forEach((k) => [0, 0.2, 0.35, 0.45, 0.55, 0.7, 1].forEach((a) => TGRID.push({ fw, k, a }))));
  function stabRule(S, pred) {
    const se = (s, p) => (pred(s, p.fw, p.k, p.a) - s.act) ** 2, pick = (p) => ({ fw: p.fw, k: p.k, a: p.a });
    const err = (L, p) => L.reduce((t, s) => t + se(s, p), 0) / Math.max(1, L.length);
    const argmin = (L) => { let b = null; TGRID.forEach((p) => { const v = err(L, p); if (!b || v < b.v) b = { ...p, v }; }); return b; };
    const same = (x, y) => x.fw === y.fw && x.k === y.k && x.a === y.a;
    const gws = [...new Set(S.map((s) => s.g))].sort((a, b) => a - b), path = [];
    let cur = { fw: 0.3, k: 6, a: 0.45 };
    for (const c of gws) {
      const Sc = S.filter((s) => s.g <= c); if (Sc.length < 400) continue;
      const full = argmin(Sc), row = { g: c, n: Sc.length, cand: pick(full) };
      if (same(full, cur)) { path.push({ ...row, ...cur, moved: false, why: "best fit unchanged" }); continue; }
      const old = Sc.filter((s) => s.g < c), holds = err(old, full) < err(old, cur);
      const byG = {}; Sc.forEach((s) => { byG[s.g] = (byG[s.g] || 0) + se(s, cur) - se(s, full); });
      const d = Object.values(byG), m = d.length, T = d.reduce((a, x) => a + x, 0), mu = T / m;
      const gain = T / Sc.length, sE = m > 1 ? Math.sqrt((m / (m - 1)) * d.reduce((a, x) => a + (x - mu) ** 2, 0)) / Sc.length : Infinity;
      const ok = holds && gain > 2 * sE;
      if (ok) cur = pick(full);
      path.push({ ...row, ...cur, moved: ok, gain: +gain.toFixed(4), se: +sE.toFixed(4), holds, why: ok ? "holds without the newest gameweek and gain > 2 SE" : !holds ? "doesn't hold without the newest gameweek" : "gain under 2 SE" });
    }
    return path.length ? { ver: STAB_VER, cur, path } : null;
  }

  // Replays every finished gameweek with only the data available before it, and picks the settings that predicted
  // best: the form weight, the pull towards the position average, and the balance of points against underlying
  // numbers. Also measures how often the predicted clean sheets happened, and how easy each player's opponents were.
  async function modelTune() {
    if (D.source !== "live") return;
    const fin = D.events.filter((x) => x.finished).map((x) => x.id), last = fin.length ? Math.max(...fin) : 0;
    if (last < 6 || (btOK() && BTP.g === last && !!BTP.stab === STABX())) return;
    await loadOptaGws();
    const G = []; for (let g = 1; g <= last; g++) if (OS.gw[g] && OS.gw[g].els) G.push(g);
    if (G.length < 6) return;
    const FX = {}; D.fixtures.forEach((f) => (FX[f[0]] = f));
    const TF = {}, PR = {};
    G.forEach((g) => {
      for (const [id, r] of Object.entries(OS.gw[g].els)) {
        const e = E[id]; if (!e) continue;
        const fx = r[OI.FX] || [], f = fx.length === 1 ? FX[fx[0]] : null;
        if (f && (f[2] === e.team || f[3] === e.team) && r[OI.M] > 0) { const t = ((TF[e.team] ||= {})[fx[0]] ||= { g, xg: 0, xgc: 0, opp: f[2] === e.team ? f[3] : f[2], home: f[2] === e.team }); t.xg += r[OI.XG]; t.xgc = Math.max(t.xgc, r[OI.XGC]); }
        if (r[OI.M] > 0) (PR[id] ||= []).push({ g, m: r[OI.M], pts: r[OI.PTS], dp: deservedPts(e.element_type, [r[OI.M], r[OI.PTS], r[OI.XG], r[OI.XA], r[OI.XGC], r[OI.SV], r[OI.B], r[OI.DC]]), f, opp: f ? (f[2] === e.team ? f[3] : f[2]) : null, fdr: f ? (f[2] === e.team ? f[4] : f[5]) : 3 });
      }
    });
    // Team ratings: season averages (for strength of schedule) and recent-weighted ones (for coming fixtures).
    const att = {}, def = {}, attR = {}, defR = {};
    Object.entries(TF).forEach(([t, fxs]) => { const l = Object.values(fxs).filter((x) => x.xgc > 0 || x.xg > 0); if (l.length < 3) return;
      att[t] = l.reduce((a, x) => a + x.xg, 0) / l.length; def[t] = l.reduce((a, x) => a + x.xgc, 0) / l.length;
      let w = 0, sa = 0, sd = 0; l.forEach((x) => { const k = Math.pow(0.88, last - x.g); w += k; sa += k * x.xg; sd += k * x.xgc; }); attR[t] = { v: sa / w, w }; defR[t] = { v: sd / w, w }; });
    const ts = Object.keys(att); if (ts.length < 15) return;
    const avgA = ts.reduce((a, t) => a + att[t], 0) / ts.length, avgD = ts.reduce((a, t) => a + def[t], 0) / ts.length;
    const tr = {}; ts.forEach((t) => { const sh = (r, avg) => (r.w / (r.w + 3)) * (r.v / avg) + (3 / (r.w + 3)); tr[t] = [+sh(attR[t], avgA).toFixed(3), +sh(defR[t], avgD).toFixed(3)]; });
    // Strength of schedule: how much the defences he faced concede (attack) and how much the attacks scored (defence).
    const sos = {}, sosRaw = [];
    Object.entries(PR).forEach(([id, l]) => {
      const ok = l.filter((x) => x.opp && att[x.opp] && x.m >= 30); if (ok.length < 3) return;
      const mins = ok.reduce((a, x) => a + x.m, 0), a = ok.reduce((s, x) => s + x.m * def[x.opp] / avgD, 0) / mins, d = ok.reduce((s, x) => s + x.m * att[x.opp] / avgA, 0) / mins;
      const k = ok.length / (ok.length + 6), cl = (v) => +Math.min(1.18, Math.max(0.85, 1 + (v - 1) * k)).toFixed(3);
      const v = [cl(a), cl(d)]; if (Math.abs(v[0] - 1) > 0.01 || Math.abs(v[1] - 1) > 0.01) sos[id] = v; sosRaw.push([+id, v[0], v[1]]);
    });
    // Backtest of the points predictors: for each starter (60+ minutes) in a gameweek, only his earlier matches.
    const S = [], PM = {};
    G.forEach((g) => { [1, 2, 3, 4].forEach((t) => { let s = 0, n = 0; Object.entries(PR).forEach(([id, l]) => { if (E[id].element_type !== t) return; l.forEach((x) => { if (x.g < g && x.m >= 60) { s += x.pts; n++; } }); }); PM[g + ":" + t] = n ? s / n : 3; }); });
    Object.entries(PR).forEach(([id, l]) => { const t = E[id].element_type;
      l.forEach((x) => { if (x.m < 60 || !x.f || x.g < G[0] + 4) return;
        const h = l.filter((y) => y.g < x.g); if (h.length < 3) return;
        const ppg = h.reduce((a, y) => a + y.pts, 0) / h.length, rec = h.filter((y) => y.g >= x.g - 4), form = rec.length ? rec.reduce((a, y) => a + y.pts, 0) / rec.length : ppg;
        S.push({ g: x.g, ppg, form, dp: h.reduce((a, y) => a + y.dp, 0) / h.length, n: h.length, pm: PM[x.g + ":" + t], fac: FDR_MULT[x.fdr] || 1, act: x.pts }); }); });
    if (S.length < 400) return;
    const pred = (s, fw, k, a) => { const w = s.n / (s.n + k), P = w * (fw * s.form + (1 - fw) * s.ppg) + (1 - w) * s.pm, U = w * s.dp + (1 - w) * s.pm, b = a * P + (1 - a) * U; return Math.min(b, 2) + Math.max(0, b - 2) * s.fac; };
    const mse = (fw, k, a) => S.reduce((acc, s) => acc + (pred(s, fw, k, a) - s.act) ** 2, 0) / S.length;
    let best = null;
    [0, 0.15, 0.3, 0.45, 0.6].forEach((fw) => [2, 4, 6, 10, 16].forEach((k) => [0, 0.2, 0.35, 0.45, 0.55, 0.7, 1].forEach((a) => { const v = mse(fw, k, a); if (!best || v < best.v) best = { fw, k, a, v }; })));
    const mse0 = mse(0.3, 6, 0.45);
    let stab = null;
    if (STABX()) { stab = stabRule(S, pred); if (stab) best = { ...stab.cur, v: mse(stab.cur.fw, stab.cur.k, stab.cur.a) }; }
    // Clean sheets: the model's chance (team's earlier xG conceded per match × fixture difficulty) against what happened.
    let csP = 0, csA = 0, csN = 0;
    Object.entries(TF).forEach(([t, fxs]) => { const l = Object.entries(fxs).map(([fid, x]) => ({ ...x, f: FX[fid] })).filter((x) => x.f && x.f[7]).sort((a, b) => a.g - b.g);
      l.forEach((x, i) => { if (i < 3) return; const prior = l.slice(0, i), lam = prior.reduce((a, y) => a + y.xgc, 0) / prior.length * DEF_MULT[x.home ? x.f[4] : x.f[5]];
        csP += Math.exp(-lam); csA += (x.home ? x.f[10] : x.f[9]) === 0 ? 1 : 0; csN++; }); });
    const r = csP ? csA / csP : 1, cs = +Math.min(1.2, Math.max(0.75, 1 + (r - 1) * csN / (csN + 80))).toFixed(3);
    const prev = BTP;
    BTP = { v: 1, g: last, fw: best.fw, k: best.k, a: best.a, conf: +(Math.min(1, S.length / 3000) * 0.7).toFixed(2), mse0: +mse0.toFixed(3), mse1: +best.v.toFixed(3), n: S.length,
      cs, csN, csP: +(csP / Math.max(1, csN)).toFixed(3), csA: +(csA / Math.max(1, csN)).toFixed(3), sos, tr, sosTop: sosRaw.sort((x, y) => y[1] - x[1]).filter(([id]) => E[id] && E[id].element_type >= 3 && E[id].minutes >= 450).map(([id, a]) => [id, a]) };
    BTP.sosTop = [...BTP.sosTop.slice(0, 5), ...BTP.sosTop.slice(-5)];
    if (stab) BTP.stab = { ver: stab.ver, path: stab.path };
    store.set("bt1", BTP);
    if (!prev || JSON.stringify([prev.fw, prev.k, prev.a, prev.cs]) !== JSON.stringify([BTP.fw, BTP.k, BTP.a, BTP.cs])) { XS.clear(); Object.keys(PRC).forEach((x) => delete PRC[x]); GWE.buys = null; GWE.chipsAdv = null; GWE.fh = null; GWE.xs = null; }
  }
  function modelTuneHTML() {
    if (!btOK()) return `<div class="panel-head"><h2>Settings tuned on past gameweeks</h2></div><p class="empty">Replaying the finished gameweeks… (needs 6 finished gameweeks and the live data)</p>`;
    const T = BTP, pc = (v) => Math.round(v * 100) + "%", gain = T.mse0 ? (1 - T.mse1 / T.mse0) * 100 : 0;
    const wp0 = stratHistW(), wp1 = tuneWP(wp0);
    const top = (T.sosTop || []).filter(([id]) => E[id]);
    const easy = top.filter(([, a]) => a > 1.02).slice(0, 4), hard = top.filter(([, a]) => a < 0.98).slice(-4).reverse();
    const ins = [
      insLi(gain >= 1 ? "good" : "info", `Tuned settings predict ${gain >= 0 ? gain.toFixed(1) + "% better" : "no better"} than the old ones`, "Fact",
        `Replayed ${fmt(T.n)} starts from GW${Math.max(1, T.g - 20)}–${T.g}, each predicted from the matches before it. Average squared error ${T.mse0.toFixed(2)} → ${T.mse1.toFixed(2)}.`,
        "a season is a small sample; the settings move only partway (by the amount of evidence) and are re-checked after every gameweek."),
      insLi(Math.abs(T.cs - 1) >= 0.05 ? "warn" : "good", `Clean sheets: the model expected ${pc(T.csP)} and teams kept ${pc(T.csA)}`, "Fact",
        `Over ${T.csN} team matches. Clean sheet chances for the weeks after the next one are now ×${T.cs.toFixed(2)}. The next gameweek uses the bookmakers' clean sheet odds, which aren't changed.`,
        "clean sheets are streaky; one team's run can move this a few points."),
    ];
    if (easy.length || hard.length) ins.push(insLi("info", "Schedules adjusted: attackers whose numbers came against soft or tough defences", "Projection",
      `${easy.length ? `Soft schedule so far (xG and xA marked down): ${easy.map(([id, a]) => `${esc(E[id].web_name)} ×${(1 / a).toFixed(2)}`).join(", ")}.` : ""} ${hard.length ? `Tough schedule (marked up): ${hard.map(([id, a]) => `${esc(E[id].web_name)} ×${(1 / a).toFixed(2)}`).join(", ")}.` : ""}`,
      "opponent strength is measured from this season's xG, which is itself noisy early on; adjustments are capped at ±15%."));
    return `<div class="panel-head"><h2>Settings tuned on past gameweeks</h2><span class="note">Re-run after each finished gameweek · last GW${T.g}</span></div>
      <ul class="insights">${ins.join("")}</ul>
      <div class="tbl-wrap"><table class="cards-sm"><thead><tr><th>Setting</th><th class="n">Before</th><th class="n">Learned</th><th>What it does</th></tr></thead><tbody>
        <tr><td>Form weight</td><td class="n">30%</td><td class="n"><strong>${pc(T.fw)}</strong></td><td class="note">How much the last 4 gameweeks count against the season's points per game.</td></tr>
        <tr><td>Pull to the average</td><td class="n">6 games</td><td class="n"><strong>${T.k} games</strong></td><td class="note">How many games a player needs before his own record counts half; fewer means trusting individual records sooner.</td></tr>
        <tr><td>Points vs underlying numbers</td><td class="n">${pc(wp0)}</td><td class="n"><strong>${pc(wp1)}</strong></td><td class="note">Share of a projection from form and points per game; the rest is xG, xA, clean sheet chances and defensive contributions. Best on its own: ${pc(T.a)}, moved ${pc(T.conf)} of the way.</td></tr>
        <tr><td>Clean sheet chances</td><td class="n">×1.00</td><td class="n"><strong>×${T.cs.toFixed(2)}</strong></td><td class="note">Fixtures after the next gameweek.</td></tr>
        <tr><td>Coming fixtures</td><td class="n">FDR</td><td class="n"><strong>½ FDR + ½ recent strength</strong></td><td class="note">Opponents' xG for and against, recent matches weighted more (a match 6 weeks ago counts half), with home advantage.</td></tr>
      </tbody></table></div>`;
  }

  // ---- 1: judge a move by your chance of winning the league or finishing in the paid places ----
  // Only your finish is simulated; every draw is the same for each option (fixed seed), so the differences are the
  // moves', not noise.
  function simMe(chase, adj, N = 3000) {
    if (OVX() && OVP) { const r = simMeOv(chase, adj, N); if (r) return r; } // experimental only (12b-league-ov.js)
    const b = simBase(chase), mi = b.ms.findIndex((x) => x.entry === me); if (mi < 0 || !b.left) return null;
    let seed = 4242; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const gauss = () => { let u = 0; while (!u) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd()); };
    const myMu = b.mu[mi] + (adj && adj.mu || 0), mySg = Math.sqrt(Math.max(1, b.sg[mi] ** 2 + (adj && adj.v || 0)));
    let win = 0, t3 = 0, t6 = 0;
    for (let s = 0; s < N; s++) {
      const mine = b.ms[mi].total + myMu + mySg * gauss() + b.skill * b.left * gauss(); let above = 0;
      for (let i = 0; i < b.ms.length; i++) { if (i === mi) continue; const f = b.ms[i].total + b.mu[i] + b.sg[i] * gauss() + b.skill * b.left * gauss(); if (f > mine) above++; }
      if (!above) win++; if (above < 3) t3++; if (above < PAID) t6++;
    }
    return { win: win / N, top3: t3 / N, top6: t6 / N };
  }
  // What you're playing for: the title once a paid place is fairly safe (85%+), otherwise the paid places.
  let LG0 = null;
  function leagueBase() { const k = gwCur + ":" + members.map((x) => x.total).join(","); if (!LG0 || LG0.k !== k) { const r = simMe(store.get("toRK", "steady") === "chase", null); LG0 = { k, r, goal: r && r.top6 >= 0.85 ? "win" : "top6" }; } return LG0; }
  const lgPc = (v) => (v >= 0.995 ? ">99%" : v > 0 && v < 0.005 ? "<1%" : (v * 100).toFixed(1) + "%");
  // A player's weekly points spread (Assumption): about 1.5 + 0.6 × his expected points.
  const ptsSd = (xp) => 1.5 + 0.6 * Math.max(0, xp);
  // League chances for a set of moves: mean = the 5-GW xP change; spread = how your exposure to each player changes
  // against the league (owning a player few rivals own adds variance, selling a template player adds it too).
  function leagueForMoves(moves, net5) {
    if (OVX() && OVP) return leagueForMovesOv(moves, net5); // experimental only
    const L = leagueBase(); if (!L.r) return null;
    let v = 0;
    moves.forEach((m) => { const oO = own[m.out.id] || 0, oI = own[m.inn.id] || 0, so = ptsSd(gp5(m.out) / 5), si = ptsSd(gp5(m.inn) / 5);
      v += 5 * (so * so * (oO * oO - (1 - oO) ** 2) + si * si * ((1 - oI) ** 2 - oI * oI)); });
    const r = simMe(store.get("toRK", "steady") === "chase", { mu: net5, v });
    return r && { r, r0: L.r, goal: L.goal };
  }
  const leagueTxt = (x) => !x ? "" : x.goal === "win"
    ? `Win the league ${lgPc(x.r0.win)} → <strong>${lgPc(x.r.win)}</strong> · top ${PAID} ${lgPc(x.r0.top6)} → ${lgPc(x.r.top6)}`
    : `Top ${PAID} (paid) ${lgPc(x.r0.top6)} → <strong>${lgPc(x.r.top6)}</strong> · win ${lgPc(x.r0.win)} → ${lgPc(x.r.win)}`;
  // Captain options: one extra copy of the captain's points; the spread changes with the league's captaincy of each.
  function leagueForCaptains(cands, chosen) {
    if (OVX() && OVP) return leagueForCaptainsOv(cands, chosen); // experimental only
    const L = leagueBase(); if (!L.r || cands.length < 2) return "";
    const n = D._n || members.length || 1, eoOf = (id) => (own[id] || 0) + (capCount[id] || 0) / n;
    const c0 = cands.find((x) => x.id === chosen) || cands[0], s0 = ptsSd(c0.p), e0 = eoOf(c0.id);
    const rows = cands.slice(0, 4).map((x) => { const sx = ptsSd(x.p), ex = eoOf(x.id);
      const v = x.id === c0.id ? 0 : sx * sx * ((2 - ex) ** 2 - (1 - ex) ** 2) + s0 * s0 * ((1 - e0) ** 2 - (2 - e0) ** 2);
      const r = simMe(store.get("toRK", "steady") === "chase", { mu: x.p - c0.p, v }); return { x, r }; }).filter((y) => y.r);
    const key = L.goal === "win" ? "win" : "top6", best = rows.reduce((a, y) => (y.r[key] > a.r[key] ? y : a), rows[0]);
    const spread = Math.max(...rows.map((y) => y.r[key])) - Math.min(...rows.map((y) => y.r[key]));
    return ` League view (${L.goal === "win" ? "chance to win the league" : `chance of a top-${PAID} place`}): ${rows.map((y) => `${esc(E[y.x.id].web_name)} ${lgPc(y.r[key])}`).join(", ")}.${spread < 0.005 ? " The difference is under half a point of a percent: one week's captain barely moves the season, so take the better xP and ceiling." : best.x.id !== c0.id ? ` ${esc(E[best.x.id].web_name)} gives the best league chance.` : ""}`;
  }

  // ---- 2: chip plan to the end of the chip window ----
  // The best XI a budget buys for one scoring function, with a cheap bench (as the Free Hit check does).
  function budgetXI(f, budgetAll) {
    const pool = Object.values(E).filter((e) => isFit(e) && e.minutes >= 270);
    const budget = budgetAll - 130, top = {}; [1, 2, 3, 4].forEach((t) => (top[t] = pool.filter((e) => e.element_type === t).sort((a, b) => f(b) - f(a)).slice(0, 25)));
    let best = null;
    [[3, 4, 3], [3, 5, 2], [4, 4, 2], [4, 3, 3], [4, 5, 1], [5, 3, 2], [5, 4, 1]].forEach(([d, m, fw]) => {
      const need = { 1: 1, 2: d, 3: m, 4: fw }; let xi = [1, 2, 3, 4].flatMap((t) => top[t].slice(0, need[t]));
      const ok = () => { const c = {}; xi.forEach((e) => (c[e.team] = (c[e.team] || 0) + 1)); return Object.values(c).every((n) => n <= 3); };
      let guard = 0;
      while ((xi.reduce((a, e) => a + e.now_cost, 0) > budget || !ok()) && guard++ < 60) {
        let mv = null; xi.forEach((e, i) => top[e.element_type].forEach((r) => { if (xi.includes(r) || r.now_cost >= e.now_cost) return; const loss = (f(e) - f(r)) / (e.now_cost - r.now_cost); if (!mv || loss < mv.loss) mv = { i, r, loss }; }));
        if (!mv) break; xi[mv.i] = mv.r;
      }
      if (xi.reduce((a, e) => a + e.now_cost, 0) > budget || !ok()) return;
      const sum = xi.reduce((a, e) => a + f(e), 0); if (!best || sum > best.sum) best = { ids: xi.map((e) => e.id), sum };
    });
    return best;
  }
  // Free Hit valued with a full legal squad (Codex BL-9, owner approved GW15). Rollback: false + deploy; one device: ?free-hit-squad=0.
  const FREE_HIT_SQUAD_LIVE = true;
  const FREE_HIT_SQUAD_ENABLED = /[?&]free-hit-squad=0(?:&|$)/.test(location.search) ? false : FREE_HIT_SQUAD_LIVE || /[?&]free-hit-squad=1(?:&|$)/.test(location.search);

  // Search around the permanent squad. Holding a player uses his selling value, so the
  // budget preserves any price rise on a player who stays in the squad.
  function freeHitSquad(ids, sell, bank, f, k, normal = ids, hits = 0) {
    const owned = new Set(ids), budget = bank + ids.reduce((sum, id) => sum + sell(id), 0);
    const cost = (id) => owned.has(id) ? sell(id) : E[id].now_cost;
    const byXP = (a, b) => f(E[b]) - f(E[a]) || a - b;
    const hasMatch = (id) => (teamFx[E[id].team][gwNext + k] || []).length > 0;
    const pool = {}, starters = {}, reserves = {};
    [1, 2, 3, 4].forEach((type) => {
      const available = Object.values(E).filter((e) => e.element_type === type);
      const cheap = available.sort((a, b) => a.now_cost - b.now_cost || a.id - b.id).slice(0, 12);
      const best = available.filter(isFit).sort((a, b) => byXP(a.id, b.id)).slice(0, 20);
      const playable = available.filter((e) => hasMatch(e.id) && isFit(e) && minutesProfile(e).rPlay >= 0.5);
      reserves[type] = playable.slice(0, 12).map((e) => e.id);
      starters[type] = [...playable].sort((a, b) => byXP(a.id, b.id)).slice(0, 24).map((e) => e.id);
      pool[type] = [...new Set([...reserves[type], ...starters[type], ...cheap.map((e) => e.id), ...best.map((e) => e.id)])];
    });
    const formations = [[3,4,3], [3,5,2], [4,4,2], [4,3,3], [4,5,1], [5,3,2], [5,4,1], [5,2,3]];
    const forecast = new Map();
    const xp = (id) => {
      if (!forecast.has(id)) forecast.set(id, f(E[id]));
      return forecast.get(id);
    };
    const scored = new Map();
    const evaluate = (squad) => {
      const key = [...squad].sort((a, b) => a - b).join();
      if (scored.has(key)) return scored.get(key);
      const groups = [[], [], [], [], []];
      squad.forEach((id) => groups[E[id].element_type].push(id));
      groups.forEach((ids) => ids.sort((a, b) => xp(b) - xp(a) || a - b));
      let ids, total = -Infinity;
      for (const [d, m, a] of formations) {
        const lineup = [groups[1][0], ...groups[2].slice(0,d), ...groups[3].slice(0,m), ...groups[4].slice(0,a)];
        const points = lineup.reduce((sum, id) => sum + xp(id), 0);
        if (points > total) { ids = lineup; total = points; }
      }
      const [cap, vc] = [...ids].sort(byXP);
      const bench = [groups[1][1], ...squad.filter((id) => E[id].element_type !== 1 && !ids.includes(id)).sort(byXP)];
      const row = { squad, ids, cap, vc, bench, score: total + xp(cap),
        spend: squad.reduce((sum, id) => sum + cost(id), 0) };
      scored.set(key, row);
      return row;
    };
    const legal = (squad) => {
      const clubs = {};
      return squad.length === 15 && new Set(squad).size === 15 && squad.every((id) => {
        const club = E[id].team;
        clubs[club] = (clubs[club] || 0) + 1;
        return clubs[club] <= 3;
      });
    };
    const blankCount = (row) => row.squad.filter((id) => !hasMatch(id)).length;
    const rank = (a, b) => blankCount(a) - blankCount(b) || b.score - a.score || a.spend - b.spend;
    const scratch = [];
    for (const [d, m, a] of formations) {
      const count = [0, 2, 5, 5, 3], xi = [0, 1, d, m, a], slots = [];
      for (let type = 1; type <= 4; type++) {
        const buy = [...new Set([...starters[type], ...reserves[type]])];
        for (let i = 0; i < xi[type]; i++) slots.push({ pool: buy, starter: true });
        for (let i = xi[type]; i < count[type]; i++) slots.push({ pool: reserves[type], starter: false });
      }
      let rows = [{ ids: [], clubs: {}, spend: 0, value: 0 }];
      for (const [i, slot] of slots.entries()) {
        const floor = slots.slice(i + 1).reduce((sum, x) => sum + Math.min(...x.pool.map(cost)), 0);
        const next = new Map();
        for (const row of rows) for (const id of slot.pool) {
          const club = E[id].team, spend = row.spend + cost(id);
          if (spend + floor > budget || row.ids.includes(id) || (row.clubs[club] || 0) >= 3) continue;
          const ids = [...row.ids, id], key = [...ids].sort((a, b) => a - b).join();
          const value = row.value + (slot.starter ? f(E[id]) : 0);
          if (!next.has(key) || next.get(key).value < value)
            next.set(key, { ids, clubs: { ...row.clubs, [club]: (row.clubs[club] || 0) + 1 }, spend, value });
        }
        const choices = [...next.values()];
        rows = [...new Set([
          ...choices.sort((x, y) => y.value - x.value || x.spend - y.spend).slice(0, 22),
          ...choices.sort((x, y) => x.spend - y.spend || y.value - x.value).slice(0, 10),
        ])];
        if (!rows.length) break;
      }
      scratch.push(...rows.slice(0, 8).map((row) => evaluate(row.ids)));
    }
    const swapOptions = (state, options, upgradesOnly = false) => {
      const next = [];
      state.squad.forEach((id, slot) => {
        options[E[id].element_type].forEach((candidate) => {
          const delta = cost(candidate) - cost(id);
          if (state.squad.includes(candidate) || state.spend + delta > budget || (upgradesOnly && delta <= 0)) return;
          const squad = [...state.squad];
          squad[slot] = candidate;
          if (legal(squad)) next.push(evaluate(squad));
        });
      });
      return next;
    };
    const search = (seeds) => {
      let states = seeds;
      const finalists = new Set(seeds);
      for (let pass = 0; states.length && pass < 6; pass++) {
        const rows = [...new Set(states.flatMap((row) => [row, ...swapOptions(row, pool)]))].sort(rank);
        rows.slice(0, 8).forEach((row) => finalists.add(row));
        states = [...new Set([...rows.slice(0, 3), ...rows.sort((a, b) => blankCount(a) - blankCount(b) || a.spend - b.spend || rank(a, b)).slice(0, 2)])];
      }
      return [...finalists].sort(rank).slice(0, 12);
    };
    const fromOwned = search(legal(ids) ? [evaluate(ids)] : []);
    const fromScratch = search(scratch.sort(rank).slice(0, 4));
    const finalists = [...new Set([...fromOwned, ...fromScratch])];
    if (!finalists.length) return null;
    const probabilities = {};
    const available = (id) => (probabilities[id] ??= (() => {
      const e = E[id], mp = minutesProfile(e), gw = gwNext + k;
      const count = (teamFx[e.team][gw] || []).length;
      const one = k === 0 ? mp.pPlay : mp.rPlay * availFor(e, gw, k);
      return 1 - (1 - one) ** count;
    })());
    const draws = {};
    const uniform = (id) => (draws[id] ??= (() => {
      let seed = (id * 2654435761) >>> 0;
      return Array.from({ length: 128 }, () => {
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        return seed / 4294967296;
      });
    })());
    const score = (row) => {
      let cover = 0;
      const appears = (id, i) => uniform(id)[i] < available(id);
      for (let i = 0; i < 128; i++) {
        const counts = [0, 0, 0, 0, 0];
        row.ids.filter((id) => appears(id, i)).forEach((id) => counts[E[id].element_type]++);
        for (const sub of row.bench) {
          if (!appears(sub, i)) continue;
          const type = E[sub].element_type;
          if (counts[type] >= FORM_LIM[type][1]) continue;
          if (type > 1) {
            const vacant = 9 - counts[2] - counts[3] - counts[4];
            const required = [2, 3, 4].reduce((n, t) => n + Math.max(0, FORM_LIM[t][0] - counts[t] - +(t === type)), 0);
            if (required > vacant) continue;
          }
          counts[type]++;
          cover += f(E[sub]) / available(sub);
        }
      }
      return row.score + cover / 128 + (1 - available(row.cap)) * f(E[row.vc]);
    };
    const ordinary = Math.max(score(evaluate(ids)), score(evaluate(normal)) - hits);
    const scoredRank = (a, b) => blankCount(a) - blankCount(b) || b.sum - a.sum;
    const withScore = (row) => ({ ...row, sum: score(row) });
    const leaders = finalists.map(withScore).sort(scoredRank);
    const best = leaders[0];
    const upgrades = { 1: [], 2: [], 3: [], 4: [] };
    Object.values(E).forEach((e) => {
      if (hasMatch(e.id) && isFit(e)) upgrades[e.element_type].push(e.id);
    });
    // Keep the strongest squad from each search. Then look for unused budget that can
    // buy a stronger bench or starter, using the same legality and autosub checks.
    const spendingRank = (a, b) => blankCount(a) - blankCount(b) || b.score - a.score || b.spend - a.spend;
    let spending = leaders.filter((row) => blankCount(row) === blankCount(best)).slice(0, 6);
    const nearBudget = new Set(spending.filter((row) => budget - row.spend < 10));
    for (let pass = 0; pass < 3; pass++) {
      const rows = [...new Set(spending.flatMap((row) => swapOptions(row, upgrades, true)))]
        .filter((row) => blankCount(row) === blankCount(best));
      rows.filter((row) => budget - row.spend < 10).sort(spendingRank).slice(0, 18).forEach((row) => nearBudget.add(row));
      spending = rows.sort(spendingRank).slice(0, 6);
    }
    const full = [...nearBudget].map(withScore).sort(scoredRank)[0];
    // Spending leftover money is only worth it when it scores at least as well as the best squad found.
    return { ...(full && full.sum >= best.sum ? full : best), ordinary, budget };
  }

  function freeHitSquadHTML(fh, f) {
    const player = (id) => `${esc(E[id].web_name)}${id === fh.cap ? " (C)" : id === fh.vc ? " (VC)" : ""} <span class="note">${f(E[id]).toFixed(1)} xP</span>`;
    return `<details class="why"><summary>Free Hit squad · £${price(fh.spend)}m of £${price(fh.budget)}m</summary>
      <div class="why-b"><div class="why-p"><strong>Starting XI</strong><ul>${fh.ids.map((id) => `<li>${player(id)}</li>`).join("")}</ul>
      <strong>Bench</strong><ol>${fh.bench.map((id) => `<li>${player(id)}</li>`).join("")}</ol></div></div></details>`;
  }

  const CHIP_NM = { bboost: "Bench Boost", "3xc": "Triple Captain", freehit: "Free Hit", wildcard: "Wildcard" };
  function chipAvail() {
    const B = GWE.base, live = B && B.mt && (B.mt.ok ? B.mt : B.mt.last);
    const a = live && live.chips && live.chips.length ? live.chips.filter((c) => c.status_for_entry === "available").map((c) => c.name) : chipsLeft(myM).filter((c) => !c.used).map((c) => c.name);
    return a.filter((n) => CHIP_NM[n]);
  }
  let CHP = null;
  function chipPlan(state = null) {
    const B = GWE.base; if (!B) return null;
    const st = state || GWE.st || { ids: B.ids, xf: [] };
    const ids = st.ids, cash = FREE_HIT_SQUAD_ENABLED ? gwCalc(st).bank : B.bank;
    const plan = FREE_HIT_SQUAD_ENABLED && !B.unlimited
      ? gwBuys(st).filter((x) => x.act?.a === "xfer").map((x) => x.act)
      : [];
    const future = [...ids], bought = new Set();
    let futureBank = cash;
    for (const m of plan) {
      future[future.indexOf(m.out)] = m.inn;
      bought.add(m.inn);
      futureBank = m.bankAfter;
    }
    const key = gwNext + ":" + ids.join() + ":" + cash + ":" + future.join();
    if (CHP && CHP.key === key) return CHP;
    const def = (D.chips_def || []).find(([, s, e]) => gwNext >= s && gwNext <= e), expires = def ? def[2] : 38, firstHalf = expires < 38;
    const W = Math.max(1, Math.min(6, expires - gwNext + 1)), avail = chipAvail();
    const budgetAll = ids.reduce((a, id) => a + (B.sell[id] ?? E[id].now_cost), 0) + (B.bank || 0);
    const sell = (id) => st.xf.some((m) => m.inn === id) ? E[id].now_cost : B.sell[id] ?? E[id].now_cost;
    const futureSell = (id) => bought.has(id) ? E[id].now_cost : sell(id);
    const hits = 4 * plan.filter((m) => m.hit).length;
    const weeks = [];
    for (let k = 0; k < W && gwNext + k <= 38; k++) {
      const memo = {}, f = (e) => (memo[e.id] ??= predPer(e, k));
      const xi = bestXI(ids, f), bench = ids.filter((id) => !xi.ids.includes(id));
      const v = { bboost: bench.reduce((a, id) => a + f(E[id]), 0), "3xc": Math.max(...xi.ids.map((id) => f(E[id]))) };
      const fh = avail.includes("freehit") && FREE_HIT_SQUAD_ENABLED
        ? (k ? freeHitSquad(future, futureSell, futureBank, f, k) : freeHitSquad(ids, sell, cash, f, k, future, hits))
        : null;
      if (avail.includes("freehit")) {
        if (FREE_HIT_SQUAD_ENABLED) v.freehit = fh ? Math.max(0, fh.sum - fh.ordinary) : 0;
        else { const old = budgetXI(f, budgetAll); v.freehit = old ? Math.max(0, old.sum - xi.sum) : 0; }
      }
      if (avail.includes("wildcard")) { const n = Math.min(5, 39 - gwNext - k), mw = {}, fw = (e) => (mw[e.id] ??= windowXp(e, k, n)); const wc = budgetXI(fw, budgetAll), own5 = bestXI(ids, fw).sum;
        v.wildcard = wc ? Math.max(0, wc.sum - own5 - 2 * Math.min(n, 3)) : 0; } // minus what free transfers would get anyway (≈2 a week, Assumption)
      const dbl = ids.filter((id) => (teamFx[E[id].team][gwNext + k] || []).length > 1).length, blank = ids.filter((id) => !(teamFx[E[id].team][gwNext + k] || []).length).length;
      weeks.push({ g: gwNext + k, v, fh, dbl, blank, cap: xi.ids.reduce((a, id) => (f(E[id]) > f(E[a]) ? id : a), xi.ids[0]) });
    }
    // Best assignment: one chip a week; in the first half an unused chip is lost, later "save" keeps it for a double.
    const keep = { bboost: 10, "3xc": 9, freehit: 12, wildcard: 15 };
    let best = { tot: -1, as: {} };
    const rec = (i, used, as, tot) => {
      if (i === avail.length) { if (tot > best.tot) best = { tot, as: { ...as } }; return; }
      const c = avail[i];
      if (!firstHalf) rec(i + 1, used, { ...as, [c]: null }, tot + keep[c] * 0.8);
      else rec(i + 1, used, { ...as, [c]: null }, tot);
      weeks.forEach((w, k) => { if (used.has(k)) return; used.add(k); rec(i + 1, used, { ...as, [c]: k }, tot + (w.v[c] || 0)); used.delete(k); });
    };
    rec(0, new Set(), {}, 0);
    return (CHP = { key, weeks, avail, as: best.as, expires, firstHalf, budgetAll });
  }
  async function renderChipPlan() {
    const box = $("#chipPlan"); if (!box) return;
    try { await gwEngine(); } catch (e) { /* drawn below */ }
    if (!document.body.contains(box)) return;
    let P = null; try { P = chipPlan(); } catch (e) { console.error(e); }
    if (!P) { box.innerHTML = `<p class="empty">Chip plan needs your squad: open Gameweek → Decision first.</p>`; return; }
    if (!P.avail.length) { box.innerHTML = `<div class="panel-head"><h2>Chip plan</h2></div><p class="note">No chips left to play before GW${P.expires}.</p>`; return; }
    const ins = [], order = P.avail.slice().sort((a, b) => (P.as[a] ?? 99) - (P.as[b] ?? 99));
    const left = P.expires - gwNext + 1;
    if (P.firstHalf) ins.push(insLi(left <= 2 ? "bad" : left <= 4 ? "warn" : "info", `${P.avail.length} chip${P.avail.length > 1 ? "s" : ""} left, and ${P.avail.length > 1 ? "they expire" : "it expires"} after GW${P.expires}`, "Fact",
      `${P.avail.map((c) => CHIP_NM[c]).join(", ")}. First-half chips can't be carried into the second half: ${left} gameweek${left > 1 ? "s" : ""} left to use ${P.avail.length > 1 ? "them, one a week" : "it"}.`, "a cup tie or a European match moving a fixture can create a blank or double; recheck before each deadline."));
    order.forEach((c) => {
      const k = P.as[c], w = k != null ? P.weeks[k] : null, vals = P.weeks.map((x) => x.v[c] || 0), bk = vals.indexOf(Math.max(...vals));
      if (!w) { ins.push(insLi("info", `${CHIP_NM[c]}: save it`, "Projection", `Best week in the window is GW${P.weeks[bk].g} (${vals[bk].toFixed(1)} points), below what a later double gameweek usually gives.`, "the second-half fixture list and doubles aren't confirmed yet.")); return; }
      const now = k === 0, why = ({ bboost: () => `your bench projects ${w.v.bboost.toFixed(1)} points that week`, "3xc": () => `${esc(E[w.cap].web_name)} projects ${w.v["3xc"].toFixed(1)}, so the third copy adds that much`, freehit: () => `a one-week team within your £${price(P.budgetAll)}m beats your best XI by ${w.v.freehit.toFixed(1)}`, wildcard: () => `a rebuilt squad gains about ${w.v.wildcard.toFixed(1)} over the 5 weeks from then, beyond what free transfers would` })[c]();
      ins.push(insLi(now ? "warn" : "good", `${CHIP_NM[c]}: ${now ? "use it this week" : `plan it for GW${w.g}`}`, c === "wildcard" || c === "freehit" ? "Assumption" : "Projection",
        `${why[0].toUpperCase() + why.slice(1)}.${w.dbl ? ` ${w.dbl} of your players play twice that week.` : ""}${w.blank ? ` ${w.blank} have no game.` : ""} Other weeks: ${P.weeks.map((x, j) => j === k ? "" : `GW${x.g} ${(x.v[c] || 0).toFixed(1)}`).filter(Boolean).join(", ")}.`,
        { bboost: "an injury on your bench that week; keep all 15 playable going into it.", "3xc": "the captain's minutes and team news that week.", freehit: "it's measured on today's projections; a blank gameweek appearing would make it far more valuable.", wildcard: "it's an upper bound: the rebuilt squad assumes today's prices and fitness." }[c]));
    });
    const fhWeek = P.as.freehit == null ? null : P.weeks[P.as.freehit];
    const fhDetails = fhWeek?.fh ? freeHitSquadHTML(fhWeek.fh, (e) => predPer(e, fhWeek.g - gwNext)) : "";
    const cell = (c, x, j) => { const v = x.v[c]; if (v == null) return `<td class="n note">–</td>`; return `<td class="n ${P.as[c] === j ? "cp-pick" : ""}">${P.as[c] === j ? "<strong>" : ""}${v.toFixed(1)}${P.as[c] === j ? "</strong> ✓" : ""}</td>`; };
    box.innerHTML = `<div class="panel-head"><h2>Chip plan${P.firstHalf ? `: use them by GW${P.expires}` : ""}</h2><span class="note">Points each chip adds, GW${gwNext}–${P.weeks[P.weeks.length - 1].g} <span class="lab lab-proj">Projection</span></span></div>
      <ul class="insights">${ins.join("")}</ul>
      <div class="tbl-wrap"><table class="cards-sm cp-tbl"><thead><tr><th>Chip</th>${P.weeks.map((x) => `<th class="n">GW${x.g}${x.dbl ? ` <small>${x.dbl}×2</small>` : ""}${x.blank ? ` <small class="down">${x.blank} blank</small>` : ""}</th>`).join("")}</tr></thead>
        <tbody>${order.map((c) => `<tr><td>${CHIP_NM[c]}</td>${P.weeks.map((x, j) => cell(c, x, j)).join("")}</tr>`).join("")}</tbody></table></div>
      ${fhDetails}
      <p class="note">Bench Boost: your bench's projected points. Triple Captain: your best captain's projection. ${FREE_HIT_SQUAD_ENABLED ? "Free Hit: projected temporary squad with captaincy and autosubs, compared with the ordinary plan." : "Free Hit: the best one-week XI your squad's value buys, minus your own best XI."} Wildcard: the best squad's 5-week projection minus yours, less about 2 points a week that free transfers would gain anyway <span class="lab lab-asm">Assumption</span>. ✓ is the best combination with one chip a week${P.firstHalf ? "; an unused first-half chip is lost" : ""}.</p>`;
  }

  // ---- 5: multi-week plan by searching sequences, not one greedy move at a time ----
  // nW: weeks to plan after the GW plan (the Planner's projection window − 1). Scored over max(4, nW + 1) gameweeks.
  // Transfer comparison: move now, wait a week or roll, on weekly best XIs (Codex R-1, BL-8). Live from GW15 under the owner's
  // standing approval after the registered 2025/26 GW5-19 validation passed. Rollback: false + deploy; one device: ?transfer-search=0.
  const TRANSFER_SEARCH_LIVE = true;
  const TRANSFER_SEARCH_ENABLED = /[?&]transfer-search=0(?:&|$)/.test(location.search) ? false : TRANSFER_SEARCH_LIVE || /[?&]transfer-search=1(?:&|$)/.test(location.search);
  function seqSearch(cur0, bank0, ft0, sellFor, k0 = 1, nW = 2, compare = false) {
    const H = compare ? Math.min(5, 39 - gwNext) : Math.min(Math.max(4, nW + 1), 38 - gwNext); if (H < 1) return null;
    const VC = {}, val = (k) => { const m = (VC[k] ||= {}); return (e) => (m[e.id] ??= predPer(e, k)); };
    const WC = {}, win = (k) => { const m = (WC[k] ||= {}); return (e) => (m[e.id] ??= windowXp(e, k)); };
    const XC = {}, xiW = (ids, k) => {
      const key = k + ":" + [...ids].sort().join();
      if (key in XC) return XC[key];
      const f = val(k);
      if (!compare) return (XC[key] = bestXI(ids, f).sum);
      const byPosition = [[], [], [], [], []];
      ids.forEach((id) => byPosition[E[id].element_type].push(f(E[id])));
      const [keep, def, mid, fwd] = byPosition.slice(1).map((pts) => {
        let sum = 0;
        return [0, ...pts.sort((a, b) => b - a).map((p) => (sum += p))];
      });
      let outfield = -Infinity;
      for (let d = 3; d <= 5; d++) for (let m = 2; m <= 5; m++) {
        const a = 10 - d - m;
        if (a >= 1 && a <= 3) outfield = Math.max(outfield, def[d] + mid[m] + fwd[a]);
      }
      return (XC[key] = keep[1] + outfield);
    };
    const POOL = {};
    const pool = (k, t) => ((POOL[k + ":" + t]) ||= Object.values(E).filter((e) => e.element_type === t && isFit(e) && e.minutes >= minMins() && buySecure(e).ok).sort((a, b) => win(k)(b) - win(k)(a)).slice(0, 12));
    const opts = (cur, bank, k, n, bought, first = null) => {
      const f = win(k), tc = {};
      const value = (ids) => compare
        ? Array.from({ length: H - k }, (_, i) => xiW(ids, k + i)).reduce((a, b) => a + b, 0)
        : bestXI(ids, f).sum;
      const base = value(cur); cur.forEach((id) => (tc[E[id].team] = (tc[E[id].team] || 0) + 1)); const all = [];
      cur.forEach((id, slot) => { const e = E[id]; if (hasTag(id, "hold") || (e.element_type === 1 && slot === 11 && availability(e) > 0)) return;
        if (compare && (first?.inn.id === id || (k === 0 && momentum(e).hold))) return;
        const sellP = compare && bought.has(id) ? e.now_cost : sellFor(id), budget = bank + sellP;
        const shortlist = compare
          ? candidates(e.element_type, budget, new Set(cur), tc, e.team, gwTO(), new Set()).slice(0, 8).map((x) => x.e)
          : pool(k, e.element_type);
        shortlist.forEach((c) => { if ((compare && first?.out.id === c.id) || cur.includes(c.id) || c.now_cost > budget || ((tc[c.team] || 0) - (c.team === e.team ? 1 : 0)) >= 3) return;
          const nid = cur.map((x) => (x === id ? c.id : x)); all.push({ out: e, inn: c, gain: value(nid) - base, nid, sellP, slot, bankAfter: budget - c.now_cost }); }); });
      all.sort((a, b) => b.gain - a.gain); const seen = new Set(), out = [];
      for (const o of all) { if (seen.has(o.out.id) || seen.has("i" + o.inn.id)) continue; seen.add(o.out.id); seen.add("i" + o.inn.id); out.push(o); if (out.length >= n) break; }
      return out;
    };
    // Children of a state at week k: roll; each of the 3 best single moves; the best move plus the best follow-up.
    const kids = (s, k) => {
      const out = [{ ...s, ft: Math.min(5, s.ft + 1), path: [...s.path, []] }], o1 = opts(s.cur, s.bank, k, 3, s.bought);
      const step = (st, mv, used) => ({ cur: mv.nid, bank: mv.bankAfter, hits: st.hits + (used > st.ft ? 1 : 0),
        bought: compare ? new Set([...st.bought, mv.inn.id]) : st.bought });
      o1.forEach((m) => { const x = step(s, m, 1); if (s.ft === 0 && compare && m.gain - 4 < stratHit()) return; out.push({ ...s, ...x, ft: Math.min(5, Math.max(0, s.ft - 1) + 1), path: [...s.path, [{ ...m, hit: s.ft < 1 }]] }); });
      if (o1[0] && s.ft >= 1) { const a = o1[0], b = opts(a.nid, a.bankAfter, k, 1, s.bought, a)[0];
        if (b && b.gain > 0 && (!compare || s.ft >= 2 || b.gain - 4 >= stratHit())) { const hit = s.ft < 2; out.push({ ...s, bought: compare ? new Set([...s.bought, a.inn.id, b.inn.id]) : s.bought, cur: b.nid, bank: b.bankAfter, hits: s.hits + (hit ? 1 : 0), ft: Math.min(5, Math.max(0, s.ft - 2) + 1), path: [...s.path, [{ ...a, hit: false }, { ...b, hit }]] }); } }
      return out;
    };
    let states = [{ cur: cur0, bank: bank0, ft: ft0, hits: 0, bought: new Set(), path: [], curs: [] }];
    const weeks = Math.min(nW, H), rollV = 1.2 * xferRollF();
    // Longer plans keep the best states each week (a beam), so 5 or 8 weeks stays quick.
    const beam = weeks <= 2 ? 1e9 : weeks <= 4 ? 25 : 12;
    let n = 0;
    for (let w = 0; w < weeks; w++) {
      states = states.flatMap((s) => kids(s, k0 + w).map((c) => ({ ...c, curs: [...s.curs, c.cur] }))); n += states.length;
      if (states.length > beam) { states.forEach((s) => (s.score = score(s))); states.sort((a, b) => b.score - a.score); const r = states.find((s) => s.path.every((p) => !p.length)); states = states.slice(0, beam); if (r && !states.includes(r)) states.push(r); }
    }
    function score(s) { let t = 0; for (let k = k0; k < k0 + H && gwNext + k <= 38; k++) t += xiW(s.curs[Math.min(k - k0, s.curs.length - 1)], k); return t - 4 * s.hits + rollV * Math.min(3, Math.max(0, s.ft - 1)); }
    states.forEach((s) => (s.score = score(s)));
    states.sort((a, b) => b.score - a.score);
    const rollAll = states.find((s) => s.path.every((p) => !p.length));
    if (compare) {
      const move = states.find((s) => s.path[0].length);
      const wait = states.find((s) => !s.path[0].length && s.path[1]?.length);
      return { move, wait, roll: rollAll, H };
    }
    return { best: states[0], alts: states.slice(1, 4), roll: rollAll, n: weeks <= 2 ? states.length : n, H, score, weeks };
  }

  // ---- One decision across the site (owner, GW15) ----
  // The GW plan's transfers in words, for cards elsewhere that suggest a different move: "" if the engine isn't loaded.
  // Without the engine loaded it leaves a placeholder and fills it once the plan is worked out.
  let PLAN_P = null;
  function planMovesTxt(skipId) {
    const eng = GWE.eng;
    if (!eng) {
      PLAN_P ||= gwEngine().then((e) => { GWE.eng ||= e; document.querySelectorAll(".plan-txt").forEach((el) => (el.outerHTML = planMovesTxt(+el.dataset.skip || 0))); }).catch(() => null);
      return `<span class="plan-txt" data-skip="${skipId || 0}"></span>`;
    }
    const mv = eng.adv.filter((x) => x.act && x.act.a === "xfer");
    if (mv.some((x) => x.act.inn === skipId || x.act.out === skipId)) return "";
    return mv.length ? ` Your GW${gwNext} plan uses ${mv.length > 1 ? "its transfers" : "the free transfer"} on ${mv.map((x) => `${esc(E[x.act.out].web_name)} → ${esc(E[x.act.inn].web_name)} (+${x.act.gain.toFixed(1)} xP over 5 GWs)`).join(", ")}, which the model rates higher; this would need another transfer.`
      : ` Your GW${gwNext} plan rolls the transfer: nothing gains enough.`;
  }

  // ---- 7: price timing for each plan's buys and sales ----
  function priceTxt(moves) {
    const l = []; moves.forEach((m) => { const pi = priceMove(m.inn), po = priceMove(m.out);
      if (pi.cls === "up") l.push(`${esc(m.inn.web_name)} ${pi.txt.charAt(0).toLowerCase() + pi.txt.slice(1)}: buying now saves £0.1m`);
      if (po.cls === "down") l.push(`${esc(m.out.web_name)} ${po.txt.charAt(0).toLowerCase() + po.txt.slice(1)}: selling now keeps £0.1m`); });
    return l.length ? l.join("; ") + "." : "No price change expected for these players: you can wait for the press conferences.";
  }
  function xferPriceHTML() {
    const ids = baseSquad().map((p) => p[0]);
    const falls = ids.map((id) => E[id]).filter((e) => e && priceMove(e).cls === "down"), rises = ids.map((id) => E[id]).filter((e) => e && priceMove(e).cls === "up");
    const tgt = Object.values(E).filter((e) => !ids.includes(e.id) && priceMove(e).cls === "up" && isFit(e) && e.minutes >= minMins() && buySecure(e).ok).sort((a, b) => gp5(b) - gp5(a)).slice(0, 6);
    const pm = (e) => priceMove(e).txt;
    const ins = [];
    if (falls.length) ins.push(insLi("warn", `Price falls coming: ${falls.map((e) => esc(e.web_name)).join(", ")}`, "Projection", `${falls.map((e) => `${esc(e.web_name)} (${pm(e)})`).join("; ")}. If you're selling one of them this week, do it before the overnight update; if not, a £0.1m fall costs only future budget.`, "FPL's price projections move with transfers through the day."));
    if (rises.length) ins.push(insLi("good", `Your players rising: ${rises.map((e) => esc(e.web_name)).join(", ")}`, "Projection", "Holding them adds to your sale price.", ""));
    if (tgt.length) ins.push(insLi("info", `Strong buys about to rise: ${tgt.slice(0, 4).map((e) => esc(e.web_name)).join(", ")}`, "Projection", `${tgt.map((e) => `${esc(e.web_name)} (${tShort(e.team)}, £${price(e.now_cost)}m, ${gp5(e).toFixed(1)} xP over 5) ${pm(e)}`).join("; ")}. Buy early only if he's in your plan anyway: £0.1m rarely matters more than waiting for team news.`, "a late injury after you buy early costs a transfer."));
    if (!ins.length) ins.push(insLi("good", "No price changes expected for your squad or the strongest buys", "Projection", "No reason to move early: wait for team news.", ""));
    return `<div class="panel-head"><h3>Price timing</h3><span class="note">FPL's own price projections</span></div><ul class="insights">${ins.join("")}</ul>`;
  }

  // ---- Decision-first cards (owner, GW15) ----
  // Key numbers as small tiles under a card's headline: [[value, label], …] (nulls skipped).
  const knHTML = (kn) => (kn && kn.filter(Boolean).length ? `<div class="kn">${kn.filter(Boolean).map(([v, l]) => `<span><b>${v}</b>${l ? " " + l : ""}</span>`).join("")}</div>` : "");
  // Club kits in front of the players a card is about: the captain, or the two players in a transfer.
  function advKits(x) {
    if (x.capId && E[x.capId]) return `<span class="t-kits">${kitImg(E[x.capId], 22)}</span>`;
    if (x.act && x.act.a === "xfer" && E[x.act.out] && E[x.act.inn]) return `<span class="t-kits">${kitImg(E[x.act.out], 22)}${kitImg(E[x.act.inn], 22)}</span>`;
    return "";
  }

  // ---- Exp-M v0.1, the BL-2 minutes model: LIVE since GW15 (owner approved a conditional promotion, GW15).
  // Rollback: set MIN_LIVE = false and redeploy (the previous model is FC27 Baseline v1, frozen in models/baseline-v1/ and
  // still run in shadow by backtest/weekly.sh). One device can view the previous model with ?min=base (store minModel =
  // "base"; ?min=live clears it). Monitoring and rollback criteria: docs/expm-promotion.md.
  // It predicts separately, for
  // the next match: the chance he starts, comes off the bench or doesn't appear; 60+ and 80+ minutes; and expected minutes
  // if he starts and if he comes on. Built from every finished gameweek's FPL match data (actual starts, not 50+ minutes):
  //  - recent club matches weighted 0.75 per match back (8 matches), with a 0-minute row when his club played without him,
  //    pulled towards his season shares (2 matches' weight);
  //  - BL-2 recalibration: a logistic fit, refitted before every deadline on the 6 latest finished gameweeks with only the
  //    data before each of them (walk-forward), maps that raw start chance and whether he started the last match to the
  //    observed start rate; the chance of coming off the bench is scaled by its observed/predicted ratio in the same window;
  //  - minutes once he starts or comes on, and the 60+/80+ shares of his starts, pulled towards the position's league-wide
  //    figures (3 matches' weight).
  // Availability (FPL flags, bans), midweek effects and notes are applied as in the previous model. If the data isn't
  // there (under 5 finished gameweeks, or the fetch fails) minutesProfile() falls back to the previous model.
  const MIN_LIVE = true;
  (() => { try { const m = /[?&]min=(base|live)\b/.exec(location.search); if (m) store.set("minModel", m[1] === "base" ? "base" : ""); } catch (e) { /* no storage */ } })();
  const MINX = () => { try { if (store.get("minModel", "") === "base") return false; return MIN_LIVE || /[?&]exp=([^&#]*,)?min\b/.test(location.search) || store.get("minModel", "") === "m1"; } catch (e) { return MIN_LIVE; } };
  const MIN_VER = "Exp-M v0.1";
  let MXD = null, MXP = null;
  const sigm = (x) => 1 / (1 + Math.exp(-x)), logit = (p) => { const q = Math.max(0.02, Math.min(0.98, p)); return Math.log(q / (1 - q)); };
  // club match rows for every player: [gw, started, minutes] for each gameweek his club finished a match
  function mxRows(G) {
    const FIN = new Set(D.fixtures.filter((f) => f[7]).map((f) => f[0])), clubG = {}, rows = {};
    G.forEach((g) => D.fixtures.forEach((f) => { if (f[1] === g && FIN.has(f[0])) { (clubG[f[2]] ||= new Set()).add(g); (clubG[f[3]] ||= new Set()).add(g); } }));
    Object.values(E).forEach((e) => {
      const l = [];
      const bs = banSet(e.id); // R-14: a suspension isn't a selection decision
      G.forEach((g) => { if (!clubG[e.team] || !clubG[e.team].has(g) || (bs && bs.has(g))) return; const r = OS.gw[g] && OS.gw[g].els[e.id]; l.push(r ? [g, r[OI.ST] > 0 ? 1 : 0, r[OI.M]] : [g, 0, 0]); });
      rows[e.id] = l;
    });
    return rows;
  }
  // raw shares from the rows before gameweek h (all rows when h is null)
  function mxRaw(l, h) {
    const all = h == null ? l : l.filter((x) => x[0] < h); if (!all.length) return null;
    const n = all.length, S0 = all.reduce((a, x) => a + x[1], 0) / n, A0 = all.reduce((a, x) => a + (!x[1] && x[2] > 0 ? 1 : 0), 0) / n;
    const rec = all.slice(-8).reverse(); let W = 0, s = 0, a = 0; rec.forEach((x, k) => { const w = Math.pow(0.75, k); W += w; s += w * x[1]; a += w * (!x[1] && x[2] > 0 ? 1 : 0); });
    const pS = (s + 2 * S0) / (W + 2), pB = Math.min(1 - pS, (a + 2 * A0) / (W + 2));
    return { pS, pB, last: rec[0][1], n };
  }
  async function minExpEnsure() {
    if (!MINX() || MXD) return MXD;
    if (MXP) return MXP;
    MXP = (async () => {
      const t0 = performance.now(); await loadOptaGws(); const t1 = performance.now();
      const G = []; for (let g = 1; g <= 38; g++) if (OS.gw[g] && OS.gw[g].els && D.events.find((x) => x.id === g && x.finished)) G.push(g);
      if (G.length < 5) return (MXD = { ok: false });
      const rows = mxRows(G), last = G[G.length - 1];
      // walk-forward fit on the 6 latest finished gameweeks (each with 4+ earlier ones), using only rows before each
      const X = [], subP = [], subY = [];
      G.filter((h) => h > last - 6 && G.filter((g) => g < h).length >= 4).forEach((h) => Object.entries(rows).forEach(([id, l]) => {
        const at = l.find((x) => x[0] === h); if (!at) return; const r = mxRaw(l, h); if (!r || r.n < 2) return;
        X.push([logit(r.pS), r.last, at[1]]); subP.push(r.pB); subY.push(!at[1] && at[2] > 0 ? 1 : 0);
      }));
      // logistic regression y ~ a + b·logit(raw) + c·started last match: Newton steps with a light ridge (0.1, slope towards 1)
      // and step halving, so every step lowers the penalised loss
      const loss = (w) => X.reduce((a, [z, l, y]) => { const p = Math.min(1 - 1e-9, Math.max(1e-9, sigm(w[0] + w[1] * z + w[2] * l))); return a - (y ? Math.log(p) : Math.log(1 - p)); }, 0) + 0.05 * (w[0] * w[0] + (w[1] - 1) * (w[1] - 1) + w[2] * w[2]);
      let w = [0, 1, 0], L0 = loss(w);
      for (let it = 0; it < 30 && X.length >= 200; it++) {
        const g = [0.1 * w[0], 0.1 * (w[1] - 1), 0.1 * w[2]], H = [[0.1, 0, 0], [0, 0.1, 0], [0, 0, 0.1]];
        X.forEach(([z, l, y]) => { const f = [1, z, l], p = sigm(w[0] + w[1] * z + w[2] * l), d = p * (1 - p); for (let i = 0; i < 3; i++) { g[i] += (p - y) * f[i]; for (let j = 0; j < 3; j++) H[i][j] += d * f[i] * f[j]; } });
        const st = solve3(H, g); let t = 1, w2, L2;
        do { w2 = w.map((v, i) => v - t * st[i]); L2 = loss(w2); t /= 2; } while (!(L2 <= L0) && t > 1e-4);
        if (!(L2 <= L0)) break;
        const done = L0 - L2 < 1e-7; w = w2; L0 = L2; if (done) break;
      }
      const sp = subP.reduce((a, b) => a + b, 0), sy = subY.reduce((a, b) => a + b, 0), subK = sp > 0 ? Math.min(1.5, Math.max(0.6, sy / sp)) : 1;
      // position minutes figures from the latest 6 gameweeks: minutes if started, 60+/80+ share of starts, minutes off the bench
      const P = {}; [1, 2, 3, 4].forEach((t) => (P[t] = { sm: 0, s: 0, s60: 0, s80: 0, bm: 0, b: 0 }));
      G.filter((g) => g > last - 6).forEach((g) => Object.entries(OS.gw[g].els).forEach(([id, r]) => { const e = E[id]; if (!e || (r[OI.FX] || []).length !== 1) return; const q = P[e.element_type];
        if (r[OI.ST] > 0) { q.s++; q.sm += r[OI.M]; q.s60 += r[OI.M] >= 60 ? 1 : 0; q.s80 += r[OI.M] >= 80 ? 1 : 0; } else if (r[OI.M] > 0) { q.b++; q.bm += r[OI.M]; } }));
      Object.values(P).forEach((q) => { q.mS = q.s ? q.sm / q.s : 80; q.q60 = q.s ? q.s60 / q.s : 0.85; q.q80 = q.s ? q.s80 / q.s : 0.7; q.mB = q.b ? q.bm / q.b : 20; });
      MXD = { ok: true, ver: MIN_VER, w, subK, P, rows, last, n: X.length, cache: {}, ms: [Math.round(t1 - t0), Math.round(performance.now() - t1)] };
      XS.clear(); if (typeof PRC === "object") Object.keys(PRC).forEach((k) => delete PRC[k]);
      return MXD;
    })();
    return MXP;
  }
  function solve3(A, b) { // Gaussian elimination for 3×3
    const M = A.map((r, i) => [...r, b[i]]);
    for (let i = 0; i < 3; i++) { let p = i; for (let k = i + 1; k < 3; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k; [M[i], M[p]] = [M[p], M[i]];
      for (let k = i + 1; k < 3; k++) { const f = M[k][i] / M[i][i]; for (let j = i; j < 4; j++) M[k][j] -= f * M[i][j]; } }
    const x = [0, 0, 0]; for (let i = 2; i >= 0; i--) { let s = M[i][3]; for (let j = i + 1; j < 3; j++) s -= M[i][j] * x[j]; x[i] = s / M[i][i]; } return x;
  }
  // the Exp-M numbers for one player (raw: before availability, midweek effects and notes), or null when not ready
  function minExpRaw(e) {
    if (!MXD || !MXD.ok) return null;
    if (MXD.cache[e.id]) return MXD.cache[e.id];
    const l = MXD.rows[e.id] || [], r = mxRaw(l, null), q = MXD.P[e.element_type];
    let pS, pB;
    if (!r) { pS = 0; pB = 0; } else { pS = sigm(MXD.w[0] + MXD.w[1] * logit(r.pS) + MXD.w[2] * r.last); pB = Math.min(1 - pS, r.pB * MXD.subK); }
    const st = l.filter((x) => x[1]).slice(-8).reverse(), sb = l.filter((x) => !x[1] && x[2] > 0).slice(-8).reverse();
    const wavg = (a, f, prior, k) => { let W = 0, s = 0; a.forEach((x, i) => { const w = Math.pow(0.75, i); W += w; s += w * f(x); }); return (s + k * prior) / (W + k); };
    const mS = wavg(st, (x) => x[2], q.mS, 3), mB = wavg(sb, (x) => x[2], q.mB, 3), q60 = wavg(st, (x) => (x[2] >= 60 ? 1 : 0), q.q60, 3), q80 = wavg(st, (x) => (x[2] >= 80 ? 1 : 0), q.q80, 3);
    const b60 = mB >= 60 ? 0.5 : 0.02;
    return (MXD.cache[e.id] = { pS, pB, mS, mB, q60, q80, b60 });
  }
