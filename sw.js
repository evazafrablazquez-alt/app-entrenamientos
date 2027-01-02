// Service worker: guarda la app para que abra rápido y sin conexión. Los datos siempre van a la red.
const CACHE = 'entrenos-v11';
const SHELL = ['./', './index.html', './app.js?v=11', './logica.js?v=11', './estilo.css?v=11', './config.js', './vendor/supabase.js', './manifest.webmanifest', './icons/icon-192-v3.png', './icons/icon-512-v3.png', './icons/logo-v3.png'];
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
// Avisos de entrenos nuevos: los envía supabase/functions/avisos
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch (_) {}
  e.waitUntil(self.registration.showNotification(d.titulo || 'VCH Entrenamientos', {body:d.cuerpo || 'Tienes novedades de tu entrenador.', icon:'icons/icon-192-v3.png', lang:'es', data:{url:d.url || '#semana'}}));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const abrir = e.notification.data?.url || '#semana';
  e.waitUntil(self.clients.matchAll({type:'window'}).then(async cs => {
    if (!cs.length) return self.clients.openWindow('./' + abrir);
    await cs[0].focus().catch(() => {}); cs[0].postMessage({abrir});
  }));
});
