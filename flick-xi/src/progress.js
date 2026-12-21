// Flick XI progression: achievements (from real gameplay events only) and cosmetic unlocks.
// Cosmetics never change physics.

export const ACHIEVEMENTS = [
  { id: 'first', t: 'First Goal', d: 'Score your first goal.' },
  { id: 'hat', t: 'Hat-Trick', d: 'Score three goals in one match.' },
  { id: 'clean', t: 'Clean Sheet', d: 'Win without conceding.' },
  { id: 'bank', t: 'Bank Shot', d: 'Score using a boundary rebound.' },
  { id: 'giant', t: 'Giant Killer', d: 'Defeat a Legendary opponent.' },
  { id: 'perfect', t: 'Perfect Match', d: 'Win without missing a shot.' },
  { id: 'three', t: "Three's Company", d: 'Win 25 three-a-side matches.' },
  { id: 'five', t: 'Five Alive', d: 'Win 25 five-a-side matches.' },
  { id: 'unbeaten', t: 'Unbeaten', d: 'Win ten consecutive matches.' },
  { id: 'champs', t: 'Champions', d: 'Win the top career division.' },
  { id: 'cup', t: 'Cup Winner', d: 'Win a knockout tournament.' },
  { id: 'daily7', t: 'Daily Finisher', d: 'Complete seven consecutive daily challenges.' },
  { id: 'comeback', t: 'Comeback King', d: 'Win after trailing by two goals.' },
  { id: 'survivor', t: 'Survivor', d: 'Win five Survival matches in a row.' },
  { id: 'keeper', t: 'Safe Hands', d: 'Save a penalty.' },
];

export const PITCHES = [
  { id: 'classic', t: 'Classic green', grass: '#275B49', stripe: '#2D6452', edge: '#1F4D3D', line: '#B9D3C1', net: '#0E161C', unlock: null },
  { id: 'street', t: 'Street', grass: '#4A4F55', stripe: '#50565C', edge: '#33373C', line: '#E9E3CF', net: '#1A1D20', unlock: { wins: 3 }, hint: 'Win 3 matches' },
  { id: 'indoor', t: 'Indoor arena', grass: '#2F6E8A', stripe: '#357793', edge: '#22546A', line: '#E7F2F7', net: '#0E1A20', unlock: { wins3: 5 }, hint: 'Win 5 three-a-side matches' },
  { id: 'midnight', t: 'Midnight stadium', grass: '#14382F', stripe: '#173F35', edge: '#0D2721', line: '#8FB8A6', net: '#060C0B', unlock: { goals: 25 }, hint: 'Score 25 goals' },
  { id: 'retro', t: 'Retro tabletop', grass: '#5E7F3A', stripe: '#668843', edge: '#6B4A2B', line: '#F1E9C9', net: '#2A2117', unlock: { dailies: 3 }, hint: 'Complete 3 Daily Finishes' },
  { id: 'clay', t: 'Clay court', grass: '#B8643E', stripe: '#C06B44', edge: '#8E4A2D', line: '#F6EDE4', net: '#3A2015', unlock: { ach: 'cup' }, hint: 'Win a cup' },
  { id: 'winter', t: 'Winter pitch', grass: '#DDE6EA', stripe: '#E6EDF0', edge: '#AFC0C8', line: '#5E7480', net: '#2B3A42', unlock: { survival: 5 }, hint: 'Reach 5 wins in Survival' },
  { id: 'neon', t: 'Neon arena', grass: '#0F1530', stripe: '#121A3A', edge: '#090D20', line: '#5EF0E1', net: '#04060F', unlock: { ach: 'giant' }, hint: 'Beat a Legendary opponent' },
  { id: 'mono', t: 'Black and white', grass: '#2A2A2A', stripe: '#303030', edge: '#1B1B1B', line: '#EDEDED', net: '#0B0B0B', unlock: { achCount: 8 }, hint: 'Unlock 8 achievements' },
];
export const DISCS = [
  { id: 'rings', t: 'Classic rings', unlock: null },
  { id: 'solid', t: 'Solid', unlock: { ach: 'first' }, hint: 'Score your first goal' },
  { id: 'split', t: 'Split', unlock: { ach: 'hat' }, hint: 'Score a hat-trick' },
  { id: 'halo', t: 'Halo', unlock: { ach: 'clean' }, hint: 'Win with a clean sheet' },
  { id: 'star', t: 'Star', unlock: { ach: 'champs' }, hint: 'Win the top career division' },
];

export function isUnlocked(item, P) {
  const u = item.unlock; if (!u) return true;
  const a = P.ach || {}, t = P.totals || {};
  if (u.ach) return !!a[u.ach];
  if (u.achCount) return Object.keys(a).length >= u.achCount;
  if (u.wins) return (t.wins || 0) >= u.wins;
  if (u.wins3) return (t.wins3 || 0) >= u.wins3;
  if (u.goals) return (t.goals || 0) >= u.goals;
  if (u.dailies) return (t.dailies || 0) >= u.dailies;
  if (u.survival) return (t.survivalBest || 0) >= u.survival;
  return false;
}

// After a finished match (player is team 0). ctx: { mode, difficulty, size }. Returns newly unlocked achievements.
export function afterMatch(P, s, ctx) {
  P.ach = P.ach || {}; P.totals = P.totals || {};
  const t = P.totals, st = s.stats[0], [gf, ga] = s.score;
  const won = s.result.winner === 0, got = [];
  const give = id => { if (!P.ach[id]) { P.ach[id] = new Date().toISOString().slice(0, 10); got.push(id); } };
  t.goals = (t.goals || 0) + st.goals - (st.gifted || 0);
  if (won) { t.wins = (t.wins || 0) + 1; t.streak = (t.streak || 0) + 1; if (ctx.size === 3) t.wins3 = (t.wins3 || 0) + 1; else t.wins5 = (t.wins5 || 0) + 1; }
  else t.streak = 0;
  if (st.goals - (st.gifted || 0) > 0) give('first');
  if (st.goals - (st.gifted || 0) >= 3) give('hat');
  if (won && ga === 0) give('clean');
  if (st.reboundGoals > 0) give('bank');
  if (won && ctx.difficulty === 4 && ctx.mode !== 'local') give('giant');
  if (won && st.shots > 0 && st.shots === st.goals - (st.gifted || 0)) give('perfect');
  if ((t.wins3 || 0) >= 25) give('three');
  if ((t.wins5 || 0) >= 25) give('five');
  if (t.streak >= 10) give('unbeaten');
  // comeback: trailed by two at some point and won
  let a = 0, b = 0, worst = 0;
  for (const g of s.goalsLog) { if (g.team === 0) a++; else b++; worst = Math.min(worst, a - b); }
  if (won && worst <= -2) give('comeback');
  return got;
}
export function grant(P, id) { P.ach = P.ach || {}; if (P.ach[id]) return []; P.ach[id] = new Date().toISOString().slice(0, 10); return [id]; }
