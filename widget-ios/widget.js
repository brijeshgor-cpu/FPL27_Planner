// FC27 gameweek widget: points, stage, Bring It On! place and gaps, captain and the planned move, from the planner's /api/widget.
const URL_W = "https://fc27-planner.fc27-fpl.workers.dev/api/widget", PAID = 6;
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const system = ({ ground = { light: "#FFFFFF", dark: "#1F1F1F" }, well = { light: "#F4F4F4", dark: "#2C2C2C" }, ink = { light: "#1A1A1A", dark: "#EFEFEF" }, gray = { light: "#1A1A1AB3", dark: "#EFEFEFB3" }, accent = ink, muted = { light: "#1A1A1A9E", dark: "#EFEFEF8C" } } = {}) => {
  const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o }), pill = (label, color, { icon, font = 15, ...o }) => HStack({ spacing: 6, clip: "capsule", ...o }, icon ? Icon(icon, { font: 17, weight: "semibold", color }) : null, t(label, font, "semibold", { color, padding: { trailing: icon ? 4 : 0 } }));
  return { ground, well, ink, gray, accent, muted, t, second: (s, font = 15, o = {}) => t(s, font, "regular", { color: gray, ...o }),
    round: (icon, label, action, args, o) => Button({ action, args, hidden: o?.hidden }, Icon(icon, { label, font: 17, color: gray, width: 32, height: 32, ...o, hidden: undefined })),
    root: { containerBackground: { linear: [ground, ground] }, tint: accent, color: ink, lineGap: 3, padding: 4, ...FULL } }; };
const FORMATS = new Map(), formatOf = (locale, options) => { const key = locale + JSON.stringify(options); if (!FORMATS.has(key)) FORMATS.set(key, new Intl.DateTimeFormat(locale, options)); return FORMATS.get(key); };

const P = (light, dark) => ({ light, dark }), LIME = "#B8F26B", DOWN = "#FFA39B", LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const { t, second, round, muted, root: base } = system({ ground: P("#142D24", "#0B1611"), well: P("#1E4034", "#16271F"), ink: "#F4F6F5", gray: "#F4F6F5B8", accent: LIME, muted: "#F4F6F5A6" });

const ord = n => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
const sign = n => (n > 0 ? "+" + n : n < 0 ? "\u2212" + -n : "0");
const when = (ms, ctx, o = { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) => formatOf(ctx.locale, { ...o, timeZone: ctx.timeZone }).format(ms);

// Everything the families show, worked out once from the reply.
function facts(ctx) {
  const d = ctx.state.d, now = ctx.now;
  if (!d) return null;
  const me = d.me, lg = d.league, pl = d.plan, left = d.fixtures - d.played, fx = left + (left === 1 ? " match" : " matches") + " left";
  const stage = { live: "live · " + fx, progress: fx, ready: "kick-off " + (d.kickoff ? when(d.kickoff, ctx, { weekday: "short", hour: "2-digit", minute: "2-digit" }) : "soon"), finalising: "bonus to confirm", complete: "complete", upcoming: "finished" }[d.stage] || fx;
  const open = pl && pl.deadline > now, soon = open && pl.deadline - now < 864e5;
  const cap = me && me.cap ? me.cap.name + " " + (me.cap.pts == null ? "" : me.cap.pts * me.cap.mult) : "–";
  const vc = me && me.vc ? me.vc.name + " " + (me.vc.pts ?? "") : "–";
  return { d, me, lg, pl, open, soon, live: d.stage === "live", stage, gw: "GW" + d.gw,
    pts: me ? String(me.points - me.hit) : "–", hit: me && me.hit ? "after a \u2212" + me.hit + " hit" : "",
    orank: me && me.orank ? new Intl.NumberFormat(ctx.locale).format(me.orank) : "–", oup: me && me.orank && me.orankPrev ? me.orankPrev - me.orank : 0,
    place: lg ? ord(lg.rank) + " of " + lg.size : "–", up: lg ? lg.last - lg.rank : 0,
    lead: lg && lg.lead ? (lg.rank === 1 ? sign(lg.lead.gap) + " over " + lg.lead.name : -lg.lead.gap + " behind " + lg.lead.name) : "–",
    gap1: lg && lg.lead ? sign(lg.lead.gap) : "–", leadName: lg && lg.lead ? lg.lead.name : "",
    paid: lg && lg.paid ? (lg.rank <= PAID ? sign(lg.paid.gap) : sign(lg.paid.gap) + " to " + ord(PAID)) : "–",
    paidLabel: lg && lg.rank <= PAID ? "Clear of 7th" : "Gap to 6th", cap, vc,
    dl: pl ? (open ? when(pl.deadline, ctx) : "passed") : "–", dlLabel: pl ? "GW" + pl.gw + " deadline" : "Next deadline",
    plan: pl && pl.cap ? pl.cap : "–", planLabel: pl ? "GW" + pl.gw + " captain" : "Next captain",
    moves: pl && pl.moves ? pl.moves.map(m => m.out + " \u2192 " + m.in + (m.hit ? " (\u22124)" : "")) : [], movesLabel: pl ? "GW" + pl.gw + " transfer" : "Transfer" };
}

const arrow = (n, font = 17) => (n > 0 ? Icon("caret-up", { font, style: "fill", color: LIME, label: "Up " + n }) : n < 0 ? Icon("caret-down", { font, style: "fill", color: DOWN, label: "Down " + -n }) : null);
// The league as 1 dot a manager: the paid places half lit, FC27's place full with a ring.
const ladder = (F, columns, h) => Dots({ data: Array.from({ length: F.lg.size }, (_, i) => (i === F.lg.rank - 1 ? 1 : i < PAID ? 0.45 : 0)), columns, gap: 0.3, color: LIME, today: F.lg.rank - 1, maxWidth: "infinity", height: h });
const ball = font => Icon("soccer-ball", { font, style: "duotone", color: "#F4F6F5", fill: "#3FAE7D", label: "Football" });
const refresh = () => round("arrow-clockwise", "Refresh", "refresh", undefined, { frameAlign: "trailing" });

// The facts as rows: label and value. Small shows the deadline time only, larger families the date too.
function rowsOf(F, ctx, f) {
  const sm = f === "small", short = sm || f === "medium", R = [];
  if (f === "small" || f === "medium") R.push({ k: "Bring It On!", v: F.place, a: F.up });
  R.push({ k: "Overall rank", v: F.orank, a: F.oup });
  if (sm) R.push(F.soon ? { k: F.dlLabel, v: when(F.pl.deadline, ctx, { weekday: "short", hour: "2-digit", minute: "2-digit" }) } : { k: F.gw, v: F.stage[0].toUpperCase() + F.stage.slice(1) });
  R.push({ k: F.lg && F.lg.rank === 1 ? "Lead over " + F.leadName : "Gap to 1st · " + F.leadName, v: F.gap1 }, { k: F.paidLabel, v: F.paid }, { k: "Captain", v: F.cap });
  if (f !== "large" && f !== "extraWide") R.push({ k: "Vice-captain", v: F.vc });
  if (!(sm && F.soon)) R.push({ k: F.dlLabel, v: short && F.open ? when(F.pl.deadline, ctx, { weekday: "short", hour: "2-digit", minute: "2-digit" }) : F.dl });
  R.push({ k: F.planLabel, v: F.plan });
  if (F.moves.length) F.pl.moves.forEach((m, i) => R.push(sm ? { k: "Sell " + m.out, v: "Buy " + m.in } : { k: i ? "Then" : F.movesLabel, v: F.moves[i] }));
  else R.push({ k: F.movesLabel, v: F.pl && F.pl.cap ? "Roll" : "–" });
  return R;
}
const line1 = (r, h, font) => HStack({ spacing: 8, height: h, maxWidth: "infinity" }, second(r.k, font, { maxWidth: "infinity", frameAlign: "leading" }), t(r.v, font, "semibold", { layoutPriority: 1, monospacedDigit: true }), r.a ? arrow(r.a) : null);
const line2 = h => r => VStack({ align: "leading", spacing: 4, height: h, maxWidth: "infinity", frameAlign: "leading" }, t(r.v + (r.a > 0 ? " ↑" : r.a < 0 ? " ↓" : ""), 13, "semibold", { minScale: 0.8 }), second(r.k, 13, LEFT));

function homeScreen(ctx) {
  const f = ctx.family, F = facts(ctx), H = ctx.height - 40, root = { ...base, design: "rounded" };
  const empty = second("Loading", 15, LEFT);
  const pts = font => t(F ? F.pts : "–", font, "bold", { contentTransition: "numericText", accentable: true });
  if (f === "small") {
    return VStack({ ...root, align: "leading", spacing: 0 },
      HStack({ spacing: 4, height: 20 }, second(F ? F.gw + " points" : "GW points", 15, LEFT), ball(17)),
      HStack({ height: 42 }, pts(34), Spacer({ minLength: 0 })),
      F ? List({ id: "facts", spacing: 0 }, rowsOf(F, ctx, f).map(line2(36))) : VStack({ ...FULL, frameAlign: "topLeading", padding: { top: 6 } }, second("Loading", 13, LEFT)));
  }
  if (f === "medium") {
    return HStack({ ...root, spacing: 16, align: "top" },
      VStack({ align: "leading", spacing: 2, width: 104, maxHeight: "infinity", frameAlign: "topLeading" },
        second(F ? F.gw + " points" : "GW points", 15, LEFT),
        HStack({ spacing: 0 }, pts(48), Spacer({ minLength: 0 }), ball(28)),
        F ? second(F.soon ? "Deadline " + when(F.pl.deadline, ctx, { weekday: "short", hour: "2-digit", minute: "2-digit" }) : F.stage, 15, { lineLimit: 2, color: F.soon ? LIME : undefined, ...LEFT }) : empty),
      ZStack({ align: "topTrailing", ...FULL },
        F ? List({ id: "facts", spacing: 0 }, Header({ height: 32, padding: { trailing: 32 } }, t("FC27", 15, "semibold", { minScale: 0.8, ...LEFT })), rowsOf(F, ctx, f).map(line2(45)))
          : VStack({ ...FULL, frameAlign: "topLeading" }, t("FC27", 15, "semibold", { height: 32, ...LEFT })),
        refresh()));
  }
  // large, extraLarge and the iPad's extraWide
  const xl = f === "extraLarge", wide = f === "extraWide";
  const big = f !== "large", hero = HStack({ align: "top", height: big ? 94 : 76 },
    VStack({ align: "leading", spacing: 0 }, second(F ? F.gw + " points" : "GW points"), pts(48), big ? second(F ? F.stage[0].toUpperCase() + F.stage.slice(1) : "", 15) : null),
    Spacer({ minLength: 8 }),
    VStack({ align: "trailing", spacing: 2 }, HStack({ spacing: 6 }, second("Bring It On!"), ball(17)), HStack({ spacing: 4 }, F ? arrow(F.up) : null, t(F && F.lg ? ord(F.lg.rank) : "–", 28, "bold")), second(F && F.lg ? "of " + F.lg.size + (F.hit ? " · " + F.hit : "") : "")));
  const head = Header({ height: 32, padding: { trailing: 32 } }, t(F ? (big ? "Plan and gaps" : F.gw + " · " + F.stage) : "FC27", 17, "semibold", { minScale: 0.8, ...LEFT }));
  if (!F) return VStack({ ...root, spacing: 8 }, hero, empty, Spacer({ minLength: 0 }));
  const R = rowsOf(F, ctx, f), key = second("Paid places 1–" + PAID + " · you " + ord(F.lg.rank), 13, LEFT);
  const list = h => ZStack({ align: "topTrailing", ...FULL }, List({ id: "facts", spacing: 0 }, head, R.map(r => line1(r, h, 15))), refresh());
  const fit = room => { const n = Math.max(1, Math.min(R.length, Math.floor(room / 32))); return Math.floor(room / n); };
  if (wide) return HStack({ ...root, spacing: 32, align: "top" },
    VStack({ spacing: 0, maxWidth: "infinity", maxHeight: "infinity", frameAlign: "top" }, hero, Spacer({ minLength: 16 }), ladder(F, 15, 40), Spacer({ minLength: 4 }), key, Spacer({ minLength: 0 })),
    list(fit(H - 32)));
  if (!xl) return VStack({ ...root, spacing: 0 }, hero, Spacer({ minLength: 12 }), list(fit(H - 76 - 12 - 32)));
  return VStack({ ...root, spacing: 0 }, hero, Spacer({ minLength: 12 }), ladder(F, 15, 40), VStack({ padding: { top: 4 } }, key), Spacer({ minLength: 12 }), list(fit(H - 94 - 12 - 60 - 12 - 32)));
}

widget = {
  layout: 2,
  leftOut: { small: ["refresh"] },
  initialState: { d: null },
  refreshMinutes: 15,
  async load(ctx) {
    const r = await fetch(URL_W);
    if (!r.ok) throw new Error("HTTP " + r.status + " for the planner widget data: " + (await r.text()).slice(0, 200));
    const j = await r.json();
    if (!j || typeof j.gw !== "number") throw new Error("The planner sent no gameweek");
    if (j.plan && Array.isArray(j.plan.moves)) j.plan.moves = j.plan.moves.slice(0, 5);   // the planner suggests 1 to 3; the List stays small
    ctx.state.d = j;
  },
  actions: { async refresh(ctx) { await widget.load(ctx); } },
  timeline(ctx) {   // a new picture when the deadline passes, and 1 a day before it, when it turns lime
    const pl = ctx.state.d && ctx.state.d.plan, out = [];
    if (pl && pl.deadline - 864e5 > ctx.now) out.push({ at: pl.deadline - 864e5 + 1000, state: {} });
    if (pl && pl.deadline > ctx.now) out.push({ at: pl.deadline + 1000, state: {} });
    return out;
  },
  relevantNow(ctx) { const d = ctx.state.d; return !!d && (d.stage === "live" || (!!d.plan && d.plan.deadline > ctx.now && d.plan.deadline - ctx.now < 6 * 36e5)); },
  render(ctx) { return homeScreen(ctx); },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => { const F = facts(ctx); return VStack({ spacing: 0 }, Text(F ? F.gw : "GW", { font: 13, color: "secondary", lineLimit: 1 }), Text(F ? F.pts : "–", { font: 20, weight: "bold", lineLimit: 1, minScale: 0.6 })); },
    rectangular: ctx => { const F = facts(ctx); return VStack({ align: "leading", spacing: 0, maxWidth: "infinity", frameAlign: "leading" },
      Text(F ? "FC27 · " + F.gw + (F.live ? " live" : "") : "FC27 gameweek", { font: 15, weight: "semibold", lineLimit: 1 }),
      Text(F ? F.pts + " pts · " + F.place : "Loading", { font: 15, lineLimit: 1 }),
      Text(F ? (F.soon ? "Deadline " + when(F.pl.deadline, ctx, { hour: "2-digit", minute: "2-digit" }) : "Overall " + F.orank) : "", { font: 15, color: "secondary", lineLimit: 1 })); },
    inline: ctx => { const F = facts(ctx); return Text(F ? "FC27 " + F.pts + " pts · " + (F.lg ? ord(F.lg.rank) : "–") : "FC27 gameweek", { lineLimit: 1 }); },
  },
};
