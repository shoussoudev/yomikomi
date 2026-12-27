// Checks Claude's words against JMdict (dict/jmdict-words.gz: "spelling<TAB>readings", most common first).
export const hira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const KANJI = /[々㐀-鿿]/, KANA = /^[ぁ-ゖァ-ヶー]+$/;
let words = null, byKana = null, loading = null;
export function parse(text) {
  words = new Map(); byKana = new Map();
  for (const l of text.split('\n')) {
    const [w, r = ''] = l.split('\t'), rs = r ? r.split(',') : []; words.set(w, rs);
    for (const k of rs) { const h = hira(k), a = byKana.get(h); if (a) a.push(w); else byKana.set(h, [w]); }
    if (!rs.length) { const h = hira(w); if (!byKana.has(h)) byKana.set(h, []); }
  }
}
export const load = () => loading ||= fetch('dict/jmdict-words.gz').then((r) => { if (!r.ok) throw 0; return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text(); }).then(parse).catch(() => { loading = null; });
export const ready = () => !!words;

// Can this spelling be built from real words whose readings add up to `r`?
function builds(w, r, parts = 3) {
  const rs = words.get(w); if (rs && (hira(w) === r || rs.some((x) => hira(x) === r))) return true;
  if (!KANJI.test(w)) return hira(w) === r;
  if (parts <= 1) return false;
  for (let i = 1; i < w.length; i++) {
    const a = w.slice(0, i), ra = KANJI.test(a) ? (words.get(a) || []).map(hira) : [hira(a)];
    for (const x of ra) if (x && r.startsWith(x) && builds(w.slice(i), r.slice(x.length), parts - 1)) return true;
  }
  return false;
}
// '' when fine, otherwise why the word looks invented or misread
export function problem(w) {
  if (!words || !w.c) return '';
  const t = w.t.replace(/[\s　]/g, ''), r = hira(w.r);
  if (KANA.test(t) && KANA.test(w.r) && hira(t).replace(/ー/g, '') !== r.replace(/ー/g, '')) return 'reading';
  if (!KANJI.test(w.d)) return '';
  if (words.has(w.d)) return w.d === w.k && KANA.test(w.r) && !builds(w.d, r) ? 'reading' : '';
  return w.d === w.k && builds(w.d, r) ? '' : 'unknown';
}
// Reading of the dictionary form, for furigana above it.
export function readingOf(w) {
  if (w.d === w.k || !KANJI.test(w.d)) return w.r;
  const r = hira(w.r), same = (x) => { let i = 0; while (i < x.length && x[i] === r[i]) i++; return i; };
  return (words?.get(w.d) || []).map(hira).sort((a, b) => same(b) - same(a))[0] || '';
}
// Real words that the kana could start with, longest first: はかばね -> はかば=墓場, はか=墓...
export function hints(kana) {
  const h = hira(kana.replace(/[\s　]/g, '')), out = []; if (!byKana || !KANA.test(h)) return '';
  for (let n = h.length; n >= 2 && out.length < 4; n--) { const p = h.slice(0, n); if (byKana.has(p)) out.push(`${p}${byKana.get(p).length ? '=' + byKana.get(p).slice(0, 4).join('/') : ''}${n < h.length ? ` (rest: ${h.slice(n)})` : ''}`); }
  return out.join('; ');
}
