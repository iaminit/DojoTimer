/*
 * Importato dal Service Worker generato da Workbox (vedi `importScripts` in vite.config.ts).
 *
 * Safari chiede i video a pezzi (header `Range`) e pretende una risposta 206. Il precache di
 * Workbox risponde invece sempre 200 con il file intero, e il video del gong può restare vuoto.
 * Qui rispondiamo noi alle richieste parziali dei .mp4, prendendo il file dalla stessa cache.
 */
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const range = request.headers.get('range');
  if (request.method !== 'GET' || !range) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.endsWith('.mp4')) return;

  // Evita che anche il router di Workbox risponda alla stessa richiesta.
  event.stopImmediatePropagation();
  event.respondWith(respondWithRange(request, range));
});

async function respondWithRange(request, range) {
  const cached = await caches.match(request.url, { ignoreSearch: true });
  if (!cached) return fetch(request);

  const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!match || (!match[1] && !match[2])) return cached;

  const blob = await cached.blob();
  const size = blob.size;
  const isSuffix = !match[1];
  const start = isSuffix ? Math.max(0, size - Number(match[2])) : Number(match[1]);
  const end = isSuffix || !match[2] ? size - 1 : Math.min(size - 1, Number(match[2]));

  if (start >= size || start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }

  return new Response(blob.slice(start, end + 1), {
    status: 206,
    statusText: 'Partial Content',
    headers: {
      'Accept-Ranges': 'bytes',
      'Content-Length': String(end - start + 1),
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Type': cached.headers.get('Content-Type') || 'video/mp4',
    },
  });
}
