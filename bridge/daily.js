// Bridge Master: the daily challenge (version 8). Every date has a deal of the day and a puzzle of the day, the
// same for everyone: both come from the date alone (your phone's date), so no server is needed.
// The deal is a full deal to bid and play; its computer field (field.js) is the same on every device too.
// The puzzle is a double-dummy ending found by searching endings made from the date, with the same rules as the
// puzzles in puzzles.js: exactly one winning first card, at least two turns on the solution line with only one
// winning card, and cashing a top winner first must fail. Easy on Monday and Tuesday, medium Wednesday to Friday,
// hard at the weekend.
(function (root) {
  "use strict";
  const req = typeof require !== "undefined" ? require : null;
  const E = root.BridgeEngine || (req && req("./engine.js"));
  const S = root.BridgeSolver || (req && req("./solver.js"));
  const PZ = root.BridgePuzzles || (req && req("./puzzles.js"));
  const { suitOf, rankOf } = E;

  // ---------- Dates ----------
  const pad = n => (n < 10 ? "0" : "") + n;
  // The local calendar date of d (default now) as YYYY-MM-DD.
  const dateKey = d => { d = d || new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
  const validKey = k => /^\d{4}-\d{2}-\d{2}$/.test(k) && !isNaN(dayIndex(k)) && keyOfDay(dayIndex(k)) === k;
  function dayIndex(k) { const [y, m, d] = k.split("-").map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); }
  function keyOfDay(n) { const d = new Date(n * 864e5); return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()); }
  const weekday = k => (dayIndex(k) + 4) % 7;     // 0 = Sunday (day 0, 1 January 1970, was a Thursday)
  const addDays = (k, n) => keyOfDay(dayIndex(k) + n);
  const DAY_NAME = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const longDate = k => { const [y, m, d] = k.split("-").map(Number); return DAY_NAME[weekday(k)] + " " + d + " " + MONTH[m - 1] + " " + y; };
  const shortDate = k => { const [, m, d] = k.split("-").map(Number); return d + " " + MONTH[m - 1].slice(0, 3); };

  // FNV-1a: a 32-bit number from a string, the same on every device.
  function hash32(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  }

  // ---------- The deal of the day ----------
  // Board numbers go round 1..16 day by day, so the dealer and vulnerability change too.
  function deal(k) {
    const dealNo = 1 + (((dayIndex(k) % 16) + 16) % 16), info = E.boardInfo(dealNo);
    return { key: k, seed: hash32("bridge-master deal " + k), dealNo, dealer: info.dealer, vul: info.vul.slice() };
  }

  // ---------- The puzzle of the day ----------
  // Tier by weekday: 0 easy (4 or 5 cards each), 1 medium (6), 2 hard (7).
  const TIER_OF_DAY = [2, 0, 0, 1, 1, 1, 2];
  const SIZES = [[4, 5], [6], [7]];
  const tierOf = k => TIER_OF_DAY[weekday(k)];
  // North-South play the line out: a winning card each turn (the top card of the first winning group), the defence
  // its best card. Counts the turns where only one group of cards wins. Null if the solver gives up.
  function criticalTurns(st, solver) {
    st = PZ.clone(st);
    let critical = 0;
    while (PZ.toPlay(st) >= 0) {
      const seat = PZ.toPlay(st);
      if (seat % 2) { const c = PZ.defend(st, solver); if (c === null || c === undefined) return null; PZ.play(st, c); continue; }
      const o = PZ.options(st, solver);
      if (!o || !o.good.length) return null;
      if (o.groups.length >= 2 && o.goodGroups.length === 1) critical++;
      PZ.play(st, o.goodGroups[0][0]);
    }
    return critical;
  }
  // Searches endings made from the date until one passes. Returns a puzzle in the puzzles.js format with
  // id "D" + date, or null after `maxTries` (the page then uses a puzzle from the list).
  function puzzle(k, opts) {
    opts = opts || {};
    const solver = S.makeSolver(4e6), tier = tierOf(k), sizes = SIZES[tier];
    const rnd0 = E.rng(hash32("bridge-master puzzle " + k));
    const maxTries = opts.maxTries || 20000;
    for (let t = 0; t < maxTries; t++) {
      const seed = (rnd0() * 4294967296) >>> 0, rnd = E.rng(seed);
      const n = sizes[Math.floor(rnd() * sizes.length)];
      const trump = rnd() < 0.4 ? 4 : Math.floor(rnd() * 4);
      const leader = rnd() < 0.5 ? 2 : 0;
      const deck = Array.from({ length: 52 }, (_, i) => i);
      for (let i = 51; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
      const hands = [0, 1, 2, 3].map(s => E.sortHand(deck.slice(s * n, s * n + n)));
      const v = solver.solve(hands, trump, [], leader);
      if (v === null || v < 2 || n - v > (n >= 7 ? 2 : 1)) continue;
      const st = { trump, target: v, k: n, hands, trick: [], lead: leader, ns: 0, tricks: [], last: null };
      const o = PZ.options(st, solver);
      if (!o || o.goodGroups.length !== 1 || o.groups.length < 3) continue;
      // the obvious play must fail: some top winner (no card of its suit out above it) is not the answer
      const all = [].concat(...hands);
      const masters = hands[leader].filter(c => !all.some(x => suitOf(x) === suitOf(c) && rankOf(x) > rankOf(c)));
      if (!masters.some(c => o.ev.get(c) < v)) continue;
      const crit = criticalTurns(st, solver);
      if (crit === null || crit < 2) continue;
      if (opts.onProgress) opts.onProgress(t + 1);
      return { id: "D" + k, date: k, tier, trump, leader, target: v, deal: PZ.dealText(hands), seed, tries: t + 1 };
    }
    return null;
  }

  // ---------- Your daily record and streak ----------
  // prog.daily[date] = { deal: { ns, k, by, tricks, pct?, imps? }, puzzle: { solved: true, clean, hints } };
  // a day counts for the streak when you finish its deal or solve its puzzle on that same date.
  function entry(prog, k) { prog.daily = prog.daily || {}; return prog.daily[k] = prog.daily[k] || {}; }
  function recordDeal(prog, k, res) { const e = entry(prog, k); if (!e.deal) e.deal = res; return e.deal; }
  function recordPuzzle(prog, k, res) {
    const e = entry(prog, k), first = !e.puzzle;
    if (first) e.puzzle = res;
    else if (res.clean) e.puzzle.clean = true;
    return { first };
  }
  const doneOn = (prog, k) => { const e = prog.daily && prog.daily[k]; return !!(e && (e.deal || (e.puzzle && e.puzzle.solved))); };
  // current: days in a row up to today (or up to yesterday while today is still open); best: the longest run.
  function streak(prog, today) {
    let cur = 0, d = doneOn(prog, today) ? today : addDays(today, -1);
    while (doneOn(prog, d)) { cur++; d = addDays(d, -1); }
    const days = Object.keys(prog.daily || {}).filter(validKey).sort();
    let best = 0, run = 0, prev = null;
    for (const k of days) {
      if (!doneOn(prog, k)) { run = 0; prev = null; continue; }
      run = prev && dayIndex(k) - dayIndex(prev) === 1 ? run + 1 : 1;
      prev = k; best = Math.max(best, run);
    }
    return { current: cur, best: Math.max(best, cur) };
  }

  const api = { dateKey, validKey, dayIndex, keyOfDay, weekday, addDays, longDate, shortDate, DAY_NAME, hash32, deal, TIER_OF_DAY, tierOf, puzzle, criticalTurns, recordDeal, recordPuzzle, doneOn, streak };
  root.BridgeDaily = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
