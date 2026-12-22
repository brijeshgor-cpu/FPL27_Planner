// Runs the real app in Chromium. Usage: node test/e2e.cjs [security|layout]   (AXE=path/to/axe.min.js adds the accessibility scan)
const { chromium } = require('playwright'); const { spawn } = require('child_process'); const assert = require('assert'); const fs = require('fs'); const path = require('path'); const os = require('os');
const PART = process.argv[2] || 'all', PORT = PART === 'layout' ? 8124 : 8123, URL_ = `http://localhost:${PORT}/`, PW = 'purple kettle orbit lantern', SECRET = 'Zanzibar Mutual', XSS = '<img src=x onerror="window.pwned=1"><script>window.pwned=1</script>';
let passed = 0, failed = 0;
const step = async (name, fn) => { try { await fn(); passed++; console.log('ok   ', name); } catch (e) { failed++; console.log('FAIL ', name, '\n      ', e.stack.split('\n').slice(0, 4).join('\n       ')); } };
const profile = () => fs.mkdtempSync(path.join(os.tmpdir(), 'la-'));

(async () => {
  const server = spawn('node', [path.join(__dirname, 'serve.js'), PORT]); await new Promise(r => server.stdout.once('data', r));
  const logs = [], reqs = [], errors = [], dirs = [];
  const device = async (opts = {}) => {
    const dir = profile(); dirs.push(dir);
    const c = await chromium.launchPersistentContext(dir, { viewport: { width: 390, height: 844 }, locale: 'en-GB', acceptDownloads: true, ...opts });
    c.setDefaultTimeout(8000); c.on('request', r => reqs.push(r.url())); c.dir = dir;
    c.on('page', watch); c.pages().forEach(watch); return c;
  };
  function watch(p) { p.on('console', m => { logs.push(m.text()); if (m.type() === 'error') errors.push(m.text()); }); p.on('pageerror', e => errors.push(e.message)); }
  const go = async (p, hash) => { await p.evaluate(h => { location.hash = h; }, hash); await p.waitForTimeout(60); };
  const unlock = async (p, pw = PW) => { await p.fill('#pw', pw); await p.getByRole('button', { name: 'Unlock', exact: true }).click(); };
  if (PART !== 'layout') {
  const a = await device(); const p = a.pages()[0]; let file;

  await step('creates a vault; weak and mismatched passwords are refused', async () => {
    await p.goto(URL_); await p.getByRole('button', { name: 'Create my vault' }).click();
    const make = () => p.getByRole('button', { name: 'Create vault' }).click();
    await p.fill('#new1', 'short'); await make(); assert.match(await p.locator('.err').innerText(), /12 characters/);
    await p.fill('#new1', PW); await p.fill('#new2', PW + 'x'); await make(); assert.match(await p.locator('.err').innerText(), /match/);
    await p.fill('#new2', PW); await make(); assert.match(await p.locator('.err').innerText(), /recovered/);
    await p.check('#agree'); await make(); await p.getByText('Your vault is ready.').waitFor();
  });
  await step('adds a record with a custom field, and hostile text stays text', async () => {
    await go(p, 'new-insurance'); await p.fill('#title', XSS); await p.getByLabel('Premium', { exact: true }).fill('728'); await p.getByLabel('Provider').fill(SECRET);
    await p.getByRole('button', { name: 'Add a field' }).click(); const d = p.locator('dialog'); await d.getByLabel('Name').fill('Named driver'); await d.getByRole('button', { name: 'Add field' }).click();
    await p.getByLabel('Named driver').fill('Quillon Testperson'); await p.fill('#notes', XSS);
    await p.getByRole('button', { name: 'Save' }).click(); await p.locator('.detail').waitFor();
    assert.equal(await p.locator('h1').innerText(), XSS); assert.equal(await p.evaluate(() => window.pwned), undefined); assert.equal(await p.locator('main img, main script').count(), 0);
  });
  await step('validation stops a bad amount and points at the field', async () => {
    await p.getByRole('button', { name: /^Premium/ }).click(); await p.locator('dialog input').first().fill('lots'); await p.locator('dialog').getByRole('button', { name: 'Save' }).click();
    assert.match(await p.locator('dialog .err').first().innerText(), /amount/); await p.keyboard.press('Escape');
  });
  await step('a quick change is kept in history, and Undo restores it', async () => {
    const change = async v => { await p.getByRole('button', { name: /^Premium/ }).click(); await p.locator('dialog input').first().fill(v); await p.locator('dialog').getByRole('button', { name: 'Save' }).click(); await p.locator('.toast').waitFor(); };
    await change('680'); assert.match(await p.locator('.hist').innerText(), /−£48 \(−6\.6%\)/);
    await p.getByRole('button', { name: 'Undo' }).click(); await p.waitForTimeout(100); assert.equal(await p.locator('.hist').count(), 0);
    await change('680');
  });
  await step('every value in IndexedDB is ciphertext, with no key or password', async () => {
    const raw = await p.evaluate(async () => {
      const db = await new Promise(r => { const q = indexedDB.open('lifeatlas'); q.onsuccess = () => r(q.result); });
      const all = s => new Promise(r => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => r(q.result); });
      const items = await all('items'), meta = await all('meta'); db.close();
      return { text: JSON.stringify(meta) + items.map(i => JSON.stringify(Object.keys(i)) + i.id + new TextDecoder('latin1').decode(i.ct)).join(), keys: items.map(i => Object.keys(i).sort().join()), ls: JSON.stringify(localStorage) + JSON.stringify(sessionStorage) };
    });
    assert.ok(raw.keys.length >= 2 && raw.keys.every(k => k === 'ct,id,iv,v'));
    for (const s of [SECRET, 'Premium', 'Quillon Testperson', 'onerror', PW, '68000']) assert.ok(!(raw.text + raw.ls).includes(s), s);
  });
  await step('wrong passwords fail, then slow down; amounts are gone from the page', async () => {
    await go(p, 'preferences'); await p.getByRole('button', { name: 'Lock now' }).click(); await p.locator('#pw').waitFor();
    const html = await p.content(); for (const s of [SECRET, '680', 'Quillon Testperson']) assert.ok(!html.includes(s), s);
    assert.equal(await p.title(), 'LifeAtlas');
    for (let i = 0; i < 3; i++) { await unlock(p, 'wrong wrong wrong'); await p.locator('.err:not(:empty)').waitFor(); await p.waitForTimeout(50); }
    assert.match(await p.locator('.err').innerText(), /Too many attempts/); assert.ok(await p.getByRole('button', { name: 'Unlock', exact: true }).isDisabled());
    await p.reload(); await p.getByText('Too many attempts').waitFor(); await p.waitForTimeout(5300); await unlock(p); await p.locator('nav').waitFor();
  });
  await step('a reload always comes back locked', async () => { await p.reload(); await p.locator('#pw').waitFor(); await unlock(p); await p.locator('nav').waitFor(); });
  await step('an unfinished edit survives a lock, encrypted, and can be discarded for good', async () => {
    await go(p, 'new-energy'); await p.getByLabel('Supplier').fill('Quicksand Power'); await p.locator('body').waitFor(); await p.waitForTimeout(500);
    await p.reload(); await unlock(p); await go(p, 'overview'); await p.getByRole('button', { name: 'Continue' }).click(); assert.equal(await p.getByLabel('Supplier').inputValue(), 'Quicksand Power');
    await p.getByRole('button', { name: 'Cancel' }).click(); await p.waitForTimeout(900); await p.reload(); await unlock(p); await go(p, 'overview'); await p.locator('.overview').waitFor(); assert.equal(await p.getByRole('button', { name: 'Continue' }).count(), 0);
  });
  await step('locking in one tab locks the others', async () => {
    const q = await a.newPage(); await q.goto(URL_); await unlock(q); await q.locator('nav').waitFor(); await go(q, 'preferences'); await q.getByRole('button', { name: 'Lock now' }).click(); await p.bringToFront(); await p.locator('#pw').waitFor(); await q.close(); await unlock(p); await p.locator('nav').waitFor();
  });
  await step('privacy mode masks amounts; one can be revealed', async () => {
    await go(p, 'overview'); await p.getByRole('button', { name: 'Hide amounts' }).click(); await p.locator('.reveal').first().waitFor(); assert.ok(!/£\d/.test(await p.locator('main').innerText()));
    await p.locator('.figure').click(); assert.match(await p.locator('.figure').innerText(), /£57/); await p.getByRole('button', { name: 'Show amounts' }).click();
  });
  await step('saves an encrypted backup', async () => {
    await go(p, 'preferences'); const [d] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Save', exact: true }).click()]);
    file = path.join(a.dir, 'b.lifeatlas'); await d.saveAs(file); const t = fs.readFileSync(file, 'utf8'); assert.ok(!t.includes(SECRET) && t.includes('AES-256-GCM'));
  });
  await step('restores that backup on a second device, after a preview', async () => {
    const b = await device(), q = b.pages()[0]; await q.goto(URL_); await q.getByRole('button', { name: 'Restore from a backup' }).click(); await q.setInputFiles('#bf', file);
    await q.fill('#bp', 'not the password'); await q.getByRole('button', { name: 'Check backup' }).click(); await q.getByText('doesn’t open this backup').waitFor();
    await q.fill('#bp', PW); await q.getByRole('button', { name: 'Check backup' }).click(); await q.getByRole('button', { name: 'Restore', exact: true }).click(); await q.locator('nav').waitFor();
    await go(q, 'search'); await q.fill('#q', 'zanzibar'); await q.locator('.row').first().waitFor(); await q.reload(); await unlock(q); await q.locator('nav').waitFor(); await b.close();
  });
  await step('password change: only the new one works', async () => {
    await p.getByRole('button', { name: 'Change', exact: true }).click(); await p.fill('#po', PW); await p.fill('#pn', PW + ' two'); await p.fill('#pc', PW + ' two'); await p.getByRole('button', { name: 'Change password' }).click(); await p.getByText('Password changed').waitFor();
    await p.reload(); await unlock(p); await p.getByText('didn’t work').waitFor(); await unlock(p, PW + ' two'); await p.locator('nav').waitFor();
  });
  await step('works offline', async () => {
    await p.evaluate(() => navigator.serviceWorker.ready); await p.reload(); await p.waitForTimeout(300); server.kill(); await a.setOffline(true); await p.reload(); await unlock(p, PW + ' two'); await p.locator('nav').waitFor(); await a.setOffline(false);
    const cached = await p.evaluate(async () => { const o = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) o.push(new URL(r.url).pathname); return o; });
    assert.ok(cached.length > 20 && cached.every(x => /^\/($|index|manifest|css|js|icons)/.test(x)));
  });
  await step('locks itself after 3 unused minutes', async () => {
    await p.evaluate(() => { const n = Date.now; Date.now = () => n() + 181_000; }); await p.locator('#pw').waitFor({ timeout: 6000 });
  });
  await step('nothing readable on disk in the browser profile', async () => {
    await a.close(); const bad = [];
    const walk = d => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const x = path.join(d, f.name); if (f.isDirectory()) walk(x); else if (f.isFile()) { const b = fs.readFileSync(x); for (const s of [SECRET, 'Quillon Testperson', 'Quicksand', PW]) if (b.includes(s) || b.includes(Buffer.from(s, 'utf16le'))) bad.push(`${s} in ${path.relative(a.dir, x)}`); } } };
    walk(a.dir); assert.deepEqual(bad, []);
  });

  }
  if (PART !== 'security') {
  server.kill(); await new Promise(r => setTimeout(r, 200));
  const server2 = spawn('node', [path.join(__dirname, 'serve.js'), PORT]); await new Promise(r => server2.stdout.once('data', r));
  const b = await chromium.launch();
  await Promise.all([['phone', 390, 844], ['small phone', 320, 640], ['landscape', 844, 390], ['tablet', 820, 1180], ['desktop', 1360, 900]].flatMap(([n, width, height]) => ['light', 'dark'].map(colorScheme => step(`layout and accessibility: ${n}, ${colorScheme}`, async () => {
    const c = await b.newContext({ viewport: { width, height }, colorScheme, bypassCSP: true, reducedMotion: 'reduce' }), q = await c.newPage(); watch(q); q.on('request', r => reqs.push(r.url())); await q.goto(URL_);
    const probs = [], scan = async s => { const over = await q.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 0) probs.push(`${s}: ${over}px sideways`); if (process.env.AXE) { await q.addScriptTag({ path: process.env.AXE }); probs.push(...await q.evaluate(s => axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }).then(r => r.violations.map(v => `${s}: ${v.id} ${v.nodes[0].target} (${v.nodes.length})`)), s)); } };
    await scan('welcome'); await q.getByText('Look around').click(); await q.locator('.overview').waitFor();
    for (const s of ['overview', 'life', 'add', 'timeline', 'insights', 'search', 'preferences', 'new-vehicle', 'new-custom']) { await go(q, s); await scan(s); }
    await go(q, 'life'); await q.locator('.row', { hasText: 'Car insurance' }).click(); await q.locator('.detail').waitFor(); await scan('record'); await q.getByRole('button', { name: /^Premium/ }).click(); await scan('quick edit'); await c.close(); assert.deepEqual(probs, []);
  }))));
  await b.close(); server2.kill();
  }
  server.kill();
  await step('no request left this origin', () => assert.deepEqual([...new Set(reqs.filter(u => !u.startsWith(URL_) && !u.startsWith('blob:' + URL_)))], []));
  await step('nothing private in the logs, and no script or CSP errors', () => { for (const s of [SECRET, PW, 'Quillon Testperson']) assert.ok(!logs.join().includes(s)); assert.deepEqual(errors, []); });
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
  console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
})();
