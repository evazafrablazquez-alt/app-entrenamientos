// Service worker: guarda la app para que abra rápido y sin conexión. Los datos siempre van a la red.
const CACHE = 'entrenos-v10';
const SHELL = ['./', './index.html', './app.js?v=10', './logica.js?v=10', './estilo.css?v=10', './config.js', './vendor/supabase.js', './manifest.webmanifest', './icons/icon-192-v3.png', './icons/icon-512-v3.png', './icons/logo-v3.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // Supabase y vídeos: directo a la red
  // Red primero (para recibir actualizaciones), caché si no hay conexión
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('./index.html'))));
});
