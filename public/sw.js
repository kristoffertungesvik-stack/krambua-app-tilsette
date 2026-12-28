// Lagrar berre sjølve appskalet (kode, ikon). Svar frå databasen går aldri gjennom her og blir aldri lagra.
const NAME = 'krambua-skal-1';
const base = new URL('./', self.location).href;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('krambua-skal') && x !== NAME).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || !u.href.startsWith(base)) return;
  if (r.mode === 'navigate') {
    // adressa kan ha innloggingskode i seg etter Google, så ho blir alltid lagra under same nøytrale namn
    e.respondWith(fetch(r).then((s) => { if (s.ok) { const c = s.clone(); caches.open(NAME).then((x) => x.put(base, c)); } return s; }).catch(() => caches.match(base).then((s) => s || Response.error())));
  } else if (/\/assets\/|\.png$/.test(u.pathname)) {
    e.respondWith(caches.match(r).then((s) => s || fetch(r).then((n) => { if (n.ok) { const c = n.clone(); caches.open(NAME).then((x) => x.put(r, c)); } return n; })));
  }
});
