// Service worker for the Sudoku app (Classic at ./, Mirror at mirror/, Slider at slider/, Killer at killer/, Cat Naps at cat/,
// the Mathematics Lab at lab/ and the Intelligent Coach lessons at coach/): it lets all seven pages open with no
// connection once they have been visited or the app installed. Network first, so a new version shows as soon
// as there is a connection; the cache is only the fallback. Bump CACHE when the list of files changes.
// GitHub Pages lets browsers keep a page for 10 minutes (max-age=600), so the network fetch asks the server every time
// (cache: "no-cache", a quick 304 when nothing changed); without it a new version could take 10 minutes to show.
const CACHE = "icerm-sudoku-v7";
const FILES = ["./", "mirror/", "slider/", "killer/", "cat/", "lab/", "coach/", "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png", "icons/apple-touch-icon.png"];
const SCOPE = new URL("./", self.location).pathname;

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("icerm-sudoku-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(req, { cache: "no-cache" });
      if (res.ok && !res.redirected) await cache.put(url.origin + url.pathname, res.clone());   // pages are stored without ?query
      return res;
    } catch (err) {
      const hit = await cache.match(url.origin + url.pathname) || await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      throw err;
    }
  })());
});
