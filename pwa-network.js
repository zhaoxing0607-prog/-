// Network only: no CacheStorage, offline shell, background sync or queued requests.
const backendOrigin = new URL(self.location.href).searchParams.get('backend');
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  if (new URL(event.request.url).origin === backendOrigin && event.request.method === 'GET') {
    event.respondWith(fetch(event.request, {cache: 'no-store'}));
  }
});
