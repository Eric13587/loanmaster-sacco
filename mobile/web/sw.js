// Build inserts a content hash and an explicit same-origin static asset list.
// Never cache auth calls, statement data, arbitrary URLs or query strings.
const cacheName = "loanmaster-__VERSION__";
const assets = __ASSETS__;
self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(k => k.startsWith("loanmaster-") && k !== cacheName).map(k => caches.delete(k)))));
});
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin || url.search) return;
  const file = url.pathname === "/" ? "/index.html" : url.pathname;
  if (!assets.includes(file)) return;
  event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(file)) || fetch(event.request)));
});
