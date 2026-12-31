// Reads WaniKani progress (read only) and tells how well a word is known.
import { hira } from './dict.js';
import { status as trained } from './srs.js';
import { level } from './jlpt.js';
// without WaniKani: words up to a JLPT level count as known (5 = N5 … 1 = N1, 6 = just starting, 0 = not told)
let base = 0; export const assume = (n) => { base = +n || 0; };
export const aware = () => !!data || base > 0;
const API = 'https://api.wanikani.com/v2/', KEY = 'yomikomi:wk';
let data = null, byWord = new Map(), byKana = new Map(); // data: { user, level, at, stamp, items: { id: [word, 'reading,reading', stage] } }
const clean = (s) => s.replace(/[〜～~]/g, '');
function index() {
  byWord = new Map(); byKana = new Map();
  for (const [w, r, st] of Object.values(data?.items || {})) if (w) {
    const c = clean(w); byWord.set(c, Math.max(st, byWord.get(c) || 0));
    for (const k of (r || w).split(',')) { const h = hira(clean(k)), a = byKana.get(h) || []; a.push(st); byKana.set(h, a); }
  }
}
export function use(d) { data = d; index(); }
export function restore() { try { use(JSON.parse(localStorage.getItem(KEY))); } catch { use(null); } }
export const on = () => !!data;
export function forget() { use(null); try { localStorage.removeItem(KEY); } catch { /* private window */ } }
export function info() { const s = Object.values(data?.items || {}); return data && { user: data.user, level: data.level, at: data.at, known: s.filter((x) => x[2] >= 5).length, learning: s.filter((x) => x[2] > 0 && x[2] < 5).length }; }

// 'known' (Guru and above), 'learning' (Apprentice), 'new', or '' when WaniKani is off or the word is not one to learn
export function status(w) {
  if (!w.c) return ''; const own = trained(w.d); if (own === 'known') return own; if (base && level(w.d) >= base) return own || 'known'; if (!data) return own || (base ? 'new' : '');
  const tries = [w.d, w.d.replace(/する$/, ''), w.d.replace(/^[おごお御]/, ''), w.k]; let st = Math.max(0, ...tries.map((t) => (t && byWord.get(t)) || 0));
  if (!st && /^[ぁ-ゖァ-ヶー]+$/.test(w.d) && w.d.length >= 3) { const a = byKana.get(hira(w.d)); if (a?.length === 1) st = a[0]; } // written in kana, and only one word sounds like that
  return st >= 5 ? 'known' : st > 0 ? 'learning' : own || 'new';
}

async function call(url, token) {
  let r; try { r = await fetch(url, { headers: { Authorization: 'Bearer ' + token, 'Wanikani-Revision': '20170710' }, signal: AbortSignal.timeout(30000) }); } catch { throw new Error('No connection to WaniKani. Try again.'); }
  if (r.status === 401) throw new Error('WaniKani did not accept this token.');
  if (r.status === 429) throw new Error('WaniKani asks for a short break. Try again in a minute.');
  if (!r.ok) throw new Error(`WaniKani answered with an error (${r.status}).`);
  return r.json();
}
let running = null;
export const sync = (token, note) => running ||= run(token, note).finally(() => { running = null; });
async function run(token, note = () => {}) {
  note('Connecting…'); const user = (await call(API + 'user', token)).data, same = data && data.user === user.username && data.stamp;
  const items = same ? structuredClone(data.items) : {}; let stamp = '';
  let url = `${API}assignments?subject_types=vocabulary,kana_vocabulary${same ? '&updated_after=' + encodeURIComponent(data.stamp) : ''}`;
  while (url) {
    const p = await call(url, token); stamp ||= p.data_updated_at || '';
    for (const { data: a } of p.data) { const o = items[a.subject_id]; items[a.subject_id] = [o?.[0] || '', o?.[1] || '', a.hidden ? 0 : a.srs_stage]; }
    url = p.pages.next_url; note(`Reading your progress: ${Object.keys(items).length} words`);
  }
  const ids = Object.keys(items).filter((i) => !items[i][0]);
  for (let i = 0; i < ids.length; i += 400) { // only words not seen before
    let u = `${API}subjects?ids=${ids.slice(i, i + 400).join(',')}`;
    while (u) { const p = await call(u, token); for (const s of p.data) items[s.id] = [s.data.characters || '', (s.data.readings || []).filter((r) => r.accepted_answer !== false).map((r) => r.reading).join(','), items[s.id]?.[2] || 0]; u = p.pages.next_url; }
    note(`Loading words: ${Math.min(i + 400, ids.length)} of ${ids.length}`);
  }
  use({ user: user.username, level: user.level, at: Date.now(), stamp: stamp || data?.stamp || '', items });
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* full or private window */ }
  return info();
}
