// The phone's word training: the same pages as in the player, without loading the emulator or Claude.
// Whoever wants to play as well opens the full Yomikomi from here; games, words and progress are shared on the device.
import * as wk from './wanikani.js';
import * as srs from './srs.js';
import * as jlpt from './jlpt.js';
import * as db from './store.js';
import { $, el, row, framed, chooser, studio } from './ui.js';
import { pages, LEVELS } from './words.js';
import { installed, work, onInstall, installRow, backButton, reminders, badge } from './phone.js';

const set = db.loadSettings(), overlay = $('#overlay'), keep = () => db.saveSettings(set);
let toastT; function toast(t) { const n = $('#toast'); n.textContent = t; n.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => n.classList.remove('on'), 2200); }
let backTo = null; const track = backButton(() => backTo); // the phone's own back button goes one page back too
function showPage(nodes, back) {
  nodes = nodes.filter(Boolean); const head = nodes[0], b = back === home ? null : back;
  nodes = b ? [el('div', { className: 'top' }, el('button', { className: 'small back', textContent: '◀ Back', onclick: () => backTo?.() }), head), ...nodes.slice(1)] : [el('div', { className: 'brand' }, el('img', { src: 'icon.svg', alt: '' }), '読み込み'), ...nodes];
  overlay.replaceChildren(el('div', { className: 'page' }, ...framed(nodes))); scrollTo(0, 0); backTo = b;
  // yes and no side by side, the way thumbs expect it
  const two = [...overlay.querySelectorAll('.card ~ .menu .row')]; if (two.length === 2) two[0].parentNode.classList.add('pair');
  track(!!b);
}
overlay.addEventListener('click', (e) => { if (e.target.closest('.card') && !overlay.querySelector('.mean')) $('.menu .row', overlay)?.click(); }); // a tap on the word shows the answer

/* ---------- offline, reminders ---------- */
work('train/sw.js', 'train/'); const choice = chooser(set, () => {}), nudges = reminders({ choice, set, keep, toast });
setInterval(() => { badge(); nudges.nudge(); }, 60e3);
let shown = 0; document.addEventListener('visibilitychange', () => { const n = srs.due().length; if (document.hidden) shown = n; else if (!backTo && n !== shown) trainPage(); badge(); });

/* ---------- install, and moving progress between devices ---------- */
onInstall(() => { if (!backTo) trainPage(); });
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
// the full Yomikomi, inside the same app; once opened it stays one tap away
const playHere = () => { set.play = true; keep(); location.href = './'; };
const playPage = () => showPage([el('h1', { textContent: 'Play the games too' }), el('p', { className: 'tr', textContent: 'The full Yomikomi also runs on this phone. It plays your own Famicom (NES) and Super Famicom (SNES) games, with buttons on the screen or a controller, and helps you read each line.' }),
  el('p', { className: 'tr', textContent: 'Your words and progress are shared. You add your own game files; reading help uses your Claude API key. The demo needs neither.' }), row('Add it to this app', playHere, 'About 10 MB, once', 'main'), row('Not now', () => trainPage())], () => trainPage());
const extra = (again) => [set.play ? row('Play games', playHere, 'With help for each line') : row('Play the games too', playPage, 'Add the full Yomikomi to this app'),
  wk.aware() ? row('What you already know', () => knowPage(again), [wk.on() && 'WaniKani', LEVELS[set.level]].filter(Boolean).join(', ')) : null, row('Other devices', movePage, 'Bring your progress here, or take it along'),
  installRow(trainPage) || (installed ? null : el('p', { className: 'when', textContent: 'To install: open the menu of your browser and choose "Add to Home screen".' })), studio()];
const { trainPage, knowPage } = pages({ set, showPage, toast, render: () => {}, home, settings: () => trainPage(), reminder: nudges.setting, extra });
function home() { return trainPage(); }

wk.restore(); await srs.load(); if (set.level) { await jlpt.load(); wk.assume(set.level); } if (set.wkToken && wk.on() && Date.now() - wk.info().at > 36e5) wk.sync(set.wkToken).catch(() => {});
navigator.storage?.persist?.(); await trainPage(); badge();
