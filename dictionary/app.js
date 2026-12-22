"use strict";
// Search, the word entries of both directions, and the way from an address (#hope, #محبت, #/proverbs) to a page.
const q = $("q"), list = $("list"), view = $("view"), clearBtn = $("clear");
let look = null, index = null, lookSd = null, picks = [], active = -1, shown = null, turn = 0;

// ---------- an English word: record /ˈrekərd/ (noun), /rəˈkôrd/ (verb), each with an American and a British voice
const signHelp = ([sign, as]) => el("span", null, el("b", null, ipa(sign)), " as in " + as);
function said(w, e, head) {
  const note = quiet(), ways = e.p || [["", "", ""]], several = ways.length > 1;
  const button = (region, way, sound, label) => hear(note, head, region, e.a ? Sound.file(w, region, way) : null, sound, label);
  const rows = ways.map(([us, , uk, label], i) => el("div", { class: "say" }, several ? el("span", { class: "as" }, label) : null, button("us", i, us, label), button("uk", i, uk, label), i ? null : slowly()));
  const help = Sound.signs(ways.map(x => x[0]).join(" ")), american = ways.map(x => x[1]).filter(Boolean);
  return [rows, note, help.length || american.length || !e.a ? el("p", { class: "key" },
    help.map(signHelp),
    american.length ? el("span", null, "US in IPA: ", ipa(american.join(", "))) : null,
    e.a ? null : el("span", null, "Read by your device's own voice")) : null];
}

// Each Sindhi meaning is a way into the Sindhi side.
const terms = list => list.map((t, i) => [i ? "، " : "", el("a", { href: "#" + encodeURIComponent(Lookup.bare(t.replace(/\([^)]*\)/g, " ")) || t) }, t)]);
function meanings(e) {
  const rows = [];
  const add = (words, label, warn) => rows.push(el("div", { class: "mean" }, sd("p", terms(words)), label ? el("span", { class: warn ? "tag warn" : "tag" }, label) : null));
  if (e.c) add(e.c);
  for (const [pos, words] of e.s || []) add(words, pos);
  if (e.k) add(e.k, "from Wiktionary");
  if (e.d) add(e.d, "AI draft, not checked yet", true);
  if (e.m) add(e.m, "1910 dictionary");
  return rows;
}
function entry(w, e, from) {
  const head = e.h || w, sindhi = [...(e.s || []).map(x => x[1]), e.k, e.d, e.m, e.c].flat().filter(Boolean).join("، ");
  return el("article", { class: "card" },
    el("div", { class: "head" }, el("h2", { lang: "en" }, head), saver(w, head)),
    from ? el("p", { class: "note" }, "Showing ", el("b", null, head), ` for “${from}”.`) : null,
    said(w, e, head),
    e.b ? el("p", { class: "form" }, "A form of ", link(e.b, e.b), ".") : null,
    el("h3", null, "Meaning in Sindhi", sd("span", "معنيٰ")),
    meanings(e),
    el("h3", null, "Explanation in English"),
    e.v ? el("p", { class: "note", style: "margin:0 0 8px" }, "Another spelling of ", el("b", null, e.v), ".") : null,
    e.o ? el("span", { class: "tag" }, e.o === 1 ? "Old or rare word" : "Informal or rude word") : null,
    e.e ? e.e.map(([pos, defs]) => [el("p", { class: "pos" }, pos), el("ol", null, defs.map(([d, x]) => el("li", null, d, x ? el("span", { class: "ex" }, "“" + x + "”") : null)))])
      : el("p", { class: "note", style: "margin:0" }, e.b ? ["See ", link(e.b, e.b), " for the explanation."] : "There is no English explanation for this one yet."),
    Pages.withWord(w),
    foot(head, w, sindhi));
}

// ---------- a Sindhi word
function entrySd(w, e, from) {
  const head = lookSd.show(w), names = (e.n || []).filter(look.has), twins = lookSd.twins(w), how = Pages.roman(w);
  return el("article", { class: "card" },
    el("div", { class: "head sindhi" }, sd("h2", head), saver(w, head)),
    from ? el("p", { class: "note" }, "Showing ", sd("b", head), " for ", sd("span", from), ".") : null,
    how ? el("p", { class: "roman" }, how) : null,
    el("h3", null, "Meaning in English", sd("span", "انگريزي معنيٰ")),
    names.length ? el("p", { class: "eng", lang: "en" }, names.map((n, i) => [i ? ", " : "", link(n, n)])) : null,
    names.length ? el("p", { class: "note" }, "Tap an English word to hear it and to read what it means.") : null,
    e.o ? [names.length ? el("h3", null, "In older dictionaries", el("small", null, "1910 and earlier")) : null,
      e.o.map(([mark, pos, defs]) => el("div", { class: "old" }, el("p", { class: "with" }, sd("span", mark || head), pos ? el("i", null, pos) : null), defs.length > 1 ? el("ol", null, defs.map(d => el("li", null, mixed(d)))) : el("p", null, mixed(defs[0]))))] : null,
    twins.length ? el("p", { class: "note" }, "Spelled almost the same: ", twins.slice(0, 4).map((t, i) => [i ? ", " : "", sd("span", link(t, lookSd.show(t))), " (" + lookSd.gloss(t) + ")"])) : null,
    Pages.withWord(w),
    foot(head, w, [...names, ...(e.o || []).flatMap(x => x[2])].join("; ")));
}

// ---------- showing a word
const missing = (typed, near, name) => el("div", { class: "card" }, el("p", { style: "margin:0" }, name, " is not in this dictionary yet."),
  near.length ? [el("p", { class: "note" }, "Did you mean:"), el("div", { class: "words", style: "margin-top:10px" }, near.map(chip))] : null);
const chip = w => w.startsWith("/say/") ? Pages.sayChip(w) : isSindhi(w)
  ? el("button", { type: "button", class: "sd", lang: "sd", dir: "rtl", onclick: () => go(w) }, lookSd ? lookSd.show(w) : w)
  : el("button", { type: "button", lang: "en", onclick: () => go(w) }, w);
async function sindhi() {
  if (!lookSd) lookSd = Lookup.makeSindhi(await data("sd/index.json"));
  return lookSd;
}
async function show(raw) {
  const me = ++turn, other = isSindhi(raw);
  let r, e, card;
  try {
    if (other) await sindhi();
    if (me !== turn) return;
    r = (other ? lookSd : look).find(raw);
    if (r) e = (await data(other ? Lookup.fileSindhi(r.word) : Lookup.file(r.word)))[r.word];
    await Promise.all([Pages.sayings(), Pages.lessons()]).catch(() => {});     // its idioms and how it is said; the entry can do without them
  } catch (err) {
    if (me === turn) view.replaceChildren(el("div", { class: "card", role: "alert" }, "This word could not be loaded. Check your internet connection and try again."));
    return;
  }
  if (me !== turn) return;
  if (!r) {
    const typed = other ? Lookup.bare(raw) : Lookup.normal(raw), near = (other ? lookSd : look).near(typed, 6);
    shown = null;
    document.title = "Sindhi Dictionary";
    view.replaceChildren(missing(typed, near, other ? sd("b", typed) : el("b", null, typed || raw.trim())));
    return;
  }
  shown = r.word;
  card = other ? entrySd(r.word, e, r.from) : entry(r.word, e, r.from);
  document.title = `${other ? lookSd.show(r.word) + " in English" : (e.h || r.word) + " in Sindhi"} · Sindhi Dictionary`;
  view.replaceChildren(card);
  store.set("recent", [r.word, ...mem.recent.filter(x => x !== r.word)].slice(0, 20));
}
function go(w) {
  const h = link(w).getAttribute("href");
  if (location.hash === h || decodeURIComponent(location.hash) === decodeURIComponent(h)) route(); else location.hash = h;
}

// ---------- which way: the switch only sets the keyboard and the help text, since the letters typed show the language
function turnTo(way, quietly) {
  if (!quietly) store.set("way", way === "sd" ? ["sd"] : []);
  for (const b of document.querySelectorAll("#ways button")) b.setAttribute("aria-pressed", String(b.dataset.way === way));
  document.body.dataset.way = way;
  q.placeholder = way === "sd" ? "سنڌي لفظ لکو · Sindhi word" : "لفظ ڳوليو · Search a word";
  q.setAttribute("aria-label", way === "sd" ? "Type a Sindhi word" : "Type an English word");
  if (way === "sd") sindhi().then(() => { if (document.activeElement === q) suggest(); }).catch(() => {}); else Keys.close();
}
for (const b of document.querySelectorAll("#ways button")) b.addEventListener("click", () => {
  if (q.value && isSindhi(q.value) !== (b.dataset.way === "sd")) { q.value = ""; suggest(); }
  turnTo(b.dataset.way);
});

// ---------- search box
let asked = 0;
async function suggest() {
  const me = ++asked, raw = q.value, other = isSindhi(raw), t = other ? Lookup.bare(raw) : Lookup.normal(raw);
  clearBtn.hidden = !raw;
  q.dir = other ? "rtl" : raw ? "ltr" : "auto";
  q.classList.toggle("sd", other);
  if (t && other !== (document.body.dataset.way === "sd")) turnTo(other ? "sd" : "en", true);
  if (t && other && !lookSd) {
    try { await sindhi(); } catch (e) { return; }
    if (me !== asked) return;
  }
  picks = [];
  const side = other ? lookSd : look;
  if (t && side) {
    const add = (w, note) => { if (!picks.some(p => p.go === w)) picks.push({ go: w, text: other ? lookSd.show(w) : w, note: note || (other ? lookSd.gloss(w) : ""), sd: other }); };
    const r = side.find(t);
    if (r && r.from) add(r.word, "for " + r.from);
    for (const w of side.starts(t, 8)) add(w);
    const also = Pages.findSayings(t, 3);
    if (!picks.length && !also.length && t.length > 2) for (const w of side.near(t, 6)) add(w, other ? "" : "did you mean");
    picks = [...picks.slice(0, 8 - also.length), ...also];
  }
  active = -1;
  draw();
}
function draw() {
  list.hidden = !picks.length;
  q.setAttribute("aria-expanded", String(!!picks.length));
  list.replaceChildren(...picks.map((p, i) => el("li", { id: "s" + i, role: "option", "aria-selected": String(i === active), onmousedown: e => e.preventDefault(), onclick: () => choose(p) }, p.sd ? sd("span", p.text) : el("span", null, p.text), p.note ? el("small", null, p.note) : null)));
  if (active >= 0) { q.setAttribute("aria-activedescendant", "s" + active); list.children[active].scrollIntoView({ block: "nearest" }); } else q.removeAttribute("aria-activedescendant");
}
function shut() { asked++; picks = []; active = -1; draw(); }
function choose(p) {
  if (!p.go.startsWith("/")) q.value = p.text || p.go;
  clearBtn.hidden = !q.value;
  shut();
  Keys.close();
  q.blur();
  go(p.go);
}
q.addEventListener("input", suggest);
q.addEventListener("focus", () => { if (q.value) q.select(); });
q.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== q) shut(); }, 120));
q.addEventListener("keydown", e => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    if (!picks.length) { suggest(); return; }
    e.preventDefault();
    const n = picks.length + 1;
    active = (active + 1 + (e.key === "ArrowDown" ? 1 : n - 1)) % n - 1;
    draw();
  } else if (e.key === "Enter") { e.preventDefault(); submit(); } else if (e.key === "Escape") { shut(); Keys.close(); }
});
function submit() {
  const typed = q.value.trim();
  if (active >= 0) choose(picks[active]);
  else if (isSindhi(typed) ? Lookup.bare(typed) : Lookup.normal(typed)) choose({ go: typed, text: typed });
}
clearBtn.addEventListener("click", () => { q.value = ""; suggest(); q.focus(); });

// Speaking the word instead of typing it, where the browser can listen. The browser does the listening, not this page.
(function () {
  const Listen = window.SpeechRecognition || window.webkitSpeechRecognition, mic = $("mic"), note = $("heard");
  if (!Listen) { mic.hidden = true; return; }
  let ear = null;
  const say = text => { note.textContent = text; note.hidden = !text; };
  mic.addEventListener("click", () => {
    if (ear) { ear.stop(); return; }
    ear = new Listen();
    ear.lang = "en-US";
    ear.interimResults = false;
    mic.classList.add("on");
    say("Listening. Say an English word.");
    let problem = "I did not hear a word. Tap the microphone and try again.";
    ear.onresult = e => { const t = e.results[0][0].transcript.trim(); problem = ""; q.value = t; choose({ go: t, text: t }); };
    ear.onerror = e => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") problem = "The browser may not use the microphone. You can allow it in the browser's settings for this site.";
      else if (e.error === "network") problem = "Listening needs internet.";
      else if (e.error === "aborted") problem = "";
    };
    ear.onend = () => { ear = null; mic.classList.remove("on"); say(problem); };
    try { ear.start(); } catch (e) { ear = null; mic.classList.remove("on"); say("Listening does not work in this browser."); }
  });
})();

// ---------- from the address to a page
function route() {
  let w = location.hash.slice(1);
  try { w = decodeURIComponent(w); } catch (e) { /* kept as it is */ }
  const [name, ...rest] = w.startsWith("/") ? w.slice(1).split("/") : [w.trim() ? "word" : "home"];
  const tab = { home: "home", word: "home", say: "explore", proverbs: "explore", poetry: "explore", browse: "explore" }[name] || name;
  document.body.dataset.view = name in Pages.all || name === "word" ? name : "home";
  document.body.classList.toggle("small", document.body.dataset.view !== "home");
  Keys.close();
  for (const a of document.querySelectorAll(".tabs a")) if (a.dataset.tab === tab) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  $("heard").hidden = true;
  scrollTo({ top: 0 });
  if (name === "word") {
    if (document.activeElement !== q) { q.value = isSindhi(w) && lookSd ? lookSd.show(w) : w; clearBtn.hidden = false; q.dir = isSindhi(w) ? "rtl" : "ltr"; q.classList.toggle("sd", isSindhi(w)); }
    if (isSindhi(w) !== (document.body.dataset.way === "sd")) turnTo(isSindhi(w) ? "sd" : "en", true);
    show(w);
    return;
  }
  shown = null;
  const me = ++turn, page = Pages.all[name] || Pages.all.home;
  if (document.activeElement !== q) { q.value = ""; clearBtn.hidden = true; q.classList.remove("sd"); q.dir = "auto"; }
  document.title = "Sindhi Dictionary";
  // A page draws itself into a new box, which replaces the old one once its words are here.
  Promise.resolve(page(...rest)).then(box => { if (me === turn) view.replaceChildren(...[box].flat(Infinity).filter(Boolean)); }, () => { if (me === turn) view.replaceChildren(failed()); });
}

(async function start() {
  turnTo(mem.way[0] === "sd" ? "sd" : "en", true);
  $("signs").append(...Sound.KEY.map(signHelp));
  try { index = await data("index.json"); } catch (e) {
    view.replaceChildren(el("div", { class: "card", role: "alert" }, "The word list could not be loaded. Check your internet connection and reload the page."));
    return;
  }
  look = Lookup.make(index);
  const s = index.stats;
  $("counts").textContent = `${number(s.words)} English words and phrases with their meaning in Sindhi. ${number(s.english)} of them have an explanation in English. ${number(s.drafts)} have an AI draft that is still to be checked.`;
  $("about").addEventListener("toggle", () => Promise.all([data("sd/index.json"), Pages.sayings()]).then(([d, x]) => $("counts").append(` The Sindhi side has ${number(d.stats.words)} words and phrases, ${number(d.stats.older)} of them from two older dictionaries. There are ${number(x.en.length)} English and ${number(x.sd.length)} Sindhi idioms and proverbs.`)).catch(() => {}), { once: true });
  addEventListener("hashchange", route);
  route();
  Pages.sayings().catch(() => {});
  if (q.value && document.activeElement === q) suggest();
  if (!location.hash && matchMedia("(hover: hover)").matches) q.focus({ preventScroll: true });
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
