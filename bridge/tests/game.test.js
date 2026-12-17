// Whole deals through the game state machine: turns, illegal actions, saving and restoring, replays, practice deals.
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../engine.js");
const Game = require("../game.js");

const bid = (level, strain) => ({ t: "bid", level, strain });
const P = { t: "pass" };
function playedDeal(seed) {
  for (let s = seed; ; s++) {
    const G = Game.create({ dealNo: 3, seed: s });
    while (G.phase === "bid") Game.applyCall(G, Game.computerCall(G, Game.turnSeat(G)).call);
    if (G.phase === "play") return G;
  }
}

test("a new deal: dealer and vulnerability from the board number, South's turn order", () => {
  const G = Game.create({ dealNo: 2, seed: 7 });
  assert.equal(G.dealer, 1); assert.deepEqual(G.vul, [true, false]);
  assert.equal(Game.turnSeat(G), 1);
  assert.equal(G.phase, "bid");
});

test("illegal calls and cards are refused", () => {
  const G = Game.create({ dealNo: 1, seed: 7 });
  Game.applyCall(G, bid(1, 3));
  assert.throws(() => Game.applyCall(G, bid(1, 2)));
  assert.throws(() => Game.applyCall(G, { t: "xx" }));
  const H = playedDeal(10);
  const seat = Game.turnSeat(H);
  const other = (seat + 1) % 4;
  assert.throws(() => Game.applyCard(H, other, H.hands[other][0]), /turn/);
  Game.applyCard(H, seat, H.hands[seat][0]);
  const next = Game.turnSeat(H), led = E.suitOf(H.trick[0].card);
  const wrong = H.hands[next].find(c => E.suitOf(c) !== led);
  if (wrong !== undefined && H.hands[next].some(c => E.suitOf(c) === led)) assert.throws(() => Game.applyCard(H, next, wrong), /follow/);
});

test("passed-out board", () => {
  const G = Game.create({ dealNo: 1, seed: 7 });
  for (let i = 0; i < 4; i++) Game.applyCall(G, P);
  assert.equal(G.phase, "done");
  assert.ok(G.result.passedOut);
  assert.equal(G.result.nsScore, 0);
});

test("the opening lead comes from declarer's left", () => {
  const G = playedDeal(20);
  assert.equal(G.leader, (G.contract.declarer + 1) % 4);
  assert.equal(Game.turnSeat(G), G.leader);
});

test("saving and restoring in the middle of a deal gives back the same game", () => {
  const G = playedDeal(30);
  for (let i = 0; i < 23; i++) {
    if (G.trick.length === 4) Game.collectTrick(G);
    Game.applyCard(G, Game.turnSeat(G), Game.computerCard(G, Game.turnSeat(G)).card);
  }
  const saved = JSON.parse(JSON.stringify(G));
  const R = Game.restore(saved);
  assert.deepEqual(R.hands, G.hands); assert.deepEqual(R.tricks, G.tricks); assert.deepEqual(R.trick, G.trick);
  assert.deepEqual(R.won, G.won); assert.equal(Game.turnSeat(R), Game.turnSeat(G));
  // a damaged save is refused, not half-loaded
  const bad = JSON.parse(JSON.stringify(G)); bad.tricks[0].cards[1].card = bad.tricks[0].cards[0].card;
  assert.equal(Game.restore(bad), null);
  assert.equal(Game.restore({ v: 2 }), null);
  assert.equal(Game.restore(null), null);
});

test("a version 1 save (the first release) still loads", () => {
  const G = playedDeal(40);
  const v1 = JSON.parse(JSON.stringify(G)); v1.v = 1; delete v1.mode; delete v1.feedback;
  const R = Game.restore(v1);
  assert.equal(R.mode, "duplicate"); assert.equal(R.v, Game.VERSION);
  assert.deepEqual(R.contract, G.contract);
});

test("a finished deal: record, rebuild, and replay from any trick", () => {
  const G = playedDeal(50);
  Game.playOut(G);
  const rec = JSON.parse(JSON.stringify(Game.record(G)));
  const F = Game.fromRecord(rec);
  assert.equal(F.phase, "done");
  assert.deepEqual(F.tricks, G.tricks); assert.deepEqual(F.result.nsScore, G.result.nsScore);
  for (const t of [1, 5, 13]) {
    const R = Game.replayFrom(G, t);
    assert.equal(R.mode, "analysis");
    assert.equal(R.tricks.length, t - 1);
    assert.equal(R.phase, "play");
    assert.equal(R.hands.reduce((a, h) => a + h.length, 0), 52 - 4 * (t - 1));
    assert.deepEqual(R.tricks, G.tricks.slice(0, t - 1));
  }
});

test("practice deals have the contract they promise", () => {
  let seed = 5;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < 5; i++) {
    const d = Game.practiceDeal("declarer", rnd);
    assert.equal(d.contract.declarer % 2, 0);
    const G = Game.create({ mode: "declarer", dealNo: d.dealNo, seed: d.seed, calls: d.calls });
    assert.equal(G.phase, "play"); assert.deepEqual(G.contract, d.contract);
    const f = Game.practiceDeal("defence", rnd);
    assert.equal(f.contract.declarer % 2, 1);
    const b = Game.practiceDeal("bidding", rnd);
    assert.ok(E.hcp(Game.create({ dealNo: b.dealNo, seed: b.seed }).hands0[2]) >= 11);
  }
});

test("a rubber played to the end with whole computer deals", () => {
  let r = E.newRubber(), n = 0;
  while (!r.done && n < 60) {
    n++;
    const vul = E.rubberVul(r);
    const G = Game.create({ mode: "rubber", dealNo: n, seed: n * 31 + 5, dealer: (n - 1) % 4, vul });
    Game.playOut(G);
    r = E.addRubberDeal(r, G.contract, G.contract ? G.won[G.contract.declarer % 2] : 0, G.hands0);
  }
  assert.ok(r.done, "the rubber finished");
  assert.equal(Math.max(...r.games), 2);
  assert.ok(r.bonus === 500 || r.bonus === 700);
});

test("adaptive level: up after 3 wins in 4, down after 3 losses in 4, within the four levels", () => {
  let a = { level: "intermediate", recent: [] };
  for (const w of [true, false, true]) { a = Game.adapt(a, w); assert.equal(a.level, "intermediate"); }
  a = Game.adapt(a, true);
  assert.equal(a.level, "advanced"); assert.deepEqual(a.recent, []); assert.equal(a.changed, 1);
  for (const w of [false, false, true]) a = Game.adapt(a, w);
  assert.equal(a.level, "advanced");
  a = Game.adapt(a, false);
  assert.equal(a.level, "intermediate"); assert.equal(a.changed, -1);
  // two wins and two losses: stay
  a = { level: "advanced", recent: [] };
  for (const w of [true, false, true, false]) a = Game.adapt(a, w);
  assert.equal(a.level, "advanced");
  // bounds
  a = { level: "expert", recent: [true, true, true] }; a = Game.adapt(a, true); assert.equal(a.level, "expert");
  a = { level: "beginner", recent: [false, false, false] }; a = Game.adapt(a, false); assert.equal(a.level, "beginner");
  assert.equal(Game.adapt(null, true).level, "intermediate");
});

test("the convention card stays with the deal: computer bids, records, saves and replays", () => {
  const B = require("../bidding.js");
  const G = Game.create({ mode: "duplicate", dealNo: 4, seed: 1171, conv: B.ALL_CONV });
  assert.deepEqual(Object.keys(G.conv).sort(), Object.keys(B.ALL_CONV).sort());
  while (G.phase === "bid") Game.applyCall(G, Game.computerCall(G, Game.turnSeat(G)).call);
  assert.ok(G.calls.some(c => c.t === "bid" && c.level === 4 && c.strain === 4), "Blackwood in this auction");
  const plain = Game.create({ mode: "duplicate", dealNo: 4, seed: 1171 });
  assert.equal(plain.conv, null);
  while (plain.phase === "bid") Game.applyCall(plain, Game.computerCall(plain, Game.turnSeat(plain)).call);
  assert.ok(!plain.calls.some(c => c.t === "bid" && c.level === 4 && c.strain === 4), "no Blackwood without the card");
  Game.playOut(G);
  const rec = JSON.parse(JSON.stringify(Game.record(G)));
  assert.deepEqual(Game.fromRecord(rec).conv, G.conv);
  assert.deepEqual(Game.replayFrom(Game.fromRecord(rec), 5).conv, G.conv);
  assert.deepEqual(Game.restore(JSON.parse(JSON.stringify(G))).conv, G.conv);
  assert.equal(Game.cardOf({ rkcb: true, nonsense: true, texas: false }).rkcb, true);
  assert.deepEqual(Object.keys(Game.cardOf({ rkcb: true, nonsense: true, texas: false })), ["rkcb"]);
});
