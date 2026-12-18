// The mathematics lab (maths.js): exact figures against textbook values and independent counts, and every
// simulation within a few standard errors of its exact figure.
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../engine.js");
const M = require("../maths.js");

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || "") + " " + a + " vs " + b);
const within = (got, n, p, msg) => near(got / n, p, 4 * Math.sqrt(p * (1 - p) / n) + 1e-9, msg);   // 4 standard errors

test("suit breaks match the textbook table", () => {
  const t = M.splitsTogether(5).map(x => [x.split, +(100 * x.p).toFixed(2)]);
  assert.deepEqual(t, [["3-2", 67.83], ["4-1", 28.26], ["5-0", 3.91]]);
  const four = Object.fromEntries(M.splitsTogether(4).map(x => [x.split, +(100 * x.p).toFixed(2)]));
  assert.deepEqual(four, { "2-2": 40.7, "3-1": 49.74, "4-0": 9.57 });
  const six = Object.fromEntries(M.splitsTogether(6).map(x => [x.split, +(100 * x.p).toFixed(2)]));
  assert.deepEqual(six, { "3-3": 35.53, "4-2": 48.45, "5-1": 14.53, "6-0": 1.49 });
  for (let m = 1; m <= 8; m++) near(M.splits(m).reduce((a, x) => a + x.p, 0), 1, 1e-12, "sum " + m);
  // engine's own table (used by the Academy) agrees
  for (const s of E.splitOdds(5)) near(s.p, M.splitsTogether(5).find(x => x.split === s.a + "-" + s.b).p, 1e-12);
});

test("vacant places: West with 7 unknown cards and East with 12", () => {
  near(M.vacantWest(7, 12), 7 / 19, 1e-12);
  const s = M.splits(1, 7, 12);
  near(s.find(x => x.west === 1).p, 7 / 19, 1e-12);
  near(M.splits(3, 7, 12).reduce((a, x) => a + x.p, 0), 1, 1e-12);
  const r = M.simulateSplits(3, 7, 12, 20000, E.rng(11));
  M.splits(3, 7, 12).forEach(x => within(r.west[x.west], r.n, x.p, "vacant " + x.west));
  const r2 = M.simulateSplits(5, 13, 13, 20000, E.rng(12));
  M.splits(5).forEach(x => within(r2.west[x.west], r2.n, x.p, "5 missing " + x.west));
});

test("restricted choice: the finesse is about 65% when East may drop either honour", () => {
  const r = M.restricted(4);
  // exact counts: East holding the queen alone is C(22,12) deals for East's other cards, Q-J alone C(22,11)
  near(r.finesse, 646646 / (646646 + 705432 / 2), 1e-12);
  near(r.finesse, 0.647, 0.001);
  near(M.restricted(4, "always").finesse, 646646 / (646646 + 705432), 1e-12);
  for (const m of [3, 4, 5, 6]) {
    const x = M.restricted(m), sim = M.simulateRestricted(m, 60000, E.rng(30 + m));
    assert.ok(sim.kept > 1000);
    within(sim.finesse, sim.kept, x.finesse, "restricted " + m);
    const y = M.restricted(m, "always"), sy = M.simulateRestricted(m, 60000, E.rng(40 + m), "always");
    within(sy.finesse, sy.kept, y.finesse, "always " + m);
  }
});

test("high-card points: average 10, and partner's points given your hand", () => {
  const p = M.hcpDist();
  near(p.reduce((a, x) => a + x, 0), 1, 1e-12);
  near(M.mean(p), 10, 1e-9);
  near(p[10], 0.0941, 0.0001);                 // the most likely count
  near(M.atLeast(p, 0), 1, 1e-12);
  assert.equal(p[38], 0);                      // 37 is the most a hand can hold
  assert.ok(p[37] > 0);
  // random hands from the engine's dealer agree
  const n = 20000, rnd = E.rng(5), count = new Array(41).fill(0);
  for (let i = 0; i < n / 4; i++) for (const h of E.dealCards((rnd() * 4294967296) >>> 0)) count[E.hcp(h)]++;
  within(count.slice(12).reduce((a, x) => a + x, 0), n, M.atLeast(p, 12), "12+ points");
  within(count[10], n, p[10], "10 points");
  // given your hand: partner's average is a third of what is left
  const hand = E.sortHand(E.dealCards(77)[2]), mine = E.hcp(hand);
  const q = M.hcpDist(M.unseenCounts(hand), 13);
  near(M.mean(q), (40 - mine) / 3, 1e-9);
  const sim = M.simulatePartner(hand, 3, 20000, E.rng(9));
  const need = Math.max(0, 25 - mine);
  within(sim.hcp.slice(need).reduce((a, x) => a + x, 0), sim.n, M.atLeast(q, need), "game values");
  // partner's length in a suit
  const mySp = hand.filter(c => Math.floor(c / 13) === 3).length, L = M.lengthDist(mySp);
  near(L.reduce((a, x) => a + x, 0), 1, 1e-12);
  near(L.reduce((a, x, l) => a + x * l, 0), (13 - mySp) / 3, 1e-9);
  within(sim.len.slice(3).reduce((a, x) => a + x, 0), sim.n, L.slice(3).reduce((a, x) => a + x, 0), "3+ spades");
});

test("the value of a sacrifice", () => {
  // They bid 4♥ vulnerable (620); you sacrifice in 4♠ not vulnerable, two down doubled (-300).
  const r = M.sacrifice({ level: 4, strain: 2 }, true, { level: 4, strain: 3 }, false, 2, 0.7);
  assert.equal(r.make, 620); assert.equal(r.set, 100); assert.equal(r.sac, -300);
  near(r.pass, 0.7 * -620 + 0.3 * 100, 1e-9);
  near(r.breakEven, 400 / 720, 1e-12);
  assert.ok(r.gainPts > 0);
  // at the break-even chance the two choices score the same
  const b = M.sacrifice({ level: 4, strain: 2 }, true, { level: 4, strain: 3 }, false, 2, r.breakEven);
  near(b.gainPts, 0, 1e-9);
  // 3NT not vulnerable (400) against 5♣ doubled four down not vulnerable (-800): never pays
  const c = M.sacrifice({ level: 3, strain: 4 }, false, { level: 5, strain: 0 }, false, 4, 1);
  assert.equal(c.make, 400); assert.equal(c.sac, -800);
  assert.ok(c.breakEven > 1 && c.gainPts < 0);
  // IMPs against a team-mate who lets them play: 620 + -300 = +320 is 8 IMPs; -300 - 100 = -400 is -9
  near(r.gainImps, 0.7 * 8 + 0.3 * -9, 1e-9);
});

test("margin of a simulated proportion", () => {
  near(M.margin(0.5, 10000), 0.01, 1e-12);
  assert.ok(M.margin(0, 100) > 0);
});
