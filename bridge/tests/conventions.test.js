// Conventions from the convention card: every one is chosen on textbook hands, explained, answered and
// followed up; with no card the system is unchanged (version 3 deals keep their meanings).
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../engine.js");
const B = require("../bidding.js");

const hand = s => {   // "AKQ2.K32.Q4.J432" = spades.hearts.diamonds.clubs
  const parts = s.split(".");
  const out = [];
  [3, 2, 1, 0].forEach((suit, i) => { for (const ch of parts[i]) if (ch !== "-") out.push(E.cardOf(suit, "23456789TJQKA".indexOf(ch))); });
  assert.equal(out.length, 13, s);
  return out;
};
const ALL = B.ALL_CONV;
const P = { t: "pass" };
const c = t => t === "P" ? P : t === "X" ? { t: "x" } : { t: "bid", level: +t[0], strain: "CDHSN".indexOf(t[1]) };
const seq = s => s ? s.split(" ").map(c) : [];
// dealer North (0); the hand given is for the player whose turn it is
const pick = (calls, h, conv) => E.callText(B.choose(0, seq(calls), hand(h), [false, false], conv === undefined ? ALL : conv).call);
const mean = (calls, call, conv) => B.meaning(0, seq(calls), c(call), conv === undefined ? ALL : conv);

test("3000 computer auctions with every convention on are legal, end, and explained", () => {
  B.debug = true;
  const seen = {};
  try {
    for (let n = 1; n <= 3000; n++) {
      const hands = E.dealCards(n * 104729 + 7), info = E.boardInfo(n);
      const calls = [];
      while (!E.auctionState(info.dealer, calls).over) {
        const seat = E.auctionState(info.dealer, calls).turn;
        const r = B.choose(info.dealer, calls, hands[seat], info.vul, ALL);
        assert.ok(E.isLegal(info.dealer, calls, r.call), "deal " + n);
        const m = B.meaning(info.dealer, calls, r.call, ALL);
        assert.ok(m && typeof m.text === "string" && Array.isArray(m.hcp));
        if (m.conv) seen[m.conv] = true;
        calls.push(r.call);
        assert.ok(calls.length < 60);
      }
    }
  } finally { B.debug = false; }
  for (const k of ["jacoby2nt", "splinter", "texas", "rkcb", "rkcb-answer", "michaels", "unusual"]) assert.ok(seen[k], k + " used in the sweep");
});

test("random calls from South with every convention on never break the computer", () => {
  B.debug = true;
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
  try {
    for (let n = 1; n <= 800; n++) {
      const hands = E.dealCards(n * 13 + 5), info = E.boardInfo(n);
      const calls = [];
      while (!E.auctionState(info.dealer, calls).over) {
        const seat = E.auctionState(info.dealer, calls).turn;
        let call;
        if (seat === 2) {
          const legal = E.legalCalls(info.dealer, calls);
          call = rnd() < 0.4 ? P : legal[Math.min(legal.length - 1, Math.floor(rnd() * Math.min(legal.length, 25)))];
        } else call = B.choose(info.dealer, calls, hands[seat], info.vul, ALL).call;
        B.meaning(info.dealer, calls, call, ALL);
        calls.push(call);
      }
    }
  } finally { B.debug = false; }
});

test("no convention card: the version 3 system is unchanged", () => {
  assert.match(mean("1H P", "2N", null).text, /13 to 15/);
  assert.equal(pick("1H P", "AK2.KQ32.Q43.J32", null), "4♥");
  assert.equal(pick("1N P", "AKQ.KQ2.KQ43.K32", null), "6NT");
  assert.equal(pick("1C", "AKJ92.KQT32.3.32", null), "1♠");
  assert.equal(mean("1C", "2C", null).conv, undefined);
});

test("Jacoby 2NT and opener's answers", () => {
  // South: four hearts, 13 points, no short suit
  assert.equal(pick("1H P", "AK2.KQ32.Q43.J32"), "2NT");
  const m = mean("1H P", "2N");
  assert.equal(m.conv, "jacoby2nt"); assert.ok(m.art && m.forcing); assert.equal(m.agree, 2);
  // opener (North) answers
  assert.equal(pick("1H P 2N P", "A2.AKJ76.Q543.32"), "4♥");          // minimum, no shortness
  assert.equal(pick("1H P 2N P", "A2.AKJ76.KQ43.32"), "3NT");         // 15 to 17
  assert.equal(pick("1H P 2N P", "A2.AKJ76.KQ43.A2"), "3♥");          // 18+
  assert.equal(pick("1H P 2N P", "A.AKJ76.Q5432.32"), "3♠");          // singleton spade
  assert.equal(pick("1H P 2N P", "2.AKJ76.AKJ43.32"), "3♠");          // singleton spade before the second suit
  assert.equal(pick("1H P 2N P", "32.AKJ76.AKJ43.2"), "3♣");
  assert.match(mean("1H P 2N P", "3S").text, /at most one spade/);
  // responder after a minimum: game
  assert.equal(pick("1H P 2N P 4H P", "AK2.KQ32.Q43.J32"), "Pass");
  // responder with slam values after 18+: Blackwood
  assert.equal(pick("1H P 2N P 3H P", "AK2.KQ32.KQ4.K32"), "4NT");
  assert.equal(mean("1H P 2N P 3H P", "4N").conv, "rkcb");
});

test("splinters", () => {
  assert.equal(pick("1S P", "KQ43.AJ54.2.QJ32"), "4♦");
  assert.equal(pick("1H P", "2.AJ54.KQ43.QJ32"), "3♠");
  assert.equal(pick("1S P", "KQ43.2.AJ54.QJ32"), "2NT");             // no heart splinter over 1♠: Jacoby instead
  const m = mean("1S P", "4D");
  assert.equal(m.conv, "splinter"); assert.equal(m.short, 1); assert.equal(m.agree, 3);
  // opener with honours wasted in the short suit signs off; with no waste and extras tries for slam
  assert.equal(pick("1S P 4D P", "AJ765.K32.KQJ.32"), "4♠");
  assert.equal(pick("1S P 4D P", "AJ765.AK2.432.A2"), "4NT");
  assert.equal(pick("1S P 4D P 4S P", "KQ43.AJ54.2.QJ32"), "Pass");
});

test("Texas transfers", () => {
  assert.equal(pick("1N P", "KQT432.A2.K2.432"), "4♥");
  assert.equal(pick("1N P", "32.KQT432.A2.K32"), "4♦");
  assert.equal(pick("1N P", "KQT432.32.32.432"), "2♥");               // too weak for game: ordinary transfer
  assert.equal(mean("1N P", "4H").conv, "texas");
  assert.equal(pick("1N P 4H P", "A5.KQ54.KJ3.QJ32"), "4♠");
  assert.equal(pick("1N P 4H P 4S P", "KQT432.A2.32.432"), "Pass");
  assert.equal(pick("2N P", "KQT432.32.32.432"), "4♥");
});

test("Gerber over 1NT and 2NT", () => {
  assert.equal(pick("1N P", "AKQ.KQ2.KQ43.K32"), "4♣");
  assert.equal(mean("1N P", "4C").conv, "gerber");
  assert.equal(pick("1N P 4C P", "A5.KQ54.KJ3.QJ32"), "4♥");            // one ace
  assert.equal(pick("1N P 4C P", "K5.KQ54.KJ3.QJ32"), "4♦");            // none
  assert.equal(pick("1N P 4C P", "A5.AQ54.AJ3.AJ32"), "4♦");            // four
  assert.equal(pick("1N P 4C P", "A5.AQ54.KJ3.QJ32"), "4♠");            // two
  assert.match(mean("1N P 4C P", "4H").text, /one ace/);
  // the asker: KQ hand with no aces; partner shows one -> three missing -> 4NT to stop
  assert.equal(pick("1N P 4C P 4H P", "KQ2.KQ2.KQ43.KQ2"), "4NT");
  // asker with two aces, partner shows two -> all four
  assert.equal(pick("1N P 4C P 4S P", "AKQ.KQ2.A543.K32"), "6NT");
  assert.equal(pick("1N P 4C P 4S P 4N P", "A5.AQ54.KJ3.QJ32"), "Pass");
  assert.equal(pick("2N P", "K32.Q32.KJ43.KQ2"), "4♣");
  assert.equal(pick("1N P", "AKQ.KQ2.KQ43.K32", null), "6NT");          // without Gerber: straight to slam
});

test("Roman Key Card Blackwood: answers, sign-off, slam and the king ask", () => {
  const before = "1H P 2N P 3H P 4N P";   // hearts agreed by Jacoby, North showed 18+; North answers
  assert.equal(pick(before, "A2.AKJ76.KQ4.Q32"), "5♦");                // A♠ A♥ K♥: three
  assert.equal(pick(before, "A2.AKJ76.KQ4.A32"), "5♣");                // four
  assert.equal(pick(before, "K2.AK876.KQ4.K32"), "5♥");                // A♥ K♥, no queen
  assert.equal(pick(before, "K2.QJ876.KQJ.AK2"), "5♣");                // A♣: one
  assert.equal(pick(before, "K2.AQ876.KQJ.AK2"), "5♠");                // A♥ A♣ and the queen
  assert.match(mean(before, "5C").text, /one or four key cards/);
  assert.equal(mean(before, "5S").q, true);
  assert.equal(mean(before, "5C").conv, "rkcb-answer");
  // the asker, South, holding A♠ K♥ and the queen
  const S = "AK2.KQ32.Q43.J32";
  assert.equal(pick(before + " 5D P", S), "6♥");                        // three + two: none missing
  assert.equal(pick(before + " 5C P", S), "5♥");                        // four is impossible, so one: two missing
  assert.equal(pick(before + " 5H P", S), "6♥");                        // two + two: one missing, South has the queen
  assert.match(mean(before + " 5C P", "5H").text, /Signs off/);
  // one or four, read from partner's strength (South holds only A♣ and the queen of hearts)
  const S1 = "KQ2.Q432.KQ4.A32";
  assert.equal(pick("1H P 2N P 3H P 4N P 5C P", S1), "5NT");             // 18+ opposite: four, so none missing: look for a grand slam
  assert.equal(pick("1H P 2N P 4H P 4N P 5C P", S1), "5♥");              // minimum opposite: one, three missing
  // after the decision, the answerer passes
  assert.equal(pick(before + " 5D P 6H P", "A2.AKJ76.KQ4.Q32"), "Pass");
  // the king ask with all the key cards, the trump queen and big values
  assert.equal(pick(before + " 5S P", "AKQ.KJ32.AQ4.K32"), "5NT");
  assert.equal(mean(before + " 5S P", "5N").conv, "rkcb-kings");
  assert.equal(pick(before + " 5S P 5N P", "K2.AQ876.KQJ.AK2"), "6♠");     // three kings outside trumps
  assert.equal(pick(before + " 5S P 5N P 6S P", "AKQ.KJ32.AQ4.K32"), "7♥");
  assert.equal(pick(before + " 5S P 5N P 6S P 7H P", "K2.AQ876.KQJ.AK2"), "Pass");
});

test("4NT stays natural after our 1NT without an agreed suit", () => {
  assert.notEqual(mean("1N P 2H P 2S P", "4N").conv, "rkcb");
  assert.equal(mean("1N P 4D P 4H P", "4N").conv, "rkcb");             // Texas agreed hearts
});

test("Michaels cue-bid and Unusual 2NT", () => {
  // East (seat 1) acts over North's opening
  const ew = (calls, h) => E.callText(B.choose(0, seq(calls), hand(h), [false, false], ALL).call);
  assert.equal(ew("1C", "AKJ92.KQT32.3.32"), "2♣");
  assert.equal(ew("1H", "AKJ92.32.KQT32.3"), "2♥");
  assert.equal(ew("1S", "3.32.AKJ92.KQT32"), "2NT");
  assert.equal(ew("1C", "3.KQT32.AKJ92.32"), "2NT");                    // diamonds and hearts over 1♣
  assert.equal(mean("1C", "2C").conv, "michaels");
  assert.deepEqual(mean("1S", "2N").suits, [0, 1]);
  // West (seat 3) answers: picks the longer major; asks for the minor without support
  assert.equal(ew("1C 2C P", "432.J54.KQ32.432"), "2♥");
  assert.equal(ew("1H 2H P", "J2.J54.KQ32.Q432"), "2NT");
  assert.equal(ew("1H 2H P 2N P", "AKJ92.32.KQT32.3"), "3♦");
  assert.equal(ew("1S 2N P", "432.J54.KQ32.432"), "3♦");
  assert.equal(ew("1C 2C P", "A32.KJ54.A32.432"), "4♥");
});

test("losing trick count", () => {
  assert.equal(B.losers(hand("AKQ2.K32.Q4.J432")), 0 + 2 + 2 + 3);
  assert.equal(B.losers(hand("AKQJT98765432.-.-.-")), 0);
  assert.equal(B.losers(hand("A5432.K5432.Q2.2")), 2 + 2 + 2 + 1);
  assert.equal(B.features(hand("A5432.K5432.Q2.2")).ltc, 7);
});
