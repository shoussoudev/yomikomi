import { createCore, systemFor, BTN } from './core.js';
import { Watcher, findText, compare } from './detect.js';
import { translate, furigana, tidy, whole } from './translate.js';
import * as dict from './dict.js';
import { gameFor } from './games.js';
import * as wk from './wanikani.js';
import * as jiten from './jiten.js';
import * as srs from './srs.js';
import * as jlpt from './jlpt.js';
import * as covers from './covers.js';
import { pad, NAMES } from './pads.js';
import { run as runAll, bare, percent } from './prepare.js';
import * as db from './store.js';

const VERSION = '2026-12-31.8'; // keep the same as version.txt
const $ = (s, r = document) => r.querySelector(s);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k != null && k !== false)); return n; };
const set = db.loadSettings();
const stage = $('#stage'), panel = $('#panel'), overlay = $('#overlay'), canvas = $('#game'), ctx = canvas.getContext('2d', { alpha: false });
let script = null, ready = new Map(), readyDirty = false; // exact text of a known game, and its prepared help by address
let game = null, core = null, pack = null, watcher = null, past = [], words = new Map();
const view = { open: false, i: -1, step: 0, sel: 0, error: '', live: true };
const app = globalThis.YomikomiApp; // only inside the Android app
const thor = () => set.device === 'thor';
const paused = () => overlay.classList.contains('on') || (view.open && (!thor() || set.thorPause || !view.live));

/* ---------- small things ---------- */
let toastT; function toast(t) { const n = $('#toast'); n.textContent = t; n.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => n.classList.remove('on'), 1800); }
const keep = () => db.saveSettings(set);
function keyName(c) { return ({ Space: 'Space', Escape: 'Esc', BracketLeft: '[', BracketRight: ']', ShiftRight: 'Right Shift', ShiftLeft: 'Left Shift', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→' })[c] || c.replace(/^(Key|Digit)/, ''); }
let padSeen = false;
const label = (a) => (padSeen ? ({ step: 'R2', full: 'L2', a: 'A', b: 'B', older: 'Right stick' })[a] : keyName(set.keys[a]));
function spent(u, ms, model, n = 1) {
  const k = 'yomikomi:spent'; let s = { n: 0, usd: 0 }; try { s = JSON.parse(localStorage.getItem(k)) || s; } catch { /* none yet */ }
  if (u) { s.n += n; if (ms) s.ms = [...(s.ms || []), Math.round(ms)].slice(-20); const [i, o] = model.includes('haiku') ? [0.1, 0.5] : [2, 10]; s.usd += (u.in * i + u.out * o) / 1e6; try { localStorage.setItem(k, JSON.stringify(s)); } catch { /* private window */ } }
  const typical = s.ms?.length ? [...s.ms].sort((a, b) => a - b)[s.ms.length >> 1] : 0;
  $('#spent').textContent = s.n ? `${typical ? `Claude takes ${(typical / 1000).toFixed(1)} s, ` : ''}${s.n} translated, about $${s.usd.toFixed(s.usd < 1 ? 3 : 2)}` : '';
}

/* ---------- picture ---------- */
let pic = null;
function draw(rgba, w, h) { if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; pic = null; } pic ||= ctx.createImageData(w, h); pic.data.set(rgba); ctx.putImageData(pic, 0, 0); }
const scratch = document.createElement('canvas');
function crop(rgba, w, h, y0, y1, scale) {
  const a = new OffscreenCanvas(w, h); a.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
  scratch.width = w * scale; scratch.height = (y1 - y0) * scale; const c = scratch.getContext('2d'); c.imageSmoothingEnabled = false;
  c.drawImage(a, 0, y0, w, y1 - y0, 0, 0, scratch.width, scratch.height); return scratch.toDataURL('image/png');
}

/* ---------- sound ---------- */
let ac, node, gain;
async function sound() {
  if (ac) { ac.resume(); return; }
  try {
    ac = new AudioContext({ latencyHint: 'interactive' }); await ac.audioWorklet.addModule('js/audio-worklet.js');
    node = new AudioWorkletNode(ac, 'yomi', { outputChannelCount: [2] }); gain = ac.createGain(); gain.gain.value = set.volume; node.connect(gain).connect(ac.destination);
  } catch { node = null; }
}
let frac = 0;
function pushAudio(src) {
  if (!node) return;
  const ratio = core.sampleRate / ac.sampleRate, n = src.length / 2, out = [];
  let p = frac; for (; p < n - 1; p += ratio) { const i = p | 0, f = p - i; for (let c = 0; c < 2; c++) out.push((src[i * 2 + c] * (1 - f) + src[i * 2 + 2 + c] * f) / 32768); }
  frac = Math.max(0, p - (n - 1)); const b = new Float32Array(out); node.port.postMessage(b, [b.buffer]);
}

/* ---------- running a game ---------- */
let last = 0, owed = 0; const speed = { ms: 0 };
function loop(t) {
  requestAnimationFrame(loop);
  readPads();
  if (!core || paused()) { last = t; owed = 0; return; }
  owed = Math.min(owed + (t - last) * core.fps / 1000, 4); last = t;
  let ran = false; while (owed >= 1) { const t0 = performance.now(); core.run(); speed.ms += (performance.now() - t0 - speed.ms) * 0.02; owed--; ran = true; if (core.frame % 4 === 0 && core.rgba) follow(), watcher.look(core.rgba, core.width, core.height); }
  if (ran && core.rgba && !(view.open && !view.live)) draw(core.rgba, core.width, core.height);
}
// Choosing a game opens its page; nothing runs until Play.
async function choose(name, bytes, demo) {
  try {
    const id = demo ? 'demo' : await db.hash(bytes); if (core && game?.id === id) return menu();
    await keepSave(); if (batch) batch.stop = true; for (const j of jobs.values()) j.ctl.abort();
    const old = await db.get('games', id), known = demo ? null : gameFor(bytes), help = (known && await db.get('saves', id + ':script')) || [], told = await db.historyOf(id);
    await saveReady();
    core = null; view.open = false; sinceAsk = Infinity; lastSave = ''; seen = null; releaseAll(); node?.port.postMessage('clear');
    game = { id, name: demo ? 'Yomikomi demo' : name.replace(/\.[^.]+$/, ''), system: systemFor(name, bytes), notes: old?.notes ?? startNotes(name), shot: old?.shot || '', crc: old?.crc || '', bytes, used: old?.used || 0, demo: !!demo, ...(old?.best ? { best: old.best } : {}) };
    pack = demo ? { help: await (await fetch('demo/help.json')).json(), page: () => core.ram()[0x10] } : null;
    // older answers profit from newer checks
    script = known; ready = new Map(help); if (known) for (const [, h] of help) tidy(h, known.names); past = told; for (const e of past) if (e.at && usable(ready.get(e.at))) e.help = ready.get(e.at); view.i = past.length - 1;
    if (!demo) await db.putGame(game);
    render(); await menu();
  } catch (e) { console.error(e); toast(e.message || 'This game could not be opened.'); }
}
async function launch(state) {
  sound(); toast('Loading…'); const g = game;
  try {
    const c = await createCore(g.system, g.bytes), save = await db.get('saves', g.id + ':sram'); if (game !== g) return;
    c.setSave(save); if (state) { c.run(); if (!c.loadState(state)) toast('This save could not be loaded.'); }
    core = c; c.onAudio = pushAudio; watcher = new Watcher((t, grew) => { const n = script?.now(core.ram()); if (n != null) return picture(n, t); remember(t, grew); prepare(past[past.length - 1]); });
    g.used = Date.now(); if (!g.demo) db.putGame(g);
    releaseAll(); closeOverlay(); render(); toast(g.name);
  } catch (e) { console.error(e); toast(e.message || 'This game could not be started.'); }
}
const startNotes = (name) => (/ranma|らんま/i.test(name) ? 'Based on the manga Ranma ½. People: 乱馬 Ranma (rough, boyish speech), あかね Akane, 玄馬 Genma (Ranma\'s father, turns into a panda), 良牙 Ryoga, シャンプー Shampoo (speaks broken Japanese), ムース Mousse, コロン Cologne, 朱猫団 the Red Cat Gang. 闘気 is the energy used for special moves.' : '');
let lastSave = '';
async function keepSave() {
  if (!core || !game) return; const s = core.getSave(); if (!s) return;
  const h = await db.hash(s); if (h === lastSave) return; lastSave = h; await db.put('saves', s, game.id + ':sram');
}
setInterval(keepSave, 5000); addEventListener('visibilitychange', () => { if (document.hidden) { keepSave(); releaseAll(); ac?.suspend(); schedule(); } else ac?.resume(); });

/* ---------- dialogue history ---------- */
// Known game: a new speech is noted as soon as the game starts writing it, with its exact text.
let seen = null;
function follow() {
  if (!script) return; const n = script.now(core.ram()); if (n === seen) return; seen = n; if (n === null) return;
  const v = script.list[n], w = core.width, h = core.height, last = past[past.length - 1];
  if (last?.at === v.at && Date.now() - last.t < 3000) return;
  const e = { id: `${game.id}:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`, game: game.id, t: Date.now(), w, h, top: Math.round(h * 0.62), bottom: h, sig: null, at: v.at, shot: crop(core.rgba, w, h, 0, h, 1), help: ready.get(v.at) || null };
  push(e); prepare(e);
}
function picture(n, t) { // the box has finished writing: keep that picture
  const e = past[past.length - 1]; if (!e || e.at !== script.list[n].at) return; Object.assign(e, { top: t.top, bottom: t.bottom, sig: t.sig, shot: crop(core.rgba, t.w, t.h, 0, t.h, 1) }); db.put('history', e); if (view.open && view.live) render();
}
function push(e) { past.push(e); db.put('history', e); sinceAsk++; while (past.length > 400) db.del('history', past.shift().id); if (thor()) { if (!view.open) view.i = past.length - 1; render(); } }
function keepReady(at, h) { ready.set(at, h); readyDirty = true; for (const e of past) if (e.at === at) e.help = h; }
async function saveReady() { if (readyDirty && game) { readyDirty = false; await db.put('saves', [...ready], game.id + ':script'); } }
setInterval(saveReady, 4000);
function remember(t, grew) {
  const newest = past[past.length - 1];
  if (grew && newest && (pack || !newest.help) && !(view.open && view.i === past.length - 1)) { past.pop(); db.del('history', newest.id); jobs.get(newest.id)?.ctl.abort(); }
  const known = t.sig && past.findLast((e) => e.sig && compare(e, t) === 'same');
  const e = { id: `${game.id}:${Date.now()}:${Math.random().toString(36).slice(2, 6)}`, game: game.id, t: Date.now(), w: t.w, h: t.h, top: t.top, bottom: t.bottom, sig: t.sig, shot: crop(core.rgba, t.w, t.h, 0, t.h, 1), help: known?.help || pack?.help[pack.page()] || null };
  push(e);
}
function captureNow() {
  if (!core?.rgba) return -1;
  if (script?.now(core.ram()) != null) { seen = undefined; const at = script.list[script.now(core.ram())].at; if (past[past.length - 1]?.at !== at) follow(); else { seen = script.now(core.ram()); const t = findText(core.rgba, core.width, core.height); if (t) picture(seen, t); } return past.length - 1; }
  const t = findText(core.rgba, core.width, core.height), n = past[past.length - 1];
  if (t && n?.sig && compare(n, t) === 'same') return past.length - 1;
  if (t) { sinceAsk = 0; remember(t, watcher.last && compare(watcher.last, t) === 'more'); watcher.last = t; return past.length - 1; }
  // nothing that looks like a text box: still let the player ask about the whole screen
  const w = core.width, h = core.height;
  remember({ w, h, top: 0, bottom: h, sig: null }, false); return past.length - 1;
}

/* ---------- help panel ---------- */
const langs = () => (set.lang === 'both' ? ['en', 'fr'] : [set.lang]);
const usable = (h) => h && langs().every((l) => h.langs.includes(l));
const current = () => past[view.i];
function help(action) {
  if (!core || overlay.classList.contains('on')) return; sinceAsk = 0;
  if (!view.open) {
    const i = captureNow(); if (i < 0) return;
    Object.assign(view, { open: true, live: true, i, step: action === 'full' ? 3 : 1, sel: 0, error: '' }); releaseAll(); node?.port.postMessage('clear');
  } else if (!paused() && captureNow() !== view.i) { Object.assign(view, { i: past.length - 1, step: action === 'full' ? 3 : 1, sel: 0, error: '' }); // two screens: the game moved on
  } else if (action === 'full') view.step = 3;
  else if (view.step < 3) view.step++; else return close();
  render(); fetchHelp();
}
function close() { view.open = false; view.i = past.length - 1; view.error = ''; releaseAll(); render(); if (core?.rgba) draw(core.rgba, core.width, core.height); }
function browse(d) {
  $('#toast').classList.remove('on');
  if (!past.length) return;
  if (!view.open) { if (!core || overlay.classList.contains('on')) return; view.i = captureNow(); Object.assign(view, { open: true, step: 1 }); releaseAll(); }
  const i = Math.max(0, Math.min(past.length - 1, view.i + d)); if (i === view.i && d) { render(); return; }
  Object.assign(view, { i, live: i === past.length - 1, sel: 0, error: '', step: usable(past[i].help) ? view.step : 0 }); render();
}
// Requests that are running, by history entry: { part, ctl }
const jobs = new Map(); let quietUntil = 0, sinceAsk = Infinity;
async function requestHelp(e, ahead, model = set.model) {
  if (usable(e.help) || jobs.has(e.id)) return;
  const from = e.at && script ? script.find(e.at) : undefined, exact = from === undefined ? null : script.list[from];
  const job = { part: null, ctl: new AbortController(), error: '' }, g = game, t0 = performance.now(); jobs.set(e.id, job);
  const shown = () => view.open && current() === e;
  try {
    const at = past.indexOf(e), before = past.slice(Math.max(0, at - 3), at).filter((b) => b.help && e.t - b.t < 3e5).map((b) => ({ text: b.help.lines.map((l) => (l.speaker ? l.speaker + ': ' : '') + l.text).join(' ') }));
    const im = new Image(); im.src = e.shot; await im.decode();
    const c = document.createElement('canvas'); c.width = e.w * 3; c.height = e.h * 3; const x = c.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(im, 0, 0, c.width, c.height);
    const ask = { model, langs: langs(), image: c.toDataURL('image/png'), game: script?.title || g.name, notes: [g.notes, script?.about].filter(Boolean).join(' '), before: exact ? [] : before, script: exact && { ...exact, near: around(from) } }, loaded = dict.load();
    let h = await translate(ask, set.apiKey, (lines) => { job.part = lines; if (shown()) render(); }, job.ctl.signal);
    spent(h.usage, performance.now() - t0, model); await loaded;
    const odd = h.lines.flatMap((l) => l.words).filter(dict.problem);
    if (odd.length) { // invented words: ask once more, with real candidates from the dictionary
      job.part = h.lines; job.checking = true; if (shown()) render();
      const why = 'A dictionary check found problems:\n' + odd.map((w) => `- "${w.t}" as ${w.k} (${w.r}): ${dict.problem(w) === 'unknown' ? 'this word does not exist' : 'the reading does not match the kana on screen or the dictionary'}.${dict.hints(w.t) ? ' Real words that fit the start of the kana: ' + dict.hints(w.t) : ''}`).join('\n') + '\nLook at the screenshot again, fix the word borders, spellings and meanings, correct the translation to match, and give the complete answer again.';
      try { const again = await translate({ ...ask, retry: { raw: h.raw, why } }, set.apiKey, null, job.ctl.signal); spent(again.usage, 0, model); if (again.lines.flatMap((l) => l.words).filter(dict.problem).length <= odd.length) h = again; } catch (err) { if (job.ctl.signal.aborted) throw err; }
    }
    delete h.raw; if (exact) { tidy(h, script.names); named(h, exact); keepReady(e.at, h); } e.help = h; if (job.ctl.signal.aborted) return; await db.put('history', e);
    for (const o of past.slice(-30)) if (o !== e && !usable(o.help) && (e.at ? o.at === e.at : o.sig && e.sig && compare(o, e) === 'same')) { o.help = h; db.put('history', o); }
  } catch (err) {
    if (job.ctl.signal.aborted) return;
    if (ahead) quietUntil = Date.now() + (err.status === 401 ? 36e5 : 6e4); // do not keep failing in the background
    if (shown()) view.error = err.message; return err.message;
  } finally { jobs.delete(e.id); if (shown()) render(); }
}
const around = (i) => [i - 2, i - 1, i + 1].filter((k) => script.list[k] && (k < i ? script.list[k].chain && (k === i - 1 || script.list[k + 1].chain) : script.list[i].chain)).map((k) => script.list[k]);
// The name belongs to the box, not to each sentence, and a speech may continue under the name of the one before.
function named(h, v) { let who = v.speaker, i = script.find(v.at); while (!who && i > 0 && script.list[i - 1].chain && script.list[i].quoted === false) who = script.list[--i].speaker; for (const l of h.lines) l.speaker = who; }

// The player thinks it is wrong: read the screen again with the stronger model.
function readAgain() { const e = current(); if (!e || jobs.has(e.id)) return; if (!set.apiKey) { view.error = 'key'; return render(); } const old = e.help; e.help = null; view.error = ''; requestHelp(e, false, 'claude-sonnet-5-6').then((bad) => { if (bad) { e.help = old; view.error = ''; toast(bad); render(); } }); render(); }
function fetchHelp() {
  const e = current(); if (e?.at && !usable(e.help) && usable(ready.get(e.at))) e.help = ready.get(e.at);
  if (!e || usable(e.help)) return; sinceAsk = 0;
  if (!set.apiKey) { view.error = 'key'; render(); return; }
  view.error = ''; requestHelp(e, false); render();
}
// Get help ready before it is asked for: always, or only while the player keeps using it.
function prepare(e) {
  if (!set.apiKey || !(e.sig || e.at) || usable(e.help) || Date.now() < quietUntil || jobs.size >= 3) return;
  if (set.ahead === 'always' || (set.ahead === 'auto' && sinceAsk <= 10)) requestHelp(e, true);
}
const learnable = () => (current()?.help?.lines || []).flatMap((l) => l.words.filter((w) => w.c).map((w) => ({ w, l })));
const wordId = (w) => w.d + '|' + w.r;
async function toggleWord(e, l, w) {
  const id = wordId(w);
  if (words.has(id)) { await db.del('words', id); words.delete(id); toast(`${w.d} removed`); return; }
  const im = new Image(); im.src = e.shot; await im.decode(); const c = document.createElement('canvas'); c.width = e.w; c.height = e.bottom - e.top; c.getContext('2d').drawImage(im, 0, -e.top);
  const v = { id, d: w.d, dr: dict.readingOf(w), k: w.k, r: w.r, en: w.en, fr: w.fr, sentence: l.text, sEn: l.en, sFr: l.fr, shot: c.toDataURL(), game: game.name, t: Date.now() };
  await db.put('words', v); words.set(id, v); toast(`${w.d} saved`);
}
async function saveWord(i = view.sel) { const it = learnable()[i]; if (!it || view.step < 2) return; await toggleWord(current(), it.l, it.w); render(); }
const kbd = (a, text, f) => el('button', { onclick: f }, el('kbd', { textContent: label(a) }), ' ' + text);
function ruby(p, w, show) { for (const [t, r] of show ? furigana(w.k, w.r) : [[w.t, '']]) p.append(r ? el('ruby', {}, t, el('rt', { textContent: r })) : t); }
// A word inside a sentence: coloured by WaniKani, and without furigana once it is known.
function said(p, w, show) { const st = show ? wk.status(w) : ''; if (!st) return ruby(p, w, show); const s = el('span', { className: 'w ' + st }); if (st === 'known' && !set.rubyKnown) s.append(w.k); else ruby(s, w, true); p.append(s); }
function wordRuby(w, tag = 'span') { const n = el(tag, { lang: 'ja' }); ruby(n, { t: w.d, k: w.d, r: w.dr || dict.readingOf(w) }, true); return n; }
function sentences(lines) {
  const out = []; let n = 0, who = '';
  for (const l of lines) {
    const s = el('div', { className: 'sent' }), p = el('p', { className: 'jp', lang: 'ja' });
    if (l.speaker && l.speaker !== who) s.append(el('p', { className: 'who', lang: 'ja', textContent: l.speaker })); who = l.speaker;
    for (const w of l.words) said(p, w, view.step > 0); if (!l.words.length) p.append(l.text); s.append(p);
    if (view.step >= 3) { langs().forEach((g, i) => l[g] && s.append(el('p', { className: 'tr' + (i ? ' second' : ''), lang: g, textContent: l[g] }))); const note = set.lang === 'fr' && l.note_fr ? l.note_fr : l.note; if (note) s.append(el('p', { className: 'note', textContent: note })); }
    if (view.step >= 2) { const c = el('div', { className: 'chips' }); for (const w of l.words) if (w.c) { const i = n++; c.append(el('button', { className: 'chip ' + wk.status(w) + (i === view.sel ? ' sel' : '') + (words.has(wordId(w)) ? ' saved' : ''), onclick: () => { if (view.sel === i) saveWord(i); else { view.sel = i; render(); } } }, wordRuby(w), ' ' + langs().map((g) => w[g]).join(' / '), dict.problem(w) ? el('span', { className: 'doubt', textContent: ' ?', title: 'Not found in the dictionary' }) : null)); } s.append(c); }
    out.push(s);
  } return out;
}
function render() {
  const e = current(), box = $('#gamebox'), atTop = set.device === 'rp2s' && (set.panel === 'top' || (set.panel === 'auto' && e && (e.top + e.bottom) / 2 > e.h / 2));
  stage.className = `dev-${set.device} ${atTop ? 'at-top' : 'at-bottom'} side-${set.side}${view.open ? ' reading' : ''}${set.big ? ' big' : ''}`;
  $('#device').value = set.device; const old = $('#scroll')?.scrollTop || 0;
  panel.replaceChildren(); panel.hidden = !view.open && !(thor() && core);
  box.style.transform = '';
  if (!panel.hidden) {
    const sc = el('div', { id: 'scroll' }), foot = el('div', { className: 'foot' });
    if (!view.open) {
      if (!past.length) sc.append(el('p', { className: 'tr', textContent: 'Dialogue you read in the game will be listed here.' }));
      for (const h of past.slice(-8).reverse()) sc.append(el('button', { className: 'past', onclick: () => { const i = past.indexOf(h); Object.assign(view, { open: true, live: i === past.length - 1, i, step: 1, sel: 0, error: '' }); render(); fetchHelp(); } }, bandImg(h)));
      foot.append(kbd('step', 'read', () => help('step')), kbd('full', 'show all', () => help('full')));
    } else if (e) {
      if (!view.live) sc.append(el('p', { className: 'when', textContent: `Earlier dialogue, ${view.i + 1} of ${past.length}` }));
      const job = jobs.get(e.id);
      if (job && !usable(e.help)) { if (job.part) sc.append(...sentences(job.part), el('div', { className: 'more' }), job.checking ? el('p', { className: 'when', textContent: 'Checking a doubtful word…' }) : ''); else sc.append(el('div', { className: 'wait' }, el('i')), el('p', { className: 'tr', textContent: 'Reading the screen…' })); }
      else if (view.error === 'key') sc.append(el('p', { className: 'err', textContent: 'Add your Claude API key to translate this game.' }), el('div', { className: 'menu' }, el('button', { className: 'row', textContent: 'Open settings', onclick: () => { close(); settingsPage(); } })));
      else if (view.error) sc.append(el('p', { className: 'err', textContent: view.error }), el('div', { className: 'menu' }, el('button', { className: 'row', textContent: 'Try again', onclick: fetchHelp })));
      else if (usable(e.help)) { if (e.help.lines.length) { sc.append(...sentences(e.help.lines)); if (view.step === 3 && !pack) sc.append(el('button', { className: 'again', textContent: 'Looks wrong? Read again with the stronger model', onclick: readAgain })); } else sc.append(el('p', { className: 'tr', textContent: 'No Japanese text found on this screen.' })); }
      else sc.append(el('p', { className: 'tr', textContent: 'Not translated yet.' }));
      const next = !usable(e.help) && !job ? 'translate' : ['furigana', 'words', 'translation', ''][view.step];
      if (next && !(job && !job.part)) foot.append(kbd('step', next, () => help('step')));
      if (view.step === 3 && past.length > 1) foot.append(kbd('older', 'earlier', () => browse(-1)));
      foot.append(view.step >= 2 && learnable().length ? kbd('a', words.has(wordId(learnable()[view.sel]?.w || {})) ? 'remove word' : 'save word', () => saveWord()) : kbd('older', 'earlier', () => browse(-1)), kbd('b', 'back to game', close));
    }
    panel.append(sc); if (set.hints || !view.open) panel.append(foot); sc.scrollTop = old;
    if (view.step >= 2) $('.chip.sel', sc)?.scrollIntoView({ block: 'nearest' });
  }
  if (view.open && e) {
    if (!view.live) { const im = new Image(); im.onload = () => { if (current() === e && view.open) { canvas.width = e.w; canvas.height = e.h; pic = null; ctx.drawImage(im, 0, 0); } }; im.src = e.shot; } else if (core?.rgba) draw(core.rgba, core.width, core.height);
    if (set.device === 'rp2s' && !(e.top === 0 && e.bottom === e.h)) { // slide the picture so its text stays visible beside the panel
      const H = 320, k = H / e.h, free = H - panel.offsetHeight, y = atTop ? Math.max(0, panel.offsetHeight - e.top * k) : -Math.max(0, Math.min(e.bottom * k - free, e.top * k)); box.style.transform = `translateY(${y}px)`;
    }
  }
}
function bandImg(h) { const c = el('canvas', { width: h.w, height: h.bottom - h.top }); const i = new Image(); i.onload = () => { c.getContext('2d').drawImage(i, 0, -h.top); o.src = c.toDataURL(); }; i.src = h.shot; const o = el('img', { alt: h.help?.lines.map((l) => l.text).join(' ') || 'Earlier dialogue' }); return o; }

/* ---------- pages: home, menu, settings, words ---------- */
let backTo = null;
// rows that follow each other share one framed menu
function framed(nodes) { const out = []; let m = null; for (const n of nodes) { if (n?.classList?.contains('row') || n?.classList?.contains('two')) { if (!m) out.push(m = el('div', { className: 'menu' })); m.append(n); } else { m = null; out.push(n); } } return out; }
// the title and a way back stay in view while the page scrolls
function topped(nodes, back) { nodes = nodes.filter(Boolean); if (!back || nodes[0]?.tagName !== 'H1') return nodes; return [el('div', { className: 'top' }, el('button', { className: 'small back', textContent: '◀ Back', onclick: () => backTo?.() }), nodes[0]), ...nodes.slice(1)]; }
function showPage(nodes, back) { nodes = framed(topped(nodes, back)); backTo = back; overlay.replaceChildren(el('div', { className: 'page' }, ...nodes)); overlay.classList.add('on'); overlay.scrollTop = 0; ($('button.row,.tile', overlay) || $('.back', overlay))?.focus({ preventScroll: true }); releaseAll(); node?.port.postMessage('clear'); }
function closeOverlay() { overlay.classList.remove('on'); overlay.replaceChildren(); document.activeElement?.blur(); releaseAll(); }
// a line under a title; { sys, text } puts the controllers of those consoles in front
const marked = (n, s) => { if (s?.sys) n.replaceChildren(...s.sys.map(pad), s.text); else n.textContent = s; return n; };
const row = (t, f, sub, cls = '') => el('button', { className: 'row ' + cls, onclick: f }, t, sub ? marked(el('small'), sub) : null);
let main = 'home'; // the page that Settings, words and backups return to
const goBack = () => (main === 'game' && game ? menu : home)(), leave = () => (core ? closeOverlay : menu)();
// what Yomikomi can play today
const plays = () => el('p', { className: 'plays' }, el('span', {}, pad('nes'), 'Famicom (NES)'), el('span', {}, pad('snes'), 'Super Famicom (SNES)'));
const studio = () => el('div', { className: 'studio', role: 'img', ariaLabel: 'and beyond (studio)' });
async function home() {
  main = 'home'; await jiten.load().catch(() => {}); await srs.load().catch(() => {}); const waiting = srs.due().length;
  const n = (await shelf()).length;
  showPage([el('img', { className: 'logo', src: 'icon.svg', alt: '' }), el('div', { className: 'mark', textContent: '読み込み' }), el('p', { textContent: 'Play old games. Learn Japanese.' }), plays(),
    set.demo ? row('Try the demo', demo, 'No game or API key needed') : null, row('Start a game', () => gamesPage(), n ? `${n} ${n === 1 ? 'game' : 'games'}` : 'Add your NES and SNES games', 'main'),
    row('Word training', () => trainPage(), waiting ? `${waiting} ${waiting === 1 ? 'review' : 'reviews'} waiting` : 'Learn the words of your games before you play them'), row('Find a game', () => findPage(), 'Levels, and how many of the words you know'), row('Saved words', wordsPage), row('Settings', settingsPage), row('Backup', backupPage), studio()].filter(Boolean), core ? closeOverlay : null);
  $('.page').classList.add('home');
}
const levelOf = (j) => j && j.level != null && `${jiten.levelName(j)} (${(Math.floor(j.level * 10) / 10).toFixed(1)} of 5)`, long = (n) => `${(n < 10000 ? Math.round(n / 100) * 100 : Math.round(n / 1000) * 1000).toLocaleString('en')} characters`;
const credit = () => el('p', { className: 'when' }, 'Levels and word counts: ', el('a', { href: 'https://jiten.moe', target: '_blank', rel: 'noopener', textContent: 'Jiten' }), ', CC BY-SA 4.0.');
const CONSOLES = { nes: 'Famicom', snes: 'Super Famicom', gba: 'Game Boy Advance', gb: 'Game Boy', ps1: 'PlayStation' };
/* ---------- find a game by level ---------- */
let order = 'level', at = 0;
async function findPage() {
  let all; try { all = await jiten.load(); } catch (e) { return toast(e.message); }
  const scores = new Map(); if (wk.aware()) await Promise.all(all.map(async (g) => { try { scores.set(g.id, jiten.score(await jiten.words(g.id))); } catch { /* shown without a score */ } }));
  const pct = (g) => scores.get(g.id)?.pct ?? -1; if (order === 'known' && !scores.size) order = 'level';
  const by = { level: (a, b) => (a.level ?? 9) - (b.level ?? 9), short: (a, b) => a.chars - b.chars, known: (a, b) => pct(b) - pct(a) }[order];
  const item = (g) => row(g.title, () => { at = overlay.scrollTop; gamePage(g); }, { sys: g.sys, text: [pct(g) >= 0 && `You know ${pct(g)}%`, levelOf(g) || 'Not rated by Jiten', long(g.chars), g.english !== g.title && g.english].filter(Boolean).join(' · ') }, 'found');
  const sort = el('select', { ariaLabel: 'Order' }); for (const [v, t] of [['level', 'Easiest first'], ['short', 'Shortest first'], ...(scores.size ? [['known', 'Most known words first']] : [])]) sort.append(el('option', { value: v, textContent: t })); sort.value = order; sort.onchange = () => { order = sort.value; at = 0; findPage(); };
  const now = all.filter(jiten.plays).sort(by), later = all.filter((g) => !jiten.plays(g)).sort(by);
  showPage([el('h1', { textContent: 'Find a game' }), el('div', { className: 'set' }, el('span', {}, 'Order'), sort), wk.aware() ? null : row('What do you already know?', () => knowPage(findPage), 'To see how many of each game\'s words you know'),
    ...now.map(item), later.length ? el('p', { className: 'who', textContent: 'For later: consoles Yomikomi does not play yet' }) : null, ...later.map(item), credit()].filter(Boolean), home);
  overlay.scrollTop = at; if (at) document.activeElement?.blur();
}
async function gamePage(g, back = findPage) {
  await jlpt.load();
  let ws = []; try { ws = await jiten.words(g.id); } catch (e) { toast(e.message); }
  const s = jiten.score(ws), mine = (await db.all('games')).find((x) => x.have && jiten.match(x.name, x.system)?.id === g.id), learn = ws.filter((w) => !s || wk.status(w) === 'new').slice(0, 50), bar = el('div', { className: 'gauge' }, el('i')); if (s) bar.firstChild.style.width = s.pct + '%';
  showPage([el('h1', { textContent: g.title, lang: 'ja' }), el('p', { className: 'tr', textContent: [g.english !== g.title && g.english, g.year, g.sys.map((x) => CONSOLES[x]).join(', ')].filter(Boolean).join(' · ') }),
    el('p', { className: 'tr', textContent: `${levelOf(g) ? levelOf(g) + '. ' : ''}${long(g.chars)}, ${g.words.toLocaleString('en')} different words, ${g.kanji.toLocaleString('en')} kanji.` }),
    jlptLine(ws), s ? el('p', { className: 'tr', textContent: `You know ${s.pct}% of its ${s.all} most used kanji words${s.learning ? `, and are learning ${s.learning} more` : ''}.` }) : null, s ? bar : null,
    mine && back === findPage ? row('Open this game', () => openGame(mine), 'You already have it here', 'main') : null, row('Train its words', () => trainPage(g, () => gamePage(g, back)), 'A few new words a day, before or while you play'), g.own ? null : el('a', { className: 'row', href: jiten.link(g), target: '_blank', rel: 'noopener' }, 'See it on Jiten'),
    learn.length ? el('p', { className: 'who', textContent: s ? 'Learn these first' : 'Most used words' }) : null, ...learn.map((w) => el('div', { className: 'freq' }, wordRuby(w, 'b'), el('span', { textContent: w.en }), el('small', { textContent: [jlpt.level(w.d) && 'N' + jlpt.level(w.d), w.n + '×'].filter(Boolean).join(' · ') }))), credit(), jlptCredit()].filter(Boolean), back);
}
const jlptCredit = () => el('p', { className: 'when', textContent: 'JLPT: lists by Jonathan Waller (CC BY), corrected by stephenmk (CC BY-SA 4.0). The JLPT publishes no word lists, so these are estimates.' });
function jlptLine(ws) { const c = jlpt.cover(ws); return c && el('p', { className: 'tr jlpt', textContent: `With the words of N5 you would know about ${c[5]}% of the kanji words you meet, N4 ${c[4]}%, N3 ${c[3]}%, N2 ${c[2]}%, N1 ${c[1]}%.` }); }
/* ---------- word training ---------- */
// words worth a card: known neither from WaniKani nor from here, and not being learned there already
const fresh = (ws) => ws.filter((w) => !srs.cards.has(w.d) && !['known', 'learning'].includes(wk.status(w)));
const isKnown = (w) => (srs.cards.get(w.d)?.stage || 0) > 0 || ['known', 'learning'].includes(wk.status(w));
// lines from the player's own prepared copies, to show a word where it is used
async function linesOf(list) {
  const out = new Map(), games = await db.all('games');
  for (const g of list) { const mine = games.find((x) => jiten.match(x.name, x.system)?.id === g.id || (game && x.id === game.id && script && g.own));
    for (const [, h] of (mine && await db.get('saves', mine.id + ':script')) || []) for (const l of h.lines) for (const w of l.words) if (w.c && !out.has(w.d)) out.set(w.d, { t: l.words.map((x) => x.t).join(''), w: w.t, tr: l.en || l.fr || '', fr: w.fr || '' }); }
  return out;
}
const MOST = 3;
async function decks() { const all = await jiten.load().catch(() => []); if (set.deck != null) { if (!set.decks.length) set.decks = [set.deck]; delete set.deck; keep(); } return set.decks.map((id) => all.find((g) => g.id === id)).filter(Boolean); }
// one list out of several games: each game counts the same, so words that several games use come first
function mix(lists) { const m = new Map(); lists.forEach((ws, i) => { const all = ws.reduce((n, w) => n + w.n, 0) || 1; for (const w of ws) { const o = m.get(w.d) || { ...w, n: 0, in: [] }; o.n += w.n / all; o.in.push(i); m.set(w.d, o); } }); return [...m.values()].sort((a, b) => b.n - a.n); }
async function trainPage(add = null, back = home) {
  await Promise.all([srs.load(), jlpt.load()]).catch(() => {}); let list = await decks(); const per = +set.daily, again = () => trainPage(null, back);
  if (add && !list.includes(add)) { if (list.length >= MOST) return pickPage(again, `You are training ${MOST} games already. Take one off the list first.`); set.decks = [...list.map((g) => g.id), add.id]; keep(); list = await decks(); }
  let sets = []; try { sets = await Promise.all(list.map((g) => jiten.words(g.id))); } catch (e) { toast(e.message); }
  const all = mix(sets), news = fresh(all), soon = new Set(news.slice(0, per * 14).map((w) => w.d)), share = (ws, f) => Math.floor(ws.reduce((n, w) => n + (f(w) ? w.n : 0), 0) / (ws.reduce((n, w) => n + w.n, 0) || 1) * 100);
  const wait = srs.due(), today = srs.learnedToday(), left = Math.max(0, per - today), n = Math.min(news.length, left || 5), nx = srs.next(), mine = [...srs.cards.values()].filter((c) => !c.knew), three = all.filter((w) => w.in.length === 3).length, two = all.filter((w) => w.in.length === 2).length;
  const daily = choice('New words a day', 'daily', [['5', '5'], ['10', '10'], ['15', '15'], ['20', '20'], ['30', '30']]); daily.querySelector('select').addEventListener('change', again);
  const common = list.length === 2 ? `${two} words in common. They come first.` : list.length === 3 ? `${three} words are in all three games, ${two} more in two of them. They come first.` : '';
  showPage([el('h1', { textContent: 'Word training' }), list.length ? null : el('p', { className: 'tr', textContent: `Learn the words of your games before you play them. Choose up to ${MOST} games to begin.` }),
    ...list.map((g, i) => { const now = share(sets[i] || [], isKnown), then = share(sets[i] || [], (w) => isKnown(w) || soon.has(w.d)), bar = el('div', { className: 'gauge' }, el('i'), el('u')); bar.firstChild.style.width = now + '%'; bar.lastChild.style.width = then - now + '%'; return el('div', { className: 'deck' }, el('b', { lang: 'ja', textContent: g.title }), el('span', { textContent: news.length ? `${now}% now, ${then}% in two weeks` : `${now}%` }), bar); }),
    list.length ? el('p', { className: 'when', textContent: 'Kanji words of each game that you have met.' }) : null, common ? el('p', { className: 'tr common', textContent: common }) : null,
    wait.length ? row(`Review ${wait.length} ${wait.length === 1 ? 'word' : 'words'}`, () => drill(wait, again), 'Words you learned earlier', 'main') : null,
    news.length ? row(left ? `Learn ${n} new ${n === 1 ? 'word' : 'words'}` : `Learn ${n} more`, () => lessons(list, news, n, again), left ? today ? `${today} of ${per} learned today` : 'The most useful ones first' : `Today's ${per} are done`, 'main') : null,
    wk.aware() ? null : row('What do you already know?', () => knowPage(again), 'So that you are not taught words you know'),
    row(list.length ? 'Change games' : 'Choose games', () => pickPage(again), `${list.length} of ${MOST} chosen`),
    daily, reminder(again), mine.length ? el('p', { className: 'when', textContent: `${mine.length} words in training, ${mine.filter((c) => c.stage >= srs.KNOWN).length} known well.${!wait.length && Number.isFinite(nx) ? ` Next review in ${srs.inWords(nx - Date.now())}.` : ''}` }) : null,
    el('p', { className: 'when', textContent: wk.aware() ? 'Words you already know are left out.' : '' }), list.some((g) => !g.own) ? credit() : null].filter(Boolean), back);
}
async function pickPage(back, note = '') {
  const all = await jiten.load().catch(() => []), own = new Set((await shelf()).map((g) => jiten.match(g.name, g.system)?.id)), sets = new Map(); await Promise.all(all.map(async (g) => { try { sets.set(g.id, new Set((await jiten.words(g.id)).map((w) => w.d))); } catch { /* shown without a count */ } }));
  const start = new Set((await decks()).map((g) => g.id)), list = [...all].sort((a, b) => start.has(b.id) - start.has(a.id) || own.has(b.id) - own.has(a.id) || (a.level ?? 9) - (b.level ?? 9)), msg = el('p', { className: 'tr', textContent: note || `Up to ${MOST} games. Words they share are learned once.` });
  const paint = () => rows.forEach((r, i) => { const g = list[i], on = set.decks.includes(g.id), others = set.decks.filter((id) => id !== g.id).map((id) => sets.get(id)).filter(Boolean), same = others.length && sets.get(g.id) ? [...sets.get(g.id)].filter((d) => others.some((s) => s.has(d))).length : 0;
    r.firstChild.data = `${on ? '■' : '□'} ${g.title}`; marked(r.lastChild, { sys: g.sys, text: [others.length && `${same} words in common with ${others.length === 1 ? 'the other' : 'the others'}`, own.has(g.id) && 'your game', levelOf(g), g.english !== g.title && g.english].filter(Boolean).join(' · ') }); });
  const rows = list.map((g) => row(g.title, () => { if (set.decks.includes(g.id)) set.decks = set.decks.filter((id) => id !== g.id); else if (set.decks.length >= MOST) return toast(`Only ${MOST} at a time. Take one off first.`); else set.decks = [...set.decks, g.id]; keep(); paint(); }, ' ', 'pick'));
  paint(); showPage([el('h1', { textContent: 'Choose games' }), msg, ...rows, credit()], back);
}
const card = (c, open) => { const x = el('div', { className: 'card' }), w = { d: c.id, k: c.id, r: c.r, dr: c.r }, lv = jlpt.level(c.id); x.append(open ? wordRuby(w, 'b') : el('b', { lang: 'ja', textContent: c.id }));
  if (open) x.append(el('p', { className: 'mean', textContent: (set.lang === 'fr' && c.ex?.fr) || c.en }));
  if (c.ex) { const i = c.ex.t.indexOf(c.ex.w); x.append(el('p', { className: 'ex', lang: 'ja' }, c.ex.t.slice(0, i), el('mark', { textContent: c.ex.w }), c.ex.t.slice(i + c.ex.w.length)), open && c.ex.tr ? el('p', { className: 'tr', textContent: c.ex.tr }) : ''); }
  if (open && c.in?.length) x.append(el('p', { className: 'when', textContent: `In ${c.in.join(', ')}` }));
  if (open && lv) x.append(el('p', { className: 'when', textContent: `JLPT N${lv}` })); return x; };
// new words: look at each, then answer them once; only then do they count as learned
async function lessons(list, news, n, end) {
  const ex = await linesOf(list).catch(() => new Map()), queue = [...news], take = []; let shown = 0;
  const step = () => {
    if (take.length === n || !queue.length) return take.length ? drill(take.map((w) => ({ id: w.d, r: w.r, en: w.en, ex: w.ex, word: w })), end, true) : end();
    const w = { ...queue[0], ex: ex.get(queue[0].d) }; shown++;
    showPage([el('h1', { textContent: `New word ${take.length + 1} of ${n}` }), card({ id: w.d, r: w.r, en: w.en, ex: w.ex, in: list.length > 1 ? w.in.map((i) => list[i].title) : [] }, true),
      row('Next', () => { queue.shift(); take.push(w); step(); }, '', 'main'), row('I already know it', async () => { queue.shift(); await srs.knew(w, list[w.in[0]].id); step(); }, 'Never ask, show another word instead')], end);
  }; step();
}
function drill(list, end, lesson = null) {
  const queue = [...list], missed = new Set(); let done = 0, right = 0; const total = queue.length;
  const ask = () => {
    if (!queue.length) { return showPage([el('h1', { textContent: lesson ? 'Learned' : 'Done' }), el('p', { className: 'tr', textContent: lesson ? `${total} new ${total === 1 ? 'word' : 'words'}. The first review is in 4 hours.` : `${right} of ${total} known at the first try.` }), row('Continue', end, '', 'main')], end); }
    const c = queue[0], head = el('h1', { textContent: `${done + 1} of ${total}` });
    const reply = async (ok) => { queue.shift(); const first = !missed.has(c.id);
      if (lesson) { if (ok) { await srs.learn(c.word, set.decks[c.word.in[0]]); done++; } else { missed.add(c.id); queue.push(c); } }
      else { if (first) await srs.answer(c, ok); if (ok) { done++; if (first) right++; } else { missed.add(c.id); queue.push(c); } }
      ask(); };
    showPage([head, card(c, false), row('Show the answer', () => showPage([head, card(c, true), row('I knew it', () => reply(true), '', 'main'), row('Not yet', () => reply(false), 'It comes back in a moment')], end), 'Think of the reading and the meaning first', 'main')], end);
  }; ask();
}
async function demo() { sound(); await choose('yomi.sfc', new Uint8Array(await (await fetch('demo/yomi.sfc')).arrayBuffer()), true); if (game?.demo && !core) launch(); else closeOverlay(); }
// The page of the chosen game: before playing, and as the menu while it runs.
async function menu() {
  if (!game) return home(); if (view.open) close(); main = 'game'; if (!overlay.classList.contains('on')) snap();
  const st = await Promise.all([1, 2, 3].map((n) => db.get('saves', `${game.id}:state${n}`))), run = !!core;
  const when = (s) => (s ? new Date(s.t).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : 'Empty');
  if (script) await dict.load(); if (!game) return;
  const done = script ? script.list.length - missing().length : 0, all = script?.list.length;
  await jiten.load().catch(() => {}); const j = game.demo ? null : jiten.match(script?.title || game.name, game.system); let about = j && !j.own ? `${levelOf(j)}, ${long(j.chars)}` : '';
  if (j && !j.own && wk.aware()) { const s = await jiten.words(j.id).then(jiten.score).catch(() => null); if (s) about += `. You know ${s.pct}% of its most used words.`; }
  if (script) { const m = new Map(); for (const h of ready.values()) for (const l of h.lines) for (const w of l.words) if (w.c && !dict.problem(w)) m.set(w.d, wk.status(w)); about = `${long(script.list.reduce((n, v) => n + v.text.length, 0))} of dialogue`; if (wk.aware() && m.size) about += `. You know ${Math.round([...m.values()].filter((x) => x === 'known').length / m.size * 100)}% of the ${m.size} words found so far.`; }
  showPage([el('h1', { textContent: script?.title || game.name }), about ? el('p', { className: 'tr about', textContent: about }) : null,
    run ? row('Continue', closeOverlay, '', 'main') : row('Play', () => launch(), { sys: [game.system], text: game.used ? `Last played ${ago(game.used)}` : NAMES[game.system] }, 'main'),
    ...(run ? [1, 2, 3].map((n) => el('div', { className: 'two' }, row(`Save ${n}`, async () => { await db.put('saves', { t: Date.now(), data: core.saveState() }, `${game.id}:state${n}`); closeOverlay(); toast(`Saved in ${n}`); }, when(st[n - 1])), row(`Load ${n}`, () => { if (!st[n - 1]) return toast('Nothing saved here yet'); core.loadState(st[n - 1].data); watcher.reset(); closeOverlay(); toast(`Loaded ${n}`); })))
      : st.map((x, i) => x && row(`Play from save ${i + 1}`, () => launch(x.data), when(x)))),
    script ? row('Prepare the whole game', () => preparePage(), done === all ? '100% ready: help without waiting, also offline' : !never() ? `Ready, ${all - done} could be better` : done ? `${percent(done, all)} ready` : 'Exact text, help without waiting, also offline') : null,
    past.length || run ? row('Review dialogue', () => reviewPage(), 'Read past scenes with their translation') : null, j ? row('Train its words', () => trainPage(j, menu), 'A few new words a day') : null, j ? row('Level and most used words', () => gamePage(j, menu), 'Difficulty, length, JLPT') : null, row('Saved words', wordsPage), row('Notes for the translator', notesPage, 'Names and ways of speaking in this game'), row('Settings', settingsPage),
    run ? row('Restart game', () => { core.reset(); watcher.reset(); closeOverlay(); }) : null, run || game.demo ? null : row('Remove from my games', removePage), row('Home', home, 'Back to the start screen')].filter(Boolean), run ? closeOverlay : game.demo ? home : gamesPage);
}
function notesPage() {
  const t = el('textarea', { rows: 6, value: game.notes, placeholder: 'Example: シャンプー is a girl who speaks broken Japanese.' });
  t.oninput = () => { game.notes = t.value; if (!game.demo) db.putGame(game); };
  showPage([el('h1', { textContent: 'Notes for the translator' }), t, el('p', { className: 'tr', textContent: 'Sent with each translation to help with names and speech.' })], menu); t.focus();
}
/* ---------- prepare a whole known game in advance ---------- */
let batch = null; // { stop, done, note }
// ready means: the game's exact text, whole sentences, every translation there. Doubtful words are asked again once (answers from before version 2), and with game.best everything is redone by that model.
const good = (h, v) => usable(h) && faithful(h.lines, v) && (h.ok || whole(h)) && (h.v >= 2 || !h.lines.some((l) => l.words.some(dict.problem))) && (!game.best || h.m === game.best);
const missing = () => script.list.map((v, i) => i).filter((i) => !good(ready.get(script.list[i].at), script.list[i]));
const never = () => script.list.filter((v) => !usable(ready.get(v.at))).length;
async function prepareAll(tell) {
  const me = batch = { stop: false, note: '' }, g = game, groups = []; await dict.load(); const todo = missing(), model = g.best || set.model;
  for (let i = 0; i < todo.length;) { const s = []; let n = 0; while (i < todo.length && s.length < 10 && n < 260 && (!s.length || todo[i] - s.at(-1) < 4)) { s.push(todo[i]); n += script.list[todo[i]].text.length; i++; } groups.push(s); }
  const L = langs(), all = script.list; let lock = null;
  // a sleeping screen would cut the connection
  const awake = async () => { try { if (!document.hidden && !me.stop) lock = await navigator.wakeLock?.request('screen'); } catch { /* not allowed now */ } }; awake(); document.addEventListener('visibilitychange', awake);
  const last = new Map(), ask = async (s) => {
    const r = await translate({ model, langs: L, game: script.title, notes: [g.notes, script?.about].filter(Boolean).join(' '), before: [], script: { batch: s.map((i) => all[i]), near: all.slice(Math.max(0, s[0] - 3), s[0]) } }, set.apiKey); spent(r.usage, 0, model, s.length);
    if (game !== g) return [];
    for (const x of r.speeches) { const i = s.length === 1 ? s[0] : s[x.n - 1], v = all[i]; if (!v) continue; if (!faithful(x.lines, v)) { last.set(i, x.lines); continue; } const h = tidy({ lines: x.lines, langs: L, v: 2, m: model }, script.names); if (!whole(h)) { last.set(i, x.lines); continue; } for (const l of h.lines) l.text = v.text; named(h, v); keepReady(v.at, h); }
    return s.filter((i) => !good(ready.get(all[i].at), all[i]));
  };
  const { aside, error } = await runAll({ groups, ask, job: me, tell });
  document.removeEventListener('visibilitychange', awake); lock?.release().catch(() => {}); if (batch === me) batch = null; const asked = me.stop && !error; me.stop = true; if (game !== g) return;
  // last resort, so that no line is asked for ever: the best words and translation there are, from the last answer, then from before
  const joined = (lines, l) => (lines || []).map((x) => x[l]?.trim()).filter(Boolean).join(' '), fr = L[0] === 'fr';
  if (!asked && !error) for (const i of aside) {
    const v = all[i], a = last.get(i), old = ready.get(v.at)?.lines, was = old && faithful(old, v) ? old : null, from = a && faithful(a, v) ? a : was;
    const tr = Object.fromEntries(L.map((l) => [l, joined(a, l) || joined(was, l)])), words = from ? from.flatMap((x) => x.words) : v.text.split(/([\s　]+)/).filter(Boolean).map((t) => ({ t, k: t, r: t, d: t, c: false, ...Object.fromEntries(L.map((l) => [l, ''])) }));
    const note = L.some((l) => !tr[l]) ? (fr ? 'Pas de traduction reçue pour cette phrase.' : 'No translation came back for this line.') : from ? '' : fr ? 'Les mots de cette phrase n’ont pas pu être séparés.' : 'The words of this line could not be separated.';
    const h = tidy({ langs: L, v: 2, m: model, ok: true, lines: [{ speaker: '', text: v.text, note, words, ...tr }] }, script.names); named(h, v); keepReady(v.at, h);
  }
  g.why = error ? `Stopped: ${error.message} What is ready is saved.` : '';
  if (error) toast('The preparation stopped. Its page says why.'); else if (!asked) toast('The whole game is prepared'); tell(g.why);
}
// the answer must contain the game's text, nothing else
const faithful = (lines, v) => bare(lines.map((l) => l.words.map((w) => w.t).join('')).join('')) === bare(v.text);
async function preparePage(note = game?.why || '') {
  if (!dict.ready()) { const g = game; await dict.load(); if (game !== g) return; }
  if (!script) return menu(); const all = script.list.length, left = missing().length, done = all - left, L = langs().length, usd = (n, m) => `About $${Math.max(0.01, n * (m.includes('haiku') ? 0.00012 : 0.002) * (L > 1 ? 1.4 : 1)).toFixed(2)}`, first = never(), using = game.best || set.model;
  const met = new Map(); for (const h of ready.values()) if (usable(h)) for (const l of h.lines) for (const w of l.words) if (w.c && !dict.problem(w)) { const m = met.get(w.d) || { w, l, n: 0 }; m.n++; met.set(w.d, m); }
  const know = [...met.values()], known = know.filter((m) => wk.status(m.w) === 'known').length, learn = know.filter((m) => !wk.aware() || wk.status(m.w) === 'new').sort((a, b) => b.n - a.n).slice(0, 50);
  const bar = el('div', { className: 'gauge' }, el('i')); bar.firstChild.style.width = done / all * 100 + '%';
  const state = (d) => (never() || d === all ? `${percent(d, all)} ready: ${d} of ${all} speeches.` : `All ${all} speeches can be used. ${percent(d, all)} are up to the current quality.`);
  const count = el('p', { className: 'tr', textContent: state(done) }), msg = el('p', { className: /^Stopped/.test(note) ? 'err' : 'tr', textContent: batch ? batch.note : note });
  const tell = (end) => { if (!count.isConnected) return; if (end !== undefined) return preparePage(end); const d = all - missing().length; count.textContent = state(d); bar.firstChild.style.width = d / all * 100 + '%'; msg.textContent = batch?.note || ''; };
  if (batch) batch.tell = tell;
  const go = batch ? row('Pause', () => { batch.stop = true; go.firstChild.data = 'Finishing the current lines…'; }, 'What is ready stays ready', 'main') : left ? row(!first ? game.best ? 'Continue the better version' : `Improve ${left} weak ${left === 1 ? 'line' : 'lines'}` : done ? 'Continue' : 'Start', () => { if (!set.apiKey) return settingsPage(); game.why = ''; prepareAll((e) => batch?.tell ? batch.tell(e) : preparePage.last?.(e)); preparePage(); }, `${usd(left, using)}. ${first ? 'You can play meanwhile.' : 'What is there now stays usable meanwhile.'}`, 'main') : null;
  preparePage.last = tell;
  const best = 'claude-sonnet-5-6', better = !batch && !first && set.apiKey && !(game.best || set.model).includes('sonnet') ? row('Redo everything with the stronger model', () => { game.best = best; db.putGame(game); preparePage(''); }, `${usd(all, best)}, for more careful translations. Asks before it starts.`) : !batch && game.best && left ? row('Keep what is ready instead', () => { delete game.best; db.putGame(game); preparePage(''); }) : null;
  showPage([el('h1', { textContent: script.title }), count, bar, msg, go, better,
    know.length ? el('p', { className: 'tr', textContent: wk.aware() ? `You know ${Math.round(known / know.length * 100)}% of the ${know.length} different words found so far.` : `${know.length} different words found so far.` }) : null,
    learn.length ? el('p', { className: 'who', textContent: wk.aware() ? 'Most useful new words' : 'Most frequent words' }) : null, ...learn.map((m) => el('div', { className: 'freq' }, wordRuby(m.w, 'b'), el('span', { textContent: langs().map((g) => m.w[g]).filter(Boolean).join(' / ') }), el('small', { textContent: m.n + '×' })))].filter(Boolean), menu);
}

/* ---------- review: read a whole scene again after playing it ---------- */
const reveal = new Set(); let showAll = false;
function scenes() { const out = []; for (const e of past) { const s = out.at(-1); if (s && e.t - s.at(-1).t < 12e4) s.push(e); else out.push([e]); } return out; }
function price(n) { let s = {}; try { s = JSON.parse(localStorage.getItem('yomikomi:spent')) || {}; } catch { /* none yet */ } const c = n * Math.max(set.model.includes('haiku') ? 0.0004 : 0.007, s.usd && s.n ? s.usd / s.n : 0); return c < 0.01 ? ', under 1 cent' : `, about $${c.toFixed(2)}`; }
// One text box as plain script. Before it is translated there is no text yet, so its picture stands in.
function reviewItem(e, prev) {
  const n = el('div', { className: 'beat' });
  if (!usable(e.help) && usable(ready.get(e.at))) e.help = ready.get(e.at);
  if (!usable(e.help)) { n.classList.add('raw'); const v = e.at && script?.list[script.find(e.at)]; if (v) n.append(v.speaker ? el('p', { className: 'who', lang: 'ja', textContent: v.speaker }) : '', el('p', { className: 'jp', lang: 'ja', textContent: v.text })); else n.append(bandImg(e)); return n; }
  let who = usable(prev?.help) ? prev.help.lines.at(-1)?.speaker || '' : '';
  e.help.lines.forEach((l, i) => {
    const id = e.id + i, open = reveal.has(id), p = el('p', { className: 'jp', lang: 'ja' }); for (const w of l.words) said(p, w, true); if (!l.words.length) p.append(l.text);
    if (l.speaker && l.speaker !== who) n.append(el('p', { className: 'who', lang: 'ja', textContent: l.speaker })); who = l.speaker;
    const again = (at) => { const m = reviewItem(e, prev); n.replaceWith(m); m.querySelectorAll(at)[at === '.say' ? i : 0]?.focus({ preventScroll: true }); return m; };
    const b = el('button', { className: 'say' + (open ? ' open' : ''), onclick: () => { if (open) reveal.delete(id); else reveal.add(id); again('.say'); } }, p); b.setAttribute('aria-expanded', open);
    if (open || showAll) for (const g of langs()) if (l[g]) b.append(el('p', { className: 'tr', lang: g, textContent: l[g] }));
    n.append(b);
    if (open) {
      const note = set.lang === 'fr' && l.note_fr ? l.note_fr : l.note; if (note) n.append(el('p', { className: 'note', textContent: note }));
      const c = el('div', { className: 'chips' }); for (const w of l.words) if (w.c) c.append(el('button', { className: 'chip ' + wk.status(w) + (words.has(wordId(w)) ? ' saved' : ''), onclick: async () => { await toggleWord(e, l, w); again('.say'); } }, wordRuby(w), ' ' + langs().map((g) => w[g]).join(' / '), dict.problem(w) ? el('span', { className: 'doubt', textContent: ' ?' }) : null)); n.append(c);
    }
  });
  return n;
}
function reviewPage(at) {
  if (!game) return; const all = scenes(), k = Math.max(0, Math.min(all.length - 1, at ?? all.length - 1)), scene = (all[k] || []).filter((e, i, a) => !i || (e.at && e.at !== a[i - 1].at) || !e.sig || !a[i - 1].sig || compare(a[i - 1], e) !== 'same'), prev = (e) => scene[scene.indexOf(e) - 1], todo = scene.filter((e) => !usable(e.help));
  const nodes = new Map(scene.map((e) => [e.id, reviewItem(e, prev(e))]));
  const when = scene[0] && new Date(scene[0].t).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  const go = row(`Translate this scene (${todo.length})`, async () => {
    if (!set.apiKey) return settingsPage(); if (go.dataset.on) return; go.dataset.on = '1'; let done = 0, bad = ''; const queue = [...todo];
    const work = async () => { for (let e; !bad && go.isConnected && (e = queue.shift());) { while (jobs.has(e.id)) await new Promise((r) => setTimeout(r, 200)); bad ||= (await requestHelp(e, false)) || ''; done++; go.firstChild.data = `Translating ${done} of ${todo.length}…`; for (const x of scene) if (usable(x.help) && nodes.get(x.id).classList.contains('raw')) { const m = reviewItem(x, prev(x)); nodes.get(x.id).replaceWith(m); nodes.set(x.id, m); } } };
    await Promise.all([work(), work(), work()]); if (bad) toast(bad); if (go.isConnected) reviewPage(k);
  }, `${todo.length === 1 ? '1 text box' : todo.length + ' text boxes'}${price(todo.length)}`, 'main');
  const small = (t, f, off) => el('button', { className: 'small', textContent: t, onclick: f, disabled: !!off });
  const met = new Map(); for (const e of scene) if (usable(e.help)) for (const l of e.help.lines) for (const w of l.words) if (w.c) met.set(w.d, wk.status(w));
  const score = wk.aware() && met.size ? `You know ${Math.round([...met.values()].filter((x) => x === 'known').length / met.size * 100)}% of ${met.size} words` : '';
  const head = el('div', { className: 'head' }, el('span', { title: scene.length ? when : '' }, score || (scene.length ? when : 'Review')),
    all.length > 1 ? el('span', { className: 'pages' }, small('◀', () => reviewPage(k - 1), k === 0), `${k + 1} / ${all.length}`, small('▶', () => reviewPage(k + 1), k === all.length - 1)) : null,
    scene.some((e) => usable(e.help)) ? small(showAll ? 'Hide translations' : 'Show translations', () => { const y = overlay.scrollTop; showAll = !showAll; reviewPage(k); overlay.scrollTop = y; }) : null, small('Close', leave));
  showPage([head, scene.length ? null : el('p', { className: 'tr', textContent: 'Play for a while. The dialogue you see is recorded and waits for you here.' }), todo.length ? go : null, el('div', { className: 'script' }, ...nodes.values())].filter(Boolean), leave);
  if (!todo.length) $('.say', overlay)?.focus({ preventScroll: true });
}
const choice = (name, key, opts, sub) => { const s = el('select', { ariaLabel: name }); for (const [v, t] of opts) s.append(el('option', { value: v, textContent: t })); s.value = String(set[key]); s.onchange = () => { set[key] = typeof db.defaults[key] === 'boolean' ? s.value === 'true' : s.value; keep(); render(); }; return el('div', { className: 'set' }, el('span', {}, name, sub ? el('small', { textContent: sub }) : null), s); };
const YN = [['true', 'On'], ['false', 'Off']];
const ago = (t) => { const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString(); };
/* ---------- what the player knows already: WaniKani, a JLPT level, or a quick check ---------- */
const LEVELS = { 6: 'just starting', 5: 'N5 words', 4: 'N4 words', 3: 'N3 words', 2: 'N2 words', 1: 'N1 words' };
const setLevel = (n) => { set.level = String(n || ''); wk.assume(set.level); keep(); render(); };
async function knowPage(back = settingsPage) {
  await jlpt.load(); const x = el('select', { ariaLabel: 'JLPT level' }); for (const [v, t] of [['', 'Not set'], ['6', 'Just starting'], ['5', 'N5'], ['4', 'N4'], ['3', 'N3'], ['2', 'N2'], ['1', 'N1']]) x.append(el('option', { value: v, textContent: t })); x.value = set.level; x.onchange = () => setLevel(x.value);
  showPage([el('h1', { textContent: 'What you already know' }), el('p', { className: 'tr', textContent: 'Known words are shown plainly, counted in each game, and left out of word training. One of these is enough.' }),
    row('Quick check', () => quickCheck(back), 'Not sure of your level? Tick the words you know', 'main'), row('WaniKani', wanikaniPage, wk.on() ? `Synced ${ago(wk.info().at)}` : 'Exact, word by word'),
    el('div', { className: 'set' }, el('span', {}, 'JLPT level', el('small', { textContent: 'Words up to this level count as known' })), x), choice('Furigana on known words', 'rubyKnown', YN), jlptCredit()], back);
}
// eight words a level, from N5 up, as long as most of them are known
async function quickCheck(back) {
  await Promise.all([jlpt.load(), jiten.load()]).catch(() => {}); const pool = new Map(); for (const g of (await jiten.load().catch(() => [])).slice(0, 14)) for (const w of await jiten.words(g.id).catch(() => [])) { const o = pool.get(w.d) || { ...w, n: 0 }; o.n += w.n; pool.set(w.d, o); }
  const pick = (l) => { const p = [...pool.values()].filter((w) => jlpt.level(w.d) === l).sort((a, b) => b.n - a.n).slice(0, 80), out = []; while (p.length && out.length < 8) out.push(p.splice(Math.random() * p.length | 0, 1)[0]); return out; };
  const done = (l) => { setLevel(l); showPage([el('h1', { textContent: 'Your starting point' }), el('p', { className: 'tr', textContent: l === 6 ? 'You are just starting: every word will be offered in training.' : `You know most of the N${l} words, so words up to N${l} count as known. This is an estimate: you can change it at any time.` }), row('Continue', back, '', 'main'), row('Do it again', () => quickCheck(back))], back); };
  const step = (l) => {
    const ws = pick(l), on = new Set(); if (ws.length < 4) return done(Math.min(6, l + 1)); let open = false;
    const rows = ws.map((w) => row(`□ ${w.d}`, (e) => { if (!on.delete(w)) on.add(w); e.currentTarget.firstChild.data = `${on.has(w) ? '■' : '□'} ${w.d}`; }, ' ', 'tick'));
    const go = row('Show the answers', () => { if (!open) { open = true; rows.forEach((r, i) => { r.lastChild.textContent = `${ws[i].r}: ${ws[i].en}`; }); go.firstChild.data = 'Continue'; go.lastChild.textContent = 'Untick what you had wrong first'; return; } if (on.size >= ws.length * 0.75) l === 1 ? done(1) : step(l - 1); else done(l + 1); }, 'Tick the words you can read and understand', 'main');
    showPage([el('h1', { textContent: `Quick check, part ${6 - l}` }), ...rows, go], back);
  }; step(5);
}
/* ---------- reminders of reviews ---------- */
const LAST = 'yomikomi:reminded', canRemind = () => !!app?.remind || 'Notification' in globalThis;
const wantsReminders = () => set.remind && (app?.remind || globalThis.Notification?.permission === 'granted');
function reminder(again) {
  if (!canRemind()) return null; const x = choice('Remind me of reviews', 'remind', YN, app ? 'When at least 5 words are waiting, never at night' : 'When at least 5 words are waiting, while Yomikomi is open in a tab'), s = x.querySelector('select'); s.value = String(!!wantsReminders());
  s.addEventListener('change', async () => { if (set.remind && !app && await Notification.requestPermission() !== 'granted') { set.remind = false; keep(); toast('Notifications are blocked for this site in your browser.'); } if (app) schedule(); again(); }); return x;
}
const reviewText = (n) => `${n} ${n === 1 ? 'word is' : 'words are'} ready for review`;
// the Android app wakes up by itself; a web page can only do this while it is open
function schedule() { if (!app?.remind) return; const at = set.remind ? srs.remindAt(Date.now(), +localStorage.getItem(LAST) || 0) : null; app.remind(at || 0, at ? reviewText(srs.due(at).length) : ''); }
function tick() {
  const n = srs.due().length; document.title = n ? `(${n}) Yomikomi` : 'Yomikomi'; if (app || !wantsReminders()) return;
  const now = Date.now(), at = srs.remindAt(now, +localStorage.getItem(LAST) || 0); if (!document.hidden || at == null || at > now) return;
  localStorage.setItem(LAST, now); const m = new Notification('Yomikomi', { body: reviewText(n), icon: 'icon.svg', tag: 'reviews' }); m.onclick = () => { focus(); m.close(); if (!core || overlay.classList.contains('on')) trainPage(); };
}
setInterval(tick, 60e3);
function wanikaniPage() {
  const i = wk.info(), t = el('input', { type: 'password', autocomplete: 'off', value: set.wkToken, placeholder: 'Paste your token', ariaLabel: 'WaniKani API token' }), msg = el('p', { className: 'tr' });
  const go = row(i ? 'Sync now' : 'Connect', async () => { set.wkToken = t.value.trim(); keep(); if (!set.wkToken) { msg.textContent = 'Paste your token first.'; return; } if (go.dataset.on) return; go.dataset.on = '1'; msg.className = 'tr'; try { await wk.sync(set.wkToken, (m) => { msg.textContent = m; }); if (go.isConnected) wanikaniPage(); toast('WaniKani is up to date'); } catch (e) { delete go.dataset.on; msg.className = 'err'; msg.textContent = e.message; } }, i ? `Last synced ${ago(i.at)}` : '', 'main');
  showPage([el('h1', { textContent: 'WaniKani' }), i ? el('p', { className: 'tr', textContent: `${i.user}, level ${i.level}. ${i.known} words known, ${i.learning} being learned.` }) : el('p', { className: 'tr', textContent: 'Create a token on wanikani.com under Settings, API Tokens. Leave every permission unticked: Yomikomi only reads.' }),
    i ? null : el('div', { className: 'set col' }, 'API token', el('small', { textContent: 'Kept on this device and sent only to WaniKani.' }), t), msg, go,
    el('p', { className: 'jp', lang: 'ja' }, el('span', { className: 'w known', textContent: '知る' }), ' ', el('span', { className: 'w learning', textContent: '習う' }), ' ', el('span', { className: 'w new', textContent: '新しい' })), el('p', { className: 'tr', textContent: 'Plain: known (Guru and above). Gold: learning (Apprentice). Burgundy: not learned yet.' }),
    choice('Furigana on known words', 'rubyKnown', YN), i ? row('Disconnect', () => { wk.forget(); set.wkToken = ''; keep(); wanikaniPage(); }) : null].filter(Boolean), () => knowPage());
}
function settingsPage() {
  const key = el('input', { type: 'password', autocomplete: 'off', value: set.apiKey, placeholder: 'sk-ant-…', ariaLabel: 'Claude API key' }); key.oninput = () => { set.apiKey = key.value.trim(); keep(); };
  const vol = el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: set.volume, ariaLabel: 'Volume' }); vol.oninput = () => { set.volume = +vol.value; if (gain) gain.gain.value = set.volume; keep(); };
  showPage([el('h1', { textContent: 'Settings' }),
    row('What you already know', () => knowPage(), [wk.on() && `WaniKani, synced ${ago(wk.info().at)}`, LEVELS[set.level]].filter(Boolean).join(', ') || 'WaniKani, a JLPT level, or a quick check'),
    choice('Translate into', 'lang', [['en', 'English'], ['fr', 'French'], ['both', 'Both']]),
    el('div', { className: 'set col' }, 'Claude API key', el('small', { textContent: 'Kept on this device and sent only to Claude.' }), key),
    choice('Prepare help while I play', 'ahead', [['auto', 'When I use it often'], ['always', 'Always'], ['off', 'Never']], 'Faster, but also pays for text you skip'),
    choice('Model', 'model', [['claude-haiku-5-5', 'Haiku 5.5 (fast)'], ['claude-sonnet-5-6', 'Sonnet 5.6 (stronger)']], 'Sonnet costs much more per screen'),
    choice('Panel position', 'panel', [['bottom', 'Bottom'], ['top', 'Top'], ['auto', 'Away from the text']], 'Retroid screen'), choice('Panel side', 'side', [['right', 'Right'], ['left', 'Left']], 'Phone sideways'),
    choice('Pause while reading on two screens', 'thorPause', YN), choice('Swap A with B, X with Y', 'swap', YN, 'For controllers with the other layout'), choice('Button hints', 'hints', YN), choice('Large text', 'big', YN), choice('Demo on the start screen', 'demo', YN), el('div', { className: 'set' }, 'Volume', vol), app ? null : row('Change keys', () => keysDialog()), row('Backup', backupPage, 'Save or restore your progress and words'), el('p', { className: 'when', textContent: `Version ${VERSION}${speed.ms ? `. The game takes ${speed.ms.toFixed(1)} ms per frame; under 16 is full speed.` : ''}` }), studio()].filter(Boolean), goBack);
}
function wordsPage() {
  const list = [...words.values()].sort((a, b) => b.t - a.t), g = langs();
  showPage([el('h1', { textContent: `Saved words (${list.length})` }), list.length ? null : el('p', { className: 'tr', textContent: 'Pick a word while reading and save it. It appears here with its sentence.' }),
    ...list.map((w) => el('div', { className: 'word' }, el('div', {}, wordRuby(w, 'b'), ' ' + g.map((l) => w[l]).filter(Boolean).join(' / '), el('small', { lang: 'ja', textContent: w.sentence }), el('small', { textContent: w[g[0] === 'fr' ? 'sFr' : 'sEn'] || w.sEn || w.sFr || '' })), el('img', { src: w.shot, alt: '' }), el('button', { textContent: 'Remove', onclick: async () => { await db.del('words', w.id); words.delete(w.id); wordsPage(); } })))].filter(Boolean), goBack);
}
const many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`, amounts = (w, g, h) => `${many(w, 'word')}, saves for ${many(g, 'game')}, ${many(h, 'dialogue')}`;
async function backupPage() {
  await keepSave(); const c = await db.count();
  showPage([el('h1', { textContent: 'Backup' }), row('Export a backup', exportBackup, amounts(c.words, c.games, c.history), 'main'), row('Restore a backup', () => pickFile('restore'), 'Choose a .yomikomi file'),
    el('p', { className: 'tr', textContent: 'Includes saves, save states, words, dialogue with translations, prepared games, notes and settings. Your games, API key and WaniKani token are left out: open the same game file again after restoring and your saves will be there.' })], goBack);
}
async function exportBackup() {
  try {
    await saveReady(); const file = await db.exportAll(set), name = `yomikomi-${new Date().toLocaleDateString('sv')}.yomikomi`;
    if (app) { const f = new FileReader(); f.onload = () => app.save(name, f.result.slice(f.result.indexOf(',') + 1)); f.readAsDataURL(file); return; }
    const a = el('a', { href: URL.createObjectURL(file), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); toast('Backup exported');
  } catch (e) { console.error(e); toast('The backup could not be made.'); }
}
$('#restore').onchange = (ev) => { const f = ev.target.files[0]; ev.target.value = ''; if (f) restoreFile(f); };
async function restoreFile(f) {
  let b; try { b = await db.readBackup(f); } catch (e) { return toast(e.message); }
  const n = new Set(b.saves.map(([k]) => k.split(':')[0])).size;
  showPage([el('h1', { textContent: 'Restore this backup?' }), el('p', { className: 'tr', textContent: `Made ${new Date(b.made).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}: ${amounts(b.words.length, n, b.history.length)}. Saves here for the same games will be replaced. Your words are kept and added to.` }),
    row('Cancel', backupPage), row('Restore', async () => {
      core = game = script = null; view.open = false; past = []; for (const j of jobs.values()) j.ctl.abort(); // the running game must not overwrite the restored save
      try { await db.restore(b); } catch (e) { console.error(e); toast('The backup could not be restored.'); return home(); }
      const { apiKey, wkToken, device } = set; Object.assign(set, b.settings, { apiKey, wkToken, device }); keep(); words = new Map((await db.all('words')).map((w) => [w.id, w])); ctx.clearRect(0, 0, canvas.width, canvas.height); render(); await home(); toast('Backup restored');
    })], backupPage);
}
const KEYS = [['step', 'Read, step by step (R2)'], ['full', 'Show everything (L2)'], ['older', 'Earlier dialogue'], ['newer', 'Later dialogue'], ['review', 'Review the scene (L3)'], ['menu', 'Menu'], ['a', 'A'], ['b', 'B'], ['x', 'X'], ['y', 'Y'], ['l', 'L'], ['r', 'R'], ['start', 'Start'], ['select', 'Select'], ['up', 'Up'], ['down', 'Down'], ['left', 'Left'], ['right', 'Right']];
let binding = null;
function keysDialog() {
  const d = $('#keys'); d.replaceChildren(el('h2', { textContent: 'Keys' }), el('p', { textContent: 'Click a key, then press the one you want. Controllers work too: R2 and L2 open the help, the right stick goes back through dialogue.' }),
    el('div', { className: 'grid' }, ...KEYS.map(([k, t]) => el('div', { className: 'set' }, t, el('button', { textContent: binding === k ? 'Press…' : keyName(set.keys[k]), onclick: () => { binding = k; keysDialog(); } })))), el('button', { className: 'done', textContent: 'Done', onclick: () => d.close() })); if (!d.open) d.showModal();
}
$('#keys').addEventListener('close', () => { binding = null; render(); });

/* ---------- input: keyboard, controller, touch ---------- */
const held = { key: new Set(), pad: new Set(), touch: new Set() };
function sync() { if (core) for (const [n, id] of Object.entries(BTN)) core.buttons[id] = !paused() && !block.has(n) && (held.key.has(n) || held.pad.has(n) || held.touch.has(n)) ? 1 : 0; }
// buttons used to close a page must be let go before the game sees them
const block = new Set();
function releaseAll() { for (const s of Object.values(held)) for (const b of s) block.add(b); sync(); }
// lists and sliders cannot be opened by a controller, so A and left/right change them in place
function nudge(v, d) { if (v.type === 'range') { v.value = +v.value + d * v.step; v.dispatchEvent(new Event('input')); } else { v.selectedIndex = (v.selectedIndex + d + v.options.length) % v.options.length; v.dispatchEvent(new Event('change')); } }
function choose1(v) { if (v?.tagName === 'SELECT') nudge(v, 1); else if (app && /INPUT|TEXTAREA/.test(v?.tagName)) app.keyboard(); else if (app && v?.target === '_blank') app.open(v.href); else v?.click?.(); }
function act(b) { // one press
  if (b === 'review') { if (core && !overlay.classList.contains('on')) { if (view.open) close(); reviewPage(); } return; }
  if (b === 'menu') { if (overlay.classList.contains('on')) { if (backTo) backTo(); else app?.leave(); } else menu(); return; }
  if (overlay.classList.contains('on')) {
    const f = [...overlay.querySelectorAll('button:not(:disabled),select,input,textarea,a.row')], i = f.indexOf(document.activeElement);
    const v = document.activeElement; if (/left|right/.test(b) && (v?.tagName === 'SELECT' || v?.type === 'range')) return nudge(v, b === 'right' ? 1 : -1);
    if (/up|down/.test(b) && v?.classList.contains('tile')) { // tiles: the one above or below
      const a = v.getBoundingClientRect(), near = [...overlay.querySelectorAll('.tile')].map((t) => [t, t.getBoundingClientRect()]).filter(([, r]) => (b === 'down' ? r.top > a.top + 5 : r.top < a.top - 5)).sort(([, p], [, q]) => Math.abs(p.top - a.top) - Math.abs(q.top - a.top) || Math.abs(p.left - a.left) - Math.abs(q.left - a.left))[0];
      if (near) return near[0].focus(); const t = f.filter((x) => !x.classList.contains('tile')), y = f.indexOf(v); return (b === 'down' ? t.find((x) => f.indexOf(x) > y) : t.findLast((x) => f.indexOf(x) < y))?.focus();
    }
    // past the last button, or back up to one that is out of sight, the page itself scrolls
    if (b === 'down' && f.length && i === f.length - 1) return overlay.scrollBy(0, 90);
    if (b === 'up' && i >= 0 && !v.closest('.top') && v.getBoundingClientRect().bottom < overlay.getBoundingClientRect().top) return overlay.scrollBy(0, -90);
    if (b === 'down' || b === 'right') f[Math.min(f.length - 1, i + 1)]?.focus(); else if (b === 'up' || b === 'left') f[Math.max(0, i - 1)]?.focus(); else if (b === 'a') choose1(document.activeElement); else if (b === 'b') backTo?.(); return;
  }
  if (b === 'step' || b === 'full') return help(b); if (b === 'older') return browse(-1); if (b === 'newer') return browse(1);
  if (view.open && paused()) {
    const n = learnable().length, sc = $('#scroll');
    if (b === 'b') close(); else if (b === 'a') { if (view.error === 'key') { close(); settingsPage(); } else if (view.error) fetchHelp(); else if (view.step < 2) help('step'); else saveWord(); } else if (b === 'right' || b === 'left') { if (view.step >= 2 && n) { view.sel = (view.sel + (b === 'right' ? 1 : n - 1)) % n; render(); } } else if (b === 'down') sc?.scrollBy(0, 48); else if (b === 'up') sc?.scrollBy(0, -48);
  }
}
function press(src, b) { if (held[src].has(b)) return; const was = paused(); held[src].add(b); if (was) block.add(b); act(b); sync(); }
function release(src, b) { held[src].delete(b); if (!Object.values(held).some((s) => s.has(b))) block.delete(b); sync(); }
const actionOf = (code) => Object.keys(set.keys).find((k) => set.keys[k] === code);
addEventListener('keydown', (e) => {
  if (binding) { e.preventDefault(); if (e.code !== 'Escape') { const o = actionOf(e.code); if (o) set.keys[o] = set.keys[binding]; set.keys[binding] = e.code; keep(); } binding = null; keysDialog(); return; }
  if ($('#keys').open || e.metaKey || e.ctrlKey || e.altKey) return;
  const b = actionOf(e.code); if (!b) return;
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName); if (typing && b !== 'menu') return;
  if (overlay.classList.contains('on') && /^(Enter|Space)$/.test(e.code)) return; // the focused button handles it
  e.preventDefault(); if (!e.repeat) { sound(); press('key', b); } else if (paused() && /up|down|left|right/.test(b)) act(b);
});
addEventListener('keyup', (e) => { const b = actionOf(e.code); if (b) release('key', b); });
addEventListener('blur', () => { for (const s of Object.values(held)) s.clear(); block.clear(); sync(); });
const PAD = { 0: 'b', 1: 'a', 2: 'y', 3: 'x', 4: 'l', 5: 'r', 8: 'select', 9: 'start', 12: 'up', 13: 'down', 14: 'left', 15: 'right', 16: 'menu', 11: 'menu', 10: 'review' };
function readPads() {
  if (!app) {
    const now = new Set();
    for (const p of navigator.getGamepads?.() || []) if (p) {
      p.buttons.forEach((x, i) => { if (x.pressed || x.value > 0.5) { if (i === set.pad.step) now.add('step'); else if (i === set.pad.full) now.add('full'); else if (PAD[i]) now.add(PAD[i]); } });
      const [lx = 0, ly = 0, , ry = 0] = p.axes; if (lx < -0.5) now.add('left'); if (lx > 0.5) now.add('right'); if (ly < -0.5) now.add('up'); if (ly > 0.5) now.add('down'); if (ry < -0.6) now.add('older'); if (ry > 0.6) now.add('newer');
    }
    usePad(now);
  }
  const d = paused() && ['up', 'down'].find((x) => held.pad.has(x)); // holding a direction keeps moving through a page
  if (!d) again = 0; else if (!again) again = performance.now() + 380; else if (performance.now() > again) { again = performance.now() + 80; act(d); }
}
let again = 0; const SWAP = { a: 'b', b: 'a', x: 'y', y: 'x' };
function usePad(now) {
  if (set.swap) now = new Set([...now].map((b) => SWAP[b] || b));
  if (now.size && !padSeen) { padSeen = true; render(); }
  for (const b of [...held.pad]) if (!now.has(b)) release('pad', b); for (const b of now) press('pad', b);
}
// called by the Android app
const APP = { r2: 'step', l2: 'full', l3: 'review', r3: 'menu' };
globalThis.yomiPad = (list) => { if (list) sound(); usePad(new Set(list.split(',').filter(Boolean).map((b) => APP[b] || b))); };
globalThis.yomiPicked = async (what, name) => { try { const f = new File([await (await fetch('picked?' + Date.now())).blob()], name); await (what === 'restore' ? restoreFile : openFile)(f); } catch (e) { console.error(e); toast('This file could not be read.'); } };
globalThis.yomiFolder = (list) => foundPage(list.map((x, i) => ({ ...x, file: async () => new File([await (await fetch(`picked?i=${i}&${Date.now()}`)).blob()], x.name) })));
globalThis.yomiSaved = (ok) => toast(ok ? 'Backup exported' : 'The backup could not be saved.');
for (const b of document.querySelectorAll('#touch button')) {
  const n = b.dataset.b || b.dataset.do;
  b.onpointerdown = (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add('down'); sound(); press('touch', n); }; b.onpointerup = b.onpointercancel = () => { b.classList.remove('down'); release('touch', n); };
}

/* ---------- updates: browsers may keep old files for a while after a new version is published ---------- */
let checked = 0;
async function checkUpdate() {
  if (app) return;
  if (Date.now() - checked < 6e4) return; checked = Date.now();
  try { const r = await fetch('version.txt', { cache: 'no-store' }); if (!r.ok) return; const v = (await r.text()).trim(); if (v && v !== VERSION) { const b = $('#update'); b.hidden = false; b.onclick = update; } } catch { /* offline */ }
}
async function update() {
  $('#update').textContent = 'Updating…'; await keepSave();
  const files = new Set([location.href.split('#')[0], ...performance.getEntriesByType('resource').map((e) => e.name)].filter((u) => u.startsWith(location.origin) && !/version\.txt|\.gz$|\.wasm$/.test(u)));
  await Promise.allSettled([...files].map((u) => fetch(u, { cache: 'reload' }))); location.reload();
}

/* ---------- page around the preview ---------- */
function fit() { if (app) return fill(); const f = $('#frame'), d = $('#desk'); f.style.zoom = 1; const k = Math.min((d.clientWidth - 32) / f.offsetWidth, (innerHeight - $('#bar').offsetHeight - 32) / f.offsetHeight); f.style.zoom = Math.max(0.4, Math.min(k, 2.6)); }
// in the app the page is the whole screen, laid out for its shape
function fill() { const w = screen.width, h = screen.height, d = w < h ? 'portrait' : w / h < 1.55 ? 'rp2s' : 'landscape'; if (set.device !== d) { set.device = d; render(); } const f = $('#frame'); f.style.zoom = 1; f.style.zoom = Math.min(w / f.offsetWidth, h / f.offsetHeight); }
if (app) document.body.classList.add('app');
$('#device').onchange = (e) => { set.device = e.target.value; keep(); e.target.blur(); render(); fit(); };
$('#keysBtn').onclick = () => keysDialog(); addEventListener('resize', fit);
const listed = (files) => [...files].map((f) => ({ name: f.name, size: f.size, file: () => f }));
$('#file').onchange = (e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length === 1) openFile(f[0]); else if (f.length) foundPage(listed(f)); };
$('#folder').onchange = (e) => { const f = [...e.target.files]; e.target.value = ''; foundPage(listed(f)); };
/* ---------- the player's games ---------- */
const shelf = async () => (await db.all('games')).filter((g) => g.have && !g.demo).sort((a, b) => b.used - a.used || a.name.localeCompare(b.name));
async function openGame(g) { const bytes = await db.get('roms', g.id); if (!bytes) return toast('This game is no longer on this device. Add it again.'); await choose(g.name + (g.system === 'nes' ? '.nes' : '.sfc'), bytes); }
async function gamesPage() {
  if (set.tiles === true) { set.tiles = 'cover'; keep(); } // the choice before covers existed
  await jiten.load().catch(() => {}); const list = await shelf(), art = set.tiles === 'cover'; if (art) await covers.load();
  const info = (g) => ({ sys: [g.system], text: [NAMES[g.system], levelOf(jiten.match(g.name, g.system))].filter(Boolean).join(', ') });
  const plain = (g) => (g.shot ? el('img', { src: g.shot, alt: '' }) : el('span', { className: 'blank', textContent: g.name.replace(/\s*[([].*$/, '') }));
  const picture = (g) => { if (!art) return plain(g); const box = el('span', { className: 'box' }, plain(g)); (async () => {
    if (!g.crc) { const bytes = await db.get('roms', g.id); if (!bytes) return; g.crc = covers.crc(bytes, g.system); await db.put('games', { ...(await db.get('games', g.id)), crc: g.crc }); }
    const im = el('img', { className: 'cover', alt: '', referrerPolicy: 'no-referrer' }); im.onload = () => box.replaceChildren(im); im.src = covers.url(g); // no cover, or no internet: the plain picture stays
  })().catch(() => {}); return box; };
  const tile = (g) => el('button', { className: 'tile', onclick: () => openGame(g) }, picture(g), el('span', { className: 'name', textContent: g.name }), marked(el('small'), info(g)));
  const look = list.length ? el('div', { className: 'set' }, el('span', {}, 'Show as'), (() => { const x = el('select', { ariaLabel: 'Show as' }, el('option', { value: '', textContent: 'List' }), el('option', { value: 'cover', textContent: 'Covers' }), el('option', { value: 'shot', textContent: 'Game pictures' })); x.value = set.tiles; x.onchange = () => { set.tiles = x.value; keep(); gamesPage(); }; return x; })()) : null;
  showPage([el('h1', { textContent: 'Start a game' }), list.length ? null : el('p', { className: 'tr', textContent: 'Your games appear here. They stay on this device.' }),
    ...(set.tiles && list.length ? [el('div', { className: 'tiles' + (art ? ' art' : '') }, ...list.map(tile), el('button', { className: 'tile', onclick: () => addPage() }, el('span', { className: 'blank plus', textContent: '+' }), el('span', { className: 'name', textContent: 'Add games' })))]
      : [...list.map((g) => row(g.name, () => openGame(g), info(g), 'game')), row('+ Add games', () => addPage(), 'Files, or a whole folder')]), look, art && list.length ? el('p', { className: 'when', textContent: 'Covers come from the libretro thumbnails collection on the internet, which can see which covers are asked for. They belong to the games\' publishers.' }) : null].filter(Boolean), home);
}
const GAME = /\.(sfc|smc|swc|fig|nes|zip)$/i, size = (n) => (n < 1e6 ? Math.max(1, Math.round(n / 1e3)) + ' KB' : Math.round(n / 1e6) + ' MB');
const addPage = () => showPage([el('h1', { textContent: 'Add games' }), el('p', { className: 'tr', textContent: 'Yomikomi plays games of these consoles for now:' }), plays(), row('Choose files', () => pickFile('file'), '.nes, .sfc or .smc, also inside a .zip', 'main'), app || 'webkitdirectory' in $('#folder') ? row('Scan a folder', () => pickFile('folder'), 'Also looks in the folders inside it') : null, el('p', { className: 'when', textContent: `${app ? '' : 'You can also drop files onto this page. '}Games are copied into Yomikomi and are never sent anywhere.` }), el('p', { className: 'when', textContent: 'Planned, not ready yet: Game Boy Advance, then PlayStation.' })].filter(Boolean), gamesPage);
// found: [{ name, size, file() }]
function foundPage(found) {
  found = found.filter((f) => GAME.test(f.name) && !f.name.startsWith('.') && f.size < 64e6).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 2000);
  if (!found.length) return showPage([el('h1', { textContent: 'No games found' }), el('p', { className: 'tr', textContent: 'Yomikomi plays Famicom (NES) and Super Famicom (SNES) games for now. It looks for .nes, .sfc, .smc and .zip files.' }), row('Scan another folder', () => pickFile('folder'))], addPage);
  const off = new Set(), go = row('', () => add(), ' ', 'main'), mark = (f) => `${off.has(f) ? '□' : '■'} ${f.name.replace(/\.[^.]+$/, '')}`;
  const count = () => { const l = found.filter((f) => !off.has(f)); go.firstChild.data = `Add ${l.length} ${l.length === 1 ? 'game' : 'games'}`; go.lastChild.textContent = size(l.reduce((n, f) => n + f.size, 0)) + ' on this device'; };
  const all = row('Choose none', () => { const none = off.size < found.length; off.clear(); if (none) found.forEach((f) => off.add(f)); rows.forEach((r, i) => { r.firstChild.data = mark(found[i]); }); all.firstChild.data = none ? 'Choose all' : 'Choose none'; count(); });
  const rows = found.map((f) => { const r = row(mark(f), () => { if (!off.delete(f)) off.add(f); r.firstChild.data = mark(f); count(); }, size(f.size)); return r; });
  let busy = false;
  const add = async () => {
    if (busy) return; busy = true; const list = found.filter((f) => !off.has(f)), have = new Set((await shelf()).map((g) => g.id)); let n = 0, twice = 0, bad = 0;
    for (const [i, f] of list.entries()) {
      go.firstChild.data = `Adding ${i + 1} of ${list.length}…`;
      try { const r = await db.readRom(await f.file()), id = await db.hash(r.bytes); if (have.has(id)) { twice++; continue; } const system = systemFor(r.name, r.bytes), old = await db.get('games', id), name = r.name.replace(/\.[^.]+$/, '').replace(/^.*[\\/]/, ''); await db.putGame({ notes: startNotes(r.name), used: 0, ...old, id, name, system, bytes: r.bytes }); have.add(id); n++; }
      catch (e) { if (/quota/i.test(e?.name + e?.message)) { toast('There is no more room on this device.'); break; } bad++; }
    }
    await gamesPage(); toast([`${n} added`, twice && `${twice} already here`, bad && `${bad} not readable`].filter(Boolean).join(', '));
  };
  count(); showPage([el('h1', { textContent: `${found.length} ${found.length === 1 ? 'game' : 'games'} found` }), go, all, el('p', { className: 'who', textContent: 'Files' }), ...rows], addPage);
}
// a small picture of the game for its tile; screens of one colour are skipped
function snap() {
  if (!core || !game || game.demo || !pic) return; const d = pic.data, seen = new Set(); for (let i = 0; i < d.length; i += 4 * 97) seen.add(d[i] >> 4 << 8 | d[i + 1] >> 4 << 4 | d[i + 2] >> 4);
  if (seen.size > 5) { game.shot = canvas.toDataURL('image/jpeg', 0.75); db.putGame(game); }
}
function removePage() {
  const g = game; showPage([el('h1', { textContent: 'Remove this game?' }), el('p', { className: 'tr', textContent: `${g.name} disappears from your games. Its saves, prepared help and words stay, in case you add it again.` }),
    row('Keep it', menu, '', 'main'), row('Remove', async () => { const { bytes, ...rest } = g; await db.del('roms', g.id); await db.put('games', { ...rest, have: false }); if (batch) batch.stop = true; game = null; script = null; main = 'home'; await gamesPage(); toast('Removed'); })], menu);
}
const pickFile = (id) => (app ? app.pick(id) : $('#' + id).click());
async function openFile(f) { await sound(); try { const r = await db.readRom(f); await choose(r.name, r.bytes); } catch (e) { toast(e.message); } }
addEventListener('dragover', (e) => e.preventDefault()); addEventListener('drop', (e) => { e.preventDefault(); const f = [...e.dataTransfer.files]; if (f.length === 1) openFile(f[0]); else if (f.length) foundPage(listed(f)); });

for (const w of await db.all('words')) words.set(w.id, w);
checkUpdate(); addEventListener('focus', checkUpdate);
navigator.storage?.persist?.(); dict.load().then(render); wk.restore(); if (set.level) { await jlpt.load(); wk.assume(set.level); } if (set.wkToken && wk.on() && Date.now() - wk.info().at > 36e5) wk.sync(set.wkToken).then(render, () => {}); spent(); render(); fit(); requestAnimationFrame(loop); home();
globalThis.yomi = { get core() { return core; }, get past() { return past; }, view, set, speed };
