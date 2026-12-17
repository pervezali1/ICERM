// The Bridge Academy (academy.js): every exercise is well formed, and its answer agrees with the engine,
// the bidding system and the computer defenders, so the Academy never teaches something the table contradicts.
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../engine.js");
const B = require("../bidding.js");
const P = require("../play.js");
const A = require("../academy.js");
const { suitOf, cardOf } = E;

const N = 150;
const qs = (gen, ctx, n) => Array.from({ length: n || N }, (_, i) => A.GEN[gen](E.rng(7000 + i * 13), ctx || { conv: B.ALL_CONV }));

test("every kind of exercise makes well-formed questions", () => {
  for (const gen of Object.keys(A.GEN)) {
    for (const q of qs(gen)) {
      assert.equal(q.gen, gen);
      assert.ok(q.text && q.why && !/undefined|NaN/.test(q.text + q.why), gen + ": " + q.text + " / " + q.why);
      assert.ok(q.opts.length >= 2 && q.opts.length <= 5, gen + " options " + q.opts);
      assert.equal(new Set(q.opts).size, q.opts.length, gen + " repeated option " + q.opts);
      assert.ok(q.opts.includes(q.ans), gen + ": answer " + q.ans + " not among " + q.opts);
      if (q.hand) { assert.equal(q.hand.length, 13); assert.equal(new Set(q.hand).size, 13); }
      if (q.trick) assert.equal(new Set(q.trick.map(p => p.card)).size, 4);
    }
  }
  // every module's exercises exist, and every answer turns up (no question always has the same answer)
  for (const m of A.MODULES) for (const g of m.gens) assert.ok(A.GEN[g], m.key + " uses unknown exercise " + g);
  for (const gen of ["trick", "balanced", "finesse", "rkcb", "slamLevel"]) {
    const seen = new Set(qs(gen).map(q => q.ans));
    assert.ok(seen.size >= 2, gen + " always answers the same");
  }
});

test("answers agree with the engine: tricks, points, shape, losers, scoring", () => {
  for (const q of qs("trick")) assert.equal(q.ans, E.SEAT_NAME[E.trickWinner(q.trick, q.trump)]);
  for (const q of qs("hcp")) assert.equal(+q.ans, E.hcp(q.hand));
  for (const q of qs("balanced")) assert.equal(q.ans.startsWith("Yes"), E.isBalanced(E.suitLengths(q.hand)));
  for (const q of qs("losers")) assert.equal(+q.ans, B.losers(q.hand));
  for (const q of qs("score")) {
    const sc = E.scoreDeal(q.contract, q.tricks, q.vul).score;
    assert.equal(q.ans, (sc > 0 ? "+" : "−") + Math.abs(sc));
  }
  for (const q of qs("imps")) assert.equal(+q.ans, E.imps(+q.text.match(/gains (\d+)/)[1]));
  for (const q of qs("follow")) {
    const lead = q.text.match(/leads the (\S+?)\./)[1], s = E.SUIT_SYM.indexOf(lead.slice(-1));
    assert.equal(q.ans.slice(-1), E.SUIT_SYM[s], "the only card of the suit led is the answer");
    assert.equal(q.opts.filter(o => o.slice(-1) === E.SUIT_SYM[s]).length, 1);
  }
  // sure tricks: top cards in a row, no more than the longer hand's length
  assert.equal(A.sureCount([12, 11, 10], [1, 0]), 3);     // A-K-Q opposite 3-2
  assert.equal(A.sureCount([12, 11], [10]), 2);           // A-K opposite Q
  assert.equal(A.sureCount([11, 10, 9], [3, 2]), 0);      // no ace
  assert.equal(A.sureCount([12, 11, 10, 9], []), 4);
});

test("bidding answers are what the system (and the Hint) bids, with or without the convention card", () => {
  for (const conv of [B.ALL_CONV, B.NO_CONV]) {
    for (const gen of ["opening", "response", "overNT", "overcall", "advance"]) {
      for (const q of qs(gen, { conv }, 60)) {
        const ch = B.choose(q.auction.dealer, q.auction.calls, q.hand, q.vul, conv);
        assert.equal(q.ans, E.callText(ch.call), gen + ": " + q.text);
        assert.equal(q.why, ch.why);
      }
    }
  }
  // Blackwood answers match what the computer answers to 4NT (1430), with a major agreed
  let n = 0;
  for (const q of qs("rkcb", null, 300)) {
    if (q.trumpSuit < 2) continue;
    const calls = [{ t: "bid", level: 1, strain: q.trumpSuit }, { t: "pass" }, { t: "bid", level: 4, strain: 4 }, { t: "pass" }];
    assert.equal(E.callText(B.choose(2, calls, q.hand, [false, false], B.ALL_CONV).call), q.ans, q.why);
    n++;
  }
  assert.ok(n > 100);
});

// A position for the computer defenders: fixed cards for some seats, the rest dealt at random, with the
// restricted seats getting no more cards of the suit in question.
const SYM = E.SUIT_SYM;
const holdingOf = txt => { const [sym, ...rs] = txt.split(" "); const s = SYM.indexOf(sym); return rs.map(r => cardOf(s, E.RANKS.indexOf(r))); };
const cardTxt = t => cardOf(SYM.indexOf(t.slice(-1)), E.RANKS.indexOf(t.slice(0, -1)));
function deal(rnd, fixed, noMore) {
  const used = new Set([].concat(...Object.values(fixed)));
  const deck = [...Array(52).keys()].filter(c => !used.has(c)).sort(() => rnd() - 0.5);
  const out = [0, 1, 2, 3].map(s => (fixed[s] || []).slice());
  for (const s of Object.keys(noMore)) while (out[s].length < 13) { const k = deck.findIndex(c => suitOf(c) !== noMore[s]); out[s].push(deck.splice(k, 1)[0]); }
  for (let s = 0; s < 4; s++) while (out[s].length < 13) out[s].push(deck.shift());
  return out;
}
const strainOf = q => { const m = q.text.match(/Against \d(♣|♦|♥|♠|NT)/)[1]; return m === "NT" ? 4 : SYM.indexOf(m); };
const play = (g, seat, card) => { g.hands[seat] = g.hands[seat].filter(c => c !== card); g.trick.push({ seat, card }); };

test("defence answers are what the computer defenders play", () => {
  P.debug = true;
  try {
    let leads = 0;
    for (let i = 0; i < 120; i++) {
      const rnd = E.rng(4100 + i);
      // opening leads against a suit contract: West holds the suit and only trumps besides, so it must lead the suit
      let q = A.GEN.lead(rnd), t = strainOf(q);
      if (t < 4) {
        const hold = holdingOf(q.text.match(/holding (.+?)\. Which/)[1]);
        const west = hold.concat([...Array(13).keys()].map(r => cardOf(t, r)).slice(0, 13 - hold.length));
        const g = { hands: deal(rnd, { 3: west }, {}), trump: t, declarer: 2, tricks: [], trick: [], leader: 3, need: 10, won: [0, 0] };
        assert.equal(E.cardName(P.choose(g, 3, "advanced").card), q.ans, q.text);
        leads++;
      }
      // attitude: West leads, dummy plays low, East (you) signals
      q = A.GEN.attitude(rnd); t = strainOf(q);
      {
        const led = cardTxt(q.text.match(/leads the (\S+?)\. Dummy/)[1]), north = holdingOf(q.text.match(/Dummy has (.+?) and plays/)[1]);
        const mine = holdingOf(q.text.match(/You hold (.+?)\. Which/)[1]), s = suitOf(mine[0]);
        const g = { hands: deal(rnd, { 1: mine.concat([cardOf(t, 1), cardOf(t, 0)]), 0: north, 3: [led] }, { 1: s }), trump: t, declarer: 2, tricks: [], trick: [], leader: 3, need: 10, won: [0, 0] };
        play(g, 3, led); play(g, 0, Math.min(...north));
        assert.equal(E.cardName(P.choose(g, 1, "advanced").card), q.ans, q.text);
      }
      // second hand low and third hand high
      q = A.GEN.secondThird(rnd); t = strainOf(q);
      {
        const mine = holdingOf(q.text.match(/You hold (.+?)\. Which/)[1]), s = suitOf(mine[0]);
        let g;
        if (/declarer leads/.test(q.text)) {
          const north = holdingOf(q.text.match(/from dummy \((.+?)\)/)[1]);
          g = { hands: deal(rnd, { 1: mine, 0: north }, { 1: s, 0: s }), trump: t, declarer: 2, tricks: [], trick: [], leader: 0, need: 10, won: [0, 0] };
          play(g, 0, Math.min(...north));
        } else {
          const led = cardTxt(q.text.match(/leads the (\S+?)\. Dummy/)[1]), north = holdingOf(q.text.match(/Dummy has (.+?) and plays/)[1]);
          g = { hands: deal(rnd, { 1: mine, 0: north, 3: [led] }, { 1: s, 0: s }), trump: t, declarer: 2, tricks: [], trick: [], leader: 3, need: 10, won: [0, 0] };
          play(g, 3, led); play(g, 0, Math.min(...north));
        }
        assert.equal(E.cardName(P.choose(g, 1, "advanced").card), q.ans, q.text);
      }
    }
    assert.ok(leads > 50);
  } finally { P.debug = false; }
});

test("finesse or drop: exact chances, the simulation agrees, and the old rule holds", () => {
  const o = m => A.queenOdds(m);
  assert.ok(o(4).drop > o(4).finesse, "nine cards: drop");
  assert.ok(o(5).finesse > o(5).drop, "eight cards: finesse");
  assert.ok(o(3).drop > o(3).finesse && o(6).finesse > o(6).drop);
  assert.ok(Math.abs(o(4).drop - 0.531) < 0.001 && Math.abs(o(5).drop - 0.328) < 0.001);
  for (const m of [3, 4, 5, 6]) {
    const s = A.simulateQueen(m, 20000, E.rng(m));
    assert.ok(Math.abs(s.drop / s.n - o(m).drop) < 0.015 && Math.abs(s.finesse / s.n - o(m).finesse) < 0.015, "simulation for " + m + " missing");
  }
  // the question's answer follows the exact numbers
  for (const q of qs("finesse")) {
    const m = +q.show[2].match(/and (\d+) other/)[1] + 1;
    assert.equal(q.ans.startsWith("Finesse"), o(m).finesse > o(m).drop);
  }
});

test("mastery checks and progress", () => {
  const rnd = E.rng(3);
  for (const m of A.MODULES) {
    const check = A.makeCheck(m.key, rnd, { conv: B.ALL_CONV });
    assert.equal(check.length, A.CHECK_LEN);
    assert.ok(check.every(q => q.mod === m.key && m.gens.includes(q.gen)));
    assert.equal(new Set(check.map(q => q.gen)).size, Math.min(m.gens.length, A.CHECK_LEN), "a check covers every kind of exercise");
  }
  const prog = { lessons: [0, 3, 6] };
  A.migrate(prog);
  assert.deepEqual(A.skillOf(prog, "basics").read, [0]);
  assert.deepEqual(A.skillOf(prog, "valuation").read, [0]);
  assert.deepEqual(A.skillOf(prog, "slams").read, [0]);
  A.migrate(prog); A.markRead(prog, "basics", 0);
  assert.deepEqual(A.skillOf(prog, "basics").read, [0], "migration and reading are idempotent");
  assert.equal(A.status(prog, "defence").stage, "Not started");
  assert.equal(A.status(prog, "basics").stage, "Learning");
  for (let i = 0; i < 10; i++) A.recordAnswer(prog, "basics", i < 8);
  assert.equal(A.status(prog, "basics").stage, "Ready for the check");
  assert.deepEqual(A.recordCheck(prog, "basics", 3, "2026-12-17"), { passed: false, first: false });
  assert.equal(A.status(prog, "basics").mastered, false);
  assert.deepEqual(A.recordCheck(prog, "basics", 4, "2026-12-17"), { passed: true, first: true });
  assert.deepEqual(A.recordCheck(prog, "basics", 2, "2026-12-18"), { passed: false, first: false });
  const st = A.status(prog, "basics");
  assert.ok(st.mastered && st.best === 4 && st.tries === 3 && st.at === "2026-12-17" && st.stage === "Mastered", "mastery stays once earned");
  assert.ok(st.bar > 0 && st.bar <= 100);
});

test("every lesson has text and a known demonstration", () => {
  const demo = cards => "<div>" + cards.join(" ") + "</div>";
  let n = 0;
  for (const m of A.MODULES) {
    assert.ok(m.lessons.length >= 2 && m.t && m.skill && m.blurb);
    for (const L of m.lessons) {
      const html = L.h(demo);
      assert.ok(html.length > 200 && !/undefined|NaN/.test(html), m.key + " / " + L.t);
      if (L.live) {
        if (typeof L.live === "string") assert.ok(["trick", "hand", "finesse", "score"].includes(L.live));
        else for (const g of L.live.examples) assert.ok(m.gens.includes(g), m.key + " example " + g);
      }
      n++;
    }
  }
  assert.equal(A.MODULES.length, 7);
  assert.ok(n >= 20);
});
