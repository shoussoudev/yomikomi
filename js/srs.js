// Word training with spaced repetition. Cards live in the browser (store "srs"): { id: word, r, en, stage, due, added, deck, ex }
import * as db from './store.js';
const H = 3600e3, D = 24 * H;
// time until the next review after reaching stage 1, 2, 3… ; stage 9 = learned for good
export const WAIT = [0, 4 * H, 9 * H, 1 * D, 3 * D, 7 * D, 14 * D, 30 * D, 90 * D], DONE = 9, KNOWN = 5;
export const cards = new Map();
export async function load() { cards.clear(); for (const c of await db.all('srs')) cards.set(c.id, c); }
export const save = (c) => { c = { ...c, at: Date.now() }; // for joining the progress of two devices
  cards.set(c.id, c); return db.put('srs', c); };
export const status = (d) => { const c = cards.get(d); return !c ? '' : c.stage >= KNOWN ? 'known' : 'learning'; };
export const due = (now = Date.now()) => [...cards.values()].filter((c) => c.stage < DONE && c.due <= now).sort((a, b) => a.due - b.due);
export const next = () => Math.min(...[...cards.values()].filter((c) => c.stage < DONE).map((c) => c.due));
const midnight = (now) => new Date(now).setHours(0, 0, 0, 0);
export const learnedToday = (now = Date.now()) => [...cards.values()].filter((c) => !c.knew && c.added >= midnight(now)).length;
export const learn = (w, deck, now = Date.now()) => save({ id: w.d, r: w.r, en: w.en, deck, ex: w.ex || null, stage: 1, due: now + WAIT[1], added: now });
export const knew = (w, deck, now = Date.now()) => save({ id: w.d, r: w.r, en: w.en, deck, stage: DONE, due: Infinity, added: now, knew: true });
// right the first time: one step up; forgotten: two steps down, and back tomorrow at the latest
export function answer(c, right, now = Date.now()) {
  const stage = right ? Math.min(DONE, c.stage + 1) : Math.max(1, c.stage - 2);
  return save({ ...c, stage, due: stage === DONE ? Infinity : now + (right ? WAIT[stage] : Math.min(WAIT[stage], D)) });
}
// share of a deck's word occurrences that are known now, and after `days` of new words; `known(w)` covers WaniKani and training
export function forecast(words, known, perDay, days) {
  const all = words.reduce((n, w) => n + w.n, 0) || 1, has = words.filter(known), rest = words.filter((w) => !known(w)), sum = (l) => l.reduce((n, w) => n + w.n, 0);
  return { now: Math.floor(sum(has) / all * 100), then: Math.floor((sum(has) + sum(rest.slice(0, perDay * days))) / all * 100) };
}
// when to remind next: five words (or all there are) waiting, four hours after the last reminder at the earliest, between 8 and 22 h
export function remindAt(now = Date.now(), last = 0) {
  const t = [...cards.values()].filter((c) => c.stage < DONE).map((c) => c.due).sort((a, b) => a - b); if (!t.length) return null;
  const d = new Date(Math.max(now, last ? last + 4 * H : 0, t[Math.min(4, t.length - 1)])), h = d.getHours(); if (h >= 22) d.setDate(d.getDate() + 1); if (h >= 22 || h < 8) d.setHours(8, 0, 0, 0); return d.getTime();
}
export const inWords = (ms) => (ms < 90 * 60e3 ? `${Math.max(1, Math.round(ms / 60e3))} min` : ms < 36 * H ? `${Math.round(ms / H)} hours` : `${Math.round(ms / D)} days`);
