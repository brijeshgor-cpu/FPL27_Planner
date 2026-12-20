// FC27 overall rank: the live overall rank and the places it moved this gameweek, from the planner's /api/widget.
const URL_W = "https://fc27-planner.fc27-fpl.workers.dev/api/widget";
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const system = ({ ground = { light: "#FFFFFF", dark: "#1F1F1F" }, well = { light: "#F4F4F4", dark: "#2C2C2C" }, ink = { light: "#1A1A1A", dark: "#EFEFEF" }, gray = { light: "#1A1A1AB3", dark: "#EFEFEFB3" }, accent = ink, muted = { light: "#1A1A1A9E", dark: "#EFEFEF8C" } } = {}) => {
  const t = (s, font, weight, o = {}) => Text(String(s), { font, weight, color: ink, lineLimit: 1, ...o });
  return { ground, well, ink, gray, accent, muted, t, second: (s, font = 15, o = {}) => t(s, font, "regular", { color: gray, ...o }),
    round: (icon, label, action, args, o) => Button({ action, args, hidden: o?.hidden }, Icon(icon, { label, font: 17, color: gray, width: 32, height: 32, ...o, hidden: undefined })),
    root: { containerBackground: { linear: [ground, ground] }, tint: accent, color: ink, lineGap: 3, padding: 4, ...FULL } }; };

const P = (light, dark) => ({ light, dark }), LIME = "#B8F26B", DOWN = "#FFA39B", LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const { t, second, round, muted, root: base } = system({ ground: P("#142D24", "#0B1611"), well: P("#1E4034", "#16271F"), ink: "#F4F6F5", gray: "#F4F6F5B8", accent: LIME, muted: "#F4F6F5A6" });
const num = (n, ctx) => new Intl.NumberFormat(ctx.locale).format(n);
const short = (n, ctx) => new Intl.NumberFormat(ctx.locale, { notation: "compact", maximumSignificantDigits: 3 }).format(n);

// Each gameweek, newest first: its rank and the places it moved. The live rank replaces the current week's, which FPL's history updates later.
function weeks(ctx) {
  const d = ctx.state.d;
  if (!d || !Array.isArray(d.hist)) return [];
  const h = d.hist.map(r => [r[0], r[1]]);
  if (d.me && d.me.orank) { const i = h.findIndex(r => r[0] === d.gw); if (i >= 0) h[i][1] = d.me.orank; else h.push([d.gw, d.me.orank]); }
  return h.map((r, i) => ({ gw: r[0], rank: r[1], ch: i && h[i - 1][1] && r[1] ? h[i - 1][1] - r[1] : null })).reverse().slice(0, 38);
}
const moved = (ch, ctx) => (ch == null ? "First gameweek" : ch > 0 ? "Up " + num(ch, ctx) : ch < 0 ? "Down " + num(-ch, ctx) : "No change");
const arrow = (ch, font = 17) => (ch > 0 ? Icon("caret-up", { font, style: "fill", color: LIME, label: "Up" }) : ch < 0 ? Icon("caret-down", { font, style: "fill", color: DOWN, label: "Down" }) : null);
const tone = ch => (ch > 0 ? LIME : ch < 0 ? DOWN : undefined);
const ball = font => Icon("soccer-ball", { font, style: "duotone", color: "#F4F6F5", fill: "#3FAE7D", label: "Football" });
const refresh = () => round("arrow-clockwise", "Refresh", "refresh", undefined, { frameAlign: "trailing" });
const sofar = d => (["live", "progress", "ready", "finalising"].includes(d.stage) ? " so far" : "");

// 1 gameweek: its number and moves, then its rank.
const row2 = (ctx, h) => w => VStack({ align: "leading", spacing: 4, height: h, maxWidth: "infinity", frameAlign: "leading" },
  t("GW" + w.gw + " · " + num(w.rank, ctx), 13, "semibold", { monospacedDigit: true, minScale: 0.8 }), t(moved(w.ch, ctx), 13, "regular", { color: tone(w.ch) || muted, monospacedDigit: true, minScale: 0.8 }));
const row1 = (ctx, h) => w => HStack({ spacing: 8, height: h, maxWidth: "infinity" }, t("GW" + w.gw, 15, "semibold", { width: 52, frameAlign: "leading" }),
  t(num(w.rank, ctx), 15, "regular", { monospacedDigit: true, maxWidth: "infinity", frameAlign: "leading" }),
  t(moved(w.ch, ctx), 15, "semibold", { color: tone(w.ch), monospacedDigit: true, fixedSize: true }), arrow(w.ch));

function homeScreen(ctx) {
  const f = ctx.family, d = ctx.state.d, W = weeks(ctx), now = W[0], H = ctx.height - 40, root = { ...base, design: "rounded" };
  const rank = (font, o = {}) => t(now ? num(now.rank, ctx) : "–", font, "bold", { contentTransition: "numericText", accentable: true, minScale: 0.6, ...o });
  const change = font => HStack({ spacing: 4 }, t(now ? moved(now.ch, ctx) + (now.ch ? " places" : "") : "Loading", font, "semibold", { color: now ? tone(now.ch) : undefined, minScale: 0.8 }), now ? arrow(now.ch) : null, Spacer({ minLength: 0 }));
  const when = now ? "in GW" + now.gw + sofar(d) : "", topTxt = d && d.me && d.me.top ? "Top " + d.me.top + "% of managers" : "";
  if (f === "small") {
    return VStack({ ...root, align: "leading", spacing: 0 },
      HStack({ spacing: 4, height: 20 }, second("Overall rank", 15, LEFT), ball(17)),
      HStack({ height: 36 }, rank(28), Spacer({ minLength: 0 })),
      W.length ? List({ id: "weeks", spacing: 0 }, W.map(row2(ctx, 42))) : VStack({ ...FULL, frameAlign: "topLeading" }, second("Loading", 13, LEFT)));
  }
  const hero = (big) => VStack({ align: "leading", spacing: 2, maxWidth: "infinity", frameAlign: "topLeading", height: big ? 150 : undefined },
    second("Overall rank", 15, LEFT), rank(big ? 48 : 34), change(big ? 17 : 15),
    VStack({ align: "leading", spacing: 6, padding: { top: 4 } }, second(when, big ? 15 : 13, LEFT), big ? second(topTxt, 15, LEFT) : null), big ? Spacer({ minLength: 0 }) : null);
  const list = (rowH, mk, title, font, all) => { const past = all ? W : W.slice(1); return  ZStack({ align: "topTrailing", ...FULL },
    past.length ? List({ id: "weeks", spacing: 0 }, Header({ height: 32, padding: { trailing: 32 } }, t(title, font, "semibold", { minScale: 0.8, ...LEFT })), past.map(mk(ctx, rowH)))
      : VStack({ ...FULL, frameAlign: "topLeading" }, t(title, font, "semibold", { height: 32, ...LEFT }), second("No earlier gameweek", 13, LEFT)),
    refresh()); };
  const past = W.slice(1);
  const fit = room => { const n = Math.max(1, Math.min(past.length || 1, Math.floor(room / 34))); return Math.floor(room / n); };
  if (f === "medium") return HStack({ ...root, spacing: 16, align: "top" }, VStack({ width: 140, maxHeight: "infinity", frameAlign: "topLeading" }, hero(false)),
    W.length ? List({ id: "weeks", spacing: 0 }, W.map(row2(ctx, 45))) : VStack({ ...FULL, frameAlign: "topLeading" }, second("Loading", 13, LEFT)));
  // A bar for each gameweek's move: up in lime above the line, down below it.
  const bars = h => Chart({ type: "bar", data: W.slice().reverse().filter(w => w.ch != null).map(w => ({ x: "GW" + w.gw, y: w.ch, color: w.ch >= 0 ? LIME : DOWN })), yAxis: false, axisColor: muted, barRadius: 3, height: h, maxWidth: "infinity" });
  const chart = h => VStack({ align: "leading", spacing: 4 }, second("Places moved each gameweek", 13, LEFT), bars(h));
  if (f === "extraWide") return HStack({ ...root, spacing: 32, align: "top" },
    VStack({ spacing: 0, maxWidth: "infinity", maxHeight: "infinity", frameAlign: "top" }, hero(true), Spacer({ minLength: 16 }), chart(H - 150 - 16 - 20)),
    list(fit(H - 32), row1, "Earlier gameweeks", 17));
  const top = 120;
  if (f === "large") return VStack({ ...root, spacing: 0 }, hero(true), Spacer({ minLength: 12 }), list(fit(H - 150 - 12 - 32), row1, "Earlier gameweeks", 17));
  const ch = 120;
  return VStack({ ...root, spacing: 0 }, hero(true), Spacer({ minLength: 16 }), chart(ch), Spacer({ minLength: 16 }), list(fit(H - 150 - 16 - ch - 20 - 16 - 32), row1, "Earlier gameweeks", 17));
}

widget = {
  layout: 2,
  leftOut: { small: ["refresh"], medium: ["refresh"] },
  initialState: { d: null },
  refreshMinutes: 15,
  async load(ctx) {
    const r = await fetch(URL_W);
    if (!r.ok) throw new Error("HTTP " + r.status + " for the planner widget data: " + (await r.text()).slice(0, 200));
    const j = await r.json();
    if (!j || typeof j.gw !== "number") throw new Error("The planner sent no gameweek");
    ctx.state.d = { gw: j.gw, stage: j.stage, me: j.me ? { orank: j.me.orank, top: j.me.top } : null, hist: Array.isArray(j.hist) ? j.hist.slice(-38) : [] };
  },
  actions: { async refresh(ctx) { await widget.load(ctx); } },
  relevantNow(ctx) { const d = ctx.state.d; return !!d && d.stage === "live"; },
  render(ctx) { return homeScreen(ctx); },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => { const w = weeks(ctx)[0]; return VStack({ spacing: 0 }, Text("Rank", { font: 13, color: "secondary", lineLimit: 1 }), Text(w ? short(w.rank, ctx) : "–", { font: 20, weight: "bold", lineLimit: 1, minScale: 0.6 })); },
    rectangular: ctx => { const w = weeks(ctx)[0]; return VStack({ align: "leading", spacing: 0, maxWidth: "infinity", frameAlign: "leading" },
      Text("Overall rank", { font: 15, weight: "semibold", lineLimit: 1 }),
      Text(w ? num(w.rank, ctx) : "Loading", { font: 15, lineLimit: 1, minScale: 0.6 }),
      Text(w ? moved(w.ch, ctx) + " in GW" + w.gw : "", { font: 15, color: "secondary", lineLimit: 1 })); },
    inline: ctx => { const w = weeks(ctx)[0]; return Text(w ? "Rank " + num(w.rank, ctx) + (w.ch ? (w.ch > 0 ? " ↑" : " ↓") + short(Math.abs(w.ch), ctx) : "") : "Overall rank", { lineLimit: 1 }); },
  },
};
