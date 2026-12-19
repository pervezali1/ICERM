// Bridge Master: a field of computer tables for duplicate comparison (version 8).
// The same deal is bid and played by the computer in all four seats at eight tables. The tables differ in the
// level the computer plays at and in whether the conventions are on. They are not other people, and the page says
// so wherever their results appear.
//
// Each table's play is repeatable: the computer's random choices come from a generator seeded by the deal and the
// table, and the clock is not used (see BridgePlay.choose), so a deal gets the same field on every device. All
// tables bid the same system, so most reach the same contract; the differences come mostly from the card play.
(function (root) {
  "use strict";
  const req = typeof require !== "undefined" ? require : null;
  const E = root.BridgeEngine || (req && req("./engine.js"));
  const B = root.BridgeBidding || (req && req("./bidding.js"));
  const Game = root.BridgeGame || (req && req("./game.js"));

  const TABLES = [
    { level: "beginner", conv: true }, { level: "beginner", conv: false },
    { level: "intermediate", conv: true }, { level: "intermediate", conv: false },
    { level: "advanced", conv: true }, { level: "advanced", conv: false },
    { level: "expert", conv: true }, { level: "expert", conv: false }
  ];
  const LABEL = { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced", expert: "Expert" };
  const tableLabel = i => "Computer table " + (i + 1) + " · " + LABEL[TABLES[i].level] + " · conventions " + (TABLES[i].conv ? "on" : "off");

  // deal: { seed, dealNo, dealer, vul, deal? (the cards as text, for a deal you made or imported) }.
  // The key a finished field is kept under.
  const key = deal => (deal.deal ? deal.deal.slice(2).replace(/[ .]/g, "") : deal.seed >>> 0) + "-" + deal.dealNo + "-" + deal.dealer + "-" + (deal.vul[0] ? 1 : 0) + (deal.vul[1] ? 1 : 0);
  function hash32(str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; }

  // One table: the computer in all four seats at the table's level. Returns { t, contract, tricks, ns }.
  function playTable(deal, t) {
    const T = TABLES[t];
    const G = Game.create({ mode: "duplicate", dealNo: deal.dealNo, seed: deal.seed, deal: deal.deal, dealer: deal.dealer, vul: deal.vul, conv: T.conv ? B.ALL_CONV : {} });
    const base = deal.deal ? hash32(deal.deal) : deal.seed >>> 0;
    const rnd = E.rng((base ^ Math.imul(t + 1, 0x9E3779B1)) >>> 0);
    let guard = 0;
    while (G.phase !== "done" && guard++ < 400) {
      if (G.phase === "bid") Game.applyCall(G, Game.computerCall(G, Game.turnSeat(G)).call);
      else if (G.trick.length === 4) Game.collectTrick(G);
      else { const seat = Game.turnSeat(G); Game.applyCard(G, seat, Game.computerCard(G, seat, T.level, { rnd }).card); }
    }
    const k = G.contract;
    return { t, contract: k ? { level: k.level, strain: k.strain, doubled: k.doubled, declarer: k.declarer } : null, tricks: k ? G.result.declTricks : null, ns: G.result.nsScore };
  }
  // All tables, one after another. onProgress(done, total) after each.
  function run(deal, onProgress) {
    const out = [];
    for (let t = 0; t < TABLES.length; t++) { out.push(playTable(deal, t)); if (onProgress) onProgress(t + 1, TABLES.length); }
    return out;
  }

  // Your North-South score against the field. Matchpoints: 2 for each table you beat, 1 for each tie.
  // IMPs: against the datum, the average of the tables' scores rounded to the nearest 10; cross-IMPs: the average
  // of the IMPs against each table on its own.
  function compare(ns, field) {
    const scores = field.map(f => f.ns);
    const mp = E.matchpoints(ns, scores);
    const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
    const datum = Math.round(avg / 10) * 10;
    const cross = scores.reduce((a, s) => a + E.imps(ns - s), 0) / scores.length;
    return { mp: mp.mp, top: mp.top, pct: mp.pct, datum, imps: E.imps(ns - datum), cross,
      beat: scores.filter(s => ns > s).length, tied: scores.filter(s => ns === s).length, lost: scores.filter(s => ns < s).length, tables: scores.length };
  }

  const api = { TABLES, LABEL, tableLabel, key, playTable, run, compare };
  root.BridgeField = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
