// Finds a game's text in the player's own file without knowing the game: first by the usual orders of the kana, then with lines Claude has already read from the screen.
// Runs in the browser (in a worker) and in Node for tests. Nothing found here ever leaves the device.
const SEION = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん';
const MIXED = 'あいうえおかがきぎくぐけげこごさざしじすずせぜそぞただちぢつづてでとどなにぬねのはばぱひびぴふぶぷへべぺほぼぽまみむめもやゆよらりるれろわをん';
const SMALLS = 'ぁあぃいぅうぇえぉおかがきぎくぐけげこごさざしじすずせぜそぞただちぢっつづてでとどなにぬねのはばぱひびぴふぶぷへべぺほぼぽまみむめもゃやゅゆょよらりるれろゎわゐゑをん';
const kata = (s) => s.replace(/[ぁ-ん]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 96));
const ORDERS = [SEION, MIXED, SMALLS, MIXED.replace('ぢ', ''), MIXED.replace('つづ', 'っつづ'), MIXED.replace('やゆよ', 'ゃやゅゆょよ')].flatMap((o) => [o, kata(o)]);
const WORDS = ['ました', 'ません', 'わたし', 'それは', 'これは', 'あなた', 'ちから', 'おまえ', 'ところ', 'そんな', 'こんな', 'ください', 'している', 'だから', 'ですか', 'でした', 'ここは', 'いただ', 'しまし', 'ありま', 'もので', 'なにか', 'ひとつ', 'ほかに', 'どうし', 'みんな', 'てくれ', 'なので', 'たのは', 'からの', 'わかり', 'ところで', 'たたかい', 'わたしは', 'ことは', 'このまち'];
const KANA = /[ぁ-ゖァ-ヺー]/;
export const norm = (t) => t.normalize('NFKC').replace(/[\s　]+/g, '　').replace(/[‥⋯]/g, '…').replace(/\.{2,}/g, '…').trim();


const read = (rom, w, big) => (w === 1 ? (p) => rom[p] : big ? (p) => rom[p] << 8 | rom[p + 1] : (p) => rom[p + 1] << 8 | rom[p]);

// 1. The usual orders: how often do everyday words appear, for each place the kana could start at? One pass for all words and orders.
const PROBES = new Map(); // difference of the first three letters -> [{ order, word, d }]
ORDERS.forEach((order, o) => { const ix = new Map([...order].map((c, i) => [c, i])); WORDS.forEach((word, n) => {
  const d = [...(order.includes('ア') ? kata(word) : word)].map((c) => ix.get(c)); if (d.includes(undefined) || new Set(d).size < 3) return;
  const key = (d[1] - d[0] & 255) << 8 | (d[2] - d[0] & 255); PROBES.set(key, [...(PROBES.get(key) || []), { o, n, d }]); }); });
const TABLE = new Uint8Array(65536); for (const k of PROBES.keys()) TABLE[k] = 1;
export function blind(rom) {
  const votes = new Map();
  for (const w of [1, 2]) for (const big of w === 1 ? [1] : [1, 0]) {
    const at = read(rom, w, big);
    for (let p = 0, e = rom.length - 8 * w; p < e; p++) {
      const a = at(p), x = at(p + w) - a, y = at(p + 2 * w) - a; if (x > 127 || x < -127 || y > 127 || y < -127) continue; const key = (x & 255) << 8 | (y & 255); if (!TABLE[key]) continue;
      for (const { o, n, d } of PROBES.get(key)) {
        if (d[1] - d[0] !== x || d[2] - d[0] !== y || (d.length > 3 && at(p + 3 * w) - a !== d[3] - d[0])) continue;
        const base = a - d[0]; if (base < 0 || (w === 1 && base + ORDERS[o].length > 256)) continue;
        const k = `${w}${big}:${o}:${base}`, v = votes.get(k) || { n: 0, words: new Set(), seen: new Map(), w, big: !!big, base, order: ORDERS[o] }; v.n += d.length > 3 ? 4 : 1; v.words.add(n); for (const i of d) v.seen.set(i, (v.seen.get(i) || 0) + 1); votes.set(k, v);
      }
    }
  }
  const list = [...votes.values()].filter((v) => v.words.size >= 4).map((v) => ({ ...v, words: v.words.size, score: v.n * v.words.size })).sort((a, b) => b.score - a.score);
  return list.slice(0, 6).map(starting); // the next step tells a real alphabet from a chance one
}
function starting(best) {
  // games leave out rare letters or add small ones, which moves all that follow: only letters met in several words count, and those right between them
  const list = [...best.order], know = new Map([...best.seen].filter(([, n]) => n >= Math.min(3, best.n / 12)).map(([i]) => [list[i], best.base + i])); between(know);
  return { ...best, know };
}

const split = (c) => { const d = c.normalize('NFD'); return d.length > 1 && /[\u3099\u309a]/.test(d) ? [d[0], d[1]] : null; };
const marks = { one: (t) => t, after: (t) => [...t].map((c) => split(c)?.join('') ?? c).join(''), before: (t) => [...t].map((c) => split(c)?.reverse().join('') ?? c).join('') };
const count = (m, k, n = 1) => m.set(k, (m.get(k) || 0) + n);
const top = (m) => [...m].sort((a, b) => b[1] - a[1])[0];

// Everyday phrases with a single unknown letter: what stands there, all over the file, is most likely that letter.
const PHRASES = `ありません ありました ありがとう あります でしょう ましょう しましょう なければ ならない わからない わかった わかりました だった だったら なった もらった しまった しまいました いった いっしょ ちょっと きっと もっと ずっと やっと じゃない じゃあ しゃべ だれか だれも なんだ なんて なんでも ほんとう ほんとに どうして どうやら どうしても どうぞ みんな みんなで これから それから それでは それなら そのため だけど けれど けれども かもしれ かもしれない らしい ところが ようだ ように ような すこし すごい すぐに まもる まって まずは まだまだ もういちど もしかして よろしく おねがい おかげ おれたち わたしたち ぼくたち あいつ やつら やっつけ たすけ たたかう つぎの つかう つよい つれて ひとり ふたり ふしぎ へんな ほしい むかし むすめ むらの めずらし もどって ゆるさ ゆるして よかった より れない られる られた られて かならず かえって かえる きみは きをつけ ください くれた くれる くれない くらい こども このあたり さあ さがして さっき しらない しって そうだ そうか そうです そろそろ てつだ とても とにかく などの にげろ ねむ のむ はいって はじめ はやく ひどい みつけ みせて もの ぜんぶ ぜったい おぼえ えらぶ わるい わすれ を もって をもって をつかって をてにいれた てにいれた`.split(' ').filter((x) => x.length >= 4);
export function phrases(rom, seed) { // ゛ and ゜ can be part of the letter, or stand after or before it
  return ['one', 'after', 'before'].map((style) => solve(rom, seed, style)).reduce((a, b) => (b.hits > a.hits ? b : a));
}
function solve(rom, seed, style) {
  let hits = 0; const { w, big } = seed, at = read(rom, w, big), know = new Map(seed.know), all = [...PHRASES, ...WORDS.filter((x) => x.length > 3)].map((x) => [...marks[style](x)]);
  for (let round = 0; round < 12; round++) {
    const votes = new Map(), kinds = new Map(), probes = new Map(); // every letter of every phrase is doubted once, also those thought known
    for (const p of all) for (const c of new Set(p)) { const holes = p.flatMap((x, i) => (x === c ? [i] : [])); if (p.length - holes.length < 3 || p.some((x) => x !== c && !know.has(x))) continue; const i = p.findIndex((x) => x !== c), k = know.get(p[i]); probes.set(k, [...(probes.get(k) || []), { p, i, c, holes }]); }
    for (let o = 0, e = rom.length - 12 * w; o < e; o++) { const l = probes.get(at(o)); if (l) for (const { p, i, c, holes } of l) { const s = o - i * w; if (s < 0) continue; let ok = true; for (let j = 0; ok && j < p.length; j++) if (p[j] !== c) ok = at(s + j * w) === know.get(p[j]); if (!ok) continue; const v = at(s + holes[0] * w); if (holes.some((h) => at(s + h * w) !== v)) continue; const m = votes.get(c) || new Map(); m.set(v, (m.get(v) || 0) + 1); votes.set(c, m); const q = c + v; kinds.set(q, (kinds.get(q) || new Set()).add(p)); } }
    hits = [...votes.values()].reduce((n, m) => n + top(m)[1], 0); const claim = new Map(); for (const [c, m] of votes) {
      const sum = [...m.values()].reduce((a, b) => a + b, 0), weight = (k) => m.get(k) * kinds.get(c + k).size ** 2, k = [...m.keys()].sort((a, b) => weight(b) - weight(a))[0], s = m.get(k); // many different phrases say more than one that is repeated
      if (s >= 3 && s / sum > 0.5 && (claim.get(k)?.[1] || 0) < weight(k)) claim.set(k, [c, weight(k)]);
    }
    let n = 0; for (const [k, [c]] of claim) { if (know.get(c) === k) continue; for (const [x, v] of know) if (v === k) know.delete(x); know.set(c, k); n++; } n += between(know); if (!n) break;
  }
  return { ...seed, know, style, hits };
}

// 2. Lines already read from the screen. A line is laid along the file, allowing for line breaks, and every letter that is not known yet gets a proposal.
// clue: array of letters. know: letter -> code. Returns { cost, from, to, pairs, extra } or null.
function lay(clue, know, back, at, w, from, to) {
  const n = clue.length, m = to - from, W = m + 1, D = new Float32Array((n + 1) * W), B = new Uint8Array((n + 1) * W); // the start and end in the file are free
  for (let i = 1; i <= n; i++) {
    const c = clue[i - 1], k = know.get(c), space = c === '　', skip = space ? 0.2 : 2; D[i * W] = D[(i - 1) * W] + skip; B[i * W] = 2;
    for (let j = 1; j <= m; j++) {
      const v = at(from + (j - 1) * w), known = back.has(v), pair = k !== undefined ? (k === v ? 0 : 3) : known ? 3 : 0.3;
      const a = D[(i - 1) * W + j - 1] + pair, b = D[(i - 1) * W + j] + skip, d = D[i * W + j - 1] + (known ? 2 : 0.6), x = Math.min(a, b, d); D[i * W + j] = x; B[i * W + j] = x === a ? 1 : x === b ? 2 : 3;
    }
  }
  let j = 0; for (let x = 1; x <= m; x++) if (D[n * W + x] < D[n * W + j]) j = x; const cost = D[n * W + j], end = j, pairs = [], extra = []; let i = n;
  while (i > 0) { const b = B[i * W + j]; if (b === 1) { i--; j--; pairs.push([i, from + j * w]); } else if (b === 2) i--; else { j--; extra.push([i, from + j * w]); } }
  return { cost: cost / n, from: from + j * w, to: from + end * w, pairs: pairs.reverse(), extra };
}
// where in the file could this line be? Looks for a run of letters that are all known.
function places(clue, know, rom, w, at) {
  const runs = []; for (let i = 0; i < clue.length; i++) { let n = 0; while (i + n < clue.length && know.has(clue[i + n]) && n < 7) n++; if (n >= 4) runs.push([i, n, new Set(clue.slice(i, i + n)).size]); }
  runs.sort((a, b) => b[2] - a[2]); const found = new Set();
  for (const [i, n] of runs.slice(0, 5)) {
    const code = clue.slice(i, i + n).map((c) => know.get(c)), first = code[0]; let hits = 0;
    for (let p = 0, e = rom.length - n * w; p < e && hits < 30; p++) { if (at(p) !== first) continue; let k = 1; while (k < n && at(p + k * w) === code[k]) k++; if (k === n) { found.add(p - i * w); hits++; } }
  }
  return [...found];
}
export function grow(rom, clues, start) {
  const { w, big } = start, at = read(rom, w, big); let best = null;
  for (const style of start.style ? [start.style] : ['one', 'after', 'before']) {
    const texts = clues.map((c) => [...marks[style](norm(c))]), know = new Map(start.know), sure = new Set(know.keys()); let laid = [], lines = new Map();
    for (let round = 0; round < 6; round++) {
      const was = new Map(laid.map((l) => [l.n, l])), back = new Map([...know].map(([c, k]) => [k, c])), votes = new Map(), breaks = new Map(), agree = new Map(), against = new Map(), propose = (m, c, v) => { const o = m.get(c) || new Map(); count(o, v); m.set(c, o); }; laid = [];
      for (const [n, clue] of texts.entries()) {
        if (clue.length < 4) continue; let good = null;
        for (const p of was.get(n)?.cost < 0.3 ? [was.get(n).from] : places(clue, know, rom, w, at)) { const a = Math.max(0, p - 12 * w), b = Math.min(Math.floor((rom.length - a) / w), clue.length + 40), l = lay(clue, know, back, at, w, a, a + b); if (!good || l.cost < good.cost) good = l; }
        if (!good || good.cost > 0.45) continue; laid.push({ n, ...good }); const ok = new Set(good.pairs.filter(([i, p]) => know.get(clue[i]) === at(p)).map(([i]) => i));
        // new letters: short runs of unknown letters on unknown codes, with letters that agree on both sides
        for (let x = 0; x < good.pairs.length; x++) {
          const [i, p] = good.pairs[x], c = clue[i], v = at(p); if (ok.has(i)) { count(agree, c); continue; }
          const next = (y) => y + 1 < good.pairs.length && good.pairs[y + 1][0] === good.pairs[y][0] + 1 && good.pairs[y + 1][1] === good.pairs[y][1] + w, before = x > 0 && next(x - 1) && ok.has(i - 1);
          if (know.has(c)) { if (before && next(x) && ok.has(i + 1)) propose(against, c, v); continue; } // a letter that was guessed wrong
          if (!before) continue; let y = x; while (next(y) && !ok.has(good.pairs[y + 1][0])) y++;
          const z = good.pairs[y], f = good.pairs[y + 1], run = good.pairs.slice(x, y + 1); // what follows may stand on the next line
          const closed = next(y) || (!f && run.length === 1) || (f && ok.has(f[0]) && f[0] - z[0] <= 2 && f[1] - z[1] <= 2 * w); if (run.length > 3 || !closed) continue;
          if (run.every(([a, b]) => !know.has(clue[a]) && !back.has(at(b)))) for (const [a, b] of run) propose(votes, clue[a], at(b));
        }
        for (const [i, p] of good.extra) if (i > 0 && i < clue.length && !back.has(at(p))) count(breaks, at(p));
      }
      lines = breaks; let grew = 0; for (const [c, v] of against) { const [k, n] = top(v); if (n >= 2 && n > (agree.get(c) || 0)) { const was = back.get(k); if (was !== undefined && was !== c && (agree.get(was) || 0) >= n) continue; back.delete(know.get(c)); know.delete(was); know.set(c, k); back.set(k, c); grew++; } }
       const used = new Map();
      for (const [c, v] of votes) { const [k, s] = top(v), all = [...v.values()].reduce((a, b) => a + b, 0); if (s >= 2 && s / all > 0.6) { const u = used.get(k); if (!u || u[1] < s) used.set(k, [c, s]); } }
      for (const [k, [c]] of used) if (!back.has(k)) { know.set(c, k); grew++; }
      grew += between(know); if (!grew) break;
    }
    const score = laid.reduce((s, l) => s + texts[l.n].length * (1 - l.cost), 0); if (!best || score > best.score) best = { w, big, style, know, sure, laid, lines, score, seen: laid.length, of: texts.filter((t) => t.length >= 4).length };
  }
  return best;
}
// letters between two known neighbours of an order, when the distance fits exactly and no other order says otherwise
function between(know) {
  const taken = new Set(know.values()), want = new Map(), digits = '0123456789'; let n = 0;
  for (const o of [...ORDERS, digits]) { const l = [...o]; let a = -1; for (let i = 0; i < l.length; i++) { if (!know.has(l[i])) continue; if (a >= 0 && i - a > 1 && i - a < 7 && know.get(l[i]) - know.get(l[a]) === i - a) for (let k = a + 1; k < i; k++) { const c = know.get(l[a]) + k - a; if (!know.has(l[k]) && !taken.has(c)) want.set(c, (want.get(c) || new Set()).add(l[k])); } a = i; } }
  const once = new Map(); for (const [, l] of want) for (const c of l) count(once, c);
  for (const [c, l] of want) if (l.size === 1 && once.get([...l][0]) === 1) { know.set([...l][0], c); n++; } return n;
}

// 3. The speeches: pieces of the file made only of known letters, between codes that were seen to end a line from the screen.
export function speeches(rom, found) {
  const { w, big, know, laid, lines } = found, at = read(rom, w, big), back = new Map([...know].map(([c, k]) => [k, c])), before = new Map(), after = new Map(), total = [...lines.values()].reduce((a, b) => a + b, 0);
  for (const l of laid) { count(after, at(l.to)); if (l.from >= w) count(before, at(l.from - w)); }
  const line = new Set([...lines].filter(([k, n]) => n >= Math.max(2, total * 0.05) && !back.has(k)).map(([k]) => k));
  const cuts = new Set([...after, ...before].filter(([k, n]) => n >= 2 && !back.has(k) && !line.has(k)).map(([k]) => k));
  // only where the file is dense with text: near the lines that were found, and whatever follows on from there
  const step = 64 * w, dense = (p) => { let n = 0, kana = 0; for (let q = p; q < p + step && q < rom.length - 1; q += w) { const c = back.get(at(q)); if (c || cuts.has(at(q)) || line.has(at(q))) n++; if (c && KANA.test(c)) kana++; } return n > 48 && kana > 26; };
  const blocks = new Map(); for (const l of laid) for (const dir of [1, -1]) { let miss = 0; for (let b = Math.floor(l.from / step); b >= 0 && b * step < rom.length && miss < 6; b += dir) { if (dir < 0 && blocks.has(b) && blocks.get(b) === dir) break; if (dense(b * step)) { miss = 0; blocks.set(b, dir); } else miss++; } }
  const near = (p) => { const b = Math.floor(p / step); return blocks.has(b) || blocks.has(b - 1) || blocks.has(b + 1); }, phase = new Set(laid.map((l) => l.from % w));
  const list = [], unknown = new Map(); let lost = 0;
  const order = [...new Set([...blocks.keys()].flatMap((b) => [b - 1, b, b + 1]))].sort((a, b) => a - b), ranges = []; for (const b of order) { if (b < 0) continue; const r = ranges.at(-1); if (r && r[1] === b * step) r[1] += step; else ranges.push([b * step, (b + 1) * step]); }
  for (const [a, z] of ranges) for (const ph of phase) {
    for (let s = a + ph; s < z;) {
      let e = s; while (e < rom.length - w && !cuts.has(at(e)) && e - s < 400 * w) e += w; let t = '', bad = false;
      for (let q = s; q < e; q += w) { const v = at(q), c = line.has(v) ? '\n' : back.get(v); if (c === undefined) { bad = true; count(unknown, v); } else t += c; }
      const kana = [...t].filter((c) => KANA.test(c)).length; if (kana >= 2 && kana > t.length * 0.4) { if (bad) lost++; else if (s > a + ph || laid.some((l) => l.from === s)) { const text = (found.style === 'one' ? t : t.normalize('NFC')); list.push({ at: s, end: e, raw: text }); } } s = e + w;
    }
  }
  return { list, lost, unknown: [...unknown].sort((a, b) => b[1] - a[1]), cuts: [...cuts], line: [...line], ranges };
}

// The quick look at a file, before anyone has played: can its text be found, and how much is there? About a second.
const PAIRS = new Set([...PHRASES, ...WORDS].flatMap((x) => [...x].slice(1).map((c, i) => x[i] + c)));
export function scan(rom) {
  let best = { ok: false, chars: 0 };
  for (const b of blind(rom)) {
    const f = phrases(rom, b), { w, know } = f, at = read(rom, w, f.big), back = new Map([...know].map(([c, k]) => [k, c])), hira = [...know.keys()].filter((c) => /[ぁ-ん]/.test(c)).length; if (hira < 36) continue;
    // text: windows of 48 letters that are mostly known, varied, and follow each other the way Japanese does
    let chars = 0; for (let ph = 0; ph < w; ph++) for (let p = ph; p + 48 * w < rom.length; p += 48 * w) { const seen = new Set(); let n = 0, pairs = 0, last = ''; for (let i = 0; i < 48; i++) { let c = back.get(at(p + i * w)) || ''; if (c) { n++; seen.add(c); } if (/[゙゚]/.test(c)) continue; if (PAIRS.has(last + c)) pairs++; last = c; } if (n >= 22 && seen.size >= 12 && pairs >= 7) chars += 48; }
    if (chars > best.chars) best = { ok: chars >= 1000, hira, chars, w, big: f.big, style: f.style, know: [...know] };
  }
  return best;
}

if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) globalThis.onmessage = (e) => { let r; try { const { ok, chars } = scan(e.data.rom); r = { ok, chars }; } catch (x) { r = { error: String(x) }; } postMessage({ id: e.data.id, ...r }); };
