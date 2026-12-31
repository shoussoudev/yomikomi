// Word training and "what you already know": the same pages in the player and on the phone.
import * as wk from './wanikani.js';
import * as jiten from './jiten.js';
import * as srs from './srs.js';
import * as jlpt from './jlpt.js';
import * as db from './store.js';
import { el, row, marked, wordRuby, chooser, YN, ago, levelOf, credit, jlptCredit } from './ui.js';

export const LEVELS = { 6: 'just starting', 5: 'N5 words', 4: 'N4 words', 3: 'N3 words', 2: 'N2 words', 1: 'N1 words' };
// ui: { set, showPage, toast, render, home, settings, playing (id of a known game that is open), reminder, extra }
export function pages({ set, showPage, toast, render, home, settings: settingsPage, playing = () => null, reminder, extra = () => [], title = 'Word training' }) {
const keep = () => db.saveSettings(set), choice = chooser(set, render);
// words worth a card: known neither from WaniKani nor from here, and not being learned there already
const fresh = (ws) => ws.filter((w) => !srs.cards.has(w.d) && !['known', 'learning'].includes(wk.status(w)));
const isKnown = (w) => (srs.cards.get(w.d)?.stage || 0) > 0 || ['known', 'learning'].includes(wk.status(w));
const MOST = 3;
const shelf = async () => (await db.all('games')).filter((g) => g.have && !g.demo);
// lines from the player's own prepared copies, to show a word where it is used
async function linesOf(list) {
  const out = new Map(), games = await db.all('games');
  for (const g of list) { const mine = games.find((x) => jiten.match(x.name, x.system)?.id === g.id || (g.own && x.id === playing()));
    for (const [, h] of (mine && await db.get('saves', mine.id + ':script')) || []) for (const l of h.lines) for (const w of l.words) if (w.c && !out.has(w.d)) out.set(w.d, { t: l.words.map((x) => x.t).join(''), w: w.t, tr: l.en || l.fr || '', fr: w.fr || '' }); }
  return out;
}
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
  showPage([el('h1', { textContent: title }), list.length ? null : el('p', { className: 'tr', textContent: `Learn the words of your games before you play them. Choose up to ${MOST} games to begin.` }),
    ...list.map((g, i) => { const now = share(sets[i] || [], isKnown), then = share(sets[i] || [], (w) => isKnown(w) || soon.has(w.d)), bar = el('div', { className: 'gauge' }, el('i'), el('u')); bar.firstChild.style.width = now + '%'; bar.lastChild.style.width = then - now + '%'; return el('div', { className: 'deck' }, el('b', { lang: 'ja', textContent: g.title }), el('span', { textContent: news.length ? `${now}% now, ${then}% in two weeks` : `${now}%` }), bar); }),
    list.length ? el('p', { className: 'when', textContent: 'Kanji words of each game that you have met.' }) : null, common ? el('p', { className: 'tr common', textContent: common }) : null,
    wait.length ? row(`Review ${wait.length} ${wait.length === 1 ? 'word' : 'words'}`, () => drill(wait, again), 'Words you learned earlier', 'main') : null,
    news.length ? row(left ? `Learn ${n} new ${n === 1 ? 'word' : 'words'}` : `Learn ${n} more`, () => lessons(list, news, n, again), left ? today ? `${today} of ${per} learned today` : 'The most useful ones first' : `Today's ${per} are done`, 'main') : null,
    wk.aware() ? null : row('What do you already know?', () => knowPage(again), 'So that you are not taught words you know'),
    row(list.length ? 'Change games' : 'Choose games', () => pickPage(again), `${list.length} of ${MOST} chosen`),
    daily, reminder(again), mine.length ? el('p', { className: 'when', textContent: `${mine.length} words in training, ${mine.filter((c) => c.stage >= srs.KNOWN).length} known well.${!wait.length && Number.isFinite(nx) ? ` Next review in ${srs.inWords(nx - Date.now())}.` : ''}` }) : null,
    el('p', { className: 'when', textContent: wk.aware() ? 'Words you already know are left out.' : '' }), ...extra(again), list.some((g) => !g.own) ? credit() : null].filter(Boolean), back);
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
/* ---------- what the player knows already: WaniKani, a JLPT level, or a quick check ---------- */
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
function wanikaniPage() {
  const i = wk.info(), t = el('input', { type: 'password', autocomplete: 'off', value: set.wkToken, placeholder: 'Paste your token', ariaLabel: 'WaniKani API token' }), msg = el('p', { className: 'tr' });
  const go = row(i ? 'Sync now' : 'Connect', async () => { set.wkToken = t.value.trim(); keep(); if (!set.wkToken) { msg.textContent = 'Paste your token first.'; return; } if (go.dataset.on) return; go.dataset.on = '1'; msg.className = 'tr'; try { await wk.sync(set.wkToken, (m) => { msg.textContent = m; }); if (go.isConnected) wanikaniPage(); toast('WaniKani is up to date'); } catch (e) { delete go.dataset.on; msg.className = 'err'; msg.textContent = e.message; } }, i ? `Last synced ${ago(i.at)}` : '', 'main');
  showPage([el('h1', { textContent: 'WaniKani' }), i ? el('p', { className: 'tr', textContent: `${i.user}, level ${i.level}. ${i.known} words known, ${i.learning} being learned.` }) : el('p', { className: 'tr', textContent: 'Create a token on wanikani.com under Settings, API Tokens. Leave every permission unticked: Yomikomi only reads.' }),
    i ? null : el('div', { className: 'set col' }, 'API token', el('small', { textContent: 'Kept on this device and sent only to WaniKani.' }), t), msg, go,
    el('p', { className: 'jp', lang: 'ja' }, el('span', { className: 'w known', textContent: '知る' }), ' ', el('span', { className: 'w learning', textContent: '習う' }), ' ', el('span', { className: 'w new', textContent: '新しい' })), el('p', { className: 'tr', textContent: 'Plain: known (Guru and above). Gold: learning (Apprentice). Burgundy: not learned yet.' }),
    choice('Furigana on known words', 'rubyKnown', YN), i ? row('Disconnect', () => { wk.forget(); set.wkToken = ''; keep(); wanikaniPage(); }) : null].filter(Boolean), () => knowPage());
}
return { trainPage, knowPage, isKnown };
}
