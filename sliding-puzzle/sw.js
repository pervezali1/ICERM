// Service worker for the Sliding Puzzle: it lets the page, the paintings and the photos open with no connection
// once the page has been visited or the app installed. Network first, so a new version shows as soon as there is
// a connection; the cache is only the fallback. Bump CACHE when the list of files changes.
const CACHE = "icerm-sliding-v1";
const PICTURES = ["great-wave", "van-gogh-self-portrait", "wheat-field-cypresses", "irises", "water-lilies-bridge", "washington-delaware"];
const FILES = [
  "./", "manifest.webmanifest",
  "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png", "icons/apple-touch-icon.png",
  ...PICTURES.map(p => "paintings/" + p + ".jpg"), ...PICTURES.map(p => "thumbs/" + p + ".jpg"),
  "photos/photo-1.jpg", "photos/photo-2.jpg", "thumbs/photo-1.jpg", "thumbs/photo-2.jpg"
];
const SCOPE = new URL("./", self.location).pathname;

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("icerm-sliding-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(req);
      if (res.ok && !res.redirected) await cache.put(url.origin + url.pathname, res.clone());   // pages are stored without ?query
      return res;
    } catch (err) {
      const hit = await cache.match(url.origin + url.pathname) || await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      throw err;
    }
  })());
});
