"use strict";
// The translator itself, in a thread of its own so that the page stays quick. It opens the downloaded files (translate.js
// saved them), and turns one sentence at a time into Sindhi. Nothing here goes to the internet.
// The page first sends the names of the files, and gets {ready} or {problem}. Then it asks {id, sentences}, and gets
// {id, at, text} for each of them. A newer question ends the one before.
importScripts("translate-text.js");

const NEVER = new Set([0, 1, 3]), END = 2, WIDTH = 4;
let encoder, decoder, start, words, cut, lists, latest = 0;

self.onmessage = async ({ data: m }) => {
  if (m.files) {
    try { await open(m); postMessage({ ready: true }); } catch (e) { postMessage({ problem: String(e && e.message || e) }); }
    return;
  }
  latest = m.id;
  try {
    for (const [at, s] of m.sentences.entries()) {
      const text = await one(s, m.id);
      if (latest !== m.id) return;
      postMessage({ id: m.id, at, text });
    }
  } catch (e) { postMessage({ id: m.id, problem: String(e && e.message || e) }); }
};

async function open({ files, store, lists: l }) {
  const cache = await caches.open(store);
  const read = async name => {                       // a file that was saved in parts is put together again
    const parts = await Promise.all(files.filter(f => f.name.replace(/-\d+$/, "") === name).map(f => cache.match(f.url)));
    if (!parts.length || parts.some(p => !p)) throw new Error("missing " + name);
    const blob = new Blob(await Promise.all(parts.map(p => p.blob())));
    return name.endsWith("-data") ? blob : new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).blob();
  };
  const bytes = async name => new Uint8Array(await (await read(name)).arrayBuffer());
  const script = async name => URL.createObjectURL(new Blob([await read(name)], { type: "text/javascript" }));
  importScripts(await script("engine"));
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { mjs: await script("loader") };
  ort.env.wasm.wasmBinary = (await bytes("machine")).buffer;
  const text = JSON.parse(await (await read("text")).text());
  ({ start, words } = text);
  cut = Text.splitter(text.pieces);
  lists = Text.ready(l);
  const session = async name => ort.InferenceSession.create(await bytes(name), { executionProviders: ["wasm"], logSeverityLevel: 3, externalData: [{ path: name + ".data", data: await bytes(name + "-data") }] });
  encoder = await session("encoder");
  decoder = await session("decoder");
}

const whole = a => BigInt64Array.from(a, BigInt), row = a => new ort.Tensor("int64", whole(a), [a.length]);

async function one(sentence, id) {
  if (!/\p{L}/u.test(sentence)) return sentence;
  const { text, kept } = Text.hide(sentence, lists);
  // Only a name, an address or a number: nothing is left for the model.
  if (!/\p{L}/u.test(text.replace(/<ID\d>/g, ""))) return Text.sindhi(text, kept, sentence, lists);
  let raw = await search(text, id);
  if (raw === null) return "";
  if (!Text.whole(raw, kept)) raw = await search(sentence, id) ?? raw;      // a name got lost: let the model read it as it is
  return Text.sindhi(raw, kept, sentence, lists);
}

// The likeliest Sindhi sentence, by following the best four beginnings at once. null when a newer text has come in.
async function search(text, id) {
  const ids = [...start, ...cut(Text.plain(text)), END];
  const { cross } = await encoder.run({ ids: new ort.Tensor("int64", whole(ids), [1, ids.length]), at: row(ids.map((_, i) => i + 2)) });
  let past = new ort.Tensor("float32", new Float32Array(0), [36, 1, 8, 0, 64]), beams = [{ v: 0, t: [END] }], from = [0];
  const done = [];
  for (let step = 0; step < 2 * ids.length + 12 && done.length < WIDTH; step++) {
    if (latest !== id) return null;
    const { score, word, now } = await decoder.run({ ids: row(beams.map(b => b.t[b.t.length - 1])), from: row(from), at: row([step + 2]), past, cross });
    const next = [];
    beams.forEach((b, i) => { for (let j = i * 8; j < i * 8 + 8; j++) { const w = Number(word.data[j]); if (!NEVER.has(w)) next.push({ v: b.v + score.data[j], i, w }); } });
    next.sort((a, b) => b.v - a.v);
    const go = [];
    for (const n of next.slice(0, 2 * WIDTH)) {
      if (go.length >= WIDTH) break;
      if (n.w === END) done.push({ v: n.v / (step + 1), t: beams[n.i].t.slice(1) });
      else go.push(n);
    }
    beams = go.map(n => ({ v: n.v, t: [...beams[n.i].t, n.w] }));
    from = go.map(n => n.i);
    past = now;
    if (step % 4 === 3) await new Promise(r => setTimeout(r));               // lets a newer text be heard
  }
  const best = done.length ? done.reduce((a, b) => b.v > a.v ? b : a).t : beams[0].t.slice(1);
  return best.map(w => words[w]).join("");
}
