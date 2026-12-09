const CACHE_NAME = 'markaz-attaallum-v2';
const RUNTIME_CACHE = 'markaz-attaallum-runtime-v2';

const CORE_ASSETS = [
  './',
  './index.html',
  './login.html',
  './register.html',
  './student-dash.html',
  './teacher-dash.html',
  './admin-dash.html',
  './executive-dash.html',
  './styles.css',
  './app.js',
  './config.js',
  './supabase-client.js',
  './firebase-client.js',
  './motion.js',
  './taalo.js',
  './taalo-config.js',
  './quiz.js',
  './pwa.js',
  './manifest.json',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png',
  './assets/icons/apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  const validCaches = new Set([CACHE_NAME, RUNTIME_CACHE]);
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => !validCaches.has(key)).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never cache API endpoints or live Firebase runtime config
  if (url.pathname.startsWith('/api/') || url.pathname.endsWith('/firebase-applet-config.json')) {
    return;
  }

  // HTML page navigations: Network-first with cached fallback for smooth offline experience
  const isNavigation = req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');
  if (isNavigation) {
    event.respondWith(
      fetch(req)
        .then(res => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(RUNTIME_CACHE).then(cache => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          if (cached) return cached;
          return (await caches.match('./index.html')) || Response.error();
        })
    );
    return;
  }

  // Static JS, CSS, manifest, icons, images: Stale-While-Revalidate for instant native-like launch
  event.respondWith(
    caches.match(req).then(cached => {
      const networkFetch = fetch(req)
        .then(res => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(RUNTIME_CACHE).then(cache => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
