// Service worker for Bridge Master: it lets the game open with no connection once it has been visited or installed.
// Network first, so a new version shows as soon as there is a connection; the cache is only the fallback.
// GitHub Pages lets browsers keep a file for 10 minutes, so the network fetch asks the server every time
// (cache: "no-cache", a quick 304 when nothing changed). Bump CACHE when the list of files changes.
const CACHE = "icerm-bridge-v10";
const FILES = ["./", "config.js", "engine.js", "bidding.js", "solver.js", "play.js", "game.js", "analysis.js", "worker.js", "academy.js", "puzzles.js", "maths.js", "field.js", "daily.js", "pbn.js", "app.js", "privacy.html", "manifest.webmanifest",
  "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png", "icons/apple-touch-icon.png"];
const SCOPE = new URL("./", self.location).pathname;

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("icerm-bridge-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(req, { cache: "no-cache" });
      if (res.ok && !res.redirected) await cache.put(url.origin + url.pathname, res.clone());   // stored without ?query
      return res;
    } catch (err) {
      const hit = await cache.match(url.origin + url.pathname) || await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      throw err;
    }
  })());
});
