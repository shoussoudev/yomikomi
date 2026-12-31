// The phone's word training, in a phone-sized browser. Needs the site on http://localhost:8137 (npm start).
import { createRequire } from 'node:module'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const { chromium, devices } = createRequire('/opt/npm-tools/node_modules/x.js')('playwright'), OUT = process.env.SHOTS || '/tmp';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome' }), phone = { ...devices['Pixel 7'], permissions: ['notifications'] }, URL = 'http://localhost:8137/train/';
const ctx = await b.newContext(phone), pg = await ctx.newPage(), errs = [], asked = []; pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => m.type() === 'error' && errs.push(m.text())); ctx.on('request', (r) => asked.push(r.url()));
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
assert.deepEqual(errs.filter((e) => !/ERR_INTERNET_DISCONNECTED/.test(e)), []); await b.close(); console.log('train ok');
