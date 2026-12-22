"use strict";
// The dictionary as an app: installing it, and saving the recorded voices for use without internet. The words themselves
// are saved by the service worker (sw.js). Uses el(), $() and icon() of app.js and the packs of sound.js.
(function () {
  const root = document.documentElement, dialog = $("installHelp");
  const installed = () => root.classList.contains("installed");
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);

  const safari = !ios && /Safari/.test(ua) && !/Chrome|Chromium|Edg|Android/.test(ua);

  // ---------- installing
  let prompt = null;
  function steps() {
    if (ios) return ["Tap the Share button (a square with an arrow pointing up). If you don't see it, tap ⋯ first.", "Choose “Add to Home Screen”, then tap Add.", "Open the dictionary from its new icon while you have internet, so that it can save the words. You can download the voices there too."];
    if (/Android/.test(ua)) return ["Open the browser's menu (⋮).", "Tap “Install app” or “Add to Home screen”.", "Open the dictionary from its new icon."];
    if (/Firefox/.test(ua)) return ["Firefox on a computer can't install web apps. Open this page in Chrome, Edge or Safari.", "Then press Install there."];
    if (safari) return ["In the menu bar, choose File, then “Add to Dock”.", "Open the dictionary from the Dock while you have internet, so that it can save the words. You can download the voices there too."];
    return ["Click the install icon at the right end of the address bar, or open the browser's menu and choose Install.", "Open the dictionary from its new icon."];
  }
  function tell(title, lines) {
    $("installTitle").textContent = T(title);
    $("installSteps").replaceChildren(...lines.map(t => el("li", null, T(t))));
    $("installSteps").classList.toggle("one", lines.length < 2);
    if (!dialog.open) dialog.showModal();
  }
  async function install() {
    if (!prompt) { tell("Install the dictionary", steps()); return; }
    const p = prompt;
    prompt = null;
    p.prompt();
    try { await p.userChoice; } catch (e) { /* the browser closed its question */ }
  }
  addEventListener("beforeinstallprompt", e => { e.preventDefault(); prompt = e; });
  addEventListener("appinstalled", () => { prompt = null; root.classList.add("got"); tell("The dictionary is installed", ["Open it from its new icon. It works without internet."]); });
  for (const b of document.querySelectorAll(".install")) b.addEventListener("click", install);
  $("installOk").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", e => { if (e.target === dialog) dialog.close(); });

  // ---------- saving for use without internet
  if (!("caches" in window && "serviceWorker" in navigator)) { $("offline").hidden = true; return; }
  $("installFirst").hidden = installed() || !(ios || safari);      // Safari gives an installed app its own storage
  const NAMES = { us: "American voice", uk: "British voice" }, mb = n => { const t = Math.max(1, Math.round(n / 1e6)) + "\u00a0MB"; return inSindhi() ? "\u2066" + t + "\u2069" : t; };     // the marks keep "30 MB" in that order
  const address = (region, [letter, , mark]) => `audio/packs/${region}-${letter}.pack?v=${mark}`;
  const store = () => caches.open(Sound.STORE);

  (async function words() {
    for (let i = 0; i < 90; i++) {
      const got = await Promise.all([...[..."abcdefghijklmnopqrstuvwxyz"].map(c => c + ".json"), "sd/index.json", "sd/0645.json", "sayings.json", "learn.json"].map(f => caches.match("data/" + f)));
      if (got.every(Boolean)) { $("wordsState").dataset.t = "Saved"; $("wordsState").classList.add("done"); turnPage(); return; }
      await new Promise(r => setTimeout(r, 1000));
    }
    $("wordsState").dataset.t = "Not all saved yet";
    turnPage();
  })().catch(() => {});

  // Which packs of a voice are here, in this version.
  async function have(region, list) {
    const c = await store(), got = await Promise.all(list.map(p => c.match(address(region, p))));
    return list.filter((p, i) => got[i]);
  }
  async function save(region, list, signal, progress) {
    const c = await store(), here = new Set(await have(region, list)), missing = list.filter(p => !here.has(p));
    const all = list.reduce((n, p) => n + p[1], 0);
    let done = all - missing.reduce((n, p) => n + p[1], 0);
    const old = (await c.keys()).filter(r => r.url.includes(`/packs/${region}-`) && !list.some(p => r.url.endsWith(address(region, p))));
    const take = async () => {
      for (let p; (p = missing.shift());) {
        const res = await fetch(address(region, p), { signal });
        if (!res.ok) throw new Error(res.status);
        const parts = [], reader = res.body.getReader();
        for (let r; !(r = await reader.read()).done;) { parts.push(r.value); done += r.value.length; progress(done / all); }
        const pack = new Blob(parts, { type: "application/octet-stream" });
        if (pack.size !== p[1]) throw new Error("size");   // cut short, or a newer version is just being published
        await c.put(address(region, p), new Response(pack));
      }
    };
    await Promise.all([take(), take(), take()]);
    await Promise.all(old.map(r => c.delete(r)));
  }

  function row(region, list) {
    const size = list.reduce((n, p) => n + p[1], 0), bar = el("progress", { max: 1, value: 0, hidden: true, "aria-label": T(NAMES[region]) });
    const state = el("span", { class: "state", role: "status" }), act = el("button", { type: "button" }), line = el("div", { class: "save" }, el("span", null, T(NAMES[region])), state, act, bar);
    let stop = null;
    async function draw(note) {
      const here = await have(region, list), full = here.length === list.length, part = here.reduce((n, p) => n + p[1], 0);
      bar.hidden = true;
      state.classList.toggle("done", full);
      state.textContent = note ? T(note) : full ? T("Saved") : part ? T("{0} of {1} saved", mb(part), mb(size)) : mb(size);
      act.textContent = T(full ? "Remove" : part ? "Continue" : "Download");
      act.setAttribute("aria-label", act.textContent + ": " + T(NAMES[region]));
      act.onclick = full ? remove : get;
    }
    async function remove() {
      const c = await store();
      await Promise.all((await c.keys()).filter(r => r.url.includes(`/packs/${region}-`)).map(r => c.delete(r)));
      Sound.packs.clear();
      draw();
    }
    async function get() {
      stop = new AbortController();
      bar.hidden = false;
      act.textContent = T("Stop");
      busy++;
      act.setAttribute("aria-label", T("Stop") + ": " + T(NAMES[region]));
      act.onclick = () => stop.abort();
      const show = x => { bar.value = x; const t = Math.floor(x * 10) * 10 + "%"; if (state.textContent !== t) state.textContent = t; };
      show(0);
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});   // asks the browser not to clear it
      let note = "";
      try { await save(region, list, stop.signal, show); } catch (e) {
        if (!stop.signal.aborted) note = e.name === "QuotaExceededError" ? "Not enough free space on this device" : navigator.onLine ? "The download stopped. Try again." : "No internet. Continue later.";
        stop.abort();
      }
      Sound.packs.clear();
      busy--;
      draw(note);
    }
    draw();
    return line;
  }
  let packs, busy = 0;                                 // null when the list could not be fetched; how many downloads are running
  const rows = () => $("voices").replaceChildren(...packs ? [row("us", packs.us), row("uk", packs.uk)] : [el("p", { class: "note" }, T("The voice downloads can't be shown without internet."))]);
  fetch("audio/packs/list.json").then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(list => { packs = list; }, () => { packs = null; }).then(rows);
  document.addEventListener("way", () => { if (!busy && packs !== undefined) rows(); });          // a running download keeps its line as it is
})();
