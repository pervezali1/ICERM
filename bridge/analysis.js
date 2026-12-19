// Bridge Master: checking a finished deal with all four hands known (double-dummy analysis).
// Used only after a deal is over, by Analyze. The computer players never get this view during play.
//
// checkPlay: before every card that had a choice, the solver works out how many tricks each legal card would
// lead to with perfect play by everyone from then on. A card "cost" tricks when another card would have kept
// more for the player's side. This is a strict standard: a finesse that loses is a "mistake" to a solver that
// can see where the king is, even when taking it was the right percentage play.
//
// makeable: how many tricks each player can take as declarer in each strain, with the best opening lead.
(function (root) {
  "use strict";
  const req = typeof require !== "undefined" ? require : null;
  const E = root.BridgeEngine || (req && req("./engine.js"));
  const S = root.BridgeSolver || (req && req("./solver.js"));
  const { legalPlays, sideOf, suitOf, rankOf, trickWinner } = E;

  // deal: { hands0[4], contract: { strain, declarer }, tricks: [{ cards: [{ seat, card }] }] } (a game object).
  // opts: { nodeLimit, onProgress(done, total) }. Positions the solver can't finish within the limit are
  // marked checked: false and left out of the totals.
  function checkPlay(deal, opts) {
    opts = opts || {};
    const solver = S.makeSolver(opts.nodeLimit || 3e6);
    const trump = deal.contract.strain, declSide = sideOf(deal.contract.declarer);
    const hands = deal.hands0.map(h => h.slice());
    const plays = [];
    for (const t of deal.tricks) for (const p of t.cards) plays.push(p);
    const total = plays.length;
    const cards = [];
    let afterLead = null;
    const sides = [{ cards: 0, errs: 0, cost: 0 }, { cards: 0, errs: 0, cost: 0 }];
    let done = 0, unchecked = 0;
    // turning points (version 9): declarer's tricks with perfect play from here on, before the lead and after each
    // card (counting the tricks declarer has already won); null where the solver ran out of steps
    let declWon = 0, path = null;
    for (let ti = 0; ti < deal.tricks.length; ti++) {
      const trick = [];
      const left = Math.max(...hands.map(h => h.length));   // tricks left, this one included
      for (const p of deal.tricks[ti].cards) {
        const legal = legalPlays(hands[p.seat], trick);
        const entry = { trick: ti + 1, seat: p.seat, card: p.card, choices: legal.length, checked: legal.length < 2 };
        if (legal.length > 1) {
          const res = solver.evalMoves(hands.map(h => h.slice()), trump, trick.slice(), p.seat, legal);
          if (res) {
            const forSide = c => sideOf(p.seat) === 0 ? res.get(c) : left - res.get(c);   // tricks for the player's side
            const best = Math.max(...legal.map(forSide));
            // a card to show as the better choice: the lowest of the suit played if one is as good, else the lowest
            const good = legal.filter(c => forSide(c) === best && c !== p.card);
            const pick = good.filter(c => suitOf(c) === suitOf(p.card));
            const from = pick.length ? pick : good;
            const bestCard = from.length ? from.reduce((a, b) => rankOf(b) < rankOf(a) ? b : a) : p.card;
            const got = forSide(p.card);
            Object.assign(entry, { checked: true, best, got, cost: best - got, bestCard });
            path = declWon + (sideOf(p.seat) === declSide ? got : left - got);
            const sd = sides[sideOf(p.seat)];
            sd.cards++;
            if (best > got) { sd.errs++; sd.cost += best - got; }
            if (afterLead === null && ti === 0 && trick.length === 1) {
              // perfect-play result once the opening lead is on the table: the best this player's side can do
              const declVal = sideOf(p.seat) === declSide ? best : left - best;
              afterLead = declVal;
            }
          } else unchecked++;
        }
        entry.declAfter = entry.checked ? path : null;
        cards.push(entry);
        hands[p.seat] = hands[p.seat].filter(c => c !== p.card);
        trick.push({ seat: p.seat, card: p.card });
        done++;
        if (opts.onProgress) opts.onProgress(done, total);
      }
      const t = deal.tricks[ti], w = t.winner !== undefined ? t.winner : trickWinner(t.cards, trump);
      if (sideOf(w) === declSide) declWon++;
    }
    const declTricks = deal.tricks.filter(t => sideOf(t.winner !== undefined ? t.winner : trickWinner(t.cards, trump)) === declSide).length;
    return { cards, sides, afterLead, declTricks, unchecked };
  }

  // Every opening lead the leader could make, each with declarer's tricks after it with perfect play by everyone
  // (version 9). Cards of one suit with no card of that suit in another hand between them are worth the same, so one
  // of them is searched and the answer copied. opts: { nodeLimit, onProgress(done, total) }.
  // Returns [{ card, tricks }] in the leader's hand order; tricks null where the solver ran out of steps.
  function leadTable(hands0, trump, declarer, opts) {
    opts = opts || {};
    const solver = S.makeSolver(opts.nodeLimit || 1e7);
    const leader = (declarer + 1) % 4, hand = E.sortHand(hands0[leader]), all = [].concat(...hands0);
    const rep = new Map(), reps = [];
    for (const c of hand) {
      const r = reps.find(x => suitOf(x) === suitOf(c) && !all.some(y => suitOf(y) === suitOf(c) && rankOf(y) > Math.min(rankOf(x), rankOf(c)) && rankOf(y) < Math.max(rankOf(x), rankOf(c)) && hands0[leader].indexOf(y) < 0));
      if (r !== undefined) rep.set(c, r); else { reps.push(c); rep.set(c, c); }
    }
    const ev = solver.leadValues(hands0.map(h => h.slice()), trump, leader, reps, opts.onProgress);
    const n = hand.length;
    return hand.map(c => { const ns = ev.get(rep.get(c)); return { card: c, tricks: ns === null ? null : sideOf(declarer) === 0 ? ns : n - ns }; });
  }

  // table[strain][declarer]: tricks declarer takes with best play, strain 0..3 = ♣♦♥♠, 4 = NT.
  function makeable(hands0, opts) {
    opts = opts || {};
    const solver = S.makeSolver(opts.nodeLimit || 2e7);
    return solver.makeableTable(hands0.map(h => h.slice()), opts.onProgress);
  }

  // The highest contract each side can make by the table, for a one-line summary. Returns
  // [{ side, level, strain, declarer, tricks }] for side 0 (NS) and 1 (EW), or null when a side can make nothing.
  function bestContracts(table) {
    const out = [null, null];
    for (let strain = 0; strain < 5; strain++) for (let decl = 0; decl < 4; decl++) {
      const t = table[strain][decl];
      if (t === null || t < 7) continue;
      const side = sideOf(decl), level = t - 6;
      const cur = out[side];
      const better = !cur || level > cur.level || (level === cur.level && (strain === 4 ? 5 : strain) > (cur.strain === 4 ? 5 : cur.strain));
      if (better) out[side] = { side, level, strain, declarer: decl, tricks: t };
    }
    return out;
  }

  const api = { checkPlay, makeable, bestContracts, leadTable };
  root.BridgeAnalysis = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
