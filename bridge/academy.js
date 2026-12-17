// Bridge Master: the Bridge Academy on the Learn tab.
// Seven modules, each with short lessons, an interactive demonstration, exercises and a mastery check.
// Exercises are generated from the engine, the bidding system and the scoring the game itself uses, so an
// answer here always agrees with what the Hint says at the table. No page code: app.js draws everything.
// Questions are plain text (suit symbols are coloured by the page); lesson text is HTML written here.
(function (root) {
  "use strict";
  const req = typeof require !== "undefined" ? require : null;
  const E = root.BridgeEngine || (req && req("./engine.js"));
  const B = root.BridgeBidding || (req && req("./bidding.js"));
  const { suitOf, rankOf, cardOf, SUIT_SYM, SUIT_NAME, SUIT_ONE, STRAIN_SYM, RANKS, SEAT_NAME } = E;

  // ---------- Small helpers ----------
  const cn = c => RANKS[rankOf(c)] + SUIT_SYM[suitOf(c)];
  const ct = c => E.callText(c);
  const bid = (level, strain) => ({ t: "bid", level, strain });
  const PASS = { t: "pass" }, DBL = { t: "x" };
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const pick = (rnd, a) => a[Math.floor(rnd() * a.length)];
  const int = (rnd, lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));
  function shuffle(rnd, a) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  const DECK = Array.from({ length: 52 }, (_, i) => i);
  const randomHand = rnd => E.sortHand(shuffle(rnd, DECK).slice(0, 13));
  const desc = rs => rs.slice().sort((a, b) => b - a);
  const holding = (s, rs) => SUIT_SYM[s] + " " + desc(rs).map(r => RANKS[r]).join(" ");
  const signed = n => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n);
  const NUM = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen"];
  const shapeOf = hand => E.suitLengths(hand).slice().sort((a, b) => b - a).join("-");
  function vulText(vul) {   // vul = [North-South, East-West]; you are South
    if (vul[0] && vul[1]) return "Both sides are vulnerable";
    if (vul[0]) return "Your side is vulnerable";
    if (vul[1]) return "Only the opponents are vulnerable";
    return "Neither side is vulnerable";
  }
  // distinct spot cards (ranks) from lo..hi, avoiding the ranks given
  function spots(rnd, n, hi, avoid, lo) {
    const pool = [];
    for (let r = lo || 0; r <= hi; r++) if (!(avoid || []).includes(r)) pool.push(r);
    return shuffle(rnd, pool).slice(0, n);
  }
  // four numeric answers around the right one, in order
  function numOpts(rnd, ans, lo, hi, prefer) {
    const set = [ans];
    for (const x of prefer || []) if (set.length < 4 && x >= lo && x <= hi && !set.includes(x)) set.push(x);
    let tries = 0;
    while (set.length < 4 && tries++ < 80) { const x = ans + pick(rnd, [-3, -2, -1, 1, 2, 3]); if (x >= lo && x <= hi && !set.includes(x)) set.push(x); }
    return set.sort((a, b) => a - b).map(String);
  }
  const callRank = c => c.t === "pass" ? -1 : c.t === "bid" ? E.bidIndex(c) : 100 + (c.t === "x" ? 0 : 1);
  // the right call and three other legal calls (preferred ones first), in bidding-box order
  function callOpts(rnd, ans, dealer, calls, prefer, pool) {
    const legal = E.legalCalls(dealer, calls);
    const ok = c => c && legal.some(l => E.sameCall(l, c));
    const out = [ans];
    const add = c => { if (out.length < 4 && ok(c) && !out.some(o => E.sameCall(o, c))) out.push(c); };
    shuffle(rnd, prefer || []).forEach(add);
    shuffle(rnd, pool || []).forEach(add);
    legal.slice(0, 12).forEach(add);
    return out.sort((a, b) => callRank(a) - callRank(b)).map(ct);
  }

  // ---------- Odds ----------
  // Missing m cards of a suit, the queen among them (we hold A-K-J and the rest). Every layout of those m cards
  // between West and East, with its chance before any card is seen (the other 26 − m unseen cards fill the
  // hands at random). The drop (cash the ace and king) works when the queen's holder has at most two cards.
  // The finesse (cash the ace, then lead from dummy towards the A-K-J hand and play the jack if East plays low)
  // works when the queen is alone, or with East holding at most three cards (with four, the queen still wins
  // the fourth round).
  function queenOdds(m) {
    const total = E.choose(26, 13);
    let drop = 0, finesse = 0;
    for (let mask = 0; mask < (1 << m); mask++) {      // bit i set: card i is with West; card 0 is the queen
      let w = 0;
      for (let i = 0; i < m; i++) if ((mask >> i) & 1) w++;
      const p = E.choose(26 - m, 13 - w) / total;
      const qWest = mask & 1, lenQ = qWest ? w : m - w;
      if (lenQ <= 2) drop += p;
      if (lenQ === 1 || (!qWest && lenQ <= 3)) finesse += p;
    }
    return { drop, finesse };
  }
  // The same two plays tried on n random layouts (the m missing cards among 26 unseen places).
  function simulateQueen(m, n, rnd) {
    let drop = 0, finesse = 0;
    const places = Array.from({ length: 26 }, (_, i) => i);
    for (let t = 0; t < n; t++) {
      const pos = shuffle(rnd, places).slice(0, m);      // card i lands in place pos[i]; places 0..12 = West
      const qWest = pos[0] < 13;
      const lenQ = pos.filter(p => (p < 13) === qWest).length;
      if (lenQ <= 2) drop++;
      if (lenQ === 1 || (!qWest && lenQ <= 3)) finesse++;
    }
    return { n, drop, finesse };
  }
  const pct = p => (100 * p).toFixed(1) + "%";
  // Sure tricks in one suit: the side's top cards in an unbroken run from the ace, but no more than the
  // longer hand has cards (A-K opposite Q is two tricks, not three).
  const topRun = ranks => { let n = 0; while (n < 13 && ranks.includes(12 - n)) n++; return n; };
  const sureCount = (a, b) => Math.min(topRun(a.concat(b)), Math.max(a.length, b.length));

  // ---------- Exercise generators ----------
  // Each returns { gen, text, opts, ans, why } and, when there is something to show, hand (your 13 cards),
  // trick ([{seat, card}]), auction ({dealer, calls}) or show (lines of text). ctx.conv = your convention card.
  const GEN = {
    trick(rnd) {
      const trump = pick(rnd, [0, 1, 2, 3, 4, 4]), leader = int(rnd, 0, 3), ls = int(rnd, 0, 3);
      const d = shuffle(rnd, DECK), used = new Set();
      const take = pred => { const c = d.find(x => !used.has(x) && pred(x)); used.add(c); return c; };
      const trick = [{ seat: leader, card: take(c => suitOf(c) === ls) }];
      for (let i = 1; i < 4; i++) {
        const r = rnd();
        let card;
        if (r < 0.6) card = take(c => suitOf(c) === ls);
        else if (trump < 4 && trump !== ls && r < 0.85) card = take(c => suitOf(c) === trump);
        else card = take(c => suitOf(c) !== ls && suitOf(c) !== trump);
        trick.push({ seat: (leader + i) % 4, card });
      }
      const w = E.trickWinner(trick, trump), wc = trick.find(p => p.seat === w).card;
      const ruffs = trick.filter(p => trump < 4 && ls !== trump && suitOf(p.card) === trump);
      const off = trick.filter(p => suitOf(p.card) !== ls && suitOf(p.card) !== trump);
      let why;
      if (ruffs.length) why = SEAT_NAME[w] + " wins with the " + cn(wc) + (ruffs.length > 1 ? ": " + NUM[ruffs.length] + " players ruffed, and the higher trump wins." : ": with no " + SUIT_NAME[ls] + " left, " + SEAT_NAME[w] + " ruffed, and a trump beats every card of another suit.");
      else why = SEAT_NAME[w] + " wins with the " + cn(wc) + ", the highest " + SUIT_ONE[ls] + (ls === trump ? " (trumps were led)" : "") + ".";
      if (off.length) why += " " + off.map(p => cn(p.card)).join(" and ") + (off.length > 1 ? " were discards" : " was a discard") + ": a card of another suit that is not a trump never wins.";
      return { gen: "trick", text: (trump === 4 ? "No trumps." : "Trumps: " + SUIT_NAME[trump] + ".") + " " + SEAT_NAME[leader] + " leads. Who wins this trick?", trick, trump, opts: SEAT_NAME.slice(), ans: SEAT_NAME[w], why };
    },
    tricksNeeded(rnd) {
      const level = int(rnd, 1, 7), strain = int(rnd, 0, 4), n = level + 6;
      return { gen: "tricksNeeded", text: "How many tricks must declarer take to make " + level + STRAIN_SYM[strain] + "?", opts: numOpts(rnd, n, 1, 13, [level, n + 1]), ans: String(n),
        why: "Every contract counts from six tricks, the book: " + level + STRAIN_SYM[strain] + " promises 6 + " + level + " = " + n + " of the 13 tricks." };
    },
    follow(rnd) {
      for (;;) {
        const hand = randomHand(rnd), ls = int(rnd, 0, 3);
        const mine = hand.filter(c => suitOf(c) === ls), other = hand.filter(c => suitOf(c) !== ls);
        if (!mine.length || other.length < 3) continue;
        const lead = shuffle(rnd, DECK).find(c => suitOf(c) === ls && !hand.includes(c));
        const right = pick(rnd, mine), opts = E.sortHand([right].concat(shuffle(rnd, other).slice(0, 3))).map(cn);
        return { gen: "follow", text: "West leads the " + cn(lead) + ". Which of these cards may you play?", hand, opts, ans: cn(right),
          why: "You hold " + (mine.length === 1 ? "one " + SUIT_ONE[ls] : mine.length + " " + SUIT_NAME[ls]) + " (" + mine.map(cn).join(" ") + "), so you must follow suit. Only with none left may you play another suit: a discard, or a trump to ruff." };
      }
    },
    higherBid(rnd) {
      let a, b;
      do {
        a = bid(int(rnd, 1, 4), int(rnd, 0, 4));
        b = rnd() < 0.6 ? bid(a.level, int(rnd, 0, 4)) : bid(int(rnd, 1, 4), int(rnd, 0, 4));
      } while (E.sameCall(a, b));
      const hi = E.bidIndex(a) > E.bidIndex(b) ? a : b;
      return { gen: "higherBid", text: "Which bid is higher?", opts: [ct(a), ct(b)], ans: ct(hi),
        why: a.level === b.level ? "At the same level the order is ♣, ♦, ♥, ♠, then NT, from lowest to highest, so " + ct(hi) + " is higher." : "A higher number always beats a lower one, whatever the suit: " + ct(hi) + " is higher." };
    },
    hcp(rnd) {
      const hand = randomHand(rnd), hp = E.hcp(hand);
      const hon = hand.filter(c => rankOf(c) >= 9).sort((x, y) => rankOf(y) - rankOf(x));
      return { gen: "hcp", text: "How many high-card points does this hand have?", hand, opts: numOpts(rnd, hp, 0, 37), ans: String(hp),
        why: hon.length ? hon.map(c => cn(c) + " " + (rankOf(c) - 8)).join(" + ") + " = " + hp + " points (ace 4, king 3, queen 2, jack 1)." : "No aces, kings, queens or jacks: 0 points." };
    },
    balanced(rnd) {
      const want = rnd() < 0.5;
      let hand;
      do hand = randomHand(rnd); while (E.isBalanced(E.suitLengths(hand)) !== want);
      const len = E.suitLengths(hand), shape = shapeOf(hand);
      let why;
      if (want) why = "Its shape is " + shape + ": no singleton or void and at most one doubleton, so it is balanced.";
      else why = "Its shape is " + shape + ": " + (len.includes(0) ? "it has a void" : len.includes(1) ? "it has a singleton" : "it has two doubletons") + ", so it is unbalanced.";
      return { gen: "balanced", text: "Is this hand balanced?", hand, opts: ["Yes, balanced", "No, unbalanced"], ans: want ? "Yes, balanced" : "No, unbalanced", why: why + " Balanced hands are 4-3-3-3, 4-4-3-2 and 5-3-3-2." };
    },
    losers(rnd) {
      const hand = randomHand(rnd), n = B.losers(hand);
      const parts = [3, 2, 1, 0].map(s => {
        const r = hand.filter(c => suitOf(c) === s).map(rankOf).sort((a, b) => b - a);
        if (!r.length) return SUIT_SYM[s] + " void 0";
        const miss = [12, 11, 10].slice(0, Math.min(3, r.length)).filter(x => !r.slice(0, 3).includes(x));
        return SUIT_SYM[s] + " " + miss.length + (miss.length ? " (no " + miss.map(x => RANKS[x]).join(", ") + ")" : "");
      });
      return { gen: "losers", text: "What is this hand's losing trick count?", hand, opts: numOpts(rnd, n, 0, 12), ans: String(n),
        why: "In each suit look at the top three cards (fewer in a short suit) and count the missing ace, king and queen: " + parts.join(", ") + ". Total " + n + ". A normal opening hand has about seven losers." };
    },
    together(rnd) {
      const hand = randomHand(rnd), hp = E.hcp(hand), lo = hp + 15, hi = hp + 17;
      const lab = d => (lo + d) + " to " + (hi + d);
      const opts = [0].concat(shuffle(rnd, [-6, -3, 3, 5]).slice(0, 3)).sort((a, b) => a - b).map(lab);
      const aim = hi < 25 ? "Fewer than 25: game is unlikely, so stop in a part-score." : lo >= 33 ? "33 or more: bid a small slam." : hi >= 33 ? "Slam if partner has the top of the range: invite with 4NT." : lo >= 25 ? "At least 25: bid game." : "Game if partner has the top of the range: invite with 2NT.";
      return { gen: "together", text: "Partner opened 1NT: 15 to 17 points, balanced. How many points do you have together?", hand, opts, ans: lab(0),
        why: "You have " + hp + ", partner 15 to 17: " + hp + " + 15 = " + lo + " up to " + hp + " + 17 = " + hi + ". " + aim };
    },
    opening(rnd, ctx) {
      for (;;) {
        const hand = randomHand(rnd), vul = [rnd() < 0.5, rnd() < 0.5];
        const ch = B.choose(2, [], hand, vul, ctx && ctx.conv);
        if (!ch || !ch.call || (ch.call.t === "pass" && rnd() > 0.2)) continue;
        const L = B.features(hand).longest;
        return { gen: "opening", vul, text: "You are the dealer. " + vulText(vul) + ". What do you open?", hand, auction: { dealer: 2, calls: [] },
          opts: callOpts(rnd, ch.call, 2, [], [PASS, bid(1, L), bid(1, 4)], [bid(1, 0), bid(1, 1), bid(1, 2), bid(1, 3), bid(2, 0), bid(2, 4), bid(2, L), bid(3, L)]), ans: ct(ch.call), why: ch.why };
      }
    },
    response(rnd, ctx) {
      for (;;) {
        const open = pick(rnd, [bid(1, 0), bid(1, 1), bid(1, 2), bid(1, 2), bid(1, 3), bid(1, 3)]), calls = [open, PASS];
        const hand = randomHand(rnd), vul = [rnd() < 0.5, rnd() < 0.5];
        const ch = B.choose(0, calls, hand, vul, ctx && ctx.conv);
        if (!ch || !ch.call || (ch.call.t === "pass" && rnd() > 0.25)) continue;
        const s = open.strain, L = B.features(hand).longest;
        return { gen: "response", vul, text: "Partner opened " + ct(open) + " and East passed. " + vulText(vul) + ". What do you bid?", hand, auction: { dealer: 0, calls },
          opts: callOpts(rnd, ch.call, 0, calls, [PASS, bid(2, s), bid(1, 4)], [bid(1, L), bid(2, L), bid(3, s), bid(4, s), bid(2, 4), bid(3, 4), bid(1, 2), bid(1, 3)]), ans: ct(ch.call), why: ch.why };
      }
    },
    overNT(rnd, ctx) {
      for (;;) {
        const calls = [bid(1, 4), PASS], hand = randomHand(rnd), vul = [rnd() < 0.5, rnd() < 0.5];
        const ch = B.choose(0, calls, hand, vul, ctx && ctx.conv);
        if (!ch || !ch.call || (ch.call.t === "pass" && rnd() > 0.25)) continue;
        return { gen: "overNT", vul, text: "Partner opened 1NT (15 to 17, balanced) and East passed. " + vulText(vul) + ". What do you bid?", hand, auction: { dealer: 0, calls },
          opts: callOpts(rnd, ch.call, 0, calls, [PASS, bid(2, 0), bid(3, 4)], [bid(2, 1), bid(2, 2), bid(2, 3), bid(2, 4), bid(4, 2), bid(4, 3), bid(3, 3), bid(3, 2)]), ans: ct(ch.call), why: ch.why };
      }
    },
    overcall(rnd, ctx) {
      for (;;) {
        const s = int(rnd, 0, 3), open = bid(1, s), calls = [open];
        const hand = randomHand(rnd), vul = [rnd() < 0.5, rnd() < 0.5];
        if (hand.filter(c => suitOf(c) === s).length > 4) continue;
        const ch = B.choose(1, calls, hand, vul, ctx && ctx.conv);
        if (!ch || !ch.call || (ch.call.t === "pass" && rnd() > 0.3)) continue;
        const len = E.suitLengths(hand);
        const L = [3, 2, 1, 0].filter(x => x !== s).sort((a, b) => len[b] - len[a])[0];
        const at = x => bid(x > s ? 1 : 2, x);
        return { gen: "overcall", vul, text: "East opened " + ct(open) + ". " + vulText(vul) + ". What do you bid?", hand, auction: { dealer: 1, calls },
          opts: callOpts(rnd, ch.call, 1, calls, [PASS, DBL, at(L)], [bid(1, 4), bid(2, 4), bid(2, s), at((L + 1) % 4 === s ? (L + 2) % 4 : (L + 1) % 4), bid(at(L).level + 1, L)]), ans: ct(ch.call), why: ch.why };
      }
    },
    advance(rnd, ctx) {
      for (;;) {
        const s = int(rnd, 0, 3), open = bid(1, s), calls = [open, DBL, PASS];
        const hand = randomHand(rnd), vul = [rnd() < 0.5, rnd() < 0.5];
        const ch = B.choose(3, calls, hand, vul, ctx && ctx.conv);
        if (!ch || !ch.call) continue;
        const others = [3, 2, 1, 0].filter(x => x !== s), at = x => bid(x > s ? 1 : 2, x);
        return { gen: "advance", vul, text: "West opened " + ct(open) + ", partner doubled for takeout and East passed. " + vulText(vul) + ". What do you bid?", hand, auction: { dealer: 3, calls },
          opts: callOpts(rnd, ch.call, 3, calls, [at(others[0]), at(others[1]), bid(1, 4)], [PASS, at(others[2]), bid(at(others[0]).level + 1, others[0]), bid(2, 4), bid(2, s)]), ans: ct(ch.call), why: ch.why };
      }
    },
    sureTricks(rnd) {
      for (;;) {
      const s = int(rnd, 0, 3), n1 = int(rnd, 2, 5), n2 = int(rnd, 0, 3);
      // ranks drawn with honours more likely, so every answer from 0 to 5 turns up
      const pool = [];
      for (let r = 0; r < 13; r++) for (let k = 0; k < (r >= 9 ? 3 : 1); k++) pool.push(r);
      const got = [];
      for (const r of shuffle(rnd, pool)) { if (got.length >= n1 + n2) break; if (!got.includes(r)) got.push(r); }
      const mixed = shuffle(rnd, got), decl = mixed.slice(0, n1), dummy = mixed.slice(n1);
      const run = topRun(got), maxLen = Math.max(n1, n2), ans = sureCount(decl, dummy);
      if (!ans && rnd() < 0.6) continue;      // keep "no sure trick" to about one question in five
      const tops = Array.from({ length: run }, (_, i) => RANKS[12 - i]);
      const why = !run ? "Your side does not hold the ace, so there is no sure trick: you will have to give up the lead to set this suit up."
        : "Your side holds " + (run === 1 ? "the ace" : "the " + tops.slice(0, -1).join(", ") + " and " + tops[run - 1]) + ": " + NUM[run] + " top card" + (run > 1 ? "s" : "") + " in a row. " +
          (run > maxLen ? "But the longer hand has only " + maxLen + " cards, so you can cash only " + NUM[maxLen] + " round" + (maxLen > 1 ? "s" : "") + ": " + maxLen + " sure tricks." : "The longer hand has " + maxLen + " cards, so " + (run > 1 ? "all " + NUM[run] + " are" : "it is a") + " sure trick" + (run > 1 ? "s" : "") + ".");
      return { gen: "sureTricks", text: "How many sure tricks does this suit give you: tricks you can take straight away, without giving up the lead?",
        show: ["You: " + holding(s, decl), "Dummy: " + (n2 ? holding(s, dummy) : SUIT_SYM[s] + " none")], opts: numOpts(rnd, ans, 0, 5), ans: String(ans), why };
      }
    },
    trumpsOut(rnd) {
      const t = int(rnd, 0, 3), a = int(rnd, 4, 6), b = int(rnd, 3, 4), out = 13 - a - b;
      const rounds = int(rnd, 1, Math.min(3, Math.floor(out / 2))), ans = out - 2 * rounds;
      return { gen: "trumpsOut", text: cap(SUIT_NAME[t]) + " are trumps. You hold " + a + " of them and dummy " + b + ". You have played " + NUM[rounds] + " round" + (rounds > 1 ? "s" : "") + " of trumps and both opponents followed each time. How many trumps do the opponents still hold?",
        opts: numOpts(rnd, ans, 0, 6), ans: String(ans),
        why: "13 − " + (a + b) + " (yours and dummy's) = " + out + " were out at the start. " + cap(NUM[rounds]) + " round" + (rounds > 1 ? "s" : "") + " with both following took " + 2 * rounds + ": " + out + " − " + 2 * rounds + " = " + ans + "." +
          (ans === 0 ? " Trumps are drawn: your winners in the other suits are safe from ruffs." : ans === 1 ? " One is still out: draw it, unless you need dummy's trumps for ruffing." : " Keep counting as you draw them.") };
    },
    finesse(rnd) {
      const fit = pick(rnd, [7, 8, 8, 9, 9, 10]), s = int(rnd, 0, 3), m = 13 - fit;
      const sp = shuffle(rnd, [7, 6, 5, 4, 3, 2, 1, 0]), mine = sp.slice(0, fit - 3);   // the ten stays with the defenders
      const n2 = Math.floor(fit / 2) - (fit === 8 && rnd() < 0.5 ? 1 : 0);
      const dummy = mine.slice(0, n2), decl = [12, 11, 9].concat(mine.slice(n2));
      const o = queenOdds(m), f = o.finesse > o.drop;
      const opts = ["Finesse: cash the ace, then lead from dummy towards the jack", "Play for the drop: cash the ace and king"];
      return { gen: "finesse", text: "You must not lose a trick in this suit, and you have plenty of ways to reach both hands. Which play gives the better chance?",
        show: ["You: " + holding(s, decl), "Dummy: " + holding(s, dummy), "The defenders hold the queen and " + (m - 1) + " other card" + (m > 2 ? "s" : "")], opts, ans: opts[f ? 0 : 1],
        why: "With " + fit + " cards between you, the defenders hold " + m + ". The drop works when the queen falls under the ace and king, alone or with one other card: " + pct(o.drop) +
          ". The finesse works when East, who plays before your jack, holds the queen (with at most two others), or when it is alone: " + pct(o.finesse) + ". " +
          (fit >= 9 ? "With nine or more cards, play for the drop" : "With eight or fewer, finesse") + " (“eight ever, nine never”)." };
    },
    lead(rnd) {
      const r = pick(rnd, LEAD_RULES), hold = r.mk(rnd), s = int(rnd, 0, 3);
      const nt = r.suit ? false : rnd() < 0.5;
      const trump = nt ? 4 : pick(rnd, [0, 1, 2, 3].filter(x => x !== s));
      const contract = (nt ? pick(rnd, [1, 3, 3]) : pick(rnd, [2, 3, 4, 4])) + STRAIN_SYM[trump];
      const a = r.ans(desc(hold));
      return { gen: "lead", text: "Against " + contract + " you have decided to lead " + SUIT_NAME[s] + ", holding " + holding(s, hold) + ". Which card do you lead?",
        opts: desc(hold).map(x => RANKS[x] + SUIT_SYM[s]), ans: RANKS[a] + SUIT_SYM[s], why: r.rule + " Here: the " + RANKS[a] + "." };
    },
    attitude(rnd) {
      const t = pick(rnd, ATTITUDE), s = int(rnd, 0, 3), trump = pick(rnd, [0, 1, 2, 3].filter(x => x !== s));
      const mine = t.mk(rnd), led = t.led;
      const dummy = spots(rnd, 3, 8, mine.concat([led]));
      const contract = pick(rnd, [2, 3, 4, 4]) + SUIT_SYM[trump];
      const lowest = Math.min.apply(null, mine);
      const enc = t.enc, card = enc ? desc(mine).find(x => x >= 4 && x <= 7 && x !== lowest) : lowest;
      return { gen: "attitude", text: "Against " + contract + ", partner leads the " + RANKS[led] + SUIT_SYM[s] + ". Dummy has " + holding(s, dummy) + " and plays low. You hold " + holding(s, mine) + ". Which card do you play?",
        opts: desc(mine).map(x => RANKS[x] + SUIT_SYM[s]), ans: RANKS[card] + SUIT_SYM[s],
        why: t.rule + " " + (enc ? "A high spot card, the " + RANKS[card] + ", asks partner to go on." : "Your lowest card, the " + RANKS[card] + ", says you do not want the suit continued.") };
    },
    count(rnd) {
      const n = pick(rnd, [2, 3]), s = int(rnd, 0, 3), mine = spots(rnd, n, 6, []);
      const nt = rnd() < 0.5, trump = nt ? 4 : pick(rnd, [0, 1, 2, 3].filter(x => x !== s));
      const contract = (nt ? 3 : 4) + STRAIN_SYM[trump];
      const card = n % 2 ? Math.min.apply(null, mine) : Math.max.apply(null, mine);
      return { gen: "count", text: "Against " + contract + ", declarer leads a " + SUIT_ONE[s] + " towards the ace and king in dummy, and you will not win the trick. You hold " + holding(s, mine) + ". Which card tells partner how many you hold?",
        opts: desc(mine).map(x => RANKS[x] + SUIT_SYM[s]), ans: RANKS[card] + SUIT_SYM[s],
        why: n % 2 ? "You hold three, an odd number: play your lowest card. That is a count signal; partner can then work out how many declarer holds." : "You hold two, an even number: play the higher card now and the lower one next time (high, then low). That is a count signal; partner can then work out how many declarer holds." };
    },
    secondThird(rnd) {
      const s = int(rnd, 0, 3), nt = rnd() < 0.5, trump = nt ? 4 : pick(rnd, [0, 1, 2, 3].filter(x => x !== s));
      const contract = (nt ? 3 : 4) + STRAIN_SYM[trump];
      if (rnd() < 0.5) {
        const hon = pick(rnd, [12, 11, 10]), mine = [hon].concat(spots(rnd, 2, 7, []));
        const dummy = spots(rnd, 3, 7, mine), led = Math.min.apply(null, dummy);
        return { gen: "secondThird", text: "Against " + contract + ", declarer leads the " + RANKS[led] + SUIT_SYM[s] + " from dummy (" + holding(s, dummy) + ") and you play next. You hold " + holding(s, mine) + ". Which card?",
          opts: desc(mine).map(x => RANKS[x] + SUIT_SYM[s]), ans: RANKS[Math.min.apply(null, mine)] + SUIT_SYM[s],
          why: "Second hand low: keep your " + RANKS[hon] + " for later. Partner plays last to this trick and may win it, and declarer still has to guess where your high card is." };
      }
      const t = pick(rnd, THIRD), mine = t.mk(rnd);
      const rest = spots(rnd, 4, 7, mine), led = rest[0], dummy = rest.slice(1), low = Math.min.apply(null, dummy);
      return { gen: "secondThird", text: "Against " + contract + ", partner leads the " + RANKS[led] + SUIT_SYM[s] + ". Dummy has " + holding(s, dummy) + " and plays the " + RANKS[low] + ". You hold " + holding(s, mine) + ". Which card?",
        opts: desc(mine).map(x => RANKS[x] + SUIT_SYM[s]), ans: RANKS[t.ans] + SUIT_SYM[s], why: t.rule };
    },
    score(rnd) {
      const [level, strain] = pick(rnd, [[3, 4], [4, 2], [4, 3], [4, 3], [5, 0], [5, 1], [2, 2], [2, 3], [1, 4], [3, 0], [6, 3], [6, 4], [2, 4], [3, 2], [1, 3], [7, 2]]);
      const k = { level, strain, doubled: rnd() < 0.15 ? 1 : 0 }, vul = rnd() < 0.5, need = level + 6;
      const tricks = Math.max(0, Math.min(13, need + pick(rnd, [-2, -1, 0, 0, 0, 1, 2])));
      const sc = E.scoreDeal(k, tricks, vul).score;
      const cand = [E.scoreDeal(k, tricks, !vul).score, sc + 50, sc - 50, sc + (sc > 0 ? 250 : -100), sc > 0 ? sc - 250 : sc + 100, k.doubled ? E.scoreDeal(Object.assign({}, k, { doubled: 0 }), tricks, vul).score : sc + 30];
      const opts = [sc];
      for (const x of shuffle(rnd, cand)) if (opts.length < 4 && !opts.includes(x) && x !== 0) opts.push(x);
      for (let d = 20; opts.length < 4; d += 10) if (!opts.includes(sc + d)) opts.push(sc + d);
      const lines = E.scoreDeal(k, tricks, vul).lines;
      return { gen: "score", contract: k, tricks, vul, text: E.contractText(k) + ", declarer " + (vul ? "vulnerable" : "not vulnerable") + ", takes " + tricks + " tricks. What does declarer's side score?",
        opts: opts.sort((a, b) => a - b).map(signed), ans: signed(sc),
        why: lines.map(l => l[0] + ": " + signed(l[1])).join("; ") + ". Total " + signed(sc) + (sc < 0 ? ": the defenders score " + (-sc) + "." : ".") };
    },
    imps(rnd) {
      const diff = pick(rnd, [20, 30, 50, 60, 90, 110, 130, 140, 170, 190, 200, 230, 300, 330, 420, 450, 470, 500, 530, 620, 650, 790, 800, 1000, 1100, 1430]);
      const n = E.imps(diff), lo = n ? E.IMP_BOUNDS[n - 1] + 10 : 0, hi = E.IMP_BOUNDS[n];
      return { gen: "imps", text: "Teams scoring: on this deal your team gains " + diff + " points (your score at one table plus your teammates' score at the other). How many IMPs is that?",
        opts: numOpts(rnd, n, 0, 24), ans: String(n),
        why: "On the IMP scale a difference of " + lo + " to " + hi + " points is worth " + n + " IMP" + (n === 1 ? "" : "s") + ". The scale grows slowly, so one huge swing cannot decide a whole match." };
    },
    slamLevel(rnd) {
      const z = pick(rnd, [[19, 23, 0], [26, 31, 1], [33, 36, 2], [37, 39, 3]]), pts = int(rnd, z[0], z[1]);
      const opts = ["A part-score", "Game", "A small slam", "A grand slam"];
      return { gen: "slamLevel", text: "You and partner have about " + pts + " points together and a good trump fit, and no key card is missing. What should you bid?",
        opts, ans: opts[z[2]], why: "About 25 points make game, 33 a small slam (12 tricks) and 37 a grand slam (all 13). With " + pts + ": " + opts[z[2]].toLowerCase() + "." };
    },
    rkcb(rnd) {
      const T = pick(rnd, [2, 3, 2, 3, 0, 1]), k = int(rnd, 0, 4), q = rnd() < 0.5;
      const keys = [cardOf(0, 12), cardOf(1, 12), cardOf(2, 12), cardOf(3, 12), cardOf(T, 11)];
      const mineKeys = shuffle(rnd, keys).slice(0, k), avoid = keys.concat([cardOf(T, 10)]);
      const hand = mineKeys.slice();
      if (q) hand.push(cardOf(T, 10));
      const pool = shuffle(rnd, DECK.filter(c => !avoid.includes(c)));
      const trumps = pool.filter(c => suitOf(c) === T).slice(0, Math.max(0, int(rnd, 3, 4) - hand.filter(c => suitOf(c) === T).length));
      hand.push.apply(hand, trumps);
      for (const c of pool) { if (hand.length >= 13) break; if (!hand.includes(c)) hand.push(c); }
      const ans = k === 1 || k === 4 ? bid(5, 0) : k === 0 || k === 3 ? bid(5, 1) : bid(5, q ? 3 : 2);
      const names = E.sortHand(mineKeys).map(cn);
      return { gen: "rkcb", text: cap(SUIT_NAME[T]) + " are agreed as trumps and partner bids 4NT, Roman Key Card Blackwood (1430). What do you answer?",
        hand: E.sortHand(hand), trumpSuit: T, opts: [bid(5, 0), bid(5, 1), bid(5, 2), bid(5, 3)].map(ct), ans: ct(ans),
        why: "Your key cards (the four aces and the trump king): " + (k ? names.join(" ") + ", " + NUM[k] : "none") + (k === 2 ? (q ? ", with the queen of trumps" : ", without the queen of trumps") : "") + ". 1430 answers: 5♣ one or four, 5♦ none or three, 5♥ two without the trump queen, 5♠ two with it." };
    }
  };

  // Opening leads: holdings (ranks, high to low) and the card the standard rules (and the computer) lead.
  const LEAD_RULES = [
    { mk: rnd => [12, 11].concat(spots(rnd, int(rnd, 1, 2), 7)), ans: h => h[0], rule: "From the ace and king, lead the ace: it wins the trick, you see dummy, and partner signals whether to go on." },
    { mk: rnd => [11, 10, 9].concat(spots(rnd, int(rnd, 0, 2), 7)), ans: h => h[0], rule: "Top of touching honours: from K-Q-J lead the king. It is safe and starts to set up tricks for your side." },
    { mk: rnd => [10, 9, 8].concat(spots(rnd, int(rnd, 0, 2), 6)), ans: h => h[0], rule: "Top of touching honours: from Q-J-10 lead the queen." },
    { mk: rnd => [9, 8, 7].concat(spots(rnd, int(rnd, 0, 1), 5)), ans: h => h[0], rule: "Top of a sequence: from J-10-9 lead the jack." },
    { suit: true, mk: rnd => [11, 10].concat(spots(rnd, int(rnd, 1, 2), 7)), ans: h => h[0], rule: "Against a suit contract two touching honours are enough: from K-Q-x lead the king." },
    { suit: true, mk: rnd => [10, 9].concat(spots(rnd, int(rnd, 1, 2), 6)), ans: h => h[0], rule: "Against a suit contract, from Q-J-x lead the queen." },
    { mk: rnd => [pick(rnd, [11, 10, 9])].concat(spots(rnd, int(rnd, 3, 4), 7)), ans: h => h[3], rule: "Fourth highest from your longest suit headed by an honour: count down four cards from the top." },
    { mk: rnd => [pick(rnd, [11, 10, 9])].concat(spots(rnd, 2, 7)), ans: h => h[2], rule: "With three cards headed by an honour, lead the lowest: the honour stays to win a trick later." },
    { mk: rnd => spots(rnd, 3, 7, []), ans: h => h[0], rule: "Top of nothing: with three small cards lead the highest, so partner knows you have no honour there." },
    { suit: true, mk: rnd => spots(rnd, 2, 7, []), ans: h => h[0], rule: "From a doubleton lead the top card. When you follow with the lower one, partner sees you are out and can give you a ruff." }
  ];
  // Attitude signals when partner leads an honour against a suit contract (what the computer defenders do too).
  const hiLo = rnd => [int(rnd, 4, 7), int(rnd, 0, 3)];
  const ATTITUDE = [
    { led: 12, enc: true, mk: rnd => [10].concat(hiLo(rnd)), rule: "Partner's ace usually comes from A-K. With the queen, encourage: the king and then your queen can take the first three tricks." },
    { led: 11, enc: true, mk: rnd => [12].concat(hiLo(rnd)), rule: "Partner's king comes from K-Q. With the ace, encourage: your side owns the suit." },
    { led: 12, enc: true, mk: rnd => hiLo(rnd), rule: "With a doubleton and trumps left, encourage: partner cashes the king and plays a third round for you to ruff." },
    { led: 12, enc: false, mk: rnd => spots(rnd, 3, 7, []), rule: "No honour to help partner: discourage." },
    { led: 12, enc: false, mk: rnd => [9].concat(spots(rnd, 2, 7, [])), rule: "The jack does not help after partner's ace-king: discourage." },
    { led: 11, enc: false, mk: rnd => spots(rnd, 3, 7, []), rule: "Without the ace or the jack-ten there is nothing to ask for: discourage." }
  ];
  const THIRD = [
    { mk: () => [11, 3, 1], ans: 11, rule: "Third hand high: play the king. It wins if declarer lacks the ace; if not, it forces the ace out and promotes partner's cards." },
    { mk: () => [10, 9, 2], ans: 9, rule: "Third hand high, but with touching honours play the lower one: the jack. When it forces out declarer's ace or king, partner knows you also hold the queen." },
    { mk: () => [11, 10, 0], ans: 10, rule: "Third hand high, the lower of touching honours: the queen. If declarer wins with the ace, partner knows you hold the king." },
    { mk: () => [12, 5, 2], ans: 12, rule: "Third hand high: win with the ace, then return partner's suit." }
  ];
  // the "third hand" holdings above use fixed spot cards; give them random ones instead
  THIRD.forEach(t => { const base = t.mk(); t.mk = rnd => base.filter(r => r >= 9).concat(spots(rnd, base.filter(r => r < 9).length, 7, [])); });

  // ---------- Lessons ----------
  // h(demo) returns the lesson's HTML; demo(["5H", "QH"]) draws cards. live: an interactive demonstration below
  // the text: "trick", "hand", "finesse", "score", or {examples: [generator names]} for worked examples.
  const splitTable = (k) => '<table class="mini"><tr><th>Split</th><th>Chance</th></tr>' + E.splitOdds(k).map(o => "<tr><td>" + o.a + "-" + o.b + "</td><td>" + pct(o.p) + "</td></tr>").join("") + "</table>";
  const MODULES = [
    { key: "basics", t: "Tricks and trumps", skill: "Card play basics", ic: "♠", blurb: "What a trick is, following suit, trumps, and what a contract promises.",
      gens: ["trick", "tricksNeeded", "follow", "higherBid"],
      lessons: [
        { t: "Tricks", live: "trick", h: demo => `
          <p>Bridge is played by four players in two partnerships. Partners sit opposite: you (South) and North against East and West. Each player gets 13 cards.</p>
          <p>A <b>trick</b> is one card from each player, played in turn clockwise. The first card is the <b>lead</b>. Everyone else must <b>follow suit</b>: play a card of the suit led, if they have one.</p>
          ${demo(["5H", "QH", "9H", "KH"])}
          <p>The highest card of the suit led wins (ace high, two low). Here the king of hearts wins. The winner leads to the next trick. A deal has 13 tricks.</p>
          <p>With no card in the suit led you may play any card, but it cannot win unless it is a trump (next lesson). Try it below: the app deals tricks and works out the winner.</p>` },
        { t: "Trumps", h: demo => `
          <p>Most deals are played with one suit as <b>trumps</b>. A trump beats every card of the other suits.</p>
          ${demo(["AD", "4D", "2S", "9D"])}
          <p>With spades as trumps, the 2♠ wins: that player had no diamonds and <b>ruffed</b>. If two players ruff, the higher trump wins.</p>
          <p>A deal can also be played in <b>no trumps</b> (NT): then the highest card of the suit led always wins.</p>
          <p>The side that chose trumps usually <b>draws trumps</b> early: it leads trumps until the opponents have none, so they cannot ruff its winners.</p>` },
        { t: "The contract", h: () => `
          <p>Before the play comes the <b>bidding</b>. A bid names a number and a suit: <b>4♠</b> promises 6 + 4 = 10 tricks with spades as trumps. The first six tricks (the "book") are free, so a bid of 1 means 7 tricks.</p>
          <p>Each bid must be higher than the last: a higher number, or the same number in a higher suit. The order is ♣ (lowest), ♦, ♥, ♠, NT (highest).</p>
          <p>The bidding ends after three passes in a row. The last bid is the <b>contract</b>. The player on the winning side who first named its suit is <b>declarer</b>; declarer's partner is <b>dummy</b>, whose cards go face up after the opening lead. In this app you play both hands whenever your side declares.</p>
          <p><b>Double</b> says "I think you will fail" and raises the score either way. <b>Redouble</b> answers "I think we will make it".</p>` }
      ] },
    { key: "valuation", t: "Valuing your hand", skill: "Hand valuation", ic: "♥", blurb: "High-card points, shape, balanced hands and the losing trick count.",
      gens: ["hcp", "balanced", "losers", "together"],
      lessons: [
        { t: "Points", h: demo => `
          <p>To judge a hand, count <b>high-card points</b>: ace 4, king 3, queen 2, jack 1. The deck has 40, so an average hand has 10.</p>
          ${demo(["AS", "KH", "QD", "JC"])}
          <ul>
            <li><b>12 or more</b>: open the bidding.</li>
            <li><b>25</b> between you and partner: usually enough for <b>game</b> (3NT, 4♥, 4♠, or 5 of a minor with about 28).</li>
            <li><b>33</b> between you: a <b>small slam</b> (12 tricks). <b>37</b>: a grand slam (all 13).</li>
          </ul>
          <p>Bidding is a conversation: each bid tells partner a range of points and something about your suits, so together you can add up your strength.</p>` },
        { t: "Shape and losers", live: "hand", h: () => `
          <p><b>Shape</b> is how your 13 cards split among the suits, longest first: 5-3-3-2, 4-4-4-1 and so on. A <b>balanced</b> hand has no singleton or void and at most one doubleton: 4-3-3-3, 4-4-3-2 or 5-3-3-2. Balanced hands suit no trumps.</p>
          <p><b>Long suits</b> add tricks once the high cards are gone. When opening, the app adds a point for each card over four in a suit. With 10 or 11 points, open anyway if your points plus the lengths of your two longest suits reach 20 (the <b>rule of 20</b>).</p>
          <p><b>Short suits</b> help only once you have found a trump fit, because then you can ruff there: void 5, singleton 3, doubleton 1.</p>
          <p>The <b>losing trick count</b> looks at the top three cards of each suit and counts the missing ace, king and queen (a void has none, a singleton at most one, a doubleton at most two). An opening hand has about seven losers. With a fit, 24 minus both hands' losers estimates how many tricks you can make.</p>
          <p>Deal yourself hands below: the app counts each one the way the computer players do.</p>` }
      ] },
    { key: "bidding", t: "Opening and responding", skill: "Constructive bidding", ic: "♦", blurb: "Opening bids, answering partner, and Stayman and transfers over 1NT.",
      gens: ["opening", "response", "overNT"],
      lessons: [
        { t: "Opening bids", live: { examples: ["opening"] }, h: () => `
          <p>The computer, your partner and the Hint all bid the same Standard American system:</p>
          <ul>
            <li><b>1♥ or 1♠</b>: 12 to 21 points and five or more cards in the suit.</li>
            <li><b>1♣ or 1♦</b>: 12 to 21 points without a five-card major; the longer minor (1♣ with three of each).</li>
            <li><b>1NT</b>: 15 to 17 points, balanced. <b>2NT</b>: 20 or 21, balanced.</li>
            <li><b>2♣</b>: 22 or more, artificial and forcing; partner answers 2♦ to wait.</li>
            <li><b>2♦, 2♥, 2♠</b>: a weak two, 5 to 10 points and a good six-card suit. <b>3 or 4 of a suit</b>: a preempt with seven or eight cards and a weak hand.</li>
          </ul>
          <p>Below, the app deals hands and shows what the system opens, and why.</p>` },
        { t: "Answering partner", live: { examples: ["response"] }, h: () => `
          <p>With 6 or more points, keep the bidding open for partner:</p>
          <ul>
            <li><b>Raise</b> partner's major with three or more cards: to 2 with 6 to 10, to 3 (a limit raise) with 11 or 12, to game with 13 or more. A minor needs four-card support.</li>
            <li>A <b>new suit</b> at the 1 level shows four or more cards and 6 or more points; at the 2 level, 11 or more. A new suit is forcing: opener must bid again.</li>
            <li><b>1NT</b>: 6 to 10 and nothing better. <b>2NT</b>: 13 to 15 balanced; <b>3NT</b>: 16 to 17.</li>
          </ul>
          <p>Opener's second bid then shows the range: about 12 to 14 (minimum), 15 to 17, or 18 to 21 (jumps).</p>` },
        { t: "Over partner's 1NT", live: { examples: ["overNT"] }, h: () => `
          <p>Partner's 1NT says 15 to 17, balanced, so you can often place the contract at once: pass with fewer than 8, 2NT to invite with 8 or 9, 3NT with 10 to 15.</p>
          <ul>
            <li><b>Stayman</b>, 2♣: asks for a four-card major (8+ points). Partner answers 2♦ (none), 2♥ (four hearts, maybe spades too) or 2♠ (four spades).</li>
            <li><b>Jacoby transfers</b>: 2♦ shows five or more hearts and 2♥ five or more spades; partner bids the suit. The strong hand becomes declarer, with its cards hidden.</li>
            <li>With conventions on your card: <b>Texas</b> (4♦ / 4♥ = transfer to game in the major) and <b>Gerber</b> (4♣ asks for aces).</li>
          </ul>` }
      ] },
    { key: "competition", t: "Competitive bidding", skill: "Competitive bidding", ic: "♣", blurb: "Overcalls, takeout doubles, and the two-suited overcalls.",
      gens: ["overcall", "advance"],
      lessons: [
        { t: "Overcalls and doubles", live: { examples: ["overcall"] }, h: () => `
          <p>When an opponent opens, you can still compete:</p>
          <ul>
            <li><b>Overcall</b> with a good five-card suit and about 8 to 16 points. It takes away bidding space and suggests a lead to partner. Vulnerable, be a little more careful.</li>
            <li><b>1NT overcall</b>: 15 to 18 points, balanced, with a stopper (a sure trick) in their suit.</li>
            <li><b>Takeout double</b>: opening values, short in their suit and support for the others. It asks partner to choose a suit.</li>
          </ul>
          <p>After an overcall on your left, opener's partner can make a <b>negative double</b> (7+ points and four cards in the unbid major).</p>` },
        { t: "Answering a takeout double", live: { examples: ["advance"] }, h: () => `
          <p>When partner doubles for takeout you must answer, even with no points: partner is asking. Bid your longest unbid suit, a major first if you can; jump a level with 9 to 11 points.</p>
          <p>Bid no trumps with a stopper in their suit. Pass only with long, strong trumps in their suit: then the double is played for penalties.</p>` },
        { t: "Two-suited overcalls", h: () => `
          <p>Two conventions on your card show two five-card suits with one bid (8 to 17 points):</p>
          <ul>
            <li><b>Michaels</b>: a cue bid of their suit. Over 1♣ or 1♦ it shows both majors; over 1♥ or 1♠, the other major and a minor (partner's 2NT asks which).</li>
            <li><b>Unusual 2NT</b>: a jump to 2NT shows the two lowest unbid suits, both minors over a major.</li>
          </ul>
          <p>Partner picks the better fit, jumping with a good hand. Turn either off in Settings, Bidding, Convention card.</p>` }
      ] },
    { key: "declarer", t: "Declarer play", skill: "Declarer play", ic: "♠", blurb: "Counting tricks, drawing trumps, the finesse and the odds behind it.",
      gens: ["sureTricks", "trumpsOut", "finesse"],
      lessons: [
        { t: "Counting tricks", h: () => `
          <p>Before playing to the first trick, stop and count. In no trumps count your <b>sure tricks</b>: top cards you can cash without giving up the lead, at most as many in a suit as the longer hand has cards. A-K-Q opposite 4-3 is three sure tricks; A-K opposite Q is only two.</p>
          <p>If you are short, look for extra tricks: <b>set up a long suit</b> (play it until the defenders' cards are gone, then the small cards win), take a <b>finesse</b>, or in a suit contract <b>ruff losers</b> in the hand with fewer trumps.</p>
          <p>Play the high cards from the <b>shorter hand first</b>, so the suit does not get stuck in one hand.</p>` },
        { t: "Trumps", h: () => `
          <p>In a suit contract count your <b>losers</b> instead: tricks you might lose in each suit, looking from declarer's hand. Then decide how to get rid of the extra ones: ruff them in dummy, discard them on dummy's winners, or finesse.</p>
          <p><b>Draw trumps</b> early unless you need dummy's trumps for ruffing. Count them as they go: 13 minus yours and dummy's is what the defenders hold, and each round where both follow takes two.</p>
          <p>Ruffing in the hand with <b>fewer</b> trumps gains a trick; ruffing in the long hand usually does not.</p>` },
        { t: "The finesse", live: "finesse", h: demo => `
          <p>A <b>finesse</b> tries to win a trick with a card that is not the highest, hoping the higher one sits on the right side.</p>
          ${demo(["AH", "QH"])}
          <p>With A-Q in dummy and the king missing, lead <b>towards</b> dummy from your hand. If West plays low, play the queen: it wins whenever West holds the king, half the time. Leading the queen from dummy instead would never work.</p>
          <p>Missing the queen, you can finesse or play for the <b>drop</b> (cash the ace and king and hope it falls). The old saying is "eight ever, nine never": finesse with eight cards, play for the drop with nine. The lab below works out the exact chances and then tries both plays on random layouts.</p>` },
        { t: "How suits break", h: () => `
          <p>The cards you do not hold split between the defenders by chance. These are the chances before any card is played, worked out by the app from the number of ways to deal the cards:</p>
          <p><b>Three missing</b> ${splitTable(3)}</p>
          <p><b>Four missing</b> ${splitTable(4)}</p>
          <p><b>Five missing</b> ${splitTable(5)}</p>
          <p><b>Six missing</b> ${splitTable(6)}</p>
          <p>An odd number of cards tends to split as evenly as possible; an even number usually does not (4-2 is more likely than 3-3). Late in a deal the computer players and the Hint go further: they deal the unseen cards many times, consistent with the bidding and the play so far, solve each layout exactly, and choose the card that does best on average.</p>` }
      ] },
    { key: "defence", t: "Defence", skill: "Defence", ic: "♥", blurb: "Opening leads, second hand low, third hand high, and signals.",
      gens: ["lead", "attitude", "count", "secondThird"],
      lessons: [
        { t: "Opening leads", live: { examples: ["lead"] }, h: () => `
          <p>The opening lead is the one card defenders choose blind. Lead partner's suit if partner bid one. Otherwise:</p>
          <ul>
            <li><b>Top of touching honours</b>: K from K-Q-J, Q from Q-J-10, J from J-10-9; against a suit contract two honours do (K from K-Q-x). A from A-K.</li>
            <li><b>Fourth highest</b> from your longest suit headed by an honour, especially against no trumps.</li>
            <li><b>Low from three to an honour</b> (K-7-4: lead the 4); <b>top of nothing</b> from three small cards.</li>
            <li>Against a suit contract, a <b>doubleton</b> or singleton can win a ruff; avoid leading away from an ace.</li>
          </ul>` },
        { t: "Second and third hand", live: { examples: ["secondThird"] }, h: () => `
          <p><b>Second hand low</b>: when declarer leads, the next player usually plays low. Partner plays last to the trick and can decide.</p>
          <p><b>Third hand high</b>: when partner leads, play high to win the trick or force out declarer's honour. With touching honours play the <b>lower</b> one (J from Q-J): it tells partner about the card above it.</p>
          <p><b>Cover an honour with an honour</b> when declarer or dummy leads one: it can promote a card in partner's hand.</p>` },
        { t: "Signals", live: { examples: ["attitude", "count"] }, h: () => `
          <p>Defenders talk with the cards they play. The computer defenders give and read these signals, and the Hint explains them:</p>
          <ul>
            <li><b>Attitude</b>: when partner leads, a high spot card (6 to 9) says "go on with this suit", your lowest card says "no".</li>
            <li><b>Count</b>: when declarer leads a suit, play high then low with an even number of cards, lowest first with an odd number. Partner can then count declarer's cards.</li>
            <li><b>Discards</b>: throw a low card from a suit you do not want led.</li>
          </ul>` }
      ] },
    { key: "slams", t: "Slams and scoring", skill: "Slams and scoring", ic: "♦", blurb: "How the score is counted, IMPs, and bidding slams with Blackwood.",
      gens: ["score", "imps", "slamLevel", "rkcb"],
      lessons: [
        { t: "Scoring", live: "score", h: () => `
          <p>If declarer makes the contract, declarer's side scores <b>trick points</b> for the tricks bid beyond six: ♣ and ♦ 20 each, ♥ and ♠ 30, NT 40 for the first and 30 after.</p>
          <p>100 or more trick points is a <b>game</b> (3NT, 4♥, 4♠, 5♣, 5♦): a bonus of 300, or 500 when <b>vulnerable</b>. Less is a part-score: 50. A small slam adds 500 (750 vulnerable), a grand slam 1000 (1500). Overtricks score 20 or 30 each.</p>
          <p>If the contract fails, the defenders score 50 a trick (100 vulnerable); doubled, much more. Try any result in the calculator below.</p>` },
        { t: "Teams and pairs", h: () => `
          <p>In <b>duplicate</b> bridge every table plays the same deals, so luck in the cards cancels out. Your score on a deal is compared with the other tables.</p>
          <p><b>Teams (IMPs)</b>: the difference between your score and the other table's is turned into International Match Points on a slowly growing scale: 20 to 40 points is 1 IMP, 450 to 490 is 10, 1500 to 1740 is 17. Bid games and slams that are likely to make; do not risk them for an overtrick.</p>
          <p><b>Pairs (matchpoints)</b>: you score 2 for every other pair you beat on the deal and 1 for a tie. Every 10 points count, so overtricks matter and 3NT beats 4♥ when both make the same tricks.</p>` },
        { t: "Bidding slams", h: () => `
          <p>A slam needs the points (about 33 for 12 tricks) and the <b>controls</b>: the defenders must not be able to cash two quick tricks.</p>
          <p><b>Roman Key Card Blackwood</b> (on your convention card): once a trump suit is agreed, 4NT asks for the five <b>key cards</b>, the four aces and the trump king. Answers (1430): 5♣ one or four, 5♦ none or three, 5♥ two without the trump queen, 5♠ two with it. Missing two key cards, stop at the five level; missing one, bid the small slam; with all of them, 5NT asks for kings on the way to a grand slam.</p>
          <p>After partner's 1NT or 2NT, <b>Gerber</b> (4♣) asks for aces instead: 4♦ none or four, 4♥ one, 4♠ two, 4NT three.</p>` }
      ] }
  ];

  // ---------- Exercises, mastery checks and progress ----------
  const CHECK_LEN = 5, PASS_MARK = 4;
  const modIndex = key => MODULES.findIndex(m => m.key === key);
  function question(mod, rnd, ctx, gen) {
    const m = typeof mod === "number" ? MODULES[mod] : MODULES[modIndex(mod)];
    const g = gen || pick(rnd, m.gens);
    const q = GEN[g](rnd, ctx || {});
    q.mod = m.key;
    return q;
  }
  // A mastery check: five questions covering every kind of exercise in the module at least once where possible.
  function makeCheck(mod, rnd, ctx) {
    const m = typeof mod === "number" ? MODULES[mod] : MODULES[modIndex(mod)];
    const order = shuffle(rnd, m.gens), qs = [];
    for (let i = 0; i < CHECK_LEN; i++) qs.push(question(m.key, rnd, ctx, order[i % order.length]));
    return qs;
  }
  const blank = () => ({ read: [], asked: 0, right: 0, best: 0, tries: 0, mastered: false, at: null });
  function skillOf(prog, key) {
    prog.academy = prog.academy || {};
    prog.academy[key] = Object.assign(blank(), prog.academy[key] || {});
    return prog.academy[key];
  }
  function markRead(prog, key, i) { const s = skillOf(prog, key); if (!s.read.includes(i)) s.read.push(i); }
  function recordAnswer(prog, key, ok) { const s = skillOf(prog, key); s.asked++; if (ok) s.right++; }
  function recordCheck(prog, key, score, when) {
    const s = skillOf(prog, key), passed = score >= PASS_MARK, first = passed && !s.mastered;
    s.tries++; s.best = Math.max(s.best, score);
    if (passed) { s.mastered = true; s.at = s.at || when || null; }
    return { passed, first };
  }
  // Where a skill stands, from your own answers only.
  function status(prog, key) {
    const m = MODULES[modIndex(key)], s = skillOf(prog, key);
    const acc = s.asked ? s.right / s.asked : 0;
    const stage = s.mastered ? "Mastered" : s.asked >= 10 && acc >= 0.7 ? "Ready for the check" : s.read.length || s.asked ? "Learning" : "Not started";
    // a 0-100 bar: lessons read count for a third, exercises (accuracy, up to 10 answers) a third, the check a third
    const bar = Math.round(100 * (s.read.length / m.lessons.length) / 3 + 100 * acc * Math.min(1, s.asked / 10) / 3 + (s.mastered ? 100 / 3 : 100 * s.best / CHECK_LEN / 3 * 0.8));
    return { key, title: m.t, skill: m.skill, read: s.read.length, lessons: m.lessons.length, asked: s.asked, right: s.right, acc, best: s.best, tries: s.tries, mastered: s.mastered, at: s.at, stage, bar: Math.min(100, bar) };
  }
  // Version 1 to 4 lessons (Tricks, Trumps, Contract, Points, First bids, Play tips, Scoring) map onto the modules.
  const OLD = [["basics", 0], ["basics", 1], ["basics", 2], ["valuation", 0], ["bidding", 0], ["declarer", 0], ["slams", 0]];
  function migrate(prog) {
    if (prog.academyFrom) return prog;
    (prog.lessons || []).forEach(i => { if (OLD[i]) markRead(prog, OLD[i][0], OLD[i][1]); });
    prog.academyFrom = 4;
    return prog;
  }

  const api = { MODULES, GEN, LEAD_RULES, ATTITUDE, THIRD, CHECK_LEN, PASS_MARK, question, makeCheck, skillOf, markRead, recordAnswer, recordCheck, status, migrate, queenOdds, simulateQueen, sureCount, modIndex };
  root.BridgeAcademy = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
