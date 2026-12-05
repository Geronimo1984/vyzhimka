// Service worker: работа без сети (оболочка приложения) и приём видео через «Поделиться».

const VERSION = 'v8';
const SHELL = [
  './', './index.html', './css/app.css', './manifest.webmanifest',
  './js/app.js', './js/db.js', './js/pipeline.js', './js/deepseek.js', './js/whisper-worker.js',
  './icons/apple-touch-icon.png', './icons/icon-192.png', './icons/icon-512.png',
  './icons/icon-dark-192.png', './icons/favicon-64.png', './icons/favicon-dark-64.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(`shell-${VERSION}`).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('shell-') && k !== `shell-${VERSION}`).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);

  // Видео, присланное из меню «Поделиться» (Web Share Target).
  if (e.request.method === 'POST' && url.origin === location.origin && url.pathname.endsWith('/share')) {
    e.respondWith((async () => {
      const form = await e.request.formData();
      const file = form.get('video');
      const text = [form.get('title'), form.get('text'), form.get('url')].filter(Boolean).join('\n');
      const cache = await caches.open('vyzhimka-shared');
      if (file && file.size) {
        await cache.put('shared-file', new Response(file, {
          headers: { 'content-type': file.type || 'video/mp4', 'x-name': encodeURIComponent(file.name || 'reel.mp4') },
        }));
      }
      await cache.put('shared-text', new Response(text));
      return Response.redirect(new URL('./?shared=1', self.registration.scope).href, 303);
    })());
    return;
  }

  if (e.request.method !== 'GET') return;

  // Свои файлы: сначала сеть (чтобы обновления доходили), без сети — из кэша.
  if (url.origin === location.origin) {
    e.respondWith(
      fetch(e.request, { cache: 'no-cache' })
        .then(res => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(`shell-${VERSION}`).then(c => c.put(e.request, copy));
          }
          return res;
        })
        .catch(() => caches.match(e.request, { ignoreSearch: true }))
    );
    return;
  }

  // Библиотеки с CDN (Tesseract, Transformers.js): из кэша, если уже скачаны.
  if (url.hostname === 'cdn.jsdelivr.net') {
    e.respondWith(
      caches.open('vyzhimka-libs').then(async c => {
        const hit = await c.match(e.request);
        if (hit) return hit;
        const res = await fetch(e.request);
        if (res.ok) c.put(e.request, res.clone());
        return res;
      })
    );
  }
});
