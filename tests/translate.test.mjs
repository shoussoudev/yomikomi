import assert from 'node:assert'; import { partial, unpack, furigana, buildRequest } from '../js/translate.js';
const full = { lines: [{ speaker: 'ねこ', text: 'むらに "ある"。', words: ['むら|村|むら|村|village|village', 'に', 'ランマ|乱馬|らんま', '。'], en: 'a: b, [c]', fr: 'é', note: '' }] }, s = JSON.stringify(full);
let n = 0; for (let i = 0; i <= s.length; i++) { const p = partial(s.slice(0, i)); if (p?.lines?.[0]) { const w = unpack(p, ['en', 'fr'])[0].words; w.forEach((x, k) => assert.deepEqual(x, unpack(full, ['en', 'fr'])[0].words[k])); n = Math.max(n, w.length); } }
assert.equal(n, 4); assert.deepEqual(partial(s), full);
const w = unpack(full, ['en', 'fr'])[0].words; assert.deepEqual(w[0], { t: 'むら', k: '村', r: 'むら', c: true, d: '村', en: 'village', fr: 'village' }); assert.equal(w[1].c, false); assert.equal(w[2].k, '乱馬'); assert.equal(w[2].c, false);
assert.deepEqual(furigana('お腹', 'おなか'), [['お', ''], ['腹', 'なか']]);
assert(buildRequest({ model: 'claude-haiku-5-5', langs: ['fr'], image: 'data:image/png;base64,AA', game: 'x', notes: '', before: [] }).system.includes('洞窟|grotte'));
import fs from 'node:fs'; assert.equal(fs.readFileSync('js/app.js', 'utf8').match(/VERSION = '([^']+)'/)[1], fs.readFileSync('version.txt', 'utf8').trim(), 'version.txt matches app.js');
console.log('translate ok');
{ const { tidy, whole } = await import('../js/translate.js'); const w = (t, k, r, d, en) => ({ t, k, r, d, en, c: true });
  const h = tidy({ langs: ['en'], lines: [{ en: 'x', words: [w('あけた', '開けた', 'あける', '開ける', 'opened'), w('まよて', '迷って', 'まよって', '迷う', 'lost'), w('しかし', 'しかし', 'しかし', 'but', 'but'), w('は', 'は', 'は', 'は', '(topic particle)'), w('。', '。', '。', '。', '.'), w('朱猫', '朱猫', 'しゅびょう', '朱猫', 'Red Cat')] }] }, { 朱猫: 'あかねこ' }).lines[0].words;
  if (h[0].r !== 'あけた' || h[1].r !== 'まよって' || h[2].d !== 'しかし' || h[3].c || h[4].c || h[5].r !== 'あかねこ') throw new Error('tidy ' + JSON.stringify(h));
  const l = (t, en) => ({ en, words: [{ t }] }); if (whole({ langs: ['en'], lines: [l('しかし', 'But'), l('からっぽ。', 'empty')] }) || whole({ langs: ['en'], lines: [l('やあ。', '')] }) || !whole({ langs: ['en'], lines: [l('やあ。', 'Hey.'), l('げんき？', 'Well?')] })) throw new Error('whole'); console.log('tidy ok'); }
