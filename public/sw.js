const SHELL_CACHE = 'taffarus-shell-v6';
const FONT_CACHE = 'taffarus-fonts-v2';
const ASSETS_CACHE = 'taffarus-assets-v3';
const MAX_ASSET_ENTRIES = 40;

const IS_CREATOR_HOST =
  typeof self !== 'undefined' &&
  self.location &&
  /^(?:creator|creators)\./i.test(self.location.hostname || '');

const STATIC_ASSETS = [
  '/',
  '/manifest.json',
  '/appearance.js',
  '/document.css',
  '/fonts/Ionicons.ttf',
  '/logo-mark.png',
  '/favicon.png',
  '/apple-touch-icon.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
];

async function trimCache(cacheName, maxEntries) {
  try {
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    if (keys.length <= maxEntries) return;
    const excess = keys.length - maxEntries;
    await Promise.all(keys.slice(0, excess).map((key) => cache.delete(key)));
  } catch (err) {
    console.warn('[sw] cache eviction failed:', cacheName, err);
  }
}

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('install', (event) => {
  if (IS_CREATOR_HOST) {
    self.skipWaiting();
    return;
  }
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .catch((err) => {
        console.warn('[sw] precache warning:', err);
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  if (IS_CREATOR_HOST) {
    event.waitUntil(
      caches
        .keys()
        .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
        .then(() => self.registration.unregister())
        .catch((err) => {
          console.warn('[sw] creator host cleanup failed:', err);
        })
    );
    return;
  }

  const activeCaches = new Set([SHELL_CACHE, FONT_CACHE, ASSETS_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => /^taffarus-(shell|fonts|assets)-v\d+$/.test(k) && !activeCaches.has(k))
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (IS_CREATOR_HOST) return;

  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never intercept Range media streams, image/media proxy, release manifests, R2 objects, country-scoped donate route, or Supabase API calls
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/r2/') ||
    url.pathname.startsWith('/ota/') ||
    url.pathname.startsWith('/releases/') ||
    url.pathname.startsWith('/marketing/') ||
    url.pathname === '/donate' ||
    url.pathname === '/donate/' ||
    url.pathname === '/donate.html' ||
    url.pathname === '/images/bank-alfalah-qr.jpg' ||
    url.hostname.endsWith('.supabase.co') ||
    request.headers.has('range')
  ) {
    return;
  }

  // Cache the matching JS + WASM runtime only after Identify is requested.
  // Keep the model library's own verified cache intact across shell upgrades.
  if (url.origin === self.location.origin && url.pathname.startsWith('/tadabbur-workers/')) {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok && /javascript|application\/wasm/.test(response.headers.get('content-type') || '')) {
        await cache.put(request, response.clone()).catch(() => undefined);
      }
      return response;
    })());
    return;
  }

  // Cache-first for Google Fonts
  if (
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com'
  ) {
    event.respondWith(
      caches.open(FONT_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const fresh = await fetch(request);
        if (fresh && (fresh.ok || fresh.type === 'opaque')) {
          cache.put(request, fresh.clone()).catch((err) => {
            console.warn('[sw] font cache write failed:', err);
          });
        }
        return fresh;
      })
    );
    return;
  }

  // Network-first with offline app-shell fallback for page navigations.
  // Only update the cached '/' entry when the user navigates to '/' itself
  // so route-specific SSR HTML (/about, /clips, /track/...) never poisons '/'.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(new Request(request.url, { cache: 'no-cache', credentials: 'same-origin' }))
        .then(async (resp) => {
          const ct = (resp.headers.get('content-type') || '').toLowerCase();
          if (resp && resp.ok && url.pathname === '/' && ct.includes('text/html')) {
            const copy = resp.clone();
            const text = await copy.text().catch(() => '');
            if (text.length > 200) {
              caches
                .open(SHELL_CACHE)
                .then((c) => c.put('/', new Response(text, { status: resp.status, headers: resp.headers })))
                .catch((err) => {
                  console.warn('[sw] shell cache write failed:', err);
                });
            }
          }
          return resp;
        })
        .catch(async () => {
          const cached = await caches.match('/');
          return cached || Response.error();
        })
    );
    return;
  }

  // Cache-first with bounded pruning for immutable hashed build chunks (/_expo/static/)
  if (
    url.origin === self.location.origin &&
    url.pathname.startsWith('/_expo/static/')
  ) {
    event.respondWith(
      caches.open(ASSETS_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const fresh = await fetch(request);
        const ct = (fresh.headers.get('content-type') || '').toLowerCase();
        if (fresh && fresh.ok && !ct.includes('text/html')) {
          cache
            .put(request, fresh.clone())
            .then(() => trimCache(ASSETS_CACHE, MAX_ASSET_ENTRIES))
            .catch((err) => {
              console.warn('[sw] static chunk cache write failed:', err);
            });
        }
        return fresh;
      })
    );
    return;
  }

  // Stale-while-revalidate for remaining same-origin static assets (fonts, icons, images)
  if (
    url.origin === self.location.origin &&
    /\.(?:js|css|png|ico|woff2?|ttf|svg)$/i.test(url.pathname)
  ) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((fresh) => {
            const ct = (fresh.headers.get('content-type') || '').toLowerCase();
            if (fresh && fresh.ok && !ct.includes('text/html')) {
              cache.put(request, fresh.clone()).catch((err) => {
                console.warn('[sw] asset cache write failed:', err);
              });
            }
            return fresh;
          })
          .catch((err) => {
            if (!cached) {
              console.warn('[sw] offline asset fetch failed:', url.pathname, err);
            }
            return cached;
          });
        return cached || networkPromise;
      })
    );
  }
});
