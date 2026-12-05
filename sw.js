// GoFinanceOS Service Worker
// Pages: network first (updates arrive), cache when offline.
// Libraries, icons, fonts: served from cache, refreshed in the background.
const CACHE_NAME = 'gofinanceos-v5';
const PRECACHE = [
  '/app/',
  '/app/vendor/chart.umd.min.js',
  '/app/vendor/xlsx.full.min.js',
  '/app/v2.js',
  '/app/v2.css',
  '/favicon.svg',
  '/favicon-96x96.png',
  '/apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      // one missing file must not break the install
      Promise.all(PRECACHE.map(url => cache.add(url).catch(() => null)))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(names =>
      Promise.all(names.filter(n => n !== CACHE_NAME).map(n => caches.delete(n)))
    )
  );
  self.clients.claim();
});

function networkFirst(request) {
  return fetch(request)
    .then(response => {
      if (response && response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
      }
      return response;
    })
    .catch(() =>
      caches.match(request).then(hit => hit || caches.match('/app/'))
    );
}

function staleWhileRevalidate(request) {
  return caches.open(CACHE_NAME).then(cache =>
    cache.match(request).then(hit => {
      const update = fetch(request)
        .then(response => {
          if (response && (response.ok || response.type === 'opaque')) cache.put(request, response.clone());
          return response;
        })
        .catch(() => hit);
      return hit || update;
    })
  );
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // never cache license checks, functions or analytics
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/.netlify/')) return;

  const sameOrigin = url.origin === self.location.origin;
  const isFont = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';

  if (req.mode === 'navigate' || (sameOrigin && req.headers.get('accept')?.includes('text/html'))) {
    event.respondWith(networkFirst(req));
    return;
  }
  if (sameOrigin || isFont) {
    event.respondWith(staleWhileRevalidate(req));
  }
  // anything else (analytics etc.) goes straight to the network
});
