// Makes the double-dummy puzzles in puzzles.js: endings where North-South, on lead, can take a number of tricks
// against any defence, but only one card (or a set of equivalent cards) starts the winning line.
// Usage (in bridge/):
//   node bench/make-puzzles.js [tries=4000] [seed=1] > /tmp/puzzles.json      search (30,000 tries: about 3 minutes)
//   node bench/make-puzzles.js --pick /tmp/puzzles.json                        print the LIST lines for puzzles.js
// Every position is checked by the double-dummy solver; tests/puzzles.test.js checks the saved ones again.
const E = require("../engine.js"), S = require("../solver.js");
const { suitOf, rankOf } = E;
if (process.argv[2] === "--pick") { pick(require(require("path").resolve(process.argv[3]))); process.exit(0); }
const tries = +process.argv[2] || 4000, seed0 = +process.argv[3] || 1;
const dd = S.makeSolver(5e6);

// Cards of one hand that are equivalent: same suit, and no card of that suit still out (in any hand) between them.
function classes(hands, seat, cards) {
  const out = [];
  for (let s = 0; s < 4; s++) {
    const mine = cards.filter(c => suitOf(c) === s).sort((a, b) => rankOf(b) - rankOf(a));
    const all = [].concat(...hands).filter(c => suitOf(c) === s).map(rankOf);
    let cur = [];
    for (const c of mine) {
      if (cur.length && all.some(r => r < rankOf(cur[cur.length - 1]) && r > rankOf(c))) { out.push(cur); cur = []; }
      cur.push(c);
    }
    if (cur.length) out.push(cur);
  }
  return out;
}
// Play the deal out: North-South take a winning card each turn, the defence the card that holds them to fewest
// tricks (lowest such card). Returns the line and how many North-South turns had exactly one winning choice.
function line(hands0, trump, leader, target) {
  const hands = hands0.map(h => h.slice());
  let trick = [], lead = leader, ns = 0, critical = 0, choices = 0;
  const cards = [];
  while (hands[0].length) {
    const seat = trick.length ? (trick[0].seat + trick.length) % 4 : lead;
    const legal = E.legalPlays(hands[seat], trick);
    let card;
    if (legal.length === 1) card = legal[0];
    else {
      const ev = dd.evalMoves(hands, trump, trick, seat, legal);
      if (!ev) return null;
      const need = target - ns;
      if (seat % 2 === 0) {
        const win = legal.filter(c => ev.get(c) >= need);
        if (!win.length) return null;
        const cl = classes(hands, seat, legal), wcl = cl.filter(k => k.some(c => win.includes(c)));
        if (cl.length >= 2) { choices++; if (wcl.length === 1) critical++; }
        card = wcl[0][0];
        cards.push({ seat, card, only: cl.length >= 2 && wcl.length === 1 ? wcl[0] : null });
        hands[seat] = hands[seat].filter(c => c !== card); trick.push({ seat, card });
        if (trick.length === 4) { const w = E.trickWinner(trick, trump); if (w % 2 === 0) ns++; lead = w; trick = []; }
        continue;
      }
      const best = Math.min(...legal.map(c => ev.get(c)));
      card = legal.filter(c => ev.get(c) === best).sort((a, b) => rankOf(a) - rankOf(b))[0];
    }
    cards.push({ seat, card });
    hands[seat] = hands[seat].filter(c => c !== card); trick.push({ seat, card });
    if (trick.length === 4) { const w = E.trickWinner(trick, trump); if (w % 2 === 0) ns++; lead = w; trick = []; }
  }
  return { cards, ns, critical, choices };
}

const found = [];
for (let t = 0; t < tries; t++) {
  const seed = seed0 * 100000 + t, rnd = E.rng(seed);
  const k = 4 + Math.floor(rnd() * 5);                       // 4..8 cards each
  const trump = rnd() < 0.4 ? 4 : Math.floor(rnd() * 4);
  const leader = rnd() < 0.5 ? 2 : 0;
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  const hands = [0, 1, 2, 3].map(s => E.sortHand(deck.slice(s * k, s * k + k)));
  dd.solve(hands, trump, [], leader);   // warm
  const v = dd.solve(hands, trump, [], leader);
  if (v === null || v < 2) continue;
  const legal = hands[leader];
  const ev = dd.evalMoves(hands, trump, [], leader, legal);
  if (!ev) continue;
  const cl = classes(hands, leader, legal), wcl = cl.filter(x => ev.get(x[0]) === v);
  if (wcl.length !== 1 || cl.length < 3) continue;
  // the obvious play must fail: some top winner (a card no other card of its suit beats) is not the answer
  const all = [].concat(...hands);
  const masters = legal.filter(c => (trump === 4 || suitOf(c) === trump || true) && !all.some(x => suitOf(x) === suitOf(c) && rankOf(x) > rankOf(c)));
  const mastersFail = masters.filter(c => ev.get(c) < v).length;
  const L = line(hands, trump, leader, v);
  if (!L) continue;
  found.push({ seed, k, trump, leader, hands, target: v, first: wcl[0], critical: L.critical, choices: L.choices, mastersFail, worst: Math.min(...legal.map(c => ev.get(c))), line: L.cards.map(x => x.card), only: L.cards.filter(x => x.only).length });
}
process.stderr.write("tries " + tries + " found " + found.length + "\n");
console.log(JSON.stringify(found));

// Choose 12 puzzles per tier. Kept: at least two North-South turns with only one winning card on the solution
// line, at least one top winner that fails as the first card (cashing out does not work), and North-South need
// all the remaining tricks or all but one (all but two with 7 or 8 cards). Then the most "only card" turns and the
// biggest drop for a wrong first card come first, with no more than 5 no-trump puzzles and 2 per trump suit
// in a tier, and no more than 7 with the same hand on lead.
function pick(all) {
  const R = "23456789TJQKA";
  const pbn = hands => "N:" + hands.map(h => [3, 2, 1, 0].map(s => h.filter(c => suitOf(c) === s).sort((a, b) => b - a).map(c => R[rankOf(c)]).join("")).join(".")).join(" ");
  const keep = p => p.critical >= 2 && p.mastersFail >= 1 && p.k - p.target <= (p.k >= 7 ? 2 : 1);
  const score = p => p.critical + 0.5 * p.mastersFail + (p.target - p.worst) + (p.k === p.target ? 0.5 : 0);
  const tiers = [["E", [4, 5], p => p.critical <= 5], ["M", [6], () => true], ["H", [7, 8], () => true]];
  tiers.forEach(([id, ks, extra], tier) => {
    const c = all.filter(p => ks.includes(p.k) && keep(p) && extra(p)).sort((x, y) => score(y) - score(x) || x.seed - y.seed);
    const strain = [0, 0, 0, 0, 0], lead = [0, 0, 0, 0], size = {}, out = [];
    for (const p of c) {
      if (out.length === 12) break;
      if (strain[p.trump] >= (p.trump === 4 ? 5 : 2) || lead[p.leader] >= 7) continue;
      if (ks.length > 1 && (size[p.k] || 0) >= 6) continue;
      strain[p.trump]++; lead[p.leader]++; size[p.k] = (size[p.k] || 0) + 1; out.push(p);
    }
    out.sort((x, y) => x.k - y.k || x.critical - y.critical || x.seed - y.seed);
    out.forEach((p, i) => console.log('    { id: "' + id + (i + 1) + '", tier: ' + tier + ", trump: " + p.trump + ", leader: " + p.leader + ", target: " + p.target + ', deal: "' + pbn(p.hands) + '", seed: ' + p.seed + " },"));
  });
}
