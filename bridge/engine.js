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
    const over = (calls.length >= 4 && !lastBid && passesInRow >= 4) || (lastBid && passesInRow >= 3);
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
    suitOf, rankOf, cardOf, partner, nextSeat, sideOf, cardName, rng, sortHand, dealCards, boardInfo,
    hcp, suitLengths, suitHcp, isBalanced,
    bidIndex, callText, callShort, sameCall, auctionState, legalCalls, isLegal, contractOf, contractText,
    legalPlays, trickWinner, scoreDeal, splitOdds, choose
  };
  root.BridgeEngine = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
