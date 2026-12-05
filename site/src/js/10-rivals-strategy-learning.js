  // ---------- League → Rivals: chances of winning, who can make big moves, players your rivals rely on ----------
  const firstN = (x) => esc(String(x.player_name || "").split(" ")[0]);
  const LAB_C = { Fact: "lab-fact", Projection: "lab-proj", Assumption: "lab-asm", Estimate: "lab-asm" };
  const insLi = (k, t, lab, d, unc) => `<li class="${k}"><div><div class="t">${t} <span class="lab ${LAB_C[lab]}">${lab}</span></div><div class="d">${d}</div>${unc ? `<div class="unc"><b>Main uncertainty:</b> ${unc}</div>` : ""}</div></li>`;
  const ftOf = (x) => (x.entry === me && OFF && OFF.ft != null ? OFF.ft : freeTransfers(x.m, x.m.st || 1));
  // First-half chips still to play, worth points in the simulation (an Assumption: BB 7, TC 5, FH 5, WC 4).
  const CHIP_PTS = { bboost: 7, "3xc": 5, freehit: 5, wildcard: 4 };
  function renderRivalPlan() {
    const box = $("#rivalPlan"); if (!box) return;
    const F = store.get("rpF", "near"), sorted = [...members].sort((a, b) => a.rank - b.rank), i = sorted.findIndex((x) => x.entry === me), meR = sorted[i];
    const list = F === "all" ? sorted : F === "top" ? sorted.slice(0, 10) : sorted.filter((x, k) => k === 0 || Math.abs(k - i) <= 3);
    const row = (x) => { const lh = lastHist(x.m); return { x, ft: ftOf(x), bank: x.m.picks?.bank ?? lh[8], value: lh[7], hits: seasonSum(x.m, 4), cl: chipsLeft(x.m) }; };
    const R = list.map(row), all = sorted.map(row), meD = all.find((r) => r.x.entry === me);
    const ftBox = (n) => `<span class="rp-ft ${n >= 3 ? "hi" : ""}" title="${n} free transfer${n === 1 ? "" : "s"}">${[1, 2, 3, 4, 5].map((k) => `<i class="${k <= n ? "on" : ""}"></i>`).join("")}</span> <b>${n}</b>`;
    const chipH = (r) => r.cl.map((c) => `<span class="chip ${c.used ? "used" : ""}" title="${c.used ? "Used" : "Still to play"}">${CHIP_LABEL[c.name] || c.name}</span>`).join("");
    const watch = (r) => { if (r.x.entry === me) return ""; const w = []; if (r.ft >= 3) w.push(`${r.ft} free moves`); if (r.bank >= 50) w.push(`£${price(r.bank)}m to spend`);
      r.cl.filter((c) => !c.used && (c.name === "bboost" || c.name === "wildcard")).forEach((c) => w.push(c.name === "bboost" ? "Bench Boost" : "Wildcard")); return w.slice(0, 2).join(" · "); };
    const near = all.filter((r) => r.x.entry !== me && Math.abs(r.x.total - meR.total) <= 40);
    const movers = near.filter((r) => r.ft >= 3).sort((a, b) => b.ft - a.ft || a.x.rank - b.x.rank);
    const half = D.chips_def.find(([, s0, e0]) => gwNext >= s0 && gwNext <= e0), halfEnd = half ? half[2] : 38;
    const top6 = all.slice(0, 6).filter((r) => r.x.entry !== me), has = (k) => top6.filter((r) => r.cl.some((c) => c.name === k && !c.used)).map((r) => firstN(r.x));
    const myLeft = meD.cl.filter((c) => !c.used).map((c) => CHIP_LABEL[c.name]);
    const cash = near.filter((r) => r.bank >= 50).sort((a, b) => b.bank - a.bank)[0];
    const ins = [];
    if (movers.length) ins.push(insLi("warn", `Watch ${movers.slice(0, 3).map((r) => firstN(r.x)).join(", ")}: ${movers[0].ft} free transfers${movers.length > 1 ? " each" : ""}`, "Estimate",
      `${movers.slice(0, 3).map((r) => `${firstN(r.x)} (${ordinal(r.x.rank)}, ${sign(r.x.total - meR.total)})`).join(", ")} can reshape their team for GW${gwNext} without a hit; you have ${meD.ft}. Expect them to bring in this week's most-bought players: see "Players your rivals rely on" below for who to cover.`,
      `FPL hides transfers made for GW${gwNext} until the deadline, so some may already be used.`));
    ins.push(insLi("info", `Chips the top 6 still hold before GW${halfEnd}`, "Fact",
      `Bench Boost: ${has("bboost").join(", ") || "none"}. Triple Captain: ${has("3xc").join(", ") || "none"}. Free Hit: ${has("freehit").join(", ") || "none"}. Wildcard: ${has("wildcard").join(", ") || "none"}. You have ${myLeft.length ? myLeft.join(", ") : "none"} left${myLeft.length ? `, and ${myLeft.length > 1 ? "they expire" : "it expires"} after GW${halfEnd}` : ""}.`,
      myLeft.length ? `whether a blank or double gameweek falls before GW${halfEnd}; if none does, play each in the week it gains most (the Gameweek tab's chip advice compares the weeks).` : ""));
    if (cash) ins.push(insLi("info", `${firstN(cash.x)} has £${price(cash.bank)}m in the bank`, "Fact",
      `Enough for a premium upgrade in one move. Team values near you run from £${price(Math.min(...near.map((r) => r.value)))}m to £${price(Math.max(...near.map((r) => r.value)))}m; yours is £${price(meD.value)}m with £${price(meD.bank)}m in the bank.`, "bank and value are as of the last gameweek; overnight price changes move them a little."));
    box.innerHTML = `<div class="panel-head"><h2>Who can make big moves</h2><div class="seg" role="group" aria-label="Show">${[["near", "Near you"], ["top", "Top 10"], ["all", `All ${sorted.length}`]].map(([v, l]) => `<button data-rpf="${v}" aria-pressed="${F === v}">${l}</button>`).join("")}</div></div>
      <p class="note">Free transfers for GW${gwNext}, money, hits and the chips each manager still holds before GW${halfEnd}</p>
      <ul class="insights rp-ins">${ins.join("")}</ul>
      <div class="tbl-wrap rp-tbl"><table class="cards-sm"><thead><tr><th class="n">#</th><th>Manager</th><th class="n">Total</th><th>Free transfers</th><th class="n">Bank</th><th class="n">Value</th><th class="n">Hits</th><th>Chips left</th><th>Watch</th></tr></thead>
      <tbody>${R.map((r) => `<tr class="${r.x.entry === me ? "me" : ""}"><td class="n">${r.x.rank}</td><td><span class="mgr">${esc(r.x.player_name)}${r.x.entry === me ? " (you)" : ""}<small>${esc(r.x.entry_name)}</small></span></td>
        <td class="n"><strong>${fmt(r.x.total)}</strong><small class="note" style="display:block">${r.x.entry === me ? "–" : sign(r.x.total - meR.total)}</small></td><td class="nw">${ftBox(r.ft)}${r.x.entry === me && OFF ? ' <span class="lab lab-fact">Live</span>' : ""}</td>
        <td class="n">£${price(r.bank)}m</td><td class="n">£${price(r.value)}m</td><td class="n ${r.hits ? "down" : ""}">${r.hits ? "−" + r.hits : "0"}</td><td><span class="chips">${chipH(r)}</span></td><td class="rp-w">${watch(r) || '<span class="note">–</span>'}</td></tr>`).join("")}</tbody></table></div>
      <div class="rp-rows">${R.map((r) => `<div class="crow ${r.x.entry === me ? "mine" : ""}"><span class="crow-a"><b>${r.x.rank}. ${esc(r.x.player_name)}${r.x.entry === me ? " (you)" : ""}</b><small>${ftBox(r.ft)} free · £${price(r.bank)}m · <span class="chips">${chipH(r)}</span></small></span><span class="crow-v"><b>${fmt(r.x.total)}</b><small>${r.x.entry === me ? "you" : sign(r.x.total - meR.total) + " vs you"}</small></span></div>`).join("")}</div>
      <p class="note">Rivals' free transfers are an Estimate from their public history (FPL hides moves for the next deadline until it passes); yours is live from your FPL login. Chips: WC wildcard, FH free hit, BB bench boost, TC triple captain.</p>`;
    box.querySelectorAll("[data-rpf]").forEach((b) => b.addEventListener("click", () => { store.set("rpF", b.dataset.rpf); renderRivalPlan(); }));
  }
  // Season simulation. Each manager's points a gameweek: the next 5 from his squad's projected best XI (relative to the
  // league), then his season average pulled halfway to the league's; plus first-half chips still to play. The weekly
  // spread is measured from the league's own history.
  // The season model (each manager's mean and spread) is built once per league state and reused: titleSim draws the
  // full table, simMe (13-model-plus) only your finish, for judging a move by your chance of winning or a paid place.
  const SIMB = {};
  function simBase(chase) {
    const key = gwCur + ":" + (chase ? 1 : 0) + ":" + members.map((x) => x.total).join(",");
    if (SIMB[key]) return SIMB[key];
    const ms = [...members].sort((a, b) => a.rank - b.rank), left = 38 - gwCur;
    const nGw = (x) => Math.max(1, gwCur - (x.m.st || 1) + 1);
    const avgOf = (x) => x.total / nGw(x), lgAvg = ms.reduce((a, x) => a + avgOf(x), 0) / ms.length;
    const proj = ms.map((x) => { try { const ids = squadOf(x.m).map((p) => p[0]).filter((id) => E[id]); if (ids.length < 15) return null; const b = bestXI(ids, gp5); return (b.sum + Math.max(...b.ids.map((id) => gp5(E[id])))) / 5; } catch (e) { return null; } });
    const ok = proj.filter((v) => v != null), pMean = ok.length ? ok.reduce((a, v) => a + v, 0) / ok.length : 0;
    // Weekly spread: each manager's points around the league's average, measured over 4-week blocks so runs of good
    // or bad weeks (the same squad carries over) count, then given per week.
    const done = []; for (let g = 1; g <= gwCur; g++) if (D.events.find((e) => e.id === g)?.finished) done.push(g);
    const resid = {}; done.forEach((g) => { const v = ms.map((x) => [x.entry, x.m.history.find((h) => h[0] === g)]).filter(([, h]) => h).map(([e, h]) => [e, h[1] - h[4]]); if (v.length < 5) return;
      const mu = v.reduce((a, [, y]) => a + y, 0) / v.length; v.forEach(([e, y]) => ((resid[e] ||= {})[g] = y - mu)); });
    let ss = 0, n = 0;
    for (let k = 0; k + 4 <= done.length; k += 4) ms.forEach((x) => { const r = resid[x.entry]; if (!r) return; const blk = done.slice(k, k + 4); if (blk.some((g) => r[g] == null)) return; ss += blk.reduce((a, g) => a + r[g], 0) ** 2; n++; });
    const sd = n > 15 ? Math.max(10, Math.sqrt(ss / n / 4)) : 16;
    const skill = 2.5; // uncertainty in each manager's true level, points a week
    const first = gwNext <= 19;
    const mu = ms.map((x, i) => {
      const form = lgAvg + 0.5 * (avgOf(x) - lgAvg), near = proj[i] != null ? lgAvg + 0.35 * (avgOf(x) - lgAvg) + 0.65 * (proj[i] - pMean) : form;
      const k = Math.min(5, left), chips = first ? chipsLeft(x.m).filter((c) => !c.used).reduce((a, c) => a + (CHIP_PTS[c.name] || 0), 0) : 0;
      return near * k + form * (left - k) + chips - (chase && x.entry === me ? 0.4 * left : 0);
    });
    const sg = ms.map((x) => sd * Math.sqrt(left) * (chase && x.entry === me ? 1.35 : 1));
    return (SIMB[key] = { ms, mu, sg, sd, left, skill, hasProj: ok.length > ms.length / 2 });
  }
  function titleSim(chase, N = 8000) {
    if (OVX()) { if (OVP) { const r = titleSimOv(chase, N); if (r) return r; } else ovEnsure(); } // experimental only (12b-league-ov.js)
    const { ms, mu, sg, sd, left, skill, hasProj } = simBase(chase);
    let seed = 20260; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const gauss = () => { let u = 0; while (!u) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd()); };
    const win = ms.map(() => 0), top3 = ms.map(() => 0), top6 = ms.map(() => 0), pos = ms.map(() => 0), myPos = new Array(ms.length + 1).fill(0), fin = ms.map(() => 0), idx = ms.map((_, i) => i);
    for (let s = 0; s < N; s++) {
      for (let i = 0; i < ms.length; i++) fin[i] = ms[i].total + mu[i] + sg[i] * gauss() + skill * left * gauss();
      idx.sort((a, b) => fin[b] - fin[a]);
      idx.forEach((i, k) => { if (!k) win[i]++; if (k < 3) top3[i]++; if (k < PAID) top6[i]++; pos[i] += k + 1; if (ms[i].entry === me) myPos[k + 1]++; });
    }
    return { ms, win: win.map((v) => v / N), top3: top3.map((v) => v / N), top6: top6.map((v) => v / N), pos: pos.map((v) => v / N), myPos: myPos.map((v) => v / N), sd, left, hasProj };
  }
  let TSIM = null;
  function renderTitleOdds() {
    const box = $("#titleOdds"); if (!box) return;
    const key = gwCur + ":" + members.map((x) => x.total).join(",");
    if (!TSIM || TSIM.key !== key) TSIM = { key, steady: titleSim(false), chase: titleSim(true) };
    const RK = store.get("toRK", "steady"), r = TSIM[RK], o = TSIM[RK === "steady" ? "chase" : "steady"], ms = r.ms, mi = ms.findIndex((x) => x.entry === me);
    if (mi < 0) { box.innerHTML = ""; return; }
    const pc = (v) => (v >= 0.995 ? ">99%" : v > 0 && v < 0.005 ? "<1%" : Math.round(v * 100) + "%");
    const order = ms.map((_, i) => i).sort((a, b) => r.win[b] - r.win[a] || r.top6[b] - r.top6[a]).slice(0, 8); if (!order.includes(mi)) order.push(mi);
    const lead = ms[0], alt = RK === "steady" ? "Chasing" : "Steady";
    const P = r.myPos.slice(1, 13), mx = Math.max(...P, 0.001);
    const sW = TSIM.steady.win[mi], cW = TSIM.chase.win[mi], st = leagueCtx();
    const gap = lead.total - ms[mi].total, need = r.left ? gap / r.left : 0;
    const ins = [];
    if (ms[mi].rank === 1) ins.push(insLi("good", `Protect the lead: ${pc(TSIM.steady.win[mi])} to win playing it steady`, "Projection", `Chasing would change your title chance to ${pc(cW)}. When two picks are within about 0.5 xP, take the one more of the league owns.`, "a rival's chip in a double gameweek can close 10–20 points in one week."));
    else ins.push(insLi("good", cW > sW + 0.01 ? "Chase: take calculated risks on captaincy and one differential" : "Play it steady", "Projection",
      `You're ${gap} behind ${firstN(lead)} with ${r.left} gameweeks left: ${need.toFixed(1)} points a week more than him. Chasing moves your title chance from ${pc(sW)} to ${pc(cW)} at a cost of about ${Math.round(0.4 * r.left)} expected points, your average finish from ${TSIM.steady.pos[mi].toFixed(1)} to ${TSIM.chase.pos[mi].toFixed(1)}, and your chance of a paid top-${PAID} place from ${pc(TSIM.steady.top6[mi])} to ${pc(TSIM.chase.top6[mi])}. The site's current stance is "${st.stance}".`,
      "how many points chasing really costs. A differential within about 0.5 xP of the template pick is worth it; one that costs more isn't."));
    const rivals3 = ms.map((x, i) => ({ x, i })).filter(({ x }) => x.entry !== me).sort((a, b) => r.top3[b.i] - r.top3[a.i]).slice(0, 3);
    ins.push(insLi("info", `${firstN(lead)} wins ${pc(r.win[0])} of simulated seasons`, "Projection",
      `${ms.slice(1, 4).filter((x) => x.entry !== me).map((x) => `${firstN(x)} ${pc(r.win[ms.indexOf(x)])}`).join(", ")}${ms[mi].rank > 1 ? `, you ${pc(r.win[mi])}` : ""}. For the top 3 your closest rivals are ${rivals3.map(({ x }) => firstN(x)).join(", ")}.`,
      `chips: each first-half chip still to play adds an assumed 4–7 points, and a double gameweek can make one worth far more.`));
    // The paid places (top 6): your chance, and who you're most likely competing with for them.
    const p6 = r.top6[mi], bub = ms.map((x, i) => ({ x, i })).filter(({ x, i }) => x.entry !== me && r.top6[i] > 0.1 && r.top6[i] < 0.9).sort((a, b) => Math.abs(r.top6[a.i] - 0.5) - Math.abs(r.top6[b.i] - 0.5)).slice(0, 3);
    ins.splice(1, 0, insLi(p6 >= 0.8 ? "good" : p6 >= 0.5 ? "warn" : "bad", `${pc(p6)} to finish in the top ${PAID} (the paid places)`, "Projection",
      `${ms[mi].rank <= PAID ? `You're ${ordinal(ms[mi].rank)} now, ${ms[mi].total - (ms[PAID] ? ms[PAID].total : 0)} points clear of ${ms[PAID] ? `${firstN(ms[PAID])} in ${ordinal(PAID + 1)}` : "the rest"}.` : `You're ${ordinal(ms[mi].rank)}, ${ms[PAID - 1].total - ms[mi].total} points behind ${firstN(ms[PAID - 1])} in ${ordinal(PAID)}.`} ${alt === "Chasing" ? "Chasing" : "Playing it steady"} gives ${pc(o.top6[mi])}.${bub.length ? ` On the edge of the money: ${bub.map(({ x, i }) => `${firstN(x)} ${pc(r.top6[i])}`).join(", ")}.` : ""}${p6 >= 0.8 && cW > sW + 0.01 ? " A safe top-6 place lets you take more risk for the title." : ""}`,
      "a rival in the chasing pack playing a chip in a double gameweek."));
    box.innerHTML = `<div class="panel-head"><h2>${ms[mi].rank === 1 ? `You're ${pc(r.win[mi])} to win the league` : `You're ${pc(r.win[mi])} to win the league, ${firstN(lead)} is ${pc(r.win[0])}`}</h2>
      <div class="seg" role="group" aria-label="Your approach"><button data-rk="steady" aria-pressed="${RK === "steady"}">Play it steady</button><button data-rk="chase" aria-pressed="${RK === "chase"}">Chase the lead</button></div></div>
      <p class="note">8,000 simulated finishes to the season, GW${gwCur + 1}–38, from current totals <span class="lab lab-proj">Projection</span></p>
      <div class="to-grid"><div><h3>Who wins, top 3 and top 6 (paid)</h3><div class="to-bars">${order.map((i) => `<div class="to-bar ${ms[i].entry === me ? "me" : ""}"><span class="nm">${ms[i].entry === me ? "You" : esc(ms[i].player_name)}</span><div class="to-tr"><i class="t6" style="width:${(r.top6[i] * 100).toFixed(1)}%"></i><i class="t3" style="width:${(r.top3[i] * 100).toFixed(1)}%"></i><i class="w" style="width:${(r.win[i] * 100).toFixed(1)}%"></i></div><span class="vv"><b>${pc(r.win[i])}</b><small class="note">top 3 ${pc(r.top3[i])} · top 6 ${pc(r.top6[i])}</small></span></div>`).join("")}</div>
        <div class="legend"><span><i style="background:var(--rival)"></i>Win the league</span><span><i style="background:color-mix(in srgb, var(--accent) 25%, var(--surface))"></i>Finish top 3</span><span><i style="background:color-mix(in srgb, var(--accent) 10%, var(--surface))"></i>Finish top 6 (paid)</span><span><i style="background:var(--accent)"></i>You</span></div></div>
        <div><h3>Where you finish</h3><div class="to-kpis"><div><span class="k">Win the league</span><b>${pc(r.win[mi])}</b><small class="note">${alt}: ${pc(o.win[mi])}</small></div><div><span class="k">Finish top 3</span><b>${pc(r.top3[mi])}</b><small class="note">${alt}: ${pc(o.top3[mi])}</small></div><div><span class="k">Finish top 6 (paid)</span><b>${pc(r.top6[mi])}</b><small class="note">${alt}: ${pc(o.top6[mi])}</small></div><div><span class="k">Average finish</span><b>${r.pos[mi].toFixed(1)}</b><small class="note">${alt}: ${o.pos[mi].toFixed(1)}</small></div></div>
        <div class="to-hist">${P.map((p, k) => `<i class="${k < 3 ? "top" : k < PAID ? "paid" : ""}" style="height:${(p / mx * 100).toFixed(1)}%" title="${ordinal(k + 1)}: ${pc(p)}${k < PAID ? " (paid)" : ""}"></i>`).join("")}</div><div class="to-hx">${P.map((_, k) => `<span>${k + 1}${k === 11 ? "+" : ""}</span>`).join("")}</div></div></div>
      <ul class="insights to-ins">${ins.join("")}</ul>
      <p class="note">How it works: the next 5 gameweeks come from each squad's projected best XI (captain doubled, measured against the league's average squad), later weeks from each manager's season average pulled halfway to the league's. First-half chips still to play add an assumed 4–7 points each <span class="lab lab-asm">Assumption</span>. Each week varies by about ${r.sd.toFixed(0)} points either way, as this league has this season (measured over 4-week runs), and each manager's true level is uncertain by about 2.5 points a week. "Chase the lead" widens your spread by 35% at a cost of 0.4 expected points a week. Rivals' transfers for GW${gwNext} aren't known until the deadline.</p>`;
    box.querySelectorAll("[data-rk]").forEach((b) => b.addEventListener("click", () => { store.set("toRK", b.dataset.rk); renderTitleOdds(); }));
  }
  // The players the managers around you start and you don't: what each could swing in GW{next}.
  function renderRivalRely() {
    const box = $("#rivalRely"); if (!box) return;
    const sorted = [...members].sort((a, b) => a.rank - b.rank), i = sorted.findIndex((x) => x.entry === me);
    const grp = [...new Set([sorted[0], ...sorted.slice(Math.max(0, i - 2), i), ...sorted.slice(i + 1, i + 3)].filter((x) => x && x.entry !== me))];
    const myPk = OFF ? OFF.picks : squadOf(myM), myMult = {}; myPk.forEach((p) => (myMult[p[0]] = p[1] <= 11 ? (p[3] ? 2 : 1) : 0));
    const myIds = new Set(myPk.map((p) => p[0]));
    const eo = {}, who = {};
    grp.forEach((x) => squadOf(x.m).forEach((p) => { if (p[1] > 11 && p[2] === 0) return; const m = p[3] ? 2 : 1; eo[p[0]] = (eo[p[0]] || 0) + m / grp.length; (who[p[0]] ||= []).push(firstN(x) + (p[3] ? " (C)" : "")); }));
    const rows = Object.keys(eo).map(Number).filter((id) => E[id]).map((id) => { const e = E[id], xp = gp1(e), sw = (eo[id] - (myMult[id] || 0)) * xp; return { e, xp, eo: eo[id], sw, mine: myIds.has(id), mm: myMult[id] || 0, bs: myIds.has(id) ? null : buySecure(e) }; });
    const threats = rows.filter((r) => r.sw > 0.4 && !r.mine).sort((a, b) => b.sw - a.sw).slice(0, 6);
    const benchRisk = rows.filter((r) => r.mine && r.mm === 0 && r.sw > 0.4).sort((a, b) => b.sw - a.sw).slice(0, 2);
    const edges = myPk.filter((p) => p[1] <= 11 && E[p[0]]).map((p) => { const e = E[p[0]], xp = gp1(e); return { e, xp, sw: ((myMult[e.id] || 0) - (eo[e.id] || 0)) * xp }; }).filter((r) => r.sw > 0.4).sort((a, b) => b.sw - a.sw).slice(0, 4);
    const t1 = threats[0], ins = [];
    if (t1) ins.push(insLi(t1.sw >= 3 ? "warn" : "info", `${t1.bs && t1.bs.ok ? "Consider covering" : "Biggest threat"}: ${esc(t1.e.web_name)}, started by ${who[t1.e.id].length} of the ${grp.length} managers around you`, "Projection",
      `${esc(t1.e.web_name)} (${tShort(t1.e.team)}, £${price(t1.e.now_cost)}m) projects ${t1.xp.toFixed(1)} in GW${gwNext}; with ${who[t1.e.id].join(", ")} starting him, he swings about ${t1.sw.toFixed(1)} points their way on average, more if he hauls. ${t1.bs && !t1.bs.ok ? `He fails the buy check: ${t1.bs.why}.` : `He passes the buy check.${planMovesTxt(t1.e.id)} Cover him only to protect against these rivals (Assumption).`}`,
      `their GW${gwNext} transfers and captains stay hidden until the deadline; these are the teams they last played.`));
    if (benchRisk.length) ins.push(insLi("info", `You own ${benchRisk.map((r) => esc(r.e.web_name)).join(" and ")} but bench ${benchRisk.length > 1 ? "them" : "him"}`, "Projection", `Starting ${benchRisk.length > 1 ? "them" : "him"} would cancel ${benchRisk.reduce((a, r) => a + r.sw, 0).toFixed(1)} points of swing the rivals around you have; worth it only if it doesn't cost a stronger starter.`, ""));
    if (edges.length) ins.push(insLi("good", `Your edges: ${edges.slice(0, 3).map((r) => esc(r.e.web_name)).join(", ")}`, "Projection", `Players you start that most of them don't: worth ${edges.reduce((a, r) => a + r.sw, 0).toFixed(1)} projected points of swing your way in GW${gwNext}.`, ""));
    box.innerHTML = `<div class="panel-head"><h2>Players your rivals rely on</h2><span class="note">The leader and the 2 managers above and below you: ${grp.map((x) => firstN(x)).join(", ")}</span></div>
      <ul class="insights">${ins.join("") || `<li class="good"><div><div class="t">No big gaps: you own what the managers around you rely on</div></div></li>`}</ul>
      ${threats.length ? `<div class="tbl-wrap cmpct" data-cl="Swing"><table class="cards-sm"><thead><tr><th>Player</th><th>Started by</th><th class="n">GW${gwNext} xP</th><th class="n" title="Their average multiplier (captain counts double)">Their EO</th><th class="n" title="Projected points the group gains on you on average">Swing</th><th>Buy check</th></tr></thead>
        <tbody>${threats.map((r) => `<tr data-pid="${r.e.id}" data-cv="${r.sw.toFixed(1)}"><td><span class="mgr">${esc(r.e.web_name)}<small>${tShort(r.e.team)} · ${POSN(r.e)} · £${price(r.e.now_cost)}m</small></span></td><td class="note">${who[r.e.id].join(", ")}</td><td class="n">${r.xp.toFixed(1)}</td><td class="n">${Math.round(r.eo * 100)}%</td><td class="n"><strong>${r.sw.toFixed(1)}</strong></td><td>${r.bs && r.bs.ok ? '<span class="pill ok">Passes</span>' : `<span class="note">${r.bs ? r.bs.why : ""}</span>`}</td></tr>`).join("")}</tbody></table></div>` : ""}
      <p class="note">Swing = (their effective ownership − yours) × his GW${gwNext} projection: the points they gain on you on average if you don't own him.</p>`;
  }

  // ---- Rival watch: the managers around you, their likely captain and where you gain or lose ground ----
  function renderRivalWatch() {
    const box = $("#rivalWatch"); if (!box) return;
    const sorted = [...members].sort((a, b) => a.rank - b.rank), i = sorted.findIndex((x) => x.entry === me), meR = sorted[i];
    const near = [...new Set([sorted[0], ...sorted.slice(Math.max(0, i - 2), i), ...sorted.slice(i + 1, i + 3)].filter((x) => x && x.entry !== me))];
    const myIds = baseSquad().map((p) => p[0]), myXI = (OFF ? OFF.picks : squadOf(myM)).filter((p) => p[1] <= 11).map((p) => p[0]), myCap = ((OFF ? OFF.picks : squadOf(myM)).find((p) => p[3]) || [])[0];
    const P = (id) => (E[id] ? gp1(E[id]) : 0);
    const myProj = myXI.reduce((a, id) => a + P(id), 0) + (myCap ? P(myCap) : 0);
    const cards = near.map((x) => {
      const pk = squadOf(x.m), xi = pk.filter((p) => p[1] <= 11).map((p) => p[0]);
      const cap = [...xi].sort((a, b) => P(b) - P(a))[0], theirCap = (pk.find((p) => p[3]) || [])[0];
      const proj = xi.reduce((a, id) => a + P(id), 0) + (cap ? P(cap) : 0);
      const threats = xi.filter((id) => !myIds.includes(id)).sort((a, b) => P(b) - P(a)).slice(0, 3), edges = myXI.filter((id) => !pk.some((p) => p[0] === id)).sort((a, b) => P(b) - P(a)).slice(0, 3);
      const swing = myProj - proj, gap = x.total - meR.total;
      return `<div class="rv-card"><div class="rv-h"><strong>${esc(x.player_name)}</strong><span class="note">${ordinal(x.rank)} · ${gap > 0 ? gap + " ahead" : gap < 0 ? -gap + " behind" : "level"}</span></div>
        <div class="rv-row"><span class="k">Likely captain</span>${cap ? esc(E[cap].web_name) : "–"} <span class="note">${cap ? P(cap).toFixed(1) + " xP" : ""}${theirCap && theirCap !== cap ? ` · had ${esc(E[theirCap]?.web_name)} in GW${gwCur}` : ""}</span></div>
        <div class="rv-row"><span class="k">Their threats</span>${threats.map((id) => `${esc(E[id].web_name)} <span class="note">${P(id).toFixed(1)}</span>`).join(", ") || "none"}</div>
        <div class="rv-row"><span class="k">Your edges</span>${edges.map((id) => `${esc(E[id].web_name)} <span class="note">${P(id).toFixed(1)}</span>`).join(", ") || "none"}</div>
        <div class="rv-swing ${swing >= 0 ? "up" : "down"}">Projected GW${gwNext} swing: ${swing >= 0 ? "+" : "−"}${Math.abs(swing).toFixed(1)} ${swing >= 0 ? "for you" : "for them"}</div></div>`;
    });
    const L = leagueCtx();
    box.innerHTML = `<div class="panel-head"><h2>Rival watch: GW${gwNext}</h2><span class="note">The leader and the managers just above and below you <span class="lab lab-proj">Projection</span></span></div>
      <p class="note">Your GW${gwNext} team projects ${myProj.toFixed(1)} pts (captain doubled). Rivals' GW${gwNext} transfers stay private until the deadline, so their teams are as they stood in GW${gwCur}; their likely captain is their highest-projected starter. ${L.text}</p>
      <div class="rv-grid">${cards.join("")}</div>`;
  }

  // ---- Multi-week transfer plan: week 1 is the GW plan; weeks 2–3 follow on from it ----
  function windowXp(e, k, n = 5) { let s = 0; for (let j = 0; j < n && gwNext + k + j <= 38; j++) s += predPer(e, k + j); return s; }
  function weekMoves(cur, bank, ft, k, sellFor, maxMoves) {
    const f = (e) => windowXp(e, k), moves = [];
    const pool = {}; [1, 2, 3, 4].forEach((t) => (pool[t] = Object.values(E).filter((e) => e.element_type === t && isFit(e) && e.minutes >= minMins() && buySecure(e).ok).sort((a, b) => f(b) - f(a)).slice(0, 18)));
    for (let m = 0; m < maxMoves; m++) {
      const base = bestXI(cur, f).sum, tc = {}; cur.forEach((id) => (tc[E[id].team] = (tc[E[id].team] || 0) + 1));
      let best = null;
      cur.forEach((id, slot) => {
        const e = E[id]; if (hasTag(id, "hold")) return; if (e.element_type === 1 && slot === 11 && availability(e) > 0) return;
        const budget = bank + sellFor(id);
        pool[e.element_type].forEach((c) => {
          if (cur.includes(c.id) || c.now_cost > budget || ((tc[c.team] || 0) - (c.team === e.team ? 1 : 0)) >= 3) return;
          const nid = cur.map((x) => (x === id ? c.id : x)), g = bestXI(nid, f).sum - base;
          if (!best || g > best.gain) best = { out: e, inn: c, gain: g, nid, budget };
        });
      });
      const free = m < ft;
      if (!best || (free ? best.gain < 3 : best.gain - 4 < stratHit())) break;
      moves.push({ ...best, hit: !free, bankAfter: best.budget - best.inn.now_cost });
      bank = best.budget - best.inn.now_cost; cur = best.nid;
      if (!free) break;
    }
    return { moves, cur, bank };
  }
  async function renderSeqPlan() {
    const box = $("#seqPlan"); if (!box) return;
    let eng = null; try { eng = await gwEngine(); } catch (e) { eng = null; }
    if (!document.body.contains(box)) return;
    const B = eng ? eng.base : null;
    let cur = B ? [...B.ids] : baseSquad().map((p) => p[0]), bank = B ? B.bank : OFF && OFF.bank != null ? OFF.bank : myM.picks?.bank ?? lastHist(myM)[8];
    let ft = B ? B.ft : OFF ? OFF.ft : freeTransfers(myM, D.entry.started_event || 1);
    const bought = new Set(), sellFor = (id) => (bought.has(id) ? E[id].now_cost : B && B.sell[id] != null ? B.sell[id] : sellPrice(id));
    const weeks = [];
    // week 1: exactly the GW plan (so every tab agrees)
    const w1 = eng ? eng.adv.filter((x) => x.act && x.act.a === "xfer").map((x) => ({ out: E[x.act.out], inn: E[x.act.inn], gain: x.act.gain, hit: x.act.hit })) : [];
    const holds = eng ? eng.adv.filter((x) => x.hold).map((x) => E[x.hold]) : [];
    w1.forEach((m) => { bank += sellFor(m.out.id) - m.inn.now_cost; cur = cur.map((x) => (x === m.out.id ? m.inn.id : x)); bought.add(m.inn.id); });
    weeks.push({ g: gwNext, moves: w1, ftUsed: w1.filter((m) => !m.hit).length, ftHad: ft, bank, holds });
    ft = Math.min(5, Math.max(0, ft - w1.filter((m) => !m.hit).length) + 1);
    // Weeks 2–3: search every sensible sequence (roll, one of the 3 best moves, or two moves, each week) and score
    // each by the best XI it fields over the next 4 gameweeks, less hits, plus the free transfers it leaves.
    // The old one-move-at-a-time (greedy) plan is kept to show what the search adds.
    const c0 = cur, b0 = bank, f0 = ft, hz = Math.min(store.get("horizon", 5), 38 - gwNext + 1), nW = Math.max(0, hz - 1); // the Planner's projection window
    const gr = []; { let c = cur, b = bank, f = ft; for (let k = 1; k <= nW && gwNext + k <= 38; k++) { const r = weekMoves(c, b, f, k, sellFor, f + 1); gr.push(r); c = r.cur; b = r.bank; f = Math.min(5, Math.max(0, f - r.moves.filter((m) => !m.hit).length) + 1); } }
    let S = null; await new Promise((r) => setTimeout(r, 0)); try { S = nW ? seqSearch(c0, b0, f0, sellFor, 1, nW) : null; } catch (e) { console.error(e); }
    if (!document.body.contains(box)) return;
    let gScore = null;
    if (S) {
      const gs = { curs: gr.map((r) => r.cur), hits: gr.reduce((a, r) => a + r.moves.filter((m) => m.hit).length, 0), ft: gr.reduce((f, r) => Math.min(5, Math.max(0, f - r.moves.filter((m) => !m.hit).length) + 1), f0) };
      gScore = gs.curs.length ? S.score(gs) : null;
      S.best.path.forEach((mv, i) => {
        const moves = mv.map((m) => ({ out: m.out, inn: m.inn, gain: m.gain, hit: m.hit })); moves.forEach((m) => bought.add(m.inn.id));
        const used = moves.filter((m) => !m.hit).length; bank = mv.length ? mv[mv.length - 1].bankAfter : bank;
        weeks.push({ g: gwNext + 1 + i, moves, ftUsed: used, ftHad: ft, bank }); ft = Math.min(5, Math.max(0, ft - used) + 1);
      });
    } else gr.forEach((r, i) => { weeks.push({ g: gwNext + 1 + i, moves: r.moves, ftUsed: r.moves.filter((m) => !m.hit).length, ftHad: ft, bank: r.bank }); ft = Math.min(5, Math.max(0, ft - r.moves.filter((m) => !m.hit).length) + 1); });
    const pathTxt = (s) => s.path.map((p, i) => `GW${gwNext + 1 + i}: ${p.length ? p.map((m) => `${m.hit ? "−4 " : ""}${esc(m.out.web_name)} → ${esc(m.inn.web_name)}`).join(", ") : "roll"}`).join("; ");
    const seqNote = S ? `<p class="note">Searched ${S.n} sequences for GW${gwNext + 1}–${gwNext + nW}, each scored by the best XI it fields over GW${gwNext + 1}–${Math.min(38, gwNext + S.H)}, less hits, plus ${(1.2 * xferRollF()).toFixed(1)} per extra free transfer left <span class="lab lab-asm">Assumption</span>.${gScore != null ? ` This plan ${S.best.score - gScore >= 0.05 ? `beats the one-move-at-a-time plan by <strong>${(S.best.score - gScore).toFixed(1)} xP</strong>` : "matches the one-move-at-a-time plan"}.` : ""}${S.roll && S.roll !== S.best ? ` Rolling every week would score ${(S.best.score - S.roll.score).toFixed(1)} xP less.` : ""}${S.alts.length ? ` Next best: ${S.alts.slice(0, 2).map((a) => `${pathTxt(a)} (${(a.score - S.best.score).toFixed(1)})`).join(" · ")}.` : ""}</p>` : "";
    const nm = (e) => esc(e.web_name);
    box.innerHTML = `<div class="panel-head"><h2>${hz}-gameweek transfer plan</h2><span class="note">GW${gwNext}–${Math.min(38, gwNext + nW)} (the projection window above), sequenced so free transfers and money aren't wasted</span></div>
      <div class="seq">${weeks.map((w, i) => `<div class="seq-wk"><div class="seq-h"><strong>GW${w.g}</strong><span class="note">${w.ftHad} free transfer${w.ftHad === 1 ? "" : "s"}${w.moves.length ? `, ${w.ftUsed} used` : ""}</span></div>
        ${w.moves.length ? `<ul>${w.moves.map((m) => `<li>${kitImg(m.out, 18)}<span class="down">${nm(m.out)}</span> → ${kitImg(m.inn, 18)}<span class="up">${nm(m.inn)}</span> <span class="note">(${tShort(m.inn.team)}, £${price(m.inn.now_cost)}m)</span> <strong class="up">+${m.gain.toFixed(1)}</strong>${m.hit ? ' <span class="pill sev3">−4</span>' : ""}</li>`).join("")}</ul>` : `<p class="note">${i === 0 ? "No transfer: roll it." : "Roll: nothing gains enough."}</p>`}
        ${w.holds && w.holds.length ? `<p class="note">Kept this week: ${w.holds.map(nm).join(", ")} (form and fixture).</p>` : ""}
        <p class="note">Bank after: £${price(w.bank)}m</p></div>`).join("")}</div>
      ${seqNote}<p class="note">Week 1 is the same plan as the Current gameweek tab. Weeks 2–${hz} come from the search above. Free transfers roll over (up to 5), and the money freed in week 1 is spent in later weeks. It assumes today's prices and fitness, so it will change as news comes in. <span class="lab lab-proj">Projection</span> <span class="lab lab-asm">Assumption</span></p>`;
  }

  // =====================================================================================
  // Model training: five layers, your strategy, and the weekly feedback loop
  // =====================================================================================

  // ---- Layer switches (used only to work out each layer's contribution) ----
  const LAYER = { noRisk: false, noNote: false, noCal: false };
  // Statistical (with fixture difficulty) → Context (bookmaker odds) → Risk (minutes, availability,
  // bans, news) → Human (your notes) → Feedback (recalibration) = the projection.
  function layerBreakdown(e) {
    const TO = gwTO();
    const run = (f, to) => { Object.assign(LAYER, f); try { return scoreCore(e, 1, to); } finally { LAYER.noRisk = LAYER.noNote = LAYER.noCal = false; } };
    const stat = run({ noRisk: true, noNote: true, noCal: true }, {});
    const ctx = run({ noRisk: true, noNote: true, noCal: true }, TO);
    const risk = run({ noRisk: false, noNote: true, noCal: true }, TO);
    const hum = run({ noRisk: false, noNote: false, noCal: true }, TO);
    const full = gp1(e);
    return { stat, context: ctx - stat, risk: risk - ctx, human: hum - risk, feedback: full - hum, full };
  }
  const layerTxt = (e) => { const L = layerBreakdown(e), s = (v) => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(1); return `Statistical ${L.stat.toFixed(1)} · Context ${s(L.context)} · Risk ${s(L.risk)} · Human ${s(L.human)} · Feedback ${s(L.feedback)} = ${L.full.toFixed(1)} xP`; };

  // ---- Your strategy: priorities that change decisions, not projections (except "historical points") ----
  const LEVELS = ["Off", "Situational", "High", "Very high", "Critical"];
  const STRAT_RULES = [
    { k: "xp", l: "Maximise cumulative expected points", def: 4, fixed: true, fx: () => "The basis of every projection and decision: always on." },
    { k: "squad14", l: "Maintain 14 playable squad members", def: 4, fx: (v) => (v ? `A transfer that restores a reliable player (when you have under 14) scores +${[0, 0.25, 0.5, 0.75, 1][v]} pts.` : "Playable-squad count is ignored in transfers.") },
    { k: "nailed", l: "Prioritise nailed starters", def: 3, fx: (v) => `Only players who start ${pct([0.4, 0.55, 0.65, 0.7, 0.8][v])}+ of matches are suggested as buys.` },
    { k: "mins70", l: "Prefer players expected to play 70+ minutes", def: 3, fx: (v) => (v ? `Buys lose up to ${[0, 0.25, 0.5, 1, 1.5][v]} pts for each 100% short of certain 70+ minutes.` : "70+ minute chance isn't weighed in transfers.") },
    { k: "horizon", l: "Assess fixtures over 3–5 gameweeks", def: 2, fixed: true, fx: () => "Transfers are valued over the next 5 gameweeks; the 3-gameweek plan sequences them." },
    { k: "flex", l: "Preserve transfer flexibility", def: 2, fx: (v) => `Rolling a free transfer is worth about ${(1.5 * [0, 0.5, 1, 1.5, 2][v]).toFixed(1)} pts, so a move must beat that.` },
    { k: "hits", l: "Minimise unnecessary points hits", def: 2, fx: (v) => `A −4 is suggested only if it still gains ${[1, 2, 4, 6, 8][v]}+ pts over 5 gameweeks after the hit.` },
    { k: "history", l: "Avoid chasing historical points", def: 2, fx: (v) => `Form and points per game make up ${Math.round([0.55, 0.5, 0.45, 0.35, 0.25][v] * 100)}% of a projection (the rest is underlying numbers).${v === 4 ? " The momentum hold is switched off." : ""}` },
    { k: "diffs", l: "Consider differential opportunities", def: 1, fx: (v) => (v ? `When chasing, a captain differential is taken if it costs under ${[0, 0.5, 0.8, 1.2, 1.6][v]} xP.` : "Captaincy ignores league ownership.") },
    { k: "chips", l: "Optimise chip deployment", def: 1, fx: (v) => (v ? (v >= 3 ? "Chips are suggested a little more readily when the timing is good." : "Chips are suggested when this week is clearly the best window.") : "Chip suggestions are switched off.") },
  ];
  let STRAT = {};
  const STR = (k) => { const r = STRAT_RULES.find((x) => x.k === k); return STRAT[k] != null && !r.fixed ? STRAT[k] : r.def; };
  const stratHistW = () => [0.55, 0.5, 0.45, 0.35, 0.25][STR("history")];
  const stratNailed = () => [0.4, 0.55, 0.65, 0.7, 0.8][STR("nailed")];
  const stratMins70 = () => [0, 0.25, 0.5, 1, 1.5][STR("mins70")];
  const stratRoll = () => [0, 0.5, 1, 1.5, 2][STR("flex")];
  const stratHit = () => [1, 2, 4, 6, 8][STR("hits")];
  const stratCover = () => [0, 0.25, 0.5, 0.75, 1][STR("squad14")];
  const stratDiff = () => [0, 0.5, 0.8, 1.2, 1.6][STR("diffs")];
  function strategyPanelHTML() {
    const can = !!ownerKey() && D.source === "live" && ownerOk !== false;
    return `<div class="panel-head"><h3>Your strategy</h3><span class="note">How the model makes decisions: separate from how it projects players</span></div>
      <p class="note">Set a priority for each rule. They change which transfers, captains, holds and chips are suggested.${can ? "" : " Unlock Your notes below to change them."}</p>
      <div class="strat">${STRAT_RULES.map((r) => { const v = STR(r.k); return `<div class="st-row"><span class="st-l"><strong>${r.l}</strong><small>${r.fx(v)}</small></span>${r.fixed ? `<span class="pill">${LEVELS[r.def]}</span>` : `<select data-strat="${r.k}" ${can ? "" : "disabled"} aria-label="${esc(r.l)} priority">${LEVELS.map((l, i) => `<option value="${i}" ${i === v ? "selected" : ""}>${l}</option>`).join("")}</select>`}</div>`; }).join("")}</div>
      <p class="note" id="stratMsg"></p>`;
  }
  function wireStrategy(box, after) {
    box.querySelectorAll("[data-strat]").forEach((s) => s.addEventListener("change", async () => {
      const next = { ...STRAT, [s.dataset.strat]: +s.value };
      $("#stratMsg").textContent = "Saving…";
      try { await ownerPost("strategy", next); STRAT = next; XS.clear(); GWE.buys = null; GWE.chipsAdv = null; Object.keys(PRC).forEach((k) => delete PRC[k]); after(); } catch (e) { $("#stratMsg").textContent = "Couldn't save: " + e.message + "."; }
    }));
  }

  // ---- Feedback loop: classify each prediction error after the gameweek ----
  const ERR_CATS = {
    bench: { l: "Unexpected benching", learn: "Improve starting probability" },
    early: { l: "Early substitution", learn: "Improve expected minutes" },
    tactic: { l: "Tactical change (suspected)", learn: "Improve role assessment: confirm with a note" },
    attack: { l: "Unexpected attacking output", learn: "Review attacking projections" },
    defence: { l: "Defensive underperformance", learn: "Reassess team strength" },
    fixture: { l: "Incorrect fixture assessment", learn: "Improve fixture and matchup analysis" },
    event: { l: "Unpredictable event", learn: "No model change: avoid overreacting" },
    human: { l: "Human observation error", learn: "Reassess note reliability" },
    unlucky: { l: "Good pick, unlucky", learn: "Not an error: the underlying numbers were there" },
    lucky: { l: "Lucky output", learn: "Not a reason to chase him" },
    ok: { l: "On target", learn: "" },
  };
  // What a player's match was worth on its underlying numbers (minutes, xG, xA, xG conceded, defensive actions).
  function deservedPts(t, a) {
    const [mins, , xg, xa, xgc, saves, bonus, defcon] = a, S = SCORE[t];
    let p = mins >= 60 ? 2 : mins > 0 ? 1 : 0;
    p += xg * S.g + xa * 3;
    if (mins >= 60 && S.cs) p += S.cs * Math.exp(-xgc);
    if (t <= 2) p -= 0.5 * xgc;
    if (t >= 2 && defcon >= (t === 2 ? 10 : 12)) p += 2;
    if (t === 1) p += saves / 3;
    return p + 0.5 * bonus;
  }
  const LRN = { cache: {} };
  async function learnGw(g, rec) {
    if (LRN.cache[g]) return LRN.cache[g];
    const gd = await fetch(`api/gw/${g}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (!gd || !gd.els) return null;
    if (!MT.fx) { try { MT.fx = await api("fixtures/"); } catch (e) { MT.fx = []; } }
    const fxs = (MT.fx || []).filter((f) => f.event === g);
    const ev = new Set(); fxs.forEach((f) => (f.stats || []).filter((s) => ["red_cards", "own_goals", "penalties_missed"].includes(s.identifier)).forEach((s) => [...s.h, ...s.a].forEach((x) => ev.add(x.element))));
    const conceded = {}, played = {}; fxs.forEach((f) => { if (f.team_h_score == null) return; conceded[f.team_h] = (conceded[f.team_h] || 0) + f.team_a_score; conceded[f.team_a] = (conceded[f.team_a] || 0) + f.team_h_score; played[f.team_h] = played[f.team_a] = true; });
    const teamXg = {}; Object.entries(gd.els).forEach(([id, a]) => { const e = E[id]; if (e) teamXg[e.team] = (teamXg[e.team] || 0) + a[2]; });
    const rows = [], fixtureFlag = new Set();
    Object.entries(rec.preds || {}).forEach(([id, pr]) => {
      const e = E[id]; if (!e || typeof pr !== "object" || !played[e.team]) return;
      const a = gd.els[id] || [0, 0, 0, 0, 0, 0, 0, 0, 0], t = e.element_type;
      const actual = a[1], des = deservedPts(t, a), started = a[8] > 0, mins = a[0];
      const cats = [];
      if (ev.has(+id) || (started && mins < 45 && ["i", "d", "s"].includes(e.status))) cats.push("event");
      if (pr.ps >= 0.7 && !started) cats.push("bench");
      if (started && mins < 60 && pr.p70 >= 0.6 && !cats.includes("event")) cats.push("early");
      if (started && mins >= 70 && t >= 3 && pr.lg + pr.la >= 0.3 && a[2] + a[3] < 0.35 * (pr.lg + pr.la)) cats.push("tactic");
      if (t <= 2 && pr.cs >= 0.4 && (conceded[e.team] || 0) >= 2) cats.push("defence");
      if (pr.tf != null && Math.abs((teamXg[e.team] || 0) - pr.tf) >= 1.0) { cats.push("fixture"); fixtureFlag.add(e.team); }
      if (t >= 3 && started && Math.abs(des - pr.xp) >= 3 && !cats.length) cats.push("attack");
      if (pr.nf && pr.nf !== 1) { const right = pr.nf > 1 ? des >= pr.xp / pr.nf : des <= pr.xp / pr.nf; if (!right) cats.push("human"); }
      if (des - actual >= 3) cats.push("unlucky"); else if (actual - des >= 4) cats.push("lucky");
      if (!cats.length) cats.push("ok");
      rows.push({ id: +id, t, pr, a, actual, des, started, cats, noteRight: pr.nf && pr.nf !== 1 ? !cats.includes("human") : null });
    });
    const res = { g, final: !!gd.final, rows, fixtureFlag };
    if (gd.final) LRN.cache[g] = res;
    return res;
  }
  // Recalibration from finished gameweeks: per-position (vs underlying numbers), starting probability,
  // and the reliability of each kind of note. Small, capped and only with enough evidence.
  function calibrate(results) {
    const fin = results.filter((r) => r && r.final);
    const all = fin.flatMap((r) => r.rows);
    const out = { gws: fin.map((r) => r.g), at: Date.now() };
    if (fin.length >= 2) {
      const f = {}; [1, 2, 3, 4].forEach((t) => { const xs = all.filter((x) => x.t === t && !x.cats.includes("event")); if (xs.length >= 30) { const p = xs.reduce((s, x) => s + x.pr.xp, 0), d = xs.reduce((s, x) => s + x.des, 0); f[t] = Math.max(0.85, Math.min(1.15, d / Math.max(1, p))); } });
      if (Object.keys(f).length) out.f = f;
      // context factors: what's left after the position factor, by fixture, venue, odds and form
      const ctx = {}, fpos = (t) => (out.f && out.f[t]) || 1;
      all.filter((x) => !x.cats.includes("event") && x.pr.fd !== undefined).forEach((x) => ctxKeys(x.pr).forEach((k) => { const c = (ctx[k] ||= [0, 0, 0]); c[0]++; c[1] += x.pr.xp * fpos(x.t); c[2] += x.des; }));
      Object.keys(ctx).forEach((k) => { const [nn, p, d] = ctx[k]; const raw = Math.max(0.88, Math.min(1.12, (d + 2) / (p + 2))); ctx[k] = [nn, +(1 + (raw - 1) * (nn / (nn + 50))).toFixed(3), +(p / nn).toFixed(2), +(d / nn).toFixed(2)]; });
      if (Object.keys(ctx).length) out.ctx = ctx;
      const st = all.filter((x) => x.pr.ps >= 0.5); if (st.length >= 30) out.start = Math.max(0.85, Math.min(1.1, (st.filter((x) => x.started).length + 1) / (st.reduce((s, x) => s + x.pr.ps, 0) + 1)));
    }
    const rel = {}; all.forEach((x) => { if (x.noteRight == null) return; (x.pr.nk || []).forEach((k) => { rel[k] = rel[k] || [0, 0]; rel[k][1]++; if (x.noteRight) rel[k][0]++; }); });
    if (Object.keys(rel).length) out.noteRel = rel;
    return out;
  }
  // A team's recent defensive form: goals conceded per game over its last 4 finished matches (season rate if fewer).
  const OPPF = {};
  function recentConceded(team) {
    if (OPPF[team] != null) return OPPF[team];
    const fin = D.fixtures.filter((f) => f[7] && f[9] != null && (f[2] === team || f[3] === team)).sort((a, b) => Date.parse(b[6]) - Date.parse(a[6]));
    const last = fin.slice(0, 4), ga = (f) => (f[2] === team ? f[10] : f[9]);
    return (OPPF[team] = last.length ? last.reduce((s, f) => s + ga(f), 0) / last.length : 1.3);
  }
  // Prediction context buckets: fixture difficulty, venue, the bookmakers' expected goals for his team, and form
  // against points per game. calibrate() learns a factor per bucket (against the underlying numbers, after the
  // position factor); ctxFactor() applies them to new predictions.
  const CTX_L = { "fdr:easy": "Easy fixtures (FDR 1–2)", "fdr:mid": "Medium fixtures (FDR 3)", "fdr:hard": "Hard fixtures (FDR 4–5)", "venue:home": "At home", "venue:away": "Away",
    "odds:low": "Team expected to score under 1.2", "odds:mid": "Team expected to score 1.2–1.8", "odds:high": "Team expected to score 1.8+", "form:hot": "Hot form (form 2+ above his average)", "form:normal": "Normal form", "form:cold": "Cold form (form 2+ below his average)",
    "role:pens": "First-choice penalty taker", "def-hard": "Defenders and keepers, hard fixture (FDR 4–5)", "def-mid": "Defenders and keepers, medium fixture", "def-easy": "Defenders and keepers, easy fixture (FDR 1–2)",
    "att-hard": "Midfielders and forwards, hard fixture (FDR 4–5)", "att-mid": "Midfielders and forwards, medium fixture", "att-easy": "Midfielders and forwards, easy fixture (FDR 1–2)",
    "opp:leaky": "Opponent leaking goals lately (2+ a game, last 4)", "opp:tight": "Opponent tight lately (0.75 or fewer a game, last 4)" };
  const ctxKeys = (c) => [c.fd == null ? null : c.fd <= 2 ? "fdr:easy" : c.fd === 3 ? "fdr:mid" : "fdr:hard", c.h == null ? null : c.h ? "venue:home" : "venue:away",
    c.tf == null ? null : c.tf < 1.2 ? "odds:low" : c.tf <= 1.8 ? "odds:mid" : "odds:high", c.fo == null || c.pp == null ? null : c.fo - c.pp >= 2 ? "form:hot" : c.pp - c.fo >= 2 ? "form:cold" : "form:normal",
    c.pen == null ? null : c.pen ? "role:pens" : null,
    c.t == null || c.fd == null ? null : (c.t <= 2 ? "def" : "att") + (c.fd >= 4 ? "-hard" : c.fd <= 2 ? "-easy" : "-mid"),
    c.oga == null ? null : c.oga >= 2 ? "opp:leaky" : c.oga <= 0.75 ? "opp:tight" : null].filter(Boolean);
  function ctxFactor(e, n = 1, TO = null) {
    if (!CAL || !CAL.ctx) return 1;
    const fx = teamFx[e.team][gwNext] || [], f0 = fx[0], o = (TO && TO[e.team]) || null;
    const c = { fd: f0 ? Math.max(...fx.map((f) => f.fdr)) : null, h: f0 ? (f0.home ? 1 : 0) : null, tf: o ? o.lam : null, fo: +e.form || 0, pp: +e.points_per_game || 0,
      t: e.element_type, pen: e.penalties_order === 1 ? 1 : 0, oga: f0 ? recentConceded(f0.opp) : null };
    let k = 1; ctxKeys(c).forEach((key) => { const v = CAL.ctx[key]; if (v && v[0] >= 25) k *= v[1]; });
    k = Math.max(0.85, Math.min(1.15, k));
    return 1 + (k - 1) / Math.max(1, n); // the context is this gameweek's, so it fades over a longer horizon
  }
  // How much to trust each kind of note, from its record (1 = neutral until there's evidence).
  const noteWeight = (key) => { const r = CAL && CAL.noteRel && CAL.noteRel[key]; if (!r || r[1] < 2) return 1; return Math.max(0.5, Math.min(1.4, 0.5 + (r[0] + 1) / (r[1] + 2))); };

  // Ranking quality per position: Spearman correlation between predicted xP and points (and underlying points),
  // plus how often the top-5 predicted in each position finished in the top half.
  function pickAccHTML(res) {
    const spear = (xs, f) => { if (xs.length < 6) return null; const rk = (arr) => { const o = arr.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]), r = []; o.forEach(([, i], k) => (r[i] = k)); return r; };
      const a = rk(xs.map((x) => x.pr.xp)), b = rk(xs.map(f)), n = xs.length; return 1 - (6 * a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0)) / (n * (n * n - 1)); };
    const rows = [1, 2, 3, 4].map((t) => {
      const per = res.filter((r) => r.final).map((r) => r.rows.filter((x) => x.t === t && x.started));
      const rp = per.map((xs) => spear(xs, (x) => x.actual)).filter((v) => v != null), rd = per.map((xs) => spear(xs, (x) => x.des)).filter((v) => v != null);
      let hit = 0, tot = 0; per.forEach((xs) => { if (xs.length < 10) return; const med = [...xs].sort((a, b) => a.actual - b.actual)[Math.floor(xs.length / 2)].actual; [...xs].sort((a, b) => b.pr.xp - a.pr.xp).slice(0, 5).forEach((x) => { tot++; if (x.actual >= med) hit++; }); });
      const avg = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
      return { t, rp: avg(rp), rd: avg(rd), hit, tot, n: per.reduce((s, xs) => s + xs.length, 0) };
    });
    if (!rows.some((r) => r.rp != null)) return `<p class="note">Starts once a gameweek with saved predictions is finished.</p>`;
    const f = (v) => (v == null ? "–" : v.toFixed(2));
    return `<div class="tbl-wrap"><table class="lr-tbl"><thead><tr><th>Position</th><th class="n">Starters checked</th><th class="n">Rank match vs points</th><th class="n">vs underlying</th><th class="n">Top 5 predicted in top half</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${D.positions[r.t]}</td><td class="n">${r.n}</td><td class="n">${f(r.rp)}</td><td class="n">${f(r.rd)}</td><td class="n">${r.tot ? `${r.hit} of ${r.tot} (${pct(r.hit / r.tot)})` : "–"}</td></tr>`).join("")}</tbody></table></div>
      <p class="note">Rank match is a correlation from −1 to 1: 0 means the ranking was no better than chance, 1 means perfect order. Points are noisy, so "vs underlying" (what the chances were worth) is the fairer test of the picks.</p>`;
  }
  async function renderLearning() {
    const box = $("#learning"); if (!box) return;
    let recs = null; try { recs = D.source === "live" ? await fetch("api/recs", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)) : null; } catch (e) { recs = null; }
    if (!document.body.contains(box)) return;
    const gws = recs ? Object.keys(recs).map(Number).filter((g) => recs[g] && g <= gwCur).sort((a, b) => b - a) : [];
    const results = [];
    for (const g of gws) { if (recs[g].v >= 2) results.push(await learnGw(g, recs[g])); }
    const res = results.filter(Boolean);
    const head = `<div class="panel-head"><h3>Learning from results</h3><span class="note">Each gameweek's prediction errors, classified, with what the model learns</span></div>`;
    if (!res.length) {
      box.innerHTML = head + `<p class="note">${recs && recs[gwNext] ? `GW${gwNext}'s predictions are saved (${new Date(recs[gwNext].at).toLocaleString("en-GB", { timeZone: "Europe/London", dateStyle: "short", timeStyle: "short" })}). ` : ""}Once GW${gwNext} is played, every saved prediction is compared with what happened and its error is classified: unexpected benching, early substitution, tactical change, attacking output, defensive underperformance, fixture assessment, unpredictable event or note error. Good picks that blank on strong underlying numbers count as unlucky, not wrong. After two gameweeks the model starts recalibrating itself.</p>`;
      return;
    }
    const all = res.flatMap((r) => r.rows), nm = (id) => esc(E[id]?.web_name || "?");
    const errKeys = Object.keys(ERR_CATS).filter((k) => k !== "ok");
    const count = (rows, k) => rows.filter((x) => x.cats.includes(k));
    const mae = (rows, f) => (rows.length ? rows.reduce((s, x) => s + Math.abs(f(x) - x.pr.xp), 0) / rows.length : 0);
    // recurring patterns: an error category repeating for the same club and position
    const pat = {}; all.forEach((x) => x.cats.filter((k) => !["ok", "unlucky", "lucky", "event"].includes(k)).forEach((k) => { const key = `${k}|${E[x.id].team}|${x.t}`; (pat[key] = pat[key] || []).push(x); }));
    const patterns = Object.entries(pat).filter(([, xs]) => xs.length >= 2).sort((a, b) => b[1].length - a[1].length).slice(0, 6);
    const cal = calibrate(res);
    if (ownerKey() && JSON.stringify([cal.f, cal.start, cal.noteRel, cal.ctx]) !== JSON.stringify([CAL && CAL.f, CAL && CAL.start, CAL && CAL.noteRel, CAL && CAL.ctx])) ownerPost("calib", cal).then(() => { CAL = cal; XS.clear(); }).catch(() => {});
    const latest = res[0];
    box.innerHTML = head + `
      <div class="lr-sum"><div><span class="k">Average miss vs points</span><b>${mae(all, (x) => x.actual).toFixed(1)}</b></div><div><span class="k">vs underlying numbers</span><b>${mae(all, (x) => x.des).toFixed(1)}</b></div><div><span class="k">Players tracked</span><b>${all.length}</b></div><div><span class="k">Gameweeks</span><b>${res.map((r) => "GW" + r.g + (r.final ? "" : " (live)")).join(", ")}</b></div></div>
      <p class="note">Missing by the underlying numbers is the fairer test: a player with 1.2 xGI who scores 2 pts was still a good pick.</p>
      <h4 class="lr-h">GW${latest.g}: errors by type</h4>
      <div class="tbl-wrap"><table class="lr-tbl"><thead><tr><th>Error type</th><th class="n">Players</th><th>Examples</th><th>What the model learns</th></tr></thead><tbody>
      ${[...errKeys, "ok"].map((k) => { const xs = count(latest.rows, k); if (!xs.length) return ""; return `<tr class="lr-${k}"><td><strong>${ERR_CATS[k].l}</strong></td><td class="n">${xs.length}</td><td>${xs.slice(0, 4).map((x) => `${nm(x.id)} <span class="note">${x.pr.xp.toFixed(1)} xP → ${x.actual} pts (${x.des.toFixed(1)} deserved)</span>`).join(", ")}${xs.length > 4 ? ` +${xs.length - 4}` : ""}</td><td class="note">${ERR_CATS[k].learn}</td></tr>`; }).join("")}
      </tbody></table></div>
      <h4 class="lr-h">Recurring patterns</h4>
      ${patterns.length ? `<ul class="lr-pat">${patterns.map(([key, xs]) => { const [k, team, t] = key.split("|"); return `<li><strong>${ERR_CATS[k].l}</strong>: ${esc(T[team].name)} ${D.positions[t]} ×${xs.length} <span class="note">(${[...new Set(xs.map((x) => E[x.id].web_name))].map(esc).join(", ")})</span></li>`; }).join("")}</ul>` : `<p class="note">None yet: a pattern needs the same error for the same club and position at least twice.</p>`}
      <h4 class="lr-h">Recalibration</h4>
      <p class="note">${cal.f ? `Projections by position (against underlying numbers): ${Object.entries(cal.f).map(([t, v]) => `${D.positions[t]} ×${v.toFixed(2)}`).join(", ")}. ` : "Position corrections start after two finished gameweeks with 30+ players each. "}${cal.start ? `Starting probability ×${cal.start.toFixed(2)}.` : ""} Corrections are capped (±15%) so one odd week can't swing the model.</p>
      <h4 class="lr-h">Picking accuracy: did the highest-rated players score most?</h4>
      ${pickAccHTML(res)}
      <h4 class="lr-h">Where the predictions go wrong: fixture, venue, odds and form</h4>
      ${cal.ctx ? `<div class="tbl-wrap"><table class="lr-tbl"><thead><tr><th>Situation</th><th class="n">Players</th><th class="n">Predicted</th><th class="n">Deserved</th><th class="n">Correction</th></tr></thead><tbody>${Object.entries(cal.ctx).sort((a, b) => Object.keys(CTX_L).indexOf(a[0]) - Object.keys(CTX_L).indexOf(b[0])).map(([k, [nn, f, p, d]]) => `<tr><td>${CTX_L[k] || k}</td><td class="n">${nn}</td><td class="n">${p.toFixed(1)}</td><td class="n">${d.toFixed(1)}</td><td class="n ${nn >= 25 && Math.abs(f - 1) >= 0.02 ? (f > 1 ? "up" : "down") : ""}">${nn >= 25 ? `×${f.toFixed(2)}` : "needs 25+"}</td></tr>`).join("")}</tbody></table></div><p class="note">"Predicted" is the average projection after the position correction; "Deserved" is what the underlying numbers were worth. Corrections are capped at ±12% per situation (±15% combined), shrink on small samples, and apply to new predictions for the next gameweek (fading over longer horizons).</p>` : `<p class="note">Starts after two finished gameweeks.</p>`}
      <h4 class="lr-h">Reliability of your notes</h4>
      ${cal.noteRel ? `<ul class="lr-pat">${Object.entries(cal.noteRel).sort((a, b) => b[1][1] - a[1][1]).map(([k, [r, n]]) => `<li>${esc(noteKeyLabel(k))}: right ${r} of ${n}${n >= 2 ? ` · weight ×${noteWeight(k).toFixed(2)}` : " · needs 2+ to adjust"}</li>`).join("")}</ul>` : `<p class="note">No noted players have been through a gameweek yet. Each kind of note earns more weight when it proves right and less when it doesn't.</p>`}
      <p class="note"><span class="lab lab-fact">Fact</span> results from FPL's live data · <span class="lab lab-proj">Projection</span> deserved points from the underlying numbers.</p>`;
  }
  const noteKeyLabel = (k) => { const [kind, key, dir] = k.split(":"); return kind === "t" ? (NOTE_TAGS[key] ? NOTE_TAGS[key].l : key) : `${NOTE_CATS[key] ? NOTE_CATS[key].l : key} (${dir === "+" ? "positive" : "concern"})`; };
  const noteKeys = (n) => [...nTags(n).map((k) => "t:" + k), ...nCats(n).map(([k, v]) => `c:${k}:${v}`)];

  // ---- The feedback loop, step by step ----
  function loopHTML(recs) {
    const nNotes = Object.keys(NOTES).filter((id) => noteOf(+id)).length, saved = recs && recs[gwNext];
    const done = recs ? Object.keys(recs).map(Number).filter((g) => g < gwNext && recs[g] && recs[g].v >= 2) : [];
    const steps = [
      ["Collect statistics and player notes", `FPL Opta data, odds and news; ${nNotes} note${nNotes === 1 ? "" : "s"} from you`, true],
      ["Generate adjusted predictions", "Five layers, with your notes and strategy", true],
      ["Save predictions before deadline", saved ? `GW${gwNext} saved ${new Date(saved.at).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", hour: "2-digit", minute: "2-digit" })}` : ownerKey() ? `Saved when you open Current gameweek before the GW${gwNext} deadline` : "Needs your owner password on this device", !!saved],
      ["Compare against actual performance", done.length ? `${done.length} gameweek${done.length > 1 ? "s" : ""} compared` : `After GW${gwNext} is played`, !!done.length],
      ["Identify errors and recurring patterns", done.length ? "See Learning from results" : "Starts after the first compared gameweek", !!done.length],
      ["Recalibrate future predictions", CAL && (CAL.f || CAL.start || CAL.noteRel) ? "Corrections active" : "After two finished gameweeks", !!(CAL && (CAL.f || CAL.start))],
    ];
    return `<div class="loop">${steps.map(([t, d, ok], i) => `<div class="lp-step ${ok ? "ok" : ""} ${i === 5 ? "last" : ""}"><span class="lp-n">${ok ? "✓" : i + 1}</span><span><strong>${t}</strong><small>${d}</small></span></div>`).join("")}<div class="lp-back">↻ back to the start each gameweek</div></div>`;
  }
  function layersHTML() {
    const cap = GWE.eng && GWE.eng.adv.find((x) => x.sec === "cap" && x.capId);
    const e = cap ? E[cap.capId] : null, L = e ? layerBreakdown(e) : null, s = (v) => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(1);
    const rows = [["01", "Statistical intelligence", "xG, xA, xGI, xG conceded, defensive contributions and FPL's scoring rules, with fixture difficulty", L && L.stat.toFixed(1)], ["02", "Contextual intelligence", "Bookmaker odds (margin removed), home and away, team strength, opposition", L && s(L.context)], ["03", "Human intelligence", "Your notes: eye test, roles, movement, confidence, manager comments", L && s(L.human)], ["04", "Risk intelligence", "Chance of starting, 70+ minutes, injuries, bans, rotation and news", L && s(L.risk)], ["05", "Feedback and learning", "Predictions scored against results; errors classified; recalibrated", L && s(L.feedback)]];
    return `<div class="layers">${rows.map(([n, t, d, v]) => `<div class="ly"><span class="ly-n">${n}</span><span><strong>${t}</strong><small>${d}</small></span>${v != null ? `<b class="ly-v">${v}</b>` : ""}</div>`).join("")}</div>
      ${e ? `<p class="note">The numbers on the right are your captain ${esc(e.web_name)}'s GW${gwNext} projection, layer by layer: ${L.full.toFixed(1)} xP in total. Tap Why? on any recommendation to see it for other players.</p>` : ""}`;
  }

