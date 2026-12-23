  // ---------- Fixtures → Rest days (owner, GW16): every club's matches over 5 gameweeks, cups included ----------
  // Premier League matches come from D.fixtures; cup and European matches from the Worker's /api/cupfx (ESPN). Each
  // club gets one row: a chip per match (opponent in capitals at home, lower case away; cup matches grey) and a bar
  // between matches coloured by the days off between them (5+, 4, 3, 2 or fewer), as in the owner's Legomané chart.
  const RD = { cup: {}, loading: {} };
  const ukDay = (t) => { const s = new Date(t).toLocaleDateString("en-CA", { timeZone: "Europe/London" }); const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  const rdBand = (g) => (g == null ? "" : g >= 5 ? "g5" : g === 4 ? "g4" : g === 3 ? "o3" : "r2");
  const RD_COMP = { UCL: "Champions League", UEL: "Europa League", UECL: "Conference League", CC: "EFL Cup", FA: "FA Cup" };
  async function rdLoadCups(from, to) {
    const key = from + "|" + to;
    if (RD.cup[key]) return RD.cup[key];
    if (RD.loading[key]) return RD.loading[key];
    return (RD.loading[key] = (async () => {
      let j = null;
      for (let i = 0; i < 4; i++) {
        try { const r = await fetch(`/api/cupfx?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`); if (r.ok) j = await r.json(); } catch (e) { /* try again */ }
        if (j && !j.partial) break;
        await new Promise((res) => setTimeout(res, 1500));
      }
      RD.cup[key] = j || { matches: [], failed: true };
      delete RD.loading[key];
      return RD.cup[key];
    })());
  }
  const rdAbbr = (name) => { const id = oddsTeamId(name); if (id) return { id, ab: tShort(id) }; const w = String(name || "TBD").replace(/\b(FC|AFC|CF|SC|AC|FK|SK|Club|de|The)\b\.?/gi, "").trim(); return { id: null, ab: w === "TBD" || !w ? "TBD" : norm(w).replace(/[^a-z]/g, "").slice(0, 3).toUpperCase() }; };
  function rdData(g0, cups) {
    const g1 = Math.min(38, g0 + 4), inW = D.fixtures.filter((f) => f[1] >= g0 && f[1] <= g1 && f[6]);
    if (!inW.length) return null;
    const ks = inW.map((f) => Date.parse(f[6])), d0 = ukDay(Math.min(...ks)), dN = ukDay(Math.max(...ks)), nDays = Math.round((dN - d0) / 864e5) + 1;
    const idx = (t) => Math.round((ukDay(t) - d0) / 864e5);
    const M = {}; D.teams.forEach((t) => (M[t.id] = []));
    D.fixtures.filter((f) => f[6]).forEach((f) => {
      const t = Date.parse(f[6]); if (t > dN + 864e5) return;
      M[f[2]] && M[f[2]].push({ t, i: idx(t), home: 1, opp: f[3], ab: tShort(f[3]), pl: 1, gw: f[1], fdr: f[4] });
      M[f[3]] && M[f[3]].push({ t, i: idx(t), home: 0, opp: f[2], ab: tShort(f[2]), pl: 1, gw: f[1], fdr: f[5] });
    });
    (cups.matches || []).forEach((m) => {
      const t = Date.parse(m.date); if (!(t <= dN + 864e5)) return;
      const h = rdAbbr(m.home), a = rdAbbr(m.away);
      [[h, a, 1], [a, h, 0]].forEach(([me, op, home]) => { if (me.id && M[me.id]) M[me.id].push({ t, i: idx(t), home, opp: op.id, ab: op.ab, pl: 0, comp: m.comp, note: m.note, oppName: home ? m.away : m.home }); });
    });
    const rows = D.teams.map((tm) => {
      const all = M[tm.id].sort((a, b) => a.t - b.t);
      const prev = all.filter((x) => x.i < 0).pop() || null, list = all.filter((x) => x.i >= 0 && x.i < nDays);
      list.forEach((x, k) => { const p = k ? list[k - 1] : prev; x.rest = p ? x.i - p.i - 1 : null; }); // days off between the two matches (Sun → Wed = 2)
      const short = list.filter((x) => x.rest != null && x.rest <= 2).length, tight = list.filter((x) => x.rest != null && x.rest <= 1).length;
      return { tm, list, prev, short, tight, n: list.length, cups: list.filter((x) => !x.pl).length };
    });
    const gws = []; for (let g = g0; g <= g1; g++) { const f = inW.filter((x) => x[1] === g); if (f.length) { const is = f.map((x) => idx(Date.parse(x[6]))); gws.push({ g, a: Math.min(...is), b: Math.max(...is) }); } }
    return { g0, g1, d0, nDays, rows, gws };
  }
  function rdInsights(R, cupsOk) {
    const mine = {}; baseSquad().forEach((p) => { const e = E[p[0]]; if (e) (mine[e.team] ||= []).push(e); });
    const busy = [...R.rows].sort((a, b) => b.short - a.short || b.n - a.n).filter((r) => r.short >= 2).slice(0, 4);
    const calm = R.rows.filter((r) => r.n >= 4 && r.short === 0).map((r) => r.tm.short);
    const yours = Object.entries(mine).map(([t, ps]) => ({ r: R.rows.find((x) => x.tm.id === +t), ps })).filter((x) => x.r && x.r.short >= 2).sort((a, b) => b.r.short - a.r.short);
    const out = [];
    const range = `GW${R.g0}–GW${R.g1}`, src = cupsOk ? "" : " Cup and European matches couldn't be loaded, so this counts league matches only.";
    if (yours.length) out.push(`<li class="warn"><div><div class="t">Watch rotation at ${yours.slice(0, 3).map((x) => x.r.tm.name).join(", ")}</div><div class="d">${yours.slice(0, 4).map((x) => `<b>${x.ps.map((e) => `<span data-pid="${e.id}">${esc(e.web_name)}</span>`).join(", ")}</b> (${x.r.tm.short}): ${x.r.n} matches ${range}, ${x.r.short} after a gap of 2 days or fewer${x.r.tight ? ` (${x.r.tight} after 1 day or none)` : ""}`).join(". ")}. In a busy run, favour established starters likely to play 70+ minutes, and check team news before each deadline.${src}</div>
      <div class="unc">Main uncertainty: managers often rest players in the cups instead, which protects league starts; dates for undecided cup rounds and TV moves can change. <span class="lab lab-fact">Fact</span> fixtures · <span class="lab lab-asm">Assumption</span> rotation</div></div></li>`);
    else out.push(`<li class="good"><div><div class="t">None of your clubs has a cramped run ${range}</div><div class="d">No club in your squad has more than one match after a gap of 2 days or fewer in this window.${src}</div><div class="unc">Main uncertainty: cup draws and TV moves can add or shift matches. <span class="lab lab-fact">Fact</span></div></div></li>`);
    if (busy.length) out.push(`<li class="info"><div><div class="t">Busiest: ${busy.map((r) => r.tm.short).join(", ")}</div><div class="d">${busy.map((r) => `${r.tm.name} ${r.n} matches (${r.cups} in cups), ${r.short} after a gap of 2 days or fewer`).join("; ")}. Their regulars are the likeliest to be rested.</div><div class="unc">Main uncertainty: a cup exit removes matches from the run. <span class="lab lab-fact">Fact</span></div></div></li>`);
    if (calm.length) out.push(`<li class="good"><div><div class="t">Steadiest run: ${calm.slice(0, 6).join(", ")}</div><div class="d">No match after a gap of 2 days or fewer ${range}, so their starters are the least likely to be rotated.</div><div class="unc">Main uncertainty: injuries matter more than rest; check team news. <span class="lab lab-fact">Fact</span></div></div></li>`);
    return `<ul class="insights">${out.join("")}</ul>`;
  }
  function rdGridHTML(R) {
    const W = 34, dows = "SMTWTFS";
    const days = Array.from({ length: R.nDays }, (_, i) => new Date(R.d0 + i * 864e5));
    const mineT = new Set(baseSquad().map((p) => E[p[0]] && E[p[0]].team));
    const sortBy = store.get("rdSort", "az");
    const rows = [...R.rows].sort(sortBy === "busy" ? (a, b) => b.short - a.short || b.n - a.n || a.tm.name.localeCompare(b.tm.name) : (a, b) => a.tm.name.localeCompare(b.tm.name));
    const cupDay = new Set(R.rows.flatMap((r) => r.list.filter((x) => !x.pl).map((x) => x.i)));
    const gwRow = R.gws.map((g) => `<div class="rd-gw" style="left:${g.a * W}px;width:${(g.b - g.a + 1) * W - 2}px">GW${g.g}</div>`).join("");
    const dayRow = days.map((d, i) => `<div class="rd-day${cupDay.has(i) ? " cup" : ""}${d.getUTCDay() === 6 || d.getUTCDay() === 0 ? " we" : ""}" style="left:${i * W}px;width:${W}px"><small>${dows[d.getUTCDay()]}</small>${d.getUTCDate()}</div>`).join("");
    const track = (r) => {
      let h = "", last = r.prev ? -1 : null;
      r.list.forEach((x, k) => {
        const startPx = k === 0 ? 0 : (r.list[k - 1].i + 1) * W, endPx = x.i * W;
        if (x.rest != null && endPx > startPx) h += `<span class="rd-bar ${rdBand(x.rest)}" style="left:${startPx}px;width:${endPx - startPx}px" title="${x.rest} day${x.rest === 1 ? "" : "s"} off since the last match"></span>`;
        const lab = x.home ? x.ab.toUpperCase() : x.ab.toLowerCase();
        const tip = x.pl ? `GW${x.gw} · ${x.home ? "home to" : "away at"} ${x.opp ? T[x.opp].name : ""} · FDR ${x.fdr}` : `${RD_COMP[x.comp] || x.comp}${x.note ? " · " + x.note : ""} · ${x.home ? "home to" : "away at"} ${x.oppName}`;
        h += `<span class="rd-m${x.pl ? "" : " cup"} ${x.rest != null ? "b-" + rdBand(x.rest) : ""}" style="left:${x.i * W}px;width:${W - 2}px" title="${esc(tip)}${x.rest != null ? ` · ${x.rest} day${x.rest === 1 ? "" : "s"} off before it` : ""}">${esc(lab)}${x.pl ? "" : `<i>${esc(x.comp)}</i>`}</span>`;
        last = x.i;
      });
      return h;
    };
    return `<div class="rd-wrap"><div class="rd-in" style="--rdw:${R.nDays * W}px">
      <div class="rd-head"><div class="rd-lab"></div><div class="rd-trk">${gwRow}</div></div>
      <div class="rd-head rd-days"><div class="rd-lab"></div><div class="rd-trk">${dayRow}</div></div>
      ${rows.map((r) => `<div class="rd-row${mineT.has(r.tm.id) ? " mine" : ""}"><div class="rd-lab" title="${esc(r.tm.name)}: ${r.n} matches, ${r.short} after a gap of 2 days or fewer"><b>${esc(r.tm.short)}</b><span class="rd-nm">${esc(r.tm.name)}</span>${r.short ? `<small class="rd-c ${r.short >= 3 ? "hi" : r.short === 2 ? "mid" : ""}">${r.short}</small>` : ""}</div><div class="rd-trk">${track(r)}</div></div>`).join("")}
    </div></div>`;
  }
  async function renderRest() {
    const app = $("#app"), first = gwNext || gwCur || 1;
    let g0 = Math.max(first, Math.min(store.get("rdGw", first), 38));
    if (g0 < first) g0 = first;
    app.innerHTML = `<section class="view"><div class="panel-head"><h2>Rest days</h2></div><p class="empty">Loading every club's fixtures, cups included…</p></section>`;
    const pre = rdData(g0, { matches: [] });
    if (!pre) { app.innerHTML = `<section class="view"><div class="panel-head"><h2>Rest days</h2></div><p class="empty">No fixtures are scheduled from GW${g0}.</p></section>`; return; }
    const from = new Date(pre.d0 - 10 * 864e5).toISOString(), to = new Date(pre.d0 + pre.nDays * 864e5).toISOString();
    const cups = await rdLoadCups(from, to);
    if (view !== "rest") return;
    const R = rdData(g0, cups), cupsOk = !cups.failed, sortBy = store.get("rdSort", "az");
    const opts = []; for (let g = first; g <= 38; g++) if (D.fixtures.some((f) => f[1] === g)) opts.push(g);
    app.innerHTML = `<section class="view"><div class="panel-head"><h2>Rest days</h2><span class="note">Every club's matches for 5 gameweeks, cups and Europe included</span></div>
      <p class="lede">Who plays when, and how many days each club gets between matches. Short gaps mean tired legs and rotation; a long gap means fresh starters.</p>
      ${rdInsights(R, cupsOk)}
      <div class="panel"><div class="panel-head"><h3>GW${R.g0}–GW${R.g1}: matches and days between them</h3>
        <div class="rd-ctl"><label>From <select id="rdGw" aria-label="First gameweek">${opts.map((g) => `<option value="${g}" ${g === g0 ? "selected" : ""}>GW${g}–GW${Math.min(38, g + 4)}</option>`).join("")}</select></label>
        <div class="seg" role="group" aria-label="Order">${[["az", "A–Z"], ["busy", "Busiest first"]].map(([k, l]) => `<button type="button" data-rds="${k}" aria-pressed="${k === sortBy}">${l}</button>`).join("")}</div></div></div>
        <p class="tbl-desc">One row per club: each chip is a match (opponent in capitals at home, lower case away; grey with the competition for cups and Europe), and the bar before it shows the days off since that club's previous match (Sunday to Wednesday is a 2-day gap). The small number by a club is how many matches come after a gap of 2 days or fewer. Dates are UK days. <span class="lab lab-fact">Fact</span> FPL fixtures${cupsOk ? `, cup and European fixtures from ESPN (undecided opponents show as TBD)` : ""}.</p>
        ${cupsOk ? "" : `<p class="note">Cup and European fixtures couldn't be loaded just now, so only league matches are shown. Reload to try again.</p>`}
        ${rdGridHTML(R)}
        <div class="rd-key"><span>Days off between matches</span><b class="g5">5+</b><b class="g4">4</b><b class="o3">3</b><b class="r2">2 or fewer</b><span class="rd-k2"><i class="rd-m">ARS</i> home <i class="rd-m">ars</i> away <i class="rd-m cup">bar<i>UCL</i></i> cup or Europe</span></div>
      </div>${freshness()}</section>`;
    $("#rdGw").addEventListener("change", (e) => { store.set("rdGw", +e.target.value); renderRest(); });
    app.querySelectorAll("[data-rds]").forEach((b) => b.addEventListener("click", () => { store.set("rdSort", b.dataset.rds); renderRest(); }));
  }
