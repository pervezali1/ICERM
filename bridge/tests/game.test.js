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

test("sharing a deal: the link round-trips, the result is scored the same way, bad links are refused", () => {
  // a finished rubber-style deal with its own dealer and vulnerability (not the board's)
  const G = Game.create({ mode: "rubber", dealNo: 3, seed: 4242, dealer: 1, vul: [true, false] });
  Game.playOut(G);
  assert.equal(G.phase, "done");
  const p = Game.shareParams(G);
  assert.deepEqual([p.seed, p.deal, p.dealer, p.vul], [4242, 3, 1, "ns"]);
  const url = new URLSearchParams(Object.entries(p).map(([k, v]) => [k, String(v)]));
  const sh = Game.parseShare(k => url.get(k));
  assert.deepEqual([sh.seed, sh.dealNo, sh.dealer, sh.vul], [4242, 3, 1, [true, false]]);
  // the same cards come back from the seed
  const H = Game.create({ mode: "shared", dealNo: sh.dealNo, seed: sh.seed, dealer: sh.dealer, vul: sh.vul });
  assert.deepEqual(H.hands0, G.hands0);
  assert.equal(H.dealer, G.dealer); assert.deepEqual(H.vul, G.vul);
  // the sharer's result, scored for North-South at duplicate: same as the game's own duplicate score
  if (G.contract) {
    assert.deepEqual(sh.friend.contract, { level: G.contract.level, strain: G.contract.strain, doubled: G.contract.doubled, declarer: G.contract.declarer });
    assert.equal(sh.friend.tricks, G.result.declTricks);
    const side = G.contract.declarer % 2, s = E.scoreDeal(G.contract, G.result.declTricks, G.vul[side]).score;
    assert.equal(Game.friendScore(sh.friend, sh.vul), side === 0 ? s : -s);
  } else assert.deepEqual(sh.friend, { passedOut: true });
  // a deal not finished yet carries no result
  assert.equal(Game.shareParams(Game.create({ dealNo: 5, seed: 9 })).r, undefined);
  // known scores: 4♠ doubled by South, 10 tricks, NS vulnerable = +790; 3NT by East vulnerable, 8 tricks = +100 to NS
  const get = o => k => o[k] === undefined ? null : o[k];
  const a = Game.parseShare(get({ seed: "12345", deal: "7", dealer: "2", vul: "ns", r: "4SX-S-10" }));
  assert.equal(Game.friendScore(a.friend, a.vul), 790);
  assert.equal(Game.friendScore({ contract: { level: 3, strain: 4, doubled: 0, declarer: 1 }, tricks: 8 }, [false, true]), 100);
  assert.equal(Game.friendScore({ passedOut: true }, [false, false]), 0);
  // missing dealer and vulnerability: the board's own
  const b = Game.parseShare(get({ seed: "99", deal: "2" }));
  assert.equal(b.dealer, 1); assert.deepEqual(b.vul, [true, false]); assert.equal(b.friend, null);
  // refused or ignored
  for (const seed of ["", "abc", "-5", "1.5", "99999999999", "4294967296"]) assert.equal(Game.parseShare(get({ seed })), null, seed);
  assert.equal(Game.parseShare(get({ seed: "5", deal: "0" })).dealNo, 1);
  assert.equal(Game.parseShare(get({ seed: "5", dealer: "7" })).dealer, 0);
  for (const r of ["8S-S-10", "4S-S-14", "4Q-S-10", "4S-X-10", "<script>"]) assert.equal(Game.parseShare(get({ seed: "5", r })).friend, null, r);
  // a shared deal is a practice-like mode, kept through save and restore and in its record
  assert.equal(Game.MODES.shared.counts, false);
  H.shared = { friend: sh.friend };
  assert.deepEqual(Game.restore(JSON.parse(JSON.stringify(H))).shared, H.shared);
  Game.playOut(H);
  const rec = Game.record(H);
  assert.deepEqual(Game.fromRecord(JSON.parse(JSON.stringify(rec))).shared, H.shared);
});
