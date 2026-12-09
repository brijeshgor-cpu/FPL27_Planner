  // ---------- fixtures ----------
  // FDR over a window; a blank gameweek counts as the hardest rating (5) so it ranks low.
  function windowFdr(team, n) {
    const l = []; for (let g = gwNext; g < gwNext + n && g <= 38; g++) { const f = teamFx[team][g] || []; if (!f.length) l.push(5); else f.forEach((x) => l.push(x.fdr)); }
    return l.length ? l.reduce((a, b) => a + b, 0) / l.length : 3;
  }
  const fdrCells = (team, gws) => gws.map((g) => {
    const l = teamFx[team][g] || [];
    return `<td>${l.length ? l.map((f) => `<span class="fdrc fdr${f.fdr}" title="FDR ${f.fdr}">${esc(tShort(f.opp))} (${f.home ? "H" : "A"})</span>`).join("") : '<span class="fdrc fdr0">Blank</span>'}</td>`;
  }).join("");
  const avgBadge = (a) => `<span class="fdrc fdr${Math.min(5, Math.max(1, Math.round(a)))}" title="Average FDR">${a.toFixed(1)}</span>`;

  // =====================================================================================
  // Human touch, advice tracking, rival watch and multi-week planning
  // =====================================================================================

  // ---- Owner key: lets this browser save notes and record advice (set once per device with ?owner=KEY) ----
  const ownerKey = () => store.get("ownerKey", null);
  // Checks this device's owner password with the server once per page load.
  let ownerOk = null, OWNER_CFG = true;
  async function checkOwner(k = ownerKey()) {
    if (!k || D.source !== "live") return (ownerOk = false);
    try { const r = await fetch("api/owner-check", { method: "POST", headers: { "X-Owner-Key": k } }); const j = await r.json(); ownerOk = !!j.ok; OWNER_CFG = j.configured; return ownerOk; } catch (e) { return (ownerOk = null); }
  }
  async function ownerPost(path, body) {
    const k = ownerKey(); if (!k) throw new Error("no owner key");
    const r = await fetch("api/" + path, { method: "POST", headers: { "Content-Type": "application/json", "X-Owner-Key": k }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "save failed");
    return r.json();
  }

  // ---- Your player notes: a human override the model takes into account ----
  // trust: +10% xP · rotation: start rate ×0.75 and xP ×0.8 · injury: chance of playing ≤50% and xP ×0.5
  // avoid: never suggested as a buy · hold: never suggested as a sale. Each note lasts until a gameweek you choose.
  // Overall calls: tick any number of these on a note.
  const NOTE_TAGS = { trust: { l: "Trust him", f: 1.1, cls: "ok" }, captain: { l: "Captain pick", f: 1, cls: "ok" }, target: { l: "Buy target", f: 1, cls: "acc" }, rotation: { l: "Rotation risk", f: 0.8, cls: "sev2", legacy: true }, injury: { l: "Injury doubt", f: 0.5, cls: "sev3", legacy: true }, avoid: { l: "Avoid buying", f: 1, cls: "sev3" }, hold: { l: "Hold, don't sell", f: 1, cls: "acc" } };
  // What you saw: each category is marked Positive or Concern. Effects are deliberately modest.
  // f: xP multiplier; start: start-rate multiplier; aCap: cap on chance of playing; aFloor: floor; types: positions it applies to.
  // Note types ("what you saw"), each marked Positive or Concern. Effects are deliberately modest.
  // f: xP multiplier; start: start-rate multiplier; aCap / aFloor: chance of playing; types: positions it applies to.
  const NOTE_CATS = {
    performance: { g: "Player", l: "Performance", d: "Beyond the statistical output", pos: { f: 1.04 }, neg: { f: 0.96 } },
    tactical: { g: "Player", l: "Tactical role", d: "Position and attacking responsibilities, runs into the box, dropping deep", pos: { f: 1.05 }, neg: { f: 0.95 }, types: [2, 3, 4] },
    threat: { g: "Player", l: "Attacking threat", d: "Movement, positioning and quality of chances, incl. unrewarded runs", pos: { f: 1.05 }, neg: { f: 0.95 }, types: [2, 3, 4] },
    creativity: { g: "Player", l: "Creativity", d: "Chance creation and passing threat", pos: { f: 1.04 }, neg: { f: 0.96 }, types: [2, 3, 4] },
    setpieces: { g: "Player", l: "Set-piece duties", d: "Penalties, corners and free kicks", pos: { f: 1.05 }, neg: { f: 0.95 }, types: [2, 3, 4] },
    defence: { g: "Player", l: "Defensive contributions", d: "Clearances, recoveries and other actions that earn defensive points", pos: { f: 1.04 }, neg: { f: 0.96 }, types: [1, 2, 3] },
    sustain: { g: "Player", l: "Performance sustainability", d: "Positive: underperforming and due. Concern: overperforming and may cool", pos: { f: 1.04 }, neg: { f: 0.96 } },
    trend: { g: "Player", l: "Emerging trend", d: "Changes not yet reflected in the projections", pos: { f: 1.05 }, neg: { f: 0.95 } },
    minutes: { g: "Selection & fitness", l: "Minutes security", d: "Likelihood of starting and playing 70+ minutes", pos: { f: 1.03, start: 1.1 }, neg: { f: 0.9, start: 0.8 } },
    rotation: { g: "Selection & fitness", l: "Rotation risk", d: "Competition for places, congestion and fatigue. Positive: low risk", pos: { f: 1.02, start: 1.05 }, neg: { f: 0.9, start: 0.8 } },
    fitness: { g: "Selection & fitness", l: "Injury and fitness", d: "Physical condition, limitations, visible discomfort", pos: { f: 1, aFloor: 0.9 }, neg: { f: 0.85, aCap: 0.75 } },
    manager: { g: "Selection & fitness", l: "Manager comments", d: "Selection and tactical intentions", pos: { f: 1.02, start: 1.05 }, neg: { f: 0.92, start: 0.85 } },
    opposition: { g: "Team & match", l: "Opposition weakness", d: "Tactical opportunities to exploit. Concern: a tough opponent", pos: { f: 1.04 }, neg: { f: 0.96 } },
    team: { g: "Team & match", l: "Team performance", d: "Improving or declining collective performance", pos: { f: 1.03 }, neg: { f: 0.97 } },
    context: { g: "Team & match", l: "Match context", d: "Red cards, scoreline, tactics or teammate absences that shaped what you saw", pos: { f: 1.03 }, neg: { f: 0.97 } },
  };
  // Older type names still work
  const CAT_ALIAS = { attack: "tactical", chances: "threat" };
  // What the site reads from the words in your note. Each signal is small and shown to you.
  const NOTE_SIGNALS = [
    [/\b(on pens|penalt(y|ies)|spot[- ]?kicks?)\b/i, 1.05, "on penalties: +5%"],
    [/\b(set[- ]?pieces?|corners?|free[- ]?kicks?)\b/i, 1.03, "on set pieces: +3%"],
    [/\b(new role|more advanced|higher up|playing (up front|as (a )?(striker|no\.? ?10|winger))|false 9|freed up|in the box|box runs?|runs? in behind)\b/i, 1.06, "more attacking role: +6%"],
    [/\b(in form|on fire|flying|confiden(t|ce)|hot streak|due a goal|unlucky|big chances?|should have scored|hit the (post|bar|woodwork))\b/i, 1.04, "form or chances: +4%"],
    [/\b(knock|fitness (doubt|test)|niggle|doubt(ful)?|late test|ill(ness)?|tight hamstring|limp(ing|ed)?|discomfort|strapped|went off injured)\b/i, 0.85, "fitness doubt: −15%", { aCap: 0.75 }],
    [/\b(rested|rotat(e|ed|ion)|benched|dropped|lost (his )?place|not starting|sub(stitute)? role|subbed (off )?early|taken off early|cup game|europe|congest(ed|ion))\b/i, 0.9, "minutes risk: −10%", { rot: 0.85 }],
    [/\b(out of form|poor form|struggling|off the pace|playing deeper|drops? deep|defensive role|tough (run|fixtures?)|isolated|no service)\b/i, 0.94, "form or role worry: −6%"],
    [/\b(new manager|new coach)\b/i, 0.95, "new manager: −5%"],
    [/\b(red card|sent off|down to (10|ten))\b/i, 1, "match context noted (a red card skews one game, so no change)"],
  ];
  function noteSignals(n) {
    if (!n || !n.text) return { f: 1, aCap: 1, rot: 1, read: [] };
    let f = 1, aCap = 1, rot = 1; const read = [];
    NOTE_SIGNALS.forEach(([re, m, label, x]) => { if (re.test(n.text)) { f *= m; read.push(label); if (x && x.aCap) aCap = Math.min(aCap, x.aCap); if (x && x.rot) rot = Math.min(rot, x.rot); } });
    return { f, aCap, rot, read };
  }
  let NOTES = {}, CAL = null, notesP = null;
  function loadNotes() {
    if (notesP) return notesP;
    const get = (p) => (D.source === "live" ? fetch("api/" + p, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null) : Promise.resolve(null));
    return (notesP = Promise.all([get("notes"), get("calib"), get("strategy"), loadNewsCal().catch(() => null), capLearn().catch(() => null), xferLearn().catch(() => null), warnLearn().catch(() => null), modelTune().catch((e) => console.warn("modelTune", e)), loadMidweek().catch(() => null)]).then(([n, c, st]) => { NOTES = n || {}; CAL = c && (c.f || c.start || c.noteRel || c.ctx) ? c : null; STRAT = st || {}; XS.clear(); NF.clear(); }));
  }
  // A note holds any number of overall calls (tags) and what-you-saw categories (cats: {key: "+" | "-"}).
  // Older notes with a single `tag` still work.
  const nTags = (n) => (n ? (Array.isArray(n.tags) ? n.tags : n.tag ? [n.tag] : []).filter((k) => NOTE_TAGS[k]) : []);
  const nCats = (n) => (n && n.cats ? Object.entries(n.cats).map(([k, v]) => [CAT_ALIAS[k] || k, v]).filter(([k, v]) => NOTE_CATS[k] && (v === "+" || v === "-")) : []);
  const noteOf = (id) => { const n = NOTES[id]; return n && (!n.until || n.until >= gwNext) && (nTags(n).length || nCats(n).length || n.text) ? n : null; };
  const hasTag = (id, k) => nTags(noteOf(id)).includes(k);
  // Combined effect of a note on a player: tags × categories × words.
  function noteEffect(e) {
    const n = noteOf(e.id); if (!n) return { f: 1, aCap: 1, aFloor: 0, start: 1 };
    let f = 1, aCap = 1, aFloor = 0, start = 1;
    nTags(n).forEach((k) => (f *= 1 + (NOTE_TAGS[k].f - 1) * noteWeight("t:" + k)));
    if (nTags(n).includes("injury")) aCap = Math.min(aCap, 0.5);
    if (nTags(n).includes("rotation")) start *= 0.75;
    nCats(n).forEach(([k, v]) => { const c = NOTE_CATS[k], x = v === "+" ? c.pos : c.neg; if (c.types && !c.types.includes(e.element_type)) return; f *= 1 + ((x.f || 1) - 1) * noteWeight(`c:${k}:${v}`); if (x.start) start *= x.start; if (x.aCap) aCap = Math.min(aCap, x.aCap); if (x.aFloor) aFloor = Math.max(aFloor, x.aFloor); });
    const sg = noteSignals(n); f *= sg.f; aCap = Math.min(aCap, sg.aCap); start *= sg.rot;
    // One note can move a projection by at most +20% (or −55%, so a serious injury worry still bites)
    return { f: Math.max(0.45, Math.min(1.2, f)), aCap, aFloor, start };
  }
  const noteFactor = (e) => noteEffect(e).f;
  // Projection with and without your note, for showing its effect.
  const noteImpact = (e, n = 1) => { const f = noteFactor(e); if (f === 1) return null; const w = expertScore(e, n, gwTO()), wo = w / f; return { w, wo }; };
  const noteLabel = (n) => [...nTags(n).map((k) => NOTE_TAGS[k].l), ...nCats(n).map(([k, v]) => `${NOTE_CATS[k].l} ${v === "+" ? "(positive)" : "(concern)"}`)].join(", ") || "Note";
  const notePills = (n) => [...nTags(n).map((k) => `<span class="pill ${NOTE_TAGS[k].cls}">${NOTE_TAGS[k].l}</span>`), ...nCats(n).map(([k, v]) => `<span class="pill ncat ${v === "+" ? "pos" : "neg"}">${v === "+" ? "▲" : "▼"} ${NOTE_CATS[k].l}</span>`)].join(" ");
  // Every recommendation that involves a noted player says so, and what the note changed.
  function noteLine(ids) {
    const ns = [...new Set(ids.filter((id) => id && noteOf(id)))];
    if (!ns.length) return "";
    return ns.map((id) => { const n = noteOf(id), im = noteImpact(E[id]), sg = noteSignals(n); return `<b>${esc(E[id].web_name)}</b>: ${noteLabel(n)}${n.text ? ` ("${esc(n.text.length > 120 ? n.text.slice(0, 117) + "…" : n.text)}")` : ""}${sg.read.length ? `; read as ${sg.read.join(", ")}` : ""}${im ? `; GW${gwNext} xP ${im.wo.toFixed(1)} → ${im.w.toFixed(1)}` : ""}`; }).join(" · ");
  }
  // The learned position factor, trusted in proportion to how many finished gameweeks it rests on (k/(k+4)): two gameweeks
  // had pulled every forward's projection down 15% (GW15 recalibration).
  const calFactor = (e) => { const f = CAL && CAL.f && CAL.f[e.element_type]; if (!f) return 1; const k = (CAL.gws || []).length; return 1 + (f - 1) * (k / (k + 4)); };
  const noteTxt = (id) => { const n = noteOf(id); return n ? `Your note: ${noteLabel(n)}${n.text ? ` ("${esc(n.text)}")` : ""}${n.until ? ` until GW${n.until}` : ""}` : ""; };
  let NOTE_EDIT = null; // id of the note being edited
  // pid: one player's note, for his player page (owner, GW15: notes live on the player page). The form opens on Add/Edit.
  function notesPanelHTML(pid) {
    const list = Object.entries(NOTES).filter(([id]) => E[id] && (pid ? +id === pid : noteOf(+id))).sort((a, b) => (b[1].at || 0) - (a[1].at || 0));
    const can = !!ownerKey() && D.source === "live" && ownerOk !== false;
    const ed = NOTE_EDIT && NOTES[NOTE_EDIT] && (!pid || NOTE_EDIT === pid) ? NOTES[NOTE_EDIT] : null, edE = ed ? E[NOTE_EDIT] : pid ? E[pid] : null;
    const showForm = can && (!pid || NOTE_EDIT === pid);
    const tags = nTags(ed).filter((k) => !NOTE_TAGS[k].legacy), cats = Object.fromEntries(nCats(ed));
    if (nTags(ed).includes("rotation") && !cats.rotation) cats.rotation = "-";
    if (nTags(ed).includes("injury") && !cats.fitness) cats.fitness = "-";
    const untilOpts = [[gwNext, "This gameweek"], [Math.min(38, gwNext + 2), "Next 3 gameweeks"], ["", "Until I remove it"]];
    const curU = ed ? (ed.until == null ? "" : ed.until) : gwNext;
    return `<div class="panel-head"><h3>${pid ? `Your note on ${esc(E[pid].web_name)}` : "Your notes"} <span class="lab lab-asm">Assumption</span></h3>${pid && can && !showForm && !NOTES[pid] ? `<button class="btn sm" data-editnote="${pid}">Add a note</button>` : `<span class="note">Your judgement, which the model takes into account</span>`}</div>
      ${pid ? `<p class="note">What the numbers can't see: a role change, a manager's hint, a knock. A note changes his projection everywhere on the site (by at most +20%), and every recommendation it affects says so.</p>` : `<p class="note">Add what the numbers can't see. Tick any overall calls, mark what you saw as positive or a concern, and add your own words: all three change that player's projection everywhere on the site, and the site shows what it took from them. A single note can lift a projection by at most 20%.</p>`}
      ${list.length ? `<ul class="notes-list">${list.map(([id, n]) => `<li class="${+id === NOTE_EDIT ? "editing" : ""}"><span class="nl-who"><strong>${esc(E[id].web_name)}</strong> <span class="note">${tShort(E[id].team)}${n.until ? ` · ${noteOf(+id) ? "until" : "ended after"} GW${n.until}` : " · until removed"}</span></span><span class="nl-pills">${notePills(n)}</span>${n.text ? `<div class="d">${esc(n.text)}</div>` : ""}${(() => { const sg = noteSignals(n), im = noteImpact(E[id]); return sg.read.length || im ? `<div class="d nread">${sg.read.length ? `Read from your words: ${sg.read.join(", ")}. ` : ""}${im ? `GW${gwNext} xP ${im.wo.toFixed(1)} → ${im.w.toFixed(1)}.` : ""}${nTags(n).includes("captain") ? " Favoured as captain when it's close." : ""}${nTags(n).includes("target") ? " Considered for every transfer in his position." : ""}${nTags(n).includes("hold") ? " Never suggested as a sale." : ""}${nTags(n).includes("avoid") ? " Never suggested as a buy." : ""}</div>` : ""; })()}${can ? `<span class="nl-acts"><button class="btn sm" data-editnote="${id}">Edit</button><button class="btn sm" data-delnote="${id}">Remove</button></span>` : ""}</li>`).join("")}</ul>` : `<p class="empty">${pid ? "No note on him." : "No notes yet."}</p>`}
      ${showForm ? `<div class="note-form ${ed ? "is-edit" : ""}" id="noteForm">
        ${edE ? `<p class="nf-edit">${ed ? "Editing your note on" : "New note on"} <strong>${esc(edE.web_name)}</strong> (${tShort(edE.team)})</p><input type="hidden" id="noteP" value="${edE.id}">` : `<select id="noteC" aria-label="Club"><option value="mine">Your squad</option>${[...D.teams].sort((x, y) => x.name.localeCompare(y.name)).map((t) => `<option value="${t.id}">${esc(t.name)}</option>`).join("")}</select>
        <select id="noteP" aria-label="Player">${noteOpts("mine")}</select>`}
        <div class="nf-block"><span class="k">Overall call (tick any)</span><div class="nf-tags">${Object.entries(NOTE_TAGS).filter(([, v]) => !v.legacy).map(([k, v]) => `<label class="nf-tag"><input type="checkbox" value="${k}" ${tags.includes(k) ? "checked" : ""}><span>${v.l}</span></label>`).join("")}</div></div>
        <div class="nf-block"><span class="k">What you saw (optional)</span><div class="nf-cats">${["Player", "Selection & fitness", "Team & match"].map((grp) => `<div class="nf-grp">${grp}</div>` + Object.entries(NOTE_CATS).filter(([, c]) => c.g === grp).map(([k, c]) => `<div class="nf-cat"><span><strong>${c.l}</strong><small>${c.d}</small></span><span class="seg" role="group" aria-label="${c.l}">${[["-", "Concern"], ["", "–"], ["+", "Positive"]].map(([v, l]) => `<button type="button" data-cat="${k}" data-v="${v}" aria-pressed="${(cats[k] || "") === v}">${l}</button>`).join("")}</span></div>`).join("")).join("")}</div></div>
        <select id="noteU" aria-label="How long">${untilOpts.map(([v, l]) => `<option value="${v}" ${String(v) === String(curU) ? "selected" : ""}>${l}</option>`).join("")}</select>
        <textarea id="noteX" rows="3" placeholder="Your reasoning (optional): team news, a manager's comments, what you saw in the match…" maxlength="1500">${ed ? esc(ed.text || "") : ""}</textarea>
        <div class="note-actions"><span class="note" id="noteCount">${ed ? (ed.text || "").length : 0} / 1500</span><span>${ed || pid ? `<button class="btn" id="noteCancel">Cancel</button> ` : ""}<button class="btn pri" id="noteAdd">${ed ? "Save changes" : "Add note"}</button></span></div></div><p class="note" id="noteMsg"></p>`
        : can ? "" : D.source === "live" ? `<div class="note-unlock"><p class="note">${ownerKey() && ownerOk === false ? "<strong>This device's owner password doesn't match the one in Cloudflare.</strong> " : ""}Enter your owner password (the <code>OWNER_KEY</code> you set in Cloudflare) to add notes on this device. It's checked with the server and remembered on this device only.</p>
          <div class="note-form"><input type="password" id="ownerPw" placeholder="Owner password" autocomplete="current-password"><button class="btn pri" id="ownerGo">Unlock</button></div><p class="note" id="ownerMsg"></p></div>`
        : `<p class="note">Notes load on the live site.</p>`}`;
  }
  // Player list for the notes form: your squad, or one club's players, grouped by position.
  function noteOpts(club) {
    const list = club === "mine" ? baseSquad().map((p) => E[p[0]]).filter(Boolean) : Object.values(E).filter((e) => String(e.team) === String(club));
    const POSL = { 1: "Goalkeepers", 2: "Defenders", 3: "Midfielders", 4: "Forwards" };
    return [1, 2, 3, 4].map((t) => { const g = list.filter((e) => e.element_type === t).sort((a, b) => b.total_points - a.total_points || a.web_name.localeCompare(b.web_name)); return g.length ? `<optgroup label="${POSL[t]}">${g.map((e) => `<option value="${e.id}">${esc(e.web_name)}${club === "mine" ? ` (${tShort(e.team)})` : ""} · £${price(e.now_cost)}m${noteOf(e.id) ? " ✎" : ""}</option>`).join("")}</optgroup>` : ""; }).join("");
  }
  function wireNotes(box, after) {
    if (!box) return;
    if (ownerKey() && ownerOk === null && D.source === "live") checkOwner().then((ok) => { if (ok === false) after(); });
    $("#ownerGo")?.addEventListener("click", async () => {
      const k = ($("#ownerPw").value || "").trim(); if (!k) return;
      $("#ownerMsg").textContent = "Checking…";
      const ok = await checkOwner(k);
      if (ok) { store.set("ownerKey", k); after(); }
      else $("#ownerMsg").textContent = ok === null ? "Couldn't reach the server: try again." : OWNER_CFG === false ? "OWNER_KEY isn't set in Cloudflare yet." : "That password doesn't match OWNER_KEY in Cloudflare. Check for spaces or a different capital letter.";
    });
    $("#noteX")?.addEventListener("input", () => { $("#noteCount").textContent = `${$("#noteX").value.length} / 1500`; });
    $("#noteC")?.addEventListener("change", (ev) => { $("#noteP").innerHTML = noteOpts(ev.target.value); });
    box.querySelectorAll("[data-cat]").forEach((b) => b.addEventListener("click", () => { box.querySelectorAll(`[data-cat="${b.dataset.cat}"]`).forEach((x) => x.setAttribute("aria-pressed", String(x === b))); }));
    const refresh = () => { XS.clear(); NF.clear(); GWE.buys = null; GWE.chipsAdv = null; GWE.fh = null; Object.keys(PRC).forEach((k) => delete PRC[k]); };
    const save = async (next) => { const m0 = $("#noteMsg"); if (m0) { m0.textContent = "Saving…"; m0.classList.remove("down"); } try { await ownerPost("notes", next); NOTES = next; NOTE_EDIT = null; refresh(); after(); } catch (e) { const m = $("#noteMsg"); if (m) { m.textContent = "Couldn't save: " + e.message + "."; m.classList.add("down"); } if (/match|not allowed/.test(e.message)) { ownerOk = false; setTimeout(after, 2500); } } };
    box.querySelectorAll("[data-delnote]").forEach((b) => b.addEventListener("click", () => { const n = { ...NOTES }; delete n[b.dataset.delnote]; if (NOTE_EDIT === +b.dataset.delnote) NOTE_EDIT = null; save(n); }));
    box.querySelectorAll("[data-editnote]").forEach((b) => b.addEventListener("click", () => { NOTE_EDIT = +b.dataset.editnote; after(); setTimeout(() => $("#noteForm")?.scrollIntoView({ behavior: "smooth", block: "center" }), 50); }));
    $("#noteCancel")?.addEventListener("click", () => { NOTE_EDIT = null; after(); });
    $("#noteAdd")?.addEventListener("click", () => {
      const e = E[+$("#noteP").value];
      if (!e) { $("#noteMsg").textContent = "Pick a club, then a player."; return; }
      const tags = [...box.querySelectorAll(".nf-tag input:checked")].map((x) => x.value);
      const cats = {}; box.querySelectorAll('[data-cat][aria-pressed="true"]').forEach((x) => { if (x.dataset.v) cats[x.dataset.cat] = x.dataset.v; });
      const text = $("#noteX").value.trim(), u = $("#noteU").value;
      if (!tags.length && !Object.keys(cats).length && !text) { $("#noteMsg").textContent = "Tick a call, mark what you saw, or write something first."; return; }
      save({ ...NOTES, [e.id]: { tags, cats, text, until: u ? +u : null, at: Date.now() } });
    });
  }

  // ---------- Train the model: your notes, and how the advice has done ----------
  async function renderTrain() {
    const app = $("#app");
    app.innerHTML = `<section class="view"><div class="panel-head"><h2>Train the model</h2></div><p class="empty">Loading your notes…</p></section>`;
    try { await loadOfficial(); await ensureFA(baseSquad().map((p) => p[0])); GWE.eng = await gwEngine(); if (GWE.eng) recordAdvice(GWE.eng).then(newsCallsInBackground).catch(() => {}); } catch (e) { /* season data used */ }
    if (view !== "train") return;
    app.innerHTML = `<section class="view">
      <div class="panel-head"><h2>Train the model</h2><span class="note">Results and your notes teach the model</span></div>
      <p class="lede">After each gameweek the site scores its own predictions against what happened and corrects its bias: by position, by fixture and form, for start chances from team news, and for the captain's haul weight. Your notes (added on any player's page) change that player's projection everywhere too.</p>
      <div class="grid-2 tr-top"><div class="panel"><div class="panel-head"><h3>The five-layer model</h3></div>${layersHTML()}</div>
        <div class="panel"><div class="panel-head"><h3>The weekly feedback loop</h3></div><div id="loopBox">${loopHTML(null)}</div></div></div>
      <div class="panel" id="stratPanel">${strategyPanelHTML()}</div>
      <div class="panel" id="notesPanel">${notesPanelHTML()}</div>
      <div class="panel" id="learning"><p class="empty">Comparing saved predictions with results…</p></div>
      <div class="panel" id="adviceScore"><p class="empty">Checking how the advice did…</p></div>
      ${freshness()}
    </section>`;
    const redraw = () => { const b = $("#notesPanel"); if (b) { b.innerHTML = notesPanelHTML(); wireNotes(b, redraw); } const sp = $("#stratPanel"); if (sp) { sp.innerHTML = strategyPanelHTML(); wireStrategy(sp, redraw); } };
    wireNotes($("#notesPanel"), redraw); wireStrategy($("#stratPanel"), redraw);
    fetch("api/recs", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((recs) => { const b = $("#loopBox"); if (b) b.innerHTML = loopHTML(recs); }).catch(() => {});
    renderLearning().catch(() => {});
    renderAdviceScore().catch(() => {});
  }

  // ---- Advice tracking: record the plan before the deadline, score it afterwards ----
  async function recordAdvice(eng) {
    if (!eng || !ownerKey() || D.source !== "live") return;
    if (FREE_HIT_SQUAD_LIVE !== FREE_HIT_SQUAD_ENABLED) return; // a device viewing the other Free Hit planner never saves advice
    if (TRANSFER_SEARCH_LIVE !== TRANSFER_SEARCH_ENABLED) return; // likewise for the other transfer logic
    if (BAN_FIX_LIVE !== BAN_FIX_ENABLED) return; // R-14 suspension fix on one device only
    if (PRICE_FIX_LIVE !== PRICE_FIX_ENABLED) return; // likewise for the old price term in xP (R-13)
    if (MIN_LIVE && !MINX()) return; // a device viewing the previous minutes model (?min=base) never overwrites the live advice
    const ev = D.events.find((x) => x.id === gwNext); if (!ev || Date.now() > Date.parse(ev.deadline)) return;
    const B = eng.base, adv = eng.adv, cap = adv.find((x) => x.sec === "cap" && x.capId);
    const bx = bestXI(B.ids);
    const buys = adv.filter((x) => x.act && x.act.a === "xfer").map((x) => ({ out: x.act.out, inn: x.act.inn, gain: +x.act.gain.toFixed(2), hit: x.act.hit }));
    const pool = new Set([...B.ids, ...buys.map((b) => b.inn), ...Object.values(E).filter((e) => isFit(e) && e.minutes >= minMins()).sort((a, b) => gp1(b) - gp1(a)).slice(0, 90).map((e) => e.id), ...[1, 2, 3, 4].flatMap((t) => Object.values(E).filter((e) => e.element_type === t && isFit(e) && e.minutes >= minMins()).sort((a, b) => gp1(b) - gp1(a)).slice(0, 15).map((e) => e.id))]);
    // Each prediction keeps the inputs needed to classify its error afterwards.
    const TO = gwTO(), preds = {};
    pool.forEach((id) => {
      const e = E[id], mp = minutesProfile(e), sc = scoreChance(e, TO), o = TO[e.team], share = Math.min(1, mp.xMinsIfStart / 90) * mp.pStart;
      const xg = (+e.expected_goals_per_90 || 0) * share, tf = sc && xg > 0.01 ? sc.lam / xg : 1;
      const fx0 = (teamFx[e.team][gwNext] || [])[0];
      preds[id] = { fd: fx0 ? Math.max(...(teamFx[e.team][gwNext] || []).map((f) => f.fdr)) : null, h: fx0 ? (fx0.home ? 1 : 0) : null, fo: +(+e.form || 0).toFixed(1), pp: +(+e.points_per_game || 0).toFixed(1),
        t: e.element_type, pen: e.penalties_order === 1 ? 1 : 0, oga: fx0 ? +recentConceded(fx0.opp).toFixed(2) : null, hc: +haulChance(e).toFixed(3), mw: mp.mw ? mp.mw.kind : null,
        xp: +gp1(e).toFixed(2), ps: +mp.pStart.toFixed(2), p70: +mp.p70.toFixed(2), xm: Math.round(mp.xMinsIfStart), lg: +(sc ? sc.lam : 0).toFixed(2), la: +((+e.expected_assists_per_90 || 0) * share * tf).toFixed(2), cs: o ? +o.cs.toFixed(2) : null, tf: o ? +o.lam.toFixed(2) : fixtureGoals(e.team, (teamFx[e.team][gwNext] || [])[0] || { opp: e.team, home: true }, gwNext + 1).for, nf: +noteFactor(e).toFixed(3), nk: noteOf(id) ? noteKeys(noteOf(id)) : [] };
    });
    let xsp = null;
    try { gwXfersHTML({ ids: [...B.ids], cap: B.cap, vc: B.vc, xf: [] }); if (GWE.xs) { xsp = {}; GWE.xs.plans.forEach((p) => (xsp[p.k] = p.moves.map((m) => ({ o: m.out.id, i: m.inn.id, f: m.free ? 1 : 0, m5: +m.m5.toFixed(2), m1: +m.m1.toFixed(2) })))); } } catch (e) { xsp = null; }
    const body = { v: 2, gw: gwNext, at: Date.now(), minv: MXD && MXD.ok ? MXD.ver : "baseline", ban: BAN_FIX_ENABLED ? 1 : 0, cap: cap ? cap.capId : null, vc: cap ? cap.vcId : null, capC: cap ? cap.capCands : null, capStance: cap ? cap.capStance : null, xi: bx.ids, squad: B.ids, buys, xsp, wn: adv.filter((x) => x.jw).map((x) => ({ ...x.jw, k: x.k || "", t: String(x.t || "").replace(/<[^>]+>/g, "") })), holds: adv.filter((x) => x.hold).map((x) => x.hold), preds, fl: planFlags([...B.ids, ...buys.map((b) => b.inn), ...(cap && cap.capCands ? cap.capCands.map((c) => c.id) : [])]) };
    const hash = JSON.stringify(["v2-ctx4", body.cap, body.vc, body.xi, body.buys, body.xsp, body.wn, body.holds, Object.keys(NOTES).length, body.capC]);
    if (store.get("recHash:" + gwNext, "") === hash) return;
    await planRef(); // the deadline re-check's reference is read before this device replaces it
    try { await ownerPost(`rec/${gwNext}`, body); store.set("recHash:" + gwNext, hash); } catch (e) { /* tried; will retry on the next load */ }
  }
  // ---- Deadline re-check (owner, GW15): what changed since the plan ----
  // Reference: the plan this device last acknowledged (store "planSeen:{gw}"), else the plan saved before the deadline
  // (/api/recs, read once per page load before this device saves a new one). The current GW engine advice is compared
  // with it: captain, vice, best XI, transfers, bench order and chip calls, plus every squad player (and planned buy)
  // whose FPL flag or news changed or whose start chance moved 15+ points. Each change names its cause. Shown at the top
  // of Home's deadline checklist; "Seen" makes the current plan the new reference.
  let PLAN_REF = null;
  const planRef = () => PLAN_REF || (PLAN_REF = D.source === "live"
    ? fetch("api/recs", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => (j && j[gwNext]) || null).catch(() => null)
    : Promise.resolve(null));
  // [status, FPL chance next round, news time, start chance, xP] for each player
  function planFlags(ids) {
    const o = {}; [...new Set(ids)].forEach((id) => { const e = E[id]; if (e) o[id] = [e.status, e.chance_of_playing_next_round ?? null, e.news_added || null, +minutesProfile(e).pStart.toFixed(2), +gp1(e).toFixed(2)]; });
    return o;
  }
  function planNow(eng) {
    const B = eng.base, adv = eng.adv, cap = adv.find((x) => x.sec === "cap" && x.capId);
    const buys = adv.filter((x) => x.act && x.act.a === "xfer").map((x) => ({ out: x.act.out, inn: x.act.inn }));
    return { gw: gwNext, at: Date.now(), cap: cap ? cap.capId : null, vc: cap ? cap.vcId : null, xi: bestXI(B.ids).ids, squad: [...B.ids], buys,
      wn: adv.filter((x) => x.jw).map((x) => ({ ...x.jw, k: x.k || "", t: String(x.t || "").replace(/<[^>]+>/g, "") })),
      fl: planFlags([...B.ids, ...buys.map((b) => b.inn), ...(cap && cap.capCands ? cap.capCands.map((c) => c.id) : [])]) };
  }
  async function planDiff(eng) {
    if (!eng) return null;
    const seen = store.get("planSeen:" + gwNext, null), ref = seen && seen.gw === gwNext ? seen : await planRef();
    if (!ref || ref.gw !== gwNext) return null;
    const now = planNow(eng), nm = (id) => (E[id] ? esc(E[id].web_name) : "?"), items = [];
    const list = (a) => (a.length > 1 ? a.slice(0, -1).join(", ") + " and " + a[a.length - 1] : a[0] || "");
    const refF = (id) => (ref.fl && ref.fl[id]) || (ref.preds && ref.preds[id] ? [null, null, null, ref.preds[id].ps, ref.preds[id].xp] : null);
    const pctS = (p) => (p == null ? "?" : Math.round(p * 100) + "%");
    // what moved for one player since the plan
    const cause = (id) => {
      const e = E[id], a = refF(id), b = now.fl[id] || planFlags([id])[id]; if (!e || !b) return "";
      const bits = [];
      // fit = status "a" with no chance or 100% (FPL often leaves 100% after clearing a flag)
      const fit = (f) => f[0] === "a" && (f[1] == null || f[1] === 100), flagTxt = () => `flagged ${b[1] != null && b[1] < 100 ? b[1] + "%" : b[0] === "s" ? "suspended" : b[0] === "i" ? "injured" : b[0] === "u" ? "unavailable" : "doubtful"}${e.news ? ` (${esc(e.news)})` : ""}`;
      if (a && a[0] != null) { if (fit(a) && !fit(b)) bits.push(flagTxt()); else if (!fit(a) && fit(b)) bits.push("flag removed"); else if (!fit(a) && !fit(b) && (a[0] !== b[0] || a[1] !== b[1])) bits.push(flagTxt()); }
      else if (!fit(b)) bits.push(flagTxt());
      if (a && a[3] != null && Math.abs(b[3] - a[3]) >= 0.15) bits.push(`start chance ${pctS(a[3])} → ${pctS(b[3])}`);
      if (a && a[4] != null && Math.abs(b[4] - a[4]) >= 0.3) bits.push(`${(+a[4]).toFixed(1)} → ${b[4].toFixed(1)} xP`);
      return bits.length ? `${nm(id)}: ${bits.join(", ")}` : "";
    };
    const why = (ids) => { const c = [...new Set(ids)].map(cause).filter(Boolean); return c.length ? c.join("; ") + "." : "The projections moved (odds, minutes or news), with no flag change."; };
    const sameSquad = ref.squad && ref.squad.length === now.squad.length && ref.squad.every((id) => now.squad.includes(id));
    const vs = (x, y) => `Now ${nm(x)} ${gp1(E[x]).toFixed(1)} xP vs ${nm(y)} ${gp1(E[y]).toFixed(1)}. `;
    if (ref.cap && now.cap && ref.cap !== now.cap) items.push({ k: "bad", t: `Captain ${nm(now.cap)}, not ${nm(ref.cap)}`, d: vs(now.cap, ref.cap) + why([ref.cap, now.cap]), go: "#gameweek-decision" });
    else if (ref.vc && now.vc && ref.vc !== now.vc) items.push({ k: "warn", t: `Vice-captain ${nm(now.vc)}, not ${nm(ref.vc)}`, d: vs(now.vc, ref.vc) + why([ref.vc, now.vc]), go: "#gameweek-decision" });
    if (sameSquad && ref.xi) {
      const ins = now.xi.filter((id) => !ref.xi.includes(id)), outs = ref.xi.filter((id) => !now.xi.includes(id));
      if (ins.length) items.push({ k: "warn", t: `Start ${list(ins.map(nm))} instead of ${list(outs.map(nm))}`, d: why([...ins, ...outs]), go: "#gameweek-decision" });
      const key = (a) => a.map((b) => b.out + ">" + b.inn).sort().join(","), rb = ref.buys || [];
      if (key(rb) !== key(now.buys)) {
        const mv = (a) => a.map((b) => `${nm(b.out)} → ${nm(b.inn)}`).join(", ");
        items.push({ k: "warn", t: now.buys.length ? `Transfer: ${mv(now.buys)}` : `Roll the transfer instead of ${mv(rb)}`, d: `${rb.length ? `The plan was ${mv(rb)}.` : "The plan was to roll."} ${why([...rb, ...now.buys].flatMap((b) => [b.out, b.inn]))}`, go: "#gameweek-transfers" });
      }
      const rB = (ref.wn || []).find((w) => w.y === "bench"), nB = now.wn.find((w) => w.y === "bench"), bk = (w) => (w && w.ideal ? w.ideal.join(",") : "");
      if (bk(rB) !== bk(nB)) items.push({ k: "warn", t: nB ? `Bench order: ${nB.ideal.map(nm).join(", ")}` : "Bench order: keep it as it is", d: why([...(rB && rB.ideal) || [], ...(nB && nB.ideal) || []]), go: "#gameweek-decision" });
    }
    now.wn.filter((w) => w.y === "chip").forEach((w) => { const r = (ref.wn || []).find((x) => x.y === "chip" && x.c === w.c); if (r && r.use !== w.use) items.push({ k: "warn", t: w.t, d: `The plan said ${r.use ? "use it" : "save it"}.`, go: "#gameweek-decision" }); });
    // availability changes for anyone involved, even when the advice held
    const shown = items.map((x) => x.d).join(" ");
    Object.keys(now.fl).map(Number).filter((id) => now.squad.includes(id) || now.buys.some((b) => b.inn === id)).forEach((id) => {
      const c = cause(id); if (!c || shown.includes(c) || !/flag|start chance/.test(c)) return;
      const b = now.fl[id]; items.push({ k: b[0] !== "a" || b[3] < 0.5 ? "bad" : "info", t: `${nm(id)}: news since the plan`, d: c + ". The advice above already allows for it.", go: "#gameweek-news" });
    });
    return { at: ref.at, from: seen && seen.gw === gwNext ? "seen" : "saved", items, now };
  }
  function planSeen() { if (GWE.diff && GWE.diff.now) store.set("planSeen:" + gwNext, GWE.diff.now); }
  // Points a player scored in a gameweek (live for the current one).
  async function recPts(ids, gw) {
    if (gw === gwCur) { const o = {}; ids.forEach((id) => (o[id] = E[id] ? E[id].event_points : 0)); return o; }
    await fetchSumm(ids).catch(() => {});
    const o = {}; ids.forEach((id) => { const h = FA.summ[id]; o[id] = h ? h.filter((x) => x[0] === gw).reduce((a, x) => a + (x[2] || 0), 0) : null; });
    return o;
  }
  // One line on what the captain-choice learning has found (shown with the advice scorecard).
  function capLearnHTML() {
    const C = CAPL;
    if (!C || !C.n) return `<p class="note"><strong>Captain learning:</strong> each gameweek the close captain options are saved with their expected points, haul chance and league captaincy share. After each gameweek the site checks whether weighing haul chance more or less would have picked a better captain, and tunes the weight (now ${capHaulW()}, the default) once 4+ gameweeks are in.</p>`;
    const L = C.log[C.log.length - 1];
    return `<p class="note"><strong>Captain learning (${C.n} gameweek${C.n > 1 ? "s" : ""}):</strong> haul-chance weight ${capHaulW()}${C.n >= 4 ? ` (learned; the best-scoring weight was ${C.raw})` : ` (default until 4 gameweeks; so far the best-scoring weight is ${C.raw})`}. Last time, GW${L.g}: the site picked ${esc(E[L.chose]?.web_name || "?")} (${L.chosePts} pts)${L.chose === L.top ? ", the top expected-points option" : ` over ${esc(E[L.top]?.web_name || "?")}, the top on expected points alone (${L.topPts})`}; the best close option scored ${L.best}.</p>`;
  }
  async function renderAdviceScore() {
    const box = $("#adviceScore"); if (!box) return;
    let recs = null; try { recs = D.source === "live" ? await fetch("api/recs", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)) : null; } catch (e) { recs = null; }
    if (!document.body.contains(box)) return;
    const gws = recs ? Object.keys(recs).map(Number).filter((g) => recs[g] && g <= gwCur && D.events.find((e) => e.id === g && (e.finished || e.id === gwCur))).sort((a, b) => b - a) : [];
    const head = `<div class="panel-head"><h3>How the advice did</h3><span class="note">The site's GW plan, recorded before each deadline, against what happened</span></div>`;
    if (!gws.length) { box.innerHTML = head + capLearnHTML() + `<p class="note">Tracking starts with GW${gwNext}: the site records its plan (captain, vice, best XI, transfers and ${recs && recs[gwNext] ? "projections" : "projections"}) before the deadline${ownerKey() ? "" : " from a device that has opened your owner link"}, then scores it here once the matches are played. After two gameweeks it also corrects any bias in the model's projections.</p>${recs && recs[gwNext] ? `<p class="note">GW${gwNext} plan recorded ${new Date(recs[gwNext].at).toLocaleString("en-GB", { timeZone: "Europe/London", dateStyle: "short", timeStyle: "short" })}.</p>` : ""}`; return; }
    const rows = [], errs = { 1: [], 2: [], 3: [], 4: [] };
    for (const g of gws) {
      const r = recs[g], ids = [...new Set([...Object.keys(r.preds).map(Number), r.cap, ...(r.buys || []).flatMap((b) => [b.out, b.inn])].filter(Boolean))];
      const act = await recPts(ids, g);
      const my = await myPicksFor(g), myCap = (my.find((p) => p.cap) || {}).id;
      if (myCap && !(myCap in act)) Object.assign(act, await recPts([myCap], g));
      const xiBest = r.xi ? Math.max(...r.xi.map((id) => act[id] ?? 0)) : null;
      const bt = (r.buys || []).reduce((a, b) => a + ((act[b.inn] ?? 0) - (act[b.out] ?? 0)) - (b.hit ? 4 : 0), 0);
      Object.entries(r.preds).forEach(([id, p]) => { const xp = typeof p === "object" ? p.xp : p; if (act[id] != null && E[id]) errs[E[id].element_type].push([xp, act[id], g]); });
      rows.push({ g, cap: r.cap, capPts: act[r.cap], myCap, myCapPts: act[myCap], xiBest, buys: r.buys || [], bt, live: g === gwCur && !D.events.find((e) => e.id === g).finished });
    }
    const all = Object.values(errs).flat(), mae = all.length ? all.reduce((a, [p, x]) => a + Math.abs(p - x), 0) / all.length : 0, bias = all.length ? all.reduce((a, [p, x]) => a + (x - p), 0) / all.length : 0;
    // Calibration: per position, actual ÷ projected once there are 2+ finished gameweeks and 30+ samples.
    const fin = new Set(rows.filter((r) => !r.live).map((r) => r.g));
    const f = {}; [1, 2, 3, 4].forEach((t) => { const xs = errs[t].filter((x) => fin.has(x[2])); if (fin.size >= 2 && xs.length >= 30) { const pa = xs.reduce((a, x) => a + x[0], 0), aa = xs.reduce((a, x) => a + x[1], 0); f[t] = Math.max(0.85, Math.min(1.15, aa / Math.max(1, pa))); } });
    // (recalibration now comes from the learning loop in Train the model)
    if (!XFL) await xferLearn().catch(() => null);
    if (!WNL) await warnLearn().catch(() => null);
    if (!document.body.contains(box)) return;
    const nm = (id) => esc(E[id]?.web_name || "?");
    box.innerHTML = head + capLearnHTML() + `<div class="tbl-wrap"><table class="cards-sm"><thead><tr><th>GW</th><th>Recommended captain</th><th>Your captain</th><th>Best in XI</th><th>Recommended transfers</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td>GW${r.g}${r.live ? ' <span class="pill">Live</span>' : ""}</td><td>${r.cap ? `${nm(r.cap)} <strong>${r.capPts ?? "–"}</strong>` : "–"}</td><td>${r.myCap ? `${nm(r.myCap)} <strong>${r.myCapPts ?? "–"}</strong>${r.myCap !== r.cap && r.capPts != null && r.myCapPts != null ? ` <span class="${r.capPts > r.myCapPts ? "down" : r.capPts < r.myCapPts ? "up" : "note"}">(${r.capPts > r.myCapPts ? "advice +" + 2 * (r.capPts - r.myCapPts) : r.capPts < r.myCapPts ? "you +" + 2 * (r.myCapPts - r.capPts) : "same"})</span>` : ""}` : "–"}</td><td>${r.xiBest ?? "–"}</td><td>${r.buys.length ? r.buys.map((b) => `${nm(b.out)} → ${nm(b.inn)}`).join(", ") + ` <strong class="${r.bt >= 0 ? "up" : "down"}">${r.bt >= 0 ? "+" : ""}${r.bt}</strong>` : "Roll"}</td></tr>`).join("")}
      </tbody></table></div>
      ${xferReviewHTML()}
      ${warnReviewHTML()}
      <p class="note">Projection accuracy over ${all.length} player-gameweeks: average miss ${mae.toFixed(1)} pts, ${bias >= 0 ? "under" : "over"}-projecting by ${Math.abs(bias).toFixed(2)} pts a player on average. ${Object.keys(f).length ? `Calibration applied: ${Object.entries(f).map(([t, v]) => `${D.positions[t]} ×${v.toFixed(2)}`).join(", ")}.` : "Calibration kicks in after two finished gameweeks."} Single gameweeks are noisy: judge the advice over several. <span class="lab lab-fact">Fact</span></p>`;
  }

