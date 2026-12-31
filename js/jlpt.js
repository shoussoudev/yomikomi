// JLPT levels of words: Jonathan Waller's lists (CC BY), as corrected by stephenmk (CC BY-SA 4.0). There is no official list, so these are educated guesses.
let map = null, loading = null;
export const parse = (o) => { map = new Map(); for (const [n, l] of Object.entries(o)) for (const w of l.split(',')) map.set(w, +n); };
export const load = () => loading ||= fetch('data/jlpt.json').then((r) => r.json()).then(parse).catch(() => { loading = null; });
export const level = (d) => map?.get(d) || map?.get(d.replace(/する$/, '')) || map?.get(d.replace(/^[おご御]/, '')) || 0; // 5 (easiest) to 1, 0 = on no list
// how much of the text's words someone with N5, N4… vocabulary knows
export function cover(words) { if (!map || !words.length) return null; const all = words.reduce((n, w) => n + w.n, 0), out = {}; let s = 0; for (const l of [5, 4, 3, 2, 1]) { s += words.reduce((n, w) => n + (level(w.d) === l ? w.n : 0), 0); out[l] = Math.round(s / all * 100); } return out; }
