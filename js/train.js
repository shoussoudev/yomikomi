// The phone's word training: the same pages as in the player, without games, emulator or Claude.
import * as wk from './wanikani.js';
import * as srs from './srs.js';
import * as jlpt from './jlpt.js';
import * as db from './store.js';
import { $, el, row, framed, chooser, YN, studio } from './ui.js';
import { pages, LEVELS } from './words.js';

const set = db.loadSettings(), overlay = $('#overlay'), keep = () => db.saveSettings(set), installed = matchMedia('(display-mode: standalone)').matches;
let toastT; function toast(t) { const n = $('#toast'); n.textContent = t; n.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => n.classList.remove('on'), 2200); }
let backTo = null, deep = false;
function showPage(nodes, back) {
  nodes = nodes.filter(Boolean); const head = nodes[0], b = back === home ? null : back;
  nodes = b ? [el('div', { className: 'top' }, el('button', { className: 'small back', textContent: '◀ Back', onclick: () => history.back() }), head), ...nodes.slice(1)] : [el('div', { className: 'brand' }, el('img', { src: 'icon.svg', alt: '' }), '読み込み'), ...nodes];
  overlay.replaceChildren(el('div', { className: 'page' }, ...framed(nodes))); scrollTo(0, 0); backTo = b;
  // yes and no side by side, the way thumbs expect it
  const two = [...overlay.querySelectorAll('.card ~ .menu .row')]; if (two.length === 2) two[0].parentNode.classList.add('pair');
  if (b && !deep) { deep = true; history.pushState({ deep }, ''); } // the phone's own back button goes one page back too
  else if (!b && deep) { deep = false; if (history.state?.deep) history.back(); }
}
addEventListener('popstate', () => { if (!deep) return; deep = false; const b = backTo; if (b) b(); });
overlay.addEventListener('click', (e) => { if (e.target.closest('.card') && !overlay.querySelector('.mean')) $('.menu .row', overlay)?.click(); }); // a tap on the word shows the answer

/* ---------- reminders: Android lets an installed page look about twice a day ---------- */
const worker = navigator.serviceWorker?.register('train/sw.js', { scope: 'train/' }).then(() => navigator.serviceWorker.ready).catch((e) => { console.warn(e); return null; });
const choice = chooser(set, () => {});
function reminder(again) {
  if (!('Notification' in globalThis) || !worker) return null;
  const x = choice('Remind me of reviews', 'remind', YN, installed ? 'About twice a day, when Android allows it, never at night' : 'Install this page first: only then can it remind you when it is closed'), s = x.querySelector('select'); s.value = String(set.remind && Notification.permission === 'granted');
  s.addEventListener('change', async () => {
    const w = await worker; if (!set.remind) { await w?.periodicSync?.unregister('reviews').catch(() => {}); return again(); }
    if (await Notification.requestPermission() !== 'granted') { set.remind = false; keep(); toast('Notifications are blocked for this page.'); return again(); }
    try { await w.periodicSync.register('reviews', { minInterval: 4 * 3600e3 }); toast('Reminders are on'); } catch { toast(installed ? 'Your browser does not allow background reminders.' : 'Install this page to be reminded when it is closed.'); } again();
  }); return x;
}
const badge = () => { const n = srs.due().length; navigator[n ? 'setAppBadge' : 'clearAppBadge']?.(n || undefined).catch(() => {}); };
setInterval(async () => { badge(); if (document.hidden && set.remind && globalThis.Notification?.permission === 'granted') (await worker)?.active?.postMessage('remind'); }, 60e3);
let shown = 0; document.addEventListener('visibilitychange', () => { const n = srs.due().length; if (document.hidden) shown = n; else if (!backTo && n !== shown) trainPage(); badge(); });

/* ---------- install, and moving progress between devices ---------- */
let prompt = null; addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; if (!backTo) trainPage(); }); addEventListener('appinstalled', () => { prompt = null; });
async function movePage() {
  const mine = [...srs.cards.values()].length;
  showPage([el('h1', { textContent: 'Other devices' }), el('p', { className: 'tr', textContent: 'Your progress stays on each device for now. Move it with a file: export on one, open it on the other. For each word the latest answer is kept.' }),
    row('Export my progress', async () => { const a = el('a', { href: URL.createObjectURL(await db.exportTraining(set)), download: `yomikomi-words-${new Date().toLocaleDateString('sv')}.yomikomi` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); }, `${mine} ${mine === 1 ? 'word' : 'words'}`, 'main'),
    row('Open a file', () => $('#restore').click(), 'A backup from Yomikomi, or progress exported here')], () => trainPage());
}
$('#restore').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { const b = await db.readBackup(f), n = await db.restoreTraining(b); for (const k of ['decks', 'level', 'daily', 'lang', 'rubyKnown']) if (b.settings?.[k] !== undefined && (k !== 'decks' || !set.decks.length)) set[k] = b.settings[k]; keep(); if (set.level) await jlpt.load(); wk.assume(set.level); await trainPage(); toast(`${n} ${n === 1 ? 'word' : 'words'} brought over`); } catch (x) { toast(x.message); }
};
const extra = (again) => [wk.aware() ? row('What you already know', () => knowPage(again), [wk.on() && 'WaniKani', LEVELS[set.level]].filter(Boolean).join(', ')) : null, row('Other devices', movePage, 'Bring your progress here, or take it along'), prompt ? row('Install on this phone', async () => { prompt.prompt(); await prompt.userChoice; prompt = null; trainPage(); }, 'Opens like an app, also without internet', 'main')
  : installed ? null : el('p', { className: 'when', textContent: 'To install: open the menu of your browser and choose "Add to Home screen".' }), installed ? null : el('p', { className: 'when' }, 'To play the games with reading help, open ', el('a', { href: './', textContent: 'Yomikomi' }), ' on a computer.'), studio()];
// lines of the games come along with the words of a backup; here there are no games to read them from
const { trainPage, knowPage } = pages({ set, showPage, toast, render: () => {}, home, settings: () => trainPage(), reminder, extra, shelf: async () => [], linesOf: async () => new Map() });
function home() { return trainPage(); }

wk.restore(); await srs.load(); if (set.level) { await jlpt.load(); wk.assume(set.level); } if (set.wkToken && wk.on() && Date.now() - wk.info().at > 36e5) wk.sync(set.wkToken).catch(() => {});
navigator.storage?.persist?.(); await trainPage(); badge();
