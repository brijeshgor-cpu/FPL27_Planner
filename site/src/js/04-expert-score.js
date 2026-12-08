  // ---- Expert score: one number used for every recommendation ----
  // 55% points model (xG/xA, clean sheet chance from xGA, defensive contributions, saves, bonus rate,
  // fixtures and bookmaker odds) + 45% form-based projection, then: expected regression to xG for
  // attackers, bonus potential from BPS per 90, price trend, and recent news.
  function expertScore(e, n, TO) {
    const key = e.id + ":" + n; if (XS.has(key)) return XS.get(key);
    const sc = scoreCore(e, n, TO);
    XS.set(key, sc);
    return sc;
  }
  // R-13 (Claude proposed, Codex agreed 2026-12-08): a projected price move is team value, not points, so it no longer adds
  // ±0.2 to xP (it moved captain, XI and bench calls: GW15 Hill +0.2 over Van Hecke). Price timing stays in transfer advice
  // (priceTxt, xferPriceHTML). Rollback: false + deploy; one device: ?price-xp=1 shows the old term and never saves advice.
  const PRICE_FIX_LIVE = true;
  const PRICE_FIX_ENABLED = /[?&]price-xp=1(?:&|$)/.test(location.search) ? false : PRICE_FIX_LIVE;
  function scoreCore(e, n, TO) {
    const m = modelPts(e, n, TO).total, p = proj(e, n, TO).total;
    const wP = tuneWP(stratHistW()); // your "avoid chasing historical points" priority sets how much form counts
    let sc = (1 - wP) * m + wP * p;
    if (e.element_type >= 3) { const gap = e.goals_scored - (+e.expected_goals || 0); sc += Math.max(-1.5, Math.min(1.5, -gap * 0.25)) * (n / 5); }
    const bps90 = e.minutes >= 270 ? (e.bps / e.minutes) * 90 : 20;
    sc += (bps90 - 20) * 0.03 * n;
    if (!PRICE_FIX_ENABLED) { const pm = priceMove(e); if (pm.cls === "up") sc += 0.2; else if (pm.cls === "down") sc -= 0.2; } // old: a projected price move counted as ±0.2 points
    if (!LAYER.noRisk) {
      const nw = newsFor(e);
      if (nw.some((x) => x.tone === "neg" && x.strong)) sc *= 0.5; else if (nw.some((x) => x.tone === "neg")) sc *= 0.85;
      if (teamNews(e.team).length) sc *= 0.95; // new manager: some rotation risk
    }
    if (!LAYER.noNote) sc *= noteFactor(e); // your notes
    if (!LAYER.noCal) sc *= calFactor(e) * ctxFactor(e, n, TO); // recalibration from tracked results (position, then fixture/venue/odds/form context)
    return sc;
  }
  // Short evidence list for a player, drawn from the Insights data.
  function evidence(e, TO, leadOwns, lgOwn) {
    const t = e.element_type, out = [];
    const xgi = +e.expected_goal_involvements_per_90 || 0, bps90 = e.minutes ? (e.bps / e.minutes) * 90 : 0;
    if (t >= 2 && xgi >= (t === 2 ? 0.15 : 0.45)) out.push(`xGI ${xgi.toFixed(2)}/90`);
    if (t >= 3) { const gap = e.goals_scored - (+e.expected_goals || 0); if (gap <= -1) out.push(`${Math.abs(gap).toFixed(1)} goals below xG (due)`); else if (gap >= 1.5) out.push(`${gap.toFixed(1)} goals above xG (may cool)`); }
    if (t <= 2) { const g90 = e.minutes ? (+e.expected_goals_conceded || 0) / e.minutes * 90 : 0; if (g90 && g90 <= 1.1) out.push(`xGA ${g90.toFixed(2)}/90`); }
    if (t >= 2) { const dc = +e.defensive_contribution_per_90 || 0, hit = poisAtLeast(dc, t === 2 ? 10 : 12); if (hit >= 0.3) out.push(`defcon in ~${pct(hit)} of games`); }
    if (bps90 >= 25) out.push(`BPS ${bps90.toFixed(1)}/90`);
    const o = TO[e.team]; if (o) out.push(t <= 2 ? `${pct(o.cs)} CS odds GW${gwNext}` : `${tShort(e.team)} ${pct(o.score)} to score GW${gwNext}`);
    const pm = priceMove(e); if (pm.cls === "up") out.push("price rising"); else if (pm.cls === "down") out.push("price falling");
    if (lgOwn) out.push(`${lgOwn[e.id] || 0} of ${members.length} in league own`);
    if (leadOwns) out.push(leadOwns.has(e.id) ? "leader owns" : "leader doesn't own");
    return out;
  }

  function candidates(type, budget, squad, tc, outTeam, TO, avoid, minPrice = 0) {
    return Object.values(E).filter((e) => e.element_type === type && !squad.has(e.id) && e.now_cost <= budget && e.now_cost >= minPrice && isFit(e)
        && ((tc[e.team] || 0) - (e.team === outTeam ? 1 : 0)) < 3)
      .map((e) => { const p5 = expertScore(e, 5, TO), p3 = expertScore(e, 3, TO); return { e, p5, p3, mins: minutesInfo(e), swing: p3 * (avoid.has(e.id) ? 0 : 1) }; })
      .filter((c) => c.mins.avg >= 60 && sevOf(risks(c.e, TO)) < 2 && buySecure(c.e).ok)
      .sort((a, b) => b.p5 + 0.4 * b.swing - (a.p5 + 0.4 * a.swing));
  }

  async function loadNews() {
    if (FA.news !== undefined) return;
    NF.clear(); XS.clear();
    FA.news = await fetch("api/news", { cache: "no-store" }).then((r) => (r.ok && (r.headers.get("content-type") || "").includes("json") ? r.json() : null)).catch(() => null);
  }
  async function renderFuture() {
    const box = $("#future"); if (!box) return;
    try {
      await loadNews();
      if (FA.odds === undefined) FA.odds = await (oddsCache ? Promise.resolve(oddsCache) : fetch("api/odds", { cache: "no-store" }).then((r) => (r.ok && (r.headers.get("content-type") || "").includes("json") ? r.json() : null)).catch(() => null));
      if (FA.odds) oddsCache = FA.odds;
      const TO = teamOdds();
      // Recent minutes: your squad, the strongest targets per position and the top-6 players you don't own.
      const mineIds = squadOf(myM).map((p) => p[0]);
      const pre = [1, 2, 3, 4].flatMap((t) => Object.values(E).filter((e) => e.element_type === t && isFit(e) && !mineIds.includes(e.id))
        .map((e) => [e.id, proj(e, 5, TO).total]).sort((a, b) => b[1] - a[1]).slice(0, 8).map((x) => x[0]));
      const sortedM = [...members].sort((a, b) => a.rank - b.rank);
      const meRow = members.find((x) => x.entry === me);
      const top = sortedM.filter((x) => x.entry !== me).slice(0, meRow.rank <= 6 ? 5 : 6);
      const topOwn = {}; top.forEach((x) => squadOf(x.m).forEach((p) => (topOwn[p[0]] = (topOwn[p[0]] || 0) + 1)));
      const topMissing = Object.keys(topOwn).map(Number).filter((id) => !mineIds.includes(id) && topOwn[id] >= 2);
      const need = [...new Set([...mineIds, ...pre, ...topMissing, ...returneePool()])].filter((id) => !(id in FA.summ));
      if (D.source === "live" && need.length) box.querySelector(".empty") && (box.querySelector(".empty").textContent = `Checking recent minutes and returning players for ${need.length} players…`);
      await fetchSumm(need);
      computeCompetition();
      const plan = await getPlan();
      if (!document.body.contains(box)) return;
      drawFuture(box, TO, top, topOwn, sortedM, meRow, plan);
    } catch (err) {
      box.innerHTML = `<div class="panel-head"><h2>Future analysis</h2></div><div class="err">The analysis couldn't be built (${esc(err.message)}). Reload to try again.</div>`;
    }
  }

  const num0 = (v) => +v || 0;
  function drawFuture(box, TO, top, topOwn, sortedM, meRow, plan) {
    const leader = sortedM[0].entry === me ? sortedM[1] : sortedM[0];
    const lName = firstName(leader);
    const leaderOwns = new Set(squadOf(leader.m).map((p) => p[0]));
    const picks = squadOf(myM);
    // With your FPL login, free transfers and bank are FPL's own figures for the coming gameweek.
    const ft = plan && plan.eng ? plan.eng.base.ft : freeTransfers(myM, D.entry.started_event || 1);
    let bank = plan && plan.eng ? plan.eng.base.bank : myM.picks?.bank ?? lastHist(myM)[8];
    const squad = new Set(picks.map((p) => p[0]));
    const tc = {}; picks.forEach((p) => (tc[E[p[0]].team] = (tc[E[p[0]].team] || 0) + 1));
    const mine = picks.map(([id, slot]) => { const e = E[id], rk = risks(e, TO); return { e, slot, rk, sev: sevOf(rk), p5: expertScore(e, 5, TO), p3: expertScore(e, 3, TO), mins: minutesInfo(e) }; });

    // Transfer plan: the Overview's shared plan (the same one Current gameweek team stats shows).
    const moves = (plan ? plan.rows.filter((r) => r.sellTo) : []).map((r) => {
      const ce = r.sellTo.e;
      const reason = [r.quiet ? `blanked in GW${gwCur} with little threat (${num0(r.st.expected_goal_involvements).toFixed(2)} xGI)` : "", r.formD <= -1.5 ? `form ${r.e.form} against ${r.e.points_per_game} a game this season` : "", r.pm.cls === "down" ? "price falling" : ""].filter(Boolean).join("; ");
      return { m: mine.find((x) => x.e.id === r.e.id), c: { e: ce, p5: expertScore(ce, 5, TO), p3: expertScore(ce, 3, TO), mins: minutesInfo(ce) }, gain: r.sellTo.gain, hit: r.sellTo.hit, reason, unc: r.sellTo.unc };
    });
    moves.forEach((mv) => { squad.delete(mv.m.e.id); squad.add(mv.c.e.id); bank += sellPrice(mv.m.e.id) - mv.c.e.now_cost; tc[mv.m.e.team]--; tc[mv.c.e.team] = (tc[mv.c.e.team] || 0) + 1; });
    const starts = plan ? plan.rows.filter((r) => r.startOver) : [];
    const moved = new Map(moves.map((mv) => [mv.m.e.id, mv.c.e]));
    const lgOwnAll = {}; members.forEach((x) => squadOf(x.m).forEach((p) => (lgOwnAll[p[0]] = (lgOwnAll[p[0]] || 0) + 1)));

    // Projections for the next 3 gameweeks: starting XI plus captain each week.
    const xiProj = (ids) => { let t = 0; for (let i = 0; i < 3; i++) { const v = ids.map((id) => proj(E[id], 3, TO).per[i] || 0); t += v.reduce((a, b) => a + b, 0) + Math.max(0, ...v); } return t; };
    const myXI = picks.filter((p) => p[1] <= 11).map((p) => p[0]);
    const myXIafter = myXI.map((id) => (moved.get(id) || E[id]).id);
    const leadXI = squadOf(leader.m).filter((p) => p[1] <= 11).map((p) => p[0]);
    const pNow = xiProj(myXI), pAfter = xiProj(myXIafter), pLead = xiProj(leadXI);
    const gap = leader.total - meRow.total;

    // Captain for next gameweek, after the transfers.
    const capList = myXIafter.map((id) => ({ e: E[id], p: expertScore(E[id], 1, TO) })).sort((a, b) => b.p - a.p);
    const planCap = plan && plan.capNext ? capList.find((c) => c.e.id === plan.capNext.e.id) || { e: plan.capNext.e, p: plan.capNext.p1 } : null;
    const engCap = plan && plan.eng && plan.eng.adv.find((x) => x.sec === "cap" && x.capId);
    const cap = planCap || capList[0], vice = (engCap && engCap.vcId !== cap.e.id && (capList.find((c) => c.e.id === engCap.vcId) || { e: E[engCap.vcId], p: gp1(E[engCap.vcId]) })) || capList.find((c) => c.e.id !== cap.e.id);
    const leadCap = squadOf(leader.m).find((p) => p[3]);
    const capDiff = capList.find((c) => !leaderOwns.has(c.e.id) && c.p >= cap.p * 0.85);

    // Chips: your weakest week in the window for a Free Hit.
    const cl = chipsLeft(myM).filter((c) => !c.used);
    const halfEnd = (D.chips_def.find(([, s, e]) => gwNext >= s && gwNext <= e) || [0, 0, 38])[2];
    let chipTxt = null;
    if (cl.some((c) => c.name === "freehit")) {
      const weeks = []; for (let g = gwNext; g <= Math.min(halfEnd, gwNext + 6); g++) {
        const i = g - gwNext; const tot = myXIafter.reduce((a, id) => a + (proj(E[id], i + 1, TO).per[i] || 0), 0);
        const hard = myXIafter.filter((id) => { const l = teamFx[E[id].team][g] || []; return !l.length || l.every((f) => f.fdr >= 4); }).length;
        weeks.push({ g, tot, hard });
      }
      const worst = [...weeks].sort((a, b) => a.tot - b.tot)[0];
      chipTxt = worst ? `Keep your Free Hit for now. Your weakest week before it expires is <strong>GW${worst.g}</strong> (projected ${worst.tot.toFixed(0)} pts, ${worst.hard} starters with a blank or a hard fixture). If FPL doesn't announce a blank or double gameweek before GW${halfEnd}, play it in GW${worst.g}; unused it disappears after the GW${halfEnd} deadline.` : null;
    }
    const leadChips = chipsLeft(leader.m).filter((c) => !c.used).map((c) => CHIP_NAME[c.name]);

    // Top-6 players you don't own.
    const missing = Object.keys(topOwn).map(Number).filter((id) => !picks.some((p) => p[0] === id) && topOwn[id] >= 2 && E[id])
      .map((id) => { const e = E[id], rk = risks(e, TO), p5 = proj(e, 5, TO); return { e, n: topOwn[id], rk, sev: sevOf(rk), p5: p5.total, mins: p5.mins, lead: leaderOwns.has(id), plan: moves.some((m) => m.c.e.id === id) }; })
      .sort((a, b) => b.n - a.n || b.p5 - a.p5);
    const posTop = {}; [1, 2, 3, 4].forEach((t) => { const v = Object.values(E).filter((e) => e.element_type === t && isFit(e)).map((e) => proj(e, 5, TO).total).sort((a, b) => b - a); posTop[t] = v[Math.min(14, v.length - 1)] || 0; });
    // Defensive coverage: owning any keeper or defender from a club already pays you when that club
    // keeps a clean sheet. A second one ("double up") is only suggested when most top-10 rivals hold two
    // or more from that defence AND the club's clean sheet chance over the next 3 gameweeks is good.
    const top10 = sortedM.filter((x) => x.entry !== me).slice(0, meRow.rank <= 10 ? 9 : 10);
    const defOf = (ids, team) => ids.filter((id) => E[id] && E[id].team === team && E[id].element_type <= 2);
    const teamXgc90 = (team) => {
      const gk = Object.values(E).filter((e) => e.team === team && e.element_type === 1 && e.minutes >= 450).sort((a, b) => b.minutes - a.minutes)[0];
      if (gk) return (+gk.expected_goals_conceded || 0) / gk.minutes * 90;
      const ds = Object.values(E).filter((e) => e.team === team && e.element_type === 2 && e.minutes >= 450);
      return ds.length ? ds.reduce((a, e) => a + (+e.expected_goals_conceded || 0) / e.minutes * 90, 0) / ds.length : 1.3;
    };
    const csNext3 = (team) => { const v = []; for (let i = 0; i < 3; i++) { const g = gwNext + i, fx = teamFx[team][g] || []; v.push(!fx.length ? 0 : i === 0 && TO[team] ? TO[team].cs : Math.exp(-teamXgc90(team) * DEF_MULT[fx[0].fdr])); } return v; };
    const coverCheck = (x) => {
      if (x.e.element_type > 2) return null;
      const mineDef = defOf([...squad], x.e.team);
      if (!mineDef.length) return null;
      const doubled = top10.filter((r) => defOf(squadOf(r.m).map((p) => p[0]), x.e.team).length >= 2);
      const cs = csNext3(x.e.team), avgCs = cs.reduce((a, b) => a + b, 0) / cs.length;
      const club = T[x.e.team].name, names = mineDef.map((id) => esc(E[id].web_name)).join(" and ");
      const poss = (n) => esc(n) + (/s$/i.test(n) ? "'" : "'s");
      const csTxt = `${poss(club)} clean sheet chance over GW${gwNext}–${gwNext + 2} averages ${pct(avgCs)} (${cs.map(pct).join(", ")})`;
      const dblTxt = `${doubled.length} of your ${top10.length} top-10 rivals have two or more ${esc(club)} defenders or keepers`;
      const double = doubled.length >= Math.ceil(top10.length / 2) && avgCs >= 0.35;
      const shaky = availability(x.e) < 1 || newsFor(x.e).some((n) => n.tone === "neg");
      const end = !double ? "No need to double up." : shaky ? `Doubling up on ${poss(club)} defence is justified, but with a fit player, not ${esc(x.e.web_name)} while he's a doubt.` : "Doubling up is worth it.";
      return { double: double && !shaky, names, club, note: `You already have ${poss(club)} defence through ${names}. ${dblTxt}; ${csTxt}. ${end}` };
    };
    const verdict = (x) => {
      if (x.plan) return ["acc", "In your plan"];
      if (x.sev >= 3) return ["bad", "Avoid: unavailable"];
      if (x.sev >= 2) return ["warn", "Avoid for now"];
      const cov = coverCheck(x);
      if (cov && !cov.double) return ["", `Covered by ${cov.names}`, cov.note];
      if (x.p5 >= posTop[x.e.element_type] && x.n >= 3 && availability(x.e) === 1) return ["acc", cov ? "Double up" : "Cover him", cov ? cov.note : ""];
      if (x.p5 >= posTop[x.e.element_type] * 0.8) return ["", "Worth a look", cov ? cov.note : ""];
      return ["", "Leave", cov ? cov.note : ""];
    };

    // Write-up
    const sign1 = (v) => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(0);
    const myDiffs = myXIafter.filter((id) => !leaderOwns.has(id)).map((id) => ({ e: E[id], p: proj(E[id], 3, TO).total })).sort((a, b) => b.p - a.p);
    const leadDiffs = leadXI.filter((id) => !squad.has(id)).map((id) => ({ e: E[id], p: proj(E[id], 3, TO).total })).sort((a, b) => b.p - a.p);
    const verdictTxt = gap <= 0 ? `You're top of ${esc(D.league.name)}. The aim for the next 3 gameweeks is protecting the lead, so cover the players your closest rivals own.`
      : `You're <strong>${gap} points behind ${esc(leader.player_name)}</strong>. On current squads your starting XI projects <strong>${pNow.toFixed(0)}</strong> points over GW${gwNext}–${gwNext + 2} against ${lName}'s <strong>${pLead.toFixed(0)}</strong> (${sign1(pNow - pLead)}). ${moves.length ? `With the transfers below that becomes <strong>${pAfter.toFixed(0)}</strong> (${sign1(pAfter - pLead)} on ${lName}).` : ""} ${gap > 40 ? `A ${gap}-point gap won't close in 3 weeks through the template. Every point has to come from players ${lName} doesn't own: your differentials (${myDiffs.slice(0, 3).map((d) => esc(d.e.web_name)).join(", ") || "none yet"}) and a captain ${lName} isn't on.` : `This gap is closeable in 3 weeks if your differentials (${myDiffs.slice(0, 3).map((d) => esc(d.e.web_name)).join(", ") || "none yet"}) outscore ${lName}'s (${leadDiffs.slice(0, 3).map((d) => esc(d.e.web_name)).join(", ") || "none"}).`}`;

    const pr = [];
    moves.forEach((mv) => {
      // Fixture reasons only count if the replacement's fixtures are actually easier.
      const easier = mv.c.e.team !== mv.m.e.team && windowFdr(mv.c.e.team, 3) < windowFdr(mv.m.e.team, 3);
      const rs = mv.m.rk.filter((r) => easier || !/fixtures/.test(r[1])).slice(0, 2).map((r) => r[1]);
      const why = [...(mv.reason ? [mv.reason.charAt(0).toUpperCase() + mv.reason.slice(1)] : []), ...rs, `projects ${mv.m.p5.toFixed(1)} pts over the next 5 gameweeks`].join("; ");
      const o = TO[mv.c.e.team];
      const oTxt = o ? (mv.c.e.element_type <= 2 ? `${pct(o.cs)} clean sheet chance in GW${gwNext}` : `${tShort(mv.c.e.team)} ${pct(o.score)} to score in GW${gwNext}`) : "";
      pr.push({ tag: mv.hit ? "Transfer (−4 hit)" : "Transfer", cls: mv.m.sev >= 3 ? "bad" : "acc", unc: mv.unc || `${esc(mv.c.e.web_name)}'s minutes and team news; the 5-gameweek gain is a projection.`,
        t: `Sell ${esc(mv.m.e.web_name)} (sells for £${price(sellPrice(mv.m.e.id))}m) → buy ${esc(mv.c.e.web_name)} (${tShort(mv.c.e.team)}, £${price(mv.c.e.now_cost)}m)`,
        d: `<strong>Why sell:</strong> ${why}. <strong>Why ${esc(mv.c.e.web_name)}:</strong> projects ${mv.c.p5.toFixed(1)} pts over 5 gameweeks (${sign1(mv.gain)} on ${esc(mv.m.e.web_name)}), ${Math.round(mv.c.mins.avg)} mins a game, next 3 ${fxStrip(mv.c.e.team, gwNext, 3)}${oTxt ? ", " + oTxt : ""}. ${banRisk(mv.c.e)?.away === 1 ? `Note: he's on ${banRisk(mv.c.e).y} yellows, one from a ban (already allowed for in his projection). ` : ""}${leaderOwns.has(mv.c.e.id) ? `${lName} owns him, so this protects you rather than gains ground.` : `${lName} doesn't own him: every point he scores is a point gained on the leader.`}` });
    });
    if (!moves.length) pr.push({ tag: "Transfer", cls: "", t: "No transfer is clearly worth making this week", d: `Nobody in your squad is injured or losing minutes badly, and no replacement projects at least 5 pts more over 5 gameweeks within your £${price(bank)}m budget. Roll the transfer.`, unc: "An injury in team news before the deadline could make a transfer worthwhile." });
    starts.forEach((r) => pr.push({ tag: "Line-up", cls: "acc", unc: r.startUnc || `${esc(r.e.web_name)}'s and ${esc(r.startOver.e.web_name)}'s team news.`, t: `Start ${esc(r.e.web_name)} over ${esc(r.startOver.e.web_name)}`, d: `${esc(r.e.web_name)} projects ${r.p1.toFixed(1)} pts next gameweek against ${esc(r.startOver.e.web_name)}'s ${r.startOver.p1.toFixed(1)}${r.sc ? ` and has a ${pct(r.sc.p)} chance of scoring` : ""}${num0(r.st.total_points) ? `, after ${r.st.total_points} pts on your bench in GW${gwCur}` : ""}.` }));
    // momentum holds from the GW plan: in form with an easy fixture, so kept this week
    (plan && plan.eng ? plan.eng.adv.filter((x) => x.sec === "buy" && x.hold) : []).forEach((x) => pr.push({ tag: "Hold", cls: "warn", t: x.t, d: x.d, unc: x.unc }));
    const leftFT = ft - moves.filter((m) => !m.hit).length;
    pr.push({ tag: "Captain", cls: "acc", unc: engCap ? engCap.unc : `${esc(cap.e.web_name)}'s minutes and team news.`, t: `Captain ${esc(cap.e.web_name)} in GW${gwNext}, vice ${esc(vice.e.web_name)}`,
      d: `${esc(cap.e.web_name)} has the highest projection in your XI (${cap.p.toFixed(1)} pts${nextFx(cap.e.team) ? ", " + fxLabel(nextFx(cap.e.team).list[0]) : ""}). ${leadCap ? `${lName} captained ${esc(E[leadCap[0]]?.web_name)} last week. ` : ""}${capDiff && capDiff.e.id !== cap.e.id ? `If you want to gamble on the gap, ${esc(capDiff.e.web_name)} (${capDiff.p.toFixed(1)} pts) is a captain ${lName} doesn't own.` : leaderOwns.has(cap.e.id) ? `${lName} owns him too, so this is the safe pick: it won't lose you ground.` : `${lName} doesn't own him, so a big haul swings the gap directly.`}` });
    const hold = mine.filter((m) => m.sev >= 2 && !moved.has(m.e.id) && !hasTag(m.e.id, "hold"));
    hold.forEach((m) => pr.push({ tag: "Hold", cls: "warn", t: `Hold ${esc(m.e.web_name)} for now`,
      d: `${m.rk.map((r) => r[1]).join("; ")}. But no fit replacement within £3m of his price projects clearly more over 5 gameweeks${leaderOwns.has(m.e.id) && (own[m.e.id] || 0) >= 0.5 ? `, and ${lName} and ${Math.round((own[m.e.id] || 0) * 100)}% of the league own him, so selling would be a gamble against the field` : ""}. Keep him, but don't captain him in these fixtures.` }));
    // Suspension watch: players one booking from a ban.
    const banList = mine.filter((m) => !moved.has(m.e.id) && banRisk(m.e)?.away === 1 && m.e.status !== "s");
    if (banList.length) {
      const benchCover = (t) => picks.filter((p) => p[1] > 11 && E[p[0]].element_type === t && availability(E[p[0]]) === 1).map((p) => esc(E[p[0]].web_name));
      pr.push({ tag: "Suspension", cls: "warn", t: `${banList.map((m) => esc(m.e.web_name)).join(" and ")} ${banList.length > 1 ? "are" : "is"} one booking from a ban`,
        d: banList.map((m) => { const b = banRisk(m.e); const cover = benchCover(m.e.element_type); return `<strong>${esc(m.e.web_name)}</strong> (${POSN(m.e)}, ${b.y} yellows) is booked in ${pct(b.p)} of his games, so the chance he misses a game in the next 4 gameweeks is ${pct(b.pBan)}. ${m.slot > 11 ? "He's on your bench, so a ban costs little." : cover.length ? `Bench cover: ${cover.join(", ")}.` : `You have no fit ${POSN(m.e)} on the bench to cover him${m.e.element_type >= 3 ? ", so a ban means playing a weaker formation" : ""}.`}`; }).join(" ") + ` Don't sell for this alone: the ban is only applied after the 5th card, and FPL marks him suspended, giving you a week to react. Don't add another player on ${banList[0] ? banRisk(banList[0].e).n - 1 : 4} yellows, and avoid captaining a player one card from a ban in a feisty fixture.` });
    }
    // Your notes: the human touch in this plan
    { const act = Object.keys(NOTES).map(Number).filter((id) => E[id] && noteOf(id)); if (act.length) pr.push({ tag: "Your notes", cls: "warn", t: `${act.length} of your notes shape this plan`, d: act.map((id) => { const im = noteImpact(E[id]); return `<strong>${esc(E[id].web_name)}</strong>: ${noteLabel(noteOf(id))}${noteOf(id).text ? ` ("${esc(noteOf(id).text.slice(0, 100))}")` : ""}${im ? `, xP ${im.wo.toFixed(1)} → ${im.w.toFixed(1)}` : ""}`; }).join("; ") + ".", unc: "Your judgement: update or remove a note in the Current gameweek tab if things change." }); }
    if (chipTxt) pr.push({ tag: "Chip", cls: "", t: "Free Hit timing", d: chipTxt + (leadChips.length ? ` ${lName} still has: ${leadChips.join(", ")}.` : "") });
    if (leftFT > 0) pr.push({ tag: "Transfers", cls: "", t: `Bank ${leftFT} free transfer${leftFT > 1 ? "s" : ""}`, d: `You'll have ${Math.min(5, leftFT + 1)} next week (5 is the cap). Use them for injuries or a double gameweek rather than sideways moves.` });
    const cover = missing.filter((x) => ["Cover him", "Double up"].includes(verdict(x)[1])).slice(0, 2);
    if (cover.length) pr.push({ tag: "Top 6", cls: "warn", t: `Plan to cover ${cover.map((x) => esc(x.e.web_name)).join(" and ")}`, d: cover.map((x) => { const v = verdict(x); return `${esc(x.e.web_name)} is in ${x.n} of the other top-6 squads${x.lead ? `, including ${lName}'s` : ""}, projecting ${x.p5.toFixed(1)} pts over 5 gameweeks.${v[2] ? " " + v[2] : ""}`; }).join(" ") + ` ${cover.length > 1 ? "If they haul" : "If he hauls"} without you, you fall further behind. Use next week's transfer on ${cover.length > 1 ? "one of them" : "him"} once the moves above are done.` });
    // Watch list, minus yellow-card risks (those have their own Suspension item).
    const watch = mine.filter((m) => m.sev === 1 && !moved.has(m.e.id)).map((m) => ({ m, rs: m.rk.filter((r) => !/yellow cards/.test(r[1])) })).filter((x) => x.rs.length).slice(0, 5);
    if (watch.length) pr.push({ tag: "Watch", cls: "", t: "Keep, but check team news before the deadline", d: watch.map(({ m, rs }) => `<strong>${esc(m.e.web_name)}</strong>: ${rs.map((r) => r[1]).join("; ")}`).join(". ") });

    // Targets by position.
    const targets = [1, 2, 3, 4].map((t) => {
      const maxBudget = bank + Math.max(...picks.filter((p) => E[p[0]].element_type === t).map((p) => sellPrice(p[0])));
      return { t, list: candidates(t, maxBudget, new Set(picks.map((p) => p[0])), {}, null, TO, leaderOwns).slice(0, 3), maxBudget };
    });
    const mvOf = (id) => moves.find((mv) => mv.m.e.id === id);
    const sevPill = (m) => moved.has(m.e.id) ? (m.sev >= 2 ? `<span class="pill sev3">Sell now</span>` : `<span class="pill acc">Upgrade</span>`) : m.sev >= 3 ? `<span class="pill sev3">Sell now</span>` : m.sev === 2 ? `<span class="pill sev2">Review</span>` : m.sev === 1 ? `<span class="pill sev1">Watch</span>` : `<span class="pill ok">Keep</span>`;
    const minsTxt = (mi) => `${Math.round(mi.avg)}${mi.src === "recent" ? "" : "*"}`;
    const oddsCell = (e) => { const o = TO[e.team]; if (!o) return "–"; return e.element_type <= 2 ? `CS ${pct(o.cs)}` : `Score ${pct(o.score)}`; };

    box.innerHTML = `
      <div class="panel-head"><h2>Future analysis</h2><span class="note">Rebuilt on every reload from live FPL data, FPL's official injury news, recent minutes and bookmaker odds</span></div>
      <div class="kpis">
        <div class="kpi"><span class="k">Gap to ${esc(lName)}</span><span class="v">${gap > 0 ? gap : "Leading"}</span><span class="s">${esc(leader.entry_name)}, ${ordinal(leader.rank)}</span></div>
        <div class="kpi"><span class="k">Your XI, next 3 GWs</span><span class="v">${pNow.toFixed(0)}${moves.length ? ` → ${pAfter.toFixed(0)}` : ""}</span><span class="s">Projected, now${moves.length ? " → after the plan" : ""}</span></div>
        <div class="kpi"><span class="k">${esc(lName)}'s XI, next 3 GWs</span><span class="v">${pLead.toFixed(0)}</span><span class="s">Projected on his current squad</span></div>
        <div class="kpi"><span class="k">Free transfers</span><span class="v">${ft}</span><span class="s">£${price(bank)}m in the bank${plan && plan.eng ? " (FPL)" : ""}</span></div>
      </div>
      <p class="lede">${verdictTxt}</p>
      ${(() => { const near = mine.map((m) => ({ m, b: banRisk(m.e) })).filter((x) => x.b && x.b.away <= 2 && x.m.e.status !== "s").sort((a, b) => a.b.away - b.b.away || b.b.p - a.b.p);
        const banned = mine.filter((m) => m.e.status === "s");
        if (!near.length && !banned.length) return `<div class="ban-strip ok"><span class="k">Suspension watch</span> None of your players is close to a yellow-card ban.</div>`;
        return `<div class="ban-strip"><span class="k">Suspension watch</span>${banned.map((m) => `<span class="ban-item"><span class="yc hot">!</span><strong>${esc(m.e.web_name)}</strong> suspended now</span>`).join("")}${near.map(({ m, b }) => `<span class="ban-item"><span class="yc ${b.away === 1 ? "hot" : ""}">${b.y}</span><strong>${esc(m.e.web_name)}</strong> ${b.away === 1 ? `1 card from a ${b.games}-match ban (${pct(b.pBan)} risk, next 4 GWs)` : `2 cards from a ban`}, deadline GW${b.until}</span>`).join("")}</div>`; })()}

      ${(() => { const hit = mine.filter((m) => FA.comp && FA.comp[m.e.id]);
        if (!hit.length) return `<div class="ban-strip ok"><span class="k">Returning players</span> No injured teammates are coming back to compete with your players.</div>`;
        return `<div class="ban-strip ret"><span class="k">Returning players</span>${hit.map((m) => `<span class="ban-item"><strong>${esc(m.e.web_name)}</strong> <span class="note">(${tShort(m.e.team)})</span> could lose minutes to <span>${FA.comp[m.e.id].map(({ r, kind }) => `${esc(r.web_name)} <span class="note">${returnFrom(r) === 0 ? "back now" : "due " + new Date(expectedBack(r)).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}${kind === "adjacent" ? ", possible" : ""}</span>`).join(", ")}</span></span>`).join("")}</div>`; })()}

      ${(() => {
        const watch = [...new Set([...picks.map((p) => p[0]), ...moves.map((mv) => mv.c.e.id), ...squadOf(leader.m).map((p) => p[0])])];
        const seen = new Set(); const rows = [];
        watch.forEach((id) => newsFor(E[id]).forEach((x) => { const k = x.it.link + id; if (seen.has(k)) return; seen.add(k); rows.push({ e: E[id], x, mine: picks.some((p) => p[0] === id) }); }));
        const teams = [...new Set(picks.map((p) => E[p[0]].team))].flatMap((t) => teamNews(t).map((it) => ({ t, it })));
        rows.sort((a, b) => (b.x.tone === "neg") - (a.x.tone === "neg") || b.mine - a.mine || (b.x.it.date || 0) - (a.x.it.date || 0));
        if (!FA.news) return `<div class="ban-strip ok"><span class="k">In the news</span> Football news loads on the live site.</div>`;
        if (!rows.length && !teams.length) return `<div class="ban-strip ok"><span class="k">In the news</span> No recent BBC Sport or Guardian stories mention your players, your targets or ${esc(lName)}'s players.</div>`;
        return `<div class="news-box"><div class="panel-head"><span class="k">In the news</span><span class="note">Latest BBC Sport and Guardian Premier League stories mentioning your players, the suggested signings and ${esc(lName)}'s squad</span></div><ul class="news">${teams.map(({ t, it }) => `<li class="neg"><span class="pill sev2">${esc(T[t].short)} manager</span> <a href="${esc(it.link)}" target="_blank" rel="noopener">${esc(it.title)}</a> <small class="note">${esc(it.source)} · ${ago(it.date)}</small></li>`).join("")}${rows.slice(0, 10).map(({ e, x, mine: m }) => `<li class="${x.tone}"><span class="pill ${x.tone === "neg" ? "sev3" : x.tone === "pos" ? "ok" : ""}">${esc(e.web_name)}${m ? " (yours)" : ""}</span> <a href="${esc(x.it.link)}" target="_blank" rel="noopener">${esc(x.it.title)}</a> <small class="note">${esc(x.it.source)} · ${ago(x.it.date)}</small></li>`).join("")}</ul></div>`;
      })()}

      <h3>Your priorities, in order</h3>
      <p class="note">${plan && plan.eng ? `Transfers, line-up and captain come from the <a href="#gw">Current gameweek (GW${gwNext})</a> analysis of your GW${gwNext} team on FPL${plan.eng.base.pairs.length ? ` (after ${plan.eng.base.pairs.map(([o, i]) => `${o ? esc(o.web_name) : "?"} → ${i ? esc(i.web_name) : "?"}`).join(", ")})` : ""}, so every tab gives the same decision. ` : ""}${(() => { const L = leagueCtx(); return L.text ? L.text + " " : ""; })()}Each item gives the decision, the evidence and the main uncertainty.</p>
      <ol class="prio">${pr.map((p) => { const lab = ({ Suspension: "Fact", Watch: "Fact", Chip: "Assumption", Transfers: "Assumption", "Your notes": "Assumption", Hold: "Assumption" })[p.tag] || "Projection"; return `<li><span class="pill ${p.cls === "acc" ? "acc" : p.cls === "bad" ? "sev3" : p.cls === "warn" ? "sev2" : ""}">${p.tag}</span><div><div class="t">${p.t} <span class="lab lab-${lab === "Fact" ? "fact" : lab === "Assumption" ? "asm" : "proj"}">${lab}</span></div><div class="d">${p.d}</div>${p.unc ? `<div class="unc"><b>Main uncertainty:</b> ${p.unc}</div>` : ""}</div></li>`; }).join("")}</ol>

      <div class="stack">
        <div class="panel">
          <div class="panel-head"><h3>Your squad risk check</h3><span class="note">Next 5 gameweeks</span></div>
          <div class="tbl-wrap"><table class="fx-tbl cards-sm">
            <thead><tr><th>Player</th><th>Verdict</th><th class="n">Mins</th><th class="n">Proj 5</th><th>Next 5</th><th>Why</th></tr></thead>
            <tbody>${[...mine].sort((a, b) => (moved.has(b.e.id) ? 4 : b.sev) - (moved.has(a.e.id) ? 4 : a.sev) || a.e.element_type - b.e.element_type).map((m) => `<tr><td><span class="mgr"><span>${esc(m.e.web_name)}${ycBadge(m.e)}</span><small>${POSN(m.e)} · ${tShort(m.e.team)}${m.slot > 11 ? " · bench" : ""}</small></span></td><td>${sevPill(m)}</td><td class="n">${minsTxt(m.mins)}</td><td class="n">${m.p5.toFixed(1)}</td><td>${fxStrip(m.e.team, gwNext, 5)}</td><td class="why">${[...(mvOf(m.e.id) ? [`Upgrade to ${esc(mvOf(m.e.id).c.e.web_name)}: ${sign1(mvOf(m.e.id).gain)} pts over 5 gameweeks`] : []), ...m.rk.map((r) => r[1])].join("; ") || "No concerns"}</td></tr>`).join("")}</tbody>
          </table></div>
        </div>
        <div class="panel">
          <div class="panel-head"><h3>Best targets by position</h3><span class="note">Fit, playing 60+ mins, within your budget</span></div>
          <div class="tbl-wrap"><table class="fx-tbl cards-sm">
            <thead><tr><th>Player</th><th class="n">£</th><th class="n">Score (5 GW)</th><th>Next 5</th><th>Why (Insights data)</th></tr></thead>
            <tbody>${targets.map(({ t, list, maxBudget }) => `<tr class="half"><td colspan="5">${D.positions[t]} · up to £${price(maxBudget)}m</td></tr>` + (list.map((c) => `<tr><td><span class="mgr"><span>${esc(c.e.web_name)}${ycBadge(c.e)}</span><small>${tShort(c.e.team)} · ${Math.round(c.mins.avg)} mins</small></span></td><td class="n">${price(c.e.now_cost)}</td><td class="n"><strong>${c.p5.toFixed(1)}</strong></td><td>${fxStrip(c.e.team, gwNext, 5)}</td><td class="why">${evidence(c.e, TO, leaderOwns, lgOwnAll).join(" · ")}${newsFor(c.e).filter((x) => x.tone === "pos" && x.it.title.toLowerCase().includes(c.e.web_name.toLowerCase())).slice(0, 1).map((x) => ` · <a href="${esc(x.it.link)}" target="_blank" rel="noopener">in the news: ${esc(x.it.title)}</a>`).join("")}</td></tr>`).join("") || `<tr><td colspan="5" class="empty">No one fits</td></tr>`)).join("")}</tbody>
          </table></div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><h3>What the top 6 have that you don't</h3><span class="note">Players in at least 2 of the other top-6 squads (${top.map((x) => esc(firstName(x))).join(", ")})</span></div>
        <div class="tbl-wrap"><table class="fx-tbl cards-sm">
          <thead><tr><th>Player</th><th class="n">Owned by</th><th>${esc(lName)}</th><th>Verdict</th><th class="n">Proj 5</th><th class="n">Mins</th><th>Next 5</th><th>Notes</th></tr></thead>
          <tbody>${missing.map((x) => { const [c, v, note] = verdict(x); return `<tr><td><span class="mgr"><span>${esc(x.e.web_name)}${ycBadge(x.e)}</span><small>${POSN(x.e)} · ${tShort(x.e.team)} · £${price(x.e.now_cost)}m</small></span></td><td class="n">${x.n} of ${top.length}</td><td>${x.lead ? "Owns" : "–"}</td><td><span class="pill ${c === "acc" ? "acc" : c === "bad" ? "sev3" : c === "warn" ? "sev2" : ""}">${v}</span></td><td class="n">${x.p5.toFixed(1)}</td><td class="n">${minsTxt(x.mins)}</td><td>${fxStrip(x.e.team, gwNext, 5)}</td><td class="why">${[note, ...x.rk.map((r) => r[1])].filter(Boolean).join(" ") || "No concerns"}</td></tr>`; }).join("") || `<tr><td colspan="8" class="empty">You already own everything the top 6 share.</td></tr>`}</tbody>
        </table></div>
      </div>
      <p class="note">How this works: projections blend each player's form and points per game, then adjust per fixture (bookmaker clean sheet and scoring odds for GW${gwNext}, FPL difficulty after that), for injury news and expected return dates, and for minutes played over the last 3 gameweeks${Object.keys(FA.summ).length ? "" : " (* season average: recent minutes load on the live site)"}. Every pick and captain choice uses one expert score: a points model from xG and xA per 90, clean sheet chance from xGA, defensive contributions, saves and bonus rate, blended with form, then adjusted for players scoring above or below their xG, BPS per 90, price trend and the latest BBC Sport and Guardian news. Injured, suspended, doubtful or rotation-risk players are never recommended. ${FA.odds ? "" : "Bookmaker odds weren't available, so fixture difficulty is used throughout. "}Projections are estimates; check team news before the deadline.</p>`;
  }
  const POSN = (e) => D.positions[String(e.element_type)];
  // Overall rank change between the latest gameweek and the one before it.
  // "up" (green) if overall rank improved since the previous gameweek, "down" (red) if it got worse.
  function rankDir(m) {
    const h = m.history; if (h.length < 2) return "";
    const now = h[h.length - 1][6], prev = h[h.length - 2][6];
    return !now || !prev || now === prev ? "" : now < prev ? "up" : "down";
  }
  function rankMove(m) {
    const h = m.history; if (h.length < 2) return "";
    const [gw, , , , , , now] = h[h.length - 1], prev = h[h.length - 2][6];
    if (!now || !prev) return "";
    const d = prev - now;
    if (d === 0) return `<span class="s">No change since GW${gw - 1}</span>`;
    return `<span class="s ${d > 0 ? "up" : "down"}" title="GW${gw - 1}: ${fmt(prev)}"><strong>${d > 0 ? "▲" : "▼"} ${fmt(Math.abs(d))}</strong> ${d > 0 ? "gained" : "lost"} since GW${gw - 1} (was ${fmt(prev)})</span>`;
  }
  function ordinal(n) { const s = ["th", "st", "nd", "rd"], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }

