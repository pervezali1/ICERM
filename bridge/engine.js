// Bridge engine: cards, deals, the auction, the play of the cards and duplicate scoring.
// Plain JavaScript with no dependencies. Loaded by index.html in the browser and by require() in tests.
(function (root) {
  "use strict";

  // Cards are numbers 0..51: suit = floor(c / 13) with 0 = clubs, 1 = diamonds, 2 = hearts, 3 = spades,
  // rank = c % 13 with 0 = two ... 12 = ace. Strains for bids: 0..3 the suits, 4 = no trumps.
  // Seats go clockwise: 0 = North, 1 = East, 2 = South, 3 = West.
  const SUITS = ["C", "D", "H", "S"];
  const SUIT_SYM = ["♣", "♦", "♥", "♠"];
  const SUIT_NAME = ["clubs", "diamonds", "hearts", "spades"];
  const SUIT_ONE = ["club", "diamond", "heart", "spade"];
  const STRAIN_SYM = ["♣", "♦", "♥", "♠", "NT"];
  const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
  const SEAT_NAME = ["North", "East", "South", "West"];
  const NS = 0, EW = 1;

  const suitOf = c => Math.floor(c / 13);
  const rankOf = c => c % 13;
  const cardOf = (suit, rank) => suit * 13 + rank;
  const partner = s => (s + 2) % 4;
  const nextSeat = s => (s + 1) % 4;
  const sideOf = s => s % 2;              // 0 = North-South, 1 = East-West
  const cardName = c => RANKS[rankOf(c)] + SUIT_SYM[suitOf(c)];

  // Small seeded random number generator (mulberry32), so a deal can be replayed from its number.
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function sortHand(cards) {
    // Spades, hearts, clubs, diamonds alternate colours; high cards first.
    const order = [2, 3, 1, 0];          // display order index per suit: spades 0, hearts 1, clubs 2, diamonds 3
    return cards.slice().sort((a, b) => order[suitOf(a)] - order[suitOf(b)] || rankOf(b) - rankOf(a));
  }

  function dealCards(seed) {
    const r = rng(seed);
    const deck = Array.from({ length: 52 }, (_, i) => i);
    for (let i = 51; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
    return [0, 1, 2, 3].map(s => sortHand(deck.slice(s * 13, s * 13 + 13)));
  }

  // A deal as text in the PBN style (version 9): "N:AKQ2.J4.T987.32 ..." — the first letter names the seat whose hand
  // comes first, then the others clockwise; each hand is spades.hearts.diamonds.clubs with T for the ten (10 is
  // accepted too). dealText always starts with North. dealFromText returns hands in seat order (N, E, S, W), or null
  // unless all four hands have 13 cards and the 52 cards are all different.
  const RANK_CH = "23456789TJQKA";
  function dealText(hands) {
    return "N:" + hands.map(h => [3, 2, 1, 0].map(s => h.filter(c => suitOf(c) === s).sort((a, b) => b - a).map(c => RANK_CH[rankOf(c)]).join("")).join(".")).join(" ");
  }
  function handFromText(t) {
    const parts = t.split(".");
    if (parts.length !== 4) return null;
    const out = [];
    for (let i = 0; i < 4; i++) {
      const ranks = parts[i].toUpperCase().replace(/10/g, "T");
      if (ranks === "-") continue;
      for (const ch of ranks) { const r = RANK_CH.indexOf(ch); if (r < 0) return null; out.push((3 - i) * 13 + r); }
    }
    return out;
  }
  function dealFromText(str) {
    const m = /^\s*([NESWnesw])\s*:\s*(.+?)\s*$/.exec(String(str || ""));
    if (!m) return null;
    const parts = m[2].split(/\s+/);
    if (parts.length !== 4) return null;
    const first = "NESW".indexOf(m[1].toUpperCase()), hands = [null, null, null, null];
    for (let i = 0; i < 4; i++) { const h = handFromText(parts[i]); if (!h || h.length !== 13) return null; hands[(first + i) % 4] = sortHand(h); }
    const all = [].concat(...hands);
    return new Set(all).size === 52 ? hands : null;
  }

  // Board number n (1, 2, 3, ...) sets the dealer and vulnerability, as on a duplicate board.
  const VUL_CYCLE = ["none", "ns", "ew", "both", "ns", "ew", "both", "none", "ew", "both", "none", "ns", "both", "none", "ns", "ew"];
  function boardInfo(n) {
    const dealer = (n - 1) % 4;
    const v = VUL_CYCLE[(n - 1) % 16];
    return { dealer, vul: [v === "ns" || v === "both", v === "ew" || v === "both"], vulName: v };
  }

  // ---------- Hand features ----------
  const HCP_OF = [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4];
  function hcp(cards) { let p = 0; for (const c of cards) p += HCP_OF[rankOf(c)]; return p; }
  function suitLengths(cards) { const l = [0, 0, 0, 0]; for (const c of cards) l[suitOf(c)]++; return l; }
  function suitHcp(cards, s) { let p = 0; for (const c of cards) if (suitOf(c) === s) p += HCP_OF[rankOf(c)]; return p; }
  function isBalanced(len) {
    const sorted = len.slice().sort((a, b) => b - a).join("");
    return sorted === "4333" || sorted === "4432" || sorted === "5332";
  }

  // ---------- The auction ----------
  // A call is { t: "bid", level, strain } or { t: "pass" } or { t: "x" } (double) or { t: "xx" } (redouble).
  const bidIndex = b => (b.level - 1) * 5 + b.strain;
  function callText(c) {
    if (c.t === "pass") return "Pass";
    if (c.t === "x") return "Double";
    if (c.t === "xx") return "Redouble";
    return c.level + STRAIN_SYM[c.strain];
  }
  function callShort(c) {
    if (c.t === "pass") return "Pass";
    if (c.t === "x") return "X";
    if (c.t === "xx") return "XX";
    return c.level + STRAIN_SYM[c.strain];
  }
  const sameCall = (a, b) => a.t === b.t && (a.t !== "bid" || (a.level === b.level && a.strain === b.strain));

  // State of an auction: calls are made in turn starting with the dealer.
  function auctionState(dealer, calls) {
    let lastBid = null, lastBidder = -1, doubled = 0, passesInRow = 0;
    let seat = dealer;
    for (const c of calls) {
      if (c.t === "bid") { lastBid = c; lastBidder = seat; doubled = 0; passesInRow = 0; }
      else if (c.t === "x") { doubled = 1; passesInRow = 0; }
      else if (c.t === "xx") { doubled = 2; passesInRow = 0; }
      else passesInRow++;
      seat = nextSeat(seat);
    }
    const over = (calls.length >= 4 && !lastBid && passesInRow >= 4) || (!!lastBid && passesInRow >= 3);
    return { lastBid, lastBidder, doubled, passesInRow, turn: seat, over, passedOut: over && !lastBid };
  }

  function legalCalls(dealer, calls) {
    const st = auctionState(dealer, calls);
    if (st.over) return [];
    const out = [{ t: "pass" }];
    const start = st.lastBid ? bidIndex(st.lastBid) + 1 : 0;
    for (let i = start; i < 35; i++) out.push({ t: "bid", level: Math.floor(i / 5) + 1, strain: i % 5 });
    if (st.lastBid) {
      const opp = sideOf(st.lastBidder) !== sideOf(st.turn);
      if (opp && st.doubled === 0) out.push({ t: "x" });
      if (!opp && st.doubled === 1) out.push({ t: "xx" });
    }
    return out;
  }
  function isLegal(dealer, calls, call) { return legalCalls(dealer, calls).some(c => sameCall(c, call)); }

  function contractOf(dealer, calls) {
    const st = auctionState(dealer, calls);
    if (!st.over || st.passedOut) return null;
    const side = sideOf(st.lastBidder), strain = st.lastBid.strain;
    // Declarer: the first player of the winning side to name the final strain.
    let seat = dealer, declarer = st.lastBidder;
    for (const c of calls) {
      if (c.t === "bid" && c.strain === strain && sideOf(seat) === side) { declarer = seat; break; }
      seat = nextSeat(seat);
    }
    return { level: st.lastBid.level, strain, doubled: st.doubled, declarer };
  }
  function contractText(k) {
    if (!k) return "Passed out";
    return k.level + STRAIN_SYM[k.strain] + (k.doubled === 1 ? " doubled" : k.doubled === 2 ? " redoubled" : "");
  }

  // ---------- The play ----------
  function legalPlays(hand, trick) {
    if (!trick.length) return hand.slice();
    const led = suitOf(trick[0].card);
    const follow = hand.filter(c => suitOf(c) === led);
    return follow.length ? follow : hand.slice();
  }
  // trick: [{ seat, card }], trump: 0..3 or 4 for no trumps. Returns the winning seat.
  function trickWinner(trick, trump) {
    let best = trick[0];
    for (const p of trick.slice(1)) {
      const bs = suitOf(best.card), ps = suitOf(p.card);
      if (ps === bs) { if (rankOf(p.card) > rankOf(best.card)) best = p; }
      else if (ps === trump) best = p;
    }
    return best.seat;
  }

  // ---------- Scoring (duplicate) ----------
  // Returns { score (for the declaring side, negative when set), lines: [[label, points]] }.
  function scoreDeal(k, tricksWon, vul) {
    const need = k.level + 6;
    const lines = [];
    if (tricksWon >= need) {
      const per = k.strain <= 1 ? 20 : 30;
      let trickPts = per * k.level + (k.strain === 4 ? 10 : 0);
      const mult = k.doubled === 2 ? 4 : k.doubled === 1 ? 2 : 1;
      trickPts *= mult;
      const suitWord = k.strain === 4 ? "no trumps" : SUIT_NAME[k.strain];
      let how = k.strain === 4 ? (k.level === 1 ? "40" : "40 + " + (k.level - 1) + " × 30") : k.level + " × " + per;
      if (mult > 1) how += mult === 2 ? ", doubled × 2" : ", redoubled × 4";
      lines.push([k.level + " trick" + (k.level > 1 ? "s" : "") + " bid in " + suitWord + ", " + how, trickPts]);
      let total = trickPts;
      if (trickPts >= 100) { const b = vul ? 500 : 300; lines.push(["Game bonus (" + (vul ? "vulnerable" : "not vulnerable") + ")", b]); total += b; }
      else { lines.push(["Part-score bonus", 50]); total += 50; }
      if (k.level === 6) { const b = vul ? 750 : 500; lines.push(["Small slam bonus", b]); total += b; }
      if (k.level === 7) { const b = vul ? 1500 : 1000; lines.push(["Grand slam bonus", b]); total += b; }
      if (k.doubled) { const b = k.doubled === 2 ? 100 : 50; lines.push([k.doubled === 2 ? "Redoubled contract made" : "Doubled contract made", b]); total += b; }
      const over = tricksWon - need;
      if (over > 0) {
        let each = k.doubled === 0 ? per : (vul ? 200 : 100) * (k.doubled === 2 ? 2 : 1);
        if (k.doubled === 0 && k.strain === 4) each = 30;
        lines.push([over + " overtrick" + (over > 1 ? "s" : "") + (k.doubled ? (k.doubled === 2 ? ", redoubled" : ", doubled") : "") + ", " + over + " × " + each, over * each]);
        total += over * each;
      }
      return { made: true, score: total, lines };
    }
    const down = need - tricksWon;
    let pen = 0;
    if (!k.doubled) {
      pen = down * (vul ? 100 : 50);
      lines.push([down + " undertrick" + (down > 1 ? "s" : "") + ", " + down + " × " + (vul ? 100 : 50) + " to the defenders", -pen]);
    } else {
      for (let i = 1; i <= down; i++) {
        let p;
        if (vul) p = i === 1 ? 200 : 300;
        else p = i === 1 ? 100 : i <= 3 ? 200 : 300;
        pen += p;
      }
      if (k.doubled === 2) pen *= 2;
      lines.push([down + " undertrick" + (down > 1 ? "s" : "") + (k.doubled === 2 ? ", redoubled" : ", doubled"), -pen]);
    }
    return { made: false, score: -pen, lines };
  }

  // ---------- Scoring (rubber) ----------
  // Honours, scored in rubber bridge only, for whichever hand holds them (declarer's side or a defender):
  // in a suit contract 4 of the 5 top trumps (A K Q J 10) in one hand = 100, all 5 = 150;
  // in no trumps all 4 aces in one hand = 150. hands0: the four hands as dealt. Returns { side, points, text } or null.
  function honours(hands0, strain) {
    for (let seat = 0; seat < 4; seat++) {
      const h = hands0[seat];
      if (strain === 4) {
        if ([0, 1, 2, 3].every(s => h.includes(cardOf(s, 12)))) return { seat, side: sideOf(seat), points: 150, text: "Four aces in one hand" };
      } else {
        const n = [8, 9, 10, 11, 12].filter(r => h.includes(cardOf(strain, r))).length;
        if (n === 5) return { seat, side: sideOf(seat), points: 150, text: "All five trump honours in one hand" };
        if (n === 4) return { seat, side: sideOf(seat), points: 100, text: "Four trump honours in one hand" };
      }
    }
    return null;
  }

  // One deal in rubber bridge. Returns the points split into "below the line" (trick points, which count
  // towards game) and "above the line" (everything else), each for the side that scores it.
  // vul: whether the declaring side is vulnerable (in rubber bridge: it has already won a game).
  function scoreRubberDeal(k, tricksWon, vul, hands0) {
    const declSide = sideOf(k.declarer), defSide = 1 - declSide;
    const d = scoreDeal(k, tricksWon, vul);
    const out = { made: d.made, below: [0, 0], above: [0, 0], lines: [] };
    if (d.made) {
      for (const [label, pts] of d.lines) {
        if (/^Game bonus|^Part-score bonus/.test(label)) continue;   // no per-deal game bonus in rubber bridge
        const isTricks = / bid in /.test(label);
        if (isTricks) out.below[declSide] += pts; else out.above[declSide] += pts;
        out.lines.push({ side: declSide, where: isTricks ? "below" : "above", label, pts });
      }
    } else {
      out.above[defSide] += -d.score;
      out.lines.push({ side: defSide, where: "above", label: d.lines[0][0], pts: -d.score });
    }
    const hon = hands0 ? honours(hands0, k.strain) : null;
    if (hon) {
      out.above[hon.side] += hon.points;
      out.lines.push({ side: hon.side, where: "above", label: "Honours: " + hon.text.toLowerCase() + " (" + SEAT_NAME[hon.seat] + ")", pts: hon.points });
    }
    return out;
  }

  // A rubber in progress. Sides: 0 = North-South, 1 = East-West.
  function newRubber() { return { games: [0, 0], part: [0, 0], above: [0, 0], below: [0, 0], deals: [], done: false, winner: -1, bonus: 0 }; }
  const rubberVul = r => [r.games[0] > 0, r.games[1] > 0];
  // Adds one deal (k = contract or null when passed out) and returns the new rubber (the old one is not changed).
  function addRubberDeal(rubber, k, tricksWon, hands0) {
    const r = JSON.parse(JSON.stringify(rubber));
    if (r.done) throw new Error("This rubber is over");
    const entry = { contract: k ? { level: k.level, strain: k.strain, doubled: k.doubled, declarer: k.declarer } : null, tricks: k ? tricksWon : null, lines: [], gameWon: -1 };
    if (k) {
      const vul = rubberVul(r)[sideOf(k.declarer)];
      const s = scoreRubberDeal(k, tricksWon, vul, hands0);
      entry.lines = s.lines;
      for (const side of [0, 1]) { r.above[side] += s.above[side]; r.below[side] += s.below[side]; r.part[side] += s.below[side]; }
      const side = sideOf(k.declarer);
      if (r.part[side] >= 100) {
        r.games[side]++;
        entry.gameWon = side;
        r.part = [0, 0];                       // a line is drawn: both sides start the next game from zero
        if (r.games[side] === 2) {
          r.done = true; r.winner = side;
          r.bonus = r.games[1 - side] === 0 ? 700 : 500;
          r.above[side] += r.bonus;
          entry.lines.push({ side, where: "above", label: "Rubber bonus (" + (r.bonus === 700 ? "two games to none" : "two games to one") + ")", pts: r.bonus });
        }
      }
    }
    r.deals.push(entry);
    return r;
  }
  // Totals; for an unfinished rubber the laws give 300 for a side's single game and 100 for a part-score in the unfinished game.
  function rubberTotals(r, finishNow) {
    const t = [0, 1].map(s => r.above[s] + r.below[s]);
    const extra = [0, 0];
    if (finishNow && !r.done) {
      for (const s of [0, 1]) {
        if (r.games[s] === 1) extra[s] += 300;
        if (r.part[s] > 0) extra[s] += 100;
      }
    }
    return { ns: t[0] + extra[0], ew: t[1] + extra[1], extra };
  }

  // One line about a finished rubber for the history list (version 8): who won, games, totals and deals played.
  function rubberSummary(r) {
    const t = rubberTotals(r);
    return { done: !!r.done, winner: r.winner, games: r.games.slice(), ns: t.ns, ew: t.ew, net: t.ns - t.ew, deals: r.deals.length, bonus: r.bonus };
  }

  // ---------- Comparing scores (duplicate) ----------
  // International Match Points for a score difference (WBF scale).
  const IMP_BOUNDS = [10, 40, 80, 120, 160, 210, 260, 310, 360, 420, 490, 590, 740, 890, 1090, 1290, 1490, 1740, 1990, 2240, 2490, 2990, 3490, 3990];
  function imps(diff) {
    const a = Math.abs(diff);
    let n = 0;
    while (n < IMP_BOUNDS.length && a > IMP_BOUNDS[n]) n++;
    return diff < 0 ? -n : n;
  }
  // Matchpoints: 2 for every other result on the board that you beat, 1 for every tie (the "top" is 2 × others).
  function matchpoints(score, others) {
    let mp = 0;
    for (const o of others) mp += score > o ? 2 : score === o ? 1 : 0;
    const top = 2 * others.length;
    return { mp, top, pct: top ? (100 * mp) / top : 50 };
  }

  // Chance that the k cards the opponents hold in a suit split a–b (a ≥ b), before any card is seen.
  function choose(n, r) { if (r < 0 || r > n) return 0; let x = 1; for (let i = 1; i <= r; i++) x = x * (n - r + i) / i; return x; }
  function splitOdds(k) {
    const total = choose(26, 13), out = [];
    for (let a = k; a >= Math.ceil(k / 2); a--) {
      const b = k - a;
      let p = choose(k, a) * choose(26 - k, 13 - a) / total;
      if (a !== b) p *= 2;
      out.push({ a, b, p });
    }
    return out;
  }

  const api = {
    SUITS, SUIT_SYM, SUIT_NAME, SUIT_ONE, STRAIN_SYM, RANKS, SEAT_NAME, NS, EW, HCP_OF,
    suitOf, rankOf, cardOf, partner, nextSeat, sideOf, cardName, rng, sortHand, dealCards, dealText, dealFromText, handFromText, boardInfo,
    hcp, suitLengths, suitHcp, isBalanced,
    bidIndex, callText, callShort, sameCall, auctionState, legalCalls, isLegal, contractOf, contractText,
    legalPlays, trickWinner, scoreDeal, splitOdds, choose,
    honours, scoreRubberDeal, newRubber, rubberVul, addRubberDeal, rubberTotals, rubberSummary, IMP_BOUNDS, imps, matchpoints
  };
  root.BridgeEngine = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
