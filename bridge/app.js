// Bridge Master: the page. You sit South; the computer plays North (your partner), East and West.
// The rules and the deal live in game.js; this file draws the table and the other tabs and handles taps.
(function () {
  "use strict";
  const E = window.BridgeEngine, B = window.BridgeBidding, Game = window.BridgeGame, CFG = window.BridgeConfig;
  const { suitOf, rankOf, partner, sideOf, SUIT_SYM, SUIT_NAME, RANKS, SEAT_NAME } = E;
  const $ = id => document.getElementById(id);
  const KEY = "icerm-bridge-game", KEY_SET = "icerm-bridge-settings", KEY_STATS = "icerm-bridge-stats",
    KEY_HIST = "icerm-bridge-history", KEY_RUBBER = "icerm-bridge-rubber", KEY_PROG = "icerm-bridge-progress", KEY_PARK = "icerm-bridge-parked",
    KEY_RUBBERS = "icerm-bridge-rubbers", KEY_FIELD = "icerm-bridge-field";
  const ALL_KEYS = [KEY, KEY_SET, KEY_STATS, KEY_HIST, KEY_RUBBER, KEY_PROG, KEY_PARK, KEY_RUBBERS, KEY_FIELD];
  const PRACTICE = ["bidding", "declarer", "defence"];

  // ---------- Stored data ----------
  function read(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } }
  const DEFAULTS = {
    skipBidding: false, hints: true, fourColour: true, fast: false, showPoints: true, confirmPlay: false,
    scoring: "duplicate", theme: "green", appearance: "auto", cardSize: "normal", leftHanded: false,
    suitOrder: "alternate", rankOrder: "high", trumpsLeft: true, sounds: false, vibrate: false, motion: "auto",
    level: "advanced", coach: "quick", conv: Object.assign({}, B.ALL_CONV),
    textSize: "normal", contrast: "auto", speak: false
  };
  const STATS0 = { deals: 0, total: 0, declared: 0, made: 0, defended: 0, beaten: 0, best: null, history: [],
    dupDeals: 0, bidAsked: 0, bidMatched: 0, rubbers: 0, rubbersWon: 0, practiceDeals: 0, fieldDeals: 0, fieldPct: 0, fieldImps: 0,
    adaptive: { level: "intermediate", recent: [] } };
  const settings = Object.assign({}, DEFAULTS, read(KEY_SET) || {});
  const stats = Object.assign({}, STATS0, read(KEY_STATS) || {});
  let hist = read(KEY_HIST); if (!Array.isArray(hist)) hist = [];
  let rubber = read(KEY_RUBBER); if (!rubber || !Array.isArray(rubber.games) || !Array.isArray(rubber.deals)) rubber = E.newRubber();
  const prog = Object.assign({ lessons: [], board: 0 }, read(KEY_PROG) || {});
  let rubbers = read(KEY_RUBBERS); if (!Array.isArray(rubbers)) rubbers = [];      // finished rubbers, newest first (version 8)
  let fields = read(KEY_FIELD); if (!fields || typeof fields !== "object" || Array.isArray(fields)) fields = {};   // computer fields by deal
  const DA = window.BridgeDaily, FI = window.BridgeField;
  const saveSettings = () => write(KEY_SET, settings);
  const saveStats = () => write(KEY_STATS, stats);
  const saveAll = () => { write(KEY, G); write(KEY_STATS, stats); write(KEY_HIST, hist); write(KEY_RUBBER, rubber); write(KEY_PROG, prog); };

  // ---------- Game state ----------
  let G = Game.restore(read(KEY));
  const ui = { token: 0, undo: [], hint: null, info: null, selLevel: 0, justPlayed: null, collecting: false, dealing: false, sel: null,
    tab: "Play", returnTab: "Play", settingsPage: "", analyzeId: null, timer: null, sheet: null, sheetCall: -1, replayFrom: 1 };
  const save = () => write(KEY, G);
  const rand32 = () => (Math.random() * 4294967296) >>> 0;
  function resetUi() {
    clearTimeout(ui.timer); ui.timer = null;
    try { if (settings.speak && window.speechSynthesis) speechSynthesis.cancel(); } catch (e) { /* ignore */ }
    Object.assign(ui, { undo: [], hint: null, info: null, selLevel: 0, justPlayed: null, collecting: false, sel: null });
  }

  // ---------- Starting deals ----------
  const normalMode = () => settings.scoring === "rubber" ? "rubber" : "duplicate";
  // An unfinished duplicate or rubber deal is put aside while you practise or replay, and comes back afterwards.
  function park() { if (G && G.phase !== "done" && Game.MODES[G.mode].counts) write(KEY_PARK, G); }
  const parked = () => Game.restore(read(KEY_PARK));
  function unpark() {
    const P0 = parked();
    try { localStorage.removeItem(KEY_PARK); } catch (e) { /* ignore */ }
    if (!P0) return false;
    resetUi(); G = P0; save(); showTab("Play"); step();
    return true;
  }
  const resumeOrNew = () => { if (!unpark()) startDeal(normalMode()); };
  function leaveBiddingSummary() {
    // a bidding-practice hand left at the summary still goes into Analyze
    if (G && G.mode === "bidding" && biddingSummary() && !G.counted) {
      G.counted = true; countBidding(); stats.practiceDeals++;
      const rec = Game.record(G); rec.result = { biddingOnly: true, nsScore: 0 };
      hist.unshift(rec); hist = hist.slice(0, 30);
    }
  }
  function startDeal(mode) {
    leaveBiddingSummary();
    if (PRACTICE.includes(mode)) park();
    else { try { localStorage.removeItem(KEY_PARK); } catch (e) { /* ignore */ } }
    resetUi();
    if (mode === "rubber") {
      if (rubber.done) rubber = E.newRubber();
      const n = rubber.deals.length + 1;
      G = Game.create({ mode, dealNo: n, seed: rand32(), dealer: (n - 1) % 4, vul: E.rubberVul(rubber), conv: settings.conv });
    } else if (PRACTICE.includes(mode)) {
      const d = Game.practiceDeal(mode, undefined, settings.conv);
      G = d ? Game.create({ mode, dealNo: d.dealNo, seed: d.seed, calls: mode === "bidding" ? undefined : d.calls, conv: settings.conv })
        : Game.create({ mode: "duplicate", dealNo: ++prog.board, seed: rand32(), conv: settings.conv });
    } else {
      prog.board = (prog.board || 0) + 1;
      G = Game.create({ mode: "duplicate", dealNo: prog.board, seed: rand32(), conv: settings.conv });
    }
    ui.dealing = true;
    saveAll();
    showTab("Play");
    step();
    startField(G);
  }
  const newDeal = () => G && (G.mode === "analysis" || G.mode === "shared" || G.mode === "daily" || G.mode === "custom") ? resumeOrNew() : startDeal(G && PRACTICE.includes(G.mode) ? G.mode : normalMode());
  function restartDeal() {
    // the same cards from the start; a finished deal that already counted is replayed for analysis
    const mode = G.phase === "done" && G.counted ? "analysis" : G.mode;
    const keepAuction = G.mode === "declarer" || G.mode === "defence" || (G.mode === "analysis" && G.source && (G.source === "declarer" || G.source === "defence"));
    const src = G.mode === "analysis" ? G.source : G.mode;
    const recId = G.recordId || G.sourceRecord, shared = G.shared, daily = G.daily, title = G.title;
    resetUi();
    G = Game.create({ mode, dealNo: G.dealNo, seed: G.seed, deal: G.deal, dealer: G.dealer, vul: G.vul, calls: keepAuction ? G.calls : undefined, conv: G.conv });
    if (title) G.title = title;
    if (mode === "analysis") { G.source = src; G.sourceRecord = recId; }
    if (shared) G.shared = shared;
    if (daily && mode === "daily") G.daily = daily;
    ui.dealing = true;
    save(); showTab("Play"); step();
  }
  function replayFrom(rec, t) {
    park(); leaveBiddingSummary(); resetUi();
    G = Game.replayFrom(Game.fromRecord(rec), t);
    G.source = rec.mode; G.sourceRecord = rec.id;
    save(); showTab("Play"); step();
  }
  function replayWhole(rec) {
    park(); leaveBiddingSummary(); resetUi();
    const keep = rec.mode === "declarer" || rec.mode === "defence";
    G = Game.create({ mode: "analysis", dealNo: rec.dealNo, seed: rec.seed, deal: rec.deal, dealer: rec.dealer, vul: rec.vul, calls: keep ? rec.calls : undefined, conv: rec.conv });
    G.source = rec.mode; G.sourceRecord = rec.id;
    ui.dealing = true; save(); showTab("Play"); step();
  }

  // A deal from a link someone shared: played like a practice hand (not in your totals); an unfinished game is kept aside.
  function openSharedDeal(sh) {
    leaveBiddingSummary(); park(); resetUi();
    G = Game.create({ mode: "shared", dealNo: sh.dealNo, seed: sh.seed, deal: sh.deal, dealer: sh.dealer, vul: sh.vul, conv: settings.conv });
    G.shared = { friend: sh.friend || null };
    ui.dealing = true; saveAll(); showTab("Play"); step(); startField(G);
  }

  // ---------- The daily challenge (version 8, daily.js) ----------
  // The deal of the day: the same cards for everyone on a date, with the same computer field. Like a shared deal it
  // is not in your running total, and an unfinished game is kept aside while you play it.
  function startDaily() {
    const k = DA.dateKey(), d = DA.deal(k);
    if (G && G.mode === "daily" && G.daily === k && G.phase !== "done") { closeSheet(); showTab("Play"); return; }   // carry on
    leaveBiddingSummary(); park(); resetUi();
    G = Game.create({ mode: "daily", dealNo: d.dealNo, seed: d.seed, dealer: d.dealer, vul: d.vul, conv: settings.conv });
    G.daily = k;
    ui.dealing = true; saveAll(); closeSheet(); showTab("Play"); step(); startField(G);
  }
  // Today's deal once you have finished it: its record in Analyze, or a replay if the record has gone.
  function openDailyDeal() {
    const k = DA.dateKey(), e = prog.daily && prog.daily[k];
    if (!e || !e.deal) return startDaily();
    const rec = hist.find(h => h.mode === "daily" && h.daily === k);
    closeSheet();
    if (rec) { ui.analyzeId = rec.id; ui.sheetCall = -1; ui.replayFrom = 1; return showTab("Analyze"); }
    const d = DA.deal(k);
    park(); leaveBiddingSummary(); resetUi();
    G = Game.create({ mode: "analysis", dealNo: d.dealNo, seed: d.seed, dealer: d.dealer, vul: d.vul, conv: settings.conv });
    G.source = "daily";
    ui.dealing = true; save(); showTab("Play"); step();
  }
  function dailyDealLine(k) {
    const e = prog.daily && prog.daily[k] && prog.daily[k].deal;
    if (!e) return G && G.mode === "daily" && G.daily === k && G.phase !== "done" ? "Started: tap to carry on." : "Not played yet.";
    return "Done: " + (e.by >= 0 ? suitsHtml(e.k) + " by " + SEAT_NAME[e.by] + ", " + e.tricks + " tricks, " : "passed out, ") + signed(e.ns) +
      (e.pct !== undefined ? " · " + e.pct + "% against the computer tables" : "") + ". Tap to see it.";
  }
  function dailyPuzzleLine(k) {
    const e = prog.daily && prog.daily[k] && prog.daily[k].puzzle;
    return e && e.solved ? "Solved" + (e.clean ? " with no hint and no wrong card ★" : "") + ". Tap to play it again." : "Not solved yet.";
  }
  const TIER_WORD = ["Easy (Monday and Tuesday): four or five cards each", "Medium (Wednesday to Friday): six cards each", "Hard (the weekend): seven cards each"];
  function streakHtml(k) {
    const st = DA.streak(prog, k);
    let week = "";
    for (let i = 6; i >= 0; i--) {
      const d = DA.addDays(k, -i), e = (prog.daily || {})[d] || {};
      const marks = (e.deal ? '<i title="Deal of the day">♠</i>' : "") + (e.puzzle && e.puzzle.solved ? '<i title="Puzzle of the day">★</i>' : "");
      week += '<span class="wd' + (d === k ? " now" : "") + (marks ? " on" : "") + '"><b>' + DA.DAY_NAME[DA.weekday(d)].slice(0, 2) + "</b>" + (marks || "·") + "</span>";
    }
    return '<div class="streak"><p>Daily streak: <b>' + st.current + " day" + (st.current === 1 ? "" : "s") + "</b> · best " + st.best + '</p><div class="week" aria-label="The last seven days">' + week + '</div><p class="sm">A day counts when you finish its deal or solve its puzzle on that day. ♠ deal finished, ★ puzzle solved.</p></div>';
  }
  function todayHtml() {
    const k = DA.dateKey(), tier = DA.tierOf(k);
    return '<div class="panel today"><h3>Today · ' + esc(DA.longDate(k)) + '</h3><div class="practice">' +
      '<button class="pcard" data-act="daily-deal"><span class="ic">♠</span><div><b>Deal of the day</b><span>The same cards for everyone today, scored against the same eight computer tables. ' + dailyDealLine(k) + "</span></div></button>" +
      '<button class="pcard" data-act="daily-puzzle"><span class="ic">★</span><div><b>Puzzle of the day</b><span>' + TIER_WORD[tier] + ". " + dailyPuzzleLine(k) + "</span></div></button></div>" + streakHtml(k) + "</div>";
  }

  // ---------- Sharing (version 7) ----------
  // The phone's share sheet where there is one; otherwise the text and link are copied to paste anywhere.
  const appUrl = () => location.origin + location.pathname;
  function dealUrl(g) { const p = Game.shareParams(g); return appUrl() + "?" + Object.keys(p).map(k => k + "=" + encodeURIComponent(p[k])).join("&"); }
  function dealShareText(g) {
    const R = g.phase === "done" ? g.result : null, k = g.contract, head = g.mode === "daily" && g.daily ? "The " + CFG.name + " deal of the day for " + DA.shortDate(g.daily) : "Board " + g.dealNo + " on " + CFG.name;
    if (!R) return head + ". Play it and see how you do:";
    if (R.passedOut) return head + " was passed out. Can you find a contract? Play the same cards:";
    return head + ": " + E.contractText(k) + " by " + SEAT_NAME[k.declarer] + ", " + R.declTricks + " tricks, " + signed(Game.friendScore({ contract: k, tricks: R.declTricks }, g.vul)) + " for North-South. Play the same cards and compare:";
  }
  async function shareOut(title, text, url, btn) {
    const data = { title, text, url };
    if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
      try { await navigator.share(data); return; } catch (e) { if (e && e.name === "AbortError") return; }
    }
    const was = btn ? btn.textContent : "";
    try {
      await navigator.clipboard.writeText(text + " " + url);
      if (btn) { btn.textContent = "Copied ✓"; setTimeout(() => { btn.textContent = was; }, 2200); }
      announce("Copied. Paste it into a message to share it.");
    } catch (e) {
      // no clipboard either: show the link so it can be copied by hand
      if (btn && !(btn.nextElementSibling && btn.nextElementSibling.classList.contains("sharelink"))) btn.insertAdjacentHTML("afterend", '<p class="sharelink">' + esc(text) + " <b>" + esc(url) + "</b></p>");
    }
  }
  function sharedHtml() {
    const f = G.shared && G.shared.friend, R = G.result;
    if (!f || !R) return "";
    const theirs = Game.friendScore(f, G.vul), mine = R.passedOut ? 0 : R.nsScore, d = mine - theirs, im = Math.abs(E.imps(d));
    return '<div class="panel"><h3>Against the shared result</h3><table class="sum"><tr><td>Theirs: ' + (f.passedOut ? "passed out" : contractWords(f.contract) + " by " + SEAT_NAME[f.contract.declarer] + ", " + f.tricks + " tricks") + "</td><td>" + signed(theirs) + "</td></tr>" +
      "<tr><td>Yours: " + (R.passedOut ? "passed out" : contractWords(G.contract) + " by " + SEAT_NAME[G.contract.declarer] + ", " + R.declTricks + " tricks") + "</td><td>" + signed(mine) + "</td></tr></table><p>" +
      (d > 0 ? "You did " + d + " points better: " + im + " IMP" + (im === 1 ? "" : "s") + " at teams." : d < 0 ? "They did " + (-d) + " points better: " + im + " IMP" + (im === 1 ? "" : "s") + " at teams." : "The same score.") +
      ' Both of you played South, with the computer as partner and opponents. Share yours back with the button above.</p></div>';
  }

  // ---------- Who does what ----------
  const declSide = () => Game.declSide(G);
  const dummySeat = () => Game.dummySeat(G);
  const weDeclare = () => !!G.contract && declSide() === 0;
  function userControls(seat) {
    if (G.phase === "bid") return seat === 2 && (G.mode === "bidding" || !settings.skipBidding);
    if (G.phase === "play") return seat === 2 || (seat === 0 && weDeclare());
    return false;
  }
  function faceUp(seat) {
    if (seat === 2) return true;
    if (G.phase !== "play") return false;
    if (seat === 0 && weDeclare() && G.contract.declarer === 0) return true;     // you play North's hand as declarer
    return seat === dummySeat() && Game.leadMade(G);                              // dummy goes face up after the lead
  }
  const biddingSummary = () => G.mode === "bidding" && G.phase === "play" && !G.biddingDone;
  const showingResult = () => G.phase === "done" || biddingSummary();
  const calm = () => document.body.classList.contains("calm");
  const delay = ms => settings.fast ? Math.round(ms * 0.45) : ms;
  const seatWho = s => s === 2 ? "You" : s === 0 ? "North" : SEAT_NAME[s];
  const seatShort = s => "NESW"[s];

  // ---------- Text helpers ----------
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const strainHtml = s => s === 4 ? "NT" : '<span class="s' + s + '">' + SUIT_SYM[s] + "</span>";
  const callHtml = c => c.t === "pass" ? '<span class="pass">Pass</span>' : c.t === "x" ? '<span class="dbl">X</span>' : c.t === "xx" ? '<span class="dbl">XX</span>' : c.level + strainHtml(c.strain);
  const cardTxt = c => RANKS[rankOf(c)] + '<span class="s' + suitOf(c) + '">' + SUIT_SYM[suitOf(c)] + "</span>";
  const contractHtml = k => k.level + strainHtml(k.strain) + (k.doubled === 1 ? " X" : k.doubled === 2 ? " XX" : "");
  const contractWords = k => k.level + strainHtml(k.strain) + (k.doubled === 1 ? " doubled" : k.doubled === 2 ? " redoubled" : "");
  const RANK_WORD = ["two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king", "ace"];
  const cardWords = c => RANK_WORD[rankOf(c)] + " of " + SUIT_NAME[suitOf(c)];
  // Calls and contracts in words, for screen readers and Read aloud ("1♥" would be read out as "1 black heart suit").
  const SUIT_ONE = ["club", "diamond", "heart", "spade"];
  const strainWords = (s, level) => s === 4 ? "no trump" : level === 1 ? SUIT_ONE[s] : SUIT_NAME[s];
  const callWords = c => c.t === "pass" ? "pass" : c.t === "x" ? "double" : c.t === "xx" ? "redouble" : c.level + " " + strainWords(c.strain, c.level);
  const contractSaid = k => k.level + " " + strainWords(k.strain, k.level) + (k.doubled === 1 ? " doubled" : k.doubled === 2 ? " redoubled" : "");
  // Hidden words for assistive technology, and visible symbols hidden from it
  const srText = t => '<span class="sr">' + esc(t) + "</span>";
  const shown = h => '<span aria-hidden="true">' + h + "</span>";
  const suitsHtml = s => esc(s).replace(/([AKQJ]|10|[2-9])?([♣♦♥♠])/g, (m, r, su) => (r || "") + '<span class="s' + SUIT_SYM.indexOf(su) + '">' + su + "</span>");
  const signed = n => (n > 0 ? "+" : "") + n;
  function vulText(vul) {
    const [ns, ew] = vul;
    return ns && ew ? "Both vulnerable" : ns ? "NS vulnerable" : ew ? "EW vulnerable" : "Nobody vulnerable";
  }
  const pad2 = n => (n < 10 ? "0" : "") + n;
  function modeTitle(g) {
    if (g.mode === "duplicate") return "Board " + pad2(g.dealNo) + " · Duplicate Bridge";
    if (g.mode === "rubber") return "Rubber bridge · Deal " + g.dealNo;
    if (g.mode === "analysis") return "Replay of board " + pad2(g.dealNo) + " · not scored";
    if (g.mode === "shared") return "Shared board " + pad2(g.dealNo) + " · not in your totals";
    if (g.mode === "daily") return "Deal of the day · " + DA.shortDate(g.daily || DA.dateKey());
    if (g.mode === "custom") return (g.title ? g.title.slice(0, 32) : "Your deal") + " · board " + pad2(g.dealNo) + " · not in your totals";
    return Game.MODES[g.mode].label;
  }
  // The live region is read by screen readers; Read aloud speaks the same words with the device's own voice.
  function announce(text) { const el = $("live"); if (el) el.textContent = text; speak(text); }
  function callSaid(seat, call) {
    let t = seatWho(seat) + ": " + callWords(call) + ".";
    if (G.phase !== "bid") t += G.contract ? " The contract is " + contractSaid(G.contract) + " by " + seatWho(G.contract.declarer) + "." : " All four passed.";
    return t;
  }
  function resultSaid(g) {
    const R = g.result;
    if (!R || R.passedOut || !g.contract) return "The deal is over. All four passed, so there is no score.";
    if (R.biddingOnly) return "The bidding is over. The contract is " + contractSaid(g.contract) + " by " + seatWho(g.contract.declarer) + ".";
    const need = g.contract.level + 6, d = R.declTricks - need;
    return contractSaid(g.contract) + " by " + seatWho(g.contract.declarer) + ": " + R.declTricks + " tricks, " +
      (d >= 0 ? "made" + (d ? " with " + d + " over" : "") : "down " + -d) + ". Your side " + (R.nsScore >= 0 ? "scores " + R.nsScore : "loses " + -R.nsScore) + ".";
  }

  // ---------- Card order ----------
  function suitOrder() {
    let order = settings.suitOrder === "bridge" ? [3, 2, 1, 0] : [3, 2, 0, 1];
    const T = G && G.contract && G.phase === "play" ? G.contract.strain : 4;
    if (settings.trumpsLeft && T < 4) order = [T].concat(order.filter(s => s !== T));
    return order;
  }
  function sortCards(cards) {
    const order = suitOrder();
    const dir = settings.rankOrder === "low" ? 1 : -1;
    return cards.slice().sort((a, b) => order.indexOf(suitOf(a)) - order.indexOf(suitOf(b)) || dir * (rankOf(a) - rankOf(b)));
  }

  // ---------- The main loop ----------
  function step() {
    clearTimeout(ui.timer); ui.timer = null;
    ui.token++;
    if (G.phase === "done") { countResult(); render(); return; }
    if (biddingSummary()) { countBidding(); render(); return; }
    render();
    if (G.phase === "bid") {
      const seat = Game.turnSeat(G);
      if (userControls(seat)) return;
      later(() => {
        const r = Game.computerCall(G, seat);
        Game.applyCall(G, r.call);
        announce(callSaid(seat, r.call));
        save(); step();
      }, delay(settings.skipBidding && G.mode !== "bidding" ? 450 : 750));
      return;
    }
    if (G.trick.length === 4) { later(collect, delay(1100)); return; }
    const seat = Game.turnSeat(G);
    if (userControls(seat)) return;
    // ask now, play once both the answer is in and the usual pause has passed
    const token = ++ui.token, wait = delay(Game.leadMade(G) ? 700 : 900), t0 = Date.now();
    const gNow = G;
    brain.ask({ type: "card", G: gameData(G), seat, level: Game.seatLevel(effectiveLevel(), seat) }).then(r => {
      if (token !== ui.token || G !== gNow || Game.turnSeat(G) !== seat) return;   // the game moved on (undo, new deal)
      later(() => { if (token === ui.token && G === gNow) doPlay(seat, r.card); }, Math.max(0, wait - (Date.now() - t0)));
    }).catch(() => {
      if (token === ui.token && G === gNow) doPlay(seat, E.legalPlays(G.hands[seat], G.trick).reduce((a, b) => rankOf(b) < rankOf(a) ? b : a));
    });
  }
  function doPlay(seat, card) {
    Game.applyCard(G, seat, card);
    ui.justPlayed = card; ui.hint = null; ui.sel = null;
    announce(seatWho(seat) + (seat === 2 ? " play " : " plays ") + "the " + cardWords(card));
    sound("card"); buzz();
    save(); step();
  }
  function collect() {
    const w = E.trickWinner(G.trick, G.contract.strain);
    const tr = document.querySelector(".trick");
    const finish = () => {
      Game.collectTrick(G);
      ui.justPlayed = null; ui.collecting = false;
      announce(seatWho(w) + (w === 2 ? " win" : " wins") + " the trick.");
      sound(sideOf(w) === 0 ? "won" : "lost");
      save(); step();
    };
    if (tr && !calm()) { ui.collecting = true; tr.classList.add("gone", "to" + w); ui.timer = setTimeout(finish, 330); }
    else finish();
  }

  // ---------- Results into stats, history and the rubber ----------
  function countBidding() {
    if (G.bidCounted) return;
    G.bidCounted = true;
    stats.bidAsked += G.feedback.length;
    stats.bidMatched += G.feedback.filter(f => f.match).length;
    saveStats(); save();
  }
  function countResult() {
    if (G.counted) return;
    G.counted = true;
    if (G.mode === "bidding") countBidding();
    const R = G.result;
    if (G.mode === "rubber") {
      const before = rubber;
      rubber = E.addRubberDeal(rubber, G.contract, R.passedOut ? 0 : R.declTricks, G.hands0);
      const entry = rubber.deals[rubber.deals.length - 1];
      const ns = entry.lines.reduce((a, l) => a + (l.side === 0 ? l.pts : -l.pts), 0);
      R.rubber = { lines: entry.lines, ns, gameWon: entry.gameWon, games: rubber.games.slice(), done: rubber.done, winner: rubber.winner, bonus: rubber.bonus, deal: rubber.deals.length, wasVul: E.rubberVul(before) };
      R.nsScore = ns;
      if (rubber.done) { stats.rubbers++; if (rubber.winner === 0) stats.rubbersWon++; archiveRubber(); }
    }
    if (G.mode !== "analysis") {
      if (Game.MODES[G.mode].counts) stats.deals++; else stats.practiceDeals++;
      if (G.mode === "duplicate") {
        stats.dupDeals++;
        stats.total += R.nsScore;
        if (stats.best === null || R.nsScore > stats.best) stats.best = R.nsScore;
      }
      if (!R.passedOut) {
        if (weDeclare()) { stats.declared++; if (R.made) stats.made++; }
        else { stats.defended++; if (!R.made) stats.beaten++; }
      }
      if (Game.MODES[G.mode].counts) {
        stats.history.unshift({ n: G.dealNo, k: G.contract ? E.contractText(G.contract) : "Passed out", by: G.contract ? G.contract.declarer : -1,
          tricks: R.passedOut ? null : R.declTricks, score: R.nsScore, t: Date.now(), mode: G.mode });
        stats.history = stats.history.slice(0, 30);
      }
      if (Game.MODES[G.mode].counts && !R.passedOut && !R.biddingOnly && settings.level === "adaptive") adaptAfter(R);
      hist.unshift(Object.assign(Game.record(G), { level: effectiveLevel() }));
      hist = hist.slice(0, 30);
      G.recordId = hist[0].id;
      if (G.mode === "daily" && G.daily) DA.recordDeal(prog, G.daily, { ns: R.nsScore, k: G.contract ? E.contractText(G.contract) : "Passed out", by: G.contract ? G.contract.declarer : -1, tricks: R.passedOut ? null : R.declTricks });
      if (FIELD_MODES.includes(G.mode)) applyField(fieldKey(G));
    }
    if (!R.passedOut) sound(R.nsScore >= 0 ? "made" : "set");
    announce(resultSaid(G));
    saveAll();
  }

  // ---------- Difficulty ----------
  // The level East and West play at (North never plays below Advanced: see Game.seatLevel).
  const LEVELS = window.BridgePlay.LEVELS;
  const effectiveLevel = () => settings.level === "adaptive" ? (stats.adaptive && LEVELS[stats.adaptive.level] ? stats.adaptive.level : "intermediate") : (LEVELS[settings.level] ? settings.level : "advanced");
  const levelLabel = lv => LEVELS[lv] ? LEVELS[lv].label : "Advanced";
  // Adaptive (see Game.adapt): "win" = your side declared and made, or defended and beat the contract.
  function adaptAfter(R) { stats.adaptive = Game.adapt(stats.adaptive, weDeclare() ? !!R.made : !R.made); }

  // ---------- The computer's thinking (a Web Worker; on the page itself if workers are unavailable) ----------
  function makeBrain() {
    let worker = null, seq = 0;
    const waiting = new Map();
    function local(job, onProgress) {
      if (job.type === "card") return Game.computerCard(job.G, job.seat, job.level);
      if (job.type === "analyse") return Game.coachAnalyse(job.G, job.seat, job.opts);
      if (job.type === "check") return window.BridgeAnalysis.checkPlay(Game.fromRecord(job.rec), { onProgress });
      if (job.type === "table") return window.BridgeAnalysis.makeable(job.hands0, { onProgress });
      if (job.type === "field") return FI.run(job.deal, onProgress);
      if (job.type === "daily-puzzle") return DA.puzzle(job.key);
      if (job.type === "leads") return window.BridgeAnalysis.leadTable(job.hands0, job.trump, job.declarer, { onProgress });
      throw new Error("Unknown job");
    }
    function failAll() { const all = Array.from(waiting.values()); waiting.clear(); worker = null; all.forEach(w => w.retry()); }
    try {
      if (window.Worker && location.protocol !== "file:") {
        worker = new Worker("worker.js");
        worker.onmessage = e => {
          const m = e.data, w = waiting.get(m.id);
          if (!w) return;
          if (m.progress) { if (w.onProgress) w.onProgress(m.progress[0], m.progress[1]); return; }
          waiting.delete(m.id);
          if (m.error) w.reject(new Error(m.error)); else w.resolve(m.result);
        };
        worker.onerror = () => failAll();
      }
    } catch (e) { worker = null; }
    // ask(job, onProgress) -> Promise of the answer
    function ask(job, onProgress) {
      return new Promise((resolve, reject) => {
        const runHere = () => setTimeout(() => { try { resolve(local(job, onProgress)); } catch (err) { reject(err); } }, 20);
        if (!worker) return runHere();
        const id = ++seq;
        waiting.set(id, { resolve, reject, onProgress, retry: runHere });
        try { worker.postMessage(Object.assign({ id }, job)); } catch (err) { waiting.delete(id); runHere(); }
      });
    }
    return { ask, get inWorker() { return !!worker; } };
  }
  // Two workers: one for the computer players and the coach, one for the computer field, so the field never
  // slows down the players at your table.
  const brain = makeBrain(), fieldBrain = makeBrain();
  // A plain copy of the game for the worker (no extra fields the page keeps on it).
  const gameData = g => JSON.parse(JSON.stringify(g));

  // ---------- The computer field (version 8, field.js) ----------
  // Eight computer tables play the same deal in the second worker while you play it, so the comparison is usually
  // ready when you finish. Kept per deal (the last 12) and on the deal's record in Analyze. Not started on a device
  // without workers (it would freeze the page); there the result screen offers a button instead.
  const FIELD_MODES = ["duplicate", "daily", "shared", "custom"];
  const dealOf = g => ({ seed: g.seed, deal: g.deal, dealNo: g.dealNo, dealer: g.dealer, vul: g.vul });
  const fieldKey = g => FI.key(dealOf(g));
  const fieldJob = { key: null, done: 0, total: FI.TABLES.length, next: null, error: null };
  function startField(g, force) {
    if (!g || !FIELD_MODES.includes(g.mode) || (!force && !fieldBrain.inWorker)) return;
    const k = fieldKey(g);
    if (fields[k]) return applyField(k);
    if (fieldJob.key === k) return;
    if (fieldJob.key) { fieldJob.next = dealOf(g); return; }
    runField(dealOf(g));
  }
  function runField(deal) {
    const k = FI.key(deal);
    Object.assign(fieldJob, { key: k, done: 0, total: FI.TABLES.length, error: null });
    refreshField();
    fieldBrain.ask({ type: "field", deal }, (done, total) => {
      fieldJob.done = done; fieldJob.total = total;
      const bar = $("fieldBar"), txt = $("fieldTxt");
      if (bar) bar.style.width = Math.round(100 * done / total) + "%";
      if (txt) txt.textContent = fieldProgressText();
    }).then(res => {
      fields[k] = { t: Date.now(), res };
      Object.keys(fields).sort((a, b) => fields[b].t - fields[a].t).slice(12).forEach(old => { delete fields[old]; });
      write(KEY_FIELD, fields);
      applyField(k);
    }).catch(() => { fieldJob.error = k; }).then(() => {
      fieldJob.key = null;
      const nx = fieldJob.next; fieldJob.next = null;
      if (nx && !fields[FI.key(nx)]) runField(nx);
      refreshField();
    });
  }
  const fieldProgressText = () => "Computer tables finished: " + fieldJob.done + " of " + fieldJob.total + "…";
  function refreshField() {
    if (ui.tab === "Play" && G && showingResult()) render();
    else if (ui.tab === "Analyze") renderAnalyze();
  }
  // Puts a finished field on the records of that deal and counts it once in your stats (duplicate and daily deals).
  function applyField(k) {
    const f = fields[k];
    if (!f) return;
    let changed = false;
    for (const rec of hist) {
      if (!FIELD_MODES.includes(rec.mode) || !rec.result || rec.result.biddingOnly || fieldKey(rec) !== k) continue;
      if (!rec.field) { rec.field = f.res; changed = true; }
      if (!rec.fieldCounted && (rec.mode === "duplicate" || rec.mode === "daily")) {
        const c = FI.compare(rec.result.nsScore, rec.field);
        rec.fieldCounted = true; changed = true;
        stats.fieldDeals++; stats.fieldPct += c.pct; stats.fieldImps += c.imps;
        const d = rec.daily && prog.daily && prog.daily[rec.daily] && prog.daily[rec.daily].deal;
        if (d && d.pct === undefined) { d.pct = Math.round(c.pct); d.imps = c.imps; }
      }
    }
    if (changed) { write(KEY_HIST, hist); saveStats(); write(KEY_PROG, prog); }
  }
  const tricksWord = n => n + (n === 1 ? " trick" : " tricks");
  const resultWords = (k, tricks) => k ? contractHtml(k) + " by " + seatShort(k.declarer) + ", " + tricksWord(tricks) : "Passed out";
  // The comparison panel. g: a game or a record (seed, deal, dealer, vulnerability); ns: your North-South score.
  function fieldHtml(g, ns, mine) {
    const k = fieldKey(g), f = g.field || (fields[k] && fields[k].res), n = FI.TABLES.length;
    let html = '<div class="panel"><h3>Against ' + n + " computer tables</h3>";
    if (!f) {
      if (fieldJob.key === k) html += "<p>The computer is playing these cards at " + n + " tables of its own, in all four seats, to compare with your result.</p>" +
        '<div class="jobp"><div class="bar"><i id="fieldBar" style="width:' + Math.round(100 * fieldJob.done / fieldJob.total) + '%"></i></div><p id="fieldTxt">' + fieldProgressText() + "</p></div>";
      else html += "<p>See how " + n + " computer tables did with these cards: the computer bids and plays the deal in all four seats at each table." + (fieldJob.error === k ? " The last try could not finish on this device." : "") + "</p>" +
        '<button class="btn" data-act="field"' + (g.id ? ' data-rec="' + esc(g.id) + '"' : "") + (fieldJob.key ? " disabled" : "") + ">Compare with " + n + " computer tables</button>" + (fieldJob.key ? '<p class="sm">Another deal\'s tables are playing; this one can start when they finish.</p>' : "");
      return html + "</div>";
    }
    const c = FI.compare(ns, f), im = Math.abs(c.imps);
    html += "<p>Your " + signed(ns) + " beat " + c.beat + " of the " + c.tables + " tables" + (c.tied ? " and tied with " + c.tied : "") + ": <b>" + Math.round(c.pct) + "%</b> in matchpoints. Against their average (" + signed(c.datum) + "): <b>" + signed(c.imps) + " IMP" + (im === 1 ? "" : "s") + "</b>.</p>";
    const rows = f.map(x => { const T = FI.TABLES[x.t]; return { me: false, label: "Computer table " + (x.t + 1), res: FI.LABEL[T.level] + ", conventions " + (T.conv ? "on" : "off") + " · " + resultWords(x.contract, x.tricks), ns: x.ns }; });
    rows.push({ me: true, label: "You", res: mine || "", ns });
    rows.sort((a, b) => b.ns - a.ns || (b.me ? 1 : 0) - (a.me ? 1 : 0));
    html += '<table class="sum fld">' + rows.map(r => '<tr class="' + (r.me ? "me" : "") + '"><td>' + esc(r.label) + '<span class="sm">' + r.res + "</span></td><td>" + signed(r.ns) + "</td></tr>").join("") + "</table>";
    html += '<p class="sm">These are computer tables, not other people. At each one the computer bid and played these cards in all four seats, at the level shown, with the conventions on or off. They all bid the same system, so most reach the same contract; the differences come mostly from the card play. Matchpoints: 2 for each table you beat and 1 for each tie, out of ' + c.top + ". IMPs: against the average of the " + n + " scores, rounded to 10." + (g.mode === "daily" ? " Everyone gets this same field today." : "") + "</p>";
    return html + "</div>";
  }

  // ---------- Your actions ----------
  function snapshot() { ui.undo.push(JSON.stringify(G)); if (ui.undo.length > 80) ui.undo.shift(); }
  function undo() {
    if (!ui.undo.length || G.phase === "done") return;
    clearTimeout(ui.timer); ui.timer = null;
    G = JSON.parse(ui.undo.pop());
    Object.assign(ui, { hint: null, info: null, justPlayed: null, collecting: false, selLevel: 0, sel: null });
    save(); step();
  }
  function userCall(call) {
    if (G.phase !== "bid") return;
    const seat = Game.turnSeat(G);
    if (!userControls(seat) || !E.isLegal(G.dealer, G.calls, call)) return;
    snapshot();
    let fb = null;
    if (G.mode === "bidding") {
      const sys = B.choose(G.dealer, G.calls, G.hands0[2], G.vul, G.conv);
      fb = { i: G.calls.length, mine: call, sys: sys.call, why: sys.why, match: E.sameCall(sys.call, call) };
      G.feedback.push(fb);
    }
    Game.applyCall(G, call);
    announce(callSaid(seat, call));
    ui.selLevel = 0; ui.hint = null;
    ui.info = fb ? { cls: fb.match ? "good" : "", html: fb.match ? "<b>✓ Same as the system.</b> " + suitsHtml(fb.why) : "<b>The system would bid " + callHtml(fb.sys) + " here.</b> " + suitsHtml(fb.why) + " <i>Undo (↶) to try again.</i>" } : null;
    sound("card");
    save(); step();
  }
  function userPlay(card, viaDrag) {
    if (G.phase !== "play" || G.trick.length === 4 || ui.collecting) return;
    const seat = Game.turnSeat(G);
    if (!userControls(seat) || !G.hands[seat].includes(card)) return;
    if (!E.legalPlays(G.hands[seat], G.trick).includes(card)) return;
    if (settings.confirmPlay && !viaDrag && ui.sel !== card) { ui.sel = card; render(); return; }
    snapshot();
    ui.info = null;
    doPlay(seat, card);
  }
  function hint() {
    if (!settings.hints) return;
    const lvl = COACH_LEVELS.includes(settings.coach) ? settings.coach : "quick";
    if (G.phase === "bid") {
      if (!userControls(Game.turnSeat(G))) return;
      const r = B.choose(G.dealer, G.calls, G.hands0[2], G.vul, G.conv);
      ui.hint = { type: "call", call: r.call, why: r.why, coach: lvl === "quick" ? "" : coachBidHtml(lvl) };
      if (r.call.t === "bid") ui.selLevel = r.call.level;
      ui.info = null; render();
    } else if (G.phase === "play") {
      const seat = Game.turnSeat(G);
      if (seat < 0 || !userControls(seat)) return;
      ui.hint = { type: "wait", text: lvl === "expert" ? "Trying every card against layouts of the hidden cards…" : "Thinking…" }; ui.info = null; render();
      const token = ui.token, gNow = G;
      const cardJob = () => brain.ask({ type: "card", G: gameData(G), seat, level: "expert" });
      const first = lvl === "expert" ? brain.ask({ type: "analyse", G: gameData(G), seat }).then(a => a || cardJob().then(r => Object.assign(r, { table: null }))) : cardJob();
      first.then(r => {
        if (token !== ui.token || G !== gNow || Game.turnSeat(G) !== seat) return;
        ui.hint = { type: "card", card: r.card, why: r.why, seat, coach: lvl === "quick" ? "" : coachPlayHtml(seat, lvl, r) };
        render();
      }).catch(() => { if (ui.hint && ui.hint.type === "wait") { ui.hint = null; render(); } });
    }
  }

  // ---------- The coach ----------
  // Quick: the suggested call or card and the reason. Detailed: adds the counting behind it (points, shape,
  // losers, what partner has shown; sure tricks, tricks still needed, partner's signals). Expert analysis: adds
  // what everyone has shown in the bidding and, in the play, every legal card tried against layouts of the
  // hidden cards. The coach sees only what you can see.
  const COACH_LEVELS = ["quick", "detailed", "expert"];
  const coachRows = rows => '<dl class="coach">' + rows.map(([t, d]) => "<dt>" + esc(t) + "</dt><dd>" + d + "</dd>").join("") + "</dl>";
  function shownWords(sh) {
    const parts = [];
    if (sh.hcp[0] > 0 || sh.hcp[1] < 37) parts.push(sh.hcp[0] + "–" + sh.hcp[1] + " points");
    for (const s of [3, 2, 1, 0]) if (sh.len[s] >= 3) parts.push(sh.len[s] + "+ " + '<span class="s' + s + '">' + SUIT_SYM[s] + "</span>");
    if (sh.bal) parts.push("balanced");
    return parts.length ? parts.join(", ") : "nothing definite yet";
  }
  function coachBidHtml(lvl) {
    const hand = G.hands0[2], f = B.features(hand);
    const rows = [["Your hand", f.hp + " points · shape " + Game.shapeOf(hand) + " · " + f.ltc + " losers (losing trick count)"]];
    const P = B.shownBy(G.dealer, G.calls, 0, G.conv);
    const pardBid = G.calls.some((c, i) => (G.dealer + i) % 4 === 0 && c.t !== "pass");
    rows.push(["Partner has shown", P.calls ? shownWords(P) : "nothing yet: partner has not called"]);
    if (pardBid && P.hcp[0] > 0) {
      const lo = f.hp + P.hcp[0], hi = Math.min(40, f.hp + P.hcp[1]);
      const aim = lo >= 33 ? "a small slam is likely" : hi >= 33 ? "slam is possible" : lo >= 25 ? "enough for game" : hi >= 25 ? "game is possible" : "a part-score";
      const fits = [3, 2, 1, 0].filter(s => f.len[s] + P.len[s] >= 8);
      rows.push(["Together", lo + "–" + hi + " high-card points" + (fits.length ? ", more counting short suits once you have a fit" : "") + ": " + aim + " (game needs about 25, a small slam about 33)"]);
      if (fits.length) rows.push(["Fit", fits.map(s => f.len[s] + P.len[s] + "+ cards in " + SUIT_NAME[s]).join(", ")]);
    }
    if (lvl === "expert") {
      for (const s of [3, 1]) {
        const sh = B.shownBy(G.dealer, G.calls, s, G.conv);
        rows.push([SEAT_NAME[s] + " has shown", sh.calls ? shownWords(sh) : "nothing yet"]);
      }
      rows.push(["Your suits", [3, 2, 1, 0].map(s => '<span class="s' + s + '">' + SUIT_SYM[s] + "</span>" + f.len[s]).join(" ") + (f.bal ? " · balanced" : "")]);
    }
    return coachRows(rows);
  }
  function coachPlayHtml(seat, lvl, r) {
    const ci = Game.coachInfo(G, seat), k = G.contract, rows = [];
    if (ci.isDecl) {
      const won = ci.won[ci.declSide], more = Math.max(0, ci.need - won);
      rows.push(["Tricks", "You need " + ci.need + " for " + contractWords(k) + "; you have " + won + (more ? ", so " + more + " more." : ": the contract is made.")]);
      if (ci.sure) {
        const total = ci.sure.reduce((a, b) => a + b, 0);
        rows.push(["Sure tricks", [3, 2, 1, 0].map(s => '<span class="s' + s + '">' + SUIT_SYM[s] + "</span>" + ci.sure[s]).join(" ") + " = " + total + (total >= more ? ": enough. Take them before the opponents get in." : ": " + (more - total) + " short. Look for extra tricks: set up a long suit, a finesse, or ruffs in the short-trump hand.")]);
        if (ci.trump < 4) rows.push(["Trumps", ci.trumpsOut ? ci.trumpsOut + " still out with the opponents" : "the opponents have none left"]);
      }
    } else {
      const beat = 14 - ci.need, have = ci.won[1 - ci.declSide];
      rows.push(["To beat it", "Your side needs " + beat + " tricks to beat " + contractWords(k) + "; you have " + have + (beat > have ? ", so " + (beat - have) + " more." : ": it is beaten.")]);
      const sig = (ci.signals || []).map(a => "trick " + a.trick + ": " + (a.kind === "discard" ? "discarded " : "played ") + cardTxt(a.card) + " — " + (a.v > 0 ? "wants " : "does not want ") + SUIT_NAME[a.suit]);
      rows.push(["Partner's signals", sig.length ? sig.join("; ") : "none to read yet (a high spot card asks for a suit, the lowest card says no)"]);
      rows.push(["Declarer showed", shownWords(B.shownBy(G.dealer, G.calls, k.declarer, G.conv))]);
      if (lvl === "expert") rows.push(["Dummy showed", shownWords(B.shownBy(G.dealer, G.calls, partner(k.declarer), G.conv))]);
    }
    if (lvl === "expert") {
      if (r && r.table && r.table.length > 1 && r.table[0].tricks !== null) rows.push(["Every card", r.table.map(t => cardTxt(t.card) + " " + (Math.round(t.tricks * 10) / 10)).join(" · ") + '<br><span class="sm">Average tricks for your side, with perfect play from here, over ' + r.layouts + " layouts of the cards you cannot see. Never the real hidden cards.</span>"]);
      else if (G.tricks.length === 0 && G.trick.length === 0) rows.push(["Every card", "Not for the opening lead: nothing is visible yet but your own hand and the bidding."]);
    }
    return coachRows(rows);
  }
  function showLastTrick() {
    const last = G.tricks[G.tricks.length - 1];
    if (!last) { ui.info = { html: "<b>No trick played yet.</b> The tricks each side has won are counted here." }; render(); return; }
    ui.info = { html: "<b>Trick " + G.tricks.length + ":</b> " + last.cards.map(p => seatWho(p.seat) + " " + cardTxt(p.card)).join(", ") + ". <b>" + seatWho(last.winner) + (last.winner === 2 ? " won" : " won") + "</b> it." };
    ui.hint = null; render();
  }

  // ---------- Drawing pieces ----------
  function cardHtml(c, cls, attrs) {
    const s = suitOf(c);
    return '<button class="card s' + s + (cls ? " " + cls : "") + '" data-card="' + c + '"' + (attrs || "") + '><span class="ix" aria-hidden="true">' + RANKS[rankOf(c)] + "<i>" + SUIT_SYM[s] + '</i></span><span class="pip" aria-hidden="true">' + SUIT_SYM[s] + "</span>" + srText(cardWords(c)) + "</button>";
  }
  const AVATAR = '<svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="16" r="7" fill="var(--avatar-ink)"/><path d="M8 38 Q22 15 36 38" fill="var(--avatar-ink)"/></svg>';
  function lastCallOf(seat) {
    let c = null;
    G.calls.forEach((x, i) => { if ((G.dealer + i) % 4 === seat) c = x; });
    return c;
  }
  function roleOf(seat) {
    if (G.phase === "play" && G.contract) {
      if (G.contract.declarer === seat) return seat === 0 ? "Declarer · you play it" : "Declarer";
      if (dummySeat() === seat) return seat === 0 ? "Dummy · you play it" : "Dummy";
    }
    return seat === 0 ? "Partner" : "Computer · " + levelLabel(Game.seatLevel(effectiveLevel(), seat));
  }
  function legalFor(seat) {
    const myTurn = G.phase === "play" && Game.turnSeat(G) === seat && userControls(seat) && G.trick.length < 4 && !ui.collecting;
    return { myTurn, legal: myTurn ? E.legalPlays(G.hands[seat], G.trick) : [] };
  }
  function tilesHtml(seat) {
    const { myTurn, legal } = legalFor(seat);
    const cards = sortCards(G.hands[seat]);
    return '<div class="tiles" role="group" aria-label="' + SEAT_NAME[seat] + "'s cards\">" + suitOrder().map(s => {
      const cs = cards.filter(c => suitOf(c) === s);
      const body = cs.length ? cs.map(c => {
        let cls = "r";
        if (myTurn) cls += legal.includes(c) ? " legal" : " dim";
        if (ui.hint && ui.hint.type === "card" && ui.hint.card === c) cls += " hint";
        if (ui.sel === c) cls += " legal hint";
        // only cards you can play right now are buttons; the rest are plain text (no dead buttons for a screen reader or a finger)
        if (!(myTurn && legal.includes(c))) return '<span class="' + cls + '" data-card="' + c + '">' + shown(RANKS[rankOf(c)]) + srText(cardWords(c)) + "</span>";
        return '<button class="' + cls + '" data-card="' + c + '">' + shown(RANKS[rankOf(c)]) + srText(cardWords(c)) + "</button>";
      }).join("") : '<span class="none">—</span>';
      return '<div class="tile s' + s + (myTurn && !cs.some(c => legal.includes(c)) ? " dead" : "") + '"><span class="sym">' + SUIT_SYM[s] + "</span>" + body + "</div>";
    }).join("") + "</div>";
  }
  function backsHtml(n, max) {
    const k = Math.min(n, max);
    return '<div class="backs" role="img" aria-label="' + n + ' cards, face down">' + Array.from({ length: k }, () => '<div class="cback"></div>').join("") + "</div>";
  }
  function seatHtml(seat) {
    const turn = (G.phase === "bid" || G.phase === "play") && Game.turnSeat(G) === seat;
    let html = "";
    if (seat === 0) {
      const role = roleOf(0).split(" · ")[0];
      html += '<div class="namepill' + (turn ? " turn" : "") + '">North · ' + esc(role) + "</div>";
    } else {
      html += '<div class="avatar' + (turn ? " turn" : "") + '">' + AVATAR + '</div><div class="sname">' + SEAT_NAME[seat] + '</div><div class="srole">' + esc(roleOf(seat)) + "</div>";
    }
    if (G.phase === "bid") {
      const c = lastCallOf(seat);
      html += c ? '<div class="bubble">' + callHtml(c) + "</div>" : "";
    }
    if (faceUp(seat)) html += tilesHtml(seat);
    else if (seat === 0) html += backsHtml(G.hands[0].length, 13);
    else html += backsHtml(G.hands[seat].length, 4);
    return html;
  }

  function auctionHtml(g, opts) {
    opts = opts || {};
    const order = [3, 0, 1, 2];
    const offset = order.indexOf(g.dealer);
    const cells = [];
    for (let i = 0; i < offset; i++) cells.push("<div></div>");
    g.calls.forEach((c, i) => {
      const art = c.t === "bid" && !!B.meaning(g.dealer, g.calls.slice(0, i), c, g.conv).art;
      cells.push(opts.plain ? "<div>" + callHtml(c) + "</div>" :
        '<div><button class="call' + (opts.sel === i ? " sel" : "") + (art ? " alert" : "") + '" data-i="' + i + '">' + shown(callHtml(c)) + srText(SEAT_NAME[(g.dealer + i) % 4] + ": " + callWords(c) + (art ? ", artificial" : "")) + "</button></div>");
    });
    const st = E.auctionState(g.dealer, g.calls);
    if (!st.over && opts.ask) cells.push('<div class="q">?</div>');
    else if (!st.over && !opts.plain) cells.push(st.turn === 2 && userControls(2) ? '<div class="q">?</div>' : '<div class="dots">…</div>');
    while (cells.length % 4) cells.push("<div></div>");
    const rows = [];
    for (let i = 0; i < cells.length; i += 4) rows.push('<div class="row">' + cells.slice(i, i + 4).join("") + "</div>");
    const hd = order.map(s => '<div class="' + (s === 2 ? "you " : "") + (s === g.dealer ? "dlr" : "") + '">' + (s === 2 ? "You" : SEAT_NAME[s]) + "</div>").join("");
    return '<div class="auction"><div class="hd">' + hd + '</div><div class="bd">' + (rows.join("") || '<div class="row"><div></div><div></div><div></div><div></div></div>') + "</div></div>";
  }
  const CONV_NAME = { jacoby2nt: "Jacoby 2NT", splinter: "splinter", texas: "Texas transfer", gerber: "Gerber", "gerber-answer": "Gerber",
    rkcb: "Roman Key Card Blackwood", "rkcb-answer": "Blackwood", "rkcb-kings": "Blackwood king ask", "king-answer": "Blackwood king ask", "rkcb-end": "Blackwood",
    michaels: "Michaels cue-bid", "michaels-ask": "Michaels", unusual: "Unusual 2NT" };
  function meaningHtml(g, i) {
    const m = B.meaning(g.dealer, g.calls.slice(0, i), g.calls[i], g.conv);
    const seat = (g.dealer + i) % 4;
    const parts = [];
    if (m.hcp && (m.hcp[0] > 0 || m.hcp[1] < 37)) parts.push(m.hcp[0] + "–" + m.hcp[1] + " points");
    if (m.len) for (const s in m.len) if (m.len[s] >= 3) parts.push(m.len[s] + "+ " + SUIT_NAME[s]);
    if (m.bal) parts.push("balanced");
    if (m.art) parts.unshift("alert: artificial");
    if (m.conv && CONV_NAME[m.conv]) parts.unshift("convention: " + CONV_NAME[m.conv]);
    return "<b>" + (seat === 2 ? "Your" : SEAT_NAME[seat] + "'s") + " " + callHtml(g.calls[i]) + ":</b> " + suitsHtml((m.text || "No special meaning.").replace(/^[^:]*: /, "")) +
      (parts.length ? '<br><span style="opacity:.8">Shows: ' + parts.join(", ") + (m.forcing ? ", forcing" : "") + ".</span>" : "");
  }

  // ---------- Rendering the table ----------
  function render() {
    renderHeader();
    if (ui.tab !== "Play") return;
    const res = showingResult();
    $("viewPlay").hidden = res;
    $("viewResult").hidden = !res;
    if (res) { renderResult(); return; }
    document.body.classList.toggle("phase-bid", G.phase === "bid");
    for (const s of [0, 1, 3]) $("seat" + s).innerHTML = seatHtml(s);
    renderCenter(); renderTricksRow(); renderSouth(); renderBidArea(); renderActions(); renderTip();
  }
  function renderHeader() {
    $("appName").textContent = CFG.name;
    const tab = ui.tab;
    let sub = "", vul = "";
    if (tab === "Play" && G) {
      sub = modeTitle(G) + (G.phase === "bid" ? " · Dealer " + SEAT_NAME[G.dealer] : "");
      vul = vulText(G.vul);
    } else sub = { Learn: "Learn the game", Practice: "Practice", Analyze: "Your deals", Profile: "Your progress", Settings: "Settings" }[tab] || "";
    $("sub").textContent = sub;
    $("vulTxt").textContent = vul;
  }
  function renderCenter() {
    const el = $("center");
    if (G.phase === "bid") {
      el.innerHTML = auctionHtml(G, { sel: ui.info && ui.info.i !== undefined ? ui.info.i : -1 });
      const bd = el.querySelector(".bd"); if (bd) bd.scrollTop = bd.scrollHeight;
      return;
    }
    const k = G.contract;
    const by = k.declarer === 2 ? "You" : SEAT_NAME[k.declarer];
    let html = '<div class="kpill"><small>Current contract</small><b>' + contractHtml(k) + " by " + by + "</b></div>";
    const w = G.trick.length === 4 ? E.trickWinner(G.trick, k.strain) : -1;
    const turn = Game.turnSeat(G);
    let slot = "";
    if (turn >= 0 && userControls(turn) && !ui.collecting) slot = '<div class="slot p' + turn + '">' + (turn === 2 ? "Your<br>turn" : "Play from<br>North") + "</div>";
    html += '<div class="trick" aria-label="Cards played to this trick">' + G.trick.map(p =>
      cardHtml(p.card, "p" + p.seat + (p.card === ui.justPlayed && !calm() ? " new" : "") + (p.seat === w ? " win" : ""), ' tabindex="-1"')).join("") + slot + "</div>";
    el.innerHTML = html;
    ui.justPlayed = null;
  }
  function renderTricksRow() {
    const el = $("tricksRow");
    if (G.phase !== "play") {
      const st = E.auctionState(G.dealer, G.calls);
      const t = st.turn;
      el.innerHTML = '<div class="tpill" style="cursor:default">' + (userControls(t) ? "<b>Your call.</b> " + (G.calls.length ? "" : "You are first to speak.") : settings.skipBidding && G.mode !== "bidding" ? "The computer bids for everyone." : SEAT_NAME[t] + " is thinking…") + "</div>";
      return;
    }
    const side = declSide(), need = G.contract.level + 6, left = 13 - G.tricks.length;
    const target = side === 0 ? need : 14 - need;
    const ours = G.won[0];
    let note = side === 0 ? "Your side needs " + need : "You need " + target + " to beat it";
    if (side === 0 && ours >= need) note = "Contract made";
    if (side === 1 && ours >= target) note = "Contract beaten";
    el.innerHTML = '<button class="tpill" data-act="last">Tricks · NS <b>' + G.won[0] + "</b> — EW <b>" + G.won[1] + "</b><small>" + note + " · " + left + " left</small>" + srText("Shows the last trick.") + "</button>";
  }
  function renderSouth() {
    const seat = 2;
    const { myTurn, legal } = legalFor(seat);
    const cards = sortCards(G.hands[seat]);
    const el = $("south");
    const cls = c => {
      let k = "";
      if (myTurn) k = legal.includes(c) ? "legal" : "dim";
      if (ui.hint && ui.hint.type === "card" && ui.hint.card === c) k += " hint";
      if (ui.sel === c) k += " sel";
      return k;
    };
    const lefty = settings.leftHanded;
    const rowHtml = list => {
      let prev = -1;
      return list.map((c, i) => {
        let k = cls(c);
        if (i > 0 && suitOf(c) !== prev) k += " gap";
        if (ui.dealing && !calm()) k += " deal";
        prev = suitOf(c);
        const z = lefty ? ' style="z-index:' + (20 - i) + (ui.dealing ? ";animation-delay:" + i * 45 + "ms" : "") + '"' : (ui.dealing ? ' style="animation-delay:' + i * 45 + 'ms"' : "");
        return cardHtml(c, k, z + (myTurn && !legal.includes(c) ? ' aria-disabled="true"' : ""));
      }).join("");
    };
    el.classList.remove("two");
    el.innerHTML = rowHtml(cards);
    const one = sizeRow(el, cards);
    if (!one && cards.length > 6) {
      // too tight for one row (big cards on a narrow screen): two rows, split between suits
      let best = 1, bestDiff = 99;
      for (let i = 1; i < cards.length; i++) if (suitOf(cards[i]) !== suitOf(cards[i - 1])) { const d = Math.abs(cards.length - 2 * i); if (d < bestDiff) { bestDiff = d; best = i; } }
      el.classList.add("two"); el.classList.remove("tight");
      el.innerHTML = '<div class="row">' + rowHtml(cards.slice(0, best)) + '</div><div class="row">' + rowHtml(cards.slice(best)) + "</div>";
      el.querySelectorAll(".row").forEach((r, i) => sizeRow(r, i === 0 ? cards.slice(0, best) : cards.slice(best), el));
    }
    ui.dealing = false;
    const pts = E.hcp(G.hands0[2]);
    let label = "South · You";
    if (G.phase === "play" && G.contract && G.contract.declarer === 2) label += " · Declarer";
    if (G.phase === "play" && dummySeat() === 2) label += " · Dummy";
    const turn = (G.phase === "bid" && Game.turnSeat(G) === 2 && userControls(2)) || myTurn;
    $("southLbl").className = "south-lbl" + (turn ? " turn" : "");
    $("southLbl").innerHTML = label + (settings.showPoints ? ' <span class="pts">· ' + pts + " point" + (pts === 1 ? "" : "s") + "</span>" : "");
  }
  // Fits one row of overlapping cards into the width. Returns false if it is too tight.
  function sizeRow(row, cards, box) {
    const first = row.querySelector(".card");
    if (!first) return true;
    const n = cards.length;
    const W = (box || row).clientWidth - 16;
    const cw = first.offsetWidth;
    let gaps = 0;
    for (let i = 1; i < n; i++) if (suitOf(cards[i]) !== suitOf(cards[i - 1])) gaps++;
    let step = n > 1 ? Math.min(cw * (W > 600 ? 0.7 : 0.62), (W - cw - gaps * 5) / (n - 1)) : cw;
    const tooTight = step < cw * (settings.cardSize === "normal" ? 0.33 : 0.42);
    step = Math.max(step, cw * 0.26);
    row.style.setProperty("--ov", (step - cw) + "px");
    row.classList.toggle("tight", step < cw * 0.62);
    return !tooTight;
  }
  function renderBidArea() {
    const el = $("bidArea");
    if (G.phase !== "bid") { el.innerHTML = ""; return; }
    const st = E.auctionState(G.dealer, G.calls);
    const mine = userControls(st.turn) && !st.over;
    if (!mine && settings.skipBidding && G.mode !== "bidding") { el.innerHTML = ""; return; }
    const legal = mine ? E.legalCalls(G.dealer, G.calls) : [];
    const legalBid = (L, s) => legal.some(c => c.t === "bid" && c.level === L && c.strain === s);
    const minLevel = Math.min(...legal.filter(c => c.t === "bid").map(c => c.level).concat([8]));
    const hc = ui.hint && ui.hint.type === "call" ? ui.hint.call : null;
    let lv = "";
    for (let L = 1; L <= 7; L++) lv += '<button class="bb' + (ui.selLevel === L ? " on" : "") + (hc && hc.t === "bid" && hc.level === L ? " hinted" : "") + '" data-level="' + L + '"' + (!mine || L < minLevel ? " disabled" : "") + ' aria-label="Level ' + L + '">' + L + "</button>";
    let stn = "";
    for (let s = 0; s < 5; s++) {
      const ok = mine && ui.selLevel && legalBid(ui.selLevel, s);
      stn += '<button class="bb' + (s < 4 ? " s" + s : "") + (hc && hc.t === "bid" && hc.level === ui.selLevel && hc.strain === s ? " hinted" : "") + '" data-strain="' + s + '"' + (ok ? "" : " disabled") + ">" + (s === 4 ? "NT" + srText(ui.selLevel ? " " + ui.selLevel + " no trump" : " no trump") : shown(SUIT_SYM[s]) + srText((ui.selLevel ? ui.selLevel + " " : "") + strainWords(s, ui.selLevel || 2))) + "</button>";
    }
    const dbl = legal.find(c => c.t === "x"), rdbl = legal.find(c => c.t === "xx");
    el.innerHTML = '<div class="bidbox" aria-label="Bidding box"><div class="lv">' + lv + '</div><div class="st">' + stn + '</div><div class="act">' +
      '<button class="bb pass' + (hc && hc.t === "pass" ? " hinted" : "") + '" data-call="pass"' + (mine ? "" : " disabled") + ">Pass</button>" +
      (rdbl ? '<button class="bb dbl' + (hc && hc.t === "xx" ? " hinted" : "") + '" data-call="xx">Redouble</button>' : '<button class="bb dbl' + (hc && hc.t === "x" ? " hinted" : "") + '" data-call="x"' + (dbl ? "" : " disabled") + ">Double</button>") +
      "</div>" + (mine && !G.calls.length && !ui.info && !ui.hint ? '<div class="note">Pick a level, then a suit. Tap a bid in the table to see what it means.</div>' : "") + "</div>";
  }
  function renderActions() {
    const turn = Game.turnSeat(G);
    const canHint = settings.hints && turn >= 0 && userControls(turn) && !ui.collecting;
    $("actions").innerHTML =
      '<button class="abtn" data-act="hint"' + (canHint ? "" : " disabled") + ">Hint</button>" +
      '<button class="abtn" data-act="auction">Auction</button>' +
      '<button class="abtn" data-act="score">Score</button>' +
      '<button class="abtn" data-act="settings">Settings</button>' +
      '<button class="abtn undo" data-act="undo" aria-label="Undo"' + (ui.undo.length ? "" : " disabled") + ">↶</button>";
  }
  function renderTip() {
    const el = $("tip");
    let html = "", cls = "";
    if (ui.hint && ui.hint.type === "wait") html = "<b>" + esc(ui.hint.text || "Thinking…") + "</b>";
    else if (ui.hint) { html = "<b>Hint:</b> " + suitsHtml(ui.hint.why) + (ui.hint.coach || ""); if (ui.hint.coach) cls = "coachTip"; }
    else if (ui.info) { html = ui.info.html; cls = ui.info.cls || "info"; }
    el.innerHTML = html ? '<div class="tip ' + cls + '">' + html + '<button class="x" data-act="closetip" aria-label="Close">×</button></div>' : "";
  }

  // ---------- Result screen ----------
  function renderResult() {
    const el = $("viewResult");
    if (biddingSummary() || (G.mode === "bidding" && G.phase === "done" && !G.biddingDone)) { el.innerHTML = biddingSummaryHtml(); return; }
    const R = G.result;
    let html = "";
    const practice = PRACTICE.includes(G.mode);
    const nextLbl = practice ? "Next practice hand" : G.mode === "shared" || G.mode === "daily" || G.mode === "custom" ? (parked() ? "Back to your game" : "Next deal") : "Next deal";
    const canShare = G.mode === "duplicate" || G.mode === "rubber" || G.mode === "shared" || G.mode === "daily" || G.mode === "custom";
    const fieldPanel = () => FIELD_MODES.includes(G.mode) ? fieldHtml(G, R.passedOut ? 0 : R.nsScore, R.passedOut ? "Passed out" : resultWords(G.contract, R.declTricks)) : "";
    const dailyNote = G.mode === "daily" && G.daily ? '<p class="sm">Deal of the day for ' + esc(DA.longDate(G.daily)) + ". Daily streak: " + DA.streak(prog, DA.dateKey()).current + " day" + (DA.streak(prog, DA.dateKey()).current === 1 ? "" : "s") + ". Tomorrow brings new cards and a new puzzle.</p>" : "";
    if (R.passedOut) {
      html += '<div class="panel"><h2>Passed out</h2><p>Nobody opened the bidding, so the cards are thrown in and nobody scores.</p><div class="btns"><button class="btn" data-act="analyze-last">See all 4 hands</button><button class="btn main" data-act="next">' + nextLbl + "</button>" +
        (canShare ? '<button class="btn wide" data-act="share-deal">Share this deal</button>' : "") + "</div>" + dailyNote + "</div>" + sharedHtml() + fieldPanel();
    } else {
      const k = G.contract, side = declSide();
      const need = k.level + 6, got = R.declTricks, ours = side === 0;
      const title = R.made ? contractWords(k) + " made" + (got > need ? ", +" + (got - need) : "") : contractWords(k) + " down " + (need - got);
      const who = ours ? (k.declarer === 2 ? "You were declarer" : "North was declarer and you played the hand") : SEAT_NAME[k.declarer] + " was declarer; you and North defended";
      html += '<div class="panel"><h2>' + title + "</h2>";
      if (G.mode === "rubber" && R.rubber) html += rubberResultHtml(R);
      else {
        html += '<div class="bigscore ' + (R.nsScore >= 0 ? "plus" : "minus") + '">' + signed(R.nsScore) + "</div>";
        html += "<p>" + who + ". Declarer's side took " + got + " of 13 tricks and needed " + need + ".</p>";
        html += '<table class="sum">' + R.lines.map(([l, v]) => "<tr><td>" + esc(l) + "</td><td>" + v + "</td></tr>").join("") +
          '<tr class="t"><td>This deal, for ' + (ours ? "your side" : "East-West") + "</td><td>" + R.score + "</td></tr>";
        if (G.mode === "duplicate") html += '<tr class="t"><td>Your running total, ' + stats.dupDeals + " deal" + (stats.dupDeals === 1 ? "" : "s") + "</td><td>" + signed(stats.total) + "</td></tr>";
        html += "</table>";
        if (G.mode !== "duplicate") html += "<p>" + (G.mode === "analysis" ? "A replay: it doesn't change your stats or the original result." : G.mode === "shared" ? "A shared deal: it doesn't change your running total." : G.mode === "daily" ? "The deal of the day: it doesn't change your running total." : G.mode === "custom" ? "Your own deal: it doesn't change your running total." : "Practice hands don't change your running total.") + "</p>";
      }
      html += '<div class="btns"><button class="btn" data-act="analyze-last">Analyze this deal</button><button class="btn" data-act="replay">Play it again</button>' +
        (canShare ? '<button class="btn wide" data-act="share-deal">Share this deal</button>' : "") + '<button class="btn main wide" data-act="next">' + nextLbl + "</button>" +
        (practice || G.mode === "analysis" ? '<button class="btn wide" data-act="leave-practice">' + (parked() ? "Back to your game" : practice ? "Stop practising" : "Back to normal play") + "</button>" : "") + "</div>" + dailyNote + "</div>";
      html += sharedHtml() + fieldPanel();
      html += mathHtml(G);
    }
    html += '<p class="foot">' + (G.mode === "rubber" ? "Rubber bridge: deals add up until one side wins two games." : G.mode === "duplicate" ? "Duplicate scoring: each deal counts on its own." : "") + "</p>";
    el.innerHTML = html;
  }
  function rubberResultHtml(R) {
    const r = R.rubber;
    let html = '<div class="bigscore ' + (r.ns >= 0 ? "plus" : "minus") + '">' + signed(r.ns) + '</div><table class="sum">';
    html += r.lines.map(l => "<tr><td>" + esc(l.label) + ' <span class="who">· ' + (l.side === 0 ? "you" : "them") + ", " + (l.where === "below" ? "below the line" : "above") + "</span></td><td>" + (l.side === 0 ? "" : "−") + l.pts + "</td></tr>").join("");
    html += "</table>";
    if (r.gameWon >= 0) html += "<p><b>" + (r.gameWon === 0 ? "You won a game" : "They won a game") + ".</b> Games: you " + r.games[0] + ", them " + r.games[1] + ".</p>";
    if (r.done) html += "<p><b>" + (r.winner === 0 ? "You won the rubber" : "They won the rubber") + "</b> with a bonus of " + r.bonus + ". The next deal starts a new rubber.</p>";
    html += '<button class="btn" data-act="score" style="width:100%;margin-top:6px">Show the score sheet</button>';
    return html;
  }
  function biddingSummaryHtml() {
    const fb = G.feedback || [];
    const ok = fb.filter(f => f.match).length;
    const k = G.contract;
    let html = '<div class="panel"><h2>Bidding practice</h2><p>You matched the system on <b>' + ok + " of " + fb.length + "</b> of your calls. " +
      (k ? "The final contract: <b>" + contractWords(k) + " by " + (k.declarer === 2 ? "you" : SEAT_NAME[k.declarer]) + "</b>." : "Everybody passed.") + "</p>";
    html += fb.map(f => '<div class="fb">' + (f.match ? '<span class="ok">✓</span> ' + callHtml(f.mine) : '<span class="no">✗</span> You bid ' + callHtml(f.mine) + "; the system bids " + callHtml(f.sys)) + ' <span style="color:var(--text-2)">— ' + suitsHtml(f.why) + "</span></div>").join("");
    html += '<div class="btns">' + (k && G.phase === "play" ? '<button class="btn" data-act="play-practice">Play the hand</button>' : "") + '<button class="btn main' + (k && G.phase === "play" ? "" : " wide") + '" data-act="next">Next bidding hand</button><button class="btn wide" data-act="leave-practice">' + (parked() ? "Back to your game" : "Stop practising") + "</button></div></div>";
    html += '<div class="panel"><h3>All four hands</h3>' + compassHtml(G) + '<h3 style="margin-top:12px">The bidding</h3>' + auctionHtml(G, { plain: true }) + "</div>";
    return html;
  }
  function mathHtml(g) {
    const k = g.contract, side = sideOf(k.declarer), hands = g.hands0;
    const declHands = [k.declarer, partner(k.declarer)];
    let s = k.strain;
    if (s === 4) {
      let best = 0, bl = -1;
      for (let x = 0; x < 4; x++) { const l = declHands.reduce((a, h) => a + hands[h].filter(c => suitOf(c) === x).length, 0); if (l > bl) { bl = l; best = x; } }
      s = best;
    }
    const ours = declHands.reduce((a, h) => a + hands[h].filter(c => suitOf(c) === s).length, 0);
    const missing = 13 - ours;
    const defs = [0, 1, 2, 3].filter(x => !declHands.includes(x));
    const a = hands[defs[0]].filter(c => suitOf(c) === s).length, b = hands[defs[1]].filter(c => suitOf(c) === s).length;
    const hi = Math.max(a, b), lo = Math.min(a, b);
    const odds = E.splitOdds(missing);
    let html = '<div class="math"><h3>How ' + (side === 0 ? "the opponents'" : "your side's") + " " + (k.strain === 4 ? SUIT_NAME[s] : "trumps") + " split</h3>";
    html += "<p>" + (side === 0 ? "Your side" : "East-West") + " held " + ours + " " + SUIT_NAME[s] + (k.strain === 4 ? " (declarer's longest suit)" : "") + ", so " + (side === 0 ? "the opponents" : "you and North") + " had " + missing + ". Before any card is seen, the chance of each split between the two hands is:</p>";
    html += odds.filter(o => o.p >= 0.0005).map(o => '<div class="split' + (o.a === hi && o.b === lo ? " hit" : "") + '"><span>' + o.a + "–" + o.b + '</span><div class="track"><i style="width:' + (o.p * 100).toFixed(1) + '%"></i></div><span>' + (o.p * 100).toFixed(1) + "%</span></div>").join("");
    const nsPts = E.hcp(hands[0]) + E.hcp(hands[2]);
    html += '<p style="margin-top:8px">This time they split ' + hi + "–" + lo + ". Points: your side " + nsPts + ", theirs " + (40 - nsPts) + " (40 in the deck). About 25 together is usually enough for game.</p>";
    html += '<p style="margin:0;font-size:12px">Where the numbers come from: each split counts the ways to choose which of the ' + missing + " cards sit in one hand among its 13 cards, out of all C(26, 13) ways to share the 26 unseen cards.</p></div>";
    return html;
  }
  function compassHtml(g) {
    const hb = seat => '<div class="hbox"><div class="nm">' + (seat === 2 ? "You (South)" : SEAT_NAME[seat]) + " · " + E.hcp(g.hands0[seat]) + ' pts</div><div class="nm" style="text-transform:none">Shape ' + Game.shapeOf(g.hands0[seat]) + "</div>" +
      [3, 2, 1, 0].map(s => '<div class="ln"><b class="s' + s + '">' + SUIT_SYM[s] + "</b>" + (E.sortHand(g.hands0[seat]).filter(c => suitOf(c) === s).map(c => RANKS[rankOf(c)]).join(" ") || "—") + "</div>").join("") + "</div>";
    return '<div class="compass"><div class="hn">' + hb(0) + '</div><div class="hw">' + hb(3) + '</div><div class="ctr">Dealer ' + SEAT_NAME[g.dealer] + "<br>" + vulText(g.vul) + '</div><div class="he">' + hb(1) + '</div><div class="hs">' + hb(2) + "</div></div>";
  }
  function playTableHtml(g, check) {
    if (!g.tricks.length) return "";
    const cost = new Map(check ? check.costly.map(x => [x.card, x.cost]) : []);
    let html = '<table class="plays"><tr><th>#</th><th>West</th><th>North</th><th>East</th><th>South</th></tr>';
    g.tricks.forEach((t, i) => {
      const cell = seat => { const p = t.cards.find(x => x.seat === seat); const c = p && cost.get(p.card); return '<td class="' + (t.leader === seat ? "ld " : "") + (t.winner === seat ? "wn " : "") + (c ? "cost" : "") + '">' + (p ? cardTxt(p.card) + (c ? '<sup title="cost ' + c + '">−' + c + "</sup>" : "") : "") + "</td>"; };
      html += "<tr><td>" + (i + 1) + "</td>" + cell(3) + cell(0) + cell(1) + cell(2) + "</tr>";
    });
    return html + '</table><p style="font-size:12px;margin:6px 0 0">Underlined: the card led. Shaded: the card that won the trick.' + (check ? " Red −1, −2: tricks that card gave away (see the check below)." : "") + "</p>";
  }

  // ---------- Sheets ----------
  // A sheet is a dialog: focus moves into it, the page behind can't be reached, and focus goes back where it was on close.
  function openSheet(kind) {
    const fresh = !ui.sheet;
    if (fresh) ui.sheetReturn = document.activeElement;
    ui.sheet = kind; ui.sheetCall = -1; renderSheet(); $("cover").hidden = false;
    for (const el of [document.querySelector(".app"), $("tabs")]) if (el) el.inert = true;
    const sh = $("sheet"), h = sh.querySelector("h2, h3");
    sh.setAttribute("aria-label", h ? h.textContent : "Menu");
    sh.tabIndex = -1;
    const first = h || sh;
    if (h) h.tabIndex = -1;
    try { first.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
  function closeSheet() {
    const was = ui.sheet;
    ui.sheet = null; $("cover").hidden = true; $("sheet").innerHTML = "";
    for (const el of [document.querySelector(".app"), $("tabs")]) if (el) el.inert = false;
    if (!was) return;
    const back = ui.sheetReturn && ui.sheetReturn.isConnected && ui.sheetReturn !== document.body ? ui.sheetReturn : null;
    ui.sheetReturn = null;
    if (back && keyboardUser) { try { back.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }
  function renderSheet() {
    const el = $("sheet");
    let html = '<div class="grab"></div>';
    if (ui.sheet === "menu") {
      html += "<h3>" + esc(CFG.name) + "</h3>" +
        '<button class="btn main" data-act="new">New deal</button>' +
        '<button class="btn" data-act="restart">Restart this deal</button>' +
        '<div class="row-set"><div><div class="t">Scoring</div><div class="d">' + (settings.scoring === "rubber" ? "Rubber bridge: deals add up to games and a rubber." : "Duplicate: each deal is scored on its own.") + ' Changes from the next deal.</div></div><div class="seg"><button data-seg="scoring:duplicate" class="' + (settings.scoring === "duplicate" ? "on" : "") + '">Duplicate</button><button data-seg="scoring:rubber" class="' + (settings.scoring === "rubber" ? "on" : "") + '">Rubber</button></div></div>' +
        (parked() && G.mode !== "duplicate" && G.mode !== "rubber" ? '<button class="btn" data-act="leave-practice">Back to your game (' + esc(modeTitle(parked()).split(" · ")[0]) + ")</button>" : "") +
        '<button class="btn" data-act="daily-deal">Deal of the day</button>' +
        '<button class="btn" data-act="go-practice">Practice hands</button>' +
        '<button class="btn" data-act="settings">Settings</button>' +
        '<button class="btn" data-act="share-app">Share ' + esc(CFG.name) + "</button>" +
        (installEvt ? '<button class="btn" data-act="install">Install the app</button>' : "") +
        '<a class="btn" href="../">All apps</a>' +
        '<button class="btn" data-act="close">Close</button>';
    } else if (ui.sheet === "auction") {
      html += "<h3>The bidding</h3><p>Dealer " + SEAT_NAME[G.dealer] + " · " + vulText(G.vul) + (G.contract ? " · Contract " + contractWords(G.contract) + " by " + seatWho(G.contract.declarer) : "") + "</p>";
      html += auctionHtml(G, { sel: ui.sheetCall });
      html += '<div class="meaning">' + (ui.sheetCall >= 0 ? meaningHtml(G, ui.sheetCall) : "Tap any call to see what it shows.") + "</div>";
      const nConv = B.CONVENTIONS.filter(c => G.conv && G.conv[c.key]).length;
      html += '<p style="font-size:12.5px">The computer bids a Standard American style: 5-card majors, 1NT 15–17, 2NT 20–21, strong 2♣, weak twos, Stayman and Jacoby transfers, overcalls and takeout doubles' + (nConv ? ", plus " + nConv + " convention" + (nConv > 1 ? "s" : "") + " from the convention card (Settings › Bidding)" : "") + '. The Learn tab explains the first bids.</p>';
      html += '<button class="btn" data-act="close">Close</button>';
    } else if (ui.sheet === "score") {
      html += "<h3>Score</h3>";
      if (G.contract && G.phase !== "bid") {
        const side = declSide(), need = G.contract.level + 6;
        html += "<p>Contract <b>" + contractWords(G.contract) + "</b> by " + seatWho(G.contract.declarer) + ". Declarer needs " + need + " tricks; " + (side === 0 ? "your side" : "East-West") + " has " + G.won[side] + ". Tricks so far: NS " + G.won[0] + ", EW " + G.won[1] + ".</p>";
      } else html += "<p>No contract yet.</p>";
      if (G.mode === "rubber" || settings.scoring === "rubber") html += rubberSheetHtml(rubber) + (rubbers.length ? "<h3>Past rubbers</h3>" + rubberListHtml(5) : "");
      else html += "<p>Duplicate running total: <b>" + signed(stats.total) + "</b> over " + stats.dupDeals + " deal" + (stats.dupDeals === 1 ? "" : "s") + (stats.dupDeals ? " (" + signed(Math.round(stats.total / stats.dupDeals)) + " a deal)" : "") + ". " + (G.mode === "duplicate" ? "" : "This hand is not part of it.") + "</p>";
      html += '<button class="btn" data-act="close">Close</button>';
    } else if (ui.sheet === "pbn") {
      html += pbnSheetHtml();
    } else if (ui.sheet === "rubber-old") {
      const x = rubbers[ui.sheetRub];
      html += "<h3>Rubber of " + (x ? esc(new Date(x.t).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })) : "") + "</h3>" + (x ? rubberSheetHtml(x.r, true) : "<p>This rubber is no longer in the list.</p>") +
        '<button class="btn" data-act="close">Close</button>';
    }
    el.innerHTML = html;
  }
  // ---------- Rubber history (version 8) ----------
  // A finished rubber goes into the list (the last 20) with its whole score sheet.
  function archiveRubber() {
    if (!rubber.done || rubber.archived) return;
    rubber.archived = true;
    rubbers.unshift({ t: Date.now(), r: JSON.parse(JSON.stringify(rubber)) });
    rubbers = rubbers.slice(0, 20);
    write(KEY_RUBBERS, rubbers); write(KEY_RUBBER, rubber);
  }
  function rubberListHtml(max) {
    if (!rubbers.length) return '<p class="sm">No finished rubbers yet. From version 8 on, every rubber you finish is listed here with its score sheet.</p>';
    return '<table class="list">' + rubbers.slice(0, max || 20).map((x, i) => {
      const s = E.rubberSummary(x.r), d = new Date(x.t);
      return '<tr class="go" data-rub="' + i + '"><td>' + (s.winner === 0 ? "Won " : "Lost ") + s.games[0] + "–" + s.games[1] + '<span class="sm">' + s.deals + " deal" + (s.deals === 1 ? "" : "s") + " · we " + s.ns + ", they " + s.ew + " · " + d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) + "</span></td><td>" + signed(s.net) + " ›</td></tr>";
    }).join("") + "</table>";
  }
  function rubberSheetHtml(r, past) {
    const above = [[], []], below = [];   // below: rows of [ns, ew] per game
    let game = [[], []];
    for (const d of r.deals) {
      for (const l of d.lines) {
        if (l.where === "above") above[l.side].push(l.pts);
        else game[l.side].push(l.pts);
      }
      if (d.gameWon >= 0) { below.push(game); game = [[], []]; }
    }
    if (game[0].length || game[1].length || !below.length) below.push(game);
    const rows = Math.max(above[0].length, above[1].length);
    let html = '<table class="rubber"><tr><th>We</th><th>They</th></tr>';
    for (let i = rows - 1; i >= 0; i--) html += "<tr><td>" + (above[0][i] || "") + "</td><td>" + (above[1][i] || "") + "</td></tr>";
    html += '<tr class="line"><td></td><td></td></tr>';
    below.forEach((g, gi) => {
      const n = Math.max(g[0].length, g[1].length, 1);
      for (let i = 0; i < n; i++) html += '<tr class="' + (i === n - 1 && gi < below.length - 1 ? "game" : "") + '"><td>' + (g[0][i] || "") + "</td><td>" + (g[1][i] || "") + "</td></tr>";
    });
    const t = E.rubberTotals(r);
    html += '<tr class="tot"><td>' + t.ns + "</td><td>" + t.ew + "</td></tr></table>";
    html += "<p>Games: we " + r.games[0] + ", they " + r.games[1] + ". " + (r.done ? (r.winner === 0 ? "We" : "They") + " won the rubber (bonus " + r.bonus + ")." : "First side to two games wins the rubber: 700 for two games to none, 500 for two to one. Below the line: trick points that count towards game (100). Above: everything else.") + "</p>";
    if (!past) html += "<p>Rubbers played: " + stats.rubbers + ", won " + stats.rubbersWon + ".</p>";
    return html;
  }

  // ---------- Tabs ----------
  const VIEWS = ["Play", "Result", "Learn", "Practice", "Analyze", "Profile", "Settings"];
  function showTab(name) {
    if (name === "Settings" && ui.tab !== "Settings") { ui.returnTab = ui.tab; ui.settingsPage = ""; }
    ui.tab = name;
    for (const v of VIEWS) $("view" + v).hidden = true;
    document.querySelectorAll(".tabs button").forEach(b => { const on = b.dataset.tab === name || (name === "Settings" && b.dataset.tab === ui.returnTab); b.classList.toggle("on", on); b.setAttribute("aria-current", on ? "page" : "false"); });
    if (name === "Play") { render(); }
    else { $("view" + name).hidden = false; renderHeader(); ({ Learn: renderLearn, Practice: renderPractice, Analyze: renderAnalyze, Profile: renderProfile, Settings: renderSettings })[name](); }
    history.replaceState(null, "", name === "Play" ? location.pathname + location.search : "#" + name.toLowerCase());
    window.scrollTo(0, 0);
  }

  // ---------- Learn: the Bridge Academy (academy.js) ----------
  const AC = window.BridgeAcademy;
  const demo = cards => '<div class="demo">' + cards.map(c => { const r = RANKS.indexOf(c.slice(0, -1)), s = "CDHS".indexOf(c.slice(-1)); return cardHtml(s * 13 + r, "", ' tabindex="-1"'); }).join("") + "</div>";
  AC.migrate(prog);
  const ac = { sec: "modules", mod: -1, page: "lesson", lesson: 0, q: null, picked: -1, run: { n: 0, ok: 0 }, check: null, live: null };
  const acCtx = () => ({ conv: settings.conv });
  const acRnd = () => E.rng(rand32());
  const saveProg = () => write(KEY_PROG, prog);
  function handBoxHtml(hand, label) {
    return '<div class="hbox acq-hand">' + (label ? '<div class="nm">' + esc(label) + "</div>" : "") + [3, 2, 1, 0].map(s => '<div class="ln"><b class="s' + s + '">' + SUIT_SYM[s] + "</b>" + (E.sortHand(hand).filter(c => suitOf(c) === s).map(c => RANKS[rankOf(c)]).join(" ") || "—") + "</div>").join("") + "</div>";
  }
  function trickRowHtml(trick, shown) {
    return '<div class="actrick">' + trick.map((p, i) => '<figure class="' + (i < shown ? "" : "hid") + '">' + (i < shown ? cardHtml(p.card, "", ' tabindex="-1" aria-hidden="true"') : '<span class="slot"></span>') + "<figcaption>" + (p.seat === 2 ? "You" : SEAT_NAME[p.seat]) + "</figcaption></figure>").join("") + "</div>";
  }
  function questionHtml(q, picked, reveal) {
    let html = '<div class="panel acq"><p class="qt">' + suitsHtml(q.text) + "</p>";
    if (q.auction) html += '<div class="acauc">' + auctionHtml({ dealer: q.auction.dealer, calls: q.auction.calls, conv: settings.conv }, { plain: true, ask: true }) + "</div>";
    if (q.trick) html += trickRowHtml(q.trick, 4);
    if (q.hand) html += handBoxHtml(q.hand, "Your hand");
    if (q.show) html += '<div class="acshow">' + q.show.map(l => "<div>" + suitsHtml(l) + "</div>").join("") + "</div>";
    const done = picked >= 0 || reveal;
    html += '<div class="acopts' + (q.opts.length === 2 || q.opts.some(o => o.length > 16) ? " wide" : "") + '">' + q.opts.map((o, i) => {
      const cls = !done ? "" : o === q.ans ? " right" : i === picked ? " wrong" : "";
      return '<button class="opt' + cls + '" data-opt="' + i + '"' + (done ? " disabled" : "") + ">" + suitsHtml(o) + "</button>";
    }).join("") + "</div>";
    if (done) {
      const ok = reveal || q.opts[picked] === q.ans;
      html += '<div class="fb ' + (ok ? "ok" : "no") + '" role="status">' + (reveal ? "" : ok ? "<b>Right.</b> " : "<b>Not quite: " + suitsHtml(q.ans) + ".</b> ") + suitsHtml(q.why) + "</div>";
    }
    return html + "</div>";
  }
  // hand-count questions must not give the answer away in the label
  function stLine(st) {
    return st.stage + " · lessons " + st.read + "/" + st.lessons + (st.asked ? " · exercises " + Math.round(100 * st.acc) + "% of " + st.asked : "") + (st.tries && !st.mastered ? " · best check " + st.best + "/" + AC.CHECK_LEN : "");
  }
  function academyHome() {
    const sts = AC.MODULES.map(m => AC.status(prog, m.key)), done = sts.filter(x => x.mastered).length;
    return "<h2>Bridge Academy</h2>" + secChips() + '<p class="lead">Seven modules, from your first trick to slam bidding. Each has short lessons, a demonstration to try, exercises with explanations, and a mastery check: ' + AC.CHECK_LEN + " questions, pass with " + AC.PASS_MARK + '.</p><div class="practice">' +
      AC.MODULES.map((m, i) => { const st = sts[i]; return '<button class="pcard acmod" data-mod="' + i + '"><span class="ic">' + (i + 1) + "</span><div><b>" + esc(m.t) + (st.mastered ? ' <span class="badge">Mastered</span>' : "") + "</b><span>" + esc(m.blurb) + '</span><span class="acbar" aria-hidden="true"><i style="width:' + st.bar + '%"></i></span><span class="acst">' + esc(stLine(st)) + "</span></div></button>"; }).join("") +
      '</div><p class="foot">' + done + " of " + AC.MODULES.length + " modules mastered. Exercises are made up fresh from the game's own rules, so they never run out. Progress stays on this device.</p>";
  }
  function chipHtml(act, label, on, tick) { return '<button class="chip' + (on ? " on" : "") + '" data-ac="' + act + '">' + esc(label) + (tick && !on ? ' <span class="tick">✓</span>' : "") + "</button>"; }
  function moduleHtml() {
    const m = AC.MODULES[ac.mod], sk = AC.skillOf(prog, m.key);
    let html = '<button class="chip back" data-ac="home">← Academy</button><h2>' + (ac.mod + 1) + ". " + esc(m.t) + '</h2><div class="chips">' +
      m.lessons.map((L, j) => chipHtml("lesson:" + j, L.t, ac.page === "lesson" && ac.lesson === j, sk.read.includes(j))).join("") +
      chipHtml("ex", "Exercises", ac.page === "ex", sk.asked >= 10) + chipHtml("check", "Mastery check", ac.page === "check", sk.mastered) + "</div>";
    if (ac.page === "lesson") html += lessonHtml(m);
    else if (ac.page === "ex") html += exerciseHtml(m);
    else html += masteryHtml(m);
    return html;
  }
  function lessonHtml(m) {
    const L = m.lessons[ac.lesson], last = ac.lesson === m.lessons.length - 1;
    AC.markRead(prog, m.key, ac.lesson); saveProg();
    let html = '<div class="panel"><h3>' + esc(L.t) + '</h3><div class="tx">' + L.h(demo) + "</div></div>";
    if (L.live) html += liveHtml(m, L.live);
    return html + '<div class="btns" style="margin-top:0">' + (ac.lesson > 0 ? '<button class="btn" data-ac="lesson:' + (ac.lesson - 1) + '">← ' + esc(m.lessons[ac.lesson - 1].t) + "</button>" : "<span></span>") +
      (last ? '<button class="btn main" data-ac="ex">Exercises →</button>' : '<button class="btn main" data-ac="lesson:' + (ac.lesson + 1) + '">' + esc(m.lessons[ac.lesson + 1].t) + " →</button>") + "</div>";
  }
  function newQuestion() { ac.q = AC.question(ac.mod, acRnd(), acCtx()); ac.picked = -1; }
  function exerciseHtml(m) {
    if (!ac.q || ac.q.mod !== m.key) newQuestion();
    const st = AC.status(prog, m.key);
    return questionHtml(ac.q, ac.picked) + (ac.picked >= 0 ? '<button class="btn main wide acnext" data-ac="ex-next">Next question</button>' : "") +
      '<p class="acsum">This session: ' + ac.run.ok + " of " + ac.run.n + " right. All time: " + st.right + " of " + st.asked + "." +
      (st.stage === "Ready for the check" ? ' You look ready for the <button class="linkbtn" data-ac="check">mastery check</button>.' : "") + "</p>";
  }
  function masteryHtml(m) {
    const c = ac.check && ac.check.mod === m.key ? ac.check : null, sk = AC.skillOf(prog, m.key);
    if (!c) return '<div class="panel"><h3>Mastery check</h3><p>' + AC.CHECK_LEN + " new questions covering the whole module. Answer " + AC.PASS_MARK + " of " + AC.CHECK_LEN + " correctly to master it; you see each explanation as you go.</p><p>" +
      (sk.mastered ? "You have mastered this module" + (sk.at ? " (" + esc(sk.at) + ")" : "") + ". Take the check again any time." : sk.tries ? "Your best so far: " + sk.best + " of " + AC.CHECK_LEN + "." : "Not taken yet.") +
      '</p><button class="btn main wide" data-ac="check-start">Start the check</button></div>';
    if (c.i >= c.qs.length) {
      const passed = c.score >= AC.PASS_MARK, next = ac.mod + 1 < AC.MODULES.length ? ac.mod + 1 : -1;
      return '<div class="panel acres ' + (passed ? "ok" : "no") + '"><h3>' + c.score + " of " + c.qs.length + (passed ? ": module mastered" : ": not yet") + "</h3><p>" +
        (passed ? (c.first ? "Well done: " + esc(m.skill) + " is now marked as mastered on your Profile." : "Mastered again.") : "You need " + AC.PASS_MARK + ". Try a few more exercises, then take the check again: the questions are new each time.") +
        '</p><div class="btns"><button class="btn" data-ac="check-start">Try again</button>' + (passed && next >= 0 ? '<button class="btn main" data-mod="' + next + '">Next: ' + esc(AC.MODULES[next].t) + "</button>" : '<button class="btn main" data-ac="ex">Exercises</button>') + "</div></div>";
    }
    return '<p class="acsum">Question ' + (c.i + 1) + " of " + c.qs.length + " · " + c.score + " right so far</p>" + questionHtml(c.qs[c.i], c.picked) +
      (c.picked >= 0 ? '<button class="btn main wide acnext" data-ac="check-next">' + (c.i === c.qs.length - 1 ? "See your result" : "Next question") + "</button>" : "");
  }

  // Interactive demonstrations under a lesson
  function liveHtml(m, kind) {
    const type = typeof kind === "string" ? kind : "examples";
    if (!ac.live || ac.live.type !== type || ac.live.lesson !== ac.mod + ":" + ac.lesson) ac.live = newLive(type, kind);
    const L = ac.live;
    let html = '<div class="panel live"><h3>' + ({ trick: "Try it: who wins the trick?", hand: "Try it: value a hand", finesse: "Try it: finesse or drop?", score: "Try it: score calculator", examples: "Worked examples" })[type] + "</h3>";
    if (type === "trick") {
      const q = L.q;
      html += '<p class="sm">' + suitsHtml(q.trump === 4 ? "No trumps" : "Trumps: " + SUIT_NAME[q.trump] + " " + SUIT_SYM[q.trump]) + " · " + SEAT_NAME[q.trick[0].seat] + " leads</p>" + trickRowHtml(q.trick, L.shown);
      html += L.shown < 4 ? '<button class="btn wide" data-ac="live-next">Next card</button>' : '<div class="fb ok">' + suitsHtml(q.why) + '</div><button class="btn wide" data-ac="live-new">Deal another trick</button>';
    } else if (type === "hand") {
      const f = B.features(L.hand), len = f.len, lp = len.reduce((a, n) => a + Math.max(0, n - 4), 0);
      const op = B.choose(2, [], L.hand, [false, false], settings.conv);
      const rows = [["High-card points", String(f.hp)], ["Shape", len.slice().sort((a, b) => b - a).join("-") + (f.bal ? ", balanced" : ", unbalanced")],
        ["Length points", lp ? "+" + lp + " (cards over four in a suit)" : "none"], ["Rule of 20", f.hp + " + " + len.slice().sort((a, b) => b - a).slice(0, 2).join(" + ") + " = " + f.rule20 + (f.rule20 >= 20 ? ": enough to open" : "")],
        ["Losing trick count", f.ltc + " losers"], ["The system opens", E.callText(op.call)]];
      html += handBoxHtml(L.hand, "Your hand") + '<dl class="coach">' + rows.map(r => "<dt>" + r[0] + "</dt><dd>" + suitsHtml(r[1]) + "</dd>").join("") + '</dl><p class="sm">' + suitsHtml(op.why) + '</p><button class="btn wide" data-ac="live-new">Deal another hand</button>';
    } else if (type === "finesse") {
      const m2 = 13 - L.fit, o = AC.queenOdds(m2), sim = L.sim;
      html += '<p class="sm">You hold A-K-J and small cards in a suit, missing the queen and the ten. How many cards between you and dummy?</p><div class="chips">' + [7, 8, 9, 10].map(n => '<button class="chip' + (n === L.fit ? " on" : "") + '" data-ac="live-fit:' + n + '">' + n + " cards</button>").join("") + "</div>";
      const bar = (lab, exact, got) => '<div class="oddrow"><span>' + lab + '</span><span class="acbar"><i style="width:' + (100 * exact).toFixed(1) + '%"></i></span><b>' + (100 * exact).toFixed(1) + "%</b>" + (sim ? "<em>" + (100 * got / sim.n).toFixed(1) + "%</em>" : "") + "</div>";
      html += '<div class="odds"><div class="oddrow hd"><span></span><span></span><b>Exact</b>' + (sim ? "<em>In " + sim.n.toLocaleString("en-US") + " deals</em>" : "") + "</div>" + bar("Play for the drop", o.drop, sim && sim.drop) + bar("Finesse", o.finesse, sim && sim.finesse) + "</div>";
      html += '<p class="sm">Exact: every way the ' + m2 + " missing cards can lie, weighted by how many deals give it. The drop wins when the queen falls under the ace and king; the finesse (ace first, then towards the jack) when East holds the queen with at most two others, or it is alone. " + (o.drop > o.finesse ? "Here the drop is better." : "Here the finesse is better.") + "</p>" +
        (sim ? '<p class="sm">Random deals wobble: after ' + sim.n.toLocaleString("en-US") + " of them the figures usually sit within about " + (100 / Math.sqrt(sim.n)).toFixed(1) + " points of the exact ones (two standard errors). Keep dealing and they close in.</p>" : "") +
        '<button class="btn wide" data-ac="live-sim">Deal 1,000 random layouts</button>';
    } else if (type === "score") {
      const k = { level: L.level, strain: L.strain, doubled: L.dbl }, r = E.scoreDeal(k, L.tricks, L.vul);
      const sel = (key, val, opts) => '<label><span>' + key[1] + '</span><select data-live="' + key[0] + '">' + opts.map(o => '<option value="' + o[0] + '"' + (o[0] === val ? " selected" : "") + ">" + o[1] + "</option>").join("") + "</select></label>";
      html += '<div class="calc">' + sel(["level", "Contract"], L.level, [1, 2, 3, 4, 5, 6, 7].map(n => [n, String(n)])) + sel(["strain", "Strain"], L.strain, [0, 1, 2, 3, 4].map(n => [n, STRAIN_TXT[n]])) +
        sel(["dbl", "Doubled"], L.dbl, [[0, "No"], [1, "Doubled"], [2, "Redoubled"]]) + sel(["vul", "Vulnerable"], L.vul ? 1 : 0, [[0, "No"], [1, "Yes"]]) + sel(["tricks", "Tricks taken"], L.tricks, Array.from({ length: 14 }, (_, n) => [n, String(n)])) + "</div>";
      html += '<table class="list">' + r.lines.map(l => "<tr><td>" + suitsHtml(l[0]) + "</td><td>" + signed(l[1]) + "</td></tr>").join("") + '<tr class="tot"><td><b>' + (r.made ? "Declarer's side scores" : "The defenders score") + "</b></td><td><b>" + Math.abs(r.score) + "</b></td></tr></table>";
    } else {
      html += questionHtml(L.q, -1, true) + '<button class="btn wide" data-ac="live-new">Another example</button>';
    }
    return html + "</div>";
  }
  function newLive(type, kind) {
    const base = { type, lesson: ac.mod + ":" + ac.lesson }, rnd = acRnd();
    if (type === "trick") return Object.assign(base, { q: AC.GEN.trick(rnd), shown: 1 });
    if (type === "hand") return Object.assign(base, { hand: E.sortHand(E.dealCards(rand32())[2]) });
    if (type === "finesse") return Object.assign(base, { fit: 8, sim: null });
    if (type === "score") return Object.assign(base, { level: 4, strain: 3, dbl: 0, vul: false, tricks: 10 });
    return Object.assign(base, { q: AC.question(ac.mod, rnd, acCtx(), kind.examples[Math.floor(rnd() * kind.examples.length)]) });
  }
  function openModule(i) {
    const sk = AC.skillOf(prog, AC.MODULES[i].key);
    Object.assign(ac, { sec: "modules", mod: i, page: "lesson", lesson: Math.max(0, AC.MODULES[i].lessons.findIndex((L, j) => !sk.read.includes(j))), live: null, q: null, picked: -1 });
    if (ui.tab !== "Learn") showTab("Learn"); else { renderLearn(); window.scrollTo(0, 0); }
  }
  function acAction(a) {
    const [k, v] = a.split(":");
    let top = true;
    switch (k) {
      case "home": ac.mod = -1; break;
      case "sec": ac.sec = v; ac.mod = -1; if (ui.tab !== "Learn") { showTab("Learn"); return; } break;
      case "lesson": ac.page = "lesson"; ac.lesson = +v; ac.live = null; break;
      case "ex": ac.page = "ex"; break;
      case "check": ac.page = "check"; break;
      case "ex-next": newQuestion(); break;
      case "check-start": ac.page = "check"; ac.check = { mod: AC.MODULES[ac.mod].key, qs: AC.makeCheck(ac.mod, acRnd(), acCtx()), i: 0, picked: -1, score: 0, first: false }; break;
      case "check-next": ac.check.i++; ac.check.picked = -1; break;
      case "live-next": ac.live.shown++; top = false; break;
      case "live-new": ac.live = newLive(ac.live.type, AC.MODULES[ac.mod].lessons[ac.lesson].live); top = false; break;
      case "live-fit": ac.live.fit = +v; ac.live.sim = null; top = false; break;
      case "live-sim": {
        const r = AC.simulateQueen(13 - ac.live.fit, 1000, acRnd()), s0 = ac.live.sim || { n: 0, drop: 0, finesse: 0 };
        ac.live.sim = { n: s0.n + r.n, drop: s0.drop + r.drop, finesse: s0.finesse + r.finesse }; top = false; break;
      }
    }
    renderLearn();
    if (top) window.scrollTo(0, 0);
  }
  function acAnswer(i) {
    const m = AC.MODULES[ac.mod];
    if (ac.page === "ex" && ac.q && ac.picked < 0) {
      ac.picked = i;
      const ok = ac.q.opts[i] === ac.q.ans;
      ac.run.n++; if (ok) ac.run.ok++;
      AC.recordAnswer(prog, m.key, ok); saveProg();
    } else if (ac.page === "check" && ac.check && ac.check.picked < 0 && ac.check.i < ac.check.qs.length) {
      const c = ac.check, q = c.qs[c.i];
      c.picked = i;
      if (q.opts[i] === q.ans) c.score++;
      if (c.i === c.qs.length - 1) { c.first = AC.recordCheck(prog, m.key, c.score, new Date().toISOString().slice(0, 10)).first; saveProg(); }
    } else return;
    renderLearn();
  }
  function secChips() {
    return '<div class="chips secs">' + [["modules", "Modules"], ["puzzles", "Puzzles"], ["lab", "Maths lab"]].map(x => chipHtml("sec:" + x[0], x[1], ac.sec === x[0])).join("") + "</div>";
  }
  function renderLearn() {
    $("viewLearn").innerHTML = ac.sec === "puzzles" ? (pz.st ? puzzleHtml() : puzzleListHtml()) : ac.sec === "lab" ? labHtml() : ac.mod < 0 ? academyHome() : moduleHtml();
  }

  // ---------- Learn: double-dummy puzzles (puzzles.js) ----------
  const PZ = window.BridgePuzzles;
  const pz = { id: null, st: null, hist: [], hints: 0, shown: 0, hintText: "", mistakes: 0, wrong: null, sol: false, note: "", busy: false, done: false, first: false, token: 0, loading: null };
  const pzExtra = {};                                            // puzzles of the day by id ("D" + date), made by daily.js
  const pzGet = id => PZ.byId(id) || pzExtra[id] || null;
  const isDailyPz = p => !!(p && p.date);
  let pzSolverObj = null;
  const pzSolver = () => pzSolverObj || (pzSolverObj = PZ.makeSolver());
  const today = () => new Date().toISOString().slice(0, 10);
  function puzzleListHtml() {
    const P = prog.puzzles || {}, sm = PZ.summary(prog), dk = DA.dateKey(), de = (prog.daily || {})[dk] || {};
    let html = "<h2>Bridge Academy</h2>" + secChips() + '<p class="lead">Double-dummy puzzles: all four hands are on view, you play North and South, and the computer defends perfectly (it sees every card too). In each one only one first card works. Hints come in three steps: the count, the suit, the card; then the full solution.</p>';
    html += '<div class="panel pzday"><h3>Puzzle of the day <small class="pzcount">' + esc(DA.longDate(dk)) + '</small></h3><p class="sm">' + TIER_WORD[DA.tierOf(dk)] + ". A new one every day, the same for everyone. " + dailyPuzzleLine(dk).replace(" Tap to play it again.", "") + "</p>" +
      (pz.loading ? '<p class="sm" role="status">Setting up the puzzle of the day…</p>' : '<button class="btn main" data-act="daily-puzzle">' + (de.puzzle && de.puzzle.solved ? "Play it again" : "Play today's puzzle") + "</button>") + "</div>";
    html += '<p class="acsum">Solved ' + sm.solved + " of " + sm.total + (sm.solved ? " · " + sm.clean + " with no hint and no wrong card ★" : "") + "</p>";
    PZ.TIERS.forEach((T, i) => {
      html += '<div class="panel"><h3>' + esc(T.t) + ' <small class="pzcount">' + sm.tiers[i].solved + " of " + sm.tiers[i].total + " solved</small></h3><p class=\"sm\">" + esc(T.blurb) + '</p><div class="pzgrid">' +
        PZ.LIST.filter(p => p.tier === i).map(p => {
          const e = P[p.id] || {}, k = PZ.parseDeal(p.deal)[0].length;
          return '<button class="pzbtn' + (e.solved ? " solved" : "") + '" data-pz="open:' + p.id + '"><b>' + p.id + (e.clean ? " ★" : e.solved ? " ✓" : "") + "</b><span>" + p.target + " of " + k + "</span><span>" + suitsHtml(p.trump === 4 ? "NT" : SUIT_SYM[p.trump]) + "</span></button>";
        }).join("") + "</div></div>";
    });
    return html + '<p class="foot">Each puzzle was found by searching 30,000 random endings for positions with exactly one winning first card, and is checked again by the double-dummy solver in the app\'s tests. "Against any defence" means even defenders who can see all the cards.</p>';
  }
  function openPuzzle(id) {
    const p = pzGet(id); if (!p) return;
    pz.token++;
    Object.assign(pz, { id, st: PZ.start(p), hist: [], hints: 0, shown: 0, hintText: "", mistakes: 0, wrong: null, sol: false, note: "", busy: false, done: false, first: false, loading: null });
    if (!isDailyPz(p)) { PZ.recordStart(prog, id); saveProg(); }
    renderLearn(); window.scrollTo(0, 0);
  }
  function pzHandHtml(seat) {
    const st = pz.st, turn = PZ.toPlay(st), mine = turn === seat && !pz.busy && !pz.sol && !pz.done, lg = mine ? PZ.legal(st) : [];
    const lbl = '<div class="pznm">' + SEAT_NAME[seat] + (turn === seat && !pz.done ? ' <span class="pzturn">' + (seat % 2 ? "to play" : pz.sol ? "to play" : "your turn") + "</span>" : "") + "</div>";
    if (seat % 2) return '<div class="pzh pz' + "nesw"[seat] + '">' + lbl + [3, 2, 1, 0].map(s => '<div class="ln"><b class="s' + s + '">' + SUIT_SYM[s] + "</b>" + (st.hands[seat].filter(c => suitOf(c) === s).sort((a, b) => b - a).map(c => RANKS[rankOf(c)]).join(" ") || "—") + "</div>").join("") + "</div>";
    let prev = -1;
    const cards = E.sortHand(st.hands[seat]).map(c => {
      const gap = prev >= 0 && suitOf(c) !== prev; prev = suitOf(c);
      return cardHtml(c, (lg.includes(c) ? "legal" : mine ? "dim" : "") + (gap ? " gap" : ""), ' data-pzc="' + c + '"' + (lg.includes(c) ? "" : ' tabindex="-1"'));
    }).join("");
    return '<div class="pzh pz' + "nesw"[seat] + '">' + lbl + '<div class="pzcards">' + (cards || '<span class="sm">No cards left</span>') + "</div></div>";
  }
  function pzTrickHtml() {
    const st = pz.st, cur = st.trick.length ? st.trick : st.last ? st.last.cards : [], old = !st.trick.length && !!st.last;
    return '<div class="pzm' + (old ? " old" : "") + '" aria-label="Cards on the table">' + cur.map(p => '<span class="pzt pzt' + "nesw"[p.seat] + '">' + cardHtml(p.card, "", ' tabindex="-1" aria-hidden="true"') + "</span>").join("") + "</div>";
  }
  function puzzleHtml() {
    const p = pzGet(pz.id), st = pz.st, left = PZ.tricksLeft(st), ew = st.tricks.length - st.ns, need = Math.max(0, p.target - st.ns);
    const daily = isDailyPz(p), sk = daily ? ((prog.daily || {})[p.date] || {}).puzzle || {} : (prog.puzzles || {})[p.id] || {};
    let html = '<button class="chip back" data-pz="list">← Puzzles</button><h2>' + (daily ? "Puzzle of the day · " + esc(DA.shortDate(p.date)) : "Puzzle " + p.id) + "</h2>";
    if (daily) html += '<p class="acsum">' + esc(DA.longDate(p.date)) + " · " + PZ.TIERS[p.tier].t + (p.date !== DA.dateKey() ? " · not today's, so it doesn't count for your streak" : "") + "</p>";
    html += '<p class="acsum">' + suitsHtml(PZ.strainText(p.trump)) + ". " + SEAT_NAME[p.leader] + " is on lead. Take <b>" + p.target + "</b> of the " + st.k + " tricks against any defence." + (sk.solved ? " You have solved this one" + (sk.clean ? " cleanly ★" : "") + "." : "") + "</p>";
    html += '<div class="panel pzpanel"><div class="pzb">' + [0, 3, 1, 2].map(pzHandHtml).join("") + pzTrickHtml() + "</div>";
    html += '<div class="pzscore">North-South <b>' + st.ns + "</b> · East-West <b>" + ew + "</b>" + (pz.done ? "" : " · " + left + " left, you need " + need + " more") +
      (st.last && !st.trick.length && !pz.done ? '<br><span class="sm">' + SEAT_NAME[st.last.winner] + " won the last trick (shown faded).</span>" : "") + "</div>";
    if (st.last && st.trick.length) html += '<p class="sm pzlast">Last trick: ' + st.last.cards.map(x => SEAT_NAME[x.seat][0] + " " + suitsHtml(E.cardName(x.card))).join(", ") + ", won by " + SEAT_NAME[st.last.winner] + ".</p>";
    // what to say
    let fb = "", cls = "ok";
    if (pz.done && !pz.sol && !pz.wrong && st.ns >= p.target) fb = "<b>Solved.</b> North-South took " + st.ns + " of " + st.k + " tricks" + (!pz.hints && !pz.mistakes ? " with no hint and no wrong card: a clean solve ★" : pz.hints ? " (with " + pz.hints + " hint" + (pz.hints > 1 ? "s" : "") + ")" : "") + ".";
    else if (pz.done && pz.sol) fb = "<b>That is the solution:</b> " + st.ns + " tricks. Start again to play it yourself.";
    else if (pz.wrong) { cls = "no"; fb = "<b>The " + suitsHtml(E.cardName(pz.wrong.card)) + " falls short.</b> After it the defence can hold you to " + pz.wrong.best + " trick" + (pz.wrong.best === 1 ? "" : "s") + (pz.done ? ", and it did." : ". Undo it and try again, or play on to see how they beat you."); }
    else if (pz.sol && pz.note) fb = suitsHtml(pz.note);
    else if (pz.hintText) fb = "<b>Hint " + pz.shown + " of " + PZ.HINTS + ":</b> " + suitsHtml(pz.hintText);
    if (fb) html += '<div class="fb pzfb ' + cls + '" role="status">' + fb + "</div>";
    const turnNS = !pz.done && PZ.toPlay(st) % 2 === 0;
    html += '<div class="btns pzbtns">';
    if (pz.sol) html += (pz.done ? "" : '<button class="btn main" data-pz="step"' + (pz.busy ? " disabled" : "") + ">Next card</button>") + '<button class="btn" data-pz="restart">Play it yourself</button>';
    else if (pz.done && !pz.wrong) html += '<button class="btn" data-pz="restart">Play it again</button>' + (!pz.sol ? '<button class="btn" data-pz="share">Share</button>' : "") + (pzNext() ? '<button class="btn main" data-pz="open:' + pzNext() + '">Next puzzle →</button>' : '<button class="btn main" data-pz="list">All puzzles</button>');
    else html += (pz.shown < PZ.HINTS ? '<button class="btn" data-pz="hint"' + (turnNS && !pz.busy && !pz.wrong ? "" : " disabled") + ">Hint" + (pz.shown ? " " + (pz.shown + 1) + " of " + PZ.HINTS : "") + "</button>" : '<button class="btn" data-pz="solution"' + (pz.busy ? " disabled" : "") + ">Show the solution</button>") +
      '<button class="btn" data-pz="undo"' + (pz.hist.length && !pz.busy ? "" : " disabled") + ">Undo</button>" + '<button class="btn" data-pz="restart"' + (pz.busy ? " disabled" : "") + ">Start again</button>";
    return html + "</div></div>";
  }
  function pzNext() {
    const P = prog.puzzles || {}, i = PZ.LIST.findIndex(p => p.id === pz.id);
    if (i < 0) return null;
    const after = PZ.LIST.slice(i + 1).concat(PZ.LIST.slice(0, i)).find(p => !(P[p.id] && P[p.id].solved));
    return after ? after.id : null;
  }
  function pzSnapshot() { return { st: PZ.clone(pz.st), wrong: pz.wrong }; }
  function pzUserCard(card) {
    const st = pz.st, seat = PZ.toPlay(st);
    if (pz.busy || pz.sol || pz.done || seat < 0 || seat % 2 || !PZ.legal(st).includes(card)) return;
    const o = PZ.options(st, pzSolver());
    pz.hist.push(pzSnapshot());
    if (o && !o.good.includes(card) && !pz.wrong) { pz.wrong = { card, best: o.ev.get(card) }; pz.mistakes++; }
    PZ.play(st, card); buzz();
    pz.shown = 0; pz.hintText = "";
    pzDefend();
  }
  // The defenders' cards, one at a time with a short pause so you can follow them.
  function pzDefend() {
    const st = pz.st, seat = PZ.toPlay(st), tok = pz.token;
    if (seat < 0) return pzFinish();
    if (seat % 2 === 0) { pz.busy = false; renderLearn(); return; }
    pz.busy = true; renderLearn();
    const wait = pz.sol || document.body.classList.contains("calm") ? 0 : delay(420);
    setTimeout(() => {
      if (tok !== pz.token || pz.st !== st) return;
      const c = PZ.defend(st, pzSolver());
      if (c === null || c === undefined) { pz.busy = false; renderLearn(); return; }
      PZ.play(st, c);
      pzDefend();
    }, wait);
  }
  function pzFinish() {
    pz.busy = false; pz.done = true;
    if (!pz.sol && !pz.wrong && pz.st.ns >= pz.st.target) {
      const p = pzGet(pz.id);
      if (!isDailyPz(p)) pz.first = PZ.recordSolve(prog, pz.id, pz.hints, pz.mistakes, today()).first;
      else if (p.date === DA.dateKey()) pz.first = DA.recordPuzzle(prog, p.date, { solved: true, clean: !pz.hints && !pz.mistakes, hints: pz.hints }).first;
      saveProg();
    }
    renderLearn();
  }
  function pzAction(a) {
    const [k, v] = a.split(":");
    switch (k) {
      case "list": pz.token++; pz.st = null; pz.id = null; pz.loading = null; renderLearn(); window.scrollTo(0, 0); return;
      case "open": return openPuzzle(v);
      case "share": {
        const p = pzGet(pz.id), how = !pz.hints && !pz.mistakes ? " with no hints ★" : pz.hints ? " with " + pz.hints + " hint" + (pz.hints > 1 ? "s" : "") : "";
        const what = isDailyPz(p) ? "the " + CFG.name + " puzzle of the day for " + DA.shortDate(p.date) + " (" + PZ.TIERS[p.tier].t.toLowerCase() + ")" + how : "double-dummy puzzle " + p.id + " (" + PZ.TIERS[p.tier].t.toLowerCase() + ") in " + CFG.name + how;
        return shareOut(CFG.name, "I solved " + what + ". Only one first card works: can you find it?", appUrl() + "#puzzle=" + p.id, document.querySelector('[data-pz="share"]'));
      }
      case "restart": return openPuzzle(pz.id);
      case "undo": {
        if (pz.busy || !pz.hist.length) return;
        const s = pz.hist.pop(); pz.st = s.st; pz.wrong = s.wrong; pz.done = false; pz.shown = 0; pz.hintText = ""; pz.token++;
        return renderLearn();
      }
      case "hint": {
        if (pz.busy || pz.done || pz.shown >= PZ.HINTS || PZ.toPlay(pz.st) % 2) return;
        pz.shown++; pz.hints++;
        pz.hintText = PZ.hint(pz.st, pz.shown, pzSolver()) || "The solver ran out of time on this position.";
        return renderLearn();
      }
      case "solution": {
        pz.token++;
        const p = pzGet(pz.id);
        Object.assign(pz, { st: PZ.start(p), hist: [], wrong: null, sol: true, done: false, busy: false, shown: 0, hintText: "", note: "Each tap plays North-South's next card and then the defence's best reply." });
        if (!isDailyPz(p)) { PZ.recordSeen(prog, pz.id); saveProg(); }
        return renderLearn();
      }
      case "step": {
        if (!pz.sol || pz.busy || pz.done) return;
        const s = PZ.solutionStep(pz.st, pzSolver());
        if (!s) return;
        PZ.play(pz.st, s.card);
        pz.note = SEAT_NAME[s.seat] + " plays the " + E.cardName(s.card) + ". " + s.note;
        // the defence answers straight away
        while (PZ.toPlay(pz.st) % 2 === 1) { const c = PZ.defend(pz.st, pzSolver()); if (c === null || c === undefined) break; PZ.play(pz.st, c); }
        if (PZ.toPlay(pz.st) < 0) pz.done = true;
        return renderLearn();
      }
    }
  }

  // The puzzle of the day for date k (default today): made from the date in the worker (well under a second), then
  // kept, so it opens at once the next time. If the search ever came up empty, a puzzle from the list stands in.
  function openDailyPuzzle(k) {
    k = k || DA.dateKey();
    const id = "D" + k;
    closeSheet();
    ac.sec = "puzzles"; ac.mod = -1;
    if (!pzExtra[id] && prog.dailyPz && prog.dailyPz.id === id) pzExtra[id] = prog.dailyPz;
    if (pzExtra[id]) { if (ui.tab !== "Learn") showTab("Learn"); openPuzzle(id); return; }
    pz.token++; pz.id = null; pz.st = null; pz.loading = k;
    showTab("Learn");
    brain.ask({ type: "daily-puzzle", key: k }).catch(() => null).then(p => {
      if (!p) { const n = PZ.LIST.length, L = PZ.LIST[((DA.dayIndex(k) % n) + n) % n]; p = Object.assign({}, L, { id, date: k }); }
      pzExtra[id] = p;
      if (k === DA.dateKey()) { prog.dailyPz = p; saveProg(); }
      if (pz.loading !== k) return;
      pz.loading = null;
      if (ui.tab === "Learn" && ac.sec === "puzzles") { openPuzzle(id); window.scrollTo(0, 0); }
    });
  }

  // ---------- Learn: the mathematics laboratory (maths.js) ----------
  const MA = window.BridgeMaths;
  const LAB_TOOLS = [["breaks", "Suit breaks"], ["finesse", "Finesse or drop"], ["restricted", "Restricted choice"], ["points", "Partner's hand"], ["sacrifice", "Sacrifices"]];
  const lab = { tool: "breaks", m: 5, vw: 13, ve: 13, fit: 8, rm: 4, rc: "random", hand: null, sac: { them: 3, vt: 1, us: 2, uLevel: 5, vu: 0, down: 2, p: 70 }, sim: null };
  const pc = (x, d) => (100 * x).toFixed(d === undefined ? 1 : d) + "%";
  const lsel = (key, label, val, opts) => '<label><span>' + label + '</span><select data-lab="' + key + '">' + opts.map(o => '<option value="' + o[0] + '"' + (String(o[0]) === String(val) ? " selected" : "") + ">" + esc(o[1]) + "</option>").join("") + "</select></label>";
  const wobble = n => '<p class="sm">After ' + n.toLocaleString("en-US") + " random deals the simulated figures usually sit within about " + (100 / Math.sqrt(n)).toFixed(1) + " points of the exact ones (two standard errors, at most). Deal more and they close in.</p>";
  const simBtn = (label) => '<button class="btn wide" data-lab-act="sim">' + label + "</button>";
  function labRow(label, exact, got, n) {
    return '<div class="oddrow"><span>' + label + '</span><span class="acbar"><i style="width:' + Math.min(100, 100 * exact).toFixed(1) + '%"></i></span><b>' + pc(exact) + "</b>" + (n ? "<em>" + pc(got / n) + "</em>" : "") + "</div>";
  }
  const labHead = (n, what) => '<div class="oddrow hd"><span></span><span></span><b>Exact</b>' + (n ? "<em>In " + n.toLocaleString("en-US") + " " + (what || "deals") + "</em>" : "") + "</div>";
  function labHtml() {
    let html = "<h2>Bridge Academy</h2>" + secChips() + '<p class="lead">The mathematics behind the game. Each tool works out the exact chance by counting every way the cards can lie, then lets you check it by dealing thousands of random hands.</p>' +
      '<div class="chips">' + LAB_TOOLS.map(t => '<button class="chip' + (lab.tool === t[0] ? " on" : "") + '" data-lab-act="tool:' + t[0] + '">' + t[1] + "</button>").join("") + "</div>";
    html += '<div class="panel live lab">' + ({ breaks: labBreaks, finesse: labFinesse, restricted: labRestricted, points: labPoints, sacrifice: labSacrifice })[lab.tool]() + "</div>";
    return html;
  }
  function labBreaks() {
    const s = MA.splits(lab.m, lab.vw, lab.ve), sim = lab.sim && lab.sim.tool === "breaks" ? lab.sim : null;
    let html = "<h3>How will the suit break?</h3>" + '<div class="calc">' + lsel("m", "Cards missing", lab.m, [2, 3, 4, 5, 6, 7, 8].map(n => [n, String(n)])) +
      lsel("vw", "West's unknown cards", lab.vw, Array.from({ length: 14 }, (_, n) => [n, String(n)])) + lsel("ve", "East's unknown cards", lab.ve, Array.from({ length: 14 }, (_, n) => [n, String(n)])) + "</div>";
    if (lab.m > lab.vw + lab.ve) return html + '<p class="sm">There are more missing cards than unknown places. Raise West\'s or East\'s unknown cards.</p>';
    html += '<div class="odds">' + labHead(sim && sim.n) + s.filter(x => x.west <= lab.vw && x.east <= lab.ve).map(x => labRow("West " + x.west + " · East " + x.east, x.p, sim && sim.west[x.west], sim && sim.n)).join("") + "</div>";
    if (lab.vw === 13 && lab.ve === 13) html += '<p class="sm">Both ways together: ' + MA.splitsTogether(lab.m).map(x => x.split + " " + pc(x.p)).join(", ") + ". A particular missing card, say the queen, is with West half the time.</p>";
    else html += '<p class="sm">Vacant places: West has ' + lab.vw + " unknown cards and East " + lab.ve + ", so any one missing card is with West " + lab.vw + " times in " + (lab.vw + lab.ve) + " (" + pc(MA.vacantWest(lab.vw, lab.ve)) + "). Once a defender has shown length in one suit, the other suits are more likely to be with their partner.</p>";
    html += '<p class="sm">Exact: the chance that West gets a given number of the missing cards counts the ways to fill West\'s unknown places from all the unknown cards (combinations, C(n, k)).</p>';
    return html + (sim ? wobble(sim.n) : "") + simBtn("Deal 1,000 random layouts");
  }
  function labFinesse() {
    const m2 = 13 - lab.fit, o = AC.queenOdds(m2), sim = lab.sim && lab.sim.tool === "finesse" ? lab.sim : null;
    let html = "<h3>Finesse or drop?</h3><p class=\"sm\">You hold A-K-J and small cards in a suit between your hand and dummy, missing the queen and the ten.</p>" +
      '<div class="calc">' + lsel("fit", "Cards you hold together", lab.fit, [7, 8, 9, 10].map(n => [n, n + " cards"])) + "</div>";
    html += '<div class="odds">' + labHead(sim && sim.n) + labRow("Play for the drop", o.drop, sim && sim.drop, sim && sim.n) + labRow("Finesse", o.finesse, sim && sim.finesse, sim && sim.n) + "</div>";
    html += '<p class="sm">' + (o.drop > o.finesse ? "With " + lab.fit + " cards the drop is better." : "With " + lab.fit + " cards the finesse is better.") + ' The old saying "eight ever, nine never" sums it up.</p>';
    return html + (sim ? wobble(sim.n) : "") + simBtn("Deal 1,000 random layouts");
  }
  function labRestricted() {
    const r = MA.restricted(lab.rm, lab.rc), sim = lab.sim && lab.sim.tool === "restricted" ? lab.sim : null;
    let html = "<h3>Restricted choice</h3><p class=\"sm\">You are missing the queen and the jack" + (lab.rm > 2 ? " and " + (lab.rm - 2) + " small card" + (lab.rm > 3 ? "s" : "") : "") + ". You cash the ace: West follows small and East drops the queen. Next round, do you finesse against West's jack, or play for the drop (East started with Q-J)?</p>" +
      '<div class="calc">' + lsel("rm", "Cards missing", lab.rm, [3, 4, 5, 6].map(n => [n, String(n)])) + lsel("rc", "East with Q-J drops", lab.rc, [["random", "either, at random"], ["always", "always the queen"]]) + "</div>";
    html += '<div class="odds">' + labHead(sim && sim.kept, "matching deals") + labRow("Finesse", r.finesse, sim && sim.finesse, sim && sim.kept) + labRow("Play for the drop", r.drop, sim && sim.kept - sim.finesse, sim && sim.kept) + "</div>";
    html += '<p class="sm">Before any card is played, East holding the queen alone and East holding exactly Q-J are almost equally likely (' + pc(r.alone, 2) + " and " + pc(r.both, 2) + "). But with Q-J, East " + (lab.rc === "random" ? "drops the queen only half the time" : "would always drop the queen, so the two cases count in full") + ". The card East chose tells you something: a defender with a free choice is less likely to have made this one. " + (r.finesse > r.drop ? "So the finesse is better, about " + (r.finesse / r.drop).toFixed(1) + " to 1." : "Against this defender the drop is slightly better.") + "</p>";
    if (sim) html += '<p class="sm">Of ' + sim.n.toLocaleString("en-US") + " random layouts, " + sim.kept.toLocaleString("en-US") + " had East dropping the queen with West following small; those are the ones counted.</p>" + wobble(sim.kept);
    return html + simBtn("Deal 20,000 random layouts");
  }
  function labPoints() {
    if (!lab.hand) lab.hand = E.sortHand(E.dealCards(rand32())[2]);
    const hand = lab.hand, mine = E.hcp(hand), cnt = MA.unseenCounts(hand), p = MA.hcpDist(cnt, 13), len = E.suitLengths(hand);
    const ls = [3, 2, 1, 0].reduce((b, s) => len[s] > len[b] ? s : b, 3), ld = MA.lengthDist(len[ls]);
    const game = Math.max(0, 25 - mine), slam = Math.max(0, 33 - mine), fitNeed = Math.max(0, 8 - len[ls]);
    const fitP = ld.slice(fitNeed).reduce((a, x) => a + x, 0);
    const sim = lab.sim && lab.sim.tool === "points" ? lab.sim : null;
    const simAt = h => sim ? sim.hcp.slice(h).reduce((a, x) => a + x, 0) : 0;
    let html = "<h3>What does partner hold?</h3>" + handBoxHtml(hand, "Your hand · " + mine + " points") +
      '<p class="sm">Partner\'s 13 cards come from the 39 you cannot see. The exact chances count every possible hand; the simulation deals partner\'s hand at random.</p><div class="odds">' + labHead(sim && sim.n);
    html += '<div class="oddrow"><span>Average points</span><span></span><b>' + MA.mean(p).toFixed(2) + "</b>" + (sim ? "<em>" + (sim.hcp.reduce((a, x, h) => a + x * h, 0) / sim.n).toFixed(2) + "</em>" : "") + "</div>";
    html += labRow(game ? "At least " + game + " (game together: 25)" : "Game values: you have 25 alone", game ? MA.atLeast(p, game) : 1, simAt(game), sim && sim.n);
    html += labRow("At least " + slam + " (small slam: 33)", MA.atLeast(p, slam), simAt(slam), sim && sim.n);
    html += labRow(fitNeed ? fitNeed + "+ " + SUIT_NAME[ls] + " (an eight-card fit)" : "Eight-card " + E.SUIT_ONE[ls] + " fit: you hold " + len[ls], fitP, sim ? sim.len.slice(fitNeed).reduce((a, x) => a + x, 0) : 0, sim && sim.n);
    html += "</div>";
    // the exact distribution as bars
    const top = Math.max(...p);
    html += '<div class="hist" aria-label="Chance of each number of points for partner">' + p.slice(0, 31).map((x, h) => '<span title="' + h + " points: " + pc(x) + '"><i style="height:' + (100 * x / top).toFixed(1) + '%"></i>' + (h % 5 === 0 ? "<em>" + h + "</em>" : "") + "</span>").join("") + '</div><p class="sm hl">Partner\'s points, 0 to 30: exact chance of each.</p>';
    if (sim) html += wobble(sim.n);
    return html + '<div class="btns" style="margin-top:6px"><button class="btn" data-lab-act="hand">Deal me another hand</button><button class="btn main" data-lab-act="sim">Deal partner 1,000 hands</button></div>';
  }
  const SAC_THEM = [[3, "4♠"], [2, "4♥"], [4, "3NT"], [0, "5♣"], [1, "5♦"]];
  function labSacrifice() {
    const S0 = lab.sac, them = { level: S0.them === 4 ? 3 : S0.them >= 2 ? 4 : 5, strain: S0.them, doubled: 0 };
    const opts = [];
    for (let lv = them.level; lv <= 7; lv++) for (let s = 0; s < 5; s++) if ((lv - 1) * 5 + s > (them.level - 1) * 5 + them.strain && s !== S0.them) opts.push([lv + ":" + s, lv + (s === 4 ? "NT" : SUIT_SYM[s])]);
    if (!opts.some(o => o[0] === S0.uLevel + ":" + S0.us)) { const [a, b] = opts[0][0].split(":"); S0.uLevel = +a; S0.us = +b; }
    const us = { level: S0.uLevel, strain: S0.us }, r = MA.sacrifice(them, !!S0.vt, us, !!S0.vu, S0.down, S0.p / 100);
    let html = "<h3>Is the sacrifice worth it?</h3><p class=\"sm\">They bid a game. You can outbid them and go down doubled instead. Is it cheaper than letting them play?</p><div class=\"calc\">" +
      lsel("sac.them", "They bid", S0.them, SAC_THEM) + lsel("sac.vt", "They are vulnerable", S0.vt, [[0, "No"], [1, "Yes"]]) +
      lsel("sac.contract", "You bid", S0.uLevel + ":" + S0.us, opts) + lsel("sac.vu", "You are vulnerable", S0.vu, [[0, "No"], [1, "Yes"]]) +
      lsel("sac.down", "Tricks down, doubled", S0.down, [1, 2, 3, 4, 5].map(n => [n, String(n)])) +
      lsel("sac.p", "Chance their game makes", S0.p, Array.from({ length: 21 }, (_, i) => [i * 5, i * 5 + "%"])) + "</div>";
    html += '<table class="mini"><tr><th></th><th>You pass</th><th>You sacrifice</th></tr>' +
      "<tr><td>They would make it</td><td>" + signed(-r.make) + "</td><td>" + signed(r.sac) + "</td></tr>" +
      "<tr><td>They would go one down</td><td>" + signed(r.set) + "</td><td>" + signed(r.sac) + "</td></tr>" +
      "<tr><td><b>On average</b></td><td><b>" + signed(Math.round(r.pass)) + "</b></td><td><b>" + signed(r.sac) + "</b></td></tr></table>";
    const be = r.breakEven;
    html += '<p class="sm">' + (r.gainPts > 0 ? "<b>Sacrifice:</b> it gains about " + Math.round(r.gainPts) + " points a deal" : r.gainPts < 0 ? "<b>Let them play:</b> the sacrifice loses about " + Math.round(-r.gainPts) + " points a deal" : "It makes no difference on average") +
      ", or " + signed(Math.round(r.gainImps * 10) / 10) + " IMPs against a team-mate who passes. " +
      (be > 1 ? "Going " + S0.down + " down costs more than their game is worth, so it never pays." : be <= 0 ? "It pays even if their game would always fail." : "It pays when their game makes more than " + pc(be, 0) + " of the time (the break-even point: " + (r.set - r.sac) + " / " + (r.set + r.make) + ").") + "</p>";
    return html + '<p class="sm">Simplified on purpose: they make exactly their game or go one down, and your sacrifice is doubled.</p>';
  }
  function labAction(a) {
    const [k, v] = a.split(":");
    if (k === "tool") { lab.tool = v; lab.sim = null; renderLearn(); return; }
    if (k === "hand") { lab.hand = null; lab.sim = null; renderLearn(); return; }
    if (k !== "sim") return;
    const rnd = acRnd(), old = lab.sim && lab.sim.tool === lab.tool ? lab.sim : null;
    if (lab.tool === "breaks") {
      const r = MA.simulateSplits(lab.m, lab.vw, lab.ve, 1000, rnd);
      lab.sim = { tool: "breaks", n: r.n + (old ? old.n : 0), west: r.west.map((x, i) => x + (old ? old.west[i] : 0)) };
    } else if (lab.tool === "finesse") {
      const r = AC.simulateQueen(13 - lab.fit, 1000, rnd);
      lab.sim = { tool: "finesse", n: r.n + (old ? old.n : 0), drop: r.drop + (old ? old.drop : 0), finesse: r.finesse + (old ? old.finesse : 0) };
    } else if (lab.tool === "restricted") {
      const r = MA.simulateRestricted(lab.rm, 20000, rnd, lab.rc);
      lab.sim = { tool: "restricted", n: r.n + (old ? old.n : 0), kept: r.kept + (old ? old.kept : 0), finesse: r.finesse + (old ? old.finesse : 0) };
    } else if (lab.tool === "points") {
      const len = E.suitLengths(lab.hand), ls = [3, 2, 1, 0].reduce((b, s) => len[s] > len[b] ? s : b, 3);
      const r = MA.simulatePartner(lab.hand, ls, 1000, rnd);
      lab.sim = { tool: "points", n: r.n + (old ? old.n : 0), hcp: r.hcp.map((x, i) => x + (old ? old.hcp[i] : 0)), len: r.len.map((x, i) => x + (old ? old.len[i] : 0)) };
    }
    renderLearn();
  }
  function labChange(key, val) {
    if (key.startsWith("sac.")) {
      const f = key.slice(4);
      if (f === "contract") { const [a, b] = val.split(":"); lab.sac.uLevel = +a; lab.sac.us = +b; }
      else lab.sac[f] = +val;
    } else { lab[key] = key === "rc" ? val : +val; lab.sim = null; }
    renderLearn();
  }

  // ---------- Practice ----------
  function renderPractice() {
    if (ui.practicePage === "editor") { $("viewPractice").innerHTML = editorHtml(); return; }
    const pct = (a, b) => b ? Math.round(100 * a / b) + "%" : "–";
    $("viewPractice").innerHTML = '<h2>Practice</h2>' + todayHtml() + '<p class="lead">Hands picked for one skill. They don\'t change your running total, and every one is saved in Analyze.</p><div class="practice">' +
      '<button class="pcard" data-practice="bidding"><span class="ic">♠</span><div><b>Bidding practice</b><span>You bid South\'s hand. After each call you see what the system would bid, and why. ' + (stats.bidAsked ? "You matched it on " + pct(stats.bidMatched, stats.bidAsked) + " of " + stats.bidAsked + " calls so far." : "") + "</span></div></button>" +
      '<button class="pcard" data-practice="declarer"><span class="ic">♥</span><div><b>Declarer practice</b><span>The computer bids a game for your side; you play both hands. Plan with the Hint and the trick counter.</span></div></button>' +
      '<button class="pcard" data-practice="defence"><span class="ic">♦</span><div><b>Defence practice</b><span>East or West plays the contract. Find the opening lead and the defence that beats it.</span></div></button>' +
      '<button class="pcard" data-act="editor"><span class="ic">✎</span><div><b>Deal editor</b><span>Set up any deal: give cards to each hand, deal the rest at random, choose the dealer and vulnerability, then play it, share it or save it as a PBN file.</span></div></button>' +
      '<button class="pcard" data-act="pbn-import"><span class="ic">⇩</span><div><b>Open a PBN file</b><span>Deals from your club or another bridge program (PBN, Portable Bridge Notation): play them, edit them, or analyze them if the bidding and play are included.</span></div></button>' +
      "</div>" + (G && PRACTICE.includes(G.mode) && G.phase !== "done" ? '<button class="btn" data-tab="Play" style="width:100%;margin-top:12px">Back to your ' + Game.MODES[G.mode].label.toLowerCase() + " hand</button>" : "");
  }

  // ---------- Deal editor (version 9) ----------
  // Give cards to the four hands by tapping, deal the rest at random, or paste a deal; then play it as "Your deal"
  // (you sit South), share a link that carries the cards, or save it as PBN.
  const PBN = window.BridgePBN;
  const ed = { hands: [[], [], [], []], seat: 2, board: 1, dealer: 0, vul: [false, false], msg: "" };
  const edOwner = c => ed.hands.findIndex(h => h.includes(c));
  const edFull = () => ed.hands.every(h => h.length === 13);
  function edLoad(hands0, dealer, vul, board, msg) {
    Object.assign(ed, { hands: hands0.map(h => E.sortHand(h)), dealer, vul: vul.slice(), board: board || 1, msg: msg || "" });
  }
  function editorHtml() {
    const sym = s => '<b class="s' + s + '">' + SUIT_SYM[s] + "</b>";
    let html = '<button class="chip back" data-ed="back">← Practice</button><h2>Deal editor</h2><p class="lead">Choose a hand, then tap cards to give them to it (tap again to take one back). Fill what matters and deal the rest at random, or paste a deal.</p>';
    html += '<div class="panel"><div class="edseats">' + [0, 1, 2, 3].map(s => '<button class="chip' + (ed.seat === s ? " on" : "") + '" data-ed="seat:' + s + '">' + (s === 2 ? "South (you)" : SEAT_NAME[s]) + " " + ed.hands[s].length + "/13 · " + E.hcp(ed.hands[s]) + " pts</button>").join("") + "</div>";
    html += '<div class="edgrid" role="group" aria-label="All 52 cards">' + [3, 2, 1, 0].map(su => '<div class="edrow">' + sym(su) + Array.from({ length: 13 }, (_, i) => {
      const c = su * 13 + 12 - i, o = edOwner(c);
      return '<button class="edc' + (o >= 0 ? " o" + o : "") + (o === ed.seat ? " mine" : "") + '" data-edc="' + c + '"><span class="s' + su + '" aria-hidden="true">' + RANKS[rankOf(c)] + '</span><i aria-hidden="true">' + (o >= 0 ? "NESW"[o] : "") + "</i>" + srText(cardWords(c) + (o >= 0 ? ", " + SEAT_NAME[o] : "")) + "</button>";
    }).join("") + "</div>").join("") + "</div>";
    html += (ed.msg ? '<p class="sm" role="status">' + esc(ed.msg) + "</p>" : "") + '<div class="btns"><button class="btn" data-ed="random">Deal the rest at random</button><button class="btn" data-ed="clear-hand">Clear ' + (ed.seat === 2 ? "South" : SEAT_NAME[ed.seat]) + '</button><button class="btn wide" data-ed="clear">Clear all</button></div></div>';
    const opt = (v, l, on) => '<option value="' + v + '"' + (on ? " selected" : "") + ">" + l + "</option>";
    const vi = (ed.vul[0] ? 1 : 0) + (ed.vul[1] ? 2 : 0);
    html += '<div class="panel"><div class="edopts"><label><span>Dealer</span><select data-edin="dealer">' + [0, 1, 2, 3].map(s => opt(s, SEAT_NAME[s], ed.dealer === s)).join("") + '</select></label><label><span>Vulnerable</span><select data-edin="vul">' + ["Nobody", "North-South", "East-West", "Both"].map((l, i) => opt(i, l, vi === i)).join("") + "</select></label></div>";
    html += '<label class="edpaste"><span>Or paste a deal (PBN style, such as N:AKQ2.J4.T987.32 …)</span><input data-edin="text" type="text" autocomplete="off" spellcheck="false" placeholder="N:… … … …"></label>';
    if (edFull()) html += compassHtml({ hands0: ed.hands, dealer: ed.dealer, vul: ed.vul });
    html += '<div class="btns"><button class="btn main wide" data-ed="play"' + (edFull() ? "" : " disabled") + ">Play this deal (you sit South)</button>" +
      '<button class="btn" data-ed="copy"' + (edFull() ? "" : " disabled") + '>Copy as PBN</button><button class="btn" data-ed="save"' + (edFull() ? "" : " disabled") + ">Save as PBN file</button>" +
      '<button class="btn wide" data-ed="share"' + (edFull() ? "" : " disabled") + ">Share a link to this deal</button></div>" +
      '<p class="sm">Your deals are played like a shared deal: not in your running total, saved in Analyze, and compared with the computer tables.</p></div>';
    return html;
  }
  function edAction(a, btn) {
    const [k, v] = a.split(":");
    ed.msg = "";
    if (k === "back") { ui.practicePage = ""; renderPractice(); window.scrollTo(0, 0); return; }
    if (k === "seat") ed.seat = +v;
    else if (k === "clear") ed.hands = [[], [], [], []];
    else if (k === "clear-hand") ed.hands[ed.seat] = [];
    else if (k === "random") {
      const free = Array.from({ length: 52 }, (_, i) => i).filter(c => edOwner(c) < 0);
      for (let i = free.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [free[i], free[j]] = [free[j], free[i]]; }
      for (let s = 0; s < 4; s++) while (ed.hands[s].length < 13) ed.hands[s].push(free.pop());
      ed.hands = ed.hands.map(h => E.sortHand(h));
    } else if (!edFull()) return;
    else if (k === "play") return playCustom({ hands0: ed.hands, dealer: ed.dealer, vul: ed.vul, dealNo: ed.board });
    else if (k === "copy") return copyText(PBN.format({ hands0: ed.hands, dealer: ed.dealer, vul: ed.vul, dealNo: ed.board }), btn);
    else if (k === "save") return download("bridge-master-deal.pbn", PBN.format({ hands0: ed.hands, dealer: ed.dealer, vul: ed.vul, dealNo: ed.board }));
    else if (k === "share") { const g = Game.create({ mode: "custom", deal: E.dealText(ed.hands), dealNo: ed.board, dealer: ed.dealer, vul: ed.vul }); return shareOut(CFG.name, "A bridge deal for you on " + CFG.name + ". Play it and see how you do:", dealUrl(g), btn); }
    renderPractice();
  }
  function edCard(c) {
    const o = edOwner(c);
    ed.msg = "";
    if (o === ed.seat) ed.hands[o] = ed.hands[o].filter(x => x !== c);
    else if (ed.hands[ed.seat].length >= 13) ed.msg = (ed.seat === 2 ? "South" : SEAT_NAME[ed.seat]) + " already has 13 cards. Take one back first, or choose another hand.";
    else { if (o >= 0) ed.hands[o] = ed.hands[o].filter(x => x !== c); ed.hands[ed.seat] = E.sortHand(ed.hands[ed.seat].concat([c])); }
    renderPractice();
  }
  function edInput(key, val) {
    if (key === "dealer") ed.dealer = +val;
    else if (key === "vul") ed.vul = [!!(+val & 1), !!(+val & 2)];
    else if (key === "text") {
      const h = E.dealFromText(val);
      if (h) edLoad(h, ed.dealer, ed.vul, ed.board, "Deal read: all four hands filled.");
      else ed.msg = "That is not a full deal: it needs a seat letter and four hands of 13 different cards, such as N:AKQ2.J4.T987.32 followed by East, South and West.";
    }
    renderPractice();
  }
  function openEditor() { closeSheet(); ui.practicePage = "editor"; showTab("Practice"); }
  // Plays a deal you made or imported: g = { hands0, dealer, vul, dealNo, calls?, title? }.
  function playCustom(g) {
    leaveBiddingSummary(); park(); resetUi(); closeSheet();
    G = Game.create({ mode: "custom", deal: E.dealText(g.hands0), dealNo: g.dealNo || 1, dealer: g.dealer, vul: g.vul, calls: g.calls && g.calls.length ? g.calls : undefined, conv: settings.conv });
    if (g.title) G.title = g.title;
    ui.dealing = true; saveAll(); showTab("Play"); step(); startField(G);
  }
  function download(name, text) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  async function copyText(text, btn) {
    const was = btn ? btn.textContent : "";
    try { await navigator.clipboard.writeText(text); if (btn) { btn.textContent = "Copied ✓"; setTimeout(() => { btn.textContent = was; }, 2200); } announce("Copied."); }
    catch (e) { if (btn && !(btn.nextElementSibling && btn.nextElementSibling.classList.contains("sharelink"))) btn.insertAdjacentHTML("afterend", '<pre class="sharelink">' + esc(text) + "</pre>"); }
  }

  // ---------- PBN files (version 9, pbn.js) ----------
  const pbnUi = { games: null, text: "" };
  function recGame(rec) {
    const g = Game.fromRecord(rec);
    return { hands0: g.hands0, dealer: g.dealer, vul: g.vul, dealNo: g.dealNo, calls: g.calls, tricks: g.tricks, date: rec.t,
      title: CFG.name + " · " + (rec.mode === "custom" && rec.title ? rec.title : rec.mode === "daily" && rec.daily ? "Deal of the day " + rec.daily : Game.MODES[rec.mode].label), scoring: rec.mode === "rubber" ? "Rubber" : undefined };
  }
  function pbnSheetHtml() {
    let html = "<h3>Open a PBN file</h3><p>Choose a .pbn file from your club or another bridge program, or paste its text. Nothing is uploaded: the file is read on this device.</p>" +
      '<input type="file" id="pbnFile" accept=".pbn,.txt,text/plain" aria-label="Choose a PBN file"><textarea id="pbnText" rows="5" spellcheck="false" aria-label="PBN text" placeholder="[Board &quot;1&quot;]&#10;[Dealer &quot;N&quot;]&#10;[Vulnerable &quot;None&quot;]&#10;[Deal &quot;N:… … … …&quot;]">' + esc(pbnUi.text) + '</textarea><button class="btn main" data-act="pbn-read">Read it</button>';
    if (pbnUi.games) {
      const ok = pbnUi.games.filter(x => x.ok);
      html += '<p class="sm" role="status">' + (pbnUi.games.length ? ok.length + " deal" + (ok.length === 1 ? "" : "s") + " found" + (ok.length < pbnUi.games.length ? ", " + (pbnUi.games.length - ok.length) + " not readable" : "") + "." : "No deals found: a PBN deal needs at least a [Deal \"N:…\"] line.") + "</p>";
      html += pbnUi.games.map((x, i) => {
        if (!x.ok) return '<div class="pbng"><b>Game ' + (i + 1) + "</b><p class=\"sm\">" + esc(x.error) + "</p></div>";
        const st = x.calls.length ? E.auctionState(x.dealer, x.calls) : null, k = st && st.over ? E.contractOf(x.dealer, x.calls) : null;
        const complete = st && st.over && (!k || x.tricks.length === 13);
        return '<div class="pbng"><b>' + esc(x.title ? x.title + " · " : "") + "Board " + x.dealNo + "</b><p class=\"sm\">Dealer " + SEAT_NAME[x.dealer] + " · " + vulText(x.vul) +
          (st ? " · " + (st.over ? (k ? contractWords(k) + " by " + SEAT_NAME[k.declarer] + (x.tricks.length ? ", " + x.tricks.length + " trick" + (x.tricks.length === 1 ? "" : "s") + " of play" : "") : "passed out") : x.calls.length + " calls of bidding") : "") +
          (x.notes.length ? "<br>" + x.notes.map(esc).join("<br>") : "") + '</p><div class="btns"><button class="btn" data-pbn="play:' + i + '">Play it</button>' +
          (k ? '<button class="btn" data-pbn="from-auction:' + i + '">Play from the bidding</button>' : "") +
          (complete ? '<button class="btn" data-pbn="analyze:' + i + '">Analyze it</button>' : "") + '<button class="btn" data-pbn="edit:' + i + '">Edit</button></div></div>';
      }).join("");
    }
    return html + '<button class="btn" data-act="close">Close</button>';
  }
  function pbnRead(text) {
    pbnUi.text = text;
    try { pbnUi.games = PBN.parse(text); } catch (e) { pbnUi.games = []; }
    renderSheet();
  }
  function pbnAction(a) {
    const [k, v] = a.split(":"), x = pbnUi.games && pbnUi.games[+v];
    if (!x || !x.ok) return;
    if (k === "play") return playCustom({ hands0: x.hands0, dealer: x.dealer, vul: x.vul, dealNo: x.dealNo, title: x.title });
    if (k === "from-auction") return playCustom({ hands0: x.hands0, dealer: x.dealer, vul: x.vul, dealNo: x.dealNo, calls: x.calls, title: x.title });
    if (k === "edit") { edLoad(x.hands0, x.dealer, x.vul, x.dealNo, "Deal loaded from the PBN file."); return openEditor(); }
    if (k === "analyze") {
      // into Analyze as one of your deals, with the bidding and play from the file
      const g = Game.create({ mode: "custom", deal: E.dealText(x.hands0), dealNo: x.dealNo, dealer: x.dealer, vul: x.vul, conv: settings.conv });
      for (const c of x.calls) Game.applyCall(g, c);
      for (const t of x.tricks) { for (const p of t.cards) Game.applyCard(g, p.seat, p.card); Game.collectTrick(g); }
      if (g.phase !== "done") return;
      if (x.title) g.title = x.title;
      const rec = Object.assign(Game.record(g), { imported: true });
      hist.unshift(rec); hist = hist.slice(0, 30); write(KEY_HIST, hist);
      closeSheet(); ui.analyzeId = rec.id; ui.sheetCall = -1; ui.replayFrom = 1; showTab("Analyze");
    }
  }

  // ---------- Opening leads and turning points in Analyze (version 9) ----------
  function leadsHtml(rec, g) {
    const k = g.contract, busy = ui.job && ui.job.id === rec.id && ui.job.kind === "leads";
    const leader = (k.declarer + 1) % 4, need = k.level + 6;
    let html = '<div class="panel"><h3>Every opening lead</h3>';
    if (!rec.leads) {
      if (busy) return html + jobProgressHtml() + "</div>";
      return html + "<p>How many tricks declarer takes after each card " + seatWho(leader) + " could lead, with perfect play by everyone after it. A few seconds to a minute on a computer, longer on a phone; you can keep using the app.</p><button class=\"btn\" data-act=\"leads\" data-rec=\"" + esc(rec.id) + '"' + (ui.job ? " disabled" : "") + ">Try every opening lead</button></div>";
    }
    const L = rec.leads, known = L.filter(x => x.tricks !== null), lead = g.tricks.length ? g.tricks[0].cards[0].card : null;
    const best = known.length ? Math.min(...known.map(x => x.tricks)) : null, worst = known.length ? Math.max(...known.map(x => x.tricks)) : null;
    const actual = L.find(x => x.card === lead);
    html += '<div class="leads">' + [3, 2, 1, 0].map(su => { const cs = L.filter(x => suitOf(x.card) === su); return cs.length ? '<div class="ldrow"><b class="s' + su + '">' + SUIT_SYM[su] + "</b>" + cs.map(x => '<span class="ld' + (x.card === lead ? " was" : "") + (x.tricks !== null && x.tricks === best && best < worst ? " best" : "") + '">' + RANKS[rankOf(x.card)] + "<i>" + (x.tricks === null ? "?" : x.tricks) + "</i></span>").join("") + "</div>" : ""; }).join("") + "</div>";
    const names = xs => xs.map(x => cardTxt(x.card)).join(", ");
    html += "<p>The number under each card: declarer's tricks after that lead (" + need + " needed). " +
      (actual && actual.tricks !== null ? seatWho(leader) + " led " + cardTxt(lead) + ": declarer could take " + actual.tricks + ". " : "") +
      (best === null ? "" : best === worst ? "Every lead gives declarer " + best + ": the lead did not matter here." : "Best for the defence: " + names(known.filter(x => x.tricks === best)) + " (declarer takes " + best + "). Worst: " + names(known.filter(x => x.tricks === worst)) + " (" + worst + ").") + "</p>";
    if (L.some(x => x.tricks === null)) html += '<p class="sm">"?": the search ran out of time on that lead.</p>';
    return html + '<p class="sm">Worked out after the deal with every card visible (double dummy), so a lead that works only because of where the cards lie shows up as best. No player sees this during play.</p></div>';
  }
  // A chart of declarer's tricks with perfect play through the deal, and the cards that changed it.
  function turningHtml(rec, g) {
    const c = rec.check;
    if (!c) return "";
    let html = '<div class="panel"><h3>Turning points</h3>';
    if (!c.path) return html + '<p>Check the play again to see how the outcome moved card by card.</p><button class="btn" data-act="check-play" data-rec="' + esc(rec.id) + '"' + (ui.job ? " disabled" : "") + ">Check again</button></div>";
    const k = g.contract, need = k.level + 6, decl = seatWho(k.declarer);
    const lead0 = rec.leads ? Math.min(...rec.leads.filter(x => x.tricks !== null).map(x => x.tricks)) : rec.table ? rec.table[k.strain][k.declarer] : null;
    const pts = [lead0 !== null && isFinite(lead0) ? lead0 : null].concat(c.path);
    const vals = pts.filter(v => v !== null);
    if (!vals.length) return html + "<p>The solver could not work out enough of this deal.</p></div>";
    const lo = Math.max(0, Math.min(need, ...vals) - 1), hi = Math.min(13, Math.max(need, ...vals) + 1);
    const W = 320, H = 130, X = i => 22 + (i / Math.max(1, pts.length - 1)) * (W - 30), Y = v => 10 + (hi - v) / Math.max(1, hi - lo) * (H - 30);
    let d = "", prev = null;
    pts.forEach((v, i) => { if (v === null) return; d += prev === null ? "M" + X(i).toFixed(1) + " " + Y(v).toFixed(1) : " H" + X(i).toFixed(1) + " V" + Y(v).toFixed(1); prev = v; });
    const costly = (c.costly || []).map(x => Object.assign({ i: x.i !== undefined ? x.i : g.tricks.flatMap(t => t.cards).findIndex(p => p.card === x.card) }, x));
    let svg = '<svg class="tp" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Declarer\'s tricks with perfect play through the deal">';
    for (let v = lo; v <= hi; v++) svg += '<text x="14" y="' + (Y(v) + 3.5).toFixed(1) + '" class="ax" text-anchor="end">' + v + "</text>";
    svg += '<line x1="20" x2="' + (W - 6) + '" y1="' + Y(need).toFixed(1) + '" y2="' + Y(need).toFixed(1) + '" class="need"/><text x="' + (W - 8) + '" y="' + (Y(need) - 3).toFixed(1) + '" class="ax" text-anchor="end">needed</text>';
    for (let t = 1; t <= 13; t++) { const i = Math.min(pts.length - 1, (t - 1) * 4 + 1); if (t % 2 || t === 13) svg += '<text x="' + X(i).toFixed(1) + '" y="' + (H - 4) + '" class="ax" text-anchor="middle">' + t + "</text>"; }
    svg += '<path d="' + d + '" class="ln"/>';
    costly.forEach(x => { const v = pts[x.i + 1]; if (v !== null && v !== undefined) svg += '<circle cx="' + X(x.i + 1).toFixed(1) + '" cy="' + Y(v).toFixed(1) + '" r="4" class="' + (sideOf(x.seat) === 0 ? "us" : "them") + '"/>'; });
    svg += "</svg>";
    html += "<p>Declarer's (" + decl + ") tricks with perfect play from each point on, before the opening lead and after every card. Dots: a card that gave away a trick (green your side, red East-West). Along the bottom: trick numbers.</p>" + svg;
    if (!costly.length) html += "<p>No card changed the outcome: the deal went the way perfect play says.</p>";
    else html += '<table class="list">' + costly.map(x => {
      const before = (() => { for (let j = x.i; j >= 0; j--) if (pts[j] !== null) return pts[j]; return null; })(), after = pts[x.i + 1];
      return "<tr><td>Trick " + x.trick + " · " + seatWho(x.seat) + " played " + cardTxt(x.card) + '<span class="sm">' + (before !== null && after !== null ? "Declarer's tricks went from " + before + " to " + after + ". " : "") + cardTxt(x.bestCard) + " would have kept " + x.cost + " more for " + (sideOf(x.seat) === 0 ? "your side" : "East-West") + '.</span></td><td><button class="btn sm" data-act="replay-at" data-rec="' + esc(rec.id) + '" data-t="' + x.trick + '">Replay</button></td></tr>';
    }).join("") + "</table>";
    return html + "</div>";
  }

  // ---------- Checking a finished deal with all four hands (runs in the worker) ----------
  const STRAIN_TXT = ["♣", "♦", "♥", "♠", "NT"];
  function startJob(rec, kind) {
    if (ui.job) return;
    const g = Game.fromRecord(rec);
    ui.job = { id: rec.id, kind, done: 0, total: kind === "check" ? 52 : kind === "leads" ? 13 : 20 };
    renderAnalyze();
    const onProgress = (done, total) => {
      if (!ui.job) return;
      ui.job.done = done; ui.job.total = total;
      const bar = document.getElementById("jobBar"), txt = document.getElementById("jobTxt");
      if (bar) bar.style.width = Math.round(100 * done / total) + "%";
      if (txt) txt.textContent = jobText();
    };
    const job = kind === "check" ? { type: "check", rec: { mode: rec.mode, dealNo: rec.dealNo, seed: rec.seed, deal: rec.deal, dealer: rec.dealer, vul: rec.vul, calls: rec.calls, tricks: rec.tricks } } :
      kind === "leads" ? { type: "leads", hands0: g.hands0, trump: g.contract.strain, declarer: g.contract.declarer } : { type: "table", hands0: g.hands0 };
    brain.ask(job, onProgress).then(res => {
      if (kind === "check") rec.check = { sides: res.sides, afterLead: res.afterLead, declTricks: res.declTricks, unchecked: res.unchecked, path: res.cards.map(c => c.declAfter === undefined ? null : c.declAfter),
        costly: res.cards.map((c, i) => Object.assign({ i }, c)).filter(c => c.cost > 0).map(c => ({ i: c.i, trick: c.trick, seat: c.seat, card: c.card, cost: c.cost, bestCard: c.bestCard })) };
      else if (kind === "leads") rec.leads = res;
      else rec.table = res;
      write(KEY_HIST, hist);
    }).catch(() => { ui.jobError = "The check could not finish on this device."; }).then(() => {
      ui.job = null;
      if (ui.tab === "Analyze") renderAnalyze();
    });
  }
  function jobText() {
    const j = ui.job;
    return j.kind === "check" ? "Checking card " + Math.min(j.done + 1, j.total) + " of " + j.total + "…" : j.kind === "leads" ? "Trying lead " + Math.min(j.done + 1, j.total) + " of " + j.total + " (cards of equal value are tried once)…" : "Working out contract " + Math.min(j.done + 1, j.total) + " of " + j.total + "…";
  }
  function jobProgressHtml() {
    return '<div class="jobp"><div class="bar"><i id="jobBar" style="width:' + Math.round(100 * ui.job.done / ui.job.total) + '%"></i></div><p id="jobTxt">' + jobText() + "</p></div>";
  }
  function checkHtml(rec, g) {
    const busy = ui.job && ui.job.id === rec.id;
    const other = !!ui.job;   // one check at a time
    const k = g.contract;
    let html = '<div class="panel"><h3>Check with all four hands</h3>';
    const note = '<p class="sm">Worked out after the deal with every card visible (double dummy). The computer players never see hidden cards while they play, so some "mistakes" here were sensible guesses at the time.</p>';
    // card by card
    if (rec.check) {
      const c = rec.check, decl = seatWho(k.declarer);
      html += "<p>" + (c.afterLead !== null ? "After the opening lead, perfect play by everyone gives declarer (" + decl + ") <b>" + c.afterLead + "</b> tricks. " : "") + "Declarer took <b>" + c.declTricks + "</b>.</p>";
      const sideTxt = (i, name) => { const x = c.sides[i]; return "<li><b>" + name + ":</b> " + (x.errs ? x.errs + " of " + x.cards + " cards gave away " + x.cost + " trick" + (x.cost > 1 ? "s" : "") : "no card gave away a trick (" + x.cards + " checked)") + "</li>"; };
      html += '<ul class="chk">' + sideTxt(0, "Your side") + sideTxt(1, "East-West") + "</ul>";
      if (c.costly.length) html += '<table class="list">' + c.costly.map(x => "<tr><td>Trick " + x.trick + " · " + seatWho(x.seat) + " " + (x.seat === 2 ? "played " : "played ") + cardTxt(x.card) + '<span class="sm">' + cardTxt(x.bestCard) + " would have kept " + x.cost + " more trick" + (x.cost > 1 ? "s" : "") + " for " + (sideOf(x.seat) === 0 ? "your side" : "East-West") + "</span></td><td>−" + x.cost + "</td></tr>").join("") + "</table>";
      if (c.unchecked) html += '<p class="sm">' + c.unchecked + " position" + (c.unchecked > 1 ? "s were" : " was") + " too big to work out in time and " + (c.unchecked > 1 ? "are" : "is") + " left out.</p>";
    } else if (busy && ui.job.kind === "check") html += jobProgressHtml();
    else html += "<p>See which cards gave away tricks, by either side, against perfect play.</p>" + '<button class="btn main" data-act="check-play" data-rec="' + esc(rec.id) + '"' + (other ? " disabled" : "") + ">Check the play</button>";
    // makeable contracts
    html += '<h3 style="margin-top:14px">What each side could make</h3>';
    if (rec.table) {
      const T = rec.table;
      html += '<table class="dd"><tr><th></th>' + [4, 3, 2, 1, 0].map(st => '<th class="s' + st + '">' + STRAIN_TXT[st] + "</th>").join("") + "</tr>" +
        [0, 2, 1, 3].map(d => "<tr><th>" + SEAT_NAME[d] + "</th>" + [4, 3, 2, 1, 0].map(st => { const t = T[st][d]; return '<td class="' + (t !== null && t >= 7 ? "mk" : "") + '">' + (t === null ? "?" : t) + "</td>"; }).join("") + "</tr>").join("") + "</table>";
      const best = window.BridgeAnalysis.bestContracts(T);
      const bc = (b, side) => b ? "<b>" + b.level + STRAIN_TXT[b.strain] + "</b> by " + SEAT_NAME[b.declarer] : "nothing (fewer than 7 tricks in every strain)";
      html += '<p class="sm">Tricks each player takes as declarer with the best opening lead and perfect play. Highest makeable contract: North-South ' + bc(best[0]) + "; East-West " + bc(best[1]) + ".</p>";
    } else if (busy && ui.job.kind === "table") html += jobProgressHtml();
    else html += '<p>Tricks each player could take as declarer in every strain. Takes 20 searches: a few seconds on a computer, up to a minute or two on a phone. You can keep using the app meanwhile.</p><button class="btn" data-act="make-table" data-rec="' + esc(rec.id) + '"' + (other ? " disabled" : "") + ">Work out makeable contracts</button>";
    if (ui.jobError) html += '<p class="sm">' + esc(ui.jobError) + "</p>";
    return html + note + "</div>";
  }

  function pbnButtonsHtml(rec) {
    return '<div class="panel"><h3>This deal elsewhere</h3><p>Save it in PBN, the format other bridge programs read, or set it up again in the deal editor.</p><div class="btns"><button class="btn" data-act="pbn-save" data-rec="' + esc(rec.id) + '">Save as PBN file</button><button class="btn" data-act="pbn-copy" data-rec="' + esc(rec.id) + '">Copy as PBN</button><button class="btn wide" data-act="edit-rec" data-rec="' + esc(rec.id) + '">Open in the deal editor</button></div></div>';
  }

  // ---------- Analyze ----------
  function renderAnalyze() {
    const el = $("viewAnalyze");
    const rec = ui.analyzeId && hist.find(h => h.id === ui.analyzeId);
    if (!rec) {
      ui.analyzeId = null;
      let html = '<h2>Analyze</h2><p class="lead">Your last ' + (hist.length || "") + " finished deals. Open one to see all four hands, the bidding and every trick, or to replay it from any trick.</p>";
      html += '<div class="btns anbtns"><button class="btn" data-act="pbn-import">Open a PBN file</button>' + (hist.length ? '<button class="btn" data-act="pbn-save-all">Save all as PBN</button>' : "") + "</div>";
      if (!hist.length) html += '<div class="panel"><p>No finished deals yet. Play one and it shows up here.</p><button class="btn main" data-tab="Play">Go to the table</button></div>';
      else html += '<div class="panel"><table class="list">' + hist.map(h => {
        const k = h.contract;
        const res = !k ? "Passed out" : contractWords(k) + " by " + seatShort(k.declarer) + (h.result.biddingOnly ? ", not played" : ", " + h.result.declTricks + " tricks");
        const d = new Date(h.t);
        return '<tr class="go" data-rec="' + esc(h.id) + '"><td>' + (h.mode === "rubber" ? "Rubber deal " + h.dealNo : h.mode === "duplicate" ? "Board " + h.dealNo : h.mode === "daily" && h.daily ? "Deal of the day · " + DA.shortDate(h.daily) : h.mode === "custom" ? esc(h.title || "Your deal") + " · board " + h.dealNo : Game.MODES[h.mode].label) + '<span class="sm">' + res + " · " + d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) + " " + d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) + "</span></td><td>" + (h.mode === "bidding" && h.feedback ? h.feedback.filter(f => f.match).length + "/" + h.feedback.length + " calls" : signed(h.result.nsScore)) + " ›</td></tr>";
      }).join("") + "</table></div>";
      el.innerHTML = html;
      return;
    }
    let g;
    try { g = Game.fromRecord(rec); } catch (e) { ui.analyzeId = null; return renderAnalyze(); }
    const k = g.contract;
    let html = '<div class="backbar"><button data-act="analyze-list">← All deals</button></div><h2>' + esc(modeTitle(Object.assign({}, g, { mode: rec.mode })).replace(" · not scored", "").replace(" · not in your totals", "")) + "</h2>";
    const played = k && !rec.result.biddingOnly;
    html += '<div class="panel"><h3>' + (!k ? "Passed out" : contractWords(k) + " by " + seatWho(k.declarer) + ": " + (!played ? "not played" : rec.result.made ? "made" + (rec.result.declTricks > k.level + 6 ? " +" + (rec.result.declTricks - k.level - 6) : "") : "down " + (k.level + 6 - rec.result.declTricks))) + "</h3>" +
      (played ? "<p>Score for your side: <b>" + signed(rec.result.nsScore) + "</b>" + (rec.mode === "rubber" ? " (rubber points)" : rec.mode === "duplicate" ? "" : " (practice, not in your total)") + ".</p>" : "") + compassHtml(g) + "</div>";
    html += '<div class="panel"><h3>The bidding</h3>' + auctionHtml(g, { sel: ui.sheetCall }) + '<div class="meaning">' + (ui.sheetCall >= 0 && ui.sheetCall < g.calls.length ? meaningHtml(g, ui.sheetCall) : "Tap any call to see what it shows.") + "</div>";
    if (rec.feedback) html += '<h3 style="margin-top:10px">Your calls against the system</h3>' + rec.feedback.map(f => '<div class="fb">' + (f.match ? '<span class="ok">✓</span> ' + callHtml(f.mine) : '<span class="no">✗</span> You ' + callHtml(f.mine) + ", system " + callHtml(f.sys)) + ' <span style="color:var(--text-2)">— ' + suitsHtml(f.why) + "</span></div>").join("");
    html += "</div>";
    if (g.tricks.length) {
      html += '<div class="panel"><h3>The play</h3>' + playTableHtml(g, rec.check) + "</div>";
      html += checkHtml(rec, g);
      html += turningHtml(rec, g);
      html += leadsHtml(rec, g);
      if (rec.result.lines && rec.result.lines.length && rec.mode !== "rubber") html += '<div class="panel"><h3>The score</h3><table class="sum">' + rec.result.lines.map(([l, v]) => "<tr><td>" + esc(l) + "</td><td>" + v + "</td></tr>").join("") + "</table></div>";
      if (rec.mode === "rubber" && rec.result.rubber) html += '<div class="panel"><h3>The score</h3><table class="sum">' + rec.result.rubber.lines.map(l => "<tr><td>" + esc(l.label) + ' <span class="who">· ' + (l.side === 0 ? "you" : "them") + "</span></td><td>" + l.pts + "</td></tr>").join("") + "</table></div>";
      if (FIELD_MODES.includes(rec.mode)) html += fieldHtml(rec, rec.result.nsScore || 0, resultWords(k, rec.result.declTricks));
      html += mathHtml(g);
      const opts = Array.from({ length: g.tricks.length }, (_, i) => '<option value="' + (i + 1) + '"' + (ui.replayFrom === i + 1 ? " selected" : "") + ">Trick " + (i + 1) + "</option>").join("");
      html += pbnButtonsHtml(rec);
      html += '<div class="panel"><h3>Replay</h3><p>Try other cards from any point. Replays never change your stats or this result.</p>' +
        '<div class="btns"><select id="replaySel" class="btn" aria-label="Replay from trick">' + opts + '</select><button class="btn main" data-act="replay-from" data-rec="' + esc(rec.id) + '">Replay from there</button>' +
        '<button class="btn wide" data-act="replay-all" data-rec="' + esc(rec.id) + '">Play the whole deal again, bidding included</button></div></div>';
    } else {
      if (FIELD_MODES.includes(rec.mode) && !k) html += fieldHtml(rec, 0, "Passed out");
      if (k && !played) html += leadsHtml(rec, g);
      html += pbnButtonsHtml(rec);
      html += '<div class="panel"><button class="btn main" data-act="replay-all" data-rec="' + esc(rec.id) + '" style="width:100%">Play this deal again</button></div>';
    }
    el.innerHTML = html;
  }

  // ---------- Profile ----------
  function renderProfile() {
    const pct = (a, b) => b ? Math.round((100 * a) / b) + "%" : "–";
    const avg = stats.dupDeals ? Math.round(stats.total / stats.dupDeals) : 0;
    let html = '<h2>Profile</h2><div class="statgrid">' +
      tile(stats.deals + stats.practiceDeals, "Deals played (" + stats.practiceDeals + " practice)") +
      tile(signed(stats.total), "Duplicate total · " + signed(avg) + " a deal") +
      tile(pct(stats.made, stats.declared), "Contracts made when your side declared (" + stats.made + " of " + stats.declared + ")") +
      tile(pct(stats.beaten, stats.defended), "Contracts beaten when you defended (" + stats.beaten + " of " + stats.defended + ")") +
      tile(pct(stats.bidMatched, stats.bidAsked), "Bidding practice: calls matching the system (" + stats.bidMatched + " of " + stats.bidAsked + ")") +
      tile(stats.rubbersWon + " / " + stats.rubbers, "Rubbers won / played") +
      tile(stats.best === null ? "–" : signed(stats.best), "Best duplicate deal") +
      tile(AC.MODULES.filter(m => AC.status(prog, m.key).mastered).length + " / " + AC.MODULES.length, "Academy modules mastered") +
      tile(PZ.summary(prog).solved + " / " + PZ.LIST.length, "Double-dummy puzzles solved (" + PZ.summary(prog).clean + " with no hint)") +
      (() => { const st = DA.streak(prog, DA.dateKey()); return tile(st.current, "Daily streak, days in a row (best " + st.best + ")"); })() +
      tile(stats.fieldDeals ? Math.round(stats.fieldPct / stats.fieldDeals) + "%" : "–", "Against the computer tables: average matchpoints" + (stats.fieldDeals ? ", " + signed(Math.round(10 * stats.fieldImps / stats.fieldDeals) / 10) + " IMPs a deal, " + stats.fieldDeals + " deal" + (stats.fieldDeals === 1 ? "" : "s") : "")) + "</div>";
    html += '<div class="panel"><h3>Skills</h3><p class="sm">From your Academy lessons, exercises and mastery checks. Tap a skill to work on it.</p>' + AC.MODULES.map((m, i) => { const st = AC.status(prog, m.key); return '<button class="skillrow" data-mod="' + i + '"><span><b>' + esc(m.skill) + "</b>" + (st.mastered ? ' <span class="badge">Mastered</span>' : "") + '<span class="acst">' + esc(stLine(st)) + '</span></span><span class="acbar" aria-hidden="true"><i style="width:' + st.bar + '%"></i></span></button>'; }).join("") +
      (() => { const sm = PZ.summary(prog); return '<button class="skillrow" data-ac="sec:puzzles"><span><b>Card-play puzzles</b><span class="acst">' + PZ.TIERS.map((T, i) => T.t + " " + sm.tiers[i].solved + "/" + sm.tiers[i].total).join(" · ") + (sm.solved ? " · " + sm.clean + " clean" : "") + '</span></span><span class="acbar" aria-hidden="true"><i style="width:' + Math.round(100 * sm.solved / sm.total) + '%"></i></span></button>'; })() + "</div>";
    html += '<div class="panel"><h3>What to practise next</h3>' + adviceHtml() + "</div>";
    html += '<div class="panel"><h3>Recent deals</h3>';
    if (!hist.length) html += "<p>No deals finished yet.</p>";
    else html += '<table class="list">' + hist.slice(0, 5).map(h => '<tr class="go" data-rec="' + esc(h.id) + '"><td>' + (h.contract ? contractWords(h.contract) + " by " + seatShort(h.contract.declarer) : "Passed out") + '<span class="sm">' + (h.mode === "duplicate" ? "Board " + h.dealNo : Game.MODES[h.mode].label) + "</span></td><td>" + (h.result.biddingOnly ? "bidding" : signed(h.result.nsScore)) + " ›</td></tr>").join("") + "</table>";
    html += "</div>";
    if (rubbers.length || stats.rubbers) html += '<div class="panel"><h3>Rubber history</h3>' + rubberListHtml() + "</div>";
    html += '<div class="panel"><h3>Your data</h3><p>Everything stays on this device: no account, no tracking. You can save a copy or delete it all.</p><div class="btns"><button class="btn" data-act="export">Save a copy</button><button class="btn danger" data-act="wipe">Delete all my data</button></div></div>';
    html += '<button class="btn" data-act="settings" style="width:100%">Settings</button>';
    html += '<p class="foot">' + esc(CFG.name) + " · Version " + CFG.version + ' · <a href="../">All apps</a> · <a href="' + CFG.sourceUrl + '">Source code</a></p>';
    $("viewProfile").innerHTML = html;
    function tile(n, l) { return '<div class="stat"><div class="n">' + n + '</div><div class="l">' + esc(l) + "</div></div>"; }
  }
  function adviceHtml() {
    // only from your own results, and only once there is enough to go on
    const areas = [];
    if (stats.declared >= 5) areas.push({ k: "declarer", r: stats.made / stats.declared, t: "Declarer play: you made " + Math.round(100 * stats.made / stats.declared) + "% of your contracts." });
    if (stats.defended >= 5) areas.push({ k: "defence", r: stats.beaten / stats.defended, t: "Defence: you beat " + Math.round(100 * stats.beaten / stats.defended) + "% of their contracts." });
    if (stats.bidAsked >= 10) areas.push({ k: "bidding", r: stats.bidMatched / stats.bidAsked, t: "Bidding: " + Math.round(100 * stats.bidMatched / stats.bidAsked) + "% of your practice calls matched the system." });
    if (areas.length < 2) return "<p>Play a few more deals (5 as declarer, 5 on defence, or 10 practice calls) and this will suggest what to work on, from your own results.</p>";
    areas.sort((a, b) => a.r - b.r);
    const weak = areas[0], strong = areas[areas.length - 1];
    return "<p><b>Strongest:</b> " + esc(strong.t) + "</p><p><b>To work on:</b> " + esc(weak.t) + '</p><button class="btn main" data-practice="' + weak.k + '" style="width:100%">Practise ' + (weak.k === "defence" ? "defence" : weak.k) + "</button>";
  }
  function exportData() {
    const data = { app: CFG.name, version: CFG.version, saved: new Date().toISOString() };
    for (const k of ALL_KEYS) data[k] = read(k);
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "bridge-master-data.json";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  let wipeArmed = 0;
  function wipe(btn) {
    const now = Date.now();
    if (now - wipeArmed > 4000) { wipeArmed = now; btn.textContent = "Tap again to delete"; setTimeout(() => { if (btn.isConnected) btn.textContent = "Delete all my data"; }, 4000); return; }
    for (const k of ALL_KEYS) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
    location.replace(location.pathname);
  }

  // ---------- Settings ----------
  const COACH_TEXT = [
    ["quick", "Quick", "The suggested bid or card and the reason."],
    ["detailed", "Detailed", "Adds the counting: points, shape, losers and what partner has shown; sure tricks, tricks still needed and partner's signals."],
    ["expert", "Expert analysis", "Adds what every player has shown and, in the play, every card you could play tried against many layouts of the hidden cards (takes a few seconds)."]
  ];
  function convCount() { return B.CONVENTIONS.filter(c => settings.conv && settings.conv[c.key]).length; }
  function renderConvCard() {
    const on = k => !!(settings.conv && settings.conv[k]);
    let html = '<div class="backbar"><button data-act="conv-back">← Settings</button></div><h2>Convention card</h2>';
    html += '<div class="panel"><p>Everyone at the table bids with this card: you, your partner and the opponents. Changes apply from the next deal. A deal keeps the card it was dealt with, and Analyze explains each deal with its own card.</p>' +
      (G && G.phase !== "done" && JSON.stringify(Game.cardOf(settings.conv)) !== JSON.stringify(G.conv || {}) ? '<p class="d"><b>The deal you are playing</b> still uses its own card; your changes start with the next deal.</p>' : "") +
      '<div class="btns"><button class="btn" data-act="conv-all">Use all</button><button class="btn" data-act="conv-none">Basic system only</button></div></div>';
    html += '<div class="panel"><h3>The basic system (always on)</h3><ul class="sys">' +
      ["Five-card majors; 1♦ shows four or more diamonds, 1♣ three or more clubs", "1NT 15 to 17 balanced; 2NT 20 or 21", "Strong 2♣ (2♦ waiting); weak two-bids; preempts at the 3 and 4 levels",
        "Over 1NT and 2NT: Stayman and Jacoby transfers; 4NT invites slam", "Raises: simple (6–10), limit (11–12); new suit at the 2 level 11 or more",
        "Overcalls, 1NT overcall 15–18, takeout doubles, negative doubles", "Defence (computer players): standard signals. On partner's lead a high spot card asks for the suit and the lowest says no; when declarer leads a suit, high then low shows an even number"]
        .map(t => "<li>" + suitsHtml(t) + "</li>").join("") + "</ul></div>";
    const groups = [];
    for (const c of B.CONVENTIONS) if (!groups.includes(c.group)) groups.push(c.group);
    for (const gname of groups) {
      html += '<div class="panel"><h3>' + esc(gname) + "</h3>" + B.CONVENTIONS.filter(c => c.group === gname).map(c =>
        '<div class="row-set"><div><div class="t">' + esc(c.name) + '</div><div class="d">' + suitsHtml(c.text) + '</div></div><label class="switch"><input type="checkbox" data-conv="' + c.key + '"' + (on(c.key) ? " checked" : "") + ' aria-label="' + esc(c.name) + '"><span></span></label></div>').join("") + "</div>";
    }
    html += '<p class="foot">' + convCount() + " of " + B.CONVENTIONS.length + " conventions on</p>";
    $("viewSettings").innerHTML = html;
  }
  function setConv(next) {
    settings.conv = Game.cardOf(next) || {};
    saveSettings();
    renderConvCard();
  }
  function renderSettings() {
    if (ui.settingsPage === "conv") return renderConvCard();
    const sw = (key, t, d) => '<div class="row-set"><div><div class="t">' + t + '</div><div class="d">' + d + '</div></div><label class="switch"><input type="checkbox" data-set="' + key + '"' + (settings[key] ? " checked" : "") + ' aria-label="' + esc(t) + '"><span></span></label></div>';
    const seg = (key, t, d, opts) => '<div class="row-set' + (opts.length > 2 ? " stack" : "") + '"><div><div class="t">' + t + "</div>" + (d ? '<div class="d">' + d + "</div>" : "") + '</div><div class="seg" role="group" aria-label="' + esc(t) + '">' + opts.map(([v, l]) => '<button data-seg="' + key + ":" + v + '" class="' + (settings[key] === v ? "on" : "") + '">' + l + "</button>").join("") + "</div></div>";
    const themes = [["green", "Green felt", "#246b50", "#103c30"], ["blue", "Midnight blue", "#2a4470", "#0f1c33"], ["burgundy", "Burgundy", "#7a2638", "#3a0f1a"], ["light", "Minimal", "#eef5f0", "#dcebe2"]];
    let html = '<div class="backbar"><button data-act="settings-back">← Back</button></div><h2>Settings</h2>';
    html += '<div class="panel"><h3>Game</h3>' +
      seg("scoring", "Scoring", "Changes from the next deal.", [["duplicate", "Duplicate"], ["rubber", "Rubber"]]) +
      sw("skipBidding", "Skip the bidding", "The computer bids for all four players, you included, and you go straight to the cards.") +
      sw("hints", "Hint button", "Hints explain the suggested bid or card in plain words.") +
      (settings.hints ? '<div class="row-set stack"><div><div class="t">Coach</div><div class="d">How much the Hint explains.</div></div><div class="choices" role="radiogroup" aria-label="Coach">' + COACH_TEXT.map(([v, l, d]) => '<button role="radio" aria-checked="' + (settings.coach === v) + '" class="choice' + (settings.coach === v ? " on" : "") + '" data-seg="coach:' + v + '"><b>' + l + "</b><span>" + d + "</span></button>").join("") + "</div></div>" : "") +
      sw("showPoints", "Count my points", "Shows your high-card points next to your name.") +
      sw("fast", "Faster computer play", "Shorter pauses between the computer's bids and cards.") +
      sw("confirmPlay", "Tap twice to play a card", "The first tap lifts the card, the second plays it. Dragging a card up to the table always plays it.") + "</div>";
    const LEVEL_TEXT = [
      ["beginner", "Beginner", "Simple rules, and a slip now and then, like a new player."],
      ["intermediate", "Intermediate", "Simple rules, an occasional slip; they think the last four tricks through."],
      ["advanced", "Advanced", "Good rules; in the last six or seven tricks they test every card against many possible layouts of the hidden cards."],
      ["expert", "Expert", "As Advanced, but the search starts eight or nine tricks from the end and they think longer."],
      ["adaptive", "Adaptive", "Starts at Intermediate; one level up after you win 3 of your last 4 deals, one down after you lose 3 of 4." + (settings.level === "adaptive" ? " Now: <b>" + levelLabel(effectiveLevel()) + "</b>." : "")]
    ];
    html += '<div class="panel"><h3>Computer players</h3><p class="d">How well East and West play. Your partner never plays below Advanced. At every level a computer player sees only the cards a player in its seat would see, and the bidding is the same.</p>' +
      '<div class="choices" role="radiogroup" aria-label="Computer level">' + LEVEL_TEXT.map(([v, l, d]) => '<button role="radio" aria-checked="' + (settings.level === v) + '" class="choice' + (settings.level === v ? " on" : "") + '" data-seg="level:' + v + '"><b>' + l + "</b><span>" + d + "</span></button>").join("") + "</div></div>";
    html += '<div class="panel"><h3>Bidding</h3><button class="row-set go" data-act="conv-card"><div><div class="t">Convention card</div><div class="d">' + convCount() + " of " + B.CONVENTIONS.length + ' conventions on: Jacoby 2NT, splinters, Texas, Gerber, Roman Key Card Blackwood, Michaels, Unusual 2NT. Used by every player.</div></div><span class="chev" aria-hidden="true">›</span></button></div>';
    html += '<div class="panel"><h3>Table and cards</h3><div class="row-set stack"><div><div class="t">Table</div></div><div class="swatches">' +
      themes.map(([v, l, a, b]) => '<button class="sw' + (settings.theme === v ? " on" : "") + '" data-seg="theme:' + v + '"><i style="background:radial-gradient(' + a + "," + b + ')"></i>' + l + "</button>").join("") + "</div></div>" +
      seg("appearance", "Pages", "Light or dark lessons, stats and menus. Auto follows your phone.", [["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]]) +
      seg("cardSize", "Card size", "Bigger cards are easier to read; with many cards they go in two rows.", [["normal", "Normal"], ["large", "Large"], ["xl", "Extra large"]]) +
      sw("fourColour", "Four-colour suits", "Clubs green and diamonds orange, so the four suits never look alike. Off: classic red and black.") +
      sw("leftHanded", "Left-handed layout", "Card corners on the right, and the buttons in mirror order.") +
      seg("suitOrder", "Suit order", "", [["alternate", "♠ ♥ ♣ ♦"], ["bridge", "♠ ♥ ♦ ♣"]]) +
      seg("rankOrder", "Card order", "", [["high", "High to low"], ["low", "Low to high"]]) +
      sw("trumpsLeft", "Trumps on the left", "During the play, the trump suit comes first in your hand.") + "</div>";
    const speakRow = !canSpeak ? "" : pickVoice()
      ? sw("speak", "Read bids and cards aloud", "Says each bid, card, trick and result with your device's own voice. The computer waits until it has finished speaking.")
      : '<div class="row-set"><div><div class="t">Read bids and cards aloud</div><div class="d">This device has no speech voice that works offline, so this stays off. A screen reader (VoiceOver, TalkBack) reads the same words.</div></div><label class="switch"><input type="checkbox" disabled aria-label="Read bids and cards aloud"><span></span></label></div>';
    html += '<div class="panel"><h3>Accessibility</h3>' +
      seg("textSize", "Text size", "Bigger text on the lessons, menus, results, tips and the bidding box. Card size is under Table and cards.", [["normal", "Normal"], ["large", "Large"], ["xl", "Extra large"]]) +
      seg("contrast", "Contrast", "High makes text and borders stronger. Auto follows your phone's Increase contrast setting.", [["auto", "Auto"], ["normal", "Normal"], ["high", "High"]]) +
      speakRow + "</div>";
    html += '<div class="panel"><h3>Sound and motion</h3>' +
      sw("sounds", "Sounds", "A soft click for each card and a chime for each trick.") +
      ("vibrate" in navigator ? sw("vibrate", "Vibration", "A short buzz when a card is played (Android).") : "") +
      seg("motion", "Animation", "Less turns off the dealing and card movements.", [["auto", "Auto"], ["less", "Less"]]) + "</div>";
    html += '<div class="panel"><h3>The app</h3>' + (installEvt ? '<button class="btn main" data-act="install" style="width:100%;margin-bottom:8px">Install the app</button>' : "") +
      "<p>On a phone you can add this page to your home screen from the browser's Share or menu button. It then opens like an app and works offline.</p>" +
      '<p>Part of the apps from the ICERM workshop "AI-assisted coding for Mathematical Exploration". <a href="../">All apps</a> · <a href="privacy.html">Privacy policy</a> · <a href="' + CFG.sourceUrl + '">Source code</a></p></div>';
    html += '<p class="foot">' + esc(CFG.name) + " · Version " + CFG.version + "</p>";
    $("viewSettings").innerHTML = html;
  }
  function setSetting(key, value) {
    settings[key] = value;
    saveSettings();
    applyLook();
    if (key === "level" || key === "coach") { renderSettings(); render(); }
    if (key === "hints") renderSettings();
    if (key === "speak") { if (value) speak("Read aloud is on."); else if (canSpeak) speechSynthesis.cancel(); }
    if (key === "skipBidding" && G.phase === "bid") step();
  }

  // ---------- Look: theme, dark pages, card size, hand, motion ----------
  const mqDark = window.matchMedia ? matchMedia("(prefers-color-scheme: dark)") : null;
  const mqCalm = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  const mqMore = window.matchMedia ? matchMedia("(prefers-contrast: more)") : null;
  function applyLook() {
    const b = document.body.classList;
    for (const t of ["green", "blue", "burgundy", "light"]) b.toggle("theme-" + t, settings.theme === t);
    b.toggle("dark", settings.appearance === "dark" || (settings.appearance === "auto" && !!mqDark && mqDark.matches));
    b.toggle("two-colour", !settings.fourColour);
    b.toggle("size-large", settings.cardSize === "large");
    b.toggle("size-xl", settings.cardSize === "xl");
    b.toggle("lefty", settings.leftHanded);
    b.toggle("calm", settings.motion === "less" || (settings.motion === "auto" && !!mqCalm && mqCalm.matches));
    b.toggle("text-large", settings.textSize === "large");
    b.toggle("text-xl", settings.textSize === "xl");
    b.toggle("contrast", settings.contrast === "high" || (settings.contrast === "auto" && !!mqMore && mqMore.matches));
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = getComputedStyle(document.body).getPropertyValue("--chrome").trim() || "#103c30";
    if (ui.tab === "Settings") renderSettings();
    if (ui.tab === "Play" && G) render();
  }
  if (mqDark && mqDark.addEventListener) mqDark.addEventListener("change", applyLook);
  if (mqCalm && mqCalm.addEventListener) mqCalm.addEventListener("change", applyLook);
  if (mqMore && mqMore.addEventListener) mqMore.addEventListener("change", applyLook);

  // ---------- Read aloud: the device's own speech voices ----------
  // Only voices that run on the device (localService), so no words are sent to an online speech service.
  const canSpeak = typeof window.speechSynthesis !== "undefined" && typeof window.SpeechSynthesisUtterance === "function";
  let voice = null;
  function pickVoice() {
    if (!canSpeak) return null;
    let vs = [];
    try { vs = speechSynthesis.getVoices().filter(v => v.localService); } catch (e) { vs = []; }
    const lang = (navigator.language || "en").toLowerCase(), same = v => v.lang.toLowerCase() === lang, en = v => /^en/i.test(v.lang);
    voice = vs.find(v => same(v) && v.default) || vs.find(same) || vs.find(v => en(v) && v.default) || vs.find(en) || null;
    return voice;
  }
  if (canSpeak && speechSynthesis.addEventListener) speechSynthesis.addEventListener("voiceschanged", () => { const had = !!voice; pickVoice(); if (had !== !!voice && ui.tab === "Settings") renderSettings(); });
  function speak(text) {
    if (!settings.speak || !canSpeak || !text || (!voice && !pickVoice())) return;
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.voice = voice; u.lang = voice.lang; u.rate = 1.05;
      speechSynthesis.speak(u);
    } catch (e) { /* no speech available */ }
  }
  const speaking = () => settings.speak && canSpeak && (speechSynthesis.speaking || speechSynthesis.pending);
  // Runs fn after ms, and with Read aloud on, not before the voice has finished (so the table never runs ahead of it).
  function later(fn, ms) {
    const go = () => { if (speaking()) { ui.timer = setTimeout(go, 150); return; } fn(); };
    ui.timer = setTimeout(go, ms);
  }

  // ---------- Keyboard: focus kept across redraws ----------
  // Most taps redraw part of the page. For someone using a keyboard or switch, focus goes back to the same control.
  let keyboardUser = false, lastFocus = null, lastAnchor = null;
  document.addEventListener("keydown", e => { if (e.key === "Tab" || e.key === "Enter" || e.key === " " || /^Arrow/.test(e.key)) keyboardUser = true; }, true);
  document.addEventListener("pointerdown", () => { keyboardUser = false; }, true);
  function focusKey(el) {
    if (!el || el === document.body || !el.getAttribute) return null;
    if (el.id) return "#" + CSS.escape(el.id);
    const attrs = Array.from(el.attributes).filter(a => a.name.startsWith("data-")).map(a => "[" + a.name + '="' + CSS.escape(a.value) + '"]').join("");
    return attrs ? el.tagName.toLowerCase() + attrs : null;
  }
  // The anchor is the nearest container with an id (the bidding box area, your hand, the page): focus waits there when the
  // control itself is gone or disabled (say the bidding box while the others bid), and the next Tab carries on from it.
  document.addEventListener("focusin", e => {
    lastFocus = focusKey(e.target);
    const a = e.target.parentElement && e.target.parentElement.closest("[id]");
    lastAnchor = a ? a.id : null;
  });
  if (window.MutationObserver && window.CSS && CSS.escape) new MutationObserver(() => {
    if (!keyboardUser || !lastFocus) return;
    const a = document.activeElement;
    if (a && a !== document.body && a.isConnected) return;
    let el = (ui.sheet ? $("sheet") : document).querySelector(lastFocus);
    const gone = x => !x || x.closest("[inert]") || !x.getClientRects().length;
    if (gone(el) || el.disabled) {
      el = lastAnchor && $(lastAnchor);
      if (gone(el)) return;
      if (!el.hasAttribute("tabindex")) { el.tabIndex = -1; el.dataset.anchor = "1"; }
    }
    try { el.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }).observe(document.body, { childList: true, subtree: true });

  // ---------- Sound and vibration (made in the browser, no sound files) ----------
  let actx = null;
  function sound(kind) {
    if (!settings.sounds) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const t = actx.currentTime;
      if (kind === "card") {
        const len = 0.05, buf = actx.createBuffer(1, Math.floor(actx.sampleRate * len), actx.sampleRate), d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
        const src = actx.createBufferSource(), f = actx.createBiquadFilter(), g = actx.createGain();
        f.type = "bandpass"; f.frequency.value = 1800; g.gain.value = 0.35;
        src.buffer = buf; src.connect(f); f.connect(g); g.connect(actx.destination); src.start(t);
        return;
      }
      const notes = kind === "won" ? [660, 880] : kind === "lost" ? [520, 440] : kind === "made" ? [523, 659, 784] : [392, 330];
      notes.forEach((hz, i) => {
        const o = actx.createOscillator(), g = actx.createGain();
        o.type = "sine"; o.frequency.value = hz;
        g.gain.setValueAtTime(0.0001, t + i * 0.11); g.gain.exponentialRampToValueAtTime(0.12, t + i * 0.11 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.11 + 0.22);
        o.connect(g); g.connect(actx.destination); o.start(t + i * 0.11); o.stop(t + i * 0.11 + 0.25);
      });
    } catch (e) { /* no sound available */ }
  }
  function buzz() { if (settings.vibrate && navigator.vibrate) { try { navigator.vibrate(12); } catch (e) { /* ignore */ } } }

  // ---------- Taps ----------
  let suppressClick = 0;
  document.addEventListener("click", e => {
    if (Date.now() - suppressClick < 350) return;
    const t = e.target.closest("button, [data-act], tr[data-rec], tr[data-rub]");
    if (!t) { if (e.target.id === "cover") closeSheet(); return; }
    if (t.dataset.tab) { closeSheet(); if (t.dataset.tab === "Practice" && ui.tab === "Practice") ui.practicePage = ""; return showTab(t.dataset.tab); }
    if (t.dataset.practice) { closeSheet(); return startDeal(t.dataset.practice); }
    if (t.dataset.seg) { const [k, v] = t.dataset.seg.split(":"); setSetting(k, v); if (ui.sheet) renderSheet(); return; }
    if (t.dataset.mod !== undefined) { closeSheet(); return openModule(+t.dataset.mod); }
    if (t.dataset.ac) return acAction(t.dataset.ac);
    if (t.dataset.pz) return pzAction(t.dataset.pz);
    if (t.dataset.pzc !== undefined) return pzUserCard(+t.dataset.pzc);
    if (t.dataset.labAct) return labAction(t.dataset.labAct);
    if (t.dataset.ed) return edAction(t.dataset.ed, t);
    if (t.dataset.edc !== undefined) return edCard(+t.dataset.edc);
    if (t.dataset.pbn) return pbnAction(t.dataset.pbn);
    if (t.dataset.opt !== undefined) return acAnswer(+t.dataset.opt);
    if (t.dataset.rub !== undefined && t.tagName === "TR") { ui.sheetRub = +t.dataset.rub; return openSheet("rubber-old"); }
    if (t.dataset.rec && t.tagName === "TR") { ui.analyzeId = t.dataset.rec; ui.sheetCall = -1; ui.replayFrom = 1; showTab("Analyze"); return; }
    if (t.classList.contains("card") || t.classList.contains("r")) {
      if (t.dataset.card !== undefined && !t.closest(".trick") && !t.closest(".demo")) return userPlay(+t.dataset.card);
      return;
    }
    if (t.dataset.level) { ui.selLevel = +t.dataset.level; render(); return; }
    if (t.dataset.strain) { if (ui.selLevel) userCall({ t: "bid", level: ui.selLevel, strain: +t.dataset.strain }); return; }
    if (t.dataset.call) return userCall({ t: t.dataset.call });
    if (t.classList.contains("call") && t.dataset.i !== undefined) {
      const i = +t.dataset.i;
      if (ui.sheet === "auction") { ui.sheetCall = ui.sheetCall === i ? -1 : i; renderSheet(); return; }
      if (ui.tab === "Analyze") { ui.sheetCall = ui.sheetCall === i ? -1 : i; renderAnalyze(); return; }
      if (ui.info && ui.info.i === i) { ui.info = null; render(); return; }
      ui.info = { i, html: meaningHtml(G, i) }; ui.hint = null; render();
      return;
    }
    const act = t.dataset.act;
    switch (act) {
      case "hint": return hint();
      case "check-play": case "make-table": {
        const rec = hist.find(h => h.id === t.dataset.rec); if (!rec) return;
        ui.jobError = null;
        return startJob(rec, t.dataset.act === "check-play" ? "check" : "table");
      }
      case "undo": return undo();
      case "last": return showLastTrick();
      case "closetip": ui.info = null; ui.hint = null; return render();
      case "auction": case "score": return openSheet(act);
      case "settings": closeSheet(); ui.settingsPage = ""; return showTab("Settings");
      case "settings-back": return showTab(ui.returnTab || "Play");
      case "conv-card": ui.settingsPage = "conv"; renderSettings(); window.scrollTo(0, 0); return;
      case "conv-back": ui.settingsPage = ""; renderSettings(); window.scrollTo(0, 0); return;
      case "conv-all": return setConv(B.ALL_CONV);
      case "conv-none": return setConv({});
      case "close": return closeSheet();
      case "new": closeSheet(); return startDeal(PRACTICE.includes(G.mode) ? G.mode : normalMode());
      case "next": return newDeal();
      case "restart": closeSheet(); return restartDeal();
      case "replay": return restartDeal();
      case "go-practice": closeSheet(); ui.practicePage = ""; return showTab("Practice");
      case "leave-practice": leaveBiddingSummary(); return resumeOrNew();
      case "play-practice": G.biddingDone = true; save(); return step();
      case "analyze-last": ui.analyzeId = G.recordId || G.sourceRecord || (hist[0] && hist[0].id); ui.sheetCall = -1; return showTab("Analyze");
      case "analyze-list": ui.analyzeId = null; return renderAnalyze();
      case "replay-from": case "replay-all": {
        const rec = hist.find(h => h.id === t.dataset.rec); if (!rec) return;
        if (act === "replay-all") return replayWhole(rec);
        const n = +(($("replaySel") || {}).value || 1); ui.replayFrom = n;
        return replayFrom(rec, n);
      }
      case "export": return exportData();
      case "wipe": return wipe(t);
      case "install": return doInstall();
      case "share-deal": return shareOut(CFG.name, dealShareText(G), dealUrl(G), t);
      case "daily-deal": closeSheet(); return openDailyDeal();
      case "editor": return openEditor();
      case "pbn-import": pbnUi.games = null; return openSheet("pbn");
      case "pbn-read": return pbnRead(($("pbnText") || {}).value || "");
      case "pbn-save-all": return download("bridge-master-deals.pbn", PBN.formatAll(hist.map(recGame)));
      case "pbn-save": case "pbn-copy": case "edit-rec": case "leads": case "replay-at": {
        const rec = hist.find(h => h.id === t.dataset.rec); if (!rec) return;
        if (act === "leads") { ui.jobError = null; return startJob(rec, "leads"); }
        if (act === "replay-at") { ui.replayFrom = +t.dataset.t; return replayFrom(rec, +t.dataset.t); }
        const gm = recGame(rec);
        if (act === "pbn-save") return download("bridge-master-board-" + rec.dealNo + ".pbn", PBN.format(gm));
        if (act === "pbn-copy") return copyText(PBN.format(gm), t);
        edLoad(gm.hands0, gm.dealer, gm.vul, gm.dealNo, "Deal loaded from Analyze."); return openEditor();
      }
      case "daily-puzzle": return openDailyPuzzle();
      case "field": { const rec = t.dataset.rec && hist.find(h => h.id === t.dataset.rec); fieldJob.error = null; startField(rec || G, true); return refreshField(); }
      case "share-app": return shareOut(CFG.name, CFG.name + ": contract bridge against the computer, with lessons, double-dummy puzzles and a maths lab. Free, no ads, works offline.", appUrl(), t);
    }
  });
  document.addEventListener("change", e => {
    if (e.target.id === "pbnFile" && e.target.files && e.target.files[0]) {
      const f = e.target.files[0];
      if (f.size > 2e6) { pbnUi.games = []; pbnUi.text = ""; renderSheet(); return; }
      const r = new FileReader();
      r.onload = () => pbnRead(String(r.result || ""));
      r.readAsText(f);
      return;
    }
    const ei = e.target.dataset && e.target.dataset.edin;
    if (ei) return edInput(ei, e.target.value);
    const lk = e.target.dataset && e.target.dataset.live;
    if (lk && ac.live) { ac.live[lk] = +e.target.value; if (lk === "vul") ac.live.vul = e.target.value === "1"; renderLearn(); return; }
    const lb = e.target.dataset && e.target.dataset.lab;
    if (lb) return labChange(lb, e.target.value);
    const k = e.target.dataset && e.target.dataset.set;
    if (k) setSetting(k, e.target.checked);
    const ck = e.target.dataset && e.target.dataset.conv;
    if (ck) setConv(Object.assign({}, settings.conv, { [ck]: e.target.checked }));
  });
  $("menuBtn").addEventListener("click", () => openSheet("menu"));
  document.addEventListener("keydown", e => { if (e.key === "Escape" && ui.sheet) closeSheet(); });
  window.addEventListener("resize", () => { if (ui.tab === "Play" && !showingResult()) renderSouth(); });

  // Drag a card up onto the table to play it.
  let drag = null;
  document.addEventListener("pointerdown", e => {
    const el = e.target.closest && e.target.closest("#south .card.legal");
    if (!el || e.button > 0) return;
    drag = { el, x: e.clientX, y: e.clientY, id: e.pointerId, on: false };
  });
  document.addEventListener("pointermove", e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on && Math.hypot(dx, dy) > 10) { drag.on = true; drag.el.classList.add("dragging"); }
    if (drag.on) drag.el.style.transform = "translate(" + dx + "px," + dy + "px) scale(1.06)";
  });
  const endDrag = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    if (!d.on) return;
    suppressClick = Date.now();
    const dy = e.clientY - d.y;
    d.el.classList.remove("dragging"); d.el.style.transform = "";
    if (e.type === "pointerup" && dy < -45) userPlay(+d.el.dataset.card, true);
  };
  document.addEventListener("pointerup", endDrag);
  document.addEventListener("pointercancel", endDrag);

  // ---------- Install ----------
  let installEvt = null;
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvt = e; });
  function doInstall() { if (!installEvt) return; installEvt.prompt(); installEvt.userChoice.finally(() => { installEvt = null; if (ui.tab === "Settings") renderSettings(); }); }
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});

  // ---------- Start ----------
  document.title = CFG.name;
  applyLook();
  const startTab = (location.hash || "").slice(1);
  const qs = new URLSearchParams(location.search);
  const linked = qs.get("seed") || qs.get("h");     // h: a deal carried as cards (one you made, version 9)
  const sharedDeal = linked ? Game.parseShare(k => qs.get(k)) : null;
  if (linked) history.replaceState(null, "", location.pathname + location.hash);   // a reload must not reopen it
  if (rubber.done && !rubber.archived) archiveRubber();   // a rubber finished before version 8 kept the history
  if (sharedDeal) openSharedDeal(sharedDeal);   // ?seed=…&deal=…&dealer=…&vul=…&r=… : a deal someone shared (see Game.shareParams)
  else if (!G) startDeal(normalMode());
  else { step(); startField(G); }
  const TABS = { learn: "Learn", practice: "Practice", analyze: "Analyze", profile: "Profile", settings: "Settings", stats: "Profile" };
  // #puzzle=H3 opens a puzzle (from a shared link), also when only the hash changes in an open page
  function openFromHash() {
    const m = /^#puzzle=([EMH]\d{1,2}|D\d{4}-\d{2}-\d{2})$/.exec(location.hash);
    if (!m) return false;
    if (m[1][0] === "D") { if (!DA.validKey(m[1].slice(1))) return false; openDailyPuzzle(m[1].slice(1)); return true; }   // a puzzle of the day (version 8)
    if (!PZ.byId(m[1])) return false;
    closeSheet(); ac.sec = "puzzles"; ac.mod = -1; showTab("Learn"); openPuzzle(m[1]);
    return true;
  }
  window.addEventListener("hashchange", openFromHash);
  if (!openFromHash() && TABS[startTab]) showTab(TABS[startTab]);
  window.BridgeApp = { get state() { return G; }, newDeal, startDeal, step, settings, get rubber() { return rubber; }, get inWorker() { return brain.inWorker; }, get level() { return effectiveLevel(); }, get stats() { return stats; }, get academy() { return ac; },
    get puzzle() { return pz; }, get fieldJob() { return fieldJob; }, get fields() { return fields; }, get rubbers() { return rubbers; }, get prog() { return prog; }, startDaily, openDailyPuzzle, get editor() { return ed; }, playCustom, puzzleAnswer() { const o = pz.st && PZ.options(pz.st, pzSolver()); return o && o.goodGroups.length ? o.goodGroups[0][0] : null; } };
})();
