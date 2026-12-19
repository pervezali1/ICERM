// Card play for the computer seats and for the "Suggest a card" hint.
// Early in the deal it follows the classic rules (lead top of a sequence, second hand low, third hand high,
// draw trumps, finesse, cash winners). Near the end it samples the hidden cards many times and solves each
// layout exactly with the double-dummy solver, then plays the card that takes the most tricks on average.
(function (root) {
  "use strict";
  const E = root.BridgeEngine || (typeof require !== "undefined" ? require("./engine.js") : null);
  const S = root.BridgeSolver || (typeof require !== "undefined" ? require("./solver.js") : null);
  const { suitOf, rankOf, partner, sideOf, legalPlays, trickWinner, SUIT_NAME, SUIT_ONE, cardName, RANKS } = E;

  // How well a computer player plays. The rules are the same at every level; the levels differ in how early
  // the Monte Carlo search takes over (cards left in each hand), how long it may think, and how often a weaker
  // player slips (plays another card of the same suit, or any card when leading). See docs/AI_DESIGN.md.
  const LEVELS = {
    beginner:     { label: "Beginner",     mc: 0, mcDecl: 0, samples: 1,   ms: 0,    nodes: 0,       slip: 0.4 },
    intermediate: { label: "Intermediate", mc: 4, mcDecl: 4, samples: 1,   ms: 600,  nodes: 400000,  slip: 0.05 },
    advanced:     { label: "Advanced",     mc: 6, mcDecl: 7, samples: 1,   ms: 900,  nodes: 400000,  slip: 0 },
    expert:       { label: "Expert",       mc: 8, mcDecl: 9, samples: 1.5, ms: 1500, nodes: 2000000, slip: 0 }
  };
  const solvers = {};
  const solverFor = n => solvers[n] || (solvers[n] = S.makeSolver(n));
  const NAMES = ["two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king", "ace"];

  // g: { hands[4] (cards left), trump (0..4), declarer, tricks: [{ leader, cards: [{seat, card}], winner }],
  //      trick: [{seat, card}], leader (of the current trick), need (tricks the declarer needs), won: [ns, ew],
  //      shown: optional [4] of { len[4] } from the auction }
  function info(g, seat) {
    const dummy = partner(g.declarer);
    const me = seat === dummy ? g.declarer : seat;            // declarer plays dummy's cards
    const leadMade = g.tricks.length > 0 || g.trick.length > 0;
    const known = [me];
    if (leadMade) known.push(dummy);
    if (me === dummy) known.push(g.declarer);
    const played = new Set();
    for (const t of g.tricks) for (const p of t.cards) played.add(p.card);
    for (const p of g.trick) played.add(p.card);
    const visible = new Set();
    for (const s of known) for (const c of g.hands[s]) visible.add(c);
    const unseen = [];
    for (let c = 0; c < 52; c++) if (!played.has(c) && !visible.has(c)) unseen.push(c);
    // voids shown during the play
    const voids = [[], [], [], []].map(() => [false, false, false, false]);
    const all = g.tricks.map(t => t.cards).concat(g.trick.length ? [g.trick] : []);
    for (const t of all) {
      const led = suitOf(t[0].card);
      for (const p of t.slice(1)) if (suitOf(p.card) !== led) voids[p.seat][led] = true;
    }
    const declSide = sideOf(g.declarer);
    return { seat, me, dummy, known, played, unseen, voids, declSide, isDecl: sideOf(seat) === declSide, leadMade };
  }

  // Unseen cards higher than card c in its suit
  function higherUnseen(I, c) {
    let n = 0;
    for (const u of I.unseen) if (suitOf(u) === suitOf(c) && rankOf(u) > rankOf(c)) n++;
    return n;
  }
  const isMaster = (I, c) => higherUnseen(I, c) === 0;
  function bySuit(cards, s) { return cards.filter(c => suitOf(c) === s).sort((a, b) => rankOf(b) - rankOf(a)); }
  function lowest(cards) { return cards.reduce((a, b) => rankOf(b) < rankOf(a) ? b : a); }
  function highest(cards) { return cards.reduce((a, b) => rankOf(b) > rankOf(a) ? b : a); }
  const cn = c => cardName(c);

  // ---------- What a player may see ----------
  // A computer player (or the Hint) gets a copy of the deal in which every hand it is not allowed to see is
  // replaced by a stand-in that only knows how many cards are left. Its own hand is visible; dummy is visible
  // after the opening lead; when it plays dummy's cards it sees declarer's hand (it is declarer). Reading a
  // hidden hand's cards fails loudly, so a test can prove that no decision peeks at cards it may not see.
  function hiddenHand(n) { return Object.freeze({ length: n, hidden: true }); }
  function visibleSeats(g, seat) {
    const dummy = partner(g.declarer);
    const me = seat === dummy ? g.declarer : seat;
    const leadMade = g.tricks.length > 0 || g.trick.length > 0;
    const known = new Set([me]);
    if (leadMade) known.add(dummy);
    return known;
  }
  function maskedView(g, seat) {
    const known = visibleSeats(g, seat);
    return Object.assign({}, g, { hands: g.hands.map((h, s) => known.has(s) ? h.slice() : hiddenHand(h.length)) });
  }

  // ---------- Main entry ----------
  // opts.rnd (optional): a seeded random function. With it the choice is repeatable: the random layouts and a
  // weaker player's slips come from it, and the clock is not looked at (every sample is solved). The computer
  // field (field.js) uses this so the same deal gives the same field results on every device.
  let det = null;
  function choose(gFull, seat, level, opts) {
    const g = maskedView(gFull, seat);
    const legalAll = legalPlays(gFull.hands[seat], gFull.trick);
    const L = LEVELS[level] || LEVELS.advanced;
    det = opts && typeof opts.rnd === "function" ? opts : null;
    try {
      return decide(g, seat, L);
    } catch (e) {
      if (api.debug) throw e;
      return { card: legalAll.reduce((a, b) => rankOf(b) < rankOf(a) ? b : a), why: "Play a low card." };
    } finally { det = null; }
  }
  function decide(g, seat, L) {
    L = L || LEVELS.advanced;
    const hand = g.hands[seat];
    const legal = legalPlays(hand, g.trick);
    if (legal.length === 1) return { card: legal[0], why: "Your only " + (g.trick.length && suitOf(legal[0]) === suitOf(g.trick[0].card) ? "card in " + SUIT_NAME[suitOf(legal[0])] + ": you must follow suit." : "card.") };
    const I = info(g, seat);
    // all legal cards equal (touching cards in one suit, nothing unseen between them)?
    const left = Math.max(...g.hands.map(h => h.length));
    if (I.leadMade && L.mc && (left <= L.mc || (left <= L.mcDecl && I.isDecl))) {
      const n = Math.round((left <= 4 ? 40 : left <= 6 ? 24 : left <= 7 ? 16 : 12) * L.samples);
      const r = monteCarlo(g, seat, I, legal, n, L);
      if (r) return r;
    }
    let r;
    if (!g.trick.length) r = I.isDecl ? declarerLead(g, seat, I) : (I.leadMade ? defenderLead(g, seat, I) : openingLead(g, seat, I));
    else r = follow(g, seat, I, legal);
    if (!r || !legal.includes(r.card)) r = { card: lowest(legal), why: "Play a low card." };
    return slip(r, legal, L);
  }

  // A weaker player sometimes plays another card than the rules say: one of the same suit if it has one.
  function slip(r, legal, L) {
    const rand = det ? det.rnd : api.random;
    if (!L.slip || legal.length < 2 || rand() >= L.slip) return r;
    const others = legal.filter(c => c !== r.card);
    const same = others.filter(c => suitOf(c) === suitOf(r.card));
    const pool = same.length ? same : others;
    return { card: pool[Math.floor(rand() * pool.length)], why: "A " + L.label.toLowerCase() + "'s slip: not the card the rules suggest.", slip: true };
  }

  // ---------- Sampling the hidden cards ----------
  function sample(g, I, rnd) {
    const hidden = [0, 1, 2, 3].filter(s => !I.known.includes(s));
    const need = hidden.map(s => g.hands[s].length);
    const shown = g.shown || null;
    for (let attempt = 0; attempt < 60; attempt++) {
      const useShown = attempt < 40 && shown;
      const cards = I.unseen.slice();
      for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
      const out = hidden.map(() => []);
      let okAll = true;
      // place cards whose suit one hidden seat is void in first
      cards.sort((a, b) => cantCount(a) - cantCount(b));
      function cantCount(c) { return -hidden.filter(s => I.voids[s][suitOf(c)]).length; }
      for (const c of cards) {
        const opts = hidden.map((s, i) => i).filter(i => out[i].length < need[i] && !I.voids[hidden[i]][suitOf(c)]);
        if (!opts.length) { okAll = false; break; }
        out[opts[Math.floor(rnd() * opts.length)]].push(c);
      }
      if (!okAll) continue;
      if (useShown) {
        // respect suit lengths shown in the bidding, counting cards already played
        let fits = true;
        hidden.forEach((s, i) => {
          const sh = shown[s]; if (!sh) return;
          for (let su = 0; su < 4; su++) {
            const playedBy = playedCount(g, s, su);
            if (sh.len[su] && out[i].filter(c => suitOf(c) === su).length + playedBy < Math.min(sh.len[su], 6) && !I.voids[s][su]) fits = false;
          }
        });
        if (!fits) continue;
      }
      const hands = [0, 1, 2, 3].map(s => I.known.includes(s) ? g.hands[s].slice() : out[hidden.indexOf(s)]);
      return hands;
    }
    return null;
  }
  function playedCount(g, seat, su) {
    let n = 0;
    for (const t of g.tricks) for (const p of t.cards) if (p.seat === seat && suitOf(p.card) === su) n++;
    for (const p of g.trick) if (p.seat === seat && suitOf(p.card) === su) n++;
    return n;
  }

  function monteCarlo(g, seat, I, legal, n, L) {
    L = L || LEVELS.advanced;
    const solver = solverFor(L.nodes);
    const rnd = det ? E.rng((det.rnd() * 4294967296) >>> 0) : E.rng((Date.now() ^ (g.tricks.length * 7919) ^ (legal[0] * 31)) >>> 0);
    // group equivalent legal cards (touching once played and unseen are considered)
    const cands = legal.slice();
    const sums = new Map(cands.map(c => [c, 0]));
    let used = 0;
    const t0 = Date.now();
    for (let k = 0; k < n; k++) {
      const hands = sample(g, I, rnd);
      if (!hands) break;
      const res = solver.evalMoves(hands, g.trump, g.trick, seat, cands);
      if (!res) break;
      for (const c of cands) sums.set(c, sums.get(c) + res.get(c));
      used++;
      if (!det && Date.now() - t0 > L.ms && used >= (L.min || 8)) break;
    }
    if (!used) return null;
    const ns = seat % 2 === 0;
    const R = g.hands[seat].length;   // tricks left, the current one included
    let best = null, bestV = -1;
    for (const c of cands) {
      const v = ns ? sums.get(c) : used * R - sums.get(c);
      if (best === null || v > bestV + 1e-9 || (Math.abs(v - bestV) < 1e-9 && rankOf(c) < rankOf(best))) { best = c; bestV = v; }
    }
    const avgSide = bestV / used;   // tricks for the side of `seat` from here on
    const ownTricks = sideOf(seat) === 0 ? g.won[0] : g.won[1];
    const worst = Math.min(...cands.map(c => ns ? sums.get(c) : used * R - sums.get(c))) / used;
    let why = "Play " + cn(best) + ". I tried each card against " + used + " random layouts of the cards you can't see and worked out perfect play for each";
    if (bestV / used - worst < 0.05) why += ": every card does equally well here, so play a low one.";
    else why += ": this card does best, about " + fmt(ownTricks + avgSide) + " tricks in all for your side.";
    const table = cands.map(c => ({ card: c, tricks: ownTricks + (ns ? sums.get(c) : used * R - sums.get(c)) / used })).sort((a, b) => b.tricks - a.tricks || rankOf(a.card) - rankOf(b.card));
    return { card: best, why, mc: true, table, layouts: used };
  }
  const fmt = x => (Math.round(x * 10) / 10).toString();

  // ---------- Opening lead ----------
  function openingLead(g, seat, I) {
    const hand = g.hands[seat];
    const nt = g.trump === 4;
    const pardSuit = g.pardBid ? g.pardBid[seat] : -1;     // last suit partner bid (set by the app), or -1
    const oppSuits = g.oppSuits ? g.oppSuits[sideOf(seat)] : [];
    if (pardSuit >= 0 && pardSuit !== g.trump && bySuit(hand, pardSuit).length) {
      const cs = bySuit(hand, pardSuit);
      const card = cs.length <= 2 || (rankOf(cs[0]) >= 9 && rankOf(cs[1]) === rankOf(cs[0]) - 1) ? cs[0] : cs[cs.length - 1];
      return { card, why: "Lead " + cn(card) + ", partner's suit: partner bid " + SUIT_NAME[pardSuit] + ", so that is where your side's strength is." };
    }
    // sequences
    let best = null, bestScore = -99, bestWhy = "";
    for (let s = 0; s < 4; s++) {
      const cs = bySuit(hand, s);
      if (!cs.length) continue;
      if (s === g.trump && cs.length < hand.length) continue;
      let score = 0, card = null, why = "";
      const r = cs.map(rankOf);
      const seq = r.length >= 2 && r[0] >= 9 && r[1] === r[0] - 1 && (r.length >= 3 && r[2] === r[0] - 2 || !nt || r[0] === 12);
      if (seq) { score = 8 + r[0] / 13; card = cs[0]; why = "Lead " + cn(card) + ", the top of your touching honors (" + cs.slice(0, Math.min(3, cs.length)).map(cn).join(" ") + "): it is safe and helps set up tricks."; }
      else if (nt) {
        score = cs.length * 1.5 + (r[0] >= 9 ? 1 : 0);
        card = cs.length >= 4 ? cs[3] : cs.length === 3 && r[0] < 9 ? cs[0] : cs[cs.length - 1];
        why = cs.length >= 4 ? "Lead " + cn(card) + ", fourth highest from your longest suit: against no trumps you try to set up your long suit." : "Lead " + cn(card) + ".";
      } else {
        const hasA = r[0] === 12 && !(r[1] === 11);
        score = 2 + (cs.length <= 3 && r[0] < 9 ? 1.5 : 0) - (hasA ? 4 : 0) - (r.includes(11) && !r.includes(12) && cs.length <= 3 ? 2 : 0);
        if (cs.length === 1 && hand.filter(c => suitOf(c) === g.trump).length >= 1 && hand.filter(c => suitOf(c) === g.trump).length <= 3) { score += 4; why = "Lead your singleton " + cn(cs[0]) + ": partner may win and give you a ruff."; card = cs[0]; }
        else { card = cs.length === 2 || r[0] < 9 ? cs[0] : cs[cs.length >= 4 ? 3 : cs.length - 1]; why = "Lead " + cn(card) + (r[0] < 9 ? ", top of a weak suit: safe, it gives nothing away." : "."); }
      }
      if (oppSuits.includes(s)) score -= 3;
      if (score > bestScore) { bestScore = score; best = card; bestWhy = why; }
    }
    return { card: best, why: bestWhy };
  }

  // ---------- Following (second, third, fourth hand) ----------
  function follow(g, seat, I, legal) {
    const trick = g.trick;
    const led = suitOf(trick[0].card);
    const curW = trickWinner(trick, g.trump);
    const curCard = trick.find(p => p.seat === curW).card;
    const pardWinning = sideOf(curW) === sideOf(seat);
    const pos = trick.length + 1;    // 2, 3 or 4
    const canFollow = legal.some(c => suitOf(c) === led);
    const beats = c => trickWinner(trick.concat([{ seat, card: c }]), g.trump) === seat;
    const winners = legal.filter(beats).sort((a, b) => cheapness(a) - cheapness(b));
    function cheapness(c) { return (suitOf(c) === g.trump && led !== g.trump ? 100 : 0) + rankOf(c); }
    const cheapestWin = winners[0];
    const remainingAfter = 4 - pos;   // players still to play after me
    // which seats play after me, and are they partner?
    const after = [];
    for (let k = 1; k <= remainingAfter; k++) after.push((seat + k) % 4);
    const pardAfter = after.includes(partner(seat));

    if (!canFollow) {
      // void: ruff if it wins and partner is not already winning safely
      const trumps = legal.filter(c => suitOf(c) === g.trump);
      if (trumps.length && g.trump !== 4) {
        const ruffWins = trumps.filter(beats).sort((a, b) => rankOf(a) - rankOf(b));
        const partnerSafe = pardWinning && (pos === 4 || isMaster(I, curCard) && suitOf(curCard) === led && !after.some(s => s !== partner(seat) && I.voids[s][led]));
        if (ruffWins.length && !partnerSafe) {
          const c = ruffWins[0];
          return { card: c, why: "Ruff with " + cn(c) + ". You have no " + SUIT_NAME[led] + " left, so a trump wins the trick." };
        }
      }
      const d = discard(g, seat, I, legal);
      return { card: d, why: "Discard " + cn(d) + ". You have no " + SUIT_NAME[led] + (pardWinning ? " and partner is winning the trick" : "") + "; throw your least useful card." };
    }
    const follows = legal;   // all legal cards are of the led suit
    const low = lowest(follows);
    const partnerLed = trick[0].seat === partner(seat);
    if (pos === 4) {
      if (pardWinning) return signal(g, seat, I, follows, partnerLed ? "attitude" : "count") || { card: low, why: beats(low) ? "Play " + cn(low) + ", your lowest " + SUIT_ONE[led] + ". Partner was winning anyway." : "Play low (" + cn(low) + "). Partner is already winning the trick." };
      if (cheapestWin !== undefined) return { card: cheapestWin, why: "Win with " + cn(cheapestWin) + ", the cheapest card that takes the trick." };
      return signal(g, seat, I, follows, "count") || { card: low, why: "Play low (" + cn(low) + "). You cannot beat " + cn(curCard) + "." };
    }
    if (pos === 3) {
      // partner led (pos 3 means partner is the leader)
      const partnerCardWinsSure = pardWinning && isMasterAgainst(I, curCard, after, g);
      if (partnerCardWinsSure) return signal(g, seat, I, follows, "attitude") || { card: low, why: "Play low (" + cn(low) + "). Partner's " + cn(curCard) + " will win the trick." };
      if (cheapestWin === undefined) return signal(g, seat, I, follows, "attitude") || { card: low, why: "Play low (" + cn(low) + "). You cannot beat " + cn(curCard) + "." };
      // finesse logic for declarer's side: cheapest winning card if only one card between it and our higher card is missing
      const mine = follows.slice().sort((a, b) => rankOf(b) - rankOf(a));
      const top = mine[0];
      const hc = higherUnseen(I, cheapestWin);
      if (hc === 0) return { card: cheapestWin, why: "Play " + cn(cheapestWin) + ": it is the cheapest card that is sure to win." };
      if (I.isDecl && hc === 1 && isMaster(I, top) && top !== cheapestWin) {
        const missing = I.unseen.filter(u => suitOf(u) === led && rankOf(u) > rankOf(cheapestWin))[0];
        return { card: cheapestWin, why: "Finesse: play " + cn(cheapestWin) + ". The only higher card out is the " + NAMES[rankOf(missing)] + "; if the player on your left has it, " + cn(cheapestWin) + " wins. You keep " + cn(top) + " for later." };
      }
      // third hand high: play the cheapest of our top cards in sequence
      const play = lowestOfTopSequence(I, mine);
      return { card: play, why: "Third hand high: play " + cn(play) + " to win the trick or force out a high card." };
    }
    // second hand
    const ledCard = trick[0].card;
    if (rankOf(ledCard) >= 9 && !I.isDecl) {
      // cover an honor with an honor (when it can promote a card for our side)
      const cover = follows.filter(c => rankOf(c) > rankOf(ledCard) && rankOf(c) >= 10).sort((a, b) => rankOf(a) - rankOf(b))[0];
      const touching = g.hands[trick[0].seat] && dummyHasNext(g, I, ledCard);
      if (cover !== undefined && !touching) return { card: cover, why: "Cover an honor with an honor: play " + cn(cover) + " on " + cn(ledCard) + ". Making them spend two high cards can promote a trick for your side." };
    }
    // win with a sure winner when it is the last card of declarer's suit... keep it simple: second hand low
    if (I.isDecl && cheapestWin !== undefined && isMaster(I, cheapestWin) && !pardAfterCanWin(g, I, seat, led)) {
      return { card: cheapestWin, why: "Win with " + cn(cheapestWin) + ": it is the highest card left in " + SUIT_NAME[led] + "." };
    }
    const sg = signal(g, seat, I, follows, "count");
    if (sg) { sg.why = "Second hand low, with a count signal: " + sg.why[0].toLowerCase() + sg.why.slice(1); return sg; }
    return { card: low, why: "Second hand low: play " + cn(low) + " and let partner, who plays last, decide." };
  }

  // ---------- Defensive signals (standard carding) ----------
  // Attitude: on partner's lead, a high spot card asks partner to go on with the suit; the lowest card says no.
  // Count: the first time declarer leads a suit, a high spot card shows an even number of cards, the lowest an
  // odd number. Only spot cards up to the nine are used, so a signal never gives up a likely trick.
  function wantsSuit(g, seat, s) {
    const cs = bySuit(g.hands[seat], s), r = cs.map(rankOf);
    if (g.trump !== 4 && s === g.trump) return false;
    if (r.includes(12) || r.includes(11) || (r.includes(10) && r.includes(9))) return true;
    // the queen when partner led the ace or king (partner then usually holds the other one)
    if (r.includes(10) && g.trick.length && g.trick[0].seat === partner(seat) && suitOf(g.trick[0].card) === s && rankOf(g.trick[0].card) >= 11) return true;
    return g.trump !== 4 && cs.length === 2 && bySuit(g.hands[seat], g.trump).length > 0;   // a doubleton: ruff the third round
  }
  function signal(g, seat, I, follows, kind) {
    if (!api.signals || I.isDecl || follows.length < 2) return null;
    const s = suitOf(follows[0]);
    if (g.trump !== 4 && s === g.trump) return null;
    const low = lowest(follows);
    const name = SUIT_NAME[s];
    if (kind === "attitude") {
      if (!wantsSuit(g, seat, s)) return { card: low, why: "Play " + cn(low) + ", your lowest " + SUIT_ONE[s] + ": a low card tells partner you do not want " + name + " continued (attitude signal).", signal: "discourage" };
      const hi = follows.filter(c => c !== low && rankOf(c) <= 7 && rankOf(c) >= 4).sort((a, b) => rankOf(b) - rankOf(a))[0];
      if (hi === undefined) return null;
      return { card: hi, why: "Play " + cn(hi) + ": a high spot card asks partner to continue " + name + " (attitude signal). You hold " + (bySuit(g.hands[seat], s).some(c => rankOf(c) >= 11) ? "a high card there" : "a doubleton and can ruff the third round") + ".", signal: "encourage" };
    }
    if (playedCount(g, seat, s) > 0) return null;
    const n = bySuit(g.hands[seat], s).length;
    if (n % 2) return { card: low, why: "Play " + cn(low) + ", your lowest: it shows an odd number of " + name + " (count signal).", signal: "odd" };
    const hi = follows.filter(c => c !== low && rankOf(c) <= 6).sort((a, b) => rankOf(b) - rankOf(a))[0];
    if (hi === undefined) return null;
    return { card: hi, why: "Play " + cn(hi) + ", higher than you need: it shows an even number of " + name + " (count signal). You will play a lower one next time.", signal: "even" };
  }
  // Partner's attitude signals and discards, as this seat can read them: for each suit, +1 (asked for it),
  // -1 (asked not to lead it) or null. A card counts as high only if partner could have held a lower one.
  function readSignals(g, seat, I) {
    const p = partner(seat), out = [null, null, null, null];
    if (!api.signals) return out;
    const all = g.tricks.map((t, i) => ({ cards: t.cards, n: i + 1, done: true })).concat(g.trick.length ? [{ cards: g.trick, n: g.tricks.length + 1, done: false }] : []);
    const laterByPartner = new Set();
    for (const t of all) for (const x of t.cards) if (x.seat === p) laterByPartner.add(x.card);
    for (let ti = 0; ti < all.length; ti++) {
      const t = all[ti], led = suitOf(t.cards[0].card);
      const pc = t.cards.find(x => x.seat === p);
      if (!pc || t.cards[0].seat === p) continue;
      const c = pc.card, s = suitOf(c), r = rankOf(c);
      if (r >= 8 || out[s]) continue;
      if (t.done && trickWinner(t.cards, g.trump) === p) continue;
      let kind;
      if (s === led && t.cards[0].seat === seat) kind = "follow";
      else if (s !== led && (g.trump === 4 || s !== g.trump)) kind = "discard";
      else continue;
      // lower cards partner could have held then: unseen now, or played by partner later
      const before = new Set();
      for (let k = 0; k <= ti; k++) for (const x of all[k].cards) if (x.seat !== p || k < ti) before.add(x.card);
      let possible = 0;
      for (let q = 0; q < r; q++) {
        const cc = s * 13 + q;
        if (before.has(cc)) continue;
        if (I.unseen.includes(cc) || (laterByPartner.has(cc) && cc !== c)) possible++;
      }
      let v = 0;
      if (possible === 0 || r <= 2) v = -1;
      else if (r >= 5 || (r === 4 && possible >= 2)) v = 1;
      if (v) out[s] = { v, card: c, trick: t.n, kind };
    }
    return out;
  }
  function lowestOfTopSequence(I, mineDesc) {
    // among my cards from the top down, keep going while the next card is equivalent (no unseen card between)
    let pick = mineDesc[0];
    for (let i = 1; i < mineDesc.length; i++) {
      const hi = mineDesc[i - 1], lo = mineDesc[i];
      const gap = I.unseen.some(u => suitOf(u) === suitOf(hi) && rankOf(u) < rankOf(hi) && rankOf(u) > rankOf(lo));
      if (gap) break;
      pick = lo;
    }
    return pick;
  }
  function isMasterAgainst(I, card, after, g) {
    // card is winning and no later opponent can beat it (higher card unseen = could be with them)
    if (suitOf(card) === g.trump || g.trump === 4) return isMaster(I, card);
    if (!isMaster(I, card)) return false;
    // an opponent after me could ruff if void in the suit
    return !after.some(s => sideOf(s) !== sideOf(I.seat) && I.voids[s][suitOf(card)]);
  }
  function dummyHasNext(g, I, ledCard) {
    // the leader has the next card down too (a sequence), so covering only gives up our honor: skip cover
    const leaderSeat = g.trick[0].seat;
    if (!I.known.includes(leaderSeat)) return false;
    return g.hands[leaderSeat].some(c => suitOf(c) === suitOf(ledCard) && rankOf(c) === rankOf(ledCard) - 1);
  }
  function pardAfterCanWin(g, I, seat, led) {
    const p = partner(seat);
    if (!I.known.includes(p)) return true;
    return g.hands[p].some(c => suitOf(c) === led && isMaster(I, c));
  }

  function discard(g, seat, I, legal) {
    let best = null, bestScore = 1e9;
    for (const c of legal) {
      const s = suitOf(c);
      const cs = bySuit(g.hands[seat], s);
      let score = 0;
      if (s === g.trump) score += 100;
      // keep winners and guards
      if (isMaster(I, c)) score += 40;
      const hp = cs.reduce((a, x) => a + E.HCP_OF[rankOf(x)], 0);
      score += hp * 3;
      if (cs.length <= 2 && hp > 0) score += 20;                // don't unguard an honor
      if (g.trump === 4 && cs.length >= 4) score += 10;         // keep long suits in no trumps
      score += rankOf(c) * 0.5;
      score -= cs.length === 1 ? 2 : 0;
      if (score < bestScore) { bestScore = score; best = c; }
    }
    return best;
  }

  // ---------- Leads after the first trick ----------
  function defenderLead(g, seat, I) {
    const hand = g.hands[seat];
    const nt = g.trump === 4;
    const declSeats = [g.declarer, partner(g.declarer)];
    // 1. cash a sure winner (master card) when declarer's side cannot ruff it
    for (let s = 0; s < 4; s++) {
      const cs = bySuit(hand, s);
      if (!cs.length || (s === g.trump && !nt)) continue;
      const ruffable = !nt && declSeats.some(d => I.voids[d][s] || (I.known.includes(d) && !g.hands[d].some(c => suitOf(c) === s) && g.hands[d].some(c => suitOf(c) === g.trump)));
      if (isMaster(I, cs[0]) && !ruffable) return { card: cs[0], why: "Cash " + cn(cs[0]) + ": it is the highest " + SUIT_ONE[s] + " left, so it wins the trick now." };
    }
    // 2. partner asked for a suit with a signal
    const sig = readSignals(g, seat, I);
    for (let s = 0; s < 4; s++) {
      const a = sig[s];
      if (!a || a.v <= 0) continue;
      const cs = bySuit(hand, s);
      if (!cs.length || (s === g.trump && !nt)) continue;
      if (!nt && declSeats.some(d => I.voids[d][s])) continue;
      const card = cs.length === 2 ? cs[0] : cs[cs.length - 1];
      return { card, why: "Lead " + cn(card) + ": partner's " + cn(a.card) + " on trick " + a.trick + (a.kind === "discard" ? " was an encouraging discard: a high spot card asks for that suit." : " asked you to continue " + SUIT_NAME[s] + " (a high spot card encourages).") };
    }
    // 3. return partner's opening lead suit
    const first = g.tricks[0];
    const ourLeads = g.tricks.filter(t => t.cards[0].seat === partner(seat)).map(t => suitOf(t.cards[0].card));
    for (const s of ourLeads.concat(first && sideOf(first.cards[0].seat) === sideOf(seat) ? [suitOf(first.cards[0].card)] : [])) {
      const cs = bySuit(hand, s);
      if (!cs.length || (s === g.trump && !nt)) continue;
      const card = cs.length === 2 ? cs[0] : cs[cs.length - 1];
      return { card, why: "Return partner's suit: lead " + cn(card) + ". Partner led " + SUIT_NAME[s] + ", so keep attacking there." };
    }
    // 4. no trumps: my longest suit; suits: a suit where dummy is weak, avoid giving a ruff and discard
    let best = null, bestScore = -1e9;
    const dummy = I.dummy;
    for (let s = 0; s < 4; s++) {
      const cs = bySuit(hand, s);
      if (!cs.length) continue;
      let score = 0;
      if (sig[s] && sig[s].v < 0) score -= 4;          // partner discouraged it
      if (nt) score += cs.length * 2;
      if (!nt && s === g.trump) score -= 4;
      const dcs = I.known.includes(dummy) ? bySuit(g.hands[dummy], s) : [];
      if (dcs.length && isMaster(I, dcs[0])) score -= 3;      // leading into dummy's winners
      if (!nt && declSeats.some(d => I.voids[d][s]) || (!nt && I.known.includes(dummy) && dcs.length === 0 && g.hands[dummy].some(c => suitOf(c) === g.trump))) score -= 6;   // ruff and discard
      if (rankOf(cs[0]) === 12 && !isMaster(I, cs[0])) score -= 2;
      // leading away from a king or queen is less attractive
      if (cs.some(c => rankOf(c) === 11 || rankOf(c) === 10) && !isMaster(I, cs[0])) score -= 2;
      if (score > bestScore) { bestScore = score; best = s; }
    }
    const cs = bySuit(hand, best);
    const seqTop = cs.length >= 2 && rankOf(cs[0]) >= 9 && rankOf(cs[1]) === rankOf(cs[0]) - 1;
    const card = seqTop ? cs[0] : nt && cs.length >= 4 ? cs[3] : cs.length <= 2 ? cs[0] : cs[cs.length - 1];
    return { card, why: nt ? "Lead " + cn(card) + " from your longest suit to try to set up tricks there." : "Lead " + cn(card) + ": a safe suit that does not give declarer a free trick." };
  }

  function declarerLead(g, seat, I) {
    const me = seat, other = partner(seat);
    const hand = g.hands[me], oth = g.hands[other];
    const T = g.trump, nt = T === 4;
    const myIsDummy = seat === I.dummy;
    const tricksLeft = hand.length;
    const ourWon = g.won[I.declSide];
    const need = Math.max(0, g.need - ourWon);
    const unseenTrumps = nt ? 0 : I.unseen.filter(c => suitOf(c) === T).length;
    const myTr = bySuit(hand, T), othTr = bySuit(oth, T);
    // sure winners per suit (cards from the top of the combined holding that are masters, limited by length)
    const winners = [0, 1, 2, 3].map(s => sureTricks(I, bySuit(hand, s), bySuit(oth, s)));
    const totalSure = winners.reduce((a, b) => a + b, 0);

    // 1. suit contract: ruff a loser in the short-trump hand first
    if (!nt && othTr.length && othTr.length <= myTr.length) {
      for (let s = 0; s < 4; s++) {
        if (s === T) continue;
        const mine = bySuit(hand, s), theirs = bySuit(oth, s);
        if (mine.length && !theirs.length && !isMaster(I, mine[mine.length - 1]) && othTr.length >= 1 && (unseenTrumps === 0 || othTr.length < myTr.length)) {
          const c = mine[mine.length - 1];
          return { card: c, why: "Lead " + cn(c) + " and ruff it in the other hand: that hand has no " + SUIT_NAME[s] + " left, so a losing card becomes a trick." };
        }
      }
    }
    // 2. draw trumps
    if (!nt && unseenTrumps > 0 && myTr.length + othTr.length > unseenTrumps && (myTr.length || othTr.length)) {
      if (myTr.length) {
        const top = myTr[0];
        if (isMaster(I, top)) return { card: top, why: "Draw trumps: lead " + cn(top) + ". The opponents still have " + unseenTrumps + " trump" + (unseenTrumps > 1 ? "s" : "") + "; taking them out stops them ruffing your winners." };
        if (othTr.length && isMaster(I, othTr[0])) { const c = myTr[myTr.length - 1]; return { card: c, why: "Draw trumps: lead " + cn(c) + " over to the other hand's " + cn(othTr[0]) + ". The opponents still have " + unseenTrumps + " trump" + (unseenTrumps > 1 ? "s" : "") + "." }; }
        // knock out the top trump
        const play = lowestOfTopSequence(I, myTr);
        if (rankOf(play) >= 9) return { card: play, why: "Lead " + cn(play) + " to force out the opponents' high trump, then draw the rest." };
        const c = myTr[myTr.length - 1];
        return { card: c, why: "Lead a trump (" + cn(c) + ") to start drawing the opponents' trumps." };
      }
    }
    // 3. enough sure tricks: cash them, high card from the shorter side first
    const order = [0, 1, 2, 3].filter(s => s !== T || nt).sort((a, b) => winners[b] - winners[a]);
    if (totalSure >= need) {
      for (const s of order.concat(nt ? [] : [T])) {
        const mine = bySuit(hand, s), theirs = bySuit(oth, s);
        if (!mine.length) continue;
        if (isMaster(I, mine[0])) {
          // play high from the short side first
          if (theirs.length && theirs.length < mine.length && isMaster(I, theirs[0])) { const c = mine[mine.length - 1]; return { card: c, why: "Lead " + cn(c) + " towards the other hand's winners: play the high cards from the shorter side first so the suit does not get stuck." }; }
          return { card: mine[0], why: "Cash " + cn(mine[0]) + ". You have enough sure tricks for the contract, so take them." };
        }
        if (theirs.length && isMaster(I, theirs[0])) { const c = mine[mine.length - 1]; return { card: c, why: "Lead " + cn(c) + " over to the winner " + cn(theirs[0]) + " in the other hand." }; }
      }
    }
    // 4. finesse: lead low toward a tenace (A-Q or K-x) in the other hand
    for (let s = 0; s < 4; s++) {
      if (s === T && !nt && unseenTrumps === 0) continue;
      const mine = bySuit(hand, s), theirs = bySuit(oth, s);
      if (!mine.length || theirs.length < 2) continue;
      const t0 = theirs[0], t1 = theirs[1];
      const gap1 = higherUnseen(I, t1) === 1 && isMaster(I, t0);           // A-Q with the king missing
      const kx = higherUnseen(I, t0) === 1 && rankOf(t0) === 11;            // K-x with the ace missing
      if ((gap1 || kx) && !isMaster(I, mine[0])) {
        const c = mine[mine.length - 1];
        return { card: c, why: "Lead " + cn(c) + " towards " + theirs.slice(0, 2).map(cn).join("-") + " in the other hand. If the player on your left has the missing high card, you can win cheaply (a finesse)." };
      }
    }
    // 5. set up the suit that promises the most extra tricks
    let bestS = -1, bestGain = -99, bestSim = null;
    for (let s = 0; s < 4; s++) {
      if (s === T && !nt) continue;
      if (!bySuit(hand, s).length) continue;
      const sim = suitSim(I, bySuit(hand, s), bySuit(oth, s));
      const gain = sim.wins - 0.6 * sim.losses + (bySuit(hand, s).length + bySuit(oth, s).length) * 0.05;
      if (gain > bestGain) { bestGain = gain; bestS = s; bestSim = sim; }
    }
    if (bestS >= 0) {
      const mine = bySuit(hand, bestS), theirs = bySuit(oth, bestS);
      const seqCard = lowestOfTopSequence(I, mine);
      let play, why;
      if (!isMaster(I, mine[0]) && rankOf(mine[0]) >= 9 && rankOf(seqCard) < rankOf(mine[0]) + 1 && (mine.length >= 2 && !higherBetween(I, mine[0], mine[1]))) {
        play = mine[0];
        why = "Lead " + cn(play) + " from your touching high cards to force out the opponents' higher " + SUIT_ONE[bestS] + ". After that, your " + SUIT_NAME[bestS] + " are winners.";
      } else if (isMaster(I, mine[0]) && theirs.length > mine.length) {
        play = mine[0];
        why = "Cash " + cn(play) + " first: play the high cards from the shorter hand so your " + SUIT_NAME[bestS] + " do not get stuck.";
      } else {
        play = mine[mine.length - 1];
        why = "Lead " + cn(play) + " to set up your " + SUIT_NAME[bestS] + ": once the opponents' high cards are gone, your long cards will be winners.";
      }
      return { card: play, why };
    }
    const c = lowest(hand);
    return { card: c, why: "Lead " + cn(c) + "." };
  }
  // Rough play of one suit: we win a round when we hold the highest card left, otherwise we lose it.
  function suitSim(I, mine, theirs) {
    let X = mine.map(rankOf).sort((a, b) => b - a), Y = theirs.map(rankOf).sort((a, b) => b - a);
    const U = I.unseen.filter(c => suitOf(c) === suitOf((mine[0] !== undefined ? mine : theirs)[0])).map(rankOf).sort((a, b) => b - a);
    let A = U.filter((_, i) => i % 2 === 0), B = U.filter((_, i) => i % 2 === 1);
    let wins = 0, losses = 0;
    const L = Math.max(X.length, Y.length);
    for (let r = 0; r < L; r++) {
      const ourTop = Math.max(X[0] ?? -1, Y[0] ?? -1), oppTop = Math.max(A[0] ?? -1, B[0] ?? -1);
      if (ourTop < 0) break;
      if (ourTop > oppTop) {
        wins++;
        if ((X[0] ?? -1) === ourTop) { X.shift(); Y.pop(); } else { Y.shift(); X.pop(); }
        A.pop(); B.pop();
      } else {
        losses++;
        X.pop(); Y.pop();
        if ((A[0] ?? -1) === oppTop) { A.shift(); B.pop(); } else { B.shift(); A.pop(); }
      }
    }
    return { wins, losses };
  }
  function higherBetween(I, hi, lo) { return I.unseen.some(u => suitOf(u) === suitOf(hi) && rankOf(u) < rankOf(hi) && rankOf(u) > rankOf(lo)); }

  function sureTricks(I, mine, theirs) {
    // top cards held by our side, counted in sequence from the ace down
    const ours = mine.concat(theirs).sort((a, b) => rankOf(b) - rankOf(a));
    let n = 0;
    for (const c of ours) { if (higherUnseen(I, c) === 0) n++; else break; }
    return Math.min(n, Math.max(mine.length, theirs.length));
  }

  // ---------- For the coach ----------
  // Expert analysis: every legal card tried against many layouts of the hidden cards (never the real ones).
  function analyse(gFull, seat, opts) {
    opts = opts || {};
    const g = maskedView(gFull, seat);
    const legal = legalPlays(gFull.hands[seat], gFull.trick);
    const I = info(g, seat);
    if (legal.length === 1) return { card: legal[0], why: "Your only legal card.", table: [{ card: legal[0], tricks: null }], layouts: 0 };
    if (!I.leadMade) return null;      // the opening lead: nothing is known yet but the bidding
    const left = Math.max(...g.hands.map(h => h.length));
    const L = { nodes: opts.nodes || 2000000, ms: opts.ms || 2500, min: opts.min || 3 };
    return monteCarlo(g, seat, I, legal, opts.samples || (left <= 6 ? 40 : left <= 9 ? 24 : 12), L);
  }
  // Counting for the coach, from this seat's view: sure tricks for declarer; tricks needed and partner's
  // signals for a defender.
  function coachInfo(gFull, seat) {
    const g = maskedView(gFull, seat);
    const I = info(g, seat);
    const declSide = sideOf(g.declarer), need = g.need, tricksLeft = g.hands[seat].length;
    const out = { isDecl: I.isDecl, need, won: g.won.slice(), declSide, tricksLeft, trump: g.trump };
    if (I.isDecl) {
      const me = g.declarer, dm = partner(g.declarer);
      if (I.known.includes(me) && I.known.includes(dm)) {
        out.sure = [0, 1, 2, 3].map(s => sureTricks(I, bySuit(g.hands[me], s), bySuit(g.hands[dm], s)));
        out.trumpsOut = g.trump === 4 ? 0 : I.unseen.filter(c => suitOf(c) === g.trump).length;
      }
    } else {
      out.signals = readSignals(g, seat, I).map((a, s) => a ? { suit: s, v: a.v, card: a.card, trick: a.trick, kind: a.kind } : null).filter(Boolean);
    }
    return out;
  }

  const api = { choose, info, sample, maskedView, visibleSeats, analyse, coachInfo, LEVELS, random: Math.random, signals: true, debug: false };
  root.BridgePlay = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
