// Scoring against reference values from the standard duplicate scoring table, plus rubber, IMPs and matchpoints.
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../engine.js");

const k = (level, strain, doubled = 0, declarer = 2) => ({ level, strain, doubled, declarer });
const C = 0, D = 1, H = 2, S = 3, NT = 4;
const dup = (kk, tricks, vul) => E.scoreDeal(kk, tricks, vul).score;

test("duplicate: contracts made, not vulnerable and vulnerable", () => {
  const cases = [
    [k(1, NT), 7, false, 90], [k(1, NT), 7, true, 90], [k(2, S), 8, false, 110], [k(2, S), 9, false, 140],
    [k(3, NT), 9, false, 400], [k(3, NT), 9, true, 600], [k(3, NT), 10, false, 430],
    [k(4, H), 10, false, 420], [k(4, H), 10, true, 620], [k(4, S), 11, false, 450],
    [k(5, C), 11, false, 400], [k(5, D), 11, true, 600],
    [k(6, S), 12, false, 980], [k(6, S), 12, true, 1430], [k(6, NT), 12, false, 990], [k(6, NT), 12, true, 1440],
    [k(7, NT), 13, false, 1520], [k(7, NT), 13, true, 2220], [k(7, C), 13, false, 1440], [k(7, C), 13, true, 2140]
  ];
  for (const [kk, t, v, want] of cases) assert.equal(dup(kk, t, v), want, E.contractText(kk) + " " + t + (v ? " vul" : ""));
});

test("duplicate: doubled and redoubled contracts made", () => {
  const cases = [
    [k(1, C, 1), 7, false, 140], [k(1, C, 1), 7, true, 140], [k(1, C, 1), 8, false, 240], [k(1, C, 1), 8, true, 340],
    [k(2, C, 1), 8, false, 180], [k(2, H, 1), 8, false, 470], [k(2, H, 1), 8, true, 670],
    [k(1, NT, 2), 7, false, 560], [k(1, NT, 2), 7, true, 760], [k(1, H, 2), 7, false, 520], [k(1, H, 2), 7, true, 720],
    [k(4, S, 1), 10, false, 590], [k(4, S, 1), 10, true, 790], [k(3, NT, 1), 9, false, 550], [k(3, NT, 1), 9, true, 750],
    [k(6, S, 1), 12, true, 1660], [k(7, NT, 2), 13, true, 2980], [k(1, NT, 1), 8, true, 380], [k(4, S, 2), 10, false, 880]
  ];
  for (const [kk, t, v, want] of cases) assert.equal(dup(kk, t, v), want, E.contractText(kk) + " " + t + (v ? " vul" : ""));
});

test("duplicate: undertricks", () => {
  assert.equal(dup(k(4, S), 9, false), -50);
  assert.equal(dup(k(4, S), 9, true), -100);
  assert.equal(dup(k(3, NT), 7, true), -200);
  const nvX = [-100, -300, -500, -800, -1100, -1400];
  nvX.forEach((want, i) => assert.equal(dup(k(4, S, 1), 9 - i, false), want, "nv doubled down " + (i + 1)));
  const vX = [-200, -500, -800, -1100, -1400];
  vX.forEach((want, i) => assert.equal(dup(k(4, S, 1), 9 - i, true), want, "vul doubled down " + (i + 1)));
  assert.equal(dup(k(4, S, 2), 9, false), -200);
  assert.equal(dup(k(7, NT, 2), 0, true), -7600);    // the largest possible penalty
});

test("duplicate: the score lines add up to the score", () => {
  for (let level = 1; level <= 7; level++) for (let strain = 0; strain < 5; strain++) for (let dbl = 0; dbl < 3; dbl++)
    for (let t = 0; t <= 13; t++) for (const v of [false, true]) {
      const r = E.scoreDeal(k(level, strain, dbl), t, v);
      assert.equal(r.lines.reduce((a, l) => a + l[1], 0), r.score);
      assert.equal(r.made, t >= level + 6);
    }
});

test("rubber: games, vulnerability and a 2-1 rubber bonus", () => {
  let r = E.newRubber();
  r = E.addRubberDeal(r, k(2, S, 0, 2), 8, null);          // NS 60 below, no game
  assert.deepEqual(r.part, [60, 0]); assert.deepEqual(r.games, [0, 0]);
  r = E.addRubberDeal(r, k(3, NT, 0, 1), 9, null);         // EW game; the line is drawn
  assert.deepEqual(r.games, [0, 1]); assert.deepEqual(r.part, [0, 0]);
  assert.deepEqual(E.rubberVul(r), [false, true]);
  r = E.addRubberDeal(r, k(4, H, 0, 0), 10, null);         // NS game, game all
  assert.deepEqual(r.games, [1, 1]); assert.deepEqual(E.rubberVul(r), [true, true]);
  r = E.addRubberDeal(r, k(1, NT, 0, 3), 7, null);         // EW part-score 40
  assert.deepEqual(r.part, [0, 40]);
  r = E.addRubberDeal(r, k(2, S, 1, 2), 8, null);          // NS 2♠ doubled = 120 below + 50: game and rubber
  assert.equal(r.done, true); assert.equal(r.winner, 0); assert.equal(r.bonus, 500);
  const t = E.rubberTotals(r);
  assert.equal(t.ns, 60 + 120 + 120 + 50 + 500);
  assert.equal(t.ew, 100 + 40);
  // the line in the rubber history (version 8)
  assert.deepEqual(E.rubberSummary(r), { done: true, winner: 0, games: [2, 1], ns: 850, ew: 140, net: 710, deals: 5, bonus: 500 });
  assert.throws(() => E.addRubberDeal(r, k(1, C, 0, 2), 7, null));
});

test("rubber: 2-0 bonus, undertricks above the line, no game bonus per deal", () => {
  let r = E.newRubber();
  r = E.addRubberDeal(r, k(4, S, 0, 2), 11, null);           // 120 below + 30 above
  assert.deepEqual(r.below, [120, 0]); assert.deepEqual(r.above, [30, 0]);
  r = E.addRubberDeal(r, k(3, NT, 0, 1), 7, null);            // EW down 2 not vul: 100 to NS above
  assert.deepEqual(r.above, [130, 0]);
  r = E.addRubberDeal(r, k(3, NT, 0, 0), 9, null);
  assert.equal(r.done, true); assert.equal(r.bonus, 700);
  assert.equal(E.rubberTotals(r).ns, 120 + 30 + 100 + 100 + 700);
});

test("rubber: vulnerable undertricks and slam bonuses use rubber vulnerability", () => {
  let r = E.newRubber();
  r = E.addRubberDeal(r, k(4, H, 0, 0), 10, null);           // NS now vulnerable
  r = E.addRubberDeal(r, k(4, H, 0, 2), 9, null);            // down 1 vulnerable: 100 to EW
  assert.equal(r.above[1], 100);
  r = E.addRubberDeal(r, k(6, S, 0, 2), 12, null);           // vulnerable small slam: 750, and the rubber (700)
  assert.equal(r.above[0], 750 + 700);
});

test("rubber: honours", () => {
  const cardOf = E.cardOf;
  const hands = [[], [], [], []];
  // North holds A K Q J of spades; East holds the 10
  hands[0] = [cardOf(3, 12), cardOf(3, 11), cardOf(3, 10), cardOf(3, 9)];
  hands[1] = [cardOf(3, 8)];
  assert.deepEqual(E.honours(hands, 3), { seat: 0, side: 0, points: 100, text: "Four trump honours in one hand" });
  hands[0].push(cardOf(3, 8)); hands[1] = [];
  assert.equal(E.honours(hands, 3).points, 150);
  assert.equal(E.honours(hands, 2), null);
  const aces = [[], [], [], [0, 1, 2, 3].map(s => cardOf(s, 12))];
  assert.deepEqual(E.honours(aces, 4), { seat: 3, side: 1, points: 150, text: "Four aces in one hand" });
  // defenders holding honours still score them
  const s = E.scoreRubberDeal(k(3, NT, 0, 2), 9, false, aces);
  assert.deepEqual(s.below, [100, 0]); assert.deepEqual(s.above, [0, 150]);
});

test("rubber: an unfinished rubber", () => {
  let r = E.newRubber();
  r = E.addRubberDeal(r, k(4, S, 0, 2), 10, null);
  r = E.addRubberDeal(r, k(2, D, 0, 1), 8, null);
  const t = E.rubberTotals(r, true);
  assert.deepEqual(t.extra, [300, 100]);
  assert.equal(t.ns, 120 + 300); assert.equal(t.ew, 40 + 100);
});

test("IMPs (WBF scale)", () => {
  const cases = [[0, 0], [10, 0], [20, 1], [40, 1], [50, 2], [80, 2], [90, 3], [120, 3], [130, 4], [170, 5], [210, 5],
    [220, 6], [420, 9], [430, 10], [450, 10], [490, 10], [500, 11], [590, 11], [600, 12], [740, 12], [750, 13],
    [1000, 14], [1100, 15], [1500, 17], [2000, 19], [2990, 21], [3000, 22], [3990, 23], [4000, 24], [7600, 24], [-110, -3], [-620, -12]];
  for (const [d, want] of cases) assert.equal(E.imps(d), want, "difference " + d);
});

test("matchpoints", () => {
  assert.deepEqual(E.matchpoints(420, [420, 450, 170, -50]), { mp: 5, top: 8, pct: 62.5 });
  assert.equal(E.matchpoints(-50, [420, 450]).pct, 0);
  assert.equal(E.matchpoints(100, []).pct, 50);
});

test("suit split odds", () => {
  const five = E.splitOdds(5);
  const p = (a) => five.find(o => o.a === a).p;
  assert.equal((p(3) * 100).toFixed(1), "67.8");
  assert.equal((p(4) * 100).toFixed(1), "28.3");
  assert.equal((p(5) * 100).toFixed(1), "3.9");
  for (let n = 0; n <= 13; n++) assert.ok(Math.abs(E.splitOdds(n).reduce((a, o) => a + o.p, 0) - 1) < 1e-9);
});
