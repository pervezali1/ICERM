// Benchmark of the computer's card play against perfect (double-dummy) play.
// Usage (in bridge/):  node bench/play-bench.js [deals=60] [firstDeal=1] [level=advanced]
// The level (beginner, intermediate, advanced, expert) is used by all four computer players.
//
// Every deal is bid and played by the computer in all four seats, through the same code the app uses
// (Game.computerCall / Game.computerCard, so each player sees only what it may see). Before each card
// after the opening lead, the double-dummy solver is given ALL FOUR HANDS and works out how many tricks
// each legal card would lead to with perfect play from then on. A card "costs" tricks when a better card
// was available. The solver's full view is used only here, to grade the play; the players never get it.
//
// This measures mistakes against a perfect player who can see every card, which is a hard standard:
// some double-dummy "mistakes" are the right play with the information a real player has (a finesse that
// happens to lose). So the numbers are an upper bound on real errors, useful for comparing versions and
// for setting difficulty levels, not a rating against human experts.
"use strict";
const path = require("path");
const dir = path.join(__dirname, "..");
const E = require(path.join(dir, "engine.js"));
const S = require(path.join(dir, "solver.js"));
const Game = require(path.join(dir, "game.js"));

const deals = +process.argv[2] || 60;
const first = +process.argv[3] || 1;
const level = process.argv[4] || "advanced";
const dd = S.makeSolver(4e6);
const side = { decl: { cards: 0, errs: 0, cost: 0 }, def: { cards: 0, errs: 0, cost: 0 } };
let played = 0, passed = 0, made = 0, skipped = 0, ms = 0, msMax = 0, decided = 0, ddGap = 0, ddGapN = 0;
const t0 = Date.now();

for (let n = 0; n < deals; n++) {
  const seed = (first + n) * 7919 + 3;
  const G = Game.create({ mode: "duplicate", dealNo: (n % 16) + 1, seed });
  while (G.phase === "bid") Game.applyCall(G, Game.computerCall(G, Game.turnSeat(G)).call);
  if (G.phase === "done") { passed++; continue; }
  const decl = G.contract.declarer, dSide = E.sideOf(decl), trump = G.contract.strain;
  let ddAfterLead = null;
  while (G.phase === "play") {
    if (G.trick.length === 4) { Game.collectTrick(G); continue; }
    const seat = Game.turnSeat(G);
    const a = Date.now();
    const card = Game.computerCard(G, seat, level).card;
    const dt = Date.now() - a; ms += dt; decided++; if (dt > msMax) msMax = dt;
    const lead = G.tricks.length === 0 && G.trick.length === 0;
    if (!lead) {
      const legal = E.legalPlays(G.hands[seat], G.trick);
      if (legal.length > 1) {
        const res = dd.evalMoves(G.hands.map(h => h.slice()), trump, G.trick.slice(), seat, legal);
        if (res) {
          const mine = s => E.sideOf(seat) === 0 ? res.get(s) : -res.get(s);   // higher = better for seat's side
          const best = Math.max(...legal.map(mine));
          const cost = best - mine(card);
          const who = E.sideOf(seat) === dSide ? side.decl : side.def;
          who.cards++; if (cost > 0) { who.errs++; who.cost += cost; }
          if (ddAfterLead === null && G.tricks.length === 0 && G.trick.length === 1) {
            // perfect-play result once the opening lead is on the table
            const ns = Math.max(...legal.map(c => res.get(c))) ;   // second hand is NS or EW; take seat's best
            const nsBest = E.sideOf(seat) === 0 ? ns : Math.min(...legal.map(c => res.get(c)));
            ddAfterLead = dSide === 0 ? nsBest : 13 - nsBest;
          }
        } else skipped++;
      }
    }
    Game.applyCard(G, seat, card);
  }
  played++;
  if (G.result.made) made++;
  if (ddAfterLead !== null) { ddGap += ddAfterLead - G.result.declTricks; ddGapN++; }
}

const pct = (a, b) => b ? (100 * a / b).toFixed(1) + "%" : "-";
console.log("Level: " + level);
console.log("Deals: " + deals + " (played " + played + ", passed out " + passed + "), contracts made " + made + " of " + played);
for (const [name, s] of [["Declarer side", side.decl], ["Defenders", side.def]]) {
  console.log(name + ": " + s.cards + " graded cards, " + s.errs + " cost a trick or more (" + pct(s.errs, s.cards) + "), " +
    s.cost + " tricks lost in all (" + (played ? (s.cost / played).toFixed(2) : "-") + " per deal)");
}
console.log("Declarer's tricks vs perfect play after the opening lead: " + (ddGapN ? (ddGap / ddGapN).toFixed(2) : "-") +
  " tricks per deal over " + ddGapN + " deals (positive = declarer took fewer; both sides' errors count)");
console.log("Time per computer card: average " + (ms / decided).toFixed(1) + " ms, slowest " + msMax + " ms; positions the grader skipped: " + skipped);
console.log("Benchmark ran in " + ((Date.now() - t0) / 1000).toFixed(0) + " s");
