// Small building blocks of the pages, used by the player (app.js) and the phone's word training (train.js).
import { furigana } from './translate.js';
import * as dict from './dict.js';
import * as jiten from './jiten.js';
import { pad } from './pads.js';
import * as db from './store.js';

export const $ = (s, r = document) => r.querySelector(s);
export const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k != null && k !== false)); return n; };
export function ruby(p, w, show) { for (const [t, r] of show ? furigana(w.k, w.r) : [[w.t, '']]) p.append(r ? el('ruby', {}, t, el('rt', { textContent: r })) : t); }
export function wordRuby(w, tag = 'span') { const n = el(tag, { lang: 'ja' }); ruby(n, { t: w.d, k: w.d, r: w.dr || dict.readingOf(w) }, true); return n; }
// rows that follow each other share one framed menu
export function framed(nodes) { const out = []; let m = null; for (const n of nodes) { if (n?.classList?.contains('row') || n?.classList?.contains('two')) { if (!m) out.push(m = el('div', { className: 'menu' })); m.append(n); } else { m = null; out.push(n); } } return out; }
// a line under a title; { sys, text } puts the controllers of those consoles in front
export const marked = (n, s) => { if (s?.sys) n.replaceChildren(...s.sys.map(pad), s.text); else n.textContent = s; return n; };
export const row = (t, f, sub, cls = '') => el('button', { className: 'row ' + cls, onclick: f }, t, sub ? marked(el('small'), sub) : null);
// a setting with a list of choices; `changed` runs after it is saved
export const chooser = (set, changed) => (name, key, opts, sub) => { const s = el('select', { ariaLabel: name }); for (const [v, t] of opts) s.append(el('option', { value: v, textContent: t })); s.value = String(set[key]); s.onchange = () => { set[key] = typeof db.defaults[key] === 'boolean' ? s.value === 'true' : s.value; db.saveSettings(set); changed(); }; return el('div', { className: 'set' }, el('span', {}, name, sub ? el('small', { textContent: sub }) : null), s); };
export const YN = [['true', 'On'], ['false', 'Off']];
export const ago = (t) => { const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString(); };
export const studio = () => el('div', { className: 'studio', role: 'img', ariaLabel: 'and beyond (studio)' });
export const levelOf = (j) => j && j.level != null && `${jiten.levelName(j)} (${(Math.floor(j.level * 10) / 10).toFixed(1)} of 5)`, long = (n) => `${(n < 10000 ? Math.round(n / 100) * 100 : Math.round(n / 1000) * 1000).toLocaleString('en')} characters`;
export const credit = () => el('p', { className: 'when' }, 'Levels and word counts: ', el('a', { href: 'https://jiten.moe', target: '_blank', rel: 'noopener', textContent: 'Jiten' }), ', CC BY-SA 4.0.');
export const jlptCredit = () => el('p', { className: 'when', textContent: 'JLPT: lists by Jonathan Waller (CC BY), corrected by stephenmk (CC BY-SA 4.0). The JLPT publishes no word lists, so these are estimates.' });
