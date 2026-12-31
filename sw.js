const CACHE_NAME = 'slidestudio-v3.5';
const urlsToCache = [
  './',
  'index.html',
  'style.css',
  'manifest.json',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-1024.png',
  'sw.js',
  'js/autosave.js',
  'js/background-color.js',
  'js/color-utils.js',
  'js/designer.js',
  'js/export.js',
  'js/guidance.js',
  'js/history.js',
  'js/image-transform.js',
  'js/keyboard.js',
  'js/layers.js',
  'js/main.js',
  'js/pwa-install.js',
  'js/sections.js',
  'js/share.js',
  'js/selection.js',
  'js/selfcheck.js',
  'js/slidestudio.js',
  'js/state.js',
  'js/text-editor2.js',
  'js/text2-transform.js',
  'js/touch.js',
  'js/toolbar.js',
  'js/ui-helpers.js',
  'js/zoom.js'
];

// Web fonts come from other hosts. Kept in their own cache once used, so they work offline.
const FONT_CACHE = 'slidestudio-fonts-v1';
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'fonts.cdnfonts.com'];

async function cachedFont(request) {
  const cache = await caches.open(FONT_CACHE);
  const cached = await cache.match(request.url, { ignoreVary: true });
  if (cached) return cached;
  try {
    // By URL in CORS mode: an opaque copy could not answer the font loader later.
    const response = await fetch(request.url, { mode: 'cors', credentials: 'omit' });
    if (response.ok) await cache.put(request.url, response.clone());
    return response;
  } catch {
    return fetch(request);
  }
}

// Install
self.addEventListener('install', event => {
  console.log('Service Worker installing...');
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(urlsToCache)));
  self.skipWaiting();
});

// Activate
self.addEventListener('activate', event => {
  console.log('Service Worker activated!');
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cacheName => {
          // Other sites on the same origin (github.io) keep their caches.
          if (cacheName.startsWith('slidestudio-') && cacheName !== CACHE_NAME && cacheName !== FONT_CACHE) {
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// Fetch
self.addEventListener('fetch', event => {
  if (event.request.method === 'GET' && FONT_HOSTS.includes(new URL(event.request.url).hostname)) {
    event.respondWith(cachedFont(event.request));
    return;
  }

  // Skip non-GET requests and cross-origin requests
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.location.origin)) {
    return;
  }

  // Network-first: always try the latest files from the server, fall back to cache when offline
  event.respondWith(
    // Revalidate, so a new release is not mixed with files the browser still holds.
    fetch(event.request, { cache: 'no-cache' })
      .then(networkResponse => {
        // Don't cache non-successful responses
        if (!networkResponse || networkResponse.status !== 200) {
          return networkResponse;
        }

        // Cache successful responses for offline use
        const responseToCache = networkResponse.clone();
        caches.open(CACHE_NAME).then(cache => {
          cache.put(event.request, responseToCache);
        });

        return networkResponse;
      })
      .catch(error => {
        console.log('Fetch failed; returning cached fallback:', error);
        return caches.match(event.request).then(cachedResponse => {
          if (cachedResponse) {
            return cachedResponse;
          }
          // If it's a page request, return the cached homepage
          if (event.request.destination === 'document') {
            return caches.match('./');
          }
        });
      })
  );
});
