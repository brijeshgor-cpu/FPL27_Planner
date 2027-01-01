  // ---------- Current gameweek: your team for the upcoming gameweek (FPL Pick Team) + team editor ----------
  // Logged-in data comes from the site's /api/my-team (the Worker signs in with your saved FPL login).
  // Without it, the team is rebuilt from public data: last gameweek's picks plus any published transfers.
  // The editor lets you swap starters and bench, change captain, and make transfers from any club, with
  // the bank, free transfers, hits and projected points updated instantly. Edits are saved in this browser
  // only; Reset returns to the official team.
  const GWE = { base: null, st: null, sel: null, pk: { pos: 3, club: "all", q: "", sort: "p1" }, msg: "" };
  async function renderGw() {
    const app = $("#app");
    app.innerHTML = `<section class="view"><div class="panel-head"><h2>Current gameweek: GW${gwNext}</h2></div><p class="empty">Loading your GW${gwNext} team from FPL…</p></section>`;
    let mt = null;
    if (D.source === "live") mt = await fetch("api/my-team", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (OFF === undefined) OFF = offFrom(mt); // your official team for the rest of the site
    try { await ensureFA(squadOf(myM).map((p) => p[0])); } catch (e) { /* season data used */ }
    if (view !== "gw") return;
    gwBuild(mt);
    try { await fetchSumm(GWE.st.ids); await prefetchBuyPool(); } catch (e) { /* season minutes used */ }
    if (view !== "gw") return;
    GWE.sel = null; GWE.msg = "";
    drawGw();
    gwPoll();
    gwEngine().then(recordAdvice).then(newsCallsInBackground).catch(() => {});
  }
  // Builds the official team (GWE.base) from FPL's Pick Team, or from public data without a login.
  function gwBuild(mt) {
    const live = mt && mt.ok ? mt : mt && mt.last ? mt.last : null;
    const stale = !!(mt && !mt.ok && mt.last);
    const old = squadOf(myM);
    let picks, src;
    if (live && live.picks && live.picks.length === 15) {
      picks = live.picks.map((p) => [p.element, p.position, p.multiplier, p.is_captain, p.is_vice_captain, p.selling_price, p.purchase_price]);
      src = stale ? `From your FPL Pick Team as of ${new Date(live.fetched).toLocaleString("en-GB", { timeZone: "Europe/London", dateStyle: "short", timeStyle: "short" })} (${fplUpdating(mt) ? "FPL is updating after the deadline" : "FPL login needs renewing, see below"})` : `Live from your FPL Pick Team, loaded at ${new Date(live.fetched).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
    } else {
      const map = new Map(); (D.transfers || []).filter((t) => t[0] === gwNext).forEach((t) => map.set(t[3], t[1]));
      picks = old.map((p) => [map.get(p[0]) || p[0], p[1], p[1] <= 11 ? 1 : 0, p[3], p[4]]);
      src = `Rebuilt from public data: your GW${gwCur} team${map.size ? ` plus ${map.size} published transfer${map.size > 1 ? "s" : ""}` : ""}. FPL keeps GW${gwNext} transfers private until the deadline`;
    }
    picks.sort((a, b) => a[1] - b[1]);
    const tr = live && live.transfers;
    const pending = live ? [chipNowName(live)].filter(Boolean) : [];
    // The gameweek after a Free Hit: FPL's public picks are the Free Hit team, but the squad returns to the one before it,
    // so comparing the two would list a dozen phantom transfers. Use the official squad itself as the reference.
    const fhBack = !!live && gwNext > gwCur && (myM.chips || []).some(([n, ev]) => n === "freehit" && ev === gwCur);
    const oldIds = new Set((fhBack ? picks : old).map((p) => p[0]));
    const sell = {}; picks.forEach((p) => (sell[p[0]] = p[5] != null ? p[5] : oldIds.has(p[0]) ? sellPrice(p[0]) : E[p[0]].now_cost));
    const unlimited = pending.includes("wildcard") || pending.includes("freehit");
    const baseFt = tr ? Math.max(0, (tr.limit || 0) - (tr.made || 0)) : freeTransfers(myM, D.entry.started_event || 1);
    const outsOfficial = (fhBack ? [] : old).filter((p) => !picks.some((q) => q[0] === p[0])).map((p) => E[p[0]]);
    const insOfficial = picks.filter((p) => !oldIds.has(p[0])).map((p) => E[p[0]]);
    const pairs = []; const insLeft = [...insOfficial];
    outsOfficial.forEach((o) => { const i = insLeft.findIndex((x) => x.element_type === o.element_type); pairs.push([o, i >= 0 ? insLeft.splice(i, 1)[0] : null]); });
    insLeft.forEach((x) => pairs.push([null, x]));
    const base = {
      ids: picks.map((p) => p[0]), cap: (picks.find((p) => p[3]) || [])[0] || null, vc: (picks.find((p) => p[4]) || [])[0] || null,
      sell, bank: tr ? tr.bank : (myM.picks?.bank ?? lastHist(myM)[8]) + pairs.reduce((a, [o, i]) => a + (o ? sellPrice(o.id) : 0) - (i ? i.now_cost : 0), 0),
      ft: baseFt, made: tr ? tr.made : pairs.length, cost: tr ? Math.max(0, (tr.made || 0) - (tr.limit || 0)) * (tr.cost || 4) : 0, unlimited: unlimited || !!(tr && tr.status === "unlimited"), fh: pending.includes("freehit"), pending, live: !!live, stale, mt, src, pairs, oldIds,
      value: tr && tr.value != null ? tr.value : picks.reduce((a, p) => a + E[p[0]].now_cost, 0),
    };
    base.sig = base.ids.join(",") + "|" + base.cap + "|" + base.vc + "|" + base.made + "|" + base.bank;
    GWE.base = base; GWE.TO = null; GWE.buys = null; GWE.chipsAdv = null; GWE.fh = null;
    if (GWE.st && GWE.st.sig === base.sig) return;
    const saved = store.get("gwEdit:" + gwNext, null);
    GWE.st = saved && saved.sig === base.sig && saved.ids.every((id) => E[id]) ? saved : { sig: base.sig, ids: [...base.ids], cap: base.cap, vc: base.vc, xf: [] };
  }
  // While the tab is open (and visible), check FPL for changes to your team every 45 seconds,
  // and straight away when you come back to the tab.
  let gwTimer = null, gwBusy = false;
  async function gwCheck() {
    if (view !== "gw") { clearInterval(gwTimer); gwTimer = null; return; }
    if (document.hidden || gwBusy || !GWE.base) return;
    gwBusy = true;
    try {
      const mt = await fetch("api/my-team", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (!mt || view !== "gw") return;
      const prev = GWE.base, st = GWE.st;
      const edited = st && (st.xf.length || st.ids.join() !== prev.ids.join() || st.cap !== prev.cap || st.vc !== prev.vc);
      gwBuild(mt);
      if (GWE.base.sig !== prev.sig) {
        GWE.sel = null;
        GWE.msg = `Your team changed on FPL, so this page has updated (${new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })})${edited ? ". Your what-if changes were cleared" : ""}.`;
        drawGw();
      } else { const f = $("#app .fresh"); if (f) f.textContent = GWE.base.src + ". Checking FPL for changes every minute."; }
    } finally { gwBusy = false; }
  }
  function gwPoll() {
    clearInterval(gwTimer); gwTimer = null;
    if (D.source !== "live") return;
    gwTimer = setInterval(gwCheck, 45000);
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && view === "gw" && gwTimer) gwCheck(); });

  // The GW12 engine on your official team, shared with the Overview so every tab gives the same decision.
  async function gwEngine() {
    if (D.source !== "live") return null;
    if (!GWE.mtP) GWE.mtP = fetch("api/my-team", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const mt = await GWE.mtP;
    if (!mt || !(mt.ok || mt.last)) return null;
    if (MINX()) await minExpEnsure().catch(() => null); // the minutes model must be in before any projection is cached
    // odds, news and minutes must be in before any projection is cached
    try { await ensureFA((OFF ? OFF.picks : squadOf(myM)).map((p) => p[0])); await prefetchBuyPool(); } catch (e) { /* season data used */ }
    if (!GWE.base) gwBuild(mt);
    GWE.TO = null;
    try { await fetchSumm(GWE.base.ids); } catch (e) { /* season minutes used */ }
    const B = GWE.base;
    const adv = gwAdvice({ ids: [...B.ids], cap: B.cap, vc: B.vc, xf: [] });
    if (gwPhase() !== "deadline") navBadge(adv.filter((x) => x.k === "bad").length);
    return { base: B, adv };
  }
  // ---- editor model ----
  const gwTO = () => GWE.TO || (GWE.TO = teamOdds());
  const gp1 = (e) => expertScore(e, 1, gwTO()), gp5 = (e) => expertScore(e, 5, gwTO());
  const FORM_LIM = { 1: [1, 1], 2: [3, 5], 3: [2, 5], 4: [1, 3] };
  function gwCalc(st) {
    const B = GWE.base, xi = st.ids.slice(0, 11).map((id) => E[id]), bench = st.ids.slice(11).map((id) => E[id]);
    const cnt = { 1: 0, 2: 0, 3: 0, 4: 0 }; xi.forEach((e) => cnt[e.element_type]++);
    const tc = B.pending.includes("3xc"), bb = B.pending.includes("bboost");
    const capE = E[st.cap];
    const pts = (bb ? [...xi, ...bench] : xi).reduce((a, e) => a + gp1(e), 0) + (capE ? gp1(capE) * (tc ? 2 : 1) : 0);
    const bank = B.bank + st.xf.reduce((a, t) => a + (B.sell[t.out] ?? E[t.out].now_cost) - E[t.inn].now_cost, 0);
    const n = st.xf.length, paid = B.unlimited ? 0 : Math.max(0, n - B.ft), hit = B.cost + 4 * paid;
    const gain5 = st.xf.reduce((a, t) => a + gp5(E[t.inn]) - gp5(E[t.out]), 0);
    return { xi, bench, cnt, pts, bank, n, paid, hit, gain5, formation: `${cnt[2]}-${cnt[3]}-${cnt[4]}` };
  }
  function gwSave() { store.set("gwEdit:" + gwNext, GWE.st); }
  function gwSwap(a, b, t = GWE.st, f = gp1, save = gwSave) {
    const st = t, ia = st.ids.indexOf(a), ib = st.ids.indexOf(b);
    if (ia < 0 || ib < 0 || a === b) return;
    const ea = E[a], eb = E[b];
    if ((ea.element_type === 1) !== (eb.element_type === 1)) { GWE.msg = "Goalkeepers can only swap with the other goalkeeper."; return; }
    if (ia < 11 && ib < 11) { GWE.sel = b; return; } // both starters: just move the selection
    const ids = [...st.ids]; [ids[ia], ids[ib]] = [ids[ib], ids[ia]];
    if (ia < 11 || ib < 11) {
      const cnt = { 1: 0, 2: 0, 3: 0, 4: 0 }; ids.slice(0, 11).forEach((id) => cnt[E[id].element_type]++);
      const bad = [2, 3, 4].find((t) => cnt[t] < FORM_LIM[t][0] || cnt[t] > FORM_LIM[t][1]);
      if (bad) { const nm = { 2: "defenders", 3: "midfielders", 4: "forwards" }[bad]; GWE.msg = `Not a valid formation: you need ${FORM_LIM[bad][0]} to ${FORM_LIM[bad][1]} ${nm} in your XI.`; return; }
    }
    st.ids = ids;
    // a captain or vice-captain moved to the bench hands the armband to the player who replaced him
    const benched = ia < 11 ? a : b, promoted = ia < 11 ? b : a;
    if (ia < 11 !== ib < 11) {
      if (st.cap === benched) { st.cap = promoted; if (st.vc === promoted) st.vc = ids.slice(0, 11).filter((id) => id !== promoted).sort((x, y) => f(E[y]) - f(E[x]))[0]; }
      else if (st.vc === benched) st.vc = promoted === st.cap ? ids.slice(0, 11).filter((id) => id !== promoted).sort((x, y) => f(E[y]) - f(E[x]))[0] : promoted;
    }
    GWE.sel = null; GWE.msg = ""; save();
  }
  function gwTransferCheck(outId, inn) {
    const st = GWE.st, out = E[outId], B = GWE.base;
    if (st.ids.includes(inn.id)) return "Already in your team";
    if (inn.element_type !== out.element_type) return `Must be a ${POSN(out)}`;
    const clubN = st.ids.filter((id) => id !== outId && E[id].team === inn.team).length;
    if (clubN >= 3) return `Already 3 ${T[inn.team].short} players`;
    const c = gwCalc(st), back = st.xf.find((t) => t.inn === outId);
    const sellFor = back ? E[outId].now_cost : B.sell[outId] ?? E[outId].now_cost;
    const after = c.bank + sellFor - inn.now_cost;
    if (after < 0) return `£${price(-after)}m short`;
    return "";
  }
  function gwTransfer(outId, inId) {
    const st = GWE.st, inn = E[inId], why = gwTransferCheck(outId, inn);
    if (why) { GWE.msg = why; return; }
    const prev = st.xf.find((t) => t.inn === outId);
    if (prev) { if (prev.out === inId) st.xf = st.xf.filter((t) => t !== prev); else prev.inn = inId; }
    else st.xf.push({ out: outId, inn: inId });
    st.ids = st.ids.map((id) => (id === outId ? inId : id));
    if (st.cap === outId) st.cap = inId; if (st.vc === outId) st.vc = inId;
    GWE.sel = null; GWE.msg = ""; gwSave();
  }
  function gwUndo(i) {
    const st = GWE.st, t = st.xf[i]; if (!t) return;
    if (st.ids.filter((id) => id !== t.inn && E[id].team === E[t.out].team).length >= 3) { GWE.msg = `Can't undo: you'd have 4 ${T[E[t.out].team].short} players.`; return; }
    st.ids = st.ids.map((id) => (id === t.inn ? t.out : id));
    if (st.cap === t.inn) st.cap = t.out; if (st.vc === t.inn) st.vc = t.out;
    st.xf.splice(i, 1); GWE.sel = null; GWE.msg = ""; gwSave();
  }

  // =====================================================================================
  // Analyst model (see CLAUDE.md): a clear decision, the evidence, and the main uncertainty.
  // =====================================================================================

  // ---- Minutes and lineup security for the next gameweek's match ----
  // From the last 5 team matches (FPL match history), blended with the season rate (worth 2 matches)
  // and scaled by FPL's chance of playing. A start is counted at 50+ minutes (a half-time sub plays 45).
  // pAbsent: doesn't play at all (a legal auto-sub can cover). pCameo: comes off the bench (cover is lost).
  // ---- Midweek matches (Champions League, Europa League, Conference League, EFL Cup, FA Cup) ----
  // /api/midweek (ESPN) lists each Premier League club's matches since the last deadline, with every player's role.
  // mwInfo(e) matches a player by club and surname; mwStartEffect() turns it into a start-chance adjustment
  // (an Assumption until the learning loop has checked it: NCAL.mw).
  let MW = null;
  async function loadMidweek() {
    if (D.source !== "live" || MW) return;
    const j = await fetch("api/midweek", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (!j || !j.matches) { MW = { byId: {}, clubs: {}, pending: [] }; return; }
    const nn = (x) => String(x || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z ]/g, " ").trim();
    const byId = {}, clubs = {};
    j.matches.forEach((m) => {
      const ts = m.teams.map((n) => oddsTeamId(n));
      ts.forEach((tid, i) => {
        if (!tid) return;
        const opp = m.teams[1 - i], when = Date.parse(m.date);
        (clubs[tid] ||= []).push({ comp: m.comp, opp, date: when, score: m.score });
        const roster = m.players.filter((p) => oddsTeamId(p.team) === tid);
        Object.values(E).filter((e) => e.team === tid).forEach((e) => {
          // FPL names can be multi-part ("dos Santos Magalhães") or a first name ("Gabriel"); ESPN uses "Gabriel Magalhães"
          const sn = nn(e.second_name), wn = nn(e.web_name), fn = nn(e.first_name), lastTok = sn.split(" ").pop();
          const keys = [sn, lastTok, wn].filter((k) => k.length >= 3);
          const p = roster.find((x) => { const full = nn(x.name), last = nn(x.last);
            return keys.some((k) => last === k || full.endsWith(" " + k) || full === k || last.endsWith(" " + k)) || (wn.length >= 3 && (full.startsWith(wn + " ") && (full.includes(lastTok) || wn === fn.split(" ")[0]))); });
          const rec = { comp: m.comp, opp, date: when, inSquad: !!p, started: !!(p && p.started), subIn: !!(p && p.subIn), min: p ? p.min : 0, pos: p && p.pos && p.pos !== "SUB" ? p.pos : "" };
          if (!byId[e.id] || byId[e.id].date < when) byId[e.id] = rec;
        });
      });
    });
    MW = { byId, clubs, pending: j.pending || [], fetched: j.fetched };
  }
  function mwInfo(e) {
    const m = MW && MW.byId[e.id]; if (!m) return null;
    const fx = D.fixtures.find((f) => f[1] === gwNext && (f[2] === e.team || f[3] === e.team));
    const ko = fx && fx[6] ? Date.parse(fx[6]) : null; if (!ko || m.date > ko) return null;
    const gap = Math.round((ko - m.date) / 864e5);
    const kind = !m.inSquad ? "mw-out" : m.started && m.min >= 75 ? "mw-full" : m.started ? "mw-part" : m.subIn ? "mw-sub" : "mw-unused";
    return { ...m, gap, kind };
  }
  // Returns { a, f, boost, note } for minutesProfile: a new availability floor, a start multiplier and a pull towards starting.
  function mwStartEffect(e, a, rStart) {
    const m = mwInfo(e); if (!m) return null;
    const day = new Date(m.date).toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "short" });
    const vs = `v ${m.opp} (${m.comp}, ${day})`, flagged = e.status === "d" || (e.chance_of_playing_next_round != null && e.chance_of_playing_next_round < 100);
    const kk = flagged && m.min >= 45 ? "mw-fit" : m.kind, A1 = (NCAL && NCAL.mw && NCAL.mw[kk]) || { n: 0, pred: 0, started: 0 }, A2 = MWL[kk] || { n: 0, pred: 0, started: 0 };
    const L = { n: A1.n + A2.n, pred: A1.pred + A2.pred, started: A1.started + A2.started };
    const learned = L && L.n >= 8 ? Math.max(0.8, Math.min(1.2, 1 + (L.n / (L.n + 15)) * (L.started / L.n - L.pred / L.n))) : 1;
    let r = { a, f: 1, boost: 0, kind: m.kind, note: "" };
    if (flagged && m.min >= 45) r = { ...r, a: Math.max(a, 0.9), kind: "mw-fit", note: `Played ${m.min}' ${vs} despite his flag, so he looks fit.` };
    else if (m.kind === "mw-full") r = { ...r, f: m.gap <= 3 ? 0.85 : m.gap === 4 ? 0.93 : 0.97, note: `Played ${m.min}' ${vs}; GW${gwNext} is ${m.gap} day${m.gap === 1 ? "" : "s"} later${m.gap <= 3 ? ", so real rotation risk" : m.gap === 4 ? ", some rotation risk" : ", so only a small rotation risk"}.` };
    else if (m.kind === "mw-part") r = { ...r, f: 0.97, note: `Started ${vs} but came off after ${m.min}', with his minutes possibly managed for the weekend.` };
    else if (m.kind === "mw-sub") r = { ...r, boost: rStart >= 0.6 ? 0.25 : 0, note: `Came off the bench ${vs} (${m.min}'), ${rStart >= 0.6 ? "which suggests he was saved for the weekend" : "in line with his role"}.` };
    else if (m.kind === "mw-unused") r = { ...r, boost: rStart >= 0.6 && !flagged ? 0.3 : 0, note: `An unused substitute ${vs}${rStart >= 0.6 && !flagged ? ", which looks like rest for the weekend" : ""}.` };
    else if (m.kind === "mw-out") r = { ...r, note: `Not in the squad ${vs}${flagged || e.status !== "a" ? ", in line with his flag" : ", rested or a knock; check the press conference"}.` };
    // Rotation swap: who played instead? A same-position team-mate who played 60'+ while he was rested points to a
    // weekend start for him; the reverse (he played the full game, a regular rival was rested) points the other way.
    const gpT = teamPlayed(e.team) || 1;
    const mates = Object.values(E).filter((x) => x.team === e.team && x.element_type === e.element_type && x.id !== e.id && MW.byId[x.id] && MW.byId[x.id].date === m.date);
    const fit = !flagged && e.status === "a";
    if (["mw-unused", "mw-sub", "mw-out"].includes(m.kind) && fit && rStart >= 0.5 && (m.kind !== "mw-sub" || m.min < 30)) {
      const stood = mates.filter((x) => MW.byId[x.id].started && MW.byId[x.id].min >= 60 && x.starts <= e.starts).sort((a, b) => MW.byId[b.id].min - MW.byId[a.id].min)[0];
      const POSW = { G: "goalkeeper", "CD-L": "centre-back", "CD-R": "centre-back", CD: "centre-back", LB: "left-back", RB: "right-back", LWB: "left wing-back", RWB: "right wing-back", DM: "defensive midfield", CM: "central midfield", LM: "left midfield", RM: "right midfield", AM: "attacking midfield", "AM-L": "left wing", "AM-R": "right wing", F: "up front", CF: "up front" };
      if (stood) { const sp = POSW[MW.byId[stood.id].pos]; r = { ...r, boost: m.kind === "mw-out" ? 0.3 : 0.5, kind: "mw-swap", note: `Rested ${vs} while ${esc(stood.web_name)} (${stood.starts} Premier League start${stood.starts === 1 ? "" : "s"} to his ${e.starts}) played ${MW.byId[stood.id].min}'${sp ? ` at ${sp}` : ""} in his place, which points to him starting at the weekend.` }; }
    }
    if (m.kind === "mw-full") {
      const restedReg = mates.filter((x) => { const y = MW.byId[x.id]; return (!y.inSquad || (!y.started && y.min < 30)) && x.status === "a" && x.starts / gpT >= 0.6; })[0];
      if (restedReg) r = { ...r, f: r.f * 0.95, kind: "mw-swapped", note: r.note + ` ${esc(restedReg.web_name)}, a regular starter in his position group, was rested; if they play the same role, he could come back in.` };
    }
    r.learned = learned;
    return r;
  }
  function minutesProfile(e) {
    const nt = noteOf(e.id);
    const ntE = noteEffect(e);
    const a = e.status === "s" ? 0 : Math.min(ntE.aCap, Math.max(availability(e), e.status === "a" || e.status === "d" ? ntE.aFloor : 0));
    const gp = teamPlayed(e.team) || 1;
    const sStart = Math.min(1, e.starts / gp), s70 = Math.min(sStart, sStart * Math.min(1, e.minutes / Math.max(1, e.starts * 80)));
    const s60 = (sStart + s70) / 2, sApp = Math.min(1, sStart + 0.12);
    const h = (histOf(e.id) || []).slice().sort((x, y) => y[0] - x[0]).slice(0, 5);
    const n = h.length, st = h.filter((x) => x[1] >= 50).length, f70 = h.filter((x) => x[1] >= 70).length, f60 = h.filter((x) => x[1] >= 60).length;
    const app = h.filter((x) => x[1] > 0).length;
    const cameo = h.filter((x) => x[1] > 0 && x[1] < 30).length, off = h.filter((x) => x[1] >= 50 && x[1] < 70).length, dnp = h.filter((x) => x[1] === 0).length;
    const hasFx = (teamFx[e.team][gwNext] || []).length > 0;
    const blend = (k, s) => (k + 2 * s) / (n + 2);
    const rStart = Math.min(1, blend(st, sStart) * ntE.start * (CAL && CAL.start ? CAL.start : 1)), rPlay = Math.max(rStart, blend(app, sApp));
    // midweek matches: rotation risk after a full game, a rest that points to a weekend start, a flagged player who played
    const mwE = hasFx ? mwStartEffect(e, a, rStart) : null, aM = mwE ? mwE.a : a;
    const mwAdj = (p) => (mwE ? Math.min(aM, (p + (aM - p) * mwE.boost) * mwE.f * mwE.learned) : p);
    const pStart = hasFx ? mwAdj(aM * rStart) : 0, p70 = hasFx ? Math.min(pStart, mwAdj(aM * blend(f70, s70))) : 0, p60 = hasFx ? Math.min(pStart, mwAdj(aM * blend(f60, s60))) : 0;
    const pPlay = hasFx ? Math.max(pStart, mwAdj(aM * rPlay)) : 0, pCameo = Math.max(0, pPlay - pStart), pAbsent = hasFx ? 1 - pPlay : 1;
    const startMins = h.filter((x) => x[1] >= 50).map((x) => x[1]);
    const xMinsIfStart = startMins.length ? startMins.reduce((s, m) => s + m, 0) / startMins.length : Math.min(90, e.starts ? e.minutes / e.starts : 0);
    // Genuinely playable (the 14-of-15 rule): fit, not flagged, an established starter, not a cameo player.
    const playable = a === 1 && e.status === "a" && rStart >= 0.7 && (rPlay - rStart) < 0.25;
    const label = !hasFx ? `No GW${gwNext} match` : pStart >= 0.85 ? "Nailed" : pStart >= 0.65 ? "Likely starter" : pStart >= 0.4 ? "Rotation risk" : "Unlikely to start";
    const gws = h.length ? `GW${h[h.length - 1][0]}–${h[0][0]}` : "";
    const pattern = n ? `Started ${st} of his last ${n} (${gws})${f70 < st ? `, ${st - f70 === 1 ? "once" : st - f70 + " times"} taken off before 70'` : ""}${cameo ? `, ${cameo} cameo${cameo > 1 ? "s" : ""} under 30'` : ""}${dnp ? `, ${dnp} unused` : ""}` : `${e.starts} starts in ${gp} team matches this season`;
    const out = { pStart, p60, p70, pPlay, pCameo, pAbsent, xMinsIfStart, playable, rStart, hasFx, label, n, st, f70, cameo, off, dnp, pattern, mins: h.slice().reverse().map((x) => `GW${x[0]} ${x[1]}'`), a: aM, mw: mwE,
      rPlay, r60: Math.min(rPlay, blend(f60, s60)), xMins: rStart * xMinsIfStart + (rPlay - rStart) * 20 };
    // Exp-M v0.1 (live from GW15; rollback MIN_LIVE in 13-model-plus.js): the BL-2 minutes model replaces the numbers;
    // availability, midweek effects and notes are applied the same way.
    const x = MINX() ? minExpRaw(e) : null;
    if (x) {
      const rS = Math.min(1, x.pS * ntE.start), rB = Math.min(1 - rS, x.pB), r60 = rS * x.q60 + rB * x.b60, r80 = rS * x.q80 + rB * x.b60 * 0.5, r70 = (r60 + r80) / 2;
      out.rStart = rS; out.rPlay = rS + rB; out.r60 = r60; out.xMinsIfStart = x.mS; out.xMinsIfSub = x.mB; out.xMins = rS * x.mS + rB * x.mB;
      out.pStart = hasFx ? mwAdj(aM * rS) : 0; out.pPlay = hasFx ? Math.max(out.pStart, mwAdj(aM * (rS + rB))) : 0;
      out.pSub = Math.max(0, out.pPlay - out.pStart); out.pCameo = out.pSub; out.pAbsent = hasFx ? 1 - out.pPlay : 1;
      const k = rS > 0 ? out.pStart / rS : 0; out.p60 = hasFx ? Math.min(out.pPlay, r60 * (rS > 0 ? k : aM)) : 0; out.p80 = hasFx ? Math.min(out.p60, r80 * (rS > 0 ? k : aM)) : 0; out.p70 = hasFx ? Math.min(out.p60, r70 * (rS > 0 ? k : aM)) : 0;
      out.label = !hasFx ? `No GW${gwNext} match` : out.pStart >= 0.85 ? "Nailed" : out.pStart >= 0.65 ? "Likely starter" : out.pStart >= 0.4 ? "Rotation risk" : "Unlikely to start";
      out.playable = a === 1 && e.status === "a" && rS >= 0.7 && rB < 0.25; out.exp = MIN_VER;
    }
    return out;
  }
  const confCls = (p) => (p >= 0.85 ? "ok" : p >= 0.65 ? "" : p >= 0.4 ? "sev2" : "sev3");
  // Momentum and fixture: a player who returned in his last match and has an easy next fixture is kept
  // this gameweek rather than sold; the sale is revisited after the gameweek (the owner's rule).
  function momentum(e) {
    const h = histOf(e.id); if (!h || !h.length) return { hold: false };
    const r = Math.max(...h.map((x) => x[0])), last = h.filter((x) => x[0] === r);
    const sum = (k) => last.reduce((a, x) => a + (x[k] || 0), 0);
    const mins = sum(1), pts = sum(2), g = sum(3), a = sum(4), cs = sum(5);
    const f = (teamFx[e.team][gwNext] || [])[0], o = teamOdds()[e.team];
    const easy = !!f && (f.fdr <= 2 || (!!o && (e.element_type >= 3 ? o.score >= 0.75 : o.cs >= 0.35)));
    const hot = mins >= 45 && (g + a >= 1 || pts >= 8 || (e.element_type <= 2 && cs >= 1 && pts >= 6));
    const ret = [g ? `${g} goal${g > 1 ? "s" : ""}` : "", a ? `${a} assist${a > 1 ? "s" : ""}` : "", e.element_type <= 2 && cs ? "a clean sheet" : ""].filter(Boolean).join(" and ") || `${pts} pts`;
    const fxT = f ? `${fxLabel(f)}${o ? `, ${tShort(e.team)} ${e.element_type >= 3 ? pct(o.score) + " to score" : pct(o.cs) + " clean sheet"}` : ` (FDR ${f.fdr})`}` : "";
    return { hold: hot && easy, hot, easy, gw: r, pts, ret, fxT };
  }
  // The case for selling: recent blanks, the next 3 fixtures and this gameweek's odds (a mirror of momentum()).
  function sellCase(e) {
    const h = histOf(e.id) || [], rounds = [...new Set(h.map((x) => x[0]))].sort((a, b) => b - a).slice(0, 3);
    const byR = rounds.map((r) => { const l = h.filter((x) => x[0] === r); return { r, pts: l.reduce((a, x) => a + (x[2] || 0), 0), ret: l.reduce((a, x) => a + (x[3] || 0) + (x[4] || 0), 0), mins: l.reduce((a, x) => a + x[1], 0) }; });
    const played = byR.filter((x) => x.mins > 0), blanks = played.filter((x) => x.ret === 0 && x.pts <= 3);
    const fx3 = [0, 1, 2].map((k) => (teamFx[e.team][gwNext + k] || [])[0]).filter(Boolean);
    const hard = fx3.filter((f) => f.fdr >= 4).length, avgF = fx3.length ? fx3.reduce((a, f) => a + f.fdr, 0) / fx3.length : 0;
    const TO = teamOdds(), o = TO[e.team], f0 = fx3[0], opp = f0 && TO[f0.opp];
    const bits = [];
    if (played.length >= 2 && blanks.length === played.length) bits.push(`blanked in his last ${played.length} (${byR.slice().reverse().map((x) => `GW${x.r} ${x.pts}`).join(", ")} pts)`);
    else if (blanks.length >= 2) bits.push(`${blanks.length} blanks in his last ${played.length}`);
    if (fx3.length && (hard >= 2 || avgF >= 3.7)) bits.push(`tough run: ${fx3.map((f) => `${fxLabel(f)} (FDR ${f.fdr})`).join(", ")}`);
    if (o && f0) bits.push(e.element_type <= 2 ? `GW${gwNext} odds: ${tShort(e.team)} ${pct(o.win)} to win and only ${pct(o.cs)} to keep a clean sheet; ${tShort(f0.opp)} ${pct(opp ? opp.score : 0)} to score` : `GW${gwNext} odds: ${tShort(e.team)} ${pct(o.win)} to win and ${pct(o.score)} to score; ${tShort(f0.opp)} ${pct(opp ? opp.cs : 0)} to keep a clean sheet`);
    return { cold: blanks.length >= 2 && (hard >= 2 || avgF >= 3.7), txt: bits.join("; ") };
  }
  // Last match: spots a sudden change in role or minutes (a cameo, a benching) that an average hides.
  const lastMatch = (e) => { const h = histOf(e.id); if (!h || !h.length) return null; const r = Math.max(...h.map((x) => x[0])); return { gw: r, mins: h.filter((x) => x[0] === r).reduce((a, x) => a + x[1], 0) }; };
  // A player worth buying must be fit, an established starter, and not have dropped out of the side last time.
  function buySecure(e) {
    const mp = minutesProfile(e), lm = lastMatch(e);
    const why = hasTag(e.id, "avoid") ? "your note says avoid" : mp.a < 1 ? `flagged (${pct(mp.a)} to play${e.news ? ": " + esc(e.news) : ""})` : lm && lm.mins < 45 ? `only ${lm.mins}' in GW${lm.gw}${lm.mins ? "" : " (unused)"}, a possible rotation or role change` : mp.rStart < stratNailed() ? `not a regular starter (${pct(mp.rStart)} of matches)` : "";
    return { ok: !why, why, mp, lm };
  }
  const minsLine = (s) => (s.lm ? `started ${s.mp.st} of his last ${s.mp.n}, ${s.lm.mins}' in GW${s.lm.gw}` : `starts ${pct(s.mp.rStart)} of matches`);
  // Fetch match histories for the strongest buy options, so the last-match check can run on them.
  async function prefetchBuyPool(per = 12) {
    if (D.source !== "live") return;
    const TO = teamOdds();
    const ids = [1, 2, 3, 4].flatMap((t) => Object.values(E).filter((e) => e.element_type === t && isFit(e) && e.minutes >= minMins()).sort((a, b) => expertScore(b, 5, TO) - expertScore(a, 5, TO)).slice(0, per).map((e) => e.id));
    await fetchSumm(ids);
  }
  const newsDate = (e) => (e.news_added ? new Date(e.news_added).toLocaleString("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
  const ukTime = (t) => (t ? new Date(t).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
  // Non-penalty xG per 90: FPL's xG includes penalties, so the first-choice taker loses ~0.76 xG per
  // penalty; teams win about 0.11 a match (an estimate, labelled as such).
  const npxg90 = (e) => Math.max(0, (+e.expected_goals_per_90 || 0) - (e.penalties_order === 1 ? 0.76 * 0.11 : 0));
  // Haul potential: chance of 2+ attacking returns, or for defenders and keepers a clean sheet plus a return.
  function haulChance(e) {
    const TO = gwTO(), sc = scoreChance(e, TO); if (!sc) return 0;
    const mp = minutesProfile(e), share = Math.min(1, mp.xMinsIfStart / 90) * mp.pStart;
    const xg = (+e.expected_goals_per_90 || 0) * share, tf = xg > 0.01 ? sc.lam / xg : 1;
    const lam = sc.lam + (+e.expected_assists_per_90 || 0) * share * tf;
    if (e.element_type <= 2) { const cs = (TO[e.team] || {}).cs || 0.25; return cs * mp.p60 * (1 - Math.exp(-lam)); }
    return poisAtLeast(lam, 2);
  }
  // Mini-league context: how much risk to take when the xP trade-off is small.
  function leagueCtx() {
    const sorted = [...members].sort((a, b) => a.rank - b.rank), meR = sorted.find((x) => x.entry === me);
    if (!meR) return { stance: "balanced", text: "" };
    const lead = sorted[0], second = sorted[1];
    const gap = meR.rank === 1 ? meR.total - (second ? second.total : 0) : lead.total - meR.total;
    const left = 38 - gwCur;
    const stance = meR.rank === 1 ? (gap >= 25 ? "protect" : "balanced") : gap > Math.max(25, left * 2.5) ? "chase" : "balanced";
    const text = meR.rank === 1 ? `You lead ${esc(D.league.name)} by ${gap} pts with ${left} gameweeks left: ${stance === "protect" ? "protect it. When two options are within about 0.5 xP, take the one more of the league owns" : "keep maximising xP"}.`
      : `You're ${ordinal(meR.rank)} of ${sorted.length} in ${esc(D.league.name)}, ${gap} pts behind ${esc(lead.player_name)} with ${left} gameweeks left: ${stance === "chase" ? "chase. When two options are within about 0.5 xP, take the one fewer of the league owns" : "keep maximising xP; differentials only when the cost is tiny"}.`;
    return { stance, text, rank: meR.rank, gap, n: sorted.length };
  }
  const lgOwnTxt = (id) => `${Math.round((own[id] || 0) * 100)}% of the league own${capCount[id] ? `, ${capCount[id]} captained him in GW${gwCur}` : ""}`;
  // The 14-of-15 rule.
  function squadHealth(ids) {
    const rows = ids.map((id) => ({ id, mp: minutesProfile(E[id]) }));
    const bad = rows.filter((r) => !r.mp.playable);
    return { n: rows.length - bad.length, bad };
  }
  const whyNot = (e, mp) => e.status === "s" ? "suspended" : mp.a === 0 ? "ruled out" : mp.a < 1 ? `flagged (${pct(mp.a)} to play)` : e.element_type === 1 && mp.rStart < 0.3 ? "backup keeper" : mp.rStart < 0.7 ? `not a regular starter (${pct(mp.rStart)} start rate)` : "usually a cameo";

  // The "Why?" panel: the stats and odds behind a call, each labelled by source.
  function whyHTML(list) {
    const TO = gwTO();
    const row = (e) => {
      const mp = minutesProfile(e), sc = scoreChance(e, TO), o = TO[e.team], t = e.element_type;
      const f = (teamFx[e.team][gwNext] || []).map(fxLabel).join(", ") || "no fixture";
      const bits = [
        `GW${gwNext}: ${f}`,
        `<b>Layers</b> ${layerTxt(e)} <i>(projection)</i>`,
        `<b>Minutes</b> ${pct(mp.pStart)} to start, ${pct(mp.p60)} 60+, ${pct(mp.p70)} 70+, ${pct(mp.pCameo)} cameo, about ${Math.round(mp.xMinsIfStart)}' when he starts <i>(projection)</i>`,
        mp.mins.length ? `Recent minutes: ${mp.mins.join(", ")} <i>(FPL)</i>` : "",
        t >= 2 ? `<b>Threat</b> npxG ${npxg90(e).toFixed(2)}/90${e.penalties_order === 1 ? " (est., excl. pens)" : ""}, xA ${(+e.expected_assists_per_90 || 0).toFixed(2)}/90 over ${fmt(e.minutes)}' <i>(Opta via FPL)</i>` : `Saves ${(+e.saves_per_90 || 0).toFixed(1)}/90 <i>(FPL)</i>`,
        sc && t >= 2 ? `Anytime scorer ${pct(sc.p)}, haul chance ${pct(haulChance(e))} <i>(projection)</i>` : "",
        o ? `<b>Team</b> ${tShort(e.team)} ${pct(o.score)} to score, ${pct(o.cs)} clean sheet <i>(bookmakers, margin removed${FA.odds && FA.odds.fetched ? `, ${ukTime(FA.odds.fetched)}` : ""})</i>` : `<b>Team</b> no odds yet: FDR ${(teamFx[e.team][gwNext] || [])[0]?.fdr ?? "–"} used <i>(assumption)</i>`,
        t >= 2 ? `Defcon ${(+e.defensive_contribution_per_90 || 0).toFixed(1)}/90 (${pct(poisAtLeast(+e.defensive_contribution_per_90 || 0, t === 2 ? 10 : 12))} of games hit the bonus)` : "",
        e.minutes ? `BPS ${((e.bps / e.minutes) * 90).toFixed(1)}/90` : "",
        e.penalties_order === 1 ? "On penalties <i>(FPL set-piece notes)</i>" : e.penalties_order === 2 ? "Second on penalties" : "",
        e.corners_and_indirect_freekicks_order === 1 || e.direct_freekicks_order === 1 ? `Set pieces: ${[e.corners_and_indirect_freekicks_order === 1 ? "corners" : "", e.direct_freekicks_order === 1 ? "direct free kicks" : ""].filter(Boolean).join(", ")}` : "",
        `League: ${lgOwnTxt(e.id)} <i>(GW${gwCur} picks)</i>`,
        noteOf(e.id) ? `<b>${noteTxt(e.id)}</b> <i>(your judgement)</i>` : "",
        e.news ? `<b>FPL news</b>: ${esc(e.news)}${e.news_added ? ` (updated ${newsDate(e)})` : ""} <i>(fact)</i>` : "",
      ].filter(Boolean);
      return `<div class="why-p"><strong>${esc(e.web_name)}</strong><ul>${bits.map((b) => `<li>${b}</li>`).join("")}</ul></div>`;
    };
    return `<details class="why"><summary>Why?</summary><div class="why-b">${list.map(row).join("")}</div></details>`;
  }

  // Best legal XI from a 15-man squad: best keeper plus the best 10 outfielders within 3–5 DEF, 2–5 MID, 1–3 FWD.
  function bestXI(ids, f = gp1) {
    const gks = ids.filter((id) => E[id].element_type === 1).sort((a, b) => f(E[b]) - f(E[a]));
    const out = ids.filter((id) => E[id].element_type > 1);
    let best = null;
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) for (let k = j + 1; k < out.length; k++) {
      const xi = out.filter((_, x) => x !== i && x !== j && x !== k);
      const cnt = { 2: 0, 3: 0, 4: 0 }; xi.forEach((id) => cnt[E[id].element_type]++);
      if ([2, 3, 4].some((t) => cnt[t] < FORM_LIM[t][0] || cnt[t] > FORM_LIM[t][1])) continue;
      const sum = xi.reduce((a, id) => a + f(E[id]), 0);
      if (!best || sum > best.sum) best = { xi, sum, cnt };
    }
    const xi = [gks[0], ...best.xi];
    return { ids: xi, sum: best.sum + f(E[gks[0]]), formation: `${best.cnt[2]}-${best.cnt[3]}-${best.cnt[4]}`, gkBench: gks[1], bench: out.filter((id) => !best.xi.includes(id)) };
  }
  // Who actually comes on if a starter doesn't play: first bench outfielder (in order) who plays and keeps a legal formation.
  function autoSub(st, outId, playsP = 0.5) {
    const e = E[outId];
    if (e.element_type === 1) { const g = st.ids[11]; return g && minutesProfile(E[g]).pPlay >= playsP ? g : null; }
    const xi = st.ids.slice(0, 11).filter((id) => id !== outId);
    for (const id of st.ids.slice(12)) {
      if (minutesProfile(E[id]).pPlay < playsP) continue;
      const cnt = { 2: 0, 3: 0, 4: 0 }; [...xi, id].forEach((x) => E[x].element_type > 1 && cnt[E[x].element_type]++);
      if (cnt[2] >= 3 && cnt[3] >= 2 && cnt[4] >= 1) return id;
    }
    return null;
  }
  const sameMatch = (a, b) => { const fa = (teamFx[E[a].team][gwNext] || [])[0], fb = (teamFx[E[b].team][gwNext] || [])[0]; return !!fa && !!fb && (E[a].team === E[b].team || fa.opp === E[b].team); };

  // Recommendations for the team as edited. Every item: a decision (t), the evidence (d), the main
  // uncertainty (unc) and a label (lab: Fact / Projection / Assumption). Each must pass one test:
  // would it change your XI, captain, vice, bench order, transfers or chip before the deadline?
  function gwAdvice(st) {
    const TO = gwTO(), out = [], L = leagueCtx();
    const xiIds = st.ids.slice(0, 11), benchIds = st.ids.slice(11);
    const P = (id) => gp1(E[id]), MP = (id) => minutesProfile(E[id]), nm = (id) => esc(E[id].web_name);
    const fmt1 = (v) => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(1);
    const list = (a) => (a.length > 1 ? a.slice(0, -1).join(", ") + " and " + a[a.length - 1] : a[0]);
    const routes = (id) => { const e = E[id], t = e.element_type, o = TO[e.team] || {}; return t <= 2 ? `clean sheet ${pct(o.cs ?? 0)}${t === 2 ? `, defcon ${pct(poisAtLeast(+e.defensive_contribution_per_90 || 0, 10))}` : ""}` : `scores ${pct((scoreChance(e, TO) || {}).p || 0)}, xA ${(+e.expected_assists_per_90 || 0).toFixed(2)}/90${e.penalties_order === 1 ? ", pens" : ""}`; };

    // 1. Best XI
    const bx = bestXI(st.ids), cur = xiIds.reduce((a, id) => a + P(id), 0), gain = bx.sum - cur;
    const ins = bx.ids.filter((id) => !xiIds.includes(id)).sort((a, b) => P(b) - P(a)), outs = xiIds.filter((id) => !bx.ids.includes(id)).sort((a, b) => P(a) - P(b));
    const curCnt = { 2: 0, 3: 0, 4: 0 }; xiIds.forEach((id) => E[id].element_type > 1 && curCnt[E[id].element_type]++);
    const curForm = `${curCnt[2]}-${curCnt[3]}-${curCnt[4]}`;
    if (!ins.length || gain < 0.05) {
      const weakest = [...xiIds].filter((id) => E[id].element_type > 1).sort((a, b) => P(a) - P(b))[0];
      out.push({ sec: "xi", k: "good", lab: "Projection", t: `Keep your XI (${curForm})`, d: `It's the strongest legal XI from your squad: ${cur.toFixed(1)} xP before the captain.`, unc: weakest ? `${nm(weakest)} is your weakest starter (${P(weakest).toFixed(1)} xP, ${pct(MP(weakest).pStart)} to start): check team news.` : "" });
    } else {
      const close = gain < 0.5;
      const left = [...outs], rest = [], pairs = [];
      ins.forEach((id) => { const k = left.findIndex((o) => E[o].element_type === E[id].element_type); if (k >= 0) pairs.push([left.splice(k, 1)[0], id]); else rest.push(id); });
      rest.forEach((id) => { const k = left.findIndex((o) => E[o].element_type > 1); pairs.push([left.splice(k >= 0 ? k : 0, 1)[0], id]); });
      // A close call goes to lineup security (70+ minutes), then routes to points.
      const secure = pairs.map(([o, i]) => (MP(i).p70 >= MP(o).p70 ? i : o));
      out.push({
        sec: "xi", k: close ? "" : "warn", lab: "Projection",
        t: close ? `Close call: start ${list(secure.map(nm))}` : `Start ${list(pairs.map(([, i]) => nm(i)))} instead of ${list(pairs.map(([o]) => nm(o)))}${bx.formation !== curForm ? ` (switch to ${bx.formation})` : ""}`,
        d: close ? `Only ${gain.toFixed(1)} xP separates them, so lineup security decides: ${pairs.map(([o, i]) => `${nm(i)} ${pct(MP(i).p70)} to play 70+ (${routes(i)}) vs ${nm(o)} ${pct(MP(o).p70)} (${routes(o)})`).join("; ")}.`
          : `${fmt1(gain)} xP: ${pairs.map(([o, i]) => `${nm(i)} ${P(i).toFixed(1)} vs ${nm(o)} ${P(o).toFixed(1)}`).join(", ")}.`,
        unc: pairs.every(([, i]) => MP(i).pStart >= 0.9) ? `${list(pairs.map(([, i]) => { const o = TO[E[i].team]; return `${nm(i)} ${(teamFx[E[i].team][gwNext] || []).map(fxLabel).join(" + ")}${o ? `: ${tShort(E[i].team)} ${pct(o.score)} to score, ${pct(o.cs)} clean sheet` : ""}`; }))}. The match, not his minutes, is the risk.` : `${list(pairs.map(([, i]) => `${nm(i)}'s minutes (${pct(MP(i).pStart)} to start)`))}. Check the press conferences before the deadline.`,
        pairs, jw: { y: "xi", pairs, close: close ? 1 : 0 }, why: whyHTML(pairs.flat().map((id) => E[id])), act: { a: "bestxi", l: close ? "Apply" : "Apply best XI" },
      });
    }

    // 2. Captain and vice
    const capBoost = (id) => (hasTag(id, "captain") ? 1.15 : 1);
    const capC = xiIds.map((id) => ({ id, p: P(id), mp: MP(id), sc: scoreChance(E[id], TO), haul: haulChance(E[id]) })).filter((x) => x.mp.pStart >= 0.6).sort((a, b) => b.p * capBoost(b.id) - a.p * capBoost(a.id));
    if (capC.length >= 2) {
      // Close calls: every option within the band of the best xP is compared, not just the top two. Captaincy
      // doubles the score, so haul chance counts; the mini-league decides the rest (chasing favours a low league
      // captaincy EO, protecting a high one). Outside the band, the best xP wins.
      const capEO = (id) => Math.min(1, (own[id] || 0) + (capCount[id] || 0) / (D._n || 1));
      const band = Math.max(stratDiff(), 0.6), top = capC[0];
      const capScore = (x) => x.p * capBoost(x.id) + capHaulW() * x.haul + (stratDiff() <= 0 ? 0 : L.stance === "chase" ? 0.8 * (1 - capEO(x.id)) : L.stance === "protect" ? 0.8 * capEO(x.id) : 0);
      const close5 = capC.filter((x) => top.p * capBoost(top.id) - x.p * capBoost(x.id) <= band);
      close5.sort((a, b) => capScore(b) - capScore(a));
      let leagueNote = "";
      if (close5.length > 1 && close5[0].id !== top.id) {
        const y = close5[0], x = top;
        leagueNote = ` Close call: ${nm(y.id)} is only ${(x.p - y.p).toFixed(1)} xP behind ${nm(x.id)} but has a higher ceiling (${pct(y.haul)} haul chance vs ${pct(x.haul)}${y.sc && x.sc ? `, ${pct(y.sc.p)} to score vs ${pct(x.sc.p)}` : ""})${stratDiff() > 0 && L.stance === "chase" ? ` and is a differential for you (league captaincy EO ${Math.round(capEO(y.id) * 100)}% vs ${Math.round(capEO(x.id) * 100)}%), which suits chasing` : stratDiff() > 0 && L.stance === "protect" ? `, and more of your league own him` : ""}.`;
      }
      const rest = capC.filter((x) => x.id !== close5[0].id);
      rest.sort((a, b) => (close5.includes(b) - close5.includes(a)) || capScore(b) - capScore(a));
      // when the pick isn't the top xP, compare it with the top xP option
      if (close5[0].id !== top.id) { rest.splice(rest.indexOf(top), 1); rest.unshift(top); }
      capC.splice(0, capC.length, close5[0], ...rest);
      const [c1, c2] = capC, g = c1.p - c2.p, e1 = E[c1.id], e2 = E[c2.id];
      const reasons = [];
      const s1 = c1.sc ? c1.sc.p : 0, s2 = c2.sc ? c2.sc.p : 0;
      if (s1 - s2 >= 0.08) reasons.push([s1 - s2, `more likely to score (${pct(s1)} vs ${pct(s2)})`]);
      const f1 = (teamFx[e1.team][gwNext] || [])[0], f2 = (teamFx[e2.team][gwNext] || [])[0];
      if (f1 && f2 && f2.fdr - f1.fdr >= 1) reasons.push([0.1 * (f2.fdr - f1.fdr), `easier fixture (${fxLabel(f1)} vs ${fxLabel(f2)})`]);
      if ((teamFx[e1.team][gwNext] || []).length > (teamFx[e2.team][gwNext] || []).length) reasons.push([1, "plays twice this gameweek"]);
      if (c1.mp.p70 - c2.mp.p70 >= 0.15) reasons.push([c1.mp.p70 - c2.mp.p70, `more secure minutes (${pct(c1.mp.p70)} vs ${pct(c2.mp.p70)} to play 70+)`]);
      if (e1.penalties_order === 1 && e2.penalties_order !== 1) reasons.push([0.12, "on penalties"]);
      const n1 = npxg90(e1), n2 = npxg90(e2);
      if (n1 - n2 >= 0.1) reasons.push([n1 - n2, `more open-play threat (npxG ${n1.toFixed(2)} vs ${n2.toFixed(2)} per 90)`]);
      const a1 = +e1.expected_assists_per_90 || 0, a2 = +e2.expected_assists_per_90 || 0;
      if (a1 - a2 >= 0.08) reasons.push([a1 - a2, `creates more (xA ${a1.toFixed(2)} vs ${a2.toFixed(2)} per 90)`]);
      const b1 = e1.minutes ? (e1.bps / e1.minutes) * 90 : 0, b2 = e2.minutes ? (e2.bps / e2.minutes) * 90 : 0;
      if (b1 - b2 >= 4) reasons.push([(b1 - b2) / 40, `more bonus potential (BPS ${b1.toFixed(0)} vs ${b2.toFixed(0)} per 90)`]);
      reasons.sort((a, b) => b[0] - a[0]);
      const against = s2 - s1 >= 0.08 ? ` ${E[c2.id].web_name} is likelier to score (${pct(s2)} vs ${pct(s1)}), but ${E[c1.id].web_name} adds more elsewhere.` : "";
      const why1 = g < 0 ? "" : (reasons.length ? reasons.slice(0, 2).map((r) => r[1]).join(" and ") : "better all-round projection") + "." + against;
      // Vice: the most dependable of the next best (85%+ to start), ideally not in the captain's match.
      const vOpts = capC.slice(1, 5).filter((x) => x.mp.pStart >= 0.85).sort((a, b) => (sameMatch(a.id, c1.id) - sameMatch(b.id, c1.id)) || b.p - a.p);
      const vice = vOpts[0] || c2;
      const shared = sameMatch(vice.id, c1.id);
      const close = g < 0.6, isCap = st.cap === c1.id, isVc = st.vc === vice.id;
      out.push({
        sec: "cap", k: isCap && isVc ? "good" : "warn", lab: "Projection", capId: c1.id, vcId: vice.id,
        kn: [[c1.p.toFixed(1), "xP"], c1.sc ? [pct(s1), "to score"] : null, [pct(c1.haul), "haul"], close ? ["Close call", ""] : null],
        capCands: close5.concat(capC.filter((x) => !close5.includes(x)).slice(0, 2)).slice(0, 6).map((x) => ({ id: x.id, p: +x.p.toFixed(2), h: +x.haul.toFixed(3), s: x.sc ? +x.sc.p.toFixed(3) : null, eo: +capEO(x.id).toFixed(3), cb: capBoost(x.id) })), capStance: stratDiff() > 0 ? L.stance : "balanced",
        t: `${isCap ? "Keep" : "Captain"} ${nm(c1.id)}, vice ${nm(vice.id)}${close ? " (close call)" : ""}`,
        d: `${nm(c1.id)} ${c1.p.toFixed(1)} xP vs ${nm(c2.id)} ${c2.p.toFixed(1)} (${g < 0 ? `${(-2 * g).toFixed(1)} less once doubled, the price of the differential` : `${(2 * g).toFixed(1)} once doubled`}). ${g < 0 ? "" : "Main edge: "} ${why1} Captain haul chance ${pct(c1.haul)}; ${lgOwnTxt(c1.id)}.${(() => { try { return leagueForCaptains(close5.length > 1 ? close5 : capC.slice(0, 2), c1.id); } catch (e) { return ""; } })()}${vice.id !== c2.id ? ` Vice ${nm(vice.id)} over ${nm(c2.id)}: ${[!shared && sameMatch(c2.id, c1.id) ? `he plays in a different match (${nm(c2.id)} is in the same game as your captain, so a postponement would hit both)` : "", vice.mp.pStart > c2.mp.pStart + 0.02 ? `more dependable (${pct(vice.mp.pStart)} vs ${pct(c2.mp.pStart)} to start)` : ""].filter(Boolean).join(", and ") || "the more dependable option"}.` : ""}${shared ? ` Note: your vice plays in the same match as your captain, so a postponement would hit both.` : ""}${!isCap && st.cap ? ` You have ${nm(st.cap)} (${P(st.cap).toFixed(1)}).` : ""}${leagueNote}`,
        unc: close ? `It's close: ${nm(c1.id)} ${pct(s1)} to score, ${pct(c1.mp.p70)} for 70+; ${nm(c2.id)} ${pct(s2)} to score, ${pct(c2.mp.p70)} for 70+. A late team-news change would flip it.` : `${nm(c1.id)}'s minutes (${pct(c1.mp.pStart)} to start, ${pct(c1.mp.p70)} for 70+).`,
        why: whyHTML([e1, e2, ...(vice.id !== c2.id ? [E[vice.id]] : [])]), act: isCap && isVc ? null : { a: "cap", id: c1.id, vc: vice.id, l: `Make ${E[c1.id].web_name} captain, ${E[vice.id].web_name} vice` },
      });
      // Higher-upside alternative: worth it only when chasing, or when the cost is tiny.
      const alt = capC.slice(1, 6).filter((x) => x.haul - c1.haul >= 0.04 && c1.p - x.p <= 1.5).sort((a, b) => b.haul - a.haul)[0];
      if (alt) {
        const cost = 2 * (c1.p - alt.p), eoAlt = (capCount[alt.id] || 0) / (D._n || 1), eo1 = (capCount[c1.id] || 0) / (D._n || 1);
        const worth = L.stance === "chase" ? cost <= 1.2 : L.stance === "protect" ? false : cost <= 0.6;
        out.push({ sec: "cap", k: worth ? "warn" : "", lab: "Projection",
          t: `${worth ? "Upside option worth considering" : "Upside option, not worth it now"}: captain ${nm(alt.id)}`,
          d: `Costs about ${cost.toFixed(1)} expected pts vs ${nm(c1.id)}, for a ${pct(alt.haul)} haul chance vs ${pct(c1.haul)}. ${Math.round(eoAlt * 100)}% of the league captained him in GW${gwCur} vs ${Math.round(eo1 * 100)}% for ${nm(c1.id)}. ${L.stance === "chase" ? "You're chasing, so a small cost for a bigger ceiling can pay off." : L.stance === "protect" ? "You're protecting a lead, so take the safer captain." : "Only worth it if you want to take a calculated risk this week."} It pays off if he hauls and ${nm(c1.id)} doesn't.`,
          unc: `Haul chances are projections from xG/xA and odds, so the gap is uncertain.`, why: whyHTML([E[alt.id], e1]), act: worth ? { a: "cap", id: alt.id, vc: c1.id, l: `Captain ${E[alt.id].web_name}` } : null });
      }
    }

    // 3. Risks before the deadline. A likely absence can be covered by an auto-sub; a likely cameo can't.
    const risky = [];
    xiIds.forEach((id) => {
      const e = E[id], mp = MP(id);
      const trig = []; let lab = "Projection";
      if (e.status === "s") { trig.push("Suspended"); lab = "Fact"; }
      else if (mp.a === 0) { trig.push(`Ruled out: ${esc(e.news || "unavailable")}`); lab = "Fact"; }
      else if (mp.a < 1) { trig.push(`${pct(mp.a)} chance of playing: ${esc(e.news)}`); lab = "Fact"; }
      if (!(teamFx[e.team][gwNext] || []).length) { trig.push(`No GW${gwNext} fixture`); lab = "Fact"; }
      const cameoRisk = mp.a > 0 && mp.pCameo >= 0.2 && mp.pCameo > mp.pAbsent;
      if (mp.a > 0 && mp.pStart < 0.75) trig.push(`${mp.pStart >= 0.65 ? "Not nailed" : mp.label}: ${mp.pattern}`);
      else if (mp.a > 0 && mp.p70 < 0.5 && e.element_type > 1) trig.push(`Often off early: ${mp.pattern}`);
      if (!trig.length) return;
      risky.push(id);
      const cover = autoSub(st, id);
      const better = benchIds.filter((b) => E[b].element_type === e.element_type || (E[b].element_type > 2 && e.element_type > 2)).filter((b) => MP(b).pStart >= 0.75).sort((a, b) => P(b) - P(a))[0];
      const act = better && e.element_type > 1 && P(better) >= P(id) - 0.3 ? { a: "swap", id, with: better, l: `Start ${E[better].web_name} instead` } : null;
      const coverTxt = cameoRisk ? ` The bigger risk is a short cameo (${pct(mp.pCameo)}): if he comes on late, he scores 1 pt and your bench can't cover him.` : cover ? ` If he doesn't play (${pct(mp.pAbsent)}), ${nm(cover)} comes on (${P(cover).toFixed(1)} xP).` : " If he doesn't play, nobody on your bench can come on: you'd play with 10.";
      out.push({ sec: "risk", k: mp.pStart < 0.5 || mp.a === 0 ? "bad" : "warn", lab,
        t: act ? `Start ${E[better].web_name} over ${nm(id)}` : `${cameoRisk ? "Cameo risk" : "Minutes risk"}: ${nm(id)}`,
        d: `${pct(mp.pStart)} to start, ${pct(mp.p70)} to play 70+. ${trig.join(". ")}.${coverTxt}${act ? ` ${E[better].web_name} projects ${P(better).toFixed(1)} vs his ${P(id).toFixed(1)}.` : ""}`,
        unc: e.news_added && e.news ? `FPL news last updated ${newsDate(e)}: check the latest press conference.` : `Based on matches up to GW${gwCur}; no injury flag, so it rests on his recent role.`,
        jw: { y: "risk", id, ps: +mp.pStart.toFixed(2), sw: act ? better : null }, why: whyHTML([e, ...(cover ? [E[cover]] : [])]), act });
    });

    // 4. Bench cover and the 14-of-15 rule
    const SH = squadHealth(st.ids);
    out.push({ sec: "bench", k: SH.n >= 14 ? "good" : SH.n >= 13 ? "warn" : "bad", lab: "Projection",
      t: `${SH.n} of 15 genuinely playable${SH.n >= 14 ? "" : `: aim for 14`}`,
      d: SH.bad.length ? `Not reliable cover: ${SH.bad.map((r) => `${nm(r.id)} (${whyNot(E[r.id], r.mp)})`).join(", ")}.${SH.n < 14 ? " Fix the weakest of these with your next transfer (see Players to buy)." : ""}` : "Every player is fit and an established starter.",
      unc: "Start rates come from the last 5 matches; a rotation or injury could change this quickly." });
    risky.filter((id) => E[id].element_type > 1).forEach((id) => {
      const cover = autoSub(st, id); if (!cover) return;
      const c = E[cover], mp = MP(cover), o = TO[c.team];
      const weak = [];
      if (mp.pStart < 0.6) weak.push(`he's a minutes risk himself (${pct(mp.pStart)} to start)`);
      if (c.element_type === 2 && o && o.cs < 0.25 && poisAtLeast(+c.defensive_contribution_per_90 || 0, 10) < 0.2) weak.push(`${tShort(c.team)} are only ${pct(o.cs)} to keep a clean sheet and his defensive contributions are low (${(+c.defensive_contribution_per_90 || 0).toFixed(1)}/90)`);
      if (P(cover) < 2.5) weak.push(`projects only ${P(cover).toFixed(1)} xP`);
      if (weak.length) out.push({ sec: "bench", k: "warn", lab: "Projection", t: `Weak cover for ${nm(id)}: ${nm(cover)} would come on`, d: `Under the formation rules ${nm(cover)} is the first eligible substitute, but ${weak.join(", ")}.`, unc: `Matters only if ${nm(id)} misses out (${pct(MP(id).pAbsent)}).`, jw: { y: "cover", id, cv: cover }, why: whyHTML([E[id], c]) });
    });
    // Bench order: expected points if called on (xP × chance of playing), with the route to points breaking
    // close calls: haul chance, penalties, and a defender facing one of the best attacks (low clean sheet chance).
    const benchV = (id) => { const e = E[id], o = TO[e.team]; return P(id) * MP(id).pPlay + MP(id).pPlay * (2 * haulChance(e) + (e.penalties_order === 1 ? 0.15 : 0) - (e.element_type <= 2 && o && o.cs < 0.3 ? 0.25 : 0)); };
    const outB = benchIds.slice(1), ideal = [...outB].sort((a, b) => benchV(b) - benchV(a));
    // the higher-ceiling alternative for first sub, when it's close
    const ev1 = (id) => P(id) * MP(id).pPlay, upB = outB.filter((id) => E[id].element_type > 1 && id !== ideal[0] && haulChance(E[id]) - haulChance(E[ideal[0]]) >= 0.03 && ev1(ideal[0]) - ev1(id) <= 1.2).sort((a, b) => haulChance(E[b]) - haulChance(E[a]))[0];
    let upItem = null;
    if (upB) {
      const a1 = E[ideal[0]], u = E[upB], o1 = TO[a1.team], cost = ev1(ideal[0]) - ev1(upB);
      upItem = ({ sec: "bench", k: "", lab: "Projection", jw: { y: "upb", id: upB, first: ideal[0] }, t: `Upside bench order: ${nm(upB)} first`, d: `${nm(ideal[0])} is worth ${ev1(ideal[0]).toFixed(1)} expected pts if he's needed, ${nm(upB)} ${ev1(upB).toFixed(1)}, so the model keeps ${nm(ideal[0])} first. ${nm(upB)} has the higher ceiling: ${pct(haulChance(u))} haul chance vs ${pct(haulChance(a1))}${u.penalties_order === 1 ? ", and he's on penalties" : ""}${a1.element_type <= 2 && o1 ? `, while ${tShort(a1.team)} are ${pct(o1.cs)} to keep a clean sheet` : ""}. Putting ${nm(upB)} first costs about ${cost.toFixed(1)} pts on average, and only if a starter misses out.`, unc: "Bench order only matters if a starter doesn't play.", why: whyHTML([u, a1]), act: { a: "bench", ids: [upB, ...outB.filter((x) => x !== upB)], l: `Put ${E[upB].web_name} first` } });
    }
    if (outB.join() !== ideal.join() && benchV(ideal[0]) - benchV(outB[0]) >= 0.5) {
      out.push({ sec: "bench", k: "warn", lab: "Projection", jw: { y: "bench", cur: [...outB], ideal: [...ideal] }, t: `Reorder your bench: ${ideal.map(nm).join(", ")}`, d: `${nm(ideal[0])} is the most valuable substitute (${P(ideal[0]).toFixed(1)} xP, ${pct(MP(ideal[0]).pPlay)} to play) but is ${["first", "second", "third"][outB.indexOf(ideal[0])]} in line. FPL brings substitutes on in bench order.`, unc: "Only matters if a starter misses out.", why: whyHTML(ideal.map((id) => E[id])), act: { a: "bench", ids: ideal, l: "Apply bench order" } });
    } else out.push({ sec: "bench", k: "good", lab: "Projection", ideal: [...ideal], t: "Bench order is right", d: `If a starter misses out, ${(() => { const s = benchIds.slice(1).find((id) => MP(id).pPlay >= 0.5); return s ? `${nm(s)} (${P(s).toFixed(1)} xP) is first in line` : "your bench covers the formation"; })()}.` });
    if (upItem) out.push(upItem);
    if (!out.some((x) => x.sec === "risk")) out.push({ sec: "risk", k: "good", lab: "Projection", t: "No minutes or availability risks in your XI", d: "Every starter is fit, has a fixture and has been starting regularly.", unc: `Team news from the press conferences before the GW${gwNext} deadline.` });

    out.push(...gwBuys(st), ...gwChips(st));
    // Your notes, shown on every recommendation they touch
    out.forEach((x) => { const ids = [...(x.pairs ? x.pairs.flat() : []), x.capId, x.vcId, x.hold, x.act && x.act.out, x.act && x.act.inn, x.act && x.act.id, x.act && x.act.with]; const nl = noteLine(ids.filter(Boolean)); if (nl) x.noteHTML = nl; });
    return out;
  }

  // ---- Transfers: roll vs the strongest move or sequence, valued on your best XI over 5 gameweeks ----
  function gwBuys(st) {
    const B = GWE.base, c = gwCalc(st), key = st.ids.join() + "|" + c.bank + "|" + c.n;
    if (GWE.buys && GWE.buys.key === key) return GWE.buys.out;
    const TO = gwTO(), nm = (e) => esc(e.web_name), fmt1 = (v) => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(1);
    const ftLeft = B.unlimited ? 15 : Math.max(0, B.ft - c.n);
    const sellFor = (id) => (st.xf.some((t) => t.inn === id) ? E[id].now_cost : B.sell[id] ?? E[id].now_cost);
    // Rolling a free transfer keeps flexibility for next week (up to 5 can be saved). Valued at ~1.5 pts
    // while you hold fewer than 4, ~0.5 at 4 and nothing at 5 (an assumption, labelled as such).
    const rollValue = (B.unlimited ? 0 : ftLeft >= 5 ? 0 : ftLeft === 4 ? 0.5 : 1.5) * stratRoll() * xferRollF(); // learned from past transfer advice
    const sh0 = squadHealth(st.ids).n;
    let bank = c.bank, cur = [...st.ids]; const tc = {}; cur.forEach((id) => (tc[E[id].team] = (tc[E[id].team] || 0) + 1));
    // Free Hit week: the squad returns next gameweek, so every move is free and judged on this gameweek alone.
    const FH = !!B.fh;
    const xi5 = FH ? (ids) => bestXI(ids, gp1).sum : (ids) => bestXI(ids, gp5).sum, xi1 = (ids) => bestXI(ids, gp1).sum;
    const cands = (type, budget, sq, tc2, team) => { const l = candidates(type, budget, sq, tc2, team, TO, new Set()); return FH ? l.sort((a, b) => gp1(b.e) - gp1(a.e)).slice(0, 8) : l.slice(0, 6); };
    let picks = [];
    const held = {}, noteHeld = new Set();
    const comparison = TRANSFER_SEARCH_ENABLED && !B.unlimited
      ? seqSearch(cur, bank, ftLeft, sellFor, 0, 2, true)
      : null;
    // With the comparison enabled, this legacy loop only supplies the Keep cards.
    for (let round = 0; round <= (FH ? 8 : Math.min(ftLeft, 4)); round++) {
      const base5 = xi5(cur), sh = squadHealth(cur).n; let best = null;
      cur.forEach((id, slot) => {
        const e = E[id]; if (e.element_type === 1 && slot === 11 && availability(e) > 0) return; // backup keeper
        if (hasTag(id, "hold")) { if (round === 0) noteHeld.add(id); return; }
        const budget = bank + sellFor(id), mo = momentum(e);
        const tgt = Object.keys(NOTES).map(Number).filter((tid) => hasTag(tid, "target") && E[tid] && E[tid].element_type === e.element_type && !cur.includes(tid) && E[tid].now_cost <= budget && ((tc[E[tid].team] || 0) - (E[tid].team === e.team ? 1 : 0)) < 3 && buySecure(E[tid]).ok).map((tid) => ({ e: E[tid] }));
        const cl = cands(e.element_type, budget, new Set(cur), tc, e.team);
        [...cl, ...tgt.filter((t) => !cl.some((c) => c.e.id === t.e.id))].forEach((cd) => {
          const nid = cur.map((x) => (x === id ? cd.e.id : x)), g = xi5(nid) - base5;
          // below 14 playable, restoring a reliable body is worth ~1 pt of cover
          const cover = sh < 14 && !minutesProfile(e).playable && minutesProfile(cd.e).playable ? stratCover() : 0;
          const tb = hasTag(cd.e.id, "target") ? 1.5 : 0; // your buy target gets a nudge
          const m70 = stratMins70() * (1 - minutesProfile(cd.e).p70); // your 70+ minutes priority
          const opt = { out: e, inn: cd.e, gain: g, cover, score: g + cover + tb - m70, budget, nid, slot, mo };
          if (!FH && mo.hold && STR("history") < 4) { if (round === 0 && (!held[e.id] || opt.score > held[e.id].score)) held[e.id] = opt; return; }
          if (!best || g + cover > best.score) best = opt;
        });
      });
      if (comparison || !best) break;
      const free = round < ftLeft;
      if (FH ? best.score < 0.3 : free ? best.score < Math.max(3, rollValue + 1.5) : best.score - 4 < stratHit()) break;
      picks.push({ ...best, g1: xi1(best.nid) - xi1(cur), free, bankAfter: best.budget - best.inn.now_cost, sellP: sellFor(best.out.id) });
      bank = best.budget - best.inn.now_cost; tc[best.out.team]--; tc[best.inn.team] = (tc[best.inn.team] || 0) + 1; cur = best.nid;
      if (!free) break;
    }
    if (comparison) {
      const { move, wait, roll } = comparison;
      const baseline = Math.max(roll.score, wait?.score ?? -Infinity);
      picks = move && move.score > baseline
        ? move.path[0].map((m, i, moves) => ({
            ...m, free: !m.hit, g1: xi1(m.nid) - xi1(i ? moves[i - 1].nid : st.ids),
          }))
        : [];
    }
    const dl = Date.parse(D.events.find((x) => x.id === gwNext)?.deadline || 0), hoursLeft = (dl - Date.now()) / 36e5;
    const horizon = FH ? 1 : comparison?.H ?? 5;
    const res = picks.map((x, i) => {
      const pmI = priceMove(x.inn), pmO = priceMove(x.out);
      const timing = FH ? "Free Hit: your squad and its prices return next gameweek, so price changes don't matter." : pmI.cls === "up" ? `${nm(x.inn)}'s price is rising (${pmI.txt.charAt(0).toLowerCase() + pmI.txt.slice(1)}): buy before the overnight update or pay £0.1m more.`
        : pmO.cls === "down" ? `${nm(x.out)}'s price is falling (${pmO.txt.charAt(0).toLowerCase() + pmO.txt.slice(1)}): sell before it drops.`
        : FH ? "Free Hit: your squad and its prices return next gameweek, so price changes don't matter." : hoursLeft > 30 ? "No price change expected: you can wait for the press conferences before committing." : "Deadline is close: no reason to wait.";
      const sh1 = squadHealth(x.nid).n;
      const sc = sellCase(x.out), why = sc.txt ? ` Why sell ${nm(x.out)}: ${sc.txt}.` : "";
      // League risk: selling a template player (most of the league owns him) loses ground if he hauls.
      const lo = own[x.out.id] || 0, L = leagueCtx();
      const tmpl = lo >= 0.6 ? ` Risk: ${Math.round(lo * 100)}% of your league own ${nm(x.out)}, so if he hauls you lose ground on almost everyone; ${L.stance === "chase" ? `as you're chasing, that's a calculated risk worth taking for the xP gain${sc.cold ? ", and his form and fixtures make it a sound one" : ""}` : L.stance === "protect" ? "as you're protecting a lead, think twice" : "only worth it because the xP gain is clear"}.` : "";
      const freed = x.out.now_cost - x.inn.now_cost >= 25 ? ` It frees £${price(x.sellP - x.inn.now_cost)}m: plan where it goes next week rather than leaving it in the bank.` : "";
      return {
        sec: "buy", k: x.free ? "good" : "warn", lab: "Projection",
        kn: [[fmt1(x.free ? x.gain : x.gain - 4), `xP · ${horizon} GW${horizon === 1 ? "" : "s"}${x.free ? "" : " after −4"}`], [`£${price(x.bankAfter)}m`, "left"], pmI.cls === "up" ? ["Rising", "buy early"] : pmO.cls === "down" ? ["Falling", "sell early"] : null],
        t: `${FH ? "Free Hit punt: " : x.free ? "" : "Worth a −4: "}${FH ? "swap" : "Sell"} ${nm(x.out)}${FH ? " for" : ", buy"} ${nm(x.inn)} (${tShort(x.inn.team)}, £${price(x.inn.now_cost)}m)`,
        d: FH ? `For GW${gwNext} only: your best XI gains ${fmt1(x.gain)} xP${x.slot > 10 ? ` (${nm(x.out)} is on your bench now)` : ""}. ${nm(x.inn)}: ${gp1(x.inn).toFixed(1)} xP, ${pct(minutesProfile(x.inn).pStart)} to start; ${nm(x.out)}: ${gp1(x.out).toFixed(1)} xP. Leaves £${price(x.bankAfter)}m. Your usual squad comes back in GW${gwNext + 1}.` : `${why ? why.trim() + " " : ""}Your best XI gains ${fmt1(x.gain)} xP over ${horizon} gameweek${horizon === 1 ? "" : "s"}${x.free ? "" : ` (${fmt1(x.gain - 4)} after the hit)`} and ${fmt1(x.g1)} in GW${gwNext}${x.slot > 10 ? ` (${nm(x.out)} is on your bench now)` : ""}.${i === 0 && x.free && !comparison ? ` That beats rolling, which is worth about ${rollValue.toFixed(1)} pts of flexibility.` : ""} ${nm(x.out)} sells for £${price(x.sellP)}m (now £${price(x.out.now_cost)}m); leaves £${price(x.bankAfter)}m in the bank.${sh1 !== sh0 ? ` Playable squad ${sh0} → ${sh1} of 15.` : ""}${tmpl}${freed} ${timing}`,
        unc: `${nm(x.inn)}: ${pct(minutesProfile(x.inn).pStart)} to start in GW${gwNext}, next 3 ${[0, 1, 2].map((k) => (teamFx[x.inn.team][gwNext + k] || []).map(fxLabel).join(" + ") || "blank").join(", ")}. ${FH ? "A one-week projection: late team news matters more than the numbers." : "The 5-gameweek gain is a projection; fixtures after GW${gwNext} use FDR, not odds."}`,
        why: whyHTML([x.out, x.inn]), act: { a: "xfer", out: x.out.id, inn: x.inn.id, gain: x.gain, hit: !x.free, bankAfter: x.bankAfter, gainNow: x.g1, sellP: x.sellP, l: `Make this transfer` },
      };
    });
    // Players kept this week on momentum and fixture, even though the 5-gameweek model would sell them.
    Object.values(held).filter((h) => h.score >= Math.max(3, rollValue + 1.5)).sort((a, b) => b.score - a.score).forEach((h) => {
      const pmI = priceMove(h.inn);
      res.push({ sec: "buy", k: "info", lab: "Assumption", hold: h.out.id, t: `Keep ${nm(h.out)} this week`,
        d: `He returned in GW${h.mo.gw} (${h.mo.ret}) and has an easy next fixture: ${h.mo.fxT}. Selling him for ${nm(h.inn)} projects ${fmt1(h.gain)} pts over 5 gameweeks, but the move will still be there after GW${gwNext}, so ride the form this week and revisit then.${pmI.cls === "up" ? ` Cost of waiting: ${nm(h.inn)}'s price is rising (${pmI.txt.charAt(0).toLowerCase() + pmI.txt.slice(1)}), so he may cost £0.1m more.` : ""}`,
        unc: `GW${gwNext} xP: ${nm(h.out)} ${gp1(h.out).toFixed(1)} vs ${nm(h.inn)} ${gp1(h.inn).toFixed(1)}. If ${nm(h.out)} blanks or his minutes drop, make the switch next week.`,
        why: whyHTML([h.out, h.inn]) });
    });
    noteHeld.forEach((id) => res.push({ sec: "buy", k: "info", lab: "Assumption", hold: id, t: `Keep ${nm(E[id])} (your note)`, d: `${noteTxt(id)}. The model doesn't consider selling him while the note stands.`, unc: "Remove or change the note in Your notes if things change." }));
    if (comparison) {
      const { H, move, wait, roll } = comparison;
      const describe = (s, week) => s ? `${s.path[week].map((m) => `${nm(m.out)} → ${nm(m.inn)}`).join(", ")} (${fmt1(s.score - roll.score)})` : "no eligible move";
      res.push({ sec: "buy", k: "info", lab: "Projection",
        t: picks.length ? "Moving now leads the transfer comparison" : "Keep the transfer this week",
        d: `Over ${H} gameweeks versus rolling both weeks: move now ${describe(move, 0)}. Wait one week: ${describe(wait, 1)}. These figures include next week’s follow-up moves, hits and the value of free transfers left.`,
        unc: "Next week's prices and availability could change the plan.",
      });
    }
    if (FH) res.unshift({ sec: "buy", k: "info", lab: "Fact", t: `Free Hit is on for GW${gwNext}`, d: `Every change is free and lasts one week: your usual squad returns in GW${gwNext + 1}. So the moves below are judged on GW${gwNext} expected points only (no 5-week value, no rolling, no momentum holds), and all buys still pass the buy check. ${res.some((x) => x.act) ? "Best punts first." : ""}`, unc: "One week is noisy: late team news can change these more than the numbers." });
    if (FH && !res.some((x) => x.act)) res.push({ sec: "buy", k: "good", lab: "Projection", t: "Your Free Hit team is already the model's best for this week", d: `No affordable swap adds 0.3 xP or more to your GW${gwNext} best XI (bank £${price(c.bank)}m).`, unc: "Check team news before the deadline." });
    if (!FH && !comparison && !res.some((x) => x.act)) res.push({ sec: "buy", k: "good", lab: "Assumption", t: ftLeft ? `Roll your transfer` : "No upgrade worth a −4 hit", d: ftLeft ? `No affordable signing adds more than ${Math.max(3, rollValue + 1.5).toFixed(1)} xP to your best XI over 5 gameweeks (bank £${price(c.bank)}m), which is less than the value of rolling. You'll have ${Math.min(5, ftLeft + 1)} free transfer${ftLeft + 1 > 1 ? "s" : ""} next gameweek.` : `You've used your free transfers. No upgrade gains enough over 5 gameweeks to cover the 4-point cost.`, unc: "An injury in team news could make a transfer worthwhile: check before the deadline." });
    GWE.buys = { key, out: res };
    return res;
  }

  // ---- Chips: use now vs the best plausible window in the next 5 gameweeks ----
  function gwChips(st) {
    const B = GWE.base, key = st.ids.join() + "|" + st.cap;
    if (GWE.chipsAdv && GWE.chipsAdv.key === key) return GWE.chipsAdv.out;
    const TO = gwTO(), N = Math.min(5, 39 - gwNext);
    const live = B.mt && (B.mt.ok ? B.mt : B.mt.last);
    let avail = live && live.chips && live.chips.length ? live.chips.filter((c) => c.status_for_entry === "available").map((c) => c.name) : chipsLeft(myM).filter((c) => !c.used).map((c) => c.name);
    avail = avail.filter((n) => ["bboost", "3xc", "freehit", "wildcard"].includes(n));
    if (STR("chips") === 0) { const o = [{ sec: "chip", k: "good", lab: "Assumption", t: "Chip suggestions are off", d: "Your strategy has Optimise chip deployment set to Off. Change it in Your strategy (Gameweek → Planner)." }]; GWE.chipsAdv = { key, out: o }; return o; }
    const eager = STR("chips") >= 3;
    const out = [];
    const def = (D.chips_def || []).find(([n, s, e]) => gwNext >= s && gwNext <= e);
    const expires = def ? def[2] : 38;
    const per = (e, k) => Math.max(0, expertScore(e, k + 1, TO) - (k ? expertScore(e, k, TO) : 0));
    const dgw = (k) => st.ids.filter((id) => (teamFx[E[id].team][gwNext + k] || []).length > 1).length;
    const blank = (k) => st.ids.filter((id) => !(teamFx[E[id].team][gwNext + k] || []).length).length;
    const scen = [];
    for (let g = gwNext; g <= Math.min(38, expires); g++) { const d = st.ids.filter((id) => (teamFx[E[id].team][g] || []).length > 1).length, b = st.ids.filter((id) => !(teamFx[E[id].team][g] || []).length).length; if (d >= 3 || b >= 3) scen.push(`GW${g}: ${d >= 3 ? `${d} of your players play twice` : `${b} of your players have no game`}`); }
    if (avail.includes("bboost")) {
      const bench = st.ids.slice(11);
      const v = [...Array(N)].map((_, k) => bench.reduce((a, id) => a + per(E[id], k), 0));
      const bestK = v.indexOf(Math.max(...v));
      const now = bestK === 0 && v[0] >= (eager ? 9 : 10);
      out.push({ sec: "chip", k: now ? "warn" : "good", lab: "Projection", jw: { y: "chip", c: "bboost", use: now ? 1 : 0 }, t: now ? `Bench Boost: use it this week` : `Bench Boost: save it`, d: `Your bench projects ${v[0].toFixed(1)} xP in GW${gwNext}; the best week in the next ${N} is GW${gwNext + bestK} (${v[bestK].toFixed(1)}). A Bench Boost is best in a double gameweek with 15 playable players${dgw(0) ? `; ${dgw(0)} of yours play twice this week` : ""}.`, unc: scen.length ? `Fixture scenarios before it expires (GW${expires}): ${scen.join("; ")}.` : `No double gameweeks are scheduled for your players before it expires (GW${expires}); rearranged fixtures could create one.` });
    }
    if (avail.includes("3xc")) {
      const xi = st.ids.slice(0, 11);
      const v = [...Array(N)].map((_, k) => Math.max(...st.ids.map((id) => per(E[id], k))));
      const bestK = v.indexOf(Math.max(...v)), capNow = Math.max(...xi.map((id) => gp1(E[id])));
      const now = bestK === 0 && capNow >= (eager ? 8 : 9);
      out.push({ sec: "chip", k: now ? "warn" : "good", lab: "Projection", jw: { y: "chip", c: "3xc", use: now ? 1 : 0 }, t: now ? `Triple Captain: use it this week` : `Triple Captain: save it`, d: `Your best captain projects ${capNow.toFixed(1)} xP this week, so the chip adds about ${capNow.toFixed(1)}. The best week in the next ${N} is GW${gwNext + bestK} (${v[bestK].toFixed(1)}). It's worth most on a premium player with two games or a standout home fixture.`, unc: `Must be used by GW${expires}. ${scen.length ? `Scenarios: ${scen.join("; ")}.` : "No doubles scheduled yet."}` });
    }
    if (avail.includes("freehit")) {
      const fh = freeHitXI(st), curBest = fh?.ordinary ?? bestXI(st.ids).sum, gain = fh ? fh.sum - curBest : 0, blanks = blank(0);
      const now = gain >= 15 || blanks >= 4;
      out.push({ sec: "chip", k: now ? "warn" : "good", lab: "Projection", jw: { y: "chip", c: "freehit", use: now ? 1 : 0 }, t: now ? `Free Hit: worth using this week` : `Free Hit: save it`, d: fh?.squad ? `A legal Free Hit squad projects ${fh.sum.toFixed(1)} xP against ${curBest.toFixed(1)} for the ordinary plan (${gain >= 0 ? "+" : ""}${gain.toFixed(1)}). Includes estimated autosubs and captaincy. ${blanks ? `${blanks} of your players have no GW${gwNext} game. ` : ""}After Free Hit, your permanent squad returns.` : fh ? `The best XI you could field for one week within your £${price(fh.budget)}m projects ${fh.sum.toFixed(1)} xP vs ${curBest.toFixed(1)} for your best XI: ${gain >= 0 ? "+" : ""}${gain.toFixed(1)}. ${blanks ? `${blanks} of your players have no GW${gwNext} game. ` : ""}A Free Hit is best saved for a blank or double gameweek, when the gap is much bigger. Your squad returns unchanged afterwards.` : "Couldn't build a Free Hit team.", unc: `Must be used by GW${expires}. ${scen.length ? `Scenarios: ${scen.join("; ")}.` : "No blanks or doubles scheduled yet."}`, why: fh?.squad ? freeHitSquadHTML(fh, gp1) : fh ? `<details class="why"><summary>Free Hit XI</summary><div class="why-b"><div class="why-p"><ul>${fh.ids.map((id) => `<li>${esc(E[id].web_name)} (${tShort(E[id].team)}, £${price(E[id].now_cost)}m) ${gp1(E[id]).toFixed(1)}</li>`).join("")}</ul></div></div></details>` : "" });
    }
    if (avail.includes("wildcard")) {
      const sh = squadHealth(st.ids).n, buys = GWE.buys ? GWE.buys.out.filter((x) => x.act).length : 0;
      const now = sh <= 12;
      out.push({ sec: "chip", k: now ? "warn" : "good", lab: "Projection", jw: { y: "chip", c: "wildcard", use: now ? 1 : 0 }, t: now ? `Wildcard: consider it` : `Wildcard: save it`, d: `${sh} of 15 players are genuinely playable${buys ? ` and ${buys} upgrade${buys > 1 ? "s" : ""} fit within your free transfers` : ""}. A Wildcard pays off when you need 4+ transfers, or before a fixture swing or double gameweek.`, unc: `Must be used by GW${expires}.` });
    }
    // First-half chips expire: the chip plan's best combination (one chip a week) decides which week each goes in.
    let P = null; if (avail.length && expires < 38) { try { P = chipPlan(FREE_HIT_SQUAD_ENABLED ? st : null); } catch (e) { P = null; } }
    if (P) out.forEach((x) => { if (!x.jw || x.jw.y !== "chip") return; const k = P.as[x.jw.c]; if (k == null) return; const now = k === 0;
      if (now !== !!x.jw.use) { x.jw.use = now ? 1 : 0; x.k = now ? "warn" : "good"; x.d += ` Chip plan: with ${P.avail.length} chip${P.avail.length > 1 ? "s" : ""} to use by GW${P.expires}, one a week, the best combination puts it in GW${P.weeks[k].g}.`; }
      x.t = `${CHIP_NM[x.jw.c]}: ${now ? "use it this week" : `plan it for GW${P.weeks[k].g}`}`;
      x.kn = [[`+${(P.weeks[k].v[x.jw.c] || 0).toFixed(1)}`, "pts"], [`Expires GW${P.expires}`, ""]]; });
    if (avail.length && expires < 38 && expires - gwNext <= 3) {
      const plan = P ? P.avail.filter((c) => P.as[c] != null).map((c) => `${CHIP_NM[c]} GW${P.weeks[P.as[c]].g}`).join(", ") : "";
      out.unshift({ sec: "chip", k: expires - gwNext <= 1 ? "bad" : "warn", lab: "Fact", t: `${avail.length} chip${avail.length > 1 ? "s" : ""} expire${avail.length > 1 ? "" : "s"} after GW${expires}`, d: `${avail.map((c) => CHIP_NM[c]).join(", ")} can't be carried into the second half, and only one chip can be played a week: ${expires - gwNext + 1} gameweek${expires - gwNext ? "s" : ""} left.${plan ? ` Best plan: ${plan} (Gameweek → Planner → Chip plan).` : ""}`, unc: "a blank or double gameweek being announced would change the best week." });
    }
    if (!out.length) out.push({ sec: "chip", k: "good", lab: "Fact", t: "No chips available", d: `You have no chips left to play before GW${expires}.` });
    GWE.chipsAdv = { key, out };
    return out;
  }
  // Free Hit: the best one-week XI within your total selling value, with a cheap bench.
  function freeHitXI(st) {
    if (FREE_HIT_SQUAD_ENABLED) return chipPlan(st)?.weeks[0]?.fh || null;
    if (GWE.fh && GWE.fh.key === gwNext) return GWE.fh.v;
    const B = GWE.base, budgetAll = GWE.st.ids.reduce((a, id) => a + (B.sell[id] ?? E[id].now_cost), 0) + gwCalc(GWE.st).bank;
    const pool = Object.values(E).filter((e) => isFit(e) && e.minutes >= 270 && (teamFx[e.team][gwNext] || []).length);
    const cheap = { 1: 40, 2: 40, 3: 45, 4: 45 };
    const budget = budgetAll - (cheap[1] + cheap[2] + cheap[3] + 5); // a 4-man bench at near minimum prices
    const top = {}; [1, 2, 3, 4].forEach((t) => (top[t] = pool.filter((e) => e.element_type === t).sort((a, b) => gp1(b) - gp1(a)).slice(0, 25)));
    // start from the best XI in 3-4-3/4-4-2/etc., then downgrade where it costs the fewest points per £
    let best = null;
    [[3, 4, 3], [3, 5, 2], [4, 4, 2], [4, 3, 3], [4, 5, 1], [5, 3, 2], [5, 4, 1]].forEach(([d, m, f]) => {
      const need = { 1: 1, 2: d, 3: m, 4: f };
      let xi = [1, 2, 3, 4].flatMap((t) => top[t].slice(0, need[t]));
      const ok = () => { const c = {}; xi.forEach((e) => (c[e.team] = (c[e.team] || 0) + 1)); return Object.values(c).every((n) => n <= 3); };
      let guard = 0;
      while ((xi.reduce((a, e) => a + e.now_cost, 0) > budget || !ok()) && guard++ < 60) {
        let move = null;
        xi.forEach((e, i) => top[e.element_type].forEach((r) => {
          if (xi.includes(r) || r.now_cost >= e.now_cost) return;
          const loss = (gp1(e) - gp1(r)) / (e.now_cost - r.now_cost);
          if (!move || loss < move.loss) move = { i, r, loss };
        }));
        if (!move) break; xi[move.i] = move.r;
      }
      if (xi.reduce((a, e) => a + e.now_cost, 0) > budget || !ok()) return;
      const sum = xi.reduce((a, e) => a + gp1(e), 0);
      if (!best || sum > best.sum) best = { ids: xi.map((e) => e.id), sum, budget: budgetAll };
    });
    GWE.fh = { key: gwNext, v: best };
    return best;
  }

  // ---- Transfers to make: four strategies on the team as edited (model, low risk, high risk, optimistic) ----
  // Each strategy values players its own way, then runs the same greedy search as gwBuys: the best single move,
  // then the next, within your free transfers (and one −4 where the strategy allows it). Every buy passes
  // buySecure, momentum holds and "hold" notes are respected, and each move is also scored by the model (gp5).
  const SCEN = [
    { k: "low", name: "Low risk", tag: "Protect", lab: "Projection",
      how: "Values players by expected points × minutes security (chance of 70+ minutes), plus a large bonus for players your league owns (selling a template player who then hauls costs you on almost every rival). Buys must be nailed starters. Free transfers only.",
      f: (e) => { const m = minutesProfile(e); return gp5(e) * (0.55 + 0.45 * m.p70) * (availability(e) < 1 ? 0.8 : 1) + 6 * (own[e.id] || 0); },
      ok: (e) => { const m = minutesProfile(e); return m.pStart >= 0.85 && m.p70 >= 0.6 && availability(e) >= 1; }, hit: false, need: 3 },
    { k: "high", name: "High risk", tag: "Differential", lab: "Assumption",
      how: "Values players by the points they can gain you on your rivals: expected points × how few in your league own them, weighted towards this gameweek. Buys are owned by 20% or fewer of your league. One −4 allowed if it clearly pays.",
      f: (e) => (gp5(e) + 1.5 * gp1(e)) * (1 - 0.55 * (own[e.id] || 0)),
      ok: (e) => (own[e.id] || 0) <= 0.2, hit: true, need: 2, hitNeed: 1.5 },
    { k: "opt", name: "Optimistic", tag: "Best case", lab: "Assumption",
      how: "Assumes things break right: every player starts, and his current form carries on. It values players on expected points if they start, blended with recent form. One −4 allowed if it clearly pays.",
      f: (e) => { const m = minutesProfile(e); let n = 0; for (let k = 0; k < 5 && gwNext + k <= 38; k++) n += (teamFx[e.team][gwNext + k] || []).length; return 0.55 * gp5(e) / Math.max(0.6, m.pPlay) + 0.45 * (parseFloat(e.form) || 0) * n * (availability(e) < 1 ? 0.6 : 1); },
      ok: () => true, hit: true, need: 2, hitNeed: 2 },
  ];
  // Where freed money should go next (owner's rule): the best affordable upgrade for next week by a strategy's
  // own measure, never a player the plan has just sold.
  function scenNext(cur, bank, f, ok, sold, sellFor) {
    if (bank < 20) return null;
    const tc = {}; cur.forEach((id) => (tc[E[id].team] = (tc[E[id].team] || 0) + 1));
    const cands = Object.values(E).filter((x) => x.now_cost >= 75 && !cur.includes(x.id) && !sold.has(x.id) && isFit(x) && x.minutes >= 270 && ok(x) && buySecure(x).ok);
    const base = bestXI(cur, f).sum; let next = null;
    cur.forEach((id) => { const e = E[id]; cands.filter((x) => x.element_type === e.element_type && x.now_cost <= bank + sellFor(id) && x.now_cost > e.now_cost && ((tc[x.team] || 0) - (x.team === e.team ? 1 : 0)) < 3).forEach((x) => {
      const g = bestXI(cur.map((y) => (y === id ? x.id : y)), f).sum - base; if (g > 0 && (!next || g > next.g)) next = { out: e, inn: x, g }; }); });
    return next;
  }
  function scenPlan(st, sc) {
    const B = GWE.base, c = gwCalc(st), TO = gwTO();
    const ftLeft = B.unlimited ? 15 : Math.max(0, B.ft - c.n);
    const memo = new Map(), f = (e) => { let v = memo.get(e.id); if (v === undefined) memo.set(e.id, (v = sc.f(e))); return v; };
    const sellFor = (id) => (st.xf.some((t) => t.inn === id) ? E[id].now_cost : B.sell[id] ?? E[id].now_cost);
    const pool = {}; [1, 2, 3, 4].forEach((t) => (pool[t] = Object.values(E).filter((e) => e.element_type === t && isFit(e) && e.minutes >= 270 && sc.ok(e) && buySecure(e).ok).sort((a, b) => f(b) - f(a)).slice(0, 14)));
    let bank = c.bank, cur = [...st.ids]; const tc = {}; cur.forEach((id) => (tc[E[id].team] = (tc[E[id].team] || 0) + 1));
    const moves = [], maxFree = Math.min(ftLeft, 3);
    for (let round = 0; round < maxFree + (sc.hit ? 1 : 0); round++) {
      const base = bestXI(cur, f).sum, base5 = bestXI(cur, gp5).sum, free = round < ftLeft; let best = null;
      cur.forEach((id, slot) => {
        const e = E[id];
        if (e.element_type === 1 && slot === 11 && availability(e) > 0) return; // backup keeper
        if (hasTag(id, "hold") || (momentum(e).hold && STR("history") < 4)) return;
        const budget = bank + sellFor(id);
        pool[e.element_type].forEach((cd) => {
          if (cur.includes(cd.id) || cd.now_cost > budget || ((tc[cd.team] || 0) - (cd.team === e.team ? 1 : 0)) >= 3) return;
          const nid = cur.map((x) => (x === id ? cd.id : x)), g = bestXI(nid, f).sum - base;
          if (best && g <= best.g) return;
          // guard rails: a free move may cost at most 1.5 model xP; a −4 must pay for itself on the model too
          const m5 = bestXI(nid, gp5).sum - base5;
          if (free ? m5 < -1.5 : m5 < 4) return;
          best = { out: e, inn: cd, g, nid, budget, m5 };
        });
      });
      if (!best) break;
      if (free ? best.g < sc.need : best.g - 4 < sc.hitNeed) break;
      const m1 = bestXI(best.nid, gp1).sum - bestXI(cur, gp1).sum;
      moves.push({ ...best, free, m1, sellP: sellFor(best.out.id), bankAfter: best.budget - best.inn.now_cost });
      bank = best.budget - best.inn.now_cost; tc[best.out.team]--; tc[best.inn.team] = (tc[best.inn.team] || 0) + 1; cur = best.nid;
      if (!free) break;
    }
    const next = moves.length ? scenNext(cur, bank, f, sc.ok, new Set(moves.map((m) => m.out.id)), sellFor) : null;
    return { moves, ftLeft, cur, bank, next };
  }
  function gwXfersHTML(st) {
    const key = st.ids.join() + "|" + gwCalc(st).bank + "|" + gwCalc(st).n;
    if (GWE.xs && GWE.xs.key === key) return GWE.xs.html;
    const nm = (e) => esc(e.web_name), sg = (v) => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(1), L = leagueCtx();
    const model = gwBuys(st).filter((x) => x.act && x.act.a === "xfer");
    const plans = [{ k: "model", name: GWE.base.fh ? "Free Hit punts" : "Model's pick", tag: "Recommended", lab: "Projection", how: GWE.base.fh ? `Free Hit week: swaps ranked on GW${gwNext} expected points only; your usual squad returns in GW${gwNext + 1}. The longer-term plans are hidden this week.` : TRANSFER_SEARCH_ENABLED && !GWE.base.unlimited ? "Compares moving now, waiting a gameweek and rolling against the best XI each week." : "The site's main recommendation: the biggest gain to your best XI's expected points over the next 5 gameweeks, after the value of rolling a transfer.",
      moves: model.map((x) => { const out = E[x.act.out], inn = E[x.act.inn]; const nid = st.ids.map((id) => (id === out.id ? inn.id : id)); return { out, inn, free: !x.act.hit, m5: x.act.gain, m1: TRANSFER_SEARCH_ENABLED ? x.act.gainNow : bestXI(nid, gp1).sum - bestXI(st.ids, gp1).sum, bankAfter: x.act.bankAfter, sellP: x.act.sellP }; }) },
      ...(GWE.base.fh ? [] : SCEN.map((sc) => ({ ...sc, ...scenPlan(st, sc) })))];
    { const p = plans[0], last = model.filter((x) => x.act).slice(-1)[0];
      if (p.moves.length && last) { let cur = [...st.ids]; p.moves.forEach((m) => (cur = cur.map((id) => (id === m.out.id ? m.inn.id : id))));
        const sold = new Set(p.moves.map((m) => m.out.id)), sf = (id) => GWE.base.sell[id] ?? E[id].now_cost;
        p.bank = last.act.bankAfter; p.next = GWE.base.fh ? null : scenNext(cur, p.bank, gp5, () => true, sold, sf); } }
    const modelGain = plans[0].moves.reduce((a, m) => a + m.m5 - (m.free ? 0 : 4), 0);
    // Each plan judged by your league chances too (win, or a paid place while that's not yet safe).
    plans.forEach((p) => { try { p.lg = leagueForMoves(p.moves, p.moves.reduce((a, m) => a + m.m5, 0) - 4 * p.moves.filter((m) => !m.free).length); } catch (e) { p.lg = null; } });
    const lgKey = plans[0].lg && plans[0].lg.goal === "win" ? "win" : "top6", lgVals = plans.map((p) => (p.lg ? p.lg.r[lgKey] : -1)), lgBest = lgVals.indexOf(Math.max(...lgVals));
    const lgSpread = Math.max(...lgVals) - Math.min(...lgVals.filter((v) => v >= 0));
    const FHW = !!GWE.base.fh;
    const card = (p, i) => {
      const hits = p.moves.filter((m) => !m.free).length, net5 = p.moves.reduce((a, m) => a + m.m5, 0) - 4 * hits, net1 = p.moves.reduce((a, m) => a + m.m1, 0) - 4 * hits;
      const ownAvg = p.moves.length ? p.moves.reduce((a, m) => a + (own[m.inn.id] || 0), 0) / p.moves.length : 0;
      const head = p.moves.length ? p.moves.map((m) => `${m.free ? "" : "−4: "}${nm(m.out)} → ${nm(m.inn)}`).join(", ") : FHW ? "Keep your Free Hit team" : "Roll your transfer";
      const mv = p.moves.map((m) => { const mp = minutesProfile(m.inn), sc = sellCase(m.out), lo = own[m.out.id] || 0;
        return `<li><div class="xs-mv"><span class="xs-out">${kitImg(m.out, 20)}${nm(m.out)} <small class="note">${tShort(m.out.team)} · £${price(m.sellP)}m</small></span><span class="xs-ar">→</span><span class="xs-in">${kitImg(m.inn, 20)}<strong>${nm(m.inn)}</strong> <small class="note">${tShort(m.inn.team)} · ${POSN(m.inn)} · £${price(m.inn.now_cost)}m</small></span>${m.free ? "" : `<span class="pill warn">−4</span>`}</div>
          <div class="note">${FHW ? `${sg(m.m1)} xP in GW${gwNext} (this week only)` : `${sg(m.m5)} xP over 5 GWs · ${sg(m.m1)} in GW${gwNext}`} · ${pct(mp.pStart)} start · ${pct(mp.p70)} 70+ mins · ${Math.round((own[m.inn.id] || 0) * 100)}% of league own · next: ${[0, 1, 2].map((k) => (teamFx[m.inn.team][gwNext + k] || []).map(fxLabel).join(" + ") || "blank").join(", ")}</div>
          ${sc.txt ? `<div class="note">Why sell ${nm(m.out)}: ${sc.txt}.${lo >= 0.6 ? ` ${Math.round(lo * 100)}% of your league own him: if he hauls you lose ground on most rivals.` : ""}</div>` : ""}</li>`; }).join("");
      const cost = p.k === "model" ? "" : p.moves.length || plans[0].moves.length ? `<div class="note xs-cost">Against the model's pick: ${sg(net5 - modelGain)} xP over 5 gameweeks${Math.abs(net5 - modelGain) < 0.5 ? " (a close call)" : ""}.</div>` : "";
      const unc = { model: FHW ? "A one-week projection: late team news matters more than the numbers. Check it before the deadline." : "The 5-gameweek gain is a projection; fixtures after GW" + gwNext + " use FDR, not odds. Check team news before the deadline.",
        low: "You give up some upside for security. If you're behind in the league, safe moves alone won't close the gap.",
        high: `Low ownership cuts both ways: a blank costs you nothing on rivals, but a haul from the template player you sold costs you on most of them. ${L.stance === "chase" ? "You're chasing, so this is the kind of risk worth taking." : L.stance === "protect" ? "You're protecting a position, so take this only when the xP cost is small." : "Take it when the xP cost is small."}`,
        opt: "It assumes good team news and that form holds. If a player's minutes or form drop, the expected-points model (Model's pick) is the safer guide." }[p.k];
      return `<div class="cmp-card xs-card xs-${p.k}"><div class="xs-h"><h4>${p.name}</h4><span class="pill ${p.k === "model" ? "acc" : ""}">${p.tag}</span></div>
        <p class="note">${p.how}</p>
        <div class="xs-dec"><span class="k">Decision</span><strong>${head}</strong> <span class="lab ${{ Projection: "lab-proj", Assumption: "lab-asm" }[p.lab]}">${p.lab}</span></div>
        ${p.moves.length ? `<ul class="xs-list">${mv}</ul>
        <div class="xs-ev">${FHW ? "" : `<span><span class="k">Model xP, 5 GWs</span><strong class="${net5 >= 0 ? "up" : "down"}">${sg(net5)}</strong></span>`}<span><span class="k">GW${gwNext}</span><strong>${sg(net1)}</strong></span><span><span class="k">Hits</span><strong>${hits ? "−" + 4 * hits : "0"}</strong></span><span><span class="k">League owns buys</span><strong>${Math.round(ownAvg * 100)}%</strong></span><span><span class="k">Bank after</span><strong>£${price(p.moves[p.moves.length - 1].bankAfter)}m</strong></span></div>` : `<p class="note">No move clears this strategy's bar${p.ftLeft != null ? ` with ${p.ftLeft} free transfer${p.ftLeft === 1 ? "" : "s"}` : ""}, so rolling is the call.</p>`}
        ${p.next ? `<div class="note xs-next"><strong>Money freed:</strong> £${price(p.bank)}m left in the bank. Best next use for this strategy: ${nm(p.next.out)} → ${nm(p.next.inn)} (${tShort(p.next.inn.team)}, £${price(p.next.inn.now_cost)}m) with next week's free transfer.</div>` : ""}
        ${p.lg ? `<div class="note xs-lg"><strong>League chances:</strong> ${leagueTxt(p.lg)}${i === lgBest && lgSpread >= 0.003 ? ' <span class="pill ok">Best for the league</span>' : ""}</div>` : ""}
        ${p.moves.length ? `<div class="note xs-price"><strong>Price timing:</strong> ${priceTxt(p.moves)}</div>` : ""}
        ${cost}<div class="note xs-unc"><strong>Main uncertainty:</strong> ${unc}</div>
        ${p.moves.length ? `<button class="btn sm pri" data-xs="${i}">Apply in the team editor</button>` : ""}</div>`;
    };
    const html = `<div class="panel-head"><h3>Transfers to make</h3><span class="note">${FHW ? `Free Hit week: one-week punts for GW${gwNext} on your team as edited` : `Four strategies for GW${gwNext} on your team as edited: pick the one that fits your league position`}</span></div>
      ${FHW ? "" : `<div class="xs-stance note">${L.text} ${L.stance === "chase" ? "Lean to High risk when its cost against the model is small." : L.stance === "protect" ? "Lean to Low risk when its cost against the model is small." : "Go with the Model's pick unless another strategy costs under about 1 xP."}</div>`}
      <div class="xs-grid">${plans.map(card).join("")}</div>
      ${plans[0].lg ? `<p class="note">League chances: 3,000 simulated seasons per plan, the same draws for each, so the differences are the plans'. The mean moves by the plan's 5-gameweek xP; the spread by how your exposure to each player changes against your league (a buy few rivals own adds variance, as does selling one most own). A player's weekly points are assumed to vary by 1.5 + 0.6 × his xP <span class="lab lab-asm">Assumption</span>. ${lgSpread < 0.003 ? "The plans are within 0.3% of each other: pick on xP." : ""}</p>` : ""}
      <p class="note">Every buy passes the buy checks: fit, a regular starter, 45+ minutes last match. Players held on momentum or by your notes aren't sold. "Model xP" scores each strategy's moves with the same expected-points model, so you can see what a different approach costs or gains. Apply puts the moves into the team editor above; nothing changes on FPL until you make them there.</p>`;
    GWE.xs = { key, html, plans };
    return html;
  }

  function gwApply(act) {
    if (act.a === "xfer") { gwTransfer(act.out, act.inn); return; }
    const st = GWE.st;
    if (act.a === "bestxi") {
      const bx = bestXI(st.ids);
      const order = (ids) => [...ids].sort((a, b) => E[a].element_type - E[b].element_type);
      const bench = [bx.gkBench, ...bx.bench.sort((a, b) => gp1(E[b]) * minutesProfile(E[b]).pPlay - gp1(E[a]) * minutesProfile(E[a]).pPlay)];
      st.ids = [...order(bx.ids), ...bench];
      const xi = st.ids.slice(0, 11), byP = [...xi].sort((a, b) => gp1(E[b]) - gp1(E[a]));
      if (!xi.includes(st.cap)) st.cap = byP.find((id) => id !== st.vc) || byP[0];
      if (!xi.includes(st.vc) || st.vc === st.cap) st.vc = byP.find((id) => id !== st.cap);
    } else if (act.a === "cap") { st.cap = act.id; st.vc = act.vc; }
    else if (act.a === "swap") { gwSwap(act.id, act.with); }
    else if (act.a === "bench") { st.ids = [...st.ids.slice(0, 12), ...act.ids]; }
    GWE.sel = null; gwSave();
  }

  // Optimise line-up (owner, GW15): the model's best legal XI for this gameweek, its bench order (expected points if called
  // on, with the ceiling on close calls) and its captain and vice, from the same engine as the recommendations below.
  // Line-up only: transfers are never made. Pure: returns a new state, so the button can say what would change.
  function gwOptimal(st0) {
    const s = { ...st0, ids: [...st0.ids] };
    const bx = bestXI(s.ids), byT = (ids) => [...ids].sort((a, b) => E[a].element_type - E[b].element_type);
    s.ids = [...byT(bx.ids), bx.gkBench, ...bx.bench.sort((a, b) => gp1(E[b]) * minutesProfile(E[b]).pPlay - gp1(E[a]) * minutesProfile(E[a]).pPlay)];
    const xi = s.ids.slice(0, 11), byP = [...xi].sort((a, b) => gp1(E[b]) - gp1(E[a]));
    if (!xi.includes(s.cap)) s.cap = byP.find((id) => id !== s.vc) || byP[0];
    if (!xi.includes(s.vc) || s.vc === s.cap) s.vc = byP.find((id) => id !== s.cap);
    // Bench: the same call as the recommendations. A bench of the same players keeps your order unless the advice says to
    // reorder it (0.5+ expected points at stake); a bench that changed takes the model's order.
    const sameBench = [...s.ids.slice(12)].sort().join() === [...st0.ids.slice(12)].sort().join();
    if (sameBench) s.ids = [...s.ids.slice(0, 12), ...st0.ids.slice(12)];
    const adv = gwAdvice(s), b = adv.find((x) => x.jw && x.jw.y === "bench" && x.act), ok = adv.find((x) => x.sec === "bench" && x.ideal), c = adv.find((x) => x.sec === "cap" && x.capId);
    if (b) s.ids = [...s.ids.slice(0, 12), ...b.act.ids];
    else if (!sameBench && ok) s.ids = [...s.ids.slice(0, 12), ...ok.ideal];
    if (c) { s.cap = c.capId; s.vc = c.vcId; }
    return s;
  }
  function gwOptimise() {
    const st = GWE.st, s = gwOptimal(st), nm = (id) => esc(E[id].web_name);
    const xi0 = new Set(st.ids.slice(0, 11)), xi1 = new Set(s.ids.slice(0, 11));
    const ins = [...xi1].filter((id) => !xi0.has(id)), outs = [...xi0].filter((id) => !xi1.has(id));
    const capCh = s.cap !== st.cap || s.vc !== st.vc, benchCh = s.ids.slice(11).join() !== st.ids.slice(11).join();
    if (!ins.length && !capCh && !benchCh) { GWE.msg = "Your line-up is already the model's best for GW" + gwNext + ": XI, bench order, captain and vice."; GWE.optPrev = null; return; }
    const p0 = gwCalc(st).pts;
    GWE.optPrev = { ids: [...st.ids], cap: st.cap, vc: st.vc };
    st.ids = s.ids; st.cap = s.cap; st.vc = s.vc; GWE.sel = null; gwSave();
    const d = gwCalc(st).pts - p0, parts = [];
    if (ins.length) parts.push(`started ${ins.map(nm).join(", ")} for ${outs.map(nm).join(", ")}`);
    if (capCh) parts.push(`captain ${nm(s.cap)}, vice ${nm(s.vc)}`);
    if (benchCh) parts.push(`bench order ${s.ids.slice(12).map(nm).join(", ")}`);
    GWE.msg = `Line-up optimised: ${parts.join("; ")}. ${Math.abs(d) >= 0.05 ? `${d > 0 ? "+" : "−"}${Math.abs(d).toFixed(1)} projected points.` : d >= 0.005 ? `+${d.toFixed(2)} projected points (a close call).` : "Same projected points for the XI."} Change anything you like, or Undo.`;
  }
  // ---- drawing ----
  // Line-ups planned for later gameweeks (owner, GW15): saved per week in this browser, valid while the squad is the same.
  const wkSig = (ids) => [...ids].sort((a, b) => a - b).join();
  function wkPlans() { if (!GWE.wk) GWE.wk = store.get("gwWk:" + gwNext, {}) || {}; return GWE.wk; }
  function wkSave() { store.set("gwWk:" + gwNext, GWE.wk || {}); }
  function wkPlan(g) { const P = wkPlans(), p = P[g]; if (p && wkSig(p.ids) === wkSig(GWE.st.ids)) return p; if (p) { delete P[g]; wkSave(); } return null; }
  function wkEnsure(g) { const P = wkPlans(); return wkPlan(g) || (P[g] = { ids: [...GWE.st.ids], cap: GWE.st.cap, vc: GWE.st.vc }); }
  function wkOptimal(ids, f) {
    const bx = bestXI(ids, f), byT = (L) => [...L].sort((a, b) => E[a].element_type - E[b].element_type);
    const xi = [...bx.ids].sort((a, b) => f(E[b]) - f(E[a]));
    return { ids: [...byT(bx.ids), bx.gkBench, ...[...bx.bench].sort((a, b) => f(E[b]) - f(E[a]))], cap: xi[0], vc: xi[1] };
  }
  function drawGw() {
    const app = $("#app"), B = GWE.base, st = GWE.st; if (!B || view !== "gw") return;
    const c = gwCalc(st), c0 = gwCalc({ ids: B.ids, cap: B.cap, vc: B.vc, xf: [] });
    const ev = D.events.find((x) => x.id === gwNext);
    const dPts = c.pts - c0.pts, net = c.gain5 - 4 * c.paid;
    const changed = st.xf.length || st.ids.join() !== B.ids.join() || st.cap !== B.cap || st.vc !== B.vc;
    const sel = GWE.sel ? E[GWE.sel] : null;
    if (sel) GWE.pk.pos = sel.element_type;
    const nextHit = !B.unlimited && c.n >= B.ft;
    const fmt1 = (v) => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(1);

    // Week view (owner, GW15): look at the team's xP and fixtures for a later gameweek. The line-up and captain stay this
    // gameweek's (what you can set now); the numbers and fixture tiles move to the chosen week.
    const VK = Math.max(0, Math.min(GWE.vk || 0, 38 - gwNext, 5)), VG = gwNext + VK;
    const xpk = (e) => (VK ? predPer(e, VK) : gp1(e));
    const capM = B.pending.includes("3xc") && !VK ? 3 : 2;
    const WP = VK ? wkPlan(VG) : null, LU = WP || st;
    const startK = (e) => { const mp = minutesProfile(e); if (!VK) return { p: mp.pStart, has: mp.hasFx, mp }; const has = (teamFx[e.team][VG] || []).length > 0; return { p: has ? mp.rStart * availFor(e, VG, VK) : 0, has, mp }; };
    const card = (id, slot) => {
      const e = E[id], f = nextFx(e.team, gwNext), fx = f && f.gw === gwNext ? f.list : [];
      const a = availability(e), isNew = !B.oldIds.has(id) || st.xf.some((t) => t.inn === id);
      const ch = isNew ? "ch" : "";
      const code = T[e.team]?.code;
      return `<button type="button" class="pc ed ${GWE.sel === id ? "on" : ""} ${ch} ${GWE.sel && GWE.sel !== id && slot ? "tgt" : ""}" data-el="${id}" aria-pressed="${GWE.sel === id}" aria-label="${esc(e.web_name)}, ${POSN(e)}, ${xpk(e).toFixed(1)} projected points in GW${VG}">
        <span class="kit">${LU.cap === id ? '<span class="badge">C</span>' : LU.vc === id ? '<span class="badge vc">V</span>' : ""}${a < 1 ? `<span class="flag ${a === 0 ? "out" : ""}">!</span>` : ""}${code != null ? `<img src="kit/${code}${e.element_type === 1 ? "_1" : ""}.png" alt="" width="56" height="56" decoding="async" onerror="this.parentNode.classList.add('nokit');this.remove()">` : ""}</span>
        <span class="plate"><span class="nm">${esc(e.web_name)}</span><span class="pts">${(xpk(e) * (LU.cap === id ? capM : 1)).toFixed(1)}</span><span class="fx3" title="Next 3 gameweeks, coloured by FDR">${[0, 1, 2].map((k) => { const l = teamFx[e.team][VG + k] || []; return l.length ? `<i class="fdr${l[0].fdr}" title="GW${VG + k}: ${fxLabel(l[0])}${l.length > 1 ? " and " + fxLabel(l[1]) : ""}">${l[0].home ? tShort(l[0].opp).toUpperCase() : tShort(l[0].opp).toLowerCase()}${l.length > 1 ? "+" : ""}</i>` : `<i class="fdr0" title="GW${VG + k}: no fixture">–</i>`; }).join("")}</span>${(() => { const sk = startK(e), mp = sk.mp; return `<span class="meta st-${confCls(sk.p) || "mid"}" title="Chance he starts the GW${VG} match${VK ? " (his usual start rate × availability; team news comes nearer the time)" : ""}. ${esc(mp.label)}: ${esc(mp.pattern)}">${isNew ? '<b class="newtag">New · </b>' : ""}${sk.has ? `${pct(sk.p)}<span class="w-start"> start</span>` : "No match"}</span>`; })()}</span>
      </button>`;
    };
    const xiIds = LU.ids.slice(0, 11), benchIds = LU.ids.slice(11);
    const nWk = Math.min(6, 39 - gwNext);
    const wkBar = nWk > 1 ? `<div class="gwk-bar"><span class="note">Show</span><div class="seg" role="group" aria-label="Gameweek to show">${Array.from({ length: nWk }, (_, k) => `<button type="button" data-gwk="${k}" aria-pressed="${k === VK}">GW${gwNext + k}</button>`).join("")}</div></div>` : "";
    let wkSum = "";
    if (VK) {
      const lineup = xiIds.reduce((a, id) => a + xpk(E[id]), 0) + xpk(E[LU.cap]);
      const bx = bestXI(st.ids, xpk), bCap = [...bx.ids].sort((a, b) => xpk(E[b]) - xpk(E[a]))[0], best = bx.sum + xpk(E[bCap]);
      const blank = st.ids.filter((id) => !(teamFx[E[id].team][VG] || []).length), dbl = st.ids.filter((id) => (teamFx[E[id].team][VG] || []).length > 1);
      const swaps = bx.ids.filter((id) => !xiIds.includes(id)), outs = xiIds.filter((id) => !bx.ids.includes(id));
      wkSum = `<div class="gwk-sum"><div><span class="k">${WP ? "Your GW" + VG + " line-up" : "This line-up in GW" + VG}</span><b>${lineup.toFixed(1)}</b><small>${WP ? "your GW" + VG + " plan" : "your GW" + gwNext + " line-up"}, captain ${esc(E[LU.cap].web_name)} doubled</small></div><div><span class="k">Best XI from this squad</span><b>${best.toFixed(1)}</b><small>${bx.formation}, captain ${esc(E[bCap].web_name)}${best - lineup >= 0.05 ? ` · +${(best - lineup).toFixed(1)}` : ""}</small></div></div>
        <p class="note">${swaps.length ? `For GW${VG} the model would start ${swaps.map((id) => esc(E[id].web_name)).join(", ")} for ${outs.map((id) => esc(E[id].web_name)).join(", ")}. ` : `Your line-up is also the best XI for GW${VG}. `}${blank.length ? `No GW${VG} fixture: ${blank.map((id) => esc(E[id].web_name)).join(", ")}. ` : ""}${dbl.length ? `Two GW${VG} fixtures: ${dbl.map((id) => esc(E[id].web_name)).join(", ")}. ` : ""}${WP ? `This GW${VG} line-up is a plan saved in this browser; FPL only takes the GW${gwNext} line-up now.` : `Showing your GW${gwNext} line-up: tap players, change the captain or Optimise to plan GW${VG} (saved in this browser).`} Transfers stay GW${gwNext}'s. Later weeks use fixture difficulty and each player's usual minutes (bookmaker odds and team news only cover GW${gwNext}), so treat them as a guide. <span class="lab lab-proj">Projection</span></p>`;
    }
    const pitch = `<div class="pitch">${[1, 2, 3, 4].map((t) => `<div class="row">${xiIds.filter((id) => E[id].element_type === t).map((id) => card(id, true)).join("")}</div>`).join("")}</div>
      <div class="bench"><div class="bench-lbl">Bench (in substitution order)</div><div class="row">${benchIds.map((id) => card(id, true)).join("")}</div></div>`;

    const selBar = sel ? `<div class="selbar"><span><strong>${esc(sel.web_name)}</strong> selected. Tap ${LU.ids.indexOf(sel.id) < 11 ? "a bench player to swap him out" : "a starter to bring him in"}, or pick a replacement on the right.</span>
        <span class="acts"><button class="btn sm pri pk-jump" data-act="pick">Find replacement</button>${LU.ids.indexOf(sel.id) < 11 ? `<button class="btn sm" data-act="cap" ${LU.cap === sel.id ? "disabled" : ""}>Captain</button><button class="btn sm" data-act="vc" ${LU.vc === sel.id ? "disabled" : ""}>Vice-captain</button>` : ""}<button class="btn sm" data-act="clear">Cancel</button></span></div>`
      : `<div class="selbar idle">Tap a player to swap him with the bench, change the captain, or replace him with someone from the list.</div>`;

    // recommendations on the edited team
    const adv = gwAdvice(st);
    if (c.paid) adv.unshift({ sec: "xi", k: "bad", t: `${c.paid} transfer${c.paid > 1 ? "s" : ""} over your free allowance: −${4 * c.paid} pts`, d: `Over 5 gameweeks the new players project ${fmt1(c.gain5)} pts, so ${net >= 0 ? `you're still ${fmt1(net)} ahead after the hit` : `you'd be ${fmt1(net)} worse off after the hit`}.` });
    GWE.adv = adv;
    const SECS = [["xi", "Best XI this gameweek"], ["cap", "Captain and vice-captain"], ["risk", "Risks before the deadline"], ["bench", "Bench cover and squad health"], ["buy", `Transfers: roll or buy (${B.unlimited ? "chip active" : `${Math.max(0, B.ft - c.n)} free transfer${B.ft - c.n === 1 ? "" : "s"}`}, £${price(c.bank)}m in the bank)`], ["chip", "Chips"]];
    const LAB = { Fact: "lab-fact", Projection: "lab-proj", Assumption: "lab-asm" };
    const advHTML = SECS.map(([k, l]) => `<div class="adv-sec"><h4>${l}</h4><ul class="insights">${adv.map((x, i) => [x, i]).filter(([x]) => x.sec === k).map(([x, i]) => `<li class="${x.k}"><div><div class="t">${advKits(x)}${x.t}${x.lab ? ` <span class="lab ${LAB[x.lab]}">${x.lab}</span>` : ""}</div>${knHTML(x.kn)}<div class="d">${x.d}</div>${x.noteHTML ? `<div class="unc note-applied"><b>Your note applied:</b> ${x.noteHTML}</div>` : ""}${x.unc ? `<div class="unc"><b>Main uncertainty:</b> ${x.unc}</div>` : ""}${x.act || x.why ? `<div class="adv-acts">${x.act ? `<button class="btn sm pri" data-adv="${i}">${esc(x.act.l)}</button>` : ""}${x.why || ""}</div>` : ""}</div></li>`).join("")}</ul></div>`).join("");
    // The decision: one line per area, from the first item in each section.
    const first = (k) => adv.find((x) => x.sec === k);
    const L = leagueCtx();
    const dec = [["XI", first("xi")], ["Captain", first("cap")], ["Transfers", first("buy")], ["Chips", adv.filter((x) => x.sec === "chip").find((x) => x.k === "warn") || { t: "Save your chips this week" }]].filter(([, x]) => x);
    const risksN = adv.filter((x) => x.sec === "risk" && x.k !== "good").length;
    const odT = FA.odds && FA.odds.fetched ? ukTime(FA.odds.fetched) : null, nwT = FA.news && FA.news.fetched ? ukTime(FA.news.fetched) : null;
    const decHTML = `<div class="decision"><div class="dec-h"><h3>Your GW${gwNext} decision</h3>${L.text ? `<span class="stance st-${L.stance}">${L.stance === "chase" ? "Chasing" : L.stance === "protect" ? "Protecting a lead" : "Balanced"}</span>` : ""}</div>
      <ol>${dec.map(([k, x]) => `<li><span class="dk">${k}</span> ${x.t}</li>`).join("")}${risksN ? `<li><span class="dk">Check</span> ${risksN} minutes or availability risk${risksN > 1 ? "s" : ""} below before the deadline</li>` : ""}</ol>
      ${L.text ? `<p class="note">${L.text}</p>` : ""}
      ${(() => { const act = Object.keys(NOTES).map(Number).filter((id) => E[id] && noteOf(id)); return act.length ? `<p class="note note-applied"><b>Your notes in this plan:</b> ${act.map((id) => `${esc(E[id].web_name)} (${noteLabel(noteOf(id))}${noteSignals(noteOf(id)).read.length ? ", " + noteSignals(noteOf(id)).read.join(", ") : ""})`).join(" · ")}. <span class="lab lab-asm">Assumption</span></p>` : ""; })()}
      <p class="note src">Sources: squad, bank and free transfers from your FPL Pick Team (${B.live ? "live" : "rebuilt from public data"}); player stats from FPL (Opta), loaded ${new Date(D.generated_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}; bookmaker odds ${odT ? `refreshed ${odT}` : "not loaded: fixture difficulty used instead"}; news ${nwT ? `checked ${nwT}` : "not loaded"}. <span class="lab lab-fact">Fact</span> confirmed data, <span class="lab lab-proj">Projection</span> model estimate, <span class="lab lab-asm">Assumption</span> a judgement call.</p></div>`;
    const capSel = `<div class="capsel"><label>Captain${VK ? ` (GW${VG})` : ""} <select id="gwCap">${xiIds.map((id) => `<option value="${id}" ${LU.cap === id ? "selected" : ""}>${esc(E[id].web_name)} (${xpk(E[id]).toFixed(1)})</option>`).join("")}</select></label><label>Vice-captain${VK ? ` (GW${VG})` : ""} <select id="gwVc">${xiIds.map((id) => `<option value="${id}" ${LU.vc === id ? "selected" : ""}>${esc(E[id].web_name)} (${xpk(E[id]).toFixed(1)})</option>`).join("")}</select></label></div>`;

    const xfList = st.xf.length ? `<ul class="moves">${st.xf.map((t, i) => `<li class="${!B.unlimited && i >= B.ft ? "hit" : ""}"><span><span class="down">${esc(E[t.out].web_name)}</span> <span class="note">£${price(B.sell[t.out] ?? E[t.out].now_cost)}m</span> → <span class="up">${esc(E[t.inn].web_name)}</span> <span class="note">£${price(E[t.inn].now_cost)}m</span> ${!B.unlimited && i >= B.ft ? '<span class="pill sev3">−4 pts</span>' : '<span class="pill ok">Free</span>'} <span class="note">${fmt1(gp1(E[t.inn]) - gp1(E[t.out]))} GW${gwNext}, ${fmt1(gp5(E[t.inn]) - gp5(E[t.out]))} over 5 GWs</span></span><button class="btn sm" data-undo-x="${i}">Undo</button></li>`).join("")}</ul>` : "";

    app.innerHTML = `<section class="view">
      <div class="panel-head"><h2>Current gameweek: GW${gwNext}</h2><span class="note">Deadline ${ev ? new Date(ev.deadline).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : ""} UK</span></div>
      <p class="fresh">${B.src}.${D.source === "live" ? " Checking FPL for changes every minute." : ""}</p>
      ${gwSetupHTML()}
      ${B.pairs.length ? `<p class="note">Transfers already made on FPL for GW${gwNext}: ${B.pairs.map(([o, i]) => `${o ? esc(o.web_name) : "?"} → ${i ? esc(i.web_name) : "?"}`).join(", ")}${B.cost ? ` (−${B.cost} pts)` : ""}.</p>` : ""}
      <div class="ed-sum ${changed ? "changed" : ""}">
        <div><div class="k">Projected GW${gwNext} pts</div><div class="v">${c.pts.toFixed(1)}</div><small class="${dPts > 0.05 ? "up" : dPts < -0.05 ? "down" : ""}">${changed ? `${fmt1(dPts)} vs official team (${c0.pts.toFixed(1)})${c.paid ? `; ${fmt1(dPts - 4 * c.paid)} after the hit` : ""}` : "your official team"}</small></div>
        <div class="${c.hit ? "bad" : ""}"><div class="k">Transfer cost</div><div class="v ${c.hit ? "down" : ""}">${c.hit ? "−" + c.hit + " pts" : "0 pts"}</div><small>${B.fh ? "Free Hit active: unlimited, this week only" : B.unlimited ? "Wildcard active: unlimited" : `${c.n} new, ${Math.max(0, B.ft - c.n)} of ${B.ft} free left${nextHit ? " · next one costs −4" : ""}`}</small></div>
        <div><div class="k">In the bank</div><div class="v ${c.bank < 0 ? "down" : ""}">£${price(c.bank)}m</div><small>${c.n ? `was £${price(B.bank)}m` : `team value £${price(B.value)}m`}</small></div>
        <div><div class="k">Net gain, 5 GWs</div><div class="v ${net > 0.05 ? "up" : net < -0.05 ? "down" : ""}">${c.n ? fmt1(net) : "–"}</div><small>${c.n ? `transfers ${fmt1(c.gain5)}${c.paid ? `, hits −${4 * c.paid}` : ""}` : "make a transfer to see it"}</small></div>
        <div><div class="k">Formation</div><div class="v">${c.formation}</div><small>${changed ? `official ${c0.formation}` : "official"}</small></div>
        <div class="reset"><button class="btn ${changed ? "pri" : ""}" id="gwReset" ${changed ? "" : "disabled"}>Reset to official team</button></div>
      </div>
      ${GWE.msg ? `<p class="ed-msg" role="alert">${esc(GWE.msg)}</p>` : ""}
      ${xfList}
      <div class="ed-grid">
        <div class="panel ed-team"><div class="panel-head"><h3>Your GW${VG} team${VK ? ` <small class="gwk-ahead">look ahead</small>` : ""}</h3><span class="opt-acts">${VK ? `<button type="button" class="btn sm pri" id="gwOptWk" title="Pick the model's best XI, bench order, captain and vice for GW${VG} from your squad. Saved as a plan in this browser.">Optimise GW${VG}</button>${WP ? `<button type="button" class="btn sm" id="gwWkReset">Use GW${gwNext} line-up</button>` : ""}<button type="button" class="btn sm" data-gwk="0">Back to GW${gwNext}</button>` : `<button type="button" class="btn sm pri" id="gwOpt" title="Pick the model's best XI, bench order, captain and vice for GW${gwNext}. Transfers aren't changed.">Optimise line-up</button>${GWE.optPrev ? `<button type="button" class="btn sm" id="gwOptUndo">Undo</button>` : ""}`}</span><span class="note">Each shirt: GW${VG} projected points (captain's doubled), the 3 fixtures from GW${VG} by FDR, and his chance of starting the GW${VG} match</span></div>${wkBar}${wkSum}${capSel}${selBar}${pitch}</div>
        <div class="panel ed-pick" id="gwPick"></div>
      </div>
      <div class="panel adv"><div class="panel-head"><h3>Recommendations for GW${gwNext}</h3><span class="note">For the team as edited. Only what could change your XI, captain, bench, transfers or chips before the deadline.</span></div>${decHTML}<div class="adv-grid">${advHTML}</div>
        <p class="note">${Object.keys(NOTES).some((id) => noteOf(+id)) ? "Your notes are applied to these recommendations. " : ""}xP is minutes-adjusted expected points (appearance, goals, assists, clean sheets, penalties, bonus and defensive contributions under this season's rules). Minutes come from each player's last 5 matches (a start counts at 50+ minutes), blended with his season rate and FPL's chance of playing. Penalty-box touches, shots, chances created and manager comments aren't in FPL's free data, so they aren't used. Tap Why? for the stats and odds behind a call.</p></div>
      <p class="note">${Object.keys(NOTES).some((id) => noteOf(+id)) ? `${Object.keys(NOTES).filter((id) => noteOf(+id)).length} of your notes are applied to this plan. ` : ""}Add your own judgement on any player from his page (tap his name).</p>
      <div class="panel xs-panel" id="gwXfers">${(() => { try { return gwXfersHTML(st); } catch (e) { return `<div class="panel-head"><h3>Transfers to make</h3></div><div class="err">Couldn't build the strategies (${esc(e.message)}).</div>`; } })()}</div>
      <p class="note">Changes here are a sandbox saved in this browser only: make them on the FPL site to make them real. Projected points use the site's expert score (xG, xA, clean sheet odds, defensive contributions, bonus, fixtures and bookmaker odds, minutes, injuries and news). Sale prices follow FPL's rule that you keep half of any rise.</p>
      ${freshness()}
    </section>`;
    drawPicker();
    app.querySelectorAll(".pc.ed").forEach((b) => b.addEventListener("click", () => {
      const id = Number(b.dataset.el);
      if (!GWE.sel) { GWE.sel = id; GWE.msg = ""; }
      else if (GWE.sel === id) GWE.sel = null;
      else if (VK) gwSwap(GWE.sel, id, wkEnsure(VG), xpk, wkSave);
      else gwSwap(GWE.sel, id);
      drawGw();
    }));
    const TL = () => (VK ? wkEnsure(VG) : st), SV = () => (VK ? wkSave() : gwSave());
    app.querySelector('[data-act="cap"]')?.addEventListener("click", () => { const t = TL(); if (t.vc === GWE.sel) t.vc = t.cap; t.cap = GWE.sel; GWE.sel = null; SV(); drawGw(); });
    app.querySelector('[data-act="vc"]')?.addEventListener("click", () => { const t = TL(); if (t.cap === GWE.sel) t.cap = t.vc; t.vc = GWE.sel; GWE.sel = null; SV(); drawGw(); });
    app.querySelectorAll("[data-xs]").forEach((b) => b.addEventListener("click", () => { const p = GWE.xs?.plans[Number(b.dataset.xs)]; if (!p) return; p.moves.forEach((m) => gwTransfer(m.out.id, m.inn.id)); GWE.msg = GWE.msg || `${p.name}: ${p.moves.length} transfer${p.moves.length > 1 ? "s" : ""} applied in the editor.`; drawGw(); window.scrollTo({ top: 0, behavior: "smooth" }); }));
    app.querySelectorAll("[data-adv]").forEach((b) => b.addEventListener("click", () => { const x = GWE.adv[Number(b.dataset.adv)]; if (x && x.act) { gwApply(x.act); drawGw(); } }));
    $("#gwCap")?.addEventListener("change", (ev) => { const v = Number(ev.target.value), t = TL(); if (t.vc === v) t.vc = t.cap; t.cap = v; SV(); drawGw(); });
    $("#gwVc")?.addEventListener("change", (ev) => { const v = Number(ev.target.value), t = TL(); if (t.cap === v) t.cap = t.vc; t.vc = v; SV(); drawGw(); });
    $("#gwOptWk")?.addEventListener("click", () => {
      const o = wkOptimal(st.ids, xpk), nm = (id) => E[id].web_name, val = (x) => x.ids.slice(0, 11).reduce((a, id) => a + xpk(E[id]), 0) + xpk(E[x.cap]);
      const x0 = new Set(LU.ids.slice(0, 11)), x1 = new Set(o.ids.slice(0, 11)), ins = [...x1].filter((id) => !x0.has(id)), outs = [...x0].filter((id) => !x1.has(id));
      const d = val(o) - val(LU), same = !ins.length && o.cap === LU.cap && o.vc === LU.vc && o.ids.slice(11).join() === LU.ids.slice(11).join();
      GWE.sel = null;
      if (same) { GWE.msg = `This is already the model's best line-up for GW${VG}.`; drawGw(); return; }
      wkPlans()[VG] = o; wkSave();
      GWE.msg = `GW${VG} line-up optimised: ${ins.length ? `started ${ins.map(nm).join(", ")} for ${outs.map(nm).join(", ")}; ` : ""}captain ${nm(o.cap)}, vice ${nm(o.vc)}. ${d >= 0.05 ? `+${d.toFixed(1)} projected points that week` : "Same projected points that week"}. Saved as a plan in this browser: FPL only takes the GW${gwNext} line-up now.`;
      drawGw(); });
    $("#gwWkReset")?.addEventListener("click", () => { delete wkPlans()[VG]; wkSave(); GWE.sel = null; GWE.msg = `GW${VG} shows your GW${gwNext} line-up again.`; drawGw(); });
    const missing = st.ids.filter((id) => !(id in FA.summ));
    if (missing.length && D.source === "live" && !GWE.fetching) { GWE.fetching = true; fetchSumm(missing).then(() => { GWE.fetching = false; drawGw(); }).catch(() => { GWE.fetching = false; }); }
    app.querySelector('[data-act="pick"]')?.addEventListener("click", () => $("#gwPick")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    app.querySelector('[data-act="clear"]')?.addEventListener("click", () => { GWE.sel = null; GWE.msg = ""; drawGw(); });
    app.querySelectorAll("[data-undo-x]").forEach((b) => b.addEventListener("click", () => { gwUndo(Number(b.dataset.undoX)); drawGw(); }));
    $("#gwOpt")?.addEventListener("click", () => { gwOptimise(); drawGw(); });
    app.querySelectorAll("[data-gwk]").forEach((b) => b.addEventListener("click", () => { GWE.vk = Number(b.dataset.gwk); GWE.sel = null; GWE.msg = ""; drawGw(); }));
    $("#gwOptUndo")?.addEventListener("click", () => { const p = GWE.optPrev; GWE.optPrev = null; GWE.msg = "";
      if (p && [...p.ids].sort().join() === [...st.ids].sort().join()) { st.ids = p.ids; st.cap = p.cap; st.vc = p.vc; GWE.msg = "Line-up restored to how it was before optimising."; gwSave(); }
      else GWE.msg = "Can't undo: the squad has changed since (a transfer). Use Reset to official team instead.";
      drawGw(); });
    $("#gwReset")?.addEventListener("click", () => { GWE.optPrev = null; GWE.st = { sig: B.sig, ids: [...B.ids], cap: B.cap, vc: B.vc, xf: [] }; GWE.sel = null; GWE.msg = ""; gwSave(); drawGw(); });
  }

  function drawPicker() {
    const box = $("#gwPick"); if (!box) return;
    const st = GWE.st, pk = GWE.pk, sel = GWE.sel ? E[GWE.sel] : null, B = GWE.base;
    const c = gwCalc(st), nextHit = !B.unlimited && c.n >= B.ft;
    box.innerHTML = `<div class="panel-head"><h3>Player picker</h3><span class="note">${sel ? `Replacing <strong>${esc(sel.web_name)}</strong> (sells £${price(st.xf.some((t) => t.inn === sel.id) ? sel.now_cost : B.sell[sel.id] ?? sel.now_cost)}m)` : "Select a player in your team first"}</span></div>
      <div class="pk-ctl">
        <div class="seg" role="group" aria-label="Position">${[[1, "GK"], [2, "DEF"], [3, "MID"], [4, "FWD"]].map(([v, l]) => `<button data-pkpos="${v}" aria-pressed="${v === pk.pos}" ${sel && sel.element_type !== v ? "disabled" : ""}>${l}</button>`).join("")}</div>
        <select id="pkClub" aria-label="Club"><option value="all">All clubs</option>${[...D.teams].sort((a, b) => a.name.localeCompare(b.name)).map((t) => `<option value="${t.id}" ${String(t.id) === String(pk.club) ? "selected" : ""}>${esc(t.name)}</option>`).join("")}</select>
        <select id="pkSort" aria-label="Sort by">${[["p1", `Proj GW${gwNext}`], ["p5", "Proj 5 GWs"], ["price", "Price"], ["form", "Form"], ["own", "Ownership"]].map(([v, l]) => `<option value="${v}" ${v === pk.sort ? "selected" : ""}>${l}</option>`).join("")}</select>
        <input type="search" id="pkQ" placeholder="Search name" value="${esc(pk.q)}">
      </div>
      <p class="pk-hint ${sel && nextHit ? "bad" : ""}">${!sel ? "Tap a player on the pitch, then tap a name here to swap him in." : B.unlimited ? "Chip active: transfers are free." : nextHit ? `You've used your free transfers: this one will cost <strong>−4 pts</strong>.` : `This transfer is free (${B.ft - c.n} of ${B.ft} left).`} Budget £${price(c.bank)}m in the bank.</p>
      <div class="pk-list" id="pkList"></div>`;
    drawPickList();
    box.querySelectorAll("[data-pkpos]").forEach((b) => b.addEventListener("click", () => { pk.pos = Number(b.dataset.pkpos); drawPicker(); }));
    $("#pkClub").addEventListener("change", (e) => { pk.club = e.target.value; drawPickList(); });
    $("#pkSort").addEventListener("change", (e) => { pk.sort = e.target.value; drawPickList(); });
    $("#pkQ").addEventListener("input", debounce(() => { pk.q = $("#pkQ").value; drawPickList(); }, 150));
  }
  function drawPickList() {
    const box = $("#pkList"); if (!box) return;
    const st = GWE.st, pk = GWE.pk, sel = GWE.sel ? E[GWE.sel] : null;
    const q = pk.q.trim().toLowerCase();
    const key = { p1: (e) => gp1(e), p5: (e) => gp5(e), price: (e) => e.now_cost, form: (e) => +e.form || 0, own: (e) => +e.selected_by_percent || 0 }[pk.sort];
    const list = Object.values(E).filter((e) => e.element_type === pk.pos && (pk.club === "all" || String(e.team) === String(pk.club)) && (!q || `${e.web_name} ${e.first_name} ${e.second_name}`.toLowerCase().includes(q)) && (e.minutes > 0 || q || pk.club !== "all" || e.now_cost >= 45))
      .sort((a, b) => key(b) - key(a)).slice(0, 60);
    box.innerHTML = list.length ? list.map((e) => {
      const mine = st.ids.includes(e.id), why = sel && !mine ? gwTransferCheck(sel.id, e) : "";
      const d = sel ? gp1(e) - gp1(sel) : null, code = T[e.team]?.code;
      return `<button type="button" class="pk-row ${mine ? "mine" : ""} ${why ? "no" : ""}" data-in="${e.id}" ${!sel || mine || why ? "disabled" : ""}>
        ${code != null ? `<img src="kit/${code}${e.element_type === 1 ? "_1" : ""}.png" alt="" width="30" height="30" loading="lazy" onerror="this.remove()">` : "<span></span>"}
        <span class="pk-nm"><strong>${esc(e.web_name)}</strong>${availability(e) < 1 ? ` <span class="flag-i ${availability(e) === 0 ? "out" : ""}" title="${esc(e.news)}">!</span>` : ""}<small>${tShort(e.team)} · £${price(e.now_cost)}m · ${e.selected_by_percent}%</small></span>
        <span class="pk-fx">${fxStrip(e.team, gwNext, 3)}</span>
        <span class="pk-p"><strong>${gp1(e).toFixed(1)}</strong><small>${gp5(e).toFixed(1)} / 5</small></span>
        <span class="pk-d">${mine ? '<span class="note">In team</span>' : why ? `<span class="note">${esc(why)}</span>` : d != null ? `<span class="${d >= 0 ? "up" : "down"}">${d >= 0 ? "+" : "−"}${Math.abs(d).toFixed(1)}</span>` : ""}</span>
      </button>`;
    }).join("") : `<p class="empty">No players match.</p>`;
    box.querySelectorAll(".pk-row:not([disabled])").forEach((b) => b.addEventListener("click", () => { gwTransfer(GWE.sel, Number(b.dataset.in)); drawGw(); }));
  }
  // FPL takes the game offline for about an hour after each deadline while it moves to the new gameweek; a server error
  // (5xx) in the 3 hours after a deadline is that, not an expired login.
  function fplUpdating(mt) {
    if (!mt || mt.ok || !/5\d\d/.test(String(mt.reason || ""))) return false;
    const last = Math.max(0, ...D.events.map((e) => Date.parse(e.deadline)).filter((t) => t <= Date.now()));
    return last > 0 && Date.now() - last < 3 * 3600e3;
  }
  const FPL_UPDATING = "FPL is offline while it moves to the new gameweek, as it always is for about an hour after a deadline. Your login is fine; the live team comes back by itself";
  function gwSetupHTML() {
    const B = GWE.base, mt = B.mt;
    if (B.live && !B.stale) return "";
    if (fplUpdating(mt)) return `<p class="note">${FPL_UPDATING}. Reload after then.</p>`;
    const why = !mt ? "Logged-in data only loads on the live site." : mt.reason === "not_configured" ? "The site isn't signed in to your FPL account yet." : mt.reason === "expired" ? "Your saved FPL login has expired or you signed out of FPL." : `FPL login problem (${esc(mt.reason)}).`;
    return `<details class="panel setup" ${mt && mt.reason === "not_configured" ? "open" : ""}><summary><strong>Connect your FPL account</strong> <span class="note">${why}</span></summary>
        <ol>
          <li>On a computer, sign in at <strong>fantasy.premierleague.com</strong> in Chrome, Edge or Firefox and open the Pick Team page.</li>
          <li>Press <strong>F12</strong> (Mac: <strong>⌥⌘J</strong>) and open the <strong>Console</strong> tab. If it asks, type <code>allow pasting</code> and press Enter.</li>
          <li>Paste this line and press Enter. It copies your sign-in token (not your password) to the clipboard:
            <pre><code>const s=[localStorage,sessionStorage].flatMap(x=>Object.keys(x).filter(k=>k.startsWith("oidc.user:")).map(k=>[x,k]))[0];const m=s[1].match(/^oidc\\.user:(.+):([^:]+)$/);copy(JSON.stringify({authority:m[1],client_id:m[2],refresh_token:JSON.parse(s[0][s[1]]).refresh_token}))</code></pre></li>
          <li>In Cloudflare: <strong>Workers &amp; Pages → fc27-planner → Settings → Variables and Secrets → Add</strong>. Type <strong>Secret</strong>, Name <code>FPL_LOGIN</code>, and paste into the <strong>Value</strong> box. Save, then reload this page.</li>
        </ol>
        <p class="note">The token lets the site read your team only; this site never makes changes on FPL. It renews itself every hour. If you sign out of FPL everywhere or it stops working, repeat these steps. Anyone with this site's link will see your GW${gwNext} team before the deadline.</p></details>`;
  }

  // gw: show that gameweek's fixture on each card (the Home squad shows the current gameweek's team and matches).
  function pitchHTML(m, proj, gw) {
    const picks = squadOf(m);
    if (!picks.length) return `<p class="empty">No picks available yet.</p>`;
    const xi = picks.filter((p) => p[1] <= 11), bench = picks.filter((p) => p[1] > 11);
    const card = (p) => {
      const [el, , mult, cap, vc] = p; const e = E[el]; if (!e) return "";
      const nf = gw ? { gw, list: teamFx[e.team][gw] || [] } : nextFx(e.team); const f = nf?.list[0];
      const a = availability(e);
      const flag = a < 1 ? `<span class="flag ${a === 0 ? "out" : ""}" title="${esc(e.news)}">!</span>` : "";
      const pts = e.event_points * (mult || 1);
      const code = T[e.team]?.code;
      return `<div class="pc" data-pid="${e.id}" role="link" tabindex="0" title="Open his page · ${esc(e.first_name + " " + e.second_name)} · ${esc(T[e.team]?.name)} · £${price(e.now_cost)}m${e.news ? " · " + esc(e.news) : ""}">
        <span class="kit">${cap ? '<span class="badge">C</span>' : vc ? '<span class="badge vc">V</span>' : ""}${flag}${code != null ? `<img src="kit/${code}${e.element_type === 1 ? "_1" : ""}.png" alt="${esc(T[e.team]?.name)} ${e.element_type === 1 ? "goalkeeper " : ""}kit" width="56" height="56" decoding="async" onerror="this.parentNode.classList.add('nokit');this.remove()">` : ""}</span>
        <span class="plate">
          <span class="nm">${esc(e.web_name)}</span>
          <span class="pts">${proj ? (proj[el] || 0).toFixed(1) : mult === 0 && p[1] <= 11 ? "–" : pts}</span>
          <span class="fx fdr${f ? f.fdr : 0}">${f ? fxLabel(f) + (nf.list.length > 1 ? " +1" : "") : gw ? "No match" : "No fixture"}</span>
          <span class="meta">${Math.round((own[el] || 0) * 100)}% league</span>
        </span>
      </div>`;
    };
    const rows = [1, 2, 3, 4].map((t) => `<div class="row">${xi.filter((p) => E[p[0]]?.element_type === t).map(card).join("")}</div>`).join("");
    return `<div class="pitch">${rows}</div><div class="bench"><div class="bench-lbl">Bench</div><div class="row">${bench.map(card).join("")}</div></div>`;
  }

