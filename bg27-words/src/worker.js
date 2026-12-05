// BG27 WordRush: serves the game and keeps the Daily leaderboard in KV.
// One key per day holds that day's games; weekly and monthly tables total them,
// and "alltime:daily" keeps the ten best single games ever.
import { ANSWERS, EXTRA } from "./words.js";
import { ROWS, LAUNCH, answerFor, weekStart, pointsFor, gameCmp, periodCmp, ranks, streakOf, liveStreak, BADGES } from "./logic.js";
import PAGE from "./page.gen.js";

const VALID = new Set([...ANSWERS, ...EXTRA]);
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const utcDay = () => Math.floor(Date.now() / 864e5);
// Only Daily has a leaderboard (Kids zone was retired on 3 Dec 2026; its stored scores are no longer shown).
const RANKED = ["daily"];
const dayKey = (day, mode = "daily") => `b:${mode}:${day}`;
const altKey = mode => `alltime:${mode}`;
const TOP = 10;

// Entries saved before points existed get them worked out on read.
const withPts = e => ({ ...e, pts: pointsFor(e.won, e.n) });
const gameSort = (a, b) => gameCmp(a, b) || ((a.t || 0) - (b.t || 0));
const pub = e => ({ name: e.name, n: e.n, won: e.won, s: e.s, pts: e.pts, day: e.day });

// Archive games played on a day (they count for Weekly, Monthly and global rank, not that day's board).
const arcKey = day => `a:daily:${day}`;
async function readArc(env, day) { return ((await env.BG27_WORDS.get(arcKey(day), "json")) || []).map(e => withPts({ ...e, day })); }
async function readDay(env, day, mode = "daily") { return ((await env.BG27_WORDS.get(dayKey(day, mode), "json")) || []).map(e => withPts({ ...e, day })); }

// A week or month: total points, then least total time.
async function periodTable(env, first, last, mode = "daily") {
  last = Math.min(last, utcDay() + 1);
  const days = [];
  for (let d = Math.max(first, LAUNCH); d <= last; d++) days.push(d);
  const games = (await Promise.all(days.flatMap(d => mode === "daily" ? [readDay(env, d, mode), readArc(env, d)] : [readDay(env, d, mode)]))).flat();
  const by = new Map();
  for (const e of games) {
    const k = e.name.toLowerCase();
    const p = by.get(k) || { name: e.name, played: 0, wins: 0, pts: 0, s: 0 };
    p.played++; if (e.won) p.wins++; p.pts += e.pts; p.s += e.s;
    by.set(k, p);
  }
  return [...by.values()].sort(periodCmp);
}
function monthRange(day) {
  const d = new Date(day * 864e5), y = d.getUTCFullYear(), m = d.getUTCMonth();
  return [Date.UTC(y, m, 1) / 864e5, Date.UTC(y, m + 1, 0) / 864e5];
}

// Champions: whoever tops the final Weekly or Monthly table (Daily) once that week or month is over.
// Finished periods never change, so winners are worked out once and kept in "champs:v1".
// A period counts as over a day after it ends, so players a time zone ahead have finished too.
async function champions(env) {
  const saved = (await env.BG27_WORDS.get("champs:v1", "json")) || { weeks: {}, months: {} };
  const over = utcDay() - 1, winners = t => t.length && t[0].pts > 0 ? t.filter(e => periodCmp(e, t[0]) === 0).map(e => e.name) : [];
  let changed = false;
  for (let ws = weekStart(LAUNCH); ws + 6 < over; ws += 7) {
    if (saved.weeks[ws]) continue;
    saved.weeks[ws] = winners(await periodTable(env, ws, ws + 6)); changed = true;
  }
  for (let [first, last] = monthRange(LAUNCH); last < over; [first, last] = monthRange(last + 1)) {
    if (saved.months[first]) continue;
    saved.months[first] = winners(await periodTable(env, first, last)); changed = true;
  }
  if (changed) await env.BG27_WORDS.put("champs:v1", JSON.stringify(saved));
  return saved;
}
function titlesFor(champs, name) {
  const me = name.toLowerCase(), won = o => Object.entries(o).filter(([, names]) => names.some(n => n.toLowerCase() === me)).map(([d]) => Number(d)).sort((a, b) => b - a);
  return { weeks: won(champs.weeks), months: won(champs.months) };
}

// All-time: each player once, with their best single game (fewest guesses, then fastest), top 10.
function bestPerPlayer(games) {
  const best = new Map();
  for (const e of games.filter(g => g.won).sort(gameSort)) { const k = e.name.toLowerCase(); if (!best.has(k)) best.set(k, e); }
  return [...best.values()].slice(0, TOP);
}
async function allTime(env, mode = "daily") {
  const saved = await env.BG27_WORDS.get(altKey(mode), "json");
  if (saved && saved.v === 2) return saved.top.map(withPts);
  // First use: build it from every day already stored.
  const keys = [];
  let cursor;
  do { const r = await env.BG27_WORDS.list({ prefix: `b:${mode}:`, cursor }); keys.push(...r.keys.map(k => k.name)); cursor = r.list_complete ? null : r.cursor; } while (cursor);
  const games = (await Promise.all(keys.map(k => readDay(env, Number(k.split(":")[2]), mode)))).flat();
  const top = bestPerPlayer(games).map(pub);
  await env.BG27_WORDS.put(altKey(mode), JSON.stringify({ v: 2, top }));
  return top;
}

// ---- Nicknames: claimed by a device key, no login ----
// nick:<name> holds the SHA-256 of each linked device's key. xfer:<code> is a 15-minute link code.
const nickKey = n => `nick:${n.toLowerCase()}`;
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const hex = a => [...a].map(x => x.toString(16).padStart(2, "0")).join("");
async function sha(s) { return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))); }
function newKey() { const a = new Uint8Array(16); crypto.getRandomValues(a); return hex(a); }
function newCode() { const a = new Uint8Array(8); crypto.getRandomValues(a); const s = [...a].map(x => CODE_CHARS[x % CODE_CHARS.length]).join(""); return s.slice(0, 4) + "-" + s.slice(4); }
async function ownsNick(env, name, key) {
  const c = await env.BG27_WORDS.get(nickKey(name), "json");
  return !!(c && key && c.hs.includes(await sha(String(key))));
}

// ---- Player stats ----
// p:<name> holds a player's posted Daily games; "players" indexes every player's total points
// (plus the day and points of their latest game, so yesterday's ranking can be worked out).
const pKey = n => `p:${n.toLowerCase()}`;
// "players:v2" indexes every player: total points, latest day and its points (for yesterday's ranking),
// and their play streak (sc: run ending on sl, their last day; sb: best run). Rebuilt from the daily boards if missing.
const PIDX = "players:v3";
function indexEntry(doc) {
  const pdOf = g => g.pd ?? g.d, lastPd = Math.max(...doc.games.map(pdOf));
  return {
    name: doc.name, pts: doc.games.reduce((t, g) => t + g.pts, 0),
    played: doc.games.length, wins: doc.games.filter(g => g.won).length, s: doc.games.reduce((t, g) => t + g.s, 0),
    d: lastPd, dp: doc.games.filter(g => pdOf(g) === lastPd).reduce((t, g) => t + g.pts, 0),
    ...streakOf(doc.games.filter(g => !g.arc).map(g => g.d)),
  };
}
async function playerIndex(env) {
  const saved = await env.BG27_WORDS.get(PIDX, "json");
  if (saved) return saved;
  const keys = [];
  let cursor;
  do { const r = await env.BG27_WORDS.list({ prefix: "b:daily:", cursor }); keys.push(...r.keys.map(k => k.name)); cursor = r.list_complete ? null : r.cursor; } while (cursor);
  const docs = {};
  for (const k of keys) {
    const d = Number(k.split(":")[2]);
    for (const e of await readDay(env, d)) {
      const id = e.name.toLowerCase();
      (docs[id] ||= { name: e.name, games: [] }).games.push({ d, n: e.n, won: e.won, s: e.s, pts: e.pts });
    }
  }
  const akeys = [];
  cursor = undefined;
  do { const r = await env.BG27_WORDS.list({ prefix: "a:daily:", cursor }); akeys.push(...r.keys.map(k => k.name)); cursor = r.list_complete ? null : r.cursor; } while (cursor);
  for (const k of akeys) {
    const pd = Number(k.split(":")[2]);
    for (const e of await readArc(env, pd)) {
      const id = e.name.toLowerCase();
      (docs[id] ||= { name: e.name, games: [] }).games.push({ d: e.pz, pd, arc: true, n: e.n, won: e.won, s: e.s, pts: e.pts });
    }
  }
  const idx = {};
  for (const [id, doc] of Object.entries(docs)) {
    doc.games.sort((a, b) => a.d - b.d);
    idx[id] = indexEntry(doc);
    await env.BG27_WORDS.put(pKey(id), JSON.stringify(doc));
  }
  await env.BG27_WORDS.put(PIDX, JSON.stringify(idx));
  return idx;
}
async function recordGame(env, idx, name, game) {
  const id = name.toLowerCase();
  const doc = (await env.BG27_WORDS.get(pKey(id), "json")) || { name, games: [] };
  if (!doc.games.some(g => g.d === game.d)) doc.games.push(game);
  doc.games.sort((a, b) => a.d - b.d);
  await env.BG27_WORDS.put(pKey(id), JSON.stringify(doc));
  idx[id] = indexEntry(doc);
  await env.BG27_WORDS.put(PIDX, JSON.stringify(idx));
  return idx[id];
}
// Adds each player's live streak (st) and best streak (bb) to leaderboard rows.
function withStreaks(rows, idx, today) {
  return rows.map(r => { const p = idx[r.name.toLowerCase()]; return { ...r, st: liveStreak(p, today), bb: p ? p.sb : 0 }; });
}
function playerStats(doc, idx, today) {
  const g = doc.games, wins = g.filter(x => x.won), dist = [0, 0, 0, 0, 0, 0];
  wins.forEach(x => dist[x.n - 1]++);
  const id = doc.name.toLowerCase(), all = Object.values(idx), me = idx[id];
  const sk = streakOf(g.filter(x => !x.arc).map(x => x.d)), current = liveStreak(sk, today), longest = sk.sb;
  const total = me ? me.pts : 0;
  const rank = 1 + all.filter(p => p.pts > total).length;
  // Yesterday's ranking: take away points from games played today.
  const before = p => p.pts - (p.d === today ? p.dp : 0);
  const playedBefore = g.some(x => x.d < today);
  const prevPool = all.filter(p => before(p) > 0 || p === me);
  const prevRank = 1 + prevPool.filter(p => before(p) > before(me || { pts: 0 })).length;
  const best = wins.slice().sort((a, b) => (a.n - b.n) || (a.s - b.s))[0] || null;
  return {
    name: doc.name, played: g.length, wins: wins.length,
    winRate: g.length ? Math.round(wins.length / g.length * 100) : 0,
    avgGuesses: wins.length ? Math.round(wins.reduce((t, x) => t + x.n, 0) / wins.length * 10) / 10 : null,
    current, longest, points: total, rank, players: all.length,
    rankChange: playedBefore ? prevRank - rank : null, dist,
    best: best && { n: best.n, s: best.s, d: best.d },
    avgTime: wins.length ? Math.round(wins.reduce((t, x) => t + x.s, 0) / wins.length) : null,
    fastest: wins.length ? Math.min(...wins.map(x => x.s)) : null,
    ppg: g.length ? Math.round(total / g.length) : 0,
    totalTime: g.reduce((t, x) => t + x.s, 0),
    archive: g.filter(x => x.arc).length, live: g.filter(x => !x.arc).length,
    firstTry: wins.filter(x => x.n === 1).length,
    days: Object.fromEntries(g.map(x => [x.d, [x.won ? x.n : 0, x.arc ? 1 : 0]])),
    recent: g.slice(-7).map(x => ({ d: x.d, n: x.n, won: x.won, pts: x.pts })),
    // Every game, newest first; gs (the guesses) is kept for games posted from 4 Dec 2026.
    history: g.slice().sort((a, b) => (b.pd ?? b.d) - (a.pd ?? a.d) || b.d - a.d).map(x => ({ d: x.d, pd: x.pd ?? x.d, n: x.n, won: x.won, s: x.s, pts: x.pts, arc: !!x.arc, gs: x.gs || null })),
  };
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    // The game lives at bg27-wordrush.pages.dev. The old workers.dev addresses forward there.
    if (url.hostname.endsWith(".workers.dev")) {
      url.hostname = "bg27-wordrush.pages.dev";
      return Response.redirect(url.toString(), 308);
    }
    if (url.pathname === "/" || url.pathname === "/index.html") {
      return new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
    }
    const day = Number(url.searchParams.get("day"));
    const lb = RANKED.includes(url.searchParams.get("mode")) ? url.searchParams.get("mode") : "daily";

    if (req.method === "GET" && url.pathname === "/api/board") {
      if (!Number.isInteger(day)) return json({ error: "Unknown day." }, 400);
      const [rows, idx] = await Promise.all([readDay(env, day, lb), playerIndex(env)]);
      return json({ day, entries: withStreaks(rows.sort(gameSort).map(pub), idx, day) });
    }
    if (req.method === "GET" && url.pathname === "/api/week") {
      if (!Number.isInteger(day)) return json({ error: "Unknown week." }, 400);
      const start = weekStart(day);
      const [entries, prev, idx] = await Promise.all([periodTable(env, start, start + 6, lb), periodTable(env, start - 7, start - 1, lb), playerIndex(env)]);
      return json({ start, entries: withStreaks(entries, idx, day), lastWinner: prev[0] && prev[0].pts ? prev[0] : null });
    }
    if (req.method === "GET" && url.pathname === "/api/month") {
      if (!Number.isInteger(day)) return json({ error: "Unknown month." }, 400);
      const [first, last] = monthRange(day), [pf, pl] = monthRange(first - 1);
      const [entries, prev, idx] = await Promise.all([periodTable(env, first, last, lb), periodTable(env, pf, pl, lb), playerIndex(env)]);
      return json({ first, entries: withStreaks(entries, idx, day), lastWinner: prev[0] && prev[0].pts ? prev[0] : null });
    }
    if (req.method === "GET" && url.pathname === "/api/player") {
      const name = String(url.searchParams.get("name") || "").slice(0, 32);
      const [idx, champs] = await Promise.all([playerIndex(env), champions(env)]);
      const doc = name && await env.BG27_WORDS.get(pKey(name), "json");
      if (!doc) return json({ error: "No Daily scores for that nickname yet." }, 404);
      return json({ ...playerStats(doc, idx, Number.isInteger(day) ? day : utcDay()), titles: titlesFor(champs, doc.name) });
    }
    if (req.method === "POST" && url.pathname === "/api/transfer") {
      let b; try { b = await req.json(); } catch { return json({ error: "Bad request." }, 400); }
      if (!(await ownsNick(env, String(b.name || ""), b.key))) return json({ error: "This device doesn't own that nickname." }, 403);
      const code = newCode();
      await env.BG27_WORDS.put(`xfer:${code}`, JSON.stringify({ name: (await env.BG27_WORDS.get(nickKey(b.name), "json")).name }), { expirationTtl: 900 });
      return json({ code, minutes: 15 });
    }
    if (req.method === "POST" && url.pathname === "/api/link") {
      let b; try { b = await req.json(); } catch { return json({ error: "Bad request." }, 400); }
      const code = String(b.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^(.{4})(.{4})$/, "$1-$2");
      const x = await env.BG27_WORDS.get(`xfer:${code}`, "json");
      if (!x) return json({ error: "That code isn't valid or has expired. Make a new one on your other device." }, 404);
      await env.BG27_WORDS.delete(`xfer:${code}`);
      const c = await env.BG27_WORDS.get(nickKey(x.name), "json");
      const key = newKey();
      c.hs = [...c.hs, await sha(key)].slice(-6);
      await env.BG27_WORDS.put(nickKey(x.name), JSON.stringify(c));
      return json({ name: c.name, key });
    }
    if (req.method === "GET" && url.pathname === "/api/alltime") {
      // All-time: every player's total points across all their Daily games (on the day and archive), then least total time.
      const idx = await playerIndex(env);
      const rows = Object.values(idx).map(p => ({ name: p.name, played: p.played, wins: p.wins, pts: p.pts, s: p.s })).sort(periodCmp);
      return json({ entries: withStreaks(rows, idx, Number.isInteger(day) ? day : utcDay()) });
    }
    if (req.method === "GET" && url.pathname === "/api/streaks") {
      const today = Number.isInteger(day) ? day : utcDay(), idx = await playerIndex(env);
      const rows = Object.values(idx).map(p => ({ name: p.name, st: liveStreak(p, today), bb: p.sb }))
        .sort((a, b) => (b.st - a.st) || (b.bb - a.bb) || a.name.localeCompare(b.name));
      return json({ entries: rows });
    }

    if (req.method === "POST" && url.pathname === "/api/score") {
      let b; try { b = await req.json(); } catch { return json({ error: "Bad request." }, 400); }
      const { mode, guesses } = b || {}, d = b && b.day;
      // Archive: a past Daily puzzle played today. It counts for Weekly, Monthly and global rank, not that day's board.
      const archive = !!(b && b.archive), pday = b && b.today;
      if (!RANKED.includes(mode)) return json({ error: "Only the Daily word has a leaderboard." }, 400);
      if (archive ? !(Number.isInteger(pday) && Math.abs(pday - utcDay()) <= 1 && Number.isInteger(d) && d >= LAUNCH && d < pday)
                  : (!Number.isInteger(d) || d < LAUNCH || Math.abs(d - utcDay()) > 1)) return json({ error: "That puzzle isn't open for scores." }, 400);
      const name = String(b.name || "").replace(/[^\p{L}\p{N} _.'-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 16);
      if (!name) return json({ error: "Pick a nickname using letters and numbers." }, 400);
      const ans = answerFor(mode, d);
      if (!Array.isArray(guesses) || guesses.length < 1 || guesses.length > ROWS) return json({ error: "Bad guesses." }, 400);
      for (const g of guesses) if (typeof g !== "string" || g.length !== ans.length || !/^[a-z]+$/.test(g) || (mode === "daily" && !VALID.has(g))) return json({ error: "Bad guesses." }, 400);
      const hitAt = guesses.indexOf(ans), won = hitAt === guesses.length - 1;
      if (!won && (hitAt !== -1 || guesses.length !== ROWS)) return json({ error: "Bad guesses." }, 400);
      const s = Math.min(86400, Math.max(1, Math.round(Number(b.seconds) || 0)));

      // The first device to post with a nickname claims it; after that it needs that device's key.
      const claim = await env.BG27_WORDS.get(nickKey(name), "json");
      let issuedKey = null;
      if (claim) {
        if (!b.key || !claim.hs.includes(await sha(String(b.key)))) return json({ error: `"${name}" belongs to another player. Pick another nickname, or if it's yours, link this device with a code from your other device.`, claimed: true }, 403);
      }
      if (archive) {
        const doc = await env.BG27_WORDS.get(pKey(name), "json");
        if (doc && doc.games.some(g => g.d === d)) return json({ error: `You've already played puzzle #${d - LAUNCH + 1} as "${name}".`, already: true }, 409);
        if (!claim) { issuedKey = newKey(); await env.BG27_WORDS.put(nickKey(name), JSON.stringify({ name, hs: [await sha(issuedKey)], at: Date.now() })); }
        const idx = await playerIndex(env);
        const list = (await env.BG27_WORDS.get(arcKey(pday), "json")) || [];
        const pts = pointsFor(won, guesses.length);
        list.push({ name, n: guesses.length, won, s, t: Date.now(), pts, pz: d });
        await env.BG27_WORDS.put(arcKey(pday), JSON.stringify(list), { expirationTtl: 400 * 864e2 });
        const p = await recordGame(env, idx, name, { d, pd: pday, arc: true, n: guesses.length, won, s, pts, gs: guesses });
        return json({ ok: true, archive: true, name, key: issuedKey, pts, streak: liveStreak(p, pday) });
      }
      const raw = (await env.BG27_WORDS.get(dayKey(d, mode), "json")) || [];
      if (raw.some(e => e.name.toLowerCase() === name.toLowerCase())) return json({ error: `You've already posted today's score as "${name}".`, already: true }, 409);
      if (raw.length >= 500) return json({ error: "Today's board is full." }, 429);
      const entry = { name, n: guesses.length, won, s, t: Date.now(), pts: pointsFor(won, guesses.length) };
      if (!claim) { issuedKey = newKey(); await env.BG27_WORDS.put(nickKey(name), JSON.stringify({ name, hs: [await sha(issuedKey)], at: Date.now() })); }
      const top = await allTime(env, mode); // read before saving today's entry, so a first build can't count it twice
      const idx = mode === "daily" ? await playerIndex(env) : null; // player stats cover Daily only
      raw.push(entry);
      await env.BG27_WORDS.put(dayKey(d, mode), JSON.stringify(raw), { expirationTtl: 400 * 864e2 });

      const full = { ...entry, day: d };
      if (won) {
        const next = bestPerPlayer([...top, pub(full)]).map(pub);
        if (JSON.stringify(next) !== JSON.stringify(top.map(pub))) await env.BG27_WORDS.put(altKey(mode), JSON.stringify({ v: 2, top: next }));
      }
      let streak = null, milestone = null;
      if (idx) {
        const before = idx[name.toLowerCase()];
        const p = await recordGame(env, idx, name, { d, n: entry.n, won, s, pts: entry.pts, gs: guesses });
        streak = liveStreak(p, d);
        const reached = BADGES.filter(b => streak >= b.n && !(before && before.sb >= b.n)).pop();
        if (reached) milestone = reached;
      }
      const today = raw.map(withPts).sort(gameSort), rk = ranks(today, gameCmp);
      return json({ ok: true, name, key: issuedKey, pts: entry.pts, streak, milestone, rank: rk[today.findIndex(e => e.t === entry.t && e.name === name)], total: today.length });
    }
    return new Response("Not found", { status: 404 });
  },
};
