// Bridge Master: double-dummy puzzles (Learn tab). Every puzzle is an ending with all four hands in view: North-South
// are on lead and can take a number of the remaining tricks against any defence, even one that sees every card, but
// only one first card (or cards of equal value) does it. The puzzles were picked by bench/make-puzzles.js from
// 30,000 random endings and every one is checked again by the solver in tests/puzzles.test.js.
// The page plays the defenders with the double-dummy solver: each defender plays the card that holds North-South
// to the fewest tricks (the lowest such card), so a wrong card from you is always punished.
(function (root) {
  "use strict";
  const req = typeof require !== "undefined" ? require : null;
  const E = root.BridgeEngine || (req && req("./engine.js"));
  const S = root.BridgeSolver || (req && req("./solver.js"));
  const { suitOf, rankOf, SUIT_SYM, SUIT_NAME, RANKS, SEAT_NAME } = E;

  // deal: PBN style, North first, each hand spades.hearts.diamonds.clubs. seed: the search seed it came from.
  const LIST = [
    { id: "E1", tier: 0, trump: 2, leader: 0, target: 4, deal: "N:2.A.2.6 54.K.Q. ..K6.53 T.5.75.", seed: 112996 },
    { id: "E2", tier: 0, trump: 3, leader: 2, target: 4, deal: "N:96..7.2 7.3.K4. A3.7..3 K...Q85", seed: 105531 },
    { id: "E3", tier: 0, trump: 4, leader: 0, target: 4, deal: "N:AQ.K..9 ..53.Q3 3.A7..T K9..6.4", seed: 106981 },
    { id: "E4", tier: 0, trump: 1, leader: 0, target: 4, deal: "N:.52.K.T K...Q97 ..T2.86 86..6.A", seed: 109160 },
    { id: "E5", tier: 0, trump: 0, leader: 2, target: 4, deal: "N:T.5..J9 J.6.J7. Q7.8.8. .T3.K.4", seed: 115852 },
    { id: "E6", tier: 0, trump: 2, leader: 2, target: 3, deal: "N:3.3.7.8 ..AJT.3 .A.4.Q2 A.K2..5", seed: 125394 },
    { id: "E7", tier: 0, trump: 4, leader: 0, target: 5, deal: "N:.A6.A43. A73.5..T 8.4.T.42 4.92.2.8", seed: 105119 },
    { id: "E8", tier: 0, trump: 3, leader: 2, target: 5, deal: "N:K3.T.5.2 Q.K.J.K7 6..Q874. 5.A3.62.", seed: 102578 },
    { id: "E9", tier: 0, trump: 4, leader: 2, target: 5, deal: "N:8.962.5. 96..86.2 5.5.K7.5 A2.8..JT", seed: 104007 },
    { id: "E10", tier: 0, trump: 4, leader: 2, target: 4, deal: "N:4.5.9.95 83.Q7..8 5.AJ3.7. Q6.8..KJ", seed: 117752 },
    { id: "E11", tier: 0, trump: 4, leader: 2, target: 5, deal: "N:Q5..98.4 43...Q76 A..KT7.5 .T64.5.J", seed: 128378 },
    { id: "E12", tier: 0, trump: 0, leader: 0, target: 5, deal: "N:5.J.53.K 4.84.J.8 K2.T2.8. 3..AT9.2", seed: 128415 },
    { id: "M1", tier: 1, trump: 3, leader: 2, target: 6, deal: "N:7.75.5.JT .QJ3..KQ6 984.A.A4. 63..Q7.85", seed: 105152 },
    { id: "M2", tier: 1, trump: 4, leader: 2, target: 6, deal: "N:643.7.4.K 8..AJ32.8 Q2..T9.A2 T.3.87.76", seed: 110957 },
    { id: "M3", tier: 1, trump: 2, leader: 2, target: 6, deal: "N:A3.4.A52. 5.J2.9.T9 6.Q987..3 974..Q6.2", seed: 118309 },
    { id: "M4", tier: 1, trump: 4, leader: 2, target: 6, deal: "N:5.J..AQ42 94.4.KJ.7 K8.QT.7.6 6.A3.8.T3", seed: 122570 },
    { id: "M5", tier: 1, trump: 4, leader: 0, target: 5, deal: "N:A95.73..K 7.T8.T3.5 T4.6.4.A4 K2..J52.6", seed: 125737 },
    { id: "M6", tier: 1, trump: 4, leader: 2, target: 6, deal: "N:Q.2.963.K K53.4..64 .AQT.T4.8 .J83.5.A2", seed: 129168 },
    { id: "M7", tier: 1, trump: 0, leader: 0, target: 6, deal: "N:3.9.AT2.Q K5.8.8.73 2.A3.7.92 9.42.9.85", seed: 111103 },
    { id: "M8", tier: 1, trump: 0, leader: 0, target: 6, deal: "N:7.QT6.4.9 J..AJ985. A2.J7.Q.8 86.9.T7.3", seed: 118171 },
    { id: "M9", tier: 1, trump: 3, leader: 0, target: 5, deal: "N:53.T.J9.5 Q.Q4..T32 T2.AJ.7.6 J.83.T3.K", seed: 119674 },
    { id: "M10", tier: 1, trump: 1, leader: 2, target: 5, deal: "N:73.62.6.9 K4.T..AT8 J8.Q.Q3.3 T9.53.5.2", seed: 121600 },
    { id: "M11", tier: 1, trump: 2, leader: 0, target: 6, deal: "N:K6.A86..T 754...942 .7.QT.J85 9.542.4.A", seed: 128943 },
    { id: "M12", tier: 1, trump: 4, leader: 2, target: 5, deal: "N:K43.7..Q9 A9.K8.4.T 65.A6.T.6 JT2.T.7.5", seed: 115076 },
    { id: "H1", tier: 2, trump: 3, leader: 2, target: 7, deal: "N:A.Q9.T.Q92 76.T.A54.3 Q5.J.862.A JT..J7.865", seed: 125636 },
    { id: "H2", tier: 2, trump: 0, leader: 0, target: 7, deal: "N:J8.52.A8.J 7.KT8.3.Q4 Q.76.T.A97 T3.4.Q.652", seed: 107273 },
    { id: "H3", tier: 2, trump: 2, leader: 2, target: 6, deal: "N:6.T5.Q62.J Q2.Q8.K3.7 AJ984.K3.. T.4..Q9542", seed: 128520 },
    { id: "H4", tier: 2, trump: 3, leader: 0, target: 7, deal: "N:K95.KQ..J9 62.94.K5.2 7.8.AQJ7.7 8.J6.83.AK", seed: 109251 },
    { id: "H5", tier: 2, trump: 1, leader: 2, target: 6, deal: "N:T.984.A9.2 KJ..J82.A4 AQ8..Q53.8 42.AJ65.T.", seed: 109367 },
    { id: "H6", tier: 2, trump: 1, leader: 2, target: 5, deal: "N:QJ2.KT8.6. 7.53.3.T96 K54..4.A42 T.6.95.J87", seed: 112865 },
    { id: "H7", tier: 2, trump: 4, leader: 0, target: 8, deal: "N:K6.A9..9742 J98..QJ865. Q2.J843..JT AT54.5.K43.", seed: 114711 },
    { id: "H8", tier: 2, trump: 4, leader: 0, target: 8, deal: "N:7.752.K.A43 82..JT853.8 K953.8.7.Q5 Q.KJ.Q42.K2", seed: 102571 },
    { id: "H9", tier: 2, trump: 4, leader: 2, target: 7, deal: "N:52.94.84.Q3 KQT4..AKJ3. 7.K.7.AT985 8.2.9652.J4", seed: 110911 },
    { id: "H10", tier: 2, trump: 4, leader: 0, target: 7, deal: "N:9.T2.A975.T 2.KJ985..J8 85..8.Q9754 74.Q43.K3.2", seed: 120125 },
    { id: "H11", tier: 2, trump: 4, leader: 0, target: 7, deal: "N:.9.AJ86.T75 A.7652.42.J J7.AQ3.Q5.Q KQ654...K98", seed: 129902 },
    { id: "H12", tier: 2, trump: 0, leader: 0, target: 8, deal: "N:.J7.Q74.AK8 2.32.AT53.2 73.6.8.QT94 QT9.84.J2.6", seed: 115883 },
  ];
  const TIERS = [
    { key: "easy", t: "Easy", blurb: "Four or five cards each." },
    { key: "medium", t: "Medium", blurb: "Six cards each." },
    { key: "hard", t: "Hard", blurb: "Seven or eight cards each." }
  ];
  const HINTS = 3;   // count, suit, card; then the full solution

  // ---------- Reading a puzzle ----------
  const RCH = "23456789TJQKA";
  function parseDeal(str) {
    const parts = str.replace(/^[NESW]:/, "").trim().split(/\s+/);
    return parts.map(h => {
      const cards = [];
      h.split(".").forEach((ranks, i) => { const s = 3 - i; for (const ch of ranks) cards.push(s * 13 + RCH.indexOf(ch)); });
      return E.sortHand(cards);
    });
  }
  function dealText(hands) {
    return "N:" + hands.map(h => [3, 2, 1, 0].map(s => h.filter(c => suitOf(c) === s).sort((a, b) => b - a).map(c => RCH[rankOf(c)]).join("")).join(".")).join(" ");
  }
  const byId = id => LIST.find(p => p.id === id);
  const strainText = t => t === 4 ? "No trumps" : SUIT_NAME[t][0].toUpperCase() + SUIT_NAME[t].slice(1) + " are trumps";
  function title(p) {
    const k = parseDeal(p.deal)[0].length;
    return "Make " + p.target + " of " + k + " tricks · " + (p.trump === 4 ? "no trumps" : SUIT_SYM[p.trump] + " trumps") + " · " + SEAT_NAME[p.leader] + " leads";
  }

  // ---------- Playing one ----------
  function start(p) {
    const hands = parseDeal(p.deal);
    return { id: p.id, trump: p.trump, target: p.target, k: hands[0].length, hands, trick: [], lead: p.leader, ns: 0, tricks: [], last: null };
  }
  const clone = st => JSON.parse(JSON.stringify(st));
  const toPlay = st => st.hands.every(h => !h.length) ? -1 : st.trick.length ? (st.trick[0].seat + st.trick.length) % 4 : st.lead;
  const legal = st => { const s = toPlay(st); return s < 0 ? [] : E.legalPlays(st.hands[s], st.trick); };
  const tricksLeft = st => st.k - st.tricks.length;
  function play(st, card) {
    const seat = toPlay(st);
    st.hands[seat] = st.hands[seat].filter(c => c !== card);
    st.trick.push({ seat, card });
    if (st.trick.length < 4) return null;
    const w = E.trickWinner(st.trick, st.trump);
    if (w % 2 === 0) st.ns++;
    st.tricks.push({ cards: st.trick, winner: w });
    st.last = st.tricks[st.tricks.length - 1];
    st.trick = []; st.lead = w;
    return w;
  }
  // For each legal card of the player to move: the most tricks North-South can take in the whole puzzle after it.
  function evaluate(st, solver) {
    const seat = toPlay(st), cards = legal(st);
    const ev = solver.evalMoves(st.hands, st.trump, st.trick, seat, cards);
    if (!ev) return null;
    const out = new Map();
    for (const c of cards) out.set(c, st.ns + ev.get(c));
    return out;
  }
  // Cards of one hand that are worth the same: same suit, with no card of that suit still out between them.
  function classes(st, seat, cards) {
    const out = [], all = [].concat(...st.hands);
    for (let s = 0; s < 4; s++) {
      const mine = cards.filter(c => suitOf(c) === s).sort((a, b) => rankOf(b) - rankOf(a));
      let cur = [];
      for (const c of mine) {
        if (cur.length && all.some(x => suitOf(x) === s && rankOf(x) < rankOf(cur[cur.length - 1]) && rankOf(x) > rankOf(c))) { out.push(cur); cur = []; }
        cur.push(c);
      }
      if (cur.length) out.push(cur);
    }
    return out;
  }
  // What the position offers the player to move: the cards that still reach the target, grouped.
  function options(st, solver) {
    const ev = evaluate(st, solver);
    if (!ev) return null;
    const seat = toPlay(st), cards = legal(st), best = Math.max(...ev.values());
    const good = cards.filter(c => ev.get(c) >= st.target);
    const groups = classes(st, seat, cards);
    return { seat, ev, best, good, groups, goodGroups: groups.filter(g => g.some(c => good.includes(c))) };
  }
  // A defender's card: the one that holds North-South to the fewest tricks; the lowest of those.
  function defend(st, solver) {
    const ev = evaluate(st, solver);
    if (!ev) return null;
    const worst = Math.min(...ev.values());
    return [...ev.keys()].filter(c => ev.get(c) === worst).sort((a, b) => rankOf(a) - rankOf(b) || a - b)[0];
  }
  // North-South top winners in a suit: their cards above every defender's card left in it, but no more than the
  // longer of the two hands holds.
  function topWinners(hands, s) {
    const ns = hands[0].concat(hands[2]).filter(c => suitOf(c) === s).map(rankOf).sort((a, b) => b - a);
    const ew = hands[1].concat(hands[3]).filter(c => suitOf(c) === s).map(rankOf);
    const hiEw = ew.length ? Math.max(...ew) : -1;
    const n = ns.filter(r => r > hiEw).length;
    return Math.min(n, Math.max(hands[0].filter(c => suitOf(c) === s).length, hands[2].filter(c => suitOf(c) === s).length));
  }
  const NUM = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"];
  const word = n => NUM[n] || String(n);
  const listCards = cs => cs.map(E.cardName).join(", ");
  const tricks = n => n + (n === 1 ? " trick" : " tricks");
  // Hint `level` (1 to 3) for North or South, whoever is to play. Null if the solver gave up.
  function hint(st, level, solver) {
    const o = options(st, solver);
    if (!o) return null;
    const need = st.target - st.ns, left = tricksLeft(st), who = SEAT_NAME[o.seat];
    if (!o.good.length) return "From here the defence can hold you to " + tricks(o.best) + " in all: undo your last card and try another.";
    if (level <= 1) {
      const per = [3, 2, 1, 0].map(s => [s, topWinners(st.hands, s)]).filter(x => x[1]);
      const top = per.reduce((a, x) => a + x[1], 0);
      let t = "You need " + word(need) + " of the " + word(left) + " tricks left" + (st.ns ? " (you have " + word(st.ns) + " already)" : "") + ". ";
      t += "Top winners you could cash now: " + word(top) + (per.length ? " (" + per.map(x => SUIT_SYM[x[0]] + " " + x[1]).join(", ") + ")" : "") + ". ";
      if (st.trick.length) t += "Count again after this trick. ";
      else if (top >= need) t += "On paper that is enough, so something gets in the way: a blocked suit, getting to the right hand, or a defender who can ruff.";
      else t += "That is " + word(need - top) + " short: a low card has to become a winner, you need a ruff, or the defenders must be made to give you a trick.";
      return t.trim();
    }
    if (level === 2) {
      const suits = [...new Set(o.good.map(suitOf))];
      if (!st.trick.length) return "Lead a " + suits.map(s => E.SUIT_ONE[s] + " " + SUIT_SYM[s]).join(" or a ") + " from " + who + ".";
      const led = suitOf(st.trick[0].card), cards = legal(st);
      if (suits.length === 1 && suits[0] === led) {
        const hi = Math.max(...cards.map(rankOf)), lo = Math.min(...cards.map(rankOf));
        if (o.good.some(c => rankOf(c) === hi) && !o.good.some(c => rankOf(c) === lo)) return "Play high from " + who + ".";
        if (o.good.some(c => rankOf(c) === lo) && !o.good.some(c => rankOf(c) === hi)) return "Play low from " + who + ".";
        return "Think about which " + E.SUIT_ONE[led] + " " + who + " can spare.";
      }
      return (suits.includes(st.trump) && st.trump !== led ? "Ruff, or think about which suit " + who + " can spare." : who + " should let go of a " + suits.map(s => E.SUIT_ONE[s] + " " + SUIT_SYM[s]).join(" or a ") + ".");
    }
    const g = o.goodGroups[0], c = g[0];
    let t = "Play the " + E.cardName(c) + " from " + who + ".";
    if (g.length > 1) t += " (" + listCards(g.slice(1)) + (g.length > 2 ? " do" : " does") + " the same.)";
    if (o.goodGroups.length > 1) t += " Other cards work here too: " + listCards(o.goodGroups.slice(1).map(x => x[0])) + ".";
    return t;
  }
  // The next card of the solution: for North-South the top card of the first group that keeps the target, with a
  // note; for a defender its best card.
  function solutionStep(st, solver) {
    const seat = toPlay(st);
    if (seat < 0) return null;
    if (seat % 2 === 1) { const c = defend(st, solver); return c === null ? null : { seat, card: c, note: "" }; }
    const o = options(st, solver);
    if (!o || !o.good.length) return null;
    const c = o.goodGroups[0][0], bad = legal(st).filter(x => !o.good.includes(x));
    const only = o.groups.length > 1 && o.goodGroups.length === 1;
    const most = bad.length ? Math.max(...bad.map(x => o.ev.get(x))) : 0;
    const note = only ? "The only card that works" + (bad.length ? ": after any other the defence can hold you to " + tricks(most) + (bad.length > 1 && bad.some(x => o.ev.get(x) < most) ? " or fewer" : "") + "." : ".") :
      legal(st).length === 1 ? "The only card " + SEAT_NAME[seat] + " can play." : o.groups.length === 1 ? "Any card does the same here." : "Any of " + listCards(o.goodGroups.map(x => x[0])) + " works.";
    return { seat, card: c, note };
  }
  // ---------- Progress (stored with the rest of Learn's progress) ----------
  // prog.puzzles[id] = { tries, solved: "YYYY-MM-DD" or null, clean (solved once with no hint and no wrong card),
  // hints (fewest hints in a solve), seen (looked at the solution) }
  function entry(prog, id) {
    prog.puzzles = prog.puzzles || {};
    return prog.puzzles[id] = Object.assign({ tries: 0, solved: null, clean: false, hints: null, seen: false }, prog.puzzles[id] || {});
  }
  function recordStart(prog, id) { entry(prog, id).tries++; }
  function recordSolve(prog, id, hints, mistakes, when) {
    const e = entry(prog, id), first = !e.solved;
    if (!e.solved) e.solved = when;
    if (!hints && !mistakes) e.clean = true;
    e.hints = e.hints === null ? hints : Math.min(e.hints, hints);
    return { first };
  }
  function recordSeen(prog, id) { entry(prog, id).seen = true; }
  function summary(prog) {
    const P = prog.puzzles || {};
    const tiers = TIERS.map((T, i) => { const L = LIST.filter(p => p.tier === i); return { total: L.length, solved: L.filter(p => P[p.id] && P[p.id].solved).length, clean: L.filter(p => P[p.id] && P[p.id].clean).length }; });
    return { total: LIST.length, solved: tiers.reduce((a, t) => a + t.solved, 0), clean: tiers.reduce((a, t) => a + t.clean, 0), tiers };
  }
  const makeSolver = () => S.makeSolver(4e6);

  const api = { LIST, TIERS, HINTS, parseDeal, dealText, byId, strainText, title, start, clone, toPlay, legal, tricksLeft, play, evaluate, classes, options, defend, topWinners, hint, solutionStep, recordStart, recordSolve, recordSeen, summary, makeSolver };
  root.BridgePuzzles = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
