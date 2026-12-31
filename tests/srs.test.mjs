import assert from 'node:assert/strict'; import fs from 'node:fs';
// a small stand-in for the browser's storage
const mem = new Map(); globalThis.indexedDB = { open() { const r = {}; const store = () => ({ getAll: () => ({ result: [...mem.values()] }), put: (v) => (mem.set(v.id, structuredClone(v)), {}) }); r.result = { transaction() { const t = { objectStore: store }; setTimeout(() => t.oncomplete(), 0); return t; } }; setTimeout(() => r.onsuccess(), 0); return r; } };
const srs = await import('../js/srs.js'), jlpt = await import('../js/jlpt.js'); const H = 3600e3, D = 24 * H; let now = new Date(2026, 11, 31, 10).getTime();
await srs.learn({ d: '洞窟', r: 'どうくつ', en: 'cave' }, 'x', now); await srs.knew({ d: '村', r: 'むら', en: 'village' }, 'x', now);
assert.equal(srs.status('洞窟'), 'learning'); assert.equal(srs.status('村'), 'known'); assert.equal(srs.status('北'), ''); assert.equal(srs.learnedToday(now), 1); assert.equal(srs.learnedToday(now + D), 0); assert.equal(srs.due(now).length, 0);
now += 4 * H; assert.equal(srs.due(now).length, 1); let steps = 0; while (srs.cards.get('洞窟').stage < 9) { const c = srs.cards.get('洞窟'); now = Math.max(now, c.due); await srs.answer(c, true, now); steps++; } assert.equal(steps, 8); assert.equal(srs.due(now + 1000 * D).length, 0);
await srs.save({ ...srs.cards.get('洞窟'), stage: 6 }); await srs.answer(srs.cards.get('洞窟'), false, now); assert.equal(srs.cards.get('洞窟').stage, 4); assert.equal(srs.cards.get('洞窟').due, now + D); assert.equal(srs.status('洞窟'), 'learning');
srs.cards.clear(); await srs.load(); assert.equal(srs.cards.size, 2);
assert.deepEqual(srs.forecast([{ d: 'a', n: 50 }, { d: 'b', n: 30 }, { d: 'c', n: 20 }], (w) => w.d === 'a', 1, 1), { now: 50, then: 80 });
jlpt.parse(JSON.parse(fs.readFileSync('data/jlpt.json', 'utf8'))); assert.equal(jlpt.level('会う'), 5); assert.equal(jlpt.level('勉強する'), 5); assert.equal(jlpt.level('朱猫団'), 0); const c = jlpt.cover([{ d: '会う', n: 3 }, { d: '朱猫団', n: 1 }]); assert.equal(c[5], 75); assert.equal(c[1], 75);
console.log('srs ok');
