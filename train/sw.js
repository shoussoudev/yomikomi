// Lets the training page open without internet, and looks for waiting reviews now and then when it is installed.
// Always asks the network first, so a new version is never held back.
const KEEP = 'yomikomi-train', MARK = 'reminded';
const FIRST = ['./', 'manifest.webmanifest', 'icon-192.png', '../icon.svg', '../studio.svg', '../css/zen.css', '../css/app.css', '../css/train.css',
  ...['train', 'words', 'ui', 'store', 'srs', 'jlpt', 'jiten', 'wanikani', 'dict', 'translate', 'pads'].map((f) => `../js/${f}.js`),
  '../fonts/dotgothic.woff2', '../fonts/dotgothic-latin.woff2', '../fonts/dotgothic-latin-ext.woff2', '../data/games.json', '../data/own.json', '../data/jlpt.json'];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(KEEP).then((c) => c.addAll(FIRST.map((u) => new Request(u, { cache: 'reload' }))))); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(KEEP), old = () => c.match(e.request, { ignoreSearch: true }); if (/\/fonts\//.test(u.pathname)) { const f = await old(); if (f) return f; }
    const net = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; });
    try { return await Promise.race([net, new Promise((_, no) => setTimeout(no, 4000))]); } catch { return (await old()) || net; }
  })());
});
const waiting = () => new Promise((ok) => {
  const r = indexedDB.open('yomikomi'); r.onupgradeneeded = () => r.transaction.abort(); r.onerror = () => ok(0);
  r.onsuccess = () => { const d = r.result; if (!d.objectStoreNames.contains('srs')) { d.close(); return ok(0); } const g = d.transaction('srs').objectStore('srs').getAll(); g.onsuccess = () => { d.close(); const now = Date.now(); ok(g.result.filter((c) => c.stage < 9 && c.due <= now).length); }; g.onerror = () => ok(0); };
});
async function remind() {
  const n = await waiting(), h = new Date().getHours(); if (n) self.navigator.setAppBadge?.(n).catch(() => {}); if (n < 5 || h < 8 || h >= 22) return;
  if ((await self.clients.matchAll({ type: 'window' })).some((w) => w.visibilityState === 'visible')) return;
  const c = await caches.open(KEEP), last = await c.match(MARK); if (last && Date.now() - +(await last.text()) < 4 * 3600e3) return; await c.put(MARK, new Response(String(Date.now())));
  await self.registration.showNotification('Yomikomi', { body: `${n} words are ready for review`, icon: 'icon-192.png', tag: 'reviews' });
}
self.addEventListener('periodicsync', (e) => { if (e.tag === 'reviews') e.waitUntil(remind()); });
self.addEventListener('message', (e) => { if (e.data === 'remind') e.waitUntil(remind()); });
self.addEventListener('notificationclick', (e) => { e.notification.close(); e.waitUntil((async () => { const w = (await self.clients.matchAll({ type: 'window' }))[0]; return w ? w.focus() : self.clients.openWindow('./'); })()); });
