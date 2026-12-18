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

// A deal built by hand: South declares 4♠, West leads the ace of hearts.
const H = s => {   // "AKQ2.K32.Q4.J432" = spades.hearts.diamonds.clubs
  const out = [], parts = s.split(".");
  [3, 2, 1, 0].forEach((suit, i) => { for (const ch of parts[i]) if (ch !== "-") out.push(E.cardOf(suit, "23456789TJQKA".indexOf(ch))); });
  return out;
};
const C = t => E.cardOf("CDHS".indexOf(t[t.length - 1]), "23456789TJQKA".indexOf(t[0]));
function signalDeal(eastHearts, southHearts) {
  const hands = [H("KQJ.J43.AKQ2.432"), H("6." + eastHearts + ".JT987.QJT9"), H("AT987." + southHearts + ".3.AK5"), H("5432.AQ5.654.876")];
  return { hands, trump: 3, declarer: 2, tricks: [], trick: [], leader: 3, need: 10, won: [0, 0] };
}
function playCard(g, seat, card) { g.hands[seat] = g.hands[seat].filter(c => c !== card); g.trick.push({ seat, card }); }

test("signals: attitude on partner's lead, read when partner leads again; count on declarer's lead", () => {
  P.debug = true;
  try {
    // East holds the king: a high spot card (8♥) asks West to continue
    let g = signalDeal("K82", "T976");
    playCard(g, 3, C("AH")); playCard(g, 0, C("3H"));
    let r = P.choose(g, 1, "advanced");
    assert.equal(E.cardName(r.card), "8♥", r.why);
    assert.match(r.why, /attitude/);
    // West reads it: after the trick, West continues hearts with the queen
    playCard(g, 1, r.card); playCard(g, 2, C("6H"));
    g.tricks.push({ leader: 3, cards: g.trick, winner: 3 }); g.trick = []; g.leader = 3; g.won = [0, 1];
    r = P.choose(g, 3, "advanced");
    assert.equal(E.cardName(r.card), "Q♥", r.why);
    assert.match(r.why, /asked you to continue/);
    // with signals switched off, the same position is played without them
    P.signals = false;
    assert.doesNotMatch(P.choose(g, 3, "advanced").why, /asked you/);
    P.signals = true;
    // no honour in hearts: the lowest card says "no"
    g = signalDeal("872", "KT96");
    playCard(g, 3, C("AH")); playCard(g, 0, C("3H"));
    r = P.choose(g, 1, "advanced");
    assert.equal(E.cardName(r.card), "2♥", r.why);
    assert.match(r.why, /do not want/);
    // count: declarer leads a club; West (three clubs: odd) plays the lowest
    g = signalDeal("K82", "T976");
    g.tricks.push({ leader: 3, cards: [{ seat: 3, card: C("2S") }, { seat: 0, card: C("JS") }, { seat: 1, card: C("6S") }, { seat: 2, card: C("AS") }], winner: 2 });
    for (const [s, c] of [[3, "2S"], [0, "JS"], [1, "6S"], [2, "AS"]]) g.hands[s] = g.hands[s].filter(x => x !== C(c));
    g.leader = 2; g.won = [1, 0];
    playCard(g, 2, C("5C"));
    r = P.choose(g, 3, "advanced");
    assert.equal(E.cardName(r.card), "6♣", r.why);
    assert.match(r.why, /odd number/);
  } finally { P.debug = false; P.signals = true; }
});

test("the coach: expert analysis tries every card on layouts it may see, and counts sure tricks", () => {
  let G;
  for (let s = 1; ; s++) { G = Game.create({ dealNo: 3, seed: s * 31 }); while (G.phase === "bid") Game.applyCall(G, Game.computerCall(G, Game.turnSeat(G)).call); if (G.phase === "play") break; }
  P.debug = true;
  try {
    assert.equal(Game.coachAnalyse(G, Game.turnSeat(G)), null, "nothing to analyse at the opening lead");
    for (let k = 0; k < 6 || E.legalPlays(G.hands[Game.turnSeat(G)], G.trick).length < 2; k++) { const s = Game.turnSeat(G); Game.applyCard(G, s, Game.computerCard(G, s).card); if (G.trick.length === 4) Game.collectTrick(G); }
    const seat = Game.turnSeat(G);
    const a = Game.coachAnalyse(G, seat, { ms: 400, samples: 6, min: 2 });   // a peek at a hidden hand would throw
    const legal = E.legalPlays(G.hands[seat], G.trick);
    assert.equal(a.table.length, legal.length);
    assert.ok(a.layouts >= 2);
    assert.ok(a.table.every(t => t.tricks >= 0 && t.tricks <= 13));
    const ci = Game.coachInfo(G, G.contract.declarer);
    assert.equal(ci.isDecl, true);
    assert.equal(ci.sure.length, 4);
    const di = Game.coachInfo(G, (G.contract.declarer + 1) % 4);
    assert.equal(di.isDecl, false);
    assert.ok(Array.isArray(di.signals));
  } finally { P.debug = false; }
});
