// BG27 Wordstack server: the page, plus the leaderboard API (the same leaderboard as BG27 Wordhunt).
// logic.js and the page are prepended/inlined by build.mjs. KV binding: STACK.
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const utcDay = () => Math.floor(Date.now() / 864e5);
const dayKey = d => `b:daily:${d}`;
const ALT = "alltime:daily", TOP = 10;
const gameSort = (a, b) => gameCmp(a, b) || ((a.t || 0) - (b.t || 0));
const pub = e => ({ name: e.name, f: e.f, w: e.w, m: e.m, won: e.won, s: e.s, pts: e.pts, day: e.day });

async function readDay(env, day) { return ((await env.STACK.get(dayKey(day), "json")) || []).map(e => ({ ...e, day })); }
async function periodTable(env, first, last) {
  last = Math.min(last, utcDay() + 1);
  const days = []; for (let d = Math.max(first, LAUNCH); d <= last; d++) days.push(d);
  const games = (await Promise.all(days.map(d => readDay(env, d)))).flat(), by = new Map();
  for (const e of games) {
    const k = e.name.toLowerCase(), p = by.get(k) || { name: e.name, played: 0, wins: 0, pts: 0, s: 0 };
    p.played++; if (e.won) p.wins++; p.pts += e.pts; p.s += e.s; by.set(k, p);
  }
  return [...by.values()].sort(periodCmp);
}
function monthRange(day) { const d = new Date(day * 864e5), y = d.getUTCFullYear(), m = d.getUTCMonth(); return [Date.UTC(y, m, 1) / 864e5, Date.UTC(y, m + 1, 0) / 864e5]; }
async function allTime(env) { return (await env.STACK.get(ALT, "json")) || []; }

const nickKey = n => `nick:${n.toLowerCase()}`, pKey = n => `p:${n.toLowerCase()}`;
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const hex = a => [...a].map(x => x.toString(16).padStart(2, "0")).join("");
async function sha(s) { return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))); }
function newKey() { const a = new Uint8Array(16); crypto.getRandomValues(a); return hex(a); }
function newCode() { const a = new Uint8Array(8); crypto.getRandomValues(a); const s = [...a].map(x => CODE_CHARS[x % CODE_CHARS.length]).join(""); return s.slice(0, 4) + "-" + s.slice(4); }
async function ownsNick(env, name, key) { const c = await env.STACK.get(nickKey(name), "json"); return !!(c && key && c.hs.includes(await sha(String(key)))); }
// "players:v2" indexes every player: total points, latest day and its points (for yesterday's ranking) and their
// play streak (sc: run ending on sl, their last day; sb: best run). Rebuilt from the p:<name> docs if missing.
const PIDX = "players:v3";
function indexEntry(doc) {
  const last = doc.games[doc.games.length - 1];
  return { name: doc.name, pts: doc.games.reduce((t, g) => t + g.pts, 0), played: doc.games.length, wins: doc.games.filter(g => g.won).length,
    s: doc.games.reduce((t, g) => t + g.s, 0), d: last.d, dp: last.pts, ...streakOf(doc.games.map(g => g.d)) };
}
async function playerIndex(env) {
  const saved = await env.STACK.get(PIDX, "json");
  if (saved) return saved;
  const keys = []; let cursor;
  do { const r = await env.STACK.list({ prefix: "p:", cursor }); keys.push(...r.keys.map(k => k.name)); cursor = r.list_complete ? null : r.cursor; } while (cursor);
  const idx = {};
  for (const k of keys) { const doc = await env.STACK.get(k, "json"); if (doc && doc.games && doc.games.length) { doc.games.sort((a, b) => a.d - b.d); idx[k.slice(2)] = indexEntry(doc); } }
  await env.STACK.put(PIDX, JSON.stringify(idx));
  return idx;
}
// Adds each player's live streak (st) and best streak (bb) to leaderboard rows.
function withStreaks(rows, idx, today) {
  return rows.map(r => { const p = idx[r.name.toLowerCase()]; return { ...r, st: liveStreak(p, today), bb: p ? p.sb : 0 }; });
}
async function recordGame(env, idx, name, game) {
  const id = name.toLowerCase(), doc = (await env.STACK.get(pKey(id), "json")) || { name, games: [] };
  if (!doc.games.some(g => g.d === game.d)) doc.games.push(game);
  doc.games.sort((a, b) => a.d - b.d);
  await env.STACK.put(pKey(id), JSON.stringify(doc));
  idx[id] = indexEntry(doc);
  await env.STACK.put(PIDX, JSON.stringify(idx));
  return idx[id];
}
function playerStats(doc, idx, today) {
  const g = doc.games, wins = g.filter(x => x.won), dist = [0, 0, 0, 0, 0, 0];
  wins.forEach(x => { dist[tierFor(x.s)]++; });
  const sk = streakOf(g.map(x => x.d)), current = liveStreak(sk, today), longest = sk.sb;
  const all = Object.values(idx), me = idx[doc.name.toLowerCase()], total = me ? me.pts : 0;
  const rank = 1 + all.filter(p => p.pts > total).length;
  const before = p => p.pts - (p.d === today ? p.dp : 0);
  const playedBefore = g.some(x => x.d < today);
  const prevPool = all.filter(p => before(p) > 0 || p === me);
  const prevRank = 1 + prevPool.filter(p => before(p) > before(me || { pts: 0 })).length;
  const best = wins.slice().sort(bestCmp)[0] || null;
  return {
    name: doc.name, played: g.length, wins: wins.length,
    winRate: g.length ? Math.round(wins.length / g.length * 100) : 0,
    avgTime: wins.length ? Math.round(wins.reduce((t, x) => t + x.s, 0) / wins.length) : null,
    current, longest, points: total, rank, players: all.length,
    rankChange: playedBefore ? prevRank - rank : null, dist,
    best: best && { pts: best.pts, s: best.s, d: best.d, m: best.m },
  };
}
async function body(req) { try { return await req.json(); } catch { return null; } }

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === "/" || url.pathname === "/index.html")
      return new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache" } });
    const day = Number(url.searchParams.get("day"));
    if (req.method === "GET" && url.pathname === "/api/board") {
      if (!Number.isInteger(day)) return json({ error: "Unknown day." }, 400);
      const [rows, idx] = await Promise.all([readDay(env, day), playerIndex(env)]);
      return json({ day, entries: withStreaks(rows.sort(gameSort).map(pub), idx, day) });
    }
    if (req.method === "GET" && url.pathname === "/api/week") {
      if (!Number.isInteger(day)) return json({ error: "Unknown week." }, 400);
      const start = weekStart(day);
      const [entries, prev, idx] = await Promise.all([periodTable(env, start, start + 6), periodTable(env, start - 7, start - 1), playerIndex(env)]);
      return json({ start, entries: withStreaks(entries, idx, day), lastWinner: prev[0] && prev[0].pts ? prev[0] : null });
    }
    if (req.method === "GET" && url.pathname === "/api/month") {
      if (!Number.isInteger(day)) return json({ error: "Unknown month." }, 400);
      const [first, last] = monthRange(day), [pf, pl] = monthRange(first - 1);
      const [entries, prev, idx] = await Promise.all([periodTable(env, first, last), periodTable(env, pf, pl), playerIndex(env)]);
      return json({ first, entries: withStreaks(entries, idx, day), lastWinner: prev[0] && prev[0].pts ? prev[0] : null });
    }
    if (req.method === "GET" && url.pathname === "/api/alltime") {
      // All-time: every player's total points from every stack they've posted, then least total time (as in WordRush).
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
    if (req.method === "GET" && url.pathname === "/api/player") {
      const name = String(url.searchParams.get("name") || "").slice(0, 32);
      const doc = name && await env.STACK.get(pKey(name), "json");
      if (!doc) return json({ error: "No scores for that nickname yet." }, 404);
      return json(playerStats(doc, await playerIndex(env), Number.isInteger(day) ? day : utcDay()));
    }
    if (req.method === "POST" && url.pathname === "/api/transfer") {
      const b = await body(req); if (!b) return json({ error: "Bad request." }, 400);
      if (!await ownsNick(env, String(b.name || ""), b.key)) return json({ error: "This device doesn't own that nickname." }, 403);
      const code = newCode();
      await env.STACK.put(`xfer:${code}`, JSON.stringify({ name: (await env.STACK.get(nickKey(b.name), "json")).name }), { expirationTtl: 900 });
      return json({ code, minutes: 15 });
    }
    if (req.method === "POST" && url.pathname === "/api/link") {
      const b = await body(req); if (!b) return json({ error: "Bad request." }, 400);
      const code = String(b.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^(.{4})(.{4})$/, "$1-$2");
      const x = await env.STACK.get(`xfer:${code}`, "json");
      if (!x) return json({ error: "That code isn't valid or has expired. Make a new one on your other device." }, 404);
      await env.STACK.delete(`xfer:${code}`);
      const c = await env.STACK.get(nickKey(x.name), "json"), key = newKey();
      c.hs = [...c.hs, await sha(key)].slice(-6);
      await env.STACK.put(nickKey(x.name), JSON.stringify(c));
      return json({ name: c.name, key });
    }
    if (req.method === "POST" && url.pathname === "/api/score") {
      const b = await body(req); if (!b) return json({ error: "Bad request." }, 400);
      const d = b.day;
      if (!Number.isInteger(d) || d < LAUNCH || Math.abs(d - utcDay()) > 1) return json({ error: "That puzzle isn't open for scores." }, 400);
      const name = String(b.name || "").replace(/[^\p{L}\p{N} _.'-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 16);
      if (!name) return json({ error: "Pick a nickname using letters and numbers." }, 400);
      const P = puzzleFor(d);
      const solved = Array.isArray(b.solved) ? [...new Set(b.solved.map(Number))] : null;
      const m = Number(b.mistakes);
      if (!solved || solved.some(i => !Number.isInteger(i) || i < 0 || i >= P.groups.length) || !Number.isInteger(m) || m < 0 || m > MAX_MISS)
        return json({ error: "Bad result." }, 400);
      const won = solved.length === P.groups.length && m < MAX_MISS;
      if (!won && m < MAX_MISS) return json({ error: "Finish the puzzle first." }, 400);
      const s = Math.min(86400, Math.max(1, Math.round(Number(b.seconds) || 0)));
      if (won && s < 8) return json({ error: "That time is too quick to be real." }, 400);
      const claim = await env.STACK.get(nickKey(name), "json");
      let issuedKey = null;
      if (claim && (!b.key || !claim.hs.includes(await sha(String(b.key)))))
        return json({ error: `"${name}" belongs to another player. Pick another nickname, or if it's yours, link this device with a code from your other device.`, claimed: true }, 403);
      const raw = (await env.STACK.get(dayKey(d), "json")) || [];
      if (raw.some(e => e.name.toLowerCase() === name.toLowerCase())) return json({ error: `You've already posted today's score as "${name}".`, already: true }, 409);
      if (raw.length >= 1000) return json({ error: "Today's board is full." }, 429);
      const entry = { name, f: solved.length, w: P.groups.length, m, won, s, t: Date.now(), pts: pointsFor(solved.length) };
      if (!claim) { issuedKey = newKey(); await env.STACK.put(nickKey(name), JSON.stringify({ name, hs: [await sha(issuedKey)], at: Date.now() })); }
      raw.push(entry);
      await env.STACK.put(dayKey(d), JSON.stringify(raw), { expirationTtl: 400 * 86400 });
      const top = await allTime(env), full = pub({ ...entry, day: d });
      if (won && (top.length < TOP || bestCmp(full, top[top.length - 1]) < 0)) {
        top.push(full); top.sort(bestCmp);
        await env.STACK.put(ALT, JSON.stringify(top.slice(0, TOP)));
      }
      const idx = await playerIndex(env), before = idx[name.toLowerCase()];
      const pl = await recordGame(env, idx, name, { d, f: entry.f, w: entry.w, m, won, s, pts: entry.pts });
      const streak = liveStreak(pl, d), milestone = BADGES.filter(x => streak >= x.n && !(before && before.sb >= x.n)).pop() || null;
      const today = raw.slice().sort(gameSort), rk = ranks(today, gameCmp);
      return json({ ok: true, name, key: issuedKey, pts: entry.pts, streak, milestone, rank: rk[today.indexOf(entry)], total: today.length });
    }
    return new Response("Not found", { status: 404 });
  },
};
