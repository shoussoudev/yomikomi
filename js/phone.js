// What the player and the training page share on a phone: working offline, installing, the phone's back button, reminders.
import * as srs from './srs.js';
import { row, YN } from './ui.js';
export const phone = !globalThis.YomikomiApp && matchMedia('(hover: none) and (pointer: coarse)').matches;
export const installed = matchMedia('(display-mode: standalone)').matches;

let ready = null, prompt = null;
export function work(file, scope) { return ready ||= navigator.serviceWorker?.register(file, { scope }).then(() => navigator.serviceWorker.ready).catch((e) => { console.warn(e); return null; }); }

export function onInstall(changed) { addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; changed(); }); addEventListener('appinstalled', () => { prompt = null; }); }
export const installRow = (after) => (prompt ? row('Install on this phone', async () => { prompt.prompt(); await prompt.userChoice; prompt = null; after(); }, 'Opens like an app, also without internet', 'main') : null);

// The phone's back button goes one page back. back(): what to do on the page shown now, or null to leave.
// The returned function is told about every page shown: is there somewhere to go back to?
export function backButton(back) {
  let depth = 0, popped = false, skip = false;
  addEventListener('popstate', () => { if (skip) { skip = false; return; } if (!depth) return; depth--; const b = back(); if (b) { popped = true; b(); } });
  return (deeper) => {
    if (!deeper) { popped = false; if (depth) { skip = true; history.go(-depth); depth = 0; } return; }
    if (popped) { popped = false; if (depth) return; }
    if (depth < 3) { depth++; history.pushState({ depth }, ''); }
  };
}

// Android lets an installed page look for waiting reviews about twice a day
export function reminders({ choice, set, keep, toast }) {
  const on = () => set.remind && globalThis.Notification?.permission === 'granted';
  const nudge = async () => { if (document.hidden && on()) (await ready)?.active?.postMessage('remind'); };
  const setting = (again) => {
    if (!('Notification' in globalThis) || !ready) return null;
    const x = choice('Remind me of reviews', 'remind', YN, installed ? 'About twice a day, when Android allows it, never at night' : 'Install Yomikomi first: only then can it remind you when it is closed'), s = x.querySelector('select'); s.value = String(on());
    s.addEventListener('change', async () => {
      if (!set.remind) { for (const w of await navigator.serviceWorker.getRegistrations()) await w.periodicSync?.unregister('reviews').catch(() => {}); return again(); }
      if (await Notification.requestPermission() !== 'granted') { set.remind = false; keep(); toast('Notifications are blocked for this page.'); return again(); }
      try { await (await ready).periodicSync.register('reviews', { minInterval: 4 * 3600e3 }); toast('Reminders are on'); } catch { toast(installed ? 'Your browser does not allow background reminders.' : 'Install Yomikomi to be reminded when it is closed.'); } again();
    }); return x;
  };
  return { setting, nudge };
}
export const badge = () => { const n = srs.due().length; navigator[n ? 'setAppBadge' : 'clearAppBadge']?.(n || undefined).catch(() => {}); };
