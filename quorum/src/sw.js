const ANY = { ignoreSearch: true, ignoreVary: true };
/* The app opens without a connection and shows the last forecast it saw. */
const SHELL = 'quorum-__STAMP__', DATA = 'quorum-data', FILES = __FILES__;

/* What the app has learned and the climate. Without them a saved forecast would be read with every source counting the same. Saved on the first visit, before anything asks for them again. */
const KNOWN = ['skill', 'climate', 'pack', 'score', 'far'].map((f) => `data/${f}.json`);

self.addEventListener('install', (e) => { e.waitUntil(Promise.all([caches.open(SHELL).then((c) => c.addAll(FILES)), caches.open(DATA).then((c) => Promise.all(KNOWN.map((f) => c.add(f).catch(() => {}))))]).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('quorum-') && k !== SHELL && k !== DATA).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });

/** Asks the network, but gives up after a few seconds on a bad connection and uses what is saved. */
async function fresh(req, name, wait) {
  const c = await caches.open(name), old = await c.match(req, ANY);
  const net = fetch(req).then((r) => { if (r.ok) c.put(req.url.split('?')[0], r.clone()); return r; });
  if (!old) return net;
  return Promise.race([net.catch(() => old), new Promise((ok) => setTimeout(() => ok(old), wait))]);
}
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (e.request.mode === 'navigate') return e.respondWith(fresh(new Request('./'), SHELL, 3000));
  if (u.pathname.includes('/data/')) return e.respondWith(fresh(e.request, DATA, 6000));
  e.respondWith(caches.match(e.request, ANY).then((r) => r || fetch(e.request)));
});
