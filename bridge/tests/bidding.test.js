// The computer's bidding: always legal, always ends, every call has a meaning, and sensible on known hands.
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
const bid = (level, strain) => ({ t: "bid", level, strain });
const P = { t: "pass" };

test("2000 computer auctions are legal, end, and every call has a meaning", () => {
  B.debug = true;
  try {
    for (let n = 1; n <= 2000; n++) {
      const hands = E.dealCards(n * 104729 + 7), info = E.boardInfo(n);
      const calls = [];
      while (!E.auctionState(info.dealer, calls).over) {
        const seat = E.auctionState(info.dealer, calls).turn;
        const r = B.choose(info.dealer, calls, hands[seat], info.vul);
        assert.ok(E.isLegal(info.dealer, calls, r.call), "deal " + n + ": illegal " + E.callText(r.call));
        assert.equal(typeof r.why, "string");
        const m = B.meaning(info.dealer, calls, r.call);
        assert.ok(m && Array.isArray(m.hcp), "meaning");
        calls.push(r.call);
        assert.ok(calls.length < 60, "auction too long");
      }
    }
  } finally { B.debug = false; }
});

test("random calls from South never break the computer's bidding", () => {
  B.debug = true;
  let seed = 99;
  const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
  try {
    for (let n = 1; n <= 800; n++) {
      const hands = E.dealCards(n * 7 + 3), info = E.boardInfo(n);
      const calls = [];
      while (!E.auctionState(info.dealer, calls).over) {
        const seat = E.auctionState(info.dealer, calls).turn;
        let call;
        if (seat === 2) {
          const legal = E.legalCalls(info.dealer, calls);
          call = rnd() < 0.5 ? P : legal[Math.min(legal.length - 1, Math.floor(rnd() * Math.min(legal.length, 12)))];
        } else call = B.choose(info.dealer, calls, hands[seat], info.vul).call;
        B.meaning(info.dealer, calls, call);
        calls.push(call);
      }
    }
  } finally { B.debug = false; }
});

test("opening bids on textbook hands", () => {
  const open = h => E.callText(B.choose(0, [], hand(h), [false, false]).call);
  assert.equal(open("AQ2.KJ3.Q432.K32"), "1NT");                 // 15 balanced
  assert.equal(open("AKJ32.K32.Q4.J32"), "1♠");                  // 5 spades, 14
  assert.equal(open("K32.AQJ32.K4.432"), "1♥");
  assert.equal(open("K32.Q32.AQ4.K432"), "1♣");                  // 14, no five-card major, 4 clubs 3 diamonds
  assert.equal(open("AK2.AQ2.AK32.KQ2"), "2♣");                  // 25
  assert.equal(open("AQ2.KQ3.AK32.K32"), "2NT");                 // 21 balanced
  assert.equal(open("KQJ932.32.432.32"), "2♠");                  // weak two
  assert.equal(open("32.32.32.KQJ9432"), "3♣");                  // preempt
  assert.equal(open("Q32.J32.Q432.J32"), "Pass");                // 6
});

test("answers to 1NT: Stayman and transfers", () => {
  const ans = h => E.callText(B.choose(0, [bid(1, 4), P], hand(h), [false, false]).call);
  assert.equal(ans("KQ32.K432.32.432"), "2♣");                   // Stayman with both majors and 8+
  assert.equal(ans("KQ432.32.432.432"), "2♥");                   // transfer to spades
  assert.equal(ans("32.KQ432.432.432"), "2♦");                   // transfer to hearts
  assert.equal(ans("K32.Q32.K432.Q32"), "3NT");                  // 10 balanced, no major
});

test("meanings read like the system", () => {
  const m = B.meaning(0, [], bid(1, 4));
  assert.deepEqual(m.hcp, [15, 17]);
  const s = B.meaning(0, [bid(1, 4), P], bid(2, 0));
  assert.match(s.text, /Stayman|four-card major/i);
});
