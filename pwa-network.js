// Network only: no CacheStorage, offline shell, background sync or queued requests.
const backendOrigin = new URL(self.location.href).searchParams.get('backend');
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  const frontend = url.origin === self.location.origin &&
    (event.request.mode === 'navigate' || /\.(?:html|css|js|json|webmanifest)$/i.test(url.pathname));
  if ((url.origin === backendOrigin || frontend) && event.request.method === 'GET') {
    event.respondWith(fetch(event.request, {cache: 'no-store'}));
  }
});
