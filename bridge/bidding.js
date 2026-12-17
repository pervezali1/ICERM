// Bridge bidding: the computer's bids and the explanations behind them.
// A simple standard system: 5-card majors, 1NT = 15-17 balanced, strong 2♣, weak twos, Stayman and Jacoby
// transfers over 1NT, simple overcalls and takeout doubles. After the first round the computer "places"
// the contract: it adds its own points to what partner has shown and picks a part-score, game or slam.
(function (root) {
  "use strict";
  const E = root.BridgeEngine || (typeof require !== "undefined" ? require("./engine.js") : null);
  const { suitOf, rankOf, partner, nextSeat, sideOf, hcp, suitLengths, isBalanced, auctionState, legalCalls,
    sameCall, bidIndex, SUIT_NAME, STRAIN_SYM } = E;

  const NUM = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen"];
  const SN = s => s === 4 ? "no trumps" : SUIT_NAME[s];
  const SS = s => STRAIN_SYM[s];
  const bid = (level, strain) => ({ t: "bid", level, strain });
  const PASS = { t: "pass" }, DBL = { t: "x" }, RDBL = { t: "xx" };
  const isMajor = s => s === 2 || s === 3;
  const pts = n => n + " point" + (n === 1 ? "" : "s");

  // ---------- Hand description ----------
  function features(hand) {
    const len = suitLengths(hand), hp = hcp(hand), bal = isBalanced(len);
    const longest = [0, 1, 2, 3].reduce((b, s) => (len[s] > len[b] || (len[s] === len[b] && s > b)) ? s : b, 0);
    const two = len.slice().sort((a, b) => b - a);
    return { hand, len, hp, bal, longest, rule20: hp + two[0] + two[1] };
  }
  function honors(hand, s) { return hand.filter(c => suitOf(c) === s && rankOf(c) >= 8).length; }   // 10, J, Q, K, A
  function has(hand, s, r) { return hand.some(c => suitOf(c) === s && rankOf(c) === r); }
  function stopper(f, s) {
    const n = f.len[s];
    return has(f.hand, s, 12) || (has(f.hand, s, 11) && n >= 2) || (has(f.hand, s, 10) && n >= 3) || (has(f.hand, s, 9) && n >= 4);
  }
  function shortPts(f, trump, skip) {   // dummy points for shortness once a trump fit is found (not in partner's suits)
    let p = 0;
    for (let s = 0; s < 4; s++) if (s !== trump && !(skip && skip.includes(s))) p += f.len[s] === 0 ? 3 : f.len[s] === 1 ? 2 : f.len[s] === 2 ? 1 : 0;
    return p;
  }
  function lenPts(f) { let p = 0; for (let s = 0; s < 4; s++) if (f.len[s] > 4) p += f.len[s] - 4; return p; }
  function shape(f, s) { return NUM[f.len[s]] + " " + SUIT_NAME[s]; }

  // ---------- The auction from one seat's point of view ----------
  function view(dealer, calls) {
    const st = auctionState(dealer, calls);
    const seat = st.turn;
    const hist = calls.map((c, i) => ({ seat: (dealer + i) % 4, call: c, i }));
    const bids = hist.filter(h => h.call.t === "bid");
    const side = sideOf(seat);
    const ours = h => sideOf(h.seat) === side;
    const mine = hist.filter(h => h.seat === seat);
    const pard = hist.filter(h => h.seat === partner(seat));
    const firstBid = bids[0] || null;
    const oppActs = hist.filter(h => !ours(h) && h.call.t !== "pass");
    const ourBids = bids.filter(ours);
    const lastPard = pard.length ? pard[pard.length - 1].call : null;
    const rho = hist.length ? hist[hist.length - 1] : null;
    return { st, seat, hist, bids, mine, pard, firstBid, oppActs, ourBids, lastPard, rho, side, dealer, calls,
      opener: firstBid ? firstBid.seat : -1, openingCall: firstBid ? firstBid.call : null };
  }
  function cheapest(v, strain) {
    const lb = v.st.lastBid;
    if (!lb) return 1;
    return lb.strain < strain ? lb.level : lb.level + 1;
  }
  function ok(v, call) { return legalCalls(v.dealer, v.calls).some(c => sameCall(c, call)); }
  const bidsOf = arr => arr.filter(h => h.call.t === "bid").map(h => h.call);

  // ---------- What a call shows (used to read partner's bids and to explain any bid) ----------
  // Returns { text, hcp: [min, max], len: {suit: min}, bal, forcing, art }
  function meaning(dealer, calls, call) {
    const v = view(dealer, calls);
    const m = rawMeaning(v, call);
    m.len = m.len || {};
    m.hcp = m.hcp || [0, 37];
    return m;
  }
  function rawMeaning(v, call) {
    const seat = v.seat, p = partner(seat);
    const pardBids = bidsOf(v.pard), myBids = bidsOf(v.mine);
    const oppActed = v.oppActs.length > 0;
    const o = v.openingCall;
    // Opening
    if (!v.firstBid) {
      if (call.t === "pass") return { text: "Pass: not enough to open (usually fewer than 12 points).", hcp: [0, 12] };
      if (call.t !== "bid") return { text: "" };
      const { level: L, strain: s } = call;
      if (L === 1 && s === 4) return { text: "1NT opening: 15 to 17 points and a balanced hand.", hcp: [15, 17], bal: true };
      if (L === 2 && s === 4) return { text: "2NT opening: 20 or 21 points and a balanced hand.", hcp: [20, 21], bal: true };
      if (L === 2 && s === 0) return { text: "2♣ opening: a very strong hand, 22 or more points. Artificial (says nothing about clubs) and forcing.", hcp: [22, 26], forcing: true, art: true };
      if (L === 1) return { text: "Opening bid of 1" + SS(s) + ": 12 to 21 points" + (isMajor(s) ? " and at least five " + SN(s) + "." : " and at least " + (s === 1 ? "four" : "three") + " " + SN(s) + " (no five-card major)."), hcp: [11, 21], len: { [s]: isMajor(s) ? 5 : s === 1 ? 4 : 3 } };
      if (L === 2) return { text: "Weak two: a six-card " + E.SUIT_ONE[s] + " suit and only 5 to 10 points. It makes bidding hard for the opponents.", hcp: [5, 10], len: { [s]: 6 } };
      if (L === 3 && s < 4) return { text: "Preempt: a seven-card " + E.SUIT_ONE[s] + " suit and a weak hand (5 to 10 points).", hcp: [5, 10], len: { [s]: 7 } };
      if (L === 4 && s < 4) return { text: "Preempt: an eight-card " + E.SUIT_ONE[s] + " suit and a weak hand.", hcp: [5, 11], len: { [s]: 8 } };
      if (s === 4) return { text: L + "NT opening: a very strong balanced hand.", hcp: [22, 37], bal: true };
      return { text: "Opening at the " + L + " level: a long " + E.SUIT_ONE[s] + " suit.", hcp: [5, 15], len: { [s]: 7 } };
    }
    const pardOpened = v.opener === p, iOpened = v.opener === seat;
    // Responses when partner opened and the opponents have been quiet
    const myActive = v.mine.filter(h => h.call.t !== "pass").length;
    if (pardOpened && !oppActed && myActive === 0 && pardBids.length === 1) {
      const r = responseMeaning(o, call);
      if (r) return r;
    }
    // Opener's rebid, quiet auction
    if (iOpened && !oppActed && myBids.length === 1 && pardBids.length === 1) {
      const r = rebidMeaning(o, pardBids[0], call);
      if (r) return r;
    }
    // 1NT opener's partner continuing after Stayman or a transfer
    if (pardOpened && !oppActed && o.level === 1 && o.strain === 4 && myBids.length === 1) {
      const r = ntContinueMeaning(myBids[0], pardBids[pardBids.length - 1], call);
      if (r) return r;
    }
    // Opponents opened: overcalls and doubles
    if (!pardOpened && !iOpened && sideOf(v.opener) !== v.side && v.ourBids.length === 0 && !v.hist.some(h => sideOf(h.seat) === v.side && h.call.t === "x")) {
      const r = overcallMeaning(v, call);
      if (r) return r;
    }
    // Advancing partner's overcall or takeout double
    if (sideOf(v.opener) !== v.side && v.mine.filter(h => h.call.t !== "pass").length === 0 && v.lastPard && v.lastPard.t !== "pass") {
      const r = advanceMeaning(v, call);
      if (r) return r;
    }
    // Partner opened, opponents came in
    if (pardOpened && oppActed && myBids.length === 0 && !v.mine.some(h => h.call.t !== "pass")) {
      const r = competeMeaning(v, call);
      if (r) return r;
    }
    return genericMeaning(v, call);
  }

  function responseMeaning(o, call) {
    const s = o.strain, L = o.level;
    if (call.t === "pass") {
      if (L === 1 && s < 4) return { text: "Pass: fewer than 6 points.", hcp: [0, 5] };
      if (L === 1 && s === 4) return { text: "Pass: happy to play 1NT (0 to 7 points).", hcp: [0, 7] };
      return { text: "Pass.", hcp: [0, 10] };
    }
    if (call.t !== "bid") return null;
    const r = call;
    if (L === 1 && s < 4) {
      if (r.strain === s) {
        const sup = isMajor(s) ? 3 : s === 1 ? 4 : 5;
        if (r.level === 2) return { text: "Simple raise: 6 to 10 points and at least " + NUM[sup] + " " + SN(s) + ".", hcp: [6, 10], len: { [s]: sup } };
        if (r.level === 3) return { text: "Limit raise: 11 or 12 points and support for partner's " + SN(s) + ". Partner goes to game with more than a minimum.", hcp: [10, 12], len: { [s]: sup } };
        if (r.level === 4) return { text: "Raise to game: 13 or more points and support for partner's " + SN(s) + ".", hcp: [13, 18], len: { [s]: 3 } };
      }
      if (r.strain === 4) {
        if (r.level === 1) return { text: "1NT response: 6 to 10 points, no fit and nothing to bid at the 1 level.", hcp: [6, 10] };
        if (r.level === 2) return { text: "2NT response: 13 to 15 points and a balanced hand.", hcp: [13, 15], bal: true, forcing: true };
        if (r.level === 3) return { text: "3NT response: 16 or 17 points and a balanced hand.", hcp: [16, 17], bal: true };
      }
      if (r.level === 1) return { text: "New suit: at least four " + SN(r.strain) + " and 6 or more points. Forcing: partner must bid again.", hcp: [6, 18], len: { [r.strain]: 4 }, forcing: true };
      if (r.level === 2 && r.strain < 4) return { text: "New suit at the 2 level: 11 or more points and at least " + (r.strain === 2 && s === 3 ? "five" : "four") + " " + SN(r.strain) + ". Forcing.", hcp: [11, 18], len: { [r.strain]: r.strain === 2 && s === 3 ? 5 : 4 }, forcing: true };
    }
    if (L === 1 && s === 4) {
      if (r.level === 2 && r.strain === 0) return { text: "Stayman: asks partner for a four-card major. 8 or more points and at least one four-card major.", hcp: [8, 20], forcing: true, art: true };
      if (r.level === 2 && r.strain === 1) return { text: "Transfer: shows five or more hearts and asks partner to bid 2♥.", len: { 2: 5 }, hcp: [0, 20], forcing: true, art: true };
      if (r.level === 2 && r.strain === 2) return { text: "Transfer: shows five or more spades and asks partner to bid 2♠.", len: { 3: 5 }, hcp: [0, 20], forcing: true, art: true };
      if (r.level === 2 && r.strain === 4) return { text: "2NT: invites game with 8 or 9 points. Partner bids 3NT with 16 or 17.", hcp: [8, 9], bal: true };
      if (r.level === 3 && r.strain === 4) return { text: "3NT: enough for game (10 to 15 points), no four-card major.", hcp: [10, 15] };
      if (r.level === 4 && r.strain === 4) return { text: "4NT: invites slam with 16 or 17 points. Partner bids 6NT with a maximum.", hcp: [16, 17], bal: true };
      if (r.level === 6 && r.strain === 4) return { text: "6NT: 18 or 19 points, enough for a small slam together.", hcp: [18, 19] };
    }
    if (L === 2 && s === 0) {
      if (r.level === 2 && r.strain === 1) return { text: "2♦: a waiting bid. Says nothing about diamonds; lets the strong 2♣ opener describe the hand.", hcp: [0, 37], art: true, forcing: true };
    }
    if (L === 2 && s === 4) {
      if (r.level === 3 && r.strain === 0) return { text: "Stayman over 2NT: asks for a four-card major.", hcp: [4, 15], art: true, forcing: true };
      if (r.level === 3 && r.strain === 1) return { text: "Transfer: five or more hearts.", len: { 2: 5 }, art: true, forcing: true };
      if (r.level === 3 && r.strain === 2) return { text: "Transfer: five or more spades.", len: { 3: 5 }, art: true, forcing: true };
      if (r.level === 3 && r.strain === 4) return { text: "3NT: enough for game, 4 to 11 points.", hcp: [4, 11] };
      if (r.level === 6 && r.strain === 4) return { text: "6NT: slam values.", hcp: [12, 15] };
    }
    if (L >= 2 && s < 4 && r.strain === s) return { text: "Raise of partner's preempt: support for " + SN(s) + ".", len: { [s]: 3 }, hcp: [0, 20] };
    return null;
  }

  function rebidMeaning(o, r, call) {
    const s = o.strain;
    if (o.level !== 1) {
      if (o.level === 2 && s === 0 && r.level === 2 && r.strain === 1) {
        if (call.t === "bid" && call.strain === 4 && call.level === 2) return { text: "2NT after 2♣: 22 to 24 points, balanced. Partner may pass with nothing.", hcp: [22, 24], bal: true };
        if (call.t === "bid" && call.strain < 4) return { text: "Natural: the strong hand's long suit (five or more " + SN(call.strain) + "). Forcing to game.", hcp: [22, 26], len: { [call.strain]: 5 }, forcing: true };
      }
      if (o.level === 2 && s === 4 && call.t === "bid" && call.level === 3) {
        if (r.level === 3 && r.strain === 0) return call.strain === 1 ? { text: "No four-card major (answer to Stayman).", art: true, hcp: [20, 21] } : { text: "Four " + SN(call.strain) + " (answer to Stayman).", len: { [call.strain]: 4 }, hcp: [20, 21] };
        if (r.level === 3 && (r.strain === 1 || r.strain === 2) && call.strain === r.strain + 1) return { text: "Completes the transfer, as asked.", art: true, hcp: [20, 21] };
      }
      return null;
    }
    if (s === 4) {
      // 1NT opener answering Stayman or a transfer
      if (r.level === 2 && r.strain === 0 && call.t === "bid" && call.level === 2) {
        if (call.strain === 1) return { text: "No four-card major (answer to Stayman).", art: true, hcp: [15, 17] };
        if (call.strain === 2) return { text: "Four hearts (answer to Stayman). May also have four spades.", len: { 2: 4 }, hcp: [15, 17] };
        if (call.strain === 3) return { text: "Four spades, not four hearts (answer to Stayman).", len: { 3: 4 }, hcp: [15, 17] };
      }
      if (r.level === 2 && (r.strain === 1 || r.strain === 2) && call.t === "bid" && call.level === 2 && call.strain === r.strain + 1) return { text: "Completes the transfer, as asked.", art: true, hcp: [15, 17] };
      if (r.level === 2 && r.strain === 4 && call.t === "bid" && call.level === 3 && call.strain === 4) return { text: "Accepts the invitation: a maximum 1NT (16 or 17).", hcp: [16, 17] };
      if (r.level === 2 && r.strain === 4 && call.t === "pass") return { text: "Declines the invitation: a minimum 1NT (15).", hcp: [15, 15] };
      return null;
    }
    if (call.t === "pass") return { text: "Pass: a minimum opening, happy here.", hcp: [11, 15] };
    if (call.t !== "bid") return null;
    const c = call;
    if (r.strain === s) {
      if (r.level === 2 && c.strain === s && c.level === 3) return { text: "Invites game: about 16 to 18 points. Partner bids game with a maximum raise.", hcp: [16, 18] };
      if (c.strain === s && c.level === 4) return { text: "Game: enough points to make game together.", hcp: [15, 21] };
      if (c.strain === 4 && c.level === 3) return { text: "3NT: enough for game, prefers no trumps.", hcp: [15, 21] };
    }
    if (c.strain === r.strain && r.strain < 4) {
      const jump = c.level - r.level;
      return { text: jump === 1 ? "Raises partner's suit: four-card support and 12 to 15 points." : jump === 2 ? "Jump raise: four-card support and 16 to 18 points." : "Raise to game: four-card support and 19 or more points.", hcp: jump === 1 ? [12, 15] : jump === 2 ? [16, 18] : [19, 21], len: { [r.strain]: 4 } };
    }
    if (c.strain === s) {
      const jump = c.level - (r.strain > s || r.strain === 4 ? 2 : 2);
      return { text: c.level <= 2 ? "Rebids the suit: six or more " + SN(s) + ", a minimum opening (12 to 15)." : "Jump rebid: six or more " + SN(s) + " and 16 to 18 points.", hcp: c.level <= 2 ? [11, 15] : [16, 18], len: { [s]: 6 }, jump };
    }
    if (c.strain === 4) {
      if (c.level === 1) return { text: "1NT rebid: a balanced minimum, 12 to 14 points.", hcp: [12, 14], bal: true };
      if (c.level === 2 && r.level === 1) return { text: "Jump to 2NT: balanced, 18 or 19 points.", hcp: [18, 19], bal: true };
      if (c.level === 2) return { text: "2NT: balanced, 12 to 14 points.", hcp: [12, 14], bal: true };
      if (c.level === 3) return { text: "3NT: balanced and enough for game.", hcp: [15, 19], bal: true };
    }
    if (c.strain !== s && c.strain < 4) {
      const reverse = c.level === 2 && c.strain > s;
      return { text: reverse ? "Reverse: a second suit, higher than the first. Shows 16 or more points. Forcing." : "Second suit: at least four " + SN(c.strain) + ".", hcp: reverse ? [16, 21] : [11, 16], len: { [c.strain]: 4, [s]: 5 }, forcing: reverse };
    }
    return null;
  }

  function ntContinueMeaning(mine, pardLast, call) {
    if (call.t === "pass") return { text: "Pass: weak, happy to stop here.", hcp: [0, 7] };
    if (call.t !== "bid") return null;
    if (mine.level === 2 && mine.strain === 0) {
      if (call.strain === 4 && call.level === 2) return { text: "2NT: invites game, 8 or 9 points, no major fit.", hcp: [8, 9] };
      if (call.strain === 4 && call.level === 3) return { text: "3NT: game values, no major fit.", hcp: [10, 15] };
      if (isMajor(call.strain) && call.level === 3) return { text: "Invites game in the major fit: 8 or 9 points.", hcp: [8, 9], len: { [call.strain]: 4 } };
      if (isMajor(call.strain) && call.level === 4) return { text: "Game in the major fit.", hcp: [10, 15], len: { [call.strain]: 4 } };
    }
    if (mine.level === 2 && (mine.strain === 1 || mine.strain === 2)) {
      const M = mine.strain + 1;
      if (call.strain === 4 && call.level === 2) return { text: "2NT: invites game with exactly five " + SN(M) + ". Partner chooses.", hcp: [8, 9], len: { [M]: 5 } };
      if (call.strain === 4 && call.level === 3) return { text: "3NT: game values with five " + SN(M) + ". Partner chooses 3NT or 4" + SS(M) + ".", hcp: [10, 15], len: { [M]: 5 } };
      if (call.strain === M && call.level === 3) return { text: "Invites game with six or more " + SN(M) + ".", hcp: [8, 9], len: { [M]: 6 } };
      if (call.strain === M && call.level === 4) return { text: "Game with six or more " + SN(M) + ".", hcp: [10, 15], len: { [M]: 6 } };
    }
    return null;
  }

  function overcallMeaning(v, call) {
    const o = v.st.lastBid;
    const theirs = v.bids.filter(h => sideOf(h.seat) !== v.side).map(h => h.call.strain);
    if (call.t === "pass") return { text: "Pass: no good overcall or double.", hcp: [0, 16] };
    if (call.t === "x") {
      const unbid = [0, 1, 2, 3].filter(s => !theirs.includes(s));
      const len = {}; unbid.forEach(s => len[s] = 3);
      return { text: "Takeout double: opening values (12 or more points), short in their suit, and support for the other suits. Asks partner to pick a suit.", hcp: [12, 17], len, takeout: true };
    }
    if (call.t !== "bid") return null;
    if (call.strain === 4 && call.level === (o.strain === 4 ? o.level + 1 : o.level)) return { text: call.level + "NT overcall: 15 to 18 points, balanced, and a stopper in their suit.", hcp: [15, 18], bal: true };
    const jump = call.level > cheapest(v, call.strain);
    if (jump) return { text: "Weak jump overcall: a long " + E.SUIT_ONE[call.strain] + " suit (six or more) and a weak hand.", hcp: [5, 10], len: { [call.strain]: 6 } };
    if (call.strain < 4) return { text: "Overcall: at least five " + SN(call.strain) + " and " + (call.level === 1 ? "8 to 16" : "11 to 16") + " points.", hcp: call.level === 1 ? [8, 16] : [11, 16], len: { [call.strain]: 5 } };
    return null;
  }

  function advanceMeaning(v, call) {
    const lp = v.lastPard;
    if (lp.t === "x") {
      if (call.t === "pass") return v.rho && v.rho.call.t !== "pass" ? { text: "Pass: nothing worth bidding after the opponent's bid.", hcp: [0, 7] } : { text: "Pass: converts partner's takeout double into penalties (long, strong trumps).", hcp: [6, 15] };
      if (call.t === "bid" && call.strain < 4) {
        const ch = cheapest(v, call.strain);
        if (call.level === ch) return { text: "Answers the takeout double: four or more " + SN(call.strain) + ", 0 to 8 points.", hcp: [0, 8], len: { [call.strain]: 4 } };
        if (call.level === ch + 1) return { text: "Jump answer to the double: four or more " + SN(call.strain) + " and 9 to 11 points.", hcp: [9, 11], len: { [call.strain]: 4 } };
        return { text: "Game after partner's double: 12 or more points and four or more " + SN(call.strain) + ".", hcp: [12, 20], len: { [call.strain]: 4 } };
      }
      if (call.t === "bid" && call.strain === 4) return { text: "No trumps after the double: a stopper in their suit, " + (call.level === 1 ? "6 to 10" : call.level === 2 ? "11 or 12" : "13 or more") + " points.", hcp: call.level === 1 ? [6, 10] : call.level === 2 ? [11, 12] : [13, 20] };
    }
    if (lp.t === "bid" && lp.strain < 4) {
      if (call.t === "pass") return { text: "Pass: no fit or not enough points to raise.", hcp: [0, 9] };
      if (call.t === "bid" && call.strain === lp.strain) {
        const ch = cheapest(v, call.strain);
        return call.level === ch ? { text: "Raise of partner's overcall: three or more " + SN(lp.strain) + " and 6 to 10 points.", hcp: [6, 10], len: { [lp.strain]: 3 } }
          : call.level >= 4 && isMajor(lp.strain) ? { text: "Game raise of partner's overcall: support and 15 or more points.", hcp: [13, 20], len: { [lp.strain]: 3 } }
          : { text: "Jump raise of partner's overcall: support and about 11 to 14 points.", hcp: [10, 14], len: { [lp.strain]: 3 } };
      }
      if (call.t === "bid" && call.strain === 4) return { text: "No trumps: a stopper in their suit and about " + (call.level === 1 ? "8 to 11" : call.level === 2 ? "12 to 14" : "15 or more") + " points.", hcp: call.level === 1 ? [8, 11] : call.level === 2 ? [12, 14] : [15, 20] };
      if (call.t === "bid") return { text: "New suit: five or more " + SN(call.strain) + " and 8 or more points.", hcp: [8, 16], len: { [call.strain]: 5 } };
    }
    return null;
  }

  function competeMeaning(v, call) {
    const o = v.openingCall;
    const rho = v.rho ? v.rho.call : null;
    if (o.level === 1 && o.strain === 4 && !(rho && rho.t === "x")) {
      if (call.t === "bid" && call.strain < 4 && call.level <= 2) return { text: "Natural after the opponents' overcall: five or more " + SN(call.strain) + ", to play (about 5 to 9 points).", hcp: [5, 9], len: { [call.strain]: 5 } };
      if (call.t === "bid" && call.strain === 4 && call.level === 3) return { text: "3NT: game values and a stopper in their suit.", hcp: [10, 15] };
      if (call.t === "x") return { text: "Double, for penalties: 8 or more points.", hcp: [8, 15] };
      if (call.t === "pass") return { text: "Pass.", hcp: [0, 9] };
    }
    if (call.t === "xx") return { text: "Redouble: 10 or more points. The opponents may be in trouble.", hcp: [10, 20] };
    if (call.t === "x") {
      const ours = v.bids.map(h => h.call.strain);
      const len = {}; [2, 3].filter(s => !ours.includes(s)).forEach(s => len[s] = 4);
      return { text: "Negative double: 7 or more points and four cards in the unbid major(s). Not for penalties.", hcp: [7, 12], len };
    }
    if (call.t === "pass") return { text: "Pass: nothing useful to add over the opponents' bid.", hcp: [0, 10] };
    if (call.t !== "bid") return null;
    if (call.strain === o.strain) return { text: "Raise: support for partner's " + SN(o.strain) + ", " + (call.level <= 2 ? "6 to 10" : call.level === 3 ? "about 11 or 12" : "13 or more") + " points.", hcp: call.level <= 2 ? [6, 10] : call.level === 3 ? [10, 12] : [13, 18], len: { [o.strain]: isMajor(o.strain) ? 3 : 4 } };
    if (call.strain === 4) return { text: "No trumps: a stopper in their suit, " + (call.level === 1 ? "6 to 10" : call.level === 2 ? "11 or 12" : "13 to 15") + " points.", hcp: call.level === 1 ? [6, 10] : call.level === 2 ? [11, 12] : [13, 16] };
    return { text: "New suit: five or more " + SN(call.strain) + " and " + (call.level === 1 ? "6" : "10") + " or more points.", hcp: [call.level === 1 ? 6 : 10, 18], len: { [call.strain]: 5 } };
  }

  function genericMeaning(v, call) {
    if (call.t === "pass") return { text: "Pass." };
    if (call.t === "x") {
      const lb = v.st.lastBid;
      return { text: lb && lb.level >= 3 ? "Penalty double: expects to beat the contract." : "Double: extra values; partner should bid or pass for penalties.", hcp: [10, 30] };
    }
    if (call.t === "xx") return { text: "Redouble: confident the contract makes." };
    if (call.strain === 4) {
      if (call.level === 3) return { text: "3NT: suggests playing game in no trumps." };
      if (call.level === 6 || call.level === 7) return { text: call.level + "NT: a slam in no trumps." };
      return { text: call.level + "NT: suggests no trumps." };
    }
    const pardBids = bidsOf(v.pard);
    const myBids = bidsOf(v.mine);
    if (pardBids.some(b => b.strain === call.strain)) return { text: "Supports partner's " + SN(call.strain) + (call.level >= 4 && isMajor(call.strain) ? ": game." : call.level >= 6 ? ": slam." : "."), len: { [call.strain]: 3 } };
    if (myBids.some(b => b.strain === call.strain)) return { text: "Rebids " + SN(call.strain) + ": extra length (six or more).", len: { [call.strain]: 6 } };
    return { text: "Shows " + SN(call.strain) + ": four or more cards.", len: { [call.strain]: 4 } };
  }

  // What partner has shown so far: points range and minimum suit lengths.
  function shownBy(dealer, calls, seat) {
    const out = { hcp: [0, 37], len: [0, 0, 0, 0], bal: false, calls: 0 };
    for (let i = 0; i < calls.length; i++) {
      if ((dealer + i) % 4 !== seat) continue;
      const m = meaning(dealer, calls.slice(0, i), calls[i]);
      const [a, b] = m.hcp;
      if (calls[i].t !== "pass" || i < 4) {
        out.hcp[0] = Math.max(out.hcp[0], a);
        out.hcp[1] = Math.min(out.hcp[1], b);
      }
      if (out.hcp[0] > out.hcp[1]) out.hcp[1] = out.hcp[0] + 2;
      for (const s in m.len) out.len[s] = Math.max(out.len[s], m.len[s]);
      if (m.bal) out.bal = true;
      out.calls++;
    }
    return out;
  }

  // ---------- Choosing a call ----------
  function choose(dealer, calls, hand, vul) {
    const v = view(dealer, calls);
    const f = features(hand);
    let r = null;
    try {
      r = decide(v, f, vul || [false, false]);
    } catch (e) { if (api.debug) throw e; r = null; }
    if (!r || !ok(v, r.call)) r = { call: PASS, why: "Pass: nothing better to bid." };
    return r;
  }

  function decide(v, f, vul) {
    const seat = v.seat, p = partner(seat);
    const myBids = bidsOf(v.mine), pardBids = bidsOf(v.pard);
    const oppActed = v.oppActs.length > 0;
    if (!v.firstBid) return opening(v, f);
    const pardOpened = v.opener === p, iOpened = v.opener === seat;
    const myActive = v.mine.filter(h => h.call.t !== "pass").length;
    if (pardOpened && !oppActed && myActive === 0) return respond(v, f);
    if (iOpened && !oppActed && myBids.length === 1 && pardBids.length === 1 && myActive === 1) return openerRebid(v, f);
    if (pardOpened && !oppActed && v.openingCall.level <= 2 && v.openingCall.strain === 4 && myBids.length === 1 && myActive === 1) {
      const r = ntResponderRebid(v, f); if (r) return r;
    }
    if (iOpened && !oppActed && v.openingCall.strain === 4 && v.openingCall.level <= 2 && myBids.length === 2 && myActive === 2) {
      const r = ntOpenerThird(v, f); if (r) return r;
    }
    const oppOpened = sideOf(v.opener) !== v.side;
    const ourActive = v.hist.some(h => sideOf(h.seat) === v.side && h.call.t !== "pass");
    if (oppOpened && !ourActive) return overcall(v, f);
    if (oppOpened && myActive === 0 && v.lastPard && v.lastPard.t !== "pass") return advance(v, f);
    if (pardOpened && oppActed && myActive === 0) return compete(v, f);
    return place(v, f, vul);
  }

  // Opening bids
  function opening(v, f) {
    const { hp, len, bal } = f;
    const seatPos = v.calls.length;   // 0 = first seat ... 3 = fourth seat
    if (hp >= 22) return { call: bid(2, 0), why: "Open 2♣. You have " + pts(hp) + ": that is a very strong hand. 2♣ is artificial and tells partner not to pass." };
    if (hp >= 20 && hp <= 21 && bal) return { call: bid(2, 4), why: "Open 2NT. You have " + pts(hp) + " and a balanced hand (no very short suit). 2NT shows exactly 20 or 21." };
    if (hp >= 15 && hp <= 17 && bal) return { call: bid(1, 4), why: "Open 1NT. You have " + pts(hp) + " and a balanced hand, exactly what 1NT shows (15 to 17)." };
    const fourth = seatPos === 3;
    const canOpen = hp >= 12 || (hp >= 10 && f.rule20 >= 20 && !fourth) || (fourth && hp + len[3] >= 15 && hp >= 10);
    if (canOpen) {
      const s = openSuit(f);
      const lenTxt = shape(f, s);
      let why = "Open 1" + SS(s) + ". You have " + pts(hp) + (hp < 12 ? " and two long suits (points + the lengths of your two longest suits make 20)" : "") + ". ";
      if (len[s] >= 5) why += "Open your longest suit: " + lenTxt + ".";
      else why += "With no five-card major, open a minor: " + (s === 1 ? "1♦ with four or more diamonds." : "1♣ with three or more clubs.");
      return { call: bid(1, s), why };
    }
    if (!fourth && hp >= 5 && hp <= 10) {
      for (const s of [3, 2, 1, 0]) {
        if (len[s] >= 7 && honors(f.hand, s) >= 2) {
          const L = len[s] >= 8 && isMajor(s) ? 4 : 3;
          return { call: bid(L, s), why: "Preempt " + L + SS(s) + ". You have " + shape(f, s) + " but only " + pts(hp) + ". A high bid in your long suit takes bidding space away from the opponents." };
        }
      }
      for (const s of [3, 2, 1]) {
        if (len[s] === 6 && honors(f.hand, s) >= 2) return { call: bid(2, s), why: "Open 2" + SS(s) + ", a weak two. You have " + shape(f, s) + " and " + pts(hp) + ": too weak to open at the 1 level, but the long suit is worth showing." };
      }
    }
    return { call: PASS, why: "Pass. You have " + pts(hp) + "; you need about 12 to open the bidding." };
  }
  function openSuit(f) {
    const { len } = f;
    const maxLen = Math.max(...len);
    if (maxLen >= 5) {
      // longest suit; with two equal five-card or longer suits, the higher-ranking
      let best = -1;
      for (let s = 3; s >= 0; s--) if (len[s] === maxLen && best < 0) best = s;
      return best;
    }
    if (len[1] >= 4 && len[1] >= len[0]) return len[0] === len[1] && len[0] === 3 ? 0 : 1;
    if (len[0] >= 3 && len[0] > len[1]) return 0;
    if (len[1] > len[0]) return 1;
    return 0;
  }

  // Responding to partner's opening (opponents silent)
  function respond(v, f) {
    const o = v.openingCall, s = o.strain, { hp, len, bal } = f;
    if (o.level === 1 && s === 4) return respond1NT(v, f);
    if (o.level === 2 && s === 4) return respond2NT(v, f);
    if (o.level === 2 && s === 0) return { call: bid(2, 1), why: "Bid 2♦, the waiting bid. Partner has a very strong hand and must describe it; 2♦ says nothing about your diamonds." };
    if (o.level >= 2 && s < 4) {
      const sup = len[s];
      if (sup >= 3 && isMajor(s) && hp + shortPts(f, s) >= 15) return { call: bid(4, s), why: "Bid 4" + SS(s) + ". Partner has six " + SN(s) + " and you have " + NUM[sup] + " plus " + pts(hp) + ": enough for game." };
      if (sup >= 3 && o.level === 2 && hp <= 14) return { call: bid(3, s), why: "Raise to 3" + SS(s) + ". With " + NUM[sup] + " " + SN(s) + " you have a fit; raising makes it harder for the opponents to come in." };
      if (hp >= 17 && bal) return { call: bid(3, 4), why: "Bid 3NT. You have " + pts(hp) + " and a balanced hand: enough for game opposite partner's preempt." };
      return { call: PASS, why: "Pass. Partner's weak opening shows a long suit and few points; you have " + pts(hp) + ", not enough for game." };
    }
    // 1 of a suit
    if (hp < 6) return { call: PASS, why: "Pass. You have " + pts(hp) + "; you need about 6 to respond." };
    const sup = len[s], major = isMajor(s);
    const fitMajor = major && sup >= 3;
    if (fitMajor) {
      const sp = hp + shortPts(f, s);
      if (sp >= 13) return { call: bid(4, s), why: "Bid 4" + SS(s) + ". You have " + NUM[sup] + " " + SN(s) + " and " + pts(hp) + (sp > hp ? " (" + sp + " counting short suits)" : "") + ": enough for game together." };
      if (sp >= 11) return { call: bid(3, s), why: "Bid 3" + SS(s) + ", a limit raise. You have " + NUM[sup] + " " + SN(s) + " and " + sp + " points counting short suits. Partner goes to game with a little extra." };
      return { call: bid(2, s), why: "Raise to 2" + SS(s) + ". You have " + NUM[sup] + " " + SN(s) + " (an eight-card fit) and " + pts(hp) + ". Supporting partner's major comes first." };
    }
    // new suit at the 1 level
    const one = [0, 1, 2, 3].filter(x => x > s && len[x] >= 4);
    if (one.length) {
      // longest first; with equal four-card suits the cheapest; with 5-5 the higher
      let best = one[0];
      for (const x of one) if (len[x] > len[best] || (len[x] === len[best] && len[x] >= 5 && x > best)) best = x;
      // prefer a major over diamonds unless diamonds are longer and the hand is strong
      if (best === 1 && (len[2] >= 4 || len[3] >= 4) && !(len[1] >= 5 && hp >= 11)) best = len[2] >= 4 ? (len[3] > len[2] ? 3 : 2) : 3;
      return { call: bid(1, best), why: "Bid 1" + SS(best) + ". You have " + pts(hp) + " and " + shape(f, best) + ". A new suit asks partner to bid again, so you get another chance to describe your hand." };
    }
    if (!major && len[s] >= (s === 1 ? 4 : 5) && hp <= 12) {
      if (hp >= 11) return { call: bid(3, s), why: "Bid 3" + SS(s) + ". " + pts(hp) + " and " + shape(f, s) + ": an invitation to game." };
      if (hp <= 10) return { call: bid(2, s), why: "Raise to 2" + SS(s) + ". You have " + shape(f, s) + " and " + pts(hp) + "." };
    }
    if (hp <= 10) return { call: bid(1, 4), why: "Bid 1NT. You have " + pts(hp) + " but no fit for partner and no suit you can show at the 1 level." };
    // 11+ points: two-level new suit, or no trumps
    const twos = [0, 1, 2, 3].filter(x => x < s && len[x] >= (x === 2 && s === 3 ? 5 : 4));
    if (twos.length) {
      let best = twos[0];
      for (const x of twos) if (len[x] > len[best] || (len[x] === len[best] && x > best)) best = x;
      return { call: bid(2, best), why: "Bid 2" + SS(best) + ". You have " + pts(hp) + " and " + shape(f, best) + ". A new suit at the 2 level shows 11 or more points." };
    }
    if (hp <= 15 && (bal || hp >= 13)) return { call: bid(hp >= 13 ? 2 : 1, 4), why: hp >= 13 ? "Bid 2NT. You have " + pts(hp) + " and a balanced hand with no fit: 13 to 15 points." : "Bid 1NT. You have " + pts(hp) + " and nothing else to bid." };
    if (sup >= 3) return { call: bid(major ? 4 : 3, major ? s : 4), why: "You have " + pts(hp) + ": go to game." };
    return { call: bid(3, 4), why: "Bid 3NT. You have " + pts(hp) + ": enough for game together." };
  }

  function respond1NT(v, f) {
    const { hp, len, bal } = f;
    if (len[3] >= 5 && len[3] >= len[2]) return { call: bid(2, 2), why: "Bid 2♥, a transfer. You have " + shape(f, 3) + ": 2♥ asks partner to bid 2♠, so the strong 1NT hand becomes declarer." };
    if (len[2] >= 5) return { call: bid(2, 1), why: "Bid 2♦, a transfer. You have " + shape(f, 2) + ": 2♦ asks partner to bid 2♥, so the strong 1NT hand becomes declarer." };
    if (hp >= 8 && (len[2] === 4 || len[3] === 4) && hp <= 15) return { call: bid(2, 0), why: "Bid 2♣, Stayman. You have " + pts(hp) + " and a four-card major; 2♣ asks partner whether they also have four." };
    if (hp <= 7) return { call: PASS, why: "Pass. You have " + pts(hp) + "; with partner's 15 to 17 that is not enough for game (about 25 needed)." };
    if (hp <= 9) return { call: bid(2, 4), why: "Bid 2NT, an invitation. " + pts(hp) + " plus partner's 15 to 17 might be enough for game; partner bids 3NT with a maximum." };
    if (hp <= 15) return { call: bid(3, 4), why: "Bid 3NT. " + pts(hp) + " plus partner's 15 to 17 is at least 25: enough for game." };
    if (hp <= 17) return { call: bid(4, 4), why: "Bid 4NT, inviting slam. " + pts(hp) + " plus partner's 15 to 17 is close to the 33 needed for 6NT." };
    return { call: bid(6, 4), why: "Bid 6NT. " + pts(hp) + " plus partner's 15 to 17 is at least 33: enough for a small slam." };
  }
  function respond2NT(v, f) {
    const { hp, len } = f;
    if (hp <= 3 && len[2] < 6 && len[3] < 6) return { call: PASS, why: "Pass. With only " + pts(hp) + ", game is unlikely even opposite 20 or 21." };
    if (len[3] >= 5) return { call: bid(3, 2), why: "Bid 3♥, a transfer to spades (" + shape(f, 3) + ")." };
    if (len[2] >= 5) return { call: bid(3, 1), why: "Bid 3♦, a transfer to hearts (" + shape(f, 2) + ")." };
    if (hp >= 12) return { call: bid(6, 4), why: "Bid 6NT. " + pts(hp) + " plus partner's 20 or 21 is enough for slam." };
    if (len[2] === 4 || len[3] === 4) return { call: bid(3, 0), why: "Bid 3♣, Stayman: asks partner for a four-card major." };
    return { call: bid(3, 4), why: "Bid 3NT. " + pts(hp) + " plus partner's 20 or 21 is enough for game." };
  }

  // Opener's second bid, quiet auction
  function openerRebid(v, f) {
    const o = v.openingCall, s = o.strain, r = bidsOf(v.pard)[0];
    const { hp, len, bal } = f;
    const tp = hp + lenPts(f);
    if (o.level === 1 && s === 4) {
      if (r.level === 2 && r.strain === 0) {
        if (len[2] >= 4) return { call: bid(2, 2), why: "Bid 2♥: answers Stayman, you have four hearts." };
        if (len[3] >= 4) return { call: bid(2, 3), why: "Bid 2♠: answers Stayman, you have four spades." };
        return { call: bid(2, 1), why: "Bid 2♦: answers Stayman, you have no four-card major." };
      }
      if (r.level === 2 && (r.strain === 1 || r.strain === 2)) return { call: bid(2, r.strain + 1), why: "Bid 2" + SS(r.strain + 1) + ": partner's " + bidText(r) + " was a transfer, so you complete it." };
      if (r.level === 2 && r.strain === 4) return hp >= 16 ? { call: bid(3, 4), why: "Bid 3NT. Partner invited with 8 or 9; your " + pts(hp) + " is a maximum, so accept." } : { call: PASS, why: "Pass. Partner invited with 8 or 9; with " + pts(hp) + ", a minimum, decline." };
      if (r.level === 4 && r.strain === 4) return hp >= 17 ? { call: bid(6, 4), why: "Bid 6NT. Partner invited slam; your " + pts(hp) + " is a maximum." } : { call: PASS, why: "Pass. Partner invited slam; with " + pts(hp) + " you decline." };
      return { call: PASS, why: "Pass. Partner has chosen the contract." };
    }
    if (o.level === 2 && s === 0) {
      if (bal && hp <= 24) return { call: bid(2, 4), why: "Bid 2NT: shows 22 to 24 points and a balanced hand." };
      if (bal) return { call: bid(3, 4), why: "Bid 3NT: a balanced hand with 25 or more." };
      const ls = f.longest;
      return { call: bid(ls === 0 || ls === 1 ? 3 : 2, ls), why: "Bid your long suit, " + shape(f, ls) + ". Partner must keep bidding until game." };
    }
    if (o.level === 2 && s === 4) {
      if (r.level === 3 && r.strain === 0) {
        if (len[2] >= 4) return { call: bid(3, 2), why: "Bid 3♥: answers Stayman, you have four hearts." };
        if (len[3] >= 4) return { call: bid(3, 3), why: "Bid 3♠: answers Stayman, you have four spades." };
        return { call: bid(3, 1), why: "Bid 3♦: answers Stayman, no four-card major." };
      }
      if (r.level === 3 && (r.strain === 1 || r.strain === 2)) return { call: bid(3, r.strain + 1), why: "Bid 3" + SS(r.strain + 1) + ": completes partner's transfer." };
      return place(v, f, [false, false]);
    }
    if (o.level !== 1) return place(v, f, [false, false]);
    // 1-suit openings
    if (r.strain === s && r.level === 2) {
      if (tp >= 19 || (tp >= 18 && isMajor(s))) return isMajor(s) ? { call: bid(4, s), why: "Bid 4" + SS(s) + ". Partner's raise shows 6 to 10; your " + pts(hp) + " makes game likely." } : { call: bid(3, 4), why: "Bid 3NT. Partner's raise shows 6 to 10 and you have " + pts(hp) + "." };
      if (tp >= 16) return { call: bid(3, s), why: "Bid 3" + SS(s) + ", inviting game. You have " + pts(hp) + "; partner goes on with the top of their 6 to 10." };
      return { call: PASS, why: "Pass. Partner's raise shows 6 to 10 and you have a minimum (" + pts(hp) + "): game is unlikely." };
    }
    if (r.strain === s && r.level === 3) {
      if (tp >= 14) return isMajor(s) ? { call: bid(4, s), why: "Bid 4" + SS(s) + ". Partner's limit raise shows 11 or 12, and your " + pts(hp) + " is more than a bare minimum." } : { call: bid(3, 4), why: "Bid 3NT. Partner showed 11 or 12 with support." };
      return { call: PASS, why: "Pass. Partner's limit raise shows 11 or 12; with a minimum you stop." };
    }
    if (r.strain === s && r.level >= 4) return { call: PASS, why: "Pass. Partner has bid game." };
    if (r.strain === 4) {
      if (r.level === 1) {
        if (len[s] >= 6) return { call: bid(tp >= 17 ? 3 : 2, s), why: "Rebid your " + shape(f, s) + (tp >= 17 ? " with a jump: you have extra points." : ".") };
        const second = [0, 1, 2, 3].find(x => x !== s && len[x] >= 4 && (x < s || tp >= 16));
        if (second !== undefined && !bal) return { call: bid(2, second), why: "Bid 2" + SS(second) + ": shows a second suit, " + shape(f, second) + "." };
        if (hp >= 18) return { call: bid(hp >= 19 ? 3 : 2, 4), why: "Bid " + (hp >= 19 ? "3NT" : "2NT") + ". You have " + pts(hp) + "; partner has 6 to 10." };
        return { call: PASS, why: "Pass. Partner's 1NT shows 6 to 10; with " + pts(hp) + " game is unlikely." };
      }
      if (r.level === 2) {
        if (isMajor(s) && len[s] >= 6) return { call: bid(hp >= 15 ? 4 : 3, s), why: "Bid " + (hp >= 15 ? 4 : 3) + SS(s) + ": you have " + shape(f, s) + " and partner is balanced with 13 to 15. Game is on." };
        if (hp + 14 >= 33) return { call: bid(6, 4), why: "Bid 6NT: your " + pts(hp) + " plus partner's 13 to 15 makes 33." };
        return { call: bid(3, 4), why: "Bid 3NT. Partner shows 13 to 15, so together you have game." };
      }
      if (r.level === 3) {
        if (isMajor(s) && len[s] >= 6) return { call: bid(4, s), why: "Bid 4" + SS(s) + ": with " + shape(f, s) + " a trump contract plays better." };
        if (hp + 16 >= 33) return { call: bid(6, 4), why: "Bid 6NT: together you have about 33 points." };
        return { call: PASS, why: "Pass. Partner has bid game." };
      }
    }
    // partner bid a new suit (forcing)
    const rs = r.strain;
    if (r.level === 1) {
      if (isMajor(rs) && len[rs] >= 4) {
        const sp = hp + shortPts(f, rs);
        if (sp >= 19) return { call: bid(4, rs), why: "Bid 4" + SS(rs) + ". You have four " + SN(rs) + " to go with partner's, and " + sp + " points counting shortness: game." };
        if (sp >= 16) return { call: bid(3, rs), why: "Jump to 3" + SS(rs) + ". Four-card support and " + sp + " points counting shortness: invites game." };
        return { call: bid(2, rs), why: "Raise to 2" + SS(rs) + ". You have four " + SN(rs) + " to go with partner's: an eight-card fit. Shows a minimum opening." };
      }
      if (len[s] >= 6 && !(len[3] >= 4 && rs < 3 && s < 3)) return { call: bid(tp >= 17 ? 3 : 2, s), why: (tp >= 17 ? "Jump to 3" : "Rebid 2") + SS(s) + ". You have " + shape(f, s) + (tp >= 17 ? " and " + pts(hp) + ": extra values." : " and a minimum opening.") };
      const oneUp = [0, 1, 2, 3].filter(x => x > rs && x !== s && len[x] >= 4);
      if (oneUp.length && !bal) { const x = oneUp[0]; return { call: bid(1, x), why: "Bid 1" + SS(x) + ". You have " + shape(f, x) + "; show it at the 1 level, partner may have four too." }; }
      if (oneUp.length && bal && hp <= 14) { const x = oneUp[0]; if (isMajor(x)) return { call: bid(1, x), why: "Bid 1" + SS(x) + ". Show your four " + SN(x) + " before no trumps: partner may have four too." }; }
      if (bal && hp <= 14) return { call: bid(1, 4), why: "Bid 1NT. A balanced hand with 12 to 14 points." };
      if (bal && hp >= 18) return { call: bid(2, 4), why: "Jump to 2NT. A balanced hand with 18 or 19 points." };
      const lower = [0, 1, 2, 3].filter(x => x < s && x !== rs && len[x] >= 4);
      if (lower.length) { const x = lower[lower.length - 1]; return { call: bid(2, x), why: "Bid 2" + SS(x) + ". A second suit, " + shape(f, x) + ", lower-ranking than your first, so no extra points are promised." }; }
      if (len[rs] >= 3 && !isMajor(rs)) return { call: bid(2, rs), why: "Raise partner to 2" + SS(rs) + "." };
      const higher = [0, 1, 2, 3].filter(x => x > s && x !== rs && len[x] >= 4);
      if (higher.length && hp >= 16) { const x = higher[0]; return { call: bid(2, x), why: "Bid 2" + SS(x) + ", a reverse. A second suit higher than your first shows 16 or more points." }; }
      if (len[s] >= 5) return { call: bid(2, s), why: "Rebid 2" + SS(s) + ". You have " + shape(f, s) + " and nothing else to show." };
      return { call: bid(1, 4), why: "Bid 1NT: a minimum opening with nothing else to show." };
    }
    // two-level new suit by partner (11+)
    if (r.level === 2 && rs < 4) {
      if (len[rs] >= (isMajor(rs) ? 3 : 4)) return isMajor(rs) && hp >= 15 ? { call: bid(4, rs), why: "Bid 4" + SS(rs) + ": you have support and extra values." } : { call: bid(3, rs), why: "Raise to 3" + SS(rs) + ". You have support for partner's " + SN(rs) + "." };
      if (len[s] >= 6) return { call: bid(hp >= 16 ? 3 : 2, s), why: "Rebid your " + shape(f, s) + "." };
      const lower = [0, 1, 2, 3].filter(x => x < s && x > rs && len[x] >= 4);
      if (lower.length) { const x = lower[0]; return { call: bid(2, x), why: "Bid 2" + SS(x) + ": a second suit, " + shape(f, x) + "." }; }
      if (bal) return { call: bid(hp >= 15 ? 3 : 2, 4), why: "Bid " + (hp >= 15 ? "3NT" : "2NT") + ": a balanced hand." };
      if (len[s] >= 5) return { call: bid(2, s), why: "Rebid 2" + SS(s) + ": nothing else to show." };
      return { call: bid(2, 4), why: "Bid 2NT." };
    }
    return place(v, f, [false, false]);
  }

  function ntResponderRebid(v, f) {
    const mine = bidsOf(v.mine)[0], ans = bidsOf(v.pard)[1];
    if (!ans) return null;
    const { hp, len } = f;
    if (v.openingCall.level === 2) {
      if (mine.level === 3 && mine.strain === 0) {
        const fit = isMajor(ans.strain) && ans.level === 3 && len[ans.strain] >= 4 ? ans.strain : -1;
        if (fit >= 0) return hp >= 12 ? { call: bid(6, fit), why: "Bid 6" + SS(fit) + ": a major fit and slam values." } : { call: bid(4, fit), why: "Bid 4" + SS(fit) + ". Partner has four " + SN(fit) + " too: game in the eight-card fit." };
        return { call: bid(3, 4), why: "Bid 3NT. No major fit; partner's 20 or 21 plus your points make game." };
      }
      if (mine.level === 3 && (mine.strain === 1 || mine.strain === 2)) {
        const M = mine.strain + 1;
        if (hp <= 3) return { call: PASS, why: "Pass. You only wanted to play in " + SN(M) + "." };
        return len[M] >= 6 ? { call: bid(4, M), why: "Bid 4" + SS(M) + ": game with six or more " + SN(M) + "." } : { call: bid(3, 4), why: "Bid 3NT: game with five " + SN(M) + ". Partner picks 3NT or 4" + SS(M) + "." };
      }
      return null;
    }
    if (mine.level === 2 && mine.strain === 0) {
      const fit = ans.level === 2 && isMajor(ans.strain) && len[ans.strain] >= 4 ? ans.strain : -1;
      if (fit >= 0 && hp >= 18) return { call: bid(6, fit), why: "Bid 6" + SS(fit) + ". A four-four fit in " + SN(fit) + " and " + pts(hp) + " opposite 15 to 17: slam." };
      if (fit < 0 && hp >= 18) return { call: bid(6, 4), why: "Bid 6NT. No major fit, but " + pts(hp) + " opposite 15 to 17 is enough for slam." };
      if (fit >= 0) return hp >= 10 ? { call: bid(4, fit), why: "Bid 4" + SS(fit) + ". Partner has four " + SN(fit) + " too: an eight-card fit and enough points for game." } : { call: bid(3, fit), why: "Bid 3" + SS(fit) + ", inviting game in your " + SN(fit) + " fit with 8 or 9 points." };
      return hp >= 10 ? { call: bid(3, 4), why: "Bid 3NT. No major fit, but you have enough for game." } : { call: bid(2, 4), why: "Bid 2NT, inviting game with 8 or 9 points and no major fit." };
    }
    if (mine.level === 2 && (mine.strain === 1 || mine.strain === 2)) {
      const M = mine.strain + 1;
      if (hp <= 7) return { call: PASS, why: "Pass. You transferred to play in " + SN(M) + "; with " + pts(hp) + " this is high enough." };
      if (hp <= 9) return len[M] >= 6 ? { call: bid(3, M), why: "Bid 3" + SS(M) + ": invites game with six or more " + SN(M) + "." } : { call: bid(2, 4), why: "Bid 2NT: invites game and shows exactly five " + SN(M) + "." };
      if (hp <= 17) return len[M] >= 6 ? { call: bid(4, M), why: "Bid 4" + SS(M) + ": game with six or more " + SN(M) + "." } : { call: bid(3, 4), why: "Bid 3NT: game values with five " + SN(M) + ". Partner picks 3NT or 4" + SS(M) + "." };
      if (hp >= 18) return { call: bid(6, len[M] >= 6 ? M : 4), why: "Bid a slam: your " + pts(hp) + " plus partner's 15 to 17 make 33 or more." };
      return len[M] >= 6 ? { call: bid(4, M), why: "Bid 4" + SS(M) + ": game with six or more " + SN(M) + "." } : { call: bid(3, 4), why: "Bid 3NT: game values with five " + SN(M) + ". Partner picks 3NT or 4" + SS(M) + "." };
    }
    return null;
  }

  function ntOpenerThird(v, f) {
    const [r1, r2] = bidsOf(v.pard);
    const mine = bidsOf(v.mine);
    const { hp, len } = f;
    if (!r2) return null;
    if (v.openingCall.level === 2) {
      if (r1.level === 3 && (r1.strain === 1 || r1.strain === 2) && r2.strain === 4 && r2.level === 3) {
        const M = r1.strain + 1;
        return len[M] >= 3 ? { call: bid(4, M), why: "Bid 4" + SS(M) + ". Partner has five " + SN(M) + " and you have three: an eight-card fit." } : { call: PASS, why: "Pass. Only two " + SN(M) + ", so 3NT is the better game." };
      }
      if (r1.level === 3 && r1.strain === 0 && r2.strain === 4 && r2.level === 3 && mine[1] && mine[1].strain === 2 && len[3] >= 4) return { call: bid(4, 3), why: "Bid 4♠. Partner's Stayman means they hold four spades, and you have four too." };
      return { call: PASS, why: "Pass. Partner has chosen the contract." };
    }
    if (r1.level === 2 && (r1.strain === 1 || r1.strain === 2)) {
      const M = r1.strain + 1;
      if (r2.strain === 4 && r2.level === 2) {
        if (len[M] >= 3) return hp >= 16 ? { call: bid(4, M), why: "Bid 4" + SS(M) + ": three-card support for partner's five and a maximum." } : { call: bid(3, M), why: "Bid 3" + SS(M) + ": three-card support, but a minimum." };
        return hp >= 16 ? { call: bid(3, 4), why: "Bid 3NT: a maximum without a fit." } : { call: PASS, why: "Pass: a minimum without a fit." };
      }
      if (r2.strain === 4 && r2.level === 3) return len[M] >= 3 ? { call: bid(4, M), why: "Bid 4" + SS(M) + ". Partner has five " + SN(M) + " and you have three: an eight-card fit." } : { call: PASS, why: "Pass. Only two " + SN(M) + ", so 3NT is the better game." };
      if (r2.strain === M && r2.level === 3) return hp >= 16 || len[M] >= 3 && hp >= 16 ? { call: bid(4, M), why: "Bid 4" + SS(M) + ": accept the invitation with a maximum." } : { call: PASS, why: "Pass: decline the invitation with a minimum." };
    }
    if (r1.level === 2 && r1.strain === 0) {
      const myAns = mine[1];
      if (r2.strain === 4) {
        // partner has a major we did not show: maybe the other one
        const other = myAns.strain === 2 && len[3] >= 4 ? 3 : -1;
        if (r2.level === 2) {
          if (other >= 0) return { call: bid(hp >= 16 ? 4 : 3, 3), why: "Partner's Stayman means they hold four spades (not hearts), and you have four spades too." };
          return hp >= 16 ? { call: bid(3, 4), why: "Bid 3NT: accept the invitation with a maximum." } : { call: PASS, why: "Pass: decline the invitation with a minimum." };
        }
        if (r2.level === 3) {
          if (other >= 0) return { call: bid(4, 3), why: "Bid 4♠. Partner's Stayman means they hold four spades, and you have four too." };
          return { call: PASS, why: "Pass. Partner chose 3NT." };
        }
      }
      if (r2.level === 3 && isMajor(r2.strain)) return hp >= 16 ? { call: bid(4, r2.strain), why: "Bid 4" + SS(r2.strain) + ": accept the invitation with a maximum." } : { call: PASS, why: "Pass: decline the invitation with a minimum." };
    }
    return null;
  }

  // Opponents opened: overcall, double or pass
  function overcall(v, f) {
    const { hp, len, bal } = f;
    const lb = v.st.lastBid;
    const their = v.bids.filter(h => sideOf(h.seat) !== v.side).map(h => h.call.strain);
    const os = v.openingCall.strain;
    const balancing = v.calls.length >= 3 && v.st.passesInRow === 2 && v.st.lastBidder === nextSeat(v.seat);   // the bid will be passed out if I pass
    const adj = balancing ? 3 : 0;
    if (lb.level >= 3 && hp < 14) return { call: PASS, why: "Pass. The opponents' high bid makes it risky to come in with " + pts(hp) + "." };
    // 1NT overcall
    if (os < 4 && lb.level === 1 && bal && hp >= 15 - adj && hp <= 18 && stopper(f, os)) return { call: bid(1, 4), why: "Bid 1NT. You have " + pts(hp) + ", a balanced hand and a stopper in " + SN(os) + " (a card that will win a trick in their suit)." };
    // suit overcall
    let best = -1;
    for (let s = 3; s >= 0; s--) {
      if (their.includes(s) || len[s] < 5) continue;
      if (best < 0 || len[s] > len[best]) best = s;
    }
    if (best >= 0) {
      const L = cheapest(v, best);
      const need = L === 1 ? 8 - adj : L === 2 ? 11 - adj : 13;
      const good = honors(f.hand, best) >= 2 || len[best] >= 6;
      if (hp >= need && hp <= 17 && L <= 3 && good) return { call: bid(L, best), why: "Overcall " + L + SS(best) + ". You have " + shape(f, best) + " and " + pts(hp) + ". An overcall competes for the contract and suggests a good lead to partner." };
    }
    // takeout double
    const unbid = [0, 1, 2, 3].filter(s => !their.includes(s));
    const shortTheirs = their.every(s => len[s] <= 2);
    const supportOthers = unbid.every(s => len[s] >= 3);
    if (lb.level <= 3 && os < 4 && ((hp >= 12 - adj && shortTheirs && supportOthers) || hp >= 17)) return { call: DBL, why: "Double, for takeout. You have " + pts(hp) + (shortTheirs ? ", few " + SN(os) + " and support for the other suits" : " and a strong hand") + ". It asks partner to choose a suit." };
    if (os === 4 && hp >= 16) return { call: DBL, why: "Double. You have " + pts(hp) + ", more than the 1NT opener: a penalty double." };
    if (best >= 0 && hp >= 18) return { call: DBL, why: "Double, planning to bid your " + SN(best) + " next: you have a strong hand (" + pts(hp) + ")." };
    return { call: PASS, why: "Pass. You have " + pts(hp) + (best < 0 ? " and no five-card suit to overcall in" : "") + "." };
  }

  // Partner overcalled or doubled; first bid of the advancer
  function advance(v, f) {
    const { hp, len, bal } = f;
    const lp = v.lastPard;
    const their = v.bids.filter(h => sideOf(h.seat) !== v.side).map(h => h.call.strain);
    const os = v.openingCall.strain;
    const rhoActed = v.rho && v.rho.call.t !== "pass";
    if (lp.t === "x") {
      if (rhoActed && hp < 6) return { call: PASS, why: "Pass. The opponent's bid takes away the need to answer, and you have only " + pts(hp) + "." };
      const unbid = [0, 1, 2, 3].filter(s => !their.includes(s));
      let best = unbid[0];
      for (const s of unbid) if (len[s] > len[best] || (len[s] === len[best] && isMajor(s) && !isMajor(best)) || (len[s] === len[best] && s > best && isMajor(s) === isMajor(best))) best = s;
      if (bal && os < 4 && stopper(f, os) && len[best] < 4 + (isMajor(best) ? 0 : 1) && hp >= 6) {
        const L = cheapest(v, 4) + (hp >= 13 ? 2 : hp >= 11 ? 1 : 0);
        if (L <= 3) return { call: bid(L, 4), why: "Bid " + L + "NT. Partner's double asks you to pick a suit; with a stopper in " + SN(os) + " and a balanced hand, no trumps is best." };
      }
      const ch = cheapest(v, best);
      if (hp >= 12 && isMajor(best) && len[best] >= 4) return { call: bid(Math.max(4, ch), best), why: "Bid 4" + SS(best) + ". Partner's double shows opening values and support; with " + pts(hp) + " and " + shape(f, best) + " you have game." };
      if (hp >= 9 && ch + 1 <= 4) return { call: bid(ch + 1, best), why: "Jump to " + (ch + 1) + SS(best) + ". Partner asked you to pick a suit; the jump shows 9 to 11 points." };
      return { call: bid(ch, best), why: "Bid " + ch + SS(best) + ". Partner's double asks you to pick a suit, even with few points. " + shape(f, best)[0].toUpperCase() + shape(f, best).slice(1) + " is your best." };
    }
    if (lp.t === "bid" && lp.strain < 4) {
      const ps = lp.strain;
      if (len[ps] >= 3) {
        const sp = hp + shortPts(f, ps);
        const ch = cheapest(v, ps);
        if (sp >= 15 && isMajor(ps)) return { call: bid(Math.max(4, ch), ps), why: "Bid game in partner's " + SN(ps) + ". You have support and " + sp + " points counting shortness; an overcall shows about 8 to 16." };
        if (sp >= 11 && ch + 1 <= 3) return { call: bid(ch + 1, ps), why: "Jump raise to " + (ch + 1) + SS(ps) + ": support and about 11 to 14 points. Partner bids game with a good overcall." };
        if (sp >= 6 && ch <= 3) return { call: bid(ch, ps), why: "Raise to " + ch + SS(ps) + ". You have " + NUM[len[ps]] + " " + SN(ps) + " to support partner's overcall." };
      }
      if (os < 4 && stopper(f, os) && hp >= 8 && bal) {
        const L = hp >= 15 ? 3 : hp >= 12 ? 2 : 1;
        if (L >= cheapest(v, 4)) return { call: bid(L, 4), why: "Bid " + L + "NT. You have " + pts(hp) + " and a stopper in " + SN(os) + "." };
      }
      for (let s = 3; s >= 0; s--) {
        if (s === ps || their.includes(s) || len[s] < 5 || hp < 8) continue;
        const ch = cheapest(v, s);
        if (ch <= 2) return { call: bid(ch, s), why: "Bid " + ch + SS(s) + ". You have " + shape(f, s) + " and " + pts(hp) + "." };
      }
    }
    return { call: PASS, why: "Pass. Nothing useful to add with " + pts(hp) + "." };
  }

  // Partner opened, the opponents came in
  function compete(v, f) {
    const { hp, len, bal } = f;
    const o = v.openingCall, os = o.strain;
    const rho = v.rho ? v.rho.call : null;
    const theirStrains = v.bids.filter(h => sideOf(h.seat) !== v.side).map(h => h.call.strain);
    if (os === 4) {
      // over interference after 1NT: natural, simple
      if (rho && rho.t === "x") return respond1NT(v, f);
      const s = [3, 2, 1, 0].find(x => len[x] >= 5 && !theirStrains.includes(x) && cheapest(v, x) <= 2);
      if (s !== undefined && hp >= 5) return { call: bid(cheapest(v, s), s), why: "Bid " + cheapest(v, s) + SS(s) + ": your long " + SN(s) + " (" + NUM[len[s]] + "). Not a transfer once the opponents bid." };
      if (hp >= 10 && bal && theirStrains.every(x => x === 4 || stopper(f, x)) && cheapest(v, 4) <= 3) return { call: bid(3, 4), why: "Bid 3NT: you have " + pts(hp) + " and stoppers in their suit." };
      if (hp >= 8 && v.st.lastBid.level <= 2) return { call: DBL, why: "Double: you have " + pts(hp) + "; the opponents are in trouble." };
      return { call: PASS, why: "Pass." };
    }
    if (o.level >= 2) return place(v, f, [false, false]);
    if (hp < 6) return { call: PASS, why: "Pass. You have " + pts(hp) + "." };
    const sup = len[os], major = isMajor(os);
    if (rho && rho.t === "x") {
      if (hp >= 10 && sup < 3) return { call: RDBL, why: "Redouble. You have " + pts(hp) + ": your side has most of the points, and the opponents may be in trouble." };
      return respond(v, f);
    }
    if ((major && sup >= 3) || (!major && sup >= 5)) {
      const sp = hp + shortPts(f, os);
      const ch = cheapest(v, os);
      if (sp >= 13 && major) return { call: bid(Math.max(4, ch), os), why: "Bid game in partner's " + SN(os) + ". You have support and " + sp + " points counting shortness." };
      if (sp >= 10 && ch + 1 <= 3) return { call: bid(ch + 1, os), why: "Jump raise to " + (ch + 1) + SS(os) + ": support and about 11 points." };
      if (ch <= 3) return { call: bid(ch, os), why: "Raise to " + ch + SS(os) + ". You have " + NUM[sup] + " " + SN(os) + ": compete for the contract." };
    }
    const lb = v.st.lastBid;
    for (let s = 3; s >= 0; s--) {
      if (s === os || theirStrains.includes(s) || len[s] < 5) continue;
      const ch = cheapest(v, s);
      if ((ch === 1 && hp >= 6) || (ch === 2 && hp >= 10)) return { call: bid(ch, s), why: "Bid " + ch + SS(s) + ". You have " + shape(f, s) + " and " + pts(hp) + "." };
    }
    const unbidMajors = [2, 3].filter(s => s !== os && !theirStrains.includes(s));
    if (lb.level <= 2 && hp >= (lb.level === 1 ? 6 : 8) && unbidMajors.length && unbidMajors.some(s => len[s] >= 4)) return { call: DBL, why: "Double, a negative double. You have " + pts(hp) + " and four " + SN(unbidMajors.find(s => len[s] >= 4)) + ". It is not for penalties; it shows the unbid major." };
    const their = theirStrains[theirStrains.length - 1];
    if (their < 4 && stopper(f, their) && hp >= 8) {
      const L = hp >= 13 ? 3 : hp >= 11 ? 2 : 1;
      if (L >= cheapest(v, 4)) return { call: bid(L, 4), why: "Bid " + L + "NT. A stopper in their " + SN(their) + " and " + pts(hp) + "." };
    }
    if (sup >= 3 && cheapest(v, os) <= 2) return { call: bid(cheapest(v, os), os), why: "Bid " + cheapest(v, os) + SS(os) + ": support for partner." };
    return { call: PASS, why: "Pass. Nothing clear to bid over the opponents' interference with " + pts(hp) + "." };
  }

  // After the first round: add up points with what partner has shown and pick a contract.
  function place(v, f, vul) {
    const seat = v.seat, p = partner(seat);
    const P = shownBy(v.dealer, v.calls, p);
    const { hp, len, bal } = f;
    const lb = v.st.lastBid;
    const ourLast = lb && sideOf(v.st.lastBidder) === v.side;
    // a forcing bid from partner that the opponents did not take over
    const pardLastIdx = v.pard.length ? v.pard[v.pard.length - 1].i : -1;
    let forced = false;
    if (v.lastPard && v.lastPard.t === "bid" && v.rho && v.rho.call.t === "pass" && pardLastIdx >= 0) {
      const m = meaning(v.dealer, v.calls.slice(0, pardLastIdx), v.lastPard);
      forced = !!m.forcing;
    }
    // trump fits
    let fit = -1, fitLen = 0;
    for (const s of [3, 2, 1, 0]) {
      const c = len[s] + P.len[s];
      if (P.len[s] >= 3 && c >= 8 && (c > fitLen || (c === fitLen && isMajor(s) && !isMajor(fit)))) { fit = s; fitLen = c; }
    }
    const majorFit = fit >= 2 ? fit : -1;
    const pardSuits = bidsOf(v.pard).map(b => b.strain).filter(x => x < 4);
    const est = P.hcp[0] + Math.min(3, (P.hcp[1] - P.hcp[0]) / 2);
    const myS = hp + (fit >= 0 ? shortPts(f, fit, pardSuits) : lenPts(f)), myN = hp + Math.min(lenPts(f), 2);
    const loS = myS + P.hcp[0], hiS = myS + P.hcp[1], midS = myS + est;
    const loN = myN + P.hcp[0], hiN = myN + P.hcp[1], midN = myN + est;
    const theirStrains = v.bids.filter(h => sideOf(h.seat) !== v.side).map(h => h.call.strain);
    const stopsAll = theirStrains.every(s => s === 4 || stopper(f, s) || P.len[s] >= 4);
    let target = null, kind = "part", mid = midN;
    if (majorFit >= 0 && (midS >= 34 || loS >= 33)) { target = bid(6, majorFit); kind = "slam"; mid = midS; }
    else if (hp + est >= 33 || hp + P.hcp[0] >= 33) { target = bid(6, stopsAll || fit < 0 ? 4 : fit); kind = "slam"; mid = hp + est; }
    else if (majorFit >= 0 && (midS >= 25 || loS >= 25)) { target = bid(4, majorFit); kind = "game"; mid = midS; }
    else if (stopsAll && (midN >= 25 || loN >= 25)) { target = bid(3, 4); kind = "game"; }
    else if (fit >= 0 && midS >= 28) { target = bid(5, fit); kind = "game"; mid = midS; }
    else if (midN >= 26) { target = bid(3, 4); kind = "game"; }
    else if (majorFit >= 0 && midS >= 23 && hiS >= 25) { target = bid(3, majorFit); kind = "invite"; mid = midS; }
    else if (stopsAll && midN >= 23 && hiN >= 25) { target = bid(2, 4); kind = "invite"; }
    else if (fit >= 0 && midS >= 25 && hiS >= 28) { target = bid(4, fit); kind = "invite"; mid = midS; }
    const myPts = myS;
    if (ourLast && v.st.lastBidder === p && isGame(lb) && (kind !== "slam" || lb.level >= 6)) return { call: PASS, why: "Pass. Partner has bid " + (lb.level >= 6 ? "a slam, " : "game, ") + bidText(lb) + "." };
    const cur = lb ? bidIndex(lb) : -1;
    if (kind !== "part") {
      const t = bid(target.level, target.strain);
      // already there?
      if (ourLast && lb.strain === target.strain && lb.level >= target.level) return { call: PASS, why: "Pass. Your side has reached " + bidText(lb) + ", the right level with about " + Math.round(mid) + " points together." };
      if (ourLast && kind === "invite" && lb.level >= target.level) return { call: PASS, why: "Pass. Together you have about " + Math.round(mid) + " points: not quite enough for game." };
      if (ourLast && kind === "game" && lb.level >= 3 && lb.strain === 4 && majorFit < 0) return { call: PASS, why: "Pass. 3NT is game." };
      if (ourLast && kind === "game" && isMajor(lb.strain) && lb.level >= 4) return { call: PASS, why: "Pass. Your side is in game." };
      if (bidIndex(t) > cur) return { call: t, why: explainTarget(kind, t, mid, fit, fitLen, P) };
      // the opponents are higher than where we wanted to be
      if (lb && !ourLast && (loN >= 25 || (loN >= 23 && lb.level >= 3)) && lb.level >= 2 && len[lb.strain === 4 ? f.longest : lb.strain] >= (lb.strain === 4 ? 0 : 3) && v.st.doubled === 0) return { call: DBL, why: "Double, for penalties. Your side has about " + Math.round(mid) + " points; the opponents have overbid." };
      if (fit >= 0 && lb && !ourLast) {
        const ch = cheapest(v, fit);
        if (ch <= fitLen - 6 + (kind === "game" ? 1 : 0)) return { call: bid(ch, fit), why: "Bid " + ch + SS(fit) + ": compete with your " + fitLen + "-card fit." };
      }
      return { call: PASS, why: "Pass." };
    }
    // part-score: stop as low as possible in a sensible strain
    if (forced) {
      if (fit >= 0) { const ch = cheapest(v, fit); return { call: bid(ch, fit), why: "Bid " + ch + SS(fit) + ". Partner's bid asks you to keep going; you have a fit in " + SN(fit) + "." }; }
      const ownLong = [3, 2, 1, 0].find(s => len[s] >= 6 && cheapest(v, s) <= 3);
      if (ownLong !== undefined) return { call: bid(cheapest(v, ownLong), ownLong), why: "Rebid your " + shape(f, ownLong) + ". Partner's bid is forcing." };
      if (cheapest(v, 4) <= 3) return { call: bid(cheapest(v, 4), 4), why: "Bid " + cheapest(v, 4) + "NT. Partner's bid is forcing and you have nothing else to show." };
    }
    if (ourLast) {
      if (lb.strain === fit || lb.strain === 4 || fit < 0) {
        // maybe show a long suit of our own when partner is in no trumps with a weak hand
        if (lb.strain === 4 && lb.level <= 2) {
          const s = [3, 2].find(x => len[x] >= 6 && cheapest(v, x) <= 3);
          if (s !== undefined && v.st.lastBidder === p) return { call: bid(cheapest(v, s), s), why: "Bid " + cheapest(v, s) + SS(s) + ": with " + shape(f, s) + " a trump contract plays better." };
        }
        if (fit < 0 && v.st.lastBidder === p && lb.strain < 4 && len[lb.strain] <= 1) {
          const mySuit = [3, 2, 1, 0].find(x => len[x] >= 6 && x !== lb.strain && cheapest(v, x) <= 3 && bidsOf(v.mine).some(b => b.strain === x));
          if (mySuit !== undefined) return { call: bid(cheapest(v, mySuit), mySuit), why: "Rebid your " + shape(f, mySuit) + ": you are short in partner's suit." };
        }
        return { call: PASS, why: "Pass. Together you have about " + Math.round(mid) + " points, not enough for game; " + bidText(lb) + " is a good place to stop." };
      }
      if (fit >= 0) {
        const ch = cheapest(v, fit);
        if (ch <= 3) return { call: bid(ch, fit), why: "Bid " + ch + SS(fit) + ": you prefer " + SN(fit) + ", where your side has " + fitLen + " cards." };
      }
      return { call: PASS, why: "Pass. Together you have about " + Math.round(mid) + " points: stop low." };
    }
    // the opponents have the last bid: compete with a fit (law of total tricks), else pass
    if (fit >= 0 && lb) {
      const ch = cheapest(v, fit);
      if (ch <= Math.min(3, fitLen - 6) && myPts >= 6) return { call: bid(ch, fit), why: "Bid " + ch + SS(fit) + ". Your side has " + fitLen + " " + SN(fit) + ": with a fit that long it pays to compete to the " + ch + " level." };
    }
    if (lb && !ourLast && lb.level >= 3 && loN >= 24 && v.st.doubled === 0 && lb.strain < 4 && len[lb.strain] >= 3) return { call: DBL, why: "Double, for penalties: your side has most of the points and you hold some of their trumps." };
    return { call: PASS, why: "Pass. Together you have about " + Math.round(mid) + " points." };
  }
  function bidText(b) { return b.level + STRAIN_SYM[b.strain]; }
  function isGame(b) { return b && ((b.strain === 4 && b.level >= 3) || (b.strain >= 2 && b.strain < 4 && b.level >= 4) || b.level >= 5); }
  function explainTarget(kind, t, mid, fit, fitLen, P) {
    const total = "Together you have about " + Math.round(mid) + " points";
    const fitTxt = fit >= 0 && t.strain === fit ? " and " + fitLen + " " + SN(fit) + " between you" : "";
    if (kind === "slam") return "Bid " + bidText(t) + ". " + total + fitTxt + ": about 33 is enough for a small slam (12 tricks).";
    if (kind === "game") return "Bid " + bidText(t) + ". " + total + fitTxt + ": about 25 is enough for game.";
    return "Bid " + bidText(t) + ", inviting game. " + total + fitTxt + "; partner goes on with a little extra.";
  }

  const api = { choose, meaning, shownBy, features, stopper, debug: false };
  root.BridgeBidding = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
