// Lets Yomikomi open without internet, and looks for waiting reviews now and then when it is installed.
// Used by train/sw.js (training) and sw.js (everything): they set FIRST, the files to fetch ahead, and OPEN, the page a reminder opens.
// Always asks the network first, so a new version is never held back.
const KEEP = 'yomikomi-train', MARK = 'reminded';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil((async () => {
  const c = await caches.open(KEEP); await c.addAll(self.FIRST.map((u) => new Request(u, { cache: 'reload' })));
  // the reading font comes in pieces; offline any of them may be needed
  const css = new URL(self.FIRST.find((u) => u.endsWith('zen.css')), location.href), all = [...(await (await c.match(css)).text()).matchAll(/url\(([^)]+)\)/g)].map((m) => new URL(m[1], css).href), miss = [];
  for (const u of new Set(all)) if (!(await c.match(u))) miss.push(u); await c.addAll(miss);
})()); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.endsWith('/version.txt')) return;
  e.respondWith((async () => {
    const c = await caches.open(KEEP), old = () => c.match(e.request, { ignoreSearch: true }); if (/\/fonts\//.test(u.pathname)) { const f = await old(); if (f) return f; }
    // 'no-cache': ask whether each file is still current, so that old and new files are never mixed after an update
    const net = fetch(u.href, { cache: 'no-cache' }).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; });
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
  await self.registration.showNotification('Yomikomi', { body: `${n} words are ready for review`, icon: self.ICON, tag: 'reviews' });
}
self.addEventListener('periodicsync', (e) => { if (e.tag === 'reviews') e.waitUntil(remind()); });
self.addEventListener('message', (e) => { if (e.data === 'remind') e.waitUntil(remind()); });
self.addEventListener('notificationclick', (e) => { e.notification.close(); e.waitUntil((async () => { const w = (await self.clients.matchAll({ type: 'window' }))[0]; return w ? w.focus() : self.clients.openWindow(self.OPEN); })()); });
