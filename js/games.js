// Games whose text can be read exactly from the player's own file, instead of from the picture.
// Only the alphabet and the places to look are stored here, never the game's text.
const KANA = 'あいうえおかがきぎくぐけげこごさざしじすずせぜそぞただちっつてでとどなにぬねのはばぱひびぴふぶへべほぼぽまみむめもゃやゅゆょよらりるれろわをんァアィイウェエオカガキギクケゲコゴサザシジスゼソゾタダチッツテデトドニノハバパヒビピフブプペボマミムメモャヤュユョラリルレロワン';
const GOJUON = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんっゃゅょ', DAKU = 'がぎぐげござじずぜぞだぢづでどばびぶべぼ', kata = (s) => s.replace(/[ぁ-ん]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 96));
const PROFILES = [{
  id: 'a-ranma-akanekodan', title: 'らんま1/2 朱猫団的秘宝', size: 0x180000, name: 'RANMA1/2 AKANEKODAN',
  name2: 0xf7, vars: { 0x1a: '乱馬' }, // F7 + one byte: something the game fills in. 1A is the hero; the others (a price, an item, another person) are shown as ○○
  chars: '　。？！ー…「０１２３４５６７８９ＡＨＯ' + KANA + '雲王乙温化華牙柿間館器鬼橋Ｐ鏡玉九栗斉源玄拳虎五校高叉桜札三四子社朱種　女勝小晶城場森神人水雀寸星生青泉早村太大団男長釘天店刀桃湯道猫能馬白八飯夫負武風　宝魔木夜羅雷乱龍旅良力林輪刹',
  from: 0xa0000, to: 0xaa800, line: 0xfc, cuts: [0xfd, 0xfe, 0xff], macros: { 0xf6: 'かうんだ？' },
  names: { 朱猫: 'あかねこ', 朱猫団: 'あかねこだん', 乱馬: 'らんま', 早乙女: 'さおとめ', 良牙: 'りょうが', 玄馬: 'げんま', 早雲: 'そううん', 九能: 'くのう', 八宝斉: 'はっぽうさい', 猫魔王: 'ねこまおう' },
  about: '朱猫団 is read あかねこだん, the Red Cat Gang; their leader カムサル and his cats end sentences in ニャ. Ｐちゃん is Ryoga turned into a piglet (Akane does not know). 玄馬 turns into a panda. うっちゃん is Ukyo, who speaks Kansai dialect and calls Ranma らんちゃん. コロン is an old woman who calls Ranma ムコどの (son-in-law). 猫拳 is the Cat Fist: Ranma then behaves like a cat. はじゅつの札 is 破術の札, a talisman that breaks spells; まが玉 is 勾玉; だいようさい is 大要塞, a great fortress. ○○ stands for a name, item or number that the game fills in; ○○げん is a price in yuan (元). The guide of Jusenkyo (first scene) and シャンプー speak broken Japanese: particles and small っ go missing (まよて = 迷って, しまた = しまった, こにちは = こんにちは). Explain such words by their correct form.',
  box: { x0: 24, x1: 240, y0: 147, y1: 213 }, // the usual place of the letters on the screen
  pointer: 0x502, // where the game keeps its place in the text while a box is open
}, {
  id: 'captain-tsubasa-3', title: 'キャプテン翼III 皇帝の挑戦', size: 0x100000, name: 'ｷｬﾌﾟﾃﾝ ﾂﾊﾞｻ 3', read: scenes,
  chars: '　' + GOJUON + '０１２３４５６７８９＿＿・「' + kata(GOJUON) + 'ァィェォ＿？！＿＿〜ー．’＿ＡＢＣＤＥＦＧＨＩＪＫＬＭＮＯＰＱＲＳＴＵＶＷＸＹＺ＿＿＿＿＿' + DAKU + kata(DAKU) + 'ぱぴぷぺぽパピプペポ',
  from: 0x38000, to: 0x40000, pointer: 0x1107, busy: 0x504, // busy: not zero while a text is being written
  // commands, read from the game's own code: how many bytes follow each; the others fill in a name, a team or a number (shown as ○○)
  args: { 0xea: 1, 0xf1: 1, 0xf2: 1, 0xf3: 1, 0xf4: 2, 0xf5: 2, 0xf6: 1 }, windows: 0x1b7dc, fresh: [0xf3, 0xf4, 0xfa], filled: [0xd8, 0xef],
  names: { 大空翼: 'おおぞらつばさ' },
  about: 'Based on the football manga Captain Tsubasa: 大空翼 Tsubasa Ozora now plays for São Paulo FC in Brazil. The game writes almost everything in kana: give words their usual kanji dictionary form. Much of the text is an excited match commentator. People: つばさ/ツバサ Tsubasa, みさき/ミサキ Misaki, ひゅうが/ヒュウガ Hyuga, わかばやし Wakabayashi, まつやま Matsuyama, いしざき Ishizaki, ロベルト Roberto, シュナイダー Schneider, ナポレオン Napoleon, シェスター Schester, ミューラー Müller. リオカップ is the Rio Cup, フラメンゴ Flamengo, コリンチャンス Corinthians, ユニバーサル・ユース a youth tournament. ○○ stands for a name, team, technique or number that the game fills in.',
}];

// the name inside a cartridge: Latin letters, or half-width katakana
const title = (b) => new TextDecoder('shift_jis').decode(b).normalize('NFKC').trim();

// キャプテン翼III: a table of addresses leads to small programs that place letters on the screen. They are followed the way the game does it, and cut where it clears the screen.
export function scenes(r, p) {
  const word = (a) => p.from + ((r[a] | r[a + 1] << 8) & 0x7fff), seen = new Set(), out = new Map(), todo = [], inside = (a) => a >= p.from && a < p.to; let first = p.to, pos = 0;
  for (let a = p.from; a < first; a += 2) { const t = word(a); if (r[a + 1] & 0x80) { first = Math.min(first, t); todo.push([t, null]); } }
  // parts: the pieces of the file one text is made of; several texts can share an ending, and the game can choose between endings
  const keep = (o, more) => { const v = tidyUp(o.t); if (!v || !o.parts.length) return null; const at = o.parts[0][0] + (o.way ? o.way * 0x1000000 : 0); if (!out.has(at)) out.set(at, { ...v, at, end: o.parts.at(-1)[1], parts: o.parts, chain: more, box: o.box && { x0: o.box[0] * 8, x1: o.box[1] * 8 + 8, y0: Math.max(0, o.box[2] * 8 - 8), y1: o.box[3] * 8 + 8 } }); return out.get(at); };
  while (todo.length) {
    let [a, o, depth = 0] = todo.shift(), prev = null; o ||= { t: '', parts: [] }; let start = 0;
    let x = 0; // where the letters go: a cell of the picture, 32 to a row
    const spot = (k) => { const col = (pos & 31) + x, row = (pos >> 5) & 31; x += k; if (!pos) return; const b = o.box; o.box = b ? [Math.min(b[0], col), Math.max(b[1], col + k - 1), Math.min(b[2], row), Math.max(b[3], row)] : [col, col + k - 1, row, row]; }, go = (to) => { pos = to; x = 0; };
    const joined = () => o.t !== '', close = (e) => { if (start) o.parts = [...o.parts, [start, e]]; start = 0; }, flush = (e, more) => { close(e); const v = keep(o, more); if (v) prev = v; else if (!more && prev) prev.chain = false; o = { t: '', parts: [] }; };
    for (let n = 0; n < 4000; n++) {
      if (!inside(a) || (!joined() && seen.has(a))) { flush(a, false); break; } if (!joined()) seen.add(a); const c = r[a];
      if (c < 0xd8) { start ||= a; o.t += p.chars[c] ?? '＿'; if (c) spot(1); else x++; a++; continue; }
      if (c === 0xf8 || c === 0xfe) { flush(a, false); break; }
      if (c === 0xfb) { close(a); a = word(a + 1); start = joined() ? a : 0; continue; }
      if (c === 0xff) { close(a); let low = p.to; for (let b = a + 2; b < low && inside(b); b += 2) { const x = word(b); if (x <= b || !inside(x)) break; low = Math.min(low, x); if (!joined()) todo.push([x, null]); else if (depth < 3) { todo.push([x, { t: o.t, parts: [...o.parts, [x, x]], way: x, box: o.box }, depth + 1]); todo.push([x, null]); } } break; }
      if (p.fresh.includes(c)) flush(a, true); else if (c === 0xfc || c === 0xf5) o.t += o.t && '\n'; else if (c === 0xea) { o.t += '〜'.repeat(r[a + 1]); spot(r[a + 1]); } else if (c >= p.filled[0] && c <= p.filled[1]) { start ||= a; o.t += '○○'; spot(7); }
      if (c === 0xfc) go(pos + 0x40); else if (c === 0xf5) go(r[a + 1] | r[a + 2] << 8); else if (p.windows && (c === 0xf3 || c === 0xf4)) { const q = p.windows + 2 * (c === 0xf3 ? 16 + r[a + 1] : r[a + 2] >> 4); go(r[q] | r[q + 1] << 8); }
      a += 1 + (c === 0xfa ? (r[a + 1] === 0xff ? 1 : 4) : p.args[c] ?? 0);
    }
  }
  // an ending alone ("っている！") is no text of its own
  const inner = new Set([...out.values()].flatMap((v) => v.parts.slice(1).map((x) => x[0]))); for (const at of inner) if (out.has(at)) out.delete(at);
  return [...out.values()].sort((x, y) => x.parts[0][0] - y.parts[0][0] || x.at - y.at);
}
function tidyUp(t) {
  let text = t.replace(/・{2,}/g, '…').replace(/〜{2,}/g, '〜〜').replace(/[\s　]*\n[\s　]*/g, '　').replace(/　{2,}/g, '　').trim(); const quoted = text.startsWith('「'); text = text.replace(/^「/, '');
  return text.length > 1 && /[ぁ-ゖァ-ヶ]/.test(text) && !text.includes('＿') ? { speaker: '', text, quoted } : null;
}

export function gameFor(rom, custom) {
  const o = rom.length % 1024 === 512 ? 512 : 0, r = o ? rom.subarray(o) : rom;
  const p = custom || PROFILES.find((x) => r.length === x.size && title(r.subarray(0x7fc0, 0x7fd5)) === x.name.normalize('NFKC'));
  if (!p) return null;
  const cut = new Set(p.cuts), list = [], at = new Map(); if (p.read) { list.push(...p.read(r, p)); list.forEach((v, i) => at.set(v.at, i)); }
  // the text is cut into speeches; tables of addresses stand between some blocks and must be stepped over
  else for (let s = p.from; s < p.to;) {
    let e = s; while (e < p.to && !cut.has(r[e])) e++;
    let a = s; while (a < e && r[a] === 0) a++; if (a - s < 4) a = s;
    for (let k = a, moved = true; moved && k < e;) {
      moved = false;
      for (let off = 0; off < 3 && !moved; off++) {
        let b = k + off, n = 0, up = 0, last = -1; while (b + 3 <= e && r[b + 2] === 0) { if (r[b + 1] === 0) n += 2; const x = r[b] | r[b + 1] << 8; if (x >= last) up++; last = x; b += 3; n++; }
        if (n >= 6 || (n >= 3 && up === n && !off)) { a = k = b; moved = true; }
      }
    }
    const v = decode(r.subarray(a, e)); if (v) { v.at = a; v.end = e; v.chain = r[e] !== 0xff; at.set(a, list.length); list.push(v); }
    s = e + 1;
  }
  function decode(bytes) {
    let t = ''; for (let i = 0; i < bytes.length; i++) { const c = bytes[i]; if (c === p.name2) { t += p.vars?.[bytes[i + 1]] ?? '○○'; i++; continue; } const x = c === p.line ? '\n' : p.macros[c] ?? p.chars[c]; if (x === undefined) return null; t += x; }
    let speaker = '', text = t; const m = t.match(/^([^\n「]{1,8})\n「/); if (m) { speaker = m[1].trim(); text = t.slice(m[1].length + 1); }
    const quoted = text.startsWith('「'); text = text.replace(/^「/, '').replace(/[\s　]*\n[\s　]*/g, '　').replace(/　{2,}/g, '　').trim();
    return text.length > 1 && /[ぁ-ゖァ-ヶ一-鿿]/.test(text) ? { speaker, text, quoted } : null;
  }
  // the speech the game is showing now, or null when no box is open
  let was = null;
  function now(ram) {
    if (p.read) { // the place inside the current piece is counted separately; where texts share an ending, the one that was being shown goes on
      const a = ram[p.pointer] | ram[p.pointer + 1] << 8 | ram[p.pointer + 2] << 16, o = ((a >> 16) & 0x7f) * 0x8000 + (a & 0x7fff) + ram[p.pointer + 5]; if (!(a & 0x8000) || o <= p.from || o > p.to) return was = null;
      const fit = list.map((v, i) => i).filter((i) => list[i].parts.some(([x, y]) => o > x && o <= y + 1)), same = new Set(fit.map((i) => list[i].text)); return was = fit.includes(was) ? was : same.size === 1 ? fit[0] : null;
    }
    const a = ram[p.pointer] | ram[p.pointer + 1] << 8 | ram[p.pointer + 2] << 16, o = ((a >> 16) & 0x7f) * 0x8000 + (a & 0x7fff);
    if (!(a & 0x8000) || o <= p.from || o > p.to) return null;
    let lo = 0, hi = list.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (list[m].at < o) lo = m; else hi = m - 1; }
    const v = list[lo]; return v && o > v.at && o <= v.end + 1 ? lo : null;
  }
  return { ...p, list, now, done: p.busy ? (ram) => ram[p.busy] === 0 : null, find: (a) => at.get(a) };
}
