// BG27 WordBuild leaderboard API (Cloudflare Pages Functions, KV binding WB).
// The same API as BG27 Wordhunt: board, week, month, alltime, player, score, transfer and link.
// KV keys: day:{day} (that day's entries), owner:{name} (nickname and its key), player:{name} (games),
// players (every player's total), alltime (old top-10 list, no longer shown), code:{CODE} (device link, 15 min).
import { puzzleFor, scoreRound, gameCmp, periodCmp, ranks, weekStart, monthStart, BANDS, bandOf } from "../../public/game.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});
const low = s => String(s || "").trim().toLowerCase();
const serverDay = () => Math.floor(Date.now() / 864e5);
const get = async (env, k, d) => (await env.WB.get(k, "json")) ?? d;
const put = (env, k, v, o) => env.WB.put(k, JSON.stringify(v), o);
const dayEntries = (env, day) => get(env, "day:" + day, []);
const randKey = n => { const a = new Uint8Array(n); crypto.getRandomValues(a); return [...a].map(b => b.toString(16).padStart(2, "0")).join(""); };
const CODE_CH = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const makeCode = () => { const a = new Uint8Array(8); crypto.getRandomValues(a); const s = [...a].map(b => CODE_CH[b % CODE_CH.length]).join(""); return s.slice(0, 4) + "-" + s.slice(4); };
const cleanName = s => String(s || "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 16);

async function period(env, from, to) {
  const days = []; for (let d = from; d <= to; d++) days.push(d);
  const lists = await Promise.all(days.map(d => dayEntries(env, d)));
  const agg = {};
  lists.forEach(list => list.forEach(e => {
    const k = low(e.name), a = agg[k] || (agg[k] = { name: e.name, pts: 0, s: 0, played: 0, f: 0 });
    a.pts += e.pts; a.s += e.s; a.f += e.f; a.played++;
  }));
  return Object.values(agg).sort(periodCmp);
}

async function playerStats(env, name, day) {
  const p = await get(env, "player:" + low(name), null);
  if (!p) return null;
  const all = await get(env, "players", {});
  const today = await dayEntries(env, day);
  const todayPts = Object.fromEntries(today.map(e => [low(e.name), e.pts]));
  const rows = Object.entries(all).map(([k, v]) => ({ k, now: v.pts, before: v.pts - (todayPts[k] || 0) }));
  const rankBy = key => { const s = rows.slice().sort((a, b) => b[key] - a[key]); const r = ranks(s, (a, b) => b[key] - a[key]); return Object.fromEntries(s.map((x, i) => [x.k, r[i]])); };
  const me = low(name), now = rankBy("now"), before = rankBy("before");
  const games = Object.entries(p.g).map(([d, g]) => ({ d: +d, ...g })).sort((a, b) => a.d - b.d);
  const played = new Set(games.map(g => g.d));
  let current = 0, d = played.has(day) ? day : day - 1; while (played.has(d)) { current++; d--; }
  let longest = 0, run = 0, prev = null;
  for (const g of games) { run = prev !== null && g.d === prev + 1 ? run + 1 : 1; longest = Math.max(longest, run); prev = g.d; }
  const dist = BANDS.map(() => 0); games.forEach(g => dist[bandOf(g.pts)]++);
  const points = games.reduce((s, g) => s + g.pts, 0);
  const best = games.slice().sort((a, b) => gameCmp(a, b))[0];
  return {
    name: p.name, rank: now[me] || rows.length, players: rows.length,
    rankChange: todayPts[me] != null && rows.length > 1 ? (before[me] - now[me]) : null,
    played: games.length, points, avgPts: games.length ? Math.round(points / games.length) : 0,
    avgWords: games.length ? Math.round(games.reduce((s, g) => s + g.f, 0) / games.length * 10) / 10 : 0,
    megas: games.filter(g => g.mega).length, current, longest, dist,
    best: best ? { pts: best.pts, s: best.s, f: best.f, w: best.w, d: best.d } : null,
  };
}

export async function onRequest({ request, env, params }) {
  const url = new URL(request.url), path = (params.path || []).join("/");
  const q = k => url.searchParams.get(k);
  const qDay = () => { const d = parseInt(q("day"), 10); return Number.isFinite(d) ? d : serverDay(); };
  try {
    if (request.method === "GET") {
      if (path === "board") {
        const day = qDay(), list = (await dayEntries(env, day)).sort(gameCmp);
        return json({ day, entries: list });
      }
      if (path === "week" || path === "month") {
        const day = qDay(), from = path === "week" ? weekStart(day) : monthStart(day);
        const prevFrom = path === "week" ? from - 7 : monthStart(from - 1);
        const [entries, last] = await Promise.all([period(env, from, day), period(env, prevFrom, from - 1)]);
        return json({ from, entries, lastWinner: last[0] ? { name: last[0].name, pts: last[0].pts } : null });
      }
      if (path === "alltime") { // one row per player: total points, games played and total time
        const all = await get(env, "players", {});
        const recs = await Promise.all(Object.keys(all).map(k => get(env, "player:" + k, null)));
        const entries = recs.filter(Boolean).map(p => {
          const g = Object.values(p.g);
          return { name: p.name, pts: g.reduce((t, x) => t + x.pts, 0), s: g.reduce((t, x) => t + x.s, 0), f: g.reduce((t, x) => t + x.f, 0), played: g.length };
        }).sort(periodCmp);
        return json({ entries });
      }
      if (path === "player") {
        const st = await playerStats(env, q("name"), qDay());
        return st ? json(st) : json({ error: "No stats for this player yet." }, 404);
      }
      if (path === "puzzle") { // for checking: today's letters and word count (not the answers)
        const P = puzzleFor(qDay());
        return json({ day: P.day, centre: P.centre, outer: P.outer, words: P.answers.length, megas: P.megas });
      }
      return json({ error: "Not found" }, 404);
    }
    if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
    const body = await request.json().catch(() => ({}));

    if (path === "score") {
      const day = parseInt(body.day, 10), sd = serverDay();
      if (!Number.isFinite(day) || day < sd - 1 || day > sd + 1) return json({ error: "That round has closed." }, 400);
      const name = cleanName(body.name), k = low(name);
      if (name.length < 2) return json({ error: "Pick a nickname of at least 2 characters." }, 400);
      let owner = await get(env, "owner:" + k, null), key = body.key || "";
      if (owner && owner.key !== key) return json({ error: `“${owner.name}” is taken. Pick another nickname, or link this device from Stats.`, claimed: true }, 403);
      if (!owner) { owner = { name, key: randKey(16) }; await put(env, "owner:" + k, owner); }
      const list = await dayEntries(env, day);
      if (list.some(e => low(e.name) === k)) return json({ error: "You've already posted today's round.", already: true }, 409);
      const r = scoreRound(puzzleFor(day), body.found);
      const entry = { name: owner.name, pts: r.pts, f: r.f, w: r.w, s: r.s, mega: r.mega, bonus: r.bonus };
      list.push(entry); list.sort(gameCmp); await put(env, "day:" + day, list);
      const p = await get(env, "player:" + k, { name: owner.name, g: {} });
      p.g[day] = { pts: r.pts, f: r.f, w: r.w, s: r.s, mega: r.mega, bonus: r.bonus }; await put(env, "player:" + k, p);
      const all = await get(env, "players", {});
      all[k] = { name: owner.name, pts: (all[k]?.pts || 0) + r.pts }; await put(env, "players", all);
      const top = await get(env, "alltime", []);
      top.push({ ...entry, day }); top.sort(gameCmp); await put(env, "alltime", top.slice(0, 10));
      const rk = ranks(list, gameCmp)[list.indexOf(entry)];
      return json({ name: owner.name, key: owner.key, pts: r.pts, f: r.f, rank: rk, total: list.length });
    }
    if (path === "transfer") {
      const owner = await get(env, "owner:" + low(body.name), null);
      if (!owner || owner.key !== body.key) return json({ error: "This device doesn't own that nickname." }, 403);
      const code = makeCode(); await put(env, "code:" + code, { name: owner.name, key: owner.key }, { expirationTtl: 900 });
      return json({ code, minutes: 15 });
    }
    if (path === "link") {
      const raw = String(body.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
      const code = raw.slice(0, 4) + "-" + raw.slice(4, 8), v = await get(env, "code:" + code, null);
      if (!v) return json({ error: "That code didn't work or has expired." }, 404);
      await env.WB.delete("code:" + code);
      return json(v);
    }
    return json({ error: "Not found" }, 404);
  } catch (e) {
    return json({ error: "Something went wrong. Try again." }, 500);
  }
}
