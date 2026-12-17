// The double-dummy solver against plain brute force on small endings.
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../engine.js");
const S = require("../solver.js");

function brute(h, trump, leader, trick) {
  const seat = trick.length ? (trick[trick.length - 1].seat + 1) % 4 : leader;
  if (h.every(x => !x.length) && !trick.length) return 0;
  let best = seat % 2 === 0 ? -1 : 99;
  for (const c of E.legalPlays(h[seat], trick)) {
    const hh = h.map(x => x.slice()); hh[seat] = hh[seat].filter(x => x !== c);
    const t = trick.concat([{ seat, card: c }]);
    let v;
    if (t.length === 4) { const w = E.trickWinner(t, trump); v = (w % 2 === 0 ? 1 : 0) + brute(hh, trump, w, []); }
    else v = brute(hh, trump, leader, t);
    best = seat % 2 === 0 ? Math.max(best, v) : Math.min(best, v);
  }
  return best;
}

test("solver agrees with brute force on 3- and 4-card endings, from a trick's start and mid-trick", () => {
  const solver = S.makeSolver(5e6);
  for (let d = 1; d <= 250; d++) {
    const full = E.dealCards(d * 977);
    const n = 3 + (d % 2);
    const hands = full.map(h => h.slice(0, n));
    const trump = d % 5, leader = d % 4;
    assert.equal(solver.solve(hands, trump, [], leader), brute(hands, trump, leader, []), "deal " + d);
    const t0 = [{ seat: leader, card: hands[leader][0] }];
    const hs = hands.map(h => h.slice()); hs[leader] = hs[leader].slice(1);
    assert.equal(solver.solve(hs, trump, t0, leader), brute(hs, trump, leader, t0), "deal " + d + " mid-trick");
  }
});

test("evalMoves gives each legal card its brute-force value", () => {
  const solver = S.makeSolver(5e6);
  for (let d = 1; d <= 60; d++) {
    const hands = E.dealCards(d * 31337).map(h => h.slice(0, 3));
    const trump = d % 5, seat = d % 4;
    const legal = E.legalPlays(hands[seat], []);
    const res = solver.evalMoves(hands, trump, [], seat, legal);
    for (const c of legal) {
      const hs = hands.map(h => h.slice()); hs[seat] = hs[seat].filter(x => x !== c);
      assert.equal(res.get(c), brute(hs, trump, seat, [{ seat, card: c }]), "deal " + d);
    }
  }
});
