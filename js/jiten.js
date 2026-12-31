// Levels, lengths and most used words of a small set of games, read from Jiten (https://jiten.moe, CC BY-SA 4.0) by tools/jiten.
import { status, aware } from './wanikani.js';
const NAMES = ['Beginner', 'Easy', 'Average', 'Hard', 'Expert', 'Insane'];
let list = null; const cache = new Map();
const read = async (f) => { const r = await fetch('data/' + f); if (!r.ok) throw new Error('The list of games could not be loaded.'); return r.json(); };
export const load = async () => (list ||= [...(await read('games.json')).games, ...(await read('own.json')).games]);
export const levelName = (g) => g.level == null ? '' : NAMES[Math.max(0, Math.min(5, Math.floor(g.level)))];
export const link = (g) => `https://jiten.moe/decks/media/${g.id}/detail`;
export const plays = (g) => g.sys.includes('nes') || g.sys.includes('snes');
// the game behind a file name such as "Dragon Quest V - Tenkuu no Hanayome (Japan)"
export const match = (name, system) => (list || []).find((g) => g.sys.includes(system) && new RegExp(g.match, 'i').test(name.normalize('NFKC'))) || null;
const toWord = ([d, r, en, n]) => ({ d, k: d, r, dr: r, en, n, c: true });
export const words = (id) => { if (!cache.has(id)) { const p = read(`words/${id}.json`).then((l) => l.map(toWord)); p.catch(() => cache.delete(id)); cache.set(id, p); } return cache.get(id); };
// share of the words that are known, or null without WaniKani
export function score(ws) { const s = ws.map(status), k = s.filter((x) => x === 'known').length; return aware() && s[0] ? { known: k, learning: s.filter((x) => x === 'learning').length, all: s.length, pct: Math.round(k / s.length * 100) } : null; }
