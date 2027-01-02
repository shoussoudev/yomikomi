import assert from 'node:assert'; import { withKanji, extent, letters, lit, roomy, ground, Place } from '../js/clear.js';
const w = (t, k) => (k ? { t, k, c: true } : { t });
// kanji: the game's spaces and marks stay, doubtful words stay in kana, words that are not in the line are ignored
assert.equal(withKanji('どうも　わたし　みちに　まよた。', [{ words: [w('どうも'), w('わたし', '私'), w('みち', '道'), w('に'), w('まよた')] }]), 'どうも　私　道に　まよた。');
assert.equal(withKanji('はな　はな！', [{ words: [w('はな', '花'), w('はな', '鼻')] }]), '花　鼻！');
assert.equal(withKanji('ねこが　いる', [{ words: [w('ねこ', '猫'), w('いぬ', '犬'), w('いる', '居る')] }], (x) => x.k === '居る'), '猫が　いる');
assert.equal(withKanji('そのまま', []), 'そのまま');
// a made-up picture: a framed blue box with a few white letters
const W = 64, H = 48, px = new Uint8ClampedArray(W * H * 4).fill(255), put = (x, y, c) => px.set([...c, 255], (y * W + x) * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) put(x, y, [0, 90, 0]);
for (let y = 20; y < 46; y++) for (let x = 4; x < 60; x++) put(x, y, y < 22 || y > 43 || x < 6 || x > 57 ? [255, 255, 255] : [0, 16, 64]);
for (let x = 12; x < 40; x += 2) for (let y = 28; y < 34; y++) put(x, y, [255, 255, 255]);
const a = { x0: 10, x1: 41, y0: 26, y1: 35 }, sig = letters(px, W, H, a); assert.deepEqual(extent(sig, W), { x0: 12, x1: 38, y0: 28, y1: 33 }); assert.equal(ground(px, W, a), 'rgb(0,16,64)');
const r = roomy(px, W, H, a); assert(r.x0 >= 6 && r.x1 <= 57 && r.y0 >= 22 && r.y1 <= 43 && r.x1 > 50 && r.y1 > 38, 'grows up to the frame, not over it');
assert(lit(sig, px)); for (let x = 12; x < 40; x += 2) for (let y = 28; y < 34; y++) put(x, y, [0, 16, 64]); assert(!lit(sig, px), 'the letters are gone'); assert.equal(letters(px, W, H, a), null);
{ // a picture of letters that also holds the sides of the frame
  const s = new Uint8Array(W * H >> 3), set = (x, y) => { s[(y * W + x) >> 3] |= 1 << ((y * W + x) & 7); }; for (let y = 24; y < 40; y++) { set(4, y); set(5, y); set(58, y); set(59, y); if (y % 3) for (let x = 12; x < 40; x += 4) set(x, y); }
  assert.deepEqual(extent(s, W), { x0: 12, x1: 36, y0: 24, y1: 39 });
}
const p = new Place({ x0: 1, x1: 9, y0: 30, y1: 40 }); p.add({ x0: 3, x1: 5, y0: 31, y1: 34 }, H); assert.equal(p.get(W, H).x1, 9); p.add({ x0: 3, x1: 5, y0: 2, y1: 8 }, H); assert.equal(p.get(W, H).y0, 2);
console.log('clear ok');
