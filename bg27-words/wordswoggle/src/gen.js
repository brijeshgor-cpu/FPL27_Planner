// Shared by page and server: the daily board from the day number alone (no dictionary needed).
const FREQ = {E:12,A:9,I:8,O:8,N:6,R:6,T:6,S:5,L:4,U:4,D:4,G:3,B:2,C:3,M:2,P:2,F:2,H:3,V:1,W:2,Y:2,K:1,J:1,X:1,Q:1,Z:1};
const BAG = Object.entries(FREQ).flatMap(([l,n]) => Array(n).fill(l));
const DUP_OK = 'EAIOSTRNL', RARE = 'QJXZKVW';
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function boardFor(day, salt) {
  const r = rng(day * 7919 + 2027 + (salt || 0) * 104729);
  for (;;) {
    const cnt = {}, L = []; let pairs = 0;
    while (L.length < 16) {
      const l = BAG[Math.floor(r() * BAG.length)], c = cnt[l] || 0;
      if (c >= (DUP_OK.includes(l) ? 2 : 1)) continue;
      if (c === 1) { if (pairs >= 3) continue; pairs++; }
      cnt[l] = c + 1; L.push(l);
    }
    const vow = L.filter(x => 'AEIOU'.includes(x)).length;
    const glue = L.filter(x => 'RSTNLD'.includes(x)).length;
    if (vow < 5 || vow > 7 || glue < 4 || L.filter(x => RARE.includes(x)).length > 1) continue;
    return { letters: L, x2: Math.floor(r() * 16) };
  }
}
if (typeof module !== 'undefined') module.exports = { boardFor, rng };
