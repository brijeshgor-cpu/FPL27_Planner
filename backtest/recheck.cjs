// Deadline re-check (owner, GW15): opens the deployed site headless and compares the GW engine's current advice with the
// plan saved before the deadline (the same planDiff() as Home's checklist). Prints a short report: what changed and why,
// the current decision (captain, XI changes, transfer, chips) and any red or amber warnings. It only reads: no owner key,
// so it never saves advice or changes anything.
//   node backtest/recheck.cjs [--json]
// Exit code 0 always when the site loads (the report says whether anything changed); 2 when the site can't be read.
const { chromium } = require("playwright");
try { const { EnvHttpProxyAgent, setGlobalDispatcher } = require("undici"); setGlobalDispatcher(new EnvHttpProxyAgent()); } catch (e) { /* no proxy */ }
const SITE = process.env.FC27_SITE || "https://fc27-planner.fc27-fpl.workers.dev/";
(async () => {
  const b = await chromium.launch();
  try {
    const p = await (await b.newContext()).newPage();
    await p.goto(SITE + "?debug#gameweek-decision", { waitUntil: "domcontentloaded" });
    await p.waitForFunction(() => window.FC27 && document.querySelector("#app section.view"), null, { timeout: 90000 });
    const r = await p.evaluate(async () => {
      const e = await FC27.engine(), d = await FC27.recheck(), info = FC27.gwInfo();
      return { gw: info.next, model: FC27.minModel(), diff: d, adv: e ? e.adv : [], deadline: (FC27.D.events.find((x) => x.id === info.next) || {}).deadline };
    });
    if (process.argv.includes("--json")) { console.log(JSON.stringify(r, null, 1)); return; }
    const when = (t) => new Date(t).toLocaleString("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    const L = [];
    L.push(`FC27 deadline re-check: GW${r.gw}, deadline ${r.deadline ? when(r.deadline) : "?"} (UK). Minutes model: ${r.model}.`);
    if (!r.diff) L.push("No saved plan for this gameweek, so nothing to compare with. Current advice below.");
    else if (!r.diff.items.length) L.push(`NO CHANGES since the plan saved ${when(r.diff.at)}: captain, XI, transfers, bench and chips are the same, and no flags changed.`);
    else { L.push(`${r.diff.items.length} CHANGE(S) since the plan saved ${when(r.diff.at)}:`); r.diff.items.forEach((x) => L.push(`- [${x.k === "bad" ? "ACT" : x.k === "info" ? "info" : "check"}] ${x.t}: ${x.d}`)); }
    const pick = (sec) => r.adv.filter((x) => x.sec === sec);
    const cap = pick("cap")[0], xi = pick("xi")[0], buy = pick("buy").find((x) => /^Sell|^Roll|^Keep|transfer/i.test(x.t)), chip = pick("chip").find((x) => x.k === "warn");
    L.push("Current plan:");
    if (cap) L.push(`- Captain: ${cap.t}`);
    if (xi) L.push(`- XI: ${xi.t}`);
    if (buy) L.push(`- Transfers: ${buy.t}`);
    L.push(`- Chips: ${chip ? chip.t : "none this week"}`);
    const warn = r.adv.filter((x) => (x.k === "bad" || x.k === "warn") && ["risk", "bench"].includes(x.sec));
    if (warn.length) { L.push("Warnings:"); warn.forEach((x) => L.push(`- ${x.t}`)); }
    console.log(L.join("\n"));
  } catch (e) { console.log("FC27 deadline re-check failed: the site could not be read (" + e.message.split("\n")[0] + ")."); process.exitCode = 2; }
  finally { await b.close(); }
})();
