// The daily challenge (daily.js): the deal and the puzzle of the day come from the date alone, so everyone gets the
// same ones; every puzzle of the day is checked by the solver like the saved puzzles; and the streak arithmetic.
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../engine.js");
const P = require("../puzzles.js");
const D = require("../daily.js");
const { suitOf, rankOf } = E;

test("dates: local calendar key, weekdays, adding days", () => {
  assert.equal(D.dateKey(new Date(2026, 11, 19, 23, 59)), "2026-12-19");
  assert.equal(D.dateKey(new Date(2027, 0, 1, 0, 1)), "2027-01-01");
  for (let i = 0; i < 400; i += 13) {
    const d = new Date(2026, 0, 1 + i), k = D.dateKey(d);
    assert.equal(D.weekday(k), d.getDay(), k);
    assert.equal(D.keyOfDay(D.dayIndex(k)), k);
    assert.ok(D.validKey(k));
  }
  assert.equal(D.addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(D.addDays("2024-03-01", -1), "2024-02-29");
  for (const bad of ["2026-02-30", "2026-13-01", "26-12-19", "2026-1-5", "abc"]) assert.equal(D.validKey(bad), false, bad);
  assert.equal(D.longDate("2026-12-19"), "Saturday 19 December 2026");
  assert.equal(D.shortDate("2026-12-19"), "19 Dec");
});

test("the deal of the day: the same for a date, new every day, boards going round", () => {
  assert.deepEqual(D.deal("2026-12-19"), D.deal("2026-12-19"));
  const seeds = new Set();
  let k = "2026-12-01", prev = null;
  for (let i = 0; i < 60; i++) {
    const d = D.deal(k);
    seeds.add(d.seed);
    assert.ok(d.dealNo >= 1 && d.dealNo <= 16);
    if (prev) assert.equal(d.dealNo, prev.dealNo % 16 + 1, k);
    const info = E.boardInfo(d.dealNo);
    assert.equal(d.dealer, info.dealer); assert.deepEqual(d.vul, info.vul);
    prev = d; k = D.addDays(k, 1);
  }
  assert.equal(seeds.size, 60);
  assert.equal(D.hash32("abc"), 0x1a47e90b);     // FNV-1a reference value
});

test("the puzzle of the day: repeatable, the right size for the weekday, and only one winning first card", () => {
  const solver = P.makeSolver();
  const sizes = [[4, 5], [6], [7]];
  let k = "2026-12-14";                          // a Monday
  for (let i = 0; i < 7; i++, k = D.addDays(k, 1)) {
    const p = D.puzzle(k);
    assert.ok(p, k + " found no puzzle");
    assert.deepEqual(D.puzzle(k), p, k + " not repeatable");
    assert.equal(p.id, "D" + k); assert.equal(p.date, k);
    assert.equal(p.tier, [0, 0, 1, 1, 1, 2, 2][i], k);
    const hands = P.parseDeal(p.deal), n = hands[0].length;
    assert.ok(sizes[p.tier].includes(n), k + ": " + n + " cards");
    assert.ok(hands.every(h => h.length === n));
    assert.equal(new Set([].concat(...hands)).size, 4 * n);
    assert.ok(p.leader === 0 || p.leader === 2);
    const st = P.start(p);
    assert.equal(solver.solve(hands, p.trump, [], p.leader), p.target, k + " target");
    const o = P.options(st, solver);
    assert.equal(o.goodGroups.length, 1, k + ": more than one winning first card");
    assert.ok(o.groups.length >= 3);
    const all = [].concat(...hands);
    const masters = hands[p.leader].filter(c => !all.some(x => suitOf(x) === suitOf(c) && rankOf(x) > rankOf(c)));
    assert.ok(masters.some(c => o.ev.get(c) < p.target), k + ": cashing out works");
    assert.ok(D.criticalTurns(st, solver) >= 2, k + ": too few only-card turns");
    assert.ok(!/undefined|NaN/.test(P.title(p)));
  }
});

test("daily record and streak", () => {
  const prog = {};
  assert.deepEqual(D.streak(prog, "2026-12-19"), { current: 0, best: 0 });
  D.recordDeal(prog, "2026-12-16", { ns: 620 });
  D.recordPuzzle(prog, "2026-12-17", { solved: true, clean: false, hints: 1 });
  D.recordDeal(prog, "2026-12-18", { ns: -100 });
  // today (19th) not done yet: the streak still stands, counted to yesterday
  assert.deepEqual(D.streak(prog, "2026-12-19"), { current: 3, best: 3 });
  D.recordPuzzle(prog, "2026-12-19", { solved: true, clean: true, hints: 0 });
  assert.deepEqual(D.streak(prog, "2026-12-19"), { current: 4, best: 4 });
  // a missed day breaks it; the best run is kept
  assert.deepEqual(D.streak(prog, "2026-12-21"), { current: 0, best: 4 });
  D.recordDeal(prog, "2026-12-21", { ns: 50 });
  assert.deepEqual(D.streak(prog, "2026-12-21"), { current: 1, best: 4 });
  // the first result of a day stays; a clean solve later still counts as clean
  assert.equal(D.recordDeal(prog, "2026-12-21", { ns: 9999 }).ns, 50);
  assert.equal(D.recordPuzzle(prog, "2026-12-17", { solved: true, clean: true, hints: 0 }).first, false);
  assert.equal(prog.daily["2026-12-17"].puzzle.clean, true);
  assert.equal(prog.daily["2026-12-17"].puzzle.hints, 1);
  // an entry with neither a deal nor a solved puzzle does not count
  prog.daily["2026-12-20"] = {};
  assert.deepEqual(D.streak(prog, "2026-12-21"), { current: 1, best: 4 });
});
