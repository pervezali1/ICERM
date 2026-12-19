// The computer field (field.js): eight computer tables play the same deal. Checks that every table plays a legal
// deal, that a table's result is repeatable (the same on every device), that a seeded computer player still sees only
// what it may see, and the matchpoint and IMP arithmetic.
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../engine.js");
const B = require("../bidding.js");
const P = require("../play.js");
const Game = require("../game.js");
const F = require("../field.js");

const dealFor = (seed, dealNo) => { const info = E.boardInfo(dealNo); return { seed, dealNo, dealer: info.dealer, vul: info.vul }; };

test("eight labelled computer tables, each a legal deal bid by the system", () => {
  assert.equal(F.TABLES.length, 8);
  for (let t = 0; t < 8; t++) assert.match(F.tableLabel(t), /^Computer table \d · (Beginner|Intermediate|Advanced|Expert) · conventions (on|off)$/);
  const deal = dealFor(23760, 3);
  for (const t of [0, 1, 2, 3, 4, 5]) {
    const r = F.playTable(deal, t);
    // the contract is the one the system's own auction reaches with that table's convention card
    const G = Game.create({ mode: "duplicate", dealNo: deal.dealNo, seed: deal.seed, dealer: deal.dealer, vul: deal.vul, conv: F.TABLES[t].conv ? B.ALL_CONV : {} });
    while (G.phase === "bid") Game.applyCall(G, Game.computerCall(G, Game.turnSeat(G)).call);
    if (!G.contract) { assert.equal(r.contract, null); assert.equal(r.ns, 0); continue; }
    assert.deepEqual(r.contract, { level: G.contract.level, strain: G.contract.strain, doubled: G.contract.doubled, declarer: G.contract.declarer });
    assert.ok(r.tricks >= 0 && r.tricks <= 13);
    const side = E.sideOf(r.contract.declarer), sc = E.scoreDeal(r.contract, r.tricks, deal.vul[side]).score;
    assert.equal(r.ns, side === 0 ? sc : -sc);
  }
});

test("a table's result is repeatable, expert Monte Carlo play included", () => {
  const deal = dealFor(23760, 3);
  for (const t of [1, 6]) assert.deepEqual(F.playTable(deal, t), F.playTable(deal, t), "table " + (t + 1));
  // a different deal key for different vulnerability
  assert.notEqual(F.key(deal), F.key(Object.assign({}, deal, { vul: [!deal.vul[0], deal.vul[1]] })));
});

test("a seeded computer player's card does not depend on cards it cannot see", () => {
  // after the opening lead, re-deal the two defenders' unseen cards: dummy's player (who sees declarer and dummy)
  // must choose the same card with the same generator, at every level
  let checked = 0;
  for (let seed = 101; seed < 140 && checked < 4; seed++) {
    const G = Game.create({ mode: "duplicate", dealNo: 1 + (seed % 16), seed });
    while (G.phase === "bid") Game.applyCall(G, Game.computerCall(G, Game.turnSeat(G)).call);
    if (!G.contract) continue;
    const lead = Game.computerCard(G, G.leader, "advanced").card;
    Game.applyCard(G, G.leader, lead);
    const seat = Game.turnSeat(G), defs = [0, 1, 2, 3].filter(s => s !== G.contract.declarer && s !== E.partner(G.contract.declarer));
    const pool = defs.flatMap(s => G.hands[s]), rnd = E.rng(seed);
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const G2 = JSON.parse(JSON.stringify(G));
    let at = 0;
    for (const s of defs) { const n = G.hands[s].length; G2.hands[s] = E.sortHand(pool.slice(at, at + n)); at += n; }
    for (const level of ["beginner", "advanced", "expert"]) {
      const a = Game.computerCard(G, seat, level, { rnd: E.rng(99) }).card, b = Game.computerCard(G2, seat, level, { rnd: E.rng(99) }).card;
      assert.equal(a, b, "seed " + seed + " " + level);
    }
    checked++;
  }
  assert.equal(checked, 4);
  assert.equal(P.LEVELS.expert.label, "Expert");
});

test("matchpoints and IMPs against the field", () => {
  const field = [620, 650, 600, 620, -100, 420, 620, 170].map((ns, t) => ({ t, ns }));
  const c = F.compare(620, field);
  assert.equal(c.mp, 4 * 2 + 3);            // beats 600, -100, 420 and 170; ties three 620s
  assert.equal(c.top, 16);
  assert.equal(c.pct, 100 * 11 / 16);
  assert.equal(c.datum, 450);               // average 450
  assert.equal(c.imps, 5);                  // 170 points
  assert.deepEqual([c.beat, c.tied, c.lost, c.tables], [4, 3, 1, 8]);
  const cross = [0, -1, 1, 0, 12, 5, 0, 10].reduce((a, b) => a + b, 0) / 8;
  assert.equal(c.cross, cross);
  assert.equal(F.compare(-100, field).pct, 100 * 1 / 16);   // ties the one -100
  assert.equal(F.compare(-200, field).pct, 0);
  assert.equal(F.compare(1000, field).pct, 100);
  // the datum is rounded to the nearest 10
  assert.equal(F.compare(0, [{ ns: 425 }, { ns: 430 }]).datum, 430);
});

test("a deal you made gets its own field (version 9)", () => {
  const text = E.dealText(E.dealCards(23760));
  const mine = { seed: 0, deal: text, dealNo: 3, dealer: 2, vul: [false, true] };
  const same = dealFor(23760, 3);
  assert.notEqual(F.key(mine), F.key(Object.assign({}, mine, { deal: E.dealText(E.dealCards(5)) })));
  // the same cards, dealer and vulnerability as a seeded deal: the same contract at a table
  const a = F.playTable(mine, 2), b = F.playTable(same, 2);
  assert.deepEqual(a.contract, b.contract);
  assert.deepEqual(F.playTable(mine, 2), a);
});
