// Checking a finished deal with all four hands: card costs and makeable contracts, against brute force on small deals.
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../engine.js");
const A = require("../analysis.js");
const S = require("../solver.js");

// best NS tricks from a position by plain search
function brute(h, trump, leader, trick) {
  const seat = trick.length ? (trick[trick.length - 1].seat + 1) % 4 : leader;
  if (h.every(x => !x.length) && !trick.length) return 0;
  let best = seat % 2 === 0 ? -1 : 99;
  for (const c of E.legalPlays(h[seat], trick)) {
    const hh = h.map(x => x.slice()); hh[seat] = hh[seat].filter(x => x !== c);
    const t = trick.concat([{ seat, card: c }]);
    let v;
    if (t.length === 4) { const w = E.trickWinner(t, trump); v = (w % 2 === 0 ? 1 : 0) + brute(hh, trump, w, []); }
    else v = brute(hh, trump, leader, t);
    best = seat % 2 === 0 ? Math.max(best, v) : Math.min(best, v);
  }
  return best;
}

// a small deal (4 cards each) played with random legal cards
function smallDeal(seed) {
  const rnd = E.rng(seed);
  const hands0 = E.dealCards(seed).map(h => h.slice(0, 4));
  const trump = seed % 5, declarer = seed % 4;
  const hands = hands0.map(h => h.slice());
  const tricks = [];
  let leader = (declarer + 1) % 4;
  for (let t = 0; t < 4; t++) {
    const cards = [];
    for (let i = 0; i < 4; i++) {
      const seat = (leader + i) % 4;
      const legal = E.legalPlays(hands[seat], cards);
      const c = legal[Math.floor(rnd() * legal.length)];
      hands[seat] = hands[seat].filter(x => x !== c);
      cards.push({ seat, card: c });
    }
    const winner = E.trickWinner(cards, trump);
    tricks.push({ leader, cards, winner });
    leader = winner;
  }
  return { hands0, contract: { strain: trump, declarer, level: 1 }, tricks };
}

test("checkPlay: each card's cost agrees with brute force", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const deal = smallDeal(seed * 101);
    const res = A.checkPlay(deal);
    const hands = deal.hands0.map(h => h.slice());
    let k = 0;
    for (const t of deal.tricks) {
      const trick = [];
      const left = Math.max(...hands.map(h => h.length));
      for (const p of t.cards) {
        const entry = res.cards[k++];
        const legal = E.legalPlays(hands[p.seat], trick);
        if (legal.length > 1) {
          const val = c => {
            const hh = hands.map(h => h.slice()); hh[p.seat] = hh[p.seat].filter(x => x !== c);
            const tt = trick.concat([{ seat: p.seat, card: c }]);
            const ns = tt.length === 4 ? (E.trickWinner(tt, deal.contract.strain) % 2 === 0 ? 1 : 0) + brute(hh, deal.contract.strain, E.trickWinner(tt, deal.contract.strain), []) : brute(hh, deal.contract.strain, tt[0].seat, tt);
            return p.seat % 2 === 0 ? ns : left - ns;
          };
          const best = Math.max(...legal.map(val));
          assert.equal(entry.cost, best - val(p.card), "seed " + seed + " card " + k);
          assert.equal(val(entry.bestCard), best, "the suggested card is as good as the best");
        } else assert.equal(entry.cost, undefined);
        hands[p.seat] = hands[p.seat].filter(x => x !== p.card);
        trick.push(p);
      }
    }
    const errs = res.cards.filter(c => c.cost > 0);
    assert.equal(res.sides[0].errs + res.sides[1].errs, errs.length);
  }
});

test("makeable contracts agree with brute force on small deals", () => {
  for (let seed = 1; seed <= 25; seed++) {
    const hands = E.dealCards(seed * 313).map(h => h.slice(0, 4));
    const table = A.makeable(hands);
    for (let strain = 0; strain < 5; strain++) for (let decl = 0; decl < 4; decl++) {
      const ns = brute(hands, strain, (decl + 1) % 4, []);
      assert.equal(table[strain][decl], decl % 2 === 0 ? ns : 4 - ns, "seed " + seed);
    }
  }
});

test("best contracts read from a table", () => {
  const T = [[10, 3, 10, 3], [13, 0, 13, 0], [9, 4, 9, 4], [12, 1, 12, 1], [13, 0, 13, 0]];
  const b = A.bestContracts(T);
  assert.deepEqual(b[0], { side: 0, level: 7, strain: 4, declarer: 0, tricks: 13 });
  assert.equal(b[1], null);
});

test("a full deal: the faster solver's table matches the reference values", () => {
  // reference: worked out with the version 2 solver (slower, checked against brute force on endings)
  const hands = E.dealCards(2 * 7919 + 3);
  const solver = S.makeSolver(5e7);
  const ns = solver.solve(hands, 2, [], 1);   // hearts, East leads (North or South declares)
  assert.equal(ns, 9);
});

test("turning points: declarer's tricks after each card agree with brute force (version 9)", () => {
  for (let seed = 1; seed <= 30; seed++) {
    const deal = smallDeal(seed * 211);
    const res = A.checkPlay(deal), trump = deal.contract.strain, dSide = deal.contract.declarer % 2;
    const hands = deal.hands0.map(h => h.slice());
    let k = 0, won = 0, last = null;
    for (const t of deal.tricks) {
      const trick = [];
      for (const p of t.cards) {
        hands[p.seat] = hands[p.seat].filter(x => x !== p.card);
        trick.push({ seat: p.seat, card: p.card });
        const entry = res.cards[k++];
        if (entry.declAfter === null) continue;
        // perfect play from the position after this card: North-South tricks from here, turned to declarer's
        let ns;
        if (trick.length === 4) { const w = E.trickWinner(trick, trump); ns = (w % 2 === 0 ? 1 : 0) + brute(hands, trump, w, []); }
        else ns = brute(hands, trump, trick[0].seat, trick);
        const left = trick.length === 4 ? hands[0].length + 1 : Math.max(...hands.map(h => h.length));   // this trick and the ones after it
        const rest = dSide === 0 ? ns : left - ns;
        assert.equal(entry.declAfter, won + rest, "seed " + seed + " card " + k);
        last = entry.declAfter;
      }
      if (t.winner % 2 === dSide) won++;
    }
    assert.equal(last, res.declTricks, "seed " + seed + ": after the last choice the outcome is settled");
  }
});

test("every opening lead: declarer's tricks agree with brute force (version 9)", () => {
  for (let seed = 1; seed <= 30; seed++) {
    const deal = smallDeal(seed * 307), k = deal.contract, leader = (k.declarer + 1) % 4, n = deal.hands0[0].length;
    const L = A.leadTable(deal.hands0, k.strain, k.declarer);
    assert.equal(L.length, n);
    for (const x of L) {
      const hs = deal.hands0.map(h => h.slice()); hs[leader] = hs[leader].filter(c => c !== x.card);
      const ns = brute(hs, k.strain, leader, [{ seat: leader, card: x.card }]);
      assert.equal(x.tricks, k.declarer % 2 === 0 ? ns : n - ns, "seed " + seed + " lead " + E.cardName(x.card));
    }
  }
});
