/* Service worker del kiosco de asistencia: guarda la app y los modelos faciales para uso sin conexión. */
const CACHE = 'kiosco-asistencia-v1';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const esModelo = url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('@vladmandic/human');
  const esApp = url.origin === self.location.origin &&
    (url.pathname.startsWith('/asistencia/kiosco') || url.pathname.startsWith('/_next/static') || url.pathname.startsWith('/asistencia-kiosco'));
  if (!esModelo && !esApp) return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const guardado = await cache.match(req);
      try {
        const red = await fetch(req);
        if (red && (red.ok || red.type === 'opaque')) cache.put(req, red.clone());
        return red;
      } catch (e) {
        if (guardado) return guardado;
        throw e;
      }
    }),
  );
});
