// Bridge Master: the mathematics laboratory (Learn tab). Exact chances behind card play and bidding, each with a
// Monte Carlo check: deal random layouts and count. No page code: app.js draws the tools.
// Every "exact" figure counts deals: a particular set of a missing cards in West's hand and the rest in East's
// happens in C(u − m, 13 − a) of the C(u, 13) ways to fill West's hand from the u unseen cards (u = 26 when you can
// see your own hand and dummy).
(function (root) {
  "use strict";
  const req = typeof require !== "undefined" ? require : null;
  const E = root.BridgeEngine || (req && req("./engine.js"));
  const C = E.choose;
  function shuffle(rnd, a) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  // ---------- Suit breaks and vacant places ----------
  // m missing cards; West has vw unknown places, East ve (13 and 13 before any card is seen).
  // For each split a-b: its chance, and the chance of one particular layout with that split.
  function splits(m, vw, ve) {
    vw = vw === undefined ? 13 : vw; ve = ve === undefined ? 13 : ve;
    const u = vw + ve, total = C(u, vw), out = [];
    for (let a = m; a >= 0; a--) {
      const one = C(u - m, vw - a) / total;           // one particular set of a cards with West
      out.push({ west: a, east: m - a, p: C(m, a) * one, one });
    }
    return out;
  }
  // The usual way to show it: a-b and b-a together.
  function splitsTogether(m) {
    const by = {};
    for (const s of splits(m)) { const k = Math.max(s.west, s.east) + "-" + Math.min(s.west, s.east); by[k] = (by[k] || 0) + s.p; }
    return Object.keys(by).map(k => ({ split: k, p: by[k] })).sort((x, y) => +y.split.split("-")[1] - +x.split.split("-")[1]);
  }
  // The same by dealing: n times, put the m cards in random places among West's vw and East's ve.
  function simulateSplits(m, vw, ve, n, rnd) {
    vw = vw === undefined ? 13 : vw; ve = ve === undefined ? 13 : ve;
    const places = Array.from({ length: vw + ve }, (_, i) => i), count = new Array(m + 1).fill(0);
    for (let t = 0; t < n; t++) {
      const a = shuffle(rnd, places).slice(0, m).filter(p => p < vw).length;
      count[a]++;
    }
    return { n, west: count };          // west[a] = deals where West got exactly a of them
  }
  // Vacant places: the chance a particular missing card is with West.
  const vacantWest = (vw, ve) => vw / (vw + ve);

  // ---------- Restricted choice ----------
  // Missing m cards: the queen, the jack and m − 2 small ones. On the first round one defender drops an honour and
  // the other follows small. That defender either had the honour alone or held both (then it could drop either
  // one; "random" picks each half the time, "always" always drops this one). Chance that the finesse against the
  // other defender wins (the dropped honour was alone) and that playing for the drop wins (it held both).
  function restricted(m, choice) {
    const total = C(26, 13);
    const alone = C(26 - m, 12) / total;           // this defender holds exactly that honour
    const both = C(26 - m, 11) / total;            // exactly the queen and the jack
    const w = choice === "always" ? 1 : 0.5;
    return { finesse: alone / (alone + both * w), drop: both * w / (alone + both * w), alone, both };
  }
  // The same by dealing: n random layouts, keep those where East drops the queen on the first round and West
  // follows small, and count where the jack is.
  function simulateRestricted(m, n, rnd, choice) {
    let kept = 0, finesse = 0;
    const places = Array.from({ length: 26 }, (_, i) => i);
    for (let t = 0; t < n; t++) {
      const pos = shuffle(rnd, places).slice(0, m);        // card 0 = queen, 1 = jack, the rest small; place < 13 = West
      const east = i => pos[i] >= 13;
      const eastCards = pos.map((p, i) => i).filter(east), westCards = pos.map((p, i) => i).filter(i => !east(i));
      let play;
      if (eastCards.length === 1 && eastCards[0] <= 1) play = eastCards[0];
      else if (eastCards.length === 2 && eastCards.includes(0) && eastCards.includes(1)) play = choice === "always" ? 0 : (rnd() < 0.5 ? 0 : 1);
      else continue;                                        // East does not drop an honour
      if (play !== 0 || !westCards.some(i => i >= 2)) continue;   // we want: East drops the queen, West follows small
      kept++;
      if (westCards.includes(1)) finesse++;
    }
    return { n, kept, finesse };
  }

  // ---------- High-card points ----------
  // Exact distribution of the points in n cards taken from a pack with the given numbers of aces, kings, queens,
  // jacks and other cards. p[h] = chance of exactly h points.
  function hcpDist(cnt, n) {
    cnt = cnt || { A: 4, K: 4, Q: 4, J: 4, x: 36 };
    n = n === undefined ? 13 : n;
    const total = C(cnt.A + cnt.K + cnt.Q + cnt.J + cnt.x, n), p = new Array(41).fill(0);
    for (let a = 0; a <= cnt.A; a++) for (let k = 0; k <= cnt.K; k++) for (let q = 0; q <= cnt.Q; q++) for (let j = 0; j <= cnt.J; j++) {
      const x = n - a - k - q - j;
      if (x < 0 || x > cnt.x) continue;
      p[4 * a + 3 * k + 2 * q + j] += C(cnt.A, a) * C(cnt.K, k) * C(cnt.Q, q) * C(cnt.J, j) * C(cnt.x, x) / total;
    }
    return p;
  }
  // What is left for partner when you can see your own hand (partner's 13 come from the other 39 cards).
  function unseenCounts(hand) {
    const cnt = { A: 4, K: 4, Q: 4, J: 4, x: 36 };
    for (const c of hand) { const r = c % 13; if (r === 12) cnt.A--; else if (r === 11) cnt.K--; else if (r === 10) cnt.Q--; else if (r === 9) cnt.J--; else cnt.x--; }
    return cnt;
  }
  const atLeast = (p, h) => p.slice(h).reduce((s, x) => s + x, 0);
  const mean = p => p.reduce((s, x, h) => s + x * h, 0);
  // Partner's length in a suit when you hold `mine` of it: hypergeometric over the 39 unseen cards.
  function lengthDist(mine) {
    const r = 13 - mine, total = C(39, 13), p = [];
    for (let l = 0; l <= Math.min(13, r); l++) p.push(C(r, l) * C(39 - r, 13 - l) / total);
    return p;
  }

  // ---------- Monte Carlo: partner's hand ----------
  // Deal the 39 cards you cannot see n times; partner's points and length in suit s each time.
  function simulatePartner(hand, s, n, rnd) {
    const rest = Array.from({ length: 52 }, (_, i) => i).filter(c => !hand.includes(c));
    const hcp = new Array(41).fill(0), len = new Array(14).fill(0);
    for (let t = 0; t < n; t++) {
      const p = shuffle(rnd, rest).slice(0, 13);
      hcp[E.hcp(p)]++;
      len[p.filter(c => Math.floor(c / 13) === s).length]++;
    }
    return { n, hcp, len };
  }

  // ---------- The value of a sacrifice ----------
  // They bid a game (their contract `them`, vulnerable vt) that makes with chance p, else goes one down undoubled.
  // You can instead sacrifice in `us` (vulnerable vu), doubled, going `down` tricks down. Your score each way, the
  // expected gain in points and in IMPs (against the other table passing), and the break-even chance.
  function sacrifice(them, vt, us, vu, down, p) {
    const make = E.scoreDeal(them, them.level + 6, vt).score;          // their score when they make it
    const set = -E.scoreDeal(them, them.level + 5, vt).score;          // what you score when they go one down
    const sac = E.scoreDeal(Object.assign({}, us, { doubled: 1 }), us.level + 6 - down, vu).score;  // negative: your score
    const pass = p * -make + (1 - p) * set;
    const gainPts = sac - pass;
    const gainImps = p * E.imps(sac + make) + (1 - p) * E.imps(sac - set);
    const breakEven = (set - sac) / (set + make);                       // p where the two are equal in points
    return { make, set, sac, pass, gainPts, gainImps, breakEven };
  }

  // Two standard errors of a simulated proportion: the usual width of its wobble.
  const margin = (p, n) => 2 * Math.sqrt(Math.max(p * (1 - p), 1e-9) / n);

  const api = { splits, splitsTogether, simulateSplits, vacantWest, restricted, simulateRestricted, hcpDist, unseenCounts, atLeast, mean, lengthDist, simulatePartner, sacrifice, margin };
  root.BridgeMaths = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
