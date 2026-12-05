  // ---------- insights: captains, top scorers and who in the league owned them ----------
  const LP = {};
  async function leaguePicksFor(gw) {
    if (LP[gw]) return LP[gw];
    const r = await fetch(`api/league-picks/${D.league.id}/${gw}`, { cache: "no-store" });
    if (!r.ok || !(r.headers.get("content-type") || "").includes("json")) throw new Error("offline");
    return (LP[gw] = await r.json());
  }
  const gwPoints = (id, gw) => { if (gw === gwCur) return E[id]?.event_points ?? null; const h = FA.summ[id]; if (!h) return null; return h.filter((x) => x[0] === gw).reduce((a, x) => a + (x[2] || 0), 0); };

  // Each gameweek's top scorer, his league owners and the league's captains (shared by Insights and the Overview).
  function leagueHistory() {
    if (INS.histP) return INS.histP;
    return (INS.histP = (async () => {
      const cur = D.events.find((e) => e.id === gwCur);
      const evs = D.events.filter((e) => e.id <= gwCur && (e.finished || e.id === gwCur || e.data_checked)).sort((a, b) => b.id - a.id);
      let offline = false;
      await fetchSumm([...new Set(evs.map((e) => e.most_captained).filter(Boolean))]).catch(() => {});
      const picks = {};
      // The gameweek in progress uses the squads already loaded; finished ones come from the stored copy.
      const live = { gw: gwCur, managers: members.map((x) => ({ entry: x.entry, name: x.player_name, team: x.entry_name, chip: x.m.picks?.chip, picks: squadOf(x.m).map((p) => [p[0], p[2]]) })) };
      await pool(evs.map((e) => e.id), 4, async (gw) => {
        if (gw === gwCur && cur && !cur.finished) { picks[gw] = live; return; }
        try { picks[gw] = await leaguePicksFor(gw); } catch (e) { offline = true; if (gw === gwCur) picks[gw] = live; }
      });
      const rows = evs.map((ev) => {
        const gw = ev.id, inProgress = gw === gwCur && cur && !cur.finished;
        let top = ev.top_element, topPts = ev.top_points;
        if (inProgress || !top) { const best = Object.values(E).reduce((b, e) => (!b || e.event_points > b.event_points ? e : b), null); if (gw === gwCur && best) { top = best.id; topPts = best.event_points; } }
        const cap = ev.most_captained, capPts = cap ? gwPoints(cap, gw) : null;
        const P = picks[gw];
        const ms = P ? P.managers.filter((m) => m.picks && m.picks.length) : [];
        const owners = ms.filter((m) => m.picks.some((x) => x[0] === top));
        const captainers = ms.filter((m) => m.picks.some((x) => x[0] === top && x[1] >= 2));
        const meP = ms.find((m) => m.entry === me);
        const meOwn = meP && meP.picks.find((x) => x[0] === top);
        const lgCap = {}; ms.forEach((m) => { const c = m.picks.find((x) => x[1] >= 2); if (c) lgCap[c[0]] = (lgCap[c[0]] || 0) + 1; });
        const lgTopCap = Object.entries(lgCap).sort((a, b) => b[1] - a[1])[0];
        return { gw, inProgress, cap, capPts, top, topPts, owners, captainers, n: ms.length, meOwn, lgTopCap, P };
      });

      // the league's most-captained player each gameweek, with his score
      await fetchSumm([...new Set(rows.map((r) => (r.lgTopCap ? +r.lgTopCap[0] : 0)).filter(Boolean))]).catch(() => {});
      rows.forEach((r) => { if (r.lgTopCap) { r.lgCapId = +r.lgTopCap[0]; r.lgCapN = r.lgTopCap[1]; r.lgCapPts = gwPoints(r.lgCapId, r.gw); } });
      return { rows, picks, offline, cur };
    })());
  }
  // ---- Transfers made analysis: every transfer since GW1, the player bought against the player sold ----
  // Points come from /api/gwstats (OS.gw); "for you" uses your picks each gameweek (multiplier and automatic subs).
  const TRM = { picks: {} };
  async function myGwPicks(g) {
    if (TRM.picks[g]) return TRM.picks[g];
    try {
      const j = await api(`entry/${me}/event/${g}/picks/`), m = {};
      j.picks.forEach((p) => (m[p.element] = p.multiplier));
      (j.automatic_subs || []).forEach((a) => { if (m[a.element_out] === 1) { m[a.element_in] = 1; m[a.element_out] = 0; } });
      return (TRM.picks[g] = m);
    } catch (e) { return (TRM.picks[g] = null); }
  }
  async function renderTransfersMade() {
    const box = $("#trMade"); if (!box) return;
    const title = `<div class="panel-head"><h3>Transfers made analysis</h3><span class="note">Every transfer since GW1: the player you bought against the player you sold</span></div>`;
    // FPL logs every swap in the order it was clicked, so a wildcard can hold chains (A→B then B→C):
    // merge them into the real move (A→C) and drop any player sold and bought back in the same gameweek.
    const raw = (D.transfers || []).map(([gw, pin, cin, pout, cout]) => ({ gw, pin, cin, pout, cout }));
    // transfers made for the next deadline only show in FPL's public list once it passes: add them from your Pick Team login
    const mt = GWE.mtP ? await GWE.mtP : null, pend = (mt && (mt.latest || mt.last?.latest)) || [];
    pend.filter((x) => !raw.some((t) => t.gw === x.event && t.pin === x.element_in && t.pout === x.element_out))
      .forEach((x) => raw.push({ gw: x.event, pin: x.element_in, cin: x.element_in_cost, pout: x.element_out, cout: x.element_out_cost, pending: true }));
    const trs = [];
    [...new Set(raw.map((t) => t.gw))].forEach((g) => {
      let L = raw.filter((t) => t.gw === g), merged = true;
      while (merged) {
        merged = false;
        for (const p of L) { const q = L.find((x) => x !== p && x.pout === p.pin); if (q) { L = L.filter((x) => x !== p && x !== q); L.push({ gw: g, pout: p.pout, cout: p.cout, pin: q.pin, cin: q.cin, pending: p.pending || q.pending }); merged = true; break; } }
      }
      trs.push(...L.filter((t) => t.pin !== t.pout));
    });
    trs.sort((a, b) => b.gw - a.gw || (E[a.pin]?.element_type || 0) - (E[b.pin]?.element_type || 0));
    if (!trs.length) { box.innerHTML = title + `<p class="note">No transfers yet this season.</p>`; return; }
    const last = await loadOptaGws();
    const played = []; for (let g = 1; g <= last; g++) played.push(g);
    await Promise.all(played.map(myGwPicks));
    if (!$("#trMade")) return;
    const pts = (id, g) => OS.gw[g]?.els[id]?.[OI.PTS] || 0;
    const sum = (id, a, b) => { let t = 0; for (let g = a; g <= b; g++) t += pts(id, g); return t; };
    const forYou = (id, a, b) => { let t = 0; for (let g = a; g <= b; g++) { const m = TRM.picks[g]; if (m && m[id]) t += pts(id, g) * m[id]; } return t; };
    const chipAt = {}; (myM.chips || []).forEach(([n, ev]) => (chipAt[ev] = n));
    const hitAt = {}; (myM.history || []).forEach((h) => (hitAt[h[0]] = h[4] || 0));
    const CHIP = { wildcard: "Wildcard", freehit: "Free Hit" };
    // When did the bought player leave the squad? The next transfer that sold him (Free Hit squads revert after one gameweek).
    const rows = trs.map((t) => {
      const fh = chipAt[t.gw] === "freehit";
      const soldAt = fh ? t.gw + 1 : (trs.filter((x) => x.pout === t.pin && x.gw > t.gw && chipAt[x.gw] !== "freehit").map((x) => x.gw).sort((a, b) => a - b)[0] || null);
      const end = Math.min(last, soldAt ? soldAt - 1 : last), future = t.gw > last;
      const r = { ...t, fh, soldAt, future, chip: CHIP[chipAt[t.gw]] || "",
        inSince: future ? 0 : sum(t.pin, t.gw, last), outSince: future ? 0 : sum(t.pout, t.gw, last),
        inOwned: future || end < t.gw ? 0 : sum(t.pin, t.gw, end), outOwned: future || end < t.gw ? 0 : sum(t.pout, t.gw, end),
        mine: future || end < t.gw ? 0 : forYou(t.pin, t.gw, end), gws: future ? 0 : Math.max(0, end - t.gw + 1),
        valIn: E[t.pin] ? E[t.pin].now_cost - t.cin : 0, valOut: E[t.pout] ? E[t.pout].now_cost - t.cout : 0 };
      r.diff = r.inSince - r.outSince; r.diffOwned = r.inOwned - r.outOwned;
      return r;
    });
    const scored = rows.filter((r) => !r.future && !r.fh);
    const net = scored.reduce((a, r) => a + r.diffOwned, 0), netSince = scored.reduce((a, r) => a + r.diff, 0);
    const hits = Object.values(hitAt).reduce((a, b) => a + b, 0), won = scored.filter((r) => r.diffOwned > 0).length;
    // a wildcard rebuilds the squad, so FPL's one-for-one pairs there are arbitrary: judge it as a whole
    const regular = scored.filter((r) => !r.chip);
    const best = [...regular].sort((a, b) => b.diffOwned - a.diffOwned)[0], worst = [...regular].sort((a, b) => a.diffOwned - b.diffOwned)[0];
    const wcs = [...new Set(scored.filter((r) => r.chip === "Wildcard").map((r) => r.gw))].map((g) => { const L = scored.filter((r) => r.gw === g); return { g, n: L.length, d: L.reduce((a, r) => a + r.diffOwned, 0), inn: L.reduce((a, r) => a + r.inOwned, 0), out: L.reduce((a, r) => a + r.outOwned, 0) }; });
    const nm = (id) => (E[id] ? esc(E[id].web_name) : "?"), sg = (v) => (v > 0 ? "+" : "") + v;
    const cls = (v) => (v > 0 ? "up" : v < 0 ? "down" : "");
    // sold players who are now beating what replaced them over the last 3 gameweeks
    const lg0 = Math.max(1, last - 2);
    const regret = scored.filter((r) => !r.soldAt && r.gw <= lg0 && (TRM.picks[last]?.[r.pin] || 0) > 0 && E[r.pout] && sum(r.pout, lg0, last) - sum(r.pin, lg0, last) >= 6).sort((a, b) => (sum(b.pout, lg0, last) - sum(b.pin, lg0, last)) - (sum(a.pout, lg0, last) - sum(a.pin, lg0, last)))[0];
    const ins = [
      { k: net - hits >= 0 ? "good" : "bad", lab: "Fact", t: `Net ${sg(net - hits)} points from your transfers`, d: `The players you bought outscored the players you sold by ${sg(net)} points while you owned them${hits ? `, less ${hits} points of hits` : ", with no hits taken"}. ${won} of ${scored.length} transfers beat the player sold (${Math.round((won / Math.max(1, scored.length)) * 100)}%).${rows.some((r) => r.fh) ? " Free Hit moves are shown but left out of the totals, because that squad reverted." : ""}` },
      best && best.diffOwned > 0 ? { k: "good", lab: "Fact", t: `Best move: ${nm(best.pout)} → ${nm(best.pin)} (GW${best.gw})`, d: `${sg(best.diffOwned)} points while owned: ${best.inOwned} against ${best.outOwned}. ${nm(best.pin)} has scored ${best.mine} points for you, including captaincy.` } : null,
      ...wcs.map((w) => ({ k: w.d >= 0 ? "good" : "warn", lab: "Fact", t: `GW${w.g} wildcard: ${sg(w.d)} points`, d: `The ${w.n} players you brought in have scored ${w.inn} points while owned, against ${w.out} for the ${w.n} you let go over the same gameweeks. A wildcard rebuilds the whole squad, so the one-for-one pairs below are just how FPL logged it; judge it on this total.` })),
      worst && worst.diffOwned < 0 ? { k: "warn", lab: "Fact", t: `Worst move: ${nm(worst.pout)} → ${nm(worst.pin)} (GW${worst.gw})`, d: `${sg(worst.diffOwned)} points while owned: ${worst.inOwned} against ${worst.outOwned}.` } : null,
      regret ? { k: "info", lab: "Projection", t: `Watch: ${nm(regret.pout)} is outscoring ${nm(regret.pin)} lately`, d: `${sum(regret.pout, lg0, last)} points to ${sum(regret.pin, lg0, last)} over GW${lg0}–${last}. One run of form isn't a reason to reverse a move, but check the Opta stats tab to see if his underlying numbers back it up before your next transfer.` } : null,
    ].filter(Boolean);
    const LB = { Fact: "lab-fact", Projection: "lab-proj" };
    const pl = (id, cost, now) => `<span class="trm-p"><strong>${nm(id)}</strong> <small class="note">${E[id] ? `${tShort(E[id].team)} · ${POSN(E[id])} · ` : ""}£${price(cost)}m${now ? ` <span class="${now > 0 ? "up" : "down"}">${now > 0 ? "▲" : "▼"}${price(Math.abs(now))}</span>` : ""}</small></span>`;
    const gwHead = (g) => `GW${g}${hitAt[g] ? ` <span class="pill warn">−${hitAt[g]} hit</span>` : ""}${CHIP[chipAt[g]] ? ` <span class="pill acc">${CHIP[chipAt[g]]}</span>` : ""}`;
    box.innerHTML = `${title}
      <div class="kpis trm-kpis">
        <div class="kpi"><span class="k">Transfers made</span><span class="v">${rows.length}</span><span class="s">across ${new Set(rows.map((r) => r.gw)).size} gameweeks${rows.some((r) => r.pending) ? `, ${rows.filter((r) => r.pending).length} pending` : ""}</span></div>
        <div class="kpi"><span class="k">Points gained while owned</span><span class="v ${cls(net)}">${sg(net)}</span><span class="s">bought vs sold, same gameweeks</span></div>
        <div class="kpi"><span class="k">Hits taken</span><span class="v">${hits ? "−" + hits : "0"}</span><span class="s">${hits ? `net ${sg(net - hits)}` : "every transfer was free"}</span></div>
        <div class="kpi"><span class="k">Since each transfer</span><span class="v ${cls(netSince)}">${sg(netSince)}</span><span class="s">bought vs sold to GW${last}, kept or not</span></div>
      </div>
      <ul class="insights">${ins.map((i) => `<li class="${i.k}"><div><div class="t">${i.t} <span class="lab ${LB[i.lab]}">${i.lab}</span></div><div class="d">${i.d}</div></div></li>`).join("")}</ul>
      <div class="tbl-wrap"><table class="cards-sm trm-tbl">
        <thead><tr><th>Gameweek</th><th>Sold</th><th>Bought</th><th class="n" title="Points each scored from the transfer gameweek to GW${last}">Sold: pts to date</th><th class="n" title="Points each scored from the transfer gameweek to GW${last}">Bought: pts to date</th><th class="n">Diff</th><th class="n" title="Same comparison, only for the gameweeks you kept the player you bought">While owned</th><th class="n" title="Points the player you bought actually scored for you: starting or auto-subbed in, captaincy included">Pts for you</th></tr></thead>
        <tbody>${rows.map((r) => `<tr class="${r.fh ? "trm-fh" : ""}">
          <td data-label="Gameweek">${gwHead(r.gw)}</td>
          <td data-label="Sold">${pl(r.pout, r.cout, r.valOut)}</td>
          <td data-label="Bought">${pl(r.pin, r.cin, r.valIn)}</td>
          ${r.future ? `<td class="n span" colspan="5"><span class="note">${r.pending ? "Pending: made for " : ""}GW${r.gw}, not played yet</span></td>` : `
          <td data-label="Sold pts to date" class="n">${r.outSince}</td>
          <td data-label="Bought pts to date" class="n">${r.inSince}</td>
          <td data-label="Difference" class="n"><strong class="${cls(r.diff)}">${sg(r.diff)}</strong></td>
          <td data-label="While owned" class="n trm-own"><span class="${cls(r.diffOwned)}">${sg(r.diffOwned)}</span> <small class="note">${r.inOwned}–${r.outOwned} · ${r.gws} GW${r.gws === 1 ? "" : "s"}${r.fh ? " (Free Hit)" : r.soldAt ? `, sold GW${r.soldAt}` : ""}</small></td>
          <td data-label="Pts for you" class="n">${r.mine}</td>`}
        </tr>`).join("")}</tbody>
      </table></div>
      <p class="note"><span class="lab lab-fact">Fact</span> From your FPL transfer history and each gameweek's official points. "To date" counts both players from the gameweek of the transfer to GW${last}, whether or not you still own the player you bought. "While owned" stops when you sold him again. Prices are what you paid and got; the arrow is how each player's price has moved since. Points for you include captaincy, bench boost and automatic subs.</p>`;
  }

  async function renderInsights() {
    if (OFF === undefined) {
      $("#app").innerHTML = `<section class="view"><p class="empty">Loading your GW${gwNext} team from FPL…</p></section>`;
      loadOfficial().then(() => gwEngine().catch(() => null)).then((eng) => { GWE.eng = eng; if (view === "insights") renderInsights(); });
      return;
    }
    // Sub-tabs that don't need the league's gameweek-by-gameweek squads build only their own sections (fast).
    const part = CUR && CUR.src === "insights" ? CUR.id : "review";
    const P = (id, t, msg = "Loading…") => `<div class="panel" id="${id}"><div class="panel-head"><h3>${t}</h3></div><p class="empty">${msg}</p></div>`;
    const quick = { leaders: () => `<div class="panel" id="xgiTop">${xgiTopHTML()}</div><div class="panel" id="defTop">${defTopHTML()}</div><div class="panel">${goalsVsXgHTML()}</div><div class="panel">${bpsTopHTML()}</div>`,
      targets: () => P("valueChart", "Best Value: Price vs Projected Points", "Projecting the next 4 gameweeks…") + `<div class="panel" id="setPieces"></div><div class="panel" id="priceWatch"></div>` + P("minSec", "Minutes security"),
      form: () => P("teamForm", "Team form: expected goals over the last 6") + P("csGrid", "Clean sheet chances, next 5 gameweeks") }[part];
    if (quick) {
      $("#app").innerHTML = `<section class="view"><div class="panel-head"><h2>Insights</h2></div>${quick()}${freshness()}</section>`;
      if (part === "leaders") { wireXgiTop(); wireDefTop(); return; }
      if (part === "targets") renderValue().catch(() => {});
      renderDeep().catch(() => {});
      return;
    }
    $("#app").innerHTML = `<section class="view"><div class="panel-head"><h2>Insights</h2></div><p class="empty">Loading each gameweek's captains, top scorers and your league's squads… The first load of a past gameweek takes a few seconds; after that it's instant.</p></section>`;
    const H = await leagueHistory();
    if (view !== "insights") return;
    const { rows, picks, offline, cur } = H;
    const done = rows.filter((r) => !r.inProgress);
    const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
    INS.rows = rows; INS.picks = picks;
    const capAvg = avg(done.filter((r) => r.capPts != null).map((r) => r.capPts));
    const blanks = done.filter((r) => r.capPts != null && r.capPts <= 3).length;
    const withLg = done.filter((r) => r.n);
    const ownAvg = avg(withLg.map((r) => r.owners.length));
    const iOwned = withLg.filter((r) => r.meOwn).length;
    const pname = (id) => (E[id] ? `${esc(E[id].web_name)} <small class="note">${tShort(E[id].team)}</small>` : "–");
    const names = (ms) => ms.map((m) => esc(String(m.name || "?").split(" ")[0])).join(", ");
    $("#app").innerHTML = `
    <section class="view">
      <div class="panel-head"><h2>Insights</h2></div>
      <div class="panel ki-panel" id="insSummary"><div class="panel-head"><h2>Key insights</h2></div><p class="empty">Analysing every section below…</p></div>
      <div class="panel" id="adviceScore"><p class="empty">Checking how the advice did…</p></div>
      <div class="panel" id="trMade"><div class="panel-head"><h3>Transfers made analysis</h3></div><p class="empty">Loading every transfer and each gameweek's points…</p></div>
      <div class="panel" id="valueChart"><div class="panel-head"><h3>Best Value: Price vs Projected Points</h3></div><p class="empty">Projecting the next 4 gameweeks…</p></div>
      <div class="panel" id="capCost"><div class="panel-head"><h3>Captaincy decisions</h3></div><p class="empty">Loading every gameweek's points…</p></div>
      <div class="panel" id="luck"><div class="panel-head"><h3>Luck tracker: actual vs expected points</h3></div><p class="empty">Loading…</p></div>
      <div class="panel" id="t10moves"><div class="panel-head"><h3>What the top 10 bought and sold</h3></div><p class="empty">Loading…</p></div>
      <div class="panel" id="capShort"><div class="panel-head"><h3>GW${gwNext} captaincy shortlist</h3></div><p class="empty">Working out each player's chance of scoring…</p></div>
      ${offline ? `<p class="note">League ownership for past gameweeks loads on the live site only.</p>` : ""}
      <div class="tbl-wrap"><table class="cards-sm ins-tbl">
        <thead><tr><th>Gameweek</th><th>Most captained (all FPL)</th><th class="n">His points</th><th>Top scorer</th><th class="n">Points</th><th>Owned in your league</th><th>Captained in your league</th><th>You</th></tr></thead>
        <tbody>${rows.map((r) => `<tr class="${r.meOwn ? "me" : ""}">
          <td>GW${r.gw}${r.inProgress ? ' <span class="pill">Live</span>' : ""}</td>
          <td>${r.cap ? pname(r.cap) : "–"}</td>
          <td class="n">${r.capPts == null ? "–" : `<strong>${r.capPts}</strong> <small class="note">(${r.capPts * 2} as C)</small>`}</td>
          <td>${pname(r.top)}${r.inProgress ? ' <small class="note">so far</small>' : ""}</td>
          <td class="n"><strong>${r.topPts ?? "–"}</strong></td>
          <td>${r.n ? `<span class="own-cell"><strong>${r.owners.length} of ${r.n}</strong> <span class="obar"><i style="width:${(r.owners.length / r.n) * 100}%"></i></span><small class="note">${names(r.owners) || "Nobody"}</small></span>` : "–"}</td>
          <td>${r.n ? `<span class="own-cell"><strong>${r.captainers.length}</strong>${r.captainers.length ? ` <small class="note">${names(r.captainers)}</small>` : ""}${r.lgTopCap && E[r.lgTopCap[0]] ? `<small class="note">League's top captain: ${esc(E[r.lgTopCap[0]].web_name)} (${r.lgTopCap[1]})</small>` : ""}</span>` : "–"}</td>
          <td>${r.meOwn ? (r.meOwn[1] >= 2 ? '<span class="pill acc">Captained</span>' : r.meOwn[1] === 0 ? '<span class="pill">On bench</span>' : '<span class="pill ok">Owned</span>') : r.n ? '<span class="note">Didn\'t own</span>' : "–"}</td>
        </tr>`).join("")}</tbody>
      </table></div>
      <p class="note">"Most captained" and "top scorer" are FPL's figures across all managers. Points are the player's own score; a captain doubles them. League ownership uses each manager's squad for that gameweek, including the bench.</p>
      <div class="panel" id="xgiTop">${xgiTopHTML()}</div>
      <div class="panel" id="defTop">${defTopHTML()}</div>
      <div class="panel">${goalsVsXgHTML()}</div>
      <div class="panel">${bpsTopHTML()}</div>
      <div class="panel" id="teamForm"><div class="panel-head"><h3>Team form: expected goals over the last 6</h3></div><p class="empty">Loading…</p></div>
      <div class="panel" id="csGrid"><div class="panel-head"><h3>Clean sheet chances, next 5 gameweeks</h3></div><p class="empty">Loading…</p></div>
      <div class="panel" id="setPieces"></div>
      <div class="panel" id="priceWatch"></div>
      <div class="panel" id="minSec"><div class="panel-head"><h3>Minutes security</h3></div><p class="empty">Loading…</p></div>
      ${freshness()}
    </section>`;
    wireXgiTop(); wireDefTop(); renderAdviceScore().catch(() => {}); renderTransfersMade().catch((e) => { const b = $("#trMade"); if (b) b.innerHTML = `<div class="panel-head"><h3>Transfers made analysis</h3></div><div class="err">Couldn't build this section (${esc(e.message)}).</div>`; }); renderCaptaincy().then(renderValue).then(renderDeep).then(renderSummary).catch((e) => { const b = $("#insSummary"); if (b) b.innerHTML = `<div class="panel-head"><h2>Key insights</h2></div><div class="err">The summary couldn't be built (${esc(e.message)}). Reload to try again.</div>`; });
  }

  // ---- Captaincy shortlist: chance of scoring with a likely range, plus projected captain points ----
  // Expected goals in the match = xG per 90 x expected minutes share x fitness x (bookmakers' expected
  // goals for his team in this match / his team's season xG per game). Chance of scoring = 1 - e^-expected.
  // The range widens with fewer matches played, patchy minutes and fitness doubts.
  const teamXGpg = (team) => { const gp = teamPlayed(team) || 1; return Object.values(E).filter((e) => e.team === team).reduce((a, e) => a + (+e.expected_goals || 0), 0) / gp; };
  function scoreChance(e, TO) {
    const fx = teamFx[e.team][gwNext] || []; if (!fx.length) return null;
    const xg90 = +e.expected_goals_per_90 || 0, mi = minutesInfo(e);
    const share = Math.min(1, mi.avg / 90) * availability(e) * (1 - banMiss(e, 0));
    let lam = 0;
    fx.forEach((f, k) => { const o = k === 0 ? TO[e.team] : null; const tf = o ? Math.min(1.8, Math.max(0.5, o.lam / Math.max(0.6, teamXGpg(e.team)))) : FDR_MULT[f.fdr]; lam += xg90 * share * tf; });
    const games = e.minutes / 90;
    // Uncertainty: fewer matches, swinging minutes, a hot or cold finishing streak and fitness doubts all widen it.
    const h = histOf(e.id); let vol = 0.03;
    if (h && h.length >= 3) { const by = {}; h.forEach(([r, m]) => (by[r] = (by[r] || 0) + m)); const ms = Object.keys(by).map(Number).sort((a, b) => b - a).slice(0, 5).map((r) => Math.min(90, by[r])); const mean = ms.reduce((a, b) => a + b, 0) / ms.length; vol = Math.sqrt(ms.reduce((a, b) => a + (b - mean) ** 2, 0) / ms.length) / 90 * 0.35; }
    const gap = Math.abs(e.goals_scored - (+e.expected_goals || 0));
    let cv = 0.04 + 0.25 / Math.sqrt(Math.max(1, games)) + vol + 0.03 * gap;
    if (mi.avg < 75) cv += 0.08; if (availability(e) < 1) cv += 0.12;
    const P = (l) => 1 - Math.exp(-Math.max(0, l));
    const lo = P(lam * (1 - 1.645 * cv)), hi = P(lam * (1 + 1.645 * cv)), w = hi - lo;
    // Banker / Solid / Punt reflects how reliable the player's numbers are, not the fixture.
    return { p: P(lam), lo, hi, lam, fx, kind: cv <= 0.15 ? "bank" : cv <= 0.21 ? "solid" : "punt" };
  }
  async function renderCaptaincy() {
    const box = $("#capShort"); if (!box) return;
    const pre = Object.values(E).filter((e) => e.element_type >= 3 && e.minutes >= 450 && availability(e) >= 0.75)
      .sort((a, b) => (+b.expected_goals_per_90) * Math.min(1, b.minutes / 900) - (+a.expected_goals_per_90) * Math.min(1, a.minutes / 900)).slice(0, 40).map((e) => e.id);
    try { await ensureFA(pre); } catch (e) { /* season minutes used */ }
    if (!document.body.contains(box)) return;
    const TO = teamOdds();
    const mine = new Set(baseSquad().map((p) => p[0]));
    const lgOwn = {}; members.forEach((x) => squadOf(x.m).forEach((p) => (lgOwn[p[0]] = (lgOwn[p[0]] || 0) + 1)));
    const rows = pre.map((id) => E[id]).filter((e) => sevOf(risks(e, TO)) < 3).map((e) => { const c = scoreChance(e, TO); return c && { e, c, pts: 2 * expertScore(e, 1, TO) }; }).filter(Boolean);
    const sort = store.get("capSort", "pts") === "p" ? "p" : "pts";
    INS.cap = [...rows];
    const list = rows.sort((a, b) => (sort === "p" ? b.c.p - a.c.p : b.pts - a.pts)).slice(0, 10);
    const max = Math.max(0.8, Math.ceil(Math.max(...list.map((r) => r.c.hi)) * 5) / 5);
    const x = (v) => `${(v / max) * 100}%`;
    const ticks = []; for (let t = 0; t <= max + 1e-9; t += 0.2) ticks.push(t);
    const fixTxt = (e, c) => c.fx.map((f) => `${tShort(e.team)} ${f.home ? "v" : "@"} ${tShort(f.opp)} (${f.home ? "H" : "A"})`).join(", ");
    const KIND = { bank: "Banker", solid: "Solid", punt: "Punt" };
    box.innerHTML = `
      <div class="panel-head"><h3>GW${gwNext} captaincy shortlist</h3>
        <div class="seg" role="group" aria-label="Rank by">${[["pts", "Projected points"], ["p", "Chance of scoring"]].map(([v, l]) => `<button data-capsort="${v}" aria-pressed="${v === sort}">${l}</button>`).join("")}</div></div>
      <p class="note">Chance of scoring in GW${gwNext}, with the likely range, and projected points as captain (doubled). Ranked by ${sort === "p" ? "chance of scoring" : "projected captain points"}.</p>
      <div class="cap-chart" role="img" aria-label="Captaincy shortlist: chance of scoring for ${list.length} players">
        <div class="cap-row cap-head"><span></span><span></span><span class="cap-axis">${ticks.map((t) => `<i style="left:${x(t)}">${Math.round(t * 100)}%</i>`).join("")}</span><span class="cap-pts-h">Captain pts</span></div>
        ${list.map((r, i) => `<div class="cap-row ${mine.has(r.e.id) ? "mine" : ""}" title="${esc(r.e.web_name)}: ${pct(r.c.p)} chance of scoring (likely range ${pct(r.c.lo)}–${pct(r.c.hi)}), about ${r.c.lam.toFixed(2)} expected goals, projected ${r.pts.toFixed(1)} captain points">
          <span class="cap-rank">${i + 1}</span>
          <span class="cap-name"><span><strong data-pid="${r.e.id}">${esc(r.e.web_name)}</strong>${mine.has(r.e.id) ? ' <span class="pill acc">Yours</span>' : ""}</span><small>${esc(fixTxt(r.e, r.c))} · <span class="cap-kind k-${r.c.kind}">${KIND[r.c.kind]}</span></small></span>
          <span class="cap-track">${ticks.map((t) => `<i class="cap-grid" style="left:${x(t)}"></i>`).join("")}
            <span class="cap-range k-${r.c.kind}" style="left:${x(r.c.lo)};width:calc(${x(r.c.hi)} - ${x(r.c.lo)})"></span>
            <span class="cap-dot k-${r.c.kind}" style="left:${x(r.c.p)}"></span>
            <span class="cap-val" style="left:${x(r.c.p)}">${pct(r.c.p)}</span></span>
          <span class="cap-pts"><strong>${r.pts.toFixed(1)}</strong><small>${lgOwn[r.e.id] || 0} of ${members.length} own${capCount[r.e.id] ? ` · ${capCount[r.e.id]} captained GW${gwCur}` : ""}</small></span>
        </div>`).join("")}
      </div>
      <div class="cap-legend"><span><i class="cap-dot k-bank"></i><strong>Banker</strong> narrow range</span><span><i class="cap-dot k-solid"></i><strong>Solid</strong></span><span><i class="cap-dot k-punt"></i><strong>Punt</strong> wide range</span></div>
      <p class="note">Dot = best estimate, bar = likely range (90%). Colour shows how sure the estimate is about the player (matches played, steady minutes, fitness), not how hard the fixture is. Chance of scoring uses each player's xG per 90, expected minutes and fitness, and the bookmakers' expected goals for his team in GW${gwNext}. Projected captain points use the site's expert score (form, xG, xA, bonus, fixtures, odds and news), doubled. Updated on every reload.</p>`;
    box.querySelectorAll("[data-capsort]").forEach((b) => b.addEventListener("click", () => { store.set("capSort", b.dataset.capsort); renderCaptaincy(); }));
  }

  // ================= Deeper Insights sections =================
  // Per-gameweek player stats come from /api/gw/{n}: [minutes, points, xG, xA, xG conceded, saves, bonus,
  // defensive contributions, starts]. Finished gameweeks are stored once; the current one is always fresh.
  async function loadGw(gws) {
    INS.gw = INS.gw || {};
    await pool(gws.filter((g) => !INS.gw[g] || g === gwCur), 4, async (g) => {
      try { const r = await fetch(`api/gw/${g}`, { cache: "no-store" }); if (r.ok && (r.headers.get("content-type") || "").includes("json")) INS.gw[g] = (await r.json()).els; } catch (e) { /* skip */ }
    });
  }
  const gwv = (g, id) => (INS.gw && INS.gw[g] && INS.gw[g][id]) || null;
  const gwPts = (g, id) => (gwv(g, id) || [0, 0])[1];
  // Expected points for one player in one gameweek, from that game's xG, xA and xG conceded
  // (appearance, bonus, saves and defensive contributions as they happened).
  function xPtsOf(g, id) {
    const v = gwv(g, id); if (!v || !v[0]) return 0;
    const [m, , xg, xa, xgc, sv, bon, dc] = v, t = E[id]?.element_type || 3, S = SCORE[t], full = m >= 60;
    return (full ? 2 : 1) + xg * S.g + xa * 3 + (full ? S.cs * Math.exp(-xgc) : 0) + (t === 1 ? Math.floor(sv / 3) : 0) + bon
      + ((t === 2 && dc >= 10) || (t >= 3 && dc >= 12) ? 2 : 0) - (t <= 2 && full ? 0.3 * xgc : 0);
  }
  const top10Rivals = () => { const r = members.find((x) => x.entry === me).rank; return [...members].sort((a, b) => a.rank - b.rank).filter((x) => x.entry !== me).slice(0, r <= 10 ? 9 : 10); };
  const picksOf = (g, entry) => { const P = INS.picks && INS.picks[g]; const m = P && P.managers.find((x) => x.entry === entry); return m && m.picks && m.picks.length ? m : null; };
  const finishedGws = () => D.events.filter((e) => e.finished && e.id <= gwCur).map((e) => e.id);

  async function renderDeep() {
    const all = []; for (let g = 1; g <= gwCur; g++) all.push(g);
    await loadGw(all);
    const run = (fn, id, title) => { try { fn(); } catch (e) { const b = $("#" + id); if (b) b.innerHTML = `<div class="panel-head"><h3>${title}</h3></div><div class="err">Couldn't build this section (${esc(e.message)}).</div>`; } };
    run(renderCapCost, "capCost", "Captaincy decisions");
    run(renderLuck, "luck", "Luck tracker");
    run(renderT10Moves, "t10moves", "What the top 10 bought and sold");
    run(renderTeamForm, "teamForm", "Team form");
    run(renderCsGrid, "csGrid", "Clean sheet chances");
    run(renderSetPieces, "setPieces", "Penalty and set-piece takers");
    run(renderPriceWatch, "priceWatch", "Price risers and fallers");
    run(renderMinSec, "minSec", "Minutes security");
  }

  // 1. Captaincy decisions: your captain vs the best captain in your own XI, and vs the top 10's captains
  function renderCapCost() {
    const box = $("#capCost"); if (!box) return;
    const top = top10Rivals(), rows = [];
    finishedGws().forEach((g) => {
      const my = picksOf(g, me); if (!my || !INS.gw[g]) return;
      const xi = my.picks.filter((p) => p[1] > 0), cap0 = my.picks.find((p) => p[1] >= 2); if (!cap0) return;
      // If the captain didn't play, FPL gives the armband to the vice (GW15: this counted the blank captain as yours).
      const vc = my.picks.find((p) => p[2]), cap = (gwv(g, cap0[0]) || [0])[0] === 0 && vc && (gwv(g, vc[0]) || [0])[0] > 0 ? [vc[0], cap0[1], 1] : cap0;
      const best = xi.reduce((b, p) => (gwPts(g, p[0]) > gwPts(g, b[0]) ? p : b), xi[0]);
      const capPts = gwPts(g, cap[0]), lost = (gwPts(g, best[0]) - capPts) * (cap[1] - 1);
      const tc = top.map((x) => picksOf(g, x.entry)).filter(Boolean).map((m) => { let c = m.picks.find((p) => p[1] >= 2); const v = m.picks.find((p) => p[2]); if (c && (gwv(g, c[0]) || [0])[0] === 0 && v && (gwv(g, v[0]) || [0])[0] > 0) c = v; return c ? gwPts(g, c[0]) : null; }).filter((v) => v != null);
      rows.push({ g, cap: cap[0], mult: cap[1], capPts, best: best[0], lost, t10: tc.length ? tc.reduce((a, b) => a + b, 0) / tc.length : null });
    });
    const totLost = rows.reduce((a, r) => a + r.lost, 0), vsT10 = rows.filter((r) => r.t10 != null).reduce((a, r) => a + (r.capPts - r.t10) * (r.mult - 1), 0);
    const right = rows.filter((r) => r.lost === 0).length;
    INS.capCost = { totLost, vsT10, right, n: rows.length };
    box.innerHTML = `
      <div class="panel-head"><h3>Captaincy decisions</h3><span class="note">Your captain against the best captain you could have picked from your own XI, and against the top 10's captains</span></div>
      <div class="kpis">
        <div class="kpi"><span class="k">Points lost to captaincy</span><span class="v ${totLost > 0 ? "down" : ""}">${totLost ? "−" + totLost : "0"}</span><span class="s">Versus the best captain in your XI each week</span></div>
        <div class="kpi"><span class="k">Best possible pick</span><span class="v">${right}<small style="font-size:1rem;color:var(--muted)">/${rows.length}</small></span><span class="s">Gameweeks you captained your top scorer</span></div>
        <div class="kpi"><span class="k">Versus top-10 captains</span><span class="v ${vsT10 >= 0 ? "up" : "down"}">${vsT10 >= 0 ? "+" : "−"}${Math.abs(vsT10).toFixed(0)}</span><span class="s">Captain points gained on the average top-10 captain</span></div>
      </div>
      <div class="tbl-wrap"><table class="cards-sm cc-tbl"><thead><tr><th>Gameweek</th><th>Your captain</th><th class="n">His pts</th><th>Best in your XI</th><th class="n">Pts lost</th><th class="n">Top-10 captain avg</th></tr></thead>
      <tbody>${rows.slice().reverse().map((r) => `<tr><td>GW${r.g}</td><td>${esc(E[r.cap]?.web_name)}${r.mult === 3 ? ' <span class="chip on">TC</span>' : ""}</td><td class="n"><strong>${r.capPts}</strong> <small class="note">(${r.capPts * r.mult} as C)</small></td><td>${r.lost ? esc(E[r.best]?.web_name) + ` <small class="note">${gwPts(r.g, r.best)} pts</small>` : '<span class="pill ok">You picked him</span>'}</td><td class="n ${r.lost ? "down" : ""}">${r.lost ? "−" + r.lost : "0"}</td><td class="n">${r.t10 == null ? "–" : r.t10.toFixed(1)} <small class="${r.capPts >= (r.t10 || 0) ? "up" : "down"}">${r.t10 == null ? "" : (r.capPts >= r.t10 ? "+" : "−") + Math.abs(r.capPts - r.t10).toFixed(1)}</small></td></tr>`).join("")}</tbody></table></div>
      <p class="note">"Points lost" counts the extra captain points you'd have had by captaining your XI's top scorer that week (hindsight, but a useful decision-quality measure). The top-10 average uses the current top 10's captains in each gameweek.</p>`;
  }

  // 2. Luck tracker: actual points vs expected points from xG, xA and xG conceded, same players and multipliers
  function renderLuck() {
    const box = $("#luck"); if (!box) return;
    const top = top10Rivals();
    const teamGw = (g, entry) => { const m = picksOf(g, entry); if (!m || !INS.gw[g]) return null; let a = 0, x = 0; m.picks.forEach(([el, mult]) => { if (mult > 0) { a += gwPts(g, el) * mult; x += xPtsOf(g, el) * mult; } }); return { a, x }; };
    const gws = finishedGws().filter((g) => INS.gw[g]);
    let cm = 0, ct = 0; const series = [];
    const rows = gws.map((g) => {
      const m = teamGw(g, me); const ts = top.map((x) => teamGw(g, x.entry)).filter(Boolean);
      const tl = ts.length ? ts.reduce((a, v) => a + (v.a - v.x), 0) / ts.length : 0;
      if (m) cm += m.a - m.x; ct += tl; series.push({ g, me: cm, t10: ct });
      return { g, m, tl };
    });
    INS.luck = { me: cm, t10: ct };
    const W = 820, H = 220, L = 44, Rr = 90, Tt = 12, B = 26;
    const vals = series.flatMap((v) => [v.me, v.t10, 0]); const lo = Math.floor(Math.min(...vals) / 10) * 10, hi = Math.ceil(Math.max(...vals) / 10) * 10 || 10;
    const X = (g) => L + ((g - gws[0]) / Math.max(1, gws[gws.length - 1] - gws[0])) * (W - L - Rr), Y = (v) => Tt + (1 - (v - lo) / (hi - lo || 1)) * (H - Tt - B);
    let svg = ""; for (let v = lo; v <= hi; v += Math.max(5, Math.round((hi - lo) / 5 / 5) * 5)) svg += `<line class="${v === 0 ? "zero" : "grid"}" x1="${L}" x2="${W - Rr}" y1="${Y(v)}" y2="${Y(v)}"/><text class="ax" x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${v > 0 ? "+" : ""}${v}</text>`;
    gws.forEach((g) => (svg += `<text class="ax" x="${X(g)}" y="${H - 6}" text-anchor="middle">${g}</text>`));
    const path = (k) => series.map((v, i) => `${i ? "L" : "M"}${X(v.g).toFixed(1)},${Y(v[k]).toFixed(1)}`).join("");
    const last = series[series.length - 1] || { me: 0, t10: 0, g: 1 };
    let ym = Y(last.me), yt = Y(last.t10); if (Math.abs(ym - yt) < 15) { const mid = (ym + yt) / 2, up = last.me >= last.t10; ym = mid + (up ? -8 : 8); yt = mid + (up ? 8 : -8); }
    svg += `<path class="riv" d="${path("t10")}"/><path class="mine" d="${path("me")}"/><text class="lbl-rv" x="${X(last.g) + 8}" y="${yt + 4}">Top 10 ${last.t10 >= 0 ? "+" : ""}${last.t10.toFixed(0)}</text><text class="lbl-me" x="${X(last.g) + 8}" y="${ym + 4}">You ${last.me >= 0 ? "+" : ""}${last.me.toFixed(0)}</text>`;
    const verdict = cm >= 15 ? "You've been lucky: your players have outscored their underlying numbers. Expect some regression; don't chase more of the same." : cm <= -15 ? "You've been unlucky: your players' chances haven't turned into points. Stick with the process; returns usually catch up." : "Your points are close to what your players' chances deserved: results reflect your picks.";
    box.innerHTML = `
      <div class="panel-head"><h3>Luck tracker: actual vs expected points</h3><span class="note">Cumulative points above (+) or below (−) what your starters' xG, xA and clean sheet chances deserved</span></div>
      <p class="lede"><strong>${cm >= 0 ? "+" : "−"}${Math.abs(cm).toFixed(0)} pts</strong> versus expected over ${gws.length} gameweeks (top-10 average ${ct >= 0 ? "+" : "−"}${Math.abs(ct).toFixed(0)}). ${verdict}</p>
      <div class="legend"><span><i style="background:var(--s-me)"></i>You</span><span><i style="background:var(--s-them)"></i>Top-10 average</span></div>
      <div style="overflow-x:auto"><div class="chart" style="min-width:560px"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cumulative luck, you against the top-10 average">${svg}</svg></div></div>
      <div class="tbl-wrap"><table class="cards-sm"><thead><tr><th>Gameweek</th><th class="n">Your points</th><th class="n">Expected</th><th class="n">Luck</th><th class="n">Top-10 avg luck</th></tr></thead>
      <tbody>${rows.slice().reverse().map((r) => r.m ? `<tr><td>GW${r.g}</td><td class="n">${r.m.a}</td><td class="n">${r.m.x.toFixed(1)}</td><td class="n ${r.m.a - r.m.x >= 0 ? "up" : "down"}"><strong>${r.m.a - r.m.x >= 0 ? "+" : "−"}${Math.abs(r.m.a - r.m.x).toFixed(1)}</strong></td><td class="n">${r.tl >= 0 ? "+" : "−"}${Math.abs(r.tl).toFixed(1)}</td></tr>` : "").join("")}</tbody></table></div>
      <p class="note">Expected points use each player's xG and xA in that game (goal points by position, 3 per assist), clean sheet chance from xG conceded, plus appearance, bonus, saves and defensive contribution points as they happened. Points are before automatic substitutions and hits, for your starters with captaincy, so both columns cover the same players.</p>`;
  }

  // 3. What the top 10 bought and sold for the latest gameweek
  function renderT10Moves() {
    const box = $("#t10moves"); if (!box) return;
    const g = gwCur, top = top10Rivals(), ins = {}, outs = {}, per = [];
    top.forEach((x) => {
      const now = picksOf(g, x.entry), prev = picksOf(g - 1, x.entry); if (!now || !prev) return;
      const a = new Set(now.picks.map((p) => p[0])), b = new Set(prev.picks.map((p) => p[0]));
      const i = [...a].filter((el) => !b.has(el)), o = [...b].filter((el) => !a.has(el));
      const fh = now.chip === "freehit" || prev.chip === "freehit", wc = now.chip === "wildcard";
      if (!fh) { i.forEach((el) => (ins[el] = (ins[el] || []).concat(x))); o.forEach((el) => (outs[el] = (outs[el] || []).concat(x))); }
      const h = x.m.history.find((r) => r[0] === g);
      per.push({ x, i, o, fh, wc, cost: h ? h[4] : 0 });
    });
    const mine = new Set(baseSquad().map((p) => p[0]));
    const list = (m, cls) => Object.entries(m).sort((a, b) => b[1].length - a[1].length).slice(0, 8).map(([el, xs]) => `<li><span><strong>${esc(E[el]?.web_name)}</strong>${mine.has(+el) ? ' <span class="pill acc">Yours</span>' : ""} <small class="note">${POSN(E[el])} · ${tShort(E[el].team)} · £${price(E[el].now_cost)}m</small></span><span class="${cls}">${xs.length} · ${xs.map((x) => esc(firstName(x))).join(", ")}</span></li>`).join("") || '<li class="empty">None</li>';
    INS.t10moves = { ins, outs };
    box.innerHTML = `
      <div class="panel-head"><h3>What the top 10 bought and sold for GW${g}</h3><span class="note">Squad changes from GW${g - 1} to GW${g}. Next week's moves show after the GW${gwNext} deadline, when FPL makes squads public.</span></div>
      <div class="v-lists">
        <div class="v-box good"><h3>Bought</h3><ul class="plist mv-list">${list(ins, "up")}</ul></div>
        <div class="v-box bad"><h3>Sold</h3><ul class="plist mv-list">${list(outs, "down")}</ul></div>
      </div>
      <div class="tbl-wrap"><table class="cards-sm"><thead><tr><th>Manager</th><th>In</th><th>Out</th><th class="n">Hit</th></tr></thead><tbody>${per.map((r) => `<tr><td>${esc(r.x.player_name)}${r.fh ? ' <span class="chip on">FH</span>' : r.wc ? ' <span class="chip on">WC</span>' : ""}</td><td>${r.fh ? '<span class="note">Free Hit (temporary)</span>' : r.i.map((el) => esc(E[el]?.web_name)).join(", ") || '<span class="note">No transfers</span>'}</td><td>${r.fh ? "" : r.o.map((el) => esc(E[el]?.web_name)).join(", ")}</td><td class="n">${r.cost ? "−" + r.cost : "0"}</td></tr>`).join("")}</tbody></table></div>
      <p class="note">Free Hit squads are temporary, so they aren't counted as buys or sales.</p>`;
  }

  // 4. Team form: xG for and against per match over the last 6, with a trend (last 3 vs the 3 before)
  function teamForm() {
    if (INS.form) return INS.form;
    const xgf = {}; // team -> gw -> xG
    Object.entries(INS.gw || {}).forEach(([g, els]) => Object.entries(els).forEach(([id, v]) => { const t = E[id]?.team; if (!t) return; ((xgf[t] = xgf[t] || {})[g] = (xgf[t][g] || 0) + v[2]); }));
    const out = {};
    D.teams.forEach((t) => {
      const games = finishedGws().filter((g) => (teamFx[t.id][g] || []).length).slice(-6).map((g) => {
        const n = teamFx[t.id][g].length, opp = teamFx[t.id][g].map((f) => f.opp);
        return { g, f: ((xgf[t.id] || {})[g] || 0) / n, a: opp.reduce((s2, o) => s2 + ((xgf[o] || {})[g] || 0), 0) / n };
      });
      const avg = (arr, k) => (arr.length ? arr.reduce((s2, x) => s2 + x[k], 0) / arr.length : 0);
      const l3 = games.slice(-3), p3 = games.slice(-6, -3);
      out[t.id] = { f: avg(games, "f"), a: avg(games, "a"), df: avg(l3, "f") - avg(p3, "f"), da: avg(l3, "a") - avg(p3, "a"), n: games.length };
    });
    return (INS.form = out);
  }
  function renderTeamForm() {
    const box = $("#teamForm"); if (!box) return;
    const F = teamForm(), mineTeams = new Set(baseSquad().map((p) => E[p[0]].team));
    const arrow = (d, good) => (Math.abs(d) < 0.15 ? '<span class="note">→</span>' : (d > 0) === good ? `<span class="up">▲ ${Math.abs(d).toFixed(2)}</span>` : `<span class="down">▼ ${Math.abs(d).toFixed(2)}</span>`);
    const rows = D.teams.map((t) => ({ t, ...F[t.id] })).sort((a, b) => (b.f - b.a) - (a.f - a.a));
    box.innerHTML = `
      <div class="panel-head"><h3>Team form: expected goals over the last 6</h3><span class="note">Per match. Arrows compare the last 3 with the 3 before; green is improving</span></div>
      <div class="tbl-wrap"><table class="fx-tbl cards-sm"><thead><tr><th>Team</th><th class="n">Attack: xG for</th><th class="n">Trend</th><th class="n">Defence: xG against</th><th class="n">Trend</th><th class="n">xG difference</th><th>Next 3</th></tr></thead>
      <tbody>${rows.map((r) => `<tr class="${mineTeams.has(r.t.id) ? "me" : ""}"><td>${esc(r.t.name)}</td><td class="n"><strong>${r.f.toFixed(2)}</strong></td><td class="n">${arrow(r.df, true)}</td><td class="n"><strong>${r.a.toFixed(2)}</strong></td><td class="n">${arrow(r.da, false)}</td><td class="n ${r.f - r.a >= 0 ? "up" : "down"}">${r.f - r.a >= 0 ? "+" : "−"}${Math.abs(r.f - r.a).toFixed(2)}</td><td>${fxStrip(r.t.id, gwNext, 3)}</td></tr>`).join("")}</tbody></table></div>
      <p class="note">Built from every player's xG in each game (Opta, via FPL). Unlike FPL's fixture difficulty, which barely changes, this shows how teams are actually playing now: target attackers facing leaky defences and defenders facing toothless attacks. Highlighted rows are clubs you own players from.</p>`;
  }

  // 6. Clean sheet chances for every club over the next 5 gameweeks
  function renderCsGrid() {
    const box = $("#csGrid"); if (!box) return;
    const F = teamForm(), TO = teamOdds();
    const gws = []; for (let g = gwNext; g < gwNext + 5 && g <= 38; g++) gws.push(g);
    const cs = (t, g, i) => (teamFx[t][g] || []).map((f, k) => { if (i === 0 && k === 0 && TO[t]) return TO[t].cs; const lam = (0.5 * F[t].a + 0.5 * F[f.opp].f) * (f.home ? 0.9 : 1.1); return Math.exp(-Math.max(0.2, lam)); });
    const rows = D.teams.map((t) => { const v = gws.map((g, i) => cs(t.id, g, i)); const flat = v.flat(); return { t, v, avg: flat.length ? flat.reduce((a, b) => a + b, 0) / gws.length : 0 }; }).sort((a, b) => b.avg - a.avg);
    const mineTeams = {}; baseSquad().forEach((p) => { const e = E[p[0]]; if (e.element_type <= 2) mineTeams[e.team] = (mineTeams[e.team] || 0) + 1; });
    const cell = (t, g, arr) => { const l = teamFx[t][g] || []; if (!l.length) return '<td class="cs-cell"><span class="note">Blank</span></td>'; return `<td class="cs-cell">${arr.map((p, k) => `<span class="cs-chip" style="--p:${p.toFixed(3)}" title="${esc(T[t].name)} v ${esc(T[l[k].opp].name)}: ${pct(p)} clean sheet chance">${pct(p)} <small>${esc(tShort(l[k].opp))}${l[k].home ? "" : " (A)"}</small></span>`).join("")}</td>`; };
    box.innerHTML = `
      <div class="panel-head"><h3>Clean sheet chances, next 5 gameweeks</h3><span class="note">Every club, best defensive run first</span></div>
      <div class="tbl-wrap"><table class="fx-tbl cs-tbl"><thead><tr><th>Team</th><th class="n">Avg</th>${gws.map((g) => `<th>GW${g}</th>`).join("")}</tr></thead>
      <tbody>${rows.map((r) => `<tr class="${mineTeams[r.t.id] ? "me" : ""}"><td>${esc(r.t.name)}${mineTeams[r.t.id] ? ` <span class="pill acc" title="Your goalkeepers and defenders">${mineTeams[r.t.id]}</span>` : ""}</td><td class="n"><strong>${pct(r.avg)}</strong></td>${gws.map((g, i) => cell(r.t.id, g, r.v[i])).join("")}</tr>`).join("")}</tbody></table></div>
      <p class="note">GW${gwNext} uses bookmaker odds where available. Later gameweeks blend the club's recent xG against with the opponent's recent xG for, with a home/away adjustment. A clean sheet is worth 4 points to goalkeepers and defenders. Numbers on highlighted rows count your goalkeepers and defenders from that club.</p>`;
  }

  // 5. Penalty and set-piece takers, with changes since this browser last looked
  function renderSetPieces() {
    const box = $("#setPieces"); if (!box) return;
    const mine = new Set(baseSquad().map((p) => p[0]));
    const by = (t, key, n) => Object.values(E).filter((e) => e.team === t && e[key] === n);
    const fmtP = (arr) => arr.length ? arr.map((e) => `${esc(e.web_name)}${mine.has(e.id) ? ' <span class="pill acc">Yours</span>' : ""} <small class="note">£${price(e.now_cost)}m</small>`).join(", ") : '<span class="note">–</span>';
    const snap = {}; D.teams.forEach((t) => (snap[t.id] = [by(t.id, "penalties_order", 1).map((e) => e.id), by(t.id, "corners_and_indirect_freekicks_order", 1).map((e) => e.id), by(t.id, "direct_freekicks_order", 1).map((e) => e.id)]));
    const prev = store.get("spSnap", null), changes = [];
    if (prev) D.teams.forEach((t) => ["penalties", "corners", "direct free kicks"].forEach((label, i) => { const a = (prev[t.id] || [[], [], []])[i] || [], b = snap[t.id][i]; if (a.join() !== b.join() && b.length) changes.push(`${esc(T[t.id].name)} ${label}: now <strong>${b.map((id) => esc(E[id]?.web_name)).join(", ")}</strong>${a.length ? ` (was ${a.map((id) => esc(E[id]?.web_name || "?")).join(", ")})` : ""}`); }));
    if (!prev || changes.length) store.set("spSnap", snap);
    box.innerHTML = `
      <div class="panel-head"><h3>Penalty and set-piece takers</h3><span class="note">First choice by club, from FPL's taker orders</span></div>
      ${changes.length ? `<div class="ban-strip ret"><span class="k">Changed</span>${changes.map((c) => `<span class="ban-item">${c}</span>`).join("")}</div>` : ""}
      <div class="tbl-wrap"><table class="fx-tbl cards-sm"><thead><tr><th>Team</th><th>Penalties</th><th>2nd on pens</th><th>Corners and indirect free kicks</th><th>Direct free kicks</th></tr></thead>
      <tbody>${D.teams.map((t) => `<tr><td>${esc(t.name)}</td><td>${fmtP(by(t.id, "penalties_order", 1))}</td><td>${fmtP(by(t.id, "penalties_order", 2))}</td><td>${fmtP(by(t.id, "corners_and_indirect_freekicks_order", 1))}</td><td>${fmtP(by(t.id, "direct_freekicks_order", 1))}</td></tr>`).join("")}</tbody></table></div>
      <p class="note">A penalty is worth about 0.76 expected goals, so a cheap first-choice taker is often the best value on the market. Changes are tracked from the last time this browser saw the list.</p>`;
  }

  // 7. Price risers and fallers across all players (FPL's own progress and projections)
  function renderPriceWatch() {
    const box = $("#priceWatch"); if (!box) return;
    const mine = new Set(baseSquad().map((p) => p[0])), top = top10Rivals();
    const own10 = {}; top.forEach((x) => squadOf(x.m).forEach((p) => (own10[p[0]] = (own10[p[0]] || 0) + 1)));
    const all = Object.values(E).map((e) => ({ e, pm: priceMove(e) }));
    const risers = all.filter((x) => x.pm.cls === "up").sort((a, b) => b.pm.pct - a.pm.pct).slice(0, 10);
    const fallers = all.filter((x) => x.pm.cls === "down").sort((a, b) => a.pm.pct - b.pm.pct).slice(0, 10);
    const row = (x) => { const net = (x.e.transfers_in_event || 0) - (x.e.transfers_out_event || 0); return `<li data-pid="${x.e.id}"><span><strong>${esc(x.e.web_name)}</strong>${mine.has(x.e.id) ? ' <span class="pill acc">Yours</span>' : ""} <small class="note">${POSN(x.e)} · ${tShort(x.e.team)} · £${price(x.e.now_cost)}m · ${own10[x.e.id] || 0} of ${top.length} top-10 own</small></span><span class="pmove"><span><strong class="${x.pm.cls}">${x.pm.pct > 0 ? "+" : ""}${x.pm.pct.toFixed(0)}%</strong> ${pbar(x.pm.pct)}</span><small class="${x.pm.cls}">${x.pm.txt} · net ${net > 0 ? "+" : ""}${kfmt(net)}</small></span></li>`; };
    const myFall = fallers.filter((x) => mine.has(x.e.id)), myRise = risers.filter((x) => mine.has(x.e.id));
    INS.priceWatch = { myFall, myRise };
    box.innerHTML = `
      <div class="panel-head"><h3>Price risers and fallers</h3><span class="note">FPL's progress towards the next overnight price change (±100% = change)</span></div>
      ${myFall.length ? `<div class="ban-strip"><span class="k">Your players falling</span>${myFall.map((x) => `<span class="ban-item"><strong>${esc(x.e.web_name)}</strong>: ${x.pm.txt}</span>`).join("")}<span class="note">Sell before the drop if you were planning to anyway.</span></div>` : ""}
      <div class="v-lists">
        <div class="v-box good"><h3>Likely to rise</h3><ul class="plist pw-list">${risers.map(row).join("") || '<li class="empty">None close</li>'}</ul></div>
        <div class="v-box bad"><h3>Likely to fall</h3><ul class="plist pw-list">${fallers.map(row).join("") || '<li class="empty">None close</li>'}</ul></div>
      </div>
      <p class="note">Buying before a rise and selling before a fall builds team value: you keep half of every £0.1m rise. Projections use FPL's own price-change data and refresh on every load.</p>`;
  }

  // 9. Minutes security: how nailed each player is, from every gameweek's minutes and starts
  function renderMinSec() {
    const box = $("#minSec"); if (!box) return;
    const fin = finishedGws().filter((g) => INS.gw[g]);
    const sec = (e) => {
      const games = fin.filter((g) => (teamFx[e.team][g] || []).length);
      if (!games.length) return null;
      const mins = games.map((g) => (gwv(g, e.id) || [0])[0]), starts = games.reduce((a, g) => a + ((gwv(g, e.id) || [])[8] || 0), 0);
      const early = games.filter((g) => { const v = gwv(g, e.id); return v && v[8] >= 1 && v[0] < 60 && (teamFx[e.team][g] || []).length === 1; }).length;
      const avgM = mins.reduce((a, b) => a + b, 0) / games.length, last3 = mins.slice(-3);
      const idx = Math.round(100 * (0.55 * Math.min(1, starts / games.length) + 0.25 * (starts ? 1 - early / starts : 0) + 0.2 * Math.min(1, avgM / 90)));
      return { games: games.length, starts, early, avgM, last3, idx };
    };
    const top = top10Rivals(), own10 = {}; top.forEach((x) => squadOf(x.m).forEach((p) => (own10[p[0]] = (own10[p[0]] || 0) + 1)));
    const mineIds = baseSquad().map((p) => p[0]);
    const tmpl = Object.keys(own10).map(Number).filter((id) => !mineIds.includes(id) && own10[id] >= 3 && E[id]?.element_type > 1);
    const rows = [...mineIds.map((id) => ({ id, mine: true })), ...tmpl.map((id) => ({ id, mine: false }))].map((r) => ({ ...r, e: E[r.id], s: sec(E[r.id]) })).filter((r) => r.s && r.e.element_type > 1).sort((a, b) => a.s.idx - b.s.idx);
    const pill = (i) => (i >= 80 ? '<span class="pill ok">Secure</span>' : i >= 60 ? '<span class="pill sev2">Watch</span>' : '<span class="pill sev3">Risk</span>');
    INS.minSec = rows.filter((r) => r.mine && r.s.idx < 60 && baseSquad().find((p) => p[0] === r.id)[1] <= 11);
    box.innerHTML = `
      <div class="panel-head"><h3>Minutes security</h3><span class="note">Your outfield players and those owned by 3+ of the top 10, riskiest first</span></div>
      <div class="tbl-wrap cmpct" data-cl="Security"><table class="cards-sm ms-tbl"><thead><tr><th>Player</th><th>Security</th><th class="n">Index</th><th class="n">Starts</th><th class="n">Subbed off early</th><th class="n">Avg mins</th><th class="n">Last 3</th></tr></thead>
      <tbody>${rows.map((r) => `<tr class="${r.mine ? "me" : ""}" data-pid="${r.id}" data-cv="${r.s.idx}"><td><span class="mgr"><span>${esc(r.e.web_name)}${r.mine ? ' <span class="pill acc">Yours</span>' : ` <small class="note">${own10[r.id]} of ${top.length} top-10 own</small>`}</span><small>${POSN(r.e)} · ${tShort(r.e.team)}</small></span></td><td>${pill(r.s.idx)}</td><td class="n"><strong>${r.s.idx}</strong></td><td class="n">${r.s.starts} of ${r.s.games}</td><td class="n">${r.s.early}</td><td class="n">${Math.round(r.s.avgM)}</td><td class="n">${r.s.last3.join(", ")}</td></tr>`).join("")}</tbody></table></div>
      <p class="note">Index out of 100: 55% share of games started, 25% how often he lasts 60 minutes once started, 20% average minutes. Secure 80+, watch 60–79, risk under 60. A player who doesn't start doesn't score.</p>`;
  }

  // ---- Key insights: a summary of everything on the Insights tab, rebuilt on every load ----
  // Cards pick the single most useful finding from each section; "What's changed" compares with the last
  // snapshot this browser saw (kept until something changes, or for 24 hours) to show trends between refreshes.
  const INS = {};
  function renderSummary() {
    const box = $("#insSummary"); if (!box) return;
    if (D.source === "live" && !INS.poolFetched) {
      INS.poolFetched = true;
      const att0 = Object.values(E).filter((e) => e.element_type >= 3 && e.minutes >= minMins() && (+e.expected_goals_per_90) >= 0.25).sort((a, b) => (a.goals_scored - (+a.expected_goals || 0)) - (b.goals_scored - (+b.expected_goals || 0))).slice(0, 10);
      const bps0 = Object.values(E).filter((e) => e.minutes >= minMins()).sort((a, b) => b.bps / b.minutes - a.bps / a.minutes).slice(0, 10);
      const val0 = INS.value ? INS.value.best.slice(0, 10).map((d) => d.e) : [];
      fetchSumm([...att0, ...bps0, ...val0].map((e) => e.id)).then(prefetchBuyPool).then(() => { if (view === "insights") renderSummary(); }).catch(() => {});
    }
    INS.swap = null;
    const TO = teamOdds();
    const mineIds = baseSquad().map((p) => p[0]), mine = new Set(mineIds);
    const lgOwn = {}; members.forEach((x) => squadOf(x.m).forEach((p) => (lgOwn[p[0]] = (lgOwn[p[0]] || 0) + 1)));
    const N = members.length;
    const fx = (e) => { const l = teamFx[e.team][gwNext] || []; return l.length ? l.map((f) => `${f.home ? "v" : "@"} ${tShort(f.opp)}`).join(", ") : "blank"; };
    const okFit = (e) => availability(e) >= 0.75 && e.status !== "s";
    const cards = [];

    // 1. Captain
    const cap = (INS.cap || []).slice().sort((a, b) => b.pts - a.pts);
    if (cap.length) {
      const c = cap[0], diff = cap.find((r) => r !== c && (lgOwn[r.e.id] || 0) <= 3 && r.pts >= c.pts * 0.8);
      const ec = GWE.eng && GWE.eng.adv.find((x) => x.sec === "cap" && x.capId);
      if (ec) {
        const e = E[ec.capId], v = E[ec.vcId];
        cards.push({ k: "cap", label: "Captain (your GW plan)", head: e.web_name, mine: true, sub: `${gp1(e).toFixed(1)} xP · ${pct((scoreChance(e, TO) || {}).p || 0)} to score · ${fx(e)} · vice ${esc(v.web_name)}`,
          foot: `${ec.t.includes("close call") ? "Close call; see the Current gameweek tab for why. " : ""}${!mine.has(c.e.id) ? `Top projected captain overall: <strong>${esc(c.e.web_name)}</strong> (${c.pts.toFixed(1)} pts), not in your squad` : `Owned by ${lgOwn[e.id] || 0} of ${N} in your league`}` });
      } else
      cards.push({ k: "cap", label: "Captain", head: c.e.web_name, mine: mine.has(c.e.id),
        sub: `${c.pts.toFixed(1)} projected captain pts · ${pct(c.c.p)} to score · ${fx(c.e)}`,
        foot: diff ? `Differential: <strong>${esc(diff.e.web_name)}</strong> (${diff.pts.toFixed(1)} pts, ${lgOwn[diff.e.id] || 0} of ${N} own)` : `Owned by ${lgOwn[c.e.id] || 0} of ${N} in your league` });
      const likely = cap.slice().sort((a, b) => b.c.p - a.c.p)[0];
      if (likely && likely !== c) cards.push({ k: "goal", label: "Most likely scorer", head: likely.e.web_name, mine: mine.has(likely.e.id), sub: `${pct(likely.c.p)} chance of scoring ${fx(likely.e)} · ${likely.c.kind === "bank" ? "Banker" : likely.c.kind === "solid" ? "Solid" : "Punt"}`, foot: `${likely.pts.toFixed(1)} projected captain pts` });
    }
    // 2. Best value buy and weakest value in your squad
    if (INS.value) {
      const bv = INS.value.best.find((d) => !mine.has(d.e.id) && buySecure(d.e).ok);
      if (bv) cards.push({ k: "buy", label: "Best value buy", head: bv.e.web_name, sub: `£${bv.x.toFixed(1)}m · ${bv.y.toFixed(1)} pts over 4 GWs · +${bv.res.toFixed(1)} above the value line`, foot: `${POSN(bv.e)} · ${tShort(bv.e.team)} · ${lgOwn[bv.e.id] || 0} of ${N} own` });
      const fit = (d) => INS.value.icpt + INS.value.slope * d;
      const starters = baseSquad().filter((p) => p[1] <= 11).map((p) => E[p[0]]);
      const myVal = starters.filter((e) => e.element_type >= 2 && e.minutes >= 300).map((e) => { const y = expertScore(e, 4, TO); return { e, y, res: y - fit(e.now_cost / 10) }; }).sort((a, b) => a.res - b.res);
      const w = myVal[0];
      if (w && w.res < -2) {
        const budget = (OFF && OFF.bank != null ? OFF.bank : myM.picks?.bank ?? lastHist(myM)[8]) + sellPrice(w.e.id);
        const tc = {}; mineIds.forEach((id) => (tc[E[id].team] = (tc[E[id].team] || 0) + 1));
        const rep = Object.values(E).filter((e) => e.element_type === w.e.element_type && !mine.has(e.id) && e.now_cost <= budget && okFit(e) && e.minutes >= minMins() && buySecure(e).ok && ((tc[e.team] || 0) - (e.team === w.e.team ? 1 : 0)) < 3)
          .map((e) => ({ e, y: expertScore(e, 4, TO) })).sort((a, b) => b.y - a.y)[0];
        INS.swap = rep && rep.y > w.y + 3 ? { out: w.e, inn: rep.e, gain: rep.y - w.y } : null;
        // One decision across the site: defer to the GW transfer plan (best-XI gain, free transfers, bank).
        const planBuys = GWE.eng ? GWE.eng.adv.filter((x) => x.act && x.act.a === "xfer") : null;
        const planFor = planBuys && planBuys.find((x) => x.act.out === w.e.id);
        const planTxt = !planBuys ? "" : planFor ? ` <strong>Your GW${gwNext} plan sells him for ${esc(E[planFor.act.inn].web_name)}</strong>.` : planBuys.length ? ` Your GW${gwNext} plan spends your free transfers elsewhere first: ${planBuys.map((x) => `${esc(E[x.act.out].web_name)} → ${esc(E[x.act.inn].web_name)}`).join(", ")} (they add more to your best XI).` : ` Your GW${gwNext} plan rolls the transfer.`;
        if (planBuys) INS.swap = planFor ? { out: w.e, inn: E[planFor.act.inn], gain: planFor.act.gain } : null;
        cards.push({ k: "sell", label: "Weakest value in your XI", head: w.e.web_name, mine: true, sub: `£${price(w.e.now_cost)}m for ${w.y.toFixed(1)} pts over 4 GWs · ${w.res.toFixed(1)} below the value line`,
          foot: planBuys ? `Sells for £${price(sellPrice(w.e.id))}m.${planTxt}` : INS.swap ? `Upgrade: <strong>${esc(rep.e.web_name)}</strong> (£${price(rep.e.now_cost)}m, +${INS.swap.gain.toFixed(1)} pts) fits your £${price(budget)}m budget` : `Sells for £${price(sellPrice(w.e.id))}m; no clearly better ${POSN(w.e)} fits your budget` });
      }
    }
    // 3. Due a goal / hot streak
    const att = Object.values(E).filter((e) => e.element_type >= 3 && e.minutes >= minMins());
    const gap = (e) => e.goals_scored - (+e.expected_goals || 0);
    // Buy suggestions only include secure starters; anyone skipped is named with the reason.
    const pickSecure = (list) => { const skipped = []; for (const e of list.slice(0, 10)) { const s = buySecure(e); if (s.ok) return { e, s, skipped }; skipped.push({ e, why: s.why }); } return { e: null, skipped }; };
    const skipTxt = (sk) => (sk.length ? ` Skipped ${sk.slice(0, 2).map((x) => `${esc(x.e.web_name)} (${x.why})`).join(", ")}.` : "");
    const dueSel = pickSecure(att.filter((e) => okFit(e) && !mine.has(e.id) && (+e.expected_goals_per_90) >= 0.25 && gap(e) <= -1).sort((a, b) => gap(a) - gap(b)));
    const due = dueSel.e;
    if (due) cards.push({ k: "goal", label: "Due a goal", head: due.web_name, sub: `${due.goals_scored} goal${due.goals_scored === 1 ? "" : "s"} from ${(+due.expected_goals).toFixed(2)} xG (${gap(due).toFixed(1)}) · £${price(due.now_cost)}m · ${minsLine(dueSel.s)}`, foot: `${tShort(due.team)} ${fx(due)} · ${due.selected_by_percent}% own · ${lgOwn[due.id] || 0} of ${N} in league.${skipTxt(dueSel.skipped)}` });
    const hot = att.filter((e) => mine.has(e.id)).sort((a, b) => gap(b) - gap(a))[0];
    if (hot && gap(hot) >= 1.5) cards.push({ k: "watch", label: "Hot streak in your squad", head: hot.web_name, mine: true, sub: `${hot.goals_scored} goal${hot.goals_scored === 1 ? "" : "s"} from ${(+hot.expected_goals).toFixed(2)} xG (+${gap(hot).toFixed(1)})`, foot: "Finishing above his chances; returns may slow down" });
    // 4. Defence target and bonus magnet
    const g90 = (e) => (e.minutes ? (+e.expected_goals_conceded || 0) / e.minutes * 90 : 9);
    const defSel = pickSecure(Object.values(E).filter((e) => e.element_type === 2 && e.minutes >= minMins() && okFit(e) && !mine.has(e.id)).sort((a, b) => expertScore(b, 4, TO) - expertScore(a, 4, TO)));
    const def = defSel.e ? { e: defSel.e } : null;
    if (def) cards.push({ k: "buy", label: "Defence target", head: def.e.web_name, sub: `xGA ${g90(def.e).toFixed(2)}/90 · defcon in ~${pct(poisAtLeast(+def.e.defensive_contribution_per_90 || 0, 10))} of games · £${price(def.e.now_cost)}m · ${minsLine(defSel.s)}`, foot: `${tShort(def.e.team)} next 3: ${[0, 1, 2].map((i) => { const l = teamFx[def.e.team][gwNext + i] || []; return l.length ? tShort(l[0].opp) + (l[0].home ? " (H)" : " (A)") : "blank"; }).join(", ")}.${skipTxt(defSel.skipped)}` });
    const bpsSel = pickSecure(Object.values(E).filter((e) => e.minutes >= minMins() && okFit(e) && !mine.has(e.id)).sort((a, b) => b.bps / b.minutes - a.bps / a.minutes));
    const bps = bpsSel.e;
    if (bps) cards.push({ k: "diff", label: "Bonus magnet you don't own", head: bps.web_name, sub: `${((bps.bps / bps.minutes) * 90).toFixed(1)} BPS per 90 · ${bps.bonus} bonus pts · ${bps.total_points} total · ${minsLine(bpsSel.s)}`, foot: `${POSN(bps)} · £${price(bps.now_cost)}m · ${lgOwn[bps.id] || 0} of ${N} in league own.${skipTxt(bpsSel.skipped)}` });
    // 5. Price and form trends in your squad
    const moves = mineIds.map((id) => ({ e: E[id], pm: priceMove(E[id]) })).filter((x) => x.pm.cls);
    if (moves.length) cards.push({ k: moves.some((x) => x.pm.cls === "down") ? "sell" : "watch", label: "Price moves in your squad", head: `${moves.filter((x) => x.pm.cls === "up").length} rising · ${moves.filter((x) => x.pm.cls === "down").length} falling`,
      sub: moves.slice(0, 4).map((x) => `${esc(x.e.web_name)} <span class="${x.pm.cls}">${x.pm.pct > 0 ? "+" : ""}${x.pm.pct.toFixed(0)}%</span>`).join(" · "), foot: (moves.find((x) => x.pm.cls === "down") ? `Sell fallers before the overnight update to keep the money` : `Risers gain value for you if you hold`) });
    const form = mineIds.map((id) => E[id]).filter((e) => e.minutes >= 270).map((e) => ({ e, d: parseFloat(e.form) - parseFloat(e.points_per_game) })).sort((a, b) => a.d - b.d);
    const down = form.filter((x) => x.d <= -1.5), up = form.filter((x) => x.d >= 2).reverse();
    if (down.length || up.length) cards.push({ k: down.length ? "watch" : "buy", label: "Form trend in your squad", head: [up.length ? `${up.length} heating up` : "", down.length ? `${down.length} cooling off` : ""].filter(Boolean).join(" · "),
      sub: [...up.slice(0, 2).map((x) => `${esc(x.e.web_name)} <span class="up">form ${x.e.form} vs ${x.e.points_per_game}/g</span>`), ...down.slice(0, 2).map((x) => `${esc(x.e.web_name)} <span class="down">form ${x.e.form} vs ${x.e.points_per_game}/g</span>`)].join(" · "), foot: "Form is FPL's average over the last 30 days" });
    // Deeper sections
    if (INS.capCost && INS.capCost.n) cards.push({ k: INS.capCost.totLost > 20 ? "sell" : "cap", label: "Captaincy decisions", head: `${INS.capCost.totLost ? "−" + INS.capCost.totLost : "0"} pts lost`, sub: `You captained your XI's top scorer in ${INS.capCost.right} of ${INS.capCost.n} gameweeks`, foot: `${INS.capCost.vsT10 >= 0 ? "+" : "−"}${Math.abs(INS.capCost.vsT10).toFixed(0)} captain pts versus the top 10's average captain` });
    if (INS.luck) cards.push({ k: INS.luck.me >= 0 ? "watch" : "goal", label: "Luck tracker", head: `${INS.luck.me >= 0 ? "+" : "−"}${Math.abs(INS.luck.me).toFixed(0)} pts vs expected`, sub: `Top-10 average ${INS.luck.t10 >= 0 ? "+" : "−"}${Math.abs(INS.luck.t10).toFixed(0)}`, foot: INS.luck.me >= 15 ? "Running hot: expect some regression" : INS.luck.me <= -15 ? "Running cold: returns should catch up" : "Points match what your picks deserved" });
    if (INS.t10moves) { const tb = Object.entries(INS.t10moves.ins).sort((a, b) => b[1].length - a[1].length)[0]; if (tb && tb[1].length >= 2) cards.push({ k: mine.has(+tb[0]) ? "cap" : "diff", label: "Top 10's most-bought", head: E[tb[0]].web_name, mine: mine.has(+tb[0]), sub: `Bought by ${tb[1].length} of the top 10 for GW${gwCur}: ${tb[1].map((x) => esc(firstName(x))).join(", ")}`, foot: mine.has(+tb[0]) ? "You already own him" : "Today's transfers become tomorrow's template" }); }
    if (INS.minSec && INS.minSec.length) cards.push({ k: "sell", label: "Minutes risk in your XI", head: INS.minSec.map((r) => r.e.web_name).join(", "), sub: INS.minSec.map((r) => `${esc(r.e.web_name)}: started ${r.s.starts} of ${r.s.games}, index ${r.s.idx}`).join(" · "), foot: "Players who don't start don't score" });

    // Your notes: what you told the model, and what it changed
    const actN = Object.keys(NOTES).map(Number).filter((id) => E[id] && noteOf(id));
    if (actN.length) cards.push({ k: "watch", label: "Your notes", head: `${actN.length} note${actN.length > 1 ? "s" : ""} applied`, sub: actN.slice(0, 4).map((id) => { const im = noteImpact(E[id]); return `${esc(E[id].web_name)}: ${noteLabel(noteOf(id))}${im ? ` (xP ${im.wo.toFixed(1)} → ${im.w.toFixed(1)})` : ""}`; }).join(" · "), foot: "Your judgement is built into every projection and recommendation on the site" });

    // Bottom line
    // The bottom line follows the GW plan (Current gameweek tab) when it's available, so the tabs agree.
    const engCap = GWE.eng && GWE.eng.adv.find((x) => x.sec === "cap" && x.capId), engBuy = GWE.eng && GWE.eng.adv.find((x) => x.act && x.act.a === "xfer");
    const c0 = engCap ? { e: E[engCap.capId] } : cap[0], vb = INS.value && INS.value.best.find((d) => !mine.has(d.e.id));
    const sw = engBuy ? { out: E[engBuy.act.out], inn: E[engBuy.act.inn], gain: engBuy.act.gain, span: "5 GWs, best-XI gain" } : GWE.eng ? null : INS.swap;
    const bottom = [c0 ? `Captain <strong>${esc(c0.e.web_name)}</strong>` : "", sw ? `upgrade <strong>${esc(sw.out.web_name)}</strong> to <strong>${esc(sw.inn.web_name)}</strong> (+${sw.gain.toFixed(1)} pts over ${sw.span || "4 GWs"})` : GWE.eng && GWE.eng.adv.some((x) => x.sec === "buy") ? "roll your free transfer" : vb ? `the best value buy is <strong>${esc(vb.e.web_name)}</strong>` : "", due && gap(due) <= -1 ? `and keep an eye on <strong>${esc(due.web_name)}</strong>, who is due a goal` : ""].filter(Boolean).join(", ");

    // What's changed since the last snapshot this browser saw
    const lead = [...members].sort((a, b) => a.rank - b.rank).find((x) => x.entry !== me), meRow = members.find((x) => x.entry === me);
    const snap = { t: Date.now(), data: D.generated_at, cap: c0 ? c0.e.id : null, capP: Object.fromEntries(cap.slice(0, 10).map((r) => [r.e.id, +r.c.p.toFixed(3)])),
      best: INS.value ? INS.value.best.map((d) => d.e.id) : [], prices: Object.fromEntries(mineIds.map((id) => [id, E[id].now_cost])),
      news: mineIds.flatMap((id) => newsFor(E[id]).filter((x) => x.tone === "neg").map((x) => x.it.link)), gap: lead.total - meRow.total, rank: meRow.rank, odds: FA.odds ? FA.odds.fetched : null };
    const prev = store.get("insSnap", null);
    const ch = [];
    if (prev) {
      if (prev.cap && snap.cap && prev.cap !== snap.cap && E[prev.cap]) ch.push(["cap", `Top captain changed from ${esc(E[prev.cap].web_name)} to <strong>${esc(E[snap.cap].web_name)}</strong>`]);
      Object.entries(snap.capP).forEach(([id, p]) => { const q = prev.capP && prev.capP[id]; if (q != null && Math.abs(p - q) >= 0.04) ch.push([p > q ? "up" : "down", `${esc(E[id].web_name)}'s chance of scoring ${p > q ? "rose" : "fell"} from ${pct(q)} to <strong>${pct(p)}</strong>`]); });
      snap.best.filter((id) => !(prev.best || []).includes(id)).forEach((id) => ch.push(["buy", `<strong>${esc(E[id].web_name)}</strong> entered the best value picks`]));
      (prev.best || []).filter((id) => !snap.best.includes(id) && E[id]).forEach((id) => ch.push(["down", `${esc(E[id].web_name)} dropped out of the best value picks`]));
      Object.entries(snap.prices).forEach(([id, v]) => { const q = prev.prices && prev.prices[id]; if (q != null && q !== v) ch.push([v > q ? "up" : "down", `${esc(E[id].web_name)}'s price ${v > q ? "rose" : "fell"} to <strong>£${price(v)}m</strong>`]); });
      snap.news.filter((l) => !(prev.news || []).includes(l)).forEach((l) => { const it = FA.news.items.find((x) => x.link === l); if (it) ch.push(["down", `New injury or suspension story: <a href="${esc(l)}" target="_blank" rel="noopener">${esc(it.title)}</a>`]); });
      if (prev.gap != null && prev.gap !== snap.gap) ch.push([snap.gap < prev.gap ? "up" : "down", `Gap to ${esc(firstName(lead))} ${snap.gap < prev.gap ? "narrowed" : "widened"} from ${prev.gap} to <strong>${snap.gap}</strong>`]);
      if (prev.rank != null && prev.rank !== snap.rank) ch.push([snap.rank < prev.rank ? "up" : "down", `League position ${snap.rank < prev.rank ? "up" : "down"} from ${ordinal(prev.rank)} to <strong>${ordinal(snap.rank)}</strong>`]);
      if (prev.odds && snap.odds && snap.odds > prev.odds) ch.push(["cap", "Bookmaker odds were refreshed"]);
    }
    if (!prev || ch.length || Date.now() - prev.t > 24 * 3600e3) store.set("insSnap", snap);
    const since = prev ? new Date(prev.t).toLocaleString("en-GB", { timeZone: "Europe/London", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : null;

    box.innerHTML = `
      <div class="panel-head"><h2>Key insights</h2><span class="note">Summary of everything below, rebuilt from live data at ${new Date().toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" })}</span></div>
      ${bottom ? `<p class="ki-bottom"><span class="k">Bottom line</span> ${bottom}.</p>` : ""}
      <div class="ki-grid">${cards.map((c) => `<div class="ki-card ki-${c.k}"><span class="ki-label">${c.label}</span><span class="ki-head">${esc(c.head)}${c.mine ? ' <span class="pill acc">Yours</span>' : ""}</span><span class="ki-sub">${c.sub}</span>${c.foot ? `<span class="ki-foot">${c.foot}</span>` : ""}</div>`).join("")}</div>
      <div class="ki-changes"><span class="k">What's changed${since ? ` since ${since}` : ""}</span>${!prev ? `<p class="note">This is the first snapshot in this browser. Next time the data changes, the trends will show here.</p>` : ch.length ? `<ul>${ch.slice(0, 10).map(([k, t]) => `<li class="ki-ch-${k}">${t}</li>`).join("")}</ul>` : `<p class="note">Nothing has moved since then: same captain, prices, value picks and news.</p>`}</div>`;
  }

  // ---- Best value: price vs projected points over the next 4 gameweeks ----
  // Defenders, midfielders and forwards with 300+ minutes: the top 18 by projected points plus the 6 most
  // expensive others. Projected points = the site's expert score over 4 gameweeks. Quadrants split at the
  // median price and median projection. Value = points above or below the least-squares line of points on price.
  async function renderValue() {
    const box = $("#valueChart"); if (!box) return;
    const H = 4;
    const pool0 = Object.values(E).filter((e) => e.element_type >= 2 && e.minutes >= 300 && availability(e) >= 0.75 && e.status !== "s");
    const TO0 = teamOdds();
    const pre = pool0.map((e) => [e, proj(e, H, TO0).total]).sort((a, b) => b[1] - a[1]).slice(0, 45).map((x) => x[0].id);
    try { await ensureFA(pre); } catch (e) { /* season minutes used */ }
    if (!document.body.contains(box)) return;
    const TO = teamOdds();
    const all = pool0.map((e) => ({ e, x: e.now_cost / 10, y: expertScore(e, H, TO) }));
    const byPts = [...all].sort((a, b) => b.y - a.y);
    const pts = byPts.slice(0, 18);
    [...all].sort((a, b) => b.x - a.x).forEach((d) => { if (pts.length < 24 && !pts.includes(d)) pts.push(d); });
    const mine = new Set(baseSquad().map((p) => p[0]));
    const med = (v) => { const a = [...v].sort((p, q) => p - q), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
    const mx = med(pts.map((d) => d.x)), my = med(pts.map((d) => d.y));
    const n = pts.length, sx = pts.reduce((a, d) => a + d.x, 0), sy = pts.reduce((a, d) => a + d.y, 0);
    const sxx = pts.reduce((a, d) => a + d.x * d.x, 0), sxy = pts.reduce((a, d) => a + d.x * d.y, 0);
    const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx || 1), icpt = (sy - slope * sx) / n;
    pts.forEach((d) => (d.res = d.y - (icpt + slope * d.x)));
    // Targets must pass the buy checks (owner's rule; GW15: this list didn't check them). Your own players stay in.
    const ranked = [...pts].sort((a, b) => b.res - a.res).filter((d) => d.res > 0);
    // Targets are players you don't own (GW15: the list was all your own players); yours above the line are named under it.
    const best = ranked.filter((d) => !mine.has(d.e.id) && buySecure(d.e).ok).slice(0, 5), myGood = ranked.filter((d) => mine.has(d.e.id)).slice(0, 5);
    const skipped = ranked.slice(0, ranked.indexOf(best[best.length - 1]) + 1).filter((d) => !best.includes(d) && !mine.has(d.e.id)).map((d) => `${esc(d.e.web_name)} (${buySecure(d.e).why || "fails the buy checks"})`);
    const worst = pts.filter((d) => d.x >= mx).sort((a, b) => a.res - b.res).slice(0, 5);
    INS.value = { pts, best, worst, slope, icpt };

    // chart geometry
    const W = 900, Ht = 560, L = 56, Rm = 24, T = 20, B = 52;
    const xmin = Math.floor(Math.min(...pts.map((d) => d.x)) - 0.5), xmax = Math.ceil(Math.max(...pts.map((d) => d.x)) + 0.5);
    const ymax = Math.ceil((Math.max(...pts.map((d) => d.y)) + 2) / 5) * 5, ymin = Math.max(0, Math.floor((Math.min(...pts.map((d) => d.y)) - 2) / 5) * 5);
    const X = (v) => L + ((v - xmin) / (xmax - xmin)) * (W - L - Rm), Y = (v) => T + (1 - (v - ymin) / (ymax - ymin)) * (Ht - T - B);
    let g = "";
    // quadrant shading
    g += `<rect class="q-good" x="${L}" y="${T}" width="${X(mx) - L}" height="${Y(my) - T}"/><rect class="q-bad" x="${X(mx)}" y="${Y(my)}" width="${W - Rm - X(mx)}" height="${Ht - B - Y(my)}"/>`;
    for (let v = Math.ceil(xmin); v <= xmax; v += (xmax - xmin > 10 ? 2 : 1)) g += `<line class="grid" x1="${X(v)}" x2="${X(v)}" y1="${T}" y2="${Ht - B}"/><text class="ax" x="${X(v)}" y="${Ht - B + 18}" text-anchor="middle">£${v}m</text>`;
    for (let v = ymin; v <= ymax; v += 5) g += `<line class="grid" x1="${L}" x2="${W - Rm}" y1="${Y(v)}" y2="${Y(v)}"/><text class="ax" x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
    g += `<line class="med" x1="${X(mx)}" x2="${X(mx)}" y1="${T}" y2="${Ht - B}"/><line class="med" x1="${L}" x2="${W - Rm}" y1="${Y(my)}" y2="${Y(my)}"/>`;
    g += `<text class="med-lbl" x="${X(mx) + 6}" y="${Ht - B - 6}">median £${mx.toFixed(1)}m</text><text class="med-lbl" x="${W - Rm - 4}" y="${Y(my) - 6}" text-anchor="end">median ${my.toFixed(1)}</text>`;
    g += `<text class="q-lbl good" x="${L + 10}" y="${T + 20}">BARGAINS</text><text class="q-lbl" x="${W - Rm - 10}" y="${T + 20}" text-anchor="end">PREMIUM HITS</text><text class="q-lbl" x="${L + 10}" y="${Ht - B - 12}">CHEAP FILLER</text><text class="q-lbl bad" x="${W - Rm - 10}" y="${Ht - B - 12}" text-anchor="end">OVERPRICED</text>`;
    g += `<text class="ax-t" x="${(L + W - Rm) / 2}" y="${Ht - 8}" text-anchor="middle">Price (£m)</text><text class="ax-t" transform="translate(16 ${(T + Ht - B) / 2}) rotate(-90)" text-anchor="middle">Projected points, next ${H} GWs</text>`;
    // labels: try right, left, above, below; keep clear of other labels and dots
    const placed = [], dots = pts.map((d) => ({ x: X(d.x), y: Y(d.y) }));
    const hit = (b) => placed.some((q) => b.x < q.x + q.w && b.x + b.w > q.x && b.y < q.y + q.h && b.y + b.h > q.y) || dots.some((q) => q.x > b.x - 6 && q.x < b.x + b.w + 6 && q.y > b.y - 6 && q.y < b.y + b.h + 6) || b.x < L || b.x + b.w > W - Rm || b.y < T || b.y + b.h > Ht - B;
    // Place labels where they're densest first; try spots ever further out, drawing a leader line when moved away.
    const crowd = (d) => pts.filter((o) => Math.hypot(X(o.x) - X(d.x), Y(o.y) - Y(d.y)) < 60).length;
    const labels = [...pts].sort((a, b) => crowd(b) - crowd(a) || b.y - a.y).map((d) => {
      const cx = X(d.x), cy = Y(d.y), w = d.e.web_name.length * 7.6 + 6, h = 15;
      const cands = [[cx + 11, cy - 8], [cx - 11 - w, cy - 8], [cx - w / 2, cy - 26], [cx - w / 2, cy + 11]];
      for (let k = 1; k <= 6; k++) for (const dy of [-k * 16, k * 16]) { cands.push([cx + 18, cy - 8 + dy], [cx - 18 - w, cy - 8 + dy]); }
      for (let k = 1; k <= 4; k++) for (const dy of [-k * 16, k * 16]) { cands.push([cx + 40, cy - 8 + dy], [cx - 40 - w, cy - 8 + dy]); }
      const c = cands.map(([x, y]) => ({ x, y, w, h })).find((b) => !hit(b)) || { x: cx + 11, y: cy - 8, w, h };
      placed.push(c); return { d, c, far: Math.abs(c.y + 8 - cy) > 10 || c.x > cx + 14 || c.x + c.w < cx - 14 };
    });
    const POS = { 2: "def", 3: "mid", 4: "fwd" };
    pts.forEach((d) => { g += `<circle class="v-dot p-${POS[d.e.element_type]} ${mine.has(d.e.id) ? "mine" : ""}" cx="${X(d.x)}" cy="${Y(d.y)}" r="8"><title>${esc(d.e.web_name)} (${POSN(d.e)}, ${tShort(d.e.team)}): £${d.x.toFixed(1)}m, ${d.y.toFixed(1)} projected pts over ${H} GWs, ${d.res >= 0 ? "+" : ""}${d.res.toFixed(1)} vs the value line${mine.has(d.e.id) ? " · you own him" : ""}</title></circle>`; });
    labels.forEach(({ d, c, far }) => {
      if (far) { const lx = c.x > X(d.x) ? c.x : c.x + c.w, ly = c.y + 8; g = `<line class="v-lead" x1="${X(d.x)}" y1="${Y(d.y)}" x2="${lx}" y2="${ly}"/>` + g; }
      g += `<text class="v-lbl ${mine.has(d.e.id) ? "mine" : ""}" x="${c.x + 3}" y="${c.y + 12}">${esc(d.e.web_name)}</text>`;
    });

    const list = (arr, cls) => `<ol class="v-list ${cls}">${arr.map((d) => `<li data-pid="${d.e.id}"><span><strong>${esc(d.e.web_name)}</strong>${mine.has(d.e.id) ? ' <span class="pill acc">Yours</span>' : ""} <small class="note">${POSN(d.e)} · ${tShort(d.e.team)}</small></span><span class="note">£${d.x.toFixed(1)}m · ${d.y.toFixed(1)} pts · ${d.res >= 0 ? "+" : ""}${d.res.toFixed(1)} vs line</span></li>`).join("")}</ol>`;
    box.innerHTML = `
      <div class="panel-head"><h3>Best Value: Price vs Projected Points</h3><span class="note">Next ${H} gameweeks · top ${pts.length} by projected points and price · 300+ minutes · DEF, MID, FWD</span></div>
      <p class="note"><strong>How to read:</strong> further right costs more, higher scores more over the next ${H} gameweeks. Top-left is the sweet spot (cheap and productive); bottom-right means paying a premium for less. Your players have a green ring and an underlined name; hover or tap a dot for details.</p>
      <div style="overflow-x:auto"><div class="chart v-chart" style="min-width:640px"><svg viewBox="0 0 ${W} ${Ht}" role="img" aria-label="Scatter chart of price against projected points for ${pts.length} players">${g}</svg></div></div>
      <div class="legend"><span><i style="background:var(--c-bank)"></i>Defender</span><span><i style="background:var(--c-solid)"></i>Midfielder</span><span><i style="background:var(--c-punt)"></i>Forward</span><span><i class="ring"></i>You own</span></div>
      <div class="v-lists">
        <div class="v-box good"><h3>Target: best value picks</h3>${list(best, "good")}${myGood.length ? `<p class="note">Already yours and above the line: ${myGood.map((d) => esc(d.e.web_name)).join(", ")}.</p>` : ""}${skipped.length ? `<p class="note">Skipped (buy checks): ${skipped.join("; ")}.</p>` : ""}</div>
        <div class="v-box bad"><h3>Avoid: overpriced for the return</h3>${list(worst, "bad")}</div>
      </div>
      <p class="note">Projected points use the site's expert score (xG, xA, clean sheet chance, defensive contributions, bonus, fixtures, bookmaker odds, minutes, injuries and news) over GW${gwNext}–${gwNext + H - 1}. "vs line" is points above or below what a player of that price typically projects (a straight-line fit across these ${pts.length} players). Injured, suspended and doubtful players are left out. A projection, not a guarantee. Updated on every reload.</p>`;
  }

  // Top 20 by season expected goal involvements (Opta xG + xA, as published by FPL).
  function xgiTopHTML() {
    const pos = store.get("xgiPos", 0);
    const mine = new Set(baseSquad().map((p) => p[0]));
    const list = Object.values(E).filter((e) => !pos || e.element_type === pos)
      .sort((a, b) => (+b.expected_goal_involvements) - (+a.expected_goal_involvements) || b.minutes - a.minutes).slice(0, 20);
    const ownedCount = list.filter((e) => mine.has(e.id)).length;
    const diff = (e) => { const d = e.goals_scored + e.assists - (+e.expected_goal_involvements); return `<span class="${d >= 1 ? "up" : d <= -1 ? "down" : "note"}">${d > 0 ? "+" : d < 0 ? "−" : ""}${Math.abs(d).toFixed(1)}</span>`; };
    return `
      <div class="panel-head"><h3>Top 20 for expected goal involvements (xGI)</h3>
        <div class="seg" role="group" aria-label="Position">${[[0, "All"], [2, "DEF"], [3, "MID"], [4, "FWD"]].map(([v, l]) => `<button data-xpos="${v}" aria-pressed="${v === pos}">${l}</button>`).join("")}</div></div>
      <p class="note">Season totals from Opta's expected goals (xG) and expected assists (xA), as published by FPL. You own ${ownedCount} of these ${list.length}.</p>
      <div class="tbl-wrap cmpct" data-cl="xGI"><table class="cards-sm xgi-tbl">
        <thead><tr><th class="n">#</th><th>Player</th><th class="n">xGI</th><th class="n">xG</th><th class="n">xA</th><th class="n">xGI per 90</th><th class="n">Goals + assists</th><th class="n">vs xGI</th><th class="n">Mins</th><th>Next 3</th><th class="n">Price</th><th>You own</th></tr></thead>
        <tbody>${list.map((e, i) => `<tr class="${mine.has(e.id) ? "me" : ""}" data-pid="${e.id}" data-cv="${(+e.expected_goal_involvements).toFixed(1)}" data-rk="${i + 1}">
          <td class="n">${i + 1}</td>
          <td><span class="mgr"><span>${esc(e.web_name)} ${availability(e) < 1 ? statusPill(e) : ""}</span><small>${POSN(e)} · ${esc(T[e.team]?.name)} · ${e.selected_by_percent}% owned</small></span></td>
          <td class="n"><strong>${(+e.expected_goal_involvements).toFixed(2)}</strong></td>
          <td class="n">${(+e.expected_goals).toFixed(2)}</td>
          <td class="n">${(+e.expected_assists).toFixed(2)}</td>
          <td class="n">${(+e.expected_goal_involvements_per_90).toFixed(2)}</td>
          <td class="n">${e.goals_scored + e.assists} <small class="note">(${e.goals_scored}G ${e.assists}A)</small></td>
          <td class="n">${diff(e)}</td>
          <td class="n">${fmt(e.minutes)}</td>
          <td>${fxStrip(e.team, gwNext, 3)}</td>
          <td class="n"><strong>£${price(e.now_cost)}m</strong>${e.cost_change_start ? ` <small class="${e.cost_change_start > 0 ? "up" : "down"}">${e.cost_change_start > 0 ? "+" : "−"}${price(Math.abs(e.cost_change_start))}</small>` : ""}</td>
          <td>${mine.has(e.id) ? '<span class="pill acc">Yes</span>' : '<span class="note">No</span>'}</td>
        </tr>`).join("")}</tbody>
      </table></div>
      <p class="note">"vs xGI" compares actual goals plus assists with xGI: a big minus means he has been unlucky and could be due returns; a big plus means he is scoring more than his chances suggest. The small figure next to the price is the change since the start of the season. Next 3 shows the coming opponents coloured by FPL difficulty (capitals home, lower case away).</p>`;
  }
  // Defenders: best defences first (xGA per 90 in 0.1 bands), then defensive contributions, then xGI.
  function defTopHTML() {
    const n = store.get("defN", 20) === 40 ? 40 : 20;
    const mine = new Set(baseSquad().map((p) => p[0]));
    const meRank = members.find((x) => x.entry === me).rank;
    const rivals = [...members].sort((a, b) => a.rank - b.rank).filter((x) => x.entry !== me).slice(0, meRank <= 10 ? 9 : 10);
    const ownersOf = (id) => rivals.filter((x) => squadOf(x.m).some((p) => p[0] === id));
    const g90 = (e) => (e.minutes ? (+e.expected_goals_conceded || 0) / e.minutes * 90 : 9);
    const list = Object.values(E).filter((e) => e.element_type === 2 && e.minutes >= minMins())
      .map((e) => ({ e, x5: gp5(e), st: minutesProfile(e).pStart })).sort((a, b) => b.x5 - a.x5).slice(0, n);
    // Ranked by the model's 5-GW xP (owner, GW15): xGA per 90 is mostly a team number (every Arsenal defender shares it)
    // and on few minutes put a part-time defender (White, 592 mins) first. xP already weighs clean sheets, defcons,
    // attacking threat, minutes security and fixtures.
    return `
      <div class="panel-head"><h3>Defenders: xGA, clean sheets, defensive contributions and attacking threat</h3>
        <div class="seg" role="group" aria-label="How many">${[20, 40].map((v) => `<button data-defn="${v}" aria-pressed="${v === n}">Top ${v}</button>`).join("")}</div></div>
      <p class="note">Defenders with ${minMins()}+ minutes (half the minutes possible so far, rising 45 a gameweek). Ranked by the model's projected points over the next 5 gameweeks (Projection), which weighs clean sheet chances, defensive contributions, attacking threat, the chance he starts and the fixtures. xGA per 90 is shown but not used for the order: it's mostly a team number. "Owned by" shows you and your top-10 rivals (${rivals.map((x) => esc(firstName(x))).join(", ")}).</p>
      <div class="tbl-wrap"><table class="cards-sm def-tbl">
        <thead><tr><th class="n">#</th><th>Player</th><th class="n">xP next 5</th><th class="n">Start chance</th><th class="n">xGA per 90</th><th class="n">xCS chance</th><th class="n">xCS / CS</th><th class="n">Defcons per 90</th><th class="n">xGI</th><th class="n">xA</th><th class="n">Mins</th><th class="n">Price</th><th>Next 3</th><th>Owned by</th></tr></thead>
        <tbody>${list.map(({ e, x5, st }, i) => {
          const csP = Math.exp(-g90(e)), xcs = (e.minutes / 90) * csP, dc = +e.defensive_contribution_per_90 || 0, o = ownersOf(e.id);
          return `<tr class="${mine.has(e.id) ? "me" : ""}">
            <td class="n">${i + 1}</td>
            <td><span class="mgr"><span>${esc(e.web_name)} ${availability(e) < 1 ? statusPill(e) : ""}${ycBadge(e)}</span><small>${esc(T[e.team]?.name)} · ${e.selected_by_percent}% owned</small></span></td>
            <td class="n"><strong>${x5.toFixed(1)}</strong></td>
            <td class="n">${pct(st)}</td>
            <td class="n">${g90(e).toFixed(2)} <small class="note">(${(+e.expected_goals_conceded).toFixed(1)} total)</small></td>
            <td class="n">${pct(csP)}</td>
            <td class="n">${xcs.toFixed(1)} / ${e.clean_sheets}</td>
            <td class="n"><strong>${dc.toFixed(1)}</strong> <small class="note">${pct(poisAtLeast(dc, 10))} of games hit 10+</small></td>
            <td class="n">${(+e.expected_goal_involvements).toFixed(2)}</td>
            <td class="n">${(+e.expected_assists).toFixed(2)}</td>
            <td class="n">${fmt(e.minutes)}</td>
            <td class="n"><strong>£${price(e.now_cost)}m</strong></td>
            <td>${fxStrip(e.team, gwNext, 3)}</td>
            <td><span class="own-list">${mine.has(e.id) ? '<span class="pill acc">You</span>' : ""}${o.map((x) => `<span class="pill">${esc(firstName(x))}</span>`).join("")}${!mine.has(e.id) && !o.length ? '<span class="note">Nobody</span>' : ""}</span></td>
          </tr>`; }).join("")}</tbody>
      </table></div>
      <p class="note">xGA is expected goals against while he is on the pitch (Opta, via FPL). xCS chance is the estimated chance of a clean sheet in a full game from that rate; xCS / CS compares expected clean sheets so far with actual ones. Defenders earn 2 points for 10+ defensive contributions (clearances, blocks, interceptions and tackles) in a match; the small figure is the estimated share of games where he reaches it.</p>`;
  }
  // Goals vs expected goals: midfielders and forwards with minMins()+ minutes, split into over- and under-performers.
  function goalsVsXgHTML() {
    const mine = new Set(baseSquad().map((p) => p[0]));
    const lgOwn = {}; members.forEach((x) => squadOf(x.m).forEach((p) => (lgOwn[p[0]] = (lgOwn[p[0]] || 0) + 1)));
    const N = members.length;
    const gap = (e) => e.goals_scored - (+e.expected_goals || 0);
    const pool = Object.values(E).filter((e) => (e.element_type === 3 || e.element_type === 4) && e.minutes >= minMins());
    const pick = (type, dir) => pool.filter((e) => e.element_type === type && (dir > 0 ? gap(e) > 0 : gap(e) < 0))
      .sort((a, b) => dir * (gap(b) - gap(a))).slice(0, 10);
    const row = (e) => `<tr class="${mine.has(e.id) ? "me" : ""}">
      <td><span class="mgr"><span>${esc(e.web_name)} ${availability(e) < 1 ? statusPill(e) : ""}</span><small>${POSN(e)} · ${esc(T[e.team]?.name)} · £${price(e.now_cost)}m · ${fmt(e.minutes)} mins</small></span></td>
      <td class="n"><strong>${e.goals_scored}</strong></td>
      <td class="n">${(+e.expected_goals).toFixed(2)}</td>
      <td class="n"><strong class="${gap(e) > 0 ? "up" : "down"}">${gap(e) > 0 ? "+" : "−"}${Math.abs(gap(e)).toFixed(2)}</strong></td>
      <td class="n">${e.selected_by_percent}%</td>
      <td class="n">${lgOwn[e.id] || 0} of ${N}${mine.has(e.id) ? ' <span class="pill acc">You</span>' : ""}</td>
      <td>${fxStrip(e.team, gwNext, 3)}</td>
    </tr>`;
    const table = (dir) => `<div class="tbl-wrap"><table class="cards-sm gxg-tbl">
      <thead><tr><th>Player</th><th class="n">Goals</th><th class="n">xG</th><th class="n">Gap</th><th class="n">Owned (all FPL)</th><th class="n">Owned in your league</th><th>Next 3</th></tr></thead>
      <tbody>${[[3, "Midfielders"], [4, "Forwards"]].map(([t, label]) => `<tr class="half"><td colspan="7">${label}</td></tr>` + (pick(t, dir).map(row).join("") || `<tr><td colspan="7" class="empty">None</td></tr>`)).join("")}</tbody>
    </table></div>`;
    return `
      <div class="panel-head"><h3>Goals vs expected goals</h3><span class="note">Midfielders and forwards with ${minMins()}+ minutes (half the minutes possible so far), top 10 of each</span></div>
      <div class="gxg-grid">
        <div><h3 class="gxg-h up">Scoring above their xG</h3><p class="note">Finishing better than their chances suggest. Good form, but goals may slow down.</p>${table(1)}</div>
        <div><h3 class="gxg-h down">Scoring below their xG</h3><p class="note">Getting the chances without the goals. Often due a return if the chances keep coming.</p>${table(-1)}</div>
      </div>
      <p class="note">Gap = goals minus xG (Opta expected goals, via FPL). "Owned in your league" counts the ${N} managers' current squads; your rows are highlighted.</p>`;
  }
  // Top 20 by season BPS (the Bonus Points System score that decides the 1-3 bonus points each match).
  function bpsTopHTML() {
    const mine = new Set(baseSquad().map((p) => p[0]));
    const owners = {}; members.forEach((x) => squadOf(x.m).forEach((p) => (owners[p[0]] = owners[p[0]] || []).push(x)));
    const N = members.length;
    const list = Object.values(E).sort((a, b) => (b.bps || 0) - (a.bps || 0) || b.total_points - a.total_points).slice(0, 20);
    const who = (id) => {
      const o = (owners[id] || []).filter((x) => x.entry !== me).sort((a, b) => a.rank - b.rank);
      const names = o.slice(0, 6).map((x) => esc(firstName(x))).join(", ") + (o.length > 6 ? ` +${o.length - 6} more` : "");
      return `<span class="own-cell"><span><strong>${(owners[id] || []).length} of ${N}</strong>${mine.has(id) ? ' <span class="pill acc">You</span>' : ""}</span>${o.length ? `<small class="note">${names}</small>` : `<small class="note">${mine.has(id) ? "Only you" : "Nobody"}</small>`}</span>`;
    };
    return `
      <div class="panel-head"><h3>Top 20 for bonus points system (BPS) score</h3><span class="note">Season totals; the top 3 BPS scores in each match earn 3, 2 and 1 bonus points</span></div>
      <div class="tbl-wrap"><table class="cards-sm bps-tbl">
        <thead><tr><th class="n">#</th><th>Player</th><th class="n">BPS</th><th class="n">BPS per 90</th><th class="n">Bonus pts</th><th class="n">Total pts</th><th>Owned in your league</th><th>Next 3</th></tr></thead>
        <tbody>${list.map((e, i) => `<tr class="${mine.has(e.id) ? "me" : ""}">
          <td class="n">${i + 1}</td>
          <td><span class="mgr"><span>${esc(e.web_name)} ${availability(e) < 1 ? statusPill(e) : ""}${ycBadge(e)}</span><small>${POSN(e)} · ${esc(T[e.team]?.name)} · £${price(e.now_cost)}m · ${e.selected_by_percent}% owned</small></span></td>
          <td class="n"><strong>${e.bps}</strong></td>
          <td class="n">${e.minutes ? ((e.bps / e.minutes) * 90).toFixed(1) : "–"}</td>
          <td class="n">${e.bonus}</td>
          <td class="n"><strong>${e.total_points}</strong></td>
          <td>${who(e.id)}</td>
          <td>${fxStrip(e.team, gwNext, 3)}</td>
        </tr>`).join("")}</tbody>
      </table></div>
      <p class="note">BPS rewards goals, assists, clean sheets, saves, tackles, key passes and more, and takes points off for errors and cards. High-BPS players pick up bonus points most weeks. League ownership counts the ${N} managers' current squads; your rows are highlighted.</p>`;
  }
  function wireDefTop() {
    const box = $("#defTop"); if (!box) return;
    box.querySelectorAll("[data-defn]").forEach((b) => b.addEventListener("click", () => { store.set("defN", Number(b.dataset.defn)); box.innerHTML = defTopHTML(); wireDefTop(); }));
  }
  function wireXgiTop() {
    const box = $("#xgiTop"); if (!box) return;
    box.querySelectorAll("[data-xpos]").forEach((b) => b.addEventListener("click", () => { store.set("xgiPos", Number(b.dataset.xpos)); box.innerHTML = xgiTopHTML(); wireXgiTop(); }));
  }


  // ---------- Players on form (owner, GW15) ----------
  // Players you don't own who've been scoring over their club's last 3 finished gameweeks (the live gameweek's finished
  // matches count). Each is checked against the underlying numbers (is it backed by xG/xA, clean sheets and defensive
  // contributions, or running hot?), the next 3 fixtures, the buy checks and the model's 5-gameweek projection.
  const FORM_N = 3;
  async function ensureFormData() {
    const need = []; for (let g = Math.max(1, gwCur - 4); g <= gwCur; g++) if (!OS.gw[g] || (g === gwCur && !OS.gw[g].final)) need.push(g);
    await Promise.all(need.map((g) => fetch(`api/gwstats/${g}`, { cache: g === gwCur ? "no-store" : "default" }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && j.els) OS.gw[g] = j; }).catch(() => null)));
    if (OFF === undefined) await loadOfficial().catch(() => null);
  }
  function formRows() {
    // finished matches, plus matches in progress (a live gameweek's goals count straight away, marked live)
    const fin = new Set(D.fixtures.filter((f) => f[7]).map((f) => f[0])), live = new Set();
    Object.values(OS.gw).forEach((G) => (G && G.fxs || []).forEach((f) => { if (f[2]) fin.add(f[0]); else if (f[1]) live.add(f[0]); }));
    live.forEach((id) => fin.has(id) && live.delete(id));
    const mine = new Set(baseSquad().map((p) => p[0])), teamG = {};
    for (let g = gwCur; g >= Math.max(1, gwCur - 6); g--) D.fixtures.filter((f) => f[1] === g && (fin.has(f[0]) || live.has(f[0]))).forEach((f) => [f[2], f[3]].forEach((t) => { const a = (teamG[t] ||= []); if (!a.includes(g) && a.length < FORM_N) a.push(g); }));
    const TO = gwTO(), x5 = {}, rows = [];
    const fit = Object.values(E).filter((e) => isFit(e) && e.minutes >= 270);
    [1, 2, 3, 4].forEach((t) => fit.filter((e) => e.element_type === t).sort((a, b) => gp5(b) - gp5(a)).forEach((e, i) => (x5[e.id] = i + 1)));
    Object.values(E).forEach((e) => {
      if (mine.has(e.id) || !isFit(e)) return;
      const gs = teamG[e.team] || []; if (gs.length < 2) return;
      const s = { pts: 0, m: 0, st: 0, g: 0, a: 0, xg: 0, xa: 0, cs: 0, dc: 0, dcH: 0, b: 0, ret: 0, per: [] };
      const dcT = e.element_type === 2 ? 10 : 12;
      gs.forEach((g) => { const r = OS.gw[g] && OS.gw[g].els[e.id];
        if (!r) { s.per.push([g, 0, 0]); return; }
        s.pts += r[OI.PTS]; s.m += r[OI.M]; s.st += r[OI.ST] > 0 ? 1 : 0; s.g += r[OI.G]; s.a += r[OI.A]; s.xg += r[OI.XG]; s.xa += r[OI.XA]; s.cs += r[OI.M] >= 60 ? r[OI.CS] : 0; s.b += r[OI.B];
        s.dc += r[OI.DC]; if (e.element_type > 1 && r[OI.DC] >= dcT) s.dcH++;
        if (r[OI.G] + r[OI.A] > 0 || (e.element_type <= 2 && r[OI.CS] && r[OI.M] >= 60) || r[OI.PTS] >= 6) s.ret++;
        s.per.push([g, r[OI.PTS], r[OI.M], (r[OI.FX] || []).some((x) => live.has(x)) ? 1 : 0]); });
      const n = gs.length; if (s.st < 2 || s.pts / n < 5) return;
      const t = e.element_type, ga = s.g + s.a, xgi = s.xg + s.xa;
      const backed = t >= 3 ? xgi >= 0.35 * n : (s.cs >= 2 || s.dcH >= 2 || (t === 2 && xgi >= 0.25 * n));
      const hot = t >= 3 ? ga >= 2 && ga > 1.8 * xgi + 0.3 : t === 2 && s.g + s.a >= 2 && xgi < 0.5;
      const fx = [0, 1, 2].map((k) => (teamFx[e.team] || {})[gwNext + k] || []), fd = fx.flat().map((f) => f.fdr), fAvg = fd.length ? fd.reduce((a, b) => a + b, 0) / fd.length : 3;
      const bs = buySecure(e), rk = x5[e.id] || 99, lo = own[e.id] || 0;
      let v, k, lab = "Projection";
      // Back from an absence: the start rate counts the games he missed, but if he's started each of his last 2 matches
      // (60+ minutes, or still on in a live match) he's treated as a starter here, labelled an Assumption.
      const p2 = s.per.filter((p) => p[2] > 0).slice(0, 2), back = !bs.ok && /regular starter/.test(bs.why) && p2.length === 2 && p2.every((p) => p[2] >= 60 || p[3]) && s.per[0][2] > 0;
      if (back) lab = "Assumption";
      if (!bs.ok && !back) { v = `Not yet: ${bs.why}`; k = "warn"; }
      else if (hot && !backed) { v = "Running hot: likely to cool"; k = "warn"; lab = "Assumption"; }
      else if (fAvg >= 3.6) { v = "Wait: tough fixtures next"; k = "warn"; }
      else if (rk <= 10) { v = "Buy candidate"; k = "good"; }
      else { v = "Watch"; k = "info"; }
      const line = t >= 3 ? `${s.g ? `${s.g} goal${s.g > 1 ? "s" : ""}` : ""}${s.g && s.a ? ", " : ""}${s.a ? `${s.a} assist${s.a > 1 ? "s" : ""}` : ""}${!ga ? `${s.b} bonus, ${s.dcH} defcon` : ""} in his last ${n} (xG ${s.xg.toFixed(1)}, xA ${s.xa.toFixed(1)})`
        : `${s.cs} clean sheet${s.cs === 1 ? "" : "s"}${t === 2 ? `, ${s.dcH} defcon` : ""}${ga ? `, ${s.g ? s.g + " goal" + (s.g > 1 ? "s" : "") : ""}${s.g && s.a ? ", " : ""}${s.a ? s.a + " assist" + (s.a > 1 ? "s" : "") : ""}` : ""}${s.b ? `, ${s.b} bonus` : ""} in his last ${n}`;
      const isLive = s.per.some((p) => p[3]);
      rows.push({ e, n, isLive, back, s, xgi, backed, hot, fx, fAvg, bs, rk, lo, v, k, lab, line, x5: gp5(e), x1: gp1(e) });
    });
    return rows.sort((a, b) => b.s.pts - a.s.pts || b.x5 - a.x5);
  }
  const formFx = (r) => r.fx.map((fs) => (fs.length ? `<span class="ct fdr${Math.max(...fs.map((f) => f.fdr))}">${fs.map((f) => (f.home ? tShort(f.opp).toUpperCase() : tShort(f.opp).toLowerCase()).slice(0, 3)).join("+")}</span>` : `<span class="ct x-bl">–</span>`)).join("");
  const formLab = (r) => `<span class="pill ${r.k === "good" ? "acc" : r.k === "warn" ? "warn" : ""}">${r.v}</span>`;
  function formCard(r) {
    const e = r.e, nm = `<span data-pid="${e.id}">${esc(e.web_name)}</span>`;
    return `<li class="${r.k}"><div><div class="t"><strong>${r.k === "good" ? "Consider" : r.k === "warn" ? "Hold off on" : "Keep an eye on"} ${nm}</strong> <small class="note">${tShort(e.team)} · ${POSN(e)} · £${price(e.now_cost)}m</small> <span class="lab ${r.lab === "Assumption" ? "lab-asm" : "lab-proj"}">${r.lab}</span></div>
      <div class="d"><strong>${r.s.pts} pts</strong> (${r.s.per.map((p) => p[1] + (p[3] ? " live" : "")).reverse().join(" · ")}): ${r.line}. ${r.backed ? "Backed by the underlying numbers." : r.hot ? "Scoring well above his underlying numbers." : ""} Next: ${r.fx.map((fs) => fs.map(fxLabel).join(" + ") || "blank").join(", ")}. ${r.x5.toFixed(1)} xP over 5 GWs (#${r.rk} ${POSN(e)}). ${Math.round(r.lo * 100)}% of your league own him${r.lo <= 0.1 ? ": a differential" : ""}.</div>
      <div class="unc"><strong>Main uncertainty:</strong> ${r.back ? `the buy check counts the games he missed (${r.bs.why}); he's started his last 2 since coming back, so he's treated as a starter here` : r.bs.ok ? (r.hot ? "three gameweeks is a small sample and his goals are ahead of his chances" : "form over three gameweeks can fade; check he keeps his place and role") : `he fails the buy check (${r.bs.why})`}.</div></div></li>`;
  }
  async function renderForm() {
    const app = $("#app");
    app.innerHTML = `<section class="view"><div class="panel-head"><h2>Players on form</h2></div><p class="empty">Checking the last ${FORM_N} gameweeks…</p></section>`;
    await ensureFormData(); try { await ensureFA([]); } catch (e) { /* season data used */ }
    if (view !== "form") return;
    const rows = formRows(), P = store.get("formPos", 0), list = rows.filter((r) => !P || r.e.element_type === P);
    const top = [...rows].filter((r) => r.k === "good").slice(0, 3), seen = new Set(top.map((r) => r.e.id));
    rows.filter((r) => !seen.has(r.e.id) && r.k !== "good").slice(0, Math.max(0, 3 - top.length)).forEach((r) => top.push(r));
    app.innerHTML = `<section class="view"><div class="panel-head"><h2>Players on form</h2><span class="note">Players you don't own, over their club's last ${FORM_N} gameweeks (matches in progress included)</span></div>
      <p class="lede">Who's scoring right now, and is it real? Each player is checked against his underlying numbers, his next 3 fixtures, the buy checks and the model's 5-gameweek projection.</p>
      ${top.length ? `<ul class="insights">${top.map(formCard).join("")}</ul>` : ""}
      <div class="panel"><div class="panel-head"><h3>On form now</h3><div class="seg" role="group" aria-label="Position">${["All", "GK", "DEF", "MID", "FWD"].map((x, i) => `<button type="button" data-fpos="${i}" aria-pressed="${i === P}">${x}</button>`).join("")}</div></div>
      ${list.length ? `<div class="tbl-wrap cmpct" data-cl="pts, last ${FORM_N}"><table class="fm-tbl"><thead><tr><th>Player</th><th class="n">Last ${FORM_N}</th><th>Returns</th><th class="n">xGI</th><th>Next 3</th><th class="n">xP 5 GWs</th><th class="n">League own</th><th>Verdict</th></tr></thead><tbody>
        ${list.slice(0, 30).map((r) => `<tr data-pid="${r.e.id}" data-cv="${r.s.pts}" data-cl="${r.k === "good" ? "pts · buy" : r.v.startsWith("Running") ? "pts · hot" : r.v.startsWith("Not yet") ? "pts · not yet" : r.v.startsWith("Wait") ? "pts · wait" : "pts · watch"}"><td><b>${esc(r.e.web_name)}</b> <small class="note">${tShort(r.e.team)} · ${POSN(r.e)} · £${price(r.e.now_cost)}m</small></td>
          <td class="n"><strong>${r.s.pts}</strong> <small class="note">${r.s.per.map((p) => p[1] + (p[3] ? "*" : "")).reverse().join("·")}</small></td><td><small>${r.line.replace(/ in his last \d.*$/, "")}</small></td><td class="n">${r.xgi.toFixed(1)}</td>
          <td><span class="cts">${formFx(r)}</span></td><td class="n">${r.x5.toFixed(1)} <small class="note">#${r.rk}</small></td><td class="n">${Math.round(r.lo * 100)}%</td><td>${formLab(r)}</td></tr>`).join("")}</tbody></table></div>`
        : `<p class="empty">Nobody you don't own has averaged 5+ points over the last ${FORM_N} gameweeks${P ? " in this position" : ""}.</p>`}
      <p class="note">${rows.some((r) => r.isLive) ? "* a match in progress: its points count already and will change. " : ""}On form: 2+ starts and 5+ points a gameweek over his club's last ${FORM_N} finished gameweeks, fit, and not in your squad. Backed: attackers 0.35+ xG + xA a game; defenders and keepers 2+ clean sheets or 2+ defensive contribution hauls. Running hot: goals and assists well above xG + xA (an Assumption that it cools). Buy candidate: passes the buy checks, fixtures not tough (average FDR under 3.6) and top 10 in his position on 5-gameweek xP. <span class="lab lab-fact">Fact</span> for the points, <span class="lab lab-proj">Projection</span> for xP.</p></div>
      ${freshness()}</section>`;
    app.querySelectorAll("[data-fpos]").forEach((b) => b.addEventListener("click", () => { store.set("formPos", +b.dataset.fpos); renderForm(); }));
  }
