// Bridge Master: one deal as a state machine, with no page code in it.
// The page (app.js) keeps a game object G, calls these functions to change it and draws it.
// Tests drive the same functions from Node, so a whole deal can be checked without a browser.
(function (root) {
  "use strict";
  const req = typeof require !== "undefined" ? require : null;
  const E = root.BridgeEngine || (req && req("./engine.js"));
  const B = root.BridgeBidding || (req && req("./bidding.js"));
  const P = root.BridgePlay || (req && req("./play.js"));
  const { suitOf, partner, sideOf } = E;

  const VERSION = 2;   // version of the saved game object
  // Kinds of play. "counts" = the result goes into the running score and the main stats.
  const MODES = {
    duplicate: { label: "Duplicate", counts: true },
    rubber: { label: "Rubber bridge", counts: true },
    bidding: { label: "Bidding practice", counts: false },
    declarer: { label: "Declarer practice", counts: false },
    defence: { label: "Defence practice", counts: false },
    analysis: { label: "Analysis", counts: false },
    shared: { label: "Shared deal", counts: false },     // a deal opened from a link someone sent (version 7)
    daily: { label: "Deal of the day", counts: false },  // the same cards for everyone on a date (version 8, daily.js)
    custom: { label: "Your deal", counts: false }        // a deal from the deal editor or a PBN file (version 9)
  };

  // ---------- Creating a deal ----------
  // opts: { mode, dealNo, seed, dealer?, vul?, calls? (a finished auction to start straight in the play),
  //         conv? (the convention card: { key: true } for each convention in use; none = the version 3 system),
  //         deal? (the cards as text, "N:AKQ2.J4.T987.32 ...", instead of a seed: a deal you made or imported, version 9) }
  function create(opts) {
    const dealNo = opts.dealNo || 1;
    const info = E.boardInfo(dealNo);
    const given = opts.deal ? E.dealFromText(opts.deal) : null;
    if (opts.deal && !given) throw new Error("Not a valid deal");
    const hands0 = given || E.dealCards(opts.seed >>> 0);
    const G = {
      v: VERSION, mode: opts.mode || "duplicate", dealNo, seed: given ? 0 : opts.seed >>> 0,
      dealer: opts.dealer !== undefined ? opts.dealer : info.dealer,
      vul: opts.vul ? opts.vul.slice() : info.vul.slice(),
      hands0, hands: hands0.map(h => h.slice()), calls: [], phase: "bid", contract: null,
      tricks: [], trick: [], leader: 0, won: [0, 0], result: null, counted: false, feedback: [],
      conv: cardOf(opts.conv)
    };
    if (given) G.deal = E.dealText(hands0);
    if (opts.calls) {
      for (const c of opts.calls) applyCall(G, c);
      if (G.phase === "bid") throw new Error("The auction given is not finished");
    }
    return G;
  }

  // The conventions a deal is bid with, kept with the deal so it is always explained the same way.
  function cardOf(conv) {
    if (!conv || typeof conv !== "object") return null;
    const out = {};
    for (const c of B.CONVENTIONS) if (conv[c.key]) out[c.key] = true;
    return out;
  }

  // ---------- Whose turn ----------
  const auction = G => E.auctionState(G.dealer, G.calls);
  function turnSeat(G) {
    if (G.phase === "bid") return auction(G).turn;
    if (G.phase === "play") {
      if (G.trick.length === 4) return -1;             // waiting for the trick to be gathered
      return G.trick.length ? (G.trick[G.trick.length - 1].seat + 1) % 4 : G.leader;
    }
    return -1;
  }
  const declSide = G => G.contract ? sideOf(G.contract.declarer) : -1;
  const dummySeat = G => G.contract ? partner(G.contract.declarer) : -1;
  const leadMade = G => G.tricks.length > 0 || G.trick.length > 0;

  // ---------- The auction ----------
  function applyCall(G, call) {
    if (G.phase !== "bid") throw new Error("The auction is over");
    if (!E.isLegal(G.dealer, G.calls, call)) throw new Error("Illegal call " + E.callText(call));
    G.calls.push(call.t === "bid" ? { t: "bid", level: call.level, strain: call.strain } : { t: call.t });
    if (auction(G).over) endAuction(G);
    return G;
  }
  function endAuction(G) {
    const k = E.contractOf(G.dealer, G.calls);
    if (!k) {
      G.phase = "done";
      G.result = { passedOut: true, nsScore: 0, lines: [] };
      return;
    }
    G.contract = k;
    G.phase = "play";
    G.leader = (k.declarer + 1) % 4;     // the opening lead comes from declarer's left
  }

  // ---------- The play ----------
  function applyCard(G, seat, card) {
    if (G.phase !== "play") throw new Error("Not in the play");
    if (turnSeat(G) !== seat) throw new Error("Not " + E.SEAT_NAME[seat] + "'s turn");
    if (!G.hands[seat].includes(card)) throw new Error("Card not in hand");
    if (!E.legalPlays(G.hands[seat], G.trick).includes(card)) throw new Error("Must follow suit");
    G.hands[seat] = G.hands[seat].filter(c => c !== card);
    G.trick.push({ seat, card });
    return G.trick.length === 4;
  }
  // Gathers a finished trick. Returns the winner.
  function collectTrick(G) {
    if (G.trick.length !== 4) throw new Error("The trick is not finished");
    const w = E.trickWinner(G.trick, G.contract.strain);
    G.tricks.push({ leader: G.leader, cards: G.trick, winner: w });
    G.won[sideOf(w)]++;
    G.trick = [];
    G.leader = w;
    if (G.tricks.length === 13) finish(G);
    return w;
  }
  function finish(G) {
    const k = G.contract, side = sideOf(k.declarer);
    const tricks = G.won[side];
    const r = E.scoreDeal(k, tricks, G.vul[side]);
    G.phase = "done";
    G.result = { declTricks: tricks, made: r.made, score: r.score, lines: r.lines, nsScore: side === 0 ? r.score : -r.score };
  }

  // ---------- The computer's decisions ----------
  // What the card-play module may see of the auction (public information).
  function playView(G) {
    const shown = [0, 1, 2, 3].map(s => B.shownBy(G.dealer, G.calls, s, G.conv));
    const lastSuitBid = seat => { let s = -1; G.calls.forEach((c, i) => { if ((G.dealer + i) % 4 === seat && c.t === "bid" && c.strain < 4) s = c.strain; }); return s; };
    const suitsBidBy = side => { const out = []; G.calls.forEach((c, i) => { if (sideOf((G.dealer + i) % 4) === side && c.t === "bid" && c.strain < 4 && !out.includes(c.strain)) out.push(c.strain); }); return out; };
    return {
      hands: G.hands, trump: G.contract.strain, declarer: G.contract.declarer, tricks: G.tricks, trick: G.trick,
      leader: G.leader, won: G.won, need: G.contract.level + 6, shown,
      pardBid: [0, 1, 2, 3].map(s => lastSuitBid(partner(s))), oppSuits: [0, 1].map(side => suitsBidBy(1 - side))
    };
  }
  // The bidding module only ever gets the bidder's own hand and the auction.
  const computerCall = (G, seat) => B.choose(G.dealer, G.calls, G.hands0[seat], G.vul, G.conv);
  // The play module gets a view in which the hands the player may not see are hidden (see play.js).
  // opts.rnd: a seeded random function for a repeatable choice (the computer field, field.js).
  const computerCard = (G, seat, level, opts) => P.choose(playView(G), seat, level, opts);
  // The coach: the same masked view, so its advice never uses cards the player cannot see.
  const coachAnalyse = (G, seat, opts) => P.analyse(playView(G), seat, opts);
  const coachInfo = (G, seat) => P.coachInfo(playView(G), seat);
  // The level a computer seat plays at: East and West play at the level chosen in Settings; North, your
  // partner, never plays below Advanced, so a beginner still has a steady partner.
  const LEVEL_ORDER = ["beginner", "intermediate", "advanced", "expert"];
  // Adaptive level: one level up after you win 3 of your last 4 played deals, one down after you lose 3 of 4.
  // state: { level, recent: [true/false…] }; won: your side made its contract or beat theirs. Returns a new state.
  function adapt(state, won) {
    const a = Object.assign({ level: "intermediate", recent: [] }, state);
    if (!LEVEL_ORDER.includes(a.level)) a.level = "intermediate";
    a.recent = (a.recent || []).concat([!!won]).slice(-4);
    const wins = a.recent.filter(Boolean).length, i = LEVEL_ORDER.indexOf(a.level);
    a.changed = 0;
    if (a.recent.length === 4 && wins >= 3 && i < LEVEL_ORDER.length - 1) { a.level = LEVEL_ORDER[i + 1]; a.recent = []; a.changed = 1; }
    else if (a.recent.length === 4 && wins <= 1 && i > 0) { a.level = LEVEL_ORDER[i - 1]; a.recent = []; a.changed = -1; }
    return a;
  }
  function seatLevel(chosen, seat) {
    if (!LEVEL_ORDER.includes(chosen)) chosen = "advanced";
    if (sideOf(seat) === 1) return chosen;
    return LEVEL_ORDER.indexOf(chosen) > LEVEL_ORDER.indexOf("advanced") ? chosen : "advanced";
  }

  // Plays the rest of the deal with the computer in every seat (tests, practice generation).
  function playOut(G, opts) {
    opts = opts || {};
    let guard = 0;
    while (G.phase !== "done" && guard++ < 400) {
      if (G.phase === "bid") applyCall(G, computerCall(G, turnSeat(G)).call);
      else if (G.trick.length === 4) collectTrick(G);
      else {
        const seat = turnSeat(G);
        const card = opts.cardFor ? opts.cardFor(G, seat) : computerCard(G, seat, opts.level ? seatLevel(opts.level, seat) : undefined).card;
        applyCard(G, seat, card);
      }
    }
    return G;
  }

  // ---------- Replaying and analysis ----------
  // A copy of a finished (or running) deal, rewound to the start of trick number t (1..13), in analysis mode.
  function replayFrom(G, t) {
    const R = create({ mode: "analysis", dealNo: G.dealNo, seed: G.seed, deal: G.deal, dealer: G.dealer, vul: G.vul, calls: G.calls, conv: G.conv });
    R.source = G.mode;
    if (R.phase !== "play") return R;
    const upto = Math.max(0, Math.min((t || 1) - 1, G.tricks.length));
    for (let i = 0; i < upto; i++) {
      for (const p of G.tricks[i].cards) applyCard(R, p.seat, p.card);
      collectTrick(R);
    }
    return R;
  }

  // A compact record of a finished deal for the Analyze tab.
  function record(G) {
    return {
      id: G.seed + "-" + G.dealNo + "-" + Date.now(), t: Date.now(), mode: G.mode, dealNo: G.dealNo, seed: G.seed,
      dealer: G.dealer, vul: G.vul, calls: G.calls, contract: G.contract,
      tricks: G.tricks.map(t => ({ leader: t.leader, winner: t.winner, cards: t.cards.map(p => [p.seat, p.card]) })),
      result: G.result, feedback: G.feedback && G.feedback.length ? G.feedback : undefined, conv: G.conv || undefined,
      shared: G.shared || undefined, daily: G.daily || undefined, deal: G.deal || undefined, title: G.title || undefined
    };
  }
  // Rebuilds a finished game object from a record (the cards come back from the seed).
  function fromRecord(r) {
    const G = create({ mode: r.mode, dealNo: r.dealNo, seed: r.seed, deal: r.deal, dealer: r.dealer, vul: r.vul, conv: r.conv });
    for (const c of r.calls) applyCall(G, c);
    for (const t of r.tricks || []) {
      for (const [seat, card] of t.cards) applyCard(G, seat, card);
      collectTrick(G);
    }
    if (r.result && G.result) G.result = Object.assign({}, G.result, r.result);   // keeps extras such as rubber lines
    if (r.feedback) G.feedback = r.feedback;
    if (r.shared) G.shared = r.shared;
    if (r.daily) G.daily = r.daily;
    if (r.title) G.title = r.title;
    return G;
  }

  // ---------- Sharing a deal (version 7) ----------
  // A link carries the deal (seed, board number, dealer, vulnerability) and, once it is finished, the sharer's result:
  // r = contract-declarer-tricks, e.g. "4SX-S-10" (4♠ doubled by South, 10 tricks), or "P" if passed out.
  // Nothing else: no names, no hands (they come back from the seed).
  const VUL_CODE = ["none", "ns", "ew", "both"], STRAIN_CH = "CDHSN", SEAT_CH = "NESW";
  function shareParams(G) {
    const p = G.deal ? { h: G.deal.slice(2).replace(/ /g, "_"), deal: G.dealNo } : { seed: G.seed >>> 0, deal: G.dealNo };   // h: the cards themselves (version 9)
    p.dealer = G.dealer; p.vul = VUL_CODE[(G.vul[0] ? 1 : 0) + (G.vul[1] ? 2 : 0)];
    if (G.phase === "done" && G.result) {
      const k = G.contract;
      p.r = k ? k.level + STRAIN_CH[k.strain] + (k.doubled === 2 ? "XX" : k.doubled ? "X" : "") + "-" + SEAT_CH[k.declarer] + "-" + G.result.declTricks : "P";
    }
    return p;
  }
  // get(name) returns the link's value or null. Returns null for a link that does not name a valid deal.
  function parseShare(get) {
    const sv = String(get("seed") || ""), hv = get("h");
    const given = hv ? E.dealFromText("N:" + String(hv).replace(/_/g, " ")) : null;
    if (hv && !given) return null;
    if (!given && (!/^\d{1,10}$/.test(sv) || +sv > 4294967295)) return null;
    const dv = parseInt(get("deal"), 10), dealNo = dv >= 1 && dv <= 9999 ? dv : 1;
    const info = E.boardInfo(dealNo);
    const dl = get("dealer"), dealer = /^[0-3]$/.test(String(dl)) ? +dl : info.dealer;
    const vi = VUL_CODE.indexOf(String(get("vul"))), vul = vi >= 0 ? [!!(vi & 1), !!(vi & 2)] : info.vul.slice();
    let friend = null;
    const r = String(get("r") || "");
    const m = /^([1-7])([CDHSN])(X{0,2})-([NESW])-(\d{1,2})$/.exec(r);
    if (r === "P") friend = { passedOut: true };
    else if (m && +m[5] <= 13) friend = { contract: { level: +m[1], strain: STRAIN_CH.indexOf(m[2]), doubled: m[3].length, declarer: SEAT_CH.indexOf(m[4]) }, tricks: +m[5] };
    return { seed: given ? 0 : +sv, deal: given ? E.dealText(given) : undefined, dealNo, dealer, vul, friend };
  }
  // North-South's duplicate score for a shared result on this deal's vulnerability.
  function friendScore(f, vul) {
    if (!f || f.passedOut) return 0;
    const side = f.contract.declarer % 2, s = E.scoreDeal(f.contract, f.tricks, vul[side]).score;
    return side === 0 ? s : -s;
  }

  // ---------- Saving and restoring ----------
  // Checks a saved game object (from localStorage) and upgrades an older one. Returns null if it can't be used.
  function restore(obj) {
    if (!obj || typeof obj !== "object" || !Array.isArray(obj.hands0) || obj.hands0.length !== 4) return null;
    if (obj.v !== 1 && obj.v !== VERSION) return null;
    try {
      // replay everything from the seed: this both checks the save and repairs any damage
      const G = create({ mode: obj.mode || "duplicate", dealNo: obj.dealNo, seed: obj.seed, deal: obj.deal, dealer: obj.dealer, vul: obj.vul, conv: obj.conv });
      for (const c of obj.calls || []) { if (G.phase !== "bid") break; applyCall(G, c); }
      for (const t of obj.tricks || []) {
        for (const p of t.cards) applyCard(G, p.seat, p.card);
        collectTrick(G);
      }
      for (const p of obj.trick || []) applyCard(G, p.seat, p.card);
      G.counted = !!obj.counted;
      G.feedback = Array.isArray(obj.feedback) ? obj.feedback : [];
      for (const k of ["source", "sourceRecord", "recordId", "biddingDone", "bidCounted", "shared", "daily", "title"]) if (obj[k] !== undefined) G[k] = obj[k];
      if (G.phase === "done" && obj.result && G.result) G.result = Object.assign({}, G.result, obj.result);
      return G;
    } catch (e) { return null; }
  }

  // ---------- Deals for practice ----------
  // Looks for a deal where the computer's own auction (all four seats) gives the kind of contract wanted.
  // Returns { seed, dealNo, calls, contract }.
  function practiceDeal(kind, rnd, conv) {
    rnd = rnd || Math.random;
    let fallback = null;
    for (let tries = 0; tries < 600; tries++) {
      const seed = (rnd() * 4294967296) >>> 0, dealNo = 1 + Math.floor(rnd() * 16);
      const G = create({ mode: kind, dealNo, seed, conv });
      if (kind === "bidding") {
        // something to say: South has an opening hand or partner opens
        if (E.hcp(G.hands0[2]) >= 11) return { seed, dealNo };
        continue;
      }
      while (G.phase === "bid") applyCall(G, computerCall(G, turnSeat(G)).call);
      const k = G.contract;
      if (!k) continue;
      const side = sideOf(k.declarer);
      const trickPts = (k.strain <= 1 ? 20 : 30) * k.level + (k.strain === 4 ? 10 : 0);
      if (kind === "declarer" && side === 0) {
        if (trickPts >= 100) return { seed, dealNo, calls: G.calls, contract: k };
        if (!fallback) fallback = { seed, dealNo, calls: G.calls, contract: k };
      }
      if (kind === "defence" && side === 1) {
        if (k.level >= 2) return { seed, dealNo, calls: G.calls, contract: k };
        if (!fallback) fallback = { seed, dealNo, calls: G.calls, contract: k };
      }
    }
    return fallback;
  }

  // ---------- Small helpers used by the page ----------
  const shapeOf = hand => { const l = E.suitLengths(hand); return [3, 2, 1, 0].map(s => l[s]).join("-"); };

  const api = {
    VERSION, MODES, create, auction, turnSeat, declSide, dummySeat, leadMade,
    applyCall, applyCard, collectTrick, playView, computerCall, computerCard, seatLevel, adapt, LEVEL_ORDER, playOut, cardOf, coachAnalyse, coachInfo,
    replayFrom, record, fromRecord, restore, practiceDeal, shapeOf, shareParams, parseShare, friendScore
  };
  root.BridgeGame = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
