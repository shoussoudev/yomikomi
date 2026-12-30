// Games whose text can be read exactly from the player's own file, instead of from the picture.
// Only the alphabet and the places to look are stored here, never the game's text.
const KANA = 'あいうえおかがきぎくぐけげこごさざしじすずせぜそぞただちっつてでとどなにぬねのはばぱひびぴふぶへべほぼぽまみむめもゃやゅゆょよらりるれろわをんァアィイウェエオカガキギクケゲコゴサザシジスゼソゾタダチッツテデトドニノハバパヒビピフブプペボマミムメモャヤュユョラリルレロワン';
const PROFILES = [{
  id: 'a-ranma-akanekodan', title: 'らんま1/2 朱猫団的秘宝', size: 0x180000, name: 'RANMA1/2 AKANEKODAN',
  name2: 0xf7, vars: { 0x1a: '乱馬' }, // F7 + one byte: something the game fills in. 1A is the hero; the others (a price, an item, another person) are shown as ○○
  chars: '　。？！ー…「０１２３４５６７８９ＡＨＯ' + KANA + '雲王乙温化華牙柿間館器鬼橋Ｐ鏡玉九栗斉源玄拳虎五校高叉桜札三四子社朱種　女勝小晶城場森神人水雀寸星生青泉早村太大団男長釘天店刀桃湯道猫能馬白八飯夫負武風　宝魔木夜羅雷乱龍旅良力林輪刹',
  from: 0xa0000, to: 0xaa800, line: 0xfc, cuts: [0xfd, 0xfe, 0xff], macros: { 0xf6: 'かうんだ？' },
  names: { 朱猫: 'あかねこ', 朱猫団: 'あかねこだん', 乱馬: 'らんま', 早乙女: 'さおとめ', 良牙: 'りょうが', 玄馬: 'げんま', 早雲: 'そううん', 九能: 'くのう', 八宝斉: 'はっぽうさい', 猫魔王: 'ねこまおう' },
  about: '朱猫団 is read あかねこだん, the Red Cat Gang; their leader カムサル and his cats end sentences in ニャ. Ｐちゃん is Ryoga turned into a piglet (Akane does not know). 玄馬 turns into a panda. うっちゃん is Ukyo, who speaks Kansai dialect and calls Ranma らんちゃん. コロン is an old woman who calls Ranma ムコどの (son-in-law). 猫拳 is the Cat Fist: Ranma then behaves like a cat. はじゅつの札 is 破術の札, a talisman that breaks spells; まが玉 is 勾玉; だいようさい is 大要塞, a great fortress. ○○ stands for a name, item or number that the game fills in; ○○げん is a price in yuan (元). The guide of Jusenkyo (first scene) and シャンプー speak broken Japanese: particles and small っ go missing (まよて = 迷って, しまた = しまった, こにちは = こんにちは). Explain such words by their correct form.',
  pointer: 0x502, // where the game keeps its place in the text while a box is open
}];

export function gameFor(rom, custom) {
  const o = rom.length % 1024 === 512 ? 512 : 0, r = o ? rom.subarray(o) : rom;
  const p = custom || PROFILES.find((x) => r.length === x.size && String.fromCharCode(...r.subarray(0x7fc0, 0x7fc0 + x.name.length)) === x.name);
  if (!p) return null;
  const cut = new Set(p.cuts), list = [], at = new Map();
  // the text is cut into speeches; tables of addresses stand between some blocks and must be stepped over
  for (let s = p.from; s < p.to;) {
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
  function now(ram) {
    const a = ram[p.pointer] | ram[p.pointer + 1] << 8 | ram[p.pointer + 2] << 16, o = ((a >> 16) & 0x7f) * 0x8000 + (a & 0x7fff);
    if (!(a & 0x8000) || o <= p.from || o > p.to) return null;
    let lo = 0, hi = list.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (list[m].at < o) lo = m; else hi = m - 1; }
    const v = list[lo]; return v && o > v.at && o <= v.end + 1 ? lo : null;
  }
  return { ...p, list, now, find: (a) => at.get(a) };
}
