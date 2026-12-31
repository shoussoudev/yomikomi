// The phone's word training, in a phone-sized browser. Needs the site on http://localhost:8137 (npm start).
import { createRequire } from 'node:module'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const { chromium, devices } = createRequire('/opt/npm-tools/node_modules/x.js')('playwright'), OUT = process.env.SHOTS || '/tmp';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), phone = { ...devices['Pixel 7'], permissions: ['notifications'] }, URL = 'http://localhost:8137/train/';
const ctx = await b.newContext(phone), pg = await ctx.newPage(), errs = [], asked = []; pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => m.type() === 'error' && errs.push(m.text() + ' ' + m.location().url)); ctx.on('request', (r) => asked.push(r.url()));
const shot = (n) => pg.screenshot({ path: `${OUT}/t${n}.png` }), page = () => pg.textContent('.page'), tap = (t) => pg.tap(`.row >> text=${t}`);
await pg.goto(URL); await pg.waitForSelector('text=/Choose up to 3 games/'); await shot('1-start');
await tap('/^What do you already know/'); await pg.waitForSelector('text=Quick check'); await pg.selectOption('select[aria-label="JLPT level"]', '5'); await pg.goBack(); await pg.waitForSelector('.brand'); // the phone's back button
await tap('/^Choose games/'); await pg.tap('.pick >> text=/らんま/'); await pg.tap('.pick >> text=/クロノ/'); await shot('2-pick'); await pg.tap('.back'); await pg.waitForSelector('.deck'); assert.equal(await pg.locator('.deck').count(), 2); assert.match(await page(), /words in common/); await shot('3-home');
await pg.selectOption('select[aria-label="New words a day"]', '5'); await tap('/^Learn 5 new/'); await pg.waitForSelector('.card'); await shot('4-lesson');
for (let i = 1; i <= 5; i++) { await pg.waitForSelector(`text=New word ${i} of 5`); await tap('Next'); }
await pg.waitForSelector('text=1 of 5'); await shot('5-ask'); await pg.tap('.card'); await pg.waitForSelector('.mean'); await shot('6-answer');
const box = await pg.locator('.pair .row').first().boundingBox(), view = pg.viewportSize(); assert(box.y > view.height * 0.7 && box.y + box.height <= view.height, 'answers are at the bottom, on screen'); assert(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing is cut off');
await tap('/^Not yet/'); for (let i = 0; i < 5; i++) { await pg.tap('.card'); await tap('/^I knew it/'); } await pg.waitForSelector('text=/5 new words/'); await tap('Continue'); await pg.waitForSelector("text=/Today's 5 are done/");
// no emulator, no games, no Claude
assert(!asked.some((u) => /cores\/|core\.js|app\.js|anthropic|demo\//.test(u)), 'only what training needs is loaded');
// offline: open again and review
await pg.evaluate(() => navigator.serviceWorker.ready); await pg.reload(); await pg.waitForSelector('.deck'); await pg.waitForTimeout(800);
const due = () => pg.evaluate(() => new Promise((ok) => { const r = indexedDB.open('yomikomi'); r.onsuccess = () => { const t = r.result.transaction('srs', 'readwrite'), o = t.objectStore('srs'), g = o.getAll(); g.onsuccess = () => { for (const c of g.result) o.put({ ...c, due: 1 }); }; t.oncomplete = () => { r.result.close(); ok(); }; }; }));
await due(); await ctx.setOffline(true); await pg.reload(); await pg.waitForSelector('text=/^Review 5 words/'); assert.equal(await pg.locator('.deck').count(), 2); await tap('/^Review 5 words/'); await pg.tap('.card'); await tap('/^I knew it/'); await pg.waitForSelector('text=2 of 5'); await pg.goBack(); await pg.waitForSelector('text=/^Review 4 words/'); await ctx.setOffline(false);
// to another device: the latest answer of each word wins, both ways
await tap('/^Other devices/'); const [d] = await Promise.all([pg.waitForEvent('download'), tap('/^Export my progress/')]); await d.saveAs('/tmp/words.yomikomi'); await pg.goBack(); await pg.waitForSelector('.brand');
const mac = await (await b.newContext({ viewport: { width: 1180, height: 860 } })).newPage(); mac.on('pageerror', (e) => errs.push(e.message)); const file = (f) => ({ name: 'w.yomikomi', mimeType: 'application/octet-stream', buffer: fs.readFileSync(f) });
await mac.goto('http://localhost:8137/'); await mac.waitForSelector('.home'); await mac.setInputFiles('#restore', file('/tmp/words.yomikomi')); await mac.waitForSelector('text=/5 words in training/'); await mac.click('.row >> text=/^Restore/'); await mac.waitForSelector('text=4 reviews waiting'); await mac.click('.row >> text=/^Word training/'); await mac.waitForSelector('.deck'); assert.equal(await mac.locator('.deck').count(), 2); assert.match(await mac.textContent('.page'), /On your phone, open the training page/);
await mac.click('.row >> text=/^Review 4 words/'); await mac.click('.row >> text=/^Show the answer/'); await mac.click('.row >> text=/^I knew it/'); await mac.click('.back'); await mac.click('.back'); await mac.click('.row >> text=/^Backup/'); const [m] = await Promise.all([mac.waitForEvent('download'), mac.click('.row >> text=/^Export a backup/')]); await m.saveAs('/tmp/mac.yomikomi');
await pg.setInputFiles('#restore', file('/tmp/mac.yomikomi')); await pg.waitForSelector('text=/^1 word brought over/'); await pg.waitForSelector('text=/^Review 3 words/');
// the reminder a sleeping phone shows
await due(); await pg.evaluate(() => { document.dispatchEvent(new Event('x')); }); const other = await ctx.newPage(); await other.goto('about:blank'); await other.bringToFront();
await pg.evaluate(async () => { const r = await navigator.serviceWorker.ready; Object.defineProperty(Date.prototype, 'getHours', { value: () => 12 }); r.active.postMessage('remind'); }); await pg.waitForTimeout(700);
const notes = await pg.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => n.body)); { const h = new Date().getHours(); assert.deepEqual(notes, h >= 8 && h < 22 ? ['5 words are ready for review'] : [], 'a reminder by day, none at night'); }
// playing on the phone as well: opens inside the same app and shares the words
await other.close(); await pg.bringToFront(); await tap('/^Play the games too/'); await shot('7-play'); await pg.goBack(); await pg.waitForSelector('.brand'); await tap('/^Play the games too/'); await tap('/^Add it to this app/');
await pg.waitForSelector('.home'); await pg.waitForSelector('text=/5 reviews waiting/'); await pg.waitForTimeout(400); await shot('8-full');
const fills = async () => { const r = await pg.evaluate(() => { const b = document.querySelector('#stage').getBoundingClientRect(); return [b.left, b.top, innerWidth - b.right, innerHeight - b.bottom]; }); assert(r.every((x) => x > -3), 'nothing is cut off: ' + r); return r; }; const gap = await fills(); assert(gap[0] < 12 && gap[1] < 12, 'uses the whole screen: ' + gap);
await tap('/^Word training/'); await pg.waitForSelector('.deck'); await tap('/^Change games/'); await pg.waitForSelector('.pick'); await pg.goBack(); await pg.waitForSelector('.deck'); await pg.goBack(); await pg.waitForSelector('.home');
await pg.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration('./'); while (!r.active || r.active.state !== 'activated') await new Promise((ok) => setTimeout(ok, 100)); }); await pg.reload(); await pg.waitForSelector('.home'); await ctx.setOffline(true); await pg.reload(); // the player offline
await tap('/^Try the demo/'); await pg.waitForFunction(() => yomi.core && yomi.past.length > 0, null, { timeout: 25000 }); await pg.waitForTimeout(300); await shot('9-game');
{ // sliding on the directions, and a diagonal
  const b = await pg.locator('.dpad').boundingBox(), go = async (type, x, y) => { await pg.evaluate(([type, x, y]) => document.querySelector('.dpad').dispatchEvent(new PointerEvent(type, { pointerId: 1, clientX: x, clientY: y, bubbles: true, cancelable: true })), [type, b.x + b.width * x, b.y + b.height * y]); return pg.evaluate(() => [...document.querySelectorAll('.dpad .down')].map((n) => n.dataset.b).sort().join()); };
  await pg.evaluate(() => { document.querySelector('.dpad').setPointerCapture = () => {}; });
  assert.deepEqual([await go('pointerdown', 0.1, 0.5), await go('pointermove', 0.9, 0.5), await go('pointermove', 0.9, 0.9), await go('pointerup', 0.9, 0.9)], ['left', 'right', 'down,right', '']);
}
await pg.tap('[data-do=step]'); await pg.waitForSelector('#panel:not([hidden]) .jp'); await pg.waitForTimeout(300); await shot('10-help'); await pg.tap('#panel .foot button'); await pg.goBack(); await pg.waitForSelector('#panel', { state: 'hidden' }); assert(await pg.evaluate(() => !document.querySelector('#overlay').classList.contains('on')), 'back closes the help first');
await pg.goBack(); await pg.waitForSelector('text=/^Continue/'); await shot('11-menu'); await pg.goBack(); await pg.waitForFunction(() => !document.querySelector('#overlay').classList.contains('on'));
await pg.setViewportSize({ width: 839, height: 412 }); await pg.waitForTimeout(500); await fills(); await shot('12-sideways'); await pg.tap('[data-do=step]'); await pg.waitForTimeout(500); await shot('13-sideways-help'); await pg.setViewportSize({ width: 412, height: 839 });
await ctx.setOffline(false); await pg.goto(URL); await tap('/^Play games/'); await pg.waitForSelector('.home');
assert.deepEqual(errs.filter((e) => !/ERR_INTERNET_DISCONNECTED/.test(e)), []); await b.close(); console.log('train ok');
