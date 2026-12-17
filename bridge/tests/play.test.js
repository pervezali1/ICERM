// The computer's card play: legal cards only, and no peeking at hands a player may not see.
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../engine.js");
const P = require("../play.js");
const Game = require("../game.js");


test("the view a computer player gets hides the right hands", () => {
  // Find a deal that is played (not passed out)
  let G;
  for (let s = 1; ; s++) { G = Game.create({ dealNo: 1, seed: s }); while (G.phase === "bid") Game.applyCall(G, Game.computerCall(G, Game.turnSeat(G)).call); if (G.phase === "play") break; }
  const decl = G.contract.declarer, dummy = (decl + 2) % 4, lho = (decl + 1) % 4, rho = (decl + 3) % 4;
  const hidden = (v, s) => !!v.hands[s].hidden;
  let v = P.maskedView(Game.playView(G), lho);           // opening leader: only its own hand
  assert.deepEqual([0, 1, 2, 3].map(s => hidden(v, s)), [0, 1, 2, 3].map(s => s !== lho));
  assert.equal(v.hands[decl].length, 13, "but it knows how many cards each hand holds");
  Game.applyCard(G, lho, Game.computerCard(G, lho).card);
  v = P.maskedView(Game.playView(G), rho);              // after the lead: its own hand and dummy
  assert.deepEqual([0, 1, 2, 3].map(s => hidden(v, s)), [0, 1, 2, 3].map(s => s !== rho && s !== dummy));
  v = P.maskedView(Game.playView(G), dummy);            // dummy's card is chosen by declarer
  assert.deepEqual([0, 1, 2, 3].map(s => hidden(v, s)), [0, 1, 2, 3].map(s => s !== decl && s !== dummy));
  v = P.maskedView(Game.playView(G), decl);
  assert.deepEqual([0, 1, 2, 3].map(s => hidden(v, s)), [0, 1, 2, 3].map(s => s !== decl && s !== dummy));
  assert.throws(() => v.hands[lho].some(() => true), "reading a hidden hand fails");
});

test("40 deals played by the computer: legal cards, no peeking (a peek would throw), scores add up", () => {
  P.debug = true;
  try {
    let played = 0;
    for (let n = 1; n <= 40; n++) {
      const G = Game.create({ dealNo: n, seed: n * 6007 + 1 });
      Game.playOut(G);                                   // applyCard throws on any illegal card
      assert.equal(G.phase, "done");
      if (G.result.passedOut) continue;
      played++;
      assert.equal(G.tricks.length, 13);
      assert.equal(G.won[0] + G.won[1], 13);
      const cards = G.tricks.flatMap(t => t.cards.map(p => p.card));
      assert.equal(new Set(cards).size, 52);
      for (const t of G.tricks) assert.equal(t.winner, E.trickWinner(t.cards, G.contract.strain));
      const side = G.contract.declarer % 2;
      assert.equal(G.result.score, E.scoreDeal(G.contract, G.won[side], G.vul[side]).score);
      assert.equal(G.result.nsScore, side === 0 ? G.result.score : -G.result.score);
    }
    assert.ok(played >= 30);
  } finally { P.debug = false; }
});

test("the hint for South explains its card", () => {
  for (let s = 1; s < 50; s++) {
    const G = Game.create({ dealNo: 1, seed: s });
    while (G.phase === "bid") Game.applyCall(G, Game.computerCall(G, Game.turnSeat(G)).call);
    if (G.phase !== "play") continue;
    while (G.phase === "play" && Game.turnSeat(G) !== 2) {
      if (G.trick.length === 4) { Game.collectTrick(G); continue; }
      Game.applyCard(G, Game.turnSeat(G), Game.computerCard(G, Game.turnSeat(G)).card);
    }
    if (G.phase !== "play") continue;
    const r = Game.computerCard(G, 2);
    assert.ok(E.legalPlays(G.hands[2], G.trick).includes(r.card));
    assert.ok(r.why.length > 10);
    return;
  }
});

test("every difficulty level plays legal cards without peeking", () => {
  P.debug = true;
  try {
    for (const level of ["beginner", "intermediate", "advanced", "expert"]) {
      for (let n = 1; n <= 4; n++) {
        const G = Game.create({ dealNo: n, seed: n * 4099 + 7 });
        Game.playOut(G, { level });
        assert.equal(G.phase, "done", level);
        if (!G.result.passedOut) assert.equal(G.won[0] + G.won[1], 13, level);
      }
    }
  } finally { P.debug = false; }
});

test("levels: partner never below Advanced; weaker levels slip, stronger ones don't", () => {
  assert.deepEqual([0, 1, 2, 3].map(s => Game.seatLevel("beginner", s)), ["advanced", "beginner", "advanced", "beginner"]);
  assert.deepEqual([0, 1, 2, 3].map(s => Game.seatLevel("expert", s)), ["expert", "expert", "expert", "expert"]);
  assert.equal(Game.seatLevel("nonsense", 1), "advanced");
  // with a random number that always says "slip", a beginner plays another card than an advanced player would
  const realRandom = P.random;
  try {
    P.random = () => 0;
    let differs = 0, total = 0;
    for (let s = 1; s < 40 && total < 10; s++) {
      const G = Game.create({ dealNo: 1, seed: s });
      while (G.phase === "bid") Game.applyCall(G, Game.computerCall(G, Game.turnSeat(G)).call);
      if (G.phase !== "play") continue;
      const seat = Game.turnSeat(G);
      const legal = E.legalPlays(G.hands[seat], G.trick);
      if (legal.length < 2) continue;
      total++;
      const a = Game.computerCard(G, seat, "advanced"), b = Game.computerCard(G, seat, "beginner");
      assert.ok(legal.includes(b.card));
      if (a.card !== b.card) { differs++; assert.ok(b.slip); }
    }
    assert.equal(differs, total, "a forced slip always changes the card");
  } finally { P.random = realRandom; }
});
