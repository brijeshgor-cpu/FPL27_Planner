  // ---- League trend: who scored the most each gameweek, who owned him, and what the league captained ----
  async function renderLeagueTrend() {
    const box = $("#lgTrend"); if (!box) return;
    let H; try { H = await leagueHistory(); } catch (e) { H = null; }
    if (!document.body.contains(box)) return;
    const rows = H ? H.rows.filter((r) => r.n) : [];
    if (!rows.length) { box.innerHTML = `<p class="note">Gameweek history loads on the live site.</p>`; return; }
    // This gameweek only: its top scorer, who in the league owned him, and the league's captain.
    const r = rows.find((x) => x.gw === gwCur) || rows[0], nm = (id) => esc(E[id]?.web_name || "?");
    const diff = r.owners.length <= 3, capMine = r.lgCapId && squadOf(myM).some((p) => p[0] === r.lgCapId && p[3]);
    const L = leagueCtx();
    const myCap = (squadOf(myM).find((p) => p[3]) || [])[0];
    box.innerHTML = `<ul class="insights lt-one">
      ${(() => {
        // Top 3 scorers this gameweek (FPL live points) and who in the league owns them
        const ms = r.P ? r.P.managers.filter((m) => m.picks && m.picks.length) : [];
        const top3 = Object.values(E).filter((e) => e.event_points > 0).sort((x, y) => y.event_points - x.event_points || (+y.bps || 0) - (+x.bps || 0)).slice(0, 3);
        const who = (id) => ms.filter((m) => m.picks.some((x) => x[0] === id));
        const mine = (id) => ms.some((m) => m.entry === me && m.picks.some((x) => x[0] === id));
        const anyDiff = top3.some((e) => who(e.id).length <= 3);
        return `<li class="${anyDiff ? "info" : ""}"><div><div class="t">GW${r.gw} top 3 scorers${r.inProgress ? " so far" : ""} <span class="lab lab-fact">Fact</span></div>
          <ol class="lt-top3">${top3.map((e) => { const o = who(e.id); return `<li><strong>${esc(e.web_name)}</strong> <span class="note">${tShort(e.team)}</span> ${e.event_points} pts <span class="note">· owned by ${o.length} of ${ms.length}${o.length && o.length <= 4 ? ` (${o.map((m) => esc(String(m.name || "?").split(" ")[0])).join(", ")})` : ""}</span>${mine(e.id) ? ' <span class="pill ok">You</span>' : ""}${o.length <= 3 ? ' <span class="pill">Differential</span>' : ""}</li>`; }).join("")}</ol></div></li>`;
      })()}
      ${r.lgCapId ? `<li class="${r.lgCapPts != null && r.lgCapPts <= 2 ? "bad" : ""}"><div><div class="t">League's top captain: ${nm(r.lgCapId)}, ${r.lgCapPts ?? "–"} pts${r.inProgress ? " so far" : ""} <span class="lab lab-fact">Fact</span></div>
        <div class="d">Captained by ${r.lgCapN} of ${r.n}${myCap ? `; you captained ${nm(myCap)}${myCap === r.lgCapId ? " too, so no ground gained or lost" : ` (${E[myCap]?.event_points ?? "–"} pts${r.inProgress ? " so far" : ""})`}` : ""}.${L.stance === "chase" && myCap === r.lgCapId ? " You're chasing, so matching the league's captain doesn't close the gap." : ""}</div></div></li>` : ""}
    </ul>`;
  }

  // ---- What the league tells you: your team against the top 6 of the mini-league ----
  // Rebuilt from live data on every load, so after each gameweek points appear, change or drop out on
  // their own. Every comparison uses the other managers in the top 6 (9 when you are in it).
  // The top 6 are paid places in the league (owner, GW15), so every comparison is against them.
  const PAID = 6;
  function insights() {
    const out = [];
    const sorted = [...members].sort((a, b) => a.rank - b.rank);
    const meRow = members.find((x) => x.entry === me);
    const top = sorted.filter((x) => x.entry !== me).slice(0, meRow.rank <= PAID ? PAID - 1 : PAID);
    const T10 = top.length;
    const group = [...top, meRow].sort((a, b) => b.total - a.total);
    const myPicks = squadOf(myM), mine = new Set(myPicks.map((p) => p[0]));
    const own10 = {}, eo10 = {}, cap10 = {};
    top.forEach((x) => squadOf(x.m).forEach(([el, , mult, cap]) => { own10[el] = (own10[el] || 0) + 1; eo10[el] = (eo10[el] || 0) + mult; if (cap) cap10[el] = (cap10[el] || 0) + 1; }));
    const hist = (x, g) => x.m.history.find((r) => r[0] === g);
    const lastDone = D.events.filter((e) => e.finished).map((e) => e.id).pop() || gwCur;
    const nm = (x) => esc(firstName(x));
    // "Plays" = has minutes recently (or this season when recent data isn't loaded); excludes bench fodder like a 0-minute keeper.
    const plays = (e) => { const mi = minutesInfo(e); return e.minutes > 0 && mi.avg >= 20; };

    // 1. Where you stand within the top 6, and this gameweek's movement
    const posNow = group.findIndex((x) => x.entry === me) + 1;
    const prevTotals = group.map((x) => ({ x, t: (hist(x, gwCur - 1) || [0, 0, 0])[2] })).sort((a, b) => b.t - a.t);
    const posPrev = prevTotals.findIndex((v) => v.x.entry === me) + 1;
    const leader = group[0], tenth = group[group.length - 1];
    const mv = posPrev - posNow;
    // The money line: the gap to the first unpaid place (7th) when you're in the paid places, or to 6th when you're not.
    const cut = meRow.rank <= PAID ? sorted[PAID] : sorted[PAID - 1];
    const paidTxt = !cut ? "" : meRow.rank <= PAID ? `${meRow.total - cut.total} pts clear of ${nm(cut)} in ${ordinal(PAID + 1)}, the first place outside the money.` : `${cut.total - meRow.total} pts behind ${nm(cut)} in ${ordinal(PAID)}, the last paid place.`;
    out.push({ k: "info", t: `${ordinal(posNow)} of the top ${group.length}${mv ? ` (${mv > 0 ? "up" : "down"} ${Math.abs(mv)} since GW${gwCur - 1})` : ""}`,
      d: leader.entry === me ? `You lead the top 6 by ${meRow.total - group[1].total} pts. ${paidTxt}` : `${leader.total - meRow.total} pts behind ${nm(leader)} in 1st; ${meRow.total - tenth.total} pts clear of ${nm(tenth)} in ${ordinal(group.length)}. ${paidTxt} In GW${gwCur} you scored ${meRow.event_total} against a top-6 average of ${Math.round(top.reduce((a, x) => a + x.event_total, 0) / T10)}.` });

    // 2. Momentum over the last 3 gameweeks
    const last3 = (x) => [0, 1, 2].reduce((a, i) => { const r = hist(x, gwCur - i); return a + (r ? r[1] - r[4] : 0); }, 0);
    const my3 = last3(meRow), avg3 = top.reduce((a, x) => a + last3(x), 0) / T10;
    const hottest = [...top].sort((a, b) => last3(b) - last3(a))[0];
    out.push({ k: my3 >= avg3 ? "good" : "warn", t: `Last 3 gameweeks: ${my3} pts vs a top-6 average of ${Math.round(avg3)} (${my3 >= avg3 ? "+" : "−"}${Math.abs(Math.round(my3 - avg3))})`,
      d: `Hottest in the top 6: ${nm(hottest)} with ${last3(hottest)} pts${hottest.rank < meRow.rank ? "" : ", chasing you from below"}. ${my3 >= avg3 ? "You're gaining on the pack." : "The pack is pulling away; differentials are your route back."}` });

    // 3. Template threats: owned by at least half the top 6, not by you. Keepers/defenders from a club whose
    // defence you already own count as covered (you share their clean sheets).
    const tmpl = Object.keys(own10).map(Number).filter((el) => !mine.has(el) && own10[el] / T10 >= 0.5 && E[el]).sort((a, b) => eo10[b] - eo10[a]);
    const coverOf = (e) => (e.element_type <= 2 ? myPicks.map((p) => E[p[0]]).filter((m) => m && m.team === e.team && m.element_type <= 2) : []);
    const threats = tmpl.filter((el) => !coverOf(E[el]).length).slice(0, 5), covered = tmpl.filter((el) => coverOf(E[el]).length);
    const fmtT = (el) => `<strong>${esc(E[el].web_name)}</strong> (${own10[el]} of ${T10}${availability(E[el]) < 1 ? `, ${pct(availability(E[el]))} fit` : ""}, form ${E[el].form})`;
    const coverTxt = covered.length ? ` ${covered.map((el) => `${esc(E[el].web_name)} (${own10[el]} of ${T10}) is covered: you already share ${esc(T[E[el].team].name)} clean sheets through ${coverOf(E[el]).map((m) => esc(m.web_name)).join(" and ")}.`).join(" ")}` : "";
    if (threats.length) out.push({ k: "bad", t: `${threats.length} top-6 template player${threats.length > 1 ? "s" : ""} you don't own`, d: threats.map(fmtT).join(", ") + `. Every point they score is ground lost on most of the top 6.` + coverTxt });
    else out.push({ k: "good", t: "No template gaps against the top 6", d: `You own every player that half or more of the top 6 have, or already cover his club's defence.` + coverTxt });

    // 4. Your differentials: players who actually play and few of the top 6 own
    const diffs = myPicks.filter((p) => p[1] <= 11).map((p) => p[0]).filter((el) => E[el] && plays(E[el]) && (own10[el] || 0) / T10 <= 0.34);
    if (!diffs.length) out.push({ k: "warn", t: "No real differentials in your starting XI", d: `Every starter is owned by more than a third of the top 6, so your team largely moves with theirs. To gain ground you need at least one regular starter few of them own.` });
    if (diffs.length) {
      const pts = diffs.reduce((a, el) => a + (myPicks.find((p) => p[0] === el)[2] ? E[el].event_points * myPicks.find((p) => p[0] === el)[2] : 0), 0);
      out.push({ k: "good", t: `Your ${diffs.length} differential${diffs.length > 1 ? "s" : ""} against the top 6`,
        d: diffs.map((el) => `<strong>${esc(E[el].web_name)}</strong> (${own10[el] || 0} of ${T10}, form ${E[el].form})`).join(", ") + `. Starters owned by a third or fewer of the top 6; they scored ${pts} for you in GW${gwCur}. Bench fodder and players without minutes are left out. Keep them while their fixtures and minutes hold; they're how you gain ground.` });
    }

    // 5. Captaincy against the top 6
    const myCap = myPicks.find((p) => p[3]);
    const caps = Object.entries(cap10).sort((a, b) => b[1] - a[1]);
    if (caps.length && myCap) {
      const same = cap10[myCap[0]] || 0, top1 = caps[0];
      const capPts = (x) => { const c = squadOf(x.m).find((p) => p[3]); return c ? E[c[0]].event_points * c[2] : 0; };
      const avgCapPts = top.reduce((a, x) => a + capPts(x), 0) / T10;
      out.push({ k: "info", t: `GW${gwCur} armband: ${esc(E[top1[0]].web_name)} on ${top1[1]} of ${T10} top-6 teams`,
        d: `You captained ${esc(E[myCap[0]].web_name)}${same ? `, like ${same} of them` : ", a differential pick"}: ${E[myCap[0]].event_points * myCap[2]} pts against a top-6 captain average of ${avgCapPts.toFixed(1)}. Other choices: ${caps.slice(1, 4).map(([el, c]) => `${esc(E[el]?.web_name)} (${c})`).join(", ") || "none"}.` });
    }

    // 6. Effective ownership risk next gameweek (captain counts double)
    const eoRisk = Object.keys(eo10).map(Number).filter((el) => E[el] && availability(E[el]) > 0).map((el) => ({ el, eo: eo10[el] / T10, mineMult: (myPicks.find((p) => p[0] === el) || [0, 0, 0])[2] })).filter((x) => x.eo - x.mineMult >= 0.6).sort((a, b) => (b.eo - b.mineMult) - (a.eo - a.mineMult)).slice(0, 3);
    if (eoRisk.length) out.push({ k: "warn", t: "Biggest exposure gaps to the top 6", d: eoRisk.map((x) => `<strong>${esc(E[x.el].web_name)}</strong>: top-6 effective ownership ${pct(x.eo)} vs your ${pct(x.mineMult)}${mine.has(x.el) && x.mineMult === 0 ? " (he's on your bench)" : ""}`).join("; ") + ". Effective ownership counts starters, with captains double. If these players haul, you lose ground on the pack; start or cover the biggest one, or go against it knowingly." + (eoRisk.some((x) => !mine.has(x.el)) ? planMovesTxt(eoRisk.find((x) => !mine.has(x.el)).el) : "") });

    // 7. Chips
    const myLeft = chipsLeft(myM).filter((c) => !c.used);
    const more = top.filter((x) => chipsLeft(x.m).filter((c) => !c.used).length > myLeft.length);
    out.push({ k: more.length ? "warn" : "good", t: more.length ? `${more.length} of the top 6 have more chips left than you` : "You have as many chips left as anyone in the top 6",
      d: `You have ${myLeft.map((c) => CHIP_LABEL[c.name]).join(", ") || "none"} left this half. ${more.length ? more.slice(0, 5).map((x) => `${nm(x)} (${chipsLeft(x.m).filter((c) => !c.used).map((c) => CHIP_LABEL[c.name]).join(" ")})`).join(", ") + ". Expect them to gain when they play them; time yours for a double or blank gameweek." : ""}` });

    // 8. Squad structure: value, hits, bench
    const val = (x) => squadValue(x.m) + bankOf(x.m);
    const valRank = 1 + top.filter((x) => val(x) > val(meRow)).length;
    const hits = (x) => seasonSum(x.m, 4), bench = (x) => seasonSum(x.m, 5);
    const avgHits = top.reduce((a, x) => a + hits(x), 0) / T10, avgBench = top.reduce((a, x) => a + bench(x), 0) / T10;
    out.push({ k: bench(meRow) > avgBench * 1.15 ? "warn" : "good", t: `Team value £${price(val(meRow))}m: ${ordinal(valRank)} of the top ${T10 + 1}`,
      d: `Hits taken: ${hits(meRow) ? "−" + hits(meRow) : "none"} (top-6 average ${avgHits >= 0.5 ? "−" + avgHits.toFixed(0) : "none"}). Points left on your bench: ${bench(meRow)} (top-6 average ${avgBench.toFixed(0)})${bench(meRow) > avgBench * 1.15 ? ", more than most; check your bench order and which defender you start" : ""}.` });

    // 9. Your squad: injuries and tough fixtures (only players who play)
    const flagged = myPicks.map((p) => p[0]).filter((el) => E[el] && availability(E[el]) < 1);
    if (flagged.length) out.push({ k: "warn", t: `${flagged.length} of your players flagged`, d: flagged.map((el) => `<strong>${esc(E[el].web_name)}</strong>: ${esc(E[el].news || "doubtful")}`).join("; ") });
    const tough = myPicks.filter((p) => p[1] <= 11 && E[p[0]] && plays(E[p[0]])).map((p) => ({ el: p[0], f: avgFdr(E[p[0]].team, gwNext, 3) })).filter((x) => x.f >= 3.67).sort((a, b) => b.f - a.f);
    if (tough.length) out.push({ k: "warn", t: "Starters facing a tough next three", d: tough.map((x) => `<strong>${esc(E[x.el].web_name)}</strong> (average difficulty ${x.f.toFixed(1)}, ${own10[x.el] || 0} of ${T10} top-6 own)`).join(", ") + ". If the top 6 own them too, the damage is shared; if not, consider moving them on." });
    return out;
  }
  function avgFdr(team, from, n) {
    const l = []; for (let g = from; g < from + n && g <= 38; g++) (teamFx[team][g] || []).forEach((f) => l.push(f.fdr));
    return l.length ? l.reduce((a, b) => a + b, 0) / l.length : 3;
  }

  // ---------- mini league analysis ----------
  const FRIENDS = ["Dipesh Patel", "Dhruve Gor", "Parit Shah", "Umesh Majithia"];
  const FAMILY = ["Dhruve Gor", "Parit Shah"];
  const norm = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
  const CHIP_NAME = { wildcard: "Wildcard", freehit: "Free Hit", bboost: "Bench Boost", "3xc": "Triple Captain" };
  const firstName = (x) => (x.player_name || "").split(" ")[0] || "Them";

  function analysisGroup() {
    const sorted = [...members].sort((a, b) => a.rank - b.rank);
    const group = [];
    if (sorted[0] && sorted[0].entry !== me) group.push({ x: sorted[0], role: "League leader" });
    const missing = [];
    FRIENDS.forEach((name) => {
      const x = members.find((m) => norm(m.player_name) === norm(name));
      if (!x) { missing.push(name); return; }
      const g = group.find((q) => q.x.entry === x.entry);
      const rel = FAMILY.some((f) => norm(f) === norm(name)) ? "Family" : "Friend";
      if (g) g.role = "League leader · " + rel.toLowerCase(); else if (x.entry !== me) group.push({ x, role: rel });
    });
    return { group, missing };
  }
  // Per-gameweek numbers for one manager. Net points = GW points minus hits, so the running total matches FPL.
  function gwStats(m) {
    const by = {};
    m.history.forEach(([ev, pts, total, tr, cost, bench, orank, value, bank]) => (by[ev] = { net: pts - cost, cost, total, tr, bench, orank, value, bank }));
    const chipAt = {}; m.chips.forEach(([n, ev]) => (chipAt[ev] = n));
    const nets = m.history.map((r) => r[1] - r[4]);
    const best = m.history.reduce((b, r) => (!b || r[1] - r[4] > b[1] ? [r[0], r[1] - r[4]] : b), null);
    const worst = m.history.reduce((b, r) => (!b || r[1] - r[4] < b[1] ? [r[0], r[1] - r[4]] : b), null);
    return { by, chipAt, avg: nets.length ? nets.reduce((a, b) => a + b, 0) / nets.length : 0, best, worst };
  }
  function chipStatus(m, name, s, e) {
    const u = m.chips.find(([n, ev]) => n === name && ev >= s && ev <= e);
    if (u) return { cls: "used", txt: `Used GW${u[1]}`, left: false };
    if (gwNext > e) return { cls: "exp", txt: "Not used, expired", left: false };
    if (gwNext < s) return { cls: "avail", txt: `Unlocks GW${s}`, left: true };
    return { cls: "avail", txt: "Available", left: true };
  }

  function renderAnalysis() {
    const { group, missing } = analysisGroup();
    if (!group.length) { $("#app").innerHTML = `<p class="empty">None of your friends or family were found in ${esc(D.league.name)}.</p>`; return; }
    let sel = store.get("h2h", null);
    if (!group.some((g) => g.x.entry === sel)) sel = group[0].x.entry;
    const them = group.find((g) => g.x.entry === sel).x;
    const meRow = members.find((x) => x.entry === me);
    const cards = group.map(({ x, role }) => {
      const d = x.total - meRow.total;
      return `<button class="pick" data-h2h="${x.entry}" aria-pressed="${x.entry === sel}">
        <span class="role"><i></i>${role}</span>
        <span class="nm">${esc(x.player_name)}</span>
        <span class="tm">${esc(x.entry_name)}</span>
        <span class="row2"><span>${ordinal(x.rank)} · ${fmt(x.total)} pts</span><span class="${d > 0 ? "down" : d < 0 ? "up" : ""}">${d > 0 ? d + " ahead" : d < 0 ? -d + " behind" : "level"}</span></span>
      </button>`;
    }).join("");

    const RP = rivalPanels(them, "an");
    $("#app").innerHTML = `
    <section class="view">
      <div class="panel" id="rivalWatch"><p class="empty">Working out your rivals' likely captains and GW${gwNext} swing…</p></div>
      <div class="panel-head"><h2>Mini League analysis</h2><span class="note">The league leader, friends and family. Pick one to compare with FC27.</span></div>
      <div class="picks5">${cards}</div>
      ${missing.length ? `<p class="note">Not found in ${esc(D.league.name)}: ${missing.map(esc).join(", ")}.</p>` : ""}

      ${RP.html}
      ${freshness()}
    </section>`;

    Promise.resolve(OFF === undefined ? loadOfficial() : OFF).then(() => ensureFA([])).then(() => { if (view === "analysis") renderRivalWatch(); }).catch(() => {});
    document.querySelectorAll("[data-h2h]").forEach((b) => b.addEventListener("click", () => { store.set("h2h", Number(b.dataset.h2h)); renderAnalysis(); }));
    RP.wire();
  }

  // You vs a rival: the vs header, head to head, chips, points per gameweek, season total by gameweek and
  // gameweek points. Shared by Mini League analysis and Standings (pfx keeps the chart ids apart).
  // The rival's team for the latest gameweek (owner, GW16): their picks for gwCur as FPL shows them, in formation, with
  // captain, vice, chip, each player's points that gameweek and the total. It moves on to the new gameweek after each deadline.
  const chipName = (c) => ({ wildcard: "Wildcard", freehit: "Free Hit", bboost: "Bench Boost", "3xc": "Triple Captain", manager: "Assistant Manager" })[c] || c;
  function rivalTeamHTML(them, tn) {
    const m = them.m, picks = squadOf(m);
    const head = `<div class="panel-head"><h3>${esc(tn)}'s GW${gwCur} team</h3>`;
    if (!picks.length) return `<div class="panel" id="rivalTeam">${head}</div><p class="empty">Their GW${gwCur} team isn't available yet.</p></div>`;
    const gross = picks.reduce((a, p) => a + (E[p[0]]?.event_points || 0) * (p[2] || 0), 0);
    const h = (m.history || []).find((r) => r[0] === gwCur), hit = h ? h[4] || 0 : 0;
    const xi = picks.filter((p) => p[1] <= 11), cnt = (t) => xi.filter((p) => E[p[0]]?.element_type === t).length;
    const cap = picks.find((p) => p[3]), vc = picks.find((p) => p[4]), chip = m.picks.chip;
    const nm = (p) => (p && E[p[0]] ? esc(E[p[0]].web_name) : "–");
    const mineSet = new Set(squadOf(myM).map((p) => p[0])), shared = picks.filter((p) => mineSet.has(p[0])).length;
    return `<div class="panel" id="rivalTeam">${head}<span class="sq-tot">GW${gwCur} total <b>${gross - hit}</b>${hit ? ` <small>(−${hit} hit)</small>` : ""}</span></div>
      <p class="tbl-desc"><span class="lab lab-fact">Fact</span> Their team as set for GW${gwCur}, from FPL: ${cnt(2)}-${cnt(3)}-${cnt(4)}, captain ${nm(cap)}, vice ${nm(vc)}${chip ? `, ${esc(chipName(chip))} played` : ""}. Each shirt shows his GW${gwCur} points (captain doubled) and that gameweek's fixture; the total is before automatic subs${hit ? " and after their hit" : ""}. You share ${shared} of the 15 players. It moves on to the next gameweek after each deadline.</p>
      <div id="rvXfers" data-entry="${them.entry}"><p class="note">Loading their GW${gwCur} transfers…</p></div>
      ${pitchHTML(m, null, gwCur)}</div>`;
  }
  // The rival's transfers for gwCur (owner, GW16), from FPL's public transfer list. FPL charges a hit to the gameweek, not
  // to one move, so the paid moves are taken as the last ones made (an Assumption); a Wildcard or Free Hit makes all free.
  const RV_XF = {};
  async function fillRivalXfers() {
    const box = $("#rvXfers"); if (!box) return;
    const entry = +box.dataset.entry, them = members.find((x) => x.entry === entry); if (!them) return;
    let list = RV_XF[entry];
    if (!list) { try { list = RV_XF[entry] = await api(`entry/${entry}/transfers/`); } catch { box.innerHTML = `<p class="note">Their transfers couldn't be loaded.</p>`; return; } }
    if (!document.body.contains(box)) return;
    const mv = list.filter((t) => t.event === gwCur).sort((a, b) => new Date(a.time) - new Date(b.time));
    const chip = them.m.picks?.chip, h = (them.m.history || []).find((r) => r[0] === gwCur), cost = h ? h[4] || 0 : 0;
    if (!mv.length) { box.innerHTML = `<p class="rx-none">No transfers for GW${gwCur}${chip === "wildcard" || chip === "freehit" ? "" : ": the free transfer was rolled"}.</p>`; return; }
    const allFree = chip === "wildcard" || chip === "freehit", paid = allFree ? 0 : Math.min(mv.length, Math.round(cost / 4));
    const pl = (id, c) => { const e = E[id]; return e ? `<span data-pid="${id}"><b>${esc(e.web_name)}</b> <small>${esc(tShort(e.team))} · £${price(c)}m · ${e.event_points} pts</small></span>` : "–"; };
    const rows = mv.map((t, i) => { const hit = i >= mv.length - paid;
      return `<li class="${hit ? "rx-hit" : ""}"><span class="rx-o">${pl(t.element_out, t.element_out_cost)}</span><span class="rx-a">→</span><span class="rx-i">${pl(t.element_in, t.element_in_cost)}</span><span class="rx-t ${hit ? "bad" : "good"}">${hit ? "−4" : allFree ? chipName(chip) : "Free"}</span></li>`; }).join("");
    const net = mv.reduce((a, t) => a + (E[t.element_in]?.event_points || 0) - (E[t.element_out]?.event_points || 0), 0) - cost;
    box.innerHTML = `<div class="rx"><div class="rx-h"><b>GW${gwCur} transfers</b> <span class="note">${mv.length} made · ${allFree ? `all free (${chipName(chip)})` : paid ? `${mv.length - paid} free, ${paid === 1 ? "1 cost −4" : `${paid} cost −4 each (−${cost})`}` : "all free"} · in minus out so far: <b class="${net > 0 ? "up" : net < 0 ? "down" : ""}">${net > 0 ? "+" : net < 0 ? "−" : ""}${Math.abs(net)}</b>${cost ? " after the hit" : ""}</span></div>
      <ul class="rx-l">${rows}</ul>
      ${paid && mv.length > paid ? `<p class="note"><span class="lab lab-asm">Assumption</span> FPL charges the hit to the gameweek, not to a particular move, so the latest ${paid > 1 ? paid + " moves are" : "move is"} marked −4.</p>` : ""}</div>`;
  }
  function rivalPanels(them, pfx) {
    const meRow = members.find((x) => x.entry === me);
    const A = gwStats(myM), B = gwStats(them.m);
    const tn = firstName(them);
    const gws = []; for (let g = 1; g <= gwCur; g++) if (A.by[g] || B.by[g]) gws.push(g);
    let won = 0, lost = 0, drawn = 0;
    gws.forEach((g) => { if (A.by[g] && B.by[g]) { const d = A.by[g].net - B.by[g].net; d > 0 ? won++ : d < 0 ? lost++ : drawn++; } });
    const gap = meRow.total - them.total;

    // head-to-head rows: [label, mine, theirs, kind] kind: "hi" higher is better, "lo" lower is better, "rank", null = no verdict
    const lh = lastHist(myM), th = lastHist(them.m);
    const money = (v) => "£" + price(v) + "m";
    const sumIdx = (m, i) => m.history.reduce((a, r) => a + r[i], 0);
    const capOf = (m) => { const c = squadOf(m).find((p) => p[3]); return c ? E[c[0]]?.web_name : "–"; };
    const rows = [
      ["League position", meRow.rank, them.rank, "rank", ordinal],
      ["Total points", meRow.total, them.total, "hi", fmt],
      [`GW${gwCur} points`, A.by[gwCur]?.net ?? 0, B.by[gwCur]?.net ?? 0, "hi", String],
      ["Average per gameweek", A.avg, B.avg, "hi", (v) => v.toFixed(1)],
      ["Best gameweek", A.best?.[1] ?? 0, B.best?.[1] ?? 0, "hi", null, (v, who) => `${v} <small style="color:var(--muted)">GW${(who === "a" ? A.best : B.best)?.[0]}</small>`],
      ["Worst gameweek", A.worst?.[1] ?? 0, B.worst?.[1] ?? 0, "hi", null, (v, who) => `${v} <small style="color:var(--muted)">GW${(who === "a" ? A.worst : B.worst)?.[0]}</small>`],
      ["Overall rank", lh[6], th[6], "orank", fmt],
      ["Squad value", squadValue(myM), squadValue(them.m), "hi", money],
      ["In the bank", bankOf(myM), bankOf(them.m), "hi", money],
      ["Total team value", squadValue(myM) + bankOf(myM), squadValue(them.m) + bankOf(them.m), "hi", money],
      ["Transfers made", sumIdx(myM, 3), sumIdx(them.m, 3), null, String],
      ["Points lost to hits", sumIdx(myM, 4), sumIdx(them.m, 4), "lo", (v) => (v ? "−" + v : "0")],
      ["Points left on bench", sumIdx(myM, 5), sumIdx(them.m, 5), "lo", String],
      [`GW${gwCur} captain`, capOf(myM), capOf(them.m), "text", esc],
    ];
    const diffCell = ([label, a, b, kind, f]) => {
      if (kind === "text" || kind === null) return `<td class="n" style="color:var(--muted)">${kind === "text" ? (a === b ? "Same" : "Different") : sign(a - b)}</td>`;
      if (kind === "rank" || kind === "orank") {
        const d = b - a; // positive = you are higher up
        if (!d) return `<td class="n">Level</td>`;
        return `<td class="n ${d > 0 ? "up" : "down"}">${fmt(Math.abs(d))} ${kind === "rank" ? "place" + (Math.abs(d) === 1 ? "" : "s") : ""} ${d > 0 ? "above" : "below"}</td>`;
      }
      let d = a - b; const good = kind === "hi" ? d > 0 : d < 0;
      const txt = label.includes("value") || label.includes("bank") ? (d > 0 ? "+" : d < 0 ? "−" : "") + "£" + price(Math.abs(d)) + "m" : label.startsWith("Average") ? sign(Number(d.toFixed(1))) : sign(d);
      return `<td class="n ${d === 0 ? "" : good ? "up" : "down"}">${d === 0 ? "Level" : txt}</td>`;
    };
    const h2hRows = rows.map((r) => {
      const [label, a, b, , f, custom] = r;
      const show = (v, who) => (custom ? custom(v, who) : f(v));
      return `<tr><td>${label}</td><td class="n">${show(a, "a")}</td><td class="n">${show(b, "b")}</td>${diffCell(r)}</tr>`;
    }).join("");

    // Chips come in two sets: GW1-19 and GW20-38.
    const halfRows = [];
    [[1, 19], [20, 38]].forEach(([hs, he]) => {
      const defs = D.chips_def.filter(([, s, e]) => s <= he && e >= hs);
      if (!defs.length) return;
      halfRows.push(`<tr class="half"><td colspan="3">${hs === 1 ? "First half" : "Second half"} · GW${hs}–${he}</td></tr>`);
      ["wildcard", "freehit", "bboost", "3xc"].forEach((n) => {
        const d = defs.find(([c]) => c === n); if (!d) return;
        const a = chipStatus(myM, n, d[1], d[2]), b = chipStatus(them.m, n, d[1], d[2]);
        halfRows.push(`<tr><td>${CHIP_NAME[n]}</td><td><span class="st ${a.cls}">${a.txt}</span></td><td><span class="st ${b.cls}">${b.txt}</span></td></tr>`);
      });
    });
    const nowLeft = (m) => D.chips_def.filter(([n, s, e]) => gwNext >= s && gwNext <= e && chipStatus(m, n, s, e).left).length;

    const tableRows = gws.map((g) => {
      const a = A.by[g], b = B.by[g];
      const d = a && b ? a.net - b.net : null, gapT = a && b ? a.total - b.total : null;
      const ca = A.chipAt[g], cb = B.chipAt[g];
      return `<tr><td>GW${g}</td>
        <td class="n">${a ? a.net : "–"}${a?.cost ? `<small>(−${a.cost})</small>` : ""}${ca ? ` <span class="chip on">${CHIP_LABEL[ca]}</span>` : ""}</td>
        <td class="n">${b ? b.net : "–"}${b?.cost ? `<small>(−${b.cost})</small>` : ""}${cb ? ` <span class="chip on">${CHIP_LABEL[cb]}</span>` : ""}</td>
        <td class="n ${d > 0 ? "up" : d < 0 ? "down" : ""}">${d == null ? "–" : d === 0 ? "0" : sign(d)}</td>
        <td class="n">${a ? fmt(a.total) : "–"}</td><td class="n">${b ? fmt(b.total) : "–"}</td>
        <td class="n ${gapT > 0 ? "up" : gapT < 0 ? "down" : ""}"><strong>${gapT == null ? "–" : gapT === 0 ? "Level" : sign(gapT)}</strong></td></tr>`;
    }).join("");

    const html = `
      <div class="panel">
        <div class="vs">
          <div class="side"><span class="who"><i style="background:var(--s-me)"></i>You</span><span class="big">${fmt(meRow.total)}</span><span class="mid">${esc(D.entry.name)} · ${ordinal(meRow.rank)}</span></div>
          <div class="mid"><strong style="font-size:1rem;color:var(--ink)">${gap === 0 ? "Level" : gap > 0 ? `You lead by ${gap}` : `${tn} leads by ${-gap}`}</strong><br>Gameweeks won: you ${won}, ${esc(tn)} ${lost}${drawn ? `, ${drawn} drawn` : ""}</div>
          <div class="side"><span class="who"><i style="background:var(--s-them)"></i>${esc(tn)}</span><span class="big">${fmt(them.total)}</span><span class="mid">${esc(them.entry_name)} · ${ordinal(them.rank)}</span></div>
        </div>
      </div>

      <div class="grid-2">
        <div class="panel">
          <div class="panel-head"><h3>Head to head</h3><span class="note">Difference is from your side</span></div>
          <div class="tbl-wrap"><table class="h2h"><thead><tr><th></th><th class="n"><span class="sw" style="background:var(--s-me)"></span>You</th><th class="n"><span class="sw" style="background:var(--s-them)"></span>${esc(tn)}</th><th class="n">Difference</th></tr></thead><tbody>${h2hRows}</tbody></table></div>
          <p class="note">Squad value is your 15 players at today's prices, as FPL shows it; total team value adds the money in the bank.</p>
        </div>
        <div class="panel">
          <div class="panel-head"><h3>Chips</h3><span class="note">You have ${nowLeft(myM)} left this half, ${esc(tn)} has ${nowLeft(them.m)}</span></div>
          <div class="tbl-wrap"><table class="chipgrid"><thead><tr><th>Chip</th><th><span class="sw" style="background:var(--s-me)"></span>You</th><th><span class="sw" style="background:var(--s-them)"></span>${esc(tn)}</th></tr></thead><tbody>${halfRows.join("")}</tbody></table></div>
          <p class="note">First-half chips must be played by the GW19 deadline or they're lost. A second set unlocks from GW20.</p>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><h3>Points per gameweek</h3><span class="note">Net of hits. Numbers under each gameweek show your margin.</span></div>
        <div class="legend"><span><i style="background:var(--s-me)"></i>You</span><span><i style="background:var(--s-them)"></i>${esc(them.player_name)}</span></div>
        <div style="overflow-x:auto"><div class="chart" id="${pfx}GwChart" style="min-width:560px">${gwBarChart(gws, A, B, tn)}</div></div>
      </div>

      <div class="panel">
        <div class="panel-head"><h3>Season total by gameweek</h3><span class="note">Running total after each gameweek</span></div>
        <div class="legend"><span><i style="background:var(--s-me)"></i>You</span><span><i style="background:var(--s-them)"></i>${esc(them.player_name)}</span></div>
        <div style="overflow-x:auto"><div class="chart" id="${pfx}TotChart" style="min-width:560px">${totalChart(gws, A, B, tn)}</div></div>
      </div>

      <div class="panel">
        <div class="panel-head"><h3>Gameweek points</h3><span class="note">Each gameweek's points and the running totals</span></div>
        <div class="tbl-wrap"><table class="gw-tbl">
          <thead><tr><th>Gameweek</th><th class="n"><span class="sw" style="background:var(--s-me)"></span>Your pts</th><th class="n"><span class="sw" style="background:var(--s-them)"></span>${esc(tn)} pts</th><th class="n">GW margin</th><th class="n">Your total</th><th class="n">${esc(tn)} total</th><th class="n">Overall gap</th></tr></thead>
          <tbody>${tableRows}</tbody></table></div>
        <p class="note">Small numbers in brackets are points deducted for extra transfers. Chip badges show the chip played that week.</p>
      </div>
${rivalTeamHTML(them, tn)}
`;
    const wire = () => {
    fillRivalXfers();
    wireTip($(`#${pfx}GwChart`), (g) => {
      const a = A.by[g], b = B.by[g], d = a && b ? a.net - b.net : null;
      return `<b>GW${g}</b><div class="r"><span><i style="background:var(--s-me)"></i>You</span><span>${a ? a.net : "–"}${a?.cost ? ` (−${a.cost})` : ""}${A.chipAt[g] ? " · " + CHIP_LABEL[A.chipAt[g]] : ""}</span></div><div class="r"><span><i style="background:var(--s-them)"></i>${esc(tn)}</span><span>${b ? b.net : "–"}${b?.cost ? ` (−${b.cost})` : ""}${B.chipAt[g] ? " · " + CHIP_LABEL[B.chipAt[g]] : ""}</span></div>${d == null ? "" : `<div class="r"><span>Margin</span><span>${d === 0 ? "Level" : sign(d)}</span></div>`}`;
    });
    wireTip($(`#${pfx}TotChart`), (g) => {
      const a = A.by[g], b = B.by[g], d = a && b ? a.total - b.total : null;
      return `<b>After GW${g}</b><div class="r"><span><i style="background:var(--s-me)"></i>You</span><span>${a ? fmt(a.total) : "–"}</span></div><div class="r"><span><i style="background:var(--s-them)"></i>${esc(tn)}</span><span>${b ? fmt(b.total) : "–"}</span></div>${d == null ? "" : `<div class="r"><span>Gap</span><span>${d === 0 ? "Level" : sign(d)}</span></div>`}`;
    }, true);
    };
    return { html, wire };
  }
  function niceStep(range, target = 5) { const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500]; return steps.find((s) => range / s <= target) || 1000; }
  const CW = 860;

  function gwBarChart(gws, A, B) {
    const H = 300, L = 38, R = 8, Tp = 12, B0 = 52;
    const max = Math.max(10, ...gws.map((g) => Math.max(A.by[g]?.net ?? 0, B.by[g]?.net ?? 0)));
    const step = niceStep(max, 5), top = Math.ceil(max / step) * step;
    const y = (v) => Tp + (1 - Math.max(0, v) / top) * (H - Tp - B0);
    const band = (CW - L - R) / gws.length, bw = Math.min(18, (band - 8) / 2);
    let g = "";
    for (let v = 0; v <= top; v += step) g += `<line class="grid" x1="${L}" x2="${CW - R}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
    const bar = (x, v, cls) => {
      if (v == null) return "";
      const y0 = y(0), y1 = y(v), r = Math.min(4, bw / 2, (y0 - y1) / 2);
      if (y0 - y1 < 0.5) return `<rect class="${cls}" x="${x}" y="${y0 - 1}" width="${bw}" height="1"/>`;
      return `<path class="${cls}" d="M${x},${y0}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + bw - r}Q${x + bw},${y1} ${x + bw},${y1 + r}V${y0}Z"/>`;
    };
    gws.forEach((gw, i) => {
      const cx = L + band * i + band / 2;
      const a = A.by[gw]?.net, b = B.by[gw]?.net;
      g += bar(cx - bw - 1, a, "bar-me") + bar(cx + 1, b, "bar-them");
      g += `<text class="ax" x="${cx}" y="${H - B0 + 16}" text-anchor="middle">${gw}</text>`;
      if (a != null && b != null) { const d = a - b; g += `<text class="${d > 0 ? "dgood" : d < 0 ? "dbad" : "dzero"}" x="${cx}" y="${H - B0 + 34}" text-anchor="middle">${d === 0 ? "0" : sign(d)}</text>`; }
      g += `<rect class="hit" data-gw="${gw}" x="${L + band * i}" y="${Tp}" width="${band}" height="${H - Tp - B0 + 40}"/>`;
    });
    g += `<text class="ax" x="${L - 6}" y="${H - B0 + 16}" text-anchor="end">GW</text><text class="ax" x="${L - 6}" y="${H - B0 + 34}" text-anchor="end">±</text>`;
    return `<svg viewBox="0 0 ${CW} ${H}" role="img" aria-label="Points per gameweek, you against your rival">${g}</svg>`;
  }

  function totalChart(gws, A, B, tn) {
    const H = 300, L = 46, R = 96, Tp = 14, B0 = 28;
    const vals = []; gws.forEach((g) => { if (A.by[g]) vals.push(A.by[g].total); if (B.by[g]) vals.push(B.by[g].total); });
    const max = Math.max(10, ...vals), step = niceStep(max, 6), top = Math.ceil(max / step) * step;
    const x = (gw) => L + (gws.length <= 1 ? 0 : (gws.indexOf(gw) / (gws.length - 1)) * (CW - L - R));
    const y = (v) => Tp + (1 - v / top) * (H - Tp - B0);
    let g = "";
    for (let v = 0; v <= top; v += step) g += `<line class="grid" x1="${L}" x2="${CW - R}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`;
    gws.forEach((gw) => (g += `<text class="ax" x="${x(gw)}" y="${H - 8}" text-anchor="middle">${gw}</text>`));
    const line = (S, cls) => { const pts = gws.filter((gw) => S.by[gw]); return `<path class="${cls}" d="${pts.map((gw, i) => (i ? "L" : "M") + x(gw).toFixed(1) + "," + y(S.by[gw].total).toFixed(1)).join("")}"/>`; };
    g += line(B, "riv") + line(A, "mine");
    const last = (S) => { const l = gws.filter((gw) => S.by[gw]).pop(); return l ? [l, S.by[l].total] : null; };
    const la = last(A), lb = last(B);
    let ya = la ? y(la[1]) : 0, yb = lb ? y(lb[1]) : 0;
    if (la && lb && Math.abs(ya - yb) < 16) { const mid = (ya + yb) / 2, up = la[1] >= lb[1]; ya = mid + (up ? -9 : 9); yb = mid + (up ? 9 : -9); }
    if (lb) g += `<circle class="dot-them" cx="${x(lb[0])}" cy="${y(lb[1])}" r="5"/><text class="lbl-rv" x="${x(lb[0]) + 10}" y="${yb + 4}">${esc(tn)} ${fmt(lb[1])}</text>`;
    if (la) g += `<circle class="dot-me" cx="${x(la[0])}" cy="${y(la[1])}" r="5"/><text class="lbl-me" x="${x(la[0]) + 10}" y="${ya + 4}">You ${fmt(la[1])}</text>`;
    g += `<line class="xh" id="xh" x1="0" x2="0" y1="${Tp}" y2="${H - B0}" visibility="hidden"/>`;
    const half = gws.length > 1 ? (CW - L - R) / (gws.length - 1) / 2 : (CW - L - R) / 2;
    gws.forEach((gw) => (g += `<rect class="hit" data-gw="${gw}" data-x="${x(gw)}" x="${x(gw) - half}" y="${Tp}" width="${half * 2}" height="${H - Tp - B0}"/>`));
    return `<svg viewBox="0 0 ${CW} ${H}" role="img" aria-label="Season total after each gameweek, you against your rival">${g}</svg>`;
  }

  // Shared hover/tap tooltip for the analysis charts.
  function wireTip(box, html, crosshair) {
    if (!box) return;
    const svg = box.querySelector("svg"), tip = document.createElement("div");
    tip.className = "tip"; tip.hidden = true; box.appendChild(tip);
    const xh = crosshair ? svg.querySelector("#xh") : null;
    const show = (r, ev) => {
      box.querySelectorAll(".hit.on").forEach((h) => h.classList.remove("on")); if (!crosshair) r.classList.add("on");
      tip.innerHTML = html(Number(r.dataset.gw)); tip.hidden = false;
      if (xh) { xh.setAttribute("x1", r.dataset.x); xh.setAttribute("x2", r.dataset.x); xh.setAttribute("visibility", "visible"); }
      const bb = box.getBoundingClientRect(), rb = r.getBoundingClientRect();
      let left = rb.left - bb.left + rb.width / 2 + 12; if (left + tip.offsetWidth > bb.width) left = rb.left - bb.left + rb.width / 2 - tip.offsetWidth - 12;
      tip.style.left = Math.max(0, left) + "px"; tip.style.top = Math.max(0, (ev ? ev.clientY - bb.top : 40) - tip.offsetHeight / 2) + "px";
    };
    const hide = () => { tip.hidden = true; box.querySelectorAll(".hit.on").forEach((h) => h.classList.remove("on")); if (xh) xh.setAttribute("visibility", "hidden"); };
    svg.querySelectorAll(".hit").forEach((r) => { r.addEventListener("pointermove", (ev) => show(r, ev)); r.addEventListener("click", (ev) => show(r, ev)); });
    svg.addEventListener("pointerleave", hide);
  }

  // ---------- league ----------
  function renderLeague() {
    const sorted = [...members].sort((a, b) => a.rank - b.rank);
    const meRow = members.find((x) => x.entry === me);
    let rival = store.get("rival", null);
    if (!members.some((x) => x.entry === rival) || rival === me) {
      const above = sorted.filter((x) => x.total > meRow.total);
      rival = (above[above.length - 1] || sorted.find((x) => x.entry !== me)).entry;
    }
    const rows = sorted.map((x) => {
      const mv = x.last_rank ? x.last_rank - x.rank : 0;
      const cap = squadOf(x.m).find((p) => p[3]);
      const chip = x.m.picks?.chip;
      const cl = chipsLeft(x.m);
      return `<tr class="click ${x.entry === me ? "me" : x.entry === rival ? "rv" : ""}" data-e="${x.entry}">
        <td class="n">${x.rank} <span class="${mv > 0 ? "up" : mv < 0 ? "down" : ""}" style="font-size:.7rem">${mv > 0 ? "▲" + mv : mv < 0 ? "▼" + -mv : ""}</span></td>
        <td><span class="mgr">${esc(x.entry_name)}<small>${esc(x.player_name)}</small></span></td>
        <td class="n">${x.event_total}</td>
        <td class="n"><strong>${fmt(x.total)}</strong></td>
        <td class="n ${x.total - meRow.total > 0 ? "down" : x.total - meRow.total < 0 ? "up" : ""}">${x.entry === me ? "–" : sign(x.total - meRow.total)}</td>
        <td>${cap ? esc(E[cap[0]]?.web_name) : "–"}${chip ? ` <span class="chip on">${CHIP_LABEL[chip] || esc(chip)}</span>` : ""}</td>
        <td><span class="chips">${cl.map((c) => `<span class="chip ${c.used ? "used" : ""}" title="${c.used ? "Used" : "Available"}">${CHIP_LABEL[c.name] || c.name}</span>`).join("")}</span></td>
        <td class="n">${seasonSum(x.m, 4) ? "−" + seasonSum(x.m, 4) : "0"}</td>
        <td class="n">${seasonSum(x.m, 5)}</td>
      </tr>`;
    }).join("");

    // League → Standings: the table and gameweek winners. League → Rivals: rival watch, quick picks (leader, friends,
    // family), then the squad comparison and every head-to-head panel for the chosen rival (one picker for all).
    if (!CUR || CUR.id !== "rivals") {
      $("#app").innerHTML = `
      <section class="view">
        <div class="panel-head"><h2>${esc(D.league.name)}: standings</h2><span class="note">Tap a manager to compare with them in Rivals</span></div>
        ${standPhoneHTML(sorted, meRow)}
        <div class="tbl-wrap st-desk"><table class="cards-sm">
          <thead><tr><th class="n">#</th><th>Team</th><th class="n">GW${gwCur}</th><th class="n">Total</th><th class="n">vs you</th><th>Captain</th><th>Chips (this half)</th><th class="n">Hits</th><th class="n">Bench pts</th></tr></thead>
          <tbody>${rows}</tbody></table></div>
        <div class="panel" id="race">${raceHTML()}</div>
        ${gwWinnersHTML()}
        ${freshness()}
      </section>`;
      wireRace();
      document.querySelectorAll("tbody tr.click").forEach((tr) => tr.addEventListener("click", () => {
        const e = Number(tr.dataset.e); if (e === me) return; store.set("rival", e); location.hash = "#league-rivals";
      }));
      wireStandPhone(sorted, meRow);
      return;
    }
    const { group } = analysisGroup();
    const picks = group.map(({ x, role }) => { const d = x.total - meRow.total;
      return `<button class="pick" data-rv="${x.entry}" aria-pressed="${x.entry === rival}"><span class="role"><i></i>${role}</span><span class="nm">${esc(x.player_name)}</span><span class="tm">${esc(x.entry_name)}</span>
        <span class="row2"><span>${ordinal(x.rank)} · ${fmt(x.total)} pts</span><span class="${d > 0 ? "down" : d < 0 ? "up" : ""}">${d > 0 ? d + " ahead" : d < 0 ? -d + " behind" : "level"}</span></span></button>`; }).join("");
    const RP = rivalPanels(members.find((x) => x.entry === rival), "lg");
    $("#app").innerHTML = `
    <section class="view">
      <div class="panel" id="titleOdds"><p class="empty">Simulating the rest of the season…</p></div>
      <div class="panel" id="rivalPlan"><p class="empty">Checking everyone's free transfers and chips…</p></div>
      <div class="panel" id="rivalRely"><p class="empty">Finding the players your rivals rely on…</p></div>
      <div class="panel" id="rivalWatch"><p class="empty">Working out your rivals' likely captains and GW${gwNext} swing…</p></div>
      <div class="panel-head"><h2>Pick a rival</h2><span class="note">The league leader, friends and family, or anyone from the menu below</span></div>
      ${picks ? `<div class="picks5">${picks}</div>` : ""}
      <div class="panel" id="cmp"><p class="empty">Comparing squads…</p></div>
      ${RP.html}
      ${freshness()}
    </section>`;
    RP.wire();
    const pick = (e) => { store.set("rival", e); renderLeague(); };
    document.querySelectorAll("[data-rv]").forEach((b) => b.addEventListener("click", () => pick(Number(b.dataset.rv))));
    Promise.resolve(OFF === undefined ? loadOfficial() : OFF).then(() => ensureFA([])).catch(() => {}).then(() => { if (view === "league" && CUR.id === "rivals") { renderRivalPlan(); renderTitleOdds(); renderRivalRely(); renderRivalWatch(); renderRivalCompare(rival); } });
  }

  // Standings on phones (owner's design, GW15): one line per manager like a league table (position with movement, team and
  // manager, GW points, and a switchable last column: Total with the gap to you underneath, Captain, Chips left or Bench),
  // a dashed line under the paid places (PAID), and a tap to open the row's details. The full table stays on wider screens.
  const ST_COLS = [["total", "Total"], ["cap", "Captain"], ["chips", "Chips"], ["bench", "Bench"]];
  let ST_OPEN = null;
  function standPhoneHTML(sorted, meRow) {
    const col = store.get("stCol", "total");
    const head = { total: "Total", cap: "Captain", chips: "Chips left", bench: "Bench" }[col] || "Total";
    const cut = sorted[PAID];
    const rows = sorted.map((x, k) => {
      const mv = x.last_rank ? x.last_rank - x.rank : 0, mine = x.entry === me, d = x.total - meRow.total;
      const cap = squadOf(x.m).find((p) => p[3]), chip = x.m.picks?.chip, left = chipsLeft(x.m).filter((c) => !c.used);
      const right = col === "cap" ? `<b class="sm">${cap ? esc(E[cap[0]]?.web_name) : "–"}</b><small>${chip ? `${CHIP_LABEL[chip] || esc(chip)} played` : `GW${gwCur} ${x.event_total} pts`}</small>`
        : col === "chips" ? `<span class="chips">${left.map((c) => `<span class="chip">${CHIP_LABEL[c.name] || c.name}</span>`).join("") || `<em class="note">none</em>`}</span><small>${left.length} left</small>`
        : col === "bench" ? `<b>${seasonSum(x.m, 5)}</b><small>hits ${seasonSum(x.m, 4) ? "−" + seasonSum(x.m, 4) : 0}</small>`
        : `<b>${fmt(x.total)}</b><small class="${d > 0 ? "down" : d < 0 ? "up" : ""}">${mine ? "you" : sign(d)}</small>`;
      const open = ST_OPEN === x.entry;
      const det = open ? `<div class="st-det"><div><span>Captain</span><b>${cap ? esc(E[cap[0]]?.web_name) : "–"}${chip ? ` <span class="chip on">${CHIP_LABEL[chip] || esc(chip)}</span>` : ""}</b></div>
          <div><span>Chips left</span><b>${left.map((c) => CHIP_LABEL[c.name] || c.name).join(" ") || "none"}</b></div><div><span>Hits</span><b>${seasonSum(x.m, 4) ? "−" + seasonSum(x.m, 4) : 0}</b></div>
          <div><span>Bench pts</span><b>${seasonSum(x.m, 5)}</b></div><div><span>Free transfers</span><b>${ftOf(x)}${mine && OFF && OFF.ft != null ? "" : ` <em class="note">est.</em>`}</b></div>
          <div><span>Top ${PAID} chance</span><b id="stT6">…</b></div>
          ${mine ? "" : `<button class="btn sm" data-stcmp="${x.entry}">Compare with you in Rivals →</button>`}</div>` : "";
      const line = cut && k === PAID - 1 ? `<div class="st-cut">Paid places ↑${meRow.rank <= PAID ? ` · ${ordinal(PAID + 1)} is ${meRow.total - cut.total} pts behind you` : ` · you're ${sorted[PAID - 1].total - meRow.total} pts off ${ordinal(PAID)}`}</div>` : "";
      return `<div class="st-r ${mine ? "me" : ""} ${x.rank <= PAID ? "paid" : ""} ${open ? "open" : ""}" data-ste="${x.entry}" role="button" tabindex="0" aria-expanded="${open}">
          <span class="st-rk"><i>${x.rank}</i>${mv ? `<small class="${mv > 0 ? "up" : "down"}">${mv > 0 ? "▲" + mv : "▼" + -mv}</small>` : ""}</span>
          <span class="st-tm"><b>${esc(x.entry_name)}</b><small>${esc(x.player_name)}</small></span>
          <span class="st-gw">${x.event_total}</span><span class="st-v">${right}</span><span class="st-cv">${open ? "▴" : "▾"}</span></div>${det}${line}`;
    }).join("");
    return `<div class="st-ph"><div class="seg st-seg" role="group" aria-label="Last column">${ST_COLS.map(([k, n]) => `<button data-stcol="${k}" aria-pressed="${k === col}">${n}</button>`).join("")}</div>
      <div class="st-tbl"><div class="st-h"><span>#</span><span>Team</span><span>GW${gwCur}</span><span>${head}</span><span></span></div>${rows}</div></div>`;
  }
  function wireStandPhone(sorted, meRow) {
    const box = $(".st-ph"); if (!box) return;
    const redraw = () => { box.outerHTML = standPhoneHTML(sorted, meRow); wireStandPhone(sorted, meRow); };
    box.querySelectorAll("[data-stcol]").forEach((b) => b.addEventListener("click", () => { store.set("stCol", b.dataset.stcol); redraw(); }));
    box.querySelectorAll("[data-ste]").forEach((r) => { const go = () => { const e = +r.dataset.ste; ST_OPEN = ST_OPEN === e ? null : e; redraw(); };
      r.addEventListener("click", go); r.addEventListener("keydown", (ev) => { if (ev.key === "Enter") go(); }); });
    box.querySelectorAll("[data-stcmp]").forEach((b) => b.addEventListener("click", () => { store.set("rival", +b.dataset.stcmp); location.hash = "#league-rivals"; }));
    const t6 = $("#stT6");
    if (t6) setTimeout(() => { try {
      const key = gwCur + ":" + members.map((x) => x.total).join(",");
      if (!TSIM || TSIM.key !== key) TSIM = { key, steady: titleSim(false), chase: titleSim(true) };
      const r = TSIM.steady, i = r.ms.findIndex((x) => x.entry === ST_OPEN);
      t6.textContent = i < 0 ? "–" : Math.round(r.top6[i] * 100) + "%";
    } catch (e) { t6.textContent = "–"; } }, 30);
  }

  // Highest scorer in the league for every gameweek so far (points after hits).
  function gwWinnersHTML() {
    const rows = [], wins = {};
    for (let g = 1; g <= gwCur; g++) {
      const sc = members.map((x) => { const r = x.m.history.find((h) => h[0] === g); return r ? { x, net: r[1] - r[4], chip: x.m.chips.find(([, ev]) => ev === g)?.[0] } : null; }).filter(Boolean).sort((a, b) => b.net - a.net);
      if (!sc.length) continue;
      const top = sc.filter((v) => v.net === sc[0].net), second = sc.find((v) => v.net < sc[0].net);
      const mine = sc.find((v) => v.x.entry === me);
      top.forEach((v) => (wins[v.x.entry] = (wins[v.x.entry] || 0) + 1 / top.length));
      rows.push({ g, top, pts: sc[0].net, margin: second ? sc[0].net - second.net : 0, avg: sc.reduce((a, v) => a + v.net, 0) / sc.length, mine, myRank: mine ? 1 + sc.filter((v) => v.net > mine.net).length : null, n: sc.length });
    }
    const ev = D.events.find((e) => e.id === gwCur);
    const tally = Object.entries(wins).map(([e, w]) => ({ x: members.find((m) => m.entry === Number(e)), w })).sort((a, b) => b.w - a.w || a.x.rank - b.x.rank);
    const myWins = wins[me] || 0;
    const fmtW = (w) => (Number.isInteger(w) ? w : w.toFixed(1));
    return `<div class="panel">
      <div class="panel-head"><h2>Gameweek winners</h2><span class="note">Top score in ${esc(D.league.name)} each gameweek, after hits${ev && !ev.finished ? `. GW${gwCur} is still in progress` : ""}</span></div>
      <div class="win-tally">${tally.map(({ x, w }) => `<span class="wt ${x.entry === me ? "me" : ""}"><strong>${fmtW(w)}</strong> ${esc(x.player_name)}</span>`).join("")}${myWins ? "" : `<span class="wt me"><strong>0</strong> You</span>`}</div>
      <p class="note">Gameweek wins so far. A shared top score is split between the managers who tied.</p>
      <div class="tbl-wrap"><table class="cards-sm win-tbl">
        <thead><tr><th>Gameweek</th><th>Winner</th><th class="n">Points</th><th class="n">Won by</th><th class="n">League avg</th><th class="n">Your score</th></tr></thead>
        <tbody>${rows.slice().reverse().map((r) => `<tr class="${r.top.some((v) => v.x.entry === me) ? "me" : ""}"><td>GW${r.g}${r.g === gwCur && ev && !ev.finished ? ' <span class="pill">Live</span>' : ""}</td>
          <td><span class="mgr"><span>${r.top.map((v) => `${esc(v.x.entry_name)}${v.chip ? ` <span class="chip on">${CHIP_LABEL[v.chip] || esc(v.chip)}</span>` : ""}`).join(" & ")}</span><small>${r.top.map((v) => esc(v.x.player_name)).join(" & ")}${r.top.length > 1 ? " (tied)" : ""}</small></span></td>
          <td class="n"><strong>${r.pts}</strong></td><td class="n">${r.top.length > 1 ? "Tie" : "+" + r.margin}</td><td class="n">${r.avg.toFixed(0)}</td>
          <td class="n">${r.mine ? `${r.mine.net} <small style="color:var(--muted)">${ordinal(r.myRank)} of ${r.n}</small>` : "–"}</td></tr>`).join("")}</tbody>
      </table></div>
    </div>`;
  }

  function raceChart(rival) {
    const gws = []; for (let g = 1; g <= gwCur; g++) gws.push(g);
    const totals = {}; members.forEach((x) => { totals[x.entry] = {}; x.m.history.forEach((r) => (totals[x.entry][r[0]] = r[2])); });
    const avg = {}; gws.forEach((g) => { const v = members.map((x) => totals[x.entry][g]).filter((v) => v != null); avg[g] = v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; });
    const series = members.map((x) => ({ e: x.entry, pts: gws.filter((g) => totals[x.entry][g] != null).map((g) => [g, totals[x.entry][g] - avg[g]]) }));
    let lo = 0, hi = 0; series.forEach((s) => s.pts.forEach(([, v]) => { lo = Math.min(lo, v); hi = Math.max(hi, v); }));
    const steps = [5, 10, 20, 25, 50, 100, 200]; const step = steps.find((s) => (hi - lo) / s <= 6) || 200;
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
    const W = 820, H = 320, L = 44, R = 110, Tp = 12, B = 28;
    const x = (g) => L + ((g - 1) / Math.max(1, gwCur - 1)) * (W - L - R);
    const y = (v) => Tp + (1 - (v - lo) / (hi - lo || 1)) * (H - Tp - B);
    let g = "";
    for (let v = lo; v <= hi; v += step) g += `<line class="${v === 0 ? "zero" : "grid"}" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v > 0 ? "+" + v : v}</text>`;
    gws.forEach((gw) => { if (gwCur <= 12 || gw % 2 === 1 || gw === gwCur) g += `<text class="ax" x="${x(gw)}" y="${H - 8}" text-anchor="middle">${gw}</text>`; });
    const path = (s) => s.pts.map(([gw, v], i) => (i ? "L" : "M") + x(gw).toFixed(1) + "," + y(v).toFixed(1)).join("");
    series.filter((s) => s.e !== me && s.e !== rival).forEach((s) => (g += `<path class="other" d="${path(s)}"/>`));
    const sr = series.find((s) => s.e === rival), sm = series.find((s) => s.e === me);
    const rn = members.find((x) => x.entry === rival)?.player_name.split(" ")[0] || "Rival";
    if (sr) g += `<path class="riv" d="${path(sr)}"/>`;
    if (sm) g += `<path class="mine" d="${path(sm)}"/>`;
    const last = (s) => s && s.pts[s.pts.length - 1];
    const pm = last(sm), pr = last(sr);
    // end labels: nudge apart in pixel space when they would overlap
    let ym = pm ? y(pm[1]) : 0, yr = pr ? y(pr[1]) : 0;
    if (pm && pr && Math.abs(ym - yr) < 15) { const mid = (ym + yr) / 2, up = pm[1] >= pr[1]; ym = mid + (up ? -8 : 8); yr = mid + (up ? 8 : -8); }
    const end = (p, ly, cls, colorVar, label) => `<circle cx="${x(p[0])}" cy="${y(p[1])}" r="4" style="fill:var(${colorVar})"/><text class="${cls}" x="${x(p[0]) + 8}" y="${ly + 4}">${esc(label)} ${p[1] > 0 ? "+" : ""}${Math.round(p[1])}</text>`;
    if (pr) g += end(pr, yr, "lbl-rv", "--s-them", rn);
    if (pm) g += end(pm, ym, "lbl-me", "--s-me", "You");
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Season race chart">${g}</svg>`;
  }

  // Squad comparison with a rival: only you, only them, both. Your side is your GW team from FPL (OFF);
  // theirs is their latest public squad (their next-gameweek transfers stay private until the deadline).
  function renderRivalCompare(rival) {
    const box = $("#cmp"); const r = members.find((x) => x.entry === rival); if (!box || !r) return;
    const myPk = OFF ? OFF.picks : squadOf(myM), thPk = squadOf(r.m);
    const mine = new Set(myPk.map((p) => p[0])), theirs = new Set(thPk.map((p) => p[0]));
    const P = (id) => (E[id] ? gp1(E[id]) : 0);
    const byPos = (a) => a.sort((x, y) => E[x].element_type - E[y].element_type || P(y) - P(x));
    const onlyMe = byPos([...mine].filter((e) => !theirs.has(e))), onlyThem = byPos([...theirs].filter((e) => !mine.has(e))), both = byPos([...mine].filter((e) => theirs.has(e)));
    const capOf = (pk) => (pk.find((p) => p[3]) || [])[0], startOf = (pk, id) => { const p = pk.find((x) => x[0] === id); return p && p[1] <= 11; };
    const myCap = capOf(myPk), thCap = capOf(thPk);
    // Last gameweek's points: a star marks the top scorer in each column (ties share it)
    const gp = (id) => E[id]?.event_points ?? 0;
    const topOf = (ids) => { const m = Math.max(0, ...ids.map(gp)); return m > 0 ? new Set(ids.filter((id) => gp(id) === m)) : new Set(); };
    const stars = { me: topOf(onlyMe), them: topOf(onlyThem), both: topOf(both) };
    const li = (id, side) => { const e = E[id]; const star = stars[side].has(id); const st = side === "me" ? startOf(myPk, id) : side === "them" ? startOf(thPk, id) : startOf(myPk, id) || startOf(thPk, id);
      return `<li class="${st ? "" : "rc-bench"} ${star ? "rc-star" : ""}"><span class="rc-nm"><strong>${star ? `<span class="rc-st" title="Top scorer in this column in GW${gwCur}">★</span> ` : ""}${esc(e.web_name)}${(side !== "them" && id === myCap) ? ' <span class="badge-c" title="Your captain">C</span>' : ""}${(side !== "me" && id === thCap) ? ` <span class="badge-c them" title="${esc(r.player_name)}'s captain">C</span>` : ""}</strong><small>${pos(id)} · ${tShort(e.team)}${st ? "" : " · bench"} · <span class="rc-gw">GW${gwCur}: ${gp(id)} pts</span></small></span><span class="rc-x"><b>${P(id).toFixed(1)}</b><small>GW${gwNext} xP</small></span><span class="rc-fx">${fxStrip(e.team, gwNext, 3)}</span></li>`; };
    const sumXI = (ids, pk) => ids.filter((id) => startOf(pk, id)).reduce((a, id) => a + P(id), 0);
    const meXp = sumXI(onlyMe, myPk), thXp = sumXI(onlyThem, thPk), meRow = members.find((x) => x.entry === me), gap = r.total - meRow.total;
    const opts = [...members].sort((a, b) => a.rank - b.rank).filter((x) => x.entry !== me).map((x) => `<option value="${x.entry}" ${x.entry === rival ? "selected" : ""}>${x.rank}. ${esc(x.player_name)}</option>`).join("");
    box.innerHTML = `<div class="panel-head"><h2>You vs ${esc(r.player_name)}</h2><label class="controls"><span class="note">Rival</span><select id="rivalSel">${opts}</select></label></div>
      <p class="note">${esc(r.entry_name)} · ${ordinal(r.rank)} · ${gap > 0 ? gap + " pts ahead of you" : gap < 0 ? -gap + " pts behind you" : "level on points"}. Your side is your GW${gwNext} team on FPL${OFF ? "" : " (last gameweek's, as the FPL login isn't connected)"}; theirs is their GW${gwCur} squad, since GW${gwNext} transfers stay private until the deadline. xP is projected GW${gwNext} points.</p>
      ${(() => {
        // Free transfers for the next deadline: yours live from FPL's Pick Team; theirs rebuilt from public history
        const thFt = freeTransfers(r.m, r.m.st || (r.entry === me ? D.entry.started_event : 1) || 1);
        const thChip = (r.m.chips || []).find(([, ev]) => ev === gwNext);
        const meTxt = OFF ? (OFF.unlimited ? "unlimited (chip active)" : `<strong>${OFF.ft}</strong> left${OFF.made ? ` (${OFF.made} made of ${OFF.limit})` : ""}`) : `<strong>${freeTransfers(myM, D.entry.started_event || 1)}</strong> <span class="note">(estimated)</span>`;
        return `<div class="rc-ft"><span class="k">Free transfers for GW${gwNext}</span><span><span class="sw-me"></span> You: ${meTxt} <span class="lab lab-fact">${OFF ? "Live" : "Estimate"}</span></span><span><span class="sw-them"></span> ${esc(firstName(r))}: ${thChip ? `${thChip[0] === "wildcard" ? "Wildcard" : thChip[0] === "freehit" ? "Free Hit" : thChip[0]} played` : `<strong>${thFt}</strong> available`} <span class="lab lab-asm">Estimate</span></span>
          <span class="note">${esc(firstName(r))}'s count is rebuilt from their public transfer history (one a week, banked up to 5; a Wildcard or Free Hit week keeps banked transfers but adds none). FPL hides any GW${gwNext} moves they've already made until the deadline, so it's what they had at the start of the week.</span></div>`;
      })()}
      <div class="rc-sum"><span class="rc-tag me">Only you: ${onlyMe.length}</span><span class="rc-tag them">Only ${esc(firstName(r))}: ${onlyThem.length}</span><span class="rc-tag both">Both: ${both.length}</span>
        <span class="rc-swing ${meXp - thXp >= 0 ? "up" : "down"}">Differential starters: you ${meXp.toFixed(1)} xP vs ${thXp.toFixed(1)}, a projected swing of ${meXp - thXp >= 0 ? "+" : "−"}${Math.abs(meXp - thXp).toFixed(1)} ${meXp - thXp >= 0 ? "for you" : "for them"}${myCap && thCap && myCap !== thCap ? `, before captaincy (you ${esc(E[myCap].web_name)}, ${esc(firstName(r))} ${esc(E[thCap].web_name)})` : ""}</span></div>
      <div class="rc-grid">
        <div class="rc-col me"><h3><i></i>Only you own (${onlyMe.length})</h3><ul>${onlyMe.map((id) => li(id, "me")).join("") || '<li class="empty">None</li>'}</ul></div>
        <div class="rc-col them"><h3><i></i>Only ${esc(firstName(r))} owns (${onlyThem.length})</h3><ul>${onlyThem.map((id) => li(id, "them")).join("") || '<li class="empty">None</li>'}</ul></div>
        <div class="rc-col both"><h3><i></i>You both own (${both.length})</h3><ul>${both.map((id) => li(id, "both")).join("") || '<li class="empty">None</li>'}</ul></div>
      </div>
      <p class="note">Players you both own cancel out, so the gap only moves through the first two columns and the captains. ★ marks the top scorer in each column in GW${gwCur}${D.events.find((e) => e.id === gwCur)?.finished ? "" : " (live, so it can change)"}. Faded rows are on the bench. <span class="lab lab-proj">Projection</span></p>`;
    $("#rivalSel").addEventListener("change", (ev) => { store.set("rival", Number(ev.target.value)); renderLeague(); });
  }


  // ---------- League history (Season → League history; owner, GW15) ----------
  // FPL keeps each manager's final points for every past season (entry history "past"), but not past league tables, so
  // each season is ranked among the league's current members who played it. Managers who have left aren't counted.
  function lhData() {
    const S = {}, man = {};
    D.standings.forEach((s) => {
      const m = D.managers[s.entry]; man[s.entry] = s;
      ((m && m.past) || []).forEach(([name, pts, rk]) => (S[name] = S[name] || []).push({ entry: s.entry, pts, rk }));
    });
    const y0 = new Date((D.events[0] || {}).deadline || Date.now()).getUTCFullYear(), curName = `${y0}/${String((y0 + 1) % 100).padStart(2, "0")}`;
    const seasons = Object.keys(S).filter((k) => k !== curName).sort().map((name) => {
      const rows = S[name].sort((a, b) => b.pts - a.pts);
      rows.forEach((r, i) => { r.place = i && rows[i - 1].pts === r.pts ? rows[i - 1].place : i + 1; r.n = rows.length; r.gap = rows[0].pts - r.pts; });
      return { name, rows, n: rows.length };
    });
    const cur = { name: curName, cur: true, n: D.standings.length, rows: [...D.standings].sort((a, b) => a.rank - b.rank).map((s) => ({ entry: s.entry, pts: s.total, place: s.rank, n: D.standings.length, rk: (D.managers[s.entry] || {}).orank || null })) };
    cur.rows.forEach((r) => { r.gap = cur.rows[0].pts - r.pts; });
    const by = {};
    [...seasons, cur].forEach((se) => se.rows.forEach((r) => (by[r.entry] = by[r.entry] || []).push({ ...r, season: se.name, cur: !!se.cur })));
    return { seasons, cur, by, man };
  }
  const lhName = (H, id) => esc((H.man[id] || {}).entry_name || "?");
  const lhWho = (H, id) => esc((H.man[id] || {}).player_name || "");
  function lhStats(rs) {
    const done = rs.filter((r) => !r.cur);
    const pct = done.length ? done.reduce((a, r) => a + (r.n > 1 ? (r.place - 1) / (r.n - 1) : 0), 0) / done.length : null;
    return { n: done.length, titles: done.filter((r) => r.place === 1), top3: done.filter((r) => r.place <= 3).length, top6: done.filter((r) => r.place <= PAID).length,
      best: done.length ? Math.min(...done.map((r) => r.place)) : null, pct, first: done.length ? done[0].season : null };
  }
  function lhChart(rs) {
    const sm = window.innerWidth < 700, W = sm ? 360 : 640, H = sm ? 190 : 200, L = 30, R = 8, T = 10, B = 26, N = Math.max(...rs.map((r) => r.n)), bw = (W - L - R) / rs.length;
    const y = (p) => T + ((p - 1) / Math.max(1, N - 1)) * (H - T - B);
    const ticks = [1, ...[5, 10, 15, 20, 25, 30].filter((t) => t <= N)];
    return `<svg class="lh-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Finishing place by season">
      ${ticks.map((t) => `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" class="lh-grid"/><text x="${L - 6}" y="${y(t) + 4}" text-anchor="end" class="lh-ax">${ordinal(t)}</text>`).join("")}
      ${rs.map((r, i) => { const x = L + bw * (i + 0.5); return `<g><title>${r.season}${r.cur ? " (in progress)" : ""}: ${ordinal(r.place)} of ${r.n}, ${fmt(r.pts)} pts</title>
        <rect x="${x - 3}" y="${y(1)}" width="6" height="${y(r.n) - y(1)}" rx="3" class="lh-size"/>
        <circle cx="${x}" cy="${y(r.place)}" r="${r.place === 1 ? 6 : 4.5}" class="lh-dot${r.place === 1 ? " win" : r.place <= PAID ? " paid" : ""}${r.cur ? " cur" : ""}"/>
        ${(i % Math.ceil(rs.length / 10) === 0 && rs.length - 1 - i >= Math.ceil(rs.length / 10) / 2 + 0.5) || i === rs.length - 1 ? `<text x="${x}" y="${H - 8}" text-anchor="middle" class="lh-ax">${r.season.slice(2, 4)}/${r.season.slice(-2)}</text>` : ""}</g>`; }).join("")}
      ${N > PAID ? `<line x1="${L}" x2="${W - R}" y1="${(y(PAID) + y(PAID + 1)) / 2}" y2="${(y(PAID) + y(PAID + 1)) / 2}" class="lh-paid"/>` : ""}
    </svg>`;
  }
  function renderHistory() {
    const app = $("#app"), H = lhData();
    if (!H.seasons.length) { app.innerHTML = `<section class="view"><div class="panel-head"><h2>League history</h2></div><p class="empty">No past seasons in the loaded data yet. Reload to fetch them from FPL.</p></section>`; return; }
    const sel = H.by[store.get("lhSel", me)] ? store.get("lhSel", me) : me, mine = lhStats(H.by[me] || []);
    const all = Object.keys(H.by).map(Number).map((id) => ({ id, s: lhStats(H.by[id]) })).filter((x) => x.s.n)
      .sort((a, b) => b.s.titles.length - a.s.titles.length || b.s.top3 - a.s.top3 || a.s.pct - b.s.pct);
    const champs = {}; H.seasons.forEach((se) => se.rows.filter((r) => r.place === 1).forEach((r) => (champs[r.entry] = (champs[r.entry] || 0) + 1)));
    const most = Object.entries(champs).sort((a, b) => b[1] - a[1])[0];
    const wRow = (se) => { const w = se.rows.filter((r) => r.place === 1), ru = se.rows.find((r) => r.place > 1), my = se.rows.find((r) => r.entry === me);
      return `<tr${w.some((r) => r.entry === me) ? ' class="lh-me"' : ""}><td><b>${se.name}</b>${se.cur ? ' <span class="lab lab-asm">Leading now</span>' : ""}</td>
        <td>${w.map((r) => `<a href="#" data-lhm="${r.entry}"><b>${lhName(H, r.entry)}</b></a> <small class="note">${lhWho(H, r.entry)}</small>`).join("<br>")}</td>
        <td class="n">${fmt(w[0].pts)}</td><td class="n hide-sm">${ru ? "+" + (w[0].pts - ru.pts) : "–"}</td><td class="hide-sm">${ru ? `<a href="#" data-lhm="${ru.entry}">${lhName(H, ru.entry)}</a>` : "–"}</td>
        <td class="n hide-sm">${se.n}</td><td class="n">${my ? `${ordinal(my.place)}` : "–"}</td></tr>`; };
    const rs = H.by[sel] || [], st = lhStats(rs), mineSet = new Map((H.by[me] || []).map((r) => [r.season, r]));
    const both = rs.filter((r) => !r.cur && mineSet.has(r.season)), above = both.filter((r) => r.place < mineSet.get(r.season).place).length;
    const opts = [...D.standings].sort((a, b) => a.entry_name.localeCompare(b.entry_name)).map((s) => `<option value="${s.entry}"${s.entry === sel ? " selected" : ""}>${esc(s.entry_name)} (${esc(s.player_name)})</option>`).join("");
    const ttl = (s) => s.titles.length ? s.titles.map((r) => r.season).join(", ") : "none yet";
    app.innerHTML = `<section class="view lh"><div class="panel-head"><h2>League history</h2><span class="note">${esc(D.league.name)} · ${H.seasons[0].name} to now</span></div>
      <ul class="insights">
        <li class="good"><div><div class="t">You: ${mine.titles.length} title${mine.titles.length === 1 ? "" : "s"} (${ttl(mine)}), top ${PAID} in ${mine.top6} of ${mine.n} seasons</div>
          <div class="d">Best ${ordinal(mine.best)}; on average you finish in the top ${Math.round(mine.pct * 100)}% of the league. Last season ${(() => { const l = (H.by[me] || []).filter((r) => !r.cur).slice(-1)[0]; return l ? `${ordinal(l.place)} of ${l.n}` : "–"; })()}; this season ${ordinal((H.by[me] || []).slice(-1)[0].place)} so far.${most ? ` Most titles: <b>${lhName(H, +most[0])}</b> with ${most[1]}.` : ""}</div>
          <div class="unc">Places are rebuilt from FPL's season totals for the ${D.standings.length} managers in the league today. Managers who have left aren't counted, so early places can be higher than they really were. <span class="lab lab-fact">Fact</span> for points, <span class="lab lab-asm">Rebuilt</span> for places.</div></div></li></ul>
      <div class="panel" id="lhMan"><div class="panel-head"><h3>Season by season</h3><label class="controls"><span class="note">Manager</span><select id="lhSel">${opts}</select></label></div>
        <div class="lh-kpis"><div><div class="v">${st.titles.length}</div><div class="l">Titles</div></div><div><div class="v">${st.top3}</div><div class="l">Top 3</div></div>
          <div><div class="v">${st.top6}</div><div class="l">Top ${PAID}</div></div><div><div class="v">${st.best ? ordinal(st.best) : "–"}</div><div class="l">Best finish</div></div>
          <div><div class="v">${st.n}</div><div class="l">Seasons${st.first ? ` since ${st.first.slice(0, 4)}` : ""}</div></div></div>
        ${sel !== me && both.length ? `<p class="lh-h2h"><b>${lhName(H, sel)}</b> finished above you in <b>${above} of ${both.length}</b> seasons you both played${above * 2 > both.length ? "" : above * 2 === both.length ? " (level)" : `; you've finished above them in ${both.length - above}`}.</p>` : ""}
        ${lhChart(rs)}
        <p class="note lh-key"><i class="lh-k win"></i>Title <i class="lh-k paid"></i>Top ${PAID} <i class="lh-k"></i>Other <i class="lh-k sz"></i>League size that season · dashed line: the paid places</p>
        <div class="tbl-wrap"><table class="lh-tbl"><thead><tr><th>Season</th><th class="n">Place</th><th class="n">Points</th><th class="n hide-sm">Behind winner</th><th class="n hide-sm">Overall rank</th>${sel !== me ? '<th class="n">You</th>' : ""}</tr></thead><tbody>
          ${[...rs].reverse().map((r) => `<tr class="${r.place === 1 ? "lh-win" : ""}"><td>${r.season}${r.cur ? ' <small class="note">so far</small>' : ""}</td><td class="n"><b>${ordinal(r.place)}</b> <small class="note">of ${r.n}</small></td><td class="n">${fmt(r.pts)}</td><td class="n hide-sm">${r.gap ? "−" + r.gap : "–"}</td><td class="n hide-sm">${r.rk ? fmt(r.rk) : "–"}</td>${sel !== me ? `<td class="n">${mineSet.has(r.season) ? ordinal(mineSet.get(r.season).place) : "–"}</td>` : ""}</tr>`).join("")}</tbody></table></div></div>
      <div class="panel"><div class="panel-head"><h3>Past winners</h3><span class="note">Tap a name for their history</span></div>
        <div class="tbl-wrap"><table class="lh-tbl"><thead><tr><th>Season</th><th>Winner</th><th class="n">Points</th><th class="n hide-sm">Margin</th><th class="hide-sm">Runner-up</th><th class="n hide-sm">Managers</th><th class="n">You</th></tr></thead><tbody>
          ${[H.cur, ...[...H.seasons].reverse()].map(wRow).join("")}</tbody></table></div></div>
      <div class="panel"><div class="panel-head"><h3>All-time table</h3><span class="note">Tap a manager for their history</span></div>
        <div class="tbl-wrap"><table class="lh-tbl"><thead><tr><th>Manager</th><th class="n">Seasons</th><th class="n">Titles</th><th class="n">Top 3</th><th class="n">Top ${PAID}</th><th class="n">Best</th><th class="n">Avg finish</th></tr></thead><tbody>
          ${all.map((x) => `<tr data-lhm="${x.id}" class="lh-row${x.id === me ? " lh-me" : ""}${x.id === sel ? " lh-sel" : ""}"><td><b>${lhName(H, x.id)}</b> <small class="note">${lhWho(H, x.id)}</small></td><td class="n">${x.s.n}</td><td class="n">${x.s.titles.length ? `<b>${x.s.titles.length}</b>` : "–"}</td><td class="n">${x.s.top3 || "–"}</td><td class="n">${x.s.top6 || "–"}</td><td class="n">${ordinal(x.s.best)}</td><td class="n">top ${Math.round(x.s.pct * 100)}%</td></tr>`).join("")}
          ${D.standings.filter((s) => !all.some((x) => x.id === s.entry)).map((s) => `<tr data-lhm="${s.entry}" class="lh-row"><td><b>${esc(s.entry_name)}</b> <small class="note">${esc(s.player_name)}</small></td><td class="n" colspan="6"><small class="note">First season</small></td></tr>`).join("")}</tbody></table></div>
        <p class="note">Ordered by titles, then top-3 finishes, then average finish. Average finish is where a manager's place sits in that season's league (top 0% = always 1st), so seasons with 8 and 29 managers count the same. Completed seasons only.</p></div>
      ${freshness()}</section>`;
    const pick = (id) => { store.set("lhSel", id); renderHistory(); const b = $("#lhMan"); if (b) b.scrollIntoView({ behavior: "smooth", block: "start" }); };
    $("#lhSel").addEventListener("change", (ev) => { store.set("lhSel", Number(ev.target.value)); renderHistory(); });
    app.querySelectorAll("[data-lhm]").forEach((el) => el.addEventListener("click", (ev) => { ev.preventDefault(); pick(Number(el.dataset.lhm)); }));
  }

  // ---------- Season replay: the league table moving gameweek by gameweek (owner, GW15; League → Standings) ----------
  // Totals from each manager's FPL history (total_points after each gameweek, hits included). Bars are interpolated between
  // gameweeks and re-sorted every frame; rows slide to their new place with a CSS transition.
  let RACE = null;
  function raceData() {
    const ms = members.map((x) => { const h = {}; (x.m.history || []).forEach((r) => { h[r[0]] = r; }); return { x, h, chips: Object.fromEntries((x.m.chips || []).map(([n, ev]) => [ev, n])) }; });
    const G = Math.max(1, ...ms.flatMap((m) => Object.keys(m.h).map(Number)));
    ms.forEach((m) => { m.tot = [0]; m.pts = [0]; for (let g = 1; g <= G; g++) { const r = m.h[g]; m.tot[g] = r ? r[2] : m.tot[g - 1]; m.pts[g] = r ? r[1] - r[4] : 0; } });
    const rankAt = (g) => { const o = [...ms].sort((a, b) => b.tot[g] - a.tot[g] || a.x.rank - b.x.rank); const r = new Map(); o.forEach((m, i) => r.set(m, i + 1)); return r; };
    const caps = []; for (let g = 1; g <= G; g++) {
      const top = Math.max(...ms.map((m) => m.pts[g])), tops = ms.filter((m) => m.pts[g] === top);
      let mv = null; if (g > 1) { const a = rankAt(g - 1), b = rankAt(g); ms.forEach((m) => { const d = a.get(m) - b.get(m); if (!mv || d > mv.d) mv = { m, d }; }); }
      caps[g] = { top, tops, mv };
    }
    return { ms, G, caps, live: !(D.events.find((e) => e.id === G) || {}).finished };
  }
  function raceHTML() {
    const R = (RACE = { ...raceData(), t: null, sp: store.get("raceSp", 1), raf: 0 });
    const rows = R.ms.map((m, i) => `<div class="sr-row${m.x.entry === me ? " me" : ""}" data-i="${i}"><span class="sr-pos"></span><span class="sr-nm">${esc(m.x.entry_name)}</span><span class="sr-track"><span class="sr-bar"></span><span class="sr-val"></span><span class="sr-chip"></span></span></div>`).join("");
    return `<div class="panel-head"><h3>Play the season</h3><span class="note">The league table, gameweek by gameweek</span></div>
      <div class="sr-box" id="rcBox"><div class="sr-top"><span class="sr-gw" id="rcGw"></span><button class="btn sm sr-x" id="rcClose" aria-label="Close full screen">✕</button></div>
        <div class="sr-rows" id="rcRows" style="height:${R.ms.length * 22}px">${rows}<div class="sr-paid" style="top:${PAID * 22}px"></div></div>
        <p class="sr-cap" id="rcCap"></p>
        <div class="sr-ctl"><button class="btn pri" id="rcPlay">▶ Play</button><input type="range" id="rcSl" min="1" max="${R.G}" step="0.01" value="${R.G}" aria-label="Gameweek">
          <span class="seg" role="group" aria-label="Speed">${[[0.5, "½×"], [1, "1×"], [2, "2×"]].map(([v, l]) => `<button type="button" data-rcsp="${v}" aria-pressed="${v === R.sp}">${l}</button>`).join("")}</span>
          <button class="btn sm" id="rcFull">Full screen</button></div></div>
      <p class="note">Each manager's season total after every gameweek, hits included (FPL's history). Bars start just below last place, so the gaps show. Your bar is green; the dashed line is the paid places. Chip badges show the week a chip was played and ★ the week's top score.${R.live ? ` GW${R.G} is still being played, so its totals are live.` : ""} <span class="lab lab-fact">Fact</span></p>`;
  }
  function raceDraw(t) {
    const R = RACE, box = $("#rcRows"); if (!R || !box) return false;
    t = Math.max(1, Math.min(R.G, t)); R.t = t;
    const g0 = Math.floor(t), g1 = Math.min(R.G, g0 + 1), f0 = t - g0, f = f0 * f0 * (3 - 2 * f0), gw = Math.round(t);
    const v = R.ms.map((m) => m.tot[g0] + (m.tot[g1] - m.tot[g0]) * f), mx = Math.max(1, ...v), lo = Math.max(0, Math.min(...v) - (mx - Math.min(...v)) * 0.15), H = box.clientHeight / R.ms.length;
    const ord = R.ms.map((m, i) => i).sort((a, b) => v[b] - v[a] || R.ms[a].x.rank - R.ms[b].x.rank);
    const C = R.caps[gw] || {};
    const pl = box.querySelector(".sr-paid"); if (pl) pl.style.top = `${PAID * H - 1}px`;
    box.querySelectorAll(".sr-row").forEach((el) => {
      const i = +el.dataset.i, m = R.ms[i], p = ord.indexOf(i);
      el.style.transform = `translateY(${p * H}px)`; el.classList.toggle("paid", p < PAID);
      el.querySelector(".sr-pos").textContent = p + 1;
      el.querySelector(".sr-bar").style.width = `${mx > lo ? 4 + ((v[i] - lo) / (mx - lo)) * 96 : 100}%`;
      el.querySelector(".sr-val").textContent = fmt(Math.round(v[i]));
      const ch = m.chips[gw], star = C.tops && C.tops.includes(m) && C.top > 0;
      el.querySelector(".sr-chip").innerHTML = `${ch ? `<b class="sr-c">${CHIP_LABEL[ch] || esc(ch)}</b>` : ""}${star ? `<b class="sr-s" title="Top score: ${C.top}">★</b>` : ""}`;
    });
    $("#rcGw").textContent = `GW${gw}${gw === R.G && R.live ? " (live)" : ""}`;
    const meM = R.ms.find((m) => m.x.entry === me), mp = meM ? ord.indexOf(R.ms.indexOf(meM)) + 1 : 0;
    $("#rcCap").innerHTML = [C.tops && C.top > 0 ? `★ Top score: <b>${C.tops.map((m) => esc(m.x.entry_name)).join(", ")}</b> ${C.top}` : "", C.mv && C.mv.d > 0 ? `Biggest climb: <b>${esc(C.mv.m.x.entry_name)}</b> +${C.mv.d} place${C.mv.d > 1 ? "s" : ""}` : "", mp ? `You: <b>${ordinal(mp)}</b>${meM ? ` (${meM.pts[gw]} pts)` : ""}` : ""].filter(Boolean).join(" · ");
    const sl = $("#rcSl"); if (sl && document.activeElement !== sl) sl.value = t;
    return true;
  }
  function raceStop() { if (RACE) { cancelAnimationFrame(RACE.raf); RACE.raf = 0; } const b = $("#rcPlay"); if (b) b.textContent = "▶ Play"; }
  function racePlay() {
    const R = RACE; if (!R) return;
    if (R.raf) { raceStop(); return; }
    if (R.t >= R.G) R.t = 1;
    $("#rcPlay").textContent = "❚❚ Pause";
    let last = performance.now();
    const step = (now) => { const dt = Math.min(100, now - last); last = now; const t = R.t + (dt / 4400) * R.sp;
      if (!raceDraw(t)) { R.raf = 0; return; } if (t >= R.G) { raceStop(); return; } R.raf = requestAnimationFrame(step); };
    R.raf = requestAnimationFrame(step);
  }
  function wireRace() {
    if (!$("#rcRows")) return;
    raceDraw(RACE.G);
    $("#rcPlay").addEventListener("click", racePlay);
    $("#rcSl").addEventListener("input", (ev) => { raceStop(); raceDraw(+ev.target.value); });
    $("#rcSl").addEventListener("change", (ev) => { const v = Math.round(+ev.target.value); ev.target.value = v; raceDraw(v); });
    document.querySelectorAll("[data-rcsp]").forEach((b) => b.addEventListener("click", () => { RACE.sp = +b.dataset.rcsp; store.set("raceSp", RACE.sp); document.querySelectorAll("[data-rcsp]").forEach((x) => x.setAttribute("aria-pressed", String(x === b))); }));
    const full = (on) => { $("#rcBox").classList.toggle("full", on); document.body.classList.toggle("rc-lock", on); requestAnimationFrame(() => raceDraw(RACE.t)); };
    $("#rcFull").addEventListener("click", () => full(true));
    $("#rcClose").addEventListener("click", () => full(false));
    document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && $("#rcBox")?.classList.contains("full")) full(false); });
  }
