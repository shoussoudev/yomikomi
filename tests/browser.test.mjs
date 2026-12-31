// Run a web server on :8137 first (npm start). Uses a fake Claude answer: no API credit is spent.
import { createRequire } from 'node:module'; import fs from 'node:fs'; import assert from 'node:assert';
const { chromium } = createRequire(process.env.PW || import.meta.url)('playwright');
const out = process.env.SHOTS || '/tmp', b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--autoplay-policy=no-user-gesture-required'] });
const pg = await b.newPage({ viewport: { width: 1180, height: 860 } }); const errs = [];
pg.on('pageerror', (e) => { errs.push(e.message); console.log('PAGE', e.stack); }); pg.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
// Fake Claude: streams the answer over about 1.2 seconds.
const line = JSON.parse(fs.readFileSync('demo/help.json'))[1].lines[0];
const init = (first) => {
  window.sent = []; const real = window.fetch;
  window.fetch = async (u, o) => {
    if (String(u).startsWith('https://api.wanikani.com')) {
      (window.wkCalls ||= []).push(u); if (o.headers.Authorization !== 'Bearer wk-ok') return new Response('{}', { status: 401 });
      const v = [[1, 'vocabulary', '村', 'むら', 8], [2, 'vocabulary', '北', 'きた', 2], [3, 'kana_vocabulary', 'ある', '', 5], [4, 'vocabulary', '〜人', 'じん', 9]], J = (d) => new Response(JSON.stringify(d));
      if (u.endsWith('/user')) return J({ data: { username: 'tester', level: 7 } });
      if (u.includes('/assignments')) { const second = u.includes('page_after_id'), inc = u.includes('updated_after'); return J({ data_updated_at: '2026-12-27T00:00:00Z', pages: { next_url: second || inc ? null : u + '&page_after_id=2' }, data: (inc ? [[2, 'vocabulary', '', '', 5]] : second ? v.slice(2) : v.slice(0, 2)).map((x) => ({ data: { subject_id: x[0], srs_stage: x[4], hidden: false } })) }); }
      const ids = new URL(u).searchParams.get('ids').split(',').map(Number); return J({ pages: { next_url: null }, data: v.filter((x) => ids.includes(x[0])).map((x) => ({ id: x[0], data: { characters: x[2], ...(x[3] ? { readings: [{ reading: x[3], accepted_answer: true }] } : {}) } })) });
    }
    if (!String(u).startsWith('https://api.anthropic.com')) return real(u, o);
    const body = JSON.parse(o.body); window.sent.push(body);
    if (o.headers['x-api-key'] === 'bad') return new Response('{"error":{"message":"x"}}', { status: 401 });
    let line = window.lines?.[window.sent.length - 1 - window.from] || first;
    const bad = window.badOnce && !body.messages[1]; if (bad) line = { ...line, words: line.words.map((w) => (w.t === 'どうくつ' ? { ...w, k: '洞骸', d: '洞骸' } : w)) };
    const g = ['en', 'fr'].filter((l) => body.output_config.format.schema.properties.lines.items.properties[l]);
    const text = JSON.stringify({ lines: [{ speaker: '', text: line.text, words: line.words.map((w) => (w.c ? [w.t, w.k, w.r, w.d, ...g.map((l) => w[l])].join('|') : w.t)), ...Object.fromEntries(g.map((l) => [l, line[l]])), note: '' }] });
    const ev = (d) => `event: ${d.type}\ndata: ${JSON.stringify(d)}\n\n`, enc = new TextEncoder(), wait = (ms) => new Promise((k) => setTimeout(k, ms));
    return new Response(new ReadableStream({ async start(c) {
      c.enqueue(enc.encode(ev({ type: 'message_start', message: { usage: { input_tokens: 1500, output_tokens: 1 } } }))); await wait(200);
      for (let i = 0; i < 20; i++) { const n = Math.ceil(text.length / 20), e = enc.encode(ev({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: text.slice(i * n, i * n + n) } })); c.enqueue(e.slice(0, 30)); c.enqueue(e.slice(30)); await wait(50); }
      c.enqueue(enc.encode(ev({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 200 } }) + ev({ type: 'message_stop' }))); c.close();
    } }));
  };
};
await pg.addInitScript(init, line); const sent = () => pg.evaluate(() => window.sent.length);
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
await key('Escape', 300); await pg.click('text=Saved words'); await pg.waitForTimeout(200); assert.match(await pg.innerHTML('.word'), /<rt>/); await shot('11-words'); await key('Escape', 300); await pg.click('.row >> text=Settings'); await pg.waitForTimeout(200); await shot('12-settings'); await key('Escape'); await key('Escape');
// a game without prepared help goes to Claude
await pg.setInputFiles('#file', { name: 'mygame.sfc', mimeType: 'application/octet-stream', buffer: fs.readFileSync('demo/yomi.sfc') }); await pg.waitForSelector('.row >> text=/^Play/'); assert(!(await pg.evaluate(() => yomi.core)), 'nothing runs before Play'); assert.match(await pg.textContent('.page'), /mygame.*Saved words.*Notes for the translator/); await shot('26-game'); await pg.click('.row >> text=/^Play/'); await pg.waitForTimeout(3500);
await key('Space'); assert.match(await text(), /API key/); await shot('13-nokey'); assert.equal(await sent(), 0); await key('z');
await pg.evaluate(() => { yomi.set.apiKey = 'bad'; }); await key('Space', 700); assert.match(await text(), /did not accept/); await key('z');
await pg.evaluate(() => { yomi.set.apiKey = 'good'; yomi.set.lang = 'fr'; }); await key('f', 0); await shot('14-loading');
await pg.waitForFunction(() => /村/.test(document.querySelector('#panel').textContent), null, { timeout: 3000 }); assert(!/Il y a une grotte/.test(await text()), 'readings show before the translation'); await shot('14b-arriving');
await pg.waitForTimeout(1500); assert.match(await text(), /Il y a une grotte/); assert(!/There is/.test(await text()));
let n = await sent(); await key('z'); await key('f', 300); assert.equal(await sent(), n, 'second look is free'); await key('z');
// the next text box is prepared without being asked for, and is there at once
await key('x', 4200); assert.equal(await sent(), n + 1, 'prepared ahead'); await key('Space', 0); assert.match(await text(), /村/); await shot('16-ahead'); assert.equal(await sent(), n + 1); await key('z');
await pg.evaluate(() => { yomi.set.ahead = 'off'; }); await key('x', 3500); assert.equal(await sent(), n + 1, 'off means off'); await pg.evaluate(() => { yomi.set.ahead = 'auto'; });
fs.writeFileSync(out + '/request.json', JSON.stringify(await pg.evaluate(() => window.sent.at(-1))));
// play without help, then review the scene
await pg.evaluate(() => { yomi.set.ahead = 'off'; }); await key('v', 400); await shot('19-review'); assert.match(await pg.textContent('.page'), /Translate this scene \(1\)/); assert(!/Il y a une grotte/.test(await pg.textContent('.page')), 'translations start hidden');
n = await sent(); await pg.click('text=Translate this scene'); await pg.waitForSelector('text=Translate this scene', { state: 'detached', timeout: 8000 }).catch(() => {}); await pg.waitForFunction(() => !document.querySelector('.raw'), null, { timeout: 8000 }); await pg.waitForTimeout(200); assert.equal(await sent(), n + 1);
assert.equal(await pg.locator('.script img').count(), 0, 'plain script, no pictures'); assert(!/Il y a une grotte/.test(await pg.textContent('.script')));
await pg.locator('.say').last().click(); assert.match(await pg.textContent('.script'), /Il y a une grotte/); assert((await pg.locator('.script .chip').count()) >= 3); await pg.click('text=Show translations'); await pg.waitForTimeout(150); await shot('20-reviewed'); await pg.click('text=Hide translations'); await pg.click('.head >> text=Close');
await pg.evaluate(() => { yomi.set.ahead = 'auto'; });
// an invented word is caught and corrected
await pg.evaluate(() => { yomi.set.ahead = 'off'; window.badOnce = true; }); await key('x', 3500); n = await sent(); await key('Space', 0); await pg.waitForSelector('text=Checking a doubtful word', { timeout: 4000 }); await pg.waitForTimeout(1700); assert.equal(await sent(), n + 2);
assert.match(await pg.evaluate(() => window.sent.at(-1).messages[2].content), /洞骸.*does not exist.*どうくつ=洞窟/s); assert.match(await text(), /洞窟/); assert(!/洞骸/.test(await text()));
await key('f', 200); await shot('21-furigana-words'); assert((await pg.locator('.chip rt').count()) >= 3); await pg.evaluate(() => { window.badOnce = false; }); n = await sent(); await pg.click('text=Read again'); await pg.waitForTimeout(1900); assert.equal(await pg.evaluate(() => window.sent.at(-1).model), 'claude-sonnet-5-6'); assert.match(await text(), /洞窟/); await key('z'); await pg.evaluate(() => { yomi.set.ahead = 'auto'; });
// WaniKani: colours, no furigana on known words, incremental sync
const wkPage = async () => { await key('Escape', 300); await pg.click('.row >> text=/^Settings/'); await pg.waitForTimeout(150); await pg.click('.row >> text=/^WaniKani/'); await pg.waitForTimeout(150); };
await wkPage(); await pg.fill('.page input[type=password]', 'nope'); await pg.click('.row >> text=Connect'); await pg.waitForTimeout(250); assert.match(await pg.textContent('.page'), /did not accept this token/);
await pg.fill('.page input[type=password]', 'wk-ok'); await pg.click('.row >> text=Connect'); await pg.waitForSelector('text=Sync now'); assert.match(await pg.textContent('.page'), /tester, level 7. 3 words known, 1 being learned/); await shot('22-wanikani'); await key('Escape', 200); await key('Escape', 200); await key('Escape', 300);
await key('f', 300); assert.deepEqual(await pg.$$eval('.jp .w', (n) => n.map((x) => x.className + ':' + x.textContent)), ['w known:村', 'w learning:北きた', 'w new:洞窟どうくつ', 'w known:ある']); await shot('23-colours'); await key('z');
await wkPage(); await pg.click('.row >> text=Sync now'); await pg.waitForTimeout(400); assert.match(await pg.textContent('.page'), /4 words known, 0 being learned/); assert((await pg.evaluate(() => window.wkCalls.at(-1))).includes('updated_after')); await key('Escape', 200); await key('Escape', 200); await key('Escape', 300);
await key('v', 300); assert.match(await pg.textContent('.head'), /You know 75% of 4 words/); await shot('24-score'); await key('Escape', 300);
// backup: export, wipe, restore
await key('Escape', 300); await pg.click('text=Save 2'); await pg.waitForTimeout(300); await key('Escape', 300); await pg.click('.row >> text=Settings'); await pg.waitForTimeout(200); await pg.click('.row >> text=Backup'); await pg.waitForTimeout(400); await shot('17-backup');
const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('text=Export a backup')]); assert.match(dl.suggestedFilename(), /^yomikomi-\d{4}-\d\d-\d\d\.yomikomi$/); await dl.saveAs(out + '/b.yomikomi');
const zlib = await import('node:zlib'), raw = zlib.gunzipSync(fs.readFileSync(out + '/b.yomikomi')).toString(); assert(!/apiKey|"good"|wkToken|wk-ok/.test(raw), 'no keys in the backup'); assert(!raw.includes('"bytes"'), 'no game in the backup');
const other = await (await b.newContext({ viewport: { width: 1180, height: 860 } })).newPage(); other.on('pageerror', (e) => errs.push(e.message)); other.on('console', (m) => m.type() === 'error' && console.log('OTHER', m.text())); await other.goto('http://localhost:8137/'); await other.waitForSelector('.home');
await other.setInputFiles('#restore', { name: 'x.yomikomi', mimeType: 'application/octet-stream', buffer: Buffer.from('nope') }); await other.waitForTimeout(200); assert.match(await other.textContent('#toast'), /not a Yomikomi backup/);
await other.setInputFiles('#restore', out + '/b.yomikomi'); await other.waitForSelector('text=Restore this backup?'); await other.screenshot({ path: out + '/18-restore.png' }); await other.click('.row >> text=/^Restore$/'); await other.waitForTimeout(700); assert.match(await other.textContent('#toast'), /Backup restored/);
assert(!/mygame/.test(await other.textContent('.home'))); await other.click('text=Saved words'); await other.waitForTimeout(200); assert.match(await other.textContent('.page'), /洞窟/);
await other.setInputFiles('#file', { name: 'mygame.sfc', mimeType: 'application/octet-stream', buffer: fs.readFileSync('demo/yomi.sfc') }); await other.waitForSelector('text=Play from save 2'); await other.click('text=Review dialogue'); await other.waitForTimeout(200); assert.match(await other.textContent('.script'), /村/, 'review without playing'); await other.click('.head >> text=Close'); await other.waitForTimeout(200); await other.click('text=Play from save 2'); await other.waitForFunction(() => yomi.core, null, { timeout: 8000 }).catch(async () => console.log('TOAST', await other.textContent('#toast'), (await other.textContent('.page').catch(() => '')).slice(0, 200))); await other.waitForTimeout(300); assert.equal(await other.evaluate(() => yomi.core.ram()[0x10]), 3, 'starts from the save'); assert((await other.evaluate(() => yomi.past.filter((e) => e.help).length)) > 0, 'dialogue came back');
await other.keyboard.press('Escape'); await other.waitForTimeout(400); await other.click('text=Load 2'); await other.waitForTimeout(300); assert.equal(await other.evaluate(() => yomi.core.ram()[0x10]), 3, 'save state came back'); await other.close();
await pg.evaluate(() => { yomi.set.lang = 'fr'; });
await pg.setInputFiles('#file', { name: 'test.nes', mimeType: 'application/octet-stream', buffer: fs.readFileSync('tests/test.nes') }); await pg.click('.row >> text=/^Play/'); await pg.waitForTimeout(1500); await key('Space', 1800); await shot('15-nes'); assert.match(await text(), /村/);
await pg.reload(); await pg.waitForSelector('.home'); assert.match(await pg.textContent('.home .row'), /^Try the demo/, 'the demo comes first'); await pg.click('.row >> text=/^Start a game/'); await pg.waitForSelector('.game'); assert.match(await pg.textContent('.page'), /mygame/, 'games are remembered'); await pg.selectOption('select[aria-label="Show as"]', '1'); await pg.waitForSelector('.tile img'); assert.equal(await pg.locator('.tile').count(), await pg.locator('.tile .plus').count() + await pg.locator('.tile img, .tile .blank:not(.plus)').count()); await shot('40-tiles');
assert(await pg.isHidden('#update')); await pg.route('**/version.txt', (r) => r.fulfill({ body: '2099-01-01.1' })); await pg.reload(); await pg.waitForSelector('#update:not([hidden])'); await shot('25-update'); await pg.unroute('**/version.txt'); await Promise.all([pg.waitForNavigation(), pg.click('#update')]); await pg.waitForSelector('.home'); await pg.waitForTimeout(300); assert(await pg.isHidden('#update'));
await pg.click('.row >> text=/^Settings/'); await pg.waitForTimeout(200); assert(await pg.locator('.row >> text=/^WaniKani/').isVisible()); await shot('12-settings');
// Jiten: levels, share of known words, words to learn, and the level on the player's own game
await key('Escape', 300); await pg.click('.row >> text=/^Find a game/'); await pg.waitForSelector('.found'); assert.match(await pg.textContent('.found'), /ドラゴンクエストYou know \d+% · Beginner \(0\.6 of 5\) · 11,000 characters · Dragon Quest/); await shot('27-find');
await pg.locator('.found').last().scrollIntoViewIfNeeded(); assert(await pg.evaluate(() => { const b = document.querySelector('.back').getBoundingClientRect(), o = document.querySelector('#overlay'); return o.scrollTop > 300 && b.top >= o.getBoundingClientRect().top && document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.className.includes('back'); }), 'Back stays in view'); await shot('27b-scrolled');
await pg.click('.back'); await pg.waitForSelector('.home'); await pg.click('.row >> text=/^Find a game/'); await pg.waitForSelector('.found');
await pg.selectOption('.page select', 'short'); await pg.waitForTimeout(300); await pg.click('.found >> text=/聖剣伝説/'); await pg.waitForSelector('text=Learn these first'); assert.match(await pg.textContent('.page'), /Secret of Mana.*1993.*Super Famicom.*You know \d+% of its \d+ most used kanji words.*Jiten, CC BY-SA/); await shot('28-found'); await key('Escape', 400); assert.equal(await pg.inputValue('.page select'), 'short', 'the order is kept'); await key('Escape', 300);
await pg.setInputFiles('#file', { name: 'Dragon Quest V - Tenkuu no Hanayome (Japan).sfc', mimeType: 'application/octet-stream', buffer: Buffer.concat([fs.readFileSync('demo/yomi.sfc'), Buffer.alloc(32768)]) }); await pg.waitForSelector('text=Train its words'); assert.match(await pg.textContent('.about'), /Average \(2\.3 of 5\), 126,000 characters/); assert.match(await pg.textContent('.row'), /^Play/, 'Play comes first'); await shot('29-owngame');
// word training: learn ten words, forget one, review later
await pg.click('.row >> text=/^Train its words/'); await pg.waitForSelector('.deck'); assert.match(await pg.textContent('.page'), /天空の花嫁\d+% now, \d+% in two weeks.*Learn 10 new words/); await shot('30-train');
await pg.click('.row >> text=/^Learn 10/'); await pg.waitForSelector('text=New word 1 of 10'); const firstWord = await pg.evaluate(() => document.querySelector('.card b ruby')?.textContent || document.querySelector('.card b').textContent); await shot('31-lesson'); await pg.click('.row >> text=/^I already know it/'); await pg.waitForFunction((w) => document.querySelector('.card b').textContent !== w, firstWord);
for (let i = 0; i < 10; i++) { await pg.waitForSelector(`text=New word ${i + 1} of 10`); await pg.click('.row >> text=Next'); }
await pg.waitForSelector('text=1 of 10'); await shot('32-ask'); await pg.click('.row >> text=/^Show the answer/'); await shot('33-answer'); await pg.click('.row >> text=/^Not yet/');
for (let i = 0; i < 10; i++) { await pg.waitForSelector('.row >> text=/^Show the answer/'); await pg.keyboard.press('Enter'); await pg.waitForSelector('.row >> text=/^I knew it/'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(60); }
await pg.waitForSelector('text=/10 new words\\. The first review is in 4 hours/'); await pg.click('.row >> text=Continue'); await pg.waitForSelector("text=Today's 10 are done"); assert.match(await pg.textContent('.page'), /10 words in training.*Next review in 4 hours/);
await pg.evaluate(() => new Promise((ok) => { const r = indexedDB.open('yomikomi'); r.onsuccess = () => { const t = r.result.transaction('srs', 'readwrite'), o = t.objectStore('srs'), g = o.getAll(); g.onsuccess = () => { for (const c of g.result) if (!c.knew) o.put({ ...c, due: 1 }); }; t.oncomplete = () => { r.result.close(); ok(); }; }; }));
await key('Escape', 300); await key('Escape', 400); await pg.waitForSelector('.tiles'); await key('Escape', 400); await pg.waitForSelector('text=10 reviews waiting'); await pg.click('.row >> text=/^Word training/'); await pg.click('.row >> text=/^Review 10 words/'); await pg.click('.row >> text=/^Show the answer/'); await pg.click('.row >> text=/^I knew it/'); await pg.waitForSelector('text=2 of 10'); await key('Escape', 300); await pg.waitForSelector('text=Review 9 words');
// three games at once, words in common first
await key('Escape', 300); await pg.click('.row >> text=/^Word training/'); await pg.click('.row >> text=/^Change games/'); await pg.waitForSelector('.pick'); assert.match(await pg.textContent('.pick'), /^■ ドラゴンクエストV/); await pg.click('.pick >> text=/クロノ/'); await pg.click('.pick >> text=/らんま/'); assert.match(await pg.textContent('.pick >> text=/Mother 3/'), /\d+ words in common with the others/); await pg.click('.pick >> text=/Mother 3/'); assert.equal(await pg.locator('.pick >> text=/^■/').count(), 3, 'three at most'); await shot('41-pick'); await pg.click('.back');
await pg.waitForSelector('.common'); assert.match(await pg.textContent('.common'), /\d+ words are in all three games, \d+ more in two/); assert.equal(await pg.locator('.deck').count(), 3); await shot('42-three'); await pg.click('.row >> text=/^Learn /'); await pg.waitForSelector('.card'); assert.match(await pg.textContent('.card'), /In .*,/); await shot('43-common'); await key('Escape', 300); await key('Escape', 400);
// a whole folder
fs.rmSync('/tmp/yk/folder', { recursive: true, force: true }); fs.mkdirSync('/tmp/yk/folder/sub', { recursive: true }); const demoRom = fs.readFileSync('demo/yomi.sfc'); [1, 2, 3].forEach((n) => fs.writeFileSync(`/tmp/yk/folder/${n > 1 ? 'sub/' : ''}Test ${n} (Japan).sfc`, Buffer.concat([demoRom, Buffer.alloc(32768 * n, n)]))); fs.writeFileSync('/tmp/yk/folder/notes.txt', 'x'); fs.writeFileSync('/tmp/yk/folder/bad.zip', 'PK\x03\x04 nothing'); fs.copyFileSync('/tmp/yk/folder/Test 1 (Japan).sfc', '/tmp/yk/folder/sub/copy.sfc');
await pg.click('.row >> text=/^Start a game/'); await pg.click('.tile:has(.plus)'); await pg.waitForSelector('.row >> text=/^Scan a folder/'); await shot('44-add'); await pg.setInputFiles('#folder', '/tmp/yk/folder'); await pg.waitForSelector('text=5 games found'); await pg.click('.row >> text=/Test 3/'); assert.match(await pg.textContent('.row'), /^Add 4 games/); await shot('45-found'); await pg.click('.row >> text=/^Add 4/'); await pg.waitForSelector('.tiles'); await pg.waitForTimeout(200); assert.match(await pg.textContent('body'), /2 added, 1 already here, 1 not readable/); await shot('46-shelf');
// by controller keys: down goes to the tile below, and a game can be removed
assert(await pg.evaluate(() => { const t = document.querySelector('#toast').getBoundingClientRect(); return document.elementsFromPoint(t.x + t.width / 2, t.y + 6).length > 0; })); await pg.click('.tile:has-text("copy")'); await pg.click('.row >> text=/^Remove from my games/'); await pg.click('.row >> text=/^Remove$/'); await pg.waitForSelector('.tiles'); assert.equal(await pg.locator('.tile:has-text("copy")').count(), 0); await key('Escape', 300);
await pg.click('.row >> text=/^Settings/'); await pg.selectOption('select[aria-label="Demo on the start screen"]', 'false'); await key('Escape', 300); assert(!/Try the demo/.test(await pg.textContent('.home'))); await shot('47-home');
await b.close(); const real = errs.filter((e) => !/401/.test(e)); assert.deepEqual(real, []); console.log('browser ok');
