"use strict";
// Downloads that a person chooses to keep on the device: the voices (offline.js) and the translator (translate.js).
// A download is { name, store, files: [[address, bytes], …], old(address) }: old tells which saved files belong to it, so
// that a former version goes when the new one is here. The files end in .pack, which the service worker leaves alone.
const Packs = (function () {
  const can = "caches" in window;
  let busy = 0;                                        // how many downloads are running
  const mb = n => { const t = Math.max(1, Math.round(n / 1e6)) + "\u00a0MB"; return inSindhi() ? "\u2066" + t + "\u2069" : t; };     // the marks keep "30 MB" in that order
  const size = files => files.reduce((n, f) => n + f[1], 0);

  // Which files of a download are here, in this version.
  async function have(p) {
    const c = await caches.open(p.store), got = await Promise.all(p.files.map(f => c.match(f[0])));
    return p.files.filter((f, i) => got[i]);
  }
  const full = async p => (await have(p)).length === p.files.length;
  async function save(p, signal, progress) {
    const c = await caches.open(p.store), here = new Set(await have(p)), missing = p.files.filter(f => !here.has(f)), all = size(p.files);
    let done = all - size(missing);
    const old = (await c.keys()).filter(r => p.old(r.url) && !p.files.some(f => r.url.endsWith(f[0])));
    const take = async () => {
      for (let f; (f = missing.shift());) {
        const res = await fetch(f[0], { signal });
        if (!res.ok) throw new Error(res.status);
        const parts = [], reader = res.body.getReader();
        for (let r; !(r = await reader.read()).done;) { parts.push(r.value); done += r.value.length; progress(done / all); }
        const pack = new Blob(parts, { type: "application/octet-stream" });
        if (pack.size !== f[1]) throw new Error("size");   // cut short, or a newer version is just being published
        await c.put(f[0], new Response(pack));
      }
    };
    await Promise.all([take(), take(), take()]);
    await Promise.all(old.map(r => c.delete(r)));
  }
  async function remove(p) {
    const c = await caches.open(p.store);
    await Promise.all((await c.keys()).filter(r => p.old(r.url)).map(r => c.delete(r)));
  }

  // The line on the page: name, size or progress, and one button. changed(full) is called after a download or a removal.
  function row(p, changed) {
    const all = size(p.files), name = T(p.name), bar = el("progress", { max: 1, value: 0, hidden: true, "aria-label": name });
    const state = el("span", { class: "state", role: "status" }), act = el("button", { type: "button" }), line = el("div", { class: "save" }, el("span", null, name), state, act, bar);
    let stop = null;
    async function draw(note) {
      const here = size(await have(p)), whole = here === all;
      bar.hidden = true;
      state.classList.toggle("done", whole);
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
      const show = x => { bar.value = x; const t = Math.floor(x * 10) * 10 + "%"; if (state.textContent !== t) state.textContent = t; };
      show(0);
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});   // asks the browser not to clear it
      let note = "", whole = false;
      try { await save(p, stop.signal, show); whole = true; } catch (e) {
        if (!stop.signal.aborted) note = e.name === "QuotaExceededError" ? "Not enough free space on this device" : navigator.onLine ? "The download stopped. Try again." : "No internet. Continue later.";
        stop.abort();
      }
      busy--;
      changed(whole);
      draw(note);
    }
    draw();
    return line;
  }
  return { can, full, save, row, busy: () => busy };
})();
