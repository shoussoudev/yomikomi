// Reads the level and the most used words of the games in games.json from Jiten (https://jiten.moe).
// One game at a time, slowly, and only what is missing. Data: CC BY-SA 4.0, credit Jiten.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { compact, summary } from './shape.mjs';
const API = 'https://api.jiten.moe/api/media-deck/', here = new URL('./', import.meta.url), out = new URL('../../data/', import.meta.url), WORDS = 1000, all = process.argv.includes('--all');
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(path) {
  for (let i = 0; i < 4; i++) {
    await nap(3500); // Jiten allows 20 of its heavier requests a minute
    const r = await fetch(API + path, { headers: { 'User-Agent': 'yomikomi (https://github.com/shoussoudev/yomikomi)' }, signal: AbortSignal.timeout(60000) });
    if (r.ok) { const t = await r.text(); return t ? JSON.parse(t) : null; }
    if (r.status !== 429) throw new Error(`${path}: ${r.status}`);
    const wait = +r.headers.get('retry-after') || 60; if (wait > 300) throw new Error('Daily limit reached. Run again tomorrow.'); await nap(wait * 1000);
  }
  throw new Error(path + ': still busy');
}
await mkdir(new URL('words/', out), { recursive: true });
const wanted = JSON.parse(await readFile(new URL('games.json', here), 'utf8')), list = JSON.parse(await readFile(new URL('games.json', out), 'utf8').catch(() => '{"games":[]}')).games, old = new Map(list.map((g) => [g.id, g])), games = [];
const save = () => writeFile(new URL('games.json', out), JSON.stringify({ source: 'https://jiten.moe', licence: 'CC BY-SA 4.0', games: [...games, ...wanted.filter(([id]) => old.has(id) && !games.some((g) => g.id === id)).map(([id]) => old.get(id))] }, null, 1) + '\n');
for (const [id, sys, match] of wanted) {
  let g = all ? null : old.get(id);
  if (!g) {
    const d = (await get(`${id}/detail`))?.data?.mainDeck; if (!d) { console.log('not found:', id); continue; }
    const words = []; for (let o = 0; o < WORDS; o += 200) { const v = await get(`${id}/vocabulary?limit=200&sortBy=deckFreq&offset=${o}`); words.push(...(v?.data?.words || [])); if (o + 200 >= (v?.totalItems || 0)) break; }
    g = summary(d); await writeFile(new URL(`words/${id}.json`, out), JSON.stringify(compact(words)) + '\n'); console.log(id, g.title, g.level, words.length);
  }
  games.push({ ...g, sys: sys.split(' '), match }); if (games.length) await save();
}
