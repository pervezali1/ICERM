// Run with: node --test dictionary/tests/dictionary.test.js
"use strict";
const test = require("node:test"), assert = require("node:assert"), fs = require("node:fs"), path = require("node:path");
const Lookup = require("../lookup.js"), Sound = require("../sound.js"), Spelling = require("../spelling.js");
// ھ and ہ stand only at the end of a Sindhi word (spelling.js); elsewhere they are Urdu letters.
const INSIDE = /[ھہ](?=[\u0620-\u06d3\u06d5])(?![\u064b-\u0652](?![\u0620-\u06d3]))/;
const dir = path.join(__dirname, "..", "data");
const index = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8"));
const entries = {};
const read = f => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")), sayings = read("sayings.json"), learn = read("learn.json"), grammar = read("grammar.json");
for (const f of fs.readdirSync(dir)) if (/^[a-z]\.json$/.test(f)) for (const [w, e] of Object.entries(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")))) {
  assert.strictEqual(Lookup.file(w), f, w);
  entries[w] = e;
}
const look = Lookup.make(index);
const sindhi = e => [...(e.s || []).flatMap(x => x[1]), ...(e.k || []), ...(e.d || []), ...(e.m || []), ...(e.c || [])];

test("every word in the index has an entry, and the other way round", () => {
  assert.strictEqual(index.words.length, new Set(index.words).size);
  assert.deepStrictEqual([...index.words].sort(), Object.keys(entries).sort());
  assert.strictEqual(index.stats.words, index.words.length);
});
test("every entry has clean Sindhi text under a source", () => {
  for (const [w, e] of Object.entries(entries)) {
    const t = sindhi(e);
    assert.ok(t.length, w);
    for (const x of t) {
      assert.match(x, /[\u0620-\u06ff]/, w + ": " + x);
      assert.ok((x.match(/\(/g) || []).length === (x.match(/\)/g) || []).length, w + ": brackets in " + x);
      assert.doesNotMatch(x, /[\u0000-\u001f\ufffd{}\[\]<>]/, w + ": " + x);
      assert.strictEqual(x, x.trim(), w);
    }
  }
});
test("no entry lists the same Sindhi term twice in a source", () => {
  for (const [w, e] of Object.entries(entries)) for (const g of [(e.s || []).flatMap(x => x[1]), e.k || [], e.d || [], e.m || [], e.c || []]) assert.strictEqual(g.length, new Set(g).size, w);
});
test("words a Sindhi reader has checked stand first, as in drafts.txt, without the label", () => {
  const lines = fs.readFileSync(path.join(__dirname, "..", "tools", "drafts.txt"), "utf8").split("\n").filter(l => l.startsWith("+")).map(l => l.slice(1).split("=").map(x => x.trim()));
  assert.ok(lines.length > 1470);
  for (const [w, text] of lines) {
    const e = entries[w], rest = [...(e.s || []).flatMap(x => x[1]), ...(e.k || []), ...(e.m || [])];
    assert.strictEqual((e.c || []).join("، "), Spelling.now(text), w);
    assert.ok(!e.d, w);
    for (const t of e.c) assert.ok(!rest.includes(t), w + ": " + t);
  }
  assert.strictEqual(index.stats.checked, lines.length);
  assert.strictEqual(index.stats.drafts, Object.values(entries).filter(e => e.d).length);
  assert.strictEqual(index.stats.drafts, 0);          // a new draft may come, but not unnoticed
});
test("form and spelling links lead somewhere", () => {
  for (const [w, e] of Object.entries(entries)) if (e.b) assert.ok(entries[e.b], w + " -> " + e.b);
  for (const [f, b] of Object.entries(index.forms)) { assert.ok(!b || entries[b], f + " -> " + b); assert.ok(!entries[f], f); }        // "" says that it is a form of nothing
});
test("everyday words open themselves, and names open no other word", () => {
  for (const w of "don't doesn't didn't isn't aren't wasn't won't wouldn't can't couldn't shouldn't haven't hadn't I'm you're he's she's it's we're they're I've I'll we'll let's that's who's hi yeah ok okay TV wifi basic global selfie media crown crew curry autism terrorist heroin manga cola litre blackout crater inpatient grizzly feelings logo pasta".split(" ")) assert.strictEqual((look.find(w) || {}).word, w.toLowerCase(), w);
  for (const w of ["james", "mary", "kent", "homer", "btc"]) assert.strictEqual(look.find(w), null, w);
  for (const [w, b] of Object.entries({ dont: "don't", "I’m": "i'm", "wi-fi": "wifi", mold: "mould", pajamas: "pyjamas", kinda: "kind of", asses: "ass", years: "year", organise: "organize" })) assert.strictEqual((look.find(w) || {}).word, b, w);
});
test("explanations are short", () => {
  for (const [w, e] of Object.entries(entries)) {
    for (const [pos, defs] of e.e || []) { assert.ok(pos && defs.length, w); for (const [d, x] of defs) { assert.ok(d.length > 1 && d.length < 260, w + ": " + d); assert.ok(!x || x.length <= 110, w); } }
  }
});
test("the 2,000 commonest words all have English, sound and Sindhi", () => {
  for (const w of index.words.slice(0, 2000)) { const e = entries[w]; assert.ok(e.e || e.b, w + " English"); assert.ok(e.p && e.p[0][0] && e.p[0][2], w + " sound"); }
});
test("small words open with their everyday use", () => {
  for (const [w, p] of Object.entries({ i: "pronoun", he: "pronoun", they: "pronoun", at: "preposition", to: "preposition", if: "conjunction", two: "number", will: "verb", this: "determiner" })) assert.strictEqual(entries[w].e[0][0], p, w);
});
test("ordinary words are not capitalised or explained as places, surnames or languages", () => {
  for (const w of ["even", "go", "day", "dog", "human", "common", "gun", "male"]) assert.ok(!entries[w].h, w);
  for (const w of ["forth", "ere", "tranquility", "each other", "as well"]) assert.ok(!entries[w].h && entries[w].e[0][0] !== "name", w);
  for (const [w, h] of Object.entries({ canada: "Canada", english: "English", october: "October", karachi: "Karachi", i: "I" })) assert.strictEqual(entries[w].h, h);
});
test("words with a British everyday sense are not marked old", () => {
  for (const w of ["railway", "favourite", "dustbin"]) assert.ok(!entries[w].o, w);
  assert.match(entries.cheque.e[0][1][0][0], /bank/);
});
test("search finds words, inflected forms and other spellings", () => {
  const cases = { Hope: "hope", " hope. ": "hope", years: "year", went: "went", came: "come", studies: "study", bigger: "big", hoping: "hope", stopped: "stop", organise: "organize", "mother in law": "mother-in-law", "to run": "run", colours: "colour", boxes: "box", happiest: "happy" };
  for (const [q, want] of Object.entries(cases)) assert.strictEqual((look.find(q) || {}).word, want, q);
  assert.strictEqual(look.find("zzzz"), null);
  assert.strictEqual(look.find("constructor2"), null);
  assert.strictEqual(look.find(""), null);
});
test("suggestions put the exact word and common words first", () => {
  assert.strictEqual(look.starts("he", 8)[0], "he");
  assert.strictEqual(look.starts("beaut", 8)[0], "beautiful");
  assert.ok(look.starts("hop", 8).includes("hope"));
  assert.strictEqual(look.starts("", 8).length, 0);
});
test("misspellings lead to the right word", () => {
  for (const [q, w] of Object.entries({ beautifull: "beautiful", recieve: "receive", freind: "friend", definately: "definitely", goverment: "government", tommorow: "tomorrow", scool: "school" })) assert.ok(look.near(q, 6).includes(w), q + ": " + look.near(q, 6));
});
test("pronunciations use only the known signs, and words said in two ways carry a label", () => {
  const US = /^\/(?:[aäāeēiīōôbdfghjklmnprstvwyzə ]|oi|ou|o[\u035e\u035d]o|T\u035fH|[CSTZK]H|NG|\(h\)w|[ˈˌ](?=[^/ ]))+\/$/;
  for (const [w, e] of Object.entries(entries)) {
    assert.ok(!e.i, w);
    for (const [us, ipa, uk, label] of e.p || []) {
      assert.ok(us || uk, w);
      if (us) assert.match(us, US, w);
      for (const x of [ipa, uk]) if (x) { assert.match(x, /^\/[^/]+\/$/, w); assert.doesNotMatch(x, /[AIOQWYʤʧᵊᵻɹ]|\/-|-\//, w + " " + x); }
      if (e.p.length > 1) assert.ok(label, w);
    }
  }
});
test("a sample of pronunciations is in the style of Google's dictionary", () => {
  const want = { hope: "hōp", water: "ˈwôdər", better: "ˈbedər", computer: "kəmˈpyo\u035eodər", think: "THiNGk", this: "T\u035fHis", button: "ˈbətn", little: "ˈlidl", school: "sko\u035eol", book: "bo\u035dok", church: "CHərCH", vision: "ˈviZHən",
    father: "ˈfäT\u035fHər", house: "hous", boy: "boi", what: "(h)wət", about: "əˈbout", river: "ˈrivər", learn: "lərn", important: "imˈpôrtnt", situation: "ˌsiCHəˈwāSHən", language: "ˈlaNGgwij" };
  for (const [w, s] of Object.entries(want)) assert.strictEqual(entries[w].p[0][0], "/" + s + "/", w);
  assert.deepStrictEqual(entries.record.p.map(x => [x[0], x[3]]), [["/ˈrekərd/", "noun, adjective"], ["/rəˈkôrd/", "verb"]]);
});
test("every word marked as recorded has its clips, and no clip is left over", () => {
  const clips = new Set(), root = path.join(dir, "..");
  for (const r of ["us", "uk"]) for (const l of fs.readdirSync(path.join(root, "audio", r))) for (const f of fs.readdirSync(path.join(root, "audio", r, l))) clips.add(`audio/${r}/${l}/${f}`);
  let n = 0;
  for (const [w, e] of Object.entries(entries)) if (e.a) e.p.forEach((_, i) => { for (const r of ["us", "uk"]) { assert.ok(clips.delete(decodeURIComponent(Sound.file(w, r, i))), w); n++; } });
  for (const x of sayings.en) for (const r of ["us", "uk"]) assert.ok(clips.delete(`audio/${r}/sayings/${x.id}.mp3`), x.id);
  for (const l of grammar) for (const p of l.parts) for (const x of p.body) if (x[0] === "ex" || x[0] === "pair") for (const name of x[0] === "ex" ? [x[3]] : x.slice(5, 7)) for (const r of ["us", "uk"]) assert.ok(clips.delete(`audio/${r}/grammar/${name}.mp3`), name);
  assert.deepStrictEqual([...clips], []);
  assert.ok(n > 17000, n);
});
test("the packs for offline use hold the same clips", () => {
  const audio = path.join(dir, "..", "audio"), list = JSON.parse(fs.readFileSync(path.join(audio, "packs", "list.json"), "utf8"));
  assert.deepStrictEqual(Object.keys(list), ["us", "uk"]);
  for (const [region, packs] of Object.entries(list)) {
    assert.deepStrictEqual(packs.map(p => p[0]), fs.readdirSync(path.join(audio, region)).sort());
    for (const [letter, size, mark] of packs) {
      const pack = fs.readFileSync(path.join(audio, "packs", `${region}-${letter}.pack`)), n = pack.readUInt32LE(0), index = JSON.parse(pack.subarray(4, 4 + n).toString());
      assert.strictEqual(pack.length, size);
      assert.strictEqual(require("node:crypto").createHash("sha256").update(pack).digest("hex").slice(0, 8), mark);
      const files = fs.readdirSync(path.join(audio, region, letter));
      assert.strictEqual(Object.keys(index).length, files.length);
      for (const f of files) { const [at, len] = index[f.slice(0, -4)]; assert.ok(fs.readFileSync(path.join(audio, region, letter, f)).equals(pack.subarray(4 + n + at, 4 + n + at + len)), f); }
    }
  }
});
test("the service worker saves every file of the page", () => {
  const root = path.join(dir, ".."), sw = fs.readFileSync(path.join(root, "sw.js"), "utf8"), page = JSON.parse(/const PAGE = (\[.*?\]);/.exec(sw)[1]);
  for (const f of page) assert.ok(fs.existsSync(path.join(root, f)), f);
  const letters = /const SINDHI = "([^"]+)"/.exec(sw)[1].split(" ").map(c => c + ".json");
  assert.deepStrictEqual([...letters, "index.json"].sort(), fs.readdirSync(path.join(dir, "sd")).sort());
  for (const [, f] of fs.readFileSync(path.join(root, "index.html"), "utf8").matchAll(/<script src="([^"]+)"/g)) assert.ok(page.includes(f), f);
});
test("help for the signs, and the choice of a device voice", () => {
  assert.deepStrictEqual(Sound.signs("/ˈfäT\u035fHər/").map(x => x[0]), ["ä", "ə", "T\u035fH"]);
  assert.deepStrictEqual(Sound.signs("/ˈbyo\u035eodəfəl/").map(x => x[0]), ["o\u035eo", "ə"]);
  const mac = ["Albert", "Bells", "Daniel", "Fred", "Samantha"].map(name => ({ name, lang: name === "Daniel" ? "en-GB" : "en-US", localService: true })), google = { name: "Google US English", lang: "en-US", localService: false };
  assert.strictEqual(Sound.voiceFor(mac, "en-US", true).name, "Samantha");
  assert.strictEqual(Sound.voiceFor(mac, "en-GB", true).name, "Daniel");
  assert.strictEqual(Sound.voiceFor([mac[0], google], "en-US", true).name, "Google US English");
  assert.strictEqual(Sound.voiceFor([mac[0], google], "en-US", false).name, "Albert");
  assert.strictEqual(Sound.voiceFor([], "en-US", true), null);
});
// ---------- Sindhi to English
const sdIndex = read("sd/index.json"), sdEntries = {}, lookSd = Lookup.makeSindhi(sdIndex);
for (const f of fs.readdirSync(path.join(dir, "sd"))) if (f !== "index.json") for (const [w, e] of Object.entries(read("sd/" + f))) { assert.strictEqual(Lookup.fileSindhi(w), "sd/" + f, w); sdEntries[w] = e; }

test("every Sindhi word in the index has an entry with English, under the spelling the search uses", () => {
  assert.deepStrictEqual([...sdIndex.words].sort(), Object.keys(sdEntries).sort());
  assert.strictEqual(sdIndex.words.length, sdIndex.gloss.length);
  assert.strictEqual(sdIndex.stats.words, sdIndex.words.length);
  for (const [w, e] of Object.entries(sdEntries)) {
    assert.strictEqual(Lookup.bare(w), w);
    assert.ok((e.n || []).length || (e.o || []).length, w);
    for (const n of e.n || []) assert.ok(entries[n], w + " -> " + n);
    for (const [mark, pos, defs] of e.o || []) { assert.ok(!mark || Lookup.bare(mark) === w, w + " " + mark); assert.strictEqual(typeof pos, "string"); for (const d of defs) { assert.match(d, /[A-Za-z]{2}/, w); assert.doesNotMatch(d, /[\u0900-\u097f<>{}]/, w + ": " + d); assert.ok(d.length < 280, w); } }
    if (e.h) assert.strictEqual(Lookup.bare(e.h), w);
  }
});
test("common Sindhi words give the right English first", () => {
  const want = { "محبت": "love", "پاڻي": "water", "ڪتاب": "book", "اسڪول": "school", "ڪن": "ear", "دل": "heart", "ماءُ": "mother", "پيءُ": "father", "گاڏي": "car", "اميد": "hope", "وڻ": "tree", "۾": "in" };
  for (const [w, n] of Object.entries(want)) assert.strictEqual(sdEntries[lookSd.find(w).word].n[0], n, w);
});
test("Sindhi search takes other keyboards, vowel marks and inflected forms", () => {
  const cases = { "مُحبت": "محبت", "كتاب": "ڪتاب", "ھوا": "هوا", "اسکول": "اسڪول", "گهوڙن": "گهوڙو", "ڪتابن": "ڪتاب", "زندگيءَ": "زندگي", "وڃي": "وڃڻ", "لکندو": "لکڻ", "  دل؟ ": "دل" };
  for (const [q, w] of Object.entries(cases)) assert.strictEqual((lookSd.find(q) || {}).word, w, q);
  assert.strictEqual(lookSd.find("ڱڱڱڱ"), null);
  assert.strictEqual(lookSd.find("hope"), null);
  assert.strictEqual(lookSd.show("ماء"), "ماءُ");
  assert.ok(lookSd.starts("محب", 8).slice(0, 2).includes("محبت"));
  assert.ok(lookSd.near("محببت", 6).includes("محبت"));
  assert.ok(lookSd.twins("کتاب").includes("ڪتاب"));
});
test("a final ه is written as a Sindhi reader wants it, everywhere, and the old spelling is still found", () => {
  const pairs = { "ڳالهه": "ڳالھ", "ويساهه": "ويساھ", "پنجاهه": "پنجاھ", "ساهه": "ساھ", "راهه": "راھ", "شاهه": "شاھ", "به": "بہ", "نه": "نہ", "ته": "تہ",
    "بادشاه": "بادشاھ", "ڏوهه": "ڏوھ", "گڏهُه": "گڏھُ", "شاهُ": "شاھُ", "ڪونه": "ڪونہ", "زندهه": "زنده", "تهه": "تھ", "هميشه": "هميشه", "ماڻهو": "ماڻهو", "الله": "الله", "هه": "هه" };
  for (const [a, b] of Object.entries(pairs)) {
    assert.strictEqual(Spelling.now(a), b);
    assert.strictEqual(Spelling.now(b), b);
    assert.strictEqual(Spelling.now(Spelling.old(b)), b);
  }
  assert.strictEqual(Spelling.now("لڳ ڀڳ پنجاهه سال، پر اڄ به!"), "لڳ ڀڳ پنجاھ سال، پر اڄ بہ!");
  for (const q of ["ڳالهه", "ڳالھ", "ڳاله", "ڳالہہ", "ڳالهيون"]) assert.strictEqual(lookSd.find(q).word, "ڳالھ", q);
  for (const q of ["نه", "نہ", "نھ"]) assert.strictEqual(lookSd.find(q).word, "نہ", q);
  for (const q of ["بادشاه", "بادشاهه", "بادشاھ"]) assert.strictEqual(lookSd.find(q).word, "بادشاھ", q);
  assert.strictEqual(lookSd.starts("ڳاله", 1)[0], "ڳالھ");
  assert.strictEqual(lookSd.starts("شاه", 9).some(w => w.startsWith("شاه")), true);          // the beginning of شاهوڪار too
  // tools/spelling.py wrote the data, and spelling.js finds nothing left to change
  const look = (x, f) => { if (typeof x === "string") assert.strictEqual(Spelling.now(x), x, f); else if (x && typeof x === "object") for (const [k, v] of Object.entries(x)) if (!["id", "l"].includes(k)) look(v, f); };
  for (const [w, e] of Object.entries(entries)) look(e, w);
  for (const [w, e] of Object.entries(sdEntries)) look([w, e], w);
  look([sayings, learn, grammar, lists.say, sdIndex.gloss, Object.entries(sdIndex.usual), Object.entries(require("../text.js"))], "lists");
  look(fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8"), "index.html");
});
test("a Sindhi meaning that is a link leads to its entry, and the letters are Sindhi ones", () => {
  let all = 0, links = 0, dead = [];
  for (const [w, e] of Object.entries(entries)) for (const t of sindhi(e)) {
    all++;
    assert.doesNotMatch(t, /[ٹڈڑےۂیۇڎٴ]/, w + ": " + t);
    assert.doesNotMatch(t, INSIDE, w + ": " + t);
    const to = Lookup.target(t);
    if (!to) continue;                               // a long explanation is plain text
    links++;
    if (!lookSd.find(to)) dead.push(w + ": " + t);
  }
  assert.ok(links / all > 0.9, links / all);
  assert.deepStrictEqual(dead.slice(0, 20), []);
});

// ---------- idioms, proverbs and lessons
test("sayings are complete, and those alike point to each other", () => {
  assert.ok(sayings.en.length > 400 && sayings.sd.length > 180);
  const ids = new Map([...sayings.en, ...sayings.sd].map(x => [x.id, x]));
  assert.strictEqual(ids.size, sayings.en.length + sayings.sd.length);
  for (const x of sayings.en) { assert.match(x.id, /^[a-z0-9-]+$/); assert.match(x.s, /[\u0620-\u06ff]/, x.t); assert.doesNotMatch(x.s, /[A-Za-z]/, x.t); assert.ok(x.e && x.x && "ips".includes(x.k), x.t); for (const l of x.l || []) assert.strictEqual(ids.get(l).l, x.id); }
  for (const x of sayings.sd) { assert.ok(isNaN(x.t) && x.w && x.e && "ip".includes(x.k), x.t); if (x.l && x.l[0] !== "=") assert.ok(ids.get(x.l).l.includes(x.id), x.t); }
});
test("the English sayings come in three kinds, the slang in the order of the alphabet", () => {
  const kinds = { i: 370, p: 175, s: 100 }, name = x => x.t.toLowerCase();
  for (const [k, least] of Object.entries(kinds)) { const l = sayings.en.filter(x => x.k === k); assert.ok(l.length >= least, k); if (k === "s") assert.deepStrictEqual(l.map(name), l.map(name).sort()); }
});
test("the lessons have all 52 letters, and their words are in the dictionary", () => {
  assert.strictEqual(new Set(learn.letters.map(x => x[0])).size, 52);
  assert.ok(learn.days.length >= 60);
  for (const x of learn.letters) assert.ok(lookSd.find(x[2]), x[2]);
  for (const [w, how, english, line] of learn.days) { assert.ok(lookSd.find(w), w); assert.match(how, /^[a-z]+$/); assert.ok(english && line, w); }
  // "is playing" is ڪن پيا; ڪن ٿا would be "play"
  for (const [, , , line, english] of learn.days) if (/ (is|are) \w+ing\b/.test(english)) assert.doesNotMatch(line, / (ٿو|ٿي|ٿا|ٿيون)\.$/, english);
});
test("the grammar lessons are complete, and their links lead somewhere", () => {
  assert.deepStrictEqual(grammar.map(l => l.id), ["parts-of-speech", "tenses", "active-passive", "conditionals", "direct-indirect"]);
  assert.strictEqual(grammar[1].parts.length, 13);
  for (const l of grammar) {
    const parts = new Set(l.parts.map(p => p.id)), kinds = new Set(["text", "use", "table", "form", "with", "yes", "no", "ask", "ex", "pair", "not", "versus", "tip", "time", "words"]);
    assert.strictEqual(parts.size, l.parts.length);
    assert.ok(![...parts].some(p => p.startsWith("level-")) && !["sindhi"].includes(l.id) && isNaN(l.id));
    for (const p of [l, ...l.parts]) {
      assert.ok(p.name && p.line && p.body.length, p.id);
      for (const x of p.body) {
        assert.ok(kinds.has(x[0]), x[0]);
        if (x[0] === "pair") assert.strictEqual(l.names.length, 2);
        if (x[0] === "table") for (const c of x[2].flat()) { const to = c.split(" >")[1]; if (to) assert.ok(parts.has(to), to); }
        if (x[0] === "words") for (const [, to] of x[1]) assert.ok(parts.has(to), to);
        if (x[0] === "time") for (const [, from, to] of x[1]) assert.ok(from >= 0 && to >= from && to <= 100, p.id);
        if (x[0] === "ex") assert.ok(x[4], `no reason for: ${x[1]}`);
      }
    }
    for (const p of l.parts) assert.ok(p.body.some(x => ["ex", "pair", "table"].includes(x[0])), p.id);
  }
});
test("every lesson has five levels of eight questions, each with one right answer and a reason", () => {
  const seen = new Set();
  for (const l of grammar) {
    assert.deepStrictEqual(l.levels.map(v => v.ask.length), [8, 8, 8, 8, 8], l.id);
    for (const [kind, q, ...rest] of l.levels.flatMap(v => v.ask)) {
      const why = rest.pop(), key = l.id + kind + q;
      assert.ok(why && !seen.has(key), key);
      seen.add(key);
      if (kind === "pick") assert.ok(rest.length >= 2 && new Set(rest).size === rest.length, q);
      else if (kind === "order") for (const other of q) assert.deepStrictEqual(other.split(" ").sort(), q[0].split(" ").sort());
      else { assert.strictEqual(kind, "fix"); assert.strictEqual(q.split("*").length, 3, q); assert.ok(rest[0] && rest[0] !== q.split("*")[1], q); }
    }
  }
});
if (process.env.FORMS) test("the page and the build script agree on every inflected form", () => {
  const all = JSON.parse(fs.readFileSync(process.env.FORMS, "utf8"));
  let n = 0;
  for (const [f, b] of Object.entries(all)) { assert.strictEqual((look.find(f) || {}).word, b, f); n++; }
  assert.ok(n > 30000);
});

test("every label of the app has its Sindhi", () => {
  const file = f => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
  const SINDHI = require("../text.js"), page = file("index.html"), used = new Set();
  for (const f of ["ui.js", "grammar.js", "pages.js", "packs.js", "translate.js", "app.js", "offline.js"]) {
    const code = file(f);
    for (const m of code.matchAll(/\bT\(((?:[^()"]|\([^()]*\))*?)"((?:[^"\\]|\\.)*)"(?:\s*:\s*[^"()]*"((?:[^"\\]|\\.)*)")?/g)) for (const t of [m[2], m[3]]) if (t) used.add(JSON.parse(`"${t}"`));
  }
  for (const m of file("grammar.js").matchAll(/"([A-Z][^"]* [^"]*[.?!])"/g)) used.add(m[1]);      // chosen before they reach T()
  for (const f of ["translate.js", "packs.js"]) for (const m of file(f).matchAll(/\bsay\("([^"]+)"\)|draft\("([^"]+)"\)|note = .*?"([^"]{9,})" : .*?"([^"]{9,})" : "([^"]{9,})"/g)) m.slice(1).filter(t => t && / /.test(t)).forEach(t => used.add(t));
  for (const m of page.matchAll(/data-ta?="([^"]*)"/g)) used.add(m[1]);
  assert.ok(used.size > 110, `${used.size} labels found`);
  for (const t of used) if (/[a-z]{3}/i.test(t) && !["en", "sd"].includes(t)) assert.ok(SINDHI[t], `no Sindhi for: ${t}`);
  const holes = t => (t.match(/\{\d\}/g) || []).sort().join();
  for (const [english, sindhi] of Object.entries(SINDHI)) {
    assert.equal(holes(english), holes(sindhi), english);
    assert.match(sindhi, /[\u0600-\u06ff]/, english);
    assert.doesNotMatch(sindhi, /[\u06a9](?=[\u0600-\u06ff]*)\u0647\u06d2|[\u06cc\u06d2]/, `Urdu letters in: ${sindhi}`);
    assert.doesNotMatch(sindhi, INSIDE, english);
  }
});

// ---------- the translator
const Text = require("../translate-text.js"), lists = read("translate.json"), names = Text.ready(lists);
test("a text is cut into sentences, and short forms and numbers stay whole", () => {
  const cut = t => Text.sentences(t).map(x => x[0]);
  assert.deepStrictEqual(cut("Dr. Khan is here. He came at 3.5 km/h! Why? I don't know"), ["Dr. Khan is here.", "He came at 3.5 km/h!", "Why?", "I don't know"]);
  assert.deepStrictEqual(Text.sentences("One.\n\nTwo lines\nhere."), [["One.", "\n\n"], ["Two lines", "\n"], ["here.", ""]]);
  const long = Text.sentences("word ".repeat(300));
  assert.ok(long.length > 3 && long.every(([t]) => t.split(" ").length <= 90));
  assert.strictEqual(long.map(x => x.join("")).join("").trim(), "word ".repeat(300).trim());
  assert.deepStrictEqual(cut("  \n "), []);
});
test("the sentences of a paragraph are read together, in parts of about the same length", () => {
  const parts = t => Text.paragraphs(t).map(p => Text.together(p).map(x => x[2].length));
  assert.deepStrictEqual(parts("He is ill. He has a fever.\nCall me."), [[2], [1]]);
  assert.deepStrictEqual(parts("One is here. Two is here. Three is here. Four is here. Five is here. Six is here."), [[3, 3]]);
  assert.deepStrictEqual(parts('He said, "One is here. Two is here. Three is here. Four is here." Five is here. Six is here.'), [[4, 2]]);       // not in the middle of his words
  const long = Text.together(Text.sentences("This is a sentence of exactly nine words here now. ".repeat(40)));
  assert.ok(long.every(x => x[2].length <= 7 && x[0] === x[2].join(" ")), JSON.stringify(long.map(x => x[2].length)));
  assert.strictEqual(long.reduce((n, x) => n + x[2].length, 0), 40);
  const { a, b } = { a: "“Come in. Sit down.", b: "I am here.” He smiled." };                                                                    // words that go on in the next part
  assert.strictEqual(Text.sindhi('" اندر اچو ۔ ويهو ۔', [], a, lists), "”اندر اچو. ويهو.");
  assert.strictEqual(Text.sindhi('مان هتي آهيان ۔ " هو مرڪيو ۔', [], b, lists), "مان هتي آهيان.“ هو مرڪيو.");
});
test("the paragraphs of a Sindhi reader come back word for word, and the translator learnt from clean Sindhi", () => {
  const [whole, alone] = fs.readFileSync(path.join(__dirname, "../tools/paragraphs.txt"), "utf8").replace(/^#.*\n/gm, "").split("== sentences\n"), paragraphs = whole.trim().split(/\n\s*\n/).map(p => p.split("\n").map(l => l.split(" | ")));
  for (const p of paragraphs.slice(0, 8)) {
    const key = Text.key(p.map(l => l[0]).join(" "));
    assert.strictEqual(lists.say[key], Spelling.now(p.map(l => l[1]).join(" ")));
    assert.ok(lists.checked.includes(key));
  }
  const lines = [...paragraphs.flat(), ...alone.trim().split("\n").map(l => l.split(" | "))];
  assert.ok(lines.length > 1000);
  for (const l of lines) { assert.strictEqual(l.length, 2, l.join()); assert.match(l[1], /^[\u0600-\u06ff ،؟!.”“\d]+$/, l[1]); assert.doesNotMatch(l[1], /[\u06cc\u06d2\u06c1\u06be\u0643]/, l[1]); if (/[.?!]["”]?$/.test(l[0])) assert.match(l[1], /[.؟!]“?$/); }
});
test("clock times and days follow the English, she does what a woman does, and quotation marks come in pairs", () => {
  for (const [english, model, want] of [
    ["I get up at six o'clock.", "مان ڏهين وڳي اٿندو آهيان ۔", "مان ڇهين وڳي اٿندو آهيان."],
    ["We start work at nine and finish at five.", "اسين نون وڳي ڪم شروع ڪندا آهيون ۽ پنجين بجي پورو ڪندا آهيون ۔", "اسين نائين وڳي ڪم شروع ڪندا آهيون ۽ پنجين وڳي پورو ڪندا آهيون."],
    ["He came at half past three.", "هو ساڍي ٽين وڳي آيو ۔", "هو ساڍي ٽين وڳي آيو."],
    ["At one time ten people lived here.", "هڪ وقت هتي ڏهه ماڻهو رهندا هئا ۔", "هڪ وقت هتي ڏهه ماڻهو رهندا هئا."],
    ["Rain fell on Tuesday.", "اربع ڏينهن مينهن وٺو ۔", "اڱاري ڏينهن مينهن وٺو."],
    ["Tuesday was hot.", "اڱارو گرم هو ۔", "اڱارو گرم هو."],
    ["She looks at the floor and says nothing.", "هوءَ پٽ ڏانهن ڏسندو آهي ۽ ڪجهه به نه چوندو آهي ۔", "هوءَ پٽ ڏانهن ڏسندي آهي ۽ ڪجهه به نه چوندي آهي."],
    ["She works and her brother sleeps.", "هوءَ ڪم ڪندي آهي ۽ سندس ڀاءُ سمهندو آهي ۔", "هوءَ ڪم ڪندي آهي ۽ سندس ڀاءُ سمهندو آهي."],
    ["In the evening he sits under a tree and tells us stories.", "شام جو هو وڻ هيٺ ويهي اسان کي ڳالهيون ٻڌائيندي آهي ۔", "شام جو هو وڻ هيٺ ويهي اسان کي ڳالهيون ٻڌائيندو آهي."],
    ["He was tired and his wife was cooking.", "هو ٿڪل هو ۽ سندس زال رڌي رهي هئي ۔", "هو ٿڪل هو ۽ سندس زال رڌي رهي هئي."],
    ['I replied, "I am here. I am late." She was quiet.', 'مون وراڻيو ، " مان هتي آهيان ۔ " مون کي دير ٿي وئي ۔ " هوءَ چپ رهي ۔', "مون وراڻيو، ”مان هتي آهيان. مون کي دير ٿي وئي.“ هوءَ چپ رهي."],
    ["The boys are here. My son is not.", "ڇوڪرا هتي آهن ۔ منهنجو پٽ ناهي ۔", "ڇوڪرا هتي آهن. منهنجو پٽ ناهي."]
  ]) assert.strictEqual(Text.sindhi(model, [], english, lists), want);
});
test("English is written for the model as it was taught", () => {
  for (const [t, want] of [["I don't know, Mr. Khan.", "I don 't know , Mr. Khan ."], ["He said, “Come here.”", 'He said , " Come here . "'], ["It costs 1,500.50 (about $5).", "It costs 1,500.50 ( about $ 5 ) ."], ["Wait... what?", "Wait ... what ?"], ["Ali’s 2 books", "Ali 's 2 books"]]) assert.strictEqual(Text.plain(t), want);
});
test("the words by topic each have a heading, and are in the dictionary wherever their English is", () => {
  assert.ok(learn.sets.length >= 48 && learn.sets.reduce((n, s) => n + s.words.length, 0) >= 800);
  assert.deepStrictEqual([...new Set(learn.sets.map(s => s.g))], learn.groups.map((_, i) => i));
  assert.strictEqual(new Set(learn.sets.map(s => s.name)).size, learn.sets.length);
  assert.strictEqual(new Set(learn.sets.map(s => s.sd)).size, learn.sets.length);
  for (const s of learn.sets) {
    assert.ok(s.words.length >= 10 && s.words.length <= 25, s.name);
    for (const at of [0, 2]) assert.strictEqual(new Set(s.words.map(x => x[at])).size, s.words.length, s.name + " says something twice");
    for (const [w, how, english] of s.words) {
      assert.match(w, /^[\u0600-\u06ff ،؟!]+$/, w); assert.match(how, /^[A-Za-z ,?!-]+$/, w); assert.match(english, /^[A-Za-z0-9 ,.?!'-]+$/, w);
      if (!s.t && english.split(", ").some(e => entries[e])) assert.ok(lookSd.find(w), w);
    }
  }
});
test("words are split into pieces in the order of learning", () => {
  const cut = Text.splitter([["he", 10], ["▁t", 11], ["▁the", 12], ["re", 13], ["r", 14], ["e", 15], ["▁", 16]]);
  assert.deepStrictEqual(cut("the there"), [12, 12, 13]);
  assert.deepStrictEqual(cut("q"), [16, 3]);
});
test("names, addresses and times go round the model and come back", () => {
  const back = (t, raw) => { const { text, kept } = Text.hide(t, names); return [text, Text.sindhi(raw, kept, t, names)]; };
  assert.deepStrictEqual(back("I live in Larkana.", "مان <ID1 ۾ رهان ٿو۔"), ["I live in <ID1>.", "مان لاڙڪاڻي ۾ رهان ٿو."]);
  assert.deepStrictEqual(back("Larkana is big.", "< ID1 > وڏو آهي."), ["<ID1> is big.", "لاڙڪاڻو وڏو آهي."]);
  assert.deepStrictEqual(back("Come at 8:30 pm.", "<ID1> تي اچو."), ["Come at <ID1>.", "رات جو 8:30 وڳي اچو."]);
  assert.deepStrictEqual(back("At 9 a.m. we start.", "<ID1> شروع ڪنداسين."), ["At <ID1> we start.", "صبح جو 9 وڳي شروع ڪنداسين."]);
  assert.deepStrictEqual(back("Write to info@example.com", "<ID1> کي لکو."), ["Write to <ID1>", "info@example.com کي لکو"]);
  assert.ok(Text.whole("مان <ID1", [1]) && !Text.whole("مان ڪراچي", [1]));
});
test("the model's spelling is put right", () => {
  const right = (raw, t) => Text.sindhi(raw, [], t, names);
  assert.strictEqual(right("ہوء اسڪول ویندی آهی ۔", "She goes to school."), "هوءَ اسڪول ويندي آهي.");
  assert.strictEqual(right("ڇا توهان ٺيڪ آهيو ?", "Are you all right?"), "ڇا توهان ٺيڪ آهيو؟");
  assert.strictEqual(right("مان پنج بجي ايندس", "I will come at five"), "مان پنجين وڳي ايندس");
  assert.strictEqual(right("در کلي سگهو ٿا؟", "Can you open the window?"), "دري کولي سگهو ٿا؟");
  assert.strictEqual(right("در بند ڪريو.", "Close the door."), "در بند ڪريو.");
});
test("I wanted to go is مان وڃڻ چاهيان پيو", () => {
  const right = (raw, t) => Text.sindhi(raw, [], t, lists);
  assert.strictEqual(Text.hide("I wanted to go, and I really wanted to stay.", names).text, "I wish to go, and I really wish to stay.");
  assert.strictEqual(Text.hide("She wanted to go. I wanted to.", names).text, "She wanted to go. I wanted to.");
  for (const raw of ["مون کي وڃڻو آهي.", "مان وڃڻ ٿو گهران.", "مان وڃڻ گهران ٿو."]) assert.strictEqual(right(raw, "I wanted to go."), "مان وڃڻ چاهيان پيو.");      // a Sindhi reader's own words
  assert.strictEqual(right("گهر وڃڻو آهي، پر مون کي ڪم ڪرڻو هو.", "I wanted to go home, but I had to work."), "مان گهر وڃڻ چاهيان پيو، پر مون کي ڪم ڪرڻو هو.");
  assert.strictEqual(right("مون کي وڃڻو آهي.", "I have to go."), "مون کي وڃڻو آهي.");
});
test("what is going on now is no habit", () => {
  const right = (raw, t) => Text.sindhi(raw, [], t, lists);
  for (const [t, raw, now] of [
    ["I am reading a book.", "مان هڪ ڪتاب پڙهندو آهيان.", "مان هڪ ڪتاب پڙهي رهيو آهيان."],
    ["The birds are flying.", "پکي اڏامندا آهن.", "پکي اڏامي رهيا آهن."],
    ["We are going home.", "اسين گهر ويندا آهيون.", "اسين گهر وڃي رهيا آهيون."],
    ["She was singing.", "هوءَ گايندي هئي.", "هوءَ ڳائي رهي هئي."],
    ["The women are talking.", "عورتون ڳالهيون ڪن ٿيون.", "عورتون ڳالهيون ڪن پيون."],
    ["I am going to school.", "مان اسڪول وڃان ٿو.", "مان اسڪول وڃان پيو."],
    ["It's raining.", "برسات پوي ٿي.", "برسات پئي پوي."],
    ["She is not coming.", "هوءَ نٿي اچي.", "هوءَ نه پئي اچي."],
    ["What is he saying?", "هو ڇا ٿو چوي؟", "هو ڇا پيو چوي؟"],
    ["He is watching TV and she is reading the newspaper.", "هو ٽي وي ڏسي رهيو آهي ۽ هوءَ اخبار پڙهندي آهي.", "هو ٽي وي ڏسي رهيو آهي ۽ هوءَ اخبار پڙهي رهي آهي."],
    ["I was reading.", "مان پڙهائي رهيو هوس.", "مان پڙهي رهيو هوس."],
  ]) assert.strictEqual(right(raw, t), now, t);
  for (const [t, raw] of [
    ["I read a book every day.", "مان روز هڪ ڪتاب پڙهندو آهيان."],
    ["He is always complaining.", "هو سدائين شڪايت ڪندو آهي."],
    ["The film is boring.", "فلم بور ڪندي آهي."],
    ["I am going to buy a car.", "مان ڪار خريد ڪندو آهيان."],
    ["He is a king who lives here.", "هو بادشاهه آهي جيڪو هتي رهندو آهي."],
    ["The boy is waiting for silver.", "ڇوڪرو چاندي جي انتظار ۾ آهي."],
    ["I am reading a book that he likes.", "مان هڪ ڪتاب پڙهندو آهيان جيڪو هو پسند ڪندو آهي."],       // two habits, one of them going on: left alone
  ]) assert.strictEqual(right(raw, t), raw, t);
});
test("very long words and sentences reach the model in pieces that it can read", () => {
  assert.strictEqual(Text.hide("I saw " + "x".repeat(300) + " today.", names).text, "I saw <ID1> today.");
  const t = Array(60).fill("internationalisation").join(" ") + ".", parts = Text.sentences(t).map(x => x[0]);
  assert.strictEqual(parts.join(" "), t);
  assert.ok(parts.length > 1 && parts.every(x => x.length <= 700));
});
test("whoever is copied takes جي, and نقل is feminine", () => {
  const right = (raw, t) => Text.sindhi(raw, [], t, lists);
  assert.strictEqual(right("هو مون کي نقل ڪري رهيو آهي.", "He is copying me."), "هو منهنجي نقل ڪري رهيو آهي.");   // a Sindhi reader's own sentence
  assert.strictEqual(right("مان توکي نقل ڪندس.", "I will copy you."), "مان تنهنجي نقل ڪندس.");
  assert.strictEqual(right("هن هن کي نقل ڪيو هو.", "She had copied him."), "هن هن جي نقل ڪئي هئي.");
  for (const [t, e] of [["مون کي نقل ڪري ڏيو.", "Copy it for me."], ["مون کي نقل موڪليو.", "Send me a copy."], ["خط کي نقل ڪيو ويو.", "The letter was copied."]]) assert.strictEqual(right(t, e), t);
});
test("a Sindhi reader's own sentences are kept, and how something is going now is پيو هلي", () => {
  const right = (raw, t) => Text.sindhi(raw, [], t, lists);
  for (const t of ["How is everything going on?", "How’s everything going?"]) assert.strictEqual(lists.say[Text.key(t)], "سڀ ڪجھ ڪيئن پيو هلي؟");   // a Sindhi reader's own sentence
  assert.deepStrictEqual(lists.checked.filter(k => !lists.say[k] || Text.key(k) !== k), []);
  assert.ok(lists.checked.includes(Text.key("I wanted to come, but I got some urgent work.")) && !lists.checked.includes("hello"));
  assert.strictEqual(right("توهان جو ڪم ڪيئن هلندو آهي؟", "How is your work going?"), "توهان جو ڪم ڪيئن پيو هلي؟");
  assert.strictEqual(right("هي گاڏي ڪيئن هلندي آهي؟", "How does this car run?"), "هي گاڏي ڪيئن هلندي آهي؟");
});
test("in order to is جي لاءِ, as a Sindhi reader wrote, and a plain to stays as it is", () => {
  const right = (raw, t) => Text.sindhi(raw, [], t, lists);
  assert.deepStrictEqual(entries["in order to"].c, ["جي لاءِ"]);
  assert.strictEqual(lists.say[Text.key("In order to")], "جي لاءِ");
  assert.strictEqual(right("سکڻ لاءِ", "in order to learn"), "سکڻ جي لاءِ");
  assert.strictEqual(right("سکڻ جي لاءِ", "in order to learn"), "سکڻ جي لاءِ");
  assert.strictEqual(right("مان ماني وٺڻ لاءِ دڪان تي ويس.", "I went to the shop to buy bread."), "مان ماني وٺڻ لاءِ دڪان تي ويس.");
});
test("numbers, names and the family are those of the English, and the Sindhi with fewest doubts can be told", () => {
  const right = (raw, t) => Text.sindhi(raw, [], t, names), doubts = (raw, t) => Text.doubts(right(raw, t), t, names);
  for (const [english, model, want] of [
    ["She taught there for thirty-five years.", "هن اتي پنجيتاليهه سال پڙهايو ۔", "هن اتي پنجٽيهه سال پڙهايو."],
    ["They were together for fifty years.", "هو ٽيهن سالن کان پوءِ به گڏ هئا ۔", "هو پنجاهن سالن کان پوءِ به گڏ هئا."],
    ["He is fifteen, his sister is twenty.", "هو پندرهن سالن جو ، سندس ڀيڻ ويهن سالن جي آهي ۔", "هو پندرهن سالن جو، سندس ڀيڻ ويهن سالن جي آهي."],
    ["The meeting is at eleven o'clock, with twenty people.", "گڏجاڻي يارهين وڳي ويهن ماڻهن سان آهي ۔", "گڏجاڻي يارهين وڳي ويهن ماڻهن سان آهي."],
    ["Zara lives in the city.", "ندا شهر ۾ رهندي آهي ۔", "زارا شهر ۾ رهندي آهي."],
    ["Nida and Zara are friends.", "ندا ۽ زارا ساهيڙيون آهن ۔", "ندا ۽ زارا ساهيڙيون آهن."],
    ["I kept waiting for you.", "مان تنهنجو انتظار ڪندو رهيو ۔", "مان تنهنجو انتظار ڪندو رهيس."],
    ["He kept saying that I was right.", "هو چوندو رهيو ته مان صحيح آهيان ۔", "هو چوندو رهيو ته مان صحيح آهيان."],
    ["It is his fortieth birthday.", "اڄ سندس چاليهن ہين سالگره آهي ۔", "اڄ سندس چاليهين سالگرهه آهي."],
    ['"You left it," she said. "I wondered."', '" تو اها ڇڏي هئي ۔ " " مان سوچيو پئي ، " هن چيو ۔', "”تو اها ڇڏي هئي. مان سوچيو پئي،“ هن چيو."],
    ['"Who is it?" "It is me."', '" ڪير آهي ؟ " " مان آهيان ۔ "', "”ڪير آهي؟“ ”مان آهيان.“"],
    ["He noticed two old men.", "سندس نظر ٻه پوڙهن تي پئي ۔", "سندس نظر ٻن پوڙهن تي پئي."],
    ["Two men talked to me.", "ٻه ماڻهو مون سان ڳالهائڻ لڳا ۔", "ٻه ماڻهو مون سان ڳالهائڻ لڳا."],
    ["\"I'm sorry,\" he said.", 'هن چيو ، " معاف ڪجو ) ۔ "', "هن چيو، ”معاف ڪجو.“"],
    ["He's only saying that because he is angry.", "هيء ته رڳو ان ڪري ائين پيو چوي ، جو ڪاوڙيل آهي ۔", "هيءُ ته رڳو ان ڪري ائين پيو چوي، جو ڪاوڙيل آهي."],
    ["He went home for good.", "هو فائدي لاءِ گهر ويو ۔", "هو هميشه لاءِ گهر ويو."],
    ["Bring the picture of my wife.", "منهنجي گهرواري جي تصوير آڻ ۔", "منهنجي گهرواريءَ جي تصوير آڻ."],
    ["Kamran came.", "کامران آيو ۔", "ڪامران آيو."],
    ["His wife laughed.", "ڀاڻس کلي ۔", "زالس کلي."],
    ["Her husband asked her to wait.", "ڀاڻس کيس ترسڻ لاءِ چيو ۔", "مڙسس کيس ترسڻ لاءِ چيو."],
    ['"Come here," she said.', '" هيڏانهن اچ ، " ڀاڻس چيو ۔', "”هيڏانهن اچ،“ هن چيو."],
    ["Her brother told her mother.", "ڀاڻس ماڻس کي ٻڌايو ۔", "ڀاڻس ماڻس کي ٻڌايو."],
    ["He forgot their anniversary.", "کانئس ورسي وسري وئي ۔", "کانئس شاديءَ جي سالگرهه وسري وئي."],
    ["It is the anniversary of his death.", "اڄ سندس ورسي آهي ۔", "اڄ سندس ورسي آهي."],
  ]) { assert.strictEqual(right(model, english), want); assert.strictEqual(doubts(model, english), 0, english); }
  assert.strictEqual(doubts("هو گهڻا سال گڏ رهيا ۔", "They lived together for fifty years."), 1);
  assert.strictEqual(doubts("هوءَ شهر ۾ رهندي آهي ۔", "Zara lives in the city."), 1);
});
test("the translator's lists are clean Sindhi, and no correction undoes another", () => {
  for (const t of Object.values(lists.say)) assert.doesNotMatch(t, INSIDE, t);
  const all = [...Object.values(lists.say).map(Spelling.old), ...Object.values(lists.name).flat(), ...Object.values(lists.people), ...lists.when.map(x => x[2]), ...Object.values(lists.spell)];
  for (const t of all) { assert.match(t, /^(?:[\u0600-\u06ff ،؟!.”“]|\$1)+$/, t); assert.doesNotMatch(t, /[\u06cc\u06d2\u06c1\u06be\u0643]/, t); }
  for (const k of Object.keys(lists.say)) assert.strictEqual(Text.key(k), k);
  for (const t of Object.values(lists.spell)) assert.ok(!lists.spell[t], t);
  for (const [a, b] of lists.when) { new RegExp(`\\b(?:${a})\\b`, "i"); new RegExp(b); }
});
for (const [what, folder] of [["translator", "translator"], ["English checker", "english"], ["photo reader", "photo"]]) test(`the files of the ${what} are all there, and each is small enough for GitHub`, () => {
  const root = path.join(__dirname, "..", folder), list = JSON.parse(fs.readFileSync(path.join(root, "list.json"), "utf8"));
  assert.deepStrictEqual(list.map(x => x[0] + ".pack").sort(), fs.readdirSync(root).filter(f => f.endsWith(".pack")).sort());
  for (const [name, bytes, mark] of list) {
    const raw = fs.readFileSync(path.join(root, name + ".pack"));
    assert.strictEqual(raw.length, bytes, name);
    assert.ok(bytes < 2e7, name);
    assert.strictEqual(require("node:crypto").createHash("sha256").update(raw).digest("hex").slice(0, 10), mark, name);
  }
});

// ---------- corrections of the English
// The downloads, with a storage and a server made up here. serve(address, from, to, n) gives { status, bytes, cut } for the nth request.
function downloads(files, serve) {
  const crypto = require("node:crypto").webcrypto, base = "https://x.test/dictionary/", saved = new Map(), asked = [];
  const cache = { keys: async () => [...saved.keys()].map(url => ({ url })), match: async k => new Response(saved.get(new URL(k, base).href)), delete: async k => saved.delete(k.url || new URL(k, base).href),
    put: async (k, r) => { saved.set(new URL(k, base).href, new Uint8Array(await r.arrayBuffer())); } };
  const fetch = async (address, { headers }) => {
    const [, a, b] = /bytes=(\d+)-(\d+)/.exec(headers.Range || "") || [], x = serve(address, a && +a, b && +b, asked.push([address, headers.Range]) - 1);
    let sent = false;
    return new Response(new ReadableStream({ pull(c) { if (!sent && x.bytes.length) { sent = true; c.enqueue(Uint8Array.from(x.bytes)); } else if (x.cut) c.error(new TypeError("network")); else c.close(); } }), { status: x.status });
  };
  const page = { window: { caches: 1 }, caches: { open: async () => cache }, document: { baseURI: base, addEventListener() {} }, navigator: {}, self: { crypto }, addEventListener() {}, removeEventListener() {}, setTimeout: (f, ms) => setTimeout(f, ms < 20000 ? 0 : ms), clearTimeout, setInterval, clearInterval,
    crypto, fetch, Response, Blob, AbortController, URL, Uint8Array };
  const mark = b => require("node:crypto").createHash("sha256").update(b).digest("hex").slice(0, 10);
  const Packs = require("node:vm").runInNewContext(fs.readFileSync(path.join(__dirname, "..", "packs.js"), "utf8") + "\nPacks", page), list = files.map(([name, b]) => [`t/${name}.pack?v=${mark(b)}`, b.length]);
  return { Packs, saved, asked, p: { name: "t", store: "t", files: list, old: url => url.includes("/t/") }, at: i => new URL(list[i][0], base).href };
}
const big = Uint8Array.from({ length: 2.5 * 2 ** 20 }, (_, i) => i * 7 % 251), small = Uint8Array.from({ length: 900 }, (_, i) => i % 256);
test("a download on a bad connection goes on where it stopped, and gives the same files", async () => {
  // every connection breaks after 300,000 bytes
  const d = downloads([["big", big], ["small", small]], (address, a, b) => { const all = address.includes("big") ? big : small, part = a === undefined ? all : all.subarray(a, b + 1); return { status: a === undefined ? 200 : 206, bytes: part.subarray(0, 300000), cut: part.length > 300000 }; });
  const heard = [];
  await d.Packs.save(d.p, null, x => heard.push(x), () => {});
  assert.deepStrictEqual([...d.saved.keys()].sort(), [d.at(0), d.at(1)].sort());
  assert.ok(Buffer.from(d.saved.get(d.at(0))).equals(Buffer.from(big)) && Buffer.from(d.saved.get(d.at(1))).equals(Buffer.from(small)));
  assert.ok(heard.every((x, i) => !i || x >= heard[i - 1]) && heard.at(-1) === 1, "the bar never goes back");
  assert.ok(d.asked.some(x => x[1] === "bytes=300000-1048575") && await d.Packs.full(d.p));
});
test("a download that was given up keeps its pieces, and a damaged file is not kept", async () => {
  let off = false, wrong = false;
  const d = downloads([["big", big]], (address, a, b) => { if (off && a > 0) return { status: 404, bytes: [] }; const part = big.slice(a, b + 1); if (wrong && a === 2 ** 20) part[5] ^= 1; return { status: 206, bytes: part }; });
  off = true;
  await assert.rejects(d.Packs.save(d.p, null, () => {}));
  assert.deepStrictEqual([...d.saved.keys()], [d.at(0).replace("?", ".0?")]);
  off = false; wrong = true; d.asked.length = 0;
  await assert.rejects(d.Packs.save(d.p, null, () => {}), /another version/);
  assert.strictEqual(d.saved.size, 0);
  assert.deepStrictEqual(d.asked.map(x => x[1]).sort(), ["bytes=1048576-2097151", "bytes=2097152-2621439"]);
  wrong = false;
  await d.Packs.save(d.p, null, () => {});
  assert.ok(await d.Packs.full(d.p));
});
test("a server that only sends whole files will do for a download", async () => {
  const d = downloads([["big", big], ["small", small]], address => ({ status: 200, bytes: address.includes("big") ? big : small }));
  await d.Packs.save(d.p, null, () => {});
  assert.ok(await d.Packs.full(d.p) && d.saved.size === 2);
});

const English = require("../english.js"), fix = (t, right) => English.apply(t, English.changes(t, right));
test("corrections change words, and leave spaces, marks, numbers, names and British spelling alone", () => {
  assert.deepStrictEqual(English.changes("She don't like tea.", "She doesn't like tea."), [{ at: 4, end: 9, text: "doesn't" }]);
  assert.strictEqual(fix("He is  going to home, Ali.", "He is going home, Ali."), "He is  going home, Ali.");           // a word less
  assert.strictEqual(fix("I want come.", "I want to come."), "I want to come.");                                        // a word more
  assert.strictEqual(fix("Yesterday I go", "Yesterday I go there."), "Yesterday I go there");                           // at the end
  assert.strictEqual(fix("What you are doing?", "What are you doing?"), "What are you doing?");
  assert.strictEqual(fix("He don’t know", "He doesn't know"), "He doesn’t know");                                       // the writer's own apostrophe
  assert.strictEqual(fix("i am comming home", "I am coming home."), "I am coming home");
  for (const [t, r] of [["It costs $45 , he said", "It costs $4, he said"], ["I live in Larkana.", "I live in Laredo."], ["My favourite colour, organised", "My favorite color, organized"], ["Hello , how are you", "Hello, how are you?"], ["Thanks, Zoë", "Thanks, Zo ⁇"]]) assert.strictEqual(fix(t, r), t);
});
test("a correction is only suggested when the model is sure of it", () => {
  const say = (t, ...found) => English.suggest(t, found.map(([v, text]) => ({ v, text })));
  assert.strictEqual(say("Your late.", [-.2, "Your late."], [-1.9, "You're late."]), null);
  assert.strictEqual(say("Your late.", [-.7, "You're late."], [-.9, "Your late."]), null);
  assert.deepStrictEqual(say("Your late.", [-.2, "You're late."], [-1.9, "Your late."]), [{ at: 0, end: 4, text: "You're" }]);
});
test("a sentence is cut into its likeliest pieces", () => {
  const cut = English.splitter([["<pad>", 0], ["</s>", 0], ["<unk>", 0], ["▁", -2], ["▁go", -3], ["▁g", -5], ["o", -4], ["es", -3], ["▁goes", -9], ["s", -3]]);
  assert.deepStrictEqual(cut("go"), [4]);
  assert.deepStrictEqual(cut(" goes  go"), [4, 7, 4]);
  assert.deepStrictEqual(cut("goژژs"), [4, 2, 9]);                       // letters that are not known count as one
});
test("the numbers of the checker's model come out of 4 bits as they went in", () => {
  // one matrix of 2 rows and 32 columns in 4 bits, one of 1 row and 4 columns in 8 bits
  const q = Uint8Array.from({ length: 32 }, (_, i) => i < 16 ? 0x19 : 0x80), packed = new Uint8Array([...new Uint8Array(Float32Array.of(2, 1).buffer), 127, 254, ...q, ...new Uint8Array(Float32Array.of(3).buffer), 127, 0, 129, 1]);
  const n = English.numbers(packed, [[2, 32, 4], [1, 4, 8]]), near = (a, b) => assert.ok(a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < .02), a + " " + b);
  near([...n.rows(0)([0])].slice(0, 4), [2, -14, 2, -14]);
  near([...n.rows(0)([1])].slice(0, 2), [8 * 2 / 127, 0]);
  near([...n.rows(1)([0])], [3, 0, -3, 3 / 127]);
  const out = n.block(), whole = new Int8Array(out.buffer, 0, 64), scale = new Float32Array(out.buffer, 64, 2);
  near([whole[0] * scale[0], whole[2] * scale[0], whole[1] * scale[1]], [2, -14, 8 * 2 / 127]);
  assert.strictEqual(out.length, 64 + 16 + 16 + 16);
});

// ---------- photos
const Reader = require("../photo-worker.js"), Photo = require("../photo.js");
test("lines of a photo are joined, also a word that was divided", () => {
  assert.strictEqual(Reader.join(["The teacher ex-", "plained it", "again ."]), "The teacher explained it again.");
  assert.strictEqual(Reader.join(["the well-known", "Shah Latif"]), "the well-known Shah Latif");
});
test("a page is found in its photo, and its shadow goes away", () => {
  // a dark table, and a page on it that gets darker to the right, with four lines of print
  const w = 400, h = 300, g = new Uint8Array(w * h).fill(40), paper = x => 230 - x * .3;
  for (let y = 40; y < 260; y++) for (let x = 50; x < 350; x++) g[y * w + x] = paper(x);
  for (let line = 0; line < 4; line++) for (let y = 0; y < 8; y++) for (let x = 90; x < 310; x++) if (x % 6 < 3) g[(100 + line * 24 + y) * w + x] = paper(x) * .3;
  const light = Reader.even({ g, w, h });
  for (const x of [80, 200, 330]) assert.ok(Math.abs(light.g[90 * w + x] - 245) < 12, "paper at " + x + ": " + light.g[90 * w + x]);
  const [x0, y0, x1, y1] = Reader.print(light);
  assert.ok(x0 <= 90 && x0 > 40 && x1 >= 309 && x1 < 360 && y0 <= 100 && y0 > 60 && y1 >= 180 && y1 < 230, String([x0, y0, x1, y1]));
});
test("a photo is turned by quarters", () => {
  const pic = { g: Uint8Array.of(1, 2, 3, 4, 5, 6), w: 3, h: 2 };
  assert.deepStrictEqual([1, 2, 3].map(q => { const t = Reader.turned(pic, q); return [t.w, t.h, ...t.g]; }), [[2, 3, 4, 1, 5, 2, 6, 3], [3, 2, 6, 5, 4, 3, 2, 1], [2, 3, 3, 6, 2, 5, 1, 4]]);
});
test("a short text is taken whole, and one paragraph of a long page", () => {
  const p = (n, y) => ({ text: "x".repeat(n), box: [10, y, 90, y + 10] }), page = (...ps) => ({ width: 100, height: 100, paragraphs: ps });
  assert.deepStrictEqual(Photo.choose(page(p(20, 10), p(300, 40))), [true, true]);
  assert.deepStrictEqual(Photo.choose(page(p(500, 0), p(500, 45), p(40, 90))), [false, true, false]);
});

test("honest is no adverb here, and honestly shows how to say it", () => {
  assert.deepStrictEqual(entries.honest.e.map(x => x[0]), ["adjective"]);
  assert.ok(entries.honestly.e.some(([p, list]) => p === "adverb" && list.some(x => x[1] === "It wasn’t my fault, honestly.")));
});
