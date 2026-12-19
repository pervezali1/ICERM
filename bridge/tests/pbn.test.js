// PBN files and deals you make (version 9): the deal text, writing and reading PBN (round trips through the
// computer's own deals, a hand-written file with comments and notes, mistakes caught), and custom deals in the game.
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../engine.js");
const Game = require("../game.js");
const PBN = require("../pbn.js");

test("deal text: round trip from any first seat, bad deals refused", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const h = E.dealCards(seed * 7), t = E.dealText(h);
    assert.match(t, /^N:(\S+ ){3}\S+$/);
    assert.deepEqual(E.dealFromText(t), h);
    const parts = t.slice(2).split(" ");
    for (let f = 1; f < 4; f++) assert.deepEqual(E.dealFromText("NESW"[f] + ":" + [0, 1, 2, 3].map(i => parts[(f + i) % 4]).join(" ")), h, "first seat " + f);
  }
  const ok = E.dealText(E.dealCards(5));
  assert.deepEqual(E.dealFromText(ok.toLowerCase()), E.dealCards(5));                 // lower case is fine
  assert.deepEqual(E.dealFromText(ok.replace(/T/g, "10")), E.dealCards(5));            // 10 for the ten too
  const hands = ok.slice(2).split(" ");
  assert.equal(E.dealFromText("N:" + hands.slice(0, 3).join(" ")), null);              // three hands
  assert.equal(E.dealFromText("N:" + [hands[0], hands[0], hands[2], hands[3]].join(" ")), null);   // cards twice
  assert.equal(E.dealFromText("N:" + hands[0].slice(1) + " " + hands.slice(1).join(" ")), null);   // 12 cards
  assert.equal(E.dealFromText("X:" + hands.join(" ")), null);
  assert.equal(E.dealFromText(ok.replace(/A/, "Z")), null);
  assert.equal(E.dealFromText(""), null);
});

test("PBN written for 30 computer deals reads back the same", () => {
  for (let n = 1; n <= 30; n++) {
    const g = Game.create({ mode: "duplicate", dealNo: n, seed: n * 4099 });
    Game.playOut(g);
    const txt = PBN.format(Object.assign({}, g, { date: Date.UTC(2026, 11, 19) }));
    assert.match(txt, /\[Deal "N:/);
    const r = PBN.parse(txt);
    assert.equal(r.length, 1);
    const x = r[0];
    assert.ok(x.ok, x.error);
    assert.deepEqual(x.notes, []);
    assert.deepEqual(x.hands0, g.hands0); assert.equal(x.dealer, g.dealer); assert.deepEqual(x.vul, g.vul); assert.equal(x.dealNo, n);
    assert.deepEqual(x.calls, g.calls);
    assert.deepEqual(x.tricks.map(t => t.cards), g.tricks.map(t => t.cards));
    if (g.contract) {
      assert.ok(txt.includes('[Contract "' + PBN.contractOut(g.contract) + '"]'));
      assert.ok(txt.includes('[Declarer "' + "NESW"[g.contract.declarer] + '"]'));
      assert.ok(txt.includes('[Result "' + g.result.declTricks + '"]'));
    } else assert.ok(txt.includes('[Contract "Pass"]'));
  }
  // several games in one file
  const two = PBN.formatAll([1, 2].map(n => { const g = Game.create({ mode: "duplicate", dealNo: n, seed: n }); return g; }));
  assert.equal(PBN.parse(two).length, 2);
});

test("a hand-written PBN file: comments, notes, AP, other spellings; mistakes caught", () => {
  const deal = E.dealText(E.dealCards(42));
  const txt = [
    "% made by hand", "{ a comment", "over two lines }",
    '[Event "Club night"]', '[Board "3"]', '[Dealer "s"]', '[Vulnerable "Both"]', '[Deal "' + deal + '"]',
    '[Auction "S"]', "1NT =1= Pass 3NT! AP", "[Note \"1:15-17\"]",
    "",
    '[Event "Second"]', '[Board "4"]', '[Vulnerable "Love"]', '[Deal "' + deal.replace(/^N/, "N") + '"]',
    '[Auction "W"]', "1C 1C Pass", "",
    '[Board "5"]', '[Deal "N:AK.QJ.T9.8765432 - - -"]', ""
  ].join("\n");
  const r = PBN.parse(txt);
  assert.equal(r.length, 3);
  assert.ok(r[0].ok); assert.equal(r[0].title, "Club night"); assert.equal(r[0].dealNo, 3); assert.equal(r[0].dealer, 2); assert.deepEqual(r[0].vul, [true, true]);
  assert.deepEqual(r[0].calls.map(PBN.callOut), ["1NT", "Pass", "3NT", "Pass", "Pass", "Pass"]);
  assert.ok(r[1].ok); assert.deepEqual(r[1].vul, [false, false]); assert.equal(r[1].dealer, 3);   // no Dealer tag: board 4's
  assert.equal(r[1].calls.length, 1, "1♣ 1♣ is not legal, so the auction stops after the first call");
  assert.match(r[1].notes[0], /not a legal call/);
  assert.equal(r[2].ok, false); assert.match(r[2].error, /52 different cards/);
  assert.equal(PBN.parse("nothing here").length, 0);
  // a play section with a card that does not follow suit stops there
  const g = Game.create({ mode: "duplicate", dealNo: 1, seed: 99 }); Game.playOut(g);
  if (g.contract) {
    const good = PBN.format(g), lines = good.split("\n"), at = lines.findIndex(l => l.startsWith("[Play")) + 2;
    const swapped = lines[at].split(" ").reverse().join(" ");
    lines[at] = swapped;
    const bad = PBN.parse(lines.join("\n"))[0];
    assert.ok(bad.tricks.length <= 13);
    if (swapped !== good.split("\n")[at]) assert.ok(bad.tricks.length === 1 || bad.notes.length, "a changed trick is either still legal or reported");
  }
});

test("custom deals: created from text, kept through records, saves, replays and share links", () => {
  const text = E.dealText(E.dealCards(1234));
  const G = Game.create({ mode: "custom", deal: text, dealNo: 9, dealer: 3, vul: [true, false] });
  assert.equal(G.seed, 0); assert.equal(G.deal, text); assert.deepEqual(G.hands0, E.dealCards(1234));
  assert.throws(() => Game.create({ mode: "custom", deal: "N:AK" }));
  G.title = "Club night";
  Game.playOut(G);
  const rec = Game.record(G);
  assert.equal(rec.deal, text); assert.equal(rec.title, "Club night");
  const back = Game.fromRecord(JSON.parse(JSON.stringify(rec)));
  assert.deepEqual(back.hands0, G.hands0); assert.deepEqual(back.result.nsScore, G.result.nsScore); assert.equal(back.title, "Club night");
  const R = Game.restore(JSON.parse(JSON.stringify(G)));
  assert.equal(R.deal, text); assert.equal(R.mode, "custom"); assert.deepEqual(R.won, G.won);
  if (G.contract) assert.deepEqual(Game.replayFrom(G, 5).hands0, G.hands0);
  // the share link carries the cards themselves
  const p = Game.shareParams(G);
  assert.equal(p.seed, undefined); assert.ok(p.h && !/ /.test(p.h));
  const sh = Game.parseShare(k => p[k] === undefined ? null : String(p[k]));
  assert.equal(sh.deal, text); assert.equal(sh.dealer, 3); assert.deepEqual(sh.vul, [true, false]);
  assert.equal(Game.parseShare(k => ({ h: "AK.QJ_x", deal: "1" })[k] || null), null);
});
