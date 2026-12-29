'use strict';
// No se guardan páginas autenticadas, archivos personales ni videos en caché.
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (event) => {
  if (
    event.request.mode !== 'navigate' ||
    event.request.method !== 'GET' ||
    new URL(event.request.url).origin !== self.location.origin ||
    !/(^\/$|^\/(title|watch)\/)/.test(new URL(event.request.url).pathname)
  )
    return;
  event.respondWith(
    fetch(event.request).catch(
      () =>
        new Response(
          '<!doctype html><html lang="es"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Frangaflix · Sin conexión</title><body style="margin:0;background:#09090b;color:#f5f6fa;font:18px system-ui;display:grid;place-items:center;min-height:100vh"><main style="padding:30px;max-width:480px"><h1 style="color:#fb7185">Frangaflix</h1><p>No hay conexión. Volvé a conectarte para cargar tu sala y reproducir videos.</p><a href="" style="color:#fb7185">Reintentar</a></main></body></html>',
          {
            status: 503,
            headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
          },
        ),
    ),
  );
});
self.addEventListener('notificationclick', (event) => {
  if (event.notification.tag !== 'frangaflix-episodes') return;
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/#new-episodes-section'));
});

// Limitar la caché a imágenes públicas de tamaño reducido y sin parámetros.
const artworkCache = 'franga-tmdb-v1';
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (
    request.destination !== 'image' ||
    request.method !== 'GET' ||
    !/^https:\/\/image\.tmdb\.org\/t\/p\/w(?:300|342|500|780|1280)\/[\w-]+\.(?:jpg|png|webp)$/i.test(
      request.url,
    )
  )
    return;
  event.respondWith(publicImage(request));
});
async function publicImage(request) {
  let cache;
  try {
    cache = await caches.open(artworkCache);
    const saved = await cache.match(request.url);
    if (saved) return saved;
  } catch {
    return fetch(request);
  }
  let response;
  try {
    response = await fetch(request.url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch {
    return fetch(request);
  }
  if (
    response.status === 200 &&
    response.headers.get('content-type')?.startsWith('image/') &&
    !/no-store|private/i.test(response.headers.get('cache-control') || '')
  ) {
    try {
      await cache.put(request.url, response.clone());
      const entries = await cache.keys();
      for (const key of entries.slice(0, Math.max(0, entries.length - 100)))
        await cache.delete(key);
    } catch {
      // La cuota del navegador no debe impedir mostrar la portada.
    }
  }
  return response;
}
