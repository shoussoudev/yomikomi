// Uses a made-up game: no real game text belongs in this repository.
import assert from 'node:assert'; import { gameFor } from '../js/games.js';
const chars = '　。！「あいうえおかきくけこねこのまち', p = { id: 't', title: 't', chars, from: 0x8000, to: 0x8100, line: 0xfc, cuts: [0xfd, 0xfe, 0xff], macros: { 0xf7: 'なまえ' }, name2: 0xf7, vars: { 5: 'なまえ' }, pointer: 0x10 };
const enc = (s) => [...s].flatMap((c) => (c === '/' ? 0xfc : c === '|' ? 0xfd : c === '$' ? 0xff : c === '@' ? [0xf7, 5] : chars.indexOf(c)));
const rom = new Uint8Array(0x10000).fill(0xff), table = [0x20, 0x01, 0, 0x30, 0x01, 0, 0x40, 0x01, 0, 0x50, 0x01, 0]; rom.set([...table, ...enc('ねこ/「あい　うえ/　おか！|「きく。$@/「まち$')], 0x8000);
const g = gameFor(rom, p); assert.deepEqual(g.list.map((x) => [x.speaker, x.text, x.chain]), [['ねこ', 'あい　うえ　おか！', true], ['', 'きく。', false], ['なまえ', 'まち', false]]);
const ram = new Uint8Array(0x20), at = (o) => { ram.set([o & 255, (o & 0x7fff | 0x8000) >> 8, o >> 15], 0x10); return g.now(ram); };
assert.equal(at(g.list[0].at + 3), 0); assert.equal(at(g.list[1].at + 2), 1); assert.equal(at(0x9000), null); assert.equal(gameFor(rom), null);
{ // a made-up game whose texts are small programs: a table, commands, jumps to shared endings, and a choice between two endings
  const size = 0x10000, r = new Uint8Array(size).fill(0xf8), q = { id: 'u', title: 'u', size, name: 'u', read: true, chars, from: 0x8000, to: 0x8200, pointer: 0x10, busy: 0x20, args: { 0xf1: 1, 0xf5: 2 }, fresh: [0xfa], filled: [0xd8, 0xef] };
  const put = (o, ...b) => r.set(b.flat(), 0x8000 + o), w = (o) => [o & 255, 0x80 | o >> 8], t = (x) => [...x].map((c) => chars.indexOf(c));
  put(0, w(0x20), w(0x60), w(0x80)); put(0x20, 0xfa, 0xff, 0xf1, 5, 0xf5, 1, 2, t('「ねこ'), 0xfc, t('　のまち！'), 0xfa, 1, 2, 3, 4, t('あい。'), 0xf8);
  put(0x60, 0xd9, t('　ねこ'), 0xfb, w(0xa0)); put(0x80, t('まち'), 0xff, 1, w(0xa0), w(0xb0)); put(0xa0, t('のまち。'), 0xf8); put(0xb0, t('ち！'), 0xfe);
  const { scenes } = await import('../js/games.js'), game = gameFor(r, { ...q, read: scenes });
  assert.deepEqual(game.list.map((x) => [x.text, x.quoted, x.chain]), [['ねこ　のまち！', true, true], ['あい。', false, false], ['○○　ねこのまち。', false, false], ['まちのまち。', false, false], ['まちち！', false, false]]);
  assert.equal(new Set(game.list.map((x) => x.at)).size, 5); const m = new Uint8Array(0x40), see = (o, y = 0) => { m.set([o & 255, 0x80 | o >> 8, 1], 0x10); m[0x15] = y; return game.now(m); };
  assert.equal(see(0x28), 0); assert.equal(see(0x62), 2); assert.equal(see(0xa2), 2, 'a shared ending belongs to the text that leads there'); assert.equal(see(0x10), null); assert.equal(see(0xa2), null, 'unknown which one'); assert.equal(see(0x81, 1), null); assert.equal(see(0xb1), 4); assert(game.done(m)); m[0x20] = 1; assert(!game.done(m));
}
console.log('games ok');
