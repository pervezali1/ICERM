"use strict";
// The page that turns English sentences into Sindhi. A sentence that somebody has already put into Sindhi (the list of
// everyday phrases, the sayings, the word lists) is shown as it is. Everything else is translated on the device by
// translate-worker.js, once its files have been downloaded. A second download, the English checker, suggests corrections
// to the English before it is translated. Nothing that is typed here leaves the device, unless the person opens Google
// Translate.
const Translate = (function () {
  const STORE = "icerm-dict-translate";
  // Can this browser run it? The bytes are a tiny program with the kind of instructions that the translator needs.
  const able = Packs.can && typeof Worker === "function" && typeof DecompressionStream === "function" && typeof WebAssembly === "object"
    && WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
  let lists = null, pack = null, extra = null, lines = null;   // the phrases and names, the two downloads, and their lines on the page
  let text = "", job = 0, here = null;                 // what is typed, the number of the last question, and the page while it is open

  async function load() {
    lists = lists || await data("translate.json");
    if (able && !pack) {
      const make = async (name, store, folder) => {
        const files = await data(`../${folder}/list.json`);
        return { name, store, files: files.map(([f, bytes, mark]) => [`${folder}/${f}.pack?v=${mark}`, bytes]), names: files.map(f => f[0]), old: url => url.includes(`/${folder}/`) };
      };
      [pack, extra] = await Promise.all([make("Translator", STORE, "translator"), make("English checker", "icerm-dict-english", "english")]);
    }
  }

  // ---------- the translator and the checker, each in a thread of its own: opened when needed, closed some time after the page
  function thread(first) {
    let worker = null;
    function open() {
      if (worker) return worker;
      const w = new Worker("translate-worker.js"), me = worker = { w, jobs: new Map() }, shut = () => { if (worker === me) close(); };
      me.ready = new Promise((yes, no) => {
        w.onerror = e => { no(new Error(e.message)); shut(); };
        w.onmessage = ({ data: m }) => {
          if (m.ready) yes();
          else if (!m.id) { no(new Error(m.problem)); shut(); } else if (me.jobs.has(m.id)) me.jobs.get(m.id)(m);
        };
      });
      me.ready.catch(() => {});
      w.postMessage(first());
      return me;
    }
    function close() { if (worker) { worker.w.terminate(); worker = null; } }
    // Asks for some sentences: each(number, answer) as they come, and an end when all are here. With a third value the answer
    // is not complete yet: so many sentences of it.
    async function ask(id, sentences, each) {
      const { w, ready, jobs } = open();
      await ready;
      let n = 0;
      await new Promise((yes, no) => {
        jobs.set(id, m => { if (m.problem) { no(new Error(m.problem)); return; } each(m.at, m.text, m.part); if (!m.part && ++n === sentences.length) yes(); });
        w.postMessage({ id, sentences });
      }).finally(() => jobs.delete(id));
    }
    return { open, close, ask };
  }
  const files = p => ({ store: p.store, files: p.files.map(([url], i) => ({ name: p.names[i], url })) });
  const engine = thread(() => ({ ...files(pack), lists })), teacher = thread(() => ({ ...files(extra), engine: files(pack) }));
  const close = () => { engine.close(); teacher.close(); };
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

  // ---------- corrections: some time after the last letter, and when the text is translated
  const seen = new Map();                              // what the checker said about a sentence: a list of changes, or null
  let asked = 0, pause = 0;
  const right = t => Text.sentences(t).forEach(([s]) => seen.set(s, null));       // the person has decided, or it was printed
  const typed = () => { clearTimeout(pause); drawFixes(); pause = setTimeout(check, 900); };
  async function check() {
    clearTimeout(pause);
    const page = here, me = ++asked;
    if (!page || !able || !/[A-Za-z]/.test(text) || isSindhi(text) || !await Packs.full(extra) || !await Packs.full(pack)) return;
    const all = [...new Set(Text.sentences(text).map(x => x[0]))].filter(s => !seen.has(s) && /\s/.test(s)), ready = await Promise.all(all.map(known));
    ready.forEach((x, i) => { if (x !== null) seen.set(all[i], null); });          // a sentence of our own lists
    const left = all.filter(s => !seen.has(s));
    if (me !== asked || !left.length) { drawFixes(); return; }
    try { await teacher.ask(me, left, (i, list) => { seen.set(left[i], list); drawFixes(); }); } catch (e) { console.warn("checker:", e.message); teacher.close(); }
  }
  function drawFixes() {
    if (!here) return;
    const { fixes, area } = here, found = [...new Set(Text.sentences(text).map(x => x[0]))].filter(s => seen.get(s));
    const take = list => {
      const again = here.out.childElementCount;
      for (const s of list) { const now = English.apply(s, seen.get(s)); seen.set(s, null); right(now); text = area.value = area.value.replace(s, () => now); }
      here.grow();
      drawFixes();
      if (again) run();
    };
    if (fixes.dataset.for === found.join("\n")) return;       // nothing new: what is there keeps the focus
    fixes.dataset.for = found.join("\n");
    fixes.hidden = !found.length;
    fixes.replaceChildren(...found.length ? [el("h2", null, T("Did you mean?")), ...found.map(s => {
      const parts = [];
      let at = 0;
      for (const c of seen.get(s)) { const old = s.slice(c.at, c.end), now = c.text.trim(); parts.push(s.slice(at, c.at), now ? [/^\s/.test(c.text) ? " " : "", el("ins", null, now), /\s$/.test(c.text) ? " " : ""] : [/^\s/.test(old) ? " " : "", el("del", null, old.trim()), /\s$/.test(old) ? " " : ""]); at = c.end; }
      return el("div", { class: "fix" }, el("p", { lang: "en", dir: "ltr" }, parts, s.slice(at)),
        el("div", null, el("button", { type: "button", class: "use", onclick: () => take([s]) }, T("Use this")), el("button", { type: "button", class: "small-act", onclick() { seen.set(s, null); drawFixes(); area.focus({ preventScroll: true }); } }, T("Keep mine"))));
    }), found.length > 1 ? el("button", { type: "button", class: "small-act", onclick: () => take(found) }, T("Use all")) : null].filter(Boolean) : []);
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

  // The text in parts: [English, what stands after it, its sentences], and the Sindhi of those that are already there.
  // A whole paragraph can be in our lists, and so can each of its sentences. What is left between them is read together.
  async function parts(text) {
    const all = [], done = [];
    let open = [];
    const shut = () => { for (const x of Text.together(open)) { all.push(x); done.push(null); } open = []; };
    for (const p of Text.paragraphs(text)) {
      const whole = p.length > 1 ? lists.say[Text.key(p.map(x => x[0]).join(" "))] : null, ours = whole ? [] : await Promise.all(p.map(([s]) => known(s)));
      if (whole) { all.push([p.map(x => x[0]).join(" "), p[p.length - 1][1], p.map(x => x[0])]); done.push(whole); continue; }
      p.forEach((x, i) => { if (ours[i] === null) { open.push(x); return; } shut(); all.push([...x, [x[0]]]); done.push(ours[i]); });
      shut();
    }
    return { all, done };
  }

  async function run() {
    const me = ++job, page = here;
    text = page.area.value.trim();
    page.out.replaceChildren();
    say("");
    check();
    if (!text) { page.area.focus(); return; }
    if (isSindhi(text) && !/[A-Za-z]{2}/.test(text)) { say("This translator reads English. For a Sindhi word, use the search on the first page."); return; }
    const { all, done } = await parts(text), left = done.flatMap((t, i) => t === null ? [i] : []);
    if (me !== job) return;
    const answer = sd("p", ""), byHand = !left.length, checked = all.every(([s]) => lists.checked.includes(Text.key(s))), many = left.reduce((n, i) => n + all[i][2].length, 0);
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
      await engine.open().ready;
      if (me !== job) return;
      let n = 0, shown = false;
      say("Translating…");
      await engine.ask(me, left.map(i => all[i][2]), (at, t, part) => {
        if (me !== job) return;
        done[left[at]] = t;
        show();
        if (!shown) card();
        shown = true;
        if (!part) n += all[left[at]][2].length;
        if (many > 1 && here === page) page.state.textContent = T("Translating… {0} of {1}", String(n + (part || 0)), String(many));
      });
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
    const grow = () => { area.style.height = "auto"; area.style.height = Math.min(area.scrollHeight + 2, innerHeight * (photo && !photo.shot.hidden ? .3 : .5)) + "px"; wipe.hidden = !area.value; area.dir = area.value ? "ltr" : ""; };
    const area = el("textarea", { rows: 3, maxlength: 3000, lang: "en", autocapitalize: "sentences", enterkeyhint: "go", placeholder: T("Type or paste English here"), "aria-label": T("English text"), oninput: () => { grow(); text = area.value; typed(); },
      onkeydown(e) { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); area.blur(); run(); } } });
    const wipe = el("button", { type: "button", class: "small-act", hidden: true, onclick() { empty(); if (photo) photo.hide(); grow(); area.focus(); } }, T("Clear"));
    const act = el("button", { type: "button", class: "gold", onclick: run }, icon("letters", 20), T("Translate"));
    const empty = () => { job++; area.value = text = ""; act.disabled = false; out.replaceChildren(); say(""); grow(); drawFixes(); };
    // While the camera is open the phone needs its memory: the translator closes, and starts again with the text.
    const photo = able ? Photo.box({ before: close, busy: empty, use(t) { area.value = text = t.slice(0, 3000); right(text); grow(); run(); } }) : null;
    const state = el("p", { class: "note", role: "status" }), out = el("div"), get = el("section", { class: "card get" }), fixes = el("section", { class: "fixes", hidden: true, "aria-live": "polite" });
    here = { area, act, out, state, get, fixes, grow, wait: false };
    // The download: a card that explains it, or one quiet line at the end once it is here.
    const intro = el("p", null, T("Everyday phrases work at once. For any other sentence, download the translator once. After that it works without internet, and what you type stays on this device. If the internet is weak, the download goes on from where it stopped."));
    if (able) {
      // The checker is offered once the translator is here, whose engine it uses.
      const offer = (first, second) => { here.intro.hidden = first; here.more.hidden = !first; here.why.hidden = second; };
      if (!lines || !Packs.busy()) lines = [Packs.row(pack, whole => {
        close();
        if (!here) return;
        Packs.full(extra).then(x => offer(whole, x));
        here.get.classList.remove("wanted");
        if (whole) Photo.fetchFiles().catch(() => {});   // small beside it, and photos work without internet too
        if (whole && here.wait) { here.wait = false; run(); } else if (whole) engine.open();
      }), Packs.row(extra, whole => { teacher.close(); if (here) { here.why.hidden = whole; if (whole) check(); else { seen.clear(); drawFixes(); } } })];
      const why = el("p", null, T("Do you want help with your English too? The checker suggests corrections while you write. It also works without internet."));
      Object.assign(here, { intro, why, more: el("div", { class: "more" }, why, lines[1]) });
      get.append(intro, lines[0], here.more);
      offer(saved, await Packs.full(extra));
      if (saved) engine.open();
    }
    const examples = el("div", { class: "words" }, EXAMPLES.map(x => el("button", { type: "button", lang: "en", dir: "ltr", onclick() { area.value = x; grow(); run(); scrollTo({ top: 0 }); } }, x)));
    area.value = text;
    requestAnimationFrame(() => { grow(); if (text) run(); else if (matchMedia("(hover: hover)").matches) area.focus({ preventScroll: true }); });
    return [heading(T("Translate English to Sindhi"), "#/"),
      el("div", { class: "typed" }, area, el("div", { class: "typed-foot" }, wipe, act)), fixes, photo ? [photo.buttons, photo.shot] : null, state, out, able ? get : null,
      el("div", { class: "bar" }, el("h2", null, T("Everyday phrases"))), examples];
  }
  // From the search box: a sentence that is no word of the dictionary.
  const open = t => { text = t; go("/translate"); };
  return { page, open };
})();
Pages.all.translate = Translate.page;
