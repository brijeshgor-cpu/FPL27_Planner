  // ---------- Matches: every fixture in a gameweek with the score, scorers, assists and your players' stats ----------
  // Shows the current gameweek until every team has played, then moves on to the next one.
  const MT = { gw: null, fx: null, picks: {}, stats: {} };
  function matchesDefaultGw() {
    const cur = D.events.find((e) => e.id === gwCur);
    const fxs = (MT.fx || []).filter((f) => f.event === gwCur);
    const allPlayed = fxs.length ? fxs.every((f) => f.finished || f.finished_provisional) : cur && cur.finished;
    return allPlayed && gwNext > gwCur ? gwNext : gwCur;
  }
  async function myPicksFor(gw) {
    if (MT.picks[gw]) return MT.picks[gw];
    if (gw === gwCur) return (MT.picks[gw] = squadOf(myM).map((p) => ({ id: p[0], slot: p[1], cap: !!p[3], vc: !!p[4] })));
    if (gw > gwCur) return (MT.picks[gw] = baseSquad().map((p) => ({ id: p[0], slot: p[1], cap: !!p[3], vc: !!p[4] })));
    try { const j = await api(`entry/${me}/event/${gw}/picks/`); return (MT.picks[gw] = j.picks.map((p) => ({ id: p.element, slot: p.position, cap: p.is_captain, vc: p.is_vice_captain }))); } catch (e) { return (MT.picks[gw] = []); }
  }
  async function renderMatches() {
    const app = $("#app");
    app.innerHTML = `<section class="view"><div class="panel-head"><h2>Matches</h2></div><p class="empty">Loading the gameweek's matches…</p></section>`;
    if (!MT.fx) { try { MT.fx = await api("fixtures/"); } catch (e) { MT.fx = null; } }
    if (view !== "matches") return;
    if (!MT.fx) { app.innerHTML = `<section class="view"><div class="panel-head"><h2>Matches</h2></div><p class="note">Match details load on the live site.</p>${freshness()}</section>`; return; }
    if (MT.gw == null) MT.gw = matchesDefaultGw();
    const gw = MT.gw;
    try { await loadOfficial(); await ensureFA([]); } catch (e) { /* season data used */ }
    const picks = await myPicksFor(gw), mine = new Map(picks.map((p) => [p.id, p]));
    const fxs = MT.fx.filter((f) => f.event === gw).sort((a, b) => Date.parse(a.kickoff_time) - Date.parse(b.kickoff_time) || a.id - b.id);
    const started = fxs.some((f) => f.started);
    // your players' match stats (full Opta set from FPL's live data, per fixture)
    if (started && picks.length && !MT.stats[gw]) {
      try { const r = await fetch(`api/gwplayers/${gw}?ids=${picks.map((p) => p.id).join(",")}`, { cache: "no-store" }); MT.stats[gw] = r.ok ? await r.json() : null; } catch (e) { MT.stats[gw] = null; }
    }
    if (view !== "matches" || MT.gw !== gw) return;
    const st = {}; (MT.stats[gw]?.players || []).forEach((p) => (st[p.id] = p));
    const nm = (id) => esc(E[id]?.web_name || "?");
    const TO = teamOdds();
    const dayKey = (f) => new Date(f.kickoff_time).toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long" });
    const time = (f) => new Date(f.kickoff_time).toLocaleTimeString("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit" });
    const status = (f) => (f.finished || f.finished_provisional ? "FT" : f.started ? `Live ${f.minutes}'` : time(f));
    const statList = (f, id, side) => ((f.stats || []).find((s) => s.identifier === id) || { h: [], a: [] })[side] || [];
    const evLine = (f, side) => {
      const g = statList(f, "goals_scored", side), og = statList(f, "own_goals", side === "h" ? "a" : "h"), a = statList(f, "assists", side);
      const rc = statList(f, "red_cards", side), pm = statList(f, "penalties_missed", side), ps = statList(f, "penalties_saved", side);
      const tag = (x) => `<span class="${mine.has(x.element) ? "mt-mine" : ""}">${nm(x.element)}${x.value > 1 ? ` ×${x.value}` : ""}</span>`;
      return [
        g.length || og.length ? `<div class="mt-ev"><span class="mt-i" title="Goals">⚽</span>${[...g.map(tag), ...og.map((x) => `${tag(x)} <small>(OG)</small>`)].join(", ")}</div>` : "",
        a.length ? `<div class="mt-ev"><span class="mt-i mt-a" title="Assists">A</span>${a.map(tag).join(", ")}</div>` : "",
        pm.length ? `<div class="mt-ev"><span class="mt-i" title="Penalty missed">✕</span>${pm.map(tag).join(", ")} <small>pen missed</small></div>` : "",
        ps.length ? `<div class="mt-ev"><span class="mt-i" title="Penalty saved">🧤</span>${ps.map(tag).join(", ")} <small>pen saved</small></div>` : "",
        rc.length ? `<div class="mt-ev"><span class="mt-i mt-rc" title="Red card"></span>${rc.map(tag).join(", ")}</div>` : "",
      ].join("");
    };
    const bonusLine = (f) => { const b = [...statList(f, "bonus", "h"), ...statList(f, "bonus", "a")].sort((x, y) => y.value - x.value); return b.length ? `<div class="mt-bonus"><span class="k">Bonus</span> ${b.map((x) => `<span class="${mine.has(x.element) ? "mt-mine" : ""}">${nm(x.element)} ${x.value}</span>`).join(" · ")}</div>` : ""; };
    // your players in this fixture
    const myIn = (f) => picks.filter((p) => E[p.id] && (E[p.id].team === f.team_h || E[p.id].team === f.team_a)).sort((a, b) => a.slot - b.slot);
    const statRow = (p, f) => {
      const e = E[p.id], s = st[p.id], x = s && s.stats, role = p.cap ? " (C)" : p.vc ? " (V)" : p.slot > 11 ? " (bench)" : "";
      if (!f.started) { const mp = minutesProfile(e); return `<tr><td><strong>${nm(p.id)}</strong><small>${role}</small></td><td colspan="2">${f.event === gwNext ? `${gp1 ? gp1(e).toFixed(1) : "–"} xP · ${pct(mp.pStart)} to start` : "Not played yet"}</td></tr>`; }
      if (!x) return `<tr><td><strong>${nm(p.id)}</strong><small>${role}</small></td><td colspan="2" class="note">Stats not available yet</td></tr>`;
      const t = e.element_type, n = (v) => (+v || 0);
      const bits = [
        `${x.minutes}'`,
        x.goals_scored ? `${x.goals_scored} goal${x.goals_scored > 1 ? "s" : ""}` : "", x.assists ? `${x.assists} assist${x.assists > 1 ? "s" : ""}` : "",
        t >= 2 ? `xG ${n(x.expected_goals).toFixed(2)}` : "", t >= 2 ? `xA ${n(x.expected_assists).toFixed(2)}` : "",
        t <= 2 ? `xGC ${n(x.expected_goals_conceded).toFixed(2)}` : "", t <= 2 && x.clean_sheets ? "clean sheet" : "", t <= 2 && x.goals_conceded ? `${x.goals_conceded} conceded` : "",
        t === 1 ? `${x.saves} saves` : "", t >= 2 ? `defcon ${x.defensive_contribution}${x.defensive_contribution >= (t === 2 ? 10 : 12) ? " ✓" : ""}` : "",
        `BPS ${x.bps}`, x.bonus ? `bonus ${x.bonus}` : "", x.yellow_cards ? "yellow" : "", x.red_cards ? "red" : "",
      ].filter(Boolean);
      return `<tr class="${x.minutes === 0 ? "mt-dnp" : ""}"><td><strong>${nm(p.id)}</strong><small>${role}</small></td><td class="mt-stats">${x.minutes === 0 ? "Didn't play" : bits.join(" · ")}</td><td class="n"><strong>${x.total_points * (p.cap ? 2 : 1)}</strong><small> pts${p.cap ? " (×2)" : ""}</small></td></tr>`;
    };
    const kit = (t) => (T[t]?.code != null ? `<img src="kit/${T[t].code}.png" alt="" width="34" height="34" decoding="async" onerror="this.remove()">` : "");
    const card = (f) => {
      const my = myIn(f), done = f.started, o = TO[f.team_h], oa = TO[f.team_a];
      return `<div class="mt-card ${my.length ? "has-mine" : ""}">
        <div class="mt-score">
          <div class="mt-team h"><span>${esc(T[f.team_h].name)}</span>${kit(f.team_h)}</div>
          <div class="mt-res">${done ? `<b>${f.team_h_score ?? 0} – ${f.team_a_score ?? 0}</b>` : `<b class="mt-ko">${time(f)}</b>`}<small class="${f.started && !(f.finished || f.finished_provisional) ? "live" : ""}">${done ? status(f) : f.event === gwNext && o && oa ? `Win ${pct(o.win)} · ${pct(oa.win)}` : ""}</small></div>
          <div class="mt-team a">${kit(f.team_a)}<span>${esc(T[f.team_a].name)}</span></div>
        </div>
        ${done ? `<div class="mt-events"><div class="h">${evLine(f, "h")}</div><div class="a">${evLine(f, "a")}</div></div>${bonusLine(f)}` : ""}
        ${my.length ? `<div class="mt-my"><div class="k">Your players</div><table>${my.map((p) => statRow(p, f)).join("")}</table></div>` : ""}
      </div>`;
    };
    const days = []; fxs.forEach((f) => { const k = dayKey(f); let d = days.find((x) => x.k === k); if (!d) days.push((d = { k, list: [] })); d.list.push(f); });
    const played = fxs.filter((f) => f.finished || f.finished_provisional).length;
    const myPts = picks.filter((p) => p.slot <= 11).reduce((a, p) => a + (st[p.id]?.stats?.total_points || 0) * (p.cap ? 2 : 1), 0);
    const minGw = Math.max(1, gwCur - 10), maxGw = Math.min(38, gwNext);
    app.innerHTML = `<section class="view">
      <div class="panel-head"><h2>Matches</h2>
        <div class="controls mt-nav"><button class="btn sm" id="mtPrev" ${gw <= minGw ? "disabled" : ""} aria-label="Previous gameweek">◀</button><strong>GW${gw}</strong><button class="btn sm" id="mtNext" ${gw >= maxGw ? "disabled" : ""} aria-label="Next gameweek">▶</button></div></div>
      <p class="fresh">${started ? `${played} of ${fxs.length} matches played${played < fxs.length ? " (scores update on reload)" : ""}.${picks.length ? ` Your GW${gw} starting XI has ${myPts} pts so far, captain doubled (before auto-subs).` : ""}` : `GW${gw} hasn't started: kick-off times (UK) and bookmaker win chances${gw === gwNext ? ", plus your players' projected points and chance of starting" : ""}.`} This page moves on to the next gameweek once every team has played. <span class="lab lab-fact">Fact</span></p>
      ${days.map((d) => `<h3 class="mt-day">${d.k}</h3><div class="mt-grid">${d.list.map(card).join("")}</div>`).join("") || `<p class="empty">No fixtures in GW${gw}.</p>`}
      <p class="note">Scores, scorers, assists, own goals, cards and bonus come from FPL's official match data; your players' stats are FPL's Opta numbers for that game (xG, xA, xG conceded, defensive contributions, saves and BPS). FPL doesn't say which assist set up which goal, or when goals were scored, so they're listed separately.</p>
      ${freshness()}
    </section>`;
    $("#mtPrev")?.addEventListener("click", () => { MT.gw = gw - 1; renderMatches(); });
    $("#mtNext")?.addEventListener("click", () => { MT.gw = gw + 1; renderMatches(); });
  }

  // ---------- Fixtures: rank every team's run by difficulty, attack, defence, goals or clean sheets ----------
  // Overall uses team strength by default (owner, GW15: closer to the model and to FFH's scale); with the switch off it
  // uses FPL's official FDR rescaled so an average fixture (FDR 3) is 5: 2.5 × FDR − 2.5 (FDR 2 = 2.5, 5 = 10). Team strength is
  // built from this season's data (team xG and goals for attack; xG and goals conceded for defence),
  // with bookmaker odds for the next gameweek. Cells are always coloured by FPL's FDR.
  const FXS = { sort: "overall", order: "best", team: "all", g0: null, g1: null, str: store.get("fxStr", true), mode: "all" };
  let TSTR = null;
  function teamStrength() {
    if (TSTR && TSTR.gw === gwNext && TSTR.odds === FA.odds) return TSTR;
    const att = {}, def = {}, gf = {}, ga = {}, gp = {};
    D.teams.forEach((t) => { att[t.id] = 0; gf[t.id] = 0; ga[t.id] = 0; gp[t.id] = 0; });
    Object.values(E).forEach((e) => (att[e.team] += +e.expected_goals || 0));
    D.fixtures.forEach((f) => { if (!f[7] || f[9] == null) return; gf[f[2]] += f[9]; ga[f[2]] += f[10]; gf[f[3]] += f[10]; ga[f[3]] += f[9]; gp[f[2]]++; gp[f[3]]++; });
    D.teams.forEach((t) => {
      const g = Math.max(1, gp[t.id]);
      const keeper = Object.values(E).filter((e) => e.team === t.id && e.element_type === 1).sort((a, b) => b.minutes - a.minutes)[0];
      const xga = keeper && keeper.minutes >= 270 ? +keeper.expected_goals_conceded_per_90 || 1.35 : ga[t.id] / g;
      att[t.id] = 0.6 * (att[t.id] / g) + 0.4 * (gf[t.id] / g);
      def[t.id] = 0.6 * xga + 0.4 * (ga[t.id] / g);
    });
    const avg = (o) => Object.values(o).reduce((a, b) => a + b, 0) / Object.values(o).length;
    TSTR = { gw: gwNext, odds: FA.odds, att, def, aAtt: avg(att), aDef: avg(def) };
    return TSTR;
  }
  // Expected goals for and against one fixture (bookmaker odds for the next gameweek when available).
  function fixtureGoals(team, f, g) {
    const S = teamStrength(), mu = (S.aAtt + S.aDef) / 2;
    if (g === gwNext) { const o = teamOdds()[team], oo = teamOdds()[f.opp]; if (o && oo) return { for: o.lam, against: oo.lam }; }
    const hf = f.home ? 1.12 : 0.89, ha = f.home ? 0.89 : 1.12;
    return { for: mu * (S.att[team] / S.aAtt) * (S.def[f.opp] / S.aDef) * hf, against: mu * (S.att[f.opp] / S.aAtt) * (S.def[team] / S.aDef) * ha };
  }
  const clamp10 = (v) => Math.max(1, Math.min(10, v));
  // One fixture's value for the chosen measure. Difficulties are 1–10 (lower is easier).
  function fxValue(team, f, g, sort, str) {
    const x = fixtureGoals(team, f, g);
    const attD = clamp10(10 - ((x.for - 0.6) / 2) * 9), defD = clamp10(1 + ((x.against - 0.6) / 2) * 9);
    if (sort === "attack") return attD;
    if (sort === "defence") return defD;
    if (sort === "goals") return x.for;
    if (sort === "cs") return Math.exp(-x.against);
    return str ? (attD + defD) / 2 : Math.max(1, 2.5 * f.fdr - 2.5);
  }
  function renderFixtures() {
    if (OFF === undefined) {
      $("#app").innerHTML = `<section class="view"><p class="empty">Loading your GW${gwNext} team from FPL…</p></section>`;
      loadOfficial().then(() => ensureFA([]).catch(() => null)).then(() => { if (view === "fixtures") renderFixtures(); });
      return;
    }
    const maxG = Math.min(38, gwNext + 9);
    if (FXS.g0 == null || FXS.g0 < gwNext) { FXS.g0 = gwNext; FXS.g1 = Math.min(maxG, gwNext + 5); }
    const sel = (id, opts, v) => `<select id="${id}">${opts.map(([k, l]) => `<option value="${k}" ${String(k) === String(v) ? "selected" : ""}>${l}</option>`).join("")}</select>`;
    $("#app").innerHTML = `
    <section class="view">
      <div class="panel-head"><h2>Fixtures</h2><div class="seg pr-mode" role="group" aria-label="View"><button data-fxmode="all" aria-pressed="${FXS.mode !== "compare"}">All teams</button><button data-fxmode="compare" aria-pressed="${FXS.mode === "compare"}">Compare two teams</button></div></div>
      <p class="note">${FXS.mode === "compare" ? "Pick two teams in the Rotation table to see who plays the easier fixture each week, then compare their season data and next-gameweek odds." : "Rank every team's upcoming run by fixture difficulty, expected goals or clean sheet probability."}</p>
      <div id="fxAll" ${FXS.mode === "compare" ? "hidden" : ""}>
      <div class="panel fx-filters">
        <label><span class="k">Sort by</span>${sel("fxSort", [["overall", "Overall"], ["attack", "Attack"], ["defence", "Defence"], ["goals", "Goals"], ["cs", "Clean sheets"]], FXS.sort)}</label>
        <label><span class="k">Order</span>${sel("fxOrder", [["best", "Best runs first"], ["worst", "Worst runs first"]], FXS.order)}</label>
        <label><span class="k">Teams</span>${sel("fxTeam", [["all", "All teams"], ["mine", "Your players' teams"], ...[...D.teams].sort((a, b) => a.name.localeCompare(b.name)).map((t) => [t.id, t.name])], FXS.team)}</label>
        <div class="fx-gw"><div class="pr-sh"><span class="k">Gameweeks</span><span class="fx-quick"><span class="note">quick set</span>${[3, 5, 8].map((n) => `<button class="btn sm" data-fxq="${n}">${n}</button>`).join("")}</span></div>
          <div class="dual"><span class="pill acc" id="fxG0">GW${FXS.g0}</span><div class="dual-track"><input type="range" id="fxGa" min="${gwNext}" max="${maxG}" value="${FXS.g0}" aria-label="First gameweek"><input type="range" id="fxGb" min="${gwNext}" max="${maxG}" value="${FXS.g1}" aria-label="Last gameweek"></div><span class="pill acc" id="fxG1">GW${FXS.g1}</span></div></div>
        <label class="fx-toggle" title="Off: Overall uses FPL's official FDR. On: Overall uses team strength built from this season's xG, goals and the bookmaker odds."><input type="checkbox" id="fxStr" ${FXS.str ? "checked" : ""}><span class="sw"></span>Team strength</label>
      </div>
      <div class="panel" id="fxTable"></div>
      <div class="panel" id="fxMine"></div>
      </div>
      <div class="panel" id="rotation" ${FXS.mode === "compare" ? "" : "hidden"}>${rotationHTML()}</div>
      <div class="panel" id="teamCompare" ${FXS.mode === "compare" ? "" : "hidden"}></div>
      ${freshness()}
    </section>`;
    wireRotation(); drawTeamCompare();
    $("#app").querySelectorAll("[data-fxmode]").forEach((b) => b.addEventListener("click", () => { FXS.mode = b.dataset.fxmode; renderFixtures(); }));
    const redraw = () => drawFxTable();
    $("#fxSort").addEventListener("change", (e) => { FXS.sort = e.target.value; redraw(); });
    $("#fxOrder").addEventListener("change", (e) => { FXS.order = e.target.value; redraw(); });
    $("#fxTeam").addEventListener("change", (e) => { FXS.team = e.target.value; redraw(); });
    $("#fxStr").addEventListener("change", (e) => { FXS.str = e.target.checked; store.set("fxStr", FXS.str); redraw(); });
    const A = $("#fxGa"), B = $("#fxGb");
    const fill = () => { const lo = +A.min, hi = +A.max, f = (v) => ((v - lo) / Math.max(1, hi - lo)) * 100; A.parentNode.style.setProperty("--a", f(+A.value) + "%"); A.parentNode.style.setProperty("--b", f(+B.value) + "%"); };
    const upd = (final) => { let x = +A.value, y = +B.value; if (x > y) { if (document.activeElement === A) A.value = x = y; else B.value = y = x; } FXS.g0 = x; FXS.g1 = y; $("#fxG0").textContent = `GW${x}`; $("#fxG1").textContent = `GW${y}`; fill(); if (final) redraw(); };
    [A, B].forEach((el) => { el.addEventListener("input", () => upd(false)); el.addEventListener("change", () => upd(true)); });
    document.querySelectorAll("[data-fxq]").forEach((b) => b.addEventListener("click", () => { A.value = gwNext; B.value = Math.min(maxG, gwNext + +b.dataset.fxq - 1); upd(true); }));
    fill(); redraw();
  }
  function drawFxTable() {
    const box = $("#fxTable"); if (!box) return;
    const gws = []; for (let g = FXS.g0; g <= FXS.g1; g++) gws.push(g);
    const mineTeams = {}; baseSquad().forEach((p) => { const t = E[p[0]]?.team; mineTeams[t] = (mineTeams[t] || 0) + 1; });
    const s = FXS.sort, higherBetter = s === "goals" || s === "cs";
    const fmtV = (v) => (s === "cs" ? pct(v) : v.toFixed(1));
    // Per-team run: each gameweek's fixtures with their value; blanks count as the worst case.
    const rows = D.teams.filter((t) => FXS.team === "all" || (FXS.team === "mine" ? mineTeams[t.id] : String(t.id) === String(FXS.team))).map((t) => {
      let home = 0, away = 0;
      const per = gws.map((g) => { const l = teamFx[t.id][g] || []; l.forEach((f) => (f.home ? home++ : away++)); return { g, l, v: l.map((f) => fxValue(t.id, f, g, s, FXS.str)) }; });
      const vals = per.flatMap((p) => (p.l.length ? p.v : [higherBetter ? 0 : 10]));
      const score = higherBetter ? (s === "goals" ? vals.reduce((a, b) => a + b, 0) : vals.reduce((a, b) => a + b, 0) / vals.length) : vals.reduce((a, b) => a + b, 0) / vals.length;
      return { t, per, score, home, away };
    });
    rows.sort((a, b) => (higherBetter ? b.score - a.score : a.score - b.score) * (FXS.order === "best" ? 1 : -1) || a.t.name.localeCompare(b.t.name));
    const fdrMode = s === "overall" && !FXS.str;
    const runLabel = (sc) => { const good = higherBetter ? (s === "goals" ? sc / gws.length >= 1.7 : sc >= 0.38) : sc <= (fdrMode ? 3.75 : 5), bad = higherBetter ? (s === "goals" ? sc / gws.length <= 1.15 : sc <= 0.22) : sc >= (fdrMode ? 5.75 : 6.6); return good ? "Good run" : bad ? "Tough run" : "Average run"; };
    const ease = (v) => (s === "goals" ? Math.min(1, v / 2.6) : s === "cs" ? Math.min(1, v / 0.6) : (10 - v) / 9);
    const title = { overall: FXS.str ? "Overall difficulty (team strength)" : "Overall difficulty", attack: "Attacking difficulty", defence: "Defensive difficulty", goals: "Expected goals", cs: "Clean sheet chance" }[s];
    const sub = { overall: FXS.str ? "Average of attacking and defensive difficulty from team strength, on a 1–10 scale. Lower is easier." : "Average of FPL's official fixture difficulty, rescaled to 1–10 so an average fixture (FDR 3) is 5. Lower is easier.", attack: "How hard it is to score against each opponent, on a 1–10 scale. Lower is easier.", defence: "How hard it is to keep each opponent out, on a 1–10 scale. Lower is easier.", goals: "Expected goals the team scores in each fixture, and the total over the run. Higher is better.", cs: "Chance of a clean sheet in each fixture, and the average over the run. Higher is better." }[s];
    const dl = (g) => { const ev = D.events.find((e) => e.id === g); return ev ? new Date(ev.deadline).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : ""; };
    box.innerHTML = `<div class="panel-head fx-head"><div><h3>${title} over GW${FXS.g0}${FXS.g1 > FXS.g0 ? `–${FXS.g1}` : ""}</h3><p class="note">${sub} Cells are coloured by FPL's fixture difficulty (FDR).</p></div>
        <div class="fdr-key pr-key"><span class="note">Easier</span>${[1, 2, 3, 4, 5].map((d) => `<span class="fdr${d}">${d}</span>`).join("")}<span class="note">Harder</span></div></div>
      <div class="tbl-wrap"><table class="fx2">
        <thead><tr><th class="n">Rk</th><th>Team</th><th>${s === "goals" ? "Exp. goals" : s === "cs" ? "Clean sheets" : "Difficulty"}</th>${gws.map((g) => `<th class="fx2-g">GW${g}<small>${dl(g)}</small></th>`).join("")}</tr></thead>
        <tbody>${rows.map((r, i) => `<tr class="${mineTeams[r.t.id] ? "me" : ""}">
          <td class="n">${i + 1}</td>
          <td><span class="fx2-team">${r.t.code != null ? `<img src="kit/${r.t.code}.png" alt="" width="28" height="28" decoding="async" onerror="this.remove()">` : ""}<span><strong>${esc(r.t.name)}${mineTeams[r.t.id] ? ` <span class="pill acc" title="${mineTeams[r.t.id]} of your players">${mineTeams[r.t.id]}</span>` : ""}</strong><small>${r.home} home · ${r.away} away</small></span></span></td>
          <td><span class="fx2-avg"><b>${fmtV(r.score)}</b><span class="fx2-run"><span class="bars">${r.per.map((p) => { if (!p.l.length) return `<i class="blank" style="height:3px"></i>`; const v = p.v.reduce((a, b) => a + b, 0) / p.v.length; return `<i class="fdr${Math.max(...p.l.map((f) => f.fdr))}" style="height:${Math.round(4 + ease(v) * 16)}px"></i>`; }).join("")}</span><small>${runLabel(r.score)}</small></span></span></td>
          ${r.per.map((p) => `<td class="fx2-c">${p.l.length ? p.l.map((f, k) => `<span class="fx2-cell fdr${f.fdr}" title="GW${p.g}: ${esc(T[f.opp].name)} ${f.home ? "home" : "away"}, FDR ${f.fdr}"><span>${tShort(f.opp).toUpperCase()} <small>${f.home ? "H" : "A"}</small></span><b>${fmtV(p.v[k])}</b></span>`).join("") : `<span class="fx2-cell blank">Blank</span>`}</td>`).join("")}
        </tr>`).join("")}</tbody>
      </table></div>
      <p class="note">${FXS.str || s !== "overall" ? `Team strength comes from this season's data: attack from team xG (60%) and goals scored (40%), defence from xG conceded (60%) and goals conceded (40%), adjusted for home and away. GW${gwNext} uses the bookmaker odds with the margin removed. <span class="lab lab-proj">Projection</span>` : `FDR is FPL's official fixture difficulty rating. <span class="lab lab-fact">Fact</span>`} A blank gameweek counts as the worst case; a double gameweek shows both games.</p>`;
    // your players' fixtures over the same range
    const mb = $("#fxMine");
    if (mb) {
      const squad = baseSquad().map((p) => ({ e: E[p[0]], slot: p[1] })).filter((x) => x.e).sort((a, b) => a.e.element_type - b.e.element_type || windowFdr(a.e.team, gws.length) - windowFdr(b.e.team, gws.length));
      mb.innerHTML = `<div class="panel-head"><h3>Your players' fixtures, GW${FXS.g0}${FXS.g1 > FXS.g0 ? `–${FXS.g1}` : ""}</h3><span class="note">Grouped by position, easiest run first</span></div>
        <div class="tbl-wrap"><table class="fx-tbl"><thead><tr><th>Player</th><th>Team</th><th class="n">Avg FDR</th>${gws.map((g) => `<th>GW${g}</th>`).join("")}</tr></thead>
        <tbody>${squad.map(({ e, slot }) => `<tr><td><span class="mgr">${esc(e.web_name)}<small>${D.positions[e.element_type]}${slot > 11 ? " · bench" : ""}</small></span></td><td>${tShort(e.team)}</td><td class="n">${avgBadge(windowFdr(e.team, gws.length))}</td>${fdrCells(e.team, gws)}</tr>`).join("")}</tbody></table></div>`;
    }
  }

  // ---------- rotation pairs ----------
  // Each gameweek, play whichever of the two has the easier fixture. A blank counts as 6 so the partner covers it.
  const bestFdr = (team, g) => { const l = teamFx[team][g] || []; return l.length ? Math.min(...l.map((f) => f.fdr)) : 6; };
  const pairScore = (a, b, gws) => gws.reduce((s, g) => s + Math.min(bestFdr(a, g), bestFdr(b, g)), 0) / gws.length;
  function rotationHTML() {
    let n = store.get("rotN", 5); if (!(n >= 1 && n <= 5)) n = 5;
    const gws = []; for (let g = gwNext; g < gwNext + n && g <= 38; g++) gws.push(g);
    const ids = D.teams.map((t) => t.id);
    const mineTeams = new Set(baseSquad().map((p) => E[p[0]]?.team));
    let [a, b] = store.get("rotPair", [null, null]);
    const pairs = []; ids.forEach((x, i) => ids.slice(i + 1).forEach((y) => pairs.push({ a: x, b: y, s: pairScore(x, y, gws) })));
    pairs.sort((p, q) => p.s - q.s || (windowFdr(p.a, n) + windowFdr(p.b, n)) - (windowFdr(q.a, n) + windowFdr(q.b, n)));
    if (!ids.includes(a) || !ids.includes(b) || a === b) [a, b] = [pairs[0].a, pairs[0].b];
    const opt = (sel) => D.teams.map((t) => `<option value="${t.id}" ${t.id === sel ? "selected" : ""}>${esc(t.name)}</option>`).join("");
    const cell = (team, g, pick) => { const l = teamFx[team][g] || []; return `<td class="${pick ? "rot-pick" : ""}">${l.length ? l.map((f) => `<span class="fdrc fdr${f.fdr}">${esc(tShort(f.opp))} (${f.home ? "H" : "A"})</span>`).join("") : '<span class="fdrc fdr0">Blank</span>'}</td>`; };
    const pickOf = (g) => (bestFdr(a, g) <= bestFdr(b, g) ? a : b);
    const score = pairScore(a, b, gws);
    const easy = gws.filter((g) => Math.min(bestFdr(a, g), bestFdr(b, g)) <= 2).length;
    return `
      <div class="panel-head"><h3>Rotation</h3><span class="note">Pair two clubs and play whichever has the easier fixture each week</span></div>
      <div class="controls rot-ctl">
        <label><span class="note">Team 1</span> <select id="rotA">${opt(a)}</select></label>
        <label><span class="note">Team 2</span> <select id="rotB">${opt(b)}</select></label>
        <label><span class="note">Gameweeks</span> <select id="rotN">${[1, 2, 3, 4, 5].map((v) => `<option value="${v}" ${v === n ? "selected" : ""}>Next ${v}</option>`).join("")}</select></label>
      </div>
      <div class="tbl-wrap"><table class="fx-tbl rot-tbl">
        <thead><tr><th>Team</th><th class="n">Avg FDR</th>${gws.map((g) => `<th>GW${g}</th>`).join("")}</tr></thead>
        <tbody>
          ${[a, b].map((t) => `<tr><td>${esc(T[t].name)}${mineTeams.has(t) ? ' <span class="pill acc" title="You own players from this club">Yours</span>' : ""}</td><td class="n">${avgBadge(windowFdr(t, n))}</td>${gws.map((g) => cell(t, g, pickOf(g) === t)).join("")}</tr>`).join("")}
          <tr class="rot-best"><td><strong>Play each week</strong></td><td class="n">${avgBadge(Math.min(5, score))}</td>${gws.map((g) => { const t = pickOf(g); return `<td><span class="note">${esc(T[t].short)}</span></td>`; }).join("")}</tr>
        </tbody>
      </table></div>
      <p class="note">Together this pair averages <strong>${score.toFixed(1)}</strong> FDR if you always play the easier fixture (highlighted), with ${easy} of ${gws.length} gameweeks at FDR 2 or better. Rotation suits goalkeepers and budget defenders.</p>
      <h3>Best pairs for the next ${n} gameweek${n > 1 ? "s" : ""}</h3>
      <div class="rot-sugg">${pairs.slice(0, 8).map((p) => `<button class="rot-chip ${p.a === a && p.b === b ? "on" : ""}" data-pair="${p.a},${p.b}">${esc(T[p.a].short)} + ${esc(T[p.b].short)} <span class="note">${p.s.toFixed(1)}</span></button>`).join("")}</div>`;
  }
  function wireRotation() {
    const box = $("#rotation"); if (!box) return;
    const redraw = () => { box.innerHTML = rotationHTML(); wireRotation(); drawTeamCompare(); };
    const setPair = (a, b) => { store.set("rotPair", [a, b]); redraw(); };
    $("#rotA").addEventListener("change", (e) => setPair(Number(e.target.value), Number($("#rotB").value)));
    $("#rotB").addEventListener("change", (e) => setPair(Number($("#rotA").value), Number(e.target.value)));
    $("#rotN").addEventListener("change", (e) => { store.set("rotN", Number(e.target.value)); redraw(); });
    box.querySelectorAll("[data-pair]").forEach((btn) => btn.addEventListener("click", () => { const [x, y] = btn.dataset.pair.split(",").map(Number); setPair(x, y); }));
  }

  // ---------- Fixtures: compare two teams (uses the Rotation pair) ----------
  // Season profile of a team from FPL's Opta data and results.
  function teamProfile(t) {
    const res = D.fixtures.filter((f) => f[7] && f[9] != null && (f[2] === t || f[3] === t)).sort((a, b) => Date.parse(a[6]) - Date.parse(b[6]));
    const r = { g: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, cs: 0, home: { g: 0, gf: 0, ga: 0 }, away: { g: 0, gf: 0, ga: 0 }, form: [] };
    res.forEach((f) => { const h = f[2] === t, gf = h ? f[9] : f[10], ga = h ? f[10] : f[9], v = h ? r.home : r.away; r.g++; r.gf += gf; r.ga += ga; v.g++; v.gf += gf; v.ga += ga; if (ga === 0) r.cs++; const o = gf > ga ? "W" : gf < ga ? "L" : "D"; r[o.toLowerCase()]++; r.form.push({ o, s: `${gf}–${ga}`, opp: h ? f[3] : f[2], home: h }); });
    const pl = Object.values(E).filter((e) => e.team === t);
    const sum = (k) => pl.reduce((s, e) => s + (+e[k] || 0), 0);
    r.xg = sum("expected_goals"); r.xa = sum("expected_assists"); r.goals = sum("goals_scored");
    r.xga = pl.filter((e) => e.element_type === 1).reduce((s, e) => s + (+e.expected_goals_conceded || 0), 0);
    r.dc = sum("defensive_contribution"); r.bonus = sum("bonus");
    const g = Math.max(1, r.g);
    r.pg = { gf: r.gf / g, ga: r.ga / g, xg: r.xg / g, xa: r.xa / g, xga: r.xga / g, dc: r.dc / g, pts: (3 * r.w + r.d) / g };
    r.top = pl.filter((e) => e.minutes >= 270 && e.element_type >= 2).sort((a, b) => (+b.expected_goal_involvements_per_90 || 0) - (+a.expected_goal_involvements_per_90 || 0)).slice(0, 3);
    r.def = pl.filter((e) => e.minutes >= 270 && e.element_type === 2).sort((a, b) => (+b.defensive_contribution_per_90 || 0) - (+a.defensive_contribution_per_90 || 0))[0];
    r.gk = pl.filter((e) => e.element_type === 1).sort((a, b) => b.minutes - a.minutes)[0];
    r.pens = pl.find((e) => e.penalties_order === 1); r.corners = pl.find((e) => e.corners_and_indirect_freekicks_order === 1); r.fk = pl.find((e) => e.direct_freekicks_order === 1);
    r.odds = teamOdds()[t] || null;
    let s = 0, n = 0; for (let k = 0; k < 5 && gwNext + k <= 38; k++) (teamFx[t][gwNext + k] || []).forEach((f) => { s += f.fdr; n++; }); r.fdr5 = n ? s / n : 5;
    return r;
  }
  function teamCompareHTML(a, b) {
    const A = teamProfile(a), B = teamProfile(b), TA = T[a], TB = T[b], nm = (t) => esc(T[t].name);
    const f2 = (v) => (+v).toFixed(2), f1 = (v) => (+v).toFixed(1);
    // [label, A value, B value, format, lower is better]
    const sec = (title, rows) => `<tr class="tc-sec"><td colspan="3">${title}</td></tr>` + rows.map(([l, va, vb, f, low, nohl]) => { const w = va === vb || nohl ? "" : (va > vb) !== !!low ? "a" : "b"; return `<tr><td>${l}</td><td class="n ${w === "a" ? "win" : ""}">${f(va)}</td><td class="n ${w === "b" ? "win" : ""}">${f(vb)}</td></tr>`; }).join("");
    const formChips = (r) => r.form.slice(-5).map((x) => `<span class="tc-f ${x.o}" title="${x.home ? "v" : "@"} ${esc(T[x.opp].short)} ${x.s}">${x.o}</span>`).join("");
    const keyP = (r) => [...r.top.map((e) => `<li><strong>${esc(e.web_name)}</strong> <span class="note">${POSN(e)} · xGI ${(+e.expected_goal_involvements_per_90 || 0).toFixed(2)}/90 · £${price(e.now_cost)}m · ${Math.round((own[e.id] || 0) * 100)}% league</span></li>`), r.def ? `<li><strong>${esc(r.def.web_name)}</strong> <span class="note">DEF · defcon ${(+r.def.defensive_contribution_per_90 || 0).toFixed(1)}/90 · £${price(r.def.now_cost)}m</span></li>` : "", r.gk ? `<li><strong>${esc(r.gk.web_name)}</strong> <span class="note">GK · saves ${(+r.gk.saves_per_90 || 0).toFixed(1)}/90 · £${price(r.gk.now_cost)}m</span></li>` : ""].join("");
    const sp = (r) => [r.pens ? `Pens: ${esc(r.pens.web_name)}` : "", r.corners ? `Corners: ${esc(r.corners.web_name)}` : "", r.fk ? `Free kicks: ${esc(r.fk.web_name)}` : ""].filter(Boolean).join(" · ") || "Not listed";
    // insights: the analyst read of the two sides
    const ins = [];
    const att = A.pg.xg - B.pg.xg, def = A.pg.xga - B.pg.xga, fin = (r) => r.gf - r.xg;
    { const aS = A.pg.xg + (A.odds ? A.odds.lam : A.pg.xg) - (B.pg.xg + (B.odds ? B.odds.lam : B.pg.xg)), dS = (B.pg.xga - A.pg.xga) + (A.odds && B.odds ? (A.odds.cs - B.odds.cs) * 2 : 0) + (B.fdr5 - A.fdr5) * 0.2;
      ins.push({ k: "good", t: `Of these two: attackers from ${nm(aS >= 0 ? a : b)}, defenders and keeper from ${nm(dS >= 0 ? a : b)}`, d: `Built from season xG and xG conceded per game, the GW${gwNext} odds and the next-5 FDR. ${Math.abs(aS) < 0.15 && Math.abs(dS) < 0.15 ? "Both calls are close, so let fixtures week by week decide." : ""}` }); }
    if (Math.abs(att) >= 0.2) ins.push({ k: "", t: `Attack edge: ${nm(att > 0 ? a : b)}`, d: `${f2(Math.max(A.pg.xg, B.pg.xg))} xG a game against ${f2(Math.min(A.pg.xg, B.pg.xg))}. Their attackers have the better underlying chances.` });
    if (Math.abs(def) >= 0.2) ins.push({ k: "", t: `Defence edge: ${nm(def < 0 ? a : b)}`, d: `${f2(Math.min(A.pg.xga, B.pg.xga))} xG conceded a game against ${f2(Math.max(A.pg.xga, B.pg.xga))}: the safer source of clean sheets.` });
    [[a, A], [b, B]].forEach(([t, r]) => { const d = fin(r); if (Math.abs(d) >= 3) ins.push({ k: d > 0 ? "warn" : "good", t: `${nm(t)} are ${d > 0 ? "overperforming" : "underperforming"} their xG`, d: `${r.gf} goals from ${f1(r.xg)} xG (${d > 0 ? "+" : ""}${f1(d)}). ${d > 0 ? "Expect fewer goals if their chances don't improve." : "Goals should come if the chances keep coming."}` }); });
    if (Math.abs(A.fdr5 - B.fdr5) >= 0.4) ins.push({ k: "", t: `Easier next 5: ${nm(A.fdr5 < B.fdr5 ? a : b)}`, d: `Average FDR ${f1(Math.min(A.fdr5, B.fdr5))} against ${f1(Math.max(A.fdr5, B.fdr5))}. Use the rotation table above to pick the better team each week.` });
    if (A.odds && B.odds) ins.push({ k: "", t: `GW${gwNext} odds`, d: `${nm(a)}: ${pct(A.odds.win)} to win, ${pct(A.odds.score)} to score, ${pct(A.odds.cs)} clean sheet. ${nm(b)}: ${pct(B.odds.win)} to win, ${pct(B.odds.score)} to score, ${pct(B.odds.cs)} clean sheet.` });
    const bestA = [...A.top, ...B.top].filter((e) => buySecure(e).ok).sort((x, y) => gp5(y) - gp5(x))[0];
    if (bestA) ins.push({ k: "good", t: `Best asset across both: ${esc(bestA.web_name)} (${tShort(bestA.team)})`, d: `${gp5(bestA).toFixed(1)} projected pts over the next 5 gameweeks, ${Math.round((own[bestA.id] || 0) * 100)}% of your league own him.` });
    return `<div class="panel-head"><h2>${nm(a)} vs ${nm(b)}</h2><span class="note">Season data from FPL (Opta) and results · change the two teams in the Rotation table above</span></div>
      <ul class="insights tc-ins">${ins.map((i) => `<li class="${i.k}"><div><div class="t">${i.t} <span class="lab lab-proj">Projection</span></div><div class="d">${i.d}</div></div></li>`).join("")}</ul>
      <div class="grid-2 tc-grid">
        <div class="cmp-card"><h3>Head-to-head (season)</h3><div class="tbl-wrap"><table class="cmp-tot tc-tbl"><thead><tr><th></th><th class="n"><span class="sw-me"></span> ${esc(TA.short)}</th><th class="n"><span class="sw-them"></span> ${esc(TB.short)}</th></tr></thead><tbody>
          ${sec("Results", [["Played", A.g, B.g, String], ["Won–drawn–lost", A.w * 3 + A.d + A.g / 1000, B.w * 3 + B.d + B.g / 1000, (v) => (v === A.w * 3 + A.d + A.g / 1000 ? `${A.w}–${A.d}–${A.l}` : `${B.w}–${B.d}–${B.l}`)], ["Points per game", A.pg.pts, B.pg.pts, f2]])}
          ${sec("Attack", [["Goals per game", A.pg.gf, B.pg.gf, f2], ["xG per game", A.pg.xg, B.pg.xg, f2], ["xA per game", A.pg.xa, B.pg.xa, f2], ["Goals minus xG", A.gf - A.xg, B.gf - B.xg, (v) => (v >= 0 ? "+" : "") + f1(v), false, true]])}
          ${sec("Defence", [["Conceded per game", A.pg.ga, B.pg.ga, f2, true], ["xG conceded per game", A.pg.xga, B.pg.xga, f2, true], ["Clean sheets", A.cs, B.cs, String], ["Defensive actions per game (team)", A.pg.dc, B.pg.dc, f1]])}
          <tr class="tc-sec"><td colspan="3">Home and away (scored – conceded per game)</td></tr>
          ${[["Home", A.home, B.home], ["Away", A.away, B.away]].map(([l, x, y]) => { const v = (r) => r.g ? `${f1(r.gf / r.g)} – ${f1(r.ga / r.g)}` : "–", d = (r) => r.g ? (r.gf - r.ga) / r.g : -9; return `<tr><td>${l}</td><td class="n ${d(x) > d(y) ? "win" : ""}">${v(x)}</td><td class="n ${d(y) > d(x) ? "win" : ""}">${v(y)}</td></tr>`; }).join("")}
          ${sec("Next 5 gameweeks", [["Average FDR", A.fdr5, B.fdr5, f1, true], ...(A.odds && B.odds ? [[`GW${gwNext} chance to score`, A.odds.score, B.odds.score, pct], [`GW${gwNext} clean sheet chance`, A.odds.cs, B.odds.cs, pct]] : [])])}
        </tbody></table></div></div>
        <div class="tc-side">
          ${[[a, A, "sw-me"], [b, B, "sw-them"]].map(([t, r, sw]) => `<div class="cmp-card"><h3><span class="${sw}"></span> ${nm(t)} <span class="tc-form">${formChips(r)}</span></h3>
            <p class="note">Last 5 (oldest first): ${r.form.slice(-5).map((x) => `${x.home ? "v" : "@"} ${esc(T[x.opp].short)} ${x.s}`).join(", ") || "–"}</p>
            <ul class="tc-keys">${keyP(r)}</ul><p class="note">${sp(r)}</p></div>`).join("")}
        </div>
      </div>
      <p class="note">Team xG and xA are the sum of the players' FPL (Opta) numbers; xG conceded is the keepers' combined total. Shots, possession and other match-level Opta stats aren't in FPL's free data. <span class="lab lab-fact">Fact</span> results and season data, <span class="lab lab-proj">Projection</span> the reads.</p>`;
  }
  function drawTeamCompare() {
    const box = $("#teamCompare"); if (!box) return;
    const a = +($("#rotA")?.value || 0), b = +($("#rotB")?.value || 0);
    if (!a || !b || a === b) { box.innerHTML = `<p class="note">Pick two different teams in the Rotation table above.</p>`; return; }
    box.innerHTML = teamCompareHTML(a, b);
  }

  // ---------- Opta stats tab: sortable FPL (Opta) stats for players and teams ----------
  // Data: /api/gwstats/{gw} per gameweek, summed over the chosen range. Record fields (see the Worker):
  const OI = { M: 0, ST: 1, G: 2, A: 3, XG: 4, XA: 5, XGC: 6, CS: 7, GC: 8, SV: 9, B: 10, BPS: 11, DC: 12, CBI: 13, REC: 14, TK: 15, YC: 16, RC: 17, OG: 18, PS: 19, PM: 20, INF: 21, CRE: 22, THR: 23, PTS: 24, FX: 25 };
  const OS = { cat: "key", unit: "players", per: "total", q: "", pos: "all", venue: "all", p0: null, p1: null, g0: 1, g1: null, f0: 1, f1: 5, low: true, pm: false, sort: "pts", dir: -1, n: 50, gw: {} };
  const OCATS = [["key", "Key stats"], ["threat", "Goal threat"], ["creativity", "Creativity"], ["involvement", "Involvement"], ["setpieces", "Set pieces"], ["defending", "Defending"], ["gk", "Goalkeeping"], ["discipline", "Discipline"], ["fpl", "FPL"]];
  // Column: [key, header, group, value(r), decimals, rate?, title]
  const OCOLS = (() => {
    const s = (i) => (r) => r.s[i], d2 = 2;
    const c = {
      price: ["price", "£", "", (r) => r.price, 1, false, "Price now (£m)"],
      apps: ["apps", "Apps", "", (r) => r.apps, 0, false, "Appearances (games for teams)"],
      starts: ["starts", "Starts", "", s(OI.ST), 0, false, "Starts"],
      mins: ["mins", "Mins", "", s(OI.M), 0, false, "Minutes played"],
      xg: ["xg", "xG", "", s(OI.XG), d2, true, "Expected goals (includes penalties)"],
      g: ["g", "G", "", s(OI.G), 0, true, "Goals"],
      gxg: ["gxg", "G−xG", "", (r) => r.s[OI.G] - r.s[OI.XG], d2, true, "Goals minus xG: above 0 is finishing hot, below 0 is due"],
      xgi: ["xgi", "xGI", "", (r) => r.s[OI.XG] + r.s[OI.XA], d2, true, "Expected goal involvements"],
      gi: ["gi", "GI", "", (r) => r.s[OI.G] + r.s[OI.A], 0, true, "Goal involvements"],
      xa: ["xa", "xA", "", s(OI.XA), d2, true, "Expected assists"],
      a: ["a", "A", "", s(OI.A), 0, true, "Assists"],
      axa: ["axa", "A−xA", "", (r) => r.s[OI.A] - r.s[OI.XA], d2, true, "Assists minus xA"],
      thr: ["thr", "Threat", "", s(OI.THR), 1, true, "FPL ICT threat"],
      cre: ["cre", "Creat.", "", s(OI.CRE), 1, true, "FPL ICT creativity"],
      inf: ["inf", "Infl.", "", s(OI.INF), 1, true, "FPL ICT influence"],
      ict: ["ict", "ICT", "", (r) => r.s[OI.INF] + r.s[OI.CRE] + r.s[OI.THR], 1, true, "ICT index (influence + creativity + threat)"],
      pm: ["pm", "PM", "", s(OI.PM), 0, true, "Penalties missed"],
      ps: ["ps", "PS", "", s(OI.PS), 0, true, "Penalties saved"],
      xpts: ["xpts", "xPts", "", (r) => r.xpts, d2, true, "Expected points from each match's underlying numbers"],
      bps: ["bps", "BPS", "", s(OI.BPS), 0, true, "Bonus points system score"],
      b: ["b", "B", "", s(OI.B), 0, true, "Bonus points"],
      dc: ["dc", "DC", "", s(OI.DC), 0, true, "Defensive contributions"],
      dch: ["dch", "DC pts", "", (r) => r.dch, 0, true, "Matches that hit the defensive contribution threshold (+2 pts each)"],
      tk: ["tk", "Tkl", "", s(OI.TK), 0, true, "Tackles"],
      cbi: ["cbi", "CBI", "", s(OI.CBI), 0, true, "Clearances, blocks and interceptions"],
      rec: ["rec", "Rec", "", s(OI.REC), 0, true, "Recoveries"],
      cs: ["cs", "CS", "", s(OI.CS), 0, true, "Clean sheets"],
      gc: ["gc", "GC", "", s(OI.GC), 0, true, "Goals conceded"],
      xgc: ["xgc", "xGC", "", s(OI.XGC), d2, true, "Expected goals conceded"],
      gp: ["gp", "Prevented", "", (r) => r.s[OI.XGC] - r.s[OI.GC], d2, true, "xGC minus goals conceded: above 0 is better than expected"],
      sv: ["sv", "Saves", "", s(OI.SV), 0, true, "Saves"],
      yc: ["yc", "YC", "", s(OI.YC), 0, true, "Yellow cards"],
      rc: ["rc", "RC", "", s(OI.RC), 0, true, "Red cards"],
      og: ["og", "OG", "", s(OI.OG), 0, true, "Own goals"],
      pts: ["pts", "Pts", "", s(OI.PTS), 0, true, "FPL points"],
      pxp: ["pxp", "Pts−xPts", "", (r) => r.s[OI.PTS] - r.xpts, d2, true, "Points minus expected points: above 0 is running hot"],
      ppm: ["ppm", "Pts/£m", "", (r) => (r.price ? r.s[OI.PTS] / r.price : 0), d2, false, "Points per £1m of current price"],
      sel: ["sel", "Sel%", "", (r) => r.sel, 1, false, "Selected by (overall)"],
      lg: ["lg", "League%", "", (r) => r.lg, 0, false, "Owned in Bring It On!"],
      pen: ["pen", "Pens", "", (r) => r.ord?.[0], 0, false, "Penalty order (1 = first choice)"],
      cor: ["cor", "Corners", "", (r) => r.ord?.[1], 0, false, "Corners and indirect free kicks order"],
      fk: ["fk", "FKs", "", (r) => r.ord?.[2], 0, false, "Direct free kicks order"],
    };
    const G = (g, ...ks) => ks.map((k) => [...c[k].slice(0, 2), g, ...c[k].slice(3)]);
    return {
      key: [...G("", "price", "apps", "mins"), ...G("Goal threat", "xg", "g"), ...G("Goal involvement", "xgi", "gi"), ...G("Creativity", "xa", "a"), ...G("FPL", "xpts", "bps", "b", "dc", "pts")],
      threat: [...G("", "price", "apps", "mins"), ...G("Goal threat", "g", "xg", "gxg", "thr", "pm"), ...G("Involvement", "gi", "xgi"), ...G("FPL", "pts")],
      creativity: [...G("", "price", "apps", "mins"), ...G("Creativity", "a", "xa", "axa", "cre"), ...G("Involvement", "gi", "xgi"), ...G("FPL", "pts")],
      involvement: [...G("", "price", "apps", "starts", "mins"), ...G("ICT index", "inf", "cre", "thr", "ict"), ...G("Bonus", "bps", "b"), ...G("FPL", "pts")],
      setpieces: [...G("", "price", "mins"), ...G("Duties (order)", "pen", "cor", "fk"), ...G("Output", "g", "xg", "a", "xa", "pm"), ...G("FPL", "pts")],
      defending: [...G("", "price", "apps", "mins"), ...G("Defensive actions", "tk", "cbi", "rec", "dc", "dch"), ...G("Team defence", "cs", "gc", "xgc", "gp"), ...G("FPL", "pts")],
      gk: [...G("", "price", "apps", "mins"), ...G("Shot stopping", "sv", "ps", "gc", "xgc", "gp"), ...G("Clean sheets", "cs"), ...G("FPL", "bps", "b", "pts")],
      discipline: [...G("", "price", "apps", "mins"), ...G("Cards", "yc", "rc"), ...G("Mistakes", "og", "pm"), ...G("FPL", "pts")],
      fpl: [...G("", "price", "apps", "mins"), ...G("Ownership", "sel", "lg"), ...G("Points", "pts", "xpts", "pxp", "ppm"), ...G("Bonus", "bps", "b")],
    };
  })();
  async function loadOptaGws() {
    const last = Math.max(1, gwCur);
    const need = []; for (let g = 1; g <= last; g++) if (!OS.gw[g]) need.push(g);
    await Promise.all(need.map((g) => fetch(`api/gwstats/${g}`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && j.els) OS.gw[g] = j; }).catch(() => null)));
    return last;
  }
  // Sum each player's (or team's) gameweek records over the filters.
  function optaRows() {
    const FX = {}; D.fixtures.forEach((f) => (FX[f[0]] = f));
    const fxOk = (team, ids) => ids.some((id) => { const f = FX[id]; if (!f) return OS.venue === "all" && OS.f0 <= 1 && OS.f1 >= 5; const home = f[2] === team, away = f[3] === team; if (!home && !away) return OS.venue === "all"; const fdr = home ? f[4] : f[5];
      return (OS.venue === "all" || (OS.venue === "home") === home) && fdr >= OS.f0 && fdr <= OS.f1; });
    const mine = new Set(baseSquad().map((p) => p[0])), out = {}, teams = {};
    for (let g = OS.g0; g <= OS.g1; g++) {
      const gd = OS.gw[g]; if (!gd) continue;
      for (const [id, rec] of Object.entries(gd.els)) {
        const e = E[id]; if (!e) continue;
        if (!fxOk(e.team, rec[OI.FX] || [])) continue;
        const r = (out[id] ||= { e, s: new Array(25).fill(0), apps: 0, xpts: 0, dch: 0, fx: new Set() });
        for (let i = 0; i < 25; i++) r.s[i] += rec[i];
        r.apps++; (rec[OI.FX] || []).forEach((x) => r.fx.add(x));
        const xp = deservedPts(e.element_type, [rec[OI.M], rec[OI.PTS], rec[OI.XG], rec[OI.XA], rec[OI.XGC], rec[OI.SV], rec[OI.B], rec[OI.DC]]);
        const hit = e.element_type >= 2 && rec[OI.DC] >= (e.element_type === 2 ? 10 : 12);
        r.xpts += xp; if (hit) r.dch++;
        // team totals: attacking and defensive actions from everyone, goals conceded from the keepers
        // (only matches played for his current club, so mid-season transfers don't add fixtures)
        const own_ = (rec[OI.FX] || []).filter((x) => FX[x] && (FX[x][2] === e.team || FX[x][3] === e.team));
        if (!own_.length) continue;
        const t = (teams[e.team] ||= { team: e.team, s: new Array(25).fill(0), apps: 0, xpts: 0, dch: 0, fx: new Set() });
        [OI.M, OI.ST, OI.G, OI.A, OI.XG, OI.XA, OI.B, OI.BPS, OI.DC, OI.CBI, OI.REC, OI.TK, OI.YC, OI.RC, OI.OG, OI.PS, OI.PM, OI.INF, OI.CRE, OI.THR, OI.PTS, OI.SV].forEach((i) => (t.s[i] += rec[i]));
        if (e.element_type === 1) { t.s[OI.XGC] += rec[OI.XGC]; t.s[OI.GC] += rec[OI.GC]; t.s[OI.CS] += rec[OI.CS]; }
        own_.forEach((x) => t.fx.add(x)); t.xpts += xp; if (hit) t.dch++;
        // an own goal counts for the opponent (team goals were short by 1-3 for 11 clubs before; GW15)
        if (rec[OI.OG]) { const f = FX[own_[0]], o = f[2] === e.team ? f[3] : f[2]; (teams[o] ||= { team: o, s: new Array(25).fill(0), apps: 0, xpts: 0, dch: 0, fx: new Set() }).s[OI.G] += rec[OI.OG]; }
      }
    }
    if (OS.unit === "teams") return Object.values(teams).map((t) => ({ ...t, apps: t.fx.size, name: T[t.team].name, short: T[t.team].short, price: 0, teamRow: true }));
    return Object.values(out).map((r) => ({ ...r, id: r.e.id, price: r.e.now_cost / 10, sel: +r.e.selected_by_percent || 0, lg: Math.round((own[r.e.id] || 0) * 100), mine: mine.has(r.e.id),
      ord: [r.e.penalties_order || null, r.e.corners_and_indirect_freekicks_order || null, r.e.direct_freekicks_order || null] }));
  }
  function optaVal(r, col) {
    let v = col[3](r); if (v == null) return null;
    if (col[5]) {
      const per = OS.unit === "teams" ? (OS.per === "total" ? 1 : r.apps) : OS.per === "app" ? r.apps : OS.per === "start" ? r.s[OI.ST] : OS.per === "90" ? r.s[OI.M] / 90 : 1;
      v = per ? v / per : 0;
      if (OS.pm && OS.unit === "players" && r.price) v /= r.price;
    }
    return v;
  }
  function optaInsights(list) {
    const span = OS.g1 - OS.g0 + 1, enough = (r) => r.s[OI.M] >= span * 90 * 0.4, p90 = (r, v) => (r.s[OI.M] ? (v * 90) / r.s[OI.M] : 0);
    const ok = (r) => r.mine || buySecure(r.e).ok, ins = [];
    const due = list.filter((r) => enough(r) && r.e.element_type >= 2 && ok(r)).sort((a, b) => (b.s[OI.XG] - b.s[OI.G]) - (a.s[OI.XG] - a.s[OI.G]))[0];
    if (due && due.s[OI.XG] - due.s[OI.G] >= 1.5) ins.push({ k: "good", lab: "Projection", t: `Due a goal: ${esc(due.e.web_name)} (${tShort(due.e.team)}, £${due.price.toFixed(1)}m)${due.mine ? " · yours" : ""}`, d: `${due.s[OI.G]} goal${due.s[OI.G] === 1 ? "" : "s"} from ${due.s[OI.XG].toFixed(2)} xG in GW${OS.g0}–${OS.g1}. The chances are there; finishing usually catches up.` });
    const barg = list.filter((r) => enough(r) && r.e.element_type >= 3 && r.price <= 6.5 && ok(r)).sort((a, b) => p90(b, b.s[OI.XG] + b.s[OI.XA]) - p90(a, a.s[OI.XG] + a.s[OI.XA]))[0];
    if (barg) ins.push({ k: "good", lab: "Projection", t: `Best value threat: ${esc(barg.e.web_name)} (${tShort(barg.e.team)}, £${barg.price.toFixed(1)}m)${barg.mine ? " · yours" : ""}`, d: `${p90(barg, barg.s[OI.XG] + barg.s[OI.XA]).toFixed(2)} xGI per 90, the most of any regular starter at £6.5m or less. Passes the buy checks (fit, regular starter, 45+ minutes last match).` });
    const mineL = list.filter((r) => r.mine && r.e.element_type >= 2 && r.s[OI.M] >= 270);
    const hot = [...mineL].sort((a, b) => (b.s[OI.PTS] - b.xpts) - (a.s[OI.PTS] - a.xpts))[0];
    if (hot && hot.s[OI.PTS] - hot.xpts >= 8) ins.push({ k: "warn", lab: "Projection", t: `Running hot: ${esc(hot.e.web_name)}`, d: `${hot.s[OI.PTS]} points from ${hot.xpts.toFixed(1)} expected. Good while it lasts, but don't pay a hit to keep him over a player with better underlying numbers.` });
    const cold = [...mineL].sort((a, b) => p90(a, a.xpts) - p90(b, b.xpts))[0];
    if (cold) ins.push({ k: "info", lab: "Fact", t: `Weakest underlying numbers in your squad: ${esc(cold.e.web_name)}`, d: `${p90(cold, cold.xpts).toFixed(2)} expected points per 90 (${cold.s[OI.PTS]} actual points, ${cold.s[OI.M]} minutes). ${(() => { const mv = GWE.eng ? GWE.eng.adv.filter((x) => x.act && x.act.a === "xfer") : null; if (!mv) return "A candidate to replace when a transfer is free."; if (mv.some((x) => x.act.out === cold.e.id)) return `Your GW${gwNext} plan sells him.`; return `A season-long figure that ignores fixtures: your GW${gwNext} plan ${mv.length ? `sells ${mv.map((x) => esc(E[x.act.out].web_name)).join(", ")} first` : "rolls the transfer"}${GWE.eng.adv.some((x) => x.jw && x.jw.y === "xi" && (x.jw.pairs || []).some((pr) => pr[1] === cold.e.id)) ? ` and starts ${esc(cold.e.web_name)} this week` : ""}. Replace him later if the numbers stay low.`; })()}` });
    const LB = { Fact: "lab-fact", Projection: "lab-proj" };
    return ins.length ? `<ul class="insights os-ins">${ins.map((i) => `<li class="${i.k}"><div><div class="t">${i.t} <span class="lab ${LB[i.lab]}">${i.lab}</span></div><div class="d">${i.d}</div></div></li>`).join("")}</ul>` : "";
  }
  // Stat leaders: the same insights over the whole season (GW1 to now, all venues and fixtures), whatever the Opta
  // tab's filters are set to.
  async function renderStatIns() {
    const box = $("#statIns"); if (!box) return;
    if (!GWE.eng) GWE.eng = await gwEngine().catch(() => null); // the weakest-player card follows the GW plan
    const last = await loadOptaGws(); if (!document.body.contains(box)) return;
    const keep = { g0: OS.g0, g1: OS.g1, venue: OS.venue, f0: OS.f0, f1: OS.f1 };
    Object.assign(OS, { g0: 1, g1: last, venue: "all", f0: 1, f1: 5 });
    let html = ""; try { html = optaInsights(optaRows()); } catch (e) { console.error(e); } finally { Object.assign(OS, keep); }
    box.innerHTML = `<div class="panel-head"><h3>What the underlying numbers say</h3><span class="note">GW1–${last}, from FPL's Opta stats</span></div>${html || `<p class="note">Nothing stands out this week.</p>`}`;
  }
  function drawOptaTable() {
    const nq = (x) => norm(x).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const box = $("#osTable"); if (!box) return;
    const cols = OCOLS[OS.cat].filter((c) => OS.unit === "players" || !["price", "sel", "lg", "ppm", "pen", "cor", "fk", "starts", "mins"].includes(c[0]));
    if (!cols.some((c) => c[0] === OS.sort)) { OS.sort = (cols.find((c) => c[0] === "pts") || cols[cols.length - 1])[0]; OS.dir = -1; }
    let list = optaRows();
    const all = list;
    if (OS.unit === "players") {
      const span = OS.g1 - OS.g0 + 1, q = nq(OS.q);
      list = list.filter((r) => (OS.pos === "all" || (OS.pos === "mine" ? r.mine : r.e.element_type === +OS.pos)) && r.price * 10 >= OS.p0 && r.price * 10 <= OS.p1
        && (!q || nq(r.e.web_name).includes(q) || nq(T[r.e.team].name).includes(q) || nq(T[r.e.team].short) === q)
        && (!OS.low || r.s[OI.M] >= span * 90 * 0.3));
    } else if (OS.q) { const q = nq(OS.q); list = list.filter((r) => nq(r.name).includes(q) || nq(r.short) === q); }
    const sc = cols.find((c) => c[0] === OS.sort);
    list.sort((a, b) => { const x = optaVal(a, sc), y = optaVal(b, sc); return x == null && y == null ? 0 : x == null ? 1 : y == null ? -1 : (x - y) * OS.dir; });
    const shown = list.slice(0, OS.n);
    const fmt = (v, c) => (v == null ? "–" : (c[5] && OS.per !== "total") || (OS.pm && c[5]) ? v.toFixed(c[4] === 0 ? 2 : c[4]) : v.toFixed(c[4]));
    const groups = []; cols.forEach((c) => { const l = groups[groups.length - 1]; if (l && l.g === c[2]) l.n++; else groups.push({ g: c[2], n: 1 }); });
    let gi = 0; const gcls = groups.map((g) => (g.g ? (gi++ % 2 ? "g-b" : "g-a") : ""));
    const colCls = []; groups.forEach((g, i) => { for (let k = 0; k < g.n; k++) colCls.push(gcls[i] + (k === 0 && g.g ? " g-start" : "")); });
    const nameCell = (r) => OS.unit === "teams"
      ? `<td class="os-name"><span class="os-pl">${T[r.team]?.code != null ? `<img src="kit/${T[r.team].code}.png" alt="" width="26" height="26" loading="lazy" onerror="this.remove()">` : ""}<span><strong>${esc(r.name)}</strong><small>${esc(r.short)}</small></span></span></td>`
      : `<td class="os-name"><span class="os-pl"><span class="os-pos p${r.e.element_type}">${POSN(r.e)}</span><span><strong>${esc(r.e.web_name)}</strong>${r.mine ? ` <span class="pill acc">Yours</span>` : ""}<small>${tShort(r.e.team)}</small></span></span></td>`;
    // A search that finds a few players (e.g. "Full Opta stats" from a player's page) shows their full stats first, as the
    // table (sideways scroll on phones) rather than one-line rows, with the general insights below it (fixed GW15).
    // The four player insights moved to Players → Stat leaders (owner, GW15): the Opta tab is the stats table only.
    const found = OS.unit === "players" && !!OS.q && shown.length > 0 && shown.length <= 5, ins = "";
    box.innerHTML = `${found ? "" : ins}
      ${found ? `<div class="os-cards">${shown.map((r) => `<div class="os-card ${r.mine ? "mine" : ""}"><div class="os-card-h" data-opid="${r.e.id}" role="link" tabindex="0">${nameCell(r).replace(/^<td class="os-name">|<\/td>$/g, "")}<span class="note">Open his page →</span></div>
        <div class="os-card-g">${cols.map((c) => `<div><span class="k" title="${esc(c[6])}">${c[1]}</span><b>${c[0] === "price" ? `£${r.price.toFixed(1)}m` : fmt(optaVal(r, c), c)}</b></div>`).join("")}</div></div>`).join("")}</div>` : ""}
      <div class="tbl-wrap os-wrap ${OS.unit === "players" && !found ? "cmpct" : ""} ${found ? "os-found" : ""}" data-cl="${esc(sc ? sc[1] : "")}"><table class="os-tbl">
        <thead><tr class="os-grp"><th class="os-name"></th>${groups.map((g, i) => `<th colspan="${g.n}" class="${gcls[i]} ${g.g ? "g-start" : ""}">${esc(g.g)}</th>`).join("")}</tr>
        <tr><th class="os-name">${OS.unit === "teams" ? "Team" : "Player"}</th>${cols.map((c, i) => `<th class="n ${colCls[i]} ${OS.sort === c[0] ? "on" : ""}" title="${esc(c[6])}"><button data-ossort="${c[0]}">${OS.unit === "teams" && c[0] === "apps" ? "Games" : c[1]}<span class="ar">${OS.sort === c[0] ? (OS.dir < 0 ? "▼" : "▲") : "↕"}</span></button></th>`).join("")}</tr></thead>
        <tbody>${shown.map((r) => `<tr class="${r.mine ? "mine" : ""} ${OS.unit === "players" ? "os-click" : ""}" ${OS.unit === "players" ? `data-opid="${r.e.id}" data-cid="${r.e.id}" data-cv="${esc(sc[0] === "price" ? "£" + r.price.toFixed(1) + "m" : fmt(optaVal(r, sc), sc))}" tabindex="0" title="Open ${esc(r.e.web_name)}'s page"` : ""}>${nameCell(r)}${cols.map((c, i) => `<td class="n ${colCls[i]} ${OS.sort === c[0] ? "on" : ""}">${c[0] === "price" ? `£${r.price.toFixed(1)}m` : fmt(optaVal(r, c), c)}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${cols.length + 1}" class="note">No ${OS.unit} match these filters.</td></tr>`}</tbody>
      </table></div>
      <div class="os-foot"><span class="note">Showing ${shown.length} of ${list.length} ${OS.unit}</span>${list.length > shown.length ? `<button class="btn sm" id="osMore">Show 50 more</button>` : ""}</div>${found ? ins : ""}`;
    box.querySelectorAll("[data-ossort]").forEach((b) => b.addEventListener("click", () => { const k = b.dataset.ossort; if (OS.sort === k) OS.dir *= -1; else { OS.sort = k; OS.dir = ["gc", "xgc", "yc", "rc", "og", "pm", "price"].includes(k) ? 1 : -1; } drawOptaTable(); }));
    $("#osMore")?.addEventListener("click", () => { OS.n += 50; drawOptaTable(); });
    box.querySelectorAll("[data-opid]").forEach((tr) => { const go = () => renderOptaPlayer(+tr.dataset.opid); tr.addEventListener("click", go); tr.addEventListener("keydown", (ev) => { if (ev.key === "Enter") go(); }); });
  }
  // ---------- Opta stats: one player's page (opens from a row in the table) ----------
  const OP = { id: null, season: "cur", venue: "all", win: "season", basis: "90", bars: window.innerWidth < 600 ? 5 : 10, dcBase: "starts" };
  // One player's (or every player's) gameweek records under the page filters.
  function opRecs(e, last) {
    const FX = OP.FX || (OP.FX = Object.fromEntries(D.fixtures.map((f) => [f[0], f])));
    const g0 = OP.win === "season" ? 1 : Math.max(1, last - (OP.win === "6" ? 5 : 2));
    const out = [];
    for (let g = g0; g <= last; g++) {
      const rec = OS.gw[g]?.els[e.id]; if (!rec) continue;
      const fx = (rec[OI.FX] || []).map((id) => FX[id]).filter(Boolean).map((f) => ({ home: f[2] === e.team, opp: f[2] === e.team ? f[3] : f[2], fdr: f[2] === e.team ? f[4] : f[5], mine: f[2] === e.team || f[3] === e.team }));
      if (OP.venue !== "all" && !fx.some((f) => f.mine && (OP.venue === "home") === f.home)) continue;
      out.push({ g, rec, fx });
    }
    return { recs: out, g0, span: last - g0 + 1 };
  }
  function opAgg(e, recs) {
    const s = new Array(25).fill(0); let xpts = 0, xcs = 0, dcHit = 0, dcHitSt = 0;
    const thr = e.element_type === 2 ? 10 : 12;
    recs.forEach(({ rec }) => {
      for (let i = 0; i < 25; i++) s[i] += rec[i];
      xpts += deservedPts(e.element_type, [rec[OI.M], rec[OI.PTS], rec[OI.XG], rec[OI.XA], rec[OI.XGC], rec[OI.SV], rec[OI.B], rec[OI.DC]]);
      if (rec[OI.M] >= 60) xcs += Math.exp(-rec[OI.XGC]);
      if (e.element_type > 1 && rec[OI.DC] >= thr) { dcHit++; if (rec[OI.ST]) dcHitSt++; }
    });
    return { s, xpts, xcs, dcHit, dcHitSt, apps: recs.length, starts: s[OI.ST], mins: s[OI.M], thr };
  }
  const opDiv = (a) => (OP.basis === "90" ? a.mins / 90 : OP.basis === "game" ? a.apps : 1) || 1;
  const OP_METRICS = {
    att: [["xg", "Expected goals", (a) => a.s[OI.XG], "Includes penalties (FPL doesn't publish penalty xG per match)"], ["g", "Goals", (a) => a.s[OI.G]], ["xa", "Expected assists", (a) => a.s[OI.XA]], ["a", "Assists", (a) => a.s[OI.A]],
      ["xgi", "Expected goal involvements", (a) => a.s[OI.XG] + a.s[OI.XA]], ["thr", "Threat (ICT)", (a) => a.s[OI.THR]], ["cre", "Creativity (ICT)", (a) => a.s[OI.CRE]], ["bps", "Bonus points system", (a) => a.s[OI.BPS]]],
    def: [["cs", "Clean sheets", (a) => a.s[OI.CS]], ["xcs", "Expected clean sheets", (a) => a.xcs, "From each 60+ minute match's xG conceded"], ["xgc", "Expected goals conceded", (a) => a.s[OI.XGC], "Lower is better", true], ["gc", "Goals conceded", (a) => a.s[OI.GC], "Lower is better", true],
      ["tk", "Tackles", (a) => a.s[OI.TK]], ["cbi", "Clearances, blocks, interceptions", (a) => a.s[OI.CBI]], ["rec", "Recoveries", (a) => a.s[OI.REC]], ["sv", "Saves", (a) => a.s[OI.SV], "", false, 1]],
  };
  const ordinalN = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
  async function renderOptaPlayer(id) {
    OP.id = id; const e = E[id]; if (!e) return;
    const last = await loadOptaGws(); if (view !== "opta" || OP.id !== id) return;
    const H = await pcHist(id); if (view !== "opta" || OP.id !== id) return;
    const app = $("#app"), t = e.element_type, mine = baseSquad().some((p) => p[0] === id);
    // One decision across the site (GW15: this page said "Keep N.Jackson" while the GW plan sold him): your players'
    // verdict follows the gameweek engine's plan.
    if (mine && !GWE.eng) { try { GWE.eng = await gwEngine(); } catch (err) { /* plan unavailable: own verdict */ } if (view !== "opta" || OP.id !== id) return; }
    const planX = mine && GWE.eng ? GWE.eng.adv.find((x) => x.act && x.act.a === "xfer" && x.act.out === id) : null;
    const { recs, span } = opRecs(e, last), A = opAgg(e, recs), div = opDiv(A);
    const fmt = (v, d = 2) => (OP.basis === "total" && Number.isInteger(v) ? String(v) : v.toFixed(d));
    // position pool for percentiles: same position, enough minutes in the same window and venue
    const minM = Math.max(270, span * 90 * 0.3);
    const pool = Object.values(E).filter((x) => x.element_type === t && x.id !== id).map((x) => opAgg(x, opRecs(x, last).recs)).filter((a) => a.mins >= minM);
    const pctl = (v, f, low) => { if (!pool.length) return null; const vals = pool.map((a) => f(a) / opDiv(a)); const below = vals.filter((x) => (low ? x > v : x < v)).length, eq = vals.filter((x) => x === v).length; return Math.round(((below + eq / 2) / vals.length) * 100); };
    const metricRows = (list) => list.filter((m) => !m[5] || t === m[5]).map(([k, l, f, sub, low]) => { const v = f(A) / div, p = pctl(v, f, low);
      return `<div class="op-m"><div class="op-ml">${l}${sub ? `<small>${sub}</small>` : ""}</div><div class="op-mv">${fmt(v)}</div><div class="op-bar"><i class="${p == null ? "" : p >= 67 ? "hi" : p >= 34 ? "mid" : "lo"}" style="width:${p ?? 0}%"></i></div><div class="op-mp">${p == null ? "–" : ordinalN(p)}</div></div>`; }).join("");
    const basisTxt = { 90: "per 90 minutes", game: "per game", total: "totals" }[OP.basis];
    const scope = `2026/27 · ${{ all: "all fixtures", home: "home", away: "away" }[OP.venue]} · ${OP.win === "season" ? `${span} gameweeks` : `last ${OP.win} gameweeks`} · ${basisTxt}`;
    const oppL = (fx) => fx.filter((f) => f.mine).map((f) => `${tShort(f.opp).toUpperCase()} <small>(${f.home ? "H" : "A"})</small>`).join(" + ") || "–";
    // points vs xPts bars
    const shown = OP.bars === "all" ? recs : recs.slice(-OP.bars), maxP = Math.max(4, ...shown.map((r) => Math.max(r.rec[OI.PTS], deservedPts(t, [r.rec[OI.M], 0, r.rec[OI.XG], r.rec[OI.XA], r.rec[OI.XGC], r.rec[OI.SV], r.rec[OI.B], r.rec[OI.DC]]))));
    const bars = shown.map((r) => { const xp = deservedPts(t, [r.rec[OI.M], 0, r.rec[OI.XG], r.rec[OI.XA], r.rec[OI.XGC], r.rec[OI.SV], r.rec[OI.B], r.rec[OI.DC]]), p = r.rec[OI.PTS];
      return `<div class="op-col" title="GW${r.g}: ${p} pts, ${xp.toFixed(1)} xPts"><b>${p}</b><div class="op-pair"><i class="pt" style="height:${Math.max(0, p) / maxP * 100}%"></i><i class="xp" style="height:${xp / maxP * 100}%"></i></div><span>${oppL(r.fx)}</span><small>GW${r.g}</small></div>`; }).join("");
    const ovr = [["Points", A.s[OI.PTS], A.xpts, "xPts"], ["Goals", A.s[OI.G], A.s[OI.XG], "xG"], ["Assists", A.s[OI.A], A.s[OI.XA], "xA"]].concat(t <= 2 ? [["Goals conceded", A.s[OI.GC], A.s[OI.XGC], "xGC", true]] : []).map(([l, act, exp, u, low]) => {
      const a = act / div, x = exp / div, d = a - x, good = low ? d < 0 : d > 0, scale = Math.max(a, x, 0.01) * 1.25;
      return `<div class="op-ov"><div class="op-ovh"><span>${l}</span><span class="pill ${Math.abs(d) < 0.005 ? "" : good ? "ok" : "bad"}">${d > 0 ? "↑" : d < 0 ? "↓" : ""} ${d > 0 ? "+" : ""}${d.toFixed(2)}</span></div><div class="op-ovv"><strong>${a.toFixed(2)}</strong> <span class="note">vs ${x.toFixed(2)} ${u}</span></div><div class="op-ovbar"><i style="width:${Math.min(100, (a / scale) * 100)}%"></i><b style="left:${Math.min(100, (x / scale) * 100)}%"></b></div></div>`; }).join("");
    // defensive contribution
    const dcRecs = OP.dcBase === "starts" ? recs.filter((r) => r.rec[OI.ST]) : recs, dcHits = dcRecs.filter((r) => r.rec[OI.DC] >= A.thr).length, dcRate = dcRecs.length ? dcHits / dcRecs.length : 0;
    const dcMax = Math.max(A.thr * 1.5, ...recs.map((r) => r.rec[OI.DC]));
    const dcBars = recs.map((r) => `<div class="op-dc" title="GW${r.g}: ${r.rec[OI.DC]}"><div class="op-dcb"><i class="${r.rec[OI.DC] >= A.thr ? "hit" : ""}" style="height:${(r.rec[OI.DC] / dcMax) * 100}%"></i></div><b>${r.rec[OI.DC]}</b><small>GW${r.g}</small></div>`).join("");
    const dc90 = A.mins ? (A.s[OI.DC] / A.mins) * 90 : 0;
    const rel = dcRate >= 0.5 ? ["ok", "Reliable source"] : dcRate >= 0.25 ? ["", "Occasional"] : ["bad", "Rarely hits"];
    // next six
    const six = []; for (let k = 0; k < 6 && gwNext + k <= 38; k++) { const l = teamFx[e.team][gwNext + k] || []; six.push(`<div class="op-six fdr-top${l.length ? Math.max(...l.map((f) => f.fdr)) : 0}"><span class="k">GW ${gwNext + k}</span><strong class="op-opp">${l.length ? l.map((f) => `${tShort(f.opp).toUpperCase()} <small>(${f.home ? "H" : "A"})</small>`).join(" + ") : "Blank"}</strong><span class="op-pp">${predPer(e, k).toFixed(1)}</span><span class="k">Pred pts</span><span class="note">${Math.round(predMins(e, k))} xMins</span></div>`); }
    // analyst verdict
    const TO = gwTO(), rankL = Object.values(E).filter((x) => x.element_type === t && isFit(x)).sort((a, b) => expertScore(b, 5, TO) - expertScore(a, 5, TO));
    const rk = rankL.findIndex((x) => x.id === id) + 1, bs = buySecure(e), mo = momentum(e), sc = sellCase(e), xp5 = expertScore(e, 5, TO);
    const luck = A.s[OI.PTS] - A.xpts;
    const verdict = planX
      ? { k: "bad", t: `Sell ${esc(e.web_name)} for ${esc(E[planX.act.inn].web_name)} (your GW${gwNext} plan)`, d: `The plan's move adds ${planX.act.gain.toFixed(1)} xP over the next 5 gameweeks to your best XI${planX.act.hit ? ", after the −4 hit" : ""}. ${esc(e.web_name)} projects ${xp5.toFixed(1)} over 5, ${ordinalN(rk)} of ${rankL.length} ${POSN(e)}s: a decent player, but the swap is better. ${sc.txt ? sc.txt.charAt(0).toUpperCase() + sc.txt.slice(1) + ". " : ""}See Gameweek → Transfers for the full call.` }
      : mine
      ? { k: sc.cold && !mo.hold ? "warn" : "good", t: mo.hold ? `Keep ${esc(e.web_name)} this week` : sc.cold ? `${esc(e.web_name)} is a sell candidate` : `Keep ${esc(e.web_name)}`, d: `${xp5.toFixed(1)} projected points over the next 5 gameweeks, ${ordinalN(rk)} of ${rankL.length} ${POSN(e)}s. ${mo.hold ? `He returned last time (${mo.ret}) and faces ${mo.fxT}. ` : sc.txt ? `${sc.txt.charAt(0).toUpperCase() + sc.txt.slice(1)}. ` : ""}${GWE.eng ? "Your GW" + gwNext + " plan keeps him. " : ""}See Gameweek → Transfers for the full call.` }
      : bs.ok ? { k: rk <= 10 ? "good" : "", t: rk <= 10 ? `Worth buying: ${ordinalN(rk)} best ${POSN(e)} for the next 5 gameweeks` : `A possible buy, ${ordinalN(rk)} of ${rankL.length} ${POSN(e)}s`, d: `${xp5.toFixed(1)} projected points over 5 gameweeks. Passes the buy checks (fit, regular starter, 45+ minutes last match). ${Math.round((own[id] || 0) * 100)}% of your league own him${(own[id] || 0) <= 0.15 ? ", so he's a differential" : ""}.` }
      : { k: "bad", t: `Not a buy right now`, d: `${esc(e.web_name)} fails the buy checks: ${bs.why}.` };
    const lucky = Math.abs(luck) >= 6 ? { k: luck > 0 ? "warn" : "good", t: luck > 0 ? "Running hot" : "Due more points", d: `${A.s[OI.PTS]} points from ${A.xpts.toFixed(1)} expected (${luck > 0 ? "+" : ""}${luck.toFixed(1)}) in this window. ${luck > 0 ? "Expect fewer points if the underlying numbers don't improve." : "The underlying numbers deserve more; returns should follow."}` } : null;
    const st = { a: ["ok", "Fit"], d: ["warn", `Doubt${e.chance_of_playing_next_round != null ? ` ${e.chance_of_playing_next_round}%` : ""}`], i: ["bad", "Injured"], s: ["bad", "Suspended"], u: ["bad", "Unavailable"], n: ["bad", "Not in squad"] }[e.status] || ["", e.status];
    const seg = (attr, opts, v) => `<div class="seg" role="group">${opts.map(([k, l]) => `<button data-${attr}="${k}" aria-pressed="${String(k) === String(v)}">${l}</button>`).join("")}</div>`;
    const prev = (H.past || []).slice(-1)[0];
    const fullName = esc(`${e.first_name || ""} ${e.second_name || ""}`.trim());
    const posOrder = t >= 3 ? ["att", "def"] : ["def", "att"];
    const panelM = (k) => `<div class="panel op-panel"><div class="panel-head"><h3>${k === "att" ? "Attacking threat" : "Defending"}</h3><button class="btn sm" data-opback="1">Open in Opta stats →</button></div><p class="note">FPL (Opta) data · ${scope} · percentile against ${pool.length} other ${POSN(e)}s with enough minutes</p>${metricRows(OP_METRICS[k])}</div>`;
    app.innerHTML = `<section class="view op-view">
      <button class="btn sm op-backbtn" data-opback="0">← All players</button>
      <div class="op-hero">
        <div class="op-id"><img class="op-photo" src="photo/${e.code}.png" alt="" width="110" height="140" onerror="this.replaceWith(Object.assign(document.createElement('img'),{className:'op-photo kit',src:'kit/${T[e.team]?.code}${t === 1 ? "_1" : ""}.png',width:110,height:110}))">
          <div><h2 class="op-name">${esc(e.web_name)}</h2>${fullName && fullName !== esc(e.web_name) ? `<div class="note">${fullName}</div>` : ""}
          <div class="op-tags"><span class="pill">${POSN(e)}</span><span class="pill">${esc(T[e.team].name)}</span><span class="pill acc">£${price(e.now_cost)}m</span><span class="pill ${st[0]}">${st[1]}</span>${mine ? `<span class="pill acc">In your squad</span>` : ""}</div>
          ${e.news ? `<p class="note">${esc(e.news)}</p>` : ""}
          <div class="op-btns"><button class="btn pri" id="opCmp">Compare with…</button><button class="btn" data-opback="1">Full Opta stats</button></div></div></div>
        <div class="op-kpis"><div><span class="k">Season points</span><strong>${e.total_points}</strong></div><div><span class="k">Points / game</span><strong>${(+e.points_per_game || 0).toFixed(2)}</strong></div><div><span class="k">Ownership</span><strong>${(+e.selected_by_percent || 0).toFixed(1)}%</strong><small class="note">${Math.round((own[id] || 0) * 100)}% of your league</small></div><div><span class="k">Minutes / start</span><strong>${e.starts ? Math.round(e.minutes / e.starts) : "–"}</strong></div></div>
      </div>
      <div class="panel op-filters">
        <div><span class="k">Season</span>${seg("opseason", [["cur", "2026/27"], ["prev", prev ? prev.season_name : "Last season"]], OP.season)}</div>
        <div><span class="k">Venue</span>${seg("opven", [["all", "All"], ["home", "Home"], ["away", "Away"]], OP.venue)}</div>
        <div><span class="k">Window</span>${seg("opwin", [["season", "Season"], ["6", "Last 6"], ["3", "Last 3"]], OP.win)}</div>
        <div><span class="k">Basis</span>${seg("opbasis", [["90", "Per 90"], ["game", "Per game"], ["total", "Total"]], OP.basis)}</div>
      </div>
      ${OP.season === "prev" ? (prev ? `<div class="panel"><div class="panel-head"><h3>${esc(prev.season_name)} season</h3></div><div class="kpis">${[["Points", prev.total_points], ["Minutes", prev.minutes], ["Starts", prev.starts], ["Goals", prev.goals_scored], ["Assists", prev.assists], ["xG", (+prev.expected_goals || 0).toFixed(2)], ["xA", (+prev.expected_assists || 0).toFixed(2)], ["Clean sheets", prev.clean_sheets], ["Def. contributions", prev.defensive_contribution ?? "–"], ["Bonus", prev.bonus]].map(([k, v]) => `<div class="kpi"><span class="k">${k}</span><span class="v">${v}</span>${prev.minutes && typeof v !== "string" && !["Points", "Minutes", "Starts"].includes(k) ? `<span class="s">${((+v / prev.minutes) * 90).toFixed(2)} per 90</span>` : ""}</div>`).join("")}</div><p class="note">FPL only publishes season totals for earlier seasons, so match-by-match charts are for 2026/27.</p></div>` : `<div class="panel"><p class="note">No Premier League season before 2026/27 in FPL's data for this player.</p></div>`) : `
      <ul class="insights op-ins">${[verdict, lucky].filter(Boolean).map((i) => `<li class="${i.k}"><div><div class="t">${i.t} <span class="lab lab-proj">Projection</span></div><div class="d">${i.d}</div></div></li>`).join("")}</ul>
      ${recs.length ? `<div class="op-grid">
        <div class="panel"><div class="panel-head"><h3>Points vs expected points</h3>${seg("opbars", [[5, "Last 5"], [10, "Last 10"], ["all", "All"]], OP.bars)}</div><p class="note">${scope} · <span class="op-key pt"></span> Points <span class="op-key xp"></span> Expected points (what each match's underlying numbers were worth)</p><div class="op-chart">${bars}</div></div>
        <div class="panel"><div class="panel-head"><h3>Over / underperformance</h3></div><p class="note">Returns against what the underlying numbers expected (${basisTxt})</p>${ovr}</div>
      </div>
      ${panelM(posOrder[0])}
      ${t > 1 ? `<div class="panel"><div class="panel-head"><h3>Defensive contribution</h3><span class="pill ${rel[0]}">${rel[1]}</span></div><p class="note">Needs ${A.thr} or more ${t === 2 ? "clearances, blocks, interceptions and tackles" : "clearances, blocks, interceptions, tackles and recoveries"} in a match to bank 2 points.${t === 2 ? " Recoveries don't count for defenders." : ""}</p>
        <div class="op-dcw"><div class="op-dcs"><span class="k">Hit rate</span>${seg("opdc", [["starts", "Starts"], ["apps", "Appearances"]], OP.dcBase)}<strong class="op-big">${Math.round(dcRate * 100)}%</strong><span class="note">${dcHits} of ${dcRecs.length} ${OP.dcBase === "starts" ? "starts" : "appearances"} cleared the threshold</span><span class="k">Per 90</span><strong>${dc90.toFixed(2)} <small class="note">/ ${A.thr} needed</small></strong><div class="op-meter"><i style="width:${Math.min(100, (dc90 / A.thr) * 100)}%"></i></div></div>
        <div class="op-dcchart"><div class="op-thr" style="bottom:${(A.thr / dcMax) * 100}%"><span>${A.thr} threshold</span></div>${dcBars}</div></div></div>` : ""}
      ${panelM(posOrder[1])}` : `<div class="panel"><p class="note">No appearances in this window${OP.venue !== "all" ? ` at ${OP.venue}` : ""}.</p></div>`}
      <div class="panel" id="plNote">${notesPanelHTML(id)}</div>
      <div class="panel"><div class="panel-head"><h3>Next six gameweeks</h3><a href="#fixtures">Fixtures →</a></div><p class="note">Predicted points and expected minutes from the site's model (bookmaker odds for GW${gwNext}, FDR after).</p><div class="op-sixes">${six.join("")}</div></div>
      <div class="panel"><div class="panel-head"><h3>Gameweek log</h3></div><p class="note">Every appearance this season with minutes, returns and defensive actions.</p>
        <div class="tbl-wrap"><table class="op-log"><thead><tr><th>GW</th><th>Opponent</th><th class="n">Mins</th><th class="n">G</th><th class="n">A</th><th class="n">xG</th><th class="n">xA</th><th class="n">${t === 1 ? "Saves" : "DC"}</th><th class="n">BPS</th><th class="n">xPts</th><th class="n">Points</th></tr></thead>
        <tbody>${opRecs(e, last).recs.slice().reverse().map((r) => `<tr><td><strong>${r.g}</strong></td><td>${oppL(r.fx)}</td><td class="n">${r.rec[OI.M]}</td><td class="n">${r.rec[OI.G]}</td><td class="n">${r.rec[OI.A]}</td><td class="n">${r.rec[OI.XG].toFixed(2)}</td><td class="n">${r.rec[OI.XA].toFixed(2)}</td><td class="n">${t === 1 ? r.rec[OI.SV] : r.rec[OI.DC]}</td><td class="n">${r.rec[OI.BPS]}</td><td class="n">${deservedPts(t, [r.rec[OI.M], 0, r.rec[OI.XG], r.rec[OI.XA], r.rec[OI.XGC], r.rec[OI.SV], r.rec[OI.B], r.rec[OI.DC]]).toFixed(1)}</td><td class="n"><strong>${r.rec[OI.PTS]}</strong></td></tr>`).join("")}</tbody></table></div></div>`}
      <p class="note">Source: FPL's official Opta data, refreshed on every reload. Shots, shots in the box, big chances, key passes, shots and big chances conceded aren't in FPL's free data, so they aren't shown. xG includes penalties.</p>
    </section>`;
    window.scrollTo({ top: 0 });
    const set = (k, v) => { OP[k] = v; renderOptaPlayer(id); };
    app.querySelectorAll("[data-opseason]").forEach((b) => b.addEventListener("click", () => set("season", b.dataset.opseason)));
    app.querySelectorAll("[data-opven]").forEach((b) => b.addEventListener("click", () => set("venue", b.dataset.opven)));
    app.querySelectorAll("[data-opwin]").forEach((b) => b.addEventListener("click", () => set("win", b.dataset.opwin)));
    app.querySelectorAll("[data-opbasis]").forEach((b) => b.addEventListener("click", () => set("basis", b.dataset.opbasis)));
    app.querySelectorAll("[data-opbars]").forEach((b) => b.addEventListener("click", () => set("bars", b.dataset.opbars === "all" ? "all" : +b.dataset.opbars)));
    app.querySelectorAll("[data-opdc]").forEach((b) => b.addEventListener("click", () => set("dcBase", b.dataset.opdc)));
    app.querySelectorAll("[data-opback]").forEach((b) => b.addEventListener("click", () => { OP.id = null; if (b.dataset.opback === "1") OS.q = e.web_name; renderOpta(); }));
    const nRe = () => { const b = $("#plNote"); if (b) { b.innerHTML = notesPanelHTML(id); wireNotes(b, nRe); } }; wireNotes($("#plNote"), nRe);
    $("#opCmp").addEventListener("click", () => {
      const alt = Object.values(E).filter((x) => x.element_type === t && x.id !== id && buySecure(x).ok).sort((a, b) => expertScore(b, 5, TO) - expertScore(a, 5, TO))[0];
      PCX.mode = "compare"; PCX.a = id; PCX.clubA = e.team; if (alt) { PCX.b = alt.id; PCX.clubB = alt.team; }
      location.hash = "#predict";
    });
  }

  async function renderOpta() {
    $("#app").innerHTML = `<section class="view"><div class="panel-head"><h2>Opta stats</h2></div><p class="empty">Loading every gameweek's Opta stats from FPL…</p></section>`;
    if (OFF === undefined) await loadOfficial().catch(() => null);
    const last = await loadOptaGws();
    if (view !== "opta") return;
    if (OPEN_PID && E[OPEN_PID]) { const id = OPEN_PID; OPEN_PID = null; return renderOptaPlayer(id); }
    if (!Object.keys(OS.gw).length) { $("#app").innerHTML = `<section class="view"><div class="panel-head"><h2>Opta stats</h2></div><div class="err">Couldn't load the gameweek stats. Try again later.</div></section>`; return; }
    if (OS.g1 == null) OS.g1 = last;
    const prices = Object.values(E).map((e) => e.now_cost), pMin = Math.min(...prices), pMax = Math.max(...prices);
    if (OS.p0 == null) { OS.p0 = pMin; OS.p1 = pMax; }
    const seg = (attr, opts, v) => `<div class="seg" role="group">${opts.map(([k, l]) => `<button data-${attr}="${k}" aria-pressed="${k === v}">${l}</button>`).join("")}</div>`;
    const dual = (id, a, b, lo, hi, step, fmtv, label) => `<div class="os-sl"><span class="k">${label}</span><div class="dual"><span class="pill acc" id="${id}L">${fmtv(a)}</span><div class="dual-track"><input type="range" id="${id}A" min="${lo}" max="${hi}" step="${step}" value="${a}" aria-label="${label} from"><input type="range" id="${id}B" min="${lo}" max="${hi}" step="${step}" value="${b}" aria-label="${label} to"></div><span class="pill acc" id="${id}H">${fmtv(b)}</span></div></div>`;
    const sel = (id, opts, v) => `<select id="${id}">${opts.map(([k, l]) => `<option value="${k}" ${String(k) === String(v) ? "selected" : ""}>${l}</option>`).join("")}</select>`;
    $("#app").innerHTML = `
    <section class="view">
      <div class="panel-head"><h2>Opta stats</h2><span class="note">FPL's official Opta data for every player, GW1–${last}, summed over the gameweeks you choose. Tap a player for his page</span></div>
      <div class="panel os-panel">
        <div class="os-cats" role="tablist">${OCATS.map(([k, l]) => `<button role="tab" data-oscat="${k}" aria-selected="${OS.cat === k}">${l}</button>`).join("")}</div>
        <div class="os-row">${seg("osunit", [["players", "Players"], ["teams", "Teams"]], OS.unit)}${seg("osper", OS.unit === "teams" ? [["total", "Total"], ["app", "Per match"]] : [["total", "Total"], ["app", "Per app"], ["start", "Per start"], ["90", "Per 90"]], OS.per)}</div>
        <div class="os-filters">
          <div class="os-search"><label class="k" for="osQ">Search</label><div class="os-qw"><input type="text" id="osQ" placeholder="Search players or teams" value="${esc(OS.q)}" autocomplete="off" enterkeyhint="search"><button type="button" class="os-clear" id="osClear" aria-label="Clear search" ${OS.q ? "" : "hidden"}>✕ Clear</button></div></div>
          <label><span class="k">Position</span>${sel("osPos", [["all", "All positions"], ["1", "Goalkeepers"], ["2", "Defenders"], ["3", "Midfielders"], ["4", "Forwards"], ["mine", "Your squad"]], OS.pos)}</label>
          <label><span class="k">Venue</span>${sel("osVen", [["all", "Home and away"], ["home", "Home"], ["away", "Away"]], OS.venue)}</label>
          <label><span class="k">Season</span><select disabled><option>2026/27</option></select></label>
        </div>
        <div class="os-sliders">
          ${dual("osP", OS.p0, OS.p1, pMin, pMax, 1, (v) => `£${(v / 10).toFixed(1)}m`, "Price")}
          ${dual("osG", OS.g0, OS.g1, 1, last, 1, (v) => `GW${v}`, "Gameweeks")}
          ${dual("osF", OS.f0, OS.f1, 1, 5, 1, String, "Fixture difficulty")}
        </div>
        <div class="os-row"><label class="fx-toggle"><input type="checkbox" id="osLow" ${OS.low ? "checked" : ""}><span class="sw"></span>Hide low minutes</label><label class="fx-toggle"><input type="checkbox" id="osPm" ${OS.pm ? "checked" : ""}><span class="sw"></span>Per £1m</label></div>
      </div>
      <div class="panel" id="osTable"></div>
      <p class="note">Source: FPL's live gameweek data (Opta), refreshed on every reload; finished gameweeks are cached. xPts is what each match's underlying numbers were worth under FPL scoring. Not in FPL's free data: shots, shots on target, shots in the box, big chances, key passes, big chances created and passing, so those columns aren't shown. Non-penalty xG isn't shown either, because FPL doesn't publish penalty xG per match. Earlier seasons are in Player predictions → Compare two players.</p>
    </section>`;
    const redraw = () => { OS.n = 50; drawOptaTable(); };
    $("#app").querySelectorAll("[data-oscat]").forEach((b) => b.addEventListener("click", () => { OS.cat = b.dataset.oscat; $("#app").querySelectorAll("[data-oscat]").forEach((x) => x.setAttribute("aria-selected", x === b)); redraw(); }));
    $("#app").querySelectorAll("[data-osunit]").forEach((b) => b.addEventListener("click", () => { OS.unit = b.dataset.osunit; if (OS.unit === "teams" && !["total", "app"].includes(OS.per)) OS.per = "app"; renderOpta(); }));
    $("#app").querySelectorAll("[data-osper]").forEach((b) => b.addEventListener("click", () => { OS.per = b.dataset.osper; $("#app").querySelectorAll("[data-osper]").forEach((x) => x.setAttribute("aria-pressed", x === b)); redraw(); }));
    let qt; $("#osQ").addEventListener("input", (e) => { $("#osClear").hidden = !e.target.value; clearTimeout(qt); qt = setTimeout(() => { OS.q = e.target.value; redraw(); }, 200); });
    $("#osQ").addEventListener("keydown", (e) => { if (e.key === "Escape" && e.target.value) $("#osClear").click(); });
    $("#osClear").addEventListener("click", () => { clearTimeout(qt); OS.q = ""; const q = $("#osQ"); q.value = ""; $("#osClear").hidden = true; redraw(); q.focus(); });
    $("#osPos").addEventListener("change", (e) => { OS.pos = e.target.value; redraw(); });
    $("#osVen").addEventListener("change", (e) => { OS.venue = e.target.value; redraw(); });
    $("#osLow").addEventListener("change", (e) => { OS.low = e.target.checked; redraw(); });
    $("#osPm").addEventListener("change", (e) => { OS.pm = e.target.checked; redraw(); });
    [["osP", "p0", "p1", (v) => `£${(v / 10).toFixed(1)}m`], ["osG", "g0", "g1", (v) => `GW${v}`], ["osF", "f0", "f1", String]].forEach(([id, k0, k1, fmtv]) => {
      const A = $(`#${id}A`), B = $(`#${id}B`);
      const fill = () => { const lo = +A.min, hi = +A.max, f = (v) => ((v - lo) / Math.max(1, hi - lo)) * 100; A.parentNode.style.setProperty("--a", f(+A.value) + "%"); A.parentNode.style.setProperty("--b", f(+B.value) + "%"); };
      const upd = (final) => { let x = +A.value, y = +B.value; if (x > y) { if (document.activeElement === A) A.value = x = y; else B.value = y = x; } OS[k0] = x; OS[k1] = y; $(`#${id}L`).textContent = fmtv(x); $(`#${id}H`).textContent = fmtv(y); fill(); if (final) redraw(); };
      [A, B].forEach((el) => { el.addEventListener("input", () => upd(false)); el.addEventListener("change", () => upd(true)); });
      fill();
    });
    if (OS.unit === "teams") ["osPos", "osPA", "osPB", "osPm"].forEach((id) => { const el = $(`#${id}`); if (el) { el.disabled = true; el.closest(".os-sl, label")?.classList.add("off"); } });
    drawOptaTable();
  }

