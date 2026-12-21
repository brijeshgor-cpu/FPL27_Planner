// Plays the real page through real pointer events. Usage: node tests/e2e.cjs [url]   (needs Playwright)
const { chromium } = require('playwright'); const url = process.argv[2] || 'http://localhost:8123/'; const assert = require('assert');
const open = async (b, o) => { const c = await b.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, ...o }), p = await c.newPage(); p.setDefaultTimeout(6000); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type() === 'error' && p.errs.push(m.text())); await p.goto(url + '?debug'); await p.waitForFunction(() => window.WILLOW); return p; };
// dispatches pointer events inside the page, on a frame clock, timed off the ball the way a thumb would be
const bat = (p, secs, late) => p.evaluate(async ([secs, late]) => {
  const { app, input } = WILLOW, el = document.getElementById('field'), sgn = app.set.lefty ? -1 : 1, o = { calls: new Set(), ms: [] }, r = input.r, h = () => input.home, ev = (t, x, y) => el.dispatchEvent(new PointerEvent(t, { pointerId: 5, pointerType: 'touch', clientX: h().x + sgn * x * r, clientY: h().y - y * r, bubbles: true, cancelable: true }));
  ev('pointerdown', 0, 0); const end = performance.now() + secs * 1000; let last = performance.now();
  while (performance.now() < end && app.state === 'play') {
    const i = app.inn, t = i.phase === 'live' ? i.world.time : -1, s = t < 0 ? 9 : t - (i.delivery.info.creaseT - 0.13 + late); const k = Math.max(0, Math.min(1, s / 0.1));
    if (t < 0) ev('pointermove', 0, 0); else ev('pointermove', -0.8 + 1.6 * k, 0.2); o.calls.add(document.getElementById('call').textContent);
    await new Promise(q => requestAnimationFrame(q)); const n = performance.now(); o.ms.push(n - last); last = n;
  }
  ev('pointerup', 0, 0); o.ms.sort((a, b) => a - b); return { calls: [...o.calls], state: app.state, runs: app.inn.runs, balls: app.inn.balls, p50: o.ms[o.ms.length >> 1], p95: o.ms[Math.floor(o.ms.length * 0.95)] };
}, [secs, late]);
(async () => {
  const b = await chromium.launch();
  const jobs = {
    async plays() { const p = await open(b); await p.click('.go'); const r = await bat(p, 16, 0); console.log('drives', JSON.stringify(r)); assert(r.balls >= 3 && r.runs > 0); return p; },
    async out() { const p = await open(b); await p.click('.go'); await bat(p, 40, 0.5); await p.waitForSelector('#panel.over', { timeout: 15000 }); await p.click('[data-v=out]'); await p.waitForTimeout(900); assert(await p.isVisible('#skip')); await p.click('#skip'); await p.click('[data-a=again]'); await p.waitForTimeout(300); assert.equal(await p.evaluate(() => WILLOW.app.state), 'play'); assert.equal(await p.evaluate(() => JSON.parse(localStorage['willow:stats']).innings), 1); return p; },
    async pause() { const p = await open(b); await p.click('.go'); await p.waitForTimeout(400); await p.click('#pause'); const t = await p.evaluate(() => WILLOW.app.inn.world.tick); await p.waitForTimeout(400); assert.equal(await p.evaluate(() => WILLOW.app.inn.world.tick), t); await p.click('[data-a=resume]'); await p.waitForTimeout(300); assert(await p.evaluate(() => WILLOW.app.inn.world.tick) > t); return p; },
    async lefty() { const p = await open(b); await p.evaluate(() => { WILLOW.app.set.lefty = true; WILLOW.app.applySettings(); }); await p.click('.go'); const r = await bat(p, 14, 0); console.log('left', JSON.stringify(r)); assert(r.balls >= 2 && r.runs > 0); return p; },
    async screens() { const p = await open(b, { colorScheme: 'light' }); for (const s of ['how', 'stats', 'settings', 'chase', 'nets', 'menu']) { await p.evaluate(s => WILLOW.app.show(s), s); const w = await p.evaluate(() => { const q = document.getElementById('panel'); return q.scrollWidth - q.clientWidth; }); assert(w <= 0, s + ' overflows'); } await p.evaluate(() => WILLOW.app.show('nets')); await p.click('[data-a=play]'); await p.waitForTimeout(2500); assert(await p.evaluate(() => WILLOW.app.inn.rules.nets)); return p; },
    async modes() { const p = await open(b); await p.click('[data-v=daily]'); const d = () => p.evaluate(() => JSON.stringify(WILLOW.app.inn.delivery)); const a = await d(); await p.evaluate(() => WILLOW.app.again()); assert.equal(await d(), a); return p; },
  };
  const done = await Promise.allSettled(Object.entries(jobs).map(async ([k, f]) => { const p = await f(); assert.deepEqual(p.errs, [], k); return k; }));
  done.forEach((r, i) => console.log(r.status === 'fulfilled' ? 'ok  ' : 'FAIL', Object.keys(jobs)[i], r.reason?.message || '')); await b.close(); process.exit(done.some(r => r.status === 'rejected') ? 1 : 0);
})();
