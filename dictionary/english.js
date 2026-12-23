"use strict";
// The text side of the English checker: words are cut into the pieces that the model knows, and what the model writes is
// compared with what the person wrote. No page and no model in here, so that translate-worker.js, pages and tests can all
// use it.
const English = (function () {
  // ---------- a sentence into pieces: of all the ways to cut it, the likeliest one (after SentencePiece)
  function splitter(pieces) {                          // [piece, likelihood]; the first three are signs
    const all = new Map(pieces.map(([p, v], i) => [p, [i, v]]).slice(3)), long = Math.max(...pieces.map(x => x[0].length)), rare = Math.min(...pieces.map(x => x[1])) - 10;
    return text => {
      const t = "▁" + text.normalize("NFKC").trim().replace(/\s+/g, "▁"), best = [{ v: 0 }];
      for (let i = 0; i < t.length; i++) {
        const try_ = (to, id, v) => { if (!best[to] || v > best[to].v) best[to] = { v, id, from: i }; };
        for (let n = 1; n <= Math.min(long, t.length - i); n++) { const p = all.get(t.substr(i, n)); if (p) try_(i + n, p[0], best[i].v + p[1]); }
        try_(i + 1, 2, best[i].v + rare);              // a letter that the model does not know
      }
      const out = [];
      for (let i = t.length; i; i = best[i].from) out.unshift(best[i].id);
      return out.filter((id, i) => id !== 2 || out[i - 1] !== 2);
    };
  }

  // ---------- what was changed: [{ at, end, text }], places in the person's own text. Only words count: spaces, commas and
  // quotation marks stay as they were written.
  const straight = t => t.replace(/[‘’`´]/g, "'").replace(/[“”]/g, '"');
  const words = t => [...straight(t).matchAll(/[\p{L}\p{N}\p{M}⁇]+(?:'\p{L}+)*/gu)].map(m => ({ w: m[0], at: m.index, end: m.index + m[0].length }));
  const same = (a, b) => a.length === b.length && a.every((x, i) => x.w === b[i].w);
  // Both spellings are right: colour and color, organise and organize, travelled and traveled.
  const british = w => w.toLowerCase().replace(/(\w{3})our/, "$1or").replace(/([iy])s(e|es|ed|ing|ation|ations|er|ers)$/, "$1z$2").replace(/ll(ed|ing|er|ers)$/, "l$1").replace(/(cent|theat|lit|met|fib)re(s?)$/, "$1er$2").replace(/(def|off|lic|pret)ence(s?)$/, "$1ense$2").replace(/ogue(s?)$/, "og$1").replace(/^grey/, "gray").replace(/gramme(s?)$/, "gram$1");
  function changes(text, right) {
    const a = words(text), b = words(right), long = [...Array(a.length + 1)].map(() => new Array(b.length + 1).fill(0)), out = [];
    for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) long[i][j] = a[i].w === b[j].w ? long[i + 1][j + 1] + 1 : Math.max(long[i + 1][j], long[i][j + 1]);
    for (let i = 0, j = 0; i < a.length || j < b.length;) {
      if (i < a.length && j < b.length && a[i].w === b[j].w) { i++; j++; continue; }
      const i0 = i, j0 = j;
      while ((i < a.length || j < b.length) && !(i < a.length && j < b.length && a[i].w === b[j].w)) if (j === b.length || i < a.length && long[i + 1][j] >= long[i][j + 1]) i++; else j++;
      out.push(...part(text, a, b, i0, i, j0, j));
    }
    return out;
  }
  function part(text, a, b, i0, i1, j0, j1) {
    if (i1 - i0 > 1 && i1 - i0 === j1 - j0) return a.slice(i0, i1).flatMap((_, k) => part(text, a, b, i0 + k, i0 + k + 1, j0 + k, j0 + k + 1));
    const old = a.slice(i0, i1), now = b.slice(j0, j1), t = now.map(x => x.w).join(" ");
    if ([...old, ...now].some(x => /[\p{N}⁇]/u.test(x.w))) return [];                                    // numbers are the writer's business
    if (old.some((x, k) => i0 + k && /^\p{Lu}/u.test(x.w) && !/^I\b/.test(x.w))) return [];               // so are names
    if (old.length === 1 && now.length === 1 && (british(old[0].w) === british(t) && old[0].w.toLowerCase() !== t.toLowerCase())) return [];
    if (!old.length) return i0 < a.length ? [{ at: a[i0].at, end: a[i0].at, text: t + " " }] : i0 ? [{ at: a[i0 - 1].end, end: a[i0 - 1].end, text: " " + t }] : [];
    let at = old[0].at, end = old[old.length - 1].end;
    if (/[^\s\p{L}\p{N}\p{M}'’-]/u.test(text.slice(at, end))) return [];                                    // a comma or a full stop in between
    if (!now.length) { if (/\s/.test(text[end] || "")) end++; else if (/\s/.test(text[at - 1] || "")) at--; else return []; }
    return [{ at, end, text: text.slice(at, end).includes("’") ? t.replace(/'/g, "’") : t }];
  }
  const apply = (text, list) => list.reduceRight((t, c) => t.slice(0, c.at) + c.text + t.slice(c.end), text);

  // The model's best sentences with their likelihood, [{ v, text }]: what to suggest, or null when the text is right or the
  // model is not sure enough.
  const SURE = .6;
  function suggest(text, found) {
    const mine = words(text), best = found.reduce((p, q) => q.v > p.v ? q : p);
    if (found.some(f => same(words(f.text), mine) && best.v - f.v < SURE)) return null;
    const list = changes(text, best.text);
    return list.length ? list : null;
  }
  // ---------- the numbers of the model: 4 bits each in the download (tools/english.py), 8 bits for the engine, which is
  // ten times as fast with those. Every matrix: a scale for each row, the share of it for every 32 numbers, the numbers. The words themselves come in 8 bits.
  function numbers(packed, shapes) {
    let at = 0;
    const next = size => packed.subarray(at, at += size), int8 = x => new Int8Array(x.buffer, x.byteOffset, x.length);
    const all = shapes.map(([n, k, bits]) => {
      const m = { n, k, row: new Float32Array(next(4 * n).slice().buffer) };
      return bits === 8 ? { ...m, full: int8(next(n * k)) } : { ...m, share: int8(next(n * k / 32)), q: next(n * k / 2) };
    });
    // One row in whole numbers; times its scale / 127 they are the numbers of the model.
    function whole({ k, share, q, full }, r, out) {
      if (full) { for (let j = 0; j < k; j++) out[j] = full[r * k + j]; return out; }
      for (let b = 0, i = r * k / 2; b < k; b += 32) { const s = share[(r * k + b) / 32]; for (let j = b; j < b + 32; j += 2, i++) { out[j] = ((q[i] & 15) - 8) * s; out[j + 1] = ((q[i] >> 4) - 8) * s; } }
      return out;
    }
    // All matrices for the engine: columns before rows, each followed by the scales, each at a multiple of 16.
    function block() {
      const up = x => x + (16 - x % 16) % 16, out = new Uint8Array(all.reduce((t, { n, k }) => t + up(n * k) + up(4 * n), 0));
      let to = 0;
      for (const m of all) {
        const { n, k, row } = m, part = new Int8Array(out.buffer, to, n * k), scale = new Float32Array(out.buffer, to + up(n * k), n), line = new Int32Array(k);
        for (let r = 0; r < n; r++) {
          whole(m, r, line);
          let top = 1;
          for (let j = 0; j < k; j++) { const x = Math.abs(line[j]); if (x > top) top = x; }
          for (let j = 0, i = r; j < k; j++, i += n) part[i] = Math.round(line[j] * 127 / top);
          scale[r] = row[r] / 127 * top / 127;
        }
        to += up(n * k) + up(4 * n);
      }
      return out;
    }
    const rows = i => ids => {                          // some rows of matrix i as they are
      const m = all[i], out = new Float32Array(ids.length * m.k), line = new Int32Array(m.k);
      ids.forEach((r, x) => whole(m, r, line).forEach((v, j) => { out[x * m.k + j] = v * m.row[r] / 127; }));
      return out;
    };
    return { block, rows };
  }
  return { splitter, changes, apply, suggest, numbers };
})();
if (typeof module !== "undefined") module.exports = English;
