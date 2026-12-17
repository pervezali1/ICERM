// Rules: the deck, boards, the auction, declarer, following suit and winning tricks.
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../engine.js");

const bid = (level, strain) => ({ t: "bid", level, strain });
const P = { t: "pass" }, X = { t: "x" }, XX = { t: "xx" };
const has = (list, c) => list.some(x => E.sameCall(x, c));

test("every deal has 52 different cards, 13 in each hand, and the same seed gives the same deal", () => {
  for (let seed = 1; seed <= 500; seed++) {
    const d = E.dealCards(seed * 2654435761);
    assert.equal(d.length, 4);
    for (const h of d) assert.equal(h.length, 13);
    const all = new Set(d.flat());
    assert.equal(all.size, 52);
    for (const c of all) assert.ok(c >= 0 && c < 52);
  }
  assert.deepEqual(E.dealCards(42), E.dealCards(42));
  assert.notDeepEqual(E.dealCards(42), E.dealCards(43));
});

test("the shuffle is fair: each card lands in each hand about a quarter of the time", () => {
  const counts = Array.from({ length: 52 }, () => [0, 0, 0, 0]);
  const N = 4000;
  for (let s = 0; s < N; s++) E.dealCards(s * 7919 + 1).forEach((h, seat) => h.forEach(c => counts[c][seat]++));
  for (const row of counts) for (const n of row) assert.ok(Math.abs(n / N - 0.25) < 0.035, "share " + n / N);
});

test("boards: dealer and vulnerability follow the 16-board cycle", () => {
  const vul = ["none", "ns", "ew", "both", "ns", "ew", "both", "none", "ew", "both", "none", "ns", "both", "none", "ns", "ew"];
  for (let n = 1; n <= 32; n++) {
    const b = E.boardInfo(n);
    assert.equal(b.dealer, (n - 1) % 4);
    assert.equal(b.vulName, vul[(n - 1) % 16]);
  }
});

test("auction: bids must go up; double and redouble only when allowed", () => {
  // North deals and opens 1♠
  let calls = [bid(1, 3)];
  let legal = E.legalCalls(0, calls);
  assert.ok(!has(legal, bid(1, 3)) && !has(legal, bid(1, 2)) && has(legal, bid(1, 4)) && has(legal, bid(7, 4)));
  assert.ok(has(legal, X) && !has(legal, XX), "East may double, not redouble");
  calls = [bid(1, 3), X];
  legal = E.legalCalls(0, calls);
  assert.ok(has(legal, XX) && !has(legal, X), "South may redouble partner's doubled bid");
  calls = [bid(1, 3), P];
  assert.ok(!has(E.legalCalls(0, calls), X), "South can't double partner");
  calls = [bid(1, 3), P, P];
  assert.ok(has(E.legalCalls(0, calls), X), "West may double in the pass-out seat");
  calls = [bid(1, 3), X, P, P];
  assert.ok(has(E.legalCalls(0, calls), XX), "North may redouble");
  calls = [bid(1, 3), X, XX];
  legal = E.legalCalls(0, calls);
  assert.ok(!has(legal, X) && !has(legal, XX));
  assert.deepEqual(E.legalCalls(0, [bid(7, 4)]).map(E.callText), ["Pass", "Double"]);
  assert.ok(!E.isLegal(0, [], X));
});

test("auction: when it ends, and a passed-out board", () => {
  assert.equal(E.auctionState(0, [P, P, P]).over, false);
  const out = E.auctionState(0, [P, P, P, P]);
  assert.ok(out.over && out.passedOut);
  assert.equal(E.contractOf(0, [P, P, P, P]), null);
  assert.equal(E.auctionState(0, [P, P, P, bid(1, 0)]).over, false);
  assert.ok(E.auctionState(0, [P, P, P, bid(1, 0), P, P, P]).over);
  assert.equal(E.auctionState(0, [bid(1, 0), X, P, P]).over, false);
  assert.ok(E.auctionState(0, [bid(1, 0), X, P, P, P]).over);
  assert.deepEqual(E.legalCalls(0, [P, P, P, P]), []);
});

test("declarer is the first player of the winning side to name the strain", () => {
  // N 1♥ P 4♥ P P P: North
  assert.equal(E.contractOf(0, [bid(1, 2), P, bid(4, 2), P, P, P]).declarer, 0);
  // N 1♣ P 1♥ P 2♥ P 4♥: South named hearts first
  assert.equal(E.contractOf(0, [bid(1, 0), P, bid(1, 2), P, bid(2, 2), P, bid(4, 2), P, P, P]).declarer, 2);
  // East deals: E 1♠ S 2♥ W 2♠ N 3♥ E 3♠ (all pass): East
  const k = E.contractOf(1, [bid(1, 3), bid(2, 2), bid(2, 3), bid(3, 2), bid(3, 3), P, P, P]);
  assert.deepEqual(k, { level: 3, strain: 3, doubled: 0, declarer: 1 });
  // doubled and redoubled
  assert.equal(E.contractOf(0, [bid(1, 4), X, P, P, P]).doubled, 1);
  assert.equal(E.contractOf(0, [bid(1, 4), X, XX, P, P, P]).doubled, 2);
  // a new bid cancels a double
  assert.equal(E.contractOf(0, [bid(1, 4), X, bid(2, 0), P, P, P]).doubled, 0);
});

test("following suit and winning tricks", () => {
  const c = (s, r) => E.cardOf(s, r);
  const hand = [c(2, 3), c(2, 10), c(0, 5)];
  assert.deepEqual(E.legalPlays(hand, [{ seat: 0, card: c(2, 12) }]).sort(), [c(2, 3), c(2, 10)].sort());
  assert.deepEqual(E.legalPlays(hand, [{ seat: 0, card: c(3, 12) }]).length, 3, "void: any card");
  assert.equal(E.legalPlays(hand, []).length, 3);
  const trick = [{ seat: 0, card: c(1, 12) }, { seat: 1, card: c(1, 3) }, { seat: 2, card: c(3, 0) }, { seat: 3, card: c(1, 9) }];
  assert.equal(E.trickWinner(trick, 3), 2, "a trump wins");
  assert.equal(E.trickWinner(trick, 4), 0, "no trumps: highest of the suit led");
  assert.equal(E.trickWinner(trick, 0), 0, "a discard of another suit never wins");
  const over = [{ seat: 0, card: c(1, 12) }, { seat: 1, card: c(3, 0) }, { seat: 2, card: c(3, 5) }, { seat: 3, card: c(1, 9) }];
  assert.equal(E.trickWinner(over, 3), 2, "the higher trump wins");
});

test("hand features", () => {
  const c = (s, r) => E.cardOf(s, r);
  const h = [c(3, 12), c(2, 11), c(1, 10), c(0, 9), c(3, 0)];
  assert.equal(E.hcp(h), 10);
  assert.deepEqual(E.suitLengths(h), [1, 1, 1, 2]);
  assert.ok(E.isBalanced([4, 3, 3, 3]) && E.isBalanced([2, 4, 4, 3]) && E.isBalanced([5, 3, 3, 2]));
  assert.ok(!E.isBalanced([5, 4, 2, 2]) && !E.isBalanced([4, 4, 4, 1]));
  assert.equal(E.dealCards(9).reduce((a, x) => a + E.hcp(x), 0), 40);
});
