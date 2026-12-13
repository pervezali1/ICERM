// Search for 9×9 Mirror Sudoku layouts (the LAYOUTS9 library in ../index.html).
//
//   node search-9x9-layouts.js [seconds] [pairs...]      e.g.  node search-9x9-layouts.js 60 22 45 13
//
// Each pair spec is two digits, the symmetries of the square for the two twin pairs (1 = quarter
// turn ↻, 2 = half turn, 3 = quarter turn ↺, 4 = mirror ↔, 5 = mirror ↕, 6 = mirror ⤡, 7 = mirror ⤢).
// For each spec it repeats: place two twin pairs (a random compact nonomino without symmetry and
// its image under the symmetry plus a random slide, twin cells in different rows and columns,
// every leftover patch of cells a multiple of 9 in size), cut the rest into nonominoes by greedy
// growth with backtracking, and keep the layout if the exact solver finds a filled grid in short
// random restarts (at least 3 of 20, so the game can find fresh grids quickly). Prints one line
// per layout: the spec, the restart score, and the region of each of the 81 cells.
// It uses the engine of ../index.html itself and needs no packages.
const fs = require("fs"), path = require("path");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const code = html.slice(html.indexOf("// ───────────────────────── Engine"), html.indexOf("// ───────────────────────── Human-style solver"));
const E = new Function(code + "\nreturn { setSize, buildShapes, makeBoard, solve, apply, get SHAPES() { return SHAPES; } };")();
E.setSize(9); E.buildShapes();
const N = 9, NN = 81, ROW = i => (i / N) | 0, COL = i => i % N, rand = Math.random;
const NB = [];
for (let i = 0; i < NN; i++) { const r = ROW(i), c = COL(i), a = []; if (r > 0) a.push(i - N); if (r < N - 1) a.push(i + N); if (c > 0) a.push(i - 1); if (c < N - 1) a.push(i + 1); NB.push(a); }

function patchesOk(region) {      // every connected patch of free cells has a multiple of 9 cells
  const seen = new Uint8Array(NN), st = [];
  for (let i = 0; i < NN; i++) {
    if (region[i] >= 0 || seen[i]) continue;
    let size = 0; st.push(i); seen[i] = 1;
    while (st.length) { const x = st.pop(); size++; for (const y of NB[x]) if (region[y] < 0 && !seen[y]) { seen[y] = 1; st.push(y); } }
    if (size % N) return false;
  }
  return true;
}
function randomPair(t, region) {
  const T = E.SHAPES.twin;
  for (let k = 0; k < 80; k++) {
    const f = T[(rand() * T.length) | 0], A0 = f.fixed[(rand() * f.fixed.length) | 0];
    const hA = Math.max(...A0.map(x => x[0])) + 1, wA = Math.max(...A0.map(x => x[1])) + 1;
    const ar = (rand() * (N - hA + 1)) | 0, ac = (rand() * (N - wA + 1)) | 0;
    const a = A0.map(([r, c]) => N * (r + ar) + c + ac);
    if (a.some(i => region[i] >= 0)) continue;
    const MA = A0.map(([r, c]) => E.apply(t, r, c));
    let r0 = Infinity, c0 = Infinity, r1 = -Infinity, c1 = -Infinity;
    for (const [r, c] of MA) { r0 = Math.min(r0, r); c0 = Math.min(c0, c); r1 = Math.max(r1, r); c1 = Math.max(c1, c); }
    const br = (rand() * (N - (r1 - r0))) | 0, bc = (rand() * (N - (c1 - c0))) | 0;
    const b = MA.map(([r, c]) => N * (r - r0 + br) + c - c0 + bc);
    if (b.some(i => region[i] >= 0 || a.includes(i))) continue;
    if (a.some((i, q) => ROW(i) === ROW(b[q]) || COL(i) === COL(b[q]))) continue;
    return { a, b };
  }
  return null;
}
function grow(region, l, f) {      // grow region l from cell f, preferring compact, pocket-free growth
  const cells = [f]; region[f] = l;
  while (cells.length < N) {
    const cand = [];
    for (const x of cells) for (const y of NB[x]) if (region[y] < 0 && !cand.includes(y)) cand.push(y);
    if (!cand.length) { for (const x of cells) region[x] = -1; return null; }
    let best = -1, bs = -Infinity;
    for (const y of cand) {
      let free = 0, touch = 0;
      for (const z of NB[y]) { if (region[z] < 0) free++; if (region[z] === l) touch++; }
      const sc = 1.5 * touch - free + rand() * 3;
      if (sc > bs) { bs = sc; best = y; }
    }
    region[best] = l; cells.push(best);
  }
  return cells;
}
function fill(region, label, budget) {
  let nodes = 0;
  function rec(l) {
    if (++nodes > budget) return false;
    const f = region.indexOf(-1);
    if (f < 0) return true;
    for (let k = 0; k < 6; k++) {
      const cells = grow(region, l, f);
      if (!cells) continue;
      if (patchesOk(region) && rec(l + 1)) return true;
      for (const x of cells) region[x] = -1;
    }
    return false;
  }
  return rec(label);
}
function attempt(spec) {
  const region = new Int8Array(NN).fill(-1), twin = new Int8Array(NN).fill(-1);
  for (let p = 0; p < spec.length; p++) {
    let q = null;
    for (let k = 0; k < 200 && !q; k++) {
      const c = randomPair(spec[p], region);
      if (!c) continue;
      for (const i of c.a) region[i] = 2 * p; for (const i of c.b) region[i] = 2 * p + 1;
      if (patchesOk(region)) q = c;
      else { for (const i of c.a) region[i] = -1; for (const i of c.b) region[i] = -1; }
    }
    if (!q) return null;
    q.a.forEach((i, k) => { twin[i] = q.b[k]; twin[q.b[k]] = i; });
  }
  if (!fill(region, 2 * spec.length, 60)) return null;
  const B = E.makeBoard(region, twin), S = new Int8Array(NN);
  let score = 0;
  for (let k = 0; k < 20; k++) if (E.solve(B, new Int8Array(NN), 1, S, rand, 300) === 1) score++;
  return score >= 3 ? { region, score } : null;
}
const secs = +(process.argv[2] || 30), specs = process.argv.slice(3).length ? process.argv.slice(3) : ["22"];
for (const s of specs) {
  const spec = s.split("").map(Number), t0 = Date.now();
  while (Date.now() - t0 < secs * 1000) { const r = attempt(spec); if (r) console.log(s, r.score, r.region.join("")); }
}
