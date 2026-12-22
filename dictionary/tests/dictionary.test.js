// Run with: node --test dictionary/tests/dictionary.test.js
"use strict";
const test = require("node:test"), assert = require("node:assert"), fs = require("node:fs"), path = require("node:path");
const Lookup = require("../lookup.js");
const dir = path.join(__dirname, "..", "data");
const index = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8"));
const entries = {};
for (const f of fs.readdirSync(dir)) if (f !== "index.json") for (const [w, e] of Object.entries(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")))) {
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
test("explanations are short and pronunciations are in slashes", () => {
  for (const [w, e] of Object.entries(entries)) {
    for (const x of e.i || []) { assert.match(x, /^\/[^/]+\/$/, w); assert.doesNotMatch(x, /\/-|-\/|- /, w); }
    for (const [pos, defs] of e.e || []) { assert.ok(pos && defs.length, w); for (const [d, x] of defs) { assert.ok(d.length > 1 && d.length < 260, w + ": " + d); assert.ok(!x || x.length <= 110, w); } }
  }
});
test("the 2,000 commonest words all have English, sound and Sindhi", () => {
  for (const w of index.words.slice(0, 2000)) { const e = entries[w]; assert.ok(e.e || e.b, w + " English"); assert.ok(e.i, w + " sound"); }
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
if (process.env.FORMS) test("the page and the build script agree on every inflected form", () => {
  const all = JSON.parse(fs.readFileSync(process.env.FORMS, "utf8"));
  let n = 0;
  for (const [f, b] of Object.entries(all)) { assert.strictEqual((look.find(f) || {}).word, b, f); n++; }
  assert.ok(n > 30000);
});
