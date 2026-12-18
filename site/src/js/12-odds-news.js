  // ---------- bookmaker odds ----------
  // The Worker returns bookmaker 1X2 and over/under 2.5 probabilities (margin removed, averaged across UK bookmakers).
  // Clean sheet and to-score chances come from a Poisson goals model fitted to those prices.
  const ODDS_ALIASES = { ARS: ["arsenal"], AVL: ["aston villa"], BOU: ["bournemouth"], BRE: ["brentford"], BHA: ["brighton"], BUR: ["burnley"],
    CHE: ["chelsea"], COV: ["coventry"], CRY: ["crystal palace"], EVE: ["everton"], FUL: ["fulham"], HUL: ["hull"], IPS: ["ipswich"], LEE: ["leeds"],
    LEI: ["leicester"], LIV: ["liverpool"], MCI: ["manchester city", "man city"], MUN: ["manchester united", "man utd", "man united"], NEW: ["newcastle"],
    NFO: ["nottingham", "nott'm forest"], SOU: ["southampton"], SUN: ["sunderland"], TOT: ["tottenham", "spurs"], WHU: ["west ham"], WOL: ["wolverhampton", "wolves"] };
  function oddsTeamId(name) {
    const n = norm(name);
    const t = D.teams.find((t) => (ODDS_ALIASES[t.short] || []).some((a) => n.startsWith(a)))
      || D.teams.find((t) => n.includes(norm(t.name)) || norm(t.name).includes(n));
    return t ? t.id : null;
  }
  const PMF = (() => { const m = new Map(); return (l) => { const k = l.toFixed(3); if (!m.has(k)) { const a = [Math.exp(-l)]; for (let i = 1; i <= 10; i++) a.push(a[i - 1] * l / i); m.set(k, a); } return m.get(k); }; })();
  function scoreProbs(lh, la) {
    const a = PMF(lh), b = PMF(la); let H = 0, Dr = 0, A = 0, O = 0;
    for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) { const p = a[i] * b[j]; if (i > j) H += p; else if (i < j) A += p; else Dr += p; if (i + j > 2) O += p; }
    return { H, D: Dr, A, O };
  }
  function fitGoals(pH, pD, pA, pO) {
    const err = (lh, la) => { const r = scoreProbs(lh, la); return (r.H - pH) ** 2 + (r.D - pD) ** 2 + (r.A - pA) ** 2 + (pO == null ? 0 : (r.O - pO) ** 2); };
    let best = [1.4, 1.1], be = Infinity;
    for (let lh = 0.1; lh <= 4; lh += 0.05) for (let la = 0.1; la <= 4; la += 0.05) { const e = err(lh, la); if (e < be) { be = e; best = [lh, la]; } }
    const [h0, a0] = best;
    for (let lh = Math.max(0.05, h0 - 0.05); lh <= h0 + 0.05; lh += 0.005) for (let la = Math.max(0.05, a0 - 0.05); la <= a0 + 0.05; la += 0.005) { const e = err(lh, la); if (e < be) { be = e; best = [lh, la]; } }
    return best;
  }

  let oddsCache = null;
  // ---------- News tab: this gameweek's club news, press conferences and FPL availability flags ----------
  // Articles come from /api/teamnews (BBC club feeds plus the general BBC and Guardian feeds), fetched fresh on
  // every visit. Anything published before the start of the current gameweek (the last deadline that has passed)
  // is dropped. Availability comes from FPL's own player flags, which change as press conferences happen.
  const NW = { scope: "all", pressOnly: false, open: {} };
  // Press conference and team news: injuries, fitness, availability, selection and manager updates (not match reports)
  const PRESS_RE = /press conference|presser|team news|injur|fitness|fit for|fit to|ruled out|out for|doubt|knock|scan|setback|return(s|ing)? (to|from)|available|unavailable|to miss|will miss|misses|suspen|\bban\b|confirms|update on|blow|sidelined|surgery|operation|hamstring|groin|ankle|knee|calf|thigh|shoulder|concussion|illness|rested|rotate|rotation|line-?up|starting xi|selection|boss|manager|head coach/i;
  const REPORT_RE = /as it happened|\b\d+-\d+\b|player ratings|match report|highlights|team of the week|fan /i;
  // Possibly dropped or rotated: regular starters (3+ starts in their club's previous 5 games) who, in the club's
  // latest finished match, didn't play, came off the bench or were taken off before 45 minutes.
  function newsDropped() {
    const done = {}; D.fixtures.forEach((f) => { if (f[7]) [f[2], f[3]].forEach((t) => { if (!done[t] || f[1] > done[t]) done[t] = f[1]; }); });
    const mine = new Set(baseSquad().map((p) => p[0])), out = [];
    Object.values(E).forEach((e) => {
      if (!(mine.has(e.id) || +e.selected_by_percent >= 3 || (own[e.id] || 0) >= 0.1)) return;
      const last = done[e.team]; if (!last || !OS.gw[last]) return;
      const prev = []; for (let g = last - 1; g >= 1 && prev.length < 5; g--) if (OS.gw[g] && D.fixtures.some((f) => f[1] === g && f[7] && (f[2] === e.team || f[3] === e.team))) prev.push(OS.gw[g].els[e.id] || null);
      const starts = prev.filter((r) => r && r[OI.ST]).length; if (prev.length < 3 || starts < 3) return;
      const r = OS.gw[last].els[e.id], mins = r ? r[OI.M] : 0, started = r ? r[OI.ST] : 0;
      const kind = !r ? "out" : r[OI.RC] ? "red" : !started ? "bench" : mins < 45 ? "hooked" : null; if (!kind) return;
      out.push({ e, last, mins, kind, starts, n: prev.length, mine: mine.has(e.id) });
    });
    return out.sort((a, b) => (b.mine - a.mine) || (+b.e.selected_by_percent - +a.e.selected_by_percent));
  }
  // ---- Captain choice: a learning loop for the haul-chance weight ----
  // Each gameweek's advice record keeps the close captain options (xP, haul chance, league EO). After the gameweek,
  // capLearn() replays the choice with haul weights 0–6 and keeps the weight whose picks scored the most
  // (doubled), shrunk towards the default 3 until there are 4+ gameweeks. capHaulW() is used by gwAdvice.
  let CAPL = null, MWL = {};
  const capHaulW = () => (CAPL && CAPL.n >= 4 ? CAPL.w : 3);
  async function capLearn() {
    if (D.source !== "live") return;
    const recs = await fetch("api/recs", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null); if (!recs) return;
    const gws = Object.keys(recs).map(Number).filter((g) => recs[g] && recs[g].capC && recs[g].capC.length > 1 && g <= gwCur);
    const need = Object.keys(recs).map(Number).filter((g) => recs[g] && g <= gwCur);
    await Promise.all(need.filter((g) => !OS.gw[g] || !OS.gw[g].final).map((g) => fetch(`api/gwstats/${g}`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && j.els) OS.gw[g] = j; }).catch(() => null)));
    const done = gws.filter((g) => OS.gw[g] && OS.gw[g].final), W = [0, 1.5, 3, 4.5, 6], tot = W.map(() => 0), log = [];
    done.forEach((g) => {
      const R = recs[g], pts = (id) => (OS.gw[g].els[id] ? OS.gw[g].els[id][OI.PTS] : 0), best = Math.max(...R.capC.map((c) => pts(c.id)));
      const lg = (c) => (R.capStance === "chase" ? 0.8 * (1 - c.eo) : R.capStance === "protect" ? 0.8 * c.eo : 0);
      const pick = (w) => { const band = Math.max(...R.capC.map((c) => c.p * c.cb)) - 0.6; return R.capC.filter((c) => c.p * c.cb >= band).sort((a, b) => (b.p * b.cb + w * b.h + lg(b)) - (a.p * a.cb + w * a.h + lg(a)))[0]; };
      W.forEach((w, i) => (tot[i] += 2 * pts(pick(w).id)));
      const topX = [...R.capC].sort((a, b) => b.p * b.cb - a.p * a.cb)[0]; // expected points alone
      log.push({ g, chose: R.cap, chosePts: pts(R.cap), top: topX.id, topPts: pts(topX.id), best });
    });
    // midweek effect: how often players with each kind of midweek actually started, against the predicted start chance
    const mwl = {};
    Object.keys(recs).map(Number).filter((g) => recs[g] && recs[g].preds && OS.gw[g] && OS.gw[g].final).forEach((g) => Object.entries(recs[g].preds).forEach(([id, pr]) => {
      if (!pr.mw) return; const r = OS.gw[g].els[id], b = (mwl[pr.mw] ||= { n: 0, pred: 0, started: 0 }); b.n++; b.pred += pr.ps || 0; b.started += r && r[OI.ST] > 0 ? 1 : 0; }));
    MWL = mwl;
    if (!done.length) { CAPL = { n: 0, w: 3, log }; return; }
    const mx = Math.max(...tot), raw = W.filter((w, i) => tot[i] === mx).sort((a, b) => Math.abs(a - 3) - Math.abs(b - 3))[0]; // ties stay nearest the default
    CAPL = { n: done.length, w: +(3 + (raw - 3) * Math.min(1, done.length / 8)).toFixed(2), raw, tot, W, log };
  }
  // ---- Transfer advice: was it right, and what to learn (owner, GW15) ----
  // Each advice record keeps the Model's pick moves (buys) and, from GW15, all four "Transfers to make" plans (xsp).
  // xferLearn() scores every plan over the gameweeks since (up to 5, finished only): points of the players bought minus
  // the players sold, less hits, against rolling (0), your own moves and the projection. Model moves that come in short
  // of their projection make rolling worth more: xferRollF() scales the roll value in gwBuys (from 4 judged moves).
  let XFL = null;
  const xferRollF = () => (XFL && XFL.k >= 4 ? XFL.rollF : 1);
  function mergeMoves(list) { // A→B then B→C in one gameweek is A→C; sold and bought back drops out
    let L = list.map((t) => ({ ...t })), m = true;
    while (m) { m = false; for (const p of L) { const q = L.find((x) => x !== p && x.o === p.i); if (q) { L = L.filter((x) => x !== p && x !== q); L.push({ o: p.o, i: q.i }); m = true; break; } } }
    return L.filter((t) => t.o !== t.i);
  }
  async function xferLearn() {
    if (D.source !== "live") return;
    const recs = await fetch("api/recs", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null); if (!recs) return;
    const gws = Object.keys(recs).map(Number).filter((g) => recs[g] && g <= gwCur).sort((a, b) => a - b);
    const need = new Set(); gws.forEach((g) => { for (let w = g; w <= Math.min(g + 4, gwCur); w++) need.add(w); });
    await Promise.all([...need].filter((g) => !OS.gw[g] || !OS.gw[g].final).map((g) => fetch(`api/gwstats/${g}`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && j.els) OS.gw[g] = j; }).catch(() => null)));
    const fin = (g) => !!(OS.gw[g] && OS.gw[g].final), row = (id, g) => (OS.gw[g] && OS.gw[g].els[id]) || null;
    const pts = (id, g) => (row(id, g) ? row(id, g)[OI.PTS] : 0), st = (id, g) => (row(id, g) ? row(id, g)[OI.ST] : 0);
    const chipAt = {}; (myM.chips || []).forEach(([n, ev]) => (chipAt[ev] = n));
    const hitAt = {}; (myM.history || []).forEach((h) => (hitAt[h[0]] = h[4] || 0));
    const score = (moves, win) => { const hits = moves.filter((m) => m.f === 0).length;
      const per = moves.map((m) => { const d = win.reduce((a, w) => a + pts(m.i, w) - pts(m.o, w), 0), r1 = win.length ? pts(m.i, win[0]) - pts(m.o, win[0]) : 0;
        const why = !win.length ? "" : d > 0 ? "worked" : win.filter((w) => st(m.i, w) > 0).length < win.length / 2 ? "bench" : win.some((w) => pts(m.o, w) >= 10) ? "haul" : "blank";
        return { ...m, d, r1, why, pred: (m.m5 || 0) * win.length / 5 }; });
      return { per, hits, real: per.reduce((a, m) => a + m.d, 0) - 4 * hits, r1: per.reduce((a, m) => a + m.r1, 0) - 4 * hits, pred: per.reduce((a, m) => a + m.pred, 0) - 4 * hits }; };
    const log = [], judged = [], tot = {}, totN = {};
    gws.forEach((g) => {
      const R = recs[g], win = []; for (let w = g; w <= Math.min(g + 4, gwCur) && fin(w); w++) win.push(w);
      const plans = { model: (R.xsp && R.xsp.model) || (R.buys || []).map((b) => ({ o: b.out, i: b.inn, f: b.hit ? 0 : 1, m5: b.gain })) };
      if (R.xsp) ["low", "high", "opt"].forEach((k) => { if (R.xsp[k]) plans[k] = R.xsp[k]; });
      const sc = {}; Object.entries(plans).forEach(([k, mv]) => (sc[k] = score(mv, win)));
      const mine = mergeMoves((D.transfers || []).filter((t) => t[0] === g).map((t) => ({ o: t[3], i: t[1], f: 1 })));
      const chip = chipAt[g] === "wildcard" || chipAt[g] === "freehit" ? chipAt[g] : "";
      const you = score(mine, win); you.real += you.hits * 4 - (hitAt[g] || 0); you.r1 += you.hits * 4 - (hitAt[g] || 0); you.hitPts = hitAt[g] || 0; you.chip = chip;
      log.push({ g, n: win.length, sc, you, mine });
      if (win.length) {
        sc.model.per.forEach((m) => judged.push({ g, ...m, n: win.length }));
        if (R.xsp) Object.entries(sc).forEach(([k, v]) => { tot[k] = (tot[k] || 0) + v.real; totN[k] = (totN[k] || 0) + 1; });
        if (!chip) { tot.you = (tot.you || 0) + you.real; tot.model0 = (tot.model0 || 0) + sc.model.real; totN.you = (totN.you || 0) + 1; }
      }
    });
    const full = judged.filter((m) => m.n >= 3), use = full.length >= 4 ? full : judged;
    const P = use.reduce((a, m) => a + m.pred, 0), A = use.reduce((a, m) => a + m.d, 0), k = full.length;
    const ratio = P > 0.5 ? A / P : null;
    const rollF = ratio == null ? 1 : Math.max(0.7, Math.min(1.6, 1 + (1 - ratio) * (k / (k + 8))));
    const why = {}; judged.forEach((m) => (why[m.why] = (why[m.why] || 0) + 1));
    XFL = { log, judged, k, P, A, ratio, rollF: +rollF.toFixed(2), why, tot, totN, won: judged.filter((m) => m.d > 0).length };
  }
  // Section for "How the advice did": each gameweek's transfer advice judged, and what the model learns from it.
  function xferReviewHTML() {
    const X = XFL; if (!X || !X.log.length) return "";
    const nm = (id) => `<span data-pid="${id}">${esc(E[id]?.web_name || "?")}</span>`, sg = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(Math.round(v * 10) / 10);
    const cls = (v) => (v > 0 ? "up" : v < 0 ? "down" : "note"), mv = (ms) => ms.map((m) => `${m.f === 0 ? "−4: " : ""}${nm(m.o)} → ${nm(m.i)}`).join(", ");
    const SN = { model: "Model's pick", low: "Low risk", high: "High risk", opt: "Optimistic" };
    const WHY = { worked: "worked", bench: "the player bought didn't start", haul: "the player sold hauled", blank: "the player bought blanked" };
    const rows = [...X.log].reverse().map((L) => {
      const M = L.sc.model, hasM = M.per.length;
      const alt = Object.entries(L.sc).filter(([k]) => k !== "model");
      const best = alt.length ? alt.sort((a, b) => b[1].real - a[1].real)[0] : null;
      let verdict;
      if (!L.n) verdict = `<span class="note">Judged once GW${L.g} finishes</span>`;
      else if (hasM) verdict = M.real > 0 ? `<span class="up">Right call</span>` : M.real === 0 ? `<span class="note">No difference</span>` : `<span class="down">Wrong call</span>: rolling was ${Math.abs(M.real)} better (${[...new Set(M.per.filter((m) => m.d <= 0).map((m) => WHY[m.why]))].join("; ")})`;
      else verdict = L.you.chip ? `<span class="note">Rolled; you played your ${L.you.chip === "freehit" ? "Free Hit" : "Wildcard"}</span>` : L.mine.length && L.you.real > 2 ? `<span class="down">Too cautious</span>: your moves gained ${sg(L.you.real)}` : `<span class="up">Rolling was right</span>`;
      const yours = L.you.chip ? (L.you.chip === "freehit" ? "Free Hit" : "Wildcard") : L.mine.length ? `${mv(L.mine)}${L.you.hitPts ? ` (−${L.you.hitPts})` : ""}${L.n ? ` <strong class="${cls(L.you.real)}">${sg(L.you.real)}</strong>` : ""}` : "Rolled";
      return `<tr><td>GW${L.g}${L.n ? ` <small class="note">${L.n} GW${L.n > 1 ? "s" : ""}</small>` : ""}</td>
        <td>${hasM ? `${mv(M.per)}${L.n ? ` <strong class="${cls(M.real)}">${sg(M.real)}</strong> <small class="note">(projected ${sg(M.pred)})</small>` : ""}` : "Roll"}</td>
        <td>${best ? `${SN[best[0]]}${best[1].per.length ? `: ${mv(best[1].per)}` : ": roll"}${L.n ? ` <strong class="${cls(best[1].real)}">${sg(best[1].real)}</strong>` : ""}` : `<small class="note">Not recorded before GW15</small>`}</td>
        <td>${yours}</td><td>${verdict}</td></tr>`;
    }).join("");
    const items = [], card = (k, t, d, u) => `<li class="${k}"><div><div class="t"><strong>${t}</strong> <span class="lab lab-fact">Fact</span></div><div class="d">${d}</div>${u ? `<div class="unc"><strong>Main uncertainty:</strong> ${u}</div>` : ""}</div></li>`;
    if (X.judged.length) {
      const top = Object.entries(X.why).filter(([w]) => w !== "worked").sort((a, b) => b[1] - a[1])[0];
      items.push(card(X.ratio != null && X.ratio < 0.7 ? "warn" : "good", `${X.won} of ${X.judged.length} suggested transfers have gained points: ${sg(X.A)} against ${sg(X.P)} projected${X.ratio != null ? ` (${Math.round(X.ratio * 100)}%)` : ""}`,
        `${X.k >= 4 ? `Rolling a transfer is now valued ×${X.rollF} in the Model's pick (${X.rollF > 1 ? "transfers have under-delivered, so a move needs a bigger projected gain" : X.rollF < 1 ? "transfers have beaten their projection, so the bar is lower" : "on target"}).` : `With ${X.k} move${X.k === 1 ? "" : "s"} judged over 3+ gameweeks the model doesn't change yet; from 4 it adjusts how much rolling is worth.`}${top ? ` Most common miss: ${WHY[top[0]]} (${top[1]}).` : ""}`,
        "a handful of moves is a small sample, and points of the player bought minus the player sold ignore bench and captaincy."));
    }
    if (X.totN.you) items.push(card("info", `Your own transfers: ${sg(X.tot.you)} against the Model's pick ${sg(X.tot.model0)} over the same ${X.totN.you} gameweek${X.totN.you > 1 ? "s" : ""}`,
      `Hits included; Wildcard and Free Hit weeks left out. ${X.tot.you > X.tot.model0 + 2 ? "Your judgement has beaten the model: when you see something it doesn't, add a note so it learns." : X.tot.model0 > X.tot.you + 2 ? "The model has done better than your moves: when you disagree with it, write a note saying why." : "About level."}`, ""));
    const sN = Object.keys(X.totN).filter((k) => SN[k]);
    if (sN.length > 1) { const b = sN.sort((a, c) => X.tot[c] - X.tot[a])[0];
      items.push(card("info", `Best strategy so far: ${SN[b]} ${sg(X.tot[b])}`, `${sN.map((k) => `${SN[k]} ${sg(X.tot[k])}`).join(" · ")}, over ${X.totN[b]} gameweek${X.totN[b] > 1 ? "s" : ""}.`, "it needs several gameweeks before it means much; the four strategies are only compared from GW15.")); }
    return `<h4 class="xr-h">Transfer suggestions: were they right?</h4>
      <p class="note">Each gameweek's suggestions from Gameweek → Transfers, judged over the gameweeks since (up to 5): points of the players bought minus the players sold, less hits, against rolling (0). Projected is the 5-gameweek gain scaled to the gameweeks played.</p>
      <div class="tbl-wrap"><table class="cards-sm xr-tbl"><thead><tr><th>GW</th><th>Model's pick</th><th>Best other strategy</th><th>What you did</th><th>Verdict</th></tr></thead><tbody>${rows}</tbody></table></div>
      ${items.length ? `<ul class="insights">${items.join("")}</ul>` : ""}`;
  }
  // ---- Warnings and line-up calls: were they right? (owner, GW15) ----
  // recordAdvice() saves each GW engine warning with what's needed to check it (`wn`: y = xi, risk, cover, bench, upb,
  // chip). warnLearn() checks them once the gameweek is final. Rules (Assumptions where marked):
  //   xi: points of the players to start minus those to bench; risk: right if he didn't start or played under 60
  //   (with a swap, the swap's points); cover and bench order: only judged if a starter missed out; upside bench: points
  //   of the upside sub minus the model's first sub; chips: Bench Boost or Triple Captain worth it at 12+ points added.
  // A warning type that's been wrong more often than right (5+ checks, under 40%) drops down Home's priorities.
  let WNL = null;
  const warnRate = (y) => (WNL && WNL.by[y] && WNL.by[y].r + WNL.by[y].w >= 5 ? WNL.by[y].r / (WNL.by[y].r + WNL.by[y].w) : null);
  async function warnLearn() {
    if (D.source !== "live") return;
    const recs = await fetch("api/recs", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null); if (!recs) return;
    const gws = Object.keys(recs).map(Number).filter((g) => recs[g] && recs[g].wn && g <= gwCur).sort((a, b) => a - b);
    await Promise.all(gws.filter((g) => !OS.gw[g] || !OS.gw[g].final).map((g) => fetch(`api/gwstats/${g}`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && j.els) OS.gw[g] = j; }).catch(() => null)));
    const log = [], by = {};
    gws.forEach((g) => {
      const R = recs[g], G = OS.gw[g], fin = !!(G && G.final);
      const row = (id) => (G && G.els[id]) || null, pts = (id) => (row(id) ? row(id)[OI.PTS] : 0), mins = (id) => (row(id) ? row(id)[OI.M] : 0), st = (id) => (row(id) ? row(id)[OI.ST] : 0);
      const nm = (id) => esc(E[id]?.web_name || "?"), sg = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v);
      const missed = (R.xi || []).filter((id) => mins(id) === 0);
      R.wn.forEach((w) => {
        let v = "", what = "", d = null;
        if (!fin) { log.push({ g, w, v: "wait", what: `Checked once GW${g} finishes` }); return; }
        if (w.y === "xi") { d = w.pairs.reduce((a, [o, i]) => a + pts(i) - pts(o), 0); what = w.pairs.map(([o, i]) => `${nm(i)} ${pts(i)} vs ${nm(o)} ${pts(o)}`).join(", "); v = d > 0 ? "right" : d < 0 ? "wrong" : "same"; }
        else if (w.y === "risk") {
          if (w.sw) { d = pts(w.sw) - pts(w.id); what = `${nm(w.sw)} ${pts(w.sw)} vs ${nm(w.id)} ${pts(w.id)} (${mins(w.id)}′)`; v = d > 0 ? "right" : d < 0 ? "wrong" : "same"; }
          else { const m = mins(w.id); what = `${nm(w.id)} ${st(w.id) ? `started, ${m}′` : m ? `came on, ${m}′` : "didn't play"}, ${pts(w.id)} pts`; v = !st(w.id) || m < 60 ? "right" : "wrong"; }
        } else if (w.y === "cover") {
          if (mins(w.id) > 0) { v = "moot"; what = `${nm(w.id)} played, so ${nm(w.cv)} wasn't needed`; }
          else { what = `${nm(w.id)} missed out; ${nm(w.cv)} scored ${pts(w.cv)}`; v = pts(w.cv) <= 2 ? "right" : "wrong"; }
        } else if (w.y === "bench") {
          if (!missed.length) { v = "moot"; what = "Every starter played, so bench order didn't count"; }
          else { d = pts(w.ideal[0]) - pts(w.cur[0]); what = `${missed.map(nm).join(", ")} missed out; ${nm(w.ideal[0])} ${pts(w.ideal[0])} vs ${nm(w.cur[0])} ${pts(w.cur[0])}`; v = d > 0 ? "right" : d < 0 ? "wrong" : "same"; }
        } else if (w.y === "upb") { d = pts(w.id) - pts(w.first); what = `${nm(w.id)} ${pts(w.id)} vs ${nm(w.first)} ${pts(w.first)}${missed.length ? "" : " (no sub was needed)"}`; v = !missed.length ? "moot" : d > 0 ? "right" : d < 0 ? "wrong" : "same"; }
        else if (w.y === "chip") {
          if (w.c === "bboost") { const b = (R.squad || []).slice(11).reduce((a, id) => a + pts(id), 0); what = `Bench scored ${b}`; v = (b >= 12) === !!w.use ? "right" : "wrong"; }
          else if (w.c === "3xc") { const c = pts(R.cap); what = `Captain ${nm(R.cap)} scored ${c}, so the chip would add ${c}`; v = (c >= 12) === !!w.use ? "right" : "wrong"; }
          else { v = "moot"; what = "Free Hit and Wildcard calls aren't checked on one gameweek"; }
        }
        const b = (by[w.y] ||= { r: 0, w: 0, s: 0, m: 0 }); if (v === "right") b.r++; else if (v === "wrong") b.w++; else if (v === "same") b.s++; else b.m++;
        log.push({ g, w, v, what, d });
      });
    });
    WNL = { log, by };
  }
  function warnReviewHTML() {
    const X = WNL;
    const head = `<h4 class="xr-h">Warnings and line-up calls: were they right?</h4>`;
    if (!X || !X.log.length) return head + `<p class="note">From GW15 the site saves every warning and line-up call before the deadline (minutes risks, start X over Y, bench order and cover, chip calls) and checks each one here once the gameweek is final. Home's third priority is the most urgent of these.</p>`;
    const YN = { xi: "Line-up", risk: "Minutes risk", cover: "Bench cover", bench: "Bench order", upb: "Upside bench", chip: "Chip" };
    const VV = { right: `<span class="up">Right</span>`, wrong: `<span class="down">Wrong</span>`, same: `<span class="note">No difference</span>`, moot: `<span class="note">Didn't matter</span>`, wait: `<span class="note">Pending</span>` };
    const rows = [...X.log].reverse().slice(0, 40).map((L) => `<tr><td>GW${L.g}</td><td>${YN[L.w.y] || L.w.y}</td><td>${esc(L.w.t)}</td><td>${L.what}</td><td>${VV[L.v]}</td></tr>`).join("");
    const types = Object.entries(X.by).filter(([, b]) => b.r + b.w > 0);
    const card = types.length ? `<ul class="insights"><li class="info"><div><div class="t"><strong>Hit rate by type: ${types.map(([y, b]) => `${YN[y]} ${b.r} of ${b.r + b.w}`).join(" · ")}</strong> <span class="lab lab-fact">Fact</span></div>
      <div class="d">Calls that made no difference or didn't come into play are left out. ${types.filter(([y]) => warnRate(y) != null && warnRate(y) < 0.4).map(([y]) => `${YN[y]} warnings have been wrong more often than right, so they now drop down Home's priorities.`).join(" ") || "A type that's right under 40% of the time over 5+ checks will drop down Home's priorities."}</div>
      <div class="unc"><strong>Main uncertainty:</strong> one gameweek decides each call, so luck plays a big part; the chip thresholds (12+ points added) are an Assumption.</div></div></li></ul>` : "";
    return head + `<p class="note">Each warning and line-up call from the gameweek engine (Home's priorities and Gameweek → Decision), checked against what happened.</p>
      <div class="tbl-wrap"><table class="cards-sm xr-tbl"><thead><tr><th>GW</th><th>Type</th><th>Call</th><th>What happened</th><th>Verdict</th></tr></thead><tbody>${rows}</tbody></table></div>${card}`;
  }
  // ---- News start calls: a learning loop ----
  // Before each deadline the News tab's calls (start chance, source, FPL flag) are saved to /api/newsrec/{gw}.
  // Once that gameweek is finished, loadNewsCal() checks each call against who actually started (/api/gwstats)
  // and learns: (1) per source and probability band, how far the calls were off, used to recalibrate new calls
  // in outlook(); (2) what FPL's 25/50/75% flags really meant for playing, used by availability() in the xP model.
  let NCAL = null;
  const NB = (p) => (p < 0.25 ? 0 : p < 0.5 ? 1 : p < 0.75 ? 2 : 3);
  async function loadNewsCal() {
    if (D.source !== "live") return;
    const recs = await fetch("api/newsrecs", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (!recs) return;
    const cand = Object.keys(recs).map(Number).filter((g) => recs[g] && recs[g].items && g <= gwCur);
    await Promise.all(cand.filter((g) => !OS.gw[g] || !OS.gw[g].final).map((g) => fetch(`api/gwstats/${g}`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && j.els) OS.gw[g] = j; }).catch(() => null)));
    const done = cand.filter((g) => OS.gw[g] && OS.gw[g].final); // every fixture of the gameweek finished
    const cal = { bins: {}, flagPlay: {}, flagStart: {}, gws: [], items: {}, saved: recs, n: 0, brier: 0, hits: 0 };
    done.filter((g) => OS.gw[g]).forEach((g) => {
      const res = [];
      recs[g].items.forEach((it) => {
        const e = E[it.id]; if (!e) return;
        if (!D.fixtures.some((f) => f[1] === g && (f[2] === e.team || f[3] === e.team))) return; // blank gameweek
        const r = OS.gw[g].els[it.id], started = r && r[OI.ST] > 0 ? 1 : 0, played = r && r[OI.M] > 0 ? 1 : 0;
        const b = ((cal.bins[it.src] ||= [0, 1, 2, 3].map(() => ({ n: 0, pred: 0, started: 0 }))))[NB(it.pr)];
        b.n++; b.pred += it.pr; b.started += started;
        if (it.c > 0 && it.c < 100) { const fp = (cal.flagPlay[it.c] ||= { n: 0, played: 0, started: 0 }); fp.n++; fp.played += played; fp.started += started; }
        if (it.mw) { const mb = ((cal.mw ||= {})[it.mw] ||= { n: 0, pred: 0, started: 0 }); mb.n++; mb.pred += it.p; mb.started += started; }
        cal.n++; cal.brier += (it.p - started) ** 2; cal.hits += (it.p >= 0.5) === !!started ? 1 : 0;
        res.push({ ...it, started, played, mins: r ? r[OI.M] : 0 });
      });
      if (res.length) { cal.gws.push(g); cal.items[g] = res; }
    });
    NCAL = cal;
  }
  // Recalibrate a raw call by what past calls from the same source and band turned out to be.
  function newsCalibrate(p, src) {
    const b = NCAL && NCAL.bins[src] && NCAL.bins[src][NB(p)];
    if (!b || b.n < 8 || p <= 0 || p >= 1) return p;
    const shift = (b.n / (b.n + 15)) * (b.started / b.n - b.pred / b.n); // shrunk on small samples
    return Math.max(0.01, Math.min(0.99, p + Math.max(-0.2, Math.min(0.2, shift))));
  }
  async function recordNewsCalls() {
    if (!ownerKey() || D.source !== "live" || !NW.outlooks || NW.saved === gwNext) return;
    const ev = D.events.find((x) => x.id === gwNext); if (!ev || Date.now() > Date.parse(ev.deadline)) return;
    const items = NW.outlooks.map((o) => ({ id: o.e.id, p: +o.p.toFixed(3), pr: +o.praw.toFixed(3), src: o.src, c: o.e.chance_of_playing_next_round ?? (o.e.status === "d" ? 75 : null), st: o.e.status, k: o.d ? o.d.kind : null, v: o.v[1], mw: o.mw }));
    try { await ownerPost(`newsrec/${gwNext}`, { gw: gwNext, at: Date.now(), items }); NW.saved = gwNext; NW.savedAt = Date.now(); } catch (e) { /* try again next visit */ }
  }
  // From other tabs: work out this gameweek's calls in the background so they're saved even if the News tab isn't opened.
  async function newsCallsInBackground() {
    if (NW.saved === gwNext || !ownerKey() || D.source !== "live") return;
    const j = NW.j || await fetch("api/teamnews", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null); if (!j) return;
    NW.j = j; await loadOptaGws();
    const ids = newsDropped().map((d) => d.e.id).filter((id) => !(id in FA.summ)); if (ids.length) await fetchSumm(ids);
    drawNews(true); await recordNewsCalls();
  }
  // Scorecard for the News start calls: how last gameweeks' calls did and what the model learned from them.
  function newsLearnHTML() {
    const C = NCAL, saved = C && C.saved && C.saved[gwNext];
    const savedTxt = `<p class="note nw-saved">${saved ? `GW${gwNext}'s ${saved.items.length} calls are saved (latest ${new Date(saved.at).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", hour: "2-digit", minute: "2-digit" })}); the last save before the deadline is the one that's checked.` : ownerKey() ? `GW${gwNext}'s calls will be saved when this page finishes loading, and again on each visit until the deadline.` : `Calls are saved from your own devices (with your owner password), so open this tab on one of them before the deadline.`}</p>`;
    if (!C || !C.gws.length) return `<div class="panel-head"><h3>How the start calls did</h3><span class="note">The learning loop</span></div>
      <p class="note">Every "Likely to start" or "Doubt" call above is saved before the deadline. After GW${gwNext} it's checked against who actually started, and the results recalibrate future calls (by source: news, FPL flag or model) and teach the xP model what FPL's 25/50/75% flags really mean. The first results appear here once GW${gwNext} is finished.</p>${savedTxt}`;
    const g = C.gws[C.gws.length - 1], L = C.items[g], acc = C.hits / C.n, brier = C.brier / C.n;
    const SRC = { news: "News-based (Assumption)", flag: "FPL flag (Fact)", model: "Model (Projection)" }, BAND = ["0–25%", "25–50%", "50–75%", "75–100%"];
    const rows = Object.entries(C.bins).flatMap(([src, bins]) => bins.map((b, i) => [src, i, b]).filter(([, , b]) => b.n)).map(([src, i, b]) => `<tr><td>${SRC[src] || src}</td><td>${BAND[i]}</td><td class="n">${b.n}</td><td class="n">${pct(b.pred / b.n)}</td><td class="n"><strong>${pct(b.started / b.n)}</strong></td><td class="n ${Math.abs(b.started / b.n - b.pred / b.n) >= 0.1 ? "down" : ""}">${b.started / b.n - b.pred / b.n >= 0 ? "+" : "−"}${Math.round(Math.abs(b.started / b.n - b.pred / b.n) * 100)} pts</td></tr>`).join("");
    const flags = Object.entries(C.flagPlay).sort((a, b) => +a[0] - +b[0]).map(([c, f]) => `FPL ${c}% flags: ${f.played} of ${f.n} played (${pct(f.played / f.n)}), ${f.started} started${f.n >= 8 ? " (now used in the xP model)" : ` (used once there are 8+)`}`).join(". ");
    const miss = L.filter((x) => (x.p >= 0.5) !== !!x.started).sort((a, b) => Math.abs(b.p - b.started) - Math.abs(a.p - a.started)).slice(0, 6);
    return `<div class="panel-head"><h3>How the start calls did</h3><span class="note">${C.gws.length} gameweek${C.gws.length > 1 ? "s" : ""} checked: GW${C.gws.join(", GW")}</span></div>
      <div class="kpis"><div class="kpi"><span class="k">Calls checked</span><span class="v">${C.n}</span><span class="s">${L.length} in GW${g}</span></div>
        <div class="kpi"><span class="k">Right call</span><span class="v">${pct(acc)}</span><span class="s">50%+ called as a start</span></div>
        <div class="kpi"><span class="k">Brier score</span><span class="v">${brier.toFixed(3)}</span><span class="s">lower is better; 0.25 is a coin flip</span></div></div>
      <div class="tbl-wrap"><table class="nw-cal"><thead><tr><th>Source</th><th>Called</th><th class="n">Calls</th><th class="n">Average call</th><th class="n">Actually started</th><th class="n">Off by</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="note">Bands with 8+ calls now shift new calls of the same source towards what actually happened: the more calls, the bigger the shift, capped at 20 points. ${flags ? flags + "." : ""}</p>
      ${miss.length ? `<p class="note"><strong>Biggest misses in GW${g}:</strong> ${miss.map((x) => `${esc(E[x.id]?.web_name || "?")} called ${pct(x.p)}, ${x.started ? `started (${x.mins}')` : x.played ? `came on (${x.mins}')` : "didn't play"}`).join("; ")}.</p>` : `<p class="note">Every call in GW${g} was right.</p>`}
      ${savedTxt}`;
  }
  async function renderNews() {
    const app = $("#app");
    app.innerHTML = `<section class="view"><div class="panel-head"><h2>News for GW${gwNext}</h2></div><p class="empty">Loading the latest club news and press conference updates…</p></section>`;
    if (OFF === undefined) await loadOfficial().catch(() => null);
    await loadNotes().catch(() => null); // your notes, calibration and the start-call learning
    const j = await fetch("api/teamnews", { cache: "no-store" }).then((r) => (r.ok && (r.headers.get("content-type") || "").includes("json") ? r.json() : null)).catch(() => null);
    try { await loadOptaGws(); } catch (e) { /* the dropped check needs the gameweek stats */ }
    if (j) { try { const ids = newsDropped().map((d) => d.e.id).filter((id) => !(id in FA.summ)); if (ids.length) await fetchSumm(ids); } catch (e) { /* season rates used */ } }
    if (view !== "news") return;
    if (!j) { app.innerHTML = `<section class="view"><div class="panel-head"><h2>News for GW${gwNext}</h2></div><div class="err">News loads on the live site. Try again in a minute.</div></section>`; return; }
    NW.j = j; drawNews(); recordNewsCalls().then(() => { if (view === "news" && NW.savedAt) { const b = $("#nwLearn .nw-saved"); if (b) b.textContent = `GW${gwNext}'s ${NW.outlooks.length} calls are saved (latest ${new Date(NW.savedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}); the last save before the deadline is the one that's checked.`; } });
  }
  function drawNews(computeOnly = false) {
    const app = $("#app"), j = NW.j, now = Date.now();
    const started = D.events.filter((e) => e.deadline && Date.parse(e.deadline) <= now).sort((a, b) => Date.parse(b.deadline) - Date.parse(a.deadline))[0];
    const cutoff = started ? Date.parse(started.deadline) : now - 7 * 864e5;
    const nq = (x) => String(x || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    const mine = new Set(baseSquad().map((p) => p[0])), slots = baseSquad().map((p) => p[0]);
    // key players: your squad, anyone 10%+ owned overall or 20%+ in your league, and each club's top 3 scorers
    const key = new Set(mine);
    D.teams.forEach((t) => Object.values(E).filter((e) => e.team === t.id).sort((a, b) => b.total_points - a.total_points).slice(0, 3).forEach((e) => key.add(e.id)));
    Object.values(E).forEach((e) => { if (+e.selected_by_percent >= 10 || (own[e.id] || 0) >= 0.2) key.add(e.id); });
    const names = Object.values(E).filter((e) => key.has(e.id) && e.web_name.length >= 4).map((e) => ({ e, re: new RegExp(`\\b${nq(e.web_name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`) }));
    const teamRe = D.teams.map((t) => ({ id: t.id, re: new RegExp(`\\b(${[nq(t.name), ...(ODDS_ALIASES[t.short] || [])].map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`) }));
    const seen = new Set(), byTeam = {}; D.teams.forEach((t) => (byTeam[t.id] = []));
    const add = (tid, it) => { const k = tid + "|" + nq(it.title); if (seen.has(k)) return; seen.add(k); byTeam[tid].push(it); };
    // match players by FPL name; when two share a name (e.g. Palmer), only keep the one whose club the article is about
    const dupName = {}; names.forEach((n) => (dupName[nq(n.e.web_name)] = (dupName[nq(n.e.web_name)] || 0) + 1));
    const enrich = (x, tids) => { const desc = String(x.desc || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), txt = nq(x.title + " " + desc);
      const pl = names.filter((n) => n.re.test(txt) && (dupName[nq(n.e.web_name)] === 1 || tids.has(n.e.team))).map((n) => n.e);
      return { ...x, desc, pl, press: PRESS_RE.test(x.title + " " + desc) && !REPORT_RE.test(x.title), mineP: pl.filter((e) => mine.has(e.id)) }; };
    const fresh = (x) => x.date && x.date >= cutoff;
    Object.entries(j.clubs || {}).forEach(([short, items]) => { const t = D.teams.find((x) => x.short === short); if (t) items.filter(fresh).forEach((x) => add(t.id, enrich(x, new Set([t.id])))); });
    (j.general || []).filter(fresh).forEach((x) => { const txt = nq(x.title + " " + x.desc), named = new Set(teamRe.filter((t) => t.re.test(txt)).map((t) => t.id)), it = enrich(x, named);
      const tids = new Set([...named, ...it.pl.map((e) => e.team)]); tids.forEach((tid) => add(tid, it)); });
    Object.values(byTeam).forEach((l) => l.sort((a, b) => (b.mineP.length - a.mineP.length) || ((b.pl.length > 0) - (a.pl.length > 0)) || (b.press - a.press) || (b.date - a.date)));
    const flagged = (tid) => Object.values(E).filter((e) => e.team === tid && (key.has(e.id) || e.minutes >= 450) && (e.status !== "a" || (e.chance_of_playing_next_round != null && e.chance_of_playing_next_round < 100)) && e.news)
      .sort((a, b) => (mine.has(b.id) - mine.has(a.id)) || ((b.news_added ? Date.parse(b.news_added) : 0) - (a.news_added ? Date.parse(a.news_added) : 0)));
    const ukT = (t) => new Date(t).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    const ago = (t) => { const m = Math.round((now - t) / 6e4); return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`; };
    const stCls = (e) => (e.status === "a" ? "warn" : e.status === "d" ? "warn" : "bad");
    const flagTxt = (e) => `${e.status === "d" || e.status === "a" ? (e.chance_of_playing_next_round != null ? `${e.chance_of_playing_next_round}%` : "Doubt") : { i: "Injured", s: "Suspended", u: "Unavailable", n: "Not available" }[e.status] || e.status}`;
    // alerts: your players with a flag, and who covers them from your bench
    const ids = slots, myFlags = ids.map((id) => E[id]).filter((e) => e && (e.status !== "a" || (e.chance_of_playing_next_round != null && e.chance_of_playing_next_round < 100)));
    const alerts = myFlags.map((e) => { const slot = ids.indexOf(e.id), starter = slot < 11, cover = starter ? autoSub({ ids }, e.id) : null;
      return `<li class="${e.status === "d" || e.status === "a" ? "warn" : "bad"}"><div><div class="t">${esc(e.web_name)} (${tShort(e.team)}): ${flagTxt(e)} <span class="lab lab-fact">Fact</span></div><div class="d">${esc(e.news || "Flagged by FPL")}${e.news_added ? ` · updated ${ukT(e.news_added)}` : ""}. ${starter ? (cover ? `If he misses out, ${esc(E[cover].web_name)} comes in from your bench.` : "Your bench has no playing cover for him: consider a transfer or reshuffle.") : "He's on your bench, so he only matters if a starter drops out."}</div></div></li>`; }).join("");
    const dropped = newsDropped();
    const dropRow = (d) => { const e = d.e, mp = minutesProfile(e), slot = slots.indexOf(e.id), cover = d.mine && slot > -1 && slot < 11 ? autoSub({ ids: slots }, e.id) : null;
      const what = d.kind === "out" ? `Didn't play in GW${d.last}` : d.kind === "red" ? `Sent off after ${d.mins}' in GW${d.last}` : d.kind === "bench" ? `Came off the bench in GW${d.last} (${d.mins}')` : `Taken off after ${d.mins}' in GW${d.last}`;
      const flag = e.status !== "a" || (e.chance_of_playing_next_round != null && e.chance_of_playing_next_round < 100);
      const why = flag ? `FPL flag: ${esc(e.news || flagTxt(e))}` : d.kind === "hooked" ? "No FPL flag: check whether it was an injury or a tactical change" : "No FPL flag, so it looks like a selection decision";
      const arts = (byTeam[e.team] || []).filter((x) => x.pl.some((p) => p.id === e.id)).slice(0, 2);
      const p = mp.pStart, verdict = p >= 0.7 ? ["ok", "Likely to start"] : p >= 0.45 ? ["warn", "In doubt"] : ["bad", "Unlikely to start"];
      const dec = d.mine ? (p < 0.45 ? (slot < 11 ? ` Decision: bench him or sell${cover ? `; ${esc(E[cover].web_name)} covers from your bench` : "; you have no playing cover on the bench"}.` : " Decision: keep him on your bench until the team news is clear.") : p < 0.7 ? " Decision: wait for the press conference before you set your team." : " Decision: keep him; it looks like a one-off.") : "";
      return `<li class="${d.mine ? (p < 0.45 ? "bad" : "warn") : ""}"><div><div class="t">${esc(e.web_name)} (${tShort(e.team)}, ${POSN(e)})${d.mine ? ` <span class="pill acc">Yours</span>` : ""}: ${what} <span class="pill ${verdict[0]}">${verdict[1]} · ${pct(p)}</span> <span class="lab lab-proj">Projection</span></div>
        <div class="d">He'd started ${d.starts} of his club's previous ${d.n} games. ${why}. GW${gwNext} start chance ${pct(p)} from his last 5 matches${mp.mins && mp.mins.length ? ` (${mp.mins.join(", ")})` : ""}, his season rate and any flag. ${(own[e.id] || 0) ? `${Math.round((own[e.id] || 0) * 100)}% of your league own him.` : ""}${dec}${arts.length ? `<br>${arts.map((x) => `<a href="${esc(x.link)}" target="_blank" rel="noopener">${esc(x.title)}</a> <span class="note">${ago(x.date)}</span>`).join("<br>")}` : ""}</div></div></li>`; };
    const dropHTML = dropped.length ? `<div class="panel"><div class="panel-head"><h3>Possibly dropped or rotated</h3><span class="note">Regular starters who missed out, came off the bench, were sent off or were taken off early in their club's last match</span></div><ul class="insights">${dropped.slice(0, NW.dropAll ? 99 : 10).map(dropRow).join("")}</ul>${dropped.length > 10 ? `<button class="btn sm" id="nwDropMore">${NW.dropAll ? "Show fewer" : `Show all ${dropped.length}`}</button>` : ""}<p class="note">"Start chance" is the model's chance he starts in GW${gwNext}. A missed game with no FPL flag usually means a selection call; the manager's press conference is the best check before the deadline.</p></div>` : "";
    const dropByTeam = {}; dropped.forEach((d) => (dropByTeam[d.e.team] ||= []).push(d));
    const pressAll = Object.entries(byTeam).flatMap(([tid, l]) => l.filter((x) => x.press && x.pl.length).map((x) => ({ ...x, tid: +tid }))).filter((x, i, a) => a.findIndex((y) => y.link === x.link) === i).sort((a, b) => (b.mineP.length - a.mineP.length) || (b.date - a.date)).slice(0, 8);
    const item = (x) => `<li class="nw-it"><a href="${esc(x.link)}" target="_blank" rel="noopener">${esc(x.title)}</a><div class="nw-meta"><span class="note">${esc(x.source)} · ${ago(x.date)}</span>${x.press ? `<span class="pill">Team news</span>` : ""}${x.mineP.map((e) => `<span class="pill acc">Your player: ${esc(e.web_name)}</span>`).join("")}${x.pl.filter((e) => !mine.has(e.id)).slice(0, 2).map((e) => `<span class="pill">${esc(e.web_name)}</span>`).join("")}</div>${x.desc ? `<p class="note">${esc(x.desc.slice(0, 180))}${x.desc.length > 180 ? "…" : ""}</p>` : ""}</li>`;
    const myCount = (tid) => slots.filter((id) => E[id]?.team === tid).length;
    const kick = (tid) => (teamFx[tid][gwNext] || [])[0];
    const nextFx = (tid) => { const fx = teamFx[tid][gwNext] || [], f = D.fixtures.find((x) => x[1] === gwNext && (x[2] === tid || x[3] === tid)); return fx.length ? `GW${gwNext}: ${fx.map(fxLabel).join(" + ")}${f && f[6] ? ` · ${ukT(f[6])}` : ""}` : `No GW${gwNext} match`; };
    const presser = (tid) => { const f = D.fixtures.find((x) => x[1] === gwNext && (x[2] === tid || x[3] === tid)); if (!f || !f[6]) return ""; const d = new Date(Date.parse(f[6]) - 2 * 864e5); return d > now ? `Press conference expected around ${d.toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" })}` : "Pre-match press conference should be out"; };
    let teams = D.teams.map((t) => t.id).filter((tid) => NW.scope === "all" || myCount(tid) > 0);
    teams.sort((a, b) => T[a].name.localeCompare(T[b].name));
    // Will he start the next game? Strongest source first: what the manager or the news has said since the
    // gameweek started (Assumption, quoted), then FPL's flag (Fact), then the model's start chance (Projection).
    const NEG_RE = /ruled out|out for|will miss|set to miss|faces? (a )?(spell|lay-?off)|sidelined|surgery|operation|\bweeks\b|\bmonths\b|setback|suspended|suspension|\bban\b|not (be )?available|won't (be fit|play|feature)/i;
    const POS_RE = /fit (again|to|for)|available (again|for)|back in training|returns? to training|trained|not serious|nothing serious|minor|boost|should (be fine|be fit|play|be available)|will (play|start|be available|be fit)|in contention|recovered|expected to (play|start|feature)|ready to (play|start)/i;
    const outlook = (e, d) => {
      const mp = minutesProfile(e), flag = e.status !== "a" || (e.chance_of_playing_next_round != null && e.chance_of_playing_next_round < 100);
      const arts = (byTeam[e.team] || []).filter((x) => x.pl.some((p) => p.id === e.id)).sort((a, b) => b.date - a.date);
      let p = mp.pStart, src = "model", lab = "Projection", why = "", quote = null;
      if (["i", "s", "u", "n"].includes(e.status)) { p = 0; src = "flag"; lab = "Fact"; }
      else if (flag) { p = Math.min(mp.pStart, (e.chance_of_playing_next_round ?? 50) / 100); src = "flag"; lab = "Fact"; }
      // news since the flag was set overrides it
      const flagT = e.news_added ? Date.parse(e.news_added) : 0;
      for (const x of arts) {
        const t = x.title + " " + x.desc, neg = NEG_RE.test(t), pos = POS_RE.test(t);
        if (!neg && !pos) continue;
        quote = x;
        if (x.date >= flagT || src !== "flag") {
          if (pos && neg) p = Math.min(Math.max(p, 0.5), 0.6);
          else if (pos) p = e.status === "s" ? 0 : Math.max(p, 0.75);
          else p = Math.min(p, 0.2);
          src = "news"; lab = "Assumption";
        }
        break;
      }
      const mwNote = mp.mw && mp.mw.note ? ` ${mp.mw.note}` : "";
      const praw = p; p = newsCalibrate(p, src);
      const calNote = Math.abs(p - praw) >= 0.02 ? ` Adjusted from ${pct(praw)} by how past ${src === "news" ? "news-based" : src === "flag" ? "FPL-flag" : "model"} calls turned out.` : "";
      const v = p >= 0.75 ? ["ok", "Likely to start"] : p >= 0.5 ? ["warn", "Doubt, leaning yes"] : p >= 0.25 ? ["warn", "Doubt"] : p > 0 ? ["bad", "Unlikely to start"] : ["bad", "Out"];
      const what = d ? (d.kind === "out" ? `didn't play in GW${d.last}` : d.kind === "red" ? `sent off in GW${d.last}` : d.kind === "bench" ? `came off the bench in GW${d.last} (${d.mins}')` : `taken off after ${d.mins}' in GW${d.last}`) : "";
      why = [flag ? `FPL: ${esc(e.news || flagTxt(e))}` : d ? `no FPL flag, so ${d.kind === "hooked" ? "possibly a knock or a tactical change" : "a selection call"}` : "",
        src === "news" && quote ? `latest news: "${esc(quote.title)}" (${esc(quote.source)}, ${ago(quote.date)})` : src === "model" ? `model start chance from his last 5 matches` : ""].filter(Boolean).join("; ");
      return { e, d, p, praw, src, v, lab, what, why: why + (why ? "." : "") + mwNote + calNote, mw: mp.mw ? mp.mw.kind : null };
    };
    const teamList = (tid) => [...new Map([...flagged(tid).map((e) => [e.id, null]), ...(dropByTeam[tid] || []).map((d) => [d.e.id, d])])].map(([id, d]) => outlook(E[id], d || (dropByTeam[tid] || []).find((x) => x.e.id === id)))
      .sort((a, b) => (mine.has(b.e.id) - mine.has(a.e.id)) || (a.p - b.p));
    const allOut = {}; D.teams.forEach((t) => (allOut[t.id] = teamList(t.id)));
    NW.outlooks = Object.values(allOut).flat();
    // all 15 of your players: will they start? (flags, midweek, rotation swaps, the model)
    const squadOut = slots.map((id) => E[id]).filter(Boolean).map((e) => { const found = NW.outlooks.find((o) => o.e.id === e.id); return found || outlook(e, (dropByTeam[e.team] || []).find((x) => x.e.id === e.id)); });
    NW.outlooks = [...NW.outlooks, ...squadOut.filter((o) => !NW.outlooks.includes(o))];
    if (computeOnly) return;
    const LABC = { Fact: "lab-fact", Projection: "lab-proj", Assumption: "lab-asm" };
    const squadRows = squadOut.map((o) => { const slot = slots.indexOf(o.e.id), starter = slot < 11, cover = starter && o.p < 0.75 ? autoSub({ ids: slots }, o.e.id) : null; return { o, slot, starter, cover }; })
      .sort((a, b) => (a.slot === 11) - (b.slot === 11) || (a.o.p >= 0.75) - (b.o.p >= 0.75) || a.o.p - b.o.p);
    const squadHTML = `<div class="panel"><div class="panel-head"><h3>Your players: will they start?</h3><span class="note">All 15, for GW${gwNext}: flags, midweek games, rotation swaps and the model's start chance</span></div>
      <ul class="nw-ol nw-sq">${squadRows.map(({ o, starter, cover, slot }) => (slot === 11 && o.e.element_type === 1 && o.e.status === "a" ? { ...o, v: ["", "Back-up keeper"], p: 1, what: "", why: "Only plays if your first-choice keeper misses out", lab: "Fact" } : o)).map((o, i) => [o, squadRows[i]]).map(([o, { starter, cover, slot }]) => `<li class="${starter ? "" : "bench"}"><div class="nw-ol-h"><strong data-pid="${o.e.id}">${esc(o.e.web_name)}</strong> <span class="note">${tShort(o.e.team)} · ${POSN(o.e)} · ${starter ? "starting XI" : slot === 11 ? "bench (GK)" : `bench ${slot - 10}`}</span><span class="pill ${o.v[0]} nw-v">${o.v[1]}${o.p > 0 && o.p < 1 ? ` · ${pct(o.p)}` : ""}</span></div>
        <div class="note">${o.what ? `${o.what.charAt(0).toUpperCase() + o.what.slice(1)}. ` : ""}${o.why ? o.why.charAt(0).toUpperCase() + o.why.slice(1) : ""}${cover ? ` If he misses out, ${esc(E[cover].web_name)} comes in from your bench.` : starter && o.p < 0.5 ? " Your bench has no playing cover for him." : ""} <span class="lab ${LABC[o.lab]}">${o.lab}</span></div></li>`).join("")}</ul></div>`;
    const card = (tid) => {
      const list = allOut[tid];
      return `<div class="cmp-card nw-card" id="nw-${tid}"><div class="nw-h">${T[tid]?.code != null ? `<img src="kit/${T[tid].code}.png" alt="" width="34" height="34" loading="lazy" onerror="this.remove()">` : ""}<div><h3>${esc(T[tid].name)}${myCount(tid) ? ` <span class="pill acc">${myCount(tid)} yours</span>` : ""}</h3><span class="note">${nextFx(tid)}${presser(tid) ? ` · ${presser(tid).charAt(0).toLowerCase() + presser(tid).slice(1)}` : ""}</span></div></div>
        ${list.length ? `<ul class="nw-ol">${list.map((o) => `<li class="${mine.has(o.e.id) ? "mine" : ""}"><div class="nw-ol-h"><strong data-pid="${o.e.id}">${esc(o.e.web_name)}</strong> <span class="note">${POSN(o.e)}</span>${mine.has(o.e.id) ? ` <span class="pill acc">Yours</span>` : ""}<span class="pill ${o.v[0]} nw-v">${o.v[1]}${o.p > 0 && o.p < 1 ? ` · ${pct(o.p)}` : ""}</span></div>
          <div class="note">${o.what ? `${o.what.charAt(0).toUpperCase() + o.what.slice(1)}. ` : ""}${o.why ? o.why.charAt(0).toUpperCase() + o.why.slice(1) : ""} <span class="lab ${{ Fact: "lab-fact", Projection: "lab-proj", Assumption: "lab-asm" }[o.lab]}">${o.lab}</span></div></li>`).join("")}</ul>` : `<p class="note">No injury, suspension or selection worries for key players.</p>`}</div>`;
    };
    app.innerHTML = `<section class="view">
      <div class="panel-head"><h2>News for GW${gwNext}</h2><span class="note">Refreshed ${ukT(j.fetched)} · news from before the GW${started ? started.id : gwCur} deadline (${ukT(cutoff)}) is removed</span></div>
      ${squadHTML}
      <div class="panel nw-ctl"><div class="seg" role="group">${[["mine", "Your teams"], ["all", "All teams"]].map(([k, l]) => `<button data-nwscope="${k}" aria-pressed="${NW.scope === k}">${l}</button>`).join("")}</div>
        <label class="nw-jump"><span class="k">Jump to</span><select id="nwJump"><option value="">Choose a team</option>${teams.map((tid) => `<option value="${tid}">${esc(T[tid].name)}</option>`).join("")}</select></label></div>
      <div class="nw-grid">${teams.map(card).join("")}</div>
      <div class="panel" id="nwLearn">${newsLearnHTML()}</div>
      <p class="note">Sources: BBC Sport club feeds, BBC Sport and The Guardian Premier League feeds, and FPL's player flags, all fetched on every visit. Articles are matched to clubs by feed, club name or player name, and to players by their FPL name. Exact press conference times aren't in any free feed, so the expected day is an estimate. ${j.failed && j.failed.length ? `Couldn't reach the feed for ${j.failed.join(", ")} this time.` : ""}</p>
    </section>`;
    app.querySelectorAll("[data-nwscope]").forEach((b) => b.addEventListener("click", () => { NW.scope = b.dataset.nwscope; drawNews(); }));
    $("#nwJump").addEventListener("change", (e) => { const el = $(`#nw-${e.target.value}`); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); });
    app.querySelectorAll("[data-nwmore]").forEach((b) => b.addEventListener("click", () => { const t = b.dataset.nwmore; NW.open[t] = !NW.open[t]; drawNews(); $(`#nw-${t}`)?.scrollIntoView({ block: "start" }); }));
  }

  function renderOdds() {
    $("#app").innerHTML = `<section class="view"><div class="panel-head"><h2>GW${gwNext} bookmaker odds</h2></div><p class="empty">Loading bookmaker odds…</p></section>`;
    const load = oddsCache ? Promise.resolve(oddsCache) : fetch("api/odds", { cache: "no-store" }).then(async (r) => {
      const ct = r.headers.get("content-type") || "";
      if (!ct.includes("json")) throw new Error("offline");
      const j = await r.json(); if (!r.ok) throw Object.assign(new Error(j.error || "odds"), { info: j }); return j;
    });
    load.then((j) => { oddsCache = j; drawOdds(j); }).catch((e) => {
      const msg = e.message === "offline" ? "Bookmaker odds load on the live site, fc27-planner.fc27-fpl.workers.dev."
        : e.message === "not_configured" ? "Bookmaker odds aren't switched on yet: the site needs an odds API key."
        : `Couldn't load bookmaker odds (${esc(e.info?.detail || e.message)}). Try again later.`;
      $("#app").innerHTML = `<section class="view"><div class="panel-head"><h2>GW${gwNext} bookmaker odds</h2></div><div class="err">${msg}</div></section>`;
    });
  }
  // ---------- Odds tab: market projected goals (anytime goalscorer odds) ----------
  // /api/scorers gives each player's average implied chance to score across UK bookmakers. Those prices carry a margin
  // and assume he starts, so each team's players are scaled so the projected starters' expected goals add up to 97%
  // of the team's goals from the match odds (the rest is own goals and substitutes). prGOALS = −ln(1 − p) after that.
  let scorersCache = null; const MS = { pos: "att", mine: false, all: false, likely: true };
  function loadScorers() {
    if (scorersCache) return Promise.resolve(scorersCache);
    return fetch("api/scorers", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((j) => (scorersCache = j));
  }
  // Bookmaker full names ("Alvaro Daniel Rodriguez Munoz") to FPL players of the two clubs in the match.
  function matchBookName(name, teams) {
    const nn = (x) => String(x || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
    const full = nn(name), toks = full.split(" "), last = toks[toks.length - 1];
    let best = null, bs = 0;
    Object.values(E).forEach((e) => {
      if (!teams.includes(e.team)) return;
      const fn = nn(e.first_name), sn = nn(e.second_name), wn = nn(e.web_name), lastTok = sn.split(" ").pop();
      let sc = 0;
      if (full === `${fn} ${sn}`) sc = 5;
      else if (sn.length >= 3 && (full.endsWith(" " + sn) || full === sn)) sc = 4;
      else if (wn.length >= 3 && (full === wn || full.endsWith(" " + wn) || toks.includes(wn) && toks[0] === fn.split(" ")[0])) sc = 3.5;
      else if (lastTok.length >= 3 && last === lastTok && toks[0] === fn.split(" ")[0]) sc = 3;
      else if (lastTok.length >= 4 && toks.includes(lastTok) && toks[0] === fn.split(" ")[0]) sc = 2.5;
      else if (wn.length >= 4 && toks.includes(wn)) sc = 2;
      if (sc && sc + Math.min(0.9, e.minutes / 5000) > bs) { bs = sc + Math.min(0.9, e.minutes / 5000); best = e; }
    });
    return best;
  }
  function scorerRows(sj, rows) {
    const out = {}; let unmatched = 0;
    (sj.events || []).forEach((ev) => {
      const h = oddsTeamId(ev.home), a = oddsTeamId(ev.away), r = rows.find((x) => x.o && x.f[2] === h && x.f[3] === a);
      if (!h || !a || !r) return;
      const ps = ev.players.filter((x) => x.p > 0.005 && x.p < 0.85)
        .map((x) => ({ ...x, e: matchBookName(x.name, [h, a]) })).filter((x) => (x.e ? true : (unmatched++, false)) && x.e.element_type > 1);
      [[h, r.lh, a, true], [a, r.la, h, false]].forEach(([t, lam, opp, home]) => {
        const mine = ps.filter((x) => x.e.team === t).map((x) => ({ ...x, raw: -Math.log(1 - x.p), mp: minutesProfile(x.e) }));
        if (!mine.length) return;
        let xi = mine.filter((x) => x.mp.pStart >= 0.5); if (xi.length < 7) xi = [...mine].sort((p, q) => q.p - p.p).slice(0, 10);
        const k = Math.max(0.5, Math.min(1, (0.97 * lam) / Math.max(0.01, xi.reduce((s2, x) => s2 + x.raw, 0))));
        mine.forEach((x) => {
          const g = k * x.raw, o = (out[x.e.id] ||= { e: x.e, mp: x.mp, g: 0, teamLam: 0, fx: [], books: 0, k });
          o.g += g; o.teamLam += lam; o.fx.push({ opp, home }); o.books = Math.max(o.books, x.books);
        });
      });
    });
    const TO = teamOdds();
    const list = Object.values(out).map((o) => {
      const p = 1 - Math.exp(-o.g), mp = o.mp, sub = Math.max(0, (mp.pCameo || 0));
      const real = Math.min(p, mp.pStart * p + sub * (1 - Math.exp(-o.g * 0.25)));
      const sc = scoreChance(o.e, TO);
      return { ...o, p, share: o.g / Math.max(0.01, o.teamLam), real, model: sc ? sc.p : null };
    }).sort((a, b) => b.g - a.g);
    return { list, unmatched };
  }
  function drawScorers(sj, rows) {
    const box = $("#oddsSc"); if (!box) return;
    if (!sj || sj.error || !(sj.events || []).some((e) => e.players.length)) { box.innerHTML = sj && sj.error === "not_configured" ? "" : `<div class="panel"><div class="panel-head"><h2>Market projected goals</h2></div><p class="note">Anytime goalscorer odds aren't published for GW${gwNext} yet. They're fetched 3 days and 1 day before the deadline.</p></div>`; return; }
    const { list: full, unmatched } = scorerRows(sj, rows), list = MS.likely ? full.filter((o) => o.mp.pStart >= 0.25 || baseSquad().some((p) => p[0] === o.e.id)) : full, mine = new Set(baseSquad().map((p) => p[0]));
    const uk = (t) => new Date(t).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    const fxT = (o) => o.fx.map((f) => `${esc(T[f.opp].short)} (${f.home ? "H" : "A"})`).join(" + ");
    const dot = (mp) => { const c = mp.pStart >= 0.75 ? "g" : mp.pStart >= 0.45 ? "o" : "r"; return `<span class="ms-dot ${c}" title="Start chance ${pct(mp.pStart)} (model)"></span>`; };
    const kit = (e, sz) => `<img src="kit/${T[e.team]?.code}${e.element_type === 1 ? "_1" : ""}.png" alt="" width="${sz}" height="${sz}" loading="lazy" onerror="this.remove()">`;
    const posOk = (o) => MS.pos === "all" || (MS.pos === "att" ? o.e.element_type >= 3 : o.e.element_type === { fwd: 4, mid: 3, def: 2 }[MS.pos]);
    const shown = list.filter((o) => posOk(o) && (!MS.mine || mine.has(o.e.id)));
    const rowsShown = MS.all || MS.mine ? shown : shown.slice(0, 25);
    const top4 = list.filter((o) => o.mp.pStart >= 0.45).slice(0, 4);
    // the analyst read
    const ins = [], LB = { Fact: "lab-fact", Projection: "lab-proj", Assumption: "lab-asm" }, rank = (o) => list.indexOf(o) + 1;
    const t1 = top4[0];
    if (t1) ins.push({ k: "good", lab: "Projection", t: `Biggest goal threat: ${esc(t1.e.web_name)}${mine.has(t1.e.id) ? " (yours)" : ""}`,
      d: `${t1.g.toFixed(2)} projected goals and ${pct(t1.p)} to score v ${fxT(t1)}, ${pct(t1.share)} of ${esc(T[t1.e.team].short)}'s ${t1.teamLam.toFixed(2)} expected goals. Then ${top4.slice(1).map((o) => `${esc(o.e.web_name)} ${pct(o.p)}`).join(", ")}.${mine.has(t1.e.id) ? " He's the market's best captain route to a goal." : ""}` });
    const myA = list.filter((o) => mine.has(o.e.id) && o.e.element_type >= 3);
    if (myA.length) ins.push({ k: "info", lab: "Projection", t: `Your attackers: best is ${esc(myA[0].e.web_name)}, #${rank(myA[0])} in the market`,
      d: `${myA.slice(0, 6).map((o) => `${esc(o.e.web_name)} ${pct(o.p)} (#${rank(o)})`).join(", ")}. Close bench or captain calls can lean on the higher market chance, since it prices in team news the model can't see.` });
    // market against the model, both with minutes
    const cmp = list.filter((o) => o.model != null && o.mp.pStart >= 0.6 && o.e.element_type >= 3).slice(0, 60).map((o) => ({ o, d: o.real - o.model }));
    const up = [...cmp].sort((a, b) => b.d - a.d)[0], dn = [...cmp].sort((a, b) => a.d - b.d)[0];
    if (up && up.d > 0.06) ins.push({ k: "info", lab: "Assumption", t: `The market rates ${esc(up.o.e.web_name)} higher than the model`,
      d: `${pct(up.o.real)} to score with his minutes against the model's ${pct(up.o.model)}${mine.has(up.o.e.id) ? " (yours)" : ""}. Bookmakers often know about a role or penalty change first: if he's a transfer or captain candidate, check his recent role before trusting the lower number.${dn && dn.d < -0.06 ? ` The other way: ${esc(dn.o.e.web_name)} at ${pct(dn.o.real)} against the model's ${pct(dn.o.model)}.` : ""}` });
    ins.push({ k: "warn", lab: "Fact", t: "Main uncertainty: these prices assume he starts",
      d: `An orange or red dot means the model isn't sure he starts, so the chance to score that counts is lower (the "With minutes" column). Odds from ${uk(sj.fetched)}; a line-up surprise moves them, so check team news before the deadline.` });
    const card = (o, i) => `<div class="ms-top" data-pid="${o.e.id}"><span class="ms-rk">${i + 1}</span><img class="ms-ph" src="photo/${o.e.code}.png" alt="" width="64" height="82" onerror="this.replaceWith(Object.assign(document.createElement('img'),{className:'ms-ph kit',src:'kit/${T[o.e.team]?.code}.png',width:64,height:64}))">
      <div class="ms-tx"><span class="ms-nm"><strong>${esc(o.e.web_name)}</strong>${mine.has(o.e.id) ? ` <span class="pill acc">Yours</span>` : ""}</span><span class="note">${esc(T[o.e.team].short)} v ${fxT(o)}</span>
      <span class="ms-big">${o.g.toFixed(2)}</span><span class="note">${pct(o.p)} to score · ${pct(o.share)} share ${dot(o.mp)}</span></div></div>`;
    box.innerHTML = `<div class="panel ms-panel"><div class="panel-head"><h2>Market projected goals GW${sj.gw || gwNext}</h2><span class="note">Anytime goalscorer odds, ${(sj.events || []).length} matches, refreshed ${uk(sj.fetched)}</span></div>
      <ul class="insights">${ins.map((i) => `<li class="${i.k}"><div><div class="t">${i.t} <span class="lab ${LB[i.lab]}">${i.lab}</span></div><div class="d">${i.d}</div></div></li>`).join("")}</ul>
      <div class="ms-tops">${top4.map(card).join("")}</div>
      <div class="controls ms-ctl"><div class="seg" role="group" aria-label="Position">${[["att", "MID+FWD"], ["fwd", "FWD"], ["mid", "MID"], ["def", "DEF"], ["all", "All"]].map(([v, l]) => `<button data-mspos="${v}" aria-pressed="${MS.pos === v}">${l}</button>`).join("")}</div>
        <label class="note"><input type="checkbox" id="msMine" ${MS.mine ? "checked" : ""}> Your players</label>
        <label class="note"><input type="checkbox" id="msLikely" ${MS.likely ? "checked" : ""}> Likely starters only</label></div>
      <div class="tbl-wrap cmpct" data-cl="prGOALS"><table class="ms-tbl">
        <thead><tr><th>#</th><th>Player</th><th>Opp</th><th class="n" title="Market expected goals, margin removed">prGOALS</th><th class="n" title="Chance to score at least once, if he starts">1+</th><th class="n" title="His share of the team's expected goals">Share</th><th class="n" title="Model start chance">Start</th><th class="n ms-x" title="Market chance to score, weighted by the model's start and cameo chances">With minutes</th><th class="n ms-x" title="The model's own chance to score, minutes-adjusted">Model</th></tr></thead>
        <tbody>${rowsShown.map((o) => `<tr class="${mine.has(o.e.id) ? "mine" : ""}" data-pid="${o.e.id}" data-cv="${o.g.toFixed(2)}" data-rk="${rank(o)}"><td class="note">${rank(o)}</td><td><span class="ms-pl">${kit(o.e, 22)}<span><strong>${esc(o.e.web_name)}</strong> <small>${POSN(o.e)} · £${price(o.e.now_cost)}m${mine.has(o.e.id) ? " · yours" : ""}</small></span></span></td>
          <td class="note">${fxT(o)}</td><td class="n"><span class="ms-g" style="--p:${Math.min(1, o.g / 0.75).toFixed(3)}">${o.g.toFixed(2)}</span></td><td class="n">${pct(o.p)}</td><td class="n">${pct(o.share)}</td>
          <td class="n">${dot(o.mp)} <small class="note">${pct(o.mp.pStart)}</small></td><td class="n ms-x">${pct(o.real)}</td><td class="n ms-x note">${o.model != null ? pct(o.model) : "–"}</td></tr>`).join("") || `<tr><td colspan="9" class="note">No players match.</td></tr>`}</tbody></table></div>
      ${!MS.all && !MS.mine && shown.length > 25 ? `<button class="btn ms-more" id="msAll">Show all ${shown.length}</button>` : ""}
      <p class="note">prGOALS: the market's expected goals for the player, from the average anytime-scorer price across UK bookmakers (${list.length ? Math.round(list.reduce((s2, o) => s2 + o.books, 0) / list.length) : 0} books per player on average). The prices carry a margin, so each team's projected starters are scaled to add up to 97% of the team's expected goals from the match odds above. 1+: chance to score at least once. Share: his part of the team's expected goals. All markets assume a player starts; the dot is the model's start chance (green 75%+, orange 45–75%, red under 45%). "Likely starters only" hides players the model gives under 25% to start (bookmakers still price them as if they start), apart from your own. With minutes: the market chance after the model's start and cameo chances. Model: the model's own chance to score, for comparison. Projection.${unmatched ? ` ${unmatched} bookmaker names didn't match an FPL player and are left out.` : ""}${sj.gw && sj.gw !== gwNext ? ` These odds are for GW${sj.gw}.` : ""}</p></div>`;
    box.querySelectorAll("[data-mspos]").forEach((b) => b.addEventListener("click", () => { MS.pos = b.dataset.mspos; MS.all = false; drawScorers(sj, rows); }));
    const mc = box.querySelector("#msMine"); if (mc) mc.addEventListener("change", () => { MS.mine = mc.checked; drawScorers(sj, rows); });
    const ml = box.querySelector("#msLikely"); if (ml) ml.addEventListener("change", () => { MS.likely = ml.checked; MS.all = false; drawScorers(sj, rows); });
    const ma = box.querySelector("#msAll"); if (ma) ma.addEventListener("click", () => { MS.all = true; drawScorers(sj, rows); });
  }
  // ---------- Odds tab: targets for goals and clean sheets this gameweek ----------
  function oddsTargets(rows) {
    const by = {};
    rows.filter((r) => r.o).forEach((r) => [[r.f[2], r.f[3], true, r.lh, r.la, r.pH, r.csH, r.scH], [r.f[3], r.f[2], false, r.la, r.lh, r.pA, r.csA, r.scA]].forEach(([t, opp, home, lam, oLam, win, cs, sc]) => {
      const x = (by[t] ||= { team: t, fx: [], lam: 0, cs: 0, win: 0, sc: 0 });
      x.fx.push({ opp, home }); x.lam += lam; x.cs += cs; x.win = Math.max(x.win, win); x.sc = 1 - (1 - x.sc) * (1 - sc);
    }));
    return Object.values(by);
  }
  function oddsPicks(team, pos, TO, mine) {
    return Object.values(E).filter((e) => e.team === team && pos.includes(e.element_type) && e.minutes >= 180)
      .map((e) => ({ e, xp: expertScore(e, 1, TO), mp: minutesProfile(e), bs: buySecure(e), mine: mine.has(e.id) }))
      .filter((x) => x.mp.pStart >= 0.6 && (x.mine || x.bs.ok)).sort((a, b) => b.xp - a.xp).slice(0, 2);
  }
  function oddsInsightsHTML(rows, j) {
    const teams = oddsTargets(rows); if (teams.length < 6) return "";
    const TO = teamOdds(), mine = new Set(baseSquad().map((p) => p[0])), N = 4;
    const fxTxt = (x) => x.fx.map((f) => `${f.home ? "v" : "@"} ${esc(T[f.opp].short)}`).join(" + ");
    const dbl = (x) => (x.fx.length > 1 ? ` <span class="pill acc">${x.fx.length} games</span>` : "");
    const pl = (x) => `<span data-pid="${x.e.id}">${esc(x.e.web_name)}</span>${x.mine ? ` <span class="pill acc" title="In your squad">Yours</span>` : ""} <span class="note">${POSN(x.e)} · £${price(x.e.now_cost)}m · ${x.xp.toFixed(1)} xP · ${pct(x.mp.pStart)} start · ${Math.round((own[x.e.id] || 0) * 100)}% league</span>`;
    const goals = [...teams].sort((a, b) => b.lam - a.lam), sheets = [...teams].sort((a, b) => b.cs - a.cs);
    const card = (title, list, val, pos, cls) => `<div class="cmp-card od-card ${cls}"><h3>${title}</h3><ol class="od-list">${list.slice(0, N).map((x) => {
      const ps = oddsPicks(x.team, pos, TO, mine);
      return `<li><div class="od-t"><strong>${esc(T[x.team].name)}</strong> <span class="note">${fxTxt(x)}</span>${dbl(x)}<span class="od-v">${val(x)}</span></div>
        <div class="od-p">${ps.length ? ps.map(pl).join("<br>") : `<span class="note">No nailed option who passes the buy checks</span>`}</div></li>`;
    }).join("")}</ol></div>`;
    // the analyst read
    const ins = [], g1 = goals[0], c1 = sheets[0];
    const myAtt = (t) => baseSquad().map((p) => E[p[0]]).filter((e) => e && e.team === t && e.element_type >= 3);
    const myDef = (t) => baseSquad().map((p) => E[p[0]]).filter((e) => e && e.team === t && e.element_type <= 2);
    ins.push({ k: "good", lab: "Projection", t: `Goals: target ${listAnd(goals.slice(0, 3).map((x) => esc(T[x.team].name)))}`,
      d: `${esc(T[g1.team].name)} ${fxTxt(g1)} are expected to score ${g1.lam.toFixed(2)} goals (${pct(g1.sc)} to score), the most this gameweek. Then ${goals.slice(1, 3).map((x) => `${esc(T[x.team].short)} ${x.lam.toFixed(2)}`).join(", ")}.` });
    ins.push({ k: "good", lab: "Projection", t: `Clean sheets: target ${listAnd(sheets.slice(0, 3).map((x) => esc(T[x.team].name)))}`,
      d: `${esc(T[c1.team].name)} ${fxTxt(c1)} have a ${pct(Math.min(1, c1.cs))} clean sheet chance, the best this gameweek. Then ${sheets.slice(1, 3).map((x) => `${esc(T[x.team].short)} ${pct(Math.min(1, x.cs))}`).join(", ")}.` });
    // your squad against the odds
    const lowG = goals.slice(-4), lowC = sheets.slice(-4);
    const attRisk = lowG.flatMap((x) => myAtt(x.team).map((e) => [e, x])), defRisk = lowC.flatMap((x) => myDef(x.team).map((e) => [e, x]));
    if (attRisk.length || defRisk.length) ins.push({ k: "warn", lab: "Projection", t: "Your players in the toughest fixtures",
      d: [attRisk.length ? `Attack: ${attRisk.map(([e, x]) => `${esc(e.web_name)} (${esc(T[x.team].short)} ${POSN(e)}, ${x.lam.toFixed(2)} expected goals, ${pct(x.sc)} to score)`).join(", ")}.` : "",
        defRisk.length ? `Defence: ${defRisk.map(([e, x]) => `${esc(e.web_name)} (${esc(T[x.team].short)} ${POSN(e)}, ${pct(Math.min(1, x.cs))} clean sheet)`).join(", ")}.` : "",
        "Bench them if you have a close alternative, or make them the first to go if a transfer is on the table."].filter(Boolean).join(" ") });
    const hitA = goals.slice(0, N).flatMap((x) => myAtt(x.team)), hitD = sheets.slice(0, N).flatMap((x) => myDef(x.team));
    ins.push({ k: hitA.length + hitD.length ? "good" : "info", lab: "Fact", t: `You already cover ${hitA.length + hitD.length} of the target slots`,
      d: hitA.length + hitD.length ? `${[...hitA, ...hitD].map((e) => esc(e.web_name)).join(", ")} ${hitA.length + hitD.length > 1 ? "are" : "is"} in a top-${N} fixture for ${hitA.length && hitD.length ? "goals or clean sheets" : hitA.length ? "goals" : "clean sheets"}: start them.` : `None of your players is in a top-${N} fixture for goals or clean sheets. The cards below show who to bring in if you're making a transfer.` });
    // captain pointer
    const capPool = goals.slice(0, 6).flatMap((x) => oddsPicks(x.team, [3, 4], TO, mine)).sort((a, b) => b.xp - a.xp);
    if (capPool[0]) { const c = capPool[0], mc = capPool.find((x) => x.mine);
      ins.push({ k: "info", lab: "Projection", t: `Best-odds captain: ${esc(c.e.web_name)}${c.mine ? " (yours)" : ""}`, d: `${c.xp.toFixed(1)} xP in the ${esc(T[c.e.team].short)} fixture.${mc && mc !== c ? ` Your best option from a top fixture is ${esc(mc.e.web_name)} at ${mc.xp.toFixed(1)} xP.` : ""} Check the Current gameweek tab for the full captain call with minutes and haul potential.` }); }
    const unc = `Main uncertainty: team news. These are the odds from ${new Date(j.fetched).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}, and a rested striker or a change of keeper moves them, so check line-ups before the deadline.`;
    const LB = { Fact: "lab-fact", Projection: "lab-proj", Assumption: "lab-asm" };
    return `<div class="panel od-ins"><div class="panel-head"><h2>Who to target this gameweek</h2><span class="note">From the bookmaker odds below, with the model's best player in each fixture</span></div>
      <ul class="insights">${ins.map((i) => `<li class="${i.k}"><div><div class="t">${i.t} <span class="lab ${LB[i.lab]}">${i.lab}</span></div><div class="d">${i.d}</div></div></li>`).join("")}</ul>
      <div class="grid-2 od-grid">
        ${card("For goals: attack these", goals, (x) => `${x.lam.toFixed(2)} xG · ${pct(x.sc)}`, [3, 4], "od-g")}
        ${card("For clean sheets: defend with these", sheets, (x) => `${pct(Math.min(1, x.cs))} CS`, [1, 2], "od-c")}
      </div>
      <p class="note">Expected goals and clean sheet chances come from a Poisson fit to the margin-free result and over/under 2.5 prices. Players are the model's best 1-gameweek xP from each team, with a 60%+ start chance and passing the buy checks (fit, regular starter, 45+ minutes last match) unless you already own them. ${unc}</p>
      <p class="note">Avoid for goals: ${lowG.map((x) => `${esc(T[x.team].short)} ${x.lam.toFixed(2)}`).join(", ")}. Avoid for clean sheets: ${lowC.map((x) => `${esc(T[x.team].short)} ${pct(Math.min(1, x.cs))}`).join(", ")}.</p></div>`;
  }
  // ---------- Odds tab: GW board (owner, GW16): three ranked columns for the open gameweek ----------
  // Projected goals and clean sheet % from the margin-free odds (oddsTargets), and Fixtures by team-strength difficulty
  // for this gameweek (fxValue). Changes are against the previous odds download this device saw (store "ogPrev:{gw}").
  function ogBoardHTML(rows, j) {
    const teams = oddsTargets(rows); if (teams.length < 6) return "";
    const by = {}; teams.forEach((x) => (by[x.team] = x));
    let S = store.get("ogPrev:" + gwNext, null);
    const now = {}; teams.forEach((x) => (now[x.team] = [+x.lam.toFixed(2), +Math.min(1, x.cs).toFixed(3)]));
    if (!S || S.f !== j.fetched) { S = { f: j.fetched, v: now, p: S ? S.v : null, pf: S ? S.f : null }; store.set("ogPrev:" + gwNext, S); }
    const prev = S.p || {};
    const opp = (x) => x.fx.map((f) => { const c = T[f.opp]?.code; return `<span class="ogb-op" title="${f.home ? "v" : "at"} ${esc(T[f.opp]?.name)}">${c != null ? `<img src="kit/${c}.png" alt="" width="18" height="18" loading="lazy" onerror="this.remove()">` : ""}${f.home ? esc(T[f.opp]?.short) : esc(T[f.opp]?.short).toLowerCase()}</span>`; }).join("");
    const chg = (d, dp, unit) => (prev && d != null && Math.abs(d) >= (unit ? 0.005 : 0.0005) ? `<small class="ogb-d ${d > 0 ? "up" : "dn"}">${d > 0 ? "↑" : "↓"}${unit ? Math.abs(d).toFixed(2) : (Math.abs(d) * 100).toFixed(1) + "%"}</small>` : "");
    const band = (v, cuts) => (v >= cuts[0] ? "b5" : v >= cuts[1] ? "b4" : v >= cuts[2] ? "b3" : v >= cuts[3] ? "b2" : "b1");
    const mine = {}; baseSquad().forEach((p) => { const t = E[p[0]]?.team; mine[t] = (mine[t] || 0) + 1; });
    const tm = (t) => { const c = T[t]?.code; return `<span class="ogb-tm"><i class="ogb-k">${c != null ? `<img src="kit/${c}.png" alt="" width="22" height="22" loading="lazy" onerror="this.remove()">` : ""}</i><b>${esc(T[t]?.short)}</b>${mine[t] ? `<span class="pill acc" title="Players you own">${mine[t]}</span>` : ""}</span>`; };
    const blanks = D.teams.filter((t) => !by[t.id]).map((t) => t.id);
    const blankRows = blanks.map((t) => `<li class="b0">${tm(t)}<span class="ogb-v">No match</span></li>`).join("");
    const goals = [...teams].sort((a, b) => b.lam - a.lam).map((x) => { const p = prev[x.team];
      return `<li class="${band(x.lam, [2.0, 1.7, 1.2, 1.0])}">${tm(x.team)}<span class="ogb-v"><b>${x.lam.toFixed(2)}</b>${chg(p ? x.lam - p[0] : null, 2, true)}</span><span class="ogb-o">${opp(x)}</span></li>`; }).join("") + blankRows;
    const sheets = [...teams].sort((a, b) => b.cs - a.cs).map((x) => { const p = prev[x.team], cs = Math.min(1, x.cs);
      return `<li class="${band(cs, [0.4, 0.3, 0.2, 0.12])}">${tm(x.team)}<span class="ogb-v"><b>${Math.round(cs * 100)}%</b>${chg(p ? cs - p[1] : null, 3, false)}</span><span class="ogb-o">${opp(x)}</span></li>`; }).join("") + blankRows;
    const fxd = teams.map((x) => { const l = (teamFx[x.team][gwNext] || []).map((f) => fxValue(x.team, f, gwNext, "overall", true)); return { x, v: l.length ? l.reduce((a, b) => a + b, 0) / l.length : 10 }; }).sort((a, b) => a.v - b.v);
    const fixtures = fxd.map(({ x, v }) => `<li class="${band(-v, [-3.5, -4.5, -6, -7.2])}">${tm(x.team)}<span class="ogb-v"><b>${v.toFixed(1)}</b>${x.fx.length > 1 ? `<small class="ogb-d up">${x.fx.length} games</small>` : ""}</span><span class="ogb-o">${opp(x)}</span></li>`).join("") + blankRows;
    const col = store.get("ogbCol", "g");
    const when = (t) => new Date(t).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    return `<div class="panel ogb" data-col="${col}"><div class="panel-head"><h2>GW${gwNext} at a glance</h2><span class="note">Every team ranked for goals, clean sheets and fixture difficulty</span></div>
      <div class="seg ogb-seg">${[["g", "Projected goals"], ["c", "Clean sheet %"], ["f", "Fixtures"]].map(([k, n]) => `<button class="${col === k ? "on" : ""}" data-ogb="${k}">${n}</button>`).join("")}</div>
      <div class="ogb-cols">
        <div class="ogb-col" data-k="g"><h3>Projected goals</h3><ol>${goals}</ol></div>
        <div class="ogb-col" data-k="c"><h3>Clean sheet %</h3><ol>${sheets}</ol></div>
        <div class="ogb-col" data-k="f"><h3>Fixtures <small class="note">difficulty, lower is easier</small></h3><ol>${fixtures}</ol></div>
      </div>
      <p class="note">Projected goals and clean sheet chances come from the bookmaker odds with the margin removed (odds from ${when(j.fetched)} UK time). Fixtures is this gameweek's difficulty from team strength on a 1–10 scale, the same as Fixtures' default. Opponents in capitals are at home, lower case away; a double gameweek lists both. Arrows show the change since the previous odds refresh this device saw${S.pf ? ` (${when(S.pf)})` : "; they appear from the next refresh"}. Darker green is a better target, red one to avoid. Projection.</p></div>`;
  }
  function wireOgBoard() {
    const b = $(".ogb"); if (!b) return;
    b.querySelectorAll("[data-ogb]").forEach((x) => x.addEventListener("click", () => { store.set("ogbCol", x.dataset.ogb); b.dataset.col = x.dataset.ogb; b.querySelectorAll("[data-ogb]").forEach((y) => y.classList.toggle("on", y === x)); }));
  }
  function drawOdds(j) {
    const fx = D.fixtures.filter((f) => f[1] === gwNext).sort((a, b) => String(a[6]).localeCompare(String(b[6])));
    const ev = j.events.map((e) => ({ ...e, h: oddsTeamId(e.home), a: oddsTeamId(e.away) }));
    const mineTeams = {}; baseSquad().forEach((p) => { const t = E[p[0]]?.team; mineTeams[t] = (mineTeams[t] || 0) + 1; });
    const rows = fx.map((f) => {
      const o = ev.find((e) => e.h === f[2] && e.a === f[3]);
      if (!o) return { f, o: null };
      const [pH, pD, pA] = o.h2h; const [lh, la] = fitGoals(pH, pD, pA, o.over25);
      return { f, o, pH, pD, pA, csH: Math.exp(-la), csA: Math.exp(-lh), scH: 1 - Math.exp(-lh), scA: 1 - Math.exp(-la), lh, la };
    });
    const got = rows.filter((r) => r.o);
    const op = (p, cls = "") => `<td class="op ${cls}" style="--p:${p.toFixed(3)}">${Math.round(p * 100)}%</td>`;
    const tm = (id) => `${esc(T[id]?.name)}${mineTeams[id] ? ` <span class="pill acc" title="Players you own">${mineTeams[id]}</span>` : ""}`;
    const ko = (t) => t ? new Date(t).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "TBC";
    const top = (key, side) => got.map((r) => ({ r, p: r[key + side], team: side === "H" ? r.f[2] : r.f[3] })).sort((a, b) => b.p - a.p)[0];
    const bestOf = (key) => [top(key, "H"), top(key, "A")].filter(Boolean).sort((a, b) => b.p - a.p)[0];
    const bcs = bestOf("cs"), bsc = bestOf("sc");
    const fav = got.map((r) => (r.pH >= r.pA ? { p: r.pH, team: r.f[2] } : { p: r.pA, team: r.f[3] })).sort((a, b) => b.p - a.p)[0];
    const uk = (t) => new Date(t).toLocaleString("en-GB", { timeZone: "Europe/London", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
    const nextTxt = j.nextRefresh ? `Next refresh ${uk(j.nextRefresh.at)}${j.nextRefresh.daily ? " (daily 11am refresh)" : `, ${j.nextRefresh.days} day${j.nextRefresh.days > 1 ? "s" : ""} before the GW${j.gw} deadline`}.` : j.gw ? `No more refreshes before the GW${j.gw} deadline.` : "";
    $("#app").innerHTML = `
    <section class="view">
      <div class="panel-head"><h2>GW${gwNext} bookmaker odds</h2><span class="note">Chances implied by UK bookmaker prices, bookmaker margin removed</span></div>
      <div class="odds-stamp"><span><span class="k">Odds last refreshed</span> <strong>${uk(j.fetched)}</strong> <span class="note">UK time</span></span>${nextTxt ? `<span class="note">${nextTxt}</span>` : ""}${j.stale ? `<span class="note down">The last refresh attempt failed, so these are the most recent odds available.</span>` : ""}</div>
      ${got.length ? ogBoardHTML(rows, j) : ""}
      <div id="oddsIns">${got.length ? `<div class="panel"><p class="note">Working out this gameweek's targets…</p></div>` : ""}</div>
      ${got.length ? `<div class="kpis">
        <div class="kpi"><span class="k">Biggest favourite</span><span class="v">${Math.round(fav.p * 100)}%</span><span class="s">${esc(T[fav.team]?.name)} to win</span></div>
        <div class="kpi"><span class="k">Best clean sheet chance</span><span class="v">${Math.round(bcs.p * 100)}%</span><span class="s">${esc(T[bcs.team]?.name)}</span></div>
        <div class="kpi"><span class="k">Most likely to score</span><span class="v">${Math.round(bsc.p * 100)}%</span><span class="s">${esc(T[bsc.team]?.name)}</span></div>
      </div>` : ""}
      <div class="panel og-panel"><div class="panel-head"><h2>Projected goals &amp; clean sheets</h2><span class="note">GW${gwNext} · odds refreshed ${uk(j.fetched)}</span></div>
        <div class="og-heads" aria-hidden="true">${'<div class="og-head"><span></span><span>GLS</span><span>CS%</span></div>'.repeat(2)}</div>
        <div class="og-grid">${rows.map((r) => {
          const kick = r.f[6] ? new Date(r.f[6]).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" }).toUpperCase() + " · " + new Date(r.f[6]).toLocaleString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" }) : "TBC";
          const line = (t, lam, cs, win) => { const c = T[t]?.code; return `<div class="og-row"><span class="og-team">${c != null ? `<img src="kit/${c}.png" alt="" width="28" height="28" loading="lazy" onerror="this.remove()">` : ""}<strong>${esc(T[t]?.short)}</strong>${mineTeams[t] ? ` <span class="pill acc" title="Players you own">${mineTeams[t]}</span>` : ""}${win != null ? `<small class="note">${Math.round(win * 100)}%<span class="og-wl"> win</span></small>` : ""}</span>${lam != null
            ? `<span class="og-g" style="--p:${Math.max(0, Math.min(1, (lam - 0.9) / 1.2)).toFixed(3)}">${lam.toFixed(2)}</span><span class="og-c" style="--p:${Math.max(0, Math.min(1, (cs - 0.1) / 0.3)).toFixed(3)}">${Math.round(cs * 100)}%</span>`
            : `<span class="og-g na">–</span><span class="og-c na">–</span>`}</div>`; };
          return `<div class="og-fx"><div class="og-ko">${kick}</div>${line(r.f[2], r.o ? r.lh : null, r.csH, r.pH)}${line(r.f[3], r.o ? r.la : null, r.csA, r.pA)}</div>`;
        }).join("")}</div>
        <p class="note">GLS: expected goals for the team. CS%: chance of a clean sheet. The small % by each team is its chance to win. GLS and CS% come from a goals model fitted to the margin-free result and over/under 2.5 prices; darker means a better target. Numbered badges mark teams you own players from.</p>
      </div>
      <div id="oddsSc"></div>
      <details class="og-more"><summary>Full result odds (home, draw, away)</summary>
      <div class="tbl-wrap"><table class="odds-tbl cards-sm">
        <thead>
          <tr><th rowspan="2">Match</th><th class="grp" colspan="3">Result</th><th class="grp" colspan="2">Clean sheet</th><th class="grp" colspan="2">To score</th></tr>
          <tr><th class="n bl">Home win</th><th class="n">Draw</th><th class="n">Away win</th><th class="n bl">Home</th><th class="n">Away</th><th class="n bl">Home</th><th class="n">Away</th></tr>
        </thead>
        <tbody>${rows.map((r) => `<tr><td><span class="match"><span>${tm(r.f[2])} v ${tm(r.f[3])}</span><small>${ko(r.f[6])}</small></span></td>${r.o
          ? `${op(r.pH, "bl")}${op(r.pD)}${op(r.pA)}${op(r.csH, "bl")}${op(r.csA)}${op(r.scH, "bl")}${op(r.scA)}`
          : `<td class="bl" colspan="7"><span class="note">${j.nextRefresh ? `Odds arrive at the next refresh, ${uk(j.nextRefresh.at)}` : "No odds published yet"}</span></td>`}</tr>`).join("")}</tbody>
      </table></div>
      </details>
      <p class="note">Result chances come straight from bookmaker prices (average of ${got.length ? Math.round(got.reduce((a, r) => a + r.o.books, 0) / got.length) : 0} UK bookmakers per match). Clean sheet and to-score chances are worked out from the same prices plus the over/under 2.5 goals line, using a standard goals model. Numbered badges mark teams you own players from. Odds refresh every day at about 11am UK time, and 3 days and 1 day before each gameweek deadline.</p>
    </section>`;
    wireOgBoard();
    if (got.length) {
      if (FA.odds === undefined || !FA.odds) FA.odds = j;
      const TO = teamOdds();
      const ids = got.flatMap((r) => [r.f[2], r.f[3]]).flatMap((t) => Object.values(E).filter((e) => e.team === t && e.minutes >= 180).sort((a, b) => expertScore(b, 1, TO) - expertScore(a, 1, TO)).slice(0, 6).map((e) => e.id));
      loadScorers().then((sj) => { if (view === "odds") drawScorers(sj, rows); });
      ensureFA(ids).catch(() => null).then(() => { const box = $("#oddsIns"); if (box && view === "odds") { try { box.innerHTML = oddsInsightsHTML(rows, j); } catch (err) { console.error(err); box.innerHTML = ""; } } });
    }
  }
