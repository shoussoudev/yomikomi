import assert from 'node:assert/strict'; import { run, bare, percent } from '../js/prepare.js';
let t = 0; const now = () => t, sleep = async (ms) => { t += ms; await null; }, groups = () => Array.from({ length: 20 }, (_, g) => Array.from({ length: 10 }, (_, i) => g * 10 + i));
const go = async (answer, job = { stop: false, note: '' }) => { const done = new Set(), notes = new Set(), sizes = []; const r = await run({ groups: groups(), job, now, sleep, tell: () => notes.add(job.note), ask: async (s) => { await null; sizes.push(s.length); t += 500; const left = answer(s, sizes.length) || []; for (const i of s) if (!left.includes(i)) done.add(i); return left; } }); return { ...r, done: done.size, notes: [...notes], sizes, job }; };
const err = (m, x) => Object.assign(new Error(m), x); let r;
r = await go(() => []); assert.equal(r.done, 200); assert.equal(r.sizes.length, 20);
// five minutes without internet used to stop it after a few seconds
const from = t; r = await go(() => { if (t - from > 5000 && t - from < 305000) throw err('No connection to Claude. Check your internet, then try again.'); }); assert.equal(r.done, 200); assert.equal(r.error, null); assert(r.notes.some((n) => /^No connection to Claude\. Trying again by itself in \d+ s/.test(n)), r.notes.join());
// limits: waits as long as asked
let first = true; const t0 = t; r = await go(() => { if (first) { first = false; throw err('Too many requests for now. Wait.', { status: 429, after: 45 }); } }); assert.equal(r.done, 200); assert(t - t0 >= 45000);
// answers that are too long are split instead of ending everything
r = await go((s) => { if (s.length > 5) throw err('too long', { status: 400, long: true }); }); assert.equal(r.done, 200); assert.equal(r.error, null);
// a line that comes back changed is asked again, twice at most, and then reported
r = await go((s) => s.filter((i) => i === 7)); assert.equal(r.done, 199); assert.deepEqual(r.aside, [7]); assert.equal(r.sizes.length, 22);
let once = new Set(); r = await go((s) => s.filter((i) => i % 9 === 0 && !once.has(i) && once.add(i))); assert.equal(r.done, 200); assert.equal(r.aside.length, 0);
// real problems stop it and give the reason; a long outage too
r = await go((s, n) => { if (n > 3) throw err('credit balance is too low', { status: 400 }); }); assert.equal(r.error.message, 'credit balance is too low'); assert(r.job.stop);
r = await go(() => { throw err('No connection'); }); assert.equal(r.error.message, 'No connection');
assert.equal(bare('ＨＰが　３０　かいふく！…'), bare('HPが30かいふく!...')); assert.notEqual(bare('はかばね'), bare('はかばだね')); assert.notEqual(bare('スープ'), bare('スプ')); assert.equal(percent(1810, 1811), '99%'); assert.equal(percent(1811, 1811), '100%'); assert.equal(percent(0, 9), '0%');
console.log('prepare ok');
