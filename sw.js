// 電波のない所でもホーム画面から開けるようにする。通信できるときは常に新しい版を取り（ネット優先）、
// 取れないときだけ前回の写しを使う。アプリのファイルだけを扱い、記録には触れない（記録はIndexedDB）。
const CACHE = 'amadeus-training-v8';
const FILES = ['./', 'index.html', 'css/style.css', 'css/math.css', 'css/nixie.css', 'css/training.css', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/app.js', 'js/backup.js', 'js/config.js', 'js/lift.js', 'js/merge.js', 'js/schema.js', 'js/seed.js', 'js/signal.js', 'js/store.js', 'js/katex.min.js', 'js/math.js', 'js/nixie.js', 'js/theme.js', 'js/time.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
// 消すのはこのアプリの古い写しだけ（同じ配信元に Amadeus のほかのアプリの写しもある）
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('amadeus-training-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok && r.type === 'basic') { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(async () => {
    const c = await caches.open(CACHE), hit = await c.match(e.request, {ignoreSearch: true});
    if (hit) return hit;
    if (e.request.mode === 'navigate') return c.match('index.html');
    return Response.error();
  }));
});
