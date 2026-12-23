"use strict";
// The page that turns English sentences into Sindhi. A sentence that somebody has already put into Sindhi (the list of
// everyday phrases, the sayings, the word lists) is shown as it is. Everything else is translated on the device by
// translate-worker.js, once its files have been downloaded. Nothing that is typed here leaves the device, unless the
// person opens Google Translate.
const Translate = (function () {
  const STORE = "icerm-dict-translate";
  // Can this browser run it? The bytes are a tiny program with the kind of instructions that the translator needs.
  const able = Packs.can && typeof Worker === "function" && typeof DecompressionStream === "function" && typeof WebAssembly === "object"
    && WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
  let lists = null, pack = null, line = null;          // the phrases and names, the download, and its line on the page
  let text = "", job = 0, worker = null, here = null;  // what is typed, the number of the last question, and the page while it is open

  async function load() {
    lists = lists || await data("translate.json");
    if (able && !pack) {
      const files = await data("../translator/list.json");
      pack = { name: "Translator", store: STORE, files: files.map(([name, bytes, mark]) => [`translator/${name}.pack?v=${mark}`, bytes]), names: files.map(f => f[0]), old: url => url.includes("/translator/") };
    }
  }

  // ---------- the translator in its own thread: opened with the page, closed some time after it
  function engine() {
    if (worker) return worker;
    const w = new Worker("translate-worker.js");
    worker = { w, jobs: new Map(), ready: new Promise((yes, no) => {
      w.onerror = e => { no(new Error(e.message)); close(); };
      w.onmessage = ({ data: m }) => {
        if (m.ready) yes();
        else if (!m.id) { no(new Error(m.problem)); close(); } else if (worker && worker.jobs.has(m.id)) worker.jobs.get(m.id)(m);
      };
    }) };
    worker.ready.catch(() => {});
    w.postMessage({ store: STORE, lists, files: pack.files.map(([url], i) => ({ name: pack.names[i], url })) });
    return worker;
  }
  function close() { if (worker) { worker.w.terminate(); worker = null; } }
  let rest = 0;
  addEventListener("hashchange", () => { clearTimeout(rest); if (!location.hash.startsWith("#/translate")) rest = setTimeout(close, 6e4); });

  // ---------- what is already there in Sindhi
  let ours = null;
  async function known(sentence) {
    if (!ours) {
      const [says, learn] = await Promise.all([Pages.sayings(), Pages.lessons()]);
      ours = new Map([...learn.days.map(x => [Text.key(x[4]), x[3]]), ...says.en.map(x => [Text.key(x.t), x.s]), ...Object.entries(lists.say)]);
    }
    const key = Text.key(sentence), whole = ours.get(key);
    if (whole) return /[?؟!]$/.test(whole) || !/[.!]$/.test(sentence) ? whole : whole.replace(/\.$/, "") + (sentence.endsWith("!") ? "!" : ".");
    const r = look.find(key);                          // a single word: its first meaning
    if (!r || r.word !== key) return null;
    const e = (await data(Lookup.file(key)))[key], first = [...(e.c || []), ...(e.s || []).flatMap(x => x[1]), ...(e.k || []), ...(e.d || []), ...(e.m || [])][0];
    return first && first.replace(/\s*\([^)]*\)/g, "") || null;
  }

  // ---------- the page
  const google = () => el("a", { class: "google", target: "_blank", rel: "noopener noreferrer", href: "https://translate.google.com/?" + new URLSearchParams({ sl: "en", tl: "sd", op: "translate", text }) }, T("Compare in Google Translate"));
  const say = t => here.state.textContent = t ? T(t) : "";
  const EXAMPLES = ["How are you?", "Thank you very much", "Where are you from?", "How much is this?", "I don't understand", "Can you help me?", "Happy birthday!", "Get well soon"];
  // The words of the text that the dictionary explains, without the very common ones.
  function inside() {
    const seen = new Set();
    for (const w of text.match(/[A-Za-z][A-Za-z'’-]*/g) || []) { const r = look.find(w); if (r && index.words.indexOf(r.word) >= 100) seen.add(r.word); if (seen.size > 9) break; }
    return seen.size ? [el("h3", null, T("Words in it")), el("div", { class: "words" }, [...seen].map(chip))] : null;
  }

  async function run() {
    const me = ++job, page = here;
    text = page.area.value.trim();
    page.out.replaceChildren();
    say("");
    if (!text) { page.area.focus(); return; }
    if (isSindhi(text) && !/[A-Za-z]{2}/.test(text)) { say("This translator reads English. For a Sindhi word, use the search on the first page."); return; }
    const all = Text.sentences(text), done = await Promise.all(all.map(([s]) => known(s))), left = done.flatMap((t, i) => t === null ? [i] : []);
    if (me !== job) return;
    const answer = sd("p", ""), byHand = !left.length, checked = all.every(([s]) => lists.checked.includes(Text.key(s)));
    // Numbers, addresses and Latin letters keep their own direction, and their own size: the Sindhi letters are drawn larger.
    const show = () => { answer.replaceChildren(...done.map((t, i) => t === null ? "" : t + all[i][1]).join("").split(/([A-Za-z0-9+@#](?:[\w.:,/@%+&' -]*[\w%])?)/).map((x, i) => i % 2 ? el("bdi", null, x) : x)); };
    const card = () => page.out.replaceChildren(el("section", { class: "card translated", "aria-label": T("In Sindhi") },
      el("div", { class: "labels" }, el("span", null, T("In Sindhi")), copy(answer)), answer,
      checked ? null : el("p", { class: "note" }, byHand ? draft() : draft("Translated by a computer, can be wrong"))), el("div", { class: "after" }, google(), el("small", null, T("Opens Google's page with your text. It needs internet.")), inside()));
    if (byHand) { show(); card(); return; }
    if (!able) { say("This browser can't run the translator. Update the browser, or use Google Translate:"); page.out.replaceChildren(google()); return; }
    if (!await Packs.full(pack)) {
      if (me !== job) return;
      say("This sentence needs the translator. Download it once, then it works without internet.");
      page.wait = true;
      page.get.classList.add("wanted");
      page.get.scrollIntoView({ block: "nearest" });
      return;
    }
    say("Getting ready…");
    page.act.disabled = true;
    try {
      const e = engine();
      await e.ready;
      if (me !== job) return;
      const several = left.length > 1;
      let n = 0;
      say("Translating…");
      await new Promise((yes, no) => {
        e.jobs.set(me, m => {
          if (m.problem) { no(new Error(m.problem)); return; }
          done[left[m.at]] = m.text;
          show();
          if (!n++) card();
          if (several && here === page && me === job) page.state.textContent = T("Translating… {0} of {1}", String(n), String(left.length));
          if (n === left.length) yes();
        });
        e.w.postMessage({ id: me, sentences: left.map(i => all[i][0]) });
      });
      e.jobs.delete(me);
      if (me === job) say("");
    } catch (e) {
      if (me !== job) return;
      console.warn("translator:", e.message);
      close();
      say("The translator could not start. Close other apps or tabs and try again, or use Google Translate:");
      page.out.replaceChildren(google());
    } finally { if (me === job) page.act.disabled = false; }
  }
  function copy(from) {
    const b = el("button", { type: "button", class: "small-act", async onclick() {
      try { await navigator.clipboard.writeText(from.textContent); b.textContent = T("Copied"); } catch (e) { getSelection().selectAllChildren(from); }
    } }, T("Copy"));
    return b;
  }

  async function page() {
    await load();
    const saved = able && await Packs.full(pack);
    const grow = () => { area.style.height = "auto"; area.style.height = Math.min(area.scrollHeight + 2, innerHeight * .5) + "px"; wipe.hidden = !area.value; area.dir = area.value ? "ltr" : ""; };
    const area = el("textarea", { rows: 3, maxlength: 3000, lang: "en", autocapitalize: "sentences", enterkeyhint: "go", placeholder: T("Type or paste English here"), "aria-label": T("English text"), oninput: () => { grow(); text = area.value; },
      onkeydown(e) { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); area.blur(); run(); } } });
    const wipe = el("button", { type: "button", class: "small-act", hidden: true, onclick() { job++; area.value = text = ""; act.disabled = false; out.replaceChildren(); say(""); grow(); area.focus(); } }, T("Clear"));
    const act = el("button", { type: "button", class: "gold", onclick: run }, icon("letters", 20), T("Translate"));
    const state = el("p", { class: "note", role: "status" }), out = el("div"), get = el("section", { class: "card get" });
    here = { area, act, out, state, get, wait: false };
    // The download: a card that explains it, or one quiet line at the end once it is here.
    const intro = el("p", null, T("Everyday phrases work at once. For any other sentence, download the translator once. After that it works without internet, and what you type stays on this device."));
    if (able) {
      if (!line || !Packs.busy()) line = Packs.row(pack, whole => {
        close();
        if (!here) return;
        here.intro.hidden = whole;
        here.get.classList.remove("wanted");
        if (whole && here.wait) { here.wait = false; run(); } else if (whole) engine();
      });
      intro.hidden = saved;
      here.intro = intro;
      get.append(intro, line);
      if (saved) engine();
    }
    const examples = el("div", { class: "words" }, EXAMPLES.map(x => el("button", { type: "button", lang: "en", dir: "ltr", onclick() { area.value = x; grow(); run(); scrollTo({ top: 0 }); } }, x)));
    area.value = text;
    requestAnimationFrame(() => { grow(); if (text) run(); else if (matchMedia("(hover: hover)").matches) area.focus({ preventScroll: true }); });
    return [heading(T("Translate English to Sindhi"), "#/"),
      el("div", { class: "typed" }, area, el("div", { class: "typed-foot" }, wipe, act)), state, out, able ? get : null,
      el("div", { class: "bar" }, el("h2", null, T("Everyday phrases"))), examples];
  }
  // From the search box: a sentence that is no word of the dictionary.
  const open = t => { text = t; go("/translate"); };
  return { page, open };
})();
Pages.all.translate = Translate.page;
