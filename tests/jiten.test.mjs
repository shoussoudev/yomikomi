import assert from 'node:assert/strict'; import fs from 'node:fs';
import { compact, summary } from '../tools/jiten/shape.mjs'; import * as jiten from '../js/jiten.js';
const r = (text, p, t = 0) => ({ text, readingType: t, frequencyPercentage: p }), w = (main, alt, pos, m = ['x'], n = 5) => ({ mainReading: main, alternativeReadings: alt, partsOfSpeech: [pos], definitions: [{ meanings: m, partsOfSpeech: [pos] }], occurrences: n });
assert.deepEqual(compact([w(r('の', 95, 1), [r('之', 3)], 'particle'), w(r('ボク', 16, 1), [r('僕', 67), r('ぼく', 16, 1)], 'pronoun', ['I', 'me', 'z'], 20), w(r('もちろん', 60, 1), [r('勿論', 2)], 'adverb'), w(r('村[むら]', 50), [r('むら', 4, 1)], 'noun', ['village']), w(r('むら', 4, 1), [r('村', 50)], 'noun', ['village'], 2)]), [['僕', 'ボク', 'I, me', 20], ['村', 'むら', 'village', 7]]);
assert.equal(summary({ deckId: 1, releaseDate: '2006-04-20T00:00:00', difficultyRaw: 1.634 }).year, 2006);
globalThis.fetch = async (u) => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(new URL('../' + u, import.meta.url), 'utf8')) });
const list = await jiten.load(); assert(list.length >= 30, 'most games were read'); assert.equal(new Set(list.map((g) => g.id)).size, list.length);
for (const [name, sys, id] of [['Mother (Japan)', 'nes', 107635], ['Mother 2 - Giygas no Gyakushuu (Japan)', 'snes', 107636], ['Dragon Quest I & II (Japan)', 'snes', 356], ['Dragon Quest V - Tenkuu no Hanayome (Japan)', 'snes', 321], ['Final Fantasy VI (Japan) (Rev 1)', 'snes', 330], ['Ranma 1-2 - Akanekodan Teki Hihou (Japan)', 'snes', 'ranma-akanekodan'], ['Final Fantasy VI (Japan)', 'nes', undefined]]) assert.equal(jiten.match(name, sys)?.id, id, name);
for (const g of list.filter((g) => !g.own)) { const ws = await jiten.words(g.id); assert(ws.length > 300, g.title); assert(g.level >= 0 && g.level <= 5 && g.chars > 0, g.title); assert(ws.every((x) => x.d && !/\[/.test(x.d) && x.en && x.n > 0), g.title); }
assert.equal(jiten.levelName({ level: 1.63 }), 'Easy'); assert.equal(jiten.levelName({ level: 2.44 }), 'Average');
console.log('jiten ok');
