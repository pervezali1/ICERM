"use strict";
// The dictionary as an app: installing it, sharing it, and saving the recorded voices for use without internet. The words themselves
// are saved by the service worker (sw.js), and the downloads are done by packs.js.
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

  // ---------- sharing the dictionary with somebody: always its first page, whatever is open
  const share = $("share"), label = share.querySelector("span");
  let back = 0;
  share.addEventListener("click", () => {
    const url = new URL("./", location.href).href;
    pass({ title: T("Sindhi Dictionary"), text: T("English to Sindhi and Sindhi to English dictionary. Free, and works without internet."), url }, t => {
      if (t === url) { tell("Share", [url]); return; }
      label.textContent = t;
      clearTimeout(back);
      back = setTimeout(() => { label.textContent = T("Share"); }, 2500);
    });
  });

  // ---------- saving for use without internet
  if (!(Packs.can && "serviceWorker" in navigator)) { $("offline").hidden = true; return; }
  $("installFirst").hidden = installed() || !(ios || safari);      // Safari gives an installed app its own storage
  const voice = (region, list) => ({ name: region === "us" ? "American voice" : "British voice", store: Sound.STORE, files: list.map(([letter, bytes, mark]) => [`audio/packs/${region}-${letter}.pack?v=${mark}`, bytes]), old: url => url.includes(`/packs/${region}-`) });

  (async function words() {
    for (let i = 0; i < 90; i++) {
      const got = await Promise.all([...[..."abcdefghijklmnopqrstuvwxyz"].map(c => c + ".json"), "sd/index.json", "sd/0645.json", "sayings.json", "learn.json"].map(f => caches.match("data/" + f)));
      if (got.every(Boolean)) { $("wordsState").dataset.t = "Saved"; $("wordsState").classList.add("done"); turnPage(); return; }
      await new Promise(r => setTimeout(r, 1000));
    }
    $("wordsState").dataset.t = "Not all saved yet";
    turnPage();
  })().catch(() => {});

  let packs;                                           // null when the list could not be fetched
  const rows = () => $("voices").replaceChildren(...packs ? ["us", "uk"].map(r => Packs.row(voice(r, packs[r]), () => Sound.packs.clear())) : [el("p", { class: "note" }, T("The voice downloads can't be shown without internet."))]);
  fetch("audio/packs/list.json").then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(list => { packs = list; }, () => { packs = null; }).then(rows);
  document.addEventListener("way", () => { if (!Packs.busy() && packs !== undefined) rows(); });          // a running download keeps its line as it is
})();
