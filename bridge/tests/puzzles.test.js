// Double-dummy puzzles (puzzles.js): every saved puzzle is checked again by the solver, so the Learn tab never
// shows a puzzle whose answer is wrong, and the hints and solution say what the solver says.
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../engine.js");
const P = require("../puzzles.js");
const { suitOf, rankOf } = E;

const solver = P.makeSolver();

test("the puzzle list is well formed", () => {
  assert.equal(P.LIST.length, 36);
  assert.equal(new Set(P.LIST.map(p => p.id)).size, 36);
  for (let t = 0; t < P.TIERS.length; t++) assert.equal(P.LIST.filter(p => p.tier === t).length, 12, "tier " + t);
  const sizes = [[4, 5], [6], [7, 8]];
  for (const p of P.LIST) {
    const hands = P.parseDeal(p.deal), k = hands[0].length;
    assert.ok(hands.length === 4 && hands.every(h => h.length === k), p.id + " hands of unequal length");
    assert.ok(sizes[p.tier].includes(k), p.id + " has " + k + " cards in tier " + p.tier);
    const all = [].concat(...hands);
    assert.equal(new Set(all).size, 4 * k, p.id + " repeats a card");
    assert.ok(all.every(c => c >= 0 && c < 52));
    assert.ok(p.leader === 0 || p.leader === 2, p.id + ": North-South must be on lead");
    assert.ok(p.trump >= 0 && p.trump <= 4);
    assert.ok(p.target >= 2 && p.target <= k);
    assert.equal(P.dealText(hands), p.deal, p.id + " deal text does not round-trip");
    assert.ok(!/undefined|NaN/.test(P.title(p)));
  }
});

test("every puzzle has exactly one winning first card (or equal cards), and the obvious winner fails", () => {
  for (const p of P.LIST) {
    const st = P.start(p);
    const best = solver.solve(st.hands, st.trump, [], st.lead);
    assert.equal(best, p.target, p.id + ": the most North-South can take is " + best + ", not " + p.target);
    const o = P.options(st, solver);
    assert.ok(o, p.id + ": solver gave up");
    assert.ok(o.groups.length >= 3, p.id + " offers fewer than three different first cards");
    assert.equal(o.goodGroups.length, 1, p.id + " has " + o.goodGroups.length + " winning first cards");
    assert.deepEqual(o.good.slice().sort((a, b) => a - b), o.goodGroups[0].slice().sort((a, b) => a - b), p.id + ": all the winning cards should be equal ones");
    // some top winner (no card of its suit left higher) is not the answer: cashing out does not work
    const all = [].concat(...st.hands);
    const tops = P.legal(st).filter(c => !all.some(x => suitOf(x) === suitOf(c) && rankOf(x) > rankOf(c)));
    assert.ok(tops.some(c => !o.good.includes(c)), p.id + ": every top winner works");
  }
});

test("the solution reaches the target against the best defence, and a wrong first card is punished", () => {
  for (const p of P.LIST) {
    const st = P.start(p);
    let only = 0;
    while (P.toPlay(st) >= 0) {
      const s = P.solutionStep(st, solver);
      assert.ok(s && s.note !== undefined, p.id + ": no solution step");
      if (s.seat % 2 === 0) assert.ok(s.note.length > 0);
      if (/^The only card that works/.test(s.note)) only++;
      P.play(st, s.card);
    }
    assert.ok(st.ns >= p.target, p.id + ": the solution took " + st.ns);
    assert.ok(only >= 2, p.id + ": fewer than two 'only card' moments on the solution");
    // a wrong first card, then the defenders' best play and North-South's best play: never enough
    const w = P.start(p), o = P.options(w, solver);
    const bad = P.legal(w).find(c => !o.good.includes(c));
    P.play(w, bad);
    while (P.toPlay(w) >= 0) {
      const seat = P.toPlay(w);
      if (seat % 2) P.play(w, P.defend(w, solver));
      else { const ev = P.evaluate(w, solver); const m = Math.max(...ev.values()); P.play(w, [...ev.keys()].find(c => ev.get(c) === m)); }
    }
    assert.ok(w.ns < p.target, p.id + ": a wrong first card still made " + w.ns);
  }
});

test("hints: count, suit, card, all consistent with the solver", () => {
  for (const p of P.LIST) {
    const st = P.start(p), o = P.options(st, solver);
    const h1 = P.hint(st, 1, solver), h2 = P.hint(st, 2, solver), h3 = P.hint(st, 3, solver);
    assert.match(h1, /You need \w+ of the \w+ tricks left/);
    assert.ok(!/undefined|NaN/.test(h1 + h2 + h3), p.id + ": " + h1 + " / " + h2 + " / " + h3);
    const card = o.goodGroups[0][0];
    assert.ok(h2.includes(E.SUIT_SYM[suitOf(card)]), p.id + " suit hint " + h2);
    assert.ok(h3.startsWith("Play the " + E.cardName(card) + " from " + E.SEAT_NAME[p.leader]), p.id + " card hint " + h3);
  }
  // after a losing card the hint says so
  const p = P.byId("E1"), st = P.start(p), o = P.options(st, solver);
  P.play(st, P.legal(st).find(c => !o.good.includes(c)));
  while (P.toPlay(st) % 2 === 1) P.play(st, P.defend(st, solver));
  if (P.toPlay(st) >= 0) assert.match(P.hint(st, 1, solver), /undo/);
});

test("top winners and equal cards", () => {
  const C = (s, r) => s * 13 + r;   // s 3 = spades, r 12 = ace
  // North A-K-2, South Q-3, East J-10: three spade winners (no more than the longer hand)
  const hands = [[C(3, 12), C(3, 11), C(3, 0)], [C(3, 9), C(3, 8)], [C(3, 10), C(3, 1)], []];
  assert.equal(P.topWinners(hands, 3), 3);
  assert.equal(P.topWinners([[C(2, 12)], [C(2, 11)], [], []], 2), 1);
  assert.equal(P.topWinners([[C(2, 10)], [C(2, 11)], [], []], 2), 0);
  const st = { hands: [[C(3, 12), C(3, 11), C(3, 9), C(3, 2)], [C(3, 10)], [], []] };
  const g = P.classes(st, 0, st.hands[0]);
  assert.deepEqual(g.map(x => x.map(c => c % 13)), [[12, 11], [9, 2]]);
});

test("progress is recorded and summed", () => {
  const prog = {};
  P.recordStart(prog, "E1"); P.recordStart(prog, "E1");
  assert.equal(prog.puzzles.E1.tries, 2);
  assert.equal(P.recordSolve(prog, "E1", 2, 0, "2026-12-17").first, true);
  assert.equal(prog.puzzles.E1.clean, false);
  assert.equal(P.recordSolve(prog, "E1", 0, 0, "2026-12-18").first, false);
  assert.equal(prog.puzzles.E1.clean, true);
  assert.equal(prog.puzzles.E1.solved, "2026-12-17");
  assert.equal(prog.puzzles.E1.hints, 0);
  P.recordSolve(prog, "H2", 1, 1, "2026-12-18");
  P.recordSeen(prog, "M3");
  const s = P.summary(prog);
  assert.equal(s.solved, 2); assert.equal(s.clean, 1); assert.equal(s.total, 36);
  assert.deepEqual(s.tiers.map(t => t.solved), [1, 0, 1]);
});
