// Run a web server on :8137 first (npm start). Uses a fake Claude answer: no API credit is spent.
import { createRequire } from 'node:module'; import fs from 'node:fs'; import assert from 'node:assert';
const { chromium } = createRequire(process.env.PW || import.meta.url)('playwright');
const out = process.env.SHOTS || '/tmp', b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--autoplay-policy=no-user-gesture-required'] });
const pg = await b.newPage({ viewport: { width: 1180, height: 860 } }); const errs = [];
pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
let sent = [];
await pg.route('https://api.anthropic.com/**', async (r) => { const body = r.request().postDataJSON(); sent.push(body); await new Promise((k) => setTimeout(k, 300));
  if (r.request().headers()['x-api-key'] === 'bad') return r.fulfill({ status: 401, json: { error: { message: 'x' } }, headers: { 'access-control-allow-origin': '*' } });
  const h = JSON.parse(fs.readFileSync('demo/help.json'))[1]; r.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ lines: h.lines }) }], usage: { input_tokens: 1500, output_tokens: 500 } } }); });
const shot = (n) => pg.screenshot({ path: `${out}/${n}.png` }), key = async (k, w = 120) => { await pg.keyboard.down(k); await pg.waitForTimeout(60); await pg.keyboard.up(k); await pg.waitForTimeout(w); };
const text = () => pg.textContent('#panel');
await pg.goto('http://localhost:8137/'); await pg.waitForSelector('.home'); await shot('1-home');
await pg.click('text=Try the demo'); await pg.waitForFunction(() => yomi.core); await pg.waitForTimeout(3300);
assert.equal(await pg.evaluate(() => yomi.past.length), 1, 'one text box noticed'); await shot('2-play');
await key('x', 2600); assert.equal(await pg.evaluate(() => yomi.core.ram()[0x10]), 1, 'A turns the page'); assert.equal(await pg.evaluate(() => yomi.past.length), 2);
await key('Space'); assert.match(await text(), /むら/); assert(!/village/.test(await text())); await shot('3-furigana');
const f0 = await pg.evaluate(() => yomi.core.frame); await pg.waitForTimeout(200); assert.equal(await pg.evaluate(() => yomi.core.frame), f0, 'paused while reading');
await key('Space'); assert.match(await text(), /village/); assert(!/There is a cave/.test(await text())); await key('Space'); assert.match(await text(), /There is a cave/);
await key('ArrowRight'); await key('ArrowRight'); await key('x', 400); assert.match(await pg.textContent('#toast'), /洞窟 saved/); await shot('4-all');
await key('BracketLeft'); assert.match(await text(), /Earlier dialogue, 1 of 2.*旅/); await shot('5-earlier'); await key('z', 300);
assert(await pg.evaluate(() => !yomi.view.open)); assert.equal(await pg.evaluate(() => yomi.core.ram()[0x10]), 1, 'closing key does not reach the game');
await key('x', 3000); await key('x', 3200); await key('f'); await shot('6-cat');
for (const [d, n] of [['portrait', 7], ['landscape', 8], ['thor', 9]]) { await pg.selectOption('#device', d); await pg.waitForTimeout(250); await shot(`${n}-${d}`); if (d === 'landscape') { await key('z', 300); await shot('8b-landscape-play'); await key('f'); } }
// two screens: the game keeps running, and reading follows it
await key('z', 100); await pg.waitForTimeout(200); const f1 = await pg.evaluate(() => yomi.core.frame); await key('f', 300); assert((await pg.evaluate(() => yomi.core.frame)) > f1, 'keeps running'); 
await key('x', 2800); await key('Space'); assert.match(await text(), /宝箱/, 'follows the game'); await key('z');
await pg.selectOption('#device', 'rp2s'); await key('Escape', 300); await shot('10-menu'); await pg.click('text=Save 1'); await pg.waitForTimeout(300); await key('x', 2500); await key('Escape', 300); await pg.click('text=Load 1'); await pg.waitForTimeout(200);
assert.equal(await pg.evaluate(() => yomi.core.ram()[0x10]), 4, 'state loads');
await key('Escape', 300); await pg.click('text=Saved words'); await pg.waitForTimeout(200); await shot('11-words'); await key('Escape', 300); await pg.click('.row >> text=Settings'); await pg.waitForTimeout(200); await shot('12-settings'); await key('Escape'); await key('Escape');
// a game without prepared help goes to Claude
await pg.setInputFiles('#file', { name: 'mygame.sfc', mimeType: 'application/octet-stream', buffer: fs.readFileSync('demo/yomi.sfc') }); await pg.waitForTimeout(3500);
await key('Space'); assert.match(await text(), /API key/); await shot('13-nokey'); assert.equal(sent.length, 0); await key('z');
await pg.evaluate(() => { yomi.set.apiKey = 'bad'; }); await key('Space', 700); assert.match(await text(), /did not accept/); await key('z');
await pg.evaluate(() => { yomi.set.apiKey = 'good'; yomi.set.lang = 'fr'; }); await key('f'); await shot('14-loading'); await pg.waitForTimeout(600); assert.match(await text(), /Il y a une grotte/); assert(!/There is/.test(await text()));
const n = sent.length; await key('z'); await key('f', 500); assert.equal(sent.length, n, 'second look is free'); await key('z');
fs.writeFileSync(out + '/request.json', JSON.stringify(sent.at(-1)));
await pg.setInputFiles('#file', { name: 'test.nes', mimeType: 'application/octet-stream', buffer: fs.readFileSync('tests/test.nes') }); await pg.waitForTimeout(1500); await key('Space', 700); await shot('15-nes'); assert.match(await text(), /村/);
await pg.reload(); await pg.waitForSelector('.home'); assert.match(await pg.textContent('.home'), /mygame/, 'games are remembered');
await b.close(); const real = errs.filter((e) => !/401/.test(e)); assert.deepEqual(real, []); console.log('browser ok,', sent.length, 'fake requests');
