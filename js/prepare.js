// Works through many speeches and keeps going by itself: waits out bad connections, splits answers that get too long, asks again for lines that came back changed.
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
export const FATAL = (e) => [401, 403].includes(e.status) || (e.status === 400 && !e.long) || (e.status === 404);
// ask(items) resolves to the items that were NOT answered properly. job: { stop, note }. Resolves to { aside, error }.
export async function run({ groups, ask, job, tell = () => {}, sleep = nap, workers = 3, patience = 20 * 60000, now = Date.now }) {
  const queue = groups.map((items) => ({ items, tries: 0 })), aside = []; let error = null, busy = 0, until = 0, streak = 0, good = now();
  const again = (items, tries) => {
    if (tries > 2) return aside.push(...items);
    if (tries === 2 || items.length === 1) return queue.push(...items.map((i) => ({ items: [i], tries }))); // the last try is one by one
    const h = Math.ceil(items.length / 2); queue.push({ items: items.slice(0, h), tries }, { items: items.slice(h), tries });
  };
  const work = async () => {
    while (!job.stop) {
      if (now() < until) { await sleep(Math.min(1000, until - now())); continue; }
      const g = queue.shift(); if (!g) { if (!busy) return; await sleep(200); continue; }
      busy++;
      try {
        const left = await ask(g.items); streak = 0; good = now(); job.note = ''; if (left.length) again(left, g.tries + 1);
      } catch (e) {
        if (job.stop) return;
        if (FATAL(e)) { error = e; job.stop = true; return; }
        if (e.long || e.unusable) { good = now(); again(g.items, g.items.length > 1 ? g.tries : g.tries + 1); }
        else { // connection, limits, overload: everyone waits, longer each time
          queue.unshift(g); if (now() - good > patience) { error = e; job.stop = true; return; }
          if (now() >= until) { const wait = Math.max((e.after || 0) * 1000, Math.min(60000, 4000 * 2 ** streak++)); until = now() + wait; job.note = `${e.message.split('. ')[0].replace(/\.$/, '')}. Trying again by itself in ${Math.round(wait / 1000)} s…`; }
        }
      } finally { busy--; tell(); }
    }
  };
  await Promise.all(Array.from({ length: workers }, work)); return { aside, error };
}
// the same Japanese text? Width (ＨＰ or HP), spaces and punctuation may differ, letters may not
export const bare = (t) => t.normalize('NFKC').replace(/[\p{P}\p{S}\s]/gu, '').toLowerCase();
export const percent = (d, all) => `${d === all ? 100 : Math.min(99, Math.floor(d / all * 100))}%`;
