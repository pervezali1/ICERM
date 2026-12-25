"use strict";
// Everything around the word search: the home page, idioms, proverbs and slang, learning, saved words and the A to Z lists.
// Each page is a function that gives back what to show. app.js calls it for the address #/name/rest.
// The labels follow the switch (text.js). Lists show the English side in the English app and the Sindhi side in the Sindhi one.
const Pages = (function () {
  const DAY = 864e5, today = () => { const d = new Date(); return Math.floor((d - d.getTimezoneOffset() * 6e4) / DAY); };
  let say = null, learn = null;                        // the sayings and the lessons, once they are here
  const KIND = { i: "idiom", p: "proverb", s: "Gen Z slang" };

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

  // ---------- idioms, proverbs and slang
  const name = x => x.sindhi ? sd("span", x.t) : en("span", capital(x.t));
  const sayLink = (x, ...kids) => link("/say/" + x.id, kids.length ? kids : name(x));
  // What a saying means: the same inside the list, on its own page and under a word.
  function about(x) {
    const like = x.l ? [x.l].flat().map(id => id[0] === "=" ? en("span", id.slice(1)) : say.all.has(id) ? sayLink(say.all.get(id)) : null).filter(Boolean) : [];
    if (x.sindhi) return [
      en("p", x.e, "what"),
      el("p", { class: "note" }, T("Word for word: {0}.", en("i", x.w))),
      like.length ? el("p", { class: "note" }, T("In English people say: {0}", like)) : null,
      x.c ? null : el("p", { class: "note" }, draft("English by AI, not checked yet"))];
    const note = quiet(), clip = region => `audio/${region}/sayings/${x.id}.mp3`, words = capital(x.t);
    return [
      el("div", { class: "say" }, hear(note, words, "us", clip("us")), hear(note, words, "uk", clip("uk")), slowly()), note,
      el("div", { class: "mean" }, sd("p", x.s), x.c ? null : draft()),
      en("p", capital(x.e) + ".", "what"),
      en("p", "“" + x.x + "”", "ex"),
      like.length ? el("p", { class: "note" }, T("Sindhi sayings like it: {0}", like.map((l, i) => [i ? " · " : "", l]))) : null];
  }
  const keep = x => el("div", { class: "keep" }, sayLink(x, T("Open")), saver("/say/" + x.id, x.t));

  async function proverbs(side, kind) {
    await sayings();
    const sindhi = side !== "en", all = sindhi ? say.sd : say.en, only = { idioms: "i", proverbs: "p", slang: "s" }[kind] || "";
    const box = el("div", { class: "rows" }), count = el("p", { class: "note", role: "status" });
    const find = el("input", { type: "search", class: "filter", placeholder: T(sindhi ? "Search them: friend, water" : "Search them: friend, money"), "aria-label": T("Search the sayings"), oninput: () => fill() });
    function fill() {
      const t = find.value.trim().toLowerCase(), b = Lookup.soft(t);
      const hit = all.filter(x => (!only || x.k === only) && (!t || (isSindhi(t) ? Lookup.soft(x.t + " " + (x.s || "")).includes(b) : `${x.t} ${x.e} ${x.w || ""}`.toLowerCase().includes(t))));
      count.textContent = hit.length ? "" : T("None of them has that word.");
      box.replaceChildren(...hit.map(x => {
        const d = el("details", { class: "row", ontoggle() { if (d.open && d.children.length < 2) d.append(el("div", { class: "in" }, about(x), keep(x))); } },
          el("summary", null, name(x), x.sindhi ? en("small", x.e) : only ? null : el("small", null, T(KIND[x.k]))));
        return d;
      }));
    }
    fill();
    const way = (on, to, text) => el("a", { href: "#/proverbs/" + to, "aria-current": on ? "true" : null }, text);
    const own = sindhi ? "sd" : "en", n = k => number(all.filter(x => !k || x.k === k).length);
    return [heading(T(only === "s" ? "Gen Z slang" : sindhi === inSindhi() ? "Idioms and proverbs" : sindhi ? "Sindhi sayings" : "English sayings"), "#/explore"),
      el("div", { class: "pick" }, way(!only, own, T("All {0}", n())), way(only === "p", own + "/proverbs", T("Proverbs {0}", n("p"))), way(only === "i", own + "/idioms", T("Idioms {0}", n("i"))), sindhi ? null : way(only === "s", own + "/slang", T("Gen Z slang {0}", n("s")))),
      find, el("p", { class: "note" }, T(sindhi ? "Sindhi sayings explained in English. The sayings are traditional. The English was written by an AI and no Sindhi reader has checked it yet."
        : only === "s" ? "What young people say among friends and online. It changes fast, and it does not belong in formal writing. The Sindhi was written by an AI and no Sindhi reader has checked it yet."
        : "English sayings with their meaning in Sindhi. The Sindhi was written by an AI and no Sindhi reader has checked it yet.")), count, box,
      el("p", { class: "note" }, el("a", { href: "#/proverbs/" + (sindhi ? "en" : "sd") }, T(sindhi ? "See the English sayings" : "See the Sindhi sayings")))];
  }
  async function one(...id) {
    await sayings();
    const x = say.all.get(id.join("/"));
    if (!x) return el("div", { class: "card" }, T("This saying is not in the dictionary."), " ", el("a", { href: "#/proverbs" }, T("See all of them")));
    document.title = `${x.sindhi ? x.t : capital(x.t)} · ${T("Sindhi Dictionary")}`;
    return [heading(T({ p: "Proverb", i: "Idiom", s: "Gen Z slang" }[x.k]), `#/proverbs/${x.sindhi ? "sd" : x.k === "s" ? "en/slang" : "en"}`),
      el("article", { class: "card saying" }, el("div", { class: "head" + (x.sindhi ? " sindhi" : "") }, x.sindhi ? sd("h2", x.t) : en("h2", capital(x.t)), saver("/say/" + x.id, x.t)), about(x), foot(x.t, "/say/" + x.id, x.s || x.e))];
  }
  // For the search box: sayings that begin with what was typed, or have it as whole words.
  function findSayings(t, n) {
    if (!say || t.length < 3) return [];
    const other = isSindhi(t), text = other ? x => Lookup.soft(x.t) : x => x.t.toLowerCase(), start = [], inside = [];
    if (other) t = Lookup.soft(t);
    for (const x of other ? say.sd : say.en) { const s = text(x); if (s.startsWith(t)) start.push(x); else if ((" " + s.replace(/[,.!?]/g, "") + " ").includes(" " + t + " ")) inside.push(x); }
    return [...start, ...inside].slice(0, n).map(x => ({ go: "/say/" + x.id, text: other ? x.t : capital(x.t), note: T(KIND[x.k]), sd: other }));
  }
  // The saying that was typed whole, with or without its "a" or "the" and its marks.
  const named = t => isSindhi(t) ? Lookup.soft(t) : t.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim().replace(/^(a|an|the) (?=.)/, "");
  const sayingNamed = t => { const x = named(t); return say && x ? [...say.en, ...say.sd].find(s => named(s.t) === x) : null; };
  // Under a word: the sayings it is in. Little words such as "the" are in too many to be of use.
  const LITTLE = new Set("a an the to of in on at by for with and or but is are be am was were it its as you your one's someone someone's not no don't can can't that this what when where there have has do does get go up down out off over from into than his he i me my their than so if all more too will جو جي جا جنهن سو سي تہ ۾ تي کي کان سان ۽ نہ بہ ڪو هڪ ٻه اهو آهي پنهنجي پنهنجو مان ئي ٿو جيڪي هڻڻ ڪرڻ وجهڻ ٿيڻ ڏيڻ".split(" "));
  function withWord(w) {
    if (!say || LITTLE.has(w)) return null;
    const other = isSindhi(w), hit = (other ? say.sd : say.en).filter(x => (other ? Lookup.bare(x.t) : x.t.toLowerCase()).replace(/[,.!?]/g, "").split(" ").some(t => t === w || !other && Lookup.stems(t).includes(w))).slice(0, 6);
    return hit.length ? [el("h3", null, T("Idioms and proverbs")), el("ul", { class: "sayings" }, hit.map(x => el("li", { dir: x.sindhi ? null : "ltr" }, sayLink(x), en("small", x.sindhi ? x.e : capital(x.e) + "."))))] : null;
  }
  const sayChip = key => { const x = say && say.all.get(key.slice(5)); return el("button", { type: "button", class: x && x.sindhi ? "sd" : null, lang: x && x.sindhi ? "sd" : "en", onclick: () => go(key) }, x ? (x.sindhi ? x.t : capital(x.t)) : key.slice(5).replace(/-/g, " ")); };

  // ---------- home and Explore: English things in the English app, Sindhi things in the Sindhi one
  const tile = (href, pic, text, more) => el("a", { class: "tile", href }, icon(pic, 26), el("b", null, text), more ? el("small", null, more) : null);
  const many = (list, kind) => T("{0} with their meaning", number(list.filter(x => x.k === kind).length));
  const tiles = full => inSindhi() ? [
    tile("#/browse/sd", "book", T("Dictionary"), full && T("A to Z, {0} words", number(full.sd))),
    tile("#/proverbs/sd/proverbs", "quote", T("Proverbs"), full && many(say.sd, "p")),
    tile("#/proverbs/sd/idioms", "bubble", T("Idioms"), full && many(say.sd, "i")),
    tile("#/learn", "cap", T("Learn Sindhi"), full && T("{0} sets, and the alphabet", number(learn.sets.length)))] : [
    tile("#/browse/en", "book", T("Dictionary"), full && T("A to Z, {0} words", number(index.stats.words))),
    tile("#/proverbs/en/idioms", "bubble", T("Idioms"), full && many(say.en, "i")),
    tile("#/proverbs/en/proverbs", "quote", T("Proverbs"), full && many(say.en, "p")),
    tile("#/proverbs/en/slang", "spark", T("Gen Z slang"), full && many(say.en, "s")),
    tile("#/learn", "cap", T("Learn English"), full && T("Grammar, and words by topic"))];
  // English sentences into Sindhi (translate.js): the wide button on the first page.
  const translator = () => el("a", { class: "wide-tile", href: "#/translate" }, icon("letters", 30), el("span", null, el("b", null, T("Translate a sentence")), el("small", null, T("English to Sindhi"))), icon("next"));
  const explored = () => T(inSindhi() ? "Explore Sindhi" : "Explore English");
  async function home() {
    await lessons().catch(() => {});
    const parts = inSindhi() ? [] : [translator()];
    if (learn) {
      const own = inSindhi(), first = x => x[2].split(",")[0], days = own ? learn.days : learn.days.filter(x => look.has(first(x)));
      const x = days[today() % days.length], [w, , english, s, e] = x, word = first(x);
      parts.push(el("section", { class: "day", "aria-label": T("Word of the day") },
        el("div", { class: "labels" }, el("span", null, T("Word of the day"))),
        el("p", { class: "word" }, link(own ? Lookup.bare(w) : word, own ? sd("b", w) : en("b", capital(word)))),
        el("p", { class: "how" }, own ? en("bdi", capital(english)) : sd("span", w)),
        el("div", { class: "line" }, own ? [sd("p", s), en("p", e)] : [en("p", e), sd("p", s)]),
        own ? saver(Lookup.bare(w), w, true) : saver(word, word, true)));
    }
    parts.push(el("div", { class: "bar" }, el("h2", null, explored())), el("div", { class: "tiles home" }, tiles()));
    if (mem.recent.length) parts.push(await recent(8));
    return parts;
  }
  async function explore() {
    const [d] = await Promise.all([data("sd/index.json"), sayings(), lessons()]), own = inSindhi();
    const from = own ? say.sd.filter(x => x.k === "p") : say.en, x = from[today() * (own ? 7 : 11) % from.length];
    return [heading(explored()),
      el("div", { class: "tiles" }, tiles({ sd: d.stats.words })), own ? null : translator(),
      el("section", { class: "card today" }, el("div", { class: "labels" }, el("span", null, T("Saying of the day"))), el("p", { class: own ? "word" : "phrase" }, sayLink(x)), own ? en("p", x.e, "what") : [en("p", capital(x.e) + ".", "what"), sd("p", x.s, "same")]),
      el("div", { class: "bar" }, el("h2", null, T(own ? "English, explained in Sindhi" : "Sindhi, explained in English"))),
      el("div", { class: "tiles" }, own ? [tile("#/browse/en", "book", T("English words")), tile("#/proverbs/en", "quote", T("English sayings")), tile("#/translate", "letters", T("Translate a sentence"), T("English to Sindhi"))]
        : [tile("#/proverbs/sd", "quote", T("Sindhi sayings")), tile("#/learn/sindhi", "cap", T("Learn Sindhi"))])];
  }

  // ---------- learning: English grammar in the English app (grammar.js), Sindhi in the Sindhi one
  async function learning(what, part) {
    if (what === "sindhi" || !what && inSindhi()) return letters();
    if (what === "words") { await lessons(); return topics(); }
    if (/^\d+$/.test(what)) { await lessons(); return words(what); }
    if (what) return await Grammar.show(what, part) || el("div", { class: "card" }, T("This lesson does not exist."), " ", el("a", { href: "#/learn" }, T("All lessons")));
    await Promise.all([Grammar.load(), lessons()]);
    return [heading(T("Learn English")),
      Grammar.home(),
      el("div", { class: "bar" }, el("h2", null, T("Words"))), toTopics(),
      el("div", { class: "bar" }, el("h2", null, T("Learn Sindhi"))),
      el("div", { class: "lessons" }, el("a", { class: "red", href: "#/learn/sindhi" }, sd("b", "ٻ"), el("span", null, el("b", null, T("The alphabet")), el("small", null, T("52 letters with their sounds"))), icon("next", 22))),
      Grammar.by()];
  }
  // The words by topic: the way to them, all topics under their headings, and one topic with cards to practise it. The cards ask in the language of the app.
  const toTopics = () => el("div", { class: "lessons" }, el("a", { class: "teal", href: "#/learn/words" }, icon("book", 30), el("span", null, el("b", null, T("Words by topic")), el("small", null, T("{0} topics, {1} words", number(learn.sets.length), number(learn.sets.reduce((n, s) => n + s.words.length, 0))))), icon("next", 22)));
  const topics = () => [heading(T("Words by topic"), "#/learn"),
    learn.groups.map(([name, sindhi], g) => [el("div", { class: "bar" }, el("h2", null, inSindhi() ? sindhi : name)),
      el("div", { class: "sets" }, learn.sets.map((s, i) => s.g === g ? el("a", { href: "#/learn/" + (i + 1) }, el("b", null, inSindhi() ? s.sd : s.name), el("small", null, T(s.t ? "{0} phrases" : "{0} words", number(s.words.length)))) : null))]),
    byAI()];
  const byAI = () => el("p", { class: "note" }, T("The lessons were written by an AI and no Sindhi reader has checked them yet. There is no Sindhi voice here: no free one is good enough so far."));
  async function letters() {
    await lessons();
    const now = el("div", { class: "card letter", "aria-live": "polite" });
    const pick = ([letter, sound, w, how, english], b) => {
      for (const x of grid.children) x.setAttribute("aria-pressed", String(x === b));
      now.replaceChildren(sd("b", letter), el("div", null, inSindhi() ? null : el("p", null, el("b", null, sound)), el("p", null, link(Lookup.bare(w), sd("span", w)), " ", inSindhi() ? en("bdi", english) : [el("i", null, how), ", " + english])));
    };
    const grid = el("div", { class: "letters", dir: "rtl" }, learn.letters.map(x => { const b = el("button", { type: "button", class: "sd", lang: "sd", "aria-pressed": "false", onclick: () => pick(x, b) }, x[0]); return b; }));
    pick(learn.letters[0], grid.children[0]);
    return [heading(T("Learn Sindhi"), inSindhi() ? null : "#/learn"),
      toTopics(),
      el("div", { class: "bar" }, el("h2", null, T("The alphabet: 52 letters"))), el("p", { class: "note" }, T("Sindhi is written from right to left. Tap a letter to see its sound and a word with it.")), now, grid,
      el("p", { class: "note" }, T("“Breathing in” letters (ٻ ڄ ڏ ڳ) are said while drawing a little air in. Few other languages have them.")),
      byAI()];
  }
  function words(n) {
    const set = learn.sets[n - 1];
    if (!set) return el("div", { class: "card" }, T("This lesson does not exist."), " ", el("a", { href: "#/learn/words" }, T("All lessons")));
    const box = el("div");
    const list = () => box.replaceChildren(el("button", { type: "button", class: "gold", onclick: practise }, icon("cap", 20), T("Practise with cards")),
      el("div", { class: "table" }, set.words.map(([w, how, english]) => el("div", null, sd("b", w), inSindhi() ? null : el("i", null, how), en("span", english)))));
    function practise() {
      const cards = set.words.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]), again = [];
      let known = 0;
      const next = () => {
        const x = cards.shift() || again.shift();
        if (!x) {
          box.replaceChildren(el("div", { class: "card flash" }, el("p", { class: "ans" }, T("Well done!")), el("p", null, T("You know all {0}.", number(set.words.length)))), el("div", { class: "two" }, el("button", { type: "button", onclick: list }, T("Back to the list")), el("button", { type: "button", class: "gold", onclick: practise }, T("Once more"))));
          return;
        }
        const [w, how, english] = x, back = el("div", { hidden: true }, inSindhi() ? en("p", english, "ans") : [sd("p", w, "ans"), el("p", null, el("i", null, how))]);
        const ask = el("button", { type: "button", class: "gold", onclick() { back.hidden = false; row.replaceChildren(el("button", { type: "button", onclick() { again.push(x); next(); } }, T("Show it again")), knew); knew.focus(); } }, T("Show the answer"));
        const knew = el("button", { type: "button", class: "gold", onclick() { known++; next(); } }, T("I knew it")), row = el("div", { class: "two" }, ask);
        box.replaceChildren(el("p", { class: "note", role: "status" }, T("{0} of {1} known", number(known), number(set.words.length))), el("div", { class: "card flash" }, inSindhi() ? sd("b", w) : en("b", english), back), row);
        ask.focus();
      };
      next();
    }
    list();
    return [heading(inSindhi() ? set.sd : set.name, "#/learn/words"), box];
  }

  // ---------- saved and recent words
  async function ready(keys) {                         // what the names of these words need
    if (keys.some(k => k.startsWith("/say/"))) await sayings().catch(() => {});
    if (keys.some(k => !k.startsWith("/") && isSindhi(k))) await sindhi().catch(() => {});
  }
  async function recent(n) {
    const keys = mem.recent.slice(0, n);
    await ready(keys);
    return keys.length ? el("section", null, el("div", { class: "bar" }, el("h2", null, T("Recent words")), el("button", { type: "button", onclick(e) { store.set("recent", []); e.target.closest("section").remove(); } }, T("Clear"))), el("div", { class: "words" }, keys.map(chip))) : null;
  }
  async function saved() {
    await ready(mem.saved);
    const group = (title, keys) => keys.length ? [el("div", { class: "bar" }, el("h2", null, title)), el("div", { class: "words" }, keys.map(chip))] : null;
    const kept = mem.saved.filter(k => k.startsWith("/say/") && (!say || say.all.has(k.slice(5)))), plain = mem.saved.filter(k => !k.startsWith("/"));
    const sindhiOnes = () => group(T("Sindhi words"), plain.filter(isSindhi)), englishOnes = () => group(T("English words"), plain.filter(k => !isSindhi(k)));
    return [heading(T("Saved words")),
      kept.length || plain.length ? [...(inSindhi() ? [sindhiOnes, englishOnes] : [englishOnes, sindhiOnes]).map(f => f()), group(T("Idioms and proverbs"), kept)]
        : el("div", { class: "card" }, el("p", { style: "margin:0" }, T("Nothing saved yet. Tap {0} beside a word or a proverb to keep it here.", el("span", { class: "inline" }, icon("mark", 18))))),
      await recent(20), el("p", { class: "note" }, T("They stay on this device."))];
  }

  // ---------- A to Z
  async function browse(side, letter) {
    const other = (side || (inSindhi() ? "sd" : "en")) === "sd", LETTERS = other ? "آابٻڀتٿٽٺثپجڄچڇحخدڌڏڊڍذرزسشصضطظعغفڦقڪکگڳلمنوهي" : "abcdefghijklmnopqrstuvwxyz", at = letter && LETTERS.includes(letter) ? letter : LETTERS[other ? 1 : 0];
    if (other) await sindhi();
    const all = (other ? (await data("sd/index.json")).words : index.words).filter(w => w[0] === at);
    const sorted = other ? all.sort(new Intl.Collator(["sd", "ar"]).compare) : all.sort();
    const box = el("div", { class: "az" }), more = el("button", { type: "button", class: "wide", onclick: () => add() });
    let n = 0;
    function add() {
      box.append(...sorted.slice(n, n + 150).map(w => other ? el("a", { href: "#" + encodeURIComponent(w) }, sd("b", lookSd.show(w)), en("small", lookSd.gloss(w))) : el("a", { href: "#" + encodeURIComponent(w), lang: "en", dir: "ltr" }, w)));
      n += 150;
      more.hidden = n >= sorted.length;
      more.textContent = T("Show more ({0} left)", number(Math.max(0, sorted.length - n)));
    }
    add();
    return [heading(T(other ? "Sindhi words" : "English words"), "#/explore"),
      el("nav", { class: "abc", "aria-label": T("Letters"), dir: other ? "rtl" : "ltr" }, [...LETTERS].map(c => el("a", { href: `#/browse/${other ? "sd" : "en"}/${encodeURIComponent(c)}`, class: other ? "sd" : null, "aria-current": c === at ? "true" : null }, other ? c : c.toUpperCase()))),
      el("p", { class: "note" }, T("{0} words with {1}", number(sorted.length), other ? sd("b", at) : en("b", at.toUpperCase()))), box, more,
      el("p", { class: "note" }, el("a", { href: "#/browse/" + (other ? "en" : "sd") }, T(other ? "See the English words" : "See the Sindhi words")))];
  }

  return { sayings, lessons, roman, withWord, findSayings, sayingNamed, sayChip, all: { home, explore, proverbs: (side, kind) => proverbs(side || (inSindhi() ? "sd" : "en"), kind), say: one, learn: learning, saved, browse } };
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
      i === ROWS.length - 1 ? [key(T("Space"), T("Space"), () => type(" "), "w3"), key("⌫", T("Delete the last letter"), () => type("back"), "w2"), key(T("Search"), null, () => submit(), "w3 gold")] : null)));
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
