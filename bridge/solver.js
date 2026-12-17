// Double-dummy solver: with all four hands known, how many tricks can each side take with perfect play?
// Alpha-beta search on "can North-South take at least k tricks?", a transposition table keyed by the
// relative ranks of the cards left, equivalent cards searched once, and quick-trick cut-offs.
// Used by the computer players near the end of a deal (sampling the hidden cards) and by the hints.
(function (root) {
  "use strict";

  // hands: array of 4 arrays of cards (0..51), trump 0..3 or 4, leader seat, trick: [{seat, card}] already played
  // to the current trick (leader = trick[0].seat when trick is not empty). Returns NS tricks from here on.
  function makeSolver(nodeLimit) {
    let nodes = 0, limit = nodeLimit || 2e6, aborted = false;
    let H, trump, TT, T = [0, 0, 0, 0];   // T: cards on the table in the current trick, per suit
    const lowestBit = x => x & -x;
    const bitIndex = x => 31 - Math.clz32(x);

    function suitMasks(cards) {
      const m = [0, 0, 0, 0];
      for (const c of cards) m[Math.floor(c / 13)] |= 1 << (c % 13);
      return m;
    }

    // Relative-rank key: for each suit, the owners of the remaining cards from high to low.
    function key(leader) {
      let k = String(leader);
      for (let s = 0; s < 4; s++) {
        const all = H[0][s] | H[1][s] | H[2][s] | H[3][s];
        let part = "";
        for (let r = 12; r >= 0; r--) {
          const b = 1 << r;
          if (!(all & b)) continue;
          part += (H[0][s] & b) ? "0" : (H[1][s] & b) ? "1" : (H[2][s] & b) ? "2" : "3";
        }
        k += "|" + part;
      }
      return k;
    }

    // Moves for a seat: one card per group of equivalent cards (touching once played cards are removed).
    function moves(seat, ledSuit) {
      const out = [];
      const hs = H[seat];
      const suits = ledSuit >= 0 && hs[ledSuit] ? [ledSuit] : [0, 1, 2, 3];
      for (const s of suits) {
        let m = hs[s];
        if (!m) continue;
        const all = H[0][s] | H[1][s] | H[2][s] | H[3][s] | T[s];
        // walk from high to low, emit the lowest card of each run held by this seat
        let r = 12, runLow = -1;
        while (r >= 0) {
          const b = 1 << r;
          if (all & b) {
            if (m & b) runLow = r;
            else if (runLow >= 0) { out.push(s * 13 + runLow); runLow = -1; }
          }
          r--;
        }
        if (runLow >= 0) out.push(s * 13 + runLow);
      }
      return out;
    }

    function winnerOf(trick) {
      let best = trick[0];
      for (let i = 1; i < trick.length; i++) {
        const p = trick[i];
        const bs = Math.floor(best.card / 13), ps = Math.floor(p.card / 13);
        if (ps === bs) { if (p.card > best.card) best = p; }
        else if (ps === trump) best = p;
      }
      return best.seat;
    }

    function order(ms, seat, trick) {
      // simple ordering: leader high first; 2nd hand low; 3rd/4th: cheapest winner first, then low
      if (!trick.length) return ms.sort((a, b) => (b % 13) - (a % 13));
      const cur = winnerOf(trick);
      const partnerWinning = (cur % 2) === (seat % 2);
      const scored = ms.map(c => {
        const t = trick.concat([{ seat, card: c }]);
        const wins = winnerOf(t) === seat;
        let sc = 0;
        if (partnerWinning) sc = wins ? -20 - (c % 13) : 20 - (c % 13);
        else sc = wins ? 30 - (c % 13) : -(c % 13);
        return [sc, c];
      });
      scored.sort((a, b) => b[0] - a[0]);
      return scored.map(x => x[1]);
    }

    // Quick tricks for the side on lead at an empty trick (lower bound), only when it is safe to count.
    function quickTricks(leader) {
      const opp1 = (leader + 1) % 4, opp2 = (leader + 3) % 4, pard = (leader + 2) % 4;
      if (trump !== 4 && (H[opp1][trump] || H[opp2][trump])) {
        // count only top trumps
        let q = 0;
        const all = H[0][trump] | H[1][trump] | H[2][trump] | H[3][trump];
        for (let r = 12; r >= 0; r--) { const b = 1 << r; if (!(all & b)) continue; if (H[leader][trump] & b) q++; else break; }
        return q;
      }
      let q = 0;
      for (let s = 0; s < 4; s++) {
        const all = H[0][s] | H[1][s] | H[2][s] | H[3][s];
        let top = 0;
        for (let r = 12; r >= 0; r--) { const b = 1 << r; if (!(all & b)) continue; if (H[leader][s] & b) top++; else break; }
        if (!top) continue;
        const myLen = popc(H[leader][s]);
        const oppMax = Math.max(popc(H[opp1][s]), popc(H[opp2][s]));
        // after the opponents are out of the suit, the rest of my suit is also good (when they hold no trumps)
        q += top >= oppMax ? myLen : top;
        void pard;
      }
      return q;
    }
    function popc(x) { let n = 0; while (x) { x &= x - 1; n++; } return n; }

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
      const nsLead = leader % 2 === 0;
      const qt = quickTricks(leader);
      if (nsLead && qt >= target) return true;
      if (!nsLead && left - qt < target) { store(k, e, null, left - qt); return false; }
      const res = playTrick(leader, [], target, left);
      if (res) store(k, e, target, null); else store(k, e, null, target - 1);
      return res;
    }
    function store(k, e, lo, hi) {
      const cur = e || [0, 13];
      if (lo !== null && lo > cur[0]) cur[0] = lo;
      if (hi !== null && hi < cur[1]) cur[1] = hi;
      TT.set(k, cur);
    }

    function playTrick(leader, trick, target, left) {
      const seat = trick.length ? (trick[trick.length - 1].seat + 1) % 4 : leader;
      const led = trick.length ? Math.floor(trick[0].card / 13) : -1;
      const ms = order(moves(seat, led), seat, trick);
      const ns = seat % 2 === 0;
      for (const c of ms) {
        const s = Math.floor(c / 13), b = 1 << (c % 13);
        H[seat][s] &= ~b; T[s] |= b;
        trick.push({ seat, card: c });
        let ok;
        if (trick.length === 4) {
          const w = winnerOf(trick);
          const won = w % 2 === 0 ? 1 : 0;
          const saved = T; T = [0, 0, 0, 0];
          ok = canMake(w, target - won, left - 1);
          T = saved;
        } else ok = playTrick(leader, trick, target, left);
        trick.pop();
        H[seat][s] |= b; T[s] &= ~b;
        if (aborted) return false;
        if (ns && ok) return true;
        if (!ns && !ok) return false;
      }
      return !ns;
    }

    // Exact NS tricks from a position (the current trick may be partly played). Null if the node limit is hit.
    function solve(hands, tr, trickSoFar, leader, keepTT) {
      H = hands.map(suitMasks);
      trump = tr;
      T = [0, 0, 0, 0];
      for (const p of trickSoFar) T[Math.floor(p.card / 13)] |= 1 << (p.card % 13);
      if (!keepTT || !TT) { TT = new Map(); nodes = 0; }
      aborted = false;
      const total = Math.max(...[0, 1, 2, 3].map(s => H[s].reduce((a, m) => a + popc(m), 0) + (trickSoFar.some(p => p.seat === s) ? 1 : 0)));
      let lo = 0, hi = total;
      const test = t => trickSoFar.length ? playTrick(leader, trickSoFar.slice(), t, total) : canMake(leader, t, total);
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (test(mid)) lo = mid; else hi = mid - 1;
        if (aborted) return null;
      }
      return lo;
    }

    // For each legal card of `seat` (whose turn it is), the NS tricks from here on after playing it.
    function evalMoves(hands, tr, trickSoFar, seat, legal) {
      const res = new Map();
      TT = null; nodes = 0;
      for (const c of legal) {
        const hs = hands.map(h => h.slice());
        hs[seat] = hs[seat].filter(x => x !== c);
        const t = trickSoFar.concat([{ seat, card: c }]);
        let v;
        if (t.length === 4) {
          const w = winnerOfStatic(t, tr);
          const rest = solve(hs, tr, [], w, true);
          v = rest === null ? null : rest + (w % 2 === 0 ? 1 : 0);
        } else v = solve(hs, tr, t, t[0].seat, true);
        if (v === null) return null;
        res.set(c, v);
      }
      return res;
    }

    return { solve, evalMoves, get nodes() { return nodes; } };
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
