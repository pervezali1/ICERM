"use strict";
// The translator itself, in a thread of its own so that the page stays quick. It opens the downloaded files (translate.js
// saved them), and turns a few sentences at a time into Sindhi: those that follow each other are read together. Another
// thread with this same program is the English checker, which finds what to correct in a sentence. Nothing here goes to
// the internet.
// The page first sends the names of the files, and gets {ready} or {problem}. Then it asks {id, sentences}, and gets
// {id, at, text} for each of them. For the translator each is a list of sentences that belong together; for the checker it
// is one sentence, and text is a list of changes, or null. While it works on several sentences it also sends what is there
// so far: {id, at, text, part}, where part says how many sentences that is. A newer question ends the one before.
importScripts("spelling.js", "translate-text.js", "english.js");

const WIDTH = 4;
let model, task, start, words, cut, lists, latest = 0;

self.onmessage = async ({ data: m }) => {
  if (m.files) {
    try { await (m.engine ? openEnglish(m) : open(m)); postMessage({ ready: true }); } catch (e) { postMessage({ problem: String(e && e.message || e) }); }
    return;
  }
  latest = m.id;
  try {
    for (const [at, s] of m.sentences.entries()) {
      const text = await task(s, m.id, (text, part) => postMessage({ id: m.id, at, text, part }));
      if (latest !== m.id) return;
      postMessage({ id: m.id, at, text });
    }
  } catch (e) { postMessage({ id: m.id, problem: String(e && e.message || e) }); }
};

async function saved({ files, store }) {
  const cache = await caches.open(store);
  const read = async name => {                       // a file that was saved in parts is put together again
    const parts = await Promise.all(files.filter(f => f.name.replace(/-\d+$/, "") === name).map(f => cache.match(f.url)));
    if (!parts.length || parts.some(p => !p)) throw new Error("missing " + name);
    const blob = new Blob(await Promise.all(parts.map(p => p.blob())));
    return name.endsWith("-data") ? blob : new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).blob();
  };
  const bytes = async name => new Uint8Array(await (await read(name)).arrayBuffer());
  const session = async (name, big) => ort.InferenceSession.create(await bytes(name), { executionProviders: ["wasm"], logSeverityLevel: 3, externalData: [{ path: name + ".data", data: big || await bytes(name + "-data") }] });
  return { read, bytes, session };
}

async function engine({ read, bytes }) {
  const script = async name => URL.createObjectURL(new Blob([await read(name)], { type: "text/javascript" }));
  importScripts(await script("engine"));
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { mjs: await script("loader") };
  ort.env.wasm.wasmBinary = (await bytes("machine")).buffer;
}

async function open(m) {
  const all = await saved(m), { read, session } = all;
  await engine(all);
  const text = JSON.parse(await (await read("text")).text());
  ({ start, words } = text);
  cut = Text.splitter(text.pieces);
  lists = Text.ready(m.lists);
  model = { encoder: await session("encoder"), decoder: await session("decoder"), layers: 18, feed: ids => ({ ids: row(ids) }), first: 2, begin: 2, end: 2, never: new Set([0, 1, 3]), apart: words.map(w => /^[A-Za-z]/.test(w) ? 1 : /[\u0620-\u06d3]$/.test(w) ? 2 : 0) };
  task = several;
}

async function openEnglish(m) {                        // with the engine of the translator
  const { read, bytes, session } = await saved(m), { pieces, shapes } = JSON.parse(await (await read("text")).text());
  await engine(await saved(m.engine));
  words = pieces.map(p => p[0]);
  cut = English.splitter(pieces);
  let numbers = English.numbers(await bytes("encoder-data"), shapes.encoder);
  const encoder = await session("encoder", numbers.block());
  numbers = English.numbers(await bytes("decoder-data"), shapes.decoder);
  const table = numbers.rows(shapes.decoder.length - 1), feed = ids => ({ words: new ort.Tensor("float32", table(ids), [ids.length, 512]) });
  model = { encoder, decoder: await session("decoder", numbers.block()), layers: 6, feed, first: 0, begin: 0, end: 1, never: new Set([0]), behind: 4 };
  task = better;
}

const whole = a => BigInt64Array.from(a, BigInt), row = a => new ort.Tensor("int64", whole(a), [a.length]);

async function several(sentences, id, soFar) {
  const all = await one(sentences.join(" "), id, sentences.length > 1 && ((text, n) => n < sentences.length && soFar(text, n)));
  if (sentences.length < 2 || latest !== id || Text.full(all, sentences)) return all;
  const each = [];                                     // it left something out: one after the other, then
  for (const s of sentences) {
    each.push(await one(s, id));
    if (latest !== id) return null;
    if (each.length < sentences.length) soFar(each.join(" "), each.length);
  }
  return each.join(" ");
}
async function one(sentence, id, soFar) {
  if (!/\p{L}/u.test(sentence)) return sentence;
  const { text, kept } = Text.hide(sentence, lists);
  // Only a name, an address or a number: nothing is left for the model.
  if (!/\p{L}/u.test(text.replace(/<ID\d>/g, ""))) return Spelling.now(Text.sindhi(text, kept, sentence, lists));
  let raw = await inSindhi(text, id, soFar && ((raw, n) => soFar(Spelling.now(Text.sindhi(raw, kept, sentence, lists)), n)));
  if (raw === null) return "";
  if (!Text.whole(raw[0], kept)) raw = await inSindhi(sentence, id) ?? raw;      // a name got lost: let the model read it as it is
  // Of the few that it found, the likeliest one that has the numbers, the names and the family of the English
  const all = raw.map(r => Text.sindhi(r, kept, sentence, lists)), doubt = all.map(t => Text.doubts(t, sentence, lists));
  return Spelling.now(all[doubt.indexOf(Math.min(...doubt))]);
}

// What the model finds in Sindhi for a text, the likeliest first, null when a newer one has come in. soFar hears of every sentence that is finished.
async function inSindhi(text, id, soFar) {
  let n = 0;
  const found = await search([...start, ...cut(Text.plain(text)), model.end], id, soFar && (t => {
    const ready = t.map(w => words[w]).join("").match(/[^۔؟!]*[۔؟!]+(?:▁"(?=▁|$))?/g) || [];
    if (ready.length > n) soFar(ready.join(""), n = ready.length);
  }));
  return found && found.map(f => f.t.map(w => words[w]).join(""));
}
// What to change in an English sentence, null when nothing.
async function better(sentence, id) {
  if (!/\p{L}.*\s.*\p{L}/u.test(sentence)) return null;
  const found = await search([...cut("gec: " + sentence.replace(/[‘’`´]/g, "'").replace(/[“”]/g, '"')), model.end], id);
  return found && English.suggest(sentence, found.map(({ sum, t }) => ({ v: sum, text: t.map(w => w === 2 ? "⁇" : words[w]).join("").replace(/▁/g, " ").trim() })));
}

// The likeliest sentences of the model, the best one first, by following the best four beginnings at once. null when a newer
// text has come in.
async function search(ids, id, soFar) {
  const { encoder, decoder, layers, feed, first, begin, end, never, behind, apart } = model;
  const mixed = (before, w) => apart && apart[w] === 1 && apart[before] === 2;       // Latin letters in the middle of a Sindhi word
  const [[name, all]] = Object.entries(feed(ids));
  const { cross } = await encoder.run({ [name]: all.reshape([1, ...all.dims]), at: row(ids.map((_, i) => i + first)) });
  let past = new ort.Tensor("float32", new Float32Array(0), [2 * layers, 1, 8, 0, 64]), beams = [{ v: 0, t: [begin] }], from = [0];
  const done = [];
  for (let step = 0; step < 2 * ids.length + 12 && done.length < WIDTH; step++) {
    if (latest !== id) return null;
    const { score, word, now } = await decoder.run({ ...feed(beams.map(b => b.t[b.t.length - 1])), from: row(from), at: row([step + first]), past, cross });
    const next = [];
    beams.forEach((b, i) => { for (let j = i * 8; j < i * 8 + 8; j++) { const w = Number(word.data[j]); if (!never.has(w) && !mixed(b.t[b.t.length - 1], w)) next.push({ v: b.v + score.data[j], i, w }); } });
    next.sort((a, b) => b.v - a.v);
    const go = [];
    for (const n of next.slice(0, 2 * WIDTH)) {
      if (go.length >= WIDTH) break;
      if (n.w === end) done.push({ v: n.v / (step + 1), sum: n.v, t: beams[n.i].t.slice(1) });
      else go.push(n);
    }
    beams = go.map(n => ({ v: n.v, t: [...beams[n.i].t, n.w] }));
    from = go.map(n => n.i);
    if (soFar && beams.length) soFar(beams[0].t.slice(1));
    past = now;
    if (behind && done.length && Math.max(...beams.map(b => b.v)) < Math.max(...done.map(d => d.sum)) - behind) break;     // the others can only fall further
    if (step % 4 === 3) await new Promise(r => setTimeout(r));               // lets a newer text be heard
  }
  return done.length ? done.sort((a, b) => b.v - a.v) : [{ v: beams[0].v, sum: beams[0].v, t: beams[0].t.slice(1) }];
}
