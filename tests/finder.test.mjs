// Uses made-up sentences: no real game text belongs in this repository.
import assert from 'node:assert'; import crypto from 'node:crypto'; import { scan } from '../js/finder.js';
const who = ['わたし', 'おまえ', 'あなた', 'みんな', 'だれか', 'むすめ', 'こども', 'おうさま'], where = ['このまちに', 'あのもりで', 'むらのそとへ', 'ふるいしろに', 'みずうみのそばで', 'ちかのへやから'], what = ['ちからをもって', 'たからをさがして', 'ひかりをみつけて', 'やくそくをわすれて', 'ゆうきをだして', 'ほんとうのことをしって'], end = ['いました。', 'かえってきました。', 'くれませんか。', 'しまった！', 'いるのだろう。', 'くださいね。', 'きたのです。', 'いったようだ。', 'ならないのだぞ。', 'ありがとうございました。'];
const text = who.flatMap((a, i) => where.flatMap((b, j) => what.map((c, k) => `${a}${(i + j + k) % 4 ? 'は' : 'が'}${b}${c}${end[(i + j + k) % 10]}それは${end[(i * j + k) % 10]}ところで${what[(i + k) % 6]}もらった。`)));
const SE = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん', VO = 'っゃゅょがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ';
function make(order, { w = 1, base = 10, apart = false, mix } = {}) {
  const codes = new Map([...order].map((c, i) => [c, base + i])), out = []; let next = base + order.length; // pieces are also shuffled by the sentence list itself
  for (const t of text) { for (const c of t) { const d = c.normalize('NFD'); for (const x of apart && d.length > 1 ? [...d] : [c]) { if (!codes.has(x)) codes.set(x, next++); const v = codes.get(x); out.push(...(w === 1 ? [v] : [v >> 8, v & 255])); } } out.push(...(w === 1 ? [255] : [255, 255])); }
  const rom = crypto.createCipheriv('aes-128-ctr', Buffer.alloc(16, 1), Buffer.alloc(16)).update(Buffer.alloc(1 << 18)); Buffer.from(out).copy(rom, 0x4321); if (mix) for (let i = 0x4321; i < 0x4321 + out.length; i++) rom[i] ^= i * 37 & 255; return { rom: new Uint8Array(rom), codes };
}
for (const [name, ...a] of [['one byte', SE + VO], ['voiced first', VO.slice(4) + SE + VO.slice(0, 4)], ['marks beside', SE + 'っゃゅょ', { apart: true }], ['two bytes', SE + VO, { w: 2, base: 0x120 }]]) {
  const { rom, codes } = make(...a), r = scan(rom); assert(r.ok, name); assert.deepEqual(r.know.filter(([c, k]) => codes.get(c) !== k), [], name + ': no wrong letter');
}
assert(!scan(make(SE + VO, { mix: true }).rom).ok, 'packed text is not found'); console.log('finder ok');
