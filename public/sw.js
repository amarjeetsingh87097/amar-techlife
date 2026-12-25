// Network pehle; offline hone par saved copy. API aur admin save nahi hote.
const CACHE = 'techlife-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin ||
      url.pathname.startsWith('/api') || url.pathname.startsWith('/admin')) return;
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.status === 200) {
        const copy = res.clone();
        e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy)));
      }
      return res;
    }).catch(() => caches.match(e.request))
  );
});
