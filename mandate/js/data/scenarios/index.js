// The scenario library: every pack, validated and normalised on load.
import economy from './economy.js';
import services from './services.js';
import society from './society.js';
import world from './world.js';
import politics from './politics.js';
import strikes from './strikes.js';
import media from './media.js';

const ALL = [...economy, ...services, ...society, ...world, ...politics, ...strikes, ...media];

// Normalise authoring slips (a `later` written inside fx) and catch duplicate ids or
// consequences that point at scenarios that don't exist.
const ids = new Set();
for (const e of ALL) {
  if (ids.has(e.id)) throw new Error('Duplicate scenario id ' + e.id);
  ids.add(e.id);
  for (const op of e.opts) if (op.fx && typeof op.fx === 'object' && op.fx.later) { op.later = [...(op.later || []), ...op.fx.later]; delete op.fx.later; }
}
for (const e of ALL) for (const op of e.opts) for (const L of op.later || []) if (L.ev && !ids.has(L.ev)) throw new Error(`${e.id}: consequence points at unknown scenario ${L.ev}`);

export const LIBRARY = ALL;

// Storylines: groups of scenarios joined by consequences or a shared story id.
function storylines() {
  const parent = {}; const find = x => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const join = (a, b) => { parent[find(a)] = find(b); };
  for (const e of ALL) parent[e.id] = e.id;
  const byStory = {};
  for (const e of ALL) {
    if (e.story) { if (byStory[e.story]) join(e.id, byStory[e.story]); else byStory[e.story] = e.id; }
    for (const op of e.opts) for (const L of op.later || []) if (L.ev) join(e.id, L.ev);
  }
  const groups = {};
  for (const e of ALL) (groups[find(e.id)] ||= []).push(e.id);
  return Object.values(groups).filter(g => g.length >= 2);
}
export const STORYLINE_GROUPS = storylines();
// A storyline is a named story (shared story id) or a scenario whose choices can set
// off follow-up scenarios. Groups above show how they interconnect.
export const STORYLINES = [...new Set(ALL.filter(e => !e.chain && (e.story || e.opts.some(op => op.later?.some(L => L.ev)))).map(e => e.story || e.id))];

export const LIBRARY_STATS = {
  total: ALL.length,
  playable: ALL.filter(e => !e.campaign).length,
  storylines: STORYLINES.length,
  connectedGroups: STORYLINE_GROUPS.length,
  withConsequences: ALL.filter(e => e.opts.some(op => op.later?.length)).length,
};
