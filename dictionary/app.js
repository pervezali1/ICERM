"use strict";
// Search, the word entries of both directions, and the way from an address (#hope, #محبت, #/proverbs) to a page.
// The switch sets the language of the whole app (text.js). Words of the other language can still be typed and opened.
const q = $("q"), list = $("list"), view = $("view"), clearBtn = $("clear");
let look = null, index = null, lookSd = null, picks = [], active = -1, shown = null, turn = 0;

// ---------- an English word: record /ˈrekərd/ (noun), /rəˈkôrd/ (verb), each with an American and a British voice
const signHelp = ([sign, as]) => el("span", null, T("{0} as in {1}", en("b", ipa(sign)), en("bdi", as)));
function said(w, e, head) {
  const note = quiet(), ways = e.p || [["", "", ""]], several = ways.length > 1;
  const button = (region, way, sound, label) => hear(note, head, region, e.a ? Sound.file(w, region, way) : null, sound, label);
  const rows = ways.map(([us, , uk, label], i) => el("div", { class: "say" }, several ? el("span", { class: "as" }, labelled(label)) : null, button("us", i, us, label), button("uk", i, uk, label), i ? null : slowly()));
  const help = Sound.signs(ways.map(x => x[0]).join(" ")), american = ways.map(x => x[1]).filter(Boolean);
  return [rows, note, help.length || american.length || !e.a ? el("p", { class: "key" },
    help.map(signHelp),
    american.length ? el("span", null, T("US in IPA: {0}", el("bdi", null, ipa(american.join(", "))))) : null,
    e.a ? null : el("span", null, T("Read by your device's own voice"))) : null];
}

// Each Sindhi meaning is a way into the Sindhi side, apart from explanations in many words.
const terms = list => list.map((t, i) => { const w = Lookup.target(t); return [i ? "، " : "", w ? el("a", { href: "#" + encodeURIComponent(w) }, t) : t]; });
function meanings(e) {
  const rows = [];
  const add = (words, label, warn) => rows.push(el("div", { class: "mean" }, sd("p", terms(words)), label ? el("span", { class: warn ? "tag warn" : "tag", dir: "auto" }, labelled(label)) : null));
  if (e.c) add(e.c);
  for (const [pos, words] of e.s || []) add(words, pos);
  if (e.k) add(e.k, "from Wiktionary");
  if (e.d) add(e.d, "AI draft, not checked yet", true);
  if (e.m) add(e.m, "1910 dictionary");
  return rows;
}
function entry(w, e, from) {
  const head = e.h || w, sindhi = [e.c, ...(e.s || []).map(x => x[1]), e.k, e.d, e.m].flat().filter(Boolean).join("، ");
  return el("article", { class: "card" },
    el("div", { class: "head" }, el("h2", { lang: "en" }, head), saver(w, head)),
    from ? el("p", { class: "note" }, T("Showing {0} for “{1}”.", en("b", head), en("bdi", from))) : null,
    said(w, e, head),
    e.b ? el("p", { class: "form" }, T("A form of {0}.", en("bdi", link(e.b, e.b)))) : null,
    el("h3", null, T("Meaning in Sindhi")),
    meanings(e),
    el("h3", null, T("Explanation in English")),
    e.v ? el("p", { class: "note", style: "margin:0 0 8px" }, T("Another spelling of {0}.", en("b", e.v))) : null,
    e.o ? el("span", { class: "tag" }, T(e.o === 1 ? "Old or rare word" : "Informal or rude word")) : null,
    e.e ? en("div", e.e.map(([pos, defs]) => [el("p", { class: "pos" }, labelled(pos)), el("ol", null, defs.map(([d, x]) => el("li", null, d, x ? el("span", { class: "ex" }, "“" + x + "”") : null)))]))
      : el("p", { class: "note", style: "margin:0" }, e.b ? T("See {0} for the explanation.", en("bdi", link(e.b, e.b))) : T("There is no English explanation for this one yet.")),
    Pages.withWord(w),
    foot(head, w, sindhi));
}

// ---------- a Sindhi word
function entrySd(w, e, from) {
  const head = lookSd.show(w), names = (e.n || []).filter(look.has), twins = lookSd.twins(w), how = !inSindhi() && Pages.roman(w);
  return el("article", { class: "card" },
    el("div", { class: "head sindhi" }, sd("h2", head), saver(w, head)),
    from ? el("p", { class: "note" }, T("Showing {0} for “{1}”.", sd("b", head), sd("span", from))) : null,
    how ? el("p", { class: "roman" }, how) : null,
    el("h3", null, T("Meaning in English")),
    names.length ? en("p", names.map((n, i) => [i ? ", " : "", link(n, n)]), "eng") : null,
    names.length ? el("p", { class: "note" }, T("Tap an English word to hear it and to read what it means.")) : null,
    e.o ? [names.length ? el("h3", null, T("In older dictionaries"), el("small", null, T("1910 and earlier"))) : null,
      e.o.map(([mark, pos, defs]) => el("div", { class: "old" }, el("p", { class: "with" }, sd("span", mark || head), pos ? el("i", { dir: "auto" }, labelled(pos)) : null), defs.length > 1 ? en("ol", defs.map(d => el("li", null, mixed(d)))) : en("p", mixed(defs[0]))))] : null,
    twins.length ? el("p", { class: "note" }, T("Spelled almost the same: "), twins.slice(0, 4).map((t, i) => [i ? ", " : "", sd("span", link(t, lookSd.show(t))), " (", en("bdi", lookSd.gloss(t)), ")"])) : null,
    Pages.withWord(w),
    foot(head, w, [...names, ...(e.o || []).flatMap(x => x[2])].join("; ")));
}

// ---------- showing a word
const missing = (typed, near, name, raw) => el("div", { class: "card" }, el("p", { style: "margin:0" }, T("{0} is not in this dictionary yet.", name)),
  near.length ? [el("p", { class: "note" }, T("Did you mean:")), el("div", { class: "words", style: "margin-top:10px" }, near.map(chip))] : null,
  // Several English words: that may be a sentence.
  /\S\s+\S/.test(typed) && !isSindhi(typed) ? el("button", { type: "button", class: "gold", style: "margin-top:14px", onclick: () => Translate.open(raw.trim()) }, icon("letters", 20), T("Translate the sentence")) : null);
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
    if (me === turn) view.replaceChildren(el("div", { class: "card", role: "alert" }, T("This word could not be loaded. Check your internet connection and try again.")));
    return;
  }
  if (me !== turn) return;
  if (!r || r.from) {
    const saying = Pages.sayingNamed(raw);            // "rizz", "break the ice": no word, but a saying. "banger" too, although it looks like a form of bang
    if (saying) { location.replace("#/say/" + saying.id); return; }
  }
  if (!r) {
    const typed = other ? Lookup.bare(raw) : Lookup.normal(raw), near = (other ? lookSd : look).near(typed, 6);
    shown = null;
    document.title = T("Sindhi Dictionary");
    view.replaceChildren(missing(typed, near, other ? sd("b", typed) : en("b", typed || raw.trim()), raw));
    return;
  }
  shown = r.word;
  card = other ? entrySd(r.word, e, r.from) : entry(r.word, e, r.from);
  document.title = (other ? T("{0} in English", lookSd.show(r.word)) : T("{0} in Sindhi", e.h || r.word)) + " · " + T("Sindhi Dictionary");
  view.replaceChildren(card);
  store.set("recent", [r.word, ...mem.recent.filter(x => x !== r.word)].slice(0, 20));
}
function go(w) {
  const h = link(w).getAttribute("href");
  if (location.hash === h || decodeURIComponent(location.hash) === decodeURIComponent(h)) route(); else location.hash = h;
}

// ---------- which way: the switch turns the whole app, its words and its direction, to English or to Sindhi
function turnTo(way) {
  const root = document.documentElement;
  root.dataset.way = way;
  root.lang = way;
  root.dir = way === "sd" ? "rtl" : "ltr";
  for (const b of document.querySelectorAll("#ways button")) b.setAttribute("aria-pressed", String(b.dataset.way === way));
  turnPage();
  document.title = T("Sindhi Dictionary");
  q.placeholder = T("Search a word");
  q.setAttribute("aria-label", T("Search a word"));
  $("signs").replaceChildren(...Sound.KEY.map(signHelp));
  $("heard").hidden = true;
  if (way === "sd") sindhi().then(() => { if (document.activeElement === q) suggest(); }).catch(() => {}); else Keys.close();
  counts();
  document.dispatchEvent(new Event("way"));            // offline.js writes its rows again
}
for (const b of document.querySelectorAll("#ways button")) b.addEventListener("click", () => {
  if (b.getAttribute("aria-pressed") === "true") return;
  store.set("way", b.dataset.way === "sd" ? ["sd"] : []);
  turnTo(b.dataset.way);
  q.value = "";
  shut();
  clearBtn.hidden = true;
  if (location.hash.length > 1) location.hash = ""; else route();       // a word that was open belongs to the other side
});
// The numbers in "About this dictionary". Those of the Sindhi side are fetched when it is opened.
let sizes = null;
function counts() {
  const s = index && index.stats;
  if (s) $("counts").textContent = T("{0} English words and phrases with their meaning in Sindhi. {1} of them have an explanation in English.", number(s.words), number(s.english))
    + (sizes ? " " + T("The Sindhi side has {0} words and phrases, {1} of them from two older dictionaries. There are {2} English sayings, with Gen Z slang among them, and {3} Sindhi ones.", ...sizes.map(number)) : "");
}
$("about").addEventListener("toggle", () => Promise.all([data("sd/index.json"), Pages.sayings()]).then(([d, x]) => { sizes = [d.stats.words, d.stats.older, x.en.length, x.sd.length]; counts(); }).catch(() => {}), { once: true });

// ---------- search box
let asked = 0;
async function suggest() {
  const me = ++asked, raw = q.value, other = isSindhi(raw), t = other ? Lookup.bare(raw) : Lookup.normal(raw);
  clearBtn.hidden = !raw;
  q.dir = other ? "rtl" : raw ? "ltr" : "";                 // empty: as the page
  q.classList.toggle("sd", other);
  if (t && other && !lookSd) {
    try { await sindhi(); } catch (e) { return; }
    if (me !== asked) return;
  }
  picks = [];
  const side = other ? lookSd : look;
  if (t && side) {
    const add = (w, note) => { if (!picks.some(p => p.go === w)) picks.push({ go: w, text: other ? lookSd.show(w) : w, note: note || (other ? lookSd.gloss(w) : ""), sd: other }); };
    const r = side.find(t);
    if (r && r.from) add(r.word, T("for {0}", r.from));
    for (const w of side.starts(t, 8)) add(w);
    const also = Pages.findSayings(t, 3);
    if (!picks.length && !also.length && t.length > 2) for (const w of side.near(t, 6)) add(w, other ? "" : T("did you mean"));
    picks = [...picks.slice(0, 8 - also.length), ...also];
    if (!other && /\S\s+\S/.test(raw)) picks.push({ go: "/translate", text: raw.trim(), note: T("Translate the sentence") });
  }
  active = -1;
  draw();
}
function draw() {
  list.hidden = !picks.length;
  q.setAttribute("aria-expanded", String(!!picks.length));
  list.replaceChildren(...picks.map((p, i) => el("li", { id: "s" + i, role: "option", "aria-selected": String(i === active), onmousedown: e => e.preventDefault(), onclick: () => choose(p) }, p.sd ? sd("span", p.text) : en("span", p.text), p.note ? el("small", { dir: "auto" }, p.note) : null)));
  if (active >= 0) { q.setAttribute("aria-activedescendant", "s" + active); list.children[active].scrollIntoView({ block: "nearest" }); } else q.removeAttribute("aria-activedescendant");
}
function shut() { asked++; picks = []; active = -1; draw(); }
function choose(p) {
  if (!p.go.startsWith("/")) q.value = p.text || p.go;
  clearBtn.hidden = !q.value;
  shut();
  Keys.close();
  q.blur();
  if (p.go === "/translate") Translate.open(p.text); else go(p.go);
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
  const tab = { home: "home", word: "home", say: "explore", proverbs: "explore", browse: "explore", translate: "home" }[name] || name;
  document.body.dataset.view = name in Pages.all || name === "word" ? name : "home";
  document.body.classList.toggle("small", document.body.dataset.view !== "home");
  Keys.close();
  for (const a of document.querySelectorAll(".tabs a")) if (a.dataset.tab === tab) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  $("heard").hidden = true;
  scrollTo({ top: 0 });
  if (name === "word") {
    if (document.activeElement !== q) { q.value = isSindhi(w) && lookSd ? lookSd.show(w) : w; clearBtn.hidden = false; q.dir = isSindhi(w) ? "rtl" : "ltr"; q.classList.toggle("sd", isSindhi(w)); }
    show(w);
    return;
  }
  shown = null;
  const me = ++turn, page = Pages.all[name] || Pages.all.home;
  if (document.activeElement !== q) { q.value = ""; clearBtn.hidden = true; q.classList.remove("sd"); q.dir = ""; }
  document.title = T("Sindhi Dictionary");
  // A page draws itself into a new box, which replaces the old one once its words are here.
  Promise.resolve(page(...rest)).then(box => { if (me === turn) view.replaceChildren(...[box].flat(Infinity).filter(Boolean)); }, () => { if (me === turn) view.replaceChildren(failed()); });
}

(async function start() {
  turnTo(document.documentElement.dataset.way);       // set at the top of index.html from the choice made last time
  try { index = await data("index.json"); } catch (e) {
    view.replaceChildren(el("div", { class: "card", role: "alert" }, T("The word list could not be loaded. Check your internet connection and reload the page.")));
    return;
  }
  look = Lookup.make(index);
  counts();
  addEventListener("hashchange", route);
  route();
  Pages.sayings().catch(() => {});
  if (q.value && document.activeElement === q) suggest();
  if (!location.hash && matchMedia("(hover: hover)").matches) q.focus({ preventScroll: true });
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
