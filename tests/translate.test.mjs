import assert from 'node:assert'; import { partial, unpack, furigana, buildRequest } from '../js/translate.js';
const full = { lines: [{ speaker: 'ねこ', text: 'むらに "ある"。', words: ['むら|村|むら|村|village|village', 'に', 'ランマ|乱馬|らんま', '。'], en: 'a: b, [c]', fr: 'é', note: '' }] }, s = JSON.stringify(full);
let n = 0; for (let i = 0; i <= s.length; i++) { const p = partial(s.slice(0, i)); if (p?.lines?.[0]) { const w = unpack(p, ['en', 'fr'])[0].words; w.forEach((x, k) => assert.deepEqual(x, unpack(full, ['en', 'fr'])[0].words[k])); n = Math.max(n, w.length); } }
assert.equal(n, 4); assert.deepEqual(partial(s), full);
const w = unpack(full, ['en', 'fr'])[0].words; assert.deepEqual(w[0], { t: 'むら', k: '村', r: 'むら', c: true, d: '村', en: 'village', fr: 'village' }); assert.equal(w[1].c, false); assert.equal(w[2].k, '乱馬'); assert.equal(w[2].c, false);
assert.deepEqual(furigana('お腹', 'おなか'), [['お', ''], ['腹', 'なか']]);
assert(buildRequest({ model: 'claude-haiku-5-5', langs: ['fr'], image: 'data:image/png;base64,AA', game: 'x', notes: '', before: [] }).system.includes('洞窟|grotte'));
import fs from 'node:fs'; assert.equal(fs.readFileSync('js/app.js', 'utf8').match(/VERSION = '([^']+)'/)[1], fs.readFileSync('version.txt', 'utf8').trim(), 'version.txt matches app.js');
console.log('translate ok');
