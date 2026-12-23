"use strict";
// Reads the English in a photo, in a thread of its own. The reader is Tesseract (Apache 2.0), compiled for browsers by
// tesseract.js; photo.js has saved its files on the device. Nothing here goes to the internet.
// The page sends {store, files, width, height, pixels} once, and gets {part} (0 to 1) while it waits, then
// {width, height, turn, paragraphs: [{text, box}]}, or {problem}. The boxes are in the pixels of the turned photo.
const Reader = (function () {
  // ---------- the picture
  function grey(rgba) {
    const g = new Uint8Array(rgba.length / 4);
    for (let i = 0, j = 0; j < g.length; i += 4, j++) g[j] = (rgba[i] * 77 + rgba[i + 1] * 150 + rgba[i + 2] * 29) >> 8;
    return g;
  }
  // By quarter turns to the right.
  function turned({ g, w, h }, quarters) {
    if (!quarters) return { g, w, h };
    const o = new Uint8Array(g.length), W = quarters % 2 ? h : w, H = quarters % 2 ? w : h;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) o[quarters === 1 ? x * W + W - 1 - y : quarters === 2 ? (H - 1 - y) * W + W - 1 - x : (H - 1 - x) * W + y] = g[i];
    return { g: o, w: W, h: H };
  }
  // A part of the picture, with a white edge round it: a picture that is turned a little must not lose its corners.
  function part({ g, w }, [x0, y0, x1, y1], edge) {
    const W = x1 - x0 + 2 * edge, H = y1 - y0 + 2 * edge, o = new Uint8Array(W * H).fill(245);
    for (let y = y0; y < y1; y++) o.set(g.subarray(y * w + x0, y * w + x1), (y - y0 + edge) * W + edge);
    return { g: o, w: W, h: H };
  }
  // Takes shadows away: every spot is measured against the paper round it. Where that is dark, the grain of the photo
  // would grow with it, so there a spot is the mean of nine.
  function even({ g, w, h }) {
    const S = Math.max(8, Math.round(Math.max(w, h) / 100)), W = Math.ceil(w / S), H = Math.ceil(h / S), count = new Uint32Array(256);
    let paper = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {                       // a tile's paper: its lightest fifth
      count.fill(0);
      let n = 0, k = 255, c = 0;
      for (let j = y * S; j < Math.min(h, (y + 1) * S); j++) for (let i = x * S; i < Math.min(w, (x + 1) * S); i++) { count[g[j * w + i]]++; n++; }
      while (k > 0 && (c += count[k]) < n / 5) k--;
      paper[y * W + x] = k;
    }
    const round = (start, add, end) => {
      const o = new Float32Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let v = start, n = 0;
        for (let j = Math.max(0, y - 1); j <= Math.min(H - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(W - 1, x + 1); i++) { v = add(v, paper[j * W + i]); n++; }
        o[y * W + x] = end(v, n);
      }
      paper = o;
    };
    round(0, Math.max, v => v);                                                     // a tile full of letters gets the paper beside it
    round(255, Math.min, v => v);
    round(0, (a, b) => a + b, (v, n) => v / n);
    const o = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      const fy = Math.min(H - 1, Math.max(0, (y + .5) / S - .5)), a = Math.floor(fy), b = Math.min(H - 1, a + 1), ty = fy - a;
      for (let x = 0, i = y * w; x < w; x++, i++) {
        const fx = Math.min(W - 1, Math.max(0, (x + .5) / S - .5)), c = Math.floor(fx), d = Math.min(W - 1, c + 1), tx = fx - c;
        const p = Math.max(24, (paper[a * W + c] * (1 - tx) + paper[a * W + d] * tx) * (1 - ty) + (paper[b * W + c] * (1 - tx) + paper[b * W + d] * tx) * ty);
        const v = p < 130 && x && y && x < w - 1 && y < h - 1 ? (g[i - w - 1] + g[i - w] + g[i - w + 1] + g[i - 1] + g[i] + g[i + 1] + g[i + w - 1] + g[i + w] + g[i + w + 1]) / 9 : g[i];
        o[i] = Math.min(255, v * 245 / p);
      }
    }
    return { g: o, w, h };
  }
  // Where the print is: tiles with some ink on light paper, and enough of them side by side. Without this the reader
  // spends most of its time on the grain of the table. The whole picture when nothing stands out.
  function print({ g, w, h }) {
    const S = Math.max(8, Math.round(Math.max(w, h) / 120)), W = Math.floor(w / S), H = Math.floor(h / S), ink = new Uint8Array(W * H), seen = new Uint8Array(W * H), groups = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let dark = 0, light = 0;
      for (let j = y * S; j < (y + 1) * S; j++) for (let i = x * S; i < (x + 1) * S; i++) { const v = g[j * w + i]; if (v < 165) dark++; else if (v > 205) light++; }
      ink[y * W + x] = dark > S * S * .02 && dark < S * S * .6 && light > S * S * .25 ? 1 : 0;
    }
    for (let k = 0; k < ink.length; k++) if (ink[k] && !seen[k]) {
      const all = [k];
      seen[k] = 1;
      for (let n = 0; n < all.length; n++) {
        const y = Math.floor(all[n] / W), x = all[n] % W;
        for (let j = Math.max(0, y - 3); j <= Math.min(H - 1, y + 3); j++) for (let i = Math.max(0, x - 3); i <= Math.min(W - 1, x + 3); i++) if (ink[j * W + i] && !seen[j * W + i]) { seen[j * W + i] = 1; all.push(j * W + i); }
      }
      const xs = all.map(a => a % W), ys = all.map(a => Math.floor(a / W)), box = [xs.reduce((a, b) => Math.min(a, b)), ys.reduce((a, b) => Math.min(a, b)), xs.reduce((a, b) => Math.max(a, b)) + 1, ys.reduce((a, b) => Math.max(a, b)) + 1];
      const full = all.length / ((box[2] - box[0]) * (box[3] - box[1]));
      if (all.length > 5 && full > .2) groups.push({ n: all.length, box: box.map(v => v * S) });    // the edge of a paper is a thin ring
    }
    const most = groups.reduce((n, a) => Math.max(n, a.n), 0), kept = groups.filter(a => a.n > most * .06);
    if (!kept.length) return [0, 0, w, h];
    const b = around(kept.map(a => a.box));
    return [Math.max(0, b[0] - 3 * S), Math.max(0, b[1] - 3 * S), Math.min(w, b[2] + 3 * S), Math.min(h, b[3] + 3 * S)];
  }

  // How the lines lean. A photo taken at an angle or of an open book has lines that are not parallel, or bent. In fifteen
  // fields the slope is looked for at which the ink falls into the clearest rows; a smooth surface goes through them:
  // slope = a + b*y + c*x + d*x*y, with x and y from the middle, -1 to 1.
  function leaning({ g, w, h }) {
    const f = Math.max(1, Math.round(w / 900)), W = Math.floor(w / f), H = Math.floor(h / f), ink = new Float32Array(W * H), found = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let n = 0;
      for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) n += Math.max(0, 200 - g[(y * f + j) * w + x * f + i]);
      ink[y * W + x] = n / f / f;
    }
    const rows = Math.min(5, Math.max(1, Math.round(H / 90))), tall = H / rows, wide = W / 3;
    for (let r = 0; r < rows; r++) for (let c = 0; c < 3; c++) {
      const y0 = Math.max(0, Math.floor((r - .25) * tall)), y1 = Math.min(H, Math.ceil((r + 1.25) * tall)), x0 = Math.floor(c * wide), x1 = Math.floor((c + 1) * wide), X = (x0 + x1) / 2, dots = [];
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (ink[y * W + x] > 8) dots.push(x - X, y - y0, ink[y * W + x]);
      if (dots.length < 900) continue;
      const pad = Math.ceil(wide * .1) + 1, clear = m => {
        const row = new Float32Array(y1 - y0 + 2 * pad + 1);
        for (let i = 0; i < dots.length; i += 3) { const y = dots[i + 1] - dots[i] * m + pad, a = Math.floor(y); row[a] += dots[i + 2] * (1 - y + a); row[a + 1] += dots[i + 2] * (y - a); }
        let n = 0;
        for (let i = 1; i < row.length; i++) n += (row[i] - row[i - 1]) ** 2;
        return n;
      };
      let best = 0, top = -1, sum = 0, tried = 0;
      for (let m = -.18; m <= .181; m += .012) { const v = clear(m); sum += v; tried++; if (v > top) { top = v; best = m; } }
      for (const d of [.006, .003, .0015]) for (const m of [best - d, best + d]) { const v = clear(m); if (v > top) { top = v; best = m; } }
      const plain = top / (sum / tried);
      if (plain > 1.25) found.push({ x: (X / W) * 2 - 1, y: ((y0 + y1) / 2 / H) * 2 - 1, m: best, k: Math.min(plain - 1, 2) });
    }
    if (!found.length) return null;
    const mid = found.map(p => p.m).sort((a, b) => a - b)[found.length >> 1], ps = found.filter(p => Math.abs(p.m - mid) < .09);
    // Least squares, pulled a little towards parallel straight lines.
    const terms = ps.length > 3 ? 4 : 1, A = Array.from({ length: terms }, (_, i) => Array.from({ length: terms + 1 }, (_, j) => i === j && i ? .15 : 0));
    for (const p of ps) { const t = [1, p.y, p.x, p.x * p.y]; for (let i = 0; i < terms; i++) { for (let j = 0; j < terms; j++) A[i][j] += p.k * t[i] * t[j]; A[i][terms] += p.k * t[i] * p.m; } }
    for (let i = 0; i < terms; i++) for (let r = 0; r < terms; r++) if (r !== i) { const q = A[r][i] / A[i][i]; for (let j = i; j <= terms; j++) A[r][j] -= q * A[i][j]; }
    return A.map((r, i) => r[terms] / r[i]).concat([0, 0, 0]).slice(0, 4);
  }
  // Where a spot of the straightened picture comes from.
  const from = (x, y, [a, b, c, d], { w, h }) => { const X = (x / w) * 2 - 1, Y = (y / h) * 2 - 1; return y + (w / 2) * ((a + b * Y) * X + (c + d * Y) * (X * X - .33) / 2); };
  function straight(pic, lean) {
    const { g, w, h } = pic, o = new Uint8Array(w * h);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      const v = from(x, y, lean, pic), a = Math.floor(v), t = v - a;
      o[i] = a < 0 || a + 1 >= h ? 245 : g[a * w + x] * (1 - t) + g[(a + 1) * w + x] * t;
    }
    return { g: o, w, h };
  }

  // ---------- the reading
  // Edges of the paper, folds and the table under it come out as odd signs that the reader is unsure of. A line counts
  // when most of its letters are in words that it is sure of, and such a line loses the odd signs at its two ends.
  const LETTERS = /[\p{L}\d]/gu, letters = t => (t.match(LETTERS) || []).length;
  const around = boxes => boxes.reduce((p, q) => [Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[2], q[2]), Math.max(p[3], q[3])]);
  const real = w => w.confidence >= 60 && /\p{L}{2}|^[aAI]$|\d/u.test(w.text);
  const odd = w => !real(w) && (letters(w.text) < 3 || w.confidence < 35);
  function clean(line) {
    let ws = line.words.filter(w => w.text.trim());
    const all = ws.reduce((n, w) => n + letters(w.text), 0), sure = ws.reduce((n, w) => n + (real(w) ? letters(w.text) : 0), 0);
    if (!sure || sure < all * .5 || (sure < 4 && ws.length > 1 && !/[.!?]$/.test(ws[ws.length - 1].text))) return null;
    let a = 0, b = ws.length;
    while (a < b && odd(ws[a])) a++;
    while (b > a && odd(ws[b - 1])) b--;
    ws = ws.slice(a, b);
    if (!ws.length) return null;
    const place = around(ws.map(w => [w.bbox.x0, w.bbox.y0, w.bbox.x1, w.bbox.y1]));
    return { text: ws.map(w => w.text).join(" "), words: ws, box: around(ws.map(w => w.box || [w.bbox.x0, w.bbox.y0, w.bbox.x1, w.bbox.y1])), place, high: line.rowAttributes ? line.rowAttributes.rowHeight : place[3] - place[1] };
  }
  // The lines of a paragraph become one text again: a word cut at the end of a line is joined.
  function join(texts) {
    let t = "";
    for (const next of texts) t = /\p{L}[-‐¬]$/u.test(t) && /^\p{Ll}/u.test(next) ? t.slice(0, -1) + next : t ? t + " " + next : next;
    return t.replace(/(^|\s)\|(?=\s|['’])/g, "$1I").replace(/ +([.,;:!?])(?=\s|$)/g, "$1").replace(/\s+/g, " ").trim();
  }
  function paragraphs(blocks) {
    const out = [];
    for (const b of blocks || []) {
      const lines = (b.paragraphs || []).flatMap(p => p.lines.map((l, i) => Object.assign(clean(l) || { none: true }, { first: !i }))).filter(l => !l.none);
      const steps = lines.slice(1).map((l, i) => l.place[3] - lines[i].place[3]).filter(n => n > 0).sort((x, y) => x - y), step = steps[steps.length >> 1] || 0;
      lines.forEach((l, i) => {
        const last = lines[i - 1], p = out[out.length - 1];
        const ends = last && /[.!?:;"”’)]$/.test(last.text), on = last && !ends && /^\p{Ll}/u.test(l.text);
        const gap = last && steps.length > 1 && l.place[3] - last.place[3] > step * 1.45, dent = last && ends && l.place[0] - last.place[0] > l.high * .9, size = last && Math.max(l.high, last.high) > Math.min(l.high, last.high) * 1.4;
        if (last && (on || !(l.first || gap || dent || size))) { p.lines.push(l); return; }
        out.push({ lines: [l] });
      });
    }
    return out.map(p => ({ text: join(p.lines.map(l => l.text)), box: around(p.lines.map(l => l.box)), lines: p.lines })).filter(p => letters(p.text));
  }
  const sure = w => w.confidence >= 80 && letters(w.text) > 1;
  const worth = ps => ps.reduce((n, p) => n + p.lines.reduce((m, l) => m + l.words.reduce((k, w) => k + (sure(w) ? letters(w.text) : 0), 0), 0), 0);

  // The file format that the reader takes: PGM, bare grey pixels with a short head.
  function file({ g, w, h }) {
    const head = new TextEncoder().encode(`P5\n${w} ${h}\n255\n`), o = new Uint8Array(head.length + g.length);
    o.set(head);
    o.set(g, head.length);
    return o;
  }
  // One reading of a picture. back(x, y) says where a spot of it lies in the photo.
  function look(tess, api, pic, back) {
    tess.FS.writeFile("/input", file(pic));
    if (api.SetImageFile(1, 0) === 1) throw new Error("picture");
    api.Recognize(null);
    const { blocks } = JSON.parse(api.GetJSONText());
    for (const b of blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines) for (const w of l.words) {
      const { x0, y0, x1, y1 } = w.bbox, [x, y] = back((x0 + x1) / 2, (y0 + y1) / 2);
      w.box = [x - (x1 - x0) / 2, y - (y1 - y0) / 2, x + (x1 - x0) / 2, y + (y1 - y0) / 2].map(Math.round);
    }
    return paragraphs(blocks);
  }
  function once(tess, api, photo, turn) {
    const pic = turned(photo, turn), light = even(pic), box = print(light), edge = Math.round((box[2] - box[0]) * .06) + 10, near = part(light, box, edge), lean = leaning(near);
    const found = look(tess, api, lean ? straight(near, lean) : near, (x, y) => [x + box[0] - edge, (lean ? from(x, y, lean, near) : y) + box[1] - edge]);
    return { width: pic.w, height: pic.h, turn, worth: worth(found), paragraphs: found.map(({ text, box }) => ({ text, box })) };
  }
  function read(tess, api, photo) {
    const from = Date.now();
    let best = once(tess, api, photo, 0);
    // Little to read: perhaps the page lies on its side. A picture that takes long and has no words is no page at all.
    if (best.worth < 40) for (const q of [1, 3, 2]) {
      if (Date.now() - from > 12e3) break;
      const r = once(tess, api, photo, q);
      if (r.worth > best.worth * 1.5 + 8) best = r;
      if (best.worth >= 40) break;
    }
    return best;
  }
  return { grey, turned, part, even, print, leaning, straight, paragraphs, join, read };
})();

if (typeof module !== "undefined") module.exports = Reader;
else self.onmessage = async ({ data: m }) => {
  try {
    const cache = await caches.open(m.store);
    const open = async name => {
      const f = m.files.find(x => x.name === name), saved = f && await cache.match(f.url);
      if (!saved) throw new Error("missing " + name);
      return new Response((await saved.blob()).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    };
    importScripts(URL.createObjectURL(new Blob([await open("reader")], { type: "text/javascript" })));
    const tess = await TesseractCore({ wasmBinary: await open("machine"), print() {}, printErr() {}, TesseractProgress: n => postMessage({ part: n / 100 }) });
    tess.FS.writeFile("/eng.traineddata", new Uint8Array(await open("english")));
    const api = new tess.TessBaseAPI();
    if (api.Init(null, "eng", 1) === -1) throw new Error("start");
    postMessage(Reader.read(tess, api, { g: Reader.grey(m.pixels), w: m.width, h: m.height }));
  } catch (e) { postMessage({ problem: String(e && e.message || e) }); }
};
