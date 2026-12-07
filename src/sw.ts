/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';

declare let self: ServiceWorkerGlobalScope;

// The app shell (built HTML, JS, CSS, icons), versioned per build.
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

// Every in-app URL is the same single-page app: open it from the cache at
// once, online or not. The data comes from IndexedDB, not the network.
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: [/^\/api\//] }));

// Images are content-addressed and immutable, backed up in Cloudflare KV once uploaded.
// Cap entries & purge on quota error so 10 years of photos never starve IndexedDB on iOS.
registerRoute(
  ({ url }) => url.origin === self.location.origin && url.pathname.startsWith('/api/blob/'),
  new CacheFirst({
    cacheName: 'diary-blobs',
    plugins: [new ExpirationPlugin({ maxEntries: 500, purgeOnQuotaError: true })],
  }),
);

// Optional web fonts, bounded with quota-error purge.
registerRoute(
  ({ request }) => request.destination === 'font',
  new CacheFirst({
    cacheName: 'diary-fonts',
    plugins: [new ExpirationPlugin({ maxEntries: 100, purgeOnQuotaError: true })],
  }),
);

self.addEventListener('message', (event) => {
  const data: unknown = event.data;
  if (data === 'skip-waiting' || (typeof data === 'object' && data !== null && (data as { type?: string }).type === 'SKIP_WAITING')) {
    void self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => /^diary-v\d+-/.test(key)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});
