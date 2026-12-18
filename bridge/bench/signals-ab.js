// A/B benchmark: the computer defenders with and without signals, on the same deals at the same level.
// Usage: node bench/signals-ab.js [deals=40] [level=intermediate] [first deal=1]   (about 4 minutes per 10 deals)
// Every card with a choice is graded against double-dummy (the solver sees all hands only here, to grade).
const path = __dirname + "/../";
const E = require(path + "engine.js"), S = require(path + "solver.js"), Game = require(path + "game.js"), P = require(path + "play.js");
const deals = +process.argv[2] || 40, level = process.argv[3] || "intermediate", first = +process.argv[4] || 1;
const dd = S.makeSolver(4e6);
function run(sig) {
  P.signals = sig;
  let seed = 12345; P.random = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
  const r = { decl: [0, 0, 0], def: [0, 0, 0], sigCards: 0 };
  for (let n = 0; n < deals; n++) {
    const G = Game.create({ mode: "duplicate", dealNo: (n % 16) + 1, seed: (first + n) * 7919 + 3 });
    while (G.phase === "bid") Game.applyCall(G, Game.computerCall(G, Game.turnSeat(G)).call);
    if (G.phase === "done") continue;
    const dSide = E.sideOf(G.contract.declarer);
    while (G.phase === "play") {
      if (G.trick.length === 4) { Game.collectTrick(G); continue; }
      const seat = Game.turnSeat(G);
      const ch = Game.computerCard(G, seat, level);
      if (ch.why && /signal|asked you to continue|encouraging discard/.test(ch.why)) r.sigCards++;
      const lead = G.tricks.length === 0 && G.trick.length === 0;
      const legal = E.legalPlays(G.hands[seat], G.trick);
      if (!lead && legal.length > 1) {
        const res = dd.evalMoves(G.hands.map(h => h.slice()), G.contract.strain, G.trick.slice(), seat, legal);
        if (res) {
          const mine = c => E.sideOf(seat) === 0 ? res.get(c) : -res.get(c);
          const best = Math.max(...legal.map(mine)), cost = best - mine(ch.card);
          const w = E.sideOf(seat) === dSide ? r.decl : r.def;
          w[0]++; if (cost > 0) { w[1]++; w[2] += cost; }
        }
      }
      Game.applyCard(G, seat, ch.card);
    }
  }
  return r;
}
const t0 = Date.now();
const on = run(true), off = run(false);
const f = w => (100 * w[1] / w[0]).toFixed(1) + "% (" + w[2] + " tricks over " + w[0] + " cards)";
console.log("level", level, "deals", deals, "first", first, "secs", Math.round((Date.now() - t0) / 1000));
console.log("signals ON : decl", f(on.decl), " def", f(on.def), " signal/read cards", on.sigCards);
console.log("signals OFF: decl", f(off.decl), " def", f(off.def), " signal/read cards", off.sigCards);
