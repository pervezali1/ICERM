// Double-dummy solver: with all four hands known, how many tricks can each side take with perfect play?
// Alpha-beta search on "can North-South take at least k tricks?", a transposition table keyed by the
// relative ranks of the cards left, equivalent cards searched once, quick-trick cut-offs and move ordering
// that tries the likely best card first.
// Used by the computer players near the end of a deal (sampling the hidden cards), by the hints, and after a
// deal is over by Analyze (all four hands are known then).
(function (root) {
  "use strict";

  // hands: array of 4 arrays of cards (0..51), trump 0..3 or 4, leader seat, trick: [{seat, card}] already played
  // to the current trick (leader = trick[0].seat when trick is not empty). Returns NS tricks from here on.
  function makeSolver(nodeLimit) {
    let nodes = 0, limit = nodeLimit || 2e6, aborted = false;
    let trump = 4, TT = null, ttTrump = -1;
    const H = new Int32Array(16);          // H[seat * 4 + suit] = bit mask of ranks (bit r = rank r, 12 = ace)
    const T = new Int32Array(4);           // cards on the table in the current trick, per suit
    const popc = x => { x = x - ((x >>> 1) & 0x55555555); x = (x & 0x33333333) + ((x >>> 2) & 0x33333333); return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; };
    const hiBit = x => 31 - Math.clz32(x);

    function load(hands) {
      H.fill(0); T.fill(0);
      for (let s = 0; s < 4; s++) for (const c of hands[s]) H[s * 4 + ((c / 13) | 0)] |= 1 << (c % 13);
    }

    // Relative-rank key: for each suit, the owners of the remaining cards from high to low (and how many).
    function key(leader) {
      let k = String.fromCharCode(leader + 48);
      for (let s = 0; s < 4; s++) {
        let all = H[s] | H[4 + s] | H[8 + s] | H[12 + s], code = 0, n = 0;
        while (all) {
          const r = hiBit(all), b = 1 << r;
          code = code * 4 + ((H[s] & b) ? 0 : (H[4 + s] & b) ? 1 : (H[8 + s] & b) ? 2 : 3);
          n++; all ^= b;
        }
        code = code * 16 + n;                 // < 2^30
        k += String.fromCharCode(code & 0x7fff, code >>> 15);
      }
      return k;
    }

    // One card per group of equivalent cards for `seat` (touching once played cards are removed), in `out`.
    function moves(seat, ledSuit, out) {
      out.length = 0;
      const base = seat * 4;
      const one = ledSuit >= 0 && H[base + ledSuit];
      for (let s = one ? ledSuit : 0; s < (one ? ledSuit + 1 : 4); s++) {
        const m = H[base + s];
        if (!m) continue;
        let all = H[s] | H[4 + s] | H[8 + s] | H[12 + s] | T[s];
        let runLow = -1;
        while (all) {
          const r = hiBit(all), b = 1 << r;
          if (m & b) runLow = r;
          else if (runLow >= 0) { out.push(s * 13 + runLow); runLow = -1; }
          all ^= b;
        }
        if (runLow >= 0) out.push(s * 13 + runLow);
      }
      return out;
    }

    // Highest remaining card of a suit (rank) and who holds it, or -1.
    function topOwner(s) {
      const all = H[s] | H[4 + s] | H[8 + s] | H[12 + s];
      if (!all) return -1;
      const b = 1 << hiBit(all);
      return (H[s] & b) ? 0 : (H[4 + s] & b) ? 1 : (H[8 + s] & b) ? 2 : 3;
    }

    // Move ordering: a score per card, best first. Cut-offs come sooner when the best card is tried first.
    const sc = new Float64Array(16);
    function order(ms, seat, tSeat, tCard, tn) {
      const n = ms.length;
      if (n < 2) return ms;
      const pard = (seat + 2) & 3, lho = (seat + 1) & 3, rho = (seat + 3) & 3;
      if (tn === 0) {
        for (let i = 0; i < n; i++) {
          const c = ms[i], s = (c / 13) | 0, r = c % 13;
          const own = topOwner(s);
          const myLen = popc(H[seat * 4 + s]), pLen = popc(H[pard * 4 + s]);
          const oppHave = H[lho * 4 + s] | H[rho * 4 + s];
          let v = 0;
          const all = H[s] | H[4 + s] | H[8 + s] | H[12 + s];
          const topRun = ((all >>> (r + 1)) & ~(H[seat * 4 + s] >>> (r + 1))) === 0;     // nothing above c held by others
          if (own === seat) v = topRun ? 60 : 10;                                      // cash a sure winner
          else if (own === pard) v = 40 - r;                                           // lead low to partner's winner
          else v = -r * 0.5;
          if (trump !== 4) {
            if (s !== trump && !H[pard * 4 + s] && H[pard * 4 + trump] && oppHave) v += 25;     // partner ruffs
            if (s !== trump && ((!H[lho * 4 + s] && H[lho * 4 + trump]) || (!H[rho * 4 + s] && H[rho * 4 + trump]))) v -= 30;   // they ruff
            if (s === trump && own === seat) v += 15;                                  // draw trumps
          } else {
            v += (myLen + pLen) * 2;                                                   // long suits in no trumps
          }
          if (!oppHave) v += own === seat ? 20 : -10;
          sc[i] = v;
        }
      } else {
        // current winner of the trick
        let wSeat = tSeat[0], wCard = tCard[0];
        for (let i = 1; i < tn; i++) {
          const c = tCard[i], cs = (c / 13) | 0, ws = (wCard / 13) | 0;
          if (cs === ws ? c > wCard : cs === trump) { wSeat = tSeat[i]; wCard = tCard[i]; }
        }
        const pardWins = (wSeat & 1) === (seat & 1);
        const ws = (wCard / 13) | 0, ledS = (tCard[0] / 13) | 0;
        const last = tn === 3;
        for (let i = 0; i < n; i++) {
          const c = ms[i], s = (c / 13) | 0, r = c % 13;
          const beats = s === ws ? c > wCard : s === trump;
          let v;
          if (pardWins) v = beats ? -20 - r : 20 - r;                                  // don't overtake partner
          else if (beats) v = (last || s === trump ? 40 : 30) - r;                     // cheapest winner first
          else v = -r;
          if (s !== ledS && !beats) {                                                  // discard: from a short, worthless suit
            const len = popc(H[seat * 4 + s]);
            v = -r - (topOwner(s) === seat ? 10 : 0) - len;
          }
          sc[i] = v;
        }
      }
      // insertion sort by score, high first
      for (let i = 1; i < n; i++) {
        const c = ms[i], v = sc[i];
        let j = i - 1;
        while (j >= 0 && sc[j] < v) { ms[j + 1] = ms[j]; sc[j + 1] = sc[j]; j--; }
        ms[j + 1] = c; sc[j + 1] = v;
      }
      return ms;
    }

    // Quick tricks for the side on lead at an empty trick (lower bound), only when it is safe to count.
    function quickTricks(leader) {
      const opp1 = (leader + 1) & 3, opp2 = (leader + 3) & 3;
      if (trump !== 4 && (H[opp1 * 4 + trump] || H[opp2 * 4 + trump])) {
        // only top trumps are sure
        let q = 0, all = H[trump] | H[4 + trump] | H[8 + trump] | H[12 + trump];
        while (all) { const b = 1 << hiBit(all); if (H[leader * 4 + trump] & b) q++; else break; all ^= b; }
        return q;
      }
      let q = 0;
      for (let s = 0; s < 4; s++) {
        let all = H[s] | H[4 + s] | H[8 + s] | H[12 + s], top = 0;
        while (all) { const b = 1 << hiBit(all); if (H[leader * 4 + s] & b) top++; else break; all ^= b; }
        if (!top) continue;
        const myLen = popc(H[leader * 4 + s]);
        const oppMax = Math.max(popc(H[opp1 * 4 + s]), popc(H[opp2 * 4 + s]));
        // once the opponents are out of the suit, the rest of my suit is also good (they hold no trumps)
        q += top >= oppMax ? myLen : top;
      }
      return q;
    }

    function store(k, e, lo, hi) {
      const cur = e || [0, 13];
      if (lo !== null && lo > cur[0]) cur[0] = lo;
      if (hi !== null && hi < cur[1]) cur[1] = hi;
      if (!e) TT.set(k, cur);
    }

    // Can NS take at least `target` more tricks from this position (trick empty, `leader` to lead)?
    function canMake(leader, target, left) {
      if (target <= 0) return true;
      if (target > left) return false;
      if (++nodes > limit) { aborted = true; return false; }
      const k = key(leader);
      const e = TT.get(k);
      if (e) {
        if (target <= e[0]) return true;    // e[0] = known lower bound
        if (target > e[1]) return false;    // e[1] = known upper bound
      }
      const nsLead = (leader & 1) === 0;
      const qt = quickTricks(leader);
      if (nsLead && qt >= target) { store(k, e, qt, null); return true; }
      if (!nsLead && left - qt < target) { store(k, e, null, left - qt); return false; }
      if (trump !== 4) {
        // the top trumps held in one hand are sure tricks: each wins the trick it is played to
        let all = H[trump] | H[4 + trump] | H[8 + trump] | H[12 + trump];
        if (all) {
          const owner = topOwner(trump);
          let run = 0;
          while (all) { const b = 1 << hiBit(all); if (H[owner * 4 + trump] & b) run++; else break; all ^= b; }
          if ((owner & 1) === 0) { if (run >= target) { store(k, e, run, null); return true; } }
          else if (left - run < target) { store(k, e, null, left - run); return false; }
        }
      }
      const res = playTrick(leader, target, left, [0, 0, 0, 0], [0, 0, 0, 0], 0);
      if (aborted) return false;
      if (res) store(k, e, target, null); else store(k, e, null, target - 1);
      return res;
    }

    // Play the rest of the current trick (tn cards already on the table), then recurse.
    function playTrick(leader, target, left, tSeat, tCard, tn) {
      const seat = tn ? (tSeat[tn - 1] + 1) & 3 : leader;
      const led = tn ? (tCard[0] / 13) | 0 : -1;
      const list = order(moves(seat, led, []), seat, tSeat, tCard, tn);
      const ns = (seat & 1) === 0;
      for (let i = 0; i < list.length; i++) {
        const c = list[i], s = (c / 13) | 0, b = 1 << (c % 13);
        H[seat * 4 + s] &= ~b; T[s] |= b;
        tSeat[tn] = seat; tCard[tn] = c;
        let ok;
        if (tn === 3) {
          let w = tSeat[0], wc = tCard[0];
          for (let j = 1; j < 4; j++) {
            const x = tCard[j], xs = (x / 13) | 0, wsu = (wc / 13) | 0;
            if (xs === wsu ? x > wc : xs === trump) { w = tSeat[j]; wc = x; }
          }
          const won = (w & 1) === 0 ? 1 : 0;
          const saved = [T[0], T[1], T[2], T[3]];
          T.fill(0);
          ok = canMake(w, target - won, left - 1);
          T[0] = saved[0]; T[1] = saved[1]; T[2] = saved[2]; T[3] = saved[3];
        } else ok = playTrick(leader, target, left, tSeat, tCard, tn + 1);
        H[seat * 4 + s] |= b; T[s] &= ~b;
        if (aborted) return false;
        if (ns && ok) return true;
        if (!ns && !ok) return false;
      }
      return !ns;
    }

    function begin(hands, tr, trickSoFar, keepTT) {
      load(hands);
      trump = tr;
      for (const p of trickSoFar) T[(p.card / 13) | 0] |= 1 << (p.card % 13);
      if (!keepTT || !TT || ttTrump !== tr) { TT = new Map(); ttTrump = tr; nodes = 0; }
      aborted = false;
    }

    // Exact NS tricks from a position (the current trick may be partly played). Null if the node limit is hit.
    // keepTT: reuse what earlier searches with the same trump suit learned (valid for any position).
    // guess: a likely answer, tried first (saves search steps).
    function solve(hands, tr, trickSoFar, leader, keepTT, guess) {
      begin(hands, tr, trickSoFar, keepTT);
      let total = 0;
      for (let s = 0; s < 4; s++) { let n = 0; for (let u = 0; u < 4; u++) n += popc(H[s * 4 + u]); total = Math.max(total, n + (trickSoFar.some(p => p.seat === s) ? 1 : 0)); }
      const tSeat = [0, 0, 0, 0], tCard = [0, 0, 0, 0];
      trickSoFar.forEach((p, i) => { tSeat[i] = p.seat; tCard[i] = p.card; });
      const tn = trickSoFar.length;
      const test = t => tn ? playTrick(tSeat[0], t, total, tSeat, tCard, tn) : canMake(leader, t, total);
      // binary search on the answer; a guess g is tried first with g + 1, which usually settles it in two steps
      let lo = 0, hi = total;
      const tries = guess === undefined || guess === null ? [] : [Math.max(0, Math.min(total, guess)), Math.max(0, Math.min(total, guess)) + 1];
      while (lo < hi) {
        while (tries.length && !(tries[0] > lo && tries[0] <= hi)) tries.shift();
        const mid = tries.length ? tries.shift() : (lo + hi + 1) >> 1;
        if (test(mid)) lo = mid; else hi = mid - 1;
        if (aborted) return null;
      }
      return lo;
    }

    // For each legal card of `seat` (whose turn it is), the NS tricks from here on after playing it.
    function evalMoves(hands, tr, trickSoFar, seat, legal) {
      const res = new Map();
      TT = null; nodes = 0;
      let guess = null;
      for (const c of legal) {
        const hs = hands.map(h => h.slice());
        hs[seat] = hs[seat].filter(x => x !== c);
        const t = trickSoFar.concat([{ seat, card: c }]);
        let v;
        if (t.length === 4) {
          const w = winnerOfStatic(t, tr);
          const won = w % 2 === 0 ? 1 : 0;
          const rest = solve(hs, tr, [], w, true, guess === null ? null : guess - won);
          v = rest === null ? null : rest + won;
        } else v = solve(hs, tr, t, t[0].seat, true, guess);
        if (v === null) return null;
        res.set(c, v);
        guess = v;
      }
      return res;
    }

    // Tricks each player can take as declarer in each strain: table[strain][declarer], strain 0..4 (4 = NT).
    // 20 searches; the opening leader is declarer's left-hand opponent. Null entries where the node limit hit.
    function makeableTable(hands, onProgress) {
      const table = [], n = Math.max(...hands.map(h => h.length));
      for (let strain = 0; strain < 5; strain++) {
        TT = null;
        const row = [];
        let guess = null;   // North-South tricks found with the previous declarer: usually the same or close
        for (let decl = 0; decl < 4; decl++) {
          nodes = 0;
          const ns = solve(hands, strain, [], (decl + 1) & 3, true, guess);
          row.push(ns === null ? null : (decl & 1) === 0 ? ns : n - ns);
          if (ns !== null) guess = ns;
          if (onProgress) onProgress(strain * 4 + decl + 1, 20);
        }
        table.push(row);
      }
      return table;
    }

    // Opening leads (version 9): North-South tricks after each card in `cards` is led by `leader` from the full
    // position. One search per card with its own step limit, sharing what the searches learn. Null where a search
    // ran out of steps. onProgress(done, total) after each card.
    function leadValues(hands, tr, leader, cards, onProgress) {
      const res = new Map();
      TT = null;
      let guess = null;
      cards.forEach((c, i) => {
        nodes = 0;
        const hs = hands.map(h => h.slice());
        hs[leader] = hs[leader].filter(x => x !== c);
        const v = solve(hs, tr, [{ seat: leader, card: c }], leader, true, guess);
        res.set(c, v);
        if (v !== null) guess = v;
        if (onProgress) onProgress(i + 1, cards.length);
      });
      return res;
    }

    return { solve, evalMoves, makeableTable, leadValues, get nodes() { return nodes; } };
  }

  function winnerOfStatic(trick, trump) {
    let best = trick[0];
    for (let i = 1; i < trick.length; i++) {
      const p = trick[i];
      const bs = Math.floor(best.card / 13), ps = Math.floor(p.card / 13);
      if (ps === bs) { if (p.card > best.card) best = p; }
      else if (ps === trump) best = p;
    }
    return best.seat;
  }

  const api = { makeSolver, winnerOfStatic };
  root.BridgeSolver = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
