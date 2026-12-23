// Run with: node --test dictionary/tests/dictionary.test.js
"use strict";
const test = require("node:test"), assert = require("node:assert"), fs = require("node:fs"), path = require("node:path");
const Lookup = require("../lookup.js"), Sound = require("../sound.js");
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
  for (const [w, e] of Object.entries(entries)) for (const g of [(e.s || []).flatMap(x => x[1]), e.k || [], e.d || [], e.m || []]) assert.strictEqual(g.length, new Set(g).size, w);
});
test("form and spelling links lead somewhere", () => {
  for (const [w, e] of Object.entries(entries)) if (e.b) assert.ok(entries[e.b], w + " -> " + e.b);
  for (const [f, b] of Object.entries(index.forms)) { assert.ok(entries[b], f + " -> " + b); assert.ok(!entries[f], f); }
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
test("almost every Sindhi meaning on the English side can be looked up on the Sindhi side", () => {
  let all = 0, found = 0;
  for (const w of index.words.slice(0, 3000)) for (const t of sindhi(entries[w])) { all++; if (lookSd.find(t.replace(/\([^)]*\)/g, " "))) found++; }
  assert.ok(found / all > 0.97, found / all);
});

// ---------- idioms, proverbs and lessons
test("sayings are complete, and those alike point to each other", () => {
  assert.ok(sayings.en.length > 400 && sayings.sd.length > 180);
  const ids = new Map([...sayings.en, ...sayings.sd].map(x => [x.id, x]));
  assert.strictEqual(ids.size, sayings.en.length + sayings.sd.length);
  for (const x of sayings.en) { assert.match(x.id, /^[a-z0-9-]+$/); assert.match(x.s, /[\u0620-\u06ff]/, x.t); assert.doesNotMatch(x.s, /[A-Za-z]/, x.t); assert.ok(x.e && x.x && "ip".includes(x.k), x.t); for (const l of x.l || []) assert.strictEqual(ids.get(l).l, x.id); }
  for (const x of sayings.sd) { assert.ok(isNaN(x.t) && x.w && x.e && "ip".includes(x.k), x.t); if (x.l && x.l[0] !== "=") assert.ok(ids.get(x.l).l.includes(x.id), x.t); }
});
test("the lessons have all 52 letters, and their words are in the dictionary", () => {
  assert.strictEqual(new Set(learn.letters.map(x => x[0])).size, 52);
  assert.ok(learn.days.length >= 60 && learn.sets.length >= 8 && learn.poems.length >= 6);
  for (const w of [...learn.letters.map(x => x[2]), ...learn.sets.slice(1).flatMap(s => s.words.map(x => x[0]))]) assert.ok(lookSd.find(w), w);
  for (const [w, how, english, line] of learn.days) { assert.ok(lookSd.find(w), w); assert.match(how, /^[a-z]+$/); assert.ok(english && line, w); }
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
  for (const f of ["ui.js", "grammar.js", "pages.js", "app.js", "offline.js"]) {
    const code = file(f);
    for (const m of code.matchAll(/\bT\(((?:[^()"]|\([^()]*\))*?)"((?:[^"\\]|\\.)*)"(?:\s*:\s*[^"()]*"((?:[^"\\]|\\.)*)")?/g)) for (const t of [m[2], m[3]]) if (t) used.add(JSON.parse(`"${t}"`));
  }
  for (const m of file("grammar.js").matchAll(/"([A-Z][^"]* [^"]*[.?!])"/g)) used.add(m[1]);      // chosen before they reach T()
  for (const m of page.matchAll(/data-ta?="([^"]*)"/g)) used.add(m[1]);
  assert.ok(used.size > 110, `${used.size} labels found`);
  for (const t of used) if (/[a-z]{3}/i.test(t) && !["en", "sd"].includes(t)) assert.ok(SINDHI[t], `no Sindhi for: ${t}`);
  const holes = t => (t.match(/\{\d\}/g) || []).sort().join();
  for (const [english, sindhi] of Object.entries(SINDHI)) {
    assert.equal(holes(english), holes(sindhi), english);
    assert.match(sindhi, /[\u0600-\u06ff]/, english);
    assert.doesNotMatch(sindhi, /[\u06a9](?=[\u0600-\u06ff]*)\u0647\u06d2|[\u06cc\u06d2\u06c1\u06be]/, `Urdu letters in: ${sindhi}`);
  }
});
