  // ---------- planner ----------
  let selOut = null;
  // ---- Your official team for the coming gameweek, from FPL's Pick Team (needs the FPL login) ----
  // OFF: { picks, bank, ft, made, cost, sell, buy, fetched } or null when only public data is available.
  let OFF;
  function offFrom(mt) {
    const live = mt && mt.ok ? mt : mt && mt.last ? mt.last : null;
    if (!live || !live.picks || live.picks.length !== 15) return null;
    const tr = live.transfers || {};
    const sell = {}, buy = {};
    live.picks.forEach((p) => { if (p.selling_price != null) sell[p.element] = p.selling_price; if (p.purchase_price != null) buy[p.element] = p.purchase_price; });
    return { picks: live.picks.map((p) => [p.element, p.position, p.multiplier, p.is_captain, p.is_vice_captain]).sort((a, b) => a[1] - b[1]), bank: tr.bank ?? null, ft: Math.max(0, (tr.limit || 0) - (tr.made || 0)), limit: tr.limit, made: tr.made || 0, unlimited: tr.status === "unlimited", sell, buy, fetched: live.fetched, stale: !mt.ok, mt: mt.ok ? null : { ok: false, reason: mt.reason } };
  }
  async function loadOfficial() {
    if (OFF !== undefined) return OFF;
    if (D.source !== "live") return (OFF = null);
    if (!GWE.mtP) GWE.mtP = fetch("api/my-team", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    OFF = offFrom(await GWE.mtP);
    return OFF;
  }
  const baseSquad = () => (OFF ? OFF.picks : squadOf(myM));
  function planState() {
    // keep only planned moves that still make sense for the current official squad
    const ids = new Set(baseSquad().map((p) => p[0])), ok = [];
    store.get("plan:" + gwNext, []).forEach((m) => { if (ids.has(m.out) && !ids.has(m.inn) && E[m.inn]) { ok.push(m); ids.delete(m.out); ids.add(m.inn); } });
    return ok;
  }
  function setPlan(p) { store.set("plan:" + gwNext, p); }
  function plannedSquad() {
    const plan = planState();
    const sq = baseSquad().map((p) => ({ el: p[0], slot: p[1], orig: p[0] }));
    plan.forEach(({ out, inn }) => { const s = sq.find((x) => x.el === out); if (s) s.el = inn; });
    return sq;
  }
  // ---- prices: FPL's own purchase and sale prices when logged in; otherwise paid (latest transfer in,
  //      else opening-day price) and sale price under FPL's 50% rule ----
  function boughtPrice(id) { if (OFF && OFF.buy[id] != null) return OFF.buy[id]; let best = null; (D.transfers || []).forEach((t) => { if (t[1] === id && (!best || t[0] >= best[0])) best = t; }); return best ? best[2] : E[id].now_cost - (E[id].cost_change_start || 0); }
  function sellPrice(id) {
    if (OFF && OFF.sell[id] != null) return OFF.sell[id];
    if (!baseSquad().some((p) => p[0] === id)) return E[id].now_cost; // not in your squad: today's price
    const b = boughtPrice(id), n = E[id].now_cost; return n <= b ? n : b + Math.floor((n - b) / 2);
  }
  // FPL's own price-change progress: ±100% means the price changes at the next overnight update.
  function priceMove(e) {
    const pct0 = parseFloat(e.price_change_percent) || 0;
    const pr = Array.isArray(e.price_change_projections) ? e.price_change_projections : [];
    const dl = D.price_deadlines || [];
    const by = (off) => (dl[off] ? "by " + new Date(dl[off]).toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" }) : off === 0 ? "tonight" : `in ${off + 1} nights`);
    if (e.price_change_locked_until && Date.parse(e.price_change_locked_until) > Date.now()) return { pct: pct0, txt: "Locked after a recent change", cls: "" };
    if (e.price_change_calibrating) return { pct: pct0, txt: "FPL is recalibrating", cls: "" };
    const hit = pr.find((x) => Math.abs(parseFloat(x.projected_percent)) >= 100);
    if (hit) { const up = parseFloat(hit.projected_percent) > 0; return { pct: pct0, txt: `${up ? "Rise" : "Fall"} ${Math.abs(hit.likelihood) >= 3 ? "expected" : "possible"} ${by(hit.offset)}`, cls: up ? "up" : "down" }; }
    if (Math.abs(pct0) >= 70) return { pct: pct0, txt: pct0 > 0 ? "Close to rising" : "Close to falling", cls: pct0 > 0 ? "up" : "down" };
    return { pct: pct0, txt: "No change expected soon", cls: "" };
  }
  const pbar = (pct) => `<span class="pbar" title="${pct.toFixed(1)}% of the way to a price change"><i class="${pct >= 0 ? "pos" : "neg"}" style="width:${Math.min(50, Math.abs(pct) / 2)}%"></i></span>`;
  const kfmt = (n) => (Math.abs(n) >= 1000 ? (n / 1000).toFixed(1) + "k" : String(n));
  const statusPill = (e) => {
    if (e.status === "s") return `<span class="pill sev3">Suspended</span>`;
    if (["i", "u", "n"].includes(e.status) || availability(e) === 0) return `<span class="pill sev3">${e.status === "i" ? "Injured" : "Unavailable"}</span>`;
    if (availability(e) < 1) return `<span class="pill sev2">${pct(availability(e))} to play</span>`;
    return `<span class="pill ok">Fit</span>`;
  };

  function renderPlanner() {
    if (OFF === undefined) {
      $("#app").innerHTML = `<section class="view"><div class="panel-head"><h2>GW${gwNext} transfer planner</h2></div><p class="empty">Loading your GW${gwNext} team from FPL…</p></section>`;
      loadOfficial().then(() => { if (view === "planner") renderPlanner(); });
      return;
    }
    const h = store.get("horizon", 5);
    const plan = planState();
    const sq = plannedSquad();
    const bank0 = OFF && OFF.bank != null ? OFF.bank : myM.picks?.bank ?? lastHist(myM)[8];
    const bank = plan.reduce((b, { out, inn }) => b + (E[out] ? sellPrice(out) : 0) - (E[inn]?.now_cost || 0), bank0);
    const ft = OFF ? (OFF.unlimited ? 15 : OFF.ft) : freeTransfers(myM, D.entry.started_event || 1);
    const hits = Math.max(0, plan.length - ft) * 4;
    // transfers already made on FPL for this gameweek (official squad vs last gameweek's)
    const oldIds = new Set(squadOf(myM).map((p) => p[0])), offIds = new Set(baseSquad().map((p) => p[0]));
    const doneOut = OFF ? squadOf(myM).map((p) => p[0]).filter((id) => !offIds.has(id)) : [], doneIn = OFF ? [...offIds].filter((id) => !oldIds.has(id)) : [];
    const gain = plan.reduce((g, { out, inn }) => g + project(E[inn], h) - project(E[out], h), 0);
    const teamCount = {}; sq.forEach((s) => (teamCount[E[s.el].team] = (teamCount[E[s.el].team] || 0) + 1));
    const mine = new Set(sq.map((s) => s.el));

    // Squad table
    const rowsHTML = [1, 2, 3, 4].map((t) => `<tr class="half"><td colspan="13">${{ 1: "Goalkeepers", 2: "Defenders", 3: "Midfielders", 4: "Forwards" }[t]}</td></tr>` + sq.filter((s) => E[s.el].element_type === t).map((s) => {
      const e = E[s.el], isNew = s.el !== s.orig, pm = priceMove(e);
      const bought = isNew ? e.now_cost : boughtPrice(e.id), sell = isNew ? e.now_cost : sellPrice(e.id), profit = sell - bought;
      const net = (e.transfers_in_event || 0) - (e.transfers_out_event || 0);
      return `<tr class="click ${selOut === s.el ? "sel" : ""} ${isNew ? "newrow" : ""}" data-out="${s.el}" tabindex="0">
        <td><span class="mgr"><span>${esc(e.web_name)} ${statusPill(e)}${isNew ? ' <span class="pill acc">New</span>' : ""}</span><small>${POSN(e)} · ${tShort(e.team)}${s.slot > 11 ? " · bench" : ""}${e.news ? ` · <span class="down">${esc(e.news)}</span>` : ""}</small></span></td>
        <td class="n"><strong>£${price(e.now_cost)}m</strong></td>
        <td class="n">£${price(bought)}m → £${price(sell)}m <span class="${profit > 0 ? "up" : profit < 0 ? "down" : "note"}">(${profit === 0 ? "0.0" : (profit > 0 ? "+" : "−") + price(Math.abs(profit))})</span></td>
        <td><span class="pmove"><span><strong class="${pm.pct >= 0 ? "up" : "down"}">${pm.pct > 0 ? "+" : ""}${pm.pct.toFixed(0)}%</strong> ${pbar(pm.pct)}</span><small class="${pm.cls}">${pm.txt}</small></span></td>
        <td class="n ${net > 0 ? "up" : net < 0 ? "down" : ""}">${net > 0 ? "+" : ""}${kfmt(net)}</td>
        <td class="n">${e.starts}</td>
        <td class="n">${fmt(e.minutes)}</td>
        <td class="n">${Number(e.expected_goals).toFixed(2)}</td>
        <td class="n">${Number(e.expected_assists).toFixed(2)}</td>
        <td class="n">${Number(e.expected_goal_involvements).toFixed(2)}</td>
        <td class="n">${ycBadge(e) ? ycBadge(e).replace('class="yc', 'class="yc sm') : e.yellow_cards || 0}${e.red_cards ? ` <span class="note">${e.red_cards} red</span>` : ""}</td>
        <td class="n"><strong>${e.ep_next}</strong> <small class="note">${e.points_per_game}/g</small></td>
      </tr>`;
    }).join("")).join("");
    const tot = sq.reduce((a, s) => { const e = E[s.el], isNew = s.el !== s.orig; a.now += e.now_cost; a.sell += isNew ? e.now_cost : sellPrice(e.id); a.bought += isNew ? e.now_cost : boughtPrice(e.id); return a; }, { now: 0, sell: 0, bought: 0 });

    let repl = "";
    if (selOut) {
      const o = E[selOut];
      const budget = bank + sellPrice(o.id);
      const q = ($("#q")?.value || "").toLowerCase();
      const cands = Object.values(E).filter((e) => e.element_type === o.element_type && !mine.has(e.id) && e.now_cost <= budget
        && ((teamCount[e.team] || 0) - (e.team === o.team ? 1 : 0)) < 3 && availability(e) > 0 && (!q || e.web_name.toLowerCase().includes(q)))
        .map((e) => ({ e, p: project(e, h) })).sort((a, b) => b.p - a.p).slice(0, 25);
      repl = `<div class="panel" id="replPanel">
        <div class="panel-head"><h3>Replacements for ${esc(o.web_name)} (sells for £${price(sellPrice(o.id))}m, budget £${price(budget)}m)</h3><div class="controls"><input type="search" id="q" placeholder="Filter by name" value="${esc(q)}"><button class="btn sm" id="closeRepl">Close</button></div></div>
        <div class="tbl-wrap"><table class="cards-sm"><thead><tr><th>Player</th><th class="n">£</th><th class="n">Form</th><th class="n">xGI/90</th><th class="n">FPL xP</th><th class="n">Proj ${h}GW</th><th class="n">vs out</th><th class="n">League</th><th>Next fixtures</th><th></th></tr></thead><tbody>
        ${cands.map(({ e, p }) => `<tr><td><span class="mgr">${esc(e.web_name)}<small>${tShort(e.team)}${e.news ? " · " + esc(e.news) : ""}</small></span></td><td class="n">${price(e.now_cost)}</td><td class="n">${e.form}</td><td class="n">${Number(e.expected_goal_involvements_per_90 || 0).toFixed(2)}</td><td class="n">${e.ep_next}</td><td class="n"><strong>${p.toFixed(1)}</strong></td><td class="n ${p - project(o, h) >= 0 ? "up" : "down"}">${sign(Number((p - project(o, h)).toFixed(1)))}</td><td class="n">${Math.round((own[e.id] || 0) * 100)}%</td><td>${fxStrip(e.team, gwNext, Math.min(h, 6))}</td><td><button class="btn sm pri" data-in="${e.id}">Bring in</button></td></tr>`).join("") || '<tr><td colspan="10" class="empty">Nobody fits this budget and team limit.</td></tr>'}
        </tbody></table></div></div>`;
    }

    const capRank = sq.filter((s) => s.slot <= 11).map((s) => E[s.el]).sort((a, b) => parseFloat(b.ep_next) - parseFloat(a.ep_next)).slice(0, 5);

    $("#app").innerHTML = `
    <section class="view">
      <div class="panel-head"><h2>GW${gwNext} transfer planner</h2>
        <label class="controls"><span class="note">Projection window</span><select id="hz">${[3, 5, 8].map((v) => `<option value="${v}" ${v === h ? "selected" : ""}>Next ${v} GWs</option>`).join("")}</select></label></div>
      <div class="plan-sum">
        <div><div class="k">In the bank</div><div class="v ${bank < 0 ? "down" : ""}">£${price(bank)}m</div></div>
        <div><div class="k">Transfers planned</div><div class="v">${plan.length} / ${ft} free</div></div>
        <div><div class="k">Hit cost</div><div class="v ${hits ? "down" : ""}">${hits ? "−" + hits : "0"}</div></div>
        <div><div class="k">Projected gain</div><div class="v ${gain - hits >= 0 ? "up" : "down"}">${sign(Number((gain - hits).toFixed(1)))}</div></div>
      </div>
      <p class="fresh">${OFF ? `Squad, bank, sale prices and free transfers from your FPL Pick Team${OFF.stale ? (fplUpdating(OFF.mt) ? " (last saved copy: FPL is updating after the deadline)" : " (last saved copy: the FPL login needs renewing, see Gameweek → Decision & team)") : ""}, loaded at ${new Date(OFF.fetched).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}. ${doneOut.length ? `Already made on FPL for GW${gwNext}: ${doneOut.map((o, i) => `${esc(E[o].web_name)} → ${doneIn[i] ? esc(E[doneIn[i]].web_name) : "?"}`).join(", ")} (${OFF.made} of ${OFF.limit} free transfers used, ${ft} left).` : `No transfers made on FPL for GW${gwNext} yet.`} <span class="lab lab-fact">Fact</span>` : `Rebuilt from public data (your GW${gwCur} team): FPL keeps GW${gwNext} transfers private until the deadline unless the site is signed in to your FPL account. Free transfers are an estimate. <span class="lab lab-asm">Assumption</span>`}</p>
      ${plan.length ? `<ul class="moves">${plan.map(({ out, inn }, i) => `<li><span><span class="down">${esc(E[out].web_name)}</span> → <span class="up">${esc(E[inn].web_name)}</span> <span class="note">sells £${price(sellPrice(out))}m → costs £${price(E[inn].now_cost)}m</span></span><button class="btn sm" data-undo="${i}">Undo</button></li>`).join("")}</ul><div class="controls"><button class="btn" id="reset">Clear plan</button></div>` : ""}

      <div class="panel" id="seqPlan"><p class="empty">Planning the next 3 gameweeks…</p></div>
      <div class="panel" id="chipPlan"><p class="empty">Planning your chips…</p></div>
      <div class="panel">
        <div class="panel-head"><h2>Squad</h2><span class="note">Tap a player to see replacements. Plans are saved in this browser only.</span></div>
        <div class="sq-sum">
          <span><span class="k">Squad value</span> <strong>£${price(tot.now)}m</strong></span>
          <span><span class="k">Sale value</span> <strong>£${price(tot.sell)}m</strong></span>
          <span><span class="k">Paid</span> <strong>£${price(tot.bought)}m</strong></span>
          <span><span class="k">Profit if sold</span> <strong class="${tot.sell - tot.bought >= 0 ? "up" : "down"}">${tot.sell - tot.bought >= 0 ? "+" : "−"}£${price(Math.abs(tot.sell - tot.bought))}m</strong></span>
          <span><span class="k">In the bank</span> <strong>£${price(bank)}m</strong></span>
        </div>
        <div class="tbl-wrap"><table class="cards-sm squad-tbl">
          <thead><tr><th>Player</th><th class="n">Price</th><th class="n">Paid → sells for (profit)</th><th>Price change</th><th class="n">Net transfers this GW</th><th class="n">Starts</th><th class="n">Mins</th><th class="n">xG</th><th class="n">xA</th><th class="n">xGI</th><th class="n">Yellows</th><th class="n">FPL xPts</th></tr></thead>
          <tbody>${rowsHTML}</tbody>
        </table></div>
        <p class="note">Price change is FPL's own progress towards a price change: at +100% the price rises £0.1m at the next overnight update, at −100% it falls. You keep half of any rise when selling (rounded down to £0.1m). xG, xA and xGI are season totals; FPL xPts is FPL's expected points for GW${gwNext}, with points per game alongside.</p>
      </div>
      ${repl}
      <div class="grid-2">
        <div class="panel">
          <div class="panel-head"><h3>Captain shortlist for GW${gwNext}</h3><span class="note">By FPL's expected points</span></div>
          <ul class="plist">${capRank.map((e) => `<li><span><strong>${esc(e.web_name)}</strong> ${nextFx(e.team) ? fxLabel(nextFx(e.team).list[0]) : ""}</span><span>xP ${e.ep_next}${capCount[e.id] ? ` · ${capCount[e.id]} of ${D._n} captained him in GW${gwCur}` : ""}</span></li>`).join("")}</ul>
        </div>
        <div class="panel">
          <div class="panel-head"><h3>Chips</h3></div>
          <p class="note">${chipsLeft(myM).map((c) => `<span class="chip ${c.used ? "used" : ""}">${CHIP_LABEL[c.name]}</span>`).join(" ")} ${chipAdvice()}</p>
        </div>
      </div>
      <div class="panel" id="targets"><div class="panel-head"><h2>Players to target</h2></div><p class="empty">Ranking players on fixtures, xG, xA, defensive contributions and price…</p></div>
      <div class="panel" id="top10"><div class="panel-head"><h2>What the top 10 own</h2></div><p class="empty">Working out top-10 ownership and next-gameweek projections…</p></div>
      <div class="panel" id="cmpPanel"><div class="panel-head"><h2>Player comparison</h2></div><p class="empty">Loading the comparison…</p></div>
      <p class="note">Planner projections: average of form and points per game, scaled per fixture by difficulty (easiest ×1.25 to hardest ×0.7), adjusted for injury flags, summed over the window. Double gameweeks count twice; blanks count zero. Budgets use your real sale prices. Free transfers are estimated from your transfer history.</p>
    </section>`;

    $("#hz").addEventListener("change", (e) => { store.set("horizon", Number(e.target.value)); renderPlanner(); });
    const pickOut = (v) => { selOut = selOut === v ? null : v; renderPlanner(); if (selOut) $("#replPanel")?.scrollIntoView({ behavior: "smooth", block: "start" }); };
    document.querySelectorAll("tr[data-out]").forEach((tr) => { tr.addEventListener("click", () => pickOut(Number(tr.dataset.out))); tr.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); pickOut(Number(tr.dataset.out)); } }); });
    $("#closeRepl")?.addEventListener("click", () => { selOut = null; renderPlanner(); });
    document.querySelectorAll("[data-in]").forEach((b) => b.addEventListener("click", () => { const p = planState(); p.push({ out: selOut, inn: Number(b.dataset.in) }); setPlan(p); selOut = null; renderPlanner(); }));
    document.querySelectorAll("[data-undo]").forEach((b) => b.addEventListener("click", () => { const p = planState(); p.splice(Number(b.dataset.undo), 1); setPlan(p); renderPlanner(); }));
    $("#reset")?.addEventListener("click", () => { setPlan([]); selOut = null; renderPlanner(); });
    renderTargets(sq.map((x) => x.el), bank);
    renderTop10(sq.map((x) => x.el));
    renderCompare(sq.map((x) => x.el), bank, ft, plan.length);
    renderSeqPlan().catch(() => {}).then(() => renderChipPlan()).catch((e) => console.error(e));
    const q = $("#q"); if (q) q.addEventListener("input", debounce(() => { const pos = q.selectionStart; renderPlanner(); const nq = $("#q"); nq.focus(); nq.setSelectionRange(pos, pos); }, 250));
  }

  // ---- Player comparison: any two Premier League players, with the transfer, bank and price-change impact ----
  async function renderCompare(squadIds, bank, ft, used) {
    const box = $("#cmpPanel"); if (!box) return;
    const mine = new Set(squadIds);
    let sel = store.get("cmp", null);
    if (!sel || !E[sel[0]] || !E[sel[1]]) {
      // Default: the first sale in the Overview's plan, else your weakest starter against the best affordable option.
      sel = null;
      try { const pl = await getPlan(); const r = pl.rows.find((x) => x.sellTo); if (r) sel = [r.e.id, r.sellTo.e.id]; } catch (e) { /* fall back below */ }
      if (!document.body.contains(box)) return;
      if (!sel) {
        const TO0 = teamOdds();
        const xi = squadOf(myM).filter((p) => p[1] <= 11 && E[p[0]].element_type > 1).map((p) => E[p[0]]).sort((a, b) => expertScore(a, 5, TO0) - expertScore(b, 5, TO0));
        const a = xi[0] || E[squadIds[0]];
        const b = Object.values(E).filter((e) => e.element_type === a.element_type && !mine.has(e.id) && isFit(e) && e.minutes >= minMins()).sort((x, y) => expertScore(y, 5, TO0) - expertScore(x, 5, TO0))[0];
        sel = [a.id, (b || a).id];
      }
    }
    try { await ensureFA(sel); } catch (e) { /* season data used */ }
    if (!document.body.contains(box)) return;
    const TO = teamOdds();
    const [A, B] = sel.map((id) => E[id]);
    const N = 5;
    const es = (e, n) => (n ? expertScore(e, n, TO) : 0);
    const perGw = (e) => { const out = []; for (let k = 0; k < N && gwNext + k <= 38; k++) out.push(Math.max(0, es(e, k + 1) - es(e, k))); return out; };
    const PA = perGw(A), PB = perGw(B), tA = PA.reduce((a, b) => a + b, 0), tB = PB.reduce((a, b) => a + b, 0);
    const n0 = (v) => +v || 0;
    const p90 = (e, v) => (e.minutes ? (n0(v) / e.minutes) * 90 : 0);
    const kit = (e) => { const c = T[e.team]?.code; return c != null ? `<img class="ck" src="kit/${c}${e.element_type === 1 ? "_1" : ""}.png" alt="" width="28" height="28" decoding="async" onerror="this.remove()">` : ""; };
    const nm = (e, cls) => `<span class="cmp-nm"><i class="${cls}"></i>${kit(e)}<span>${esc(e.web_name)}<small>${POSN(e)} · ${tShort(e.team)} · £${price(e.now_cost)}m</small></span></span>`;
    const keepers = A.element_type === 1 && B.element_type === 1, backs = A.element_type <= 2 && B.element_type <= 2;

    // pickers: a club (or your squad) then a player
    const opts = (side) => {
      const e = side ? B : A, club = store.get("cmpClub" + side, mine.has(e.id) ? "mine" : String(e.team));
      const list = (club === "mine" ? squadIds.map((id) => E[id]) : Object.values(E).filter((x) => String(x.team) === club))
        .sort((a, b) => a.element_type - b.element_type || b.now_cost - a.now_cost);
      if (!list.some((x) => x.id === e.id)) list.unshift(e);
      return `<div class="cmp-pick"><span class="cmp-side"><i class="${side ? "sw-them" : "sw-me"}"></i>Player ${side ? "B" : "A"}</span>
        <select data-club="${side}" aria-label="Player ${side ? "B" : "A"} club"><option value="mine" ${club === "mine" ? "selected" : ""}>Your squad</option>${[...D.teams].sort((a, b) => a.name.localeCompare(b.name)).map((t) => `<option value="${t.id}" ${String(t.id) === club ? "selected" : ""}>${esc(t.name)}</option>`).join("")}</select>
        <select data-player="${side}" aria-label="Player ${side ? "B" : "A"}">${list.map((x) => `<option value="${x.id}" ${x.id === e.id ? "selected" : ""}>${POSN(x)} · ${esc(x.web_name)} (£${price(x.now_cost)}m)${mine.has(x.id) ? " ★" : ""}</option>`).join("")}</select></div>`;
    };

    // Head-to-head totals
    const totals = [
      ["Points", A.total_points, B.total_points, 0],
      ["Goals", A.goals_scored, B.goals_scored, 0],
      ["xG", A.expected_goals, B.expected_goals, 1],
      ["Assists", A.assists, B.assists, 0],
      ["xA", A.expected_assists, B.expected_assists, 1],
      ["xGI", A.expected_goal_involvements, B.expected_goal_involvements, 1],
      ...(backs ? [["Clean sheets", A.clean_sheets, B.clean_sheets, 0], ["xG conceded", A.expected_goals_conceded, B.expected_goals_conceded, 1, true]] : []),
      ...(keepers ? [] : [["Defensive contributions", A.defensive_contribution, B.defensive_contribution, 0]]),
      ["Bonus", A.bonus, B.bonus, 0],
      ["BPS", A.bps, B.bps, 0],
      ["Starts", A.starts, B.starts, 0],
      ["Minutes", A.minutes, B.minutes, 0],
      [`Projected pts (GW${gwNext}–${Math.min(38, gwNext + N - 1)})`, tA, tB, 1],
    ];
    const better = (a, b, low) => (n0(a) === n0(b) ? "" : (n0(a) > n0(b)) !== !!low ? "a" : "b");
    const totRows = totals.map(([l, a, b, d, low]) => { const w = better(a, b, low); return `<tr><td>${l}</td><td class="n ${w === "a" ? "win" : ""}">${d ? n0(a).toFixed(d) : fmt(n0(a))}</td><td class="n ${w === "b" ? "win" : ""}">${d ? n0(b).toFixed(d) : fmt(n0(b))}</td></tr>`; }).join("");

    // Per 90 minutes, diverging bars scaled per row
    const per = [
      ["Points", p90(A, A.total_points), p90(B, B.total_points)],
      ["Goals", p90(A, A.goals_scored), p90(B, B.goals_scored)],
      ["xG", n0(A.expected_goals_per_90), n0(B.expected_goals_per_90)],
      ["Assists", p90(A, A.assists), p90(B, B.assists)],
      ["xA", n0(A.expected_assists_per_90), n0(B.expected_assists_per_90)],
      ...(keepers ? [["Saves", n0(A.saves_per_90), n0(B.saves_per_90)]] : [["Def. contributions", n0(A.defensive_contribution_per_90), n0(B.defensive_contribution_per_90)]]),
      ["BPS", p90(A, A.bps), p90(B, B.bps)],
    ];
    const barRows = per.map(([l, a, b]) => { const m = Math.max(a, b) || 1, f = (v) => v >= 10 ? v.toFixed(1) : v.toFixed(2); return `<div class="db-row"><span class="db-l">${l}</span><span class="db-v">${f(a)}</span><span class="db-bar a"><i style="width:${(a / m) * 100}%"></i></span><span class="db-bar b"><i style="width:${(b / m) * 100}%"></i></span><span class="db-v r">${f(b)}</span></div>`; }).join("");

    // Predicted points line chart
    const narrow = box.clientWidth < 520, W = narrow ? 380 : 640, H = narrow ? 230 : 250, L = 30, R = 14, Tp = 18, Bt = 36, n = PA.length;
    const max = Math.max(4, ...PA, ...PB), step = max > 8 ? 2 : 1, top = Math.ceil(max / step) * step;
    const x = (i) => L + ((W - L - R) / n) * (i + 0.5), y = (v) => Tp + (1 - v / top) * (H - Tp - Bt);
    let svg = "";
    for (let v = 0; v <= top; v += step) svg += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
    for (let i = 0; i < n; i++) svg += `<text class="ax" x="${x(i)}" y="${H - Bt + 18}" text-anchor="middle">GW${gwNext + i}</text>`;
    const line = (P, cls, dot, up) => `<path class="${cls}" d="${P.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("")}" stroke-linejoin="round" stroke-linecap="round"/>` + P.map((v, i) => `<circle class="${dot}" cx="${x(i)}" cy="${y(v)}" r="5"><title>GW${gwNext + i}: ${v.toFixed(1)} pts</title></circle>`).join("");
    const lbls = (P, Q, cls) => P.map((v, i) => `<text class="${cls}" x="${x(i)}" y="${v >= Q[i] ? y(v) - 10 : y(v) + 18}" text-anchor="middle">${v.toFixed(1)}</text>`).join("");
    svg += line(PB, "riv", "dot-them") + line(PA, "mine", "dot-me") + lbls(PA, PB, "lbl-me") + lbls(PB, PA, "lbl-rv");

    // Fixture tiles
    const tiles = (e, P) => { let h = ""; for (let i = 0; i < n; i++) { const g = gwNext + i, l = teamFx[e.team][g] || []; h += l.length ? `<span class="fx-t fdr${Math.max(...l.map((f) => f.fdr))}"><b>${P[i].toFixed(1)}</b><small>${l.map(fxLabel).join(" + ")}</small></span>` : `<span class="fx-t fdr0"><b>0.0</b><small>GW${g} blank</small></span>`; } return h; };

    // Radar: percentile within the position (450+ minutes), 5th to 95th percentile
    const axes = keepers ? [["Points", (e) => p90(e, e.total_points)], ["Saves", (e) => n0(e.saves_per_90)], ["Clean sheets", (e) => p90(e, e.clean_sheets)], ["xGC (low)", (e) => -n0(e.expected_goals_conceded_per_90)], ["Bonus", (e) => p90(e, e.bonus)], ["Next 5 GWs", (e) => es(e, N)]]
      : backs ? [["Points", (e) => p90(e, e.total_points)], ["xGI", (e) => n0(e.expected_goal_involvements_per_90)], ["Clean sheets", (e) => p90(e, e.clean_sheets)], ["xGC (low)", (e) => -n0(e.expected_goals_conceded_per_90)], ["Def. contrib.", (e) => n0(e.defensive_contribution_per_90)], ["Next 5 GWs", (e) => es(e, N)]]
      : [["Points", (e) => p90(e, e.total_points)], ["Goals", (e) => p90(e, e.goals_scored)], ["xG", (e) => n0(e.expected_goals_per_90)], ["Next 5 GWs", (e) => es(e, N)], ["xA", (e) => n0(e.expected_assists_per_90)], ["Assists", (e) => p90(e, e.assists)]];
    const sameP = A.element_type === B.element_type;
    const poolOf = (t) => Object.values(E).filter((e) => e.element_type === t && e.minutes >= 450);
    const qtl = (arr, q) => arr[Math.min(arr.length - 1, Math.max(0, Math.round(q * (arr.length - 1))))];
    const scale = {};
    const norm = (e, k) => {
      const t = sameP ? A.element_type : e.element_type, key = t + ":" + k;
      if (!scale[key]) { const v = poolOf(t).map((p) => axes[k][1](p)).sort((a, b) => a - b); scale[key] = [qtl(v, 0.05), qtl(v, 0.95)]; }
      const [lo, hi] = scale[key]; return Math.max(0.04, Math.min(1, (axes[k][1](e) - lo) / ((hi - lo) || 1)));
    };
    const RW = 360, cx = RW / 2, cy = 170, rad = 118, K = axes.length;
    const pt = (k, r) => [cx + r * Math.sin((2 * Math.PI * k) / K), cy - r * Math.cos((2 * Math.PI * k) / K)];
    let rs = "";
    [0.25, 0.5, 0.75, 1].forEach((f) => (rs += `<polygon class="grid" fill="none" points="${axes.map((_, k) => pt(k, rad * f).join(",")).join(" ")}"/>`));
    axes.forEach(([l], k) => { const [px, py] = pt(k, rad), [lx, ly] = pt(k, rad + 18); rs += `<line class="grid" x1="${cx}" y1="${cy}" x2="${px}" y2="${py}"/><text class="ax" x="${lx}" y="${ly + 4}" text-anchor="${Math.abs(lx - cx) < 4 ? "middle" : lx > cx ? "start" : "end"}">${l}</text>`; });
    const poly = (e, cls) => { const ps = axes.map((_, k) => pt(k, rad * norm(e, k))); return `<polygon class="${cls}" points="${ps.map((p) => p.join(",")).join(" ")}"/>` + ps.map((p, k) => `<circle class="${cls === "rad-a" ? "dot-me" : "dot-them"}" cx="${p[0]}" cy="${p[1]}" r="3.5"><title>${axes[k][0]}: ${Math.round(norm(e, k) * 100)}% of the way from a 5th- to a 95th-percentile ${POSN(sameP ? A : e)}</title></circle>`).join(""); };
    rs += poly(B, "rad-b") + poly(A, "rad-a");

    // Transfer impact: sell whichever one you own for the one you don't
    const ownA = mine.has(A.id), ownB = mine.has(B.id);
    const out = ownA && !ownB ? A : ownB && !ownA ? B : null, inn = out ? (out === A ? B : A) : null;
    const gainOf = (e) => (e === A ? tA : tB);
    const fallSell = (e) => { const b = boughtPrice(e.id), nw = e.now_cost - 1; return nw <= b ? nw : b + Math.floor((nw - b) / 2); };
    const priceNote = (e, owned) => {
      const pm = priceMove(e), pc = `${pm.pct > 0 ? "+" : ""}${pm.pct.toFixed(0)}%`;
      if (owned) {
        if (pm.cls === "down") { const s0 = sellPrice(e.id), s1 = fallSell(e); return `<li class="neg"><strong>${esc(e.web_name)}: ${pm.txt.toLowerCase()}</strong> (${pc}). ${s1 < s0 ? `His sale price drops from £${price(s0)}m to £${price(s1)}m if you wait.` : `His sale price stays £${price(s0)}m after one fall (you only keep half of any rise).`}</li>`; }
        if (pm.cls === "up") return `<li class="pos"><strong>${esc(e.web_name)}: ${pm.txt.toLowerCase()}</strong> (${pc}). Holding him a night longer could add to his sale price (you keep half of each £0.2m rise).</li>`;
        return `<li><strong>${esc(e.web_name)}</strong>: ${pm.txt.toLowerCase()} (${pc}). Sale price £${price(sellPrice(e.id))}m (paid £${price(boughtPrice(e.id))}m).</li>`;
      }
      if (pm.cls === "up") return `<li class="pos"><strong>${esc(e.web_name)}: ${pm.txt.toLowerCase()}</strong> (${pc}). Buying before the overnight update saves £0.1m.</li>`;
      if (pm.cls === "down") return `<li><strong>${esc(e.web_name)}: ${pm.txt.toLowerCase()}</strong> (${pc}). Waiting could make him £0.1m cheaper, if you can afford to delay.</li>`;
      return `<li><strong>${esc(e.web_name)}</strong>: ${pm.txt.toLowerCase()} (${pc}). Costs £${price(e.now_cost)}m.</li>`;
    };
    let impact;
    const ftLeft = Math.max(0, ft - used);
    if (A.id === B.id) impact = `<p class="note">Pick two different players to compare.</p>`;
    else if (out) {
      const sellFor = sellPrice(out.id), after = bank + sellFor - inn.now_cost;
      const tc = {}; squadIds.forEach((id) => (tc[E[id].team] = (tc[E[id].team] || 0) + 1));
      const teamOk = inn.team === out.team || (tc[inn.team] || 0) < 3, posOk = inn.element_type === out.element_type;
      const hit = ftLeft > 0 ? 0 : 4, gain = gainOf(inn) - gainOf(out), net = gain - hit;
      const blockers = [!posOk && `${esc(inn.web_name)} is a ${POSN(inn)} and ${esc(out.web_name)} a ${POSN(out)}: a transfer has to be like for like`, after < 0 && `you'd be £${price(-after)}m short`, !teamOk && `you already have 3 ${esc(T[inn.team].name)} players`].filter(Boolean);
      const verdict = blockers.length ? { cls: "neg", t: `Not possible as it stands: ${blockers.join("; ")}.` }
        : net >= 4 ? { cls: "pos", t: `Worth doing: ${esc(inn.web_name)} projects ${sign(Number(gain.toFixed(1)))} pts over the next ${n} gameweeks${hit ? ", still ahead after the −4 hit" : " for a free transfer"}.` }
        : net > 0 ? { cls: "", t: `Marginal: ${sign(Number(gain.toFixed(1)))} pts over ${n} gameweeks${hit ? " before the −4 hit" : ""}. Only worth it if you have nothing more urgent${ftLeft > 1 ? "" : " to spend the transfer on"}.` }
        : { cls: "neg", t: `Keep ${esc(out.web_name)}: ${esc(inn.web_name)} projects ${gain.toFixed(1)} pts over ${n} gameweeks${hit ? ", and it would cost a −4 hit" : ""}.` };
      impact = `<div class="cmp-imp">
        <div><div class="k">Sell ${esc(out.web_name)}</div><div class="v">£${price(sellFor)}m</div><small>paid £${price(boughtPrice(out.id))}m, now £${price(out.now_cost)}m</small></div>
        <div><div class="k">Buy ${esc(inn.web_name)}</div><div class="v">£${price(inn.now_cost)}m</div><small>${inn.selected_by_percent}% owned</small></div>
        <div><div class="k">Bank after</div><div class="v ${after < 0 ? "down" : ""}">£${price(after)}m</div><small>from £${price(bank)}m now</small></div>
        <div><div class="k">Transfer</div><div class="v ${hit ? "down" : ""}">${hit ? "−4 hit" : "Free"}</div><small>${ftLeft} of ${ft} free left${used ? ` after ${used} planned` : ""}</small></div>
        <div><div class="k">Net gain, ${n} GWs</div><div class="v ${net >= 0 ? "up" : "down"}">${sign(Number(net.toFixed(1)))}</div><small>${hit ? `${sign(Number(gain.toFixed(1)))} less 4` : "projected points"}</small></div>
      </div>
      <p class="cmp-verdict ${verdict.cls}">${verdict.t} <span class="lab lab-proj">Projection</span></p>
      <p class="unc"><b>Main uncertainty:</b> ${(() => { const mi = minutesProfile(inn), mo = minutesProfile(out); return `${esc(inn.web_name)} ${pct(mi.pStart)} to start in GW${gwNext} (${pct(mi.p70)} for 70+), ${esc(out.web_name)} ${pct(mo.pStart)}. The ${n}-gameweek projection uses bookmaker odds for GW${gwNext} and fixture difficulty after that.${squadHealth(squadIds).n < 14 ? ` Your squad has ${squadHealth(squadIds).n} of 15 genuinely playable players: favour an established starter.` : ""}`; })()}</p>
      <ul class="cmp-px">${priceNote(out, true)}${priceNote(inn, false)}</ul>
      ${!blockers.length ? `<div class="controls"><button class="btn pri" id="cmpAdd">Add ${esc(out.web_name)} → ${esc(inn.web_name)} to my plan</button></div>` : ""}`;
    } else if (ownA && ownB) {
      const lead = tA >= tB ? A : B, lag = lead === A ? B : A;
      impact = `<p class="cmp-verdict">Both are in your squad, so there's no transfer cost. ${esc(lead.web_name)} projects ${Math.abs(tA - tB).toFixed(1)} more pts over ${n} gameweeks (${(lead === A ? PA : PB)[0].toFixed(1)} vs ${(lag === A ? PA : PB)[0].toFixed(1)} in GW${gwNext}): the better pick to start or captain.</p><ul class="cmp-px">${priceNote(A, true)}${priceNote(B, true)}</ul>`;
    } else {
      const d = A.now_cost - B.now_cost;
      impact = `<p class="cmp-verdict">Neither is in your squad. ${d === 0 ? "They cost the same" : `${esc((d > 0 ? A : B).web_name)} costs £${price(Math.abs(d))}m more`}; you have £${price(bank)}m in the bank and ${ftLeft} free transfer${ftLeft === 1 ? "" : "s"} left. Pick one of your own players as A or B to see the full transfer cost.</p><ul class="cmp-px">${priceNote(A, false)}${priceNote(B, false)}</ul>`;
    }

    box.innerHTML = `<div class="panel-head"><h2>Player comparison</h2><span class="note">Any two Premier League players. ★ = in your squad.</span></div>
      <div class="cmp-picks">${opts(0)}${opts(1)}</div>
      <h3>Transfer impact</h3>
      ${impact}
      <div class="cmp-grid">
        <div class="cmp-card"><h3>Head to head (season totals)</h3>
          <div class="tbl-wrap"><table class="cmp-tot"><thead><tr><th></th><th class="n"><span class="sw-me"></span> ${esc(A.web_name)}</th><th class="n"><span class="sw-them"></span> ${esc(B.web_name)}</th></tr></thead><tbody>${totRows}</tbody></table></div></div>
        <div class="cmp-card"><h3>Head to head (per 90 minutes)</h3>
          <div class="db-head"><span></span>${nm(A, "sw-me")}${nm(B, "sw-them")}</div>
          <div class="db">${barRows}</div>
          <p class="note">Per 90 minutes played, so a rotated player isn't penalised for time on the bench. Each row's longer bar is the better number.</p></div>
      </div>
      <div class="cmp-card"><h3>Predicted points</h3>
        <div class="legend"><span><i style="background:var(--s-me)"></i>${esc(A.web_name)}: ${tA.toFixed(1)}</span><span><i style="background:var(--s-them)"></i>${esc(B.web_name)}: ${tB.toFixed(1)}</span></div>
        <div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Predicted points per gameweek, ${esc(A.web_name)} against ${esc(B.web_name)}">${svg}</svg></div>
        <p class="note">The site's expert score per gameweek: xG and xA per 90, clean sheet chances, defensive contributions, bonus, fixture difficulty and bookmaker odds for GW${gwNext}, form, minutes, injuries, bans and news.</p></div>
      <div class="cmp-card"><h3>Upcoming fixtures</h3>
        <div class="fx-rows"><div class="fx-row"><span class="fx-who a">${nm(A, "sw-me")}</span><div class="fx-tiles">${tiles(A, PA)}</div></div>
        <div class="fx-row"><span class="fx-who b">${nm(B, "sw-them")}</span><div class="fx-tiles">${tiles(B, PB)}</div></div></div>
        <p class="note">Each tile shows predicted points and the opponent, coloured by FDR.</p></div>
      <div class="cmp-card"><h3>Player profile</h3>
        <div class="chart radar"><svg viewBox="-60 0 ${RW + 120} 340" role="img" aria-label="Profile radar, ${esc(A.web_name)} against ${esc(B.web_name)}">${rs}</svg></div>
        <div class="legend" style="justify-content:center"><span><i style="background:var(--s-me)"></i>${esc(A.web_name)}</span><span><i style="background:var(--s-them)"></i>${esc(B.web_name)}</span></div>
        <p class="note">Each axis runs from a bottom-of-the-pack ${sameP ? POSN(A) : "player in his position"} to an elite one (5th to 95th percentile of players with 450+ minutes this season), per 90 minutes.</p></div>`;

    const save = (s) => { store.set("cmp", s); renderCompare(squadIds, bank, ft, used); };
    box.querySelectorAll("[data-club]").forEach((s) => s.addEventListener("change", () => {
      const side = +s.dataset.club; store.set("cmpClub" + side, s.value);
      const list = (s.value === "mine" ? squadIds.map((id) => E[id]) : Object.values(E).filter((x) => String(x.team) === s.value));
      const other = E[sel[1 - side]];
      const pick = list.filter((x) => x.element_type === other.element_type).sort((a, b) => b.total_points - a.total_points)[0] || list.sort((a, b) => b.total_points - a.total_points)[0];
      const ns = [...sel]; if (pick) ns[side] = pick.id; save(ns);
    }));
    box.querySelectorAll("[data-player]").forEach((s) => s.addEventListener("change", () => { const ns = [...sel]; ns[+s.dataset.player] = Number(s.value); save(ns); }));
    box.querySelector("#cmpAdd")?.addEventListener("click", () => { const p = planState(); p.push({ out: out.id, inn: inn.id }); setPlan(p); selOut = null; renderPlanner(); window.scrollTo({ top: 0, behavior: "smooth" }); });
  }

  // ---------- Player predictions: per-gameweek expected points for every player ----------
  // xP per gameweek is the site's expert score for that gameweek (bookmaker odds for the next one,
  // fixture difficulty after that), so it's minutes-adjusted and includes injuries, bans and news.
  const PR = { pos: 0, q: "", g0: null, g1: null, p0: null, p1: null, sort: "pred", shown: 30 };
  const PRC = {};
  function predPer(e, k) {
    const key = e.id + ":" + k; if (key in PRC) return PRC[key];
    const TO = teamOdds();
    return (PRC[key] = Math.max(0, expertScore(e, k + 1, TO) - (k ? expertScore(e, k, TO) : 0)));
  }
  // Expected minutes in a gameweek: chance of starting × minutes when he starts, plus cameo minutes.
  function predMins(e, k) {
    const g = gwNext + k, fx = teamFx[e.team][g] || []; if (!fx.length) return 0;
    const mp = minutesProfile(e);
    const start = k === 0 ? mp.pStart : mp.rStart * availFor(e, g, k), cameo = k === 0 ? mp.pCameo : Math.max(0, mp.pPlay - mp.pStart) * (availFor(e, g, k) > 0 ? 1 : 0);
    return Math.round((start * mp.xMinsIfStart + cameo * 20) * fx.length);
  }
  async function renderPredict() {
    const app = $("#app");
    app.innerHTML = `<section class="view"><div class="panel-head"><h2>Player predictions</h2></div><p class="empty">Working out every player's expected points…</p></section>`;
    try { await ensureFA([]); await loadOfficial(); } catch (e) { /* season data used */ }
    if (view !== "predict") return;
    Object.keys(PRC).forEach((k) => delete PRC[k]);
    const maxG = Math.min(38, gwNext + 9);
    if (PR.g0 == null || PR.g0 < gwNext) { PR.g0 = gwNext; PR.g1 = Math.min(maxG, gwNext + 3); }
    const prices = Object.values(E).map((e) => e.now_cost), pMin = Math.min(...prices), pMax = Math.max(...prices);
    if (PR.p0 == null) { PR.p0 = pMin; PR.p1 = pMax; }
    app.innerHTML = `<section class="view">
      <div class="panel-head"><h2>Player predictions</h2><div class="seg pr-mode" role="group" aria-label="View"><button data-prmode="list" aria-pressed="${PCX.mode === "list"}">All players</button><button data-prmode="compare" aria-pressed="${PCX.mode === "compare"}">Compare two players</button></div></div>
      <div id="prCompare" class="pc-wrap" ${PCX.mode === "compare" ? "" : "hidden"}></div>
      <div id="prListView" ${PCX.mode === "compare" ? "hidden" : ""}>
      <div class="panel pr-filters">
        <div class="pr-row">
          <label class="pr-search"><span class="k">Search</span><input type="search" id="prQ" placeholder="Search by player or team" value="${esc(PR.q)}"></label>
          <div class="seg pr-pos" role="group" aria-label="Position">${[[0, "All"], [1, "GK"], [2, "DEF"], [3, "MID"], [4, "FWD"]].map(([v, l]) => `<button data-prpos="${v}" aria-pressed="${v === PR.pos}">${l}</button>`).join("")}</div>
        </div>
        <div class="pr-row">
          <div class="pr-slider"><div class="pr-sh"><span class="k">GW range</span><button class="btn sm" id="prNext">Next GW</button></div>
            <div class="dual"><span class="pill acc" id="prG0">GW${PR.g0}</span><div class="dual-track"><input type="range" id="prGa" min="${gwNext}" max="${maxG}" step="1" value="${PR.g0}" aria-label="First gameweek"><input type="range" id="prGb" min="${gwNext}" max="${maxG}" step="1" value="${PR.g1}" aria-label="Last gameweek"></div><span class="pill acc" id="prG1">GW${PR.g1}</span></div></div>
          <div class="pr-slider"><div class="pr-sh"><span class="k">Price</span></div>
            <div class="dual"><span class="pill acc" id="prP0">£${price(PR.p0)}m</span><div class="dual-track"><input type="range" id="prPa" min="${pMin}" max="${pMax}" step="1" value="${PR.p0}" aria-label="Minimum price"><input type="range" id="prPb" min="${pMin}" max="${pMax}" step="1" value="${PR.p1}" aria-label="Maximum price"></div><span class="pill acc" id="prP1">£${price(PR.p1)}m</span></div></div>
          <label class="pr-sort"><span class="k">Sort by</span><select id="prSort">${[["pred", "Predicted points"], ["pps", "Points per start"], ["ownD", "Ownership (high to low)"], ["ownA", "Ownership (low to high)"], ["t10D", "Top-10 ownership (high to low)"], ["t10A", "Top-10 ownership (low to high)"], ["priceD", "Price (high to low)"], ["priceA", "Price (low to high)"], ["value", "Predicted points per £m"]].map(([v, l]) => `<option value="${v}" ${v === PR.sort ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        </div>
      </div>
      <div class="fdr-key pr-key"><span class="note">Fixture difficulty:</span>${[1, 2, 3, 4, 5].map((d) => `<span class="fdr${d}">${d}</span>`).join("")}<span class="note">easiest → hardest</span></div>
      <div id="prList"></div>
      <p class="note">Predicted points are the site's minutes-adjusted expected points (xP): appearance, goals, assists, clean sheets, penalties, bonus and defensive contributions under this season's rules, using bookmaker odds for GW${gwNext} and fixture difficulty after that, with injuries, bans, rotation and news. Each tile shows xP, the opponent and expected minutes, coloured by FPL's fixture difficulty (FDR): dark green easiest, through grey, to dark red hardest. Pts / start is this season's points per start. Ownership is FPL's overall ownership; Top 10 own is how many of the 10 highest-ranked managers in ${esc(D.league.name)} (excluding you) have him in their current squad (tap or hover to see who); ★ marks your players. <span class="lab lab-proj">Projection</span></p>
      </div>
      ${freshness()}
    </section>`;
    app.querySelectorAll("[data-prmode]").forEach((b) => b.addEventListener("click", () => { PCX.mode = b.dataset.prmode; app.querySelectorAll("[data-prmode]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.prmode === PCX.mode))); $("#prCompare").hidden = PCX.mode !== "compare"; $("#prListView").hidden = PCX.mode === "compare"; if (PCX.mode === "compare") drawPredCompare(); }));
    if (PCX.mode === "compare") drawPredCompare();
    const redraw = () => { PR.shown = 30; drawPredList(); };
    app.querySelectorAll("[data-prpos]").forEach((b) => b.addEventListener("click", () => { PR.pos = +b.dataset.prpos; app.querySelectorAll("[data-prpos]").forEach((x) => x.setAttribute("aria-pressed", String(+x.dataset.prpos === PR.pos))); redraw(); }));
    $("#prQ").addEventListener("input", debounce(() => { PR.q = $("#prQ").value; redraw(); }, 200));
    $("#prSort").addEventListener("change", (ev) => { PR.sort = ev.target.value; redraw(); });
    const dual = (a, b, set, lab) => {
      const A = $(a), B = $(b);
      const fill = () => { const lo = +A.min, hi = +A.max, f = (v) => ((v - lo) / Math.max(1, hi - lo)) * 100; A.parentNode.style.setProperty("--a", f(+A.value) + "%"); A.parentNode.style.setProperty("--b", f(+B.value) + "%"); };
      const upd = (final) => { let x = +A.value, y = +B.value; if (x > y) { if (document.activeElement === A) A.value = x = y; else B.value = y = x; } set(x, y); lab(x, y); fill(); if (final) redraw(); };
      fill();
      [A, B].forEach((el) => { el.addEventListener("input", () => upd(false)); el.addEventListener("change", () => upd(true)); });
    };
    dual("#prGa", "#prGb", (x, y) => { PR.g0 = x; PR.g1 = y; }, (x, y) => { $("#prG0").textContent = `GW${x}`; $("#prG1").textContent = `GW${y}`; });
    dual("#prPa", "#prPb", (x, y) => { PR.p0 = x; PR.p1 = y; }, (x, y) => { $("#prP0").textContent = `£${price(x)}m`; $("#prP1").textContent = `£${price(y)}m`; });
    $("#prNext").addEventListener("click", () => { PR.g0 = PR.g1 = gwNext; $("#prGa").value = $("#prGb").value = gwNext; $("#prGa").parentNode.style.setProperty("--a", "0%"); $("#prGa").parentNode.style.setProperty("--b", "0%"); $("#prG0").textContent = $("#prG1").textContent = `GW${gwNext}`; redraw(); });
    drawPredList();
  }
  // ---------- Player predictions: compare two players (filters for gametime, gameweeks, venue, season) ----------
  const PCX = { mode: "list", a: null, b: null, clubA: null, clubB: null, per: "start", g0: 1, g1: null, venue: "all", season: "cur", hist: {} };
  async function pcHist(id) {
    if (PCX.hist[id]) return PCX.hist[id];
    try { const j = await api(`element-summary/${id}/`); return (PCX.hist[id] = { h: j.history || [], past: j.history_past || [] }); } catch (e) { return (PCX.hist[id] = { h: [], past: [] }); }
  }
  // Totals over the chosen matches. xPts: what each match's underlying numbers were worth.
  function pcStats(e, H) {
    const n = (v) => +v || 0;
    if (PCX.season !== "cur") {
      const s = H.past.find((x) => x.season_name === PCX.season); if (!s) return null;
      const starts = n(s.starts), mins = n(s.minutes), apps = mins > 0 ? Math.max(starts, Math.round(mins / 70)) : 0;
      return { pts: n(s.total_points), goals: n(s.goals_scored), assists: n(s.assists), xg: n(s.expected_goals), xa: n(s.expected_assists), xgc: n(s.expected_goals_conceded), cs: n(s.clean_sheets), dc: n(s.defensive_contribution), starts, apps, mins, xpts: null, season: true };
    }
    const rows = H.h.filter((x) => x.round >= PCX.g0 && x.round <= PCX.g1 && (PCX.venue === "all" || (PCX.venue === "home") === !!x.was_home));
    const t = { pts: 0, goals: 0, assists: 0, xg: 0, xa: 0, xgc: 0, cs: 0, dc: 0, starts: 0, apps: 0, mins: 0, xpts: 0, saves: 0 };
    rows.forEach((x) => { t.pts += n(x.total_points); t.goals += n(x.goals_scored); t.assists += n(x.assists); t.xg += n(x.expected_goals); t.xa += n(x.expected_assists); t.xgc += n(x.expected_goals_conceded); t.cs += n(x.clean_sheets); t.dc += n(x.defensive_contribution); t.starts += n(x.starts); t.apps += x.minutes > 0 ? 1 : 0; t.mins += n(x.minutes); t.saves += n(x.saves);
      if (x.minutes > 0) t.xpts += deservedPts(e.element_type, [x.minutes, 0, n(x.expected_goals), n(x.expected_assists), n(x.expected_goals_conceded), n(x.saves), n(x.bonus), n(x.defensive_contribution)]); });
    return t;
  }
  const pcDiv = (t) => (PCX.per === "start" ? t.starts : PCX.per === "app" ? t.apps : t.mins / 90);
  function pcPicker(side) {
    const id = PCX[side], club = PCX["club" + side.toUpperCase()] ?? (id ? String(E[id].team) : "mine");
    const list = club === "mine" ? baseSquad().map((p) => E[p[0]]).filter(Boolean) : Object.values(E).filter((e) => String(e.team) === String(club));
    const POSL = { 1: "Goalkeepers", 2: "Defenders", 3: "Midfielders", 4: "Forwards" };
    return `<div class="pc-pick"><span class="k">Add a player</span>
      <select data-pcclub="${side}" aria-label="Club"><option value="mine" ${club === "mine" ? "selected" : ""}>Your squad</option>${[...D.teams].sort((x, y) => x.name.localeCompare(y.name)).map((t) => `<option value="${t.id}" ${String(t.id) === String(club) ? "selected" : ""}>${esc(t.name)}</option>`).join("")}</select>
      <select data-pcp="${side}" aria-label="Player">${[1, 2, 3, 4].map((t) => { const g = list.filter((e) => e.element_type === t).sort((a, b) => b.total_points - a.total_points); return g.length ? `<optgroup label="${POSL[t]}">${g.map((e) => `<option value="${e.id}" ${e.id === id ? "selected" : ""}>${esc(e.web_name)}${club === "mine" ? ` (${tShort(e.team)})` : ""} · £${price(e.now_cost)}m</option>`).join("")}</optgroup>` : ""; }).join("")}</select>
      <span class="pc-chip ${side}"><i></i>${id ? `${kitImg(E[id], 24)}${esc(E[id].web_name)}` : "–"}</span></div>`;
  }
  const kitImg = (e, s = 28) => (T[e.team]?.code != null ? `<img src="kit/${T[e.team].code}${e.element_type === 1 ? "_1" : ""}.png" alt="" width="${s}" height="${s}" decoding="async" onerror="this.remove()">` : "");
  async function drawPredCompare() {
    const box = $("#prCompare"); if (!box) return;
    if ((!PCX.a || !PCX.b) && !GWE.eng && D.source === "live") { box.innerHTML = `<p class="empty">Loading your plan…</p>`; try { await loadOfficial(); GWE.eng = await gwEngine(); } catch (e) { /* fall back below */ } if (!document.body.contains(box)) return; }
    if (!PCX.a || !E[PCX.a] || !PCX.b || !E[PCX.b]) {
      const pl = GWE.eng && GWE.eng.adv.find((x) => x.act && x.act.a === "xfer");
      PCX.a = pl ? pl.act.out : baseSquad()[1] ? baseSquad()[1][0] : Object.values(E)[0].id;
      PCX.b = pl ? pl.act.inn : Object.values(E).filter((e) => e.element_type === E[PCX.a].element_type && e.id !== PCX.a).sort((x, y) => y.total_points - x.total_points)[0].id;
    }
    if (PCX.g1 == null) PCX.g1 = gwCur;
    box.innerHTML = `<p class="empty">Loading both players' match histories…</p>`;
    const [A, B] = [E[PCX.a], E[PCX.b]], [HA, HB] = await Promise.all([pcHist(A.id), pcHist(B.id)]);
    if (!document.body.contains(box)) return;
    const seasons = [...new Set([...HA.past, ...HB.past].map((x) => x.season_name))].sort().reverse();
    const curName = (() => { const y = new Date(D.events[0].deadline).getFullYear(); return `${y}/${String(y + 1).slice(2)}`; })();
    const sA = pcStats(A, HA), sB = pcStats(B, HB), hist = PCX.season === "cur";
    const posName = { 1: "GK", 2: "DEF", 3: "MID", 4: "FWD" }[A.element_type];
    // predicted points, next 5
    const N = Math.min(5, 39 - gwNext), PA = [...Array(N)].map((_, k) => predPer(A, k)), PB = [...Array(N)].map((_, k) => predPer(B, k));
    const W = 640, H = 230, L = 30, R = 14, Tp = 16, Bt = 30, x = (i) => L + ((W - L - R) / N) * (i + 0.5);
    const top = Math.max(4, Math.ceil(Math.max(...PA, ...PB) + 0.5)), y = (v) => Tp + (1 - v / top) * (H - Tp - Bt);
    let svg = ""; for (let v = 0; v <= top; v += top > 8 ? 2 : 1) svg += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
    for (let i = 0; i < N; i++) svg += `<rect x="${x(i) - 28}" y="${Tp}" width="56" height="${H - Tp - Bt}" rx="6" class="pc-band"/><text class="ax" x="${x(i)}" y="${H - 10}" text-anchor="middle">GW${gwNext + i}</text>`;
    const path = (P) => P.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
    svg += `<path d="${path(PB)}" class="riv"/><path d="${path(PA)}" class="mine"/>` + PB.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="5" class="dot-them"><title>${esc(B.web_name)} GW${gwNext + i}: ${v.toFixed(1)}</title></circle>`).join("") + PA.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="5" class="dot-me"><title>${esc(A.web_name)} GW${gwNext + i}: ${v.toFixed(1)}</title></circle>`).join("");
    // upcoming fixtures (6)
    const tiles = (e) => { let h = ""; for (let k = 0; k < 6 && gwNext + k <= 38; k++) { const l = teamFx[e.team][gwNext + k] || []; h += l.length ? `<span class="fx-t fdr${Math.max(...l.map((f) => f.fdr))}"><b>${predPer(e, k).toFixed(1)}</b><small>${l.map((f) => `${tShort(f.opp).toUpperCase()} (${f.home ? "H" : "A"})`).join(" + ")}</small></span>` : `<span class="fx-t fdr0"><b>0.0</b><small>Blank</small></span>`; } return h; };
    // radar (per 90 over the chosen matches, against the position's season spread)
    const t = A.element_type, defLike = t <= 2;
    const axes = defLike ? [["Points", (s) => s.pts], ["Clean sheets", (s) => s.cs], ["Def con", (s) => s.dc], ["xPts", (s) => s.xpts], ["xG", (s) => s.xg], ["xGC (low)", (s) => -s.xgc]]
      : [["Points", (s) => s.pts], ["Goals", (s) => s.goals], ["xG", (s) => s.xg], ["xPts", (s) => s.xpts], ["xA", (s) => s.xa], ["Assists", (s) => s.assists]];
    const per90 = (s, f) => (s && s.mins ? (f(s) / s.mins) * 90 : 0);
    const poolS = (e) => ({ pts: e.total_points, cs: e.clean_sheets, dc: +e.defensive_contribution || 0, xpts: (() => { const g = e.minutes / 90; return g > 0 ? deservedPts(e.element_type, [90, 0, (+e.expected_goals || 0) / g, (+e.expected_assists || 0) / g, (+e.expected_goals_conceded || 0) / g, +e.saves_per_90 || 0, e.bonus / g, (+e.defensive_contribution || 0) / g]) * g : 0; })(), xg: +e.expected_goals || 0, xgc: +e.expected_goals_conceded || 0, goals: e.goals_scored, xa: +e.expected_assists || 0, assists: e.assists, mins: e.minutes });
    const pool = Object.values(E).filter((e) => e.element_type === t && e.minutes >= 450).map(poolS);
    const q = (arr, p) => arr[Math.min(arr.length - 1, Math.max(0, Math.round(p * (arr.length - 1))))];
    const norm = (s, k) => { const vals = pool.map((p) => per90(p, axes[k][1])).sort((a, b) => a - b); const lo = q(vals, 0.05), hi = q(vals, 0.95); return Math.max(0.04, Math.min(1, (per90(s, axes[k][1]) - lo) / ((hi - lo) || 1))); };
    const RW = 360, cx = RW / 2, cy = 165, rad = 115, K = axes.length, pt = (k, r) => [cx + r * Math.sin((2 * Math.PI * k) / K), cy - r * Math.cos((2 * Math.PI * k) / K)];
    let rs = ""; [0.25, 0.5, 0.75, 1].forEach((f) => (rs += `<polygon class="grid" fill="none" points="${axes.map((_, k) => pt(k, rad * f).join(",")).join(" ")}"/>`));
    axes.forEach(([l], k) => { const [px, py] = pt(k, rad), [lx, ly] = pt(k, rad + 18); rs += `<line class="grid" x1="${cx}" y1="${cy}" x2="${px}" y2="${py}"/><text class="ax" x="${lx}" y="${ly + 4}" text-anchor="${Math.abs(lx - cx) < 4 ? "middle" : lx > cx ? "start" : "end"}">${l}</text>`; });
    const poly = (s, cls, dot) => { if (!s || !s.mins) return ""; const ps = axes.map((_, k) => pt(k, rad * norm(s, k))); return `<polygon class="${cls}" points="${ps.map((p) => p.join(",")).join(" ")}"/>` + ps.map((p) => `<circle class="${dot}" cx="${p[0]}" cy="${p[1]}" r="3.5"/>`).join(""); };
    rs += poly(sB, "rad-b", "dot-them") + poly(sA, "rad-a", "dot-me");
    // head to head
    const fmtN = (v, d) => (v == null ? "–" : d ? (+v).toFixed(d) : fmt(v));
    const rowsT = [["Points", "pts", 0], ["Goals", "goals", 0], ["xG", "xg", 1], ["xPts", "xpts", 1], ["xA", "xa", 1], ["Assists", "assists", 0], ...(defLike ? [["Clean sheets", "cs", 0], ["Def con", "dc", 0], ["xGC", "xgc", 1, true]] : []), [PCX.per === "start" ? "Starts" : PCX.per === "app" ? "Appearances" : "Minutes", PCX.per === "start" ? "starts" : PCX.per === "app" ? "apps" : "mins", 0]];
    const win = (a, b, low) => (a == null || b == null || a === b ? "" : (a > b) !== !!low ? "a" : "b");
    const perL = PCX.per === "start" ? "Per start" : PCX.per === "app" ? "Per appearance" : "Per 90 minutes";
    const bars = rowsT.slice(0, defLike ? 9 : 6).map(([l, k, , low]) => { const a = sA && sA[k] != null && pcDiv(sA) ? sA[k] / pcDiv(sA) : null, b = sB && sB[k] != null && pcDiv(sB) ? sB[k] / pcDiv(sB) : null; const m = Math.max(a || 0, b || 0) || 1; return `<div class="db-row"><span class="db-l">${l}</span><span class="db-v">${a == null ? "–" : a.toFixed(2)}</span><span class="db-bar a"><i style="width:${((a || 0) / m) * 100}%"></i></span><span class="db-bar b"><i style="width:${((b || 0) / m) * 100}%"></i></span><span class="db-v r">${b == null ? "–" : b.toFixed(2)}</span></div>`; }).join("");
    const nm = (e, cls) => `<span class="cmp-nm"><i class="${cls}"></i>${kitImg(e)}<span>${esc(e.web_name)}<small>${POSN(e)} · ${tShort(e.team)} · £${price(e.now_cost)}m</small></span></span>`;
    const maxG = gwCur;
    box.innerHTML = `
      <div class="pc-picks">${pcPicker("a")}<span class="pc-vs">vs.</span>${pcPicker("b")}</div>
      <div class="cmp-card pc-filters"><h3>Filters</h3>
        <div class="pc-frow"><label><span class="k">Gametime</span><select id="pcPer"><option value="start" ${PCX.per === "start" ? "selected" : ""}>Per Start</option><option value="app" ${PCX.per === "app" ? "selected" : ""}>Per Appearance</option><option value="90" ${PCX.per === "90" ? "selected" : ""}>Per 90 minutes</option></select></label></div>
        <div class="pc-frow"><span class="k">Gameweeks</span><div class="dual ${hist ? "" : "off"}"><span class="pill acc" id="pcG0">GW${PCX.g0}</span><div class="dual-track"><input type="range" id="pcGa" min="1" max="${maxG}" value="${PCX.g0}" ${hist ? "" : "disabled"} aria-label="First gameweek"><input type="range" id="pcGb" min="1" max="${maxG}" value="${PCX.g1}" ${hist ? "" : "disabled"} aria-label="Last gameweek"></div><span class="pill acc" id="pcG1">GW${PCX.g1}</span></div></div>
        <div class="pc-frow two"><label><span class="k">Venue</span><select id="pcVenue" ${hist ? "" : "disabled"}><option value="all">All</option><option value="home" ${PCX.venue === "home" ? "selected" : ""}>Home</option><option value="away" ${PCX.venue === "away" ? "selected" : ""}>Away</option></select></label>
          <label><span class="k">Season</span><select id="pcSeason"><option value="cur">${curName}</option>${seasons.map((s) => `<option value="${esc(s)}" ${PCX.season === s ? "selected" : ""}>${esc(s)}</option>`).join("")}</select></label></div>
        ${hist ? "" : `<p class="note">Earlier seasons only have season totals in FPL's data, so gameweeks and venue don't apply and xPts isn't available.</p>`}
        <div class="legend" style="justify-content:center"><span><i style="background:var(--s-me)"></i>${esc(A.web_name)}</span><span><i style="background:var(--s-them)"></i>${esc(B.web_name)}</span></div></div>
      <div class="cmp-card"><h3>Predicted points</h3><div class="legend"><span><i style="background:var(--s-me)"></i>${esc(A.web_name)}: ${PA.reduce((s, v) => s + v, 0).toFixed(1)}</span><span><i style="background:var(--s-them)"></i>${esc(B.web_name)}: ${PB.reduce((s, v) => s + v, 0).toFixed(1)}</span></div>
        <div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Predicted points, next ${N} gameweeks">${svg}</svg></div></div>
      <div class="cmp-card"><h3>Upcoming fixtures</h3><div class="fx-rows"><div class="fx-row"><span class="fx-who a">${nm(A, "sw-me")}</span><div class="fx-tiles pc6">${tiles(A)}</div></div><div class="fx-row"><span class="fx-who b">${nm(B, "sw-them")}</span><div class="fx-tiles pc6">${tiles(B)}</div></div></div>
        <p class="note">Predicted points and opponent, coloured by FDR.</p></div>
      <div class="cmp-card"><h3>Player profile</h3><div class="chart radar"><svg viewBox="-60 0 ${RW + 120} 330" role="img" aria-label="Player profile">${rs}</svg></div>
        <div class="legend" style="justify-content:center"><span><i style="background:var(--s-me)"></i>${esc(A.web_name)}</span><span><i style="background:var(--s-them)"></i>${esc(B.web_name)}</span></div>
        <p class="note">Each axis runs from a bottom-of-the-pack ${posName} to an elite one (5th to 95th percentile this season, per 90 minutes), using the selected ${hist ? "gameweeks" : "season"} for these two.</p></div>
      <div class="grid-2 pc-h2h"><div class="cmp-card"><h3>Head-to-head (Total)</h3><div class="tbl-wrap"><table class="cmp-tot"><thead><tr><th></th><th class="n"><span class="sw-me"></span> ${esc(A.web_name)}</th><th class="n"><span class="sw-them"></span> ${esc(B.web_name)}</th></tr></thead><tbody>
          ${rowsT.map(([l, k, d, low]) => { const a = sA ? sA[k] : null, b = sB ? sB[k] : null, w = win(a, b, low); return `<tr><td>${l}</td><td class="n ${w === "a" ? "win" : ""}">${fmtN(a, d)}</td><td class="n ${w === "b" ? "win" : ""}">${fmtN(b, d)}</td></tr>`; }).join("")}</tbody></table></div></div>
        <div class="cmp-card"><h3>Head-to-head (${perL})</h3>${hist && ((sA && sA.mins < 270) || (sB && sB.mins < 270)) ? `<p class="note down">Small sample: ${[[A, sA], [B, sB]].filter(([, s]) => s && s.mins < 270).map(([e, s]) => `${esc(e.web_name)} played ${s.mins}'`).join(" and ")} in these games, so rates can look extreme. Widen the gameweeks or venue.</p>` : ""}<div class="db-head"><span></span>${nm(A, "sw-me")}${nm(B, "sw-them")}</div><div class="db">${bars}</div>
          <p class="note">xPts is what each match's underlying numbers (minutes, xG, xA, xG conceded, defensive actions, saves, bonus) were worth in FPL points. <span class="lab lab-proj">Projection</span></p></div></div>`;
    // wiring
    box.querySelectorAll("[data-pcclub]").forEach((s) => s.addEventListener("change", () => { const side = s.dataset.pcclub; PCX["club" + side.toUpperCase()] = s.value; const list = s.value === "mine" ? baseSquad().map((p) => E[p[0]]) : Object.values(E).filter((e) => String(e.team) === s.value); const other = E[PCX[side === "a" ? "b" : "a"]]; const pick = list.filter((e) => e.element_type === other.element_type).sort((x, y) => y.total_points - x.total_points)[0] || list.sort((x, y) => y.total_points - x.total_points)[0]; if (pick) PCX[side] = pick.id; drawPredCompare(); }));
    box.querySelectorAll("[data-pcp]").forEach((s) => s.addEventListener("change", () => { PCX[s.dataset.pcp] = +s.value; drawPredCompare(); }));
    $("#pcPer").addEventListener("change", (ev) => { PCX.per = ev.target.value; drawPredCompare(); });
    $("#pcVenue").addEventListener("change", (ev) => { PCX.venue = ev.target.value; drawPredCompare(); });
    $("#pcSeason").addEventListener("change", (ev) => { PCX.season = ev.target.value; drawPredCompare(); });
    const Ga = $("#pcGa"), Gb = $("#pcGb");
    const fill = () => { const lo = +Ga.min, hi = +Ga.max, f = (v) => ((v - lo) / Math.max(1, hi - lo)) * 100; Ga.parentNode.style.setProperty("--a", f(+Ga.value) + "%"); Ga.parentNode.style.setProperty("--b", f(+Gb.value) + "%"); };
    const upd = (final) => { let a = +Ga.value, b = +Gb.value; if (a > b) { if (document.activeElement === Ga) Ga.value = a = b; else Gb.value = b = a; } PCX.g0 = a; PCX.g1 = b; $("#pcG0").textContent = `GW${a}`; $("#pcG1").textContent = `GW${b}`; fill(); if (final) drawPredCompare(); };
    [Ga, Gb].forEach((el) => { el.addEventListener("input", () => upd(false)); el.addEventListener("change", () => upd(true)); });
    fill();
  }

  function drawPredList() {
    const box = $("#prList"); if (!box) return;
    const q = PR.q.trim().toLowerCase(), mine = new Set(baseSquad().map((p) => p[0]));
    // Top-10 ownership in your mini-league (current squads; the 10 highest-ranked managers other than you)
    const t10 = top10Rivals(), t10own = {};
    t10.forEach((x) => squadOf(x.m).forEach((p) => (t10own[p[0]] = t10own[p[0]] || []).push(String(x.player_name || "").split(" ")[0])));
    const ks = []; for (let g = PR.g0; g <= PR.g1; g++) ks.push(g - gwNext);
    const list = Object.values(E).filter((e) => (!PR.pos || e.element_type === PR.pos) && e.now_cost >= PR.p0 && e.now_cost <= PR.p1
      && (!q || `${e.web_name} ${e.first_name} ${e.second_name} ${T[e.team]?.name} ${T[e.team]?.short}`.toLowerCase().includes(q))
      && (e.minutes > 0 || q || e.status === "a" && e.chance_of_playing_next_round !== 0 && e.now_cost >= 50));
    const pred = (e) => ks.reduce((a, k) => a + predPer(e, k), 0);
    const pps = (e) => (e.starts ? e.total_points / e.starts : 0);
    const key = { pred: (e) => -pred(e), pps: (e) => -pps(e), ownD: (e) => -(+e.selected_by_percent || 0), t10D: (e) => -((t10own[e.id] || []).length), t10A: (e) => (t10own[e.id] || []).length, ownA: (e) => +e.selected_by_percent || 0, priceD: (e) => -e.now_cost, priceA: (e) => e.now_cost, value: (e) => -pred(e) / (e.now_cost / 10) }[PR.sort];
    const sorted = list.map((e) => ({ e, k: key(e) })).sort((a, b) => a.k - b.k || b.e.total_points - a.e.total_points).map((x) => x.e);
    const show = sorted.slice(0, PR.shown);
    box.innerHTML = `<p class="note pr-count">${sorted.length} player${sorted.length === 1 ? "" : "s"} · GW${PR.g0}${PR.g1 > PR.g0 ? `–${PR.g1}` : ""} · £${price(PR.p0)}m–£${price(PR.p1)}m</p>` + (show.length ? `<div class="cmpct" data-cl="Predicted">` + show.map((e) => {
      const code = T[e.team]?.code, tot = pred(e);
      return `<div class="pr-card ${mine.has(e.id) ? "mine" : ""}" data-cid="${e.id}" data-cv="${tot.toFixed(1)}">
        <div class="pr-who" data-pid="${e.id}">${code != null ? `<img src="kit/${code}${e.element_type === 1 ? "_1" : ""}.png" alt="" width="44" height="44" loading="lazy" onerror="this.remove()">` : ""}<span><strong>${esc(e.web_name)}${mine.has(e.id) ? ' <span class="star" title="In your team">★</span>' : ""}${noteOf(e.id) ? ` <span class="pill acc" title="${esc(noteTxt(e.id))}">✎ Note</span>` : ""}${availability(e) < 1 ? ` <span class="flag-i ${availability(e) === 0 ? "out" : ""}" title="${esc(e.news)}">!</span>` : ""}</strong><small>${esc(T[e.team]?.name)} · ${({ 1: "Goalkeeper", 2: "Defender", 3: "Midfielder", 4: "Forward" })[e.element_type]}</small></span></div>
        <div class="pr-stat"><span class="k">Price</span><strong>£${price(e.now_cost)}m</strong></div>
        <div class="pr-stat"><span class="k">Ownership</span><strong>${(+e.selected_by_percent || 0).toFixed(1)}%</strong></div>
        <div class="pr-stat" title="${(t10own[e.id] || []).length ? "Owned by " + esc((t10own[e.id] || []).join(", ")) : "None of the top 10 own him"}"><span class="k">Top 10 own</span><strong class="${(t10own[e.id] || []).length >= 5 ? "" : (t10own[e.id] || []).length === 0 ? "note" : ""}">${(t10own[e.id] || []).length}/${t10.length}</strong></div>
        <div class="pr-stat"><span class="k">Pts / start</span><strong>${pps(e).toFixed(1)}</strong></div>
        <div class="pr-stat pr-tot"><span class="k">Predicted</span><strong>${tot.toFixed(1)}</strong></div>
        <div class="pr-gws" style="--n:${ks.length}">${ks.map((k) => { const g = gwNext + k, fx = teamFx[e.team][g] || [], v = predPer(e, k); return `<div class="pr-gw"><span class="pr-gl">GW ${g}</span>${fx.length ? `<span class="pr-t fdr${Math.max(...fx.map((f) => f.fdr))}" title="GW${g}: ${fx.map((f) => `${fxLabel(f)}, FDR ${f.fdr}`).join("; ")}"><b>${v.toFixed(1)}</b><small>${fx.map((f) => `${tShort(f.opp).toUpperCase()}(${f.home ? "H" : "A"})`).join(" ")}</small><small>${predMins(e, k)}'</small></span>` : `<span class="pr-t x-bl"><b>0.0</b><small>Blank</small></span>`}</div>`; }).join("")}</div>
      </div>`;
    }).join("") + `</div>` : `<p class="empty">No players match these filters.</p>`) + (sorted.length > show.length ? `<div class="controls pr-more"><button class="btn" id="prMore">Show ${Math.min(30, sorted.length - show.length)} more</button></div>` : "");
    $("#prMore")?.addEventListener("click", () => { PR.shown += 30; drawPredList(); });
  }

  // ---- Players to target: a points model built from FPL's scoring rules ----
  // Per match: appearance (2 for 60+ mins), goals x position goal points plus assists x 3 (from xG/xA per 90,
  // scaled by fixture or bookmaker odds), clean sheet chance (team xG conceded, scaled by fixture or odds),
  // defensive contribution points (chance of 10+ actions for defenders, 12+ for midfielders and forwards),
  // saves for keepers, bonus rate, minus goals conceded. Then minutes share, availability, bans and
  // returning rivals. Ranked on 60% this model and 40% form-based projection.
  const poisAtLeast = (l, k) => { let p = Math.exp(-l), c = p; for (let i = 1; i < k; i++) { p *= l / i; c += p; } return Math.max(0, 1 - c); };
  const DEF_MULT = { 1: 0.7, 2: 0.85, 3: 1, 4: 1.2, 5: 1.4 };
  const SCORE = { 1: { g: 10, cs: 4 }, 2: { g: 6, cs: 4 }, 3: { g: 5, cs: 1 }, 4: { g: 4, cs: 0 } };
  // Regression to the mean: per-90 rates from a few hundred minutes are noisy, so they're pulled towards the
  // position's average for regular starters, weighted by minutes (a 900-minute prior). Points per game is
  // treated the same way, by games played.
  const PMEAN = {};
  function posMean(t) {
    if (PMEAN[t]) return PMEAN[t];
    const reg = Object.values(E).filter((e) => e.element_type === t && e.minutes >= 450);
    const m = (k) => { const tot = reg.reduce((a, e) => a + (+e[k] || 0), 0), mins = reg.reduce((a, e) => a + e.minutes, 0); return mins ? (tot / mins) * 90 : 0; };
    return (PMEAN[t] = { xg: m("expected_goals"), xa: m("expected_assists"), bonus: m("bonus"), ppg: reg.length ? reg.reduce((a, e) => a + (+e.points_per_game || 0), 0) / reg.length : 3 });
  }
  const shrink = (own, mean, w) => w * own + (1 - w) * mean;
  const POINT_COMPONENTS_LIVE = false;
  const pointComponentsOverride = new URLSearchParams(location.search).get("point-components");
  const POINT_COMPONENTS_ENABLED = pointComponentsOverride === "1" || (pointComponentsOverride !== "0" && POINT_COMPONENTS_LIVE);
  const POINT_COMPONENT_PARTS = { saves: POINT_COMPONENTS_ENABLED, cards: POINT_COMPONENTS_ENABLED, assists: POINT_COMPONENTS_ENABLED };
  let pointRatesCache = null;
  function pointComponentRates() {
    if (pointRatesCache?.gw === gwNext && pointRatesCache.data === MXD) return pointRatesCache.rates;
    const rates = [null, ...Array.from({ length: 4 }, () => ({ xa: 0, assists: 0, minutes: 0, cards: 0 }))];
    for (const event of D.events) {
      if (!event.finished || event.id >= gwNext) continue;
      for (const [id, row] of Object.entries(OS.gw[event.id]?.els || {})) {
        const p = rates[E[id]?.element_type];
        if (!p) continue;
        p.xa += row[OI.XA] || 0;
        p.assists += row[OI.A] || 0;
        p.minutes += row[OI.M] || 0;
        p.cards += (row[OI.YC] || 0) + 3 * (row[OI.RC] || 0);
      }
    }
    pointRatesCache = { gw: gwNext, data: MXD, rates };
    return rates;
  }
  function expectedSavePoints(rate) {
    let mass = Math.exp(-rate), total = 0;
    for (let s = 1; s <= 60; s++) {
      mass *= rate / s;
      total += Math.floor(s / 3) * mass;
    }
    return total;
  }
  function modelPts(e, n, TO) {
    const t = e.element_type, S = SCORE[t];
    const PM = posMean(t), wM = e.minutes / (e.minutes + 900);
    // Opponent-adjusted (GW15): xG and xA per 90 divided by how easy the defences he faced were, xG conceded by how strong
    // the attacks were (sosA/sosD from modelTune, 1 until learned).
    const xg = shrink(+e.expected_goals_per_90 || 0, PM.xg, wM) / sosA(e), xa = shrink(+e.expected_assists_per_90 || 0, PM.xa, wM) / sosA(e), xgc = (+e.expected_goals_conceded_per_90 || 1.3) / sosD(e);
    const dc = +e.defensive_contribution_per_90 || 0, sv = +e.saves_per_90 || 0;
    const share = Math.min(1, minutesInfo(e).avg / 90);
    // Appearance and clean sheet points only come if he plays (60+ minutes for the second point and the clean sheet).
    // Before GW15 every player got them in full, so 57 back-up keepers who never play were projected 27 points a week.
    const mp = LAYER.noRisk ? null : minutesProfile(e), rPlay = mp ? mp.rPlay : 1, r60 = mp ? mp.r60 : 1;
    const bonus90 = shrink(e.minutes > 0 ? (e.bonus / e.minutes) * 90 : 0, PM.bonus, wM);
    const dcP = t === 1 ? 0 : poisAtLeast(dc, t === 2 ? 10 : 12);
    const rates = POINT_COMPONENT_PARTS.cards || POINT_COMPONENT_PARTS.assists ? pointComponentRates()[t] : null;
    const assistFactor = POINT_COMPONENT_PARTS.assists ? (rates.assists + 10) / (rates.xa + 10) : 1;
    const priorCards = rates?.minutes ? rates.cards * 90 / rates.minutes : 0;
    const cardPoints = POINT_COMPONENT_PARTS.cards && rates?.minutes
      ? ((+e.yellow_cards || 0) + 3 * (+e.red_cards || 0) + 10 * priorCards) / (e.minutes / 90 + 10) * share : 0;
    const saves = t === 1 ? (POINT_COMPONENT_PARTS.saves ? expectedSavePoints(sv * share) : sv / 3 * share) : 0;
    let tot = 0;
    for (let g = gwNext, i = 0; i < n && g <= 38; g++, i++) {
      let pts = 0;
      (teamFx[e.team][g] || []).forEach((f, k) => {
        const o = i === 0 && k === 0 ? TO[e.team] : null;
        const am = o ? oddsAttMult(e.team, o) : fxAttMult(f);
        const conceded = o ? -Math.log(Math.max(0.01, o.cs)) : xgc * fxDefMult(f);
        pts += rPlay + r60 + (xg * S.g + xa * 3 * assistFactor) * am * share + r60 * S.cs * Math.exp(-conceded) * (o ? 1 : csCal()) + 2 * dcP * share + saves - cardPoints + bonus90 * Math.sqrt(am) * share - (t <= 2 ? (conceded / 2) * 0.6 * share : 0);
      });
      tot += pts * availFor(e, g, i) * (1 - banMiss(e, i)) * compFactor(e, i);
    }
    return { total: tot, dcP };
  }
  async function renderTargets(squadIds, bank) {
    const box = $("#targets"); if (!box) return;
    let n = store.get("recN", 5); if (n !== 3 && n !== 5) n = 5;
    const mine = new Set(squadIds);
    try { await ensureFA([]); } catch (e) { /* fall back to season data */ }
    if (!document.body.contains(box)) return;
    const TO = teamOdds();
    const pool0 = (t) => Object.values(E).filter((e) => e.element_type === t && !mine.has(e.id) && isFit(e) && e.minutes >= 270);
    const pre = [1, 2, 3, 4].flatMap((t) => pool0(t).map((e) => [e.id, modelPts(e, n, TO).total]).sort((a, b) => b[1] - a[1]).slice(0, 14).map((x) => x[0]));
    try { await fetchSumm(pre); } catch (e) { /* season minutes used */ }
    if (!document.body.contains(box)) return;
    const pctl = {}; // percentile of a stat within the position (players with 450+ minutes)
    const rankIn = (t, key, v) => { const k = t + key; if (!pctl[k]) pctl[k] = Object.values(E).filter((e) => e.element_type === t && e.minutes >= 450).map((e) => +e[key] || 0).sort((a, b) => a - b); const arr = pctl[k]; let i = 0; while (i < arr.length && arr[i] <= v) i++; return arr.length ? i / arr.length : 0; };
    const maxSell = (t) => Math.max(0, ...squadIds.filter((id) => E[id].element_type === t).map((id) => sellPrice(id)));
    const POSNAME = { 1: "Goalkeepers", 2: "Defenders", 3: "Midfielders", 4: "Forwards" };
    const lead = [...members].sort((a, b) => a.rank - b.rank).find((x) => x.entry !== me);
    const leadOwns = new Set(squadOf(lead.m).map((p) => p[0]));
    const blocks = [1, 2, 3, 4].map((t) => {
      const list = pool0(t).filter((e) => minutesInfo(e).avg >= 60 && sevOf(risks(e, TO)) < 2)
        .map((e) => { const m = modelPts(e, n, TO); return { e, m: m.total, dcP: m.dcP, score: expertScore(e, n, TO), fdr: windowFdr(e.team, n) }; })
        .sort((a, b) => b.score - a.score).slice(0, 6);
      const budget = bank + maxSell(t);
      const rows = list.map((c) => {
        const e = c.e, why = [];
        if (c.fdr <= 2.6) why.push(`kind run (average FDR ${c.fdr.toFixed(1)})`);
        if (t >= 2) { const r = rankIn(t, "expected_goal_involvements_per_90", +e.expected_goal_involvements_per_90); if (r >= 0.8) why.push(`xGI ${(+e.expected_goal_involvements_per_90).toFixed(2)} per 90, top ${Math.max(1, Math.round((1 - r) * 100))}% of ${POSN(e)}s`); }
        if (t >= 2 && c.dcP >= 0.3) why.push(`earns defensive contribution points in about ${pct(c.dcP)} of games (${(+e.defensive_contribution_per_90).toFixed(1)} actions per 90)`);
        if (t === 1 && +e.saves_per_90 >= 3) why.push(`${(+e.saves_per_90).toFixed(1)} saves per 90`);
        if (t <= 2 && TO[e.team]) why.push(`${pct(TO[e.team].cs)} clean sheet chance in GW${gwNext}`);
        if (t >= 3 && TO[e.team] && TO[e.team].score >= 0.75) why.push(`${tShort(e.team)} ${pct(TO[e.team].score)} to score in GW${gwNext}`);
        why.push(`${(c.score / (e.now_cost / 10)).toFixed(1)} projected pts per £m`);
        const aff = e.now_cost <= budget;
        return `<tr data-pid="${e.id}" data-cv="${c.score.toFixed(1)}"><td><span class="mgr"><span>${esc(e.web_name)}${ycBadge(e)}</span><small>${tShort(e.team)} · £${price(e.now_cost)}m · ${e.selected_by_percent}% owned${leadOwns.has(e.id) ? ` · ${esc(firstName(lead))} owns` : ""}</small></span></td>
          <td>${fxStrip(e.team, gwNext, n)}</td><td class="n">${avgBadge(c.fdr)}</td>
          ${t === 1 ? `<td class="n note">–</td><td class="n note">–</td><td class="n note">–</td>` : `<td class="n">${(+e.expected_goals_per_90).toFixed(2)}</td><td class="n">${(+e.expected_assists_per_90).toFixed(2)}</td><td class="n"><strong>${(+e.expected_goal_involvements_per_90).toFixed(2)}</strong></td>`}
          <td class="n">${t === 1 ? (+e.saves_per_90).toFixed(1) : (+e.defensive_contribution_per_90).toFixed(1)}</td>
          <td class="n">${Math.round(minutesInfo(e).avg)}</td><td class="n"><strong>${c.score.toFixed(1)}</strong></td>
          <td class="why"><span class="pill ${aff ? "ok" : ""}">${aff ? "Affordable now" : `Needs £${price(e.now_cost - budget)}m more`}</span> ${why.slice(0, 3).join("; ")}.</td></tr>`;
      }).join("");
      return `<div class="tgt"><h3>${POSNAME[t]}</h3><div class="tbl-wrap cmpct" data-cl="Proj ${n} GW"><table class="fx-tbl cards-sm">
        <thead><tr><th>Player</th><th>Next ${n}</th><th class="n">Avg FDR</th><th class="n">xG/90</th><th class="n">xA/90</th><th class="n">xGI/90</th><th class="n">${t === 1 ? "Saves/90" : "Defcon/90"}</th><th class="n">Mins</th><th class="n">Proj ${n} GW</th><th>Why</th></tr></thead>
        <tbody>${rows || `<tr><td colspan="10" class="empty">No fit, nailed-on players found.</td></tr>`}</tbody></table></div></div>`;
    }).join("");
    box.innerHTML = `
      <div class="panel-head"><h2>Players to target</h2>
        <div class="controls"><span class="note">Fixtures over</span><div class="seg" role="group" aria-label="Fixture window">${[3, 5].map((v) => `<button data-recn="${v}" aria-pressed="${v === n}">Next ${v} GWs</button>`).join("")}</div></div></div>
      <p class="note">Players you don't own, ranked by projected points from fixtures, xG and xA per 90, defensive contributions, saves, clean sheet chances, bookmaker odds for GW${gwNext} and minutes. Only fit players averaging 60+ minutes with no injury, ban or returning-rival risk are listed. "Affordable now" means you could buy him by selling your priciest player in that position.</p>
      ${blocks}`;
    box.querySelectorAll("[data-recn]").forEach((b) => b.addEventListener("click", () => { store.set("recN", Number(b.dataset.recn)); renderTargets(squadIds, bank); }));
  }

  // Top-10 ownership of your (planned) squad, and the players they have that you don't, with next-gameweek projections.
  async function ensureFA(ids) {
    await loadNews();
    await loadNotes();
    if (FA.odds === undefined) FA.odds = await (oddsCache ? Promise.resolve(oddsCache) : fetch("api/odds", { cache: "no-store" }).then((r) => (r.ok && (r.headers.get("content-type") || "").includes("json") ? r.json() : null)).catch(() => null));
    if (FA.odds) oddsCache = FA.odds;
    await fetchSumm(FA.comp ? ids : [...ids, ...returneePool()]);
    if (!FA.comp) computeCompetition();
  }
  async function renderTop10(squadIds) {
    const box = $("#top10"); if (!box) return;
    const top = [...members].sort((a, b) => a.rank - b.rank).filter((x) => x.entry !== me).slice(0, members.find((x) => x.entry === me).rank <= 10 ? 9 : 10);
    const N = top.length;
    const owners = {}; top.forEach((x) => squadOf(x.m).forEach((p) => (owners[p[0]] = owners[p[0]] || []).push(x)));
    const mine = new Set(squadIds);
    const missing = Object.keys(owners).map(Number).filter((id) => !mine.has(id) && E[id]);
    try { await ensureFA([...squadIds, ...missing]); } catch (e) { /* projections fall back to season minutes */ }
    if (!document.body.contains(box)) return; // the planner re-rendered meanwhile
    const TO = teamOdds();
    const nf = (e) => { const f = nextFx(e.team); return f && f.gw === gwNext ? f.list.map((x) => `<span class="fdrc fdr${x.fdr}">${esc(tShort(x.opp))} (${x.home ? "H" : "A"})</span>`).join("") : '<span class="fdrc fdr0">Blank</span>'; };
    const pNext = (e) => proj(e, 1, TO).total;
    const bar = (n) => `<span class="obar"><i style="width:${(n / N) * 100}%"></i></span>`;
    const mineRows = squadIds.map((id) => ({ e: E[id], n: (owners[id] || []).length })).sort((a, b) => b.n - a.n || a.e.element_type - b.e.element_type);
    const overlap = top.reduce((a, x) => a + squadOf(x.m).filter((p) => mine.has(p[0])).length, 0) / (N || 1);
    const templ = Object.keys(owners).map(Number).filter((id) => owners[id].length / N >= 0.5);
    const templMine = templ.filter((id) => mine.has(id)).length;
    const miss = missing.map((id) => ({ e: E[id], who: owners[id], n: owners[id].length, p: pNext(E[id]) })).sort((a, b) => b.n - a.n || b.p - a.p);
    const showAll = store.get("top10all", false);
    const shown = showAll ? miss : miss.filter((x) => x.n >= 2);
    const status = (e) => availability(e) < 1 ? ` <span class="pill sev${availability(e) === 0 ? 3 : 2}" title="${esc(e.news)}">${availability(e) === 0 ? "Out" : pct(availability(e))}</span>` : "";
    box.innerHTML = `
      <div class="panel-head"><h2>What the top 10 own</h2><span class="note">The ${N === 9 ? "other 9 managers in the top 10" : "top 10 managers"}: ${top.map((x) => esc(firstName(x))).join(", ")}</span></div>
      <div class="kpis">
        <div class="kpi"><span class="k">Shared with an average top-10 team</span><span class="v">${overlap.toFixed(1)}<small style="font-size:1rem;color:var(--muted)">/15</small></span><span class="s">Players in common</span></div>
        <div class="kpi"><span class="k">Top-10 template you own</span><span class="v">${templMine}<small style="font-size:1rem;color:var(--muted)">/${templ.length}</small></span><span class="s">Players in half or more of their squads</span></div>
        <div class="kpi"><span class="k">Players they have, you don't</span><span class="v">${miss.length}</span><span class="s">${miss.filter((x) => x.n >= 2).length} owned by 2 or more</span></div>
      </div>
      <div class="t10-grid">
        <div class="panel">
          <div class="panel-head"><h3>Your players: top-10 ownership</h3><span class="note">Squad after your planned transfers</span></div>
          <div class="tbl-wrap"><table class="cards-sm">
            <thead><tr><th>Player</th><th class="n">Top 10 own</th><th></th><th class="n">Proj GW${gwNext}</th></tr></thead>
            <tbody>${mineRows.map(({ e, n }) => `<tr><td><span class="mgr"><span>${esc(e.web_name)}${ycBadge(e)}${status(e)}</span><small>${POSN(e)} · ${tShort(e.team)}</small></span></td><td class="n"><strong>${pct(n / (N || 1))}</strong> <small style="color:var(--muted)">${n} of ${N}</small></td><td>${bar(n)}</td><td class="n">${pNext(e).toFixed(1)}</td></tr>`).join("")}</tbody>
          </table></div>
          <p class="note">High ownership means a safe pick against the top 10; low ownership is a differential that can win or lose you ground.</p>
        </div>
        <div class="panel">
          <div class="panel-head"><h3>Players they have that you don't</h3>
            <label class="controls"><input type="checkbox" id="t10all" ${showAll ? "checked" : ""}> <span class="note">Include players only 1 team owns</span></label></div>
          <div class="tbl-wrap"><table class="cards-sm">
            <thead><tr><th>Player</th><th class="n">Owned by</th><th>GW${gwNext}</th><th class="n">Proj GW${gwNext}</th><th class="n">FPL xP</th></tr></thead>
            <tbody>${shown.map((x) => `<tr><td><span class="mgr"><span>${esc(x.e.web_name)}${ycBadge(x.e)}${status(x.e)}</span><small>${POSN(x.e)} · ${tShort(x.e.team)} · £${price(x.e.now_cost)}m · ${x.who.map((w) => esc(firstName(w))).join(", ")}</small></span></td><td class="n"><strong>${x.n} of ${N}</strong> ${bar(x.n)}</td><td>${nf(x.e)}</td><td class="n"><strong>${x.p.toFixed(1)}</strong></td><td class="n">${x.e.ep_next}</td></tr>`).join("") || `<tr><td colspan="5" class="empty">No player is in 2 or more top-10 squads without being in yours.</td></tr>`}</tbody>
          </table></div>
          <p class="note">Proj GW${gwNext} is this site's projection (form, bookmaker odds, minutes and injury news); FPL xP is FPL's own expected points for comparison.</p>
        </div>
      </div>`;
    $("#t10all").addEventListener("change", (ev) => { store.set("top10all", ev.target.checked); renderTop10(squadIds); });
  }

  function debounce(fn, ms) { let t; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; }
  function chipAdvice() {
    const doubles = [], blanks = [];
    for (let g = gwNext; g <= 38; g++) {
      const d = D.teams.filter((t) => (teamFx[t.id][g] || []).length > 1).length;
      const b = D.teams.filter((t) => !(teamFx[t.id][g] || []).length).length;
      if (d) doubles.push(`GW${g} (${d} teams)`); if (b) blanks.push(`GW${g} (${b} teams)`);
    }
    return (doubles.length ? `Double gameweeks scheduled: ${doubles.join(", ")}; save Bench Boost or Triple Captain for these. ` : "No double gameweeks have been scheduled yet. ") + (blanks.length ? `Blank gameweeks: ${blanks.join(", ")}; a Free Hit covers these.` : "");
  }

