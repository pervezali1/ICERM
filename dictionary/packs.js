"use strict";
// Downloads that a person chooses to keep on the device: the voices (offline.js) and the translator (translate.js).
// A download is { name, store, files: [[address, bytes], …], old(address) }: old tells which saved files belong to it, so
// that a former version goes when the new one is here. The files end in .pack, which the service worker leaves alone.
// A phone often has a weak connection. So a big file is asked for in pieces, and every piece is kept as soon as it is here,
// next to the files as "….pack.3?v=…", until all of them are there and make the file. A piece that fails is asked for again.
const Packs = (function () {
  const can = "caches" in window;
  const PIECE = 2 ** 20, QUIET = 20, TRIES = 40;       // bytes; seconds without a byte after which a piece is asked for again; how often in a row
  let busy = 0;                                        // how many downloads are running
  const mb = n => { const t = Math.max(1, Math.round(n / 1e6)) + "\u00a0MB"; return inSindhi() ? "\u2066" + t + "\u2069" : t; };     // the marks keep "30 MB" in that order
  const size = files => files.reduce((n, f) => n + f[1], 0), at = key => new URL(key, document.baseURI).href;
  const pieces = (f, step = PIECE) => f[1] <= step ? [{ f, key: f[0], from: 0, bytes: f[1], alone: true }]
    : Array.from({ length: Math.ceil(f[1] / step) }, (_, i) => ({ f, key: f[0].replace("?", `.${i}?`), from: i * step, bytes: Math.min(step, f[1] - i * step) }));

  const keys = async p => new Set((await (await caches.open(p.store)).keys()).map(r => r.url));
  // Which files of a download are here, in this version, and how many bytes with the pieces of the others.
  async function have(p) { const k = await keys(p); return p.files.filter(f => k.has(at(f[0]))); }
  async function bytes(p) { const k = await keys(p); return p.files.reduce((n, f) => n + (k.has(at(f[0])) ? f[1] : pieces(f).reduce((m, x) => m + (k.has(at(x.key)) ? x.bytes : 0), 0)), 0); }
  const full = async p => (await have(p)).length === p.files.length;

  const last = (text, whole) => Object.assign(new Error(text), { last: true, whole });     // an error that trying again does not help
  // Reads on in one piece: got holds what has come of it so far, and stays when the connection breaks. more(n) hears of the bytes.
  async function ask(x, got, signal, more) {
    const cut = new AbortController(), stop = () => cut.abort(), so = got.reduce((n, b) => n + b.length, 0), part = !x.alone || so > 0;
    let timer = 0, n = so;
    if (signal.aborted) throw last("stopped");
    const alive = () => { clearTimeout(timer); timer = setTimeout(stop, QUIET * 1000); };      // some connections neither bring anything nor end
    signal.addEventListener("abort", stop);
    alive();
    try {
      const res = await fetch(x.f[0], { signal: cut.signal, cache: "no-store", headers: part ? { Range: `bytes=${x.from + so}-${x.from + x.bytes - 1}` } : {} });
      if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) throw last(res.status);
      if (!res.ok) throw new Error(res.status);
      if (part && res.status !== 206) {
        if (!x.alone) throw last("no pieces", true);
        got.length = n = 0;                            // the whole file once more
        more(-so);
      }
      const reader = res.body.getReader();
      for (let r; !(r = await reader.read()).done;) { alive(); got.push(r.value); n += r.value.length; more(r.value.length); }
      if (n < x.bytes) throw new Error("cut short");
      if (n > x.bytes) throw last("another version");
    } finally {
      cut.abort();
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
    }
  }
  // Waits before the next try, less when the connection comes back or the person presses Stop.
  const pause = (seconds, signal) => new Promise(yes => {
    const end = () => { clearTimeout(timer); removeEventListener("online", end); signal.removeEventListener("abort", end); yes(); }, timer = setTimeout(end, seconds * 1000);
    addEventListener("online", end);
    signal.addEventListener("abort", end);
  });
  // The mark in the address is the beginning of the file's checksum: the pieces may come from two versions of the site.
  async function right(f, blob) {
    if (blob.size !== f[1]) return false;
    if (!(self.crypto && crypto.subtle)) return true;
    const sum = new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()));
    return Array.from(sum, b => b.toString(16).padStart(2, "0")).join("").startsWith(f[0].split("?v=")[1] || "");
  }

  // Saves what is missing. progress(share of all) hears how far it is. With waiting(yes or no), it is patient with a bad
  // connection and says when it waits for it; without, it soon gives up.
  async function save(p, stop, progress, waiting) {
    const over = new AbortController(), signal = over.signal, end = () => over.abort();     // when one piece fails for good, the others stop too
    const c = await caches.open(p.store), here = await keys(p), all = size(p.files);
    let done = await bytes(p), moved = 0, step = PIECE;
    const missing = p.files.filter(f => !here.has(at(f[0]))), left = new Map();
    const plan = () => missing.flatMap(f => { const need = pieces(f, step).filter(x => !here.has(at(x.key))); left.set(f, need.length); return need; });
    async function piece(x) {
      const got = [];
      for (let tries = 0, seen = moved; ;) {
        try {
          await ask(x, got, signal, n => { moved += Math.max(n, 0); done += n; if (!signal.aborted) progress(done / all); });
          return new Blob(got, { type: "application/octet-stream" });
        } catch (e) {
          if (e.last || signal.aborted) throw e;
          tries = moved === seen ? tries + 1 : 1;
          seen = moved;
          if (tries > (waiting ? TRIES : 2)) throw e;
          await pause(Math.min(15, 2 ** (tries - 1)), signal);
          if (signal.aborted) throw e;
        }
      }
    }
    async function join(f) {
      const parts = pieces(f, step), blob = new Blob(await Promise.all(parts.map(async x => (await c.match(x.key)).blob())), { type: "application/octet-stream" }), good = await right(f, blob);
      if (good && !parts[0].alone) await c.put(f[0], new Response(blob));
      if (!good || !parts[0].alone) await Promise.all(parts.map(x => c.delete(x.key)));
      if (!good) throw last("another version");
    }
    async function take(x) {
      await c.put(x.key, new Response(await piece(x)));
      left.set(x.f, left.get(x.f) - 1);
      if (!left.get(x.f)) await join(x.f);
    }
    let still = 0, before = 0;
    const watch = waiting && setInterval(() => { still = moved === before ? still + 1 : 0; before = moved; waiting(still > 2); }, 2000);
    if (stop) { stop.addEventListener("abort", end); if (stop.aborted) end(); }
    try {
      let jobs = plan();
      for (const f of missing) if (!left.get(f)) await join(f);                        // it was closed just before
      const first = jobs.findIndex(x => !x.alone);
      if (first >= 0) try { await take(jobs.splice(first, 1)[0]); } catch (e) {
        if (!e.whole) throw e;
        step = Infinity;                                 // a server that only sends whole files
        jobs = plan();
        done = all - size(missing);
      }
      const next = async () => { for (let x; (x = jobs.shift());) await take(x); };
      await Promise.all([next(), next(), next()]);
      const now = new Set(p.files.map(f => at(f[0])));                                 // a former version, and pieces that are left over
      await Promise.all((await c.keys()).filter(r => p.old(r.url) && !now.has(r.url)).map(r => c.delete(r)));
    } finally { clearInterval(watch); end(); if (stop) stop.removeEventListener("abort", end); }
  }
  async function remove(p) {
    const c = await caches.open(p.store);
    await Promise.all((await c.keys()).filter(r => p.old(r.url)).map(r => c.delete(r)));
  }

  // The screen stays on while a download runs: a phone that goes to sleep cuts the connection.
  let lock = null;
  async function awake() {
    if (!busy) { if (lock) lock.release().catch(() => {}); lock = null; return; }
    if (lock && !lock.released || !navigator.wakeLock || document.visibilityState !== "visible") return;
    try {
      const l = lock = await navigator.wakeLock.request("screen");
      if (!busy) { l.release().catch(() => {}); lock = null; }
    } catch (e) { /* a battery that is nearly empty, for example */ }
  }
  document.addEventListener("visibilitychange", awake);

  // The line on the page: name, size or progress, and one button. changed(full) is called after a download or a removal.
  function row(p, changed) {
    const all = size(p.files), name = T(p.name), bar = el("progress", { max: 1, value: 0, hidden: true, "aria-label": name });
    const state = el("span", { class: "state", role: "status" }), act = el("button", { type: "button" }), line = el("div", { class: "save" }, el("span", null, name), state, act, bar);
    let stop = null;
    async function draw(note) {
      const here = await bytes(p), whole = await full(p);
      bar.hidden = true;
      state.classList.toggle("done", whole);
      state.removeAttribute("aria-live");
      state.textContent = note ? T(note) : whole ? T("Saved") : here ? T("{0} of {1} saved", mb(here), mb(all)) : mb(all);
      act.textContent = T(whole ? "Remove" : here ? "Continue" : "Download");
      act.setAttribute("aria-label", act.textContent + ": " + name);
      act.onclick = whole ? async () => { await remove(p); changed(false); draw(); } : get;
    }
    async function get() {
      stop = new AbortController();
      bar.hidden = false;
      act.textContent = T("Stop");
      busy++;
      act.setAttribute("aria-label", T("Stop") + ": " + name);
      act.onclick = () => stop.abort();
      let part = 0, waits = false;
      const show = () => { bar.value = part; const n = Math.floor(part * 100) + "%", t = waits ? T("Weak internet, waiting… {0}", n) : n; if (state.textContent !== t) state.textContent = t; };
      state.setAttribute("aria-live", "off");          // the bar tells it to those who listen to the page
      part = await bytes(p) / all;
      show();
      awake();
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});   // asks the browser not to clear it
      let note = "", whole = false;
      try { await save(p, stop.signal, x => { part = x; show(); }, x => { if (x !== waits) { waits = x; show(); } }); whole = true; } catch (e) {
        if (!stop.signal.aborted) note = e.name === "QuotaExceededError" ? "Not enough free space on this device" : navigator.onLine ? "The download stopped. Try again." : "No internet. Continue later.";
        stop.abort();
      }
      busy--;
      awake();
      changed(whole);
      draw(note);
    }
    draw();
    return line;
  }
  return { can, full, save, row, busy: () => busy };
})();
