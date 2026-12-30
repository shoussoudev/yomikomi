// Uses a made-up game: no real game text belongs in this repository.
import assert from 'node:assert'; import { gameFor } from '../js/games.js';
const chars = '　。！「あいうえおかきくけこねこのまち', p = { id: 't', title: 't', chars, from: 0x8000, to: 0x8100, line: 0xfc, cuts: [0xfd, 0xfe, 0xff], macros: { 0xf7: 'なまえ' }, name2: 0xf7, vars: { 5: 'なまえ' }, pointer: 0x10 };
const enc = (s) => [...s].flatMap((c) => (c === '/' ? 0xfc : c === '|' ? 0xfd : c === '$' ? 0xff : c === '@' ? [0xf7, 5] : chars.indexOf(c)));
const rom = new Uint8Array(0x10000).fill(0xff), table = [0x20, 0x01, 0, 0x30, 0x01, 0, 0x40, 0x01, 0, 0x50, 0x01, 0]; rom.set([...table, ...enc('ねこ/「あい　うえ/　おか！|「きく。$@/「まち$')], 0x8000);
const g = gameFor(rom, p); assert.deepEqual(g.list.map((x) => [x.speaker, x.text, x.chain]), [['ねこ', 'あい　うえ　おか！', true], ['', 'きく。', false], ['なまえ', 'まち', false]]);
const ram = new Uint8Array(0x20), at = (o) => { ram.set([o & 255, (o & 0x7fff | 0x8000) >> 8, o >> 15], 0x10); return g.now(ram); };
assert.equal(at(g.list[0].at + 3), 0); assert.equal(at(g.list[1].at + 2), 1); assert.equal(at(0x9000), null); assert.equal(gameFor(rom), null);
console.log('games ok');
