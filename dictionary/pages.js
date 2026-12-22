"use strict";
// Everything around the word search: the home page, idioms and proverbs, verses, learning, saved words and the A to Z lists.
// Each page is a function that gives back what to show. app.js calls it for the address #/name/rest.
const Pages = (function () {
  const DAY = 864e5, today = () => { const d = new Date(); return Math.floor((d - d.getTimezoneOffset() * 6e4) / DAY); };
  let say = null, learn = null;                        // the idioms and proverbs, and the lessons, once they are here
  const KIND = { i: "idiom", p: "proverb" };

  async function sayings() {
    if (!say) {
      const d = await data("sayings.json");
      const all = new Map([...d.en, ...d.sd].map(x => [x.id, x]));
      d.sd.forEach(x => { x.sindhi = true; });
      say = { ...d, all };
    }
    return say;
  }
  async function lessons() {
    if (!learn) {
      const d = await data("learn.json"), how = new Map();
      for (const [w, r] of d.days) how.set(Lookup.bare(w), r);
      for (const x of d.letters) how.set(Lookup.bare(x[2]), x[3]);
      for (const s of d.sets) for (const [w, r] of s.words) how.set(Lookup.bare(w), r);
      learn = { ...d, how };
    }
    return learn;
  }
  const roman = w => learn && learn.how.get(w);
  const capital = t => t[0].toUpperCase() + t.slice(1);
  const heading = (english, sindhi, back) => el("div", { class: "title" }, back ? el("a", { class: "icon", href: back, "aria-label": "Back" }, icon("back")) : null, el("h2", null, english), sd("span", sindhi));

  // ---------- idioms and proverbs
  const name = x => x.sindhi ? sd("span", x.t) : el("span", { lang: "en" }, capital(x.t));
  const sayLink = (x, ...kids) => link("/say/" + x.id, kids.length ? kids : name(x));
  // What a saying means: the same inside the list, on its own page and under a word.
  function about(x) {
    const like = x.l ? [x.l].flat().map(id => id[0] === "=" ? el("span", { lang: "en" }, id.slice(1)) : say.all.has(id) ? sayLink(say.all.get(id)) : null).filter(Boolean) : [];
    if (x.sindhi) return [
      el("p", { class: "what" }, x.e),
      el("p", { class: "note" }, "Word for word: ", el("i", null, x.w), "."),
      like.length ? el("p", { class: "note" }, "In English people say: ", like) : null,
      x.c ? null : el("p", { class: "note" }, draft("English by AI, not checked yet"))];
    const note = quiet(), clip = region => `audio/${region}/sayings/${x.id}.mp3`, words = capital(x.t);
    return [
      el("div", { class: "say" }, hear(note, words, "us", clip("us")), hear(note, words, "uk", clip("uk")), slowly()), note,
      el("div", { class: "mean" }, sd("p", x.s), x.c ? null : draft()),
      el("p", { class: "what" }, capital(x.e), "."),
      el("p", { class: "ex" }, "“" + x.x + "”"),
      like.length ? el("p", { class: "note" }, "Sindhi sayings like it: ", like.map((l, i) => [i ? " · " : "", l])) : null];
  }
  const keep = x => el("div", { class: "keep" }, sayLink(x, "Open"), saver("/say/" + x.id, x.t));

  async function proverbs(side, kind) {
    await sayings();
    const sindhi = side !== "en", all = sindhi ? say.sd : say.en, only = kind === "idioms" ? "i" : kind === "proverbs" ? "p" : "";
    const box = el("div", { class: "rows" }), count = el("p", { class: "note", role: "status" });
    const find = el("input", { type: "search", class: "filter", placeholder: sindhi ? "Search them: friend, پاڻي" : "Search them: friend, money", "aria-label": "Search the sayings", oninput: () => fill() });
    function fill() {
      const t = find.value.trim().toLowerCase(), b = Lookup.bare(t);
      const hit = all.filter(x => (!only || x.k === only) && (!t || (isSindhi(t) ? Lookup.bare(x.t + " " + (x.s || "")).includes(b) : `${x.t} ${x.e} ${x.w || ""}`.toLowerCase().includes(t))));
      count.textContent = hit.length ? "" : "None of them has that word.";
      box.replaceChildren(...hit.map(x => {
        const d = el("details", { class: "row", ontoggle() { if (d.open && d.children.length < 2) d.append(el("div", { class: "in" }, about(x), keep(x))); } },
          el("summary", null, name(x), el("small", null, x.sindhi ? x.e : KIND[x.k])));
        return d;
      }));
    }
    fill();
    const way = (on, to, ...kids) => el("a", { href: "#/proverbs/" + to, "aria-current": on ? "true" : null }, kids);
    const own = sindhi ? "sd" : "en", n = k => number(all.filter(x => !k || x.k === k).length);
    return [heading("Idioms and proverbs", "پهاڪا ۽ اصطلاح", "#/explore"),
      el("div", { class: "seg" }, way(sindhi, "sd", sd("span", "سنڌي"), " Sindhi"), way(!sindhi, "en", "English")),
      el("div", { class: "pick" }, way(!only, own, "All ", n()), way(only === "p", own + "/proverbs", "Proverbs ", n("p")), way(only === "i", own + "/idioms", "Idioms ", n("i"))),
      find, el("p", { class: "note" }, sindhi ? "Sindhi sayings explained in English. The sayings are traditional. The English was written by an AI and no Sindhi reader has checked it yet."
        : "English sayings with their meaning in Sindhi. The Sindhi was written by an AI and no Sindhi reader has checked it yet."), count, box];
  }
  async function one(...id) {
    await sayings();
    const x = say.all.get(id.join("/"));
    if (!x) return el("div", { class: "card" }, "This saying is not in the dictionary. ", el("a", { href: "#/proverbs" }, "See all of them"), ".");
    document.title = `${x.sindhi ? x.t : capital(x.t)} · Sindhi Dictionary`;
    return [heading(x.k === "p" ? "Proverb" : "Idiom", x.k === "p" ? "پهاڪو" : "اصطلاح", `#/proverbs/${x.sindhi ? "sd" : "en"}`),
      el("article", { class: "card saying" }, el("div", { class: "head" + (x.sindhi ? " sindhi" : "") }, x.sindhi ? sd("h2", x.t) : el("h2", { lang: "en" }, capital(x.t)), saver("/say/" + x.id, x.t)), about(x), foot(x.t, "/say/" + x.id, x.s || x.e))];
  }
  // For the search box: sayings that begin with what was typed, or have it as whole words.
  function findSayings(t, n) {
    if (!say || t.length < 3) return [];
    const other = isSindhi(t), text = other ? x => Lookup.bare(x.t) : x => x.t.toLowerCase(), start = [], inside = [];
    for (const x of other ? say.sd : say.en) { const s = text(x); if (s.startsWith(t)) start.push(x); else if ((" " + s.replace(/[,.!?]/g, "") + " ").includes(" " + t + " ")) inside.push(x); }
    return [...start, ...inside].slice(0, n).map(x => ({ go: "/say/" + x.id, text: other ? x.t : capital(x.t), note: KIND[x.k], sd: other }));
  }
  // Under a word: the sayings it is in. Little words such as "the" are in too many to be of use.
  const LITTLE = new Set("a an the to of in on at by for with and or but is are be am was were it its as you your one's someone someone's not no don't can can't that this what when where there have has do does get go up down out off over from into than his he i me my their than so if all more too will جو جي جا جنهن سو سي ته ۾ تي کي کان سان ۽ نه به ڪو هڪ ٻه اهو آهي پنهنجي پنهنجو مان ئي ٿو جيڪي هڻڻ ڪرڻ وجهڻ ٿيڻ ڏيڻ".split(" "));
  function withWord(w) {
    if (!say || LITTLE.has(w)) return null;
    const other = isSindhi(w), hit = (other ? say.sd : say.en).filter(x => (other ? Lookup.bare(x.t) : x.t.toLowerCase()).replace(/[,.!?]/g, "").split(" ").some(t => t === w || !other && Lookup.stems(t).includes(w))).slice(0, 6);
    return hit.length ? [el("h3", null, "Idioms and proverbs", sd("span", "پهاڪا")), el("ul", { class: "sayings" }, hit.map(x => el("li", null, sayLink(x), el("small", null, " " + (x.sindhi ? x.e : capital(x.e) + ".")))))] : null;
  }
  const sayChip = key => { const x = say && say.all.get(key.slice(5)); return el("button", { type: "button", class: x && x.sindhi ? "sd" : null, onclick: () => go(key) }, x ? (x.sindhi ? x.t : capital(x.t)) : key.slice(5).replace(/-/g, " ")); };

  // ---------- home and Explore
  const tile = (href, pic, sindhi, english, more) => el("a", { class: "tile", href }, icon(pic, 26), sd("b", sindhi), el("span", null, english), more ? el("small", null, more) : null);
  async function home() {
    await lessons().catch(() => {});
    const parts = [];
    if (learn) {
      const [w, how, english, s, e] = learn.days[today() % learn.days.length];
      parts.push(el("section", { class: "day", "aria-label": "Word of the day" },
        el("div", { class: "labels" }, el("span", null, "Word of the day"), sd("span", "اڄ جو لفظ")),
        el("p", { class: "word" }, el("a", { href: "#" + encodeURIComponent(w) }, sd("b", w))),
        el("p", { class: "how" }, `${capital(how)} · ${capital(english)}`),
        el("div", { class: "line" }, sd("p", s), el("p", { lang: "en" }, e)),
        saver(Lookup.bare(w), w, true),
        el("p", { class: "tiny" }, "Example sentence by AI, not checked yet")));
    }
    parts.push(el("div", { class: "bar" }, el("h2", null, "Explore Sindhi"), sd("span", "سنڌي سکيو")),
      el("div", { class: "tiles home" }, tile("#/browse", "book", "لغت", "Dictionary"), tile("#/proverbs", "quote", "پهاڪا", "Proverbs and idioms"), tile("#/poetry", "feather", "شاعري", "Poetry"), tile("#/learn", "cap", "سنڌي سکيا", "Learn Sindhi")));
    if (mem.recent.length) parts.push(await recent(8));
    return parts;
  }
  async function explore() {
    await Promise.all([sayings(), lessons()]);
    const day = today(), a = say.sd.filter(x => x.k === "p"), b = say.en, x = a[day * 7 % a.length], y = b[day * 11 % b.length], n = index.stats.words;
    const card = (label, sindhi, s) => el("section", { class: "card today" }, el("div", { class: "labels" }, el("span", null, label), sd("span", sindhi)), el("p", { class: s.sindhi ? "word" : "phrase" }, sayLink(s)), el("p", { class: "what" }, s.sindhi ? s.e : capital(s.e) + "."));
    return [heading("Explore Sindhi", "سنڌي سکيو"),
      el("div", { class: "tiles" },
        tile("#/browse", "book", "لغت", "Dictionary", `A to Z: ${number(n)} English words, and the Sindhi ones`),
        tile("#/proverbs", "quote", "پهاڪا", "Proverbs and idioms", `${number(say.sd.length)} Sindhi and ${number(say.en.length)} English`),
        tile("#/poetry", "feather", "شاعري", "Poetry", `${learn.poems.length} verses of Shah Latif`),
        tile("#/learn", "cap", "سنڌي سکيا", "Learn Sindhi", "The alphabet and first words")),
      card("Sindhi proverb of the day", "اڄ جو پهاڪو", x), card("English saying of the day", "انگريزي چوڻي", y)];
  }

  // ---------- verses
  async function poetry() {
    await lessons();
    return [heading("Poetry", "شاعري", "#/explore"),
      el("p", { class: "note" }, "Verses of Shah Abdul Latif Bhittai (1689 to 1752) from his book, ", sd("span", "شاهه جو رسالو"), " (Shah Jo Risalo). Each chapter is called a sur and has its own melody."),
      learn.poems.map(([verse, sur, english, help]) => el("article", { class: "card poem" }, el("div", { class: "verse sd", lang: "sd", dir: "rtl" }, verse.map(l => el("p", null, l))), el("p", { class: "what", lang: "en" }, english), el("p", { class: "note" }, help), el("p", { class: "note" }, el("bdi", null, sur)))),
      el("p", { class: "note" }, draft("English by AI, not checked yet"), " The English says what each verse means. It is not a poetic translation. The Sindhi follows printed editions, and editions differ a little.")];
  }

  // ---------- learning: the letters, sets of first words, and cards to practise them
  async function lesson(set) {
    await lessons();
    if (set) return words(set);
    const now = el("div", { class: "card letter", "aria-live": "polite" });
    const pick = ([letter, sound, w, how, english], b) => {
      for (const x of grid.children) x.setAttribute("aria-pressed", String(x === b));
      now.replaceChildren(sd("b", letter), el("div", null, el("p", null, el("b", null, sound)), el("p", null, link(Lookup.bare(w), sd("span", w)), " ", el("i", null, how), ", " + english)));
    };
    const grid = el("div", { class: "letters", dir: "rtl" }, learn.letters.map(x => { const b = el("button", { type: "button", class: "sd", lang: "sd", "aria-pressed": "false", onclick: () => pick(x, b) }, x[0]); return b; }));
    pick(learn.letters[0], grid.children[0]);
    return [heading("Learn Sindhi", "سنڌي سکيا"),
      el("div", { class: "bar" }, el("h2", null, "First words")),
      el("div", { class: "sets" }, learn.sets.map((s, i) => el("a", { href: "#/learn/" + (i + 1) }, el("b", null, s.name), sd("span", s.sd), el("small", null, s.words.length + " words")))),
      el("div", { class: "bar" }, el("h2", null, "The alphabet: 52 letters")), el("p", { class: "note" }, "Sindhi is written from right to left. Tap a letter to see its sound and a word with it."), now, grid,
      el("p", { class: "note" }, "“Breathing in” letters (ٻ ڄ ڏ ڳ) are said while drawing a little air in. Few other languages have them."),
      el("p", { class: "note" }, "The lessons were written by an AI and no Sindhi reader has checked them yet. There is no Sindhi voice here: no free one is good enough so far.")];
  }
  function words(n) {
    const set = learn.sets[n - 1];
    if (!set) return el("div", { class: "card" }, "This lesson does not exist. ", el("a", { href: "#/learn" }, "All lessons"), ".");
    const box = el("div");
    const list = () => box.replaceChildren(el("button", { type: "button", class: "gold", onclick: practise }, icon("cap", 20), "Practise with cards"),
      el("div", { class: "table" }, set.words.map(([w, how, english]) => el("div", null, sd("b", w), el("i", null, how), el("span", null, english)))));
    function practise() {
      const cards = set.words.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]), again = [];
      let known = 0;
      const next = () => {
        const x = cards.shift() || again.shift();
        if (!x) {
          box.replaceChildren(el("div", { class: "card flash" }, sd("b", "شاباس!"), el("p", null, `Well done. You know all ${set.words.length}.`)), el("div", { class: "two" }, el("button", { type: "button", onclick: list }, "Back to the list"), el("button", { type: "button", class: "gold", onclick: practise }, "Once more")));
          return;
        }
        const back = el("div", { hidden: true }, el("p", null, el("i", null, x[1])), el("p", { class: "ans" }, x[2]));
        const ask = el("button", { type: "button", class: "gold", onclick() { back.hidden = false; row.replaceChildren(el("button", { type: "button", onclick() { again.push(x); next(); } }, "Show it again"), knew); knew.focus(); } }, "Show the meaning");
        const knew = el("button", { type: "button", class: "gold", onclick() { known++; next(); } }, "I knew it"), row = el("div", { class: "two" }, ask);
        box.replaceChildren(el("p", { class: "note", role: "status" }, `${known} of ${set.words.length} known`), el("div", { class: "card flash" }, sd("b", x[0]), back), row);
        ask.focus();
      };
      next();
    }
    list();
    return [heading(set.name, set.sd, "#/learn"), box];
  }

  // ---------- saved and recent words
  async function ready(keys) {                         // what the names of these words need
    if (keys.some(k => k.startsWith("/say/"))) await sayings().catch(() => {});
    if (keys.some(k => !k.startsWith("/") && isSindhi(k))) await sindhi().catch(() => {});
  }
  async function recent(n) {
    const keys = mem.recent.slice(0, n);
    await ready(keys);
    return keys.length ? el("section", null, el("div", { class: "bar" }, el("h2", null, "Recent words"), el("button", { type: "button", onclick(e) { store.set("recent", []); e.target.closest("section").remove(); } }, "Clear")), el("div", { class: "words" }, keys.map(chip))) : null;
  }
  async function saved() {
    await ready(mem.saved);
    const group = (title, keys) => keys.length ? [el("div", { class: "bar" }, el("h2", null, title)), el("div", { class: "words" }, keys.map(chip))] : null;
    const say = mem.saved.filter(k => k.startsWith("/say/")), plain = mem.saved.filter(k => !k.startsWith("/"));
    return [heading("Saved", "محفوظ لفظ"),
      mem.saved.length ? [group("Sindhi words", plain.filter(isSindhi)), group("English words", plain.filter(k => !isSindhi(k))), group("Idioms and proverbs", say)]
        : el("div", { class: "card" }, el("p", { style: "margin:0" }, "Nothing saved yet. Tap ", el("span", { class: "inline" }, icon("mark", 18)), " beside a word or a proverb to keep it here.")),
      await recent(20), el("p", { class: "note" }, "They stay on this device.")];
  }

  // ---------- A to Z
  async function browse(side, letter) {
    const other = side === "sd", LETTERS = other ? "آابٻڀتٿٽٺثپجڄچڇحخدڌڏڊڍذرزسشصضطظعغفڦقڪکگڳلمنوهي" : "abcdefghijklmnopqrstuvwxyz", at = letter && LETTERS.includes(letter) ? letter : LETTERS[other ? 1 : 0];
    if (other) await sindhi();
    const all = (other ? (await data("sd/index.json")).words : index.words).filter(w => w[0] === at);
    const sorted = other ? all.sort(new Intl.Collator(["sd", "ar"]).compare) : all.sort();
    const box = el("div", { class: "az" }), more = el("button", { type: "button", class: "wide", onclick: () => add() });
    let n = 0;
    function add() {
      box.append(...sorted.slice(n, n + 150).map(w => other ? el("a", { href: "#" + encodeURIComponent(w) }, sd("b", lookSd.show(w)), el("small", null, lookSd.gloss(w))) : el("a", { href: "#" + encodeURIComponent(w), lang: "en" }, w)));
      n += 150;
      more.hidden = n >= sorted.length;
      more.textContent = `Show more (${number(Math.max(0, sorted.length - n))} left)`;
    }
    add();
    const way = (on, to, ...kids) => el("a", { href: "#/browse/" + to, "aria-current": on ? "true" : null }, kids);
    return [heading("A to Z", "لغت", "#/explore"),
      el("div", { class: "seg" }, way(other, "sd", sd("span", "سنڌي"), " Sindhi"), way(!other, "en", "English")),
      el("nav", { class: "abc", "aria-label": "Letters", dir: other ? "rtl" : null }, [...LETTERS].map(c => el("a", { href: `#/browse/${other ? "sd" : "en"}/${encodeURIComponent(c)}`, class: other ? "sd" : null, "aria-current": c === at ? "true" : null }, other ? c : c.toUpperCase()))),
      el("p", { class: "note" }, `${number(sorted.length)} words with `, other ? sd("b", at) : el("b", null, at.toUpperCase())), box, more];
  }

  return { sayings, lessons, roman, withWord, findSayings, sayChip, all: { home, explore, proverbs: (side, kind) => proverbs(side || "sd", kind), say: one, poetry, learn: lesson, saved, browse } };
})();

// ---------- Sindhi letters on the screen, for people whose keyboard has none
const Keys = (function () {
  const ROWS = ["ا ب ٻ ڀ ت ٿ ٽ ٺ ث پ", "ج ڄ ڃ چ ڇ ح خ د ڌ ڏ", "ڊ ڍ ذ ر ڙ ز س ش ص ض", "ط ظ ع غ ف ڦ ق ڪ ک گ", "ڳ ڱ ل م ن ڻ و ه ء ي", "آ ئ ۾ ۽"];
  const box = $("keys"), button = $("keysOn");
  // Typed at the cursor, as a real keyboard would.
  function type(t) {
    const a = q.selectionStart, b = q.selectionEnd;
    if (t === "back") q.setRangeText("", a === b ? Math.max(0, a - 1) : a, b, "end"); else q.setRangeText(t, a, b, "end");
    q.dispatchEvent(new Event("input"));
  }
  const key = (text, label, what, cls) => el("button", { type: "button", class: cls, "aria-label": label, onmousedown: e => e.preventDefault(), onclick: what }, text);
  function open() {
    if (!box.children.length) box.append(...ROWS.map((r, i) => el("div", { lang: "sd" }, r.split(" ").map(c => key(c, null, () => type(c))),
      i === ROWS.length - 1 ? [key("Space", "Space", () => type(" "), "w3"), key("⌫", "Delete the last letter", () => type("back"), "w2"), key("Search", null, () => submit(), "w3 gold")] : null)));
    box.hidden = false;
    document.body.classList.add("keys", "small");
    button.setAttribute("aria-pressed", "true");
    q.inputMode = "none";                              // keeps the phone's own keyboard away
    q.focus();
  }
  function close() {
    if (box.hidden) return;
    box.hidden = true;
    document.body.classList.remove("keys");
    document.body.classList.toggle("small", document.body.dataset.view !== "home");
    button.setAttribute("aria-pressed", "false");
    q.inputMode = "search";
  }
  button.addEventListener("mousedown", e => e.preventDefault());
  button.addEventListener("click", () => { if (box.hidden) open(); else { close(); q.blur(); q.focus(); } });
  return { open, close };
})();
