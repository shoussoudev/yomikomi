import assert from 'node:assert'; import fs from 'node:fs'; import zlib from 'node:zlib'; import * as D from '../js/dict.js';
D.parse(zlib.gunzipSync(fs.readFileSync('dict/jmdict-words.gz')).toString());
const w = (t, k, r, d = k) => ({ t, k, r, d, c: true });
for (const bad of [w('かみがみや', '神々廟', 'かみがみびょう'), w('かみがみや', '神々廟', 'かみがみや'), w('はかばね', '墓骸', 'はかばね'), w('はかばね', '墓骸', 'はかむくろ')]) assert(D.problem(bad), JSON.stringify(bad));
for (const ok of [w('はかば', '墓場', 'はかば'), w('かみがみ', '神々', 'かみがみ'), w('まものたち', '魔物達', 'まものたち'), w('ふるい', '古い', 'ふるい'), w('まちなさい', '待ちなさい', 'まちなさい', '待つ'), w('てにいれた', '手に入れた', 'てにいれた', '手に入れる'), w('おなか', 'お腹', 'おなか'), w('ニャー', 'ニャー', 'にゃー'), w('すいた', '空いた', 'すいた', '空く'), w('コーヒー', 'コーヒー', 'こーひー'), w('たぶん', '多分', 'たぶん')]) assert.equal(D.problem(ok), '', JSON.stringify(ok));
const demo = JSON.parse(fs.readFileSync('demo/help.json')); for (const x of demo.flatMap((h) => h.lines.flatMap((l) => l.words))) if (D.problem(x)) console.log('demo word flagged', x.t, x.d, D.problem(x));
assert.equal(D.readingOf(w('すいた', '空いた', 'すいた', '空く')), 'すく'); assert.equal(D.readingOf(w('まちなさい', '待ちなさい', 'まちなさい', '待つ')), 'まつ');
console.log(D.hints('はかばね'), '|', D.hints('かみがみや')); console.log('dict ok');
