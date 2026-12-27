  // ---------- overview ----------
  // The gameweek's total for the squad on the pitch: FPL's live points × multiplier (captain doubled, bench 0), less hits.
  // Before automatic subs, which the live view on Home adds once matches finish.
  function squadTotalHTML(m) {
    const picks = squadOf(m); if (!picks.length) return "";
    const gross = picks.reduce((s, p) => s + (E[p[0]]?.event_points || 0) * (p[2] || 0), 0);
    const h = (m.history || []).find((r) => r[0] === gwCur), hit = h ? h[4] || 0 : 0;
    return `<span class="sq-tot" title="GW${gwCur} points from your starting XI with the captain doubled${hit ? `, less a ${hit}-point hit` : ""}. Before automatic subs.">GW${gwCur} total <b>${gross - hit}</b>${hit ? ` <small>(−${hit} hit)</small>` : ""}</span>`;
  }
  function renderOverview() {
    const sorted = [...members].sort((a, b) => b.total - a.total);
    const meRow = members.find((x) => x.entry === me);
    const myRank = meRow ? meRow.rank : "–";
    const leader = sorted[0];
    const above = sorted.filter((x) => x.total > meRow.total).pop();
    const lh = lastHist(myM);
    const avgGw = Math.round(members.reduce((a, x) => a + x.event_total, 0) / members.length);
    const gwRank = 1 + members.filter((x) => x.event_total > meRow.event_total).length;
    const ft = freeTransfers(myM, D.entry.started_event || 1);
    const cl = chipsLeft(myM);
    const ev = D.events.find((e) => e.id === gwCur);
    const move = meRow.last_rank ? meRow.last_rank - meRow.rank : 0;

    $("#app").innerHTML = `
    <section class="view">
      <div class="kpis">
        <div class="kpi"><span class="k">League position</span><span class="v">${myRank}<small style="font-size:1rem;color:var(--muted)">/${members.length}</small></span><span class="s ${move > 0 ? "up" : move < 0 ? "down" : ""}">${move > 0 ? "▲ " + move : move < 0 ? "▼ " + -move : "No change"} since last GW</span></div>
        <div class="kpi"><span class="k">Total points</span><span class="v">${fmt(meRow.total)}</span><span class="s">${leader.entry === me ? "You lead the league" : `${leader.total - meRow.total} behind ${esc(leader.player_name)}`}</span></div>
        <div class="kpi"><span class="k">GW${gwCur} points</span><span class="v">${meRow.event_total}</span><span class="s">League avg ${avgGw} · ${ordinal(gwRank)} this GW${ev?.avg ? ` · FPL avg ${ev.avg}` : ""}</span></div>
        <div class="kpi"><span class="k">Overall rank</span><span class="v ${rankDir(myM)}">${fmt(D.entry.summary_overall_rank || lh[6] || 0)}</span>${rankMove(myM)}<span class="s">${above ? `${above.total - meRow.total} pts to ${ordinal(above.rank)} in league` : "Top of the league"}</span></div>
        <div class="kpi"><span class="k">Bank · Squad value</span><span class="v">£${price(bankOf(myM))}m</span><span class="s">Squad value £${price(squadValue(myM))}m · total £${price(squadValue(myM) + bankOf(myM))}m</span></div>
        <div class="kpi" id="kpiFt"><span class="k">Free transfers</span><span class="v">${ft}</span><span class="s">Estimate for GW${gwNext} · ${cl.filter((c) => !c.used).map((c) => CHIP_LABEL[c.name] || c.name).join(" ") || "no chips"} left</span></div>
      </div>
      ${freshness()}
      <div class="grid-2">
        <div class="panel">
          <div class="panel-head"><h2>Your squad</h2>${squadTotalHTML(myM)}<span class="note">GW${gwCur} points · GW${gwCur} fixture · % of the league who own him</span></div>
          ${pitchHTML(myM, null, gwCur)}
        </div>
        <div class="panel">
          <div class="panel-head"><h2>What the league tells you</h2><span class="note">You vs the top 6 (the paid places) · updates every gameweek</span></div>
          <ul class="insights">${insights().map((i) => `<li class="${i.k}"><div><div class="t">${i.t}</div><div class="d">${i.d}</div></div></li>`).join("")}</ul>
          <div id="lgTrend"><p class="note">Loading this gameweek's top scorer and captains…</p></div>
        </div>
      </div>
      <div class="panel" id="gwStats"><div class="panel-head"><h2>Current gameweek team stats <span class="note">GW${gwCur}</span></h2></div><p class="empty">Loading your players' match stats…</p></div>
      <div class="panel" id="future"><div class="panel-head"><h2>Future analysis</h2></div><p class="empty">Analysing fixtures, injury news, minutes and bookmaker odds…</p></div>
    </section>`;
    renderFuture();
    renderGwStats();
    renderLeagueTrend();
    // swap the free-transfer estimate for FPL's own figure once your Pick Team has loaded
    loadOfficial().then((o) => { const k = $("#kpiFt"); if (!o || !k || view !== "overview") return; k.innerHTML = `<span class="k">Free transfers</span><span class="v">${o.unlimited ? "∞" : o.ft}</span><span class="s">GW${gwNext}, from FPL${o.made ? ` (${o.made} already used)` : ""} · £${price(o.bank)}m in the bank · ${cl.filter((c) => !c.used).map((c) => CHIP_LABEL[c.name] || c.name).join(" ") || "no chips"} left</span>`; });
  }

  // ---- Current gameweek team stats: each of your players' match stats, live ----
  const EXPLAIN = { minutes: "Minutes", goals_scored: "Goal", assists: "Assist", clean_sheets: "Clean sheet", goals_conceded: "Goals conceded", saves: "Saves", bonus: "Bonus", yellow_cards: "Yellow card", red_cards: "Red card", own_goals: "Own goal", penalties_saved: "Penalty saved", penalties_missed: "Penalty missed", defensive_contribution: "Defensive contribution" };
  // ---- One shared plan for the Overview (Future analysis and Current gameweek team stats) ----
  // Combines this gameweek's match stats with the Insights data and Transfer planner projections:
  // sales (starters only, by gain, within free transfers, distinct replacements, running bank),
  // start/bench calls made after the sales, and next gameweek's captain.
  function getPlan() {
    if (FA.planP) return FA.planP;
    return (FA.planP = (async () => {
      const picks = squadOf(myM);
      let data = null;
      try { const r = await fetch(`api/gwplayers/${gwCur}?ids=${picks.map((p) => p[0]).join(",")}`, { cache: "no-store" }); if (r.ok && (r.headers.get("content-type") || "").includes("json")) data = await r.json(); } catch (e) { /* offline */ }
      const by = {}; if (data) data.players.forEach((x) => (by[x.id] = x));
      try { await ensureFA(picks.map((p) => p[0])); } catch (e) { /* season data used */ }
      const fxOf = (team) => D.fixtures.filter((f) => f[1] === gwCur && (f[2] === team || f[3] === team));
      const num = (v) => +v || 0;
      const rows = picks.map(([el, slot, mult, cap, vc]) => { const e = E[el], x = by[el] || { stats: {}, explain: [] }; return { e, slot, mult, cap, vc, st: x.stats || {}, ex: x.explain || [], fx: fxOf(e.team) }; });

      // ---- Next-gameweek verdict per player: this gameweek + Insights data + Transfer planner projections ----
      const TOv = teamOdds();
      const bank = bankOf(myM);
      const sqSet = new Set(picks.map((p) => p[0]));
      const tcount = {}; picks.forEach((p) => (tcount[E[p[0]].team] = (tcount[E[p[0]].team] || 0) + 1));
      rows.forEach((r) => {
        const e = r.e, st = r.st;
        r.p1 = expertScore(e, 1, TOv); r.p5 = expertScore(e, 5, TOv);
        r.rk = risks(e, TOv); r.sev = sevOf(r.rk);
        r.pm = priceMove(e); r.mi = minutesInfo(e);
        r.gap = e.goals_scored - (+e.expected_goals || 0);
        r.formD = parseFloat(e.form) - parseFloat(e.points_per_game);
        r.sc = e.element_type >= 3 ? scoreChance(e, TOv) : null;
        r.sp = [e.penalties_order === 1 ? "pens" : "", e.corners_and_indirect_freekicks_order === 1 ? "corners" : "", e.direct_freekicks_order === 1 ? "free kicks" : ""].filter(Boolean);
        const c = candidates(e.element_type, bank + sellPrice(e.id), sqSet, tcount, e.team, TOv, new Set(), r.sev >= 3 ? 0 : e.now_cost - 30)[0];
        r.rep = c ? { e: c.e, gain: c.p5 - r.p5 } : null;
        r.quiet = num(st.minutes) >= 60 && num(st.total_points) <= 2 && num(st.expected_goal_involvements) < 0.25 && e.element_type >= 3;
      });
      // 1. Sales: starters (or anyone unavailable) with a clearly better affordable replacement, in priority order,
      //    up to your free transfers, each with a different replacement and the bank updated after every move.
      let eng = null; try { eng = await gwEngine(); } catch (e) { eng = null; }
      const ft = eng ? eng.base.ft : freeTransfers(myM, D.entry.started_event || 1);
      const trig = (r) => r.sev >= 3 || r.quiet || r.formD <= -1.5 || r.pm.cls === "down" || r.sev >= 2;
      const cands = rows.filter((r) => (r.slot <= 11 || r.sev >= 3) && r.rep && (r.sev >= 3 || (r.rep.gain >= 6 && trig(r))))
        .sort((a, b) => (b.sev >= 3) - (a.sev >= 3) || b.rep.gain - a.rep.gain);
      const used = new Set(), sold = new Set(); let bankLeft = eng ? eng.base.bank : bank; const tc2 = { ...tcount };
      if (eng) {
        eng.adv.filter((x) => x.act && x.act.a === "xfer").forEach((x) => { const r = rows.find((y) => y.e.id === x.act.out); if (r) { r.sellTo = { e: E[x.act.inn], gain: x.act.gain, hit: x.act.hit, unc: x.unc }; sold.add(r.e.id); } bankLeft = x.act.bankAfter; });
        const xi = eng.adv.find((x) => x.sec === "xi" && x.pairs);
        if (xi) xi.pairs.forEach(([o, i]) => { const ro = rows.find((y) => y.e.id === o), ri = rows.find((y) => y.e.id === i); if (ro && ri) { ri.startOver = ro; ro.benchFor = ri; ri.startUnc = xi.unc; } });
        rows.forEach((r) => (r.engine = true));
      }
      if (!eng) cands.forEach((r) => {
        const squadNow = new Set([...sqSet, ...used]);
        const c = candidates(r.e.element_type, bankLeft + sellPrice(r.e.id), squadNow, tc2, r.e.team, TOv, new Set(), r.sev >= 3 ? 0 : r.e.now_cost - 30)[0];
        if (!c) return;
        const gain = c.p5 - r.p5;
        if (!(r.sev >= 3 || gain >= 6)) return;
        if (sold.size < ft || (r.sev >= 3 && r.slot <= 11)) {
          r.sellTo = { e: c.e, gain, hit: sold.size >= ft };
          sold.add(r.e.id); used.add(c.e.id); bankLeft += sellPrice(r.e.id) - c.e.now_cost;
          tc2[r.e.team]--; tc2[c.e.team] = (tc2[c.e.team] || 0) + 1;
        } else r.upgrade = { e: c.e, gain };
      });
      // 2. Starting decisions after the sales: a bench outfielder who projects clearly more than the weakest remaining starter.
      const outfieldXI = rows.filter((r) => r.slot <= 11 && r.e.element_type > 1 && !sold.has(r.e.id));
      if (!eng) rows.filter((r) => r.slot > 11 && r.e.element_type > 1 && r.sev < 2).sort((a, b) => b.p1 - a.p1).forEach((b) => {
        const weak = outfieldXI.filter((x) => !x.benchFor && (x.e.element_type === b.e.element_type || (x.e.element_type > 2 && b.e.element_type > 2))).sort((a, c) => a.p1 - c.p1)[0];
        if (weak && b.p1 - weak.p1 >= 1.2) { b.startOver = weak; weak.benchFor = b; }
      });
      const why = (r) => {
        const st = r.st, bits = [];
        if (num(st.minutes)) bits.push(`GW${gwCur}: ${num(st.total_points)} pts, ${num(st.expected_goal_involvements).toFixed(2)} xGI${num(st.minutes) < 60 ? `, ${st.minutes}'` : ""}`);
        if (r.e.element_type >= 3 && Math.abs(r.gap) >= 1) bits.push(r.gap < 0 ? `${Math.abs(r.gap).toFixed(1)} goals below his xG (due)` : `${r.gap.toFixed(1)} above his xG (may cool)`);
        if (Math.abs(r.formD) >= 1.5) bits.push(`form ${r.e.form} vs ${r.e.points_per_game}/g`);
        if (r.sp.length) bits.push(`on ${r.sp.join(", ")}`);
        if (r.pm.cls) bits.push(`price ${r.pm.cls === "up" ? "rising" : "falling"}`);
        bits.push(`next GW ${r.p1.toFixed(1)} pts${r.sc ? `, ${pct(r.sc.p)} to score` : ""}${(teamFx[r.e.team][gwNext] || [])[0] ? ` ${fxLabel(teamFx[r.e.team][gwNext][0])}` : ""}`);
        return bits;
      };
      rows.forEach((r) => {
        const risk = r.rk.find((x) => x[0] >= 2) || r.rk.find((x) => x[0] === 1 && !/yellow|fixtures|clean sheet|to score|Backup keeper/i.test(x[1]));
        const reason = r.sev >= 3 ? r.rk.find((x) => x[0] >= 3)[1] : r.quiet ? "Blanked with little threat" : r.formD <= -1.5 ? `Form ${r.e.form} vs ${r.e.points_per_game}/g season` : r.pm.cls === "down" ? "Price falling" : risk ? risk[1] : "";
        if (r.sellTo) r.v = { k: "sell", label: r.sellTo.hit ? "Sell (−4)" : "Sell", txt: `${reason ? reason + ". " : ""}Replace with ${esc(r.sellTo.e.web_name)} (£${price(r.sellTo.e.now_cost)}m), +${r.sellTo.gain.toFixed(1)} pts over 5 GWs` };
        else if (r.startOver) r.v = { k: "start", label: "Start", txt: `Projects ${r.p1.toFixed(1)} next GW vs ${esc(r.startOver.e.web_name)}'s ${r.startOver.p1.toFixed(1)}: start him instead` };
        else if (r.benchFor) r.v = { k: "watch", label: "Bench", txt: `${esc(r.benchFor.e.web_name)} on your bench projects more next GW (${r.benchFor.p1.toFixed(1)} vs ${r.p1.toFixed(1)})` };
        else if (r.slot > 11 && r.sev < 3) r.v = { k: "keep", label: "Bench", txt: r.e.element_type === 1 ? "Backup keeper: fine as long as your first choice plays" : `Bench cover${risk ? `; ${risk[1].charAt(0).toLowerCase() + risk[1].slice(1)}` : ""}` };
        else if (r.upgrade) r.v = { k: "watch", label: "Upgrade option", txt: `${esc(r.upgrade.e.web_name)} (£${price(r.upgrade.e.now_cost)}m) would add +${r.upgrade.gain.toFixed(1)} over 5 GWs: use a spare transfer once the sales above are done` };
        else if (risk) r.v = { k: "watch", label: "Watch", txt: risk[1] };
        else if (r.e.element_type >= 3 && r.gap <= -1 && num(r.st.expected_goal_involvements) >= 0.4) r.v = { k: "keep", label: "Keep", txt: "Creating chances without the returns; points should follow" };
        else r.v = { k: "keep", label: "Keep", txt: r.rep && r.rep.gain >= 3 ? `Keep: ${esc(r.rep.e.web_name)} would add +${r.rep.gain.toFixed(1)} over 5 GWs, but his numbers don't justify a transfer yet` : "Performing well; no clearly better option within budget" };
        r.v.why = why(r);
      });
      const engCap = eng && eng.adv.find((x) => x.sec === "cap" && x.capId);
      const capNext = (engCap && (rows.find((r) => r.e.id === engCap.capId) || { e: E[engCap.capId], p1: gp1(E[engCap.capId]) })) || rows.filter((r) => (r.slot <= 11 && !sold.has(r.e.id)) || r.startOver).filter((r) => r.sev < 2).sort((a, b) => b.p1 - a.p1)[0] || null;
      return { live: !!data, by, rows, fxOf, num, sold, bankLeft, ft, capNext, eng };
    })());
  }

  async function renderGwStats() {
    const box = $("#gwStats"); if (!box) return;
    const picks = squadOf(myM); if (!picks.length) { box.innerHTML = ""; return; }
    const plan = await getPlan();
    if (!document.body.contains(box)) return;
    if (!plan.live) { box.innerHTML = `<div class="panel-head"><h2>Current gameweek team stats <span class="note">GW${gwCur}</span></h2></div><p class="note">Match stats load on the live site.</p>`; return; }
    const { by, rows, fxOf, num, sold, bankLeft, ft } = plan;
    const played = rows.filter((r) => num(r.st.minutes) > 0);
    const best = (k) => { const r = played.slice().sort((a, b) => num(b.st[k]) - num(a.st[k]))[0]; return r && num(r.st[k]) > 0 ? r.e.id : null; };
    const tops = { xa: best("expected_assists"), xg: best("expected_goals"), bps: best("bps"), def: best("defensive_contribution"), pts: best("total_points") };
    const status = (r) => {
      if (!r.fx.length) return { txt: "No fixture", cls: "" };
      return r.fx.map((f) => { const home = f[2] === r.e.team, opp = home ? f[3] : f[2]; const gs = home ? f[9] : f[10], ga = home ? f[10] : f[9];
        if (!f[8]) return { txt: `${home ? "v" : "@"} ${tShort(opp)} · ${f[6] ? new Date(f[6]).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", hour: "2-digit", minute: "2-digit" }) : "TBC"}`, cls: "" };
        const res = gs > ga ? "W" : gs < ga ? "L" : "D";
        // FPL marks a match finished only once bonus is confirmed; ~2h15 after kick-off it's over either way.
        const over = f[7] || (f[6] && Date.now() - Date.parse(f[6]) > 2.25 * 3600e3);
        return { txt: `${tShort(r.e.team)} ${gs}–${ga} ${tShort(opp)} ${home ? "(H)" : "(A)"} · ${f[7] ? "FT" : over ? "FT, bonus provisional" : "Live"}`, cls: over ? "res-" + res : "live" }; })[0];
    };
    const highlights = (r) => {
      const h = [], st = r.st, t = r.e.element_type;
      if (num(st.goals_scored)) h.push(`Scored ${st.goals_scored > 1 ? st.goals_scored + " goals" : "a goal"}`);
      if (num(st.assists)) h.push(`${st.assists > 1 ? st.assists + " assists" : "Assist"}`);
      if (tops.pts === r.e.id) h.push(`Top scorer in your team (${st.total_points} pts)`);
      if (tops.xa === r.e.id) h.push(`Most xA in your team (${num(st.expected_assists).toFixed(2)})`);
      if (tops.xg === r.e.id) h.push(`Most xG in your team (${num(st.expected_goals).toFixed(2)})`);
      if (tops.bps === r.e.id) h.push(`Highest BPS in your team (${st.bps})`);
      if (num(st.bonus)) h.push(`${st.bonus} bonus point${st.bonus > 1 ? "s" : ""}`);
      if ((t === 2 && num(st.defensive_contribution) >= 10) || (t >= 3 && num(st.defensive_contribution) >= 12)) h.push(`Earned defensive contribution points (${st.defensive_contribution})`);
      if (t <= 2 && num(st.clean_sheets)) h.push("Clean sheet");
      if (num(st.expected_goals) >= 0.5 && !num(st.goals_scored)) h.push(`Unlucky: ${num(st.expected_goals).toFixed(2)} xG without a goal`);
      if (num(st.expected_assists) >= 0.4 && !num(st.assists)) h.push(`Created ${num(st.expected_assists).toFixed(2)} xA without an assist`);
      if (t === 1 && num(st.saves) >= 3) h.push(`${st.saves} saves`);
      return h;
    };
    const stat = (label, v) => `<li><span>${label}</span><strong>${v}</strong></li>`;
    const card = (r) => {
      const st = r.st, t = r.e.element_type, s2 = status(r), mins = num(st.minutes), pts = num(st.total_points);
      const hl = highlights(r);
      const list = [
        stat("Minutes played", mins), stat("Goals", num(st.goals_scored)), stat("Assists", num(st.assists)),
        stat("Expected goals (xG)", num(st.expected_goals).toFixed(2)), stat("Expected assists (xA)", num(st.expected_assists).toFixed(2)), stat("xG involvement (xGI)", num(st.expected_goal_involvements).toFixed(2)),
        ...(t <= 2 ? [stat("xG conceded", num(st.expected_goals_conceded).toFixed(2)), stat("Goals conceded", num(st.goals_conceded)), stat("Clean sheet", num(st.clean_sheets) ? "Yes" : "No")] : []),
        ...(t === 1 ? [stat("Saves", num(st.saves)), ...(num(st.penalties_saved) ? [stat("Penalties saved", st.penalties_saved)] : [])] : []),
        ...(t > 1 ? [stat("Defensive contributions", `${num(st.defensive_contribution)} <small class="note">(${num(st.clearances_blocks_interceptions)} CBI · ${num(st.tackles)} tackles · ${num(st.recoveries)} recoveries)</small>`)] : []),
        stat("Bonus points system (BPS)", num(st.bps)), stat("Bonus", num(st.bonus)),
        ...(num(st.yellow_cards) || num(st.red_cards) ? [stat("Cards", [num(st.yellow_cards) ? `${st.yellow_cards} yellow` : "", num(st.red_cards) ? `${st.red_cards} red` : ""].filter(Boolean).join(", "))] : []),
        ...(num(st.ict_index) ? [stat("ICT index", num(st.ict_index).toFixed(1))] : []),
      ].join("");
      const brk = r.ex.flatMap((f) => f.stats).filter((x) => x.points).map((x) => `${EXPLAIN[x.identifier] || x.identifier} ${x.points > 0 ? "+" : ""}${x.points}`);
      return `<div class="gws-card ${r.slot > 11 ? "bench" : ""}">
        <div class="gws-head"><span class="gws-name"><span><strong>${esc(r.e.first_name)} ${esc(r.e.second_name)}</strong>${r.cap ? ' <span class="pill acc">C</span>' : r.vc ? ' <span class="pill">V</span>' : ""}${r.slot > 11 ? ' <span class="pill">Bench</span>' : ""}</span><small>${esc(T[r.e.team]?.name)} · ${POSN(r.e)}</small></span>
          <span class="gws-pts"><strong>${r.slot <= 11 && r.mult ? pts * r.mult : pts}</strong><small>${r.mult > 1 ? `${pts} × ${r.mult}` : "pts"}</small></span></div>
        <span class="gws-match ${s2.cls}">${esc(s2.txt)}</span>
        ${r.v ? `<div class="gws-verdict v-${r.v.k}"><span class="pill">${r.v.label}</span><span>${r.v.txt}</span><small>${r.v.why.join(" · ")}</small></div>` : ""}
        ${hl.length ? `<div class="gws-hl"><span class="pill ok">Highlights</span><ul>${hl.map((x) => `<li>${x}</li>`).join("")}</ul></div>` : ""}
        ${mins || num(st.total_points) ? `<ul class="gws-stats">${list}</ul>${brk.length ? `<p class="gws-brk">${brk.join(" · ")}</p>` : ""}` : `<p class="note">${r.fx.length && !r.fx.some((f) => f[8]) ? "Yet to play" : "Did not play"}</p>`}
      </div>`;
    };
    const xi = rows.filter((r) => r.slot <= 11), bench = rows.filter((r) => r.slot > 11);
    const order = (a, b) => num(b.st.total_points) * (b.mult || 1) - num(a.st.total_points) * (a.mult || 1) || a.slot - b.slot;
    const tot = xi.reduce((a, r) => a + num(r.st.total_points) * r.mult, 0);
    const sum = (k) => xi.reduce((a, r) => a + num(r.st[k]), 0);
    const toPlay = xi.filter((r) => r.fx.length && !r.fx.some((f) => f[8])).length;

    // ---- Key takeaways: an analyst's read of this gameweek, rebuilt from the match data on every load ----
    const take = [];
    {
      const sells = rows.filter((r) => r.sellTo), starts = rows.filter((r) => r.v && r.v.label === "Start");
      const capNext = plan.capNext;
      const lines = [
        ...sells.map((r) => `<strong>Sell ${esc(r.e.web_name)} → ${esc(r.sellTo.e.web_name)}</strong> (+${r.sellTo.gain.toFixed(1)} over 5 GWs${r.sellTo.hit ? ", −4 hit" : ""})`),
        ...(sells.length ? [`${sells.length} of your ${ft} free transfers, £${price(bankLeft)}m left in the bank`] : [`No sale is clearly worth a transfer: roll it`]),
        ...starts.map((r) => `<strong>Start ${esc(r.e.web_name)}</strong> over ${esc(r.startOver.e.web_name)}`),
        capNext ? `<strong>Captain ${esc(capNext.e.web_name)}</strong> (${(capNext.p1 * 2).toFixed(1)} projected captain pts${capNext.sc ? `, ${pct(capNext.sc.p)} to score` : ""})` : "",
      ].filter(Boolean);
      take.push({ k: "info", t: `Next gameweek action plan (GW${gwNext})`, d: lines.join(" · ") + `. Combines this gameweek's performances with the Insights data (form, xG, price trends, set pieces, minutes and news) and the Transfer planner's projections. Each player's card below shows his verdict and why.` });
    }
    const top10 = top10Rivals(), meRow = members.find((x) => x.entry === me);
    const t10avg = top10.length ? top10.reduce((a, x) => a + x.event_total, 0) / top10.length : 0;
    const lgAvg = members.reduce((a, x) => a + x.event_total, 0) / members.length;
    const done = xi.filter((r) => r.fx.some((f) => f[8]));
    // 1. Verdict
    const gwScore = meRow.event_total;
    take.push({ k: gwScore >= t10avg ? "good" : "bad", t: `${gwScore} pts${toPlay ? " so far" : ""}: ${gwScore >= t10avg ? "+" : "−"}${Math.abs(gwScore - t10avg).toFixed(0)} on the top-10 average (${t10avg.toFixed(0)})`,
      d: `League average ${lgAvg.toFixed(0)}. ${gwScore >= t10avg ? "A gameweek that gains ground on the pack." : "A gameweek that loses ground on the pack."}${meRow.event_total !== tot ? ` (Your XI's raw total is ${tot}; the difference is auto-subs or hits.)` : ""}` });
    // 2. Captaincy
    const capR = xi.find((r) => r.cap);
    if (capR) {
      const cs = capR.st, capPts = num(cs.total_points) * capR.mult;
      const tCaps = top10.map((x) => { const c = squadOf(x.m).find((p) => p[3]); return c ? E[c[0]].event_points * c[2] : null; }).filter((v) => v != null);
      const tCapAvg = tCaps.length ? tCaps.reduce((a, b) => a + b, 0) / tCaps.length : 0;
      const shared = top10.filter((x) => (squadOf(x.m).find((p) => p[3]) || [])[0] === capR.e.id).length;
      const bestXi = done.slice().sort((a, b) => num(b.st.total_points) - num(a.st.total_points))[0];
      take.push({ k: capPts >= tCapAvg ? "good" : "warn", t: `Captain ${esc(capR.e.web_name)}: ${capPts} pts (${num(cs.total_points)} × ${capR.mult})`,
        d: `${num(cs.expected_goal_involvements) >= 0.6 && num(cs.total_points) <= 4 ? `Good process, poor return: ${num(cs.expected_goal_involvements).toFixed(2)} xGI without a goal involvement. ` : num(cs.expected_goal_involvements) < 0.3 && num(cs.minutes) ? `He barely threatened (${num(cs.expected_goal_involvements).toFixed(2)} xGI). ` : ""}Top-10 captains averaged ${tCapAvg.toFixed(1)}; ${shared} of ${top10.length} shared your pick, so ${shared >= top10.length / 2 ? "most of the damage or gain is shared" : "this swung the gap directly"}.${bestXi && bestXi.e.id !== capR.e.id && num(bestXi.st.total_points) > num(cs.total_points) ? ` In hindsight ${esc(bestXi.e.web_name)} (${bestXi.st.total_points}) was your best captain.` : ""}` });
    }
    // 3. Process vs result
    const xg = sum("expected_goals"), xa = sum("expected_assists"), g = sum("goals_scored"), as = sum("assists");
    const rets = g + as, xret = xg + xa;
    take.push({ k: rets + 0.5 >= xret ? "good" : "warn", t: `Chances vs returns: ${rets} goal involvement${rets === 1 ? "" : "s"} from ${xret.toFixed(2)} xG + xA`,
      d: rets - xret >= 1 ? "Your starters finished above what their chances deserved: a lucky week, don't overreact to it." : xret - rets >= 1 ? "Your starters created more than they scored: the performance was better than the points, so returns should follow if you hold." : "Returns were in line with the chances created: the score reflects how your players actually played." });
    // 4. Stars and unrewarded creators
    const stars = done.filter((r) => num(r.st.total_points) >= 6).sort((a, b) => num(b.st.total_points) - num(a.st.total_points)).slice(0, 3);
    if (stars.length) take.push({ k: "good", t: `Star${stars.length > 1 ? "s" : ""}: ${stars.map((r) => esc(r.e.web_name)).join(", ")}`, d: stars.map((r) => `<strong>${esc(r.e.web_name)}</strong> ${r.st.total_points} pts (${[num(r.st.goals_scored) ? r.st.goals_scored + "G" : "", num(r.st.assists) ? r.st.assists + "A" : "", num(r.st.clean_sheets) && r.e.element_type <= 3 ? "CS" : "", num(r.st.bonus) ? r.st.bonus + " bonus" : ""].filter(Boolean).join(", ")}; ${num(r.st.expected_goal_involvements).toFixed(2)} xGI, BPS ${r.st.bps})`).join(" · ") });
    const unlucky = done.filter((r) => num(r.st.expected_goal_involvements) >= 0.5 && !num(r.st.goals_scored) && !num(r.st.assists));
    if (unlucky.length) take.push({ k: "info", t: `Unrewarded threat: ${unlucky.map((r) => esc(r.e.web_name)).join(", ")}`, d: unlucky.map((r) => `${esc(r.e.web_name)} ${num(r.st.expected_goals).toFixed(2)} xG + ${num(r.st.expected_assists).toFixed(2)} xA with no return`).join("; ") + ". Getting into those positions is what predicts future points; keep faith." });
    // 5. Concerns: blanked with no threat, or short minutes
    const quiet = done.filter((r) => r.e.element_type >= 3 && num(r.st.total_points) <= 2 && num(r.st.expected_goal_involvements) < 0.25 && num(r.st.minutes) >= 60);
    const short = done.filter((r) => num(r.st.minutes) > 0 && num(r.st.minutes) < 60);
    const dnp = done.filter((r) => !num(r.st.minutes));
    if (quiet.length || short.length || dnp.length) take.push({ k: "bad", t: "Concerns", d: [
      quiet.length ? `Blanked with little threat: ${quiet.map((r) => `${esc(r.e.web_name)} (${num(r.st.expected_goal_involvements).toFixed(2)} xGI, form ${r.e.form})`).join(", ")}. ${quiet.some((r) => parseFloat(r.e.form) < 3) ? `${quiet.filter((r) => parseFloat(r.e.form) < 3).map((r) => esc(r.e.web_name)).join(" and ")}'s form says this is a pattern, not a one-off: a sell candidate.` : "One quiet game is noise; two or three in a row is a reason to sell."}` : "",
      short.length ? `Limited minutes: ${short.map((r) => `${esc(r.e.web_name)} (${r.st.minutes}')`).join(", ")}${short.some((r) => num(r.st.starts)) ? "; check whether that was rotation, tactics or a knock" : ""}.` : "",
      dnp.length ? `Didn't play: ${dnp.map((r) => esc(r.e.web_name)).join(", ")}.` : ""].filter(Boolean).join(" ") });
    // 6. Bench
    const benchPts = bench.reduce((a, r) => a + num(r.st.total_points), 0);
    if (benchPts) {
      const bTop = bench.slice().sort((a, b) => num(b.st.total_points) - num(a.st.total_points))[0];
      const worst = done.filter((r) => r.e.element_type === bTop.e.element_type || (r.e.element_type > 1 && bTop.e.element_type > 1)).sort((a, b) => num(a.st.total_points) - num(b.st.total_points))[0];
      take.push({ k: benchPts >= 6 ? "warn" : "info", t: `${benchPts} pts left on the bench`, d: `${esc(bTop.e.web_name)} scored ${bTop.st.total_points} on your bench${worst && num(worst.st.total_points) < num(bTop.st.total_points) ? ` while ${esc(worst.e.web_name)} scored ${worst.st.total_points} in your XI (a swing of ${num(bTop.st.total_points) - num(worst.st.total_points)} points)` : ""}. ${benchPts >= 6 ? "Worth a closer look at your starting choices next week." : ""}` });
    }
    // 7. Defence
    const defs = done.filter((r) => r.e.element_type <= 2);
    if (defs.length) {
      const csN = defs.filter((r) => num(r.st.clean_sheets)).length, dcHit = done.filter((r) => (r.e.element_type === 2 && num(r.st.defensive_contribution) >= 10) || (r.e.element_type >= 3 && num(r.st.defensive_contribution) >= 12));
      take.push({ k: csN >= defs.length / 2 ? "good" : csN ? "warn" : "bad", t: `Defence: ${csN} of ${defs.length} kept a clean sheet`, d: `${defs.map((r) => `${esc(r.e.web_name)} ${num(r.st.goals_conceded)} conceded (${num(r.st.expected_goals_conceded).toFixed(2)} xGC)`).join(", ")}.${dcHit.length ? ` Defensive contribution points: ${dcHit.map((r) => `${esc(r.e.web_name)} (${r.st.defensive_contribution})`).join(", ")}.` : " Nobody reached the defensive contribution threshold."}` });
    }
    // 8. Bonus
    const near = done.filter((r) => num(r.st.bps) >= 25 && !num(r.st.bonus));
    take.push({ k: sum("bonus") ? "good" : "info", t: `Bonus: ${sum("bonus")} point${sum("bonus") === 1 ? "" : "s"}${toPlay || done.some((r) => r.fx.some((f) => !f[7])) ? " (provisional)" : ""}`, d: `${tops.bps ? `${esc(E[tops.bps].web_name)} led your team on BPS (${by[tops.bps].stats.bps}).` : ""}${near.length ? ` Near misses: ${near.map((r) => `${esc(r.e.web_name)} (BPS ${r.st.bps})`).join(", ")}.` : ""}` });
    // 9. Still to play
    if (toPlay) { const left = xi.filter((r) => r.fx.length && !r.fx.some((f) => f[8])); take.push({ k: "info", t: `${toPlay} starter${toPlay > 1 ? "s" : ""} still to play`, d: left.map((r) => `${esc(r.e.web_name)}${r.cap ? " (C)" : ""}`).join(", ") + ". These figures will change as their matches finish; reload to update." }); }

    box.innerHTML = `
      <div class="panel-head"><h2>Current gameweek team stats <span class="note">GW${gwCur}</span></h2><span class="note">Each of your players' match stats from FPL's official data (Opta), live while games are on</span></div>
      <div class="kpis">
        <div class="kpi"><span class="k">Starting XI points</span><span class="v">${tot}</span><span class="s">Including captain, before auto-subs and hits</span></div>
        <div class="kpi"><span class="k">Team xG · xA</span><span class="v">${sum("expected_goals").toFixed(2)} · ${sum("expected_assists").toFixed(2)}</span><span class="s">${sum("goals_scored")} goals, ${sum("assists")} assists from your XI</span></div>
        <div class="kpi"><span class="k">Bonus</span><span class="v">${sum("bonus")}</span><span class="s">Top BPS: ${tops.bps ? esc(E[tops.bps].web_name) + " (" + by[tops.bps].stats.bps + ")" : "–"}</span></div>
        <div class="kpi"><span class="k">Still to play</span><span class="v">${toPlay}</span><span class="s">Starters whose match hasn't kicked off</span></div>
      </div>
      <div class="gws-sum"><h3>Key takeaways</h3><ul class="insights">${take.map((i) => `<li class="${i.k}"><div><div class="t">${i.t}</div><div class="d">${i.d}</div></div></li>`).join("")}</ul></div>
      <div class="gws-grid">${[...xi.sort(order), ...bench.sort(order)].map(card).join("")}</div>
      <p class="note">FPL's official match data covers minutes, goals, assists, xG, xA, xG conceded, saves, defensive actions (clearances, blocks, interceptions, tackles, recoveries), BPS, bonus and cards. Shots, xG on target, passes, chances created, dribbles, distance and top speed (as in FotMob) come from licensed data with no free public source, so they aren't shown. Updated on every reload.</p>`;
  }

  // ---------- future analysis ----------
  // Everything here is recomputed on each page load from live FPL data, FPL's official player news,
  // recent minutes (per-player match history) and the cached bookmaker odds.
  const FA = { summ: {}, past: {}, odds: undefined, comp: null };
  // Per-player match history (minutes by gameweek) and last season's Premier League minutes.
  async function fetchSumm(ids) {
    const need = [...new Set(ids)].filter((id) => !(id in FA.summ));
    if (D.source !== "live" || !need.length) return;
    await pool(need, 8, async (id) => {
      // Only finished matches count: during a live gameweek FPL lists a player's unplayed fixture with 0 minutes, which
      // made every player whose match hadn't kicked off look dropped (lower start chances, failed buy checks; fixed GW14).
      try { const j = await api(`element-summary/${id}/`); const FIN = FA.fin || (FA.fin = new Set(D.fixtures.filter((f) => f[7]).map((f) => f[0]))); FA.summ[id] = j.history.filter((h) => FIN.has(h.fixture) || h.round < gwCur).map((h) => [h.round, h.minutes, h.total_points, h.goals_scored || 0, h.assists || 0, h.clean_sheets || 0]); const hp = j.history_past || []; FA.past[id] = hp.length ? hp[hp.length - 1].minutes : null; }
      catch (e) { FA.summ[id] = null; }
    });
    XS.clear();
  }
  // Recent match rows for every player from the Worker's gameweek stats (last 5 gameweeks, finished matches only), in
  // the same shape as FA.summ: [round, minutes, points, goals, assists, clean sheets]. element-summary is only fetched
  // for a few hundred players, so without this everyone else's start chance fell back to the season rate (a regular
  // who'd started the last 5 could show 20–35%). FPL's gameweek data skips players with 0 minutes, so a match his club
  // played without him is added as a 0-minute row. Doubles are summed into one row. (Added GW15.)
  const RECENT = {};
  // R-14 (registered GW15; not live until tested and agreed with Codex): matches a player missed through a suspension aren't
  // selection decisions, so they're left out of his minutes history. A ban is the club's next matches he didn't play after a
  // red card (up to 3) or after his 5th yellow by GW19 (1) or 10th by GW32 (2); it ends at the first match he plays. Thiago
  // (GW15): sent off GW10, banned GW11–13, back for 90' in GW14, but shown as "3 unused" and 68% to start.
  // Rollback: BAN_FIX_LIVE false + deploy; one device: ?ban-fix=0 shows the old minutes / ?ban-fix=1 (a device that differs never saves advice).
  const BAN_FIX_LIVE = false; // rolled back 2026-12-27 on the owner's decision: failed the A5 backtest in all three seasons (R-14/R-15)
  const BAN_FIX_ENABLED = /[?&]ban-fix=1(?:&|$)/.test(location.search) ? true : /[?&]ban-fix=0(?:&|$)/.test(location.search) ? false : BAN_FIX_LIVE;
  let BANS = null;
  function banAll() {
    const G = D.events.filter((x) => x.finished && OS.gw[x.id] && OS.gw[x.id].els).map((x) => x.id).sort((a, b) => a - b), sig = G.join(",");
    if (BANS && BANS.sig === sig) return BANS;
    const nM = {}; D.fixtures.forEach((f) => { if (f[7]) [f[2], f[3]].forEach((t) => { const k = t + ":" + f[1]; nM[k] = (nM[k] || 0) + 1; }); });
    const m = {};
    Object.values(E).forEach((e) => {
      let pend = 0, yc = 0; const s = new Set();
      G.forEach((g) => {
        const k = nM[e.team + ":" + g] || 0; if (!k) return;
        const r = OS.gw[g].els[e.id], mins = r ? r[OI.M] : 0;
        if (pend > 0 && !mins) { s.add(g); pend = Math.max(0, pend - k); return; }
        if (mins) pend = 0;
        if (r) { if (r[OI.RC] > 0) pend = 3; const y0 = yc; yc += r[OI.YC] || 0; if (y0 < 5 && yc >= 5 && g <= 19) pend = Math.max(pend, 1); if (y0 < 10 && yc >= 10 && g <= 32) pend = Math.max(pend, 2); }
      });
      if (s.size) m[e.id] = s;
    });
    return (BANS = { sig, m });
  }
  const banSet = (id) => (BAN_FIX_ENABLED ? banAll().m[id] || null : null);
  const histOf = (id) => { const h = FA.summ[id] || RECENT[id] || null; const b = h && banSet(id); return b ? h.filter((x) => !b.has(x[0])) : h; };
  async function loadRecent() {
    if (D.source !== "live") return;
    const g1 = Math.max(1, gwCur), g0 = Math.max(1, g1 - 4), FIN = new Set(D.fixtures.filter((f) => f[7]).map((f) => f[0]));
    const gs = await Promise.all(Array.from({ length: g1 - g0 + 1 }, (_, i) => g0 + i).map((g) => (OS.gw[g] ? Promise.resolve(OS.gw[g])
      : fetch(`api/gwstats/${g}`).then((r) => (r.ok ? r.json() : null)).then((j) => (j && j.els ? (OS.gw[g] = j) : null)).catch(() => null))));
    gs.forEach((gd, i) => {
      if (!gd) return; const g = g0 + i, done = {};
      D.fixtures.forEach((f) => { if (f[1] === g && FIN.has(f[0])) { done[f[2]] = 1; done[f[3]] = 1; } });
      Object.values(E).forEach((e) => {
        if (!done[e.team]) return;
        const rec = gd.els[e.id];
        if (rec && !(rec[OI.FX] || []).every((x) => FIN.has(x))) return; // his match isn't finished yet
        (RECENT[e.id] ||= []).push(rec ? [g, rec[OI.M], rec[OI.PTS], rec[OI.G], rec[OI.A], rec[OI.CS]] : [g, 0, 0, 0, 0, 0]);
      });
    });
    XS.clear();
    if (MINX()) await minExpEnsure().catch(() => null); // Exp-M minutes model (live from GW15)
  }

  // ---- Returning players: teammates back from injury (or due back) who can take minutes ----
  // A returnee is an established player (1,500+ league minutes last season, or priced well above the
  // position's floor) who is fit or due back within 5 gameweeks but has barely played recently.
  // He replaces the lowest-priced current starter in his position priced at or below him. A returning
  // midfielder also threatens attacking defenders, and a returning forward attacking midfielders.
  const PRICE_FLOOR = { 1: 4.6, 2: 4.8, 3: 5.3, 4: 5.5 };
  const returnFrom = (r) => {
    if (availability(r) >= 0.75) return 0;
    const back = expectedBack(r); if (!back) return 99;
    return D.events.filter((ev) => ev.id >= gwNext && Date.parse(ev.deadline) < back).length;
  };
  function returneePool() {
    return Object.values(E).filter((e) => {
      const gp = teamPlayed(e.team); if (!gp) return false;
      return returnFrom(e) <= 4 && e.now_cost / 10 >= PRICE_FLOOR[e.element_type] && (e.minutes / gp < 45 || e.starts <= gp - 3);
    }).map((e) => e.id);
  }
  function computeCompetition() {
    FA.comp = {}; XS.clear();
    const rets = returneePool().map((id) => E[id]).filter((e) => {
      const past = FA.past[e.id];
      const pedigree = past != null ? past >= 1500 : e.now_cost / 10 >= PRICE_FLOOR[e.element_type] + 1.5;
      return minutesInfo(e).avg < 30 && pedigree;
    });
    const groups = {};
    rets.forEach((r) => (groups[r.team + ":" + r.element_type] = groups[r.team + ":" + r.element_type] || []).push(r));
    Object.entries(groups).forEach(([k, rs]) => {
      const [team, type] = k.split(":").map(Number);
      const starters = Object.values(E).filter((e) => e.team === team && e.element_type === type && !rs.includes(e) && minutesInfo(e).avg >= 60).sort((a, b) => a.now_cost - b.now_cost);
      const taken = new Set();
      [...rs].sort((a, b) => b.now_cost - a.now_cost).forEach((r) => {
        const v = starters.find((x) => !taken.has(x.id) && x.now_cost <= r.now_cost); if (!v) return;
        taken.add(v.id); (FA.comp[v.id] = FA.comp[v.id] || []).push({ r, kind: "direct" });
      });
      const adj = type === 3 ? 2 : type === 4 ? 3 : null;
      if (adj) Object.values(E).filter((e) => e.team === team && e.element_type === adj && minutesInfo(e).avg >= 60 && parseFloat(e.expected_goal_involvements_per_90) >= (adj === 2 ? 0.25 : 0.45))
        .forEach((v) => rs.forEach((r) => (FA.comp[v.id] = FA.comp[v.id] || []).push({ r, kind: "adjacent" })));
    });
  }
  // Share of a player's expected minutes left in gameweek index i once a rival returns.
  function compFactor(e, i) {
    if (LAYER.noRisk) return 1;
    const c = FA.comp && FA.comp[e.id]; if (!c) return 1;
    let f = 1;
    c.forEach(({ r, kind }) => { const from = returnFrom(r); if (i < from) return; f = Math.min(f, kind === "direct" ? (i === from ? 0.8 : 0.6) : 0.9); });
    return f;
  }
  const listAnd = (xs) => (xs.length > 1 ? xs.slice(0, -1).join(", ") + " and " + xs[xs.length - 1] : xs[0] || "");
  function compReasons(e) {
    const c = FA.comp && FA.comp[e.id]; if (!c) return [];
    const when = (r) => (returnFrom(r) === 0 ? "is fit again" : `is due back ${new Date(expectedBack(r)).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`);
    const ped = (r) => (FA.past[r.id] ? `${fmt(FA.past[r.id])} league minutes last season` : `£${price(r.now_cost)}m`);
    const out = [];
    c.filter((x) => x.kind === "direct").forEach(({ r }) => out.push([returnFrom(r) === 0 ? 2 : 1,
      `Minutes risk: ${esc(r.web_name)} (${POSN(r)}, ${ped(r)}) ${when(r)}. ${esc(e.web_name)} has been starting while he was out and is the likeliest to lose his place`]));
    const adj = c.filter((x) => x.kind === "adjacent");
    if (adj.length) out.push([1, `Possible minutes risk: ${listAnd(adj.map(({ r }) => `${esc(r.web_name)} ${when(r)}`))}. ${esc(e.web_name)} plays an attacking role (${Number(e.expected_goal_involvements_per_90).toFixed(2)} goal involvements expected per 90) and could be rotated or pushed back when they return`]);
    return out;
  }
  const pct = (p) => Math.round(p * 100) + "%";
  const isFit = (e) => e.status === "a" && (e.chance_of_playing_next_round == null || e.chance_of_playing_next_round === 100);
  const teamPlayed = (team) => D.fixtures.filter((f) => f[7] && (f[2] === team || f[3] === team)).length;
  const deadlineOf = (g) => Date.parse(D.events.find((e) => e.id === g)?.deadline || 0);

  function minutesInfo(e) {
    if (LAYER.noRisk) return { avg: 90, last: 90, src: "season" };
    const h = histOf(e.id);
    if (h && h.length) {
      const by = {}; h.forEach(([r, m]) => (by[r] = (by[r] || 0) + m));
      const rounds = Object.keys(by).map(Number).sort((a, b) => b - a).slice(0, 3);
      return { avg: rounds.reduce((a, r) => a + by[r], 0) / rounds.length, last: by[rounds[0]], lastGw: rounds[0], src: "recent" };
    }
    const gp = teamPlayed(e.team);
    return { avg: gp ? Math.min(90, e.minutes / gp) : 0, last: null, src: "season" };
  }
  function expectedBack(e) {
    const m = /expected back (\d{1,2}) (\w{3})/i.exec(e.news || ""); if (!m) return null;
    const mon = "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(m[2].toLowerCase()) / 3; if (mon < 0 || mon % 1) return null;
    const now = new Date(); let d = Date.UTC(now.getUTCFullYear(), mon, +m[1]);
    if (d < Date.now() - 60 * 864e5) d = Date.UTC(now.getUTCFullYear() + 1, mon, +m[1]);
    return d;
  }
  // Yellow-card bans (Premier League): 5 by GW19 = 1 match, 10 by GW32 = 2 matches, 15 by GW38 = 3 matches.
  const BAN_RULES = [[5, 19, 1], [10, 32, 2], [15, 38, 3]];
  function banRisk(e) {
    const y = e.yellow_cards || 0;
    const rule = BAN_RULES.find(([n, until]) => y < n && gwNext <= until);
    if (!rule) return null;
    const [n, until, games] = rule;
    const apps = Math.max(1, e.starts || Math.round((e.minutes || 0) / 80));
    const p = Math.min(0.45, Math.max(0.04, y / apps)); // chance of a booking in any one match
    let pBan = 0; // chance of being banned within the next 5 gameweeks (one booking away only)
    if (n - y === 1) { const m = Math.max(0, Math.min(until, gwNext + 3) - gwNext + 1); pBan = 1 - (1 - p) ** m; }
    return { y, n, until, games, away: n - y, p, pBan };
  }
  // Chance a player misses gameweek index i through a yellow-card ban picked up in an earlier match.
  function banMiss(e, i) {
    if (LAYER.noRisk) return 0;
    const r = banRisk(e); if (!r || r.away !== 1) return 0;
    let s = 0; for (let k = Math.max(0, i - r.games); k < i; k++) if (gwNext + k <= r.until) s += (1 - r.p) ** k * r.p;
    return Math.min(1, s);
  }
  const ycBadge = (e) => { const r = banRisk(e); return r && r.away <= 2 ? ` <span class="yc ${r.away === 1 ? "hot" : ""}" title="${r.y} yellow cards: ${r.away} more before GW${r.until} means a ${r.games}-match ban">${r.y}</span>` : ""; };

  // Chance a player is available for gameweek g (i = index from the next gameweek).
  function availFor(e, g, i) {
    if (LAYER.noRisk) return 1;
    const back = expectedBack(e);
    if (back) return back > deadlineOf(g) ? 0 : 0.85;
    if (e.status === "s") return i === 0 ? 0 : 1;
    const a = availability(e);
    if (i < 2) return a;
    return a === 0 ? 0.3 : Math.max(a, 0.9);
  }
  // Next-gameweek clean sheet / scoring chances per team, from the bookmaker odds.
  // Fitted once per odds download and gameweek (the Poisson fit is expensive), then reused.
  let TO_CACHE = null;
  function teamOdds() {
    if (TO_CACHE && TO_CACHE.odds === FA.odds && TO_CACHE.gw === gwNext) return TO_CACHE.m;
    const m = {}; if (!FA.odds || !FA.odds.events) return m;
    TO_CACHE = { odds: FA.odds, gw: gwNext, m };
    D.fixtures.filter((f) => f[1] === gwNext).forEach((f) => {
      const o = FA.odds.events.find((x) => oddsTeamId(x.home) === f[2] && oddsTeamId(x.away) === f[3]); if (!o) return;
      const [lh, la] = fitGoals(o.h2h[0], o.h2h[1], o.h2h[2], o.over25);
      m[f[2]] = { cs: Math.exp(-la), lam: lh, score: 1 - Math.exp(-lh), win: o.h2h[0] };
      m[f[3]] = { cs: Math.exp(-lh), lam: la, score: 1 - Math.exp(-la), win: o.h2h[2] };
    });
    return m;
  }
  // Points projection: blended form and points per game, scaled per fixture (bookmaker odds for the
  // next gameweek, FDR after that), by availability and by recent minutes.
  // A team's own season baselines (cached): expected goals per game, and its clean sheet rate. The odds boost for a
  // fixture is measured against these, not against a league-average team, so team strength isn't counted twice
  // (a player's xG per 90 already reflects how good his team's attack usually is).
  const TBASE = {};
  function teamBase(team) {
    if (TBASE[team]) return TBASE[team];
    const gp = teamPlayed(team) || 1, xg = Object.values(E).filter((e) => e.team === team).reduce((a, e) => a + (+e.expected_goals || 0), 0) / gp;
    const fin = D.fixtures.filter((f) => f[7] && f[9] != null && (f[2] === team || f[3] === team));
    const cs = fin.length ? fin.filter((f) => (f[2] === team ? f[10] : f[9]) === 0).length / fin.length : 0.25;
    return (TBASE[team] = { xg: Math.max(0.6, xg), cs: Math.min(0.6, Math.max(0.1, cs)) });
  }
  const oddsAttMult = (team, o) => Math.min(1.5, Math.max(0.6, o.lam / teamBase(team).xg));
  const oddsDefMult = (team, o) => Math.min(1.4, Math.max(0.7, (0.55 + 1.6 * o.cs) / (0.55 + 1.6 * teamBase(team).cs)));
  function proj(e, n, TO) {
    // points per game counts more than FPL's form (only the last few games), and both are pulled towards the position average
    const gpN = e.minutes ? Math.max(1, Math.round(e.minutes / 80)) : 0, fw = tuneFormW(), raw = (fw * parseFloat(e.form) + (1 - fw) * parseFloat(e.points_per_game)) || 0; // weights tuned on past gameweeks (modelTune)
    const base = shrink(raw, posMean(e.element_type).ppg, gpN / (gpN + tuneK()));
    const mi = minutesInfo(e), mp = LAYER.noRisk ? null : minutesProfile(e), mf0 = Math.max(mi.avg, mp ? mp.xMins : 90);
    // Points per game is per appearance and already reflects his usual minutes, so scale by expected minutes against his
    // own minutes per appearance (not against 80, which counted short appearances twice).
    const ppg = parseFloat(e.points_per_game) || 0, apps = ppg > 0 ? Math.max(1, Math.round(e.total_points / ppg)) : Math.max(1, e.starts), mpa = Math.max(45, e.minutes / apps);
    const mf = LAYER.noRisk ? 1 : Math.min(1, mf0 / mpa);
    const per = [];
    for (let g = gwNext, i = 0; i < n && g <= 38; g++, i++) {
      let p = 0;
      (teamFx[e.team][g] || []).forEach((f, k) => {
        let fac = FDR_MULT[f.fdr];
        const o = i === 0 && k === 0 ? TO[e.team] : null;
        if (o) fac = e.element_type <= 2 ? oddsDefMult(e.team, o) : oddsAttMult(e.team, o);
        p += Math.min(base, 2) + Math.max(0, base - 2) * fac; // the fixture scales his returns, not his appearance points
      });
      per.push(p * availFor(e, g, i) * mf * (1 - banMiss(e, i)) * compFactor(e, i));
    }
    return { total: per.reduce((a, b) => a + b, 0), per, mins: mi };
  }
  // Risk flags: [severity, text]; 3 = sell now, 2 = strongly consider, 1 = watch.
  function risks(e, TO) {
    const r = [], mi = minutesInfo(e), a = availability(e), news = e.news ? esc(e.news) : "";
    if (e.status === "s") r.push([3, `Suspended${news ? ": " + news : ""}`]);
    else if (["i", "u", "n"].includes(e.status) || a === 0) r.push([3, `Unavailable: ${news || "ruled out"}`]);
    else if (a <= 0.5) r.push([2, `Doubtful, ${pct(a)} chance of playing: ${news}`]);
    else if (a < 1) r.push([1, `Slight doubt, ${pct(a)} chance of playing: ${news}`]);
    if (a > 0 && e.status !== "s") {
      const where = mi.src === "recent" ? "over the last 3 gameweeks" : "this season";
      if (e.element_type === 1 && mi.avg < 45) r.push([1, `Backup keeper: ${Math.round(mi.avg)} minutes a game ${where}, only useful if your first-choice keeper is out`]);
      else if (mi.avg < 45) r.push([2, `Only ${Math.round(mi.avg)} minutes a game ${where}`]);
      else if (mi.avg < 65) r.push([1, `Rotation risk: ${Math.round(mi.avg)} minutes a game ${where}`]);
      if (mi.src === "recent" && mi.last === 0 && mi.avg >= 45) r.push([1, `Didn't play in GW${mi.lastGw}`]);
    }
    compReasons(e).forEach((x) => r.push(x));
    const ban = banRisk(e);
    // A ban risk is a watch item, never a reason to sell on its own: the projection already allows for it.
    if (ban && ban.away === 1 && e.status !== "s") r.push([1, `On ${ban.y} yellow cards: one more before GW${ban.until} means a ${ban.games}-match ban (booked in ${pct(ban.p)} of his games, ${pct(ban.pBan)} chance of a ban in the next 4 gameweeks)`]);
    const f3 = windowFdr(e.team, 3);
    if (f3 >= 4) r.push([2, `Very hard next 3 fixtures (average FDR ${f3.toFixed(1)})`]);
    else if (f3 >= 3.5) r.push([1, `Hard next 3 fixtures (average FDR ${f3.toFixed(1)})`]);
    const o = TO[e.team];
    if (o && e.element_type <= 2 && o.cs < 0.2) r.push([1, `Bookmakers give ${tShort(e.team)} only a ${pct(o.cs)} clean sheet chance in GW${gwNext}`]);
    if (o && e.element_type >= 3 && o.score < 0.62) r.push([1, `${tShort(e.team)} are only ${pct(o.score)} to score in GW${gwNext}`]);
    if (e.cost_change_event < 0) r.push([1, `Price fell £${price(-e.cost_change_event)}m this gameweek`]);
    newsFor(e).filter((x) => x.tone === "neg").slice(0, 1).forEach((x) => r.push([x.strong ? 2 : 1, `In the news (${esc(x.it.source)}, ${ago(x.it.date)}): "${esc(x.it.title)}"`]));
    if (teamNews(e.team).length) r.push([1, `${tShort(e.team)} have a new manager (${esc(teamNews(e.team)[0].title)}): expect some rotation while he settles`]);
    return r;
  }
  const sevOf = (rk) => rk.reduce((m, r) => Math.max(m, r[0]), 0);

  // ---- Football news: BBC Sport and Guardian Premier League headlines, matched to players ----
  // A player matches when his full name appears, or his short name appears alongside his club
  // (or his short name is unique, 5+ letters). The words around the name decide the tone.
  const NEWS_NEG = /\b(injur\w*|ruled out|out for|sidelined|scan|hamstring|knee|ankle|groin|calf|thigh|setback|doubt\w*|surgery|limped|stretchered|illness|concussion|suspen\w*|banned|sent off|sees red|red card|dropped|benched|axed|left out|omitted)\b/i;
  const NEWS_STRONG = /\b(ruled out|out for|surgery|weeks|months|sidelined|suspen\w*|banned|sent off|sees red|red card)\b/i;
  const NEWS_POS = /\b(returns?|returned|back in training|fit again|available again|boost|recalled|hat-trick|brace|double|scores?d?|stars|shines|impress\w*|winner|player of the match)\b/i;
  const NEWS_MGR = /\b(sacked|appointed|new (head )?coach|new manager|first game as|caretaker|interim)\b/i;
  const teamWords = (t) => [T[t]?.name].filter(Boolean).map((x) => x.toLowerCase());
  const reEsc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const TEAM_ALIASES = { MCI: ["man city", "manchester city"], MUN: ["man utd", "man united", "manchester united"], TOT: ["spurs", "tottenham"], NFO: ["forest", "nottingham"], NEW: ["newcastle"], BHA: ["brighton"], WHU: ["west ham"], WOL: ["wolves"], AVL: ["villa"], CRY: ["palace"], LEE: ["leeds"], IPS: ["ipswich"], COV: ["coventry"], HUL: ["hull"], BOU: ["bournemouth"], SUN: ["sunderland"] };
  const teamAliases = (t) => [...teamWords(t), ...(TEAM_ALIASES[T[t]?.short] || [])];
  const mentionsTeam = (text, t) => teamAliases(t).some((w) => new RegExp(`(^|[^a-z])${reEsc(w)}([^a-z]|$)`).test(text));
  let nameCount = null, nameList = null;
  // Every player's short and full surname (4+ letters), used to tell whose news a sentence is.
  const playerNames = () => nameList || (nameList = [...new Set(Object.values(E).flatMap((x) => [x.web_name, x.second_name]).map((n) => String(n || "").toLowerCase()).filter((n) => n.length >= 4))]);
  const NF = new Map(), XS = new Map(); // per-run caches for news matches and expert scores
  function newsFor(e) {
    if (!FA.news || !FA.news.items) return [];
    if (NF.has(e.id)) return NF.get(e.id);
    if (!nameCount) { nameCount = {}; Object.values(E).forEach((x) => (nameCount[x.web_name.toLowerCase()] = (nameCount[x.web_name.toLowerCase()] || 0) + 1)); }
    const short = e.web_name.toLowerCase(), full = `${e.first_name} ${e.second_name}`.toLowerCase();
    const out = [];
    FA.news.items.forEach((it) => {
      const text = `${it.title} . ${it.desc}`, low = text.toLowerCase();
      let at = low.indexOf(full);
      if (at < 0) { const re = new RegExp(`(^|[^a-zà-ÿ])${short.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-zà-ÿ]|$)`); const m = re.exec(low); if (m && (mentionsTeam(low, e.team) || (nameCount[short] === 1 && short.length >= 5))) at = m.index; }
      if (at < 0) return;
      // Tone only counts when the word sits in the same sentence as the player, within ~60 characters,
      // and never from live blogs or full match reports (they name many players in passing).
      const blog = /as it happened|live\b|player ratings/i.test(it.title);
      const sStart = Math.max(text.lastIndexOf(". ", at), text.lastIndexOf("! ", at), text.lastIndexOf("? ", at)) + 1;
      const ends = [". ", "! ", "? "].map((x) => text.indexOf(x, at)).filter((i) => i >= 0);
      const sentence = text.slice(sStart, ends.length ? Math.min(...ends) + 1 : text.length);
      const pos0 = at - sStart;
      // Each keyword belongs to the player named closest before it ("Yoro was sent off for denying Isak"
      // is about Yoro); if no player is named before it, to the first one named after it.
      const lowS = sentence.toLowerCase();
      const named = [];
      playerNames().forEach((nm) => { let i = -1; while ((i = lowS.indexOf(nm, i + 1)) >= 0) { const b = lowS[i - 1], a = lowS[i + nm.length]; if ((!b || !/[a-zà-ÿ]/.test(b)) && (!a || !/[a-zà-ÿ]/.test(a))) named.push({ i, nm }); } });
      named.sort((p, q) => p.i - q.i);
      const mineAt = (i) => i >= pos0 - 1 && i <= pos0 + short.length + 1;
      const owner = (k) => { const before = named.filter((x) => x.i + x.nm.length <= k); if (before.length) return before[before.length - 1]; return named.find((x) => x.i > k); };
      const closeTo = (re) => { const g = new RegExp(re.source, "gi"); let m; while ((m = g.exec(sentence))) { if (Math.abs(m.index - pos0) > 60) continue; const o = owner(m.index); if (!o || mineAt(o.i) || (o.i <= pos0 && o.i + o.nm.length >= pos0)) return true; } return false; };
      const neg = !blog && closeTo(NEWS_NEG), pos = !neg && closeTo(NEWS_POS);
      out.push({ it, tone: neg ? "neg" : pos ? "pos" : "info", strong: neg && closeTo(NEWS_STRONG), near: sentence });
    });
    NF.set(e.id, out);
    return out;
  }
  // A club has a new manager only when its name sits right next to the change in a headline,
  // e.g. "first game as Man Utd boss", "Spurs appoint ...", "Forest sack ...".
  function teamNews(t) {
    if (!FA.news || !FA.news.items) return [];
    const names = teamAliases(t).map(reEsc).join("|");
    const re = new RegExp(`(first (game|match) as (${names}) (boss|manager|head coach)|new (${names}) (boss|manager|head coach)|(${names})('s)? new (boss|manager|head coach)|(${names}) (sack|appoint|name|confirm)\\w*|(sacked|appointed) (as )?(${names}))`, "i");
    return FA.news.items.filter((it) => re.test(it.title));
  }
  const ago = (t) => { if (!t) return ""; const h = Math.round((Date.now() - t) / 36e5); return h < 1 ? "just now" : h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`; };

