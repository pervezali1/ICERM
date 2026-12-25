// Service worker for the dictionary: the whole of it, word data included, opens with no connection once the page has been
// visited. The sound clips are too many for that: those of a word are kept once the word has been looked up, and the page
// can save all of them as packs in a cache of its own (packs.js), and the translator in the same way. Network first, so a correction shows as soon as there
// is a connection; the cache is only the fallback. Bump CACHE when the list of files or the shape of the data
// changes, so that the two never mix. GitHub Pages lets browsers
// keep a file for 10 minutes, so every fetch asks the server (cache: "no-cache", a quick 304 when nothing changed).
const CACHE = "icerm-dictionary-v16";
const PAGE = ["./", "spelling.js", "lookup.js", "sound.js", "text.js", "ui.js", "grammar.js", "pages.js", "packs.js", "photo.js", "photo-worker.js", "translate-text.js", "english.js", "translate-worker.js", "translate.js", "app.js", "offline.js", "data/index.json", "data/sayings.json", "data/learn.json", "data/grammar.json", "data/translate.json", "data/sd/index.json", "audio/packs/list.json", "translator/list.json", "photo/list.json", "english/list.json", "manifest.webmanifest", "fonts/lateef-arabic-400-normal.woff2", "fonts/lateef-arabic-600-normal.woff2", "icons/talk-192.png", "icons/talk-512.png", "icons/talk-maskable-512.png", "icons/talk-apple-180.png"];
// The words by their first letter; the Sindhi files are named after the letter's number in Unicode.
const SINDHI = "0622 0626 0627 0628 062a 062b 062c 062d 062e 062f 0630 0631 0632 0633 0634 0635 0636 0637 0638 0639 063a 0641 0642 0644 0645 0646 0647 0648 064a 067a 067b 067d 067e 067f 0680 0684 0686 0687 068a 068c 068d 068f 0699 06a6 06a9 06aa 06af 06b3 06fd 06fe".split(" ");
const WORDS = [...[..."abcdefghijklmnopqrstuvwxyz"].map(c => "data/" + c + ".json"), ...SINDHI.map(c => "data/sd/" + c + ".json")];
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
