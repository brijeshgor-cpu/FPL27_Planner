// Scenario authoring helpers. A scenario is plain data plus optional functions for
// eligibility (cond), weighting (w) and consequence probabilities (later[].p).
//
// ev(id, cat, min, title, text, opts, extra)
//   cat: category label. min: the advising minister's role.
//   extra: { bg, w, cond, cd (cooldown months), once, chain (only reached as a consequence),
//            story (storyline id), recur, say: [advice text per option] }
// o(label, fx, extra)
//   fx: effects (see js/engine/events.js applyFx) or a function (s, ctx) => effects.
//   extra: { tags, lean, vote (controversy 0..1), fail (effects if defeated), later, out, news, hint, risk, act }
// later: [{ ev: id, in: [min, max] months, p: number | (s, ctx) => probability, averted: headline }]
//        [{ fx: effects, in, p, note, news }]
export const ev = (id, cat, min, title, text, opts, extra = {}) => ({ id, cat, min, title, text, opts, ...extra });
export const o = (label, fx, extra = {}) => ({ label, fx, ...extra });
export const P = (base, f) => s => Math.max(0, Math.min(1, base + f(s)));
