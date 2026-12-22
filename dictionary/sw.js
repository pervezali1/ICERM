// Service worker for the dictionary: the whole of it, word data included, opens with no connection once the page has been
// visited. The sound clips are too many for that: those of a word are kept once the word has been looked up, and the page
// can save all of them as packs in a cache of its own (offline.js). Network first, so a correction shows as soon as there
// is a connection; the cache is only the fallback. Bump CACHE when the list of files changes. GitHub Pages lets browsers
// keep a file for 10 minutes, so every fetch asks the server (cache: "no-cache", a quick 304 when nothing changed).
const CACHE = "icerm-dictionary-v3";
const PAGE = ["./", "lookup.js", "sound.js", "app.js", "offline.js", "data/index.json", "audio/packs/list.json", "manifest.webmanifest", "fonts/lateef-arabic-400-normal.woff2", "fonts/lateef-arabic-600-normal.woff2", "icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png", "icons/apple-touch-icon.png"];
const WORDS = [..."abcdefghijklmnopqrstuvwxyz"].map(c => "data/" + c + ".json");
const fresh = f => new Request(f, { cache: "no-cache" });
const SCOPE = new URL("./", self.location).pathname;

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(async c => {
    await c.addAll(PAGE.map(fresh));
    await Promise.all(WORDS.map(f => c.add(fresh(f)).catch(() => {})));   // a letter that fails now is cached when it is first used
  }).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("icerm-dictionary-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE) || url.pathname.endsWith(".pack")) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(req, { cache: "no-cache" });
      if (res.ok && !res.redirected) await cache.put(url.origin + url.pathname, res.clone());
      return res;
    } catch (err) {
      const hit = await cache.match(url.origin + url.pathname);
      if (hit) return hit;
      throw err;
    }
  })());
});
