// Everything the player owns stays in this browser: games, saves, history, words.
let dbp;
const open = () => dbp ||= new Promise((ok, no) => {
  const r = indexedDB.open('yomikomi', 3);
  r.onupgradeneeded = (ev) => {
    const d = r.result; if (ev.oldVersion < 2) d.createObjectStore('srs', { keyPath: 'id' });
    if (ev.oldVersion < 3) d.createObjectStore('roms'); // game files on their own, so that lists stay light
    if (ev.oldVersion >= 1) { if (ev.oldVersion < 3) { const g = r.transaction.objectStore('games'), f = r.transaction.objectStore('roms'); g.openCursor().onsuccess = (e) => { const c = e.target.result; if (!c) return; const { bytes, ...rest } = c.value; if (bytes) f.put(bytes, rest.id); c.update({ ...rest, have: !!bytes }); c.continue(); }; } return; }
    d.createObjectStore('games', { keyPath: 'id' });
    d.createObjectStore('saves');
    d.createObjectStore('history', { keyPath: 'id' }).createIndex('game', 'game');
    d.createObjectStore('words', { keyPath: 'id' });
  };
  r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); }; r.onerror = () => no(r.error); r.onblocked = () => globalThis.alert?.('Yomikomi was updated. Please close its other tabs, then reload this page.');
});
const req = (store, mode, f) => open().then((d) => new Promise((ok, no) => {
  const t = d.transaction(store, mode), r = f(t.objectStore(store));
  t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error);
}));
export const get = (s, k) => req(s, 'readonly', (o) => o.get(k));
export const all = (s) => req(s, 'readonly', (o) => o.getAll());
export const put = (s, v, k) => req(s, 'readwrite', (o) => (k === undefined ? o.put(v) : o.put(v, k)));
export const del = (s, k) => req(s, 'readwrite', (o) => o.delete(k));
export async function putGame({ bytes, ...g }) { if (bytes && !(await req('roms', 'readonly', (o) => o.count(g.id)))) await put('roms', bytes, g.id); return put('games', { ...g, have: true }); }
export const historyOf = (game) => req('history', 'readonly', (o) => o.index('game').getAll(game)).then((l) => l.sort((a, b) => a.t - b.t));

const KEY = 'yomikomi:settings';
export const defaults = {
  device: 'rp2s', lang: 'en', ahead: 'auto', panel: 'bottom', side: 'right', hints: true, big: false, thorPause: false, volume: 0.6,
  apiKey: '', wkToken: '', rubyKnown: false, daily: '10', decks: [], level: '', remind: false, demo: true, tiles: '', swap: false, clear: 'off', clearLast: 'over', clearAll: false, clearKanji: false, model: 'claude-haiku-5-5',
  keys: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', a: 'KeyX', b: 'KeyZ', x: 'KeyS', y: 'KeyA', l: 'KeyQ', r: 'KeyW', start: 'Enter', select: 'ShiftRight', step: 'Space', full: 'KeyF', older: 'BracketLeft', newer: 'BracketRight', menu: 'Escape', review: 'KeyV', clear: 'KeyC' },
  pad: { step: 7, full: 6 },
};
export function loadSettings() {
  try { const s = JSON.parse(localStorage.getItem(KEY)) || {}; return { ...defaults, ...s, keys: { ...defaults.keys, ...s.keys }, pad: { ...defaults.pad, ...s.pad } }; }
  catch { return structuredClone(defaults); }
}
export function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private window */ } }

/* ---------- backup: everything except the games themselves and the API key ---------- */
export async function count() { const s = await entries('saves'); return { words: (await all('words')).length, history: (await all('history')).length, games: new Set(s.map(([k]) => k.split(':')[0])).size }; }
const entries = async (store) => { const k = await req(store, 'readonly', (o) => o.getAllKeys()), v = await all(store); return k.map((x, i) => [x, v[i]]); };
const b64 = (u) => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return { $b: btoa(s) }; };
const pack = (_, v) => (v instanceof Uint8Array ? b64(v) : v);
const unpack = (_, v) => (v && typeof v.$b === 'string' ? Uint8Array.from(atob(v.$b), (c) => c.charCodeAt(0)) : v);
export async function exportAll(settings) {
  const { apiKey, wkToken, device, ...rest } = settings;
  const data = { app: 'yomikomi', version: 1, made: Date.now(), settings: rest, saves: await entries('saves'), words: await all('words'), srs: await all('srs'), history: await all('history'), games: (await all('games')).map(({ have, ...g }) => g) };
  return new Response(new Blob([JSON.stringify(data, pack)]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
}
// only the words in training, to carry them to another device
export async function exportTraining({ decks, level, daily, lang, rubyKnown }) {
  const data = { app: 'yomikomi', version: 1, made: Date.now(), settings: { decks, level, daily, lang, rubyKnown }, saves: [], words: [], history: [], games: [], srs: await all('srs') };
  return new Response(new Blob([JSON.stringify(data)]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
}
// cards from elsewhere: for each word the latest answer counts
const newer = (list, mine) => { const have = new Map(mine.map((c) => [c.id, c])), t = (c) => c.at || c.added || 0; return (list || []).filter((c) => !have.has(c.id) || t(c) > t(have.get(c.id))).map((c) => ({ ...c, ex: c.ex || have.get(c.id)?.ex || null, due: c.due ?? Infinity })); };
export async function restoreTraining(d) { const l = newer(d.srs, await all('srs')); for (const c of l) await put('srs', c); return l.length; }
export async function readBackup(file) {
  try {
    const d = JSON.parse(await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).text(), unpack);
    if (d.app !== 'yomikomi' || d.version !== 1 || ![d.saves, d.words, d.history, d.games].every(Array.isArray)) throw 0;
    delete d.settings?.apiKey; delete d.settings?.wkToken; return d;
  } catch { throw new Error('This is not a Yomikomi backup.'); }
}
export async function restore(d) {
  const have = new Map((await all('games')).map((g) => [g.id, g])), srs = newer(d.srs, await all('srs')), db = await open();
  await new Promise((ok, no) => { // all or nothing
    const t = db.transaction(['saves', 'words', 'history', 'games', 'srs'], 'readwrite'); t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error);
    for (const [k, v] of d.saves) t.objectStore('saves').put(v, k);
    for (const c of srs) t.objectStore('srs').put(c);
    for (const w of d.words) t.objectStore('words').put(w); for (const h of d.history) t.objectStore('history').put(h);
    for (const g of d.games) t.objectStore('games').put({ ...have.get(g.id), ...g, have: !!have.get(g.id)?.have });
  });
}

// First game file inside a .zip, or the file itself.
export async function readRom(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  if (!(buf[0] === 0x50 && buf[1] === 0x4b)) return { name: file.name, bytes: buf };
  const v = new DataView(buf.buffer);
  let e = buf.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('This zip file could not be read.');
  let p = v.getUint32(e + 16, true);
  for (let n = v.getUint16(e + 10, true); n--;) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nl)), at = v.getUint32(p + 42, true);
    if (/\.(sfc|smc|nes|fig|swc)$/i.test(name)) {
      const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = buf.slice(start, start + size);
      if (method === 0) return { name, bytes: raw };
      const s = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return { name, bytes: new Uint8Array(await new Response(s).arrayBuffer()) };
    }
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  throw new Error('No NES or SNES game found in this zip file.');
}
export async function hash(bytes) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...d.slice(0, 10)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
