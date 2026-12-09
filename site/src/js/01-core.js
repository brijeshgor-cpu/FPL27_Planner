(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const price = (c) => (c / 10).toFixed(1);
  const fmt = (n) => Number(n).toLocaleString("en-GB");
  const sign = (n) => (n > 0 ? "+" + n : String(n));
  const store = {
    get(k, d) { try { const v = localStorage.getItem("fc27:" + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("fc27:" + k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
  };
  const CHIP_LABEL = { wildcard: "WC", freehit: "FH", bboost: "BB", "3xc": "TC", manager: "AM" };
  const FDR_MULT = { 1: 1.25, 2: 1.1, 3: 1.0, 4: 0.85, 5: 0.7 };

  let D, E, T, me, myM, gwCur, gwNext, members, own, eo, capCount, teamFx, view;

  // ---------- phone cards: copy column headers onto each cell ----------
  function labelTable(t) {
    if (!t.tHead || !t.tBodies[0]) return;
    const grid = [];
    [...t.tHead.rows].forEach((tr, r) => {
      grid[r] = grid[r] || []; let c = 0;
      [...tr.cells].forEach((th) => { while (grid[r][c]) c++; for (let i = 0; i < (th.rowSpan || 1); i++) for (let j = 0; j < (th.colSpan || 1); j++) (grid[r + i] = grid[r + i] || [])[c + j] = th; c += th.colSpan || 1; });
    });
    const n = Math.max(0, ...grid.map((g) => g.length)), labels = [];
    for (let c = 0; c < n; c++) { const parts = []; grid.forEach((g) => { const x = g[c] && g[c].textContent.trim(); if (x && !parts.includes(x)) parts.push(x); }); labels[c] = parts.join(" · "); }
    const titleCol = labels.findIndex((l) => l && l !== "#");
    [...t.tBodies[0].rows].forEach((tr) => { let c = 0; [...tr.cells].forEach((td) => { const span = td.colSpan || 1; if (span === 1) { td.dataset.label = labels[c] || ""; if (c === titleCol) td.classList.add("title"); } else td.classList.add("span"); c += span; }); });
  }
  new MutationObserver(() => document.querySelectorAll("table.cards-sm:not([data-l])").forEach((t) => { t.dataset.l = "1"; labelTable(t); })).observe(document.getElementById("app"), { childList: true, subtree: true });

  // ---------- loading: live through the site's /api/ proxy, else the saved snapshot ----------
  const ENTRY_ID = 1965328, LEAGUE_ID = 111899;
  const EL_FIELDS = ["id", "web_name", "first_name", "second_name", "team", "element_type", "now_cost",
    "total_points", "event_points", "form", "points_per_game", "ep_next", "ep_this",
    "selected_by_percent", "minutes", "starts", "goals_scored", "assists", "clean_sheets",
    "expected_goals", "expected_assists", "expected_goal_involvements",
    "expected_goal_involvements_per_90", "expected_goals_conceded_per_90",
    "defensive_contribution_per_90", "bonus", "status", "news", "chance_of_playing_next_round",
    "cost_change_event", "cost_change_start", "transfers_in_event", "transfers_out_event", "penalties_order",
    "yellow_cards", "red_cards", "news_added", "chance_of_playing_this_round",
    "expected_goals_per_90", "expected_assists_per_90", "saves_per_90", "defensive_contribution",
    "price_change_percent", "price_change_projections", "price_change_locked_until", "price_change_calibrating",
    "expected_goals_conceded", "goals_conceded", "bps",
    "corners_and_indirect_freekicks_order", "direct_freekicks_order", "penalties_text", "code"];
  const setStatus = (t) => { const a = $("#app"); if (a && !D) a.innerHTML = `<p class="empty">${esc(t)}</p>`; };

  async function api(path) {
    const r = await fetch("api/" + path, { cache: "no-store" });
    if (r.status === 404 && path === "bootstrap-static/") throw new Error("no live API on this host");
    if (!r.ok) throw new Error(`FPL request ${path} returned ${r.status}`);
    const ct = r.headers.get("content-type") || "";
    if (!ct.includes("json")) throw new Error("no live API on this host");
    return r.json();
  }
  async function pool(items, n, fn) {
    const out = new Array(items.length); let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
    return out;
  }
  async function loadLive() {
    setStatus("Fetching live data from FPL…");
    const [boot, fixtures, entry, transfers] = await Promise.all([api("bootstrap-static/"), api("fixtures/"), api(`entry/${ENTRY_ID}/`), api(`entry/${ENTRY_ID}/transfers/`).catch(() => [])]);
    const events = boot.events, current = events.find((e) => e.is_current), nxt = events.find((e) => e.is_next);
    const curGw = current ? current.id : 0;
    let standings = [], league = null;
    for (let page = 1; page <= 5; page++) {
      const lg = await api(`leagues-classic/${LEAGUE_ID}/standings/?page_standings=${page}`);
      league = lg.league; standings = standings.concat(lg.standings.results);
      if (!lg.standings.has_next) break;
    }
    const ids = standings.map((r) => r.entry); if (!ids.includes(ENTRY_ID)) ids.push(ENTRY_ID);
    let done = 0;
    const managers = {};
    await pool(ids, 8, async (eid) => {
      try {
        const [h, p, en] = await Promise.all([api(`entry/${eid}/history/`), curGw ? api(`entry/${eid}/event/${curGw}/picks/`).catch(() => null) : null, api(`entry/${eid}/`).catch(() => null)]);
        managers[eid] = {
          history: h.current.map((c) => [c.event, c.points, c.total_points, c.event_transfers, c.event_transfers_cost, c.points_on_bench, c.overall_rank, c.value, c.bank]),
          chips: h.chips.map((c) => [c.name, c.event]),
          past: (h.past || []).map((x) => [x.season_name, x.total_points, x.rank]),
          orank: en ? en.summary_overall_rank : null, st: en ? en.started_event || 1 : 1,
          picks: p ? { chip: p.active_chip, picks: p.picks.map((x) => [x.element, x.position, x.multiplier, +x.is_captain, +x.is_vice_captain]), bank: p.entry_history.bank, value: p.entry_history.value } : null,
        };
      } catch (e) { if (eid === ENTRY_ID) throw e; }
      setStatus(`Fetching live data from FPL… ${++done} of ${ids.length} managers`);
    });
    return {
      generated_at: new Date().toISOString(), source: "live", me: ENTRY_ID, entry,
      league: { id: league.id, name: league.name },
      standings: standings.map((r) => ({ entry: r.entry, entry_name: r.entry_name, player_name: r.player_name, rank: r.rank, last_rank: r.last_rank, total: r.total, event_total: r.event_total })),
      managers, transfers: transfers.map((t) => [t.event, t.element_in, t.element_in_cost, t.element_out, t.element_out_cost]),
      price_deadlines: boot.game_config?.settings?.price_change_deadlines || [],
      events: events.map((e) => ({ id: e.id, deadline: e.deadline_time, finished: e.finished, is_current: e.is_current, is_next: e.is_next, avg: e.average_entry_score, high: e.highest_score, data_checked: e.data_checked, most_captained: e.most_captained, top_element: e.top_element, top_points: e.top_element_info ? e.top_element_info.points : null })),
      current_gw: curGw, next_gw: nxt ? nxt.id : null,
      chips_def: boot.chips.map((c) => [c.name, c.start_event, c.stop_event]),
      teams: boot.teams.map((t) => ({ id: t.id, name: t.name, short: t.short_name, strength: t.strength, code: t.code })),
      positions: Object.fromEntries(boot.element_types.map((t) => [String(t.id), t.singular_name_short])),
      elements: boot.elements.filter((e) => !e.removed).map((e) => EL_FIELDS.map((f) => e[f] ?? null)),
      element_fields: EL_FIELDS,
      fixtures: fixtures.map((f) => [f.id, f.event, f.team_h, f.team_a, f.team_h_difficulty, f.team_a_difficulty, f.kickoff_time, +!!f.finished, +!!f.started, f.team_h_score, f.team_a_score]),
    };
  }
  async function loadSnapshot(liveErr) {
    const r = await fetch("data.json", { cache: "no-store" });
    if (!r.ok) throw new Error(liveErr ? liveErr.message : "data.json returned " + r.status);
    const d = await r.json(); d.source = "snapshot"; d.liveError = liveErr && !/no live API/.test(liveErr.message) ? liveErr.message : null;
    return d;
  }
  // The private owner link (?owner=KEY) unlocks notes and advice recording on this device.
  try {
    const q = new URLSearchParams(location.search); let k = q.get("owner"), hash = location.hash;
    const hm = /[?&]owner=([^&]*)/.exec(hash); if (!k && hm) { k = decodeURIComponent(hm[1]); hash = hash.replace(/[?&]owner=[^&]*/, ""); }
    if (k) { store.set("ownerKey", k.trim()); q.delete("owner"); history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + hash); }
  } catch (e) { /* ignore */ }
  loadLive()
    .catch((e) => loadSnapshot(e))
    .then((d) => { D = d; prepare(); return Promise.race([loadRecent().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]); })
    .then(() => { wireSearch(); wireTheme(); wireSwipe(); route(); window.addEventListener("hashchange", route); tick(); setInterval(tick, 1000); })
    .catch((e) => { $("#app").innerHTML = `<div class="err"><strong>Couldn't load the FPL data.</strong><br>${esc(e.message)}. FPL may be updating (this happens between gameweeks); try reloading in a few minutes.</div>`; });

  // ---------- data prep ----------
  function prepare() {
    const F = D.element_fields;
    E = {};
    D.elements.forEach((row) => { const o = {}; F.forEach((f, i) => (o[f] = row[i])); E[o.id] = o; });
    T = {}; D.teams.forEach((t) => (T[t.id] = t));
    me = D.me; myM = D.managers[me];
    gwCur = D.current_gw; gwNext = D.next_gw || gwCur;
    const gt = document.getElementById("gwTab"); if (gt) gt.textContent = `Current gameweek (GW${gwNext})`;
    members = D.standings.map((s) => ({ ...s, m: D.managers[s.entry] })).filter((x) => x.m);

    // FPL's per-gameweek history isn't updated until a gameweek is fully processed, so overlay the
    // live figures (league standings totals and each manager's live overall rank) on the current gameweek.
    members.forEach((x) => {
      const h = x.m.history, last = h[h.length - 1];
      if (!last || last[0] !== gwCur) return;
      const prev = h.length > 1 ? h[h.length - 2][2] : 0;
      last[2] = x.total; last[1] = x.total - prev + last[4];
      if (x.m.orank) last[6] = x.m.orank;
    });
    if (D.entry.summary_overall_rank && myM.history.length && lastHist(myM)[0] === gwCur) lastHist(myM)[6] = D.entry.summary_overall_rank;

    // league ownership, effective ownership and captaincy (current GW picks)
    own = {}; eo = {}; capCount = {};
    const withPicks = members.filter((x) => x.m.picks);
    withPicks.forEach((x) => x.m.picks.picks.forEach(([el, , mult, cap]) => {
      own[el] = (own[el] || 0) + 1; eo[el] = (eo[el] || 0) + mult; if (cap) capCount[el] = (capCount[el] || 0) + 1;
    }));
    const n = withPicks.length || 1;
    Object.keys(own).forEach((k) => { own[k] = own[k] / n; eo[k] = eo[k] / n; });
    D._n = n;

    // fixtures by team and GW
    teamFx = {};
    D.teams.forEach((t) => (teamFx[t.id] = {}));
    D.fixtures.forEach(([id, ev, h, a, hd, ad, ko, fin, st, hs, as]) => {
      if (!ev) return;
      (teamFx[h][ev] ||= []).push({ opp: a, home: true, fdr: hd, fin, hs, as });
      (teamFx[a][ev] ||= []).push({ opp: h, home: false, fdr: ad, fin, hs: as, as: hs });
    });
    { const m = /^(.*?)(\d+)$/.exec(D.entry.name || ""); $("#teamName").innerHTML = m && m[1] ? `${esc(m[1])}<em>${m[2]}</em>` : esc(D.entry.name); } // digits in lime, like the crest
    $("#who").textContent = `${D.entry.player_first_name} ${D.entry.player_last_name} · ${D.league.name}`;
  }

  const squadOf = (m) => (m && m.picks ? m.picks.picks : []);
  const pos = (el) => D.positions[String(E[el]?.element_type)] || "";
  const tShort = (id) => T[id]?.short || "?";
  function fxLabel(f) { const s = tShort(f.opp); return f.home ? s.toUpperCase() + " (H)" : s.toUpperCase() + " (A)"; }
  function nextFx(teamId, from = gwNext) {
    for (let g = from; g <= 38; g++) { const l = teamFx[teamId][g]; if (l && l.length) return { gw: g, list: l }; }
    return null;
  }
  function fxStrip(teamId, from, n) {
    let h = '<span class="strip">';
    for (let g = from; g < from + n && g <= 38; g++) {
      const l = teamFx[teamId][g] || [];
      if (!l.length) h += `<span class="fdr0" title="GW${g}: no fixture">—</span>`;
      else l.forEach((f) => (h += `<span class="fdr${f.fdr}" title="GW${g}">${esc(f.home ? tShort(f.opp) : tShort(f.opp).toLowerCase())}</span>`));
    }
    return h + "</span>";
  }
  function availability(p) {
    const c = p.chance_of_playing_next_round;
    const raw = c == null ? (p.status === "a" ? 1 : p.status === "d" ? 0.75 : p.status === "i" || p.status === "s" || p.status === "u" ? 0 : 1) : c / 100;
    // Learning loop: what FPL's 25/50/75% flags have actually meant (News tab calls checked after each gameweek)
    const lv = c == null ? (p.status === "d" ? 75 : null) : c, L = lv && lv > 0 && lv < 100 && NCAL && NCAL.flagPlay[lv];
    return L && L.n >= 8 ? (L.played + 10 * raw) / (L.n + 10) : raw;
  }
  // Planner projection: blended form/points-per-game, scaled by fixture difficulty per fixture, over `h` gameweeks.
  function project(p, h) {
    const rate = (parseFloat(p.form) + parseFloat(p.points_per_game)) / 2 || 0;
    const a = availability(p);
    let tot = 0;
    for (let g = gwNext, i = 0; i < h && g <= 38; g++, i++) {
      const l = teamFx[p.team][g] || [];
      const av = i < 2 ? a : Math.max(a, 0.85);
      l.forEach((f) => (tot += rate * FDR_MULT[f.fdr] * av));
    }
    return tot;
  }
  // Minutes a player needs to appear in shortlists and buy pools (owner, GW15): half the minutes possible so far
  // (finished gameweeks × 90 × 0.5), so it rises 45 a gameweek and favours players who keep getting minutes; never
  // under 450. Reference pools (position averages, percentiles) stay at 450 so they keep enough players.
  const minMins = () => Math.max(450, Math.round(45 * D.events.filter((x) => x.finished).length));
  function chipsLeft(m) {
    const used = m.chips;
    const g = gwNext;
    return D.chips_def
      .filter(([, s, e]) => g >= s && g <= e)
      .map(([name, s, e]) => ({ name, used: used.some(([u, ev]) => u === name && ev >= s && ev <= e) }));
  }
  // Free transfers for the next deadline, rebuilt from transfer history: +1 a week, capped at 5;
  // a Wildcard or Free Hit week keeps the saved transfers but adds none. (FPL only publishes the real number when logged in.)
  function freeTransfers(m, startEv) {
    let ft = 1;
    const chipAt = {}; m.chips.forEach(([n, ev]) => (chipAt[ev] = n));
    m.history.forEach(([ev, , , tr]) => {
      if (ev <= startEv) { ft = 1; return; }
      if (chipAt[ev] === "wildcard" || chipAt[ev] === "freehit") ft = Math.min(5, ft); // saved transfers kept, none added
      else ft = Math.min(5, Math.max(0, ft - tr) + 1);
    });
    return ft;
  }
  const lastHist = (m) => m.history[m.history.length - 1] || [0, 0, 0, 0, 0, 0, 0, 0, 0];
  const squadValue = (m) => squadOf(m).reduce((a, p) => a + (E[p[0]]?.now_cost || 0), 0); // current prices, as FPL shows squad value
  const bankOf = (m) => m.picks?.bank ?? lastHist(m)[8];
  const seasonSum = (m, idx) => m.history.reduce((a, r) => a + r[idx], 0);

  // Debug hook for checking the model from the browser console (only with ?debug in the address).
  if (/[?&]debug\b/.test(location.search)) window.FC27 = { bans: () => Object.entries(banAll().m).map(([id, b]) => [E[id].web_name, [...b]]), banOn: () => BAN_FIX_ENABLED, formRows: () => formRows(), ovFit: (o) => ovFit(o), ovBacktest: (h, v) => ovBacktest(h, v), ovSet: (p) => (OVP = p), ovGet: () => OVP, titleSim: (c) => titleSim(c), simBase: (c) => simBase(c), btp: () => BTP, tune: () => { BTP = null; return modelTune(); }, noTune: () => { BTP = null; XS.clear(); Object.keys(PRC).forEach((k) => delete PRC[k]); }, simMe: (a) => simMe(false, a), chipPlan: () => chipPlan(), pl: (id) => E[id], base: () => baseSquad(), routes: () => NAV.flatMap((t) => t.subs.map((x) => t.id + "-" + x.id)), modelSum: () => { let t = 0; Object.values(E).forEach((e) => (t += gp1(e))); return t; }, gwInfo: () => ({ next: gwNext, fin: D.events.filter((e) => e.finished).map((e) => e.id).slice(-3), nFx: Object.fromEntries(D.events.map((e) => [e.id, D.fixtures.filter((f) => f[1] === e.id).length])) }), get E() { return E; }, get OS() { return OS; }, get D() { return D; }, optaRows: (o) => { const k = { ...OS }; Object.assign(OS, o); try { return optaRows(); } finally { Object.assign(OS, k); } }, OI: () => OI, teamProfile: (t) => teamProfile(t), teamStrength: () => teamStrength(), gp1: (e) => gp1(e), modelPts: (e, n) => modelPts(e, n, teamOdds()), proj: (e, n) => proj(e, n, teamOdds()), scoreCore: (e, n) => scoreCore(e, n, teamOdds()), expertScore: (e, n) => expertScore(e, n, teamOdds()), minutesProfile: (e) => minutesProfile(e), teamOdds: () => teamOdds(), deservedPts: (t, a) => deservedPts(t, a), loadOptaGws: () => loadOptaGws(), ensureFA: (ids) => ensureFA(ids), noteFactor: (e) => noteFactor(e), layerBreakdown: (e) => layerBreakdown(e), minModel: () => (MINX() && MXD && MXD.ok ? MXD.ver : "baseline"), minInfo: () => MXD && { ok: MXD.ok, w: MXD.w, subK: MXD.subK, n: MXD.n, last: MXD.last, ms: MXD.ms }, engine: async () => { const r = await gwEngine(); if (!r) return null; const nm = (id) => E[id] ? E[id].web_name : id; const bx = bestXI(r.base.ids); return { ids: r.base.ids.map(nm), bestXI: bx.ids.map(nm), xiSum: +bx.sum.toFixed(2), adv: r.adv.map((x) => ({ sec: x.sec, k: x.k, t: String(x.t || "").replace(/<[^>]+>/g, ""), d: String(x.d || "").replace(/<[^>]+>/g, "") })), mins: r.base.ids.map((id) => { const m = minutesProfile(E[id]); return [nm(id), +m.pStart.toFixed(2), +m.p60.toFixed(2), Math.round(m.xMinsIfStart), +gp1(E[id]).toFixed(2), +gp5(E[id]).toFixed(2)]; }) }; }, recheck: async () => { const eng = GWE.eng || (GWE.eng = await gwEngine()); const d = await planDiff(eng); const st = (h) => String(h || "").replace(/<[^>]+>/g, ""); return d && { at: d.at, from: d.from, items: d.items.map((x) => ({ k: x.k, t: st(x.t), d: st(x.d) })) }; }, xfers: () => { const B = GWE.base; gwXfersHTML({ ids: [...B.ids], cap: B.cap, vc: B.vc, xf: [] }); return GWE.xs ? GWE.xs.plans.map((p) => ({ k: p.k, moves: p.moves.map((m) => `${m.out.web_name} -> ${m.inn.web_name}${m.free ? "" : " (-4)"} m5 ${m.m5.toFixed(1)}`) })) : null; } };
