/* BG27 WordLink: daily leaderboard API (KV binding BG27_WW). Static files (index.html, words.txt) come from ASSETS. */
const LAUNCH = __LAUNCH__;
const BOARDS = "__BOARDS__";
const VAL = {A:1,B:3,C:3,D:2,E:1,F:4,G:2,H:4,I:1,J:8,K:5,L:1,M:3,N:1,O:1,P:3,Q:10,R:1,S:1,T:1,U:1,V:4,W:4,X:8,Y:4,Z:10};
const BONUS = n => [0,0,0,0,1,3,6,10,15][Math.min(n,8)] + Math.max(0,n-8)*5;
const NB = Array.from({length:16}, (_,i) => { const r=i>>2,c=i&3,o=[]; for(let a=-1;a<=1;a++) for(let b=-1;b<=1;b++){ if(!a&&!b) continue; const R=r+a,C=c+b; if(R>=0&&R<4&&C>=0&&C<4) o.push(R*4+C); } return o; });
const face = l => l === 'Q' ? 'QU' : l;
function tilesFor(day){ const k = Math.max(0, day - LAUNCH) % (BOARDS.length/17), s = BOARDS.substr(k*17, 17), x2 = parseInt(s[16],16); return [...s.slice(0,16)].map((l,i) => ({l, x2: i === x2})); }
function bestScore(tiles, W){
  let best = -1;
  const go = (i, pos, used, acc) => {
    const f = face(tiles[i].l); if (W.substr(pos, f.length) !== f) return;
    const a = acc + VAL[tiles[i].l] * (tiles[i].x2 ? 2 : 1), p = pos + f.length;
    if (p === W.length) { best = Math.max(best, a); return; }
    used[i] = 1; for (const j of NB[i]) if (!used[j]) go(j, p, used, a); used[i] = 0;
  };
  for (let i = 0; i < 16; i++) go(i, 0, [], 0);
  return best < 0 ? -1 : best + BONUS(W.length);
}

const utcDay = () => Math.floor(Date.now() / 864e5);
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const dayKey = d => `b:daily:${d}`;
const nickKey = n => `nick:${n.toLowerCase()}`;
const MAX_WORDS = 400;
const hex = a => [...a].map(x => x.toString(16).padStart(2, "0")).join("");
async function sha(s) { return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))); }
function newKey() { const a = new Uint8Array(16); crypto.getRandomValues(a); return hex(a); }
function weekStart(day) { const dow = new Date(day * 864e5).getUTCDay(); return day - (dow + 6) % 7; }
function monthRange(day) { const d = new Date(day * 864e5), y = d.getUTCFullYear(), m = d.getUTCMonth(); return [Date.UTC(y, m, 1) / 864e5, Date.UTC(y, m + 1, 0) / 864e5]; }
const pub = e => ({ name: e.name, pts: e.pts, words: e.words, day: e.day });

/* Dictionary: the sorted words.txt, searched in place (no split, so it stays cheap). */
let DICT = null;
async function dict(env, req) {
  if (DICT) return DICT;
  const r = await env.ASSETS.fetch(new URL("/words.txt", req.url));
  DICT = "\n" + (await r.text()).replace(/\r/g, "").trim() + "\n";
  return DICT;
}
function inDict(D, w) {
  w = w.toLowerCase(); let lo = 0, hi = D.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1, s = D.lastIndexOf("\n", mid) + 1, e = D.indexOf("\n", s);
    if (e < 0) return false;
    const cur = D.slice(s, e);
    if (cur === w) return true;
    if (cur < w) lo = e; else hi = s - 1;
  }
  return false;
}

/* Score a submitted round: every word must be in the dictionary and traceable on the layout it was found on.
   Layouts after the first are free shuffles: each must be a permutation of the day's tiles (50 at most). */
function checkRound(D, day, words, layouts) {
  const base = tilesFor(day);
  if (!Array.isArray(layouts) || !layouts.length || layouts.length > 51) return null;
  const lay = [];
  for (let k = 0; k < layouts.length; k++) {
    const p = layouts[k];
    if (!Array.isArray(p) || p.length !== 16 || new Set(p).size !== 16 || p.some(x => !Number.isInteger(x) || x < 0 || x > 15)) return null;
    if (k === 0 && p.some((x, i) => x !== i)) return null;
    lay.push(p.map(x => base[x]));
  }
  const seen = new Set(); let pts = 0, n = 0;
  for (const it of words.slice(0, MAX_WORDS)) {
    if (!Array.isArray(it)) continue;
    const w = String(it[0] || "").toUpperCase(), l = it[1];
    if (!/^[A-Z]{3,17}$/.test(w) || seen.has(w) || !Number.isInteger(l) || !lay[l]) continue;
    if (!inDict(D, w)) continue;
    const s = bestScore(lay[l], w); if (s < 0) continue;
    seen.add(w); pts += s; n++;
  }
  return { pts, words: n };
}

async function readDay(env, day) { return ((await env.BG27_WW.get(dayKey(day), "json")) || []).map(e => ({ ...e, day })); }
async function periodTable(env, first, last) {
  last = Math.min(last, utcDay() + 1);
  const days = []; for (let d = Math.max(first, LAUNCH); d <= last; d++) days.push(d);
  const games = (await Promise.all(days.map(d => readDay(env, d)))).flat();
  const by = new Map();
  for (const e of games) { const k = e.name.toLowerCase(); const p = by.get(k) || { name: e.name, played: 0, pts: 0, best: 0 }; p.played++; p.pts += e.pts; p.best = Math.max(p.best, e.pts); by.set(k, p); }
  return [...by.values()].sort((a, b) => b.pts - a.pts || a.played - b.played);
}
async function nameForKey(env, key) { if (!key) return null; return env.BG27_WW.get("key:" + await sha(String(key))); }

async function api(req, env, url) {
  const day = Number(url.searchParams.get("day"));
  if (req.method === "GET" && url.pathname === "/api/board") {
    if (!Number.isInteger(day)) return json({ error: "Unknown day." }, 400);
    return json({ day, entries: (await readDay(env, day)).sort((a, b) => b.pts - a.pts || a.t - b.t).map(pub) });
  }
  if (req.method === "GET" && url.pathname === "/api/week") {
    if (!Number.isInteger(day)) return json({ error: "Unknown week." }, 400);
    const s = weekStart(day), [entries, prev] = await Promise.all([periodTable(env, s, s + 6), periodTable(env, s - 7, s - 1)]);
    return json({ start: s, entries, lastWinner: prev[0] && prev[0].pts ? prev[0] : null });
  }
  if (req.method === "GET" && url.pathname === "/api/month") {
    if (!Number.isInteger(day)) return json({ error: "Unknown month." }, 400);
    const [f, l] = monthRange(day), [pf, pl] = monthRange(f - 1);
    const [entries, prev] = await Promise.all([periodTable(env, f, l), periodTable(env, pf, pl)]);
    return json({ first: f, entries, lastWinner: prev[0] && prev[0].pts ? prev[0] : null });
  }
  /* All-time: one row per player (same name = same player), totals kept in "players" as scores come in. */
  if (req.method === "GET" && url.pathname === "/api/alltime") return json({ entries: Object.values((await env.BG27_WW.get("players", "json")) || {}).sort((a, c) => c.pts - a.pts || a.played - c.played) });
  if (req.method !== "POST") return json({ error: "Not found." }, 404);
  let b; try { b = await req.json(); } catch { return json({ error: "Bad request." }, 400); }
  if (url.pathname === "/api/score") {
    const d = b && b.day;
    if (!Number.isInteger(d) || d < LAUNCH || Math.abs(d - utcDay()) > 1) return json({ error: "That grid isn't open for scores." }, 400);
    const name = String(b.name || "").replace(/[^\p{L}\p{N} _.'-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 16);
    if (!name) return json({ error: "Pick a nickname using letters and numbers." }, 400);
    if (!Array.isArray(b.words)) return json({ error: "Bad words." }, 400);
    const res = checkRound(await dict(env, req), d, b.words, b.layouts);
    if (!res) return json({ error: "That round doesn't match today's grid." }, 400);
    const claim = await env.BG27_WW.get(nickKey(name), "json");
    let issued = null;
    if (claim) { if (!b.key || !claim.hs.includes(await sha(String(b.key)))) return json({ error: "That nickname is taken. Pick another." }, 403); }
    else { issued = newKey(); const h = await sha(issued); await env.BG27_WW.put(nickKey(name), JSON.stringify({ name, hs: [h], at: Date.now() })); await env.BG27_WW.put("key:" + h, name); }
    const raw = (await env.BG27_WW.get(dayKey(d), "json")) || [];
    let mine = raw.find(e => e.name.toLowerCase() === name.toLowerCase());
    const already = !!mine;
    if (!mine) {
      mine = { name: claim ? claim.name : name, pts: res.pts, words: res.words, t: Date.now() }; raw.push(mine);
      await env.BG27_WW.put(dayKey(d), JSON.stringify(raw), { expirationTtl: 400 * 86400 });
      const pl = (await env.BG27_WW.get("players", "json")) || {}, k = mine.name.toLowerCase();
      const p = pl[k] || { name: mine.name, played: 0, pts: 0, best: 0 };
      p.played++; p.pts += mine.pts; p.best = Math.max(p.best, mine.pts); pl[k] = p;
      await env.BG27_WW.put("players", JSON.stringify(pl));
    }
    const rank = 1 + raw.filter(e => e.pts > mine.pts).length;
    return json({ name: mine.name, pts: mine.pts, rank, of: raw.length, already: already || undefined, key: issued || undefined });
  }
  if (url.pathname === "/api/whoami") {
    const name = await nameForKey(env, b.key); return name ? json({ name }) : json({ error: "Unknown device." }, 404);
  }
  if (url.pathname === "/api/transfer") {
    const name = await nameForKey(env, b.key); if (!name) return json({ error: "Post a score on this device first." }, 403);
    const A = "ABCDEFGHJKLMNPQRSTUVWXYZ", r = new Uint8Array(8); crypto.getRandomValues(r);
    const c = [...r.slice(0, 4)].map(x => A[x % A.length]).join("") + "-" + [...r.slice(4)].map(x => x % 10).join("");
    await env.BG27_WW.put("code:" + c, name, { expirationTtl: 900 });
    return json({ code: c, minutes: 15 });
  }
  if (url.pathname === "/api/link") {
    const code = String(b.code || "").toUpperCase().replace(/[^A-Z0-9]/g, ""), c = code.slice(0, 4) + "-" + code.slice(4, 8);
    const name = await env.BG27_WW.get("code:" + c); if (!name) return json({ error: "That code is wrong or has expired." }, 400);
    const claim = await env.BG27_WW.get(nickKey(name), "json"); if (!claim) return json({ error: "That name no longer exists." }, 400);
    const key = newKey(), h = await sha(key); claim.hs = claim.hs.concat(h).slice(-8);
    await env.BG27_WW.put(nickKey(name), JSON.stringify(claim)); await env.BG27_WW.put("key:" + h, claim.name); await env.BG27_WW.delete("code:" + c);
    return json({ name: claim.name, key });
  }
  return json({ error: "Not found." }, 404);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/api/")) { try { return await api(req, env, url); } catch (e) { return json({ error: "Server error." }, 500); } }
    if (url.pathname === "/robots.txt") return new Response("User-agent: *\nDisallow: /api/\n", { headers: { "content-type": "text/plain" } });
    return env.ASSETS.fetch(req);
  }
};
