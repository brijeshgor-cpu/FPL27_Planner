
  // ==== EXPERIMENTAL: FC27 Exp-A, an overlap-aware league simulation (not live) ====
  // Off unless the page has ?exp=ov or store "simModel" is "ov". When it's off, every baseline function behaves exactly as
  // in FC27 Baseline v1 (the hooks in titleSim, simMe, leagueForMoves and leagueForCaptains return early only when on).
  // The model and the backtest are documented in docs/exp-a-league-overlap.md.
  //   A manager's weekly score is s_i = Σ_p w_ip·X_p + ε_i: w_ip is his multiplier on player p (0–3), X_p ~ N(μ_p, k·v_p) is the
  //   player's weekly points, shared by everyone who owns him, and ε_i ~ N(0, c/2) is the manager's own noise (automatic subs,
  //   hits, timing). So Var(s_i − s_j) = k·Σ_p (w_ip − w_jp)²·v_p + c.
  //   Over h weeks: squads drift (d from how much of a squad survives 4 weeks), so today's shared players matter less each
  //   week and the covariance reverts to the league's typical one (ovCov); runs of good or bad weeks (persistence) scale the
  //   variance by 1 + (h − 1)·ρ, with ρ from 4-week blocks.
  //   The means are the baseline's (simBase), so only the spread and the correlation change.
  //   k, c (Gaussian maximum likelihood), ρ, d and the player variances are fitted from finished gameweeks only.
  //   m (how strongly each player's variance is pulled to the pool's) was chosen on the validation origins
  //   (docs/exp-a-league-overlap.md).
  const OV_VER = "Exp-A v0.1";
  const OVX = () => { try { return /[?&]exp=ov\b/.test(location.search) || store.get("simModel", "indep") === "ov"; } catch (e) { return false; } };
  const OV_M = 4; // player-variance shrinkage strength (validation choice; see the doc)
  let OVP = null, OVP_P = null;
  const ovMean = (a) => a.reduce((s, x) => s + x, 0) / (a.length || 1);
  function ovPlayerVar(gws, m) {
    const per = {}, all = [];
    gws.forEach((g) => { const els = OS.gw[g] && OS.gw[g].els; if (!els) return; for (const [id, r] of Object.entries(els)) if (r[OI.M] > 0) { (per[id] ||= []).push(r[OI.PTS]); all.push(r[OI.PTS]); } });
    const vr = (a) => { const mu = ovMean(a); return ovMean(a.map((x) => (x - mu) ** 2)); };
    const V0 = all.length > 1 ? vr(all) : 9, v = {};
    for (const [id, l] of Object.entries(per)) { const n = l.length; v[id] = (n * (n > 1 ? vr(l) : V0) + m * V0) / (n + m); }
    return { v, V0 };
  }
  // Gaussian log-likelihood of gaps y (squared) with variance k·x + c, and its maximiser (coarse grid, then a fine one).
  const ovLL = (D, k, c) => { let s = 0; for (const [x, y] of D) { const V = Math.max(1, k * x + c); s += -0.5 * Math.log(2 * Math.PI * V) - y / (2 * V); } return s / (D.length || 1); };
  function ovMLE(D) {
    let best = { k: 1, c: 50, ll: -Infinity };
    for (let k = 0.25; k <= 4; k += 0.25) for (let c = 0; c <= 400; c += 20) { const ll = ovLL(D, k, c); if (ll > best.ll) best = { k, c, ll }; }
    const k0 = best.k, c0 = best.c;
    for (let k = Math.max(0.01, k0 - 0.25); k <= k0 + 0.25; k += 0.025) for (let c = Math.max(0, c0 - 20); c <= c0 + 20; c += 2) { const ll = ovLL(D, k, c); if (ll > best.ll) best = { k, c, ll }; }
    return best;
  }
  const ovW = (picks) => { const w = {}; (picks || []).forEach((p) => { if (p[1] > 0) w[p[0]] = p[1]; }); return w; };
  // Fit from the finished gameweeks before gwNext. lpOf(g) gives that gameweek's league picks ({managers: [{entry, picks}]}).
  async function ovFit(opt = {}) {
    const m = opt.m ?? OV_M;
    await loadOptaGws();
    const fin = D.events.filter((e) => e.finished && e.id < gwNext).map((e) => e.id).filter((g) => OS.gw[g] && OS.gw[g].els);
    if (fin.length < 4) return null;
    const LP = {}; await Promise.all(fin.map((g) => leaguePicksFor(g).then((j) => (LP[g] = j)).catch(() => null)));
    const pts = (g, id) => { const r = OS.gw[g].els[id]; return r ? r[OI.PTS] : 0; };
    const S = {}, W = {}; // weekly picks-based score and weights
    fin.forEach((g) => { if (!LP[g] || !LP[g].managers) return; LP[g].managers.forEach((x) => { const w = ovW(x.picks); (W[g] ||= {})[x.entry] = w; (S[g] ||= {})[x.entry] = Object.entries(w).reduce((a, [id, k]) => a + k * pts(g, id), 0); }); });
    // pair gaps: week g's player variances come from weeks before g only
    const rows = [];
    fin.forEach((g) => { if (!S[g]) return; const prev = fin.filter((h) => h < g); if (!prev.length) return; const { v, V0 } = ovPlayerVar(prev, m);
      const es = Object.keys(S[g]);
      for (let a = 0; a < es.length; a++) for (let b = a + 1; b < es.length; b++) { const wa = W[g][es[a]], wb = W[g][es[b]]; let x = 0;
        new Set([...Object.keys(wa), ...Object.keys(wb)]).forEach((p) => { const d = (wa[p] || 0) - (wb[p] || 0); if (d) x += d * d * (v[p] ?? V0); });
        rows.push([x, (S[g][es[a]] - S[g][es[b]]) ** 2, g]); } });
    if (rows.length < 200) return null;
    const fit = ovMLE(rows.map((r) => [r[0], r[1]]));
    // persistence: each manager's score around the week's league mean, summed over 4-week blocks
    let w2 = 0, nw = 0, b2 = 0, nb = 0; const res = {};
    fin.forEach((g) => { if (!S[g]) return; const mu = ovMean(Object.values(S[g])); for (const [e, s] of Object.entries(S[g])) { (res[e] ||= {})[g] = s - mu; w2 += (s - mu) ** 2; nw++; } });
    for (let i = 0; i + 4 <= fin.length; i += 4) { const blk = fin.slice(i, i + 4); Object.values(res).forEach((r) => { if (blk.some((g) => r[g] == null)) return; b2 += blk.reduce((a, g) => a + r[g], 0) ** 2; nb++; }); }
    const R = nb > 15 && nw ? (b2 / nb) / (4 * w2 / nw) : 1, rho = Math.max(0, Math.min(0.5, (R - 1) / 3));
    // squad retention: share of the 15 kept 4 gameweeks later
    const kept = []; fin.forEach((g) => { if (!LP[g + 4] || !LP[g]) return; LP[g].managers.forEach((x) => { const y = LP[g + 4].managers.find((z) => z.entry === x.entry); if (!y) return; const a = new Set(x.picks.map((p) => p[0])); kept.push(y.picks.filter((p) => a.has(p[0])).length / 15); }); });
    const q4 = kept.length >= 20 ? ovMean(kept) : null, d = q4 ? Math.pow(q4, 0.25) : 0.9;
    const pv = ovPlayerVar(fin, m);
    // in-sample check against the independent model (one flat variance), plus the last 4 weeks fitted on earlier weeks only
    const flat = ovMean(rows.map((r) => r[1]));
    const lastG = fin.slice(-4), tr = rows.filter((r) => !lastG.includes(r[2])), te = rows.filter((r) => lastG.includes(r[2]));
    let ho = null; if (tr.length > 200 && te.length) { const f2 = ovMLE(tr.map((r) => [r[0], r[1]])), fl2 = ovMean(tr.map((r) => r[1])); ho = { ov: ovLL(te, f2.k, f2.c), ind: ovLL(te, 0, fl2), n: te.length, gws: lastG }; }
    return { ver: OV_VER, g: Math.max(...fin), flat, k: fit.k, c: fit.c, ll: fit.ll, llInd: ovLL(rows, 0, flat), rho, R, d, q4, m, v: pv.v, V0: pv.V0, n: rows.length, fixed: { d: !q4, rho: !(nb > 15) }, ho };
  }
  function ovEnsure() {
    if (OVP || OVP_P || !OVX() || D.source !== "live") return OVP;
    OVP_P = ovFit().then((p) => { OVP = p; if (p) { TSIM = null; LG0 = null; try { route(); } catch (e) { /* redraw later */ } } return p; }).catch(() => null);
    return null;
  }
  // Covariance of the managers' points over the next h weeks; adj changes my weights ({entry, dW: [{id, d, weeks}]}).
  // One week: C = k·[Σ_p w_ip·w_jp·v_p] + δ_ij·c/2. Squads drift: a manager keeps a share a_t = d^(t+1) of today's players
  // (rivals' picks are a week old), so a shared player is still shared with chance a_t²; the rest of the covariance reverts
  // to the league's typical one (X: the average variance on the diagonal, the average covariance off it). Week t is
  // a_t²·C + (1 − a_t²)·X, a mix of two positive semi-definite matrices, so it stays valid. Persistence scales the sum by
  // 1 + (h − 1)·ρ.
  function ovWeekCov(ms, P, adj) {
    const U = new Map(), add = (id) => { if (!U.has(+id)) U.set(+id, U.size); };
    const Ws = ms.map((x) => { const w = {}; squadOf(x.m).forEach((p) => { if (p[2] > 0) { w[p[0]] = p[2]; add(p[0]); } }); return w; });
    if (adj && adj.dW) adj.dW.forEach((z) => add(z.id));
    const n = U.size, vv = new Float64Array(n); [...U.keys()].forEach((id, j) => (vv[j] = P.v[id] ?? P.V0));
    const mi = adj ? ms.findIndex((x) => x.entry === adj.entry) : -1;
    const V = Ws.map((w, i) => { const a = new Float64Array(n); for (const [id, k] of Object.entries(w)) a[U.get(+id)] = k; if (i === mi) adj.dW.forEach((z) => (a[U.get(+z.id)] += z.d)); return a; });
    const C = ms.map(() => new Float64Array(ms.length));
    for (let i = 0; i < ms.length; i++) for (let k = i; k < ms.length; k++) { let s = 0; const A = V[i], B = V[k]; for (let j = 0; j < n; j++) if (A[j] && B[j]) s += A[j] * B[j] * vv[j]; C[i][k] = C[k][i] = P.k * s + (i === k ? P.c / 2 : 0); }
    return C;
  }
  function ovCov(ms, h, P, adj) {
    const n = ms.length, C0 = ovWeekCov(ms, P, null), C1 = adj && adj.dW && adj.dW.length ? ovWeekCov(ms, P, adj) : C0;
    const wk = adj && adj.dW ? Math.max(...adj.dW.map((z) => z.weeks || 1)) : 0;
    // a manager whose picks are missing (fewer than 11 starters) gets the league's typical row instead of a near-zero one
    const ok = ms.map((x) => squadOf(x.m).filter((p) => p[2] > 0).length >= 11), nOk = ok.filter(Boolean).length;
    let dg = 0, od = 0; for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) { if (!ok[i] || !ok[k]) continue; if (i === k) dg += C0[i][k]; else od += C0[i][k]; }
    dg /= nOk || 1; od = nOk > 1 ? Math.min(dg, od / (nOk * (nOk - 1))) : 0;
    [C0, C1].forEach((C) => { for (let i = 0; i < n; i++) if (!ok[i]) for (let k = 0; k < n; k++) C[i][k] = C[k][i] = i === k ? dg : od; });
    const S = ms.map(() => new Float64Array(n));
    for (let t = 0; t < h; t++) { const a2 = Math.pow(P.d, 2 * (t + 1)), C = t < wk ? C1 : C0;
      for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) S[i][k] += a2 * C[i][k] + (1 - a2) * (i === k ? dg : od); }
    const phi = 1 + (h - 1) * P.rho;
    for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) S[i][k] *= phi;
    return S;
  }
  function ovChol(S) {
    const n = S.length, L = S.map(() => new Float64Array(n));
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let s = S[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; if (i === j) L[i][i] = Math.sqrt(Math.max(s, 1e-6)); else L[i][j] = s / L[j][j]; }
    return L;
  }
  // Draw final totals with correlated noise; returns the per-manager finishing counts, like titleSim.
  function ovDraw(ms, mu, S, N, seed0) {
    const L = ovChol(S), n = ms.length; let seed = seed0; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const gauss = () => { let u = 0; while (!u) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd()); };
    const win = new Array(n).fill(0), top3 = win.slice(), top6 = win.slice(), pos = win.slice(), myPos = new Array(n + 1).fill(0), z = new Float64Array(n), fin = new Float64Array(n), idx = ms.map((_, i) => i);
    const mi = ms.findIndex((x) => x.entry === me);
    for (let s = 0; s < N; s++) {
      for (let i = 0; i < n; i++) z[i] = gauss();
      for (let i = 0; i < n; i++) { let e = 0; for (let k = 0; k <= i; k++) e += L[i][k] * z[k]; fin[i] = ms[i].total + mu[i] + e; }
      idx.sort((a, b) => fin[b] - fin[a]);
      idx.forEach((i, k) => { if (!k) win[i]++; if (k < 3) top3[i]++; if (k < PAID) top6[i]++; pos[i] += k + 1; if (i === mi) myPos[k + 1]++; });
    }
    return { win: win.map((v) => v / N), top3: top3.map((v) => v / N), top6: top6.map((v) => v / N), pos: pos.map((v) => v / N), myPos: myPos.map((v) => v / N) };
  }
  // The chase option keeps the baseline's Assumption: your spread ×1.35 (added as your own noise) and −0.4 points a week
  // (already in simBase's means).
  function ovChase(S, ms) { const mi = ms.findIndex((x) => x.entry === me); if (mi >= 0) S[mi][mi] *= 1.35 * 1.35; return S; }
  function titleSimOv(chase, N = 8000) {
    const b = simBase(chase); if (!OVP || !b.left) return null;
    const S = ovCov(b.ms, b.left, OVP); if (chase) ovChase(S, b.ms);
    return { ms: b.ms, ...ovDraw(b.ms, b.mu, S, N, 20260), sd: b.sd, left: b.left, hasProj: b.hasProj, ov: OVP };
  }
  function simMeOv(chase, adj, N = 3000) {
    const b = simBase(chase), mi = b.ms.findIndex((x) => x.entry === me); if (!OVP || mi < 0 || !b.left) return null;
    const S = ovCov(b.ms, b.left, OVP, adj && adj.dW ? { entry: me, dW: adj.dW } : null); if (chase) ovChase(S, b.ms);
    const mu = b.mu.slice(); mu[mi] += (adj && adj.mu) || 0;
    const r = ovDraw(b.ms, mu, S, N, 4242);
    return { win: r.win[mi], top3: r.top3[mi], top6: r.top6[mi] };
  }
  const ovMyMult = (id) => { const p = squadOf(myM).find((x) => x[0] === id); return p && p[2] > 0 ? p[2] : 1; };
  function leagueForMovesOv(moves, net5) {
    const L = leagueBase(); if (!L.r) return null;
    const dW = moves.flatMap((m) => { const k = ovMyMult(m.out.id); return [{ id: m.out.id, d: -k, weeks: 5 }, { id: m.inn.id, d: k, weeks: 5 }]; });
    const r = simMeOv(store.get("toRK", "steady") === "chase", { mu: net5, dW });
    return r && { r, r0: L.r, goal: L.goal };
  }
  function leagueForCaptainsOv(cands, chosen) {
    const L = leagueBase(); if (!L.r || cands.length < 2) return "";
    const c0 = cands.find((x) => x.id === chosen) || cands[0];
    const rows = cands.slice(0, 4).map((x) => ({ x, r: x.id === c0.id ? simMeOv(store.get("toRK", "steady") === "chase", null) : simMeOv(store.get("toRK", "steady") === "chase", { mu: x.p - c0.p, dW: [{ id: c0.id, d: -1, weeks: 1 }, { id: x.id, d: 1, weeks: 1 }] }) })).filter((y) => y.r);
    if (!rows.length) return "";
    const key = L.goal === "win" ? "win" : "top6", best = rows.reduce((a, y) => (y.r[key] > a.r[key] ? y : a), rows[0]);
    const spread = Math.max(...rows.map((y) => y.r[key])) - Math.min(...rows.map((y) => y.r[key]));
    return ` League view (${OV_VER}, shared players counted; ${L.goal === "win" ? "chance to win the league" : `chance of a top-${PAID} place`}): ${rows.map((y) => `${esc(E[y.x.id].web_name)} ${lgPc(y.r[key])}`).join(", ")}.${spread < 0.005 ? " The difference is under half a point of a percent: one week's captain barely moves the season." : ` Best for the league: <strong>${esc(E[best.x.id].web_name)}</strong>.`}`;
  }
  // Share of your XI (captain counted double) that a rival also has.
  function ovOverlap(a, b) { const wa = ovW(squadOf(a).map((p) => [p[0], p[2]])), wb = ovW(squadOf(b).map((p) => [p[0], p[2]])); let s = 0; for (const [id, k] of Object.entries(wa)) s += Math.min(k, wb[id] || 0); return s / 12; }
  // Season → Learning, with the flag on only: both models side by side.
  function ovShadowHTML() {
    if (!OVX()) return "";
    if (!OVP) { ovEnsure(); return `<div class="panel-head"><h3>League simulation: experimental (${OV_VER})</h3></div><p class="empty">Fitting the overlap model to finished gameweeks…</p>`; }
    const a = titleSim(false), b0 = (() => { const f = OVP; OVP = null; try { return titleSim(false); } finally { OVP = f; } })();
    const mi = a.ms.findIndex((x) => x.entry === me), pc = (v) => (v >= 0.995 ? ">99%" : v > 0 && v < 0.005 ? "<1%" : Math.round(v * 100) + "%");
    const order = a.ms.map((_, i) => i).sort((x, y) => b0.win[y] - b0.win[x]).slice(0, 6); if (mi >= 0 && !order.includes(mi)) order.push(mi);
    const P = OVP;
    return `<div class="panel-head"><h3>League simulation: experimental (${OV_VER})</h3><span class="lab lab-proj">Projection</span></div>
      <p class="note">Shown with <code>?exp=ov</code> only. Same means as the live simulation; the spread counts the players managers share.
      Fitted on GW1–${P.g}: k ${P.k.toFixed(2)}, c ${P.c.toFixed(0)}, persistence ρ ${P.rho.toFixed(3)}, squad retention a week ${P.d.toFixed(3)}${P.fixed.d ? " (default)" : ""}, ${P.n} pair-weeks.
      ${P.ho ? `Held out (GW${P.ho.gws[0]}–${P.ho.gws[P.ho.gws.length - 1]}, fitted on earlier weeks): log-likelihood ${P.ho.ov.toFixed(3)} against ${P.ho.ind.toFixed(3)} for the independent model.` : ""}</p>
      <div class="tbl-wrap"><table class="cards-sm"><thead><tr><th>Manager</th><th class="n">Shared with you</th><th class="n">Win: live</th><th class="n">Win: Exp-A</th><th class="n">Top ${PAID}: live</th><th class="n">Top ${PAID}: Exp-A</th></tr></thead><tbody>
      ${order.map((i) => `<tr${i === mi ? ' class="me"' : ""}><td>${esc(a.ms[i].entry_name)}</td><td class="n">${i === mi ? "–" : Math.round(ovOverlap(myM, a.ms[i].m) * 100) + "%"}</td><td class="n">${pc(b0.win[i])}</td><td class="n"><strong>${pc(a.win[i])}</strong></td><td class="n">${pc(b0.top6[i])}</td><td class="n"><strong>${pc(a.top6[i])}</strong></td></tr>`).join("")}</tbody></table></div>`;
  }
  // Point-in-time backtest helper (used by backtest/replay-ov.cjs through ?debug): means and both covariances over h weeks.
  function ovBacktest(h, variants) {
    const b = simBase(false), left = b.left, first = gwNext <= 19;
    const nGw = (x) => Math.max(1, gwCur - (x.m.st || 1) + 1), avgOf = (x) => x.total / nGw(x), lgAvg = ovMean(b.ms.map(avgOf));
    const k5 = Math.min(5, left);
    const mu = b.ms.map((x, i) => { const form = lgAvg + 0.5 * (avgOf(x) - lgAvg), chips = first ? chipsLeft(x.m).filter((c) => !c.used).reduce((a, c) => a + (CHIP_PTS[c.name] || 0), 0) : 0;
      const near = (b.mu[i] - chips - form * (left - k5)) / k5; return near * Math.min(h, k5) + form * Math.max(0, h - k5); });
    const base = b.ms.map((x, i) => b.ms.map((_, k) => (i === k ? (b.sd * Math.sqrt(h)) ** 2 + (b.skill * h) ** 2 : 0)));
    const out = { entries: b.ms.map((x) => x.entry), totals: b.ms.map((x) => x.total), mu, base, sd: b.sd, skill: b.skill, left };
    for (const [name, P] of Object.entries(variants || {})) out[name] = P ? ovCov(b.ms, h, P) : null;
    return out;
  }
