// Bridge: the page. You sit South; the computer plays North (your partner), East and West.
(function () {
  "use strict";
  const E = window.BridgeEngine, B = window.BridgeBidding, P = window.BridgePlay;
  const { suitOf, rankOf, partner, sideOf, SUIT_SYM, SUIT_NAME, STRAIN_SYM, RANKS, SEAT_NAME } = E;
  const $ = id => document.getElementById(id);
  const VERSION = 1;
  const KEY = "icerm-bridge-game", KEY_SET = "icerm-bridge-settings", KEY_STATS = "icerm-bridge-stats";

  // ---------- Settings and stats ----------
  const settings = Object.assign({ skipBidding: false, hints: true, fourColour: true, fast: false, showPoints: true }, read(KEY_SET) || {});
  const stats = Object.assign({ deals: 0, total: 0, declared: 0, made: 0, defended: 0, beaten: 0, best: null, history: [] }, read(KEY_STATS) || {});
  function read(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } }
  const saveSettings = () => write(KEY_SET, settings);
  const saveStats = () => write(KEY_STATS, stats);

  // ---------- Game state ----------
  let G = read(KEY);
  if (!G || G.v !== 1 || !Array.isArray(G.hands0)) G = null;
  let timer = null, undoStack = [], hintShown = null, infoText = null, selLevel = 0, justPlayed = null, collecting = false;
  let reviewOpen = false, resultTableOpen = false;

  function fresh(dealNo, seed) {
    const info = E.boardInfo(dealNo);
    const hands0 = E.dealCards(seed);
    return { v: 1, dealNo, seed, dealer: info.dealer, vul: info.vul, hands0, calls: [], phase: "bid", contract: null,
      hands: hands0.map(h => h.slice()), tricks: [], trick: [], leader: 0, won: [0, 0], result: null, counted: false };
  }
  function newDeal() {
    const n = G ? G.dealNo + 1 : 1;
    G = fresh(n, (Math.random() * 4294967296) >>> 0);
    resetUi();
    save(); step();
  }
  function restartDeal() {
    G = fresh(G.dealNo, G.seed);
    resetUi();
    save(); step();
  }
  function resetUi() {
    clearTimeout(timer); timer = null; undoStack = []; hintShown = null; infoText = null; selLevel = 0; justPlayed = null; collecting = false;
    reviewOpen = false; resultTableOpen = false;
  }
  function save() { write(KEY, G); }

  // ---------- Helpers ----------
  const declSide = () => G.contract ? sideOf(G.contract.declarer) : -1;
  const dummySeat = () => G.contract ? partner(G.contract.declarer) : -1;
  const weDeclare = () => G.contract && declSide() === 0;
  function userControls(seat) {
    if (seat === 2) return G.phase !== "bid" || !settings.skipBidding;
    return seat === 0 && G.phase === "play" && weDeclare();
  }
  function turnSeat() {
    if (G.phase === "bid") return E.auctionState(G.dealer, G.calls).turn;
    if (G.phase === "play") return G.trick.length ? (G.trick[G.trick.length - 1].seat + 1) % 4 : G.leader;
    return -1;
  }
  function faceUp(seat) {
    if (seat === 2) return true;
    if (G.phase === "done") return false;
    if (G.phase !== "play") return false;
    if (weDeclare() && seat === 0) return true;
    return seat === dummySeat() && (G.tricks.length > 0 || G.trick.length > 0);
  }
  const delay = ms => settings.fast ? Math.round(ms * 0.45) : ms;
  const seatWho = s => s === 2 ? "You" : s === 0 ? "Partner" : SEAT_NAME[s];
  const strainHtml = s => s === 4 ? "NT" : '<span class="s' + s + '">' + SUIT_SYM[s] + "</span>";
  const callHtml = c => c.t === "pass" ? '<span class="pass">Pass</span>' : c.t === "x" ? '<span class="dbl">X</span>' : c.t === "xx" ? '<span class="dbl">XX</span>' : c.level + strainHtml(c.strain);
  const cardTxt = c => RANKS[rankOf(c)] + '<span class="s' + suitOf(c) + '">' + SUIT_SYM[suitOf(c)] + "</span>";
  const contractHtml = k => k.level + strainHtml(k.strain) + (k.doubled === 1 ? " doubled" : k.doubled === 2 ? " redoubled" : "");
  function vulText() {
    const [ns, ew] = G.vul;
    if (ns && ew) return "Both sides vulnerable";
    if (ns) return "You are vulnerable";
    if (ew) return "They are vulnerable";
    return "Nobody vulnerable";
  }
  const RANK_WORD = ["two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king", "ace"];
  const cardWords = c => RANK_WORD[rankOf(c)] + " of " + SUIT_NAME[suitOf(c)];

  function gameView() {
    // the object the play module expects
    const shown = [0, 1, 2, 3].map(s => B.shownBy(G.dealer, G.calls, s));
    const pardBid = [0, 1, 2, 3].map(s => lastSuitBid(partner(s)));
    const oppSuits = [0, 1].map(side => suitsBidBy(1 - side));
    return { hands: G.hands, trump: G.contract.strain, declarer: G.contract.declarer, tricks: G.tricks, trick: G.trick,
      leader: G.leader, won: G.won, need: G.contract.level + 6, shown, pardBid, oppSuits };
  }
  function lastSuitBid(seat) {
    let s = -1;
    G.calls.forEach((c, i) => { if ((G.dealer + i) % 4 === seat && c.t === "bid" && c.strain < 4) s = c.strain; });
    return s;
  }
  function suitsBidBy(side) {
    const out = [];
    G.calls.forEach((c, i) => { if (sideOf((G.dealer + i) % 4) === side && c.t === "bid" && c.strain < 4 && !out.includes(c.strain)) out.push(c.strain); });
    return out;
  }

  // ---------- The main loop ----------
  function step() {
    clearTimeout(timer); timer = null;
    render();
    if (G.phase === "bid") {
      const st = E.auctionState(G.dealer, G.calls);
      if (st.over) return endAuction();
      const seat = st.turn;
      if (userControls(seat)) return;
      timer = setTimeout(() => {
        const r = B.choose(G.dealer, G.calls, G.hands0[seat], G.vul);
        G.calls.push(r.call);
        infoText = null;
        save(); step();
      }, delay(settings.skipBidding ? 450 : 750));
      return;
    }
    if (G.phase === "play") {
      if (G.trick.length === 4) {
        timer = setTimeout(collectTrick, delay(1100));
        return;
      }
      if (G.tricks.length === 13) return endPlay();
      const seat = turnSeat();
      if (userControls(seat)) {
        // only one legal card and it is not the opening lead: still let the user play it (teaching), no auto-play
        return;
      }
      timer = setTimeout(() => {
        const r = P.choose(gameView(), seat);
        playCard(seat, r.card);
      }, delay(G.trick.length === 0 && G.tricks.length === 0 ? 900 : 700));
    }
  }

  function endAuction() {
    const k = E.contractOf(G.dealer, G.calls);
    if (!k) {
      G.phase = "done";
      G.result = { passedOut: true, nsScore: 0 };
      countResult();
      save(); render();
      return;
    }
    G.contract = k;
    G.phase = "play";
    G.leader = (k.declarer + 1) % 4;
    hintShown = null; infoText = null;
    save(); step();
  }

  function playCard(seat, card) {
    G.hands[seat] = G.hands[seat].filter(c => c !== card);
    G.trick.push({ seat, card });
    justPlayed = card;
    hintShown = null;
    save(); step();
  }

  function collectTrick() {
    const w = E.trickWinner(G.trick, G.contract.strain);
    const tr = document.querySelector(".trick");
    const finish = () => {
      G.tricks.push({ leader: G.leader, cards: G.trick, winner: w });
      G.won[sideOf(w)]++;
      G.trick = []; G.leader = w; justPlayed = null; collecting = false;
      save(); step();
    };
    if (tr) {
      collecting = true;
      const rel = w;   // seat index
      tr.classList.add("gone", "to" + rel);
      timer = setTimeout(finish, 330);
    } else finish();
  }

  function endPlay() {
    const k = G.contract, side = declSide();
    const tricks = G.won[side];
    const r = E.scoreDeal(k, tricks, G.vul[side]);
    G.phase = "done";
    G.result = { declTricks: tricks, made: r.made, score: r.score, lines: r.lines, nsScore: side === 0 ? r.score : -r.score };
    countResult();
    save(); render();
  }

  function countResult() {
    if (G.counted) return;
    G.counted = true;
    stats.deals++;
    stats.total += G.result.nsScore;
    if (!G.result.passedOut) {
      if (weDeclare()) { stats.declared++; if (G.result.made) stats.made++; }
      else { stats.defended++; if (!G.result.made) stats.beaten++; }
    }
    if (stats.best === null || G.result.nsScore > stats.best) stats.best = G.result.nsScore;
    stats.history.unshift({ n: G.dealNo, k: G.contract ? E.contractText(G.contract) : "Passed out", by: G.contract ? G.contract.declarer : -1,
      tricks: G.result.passedOut ? null : G.result.declTricks, score: G.result.nsScore, t: Date.now() });
    stats.history = stats.history.slice(0, 30);
    saveStats();
  }

  // ---------- User actions ----------
  function snapshot() { undoStack.push(JSON.stringify(G)); if (undoStack.length > 80) undoStack.shift(); }
  function undo() {
    if (!undoStack.length) return;
    clearTimeout(timer); timer = null;
    G = JSON.parse(undoStack.pop());
    hintShown = null; infoText = null; justPlayed = null; collecting = false; selLevel = 0;
    save(); step();
  }
  function userCall(call) {
    if (G.phase !== "bid") return;
    const st = E.auctionState(G.dealer, G.calls);
    if (st.over || !userControls(st.turn) || !E.isLegal(G.dealer, G.calls, call)) return;
    snapshot();
    G.calls.push(call);
    selLevel = 0; hintShown = null; infoText = null;
    save(); step();
  }
  function userPlay(card) {
    if (G.phase !== "play" || G.trick.length === 4 || collecting) return;
    const seat = turnSeat();
    if (!userControls(seat) || !G.hands[seat].includes(card)) return;
    if (!E.legalPlays(G.hands[seat], G.trick).includes(card)) return;
    snapshot();
    infoText = null;
    playCard(seat, card);
  }
  function hint() {
    if (G.phase === "bid") {
      const st = E.auctionState(G.dealer, G.calls);
      if (!userControls(st.turn)) return;
      const r = B.choose(G.dealer, G.calls, G.hands0[2], G.vul);
      hintShown = { type: "call", call: r.call, why: r.why };
      if (r.call.t === "bid") selLevel = r.call.level;
      infoText = null;
      render();
    } else if (G.phase === "play") {
      const seat = turnSeat();
      if (!userControls(seat) || G.trick.length === 4) return;
      hintShown = { type: "wait" };
      render();
      setTimeout(() => {
        const r = P.choose(gameView(), seat);
        hintShown = { type: "card", card: r.card, why: r.why, seat };
        render();
      }, 30);
    }
  }

  // ---------- Rendering ----------
  function cardHtml(c, cls, attrs) {
    const s = suitOf(c);
    return '<button class="card s' + s + (cls ? " " + cls : "") + '" data-card="' + c + '" aria-label="' + cardWords(c) + '"' + (attrs || "") + '><span class="ix">' + RANKS[rankOf(c)] + "<i>" + SUIT_SYM[s] + '</i></span><span class="pip">' + SUIT_SYM[s] + "</span></button>";
  }
  function backsHtml(n, label) {
    const k = Math.min(n, 5);
    return '<div class="backs" aria-label="' + n + ' cards">' + Array.from({ length: k }, () => '<div class="cback"></div>').join("") + '</div><div class="count">' + n + " card" + (n === 1 ? "" : "s") + (label ? " · " + label : "") + "</div>";
  }
  function seatLabel(seat) {
    const turn = turnSeat() === seat && G.phase !== "done";
    let sub = "";
    if (seat === 0) sub = G.contract && G.phase === "play" ? (dummySeat() === 0 ? "dummy, you play it" : G.contract.declarer === 0 ? "declarer, you play it" : "partner") : "partner";
    else if (G.contract && G.phase === "play") sub = G.contract.declarer === seat ? "declarer" : dummySeat() === seat ? "dummy" : "";
    return '<div class="seat-label' + (turn ? " turn" : "") + '">' + SEAT_NAME[seat] + (sub ? " <small>· " + sub + "</small>" : "") + "</div>";
  }

  function render() {
    $("dealPill").textContent = "Deal " + G.dealNo;
    document.body.classList.toggle("two-colour", !settings.fourColour);
    document.body.classList.toggle("phase-bid", G.phase === "bid");
    const done = G.phase === "done";
    $("tableWrap").hidden = done && !resultTableOpen;
    $("resultWrap").hidden = !done;
    renderBar();
    if (!done || resultTableOpen) {
      renderNorth(); renderSide(3, "west"); renderSide(1, "east"); renderCenter(); renderPanel(); renderTip(); renderSouth();
    }
    if (done) renderResult();
  }

  function renderBar() {
    const bar = $("bar");
    if (G.phase === "bid") {
      bar.innerHTML = '<span class="meta">Dealer <b>' + SEAT_NAME[G.dealer] + "</b></span><span class=\"meta\">" + vulText() + "</span>";
      return;
    }
    if (!G.contract) { bar.innerHTML = '<span class="meta">Passed out</span><span class="meta">' + vulText() + "</span>"; return; }
    const k = G.contract, side = declSide();
    const ours = G.won[0], theirs = G.won[1];
    const need = k.level + 6;
    const by = k.declarer === 2 ? "you" : k.declarer === 0 ? "North" : SEAT_NAME[k.declarer];
    const target = side === 0 ? need : 14 - need;
    const pct = Math.min(100, (ours / 13) * 100), mark = (target / 13) * 100;
    bar.innerHTML = '<div class="by"><span class="c">' + contractHtml(k) + '</span> <span class="meta">by ' + by + "</span></div>" +
      '<div class="tricks"><span class="us">You ' + ours + '</span><span class="them">Them ' + theirs + '</span><span class="meter"><i style="width:' + pct + '%"></i><em style="left:' + mark + '%"></em></span><span>' + (side === 0 ? "need " + need : "need " + target + '<span class="wide"> to beat it</span>') + "</span></div>";
  }

  function renderNorth() {
    const el = $("north");
    let html = seatLabel(0);
    if (faceUp(0)) {
      const seat = 0;
      const myTurn = turnSeat() === seat && userControls(seat) && G.trick.length < 4;
      const legal = myTurn ? E.legalPlays(G.hands[seat], G.trick) : [];
      const order = [3, 2, 0, 1];
      html += '<div class="cols">' + order.map(s => {
        const cs = E.sortHand(G.hands[seat]).filter(c => suitOf(c) === s);
        if (!cs.length) return '<div class="col" style="width:' + "var(--nw)" + '"><div class="count" style="text-align:center;padding-top:6px">—' + SUIT_SYM[s] + "</div></div>";
        return '<div class="col">' + cs.map(c => cardHtml(c, cardCls(c, seat, myTurn, legal))).join("") + "</div>";
      }).join("") + "</div>";
    } else {
      html += backsHtml(G.hands[0].length || 13);
    }
    el.innerHTML = html;
  }
  function cardCls(c, seat, myTurn, legal) {
    let cls = "";
    if (myTurn) cls = legal.includes(c) ? "legal" : "dim";
    if (hintShown && hintShown.type === "card" && hintShown.card === c) cls += " hint";
    return cls;
  }

  function renderSide(seat, id) {
    const el = $(id);
    let html = seatLabel(seat);
    if (faceUp(seat)) {
      html += '<div class="mini" aria-label="' + SEAT_NAME[seat] + "'s cards\">" + [3, 2, 0, 1].map(s => {
        const cs = E.sortHand(G.hands[seat]).filter(c => suitOf(c) === s);
        return '<div><b class="s' + s + '">' + SUIT_SYM[s] + "</b>" + (cs.length ? cs.map(c => RANKS[rankOf(c)]).join(" ") : "—") + "</div>";
      }).join("") + "</div>";
    } else html += backsHtml(G.phase === "bid" ? 13 : G.hands[seat].length);
    el.innerHTML = html;
  }

  function renderCenter() {
    const el = $("center");
    if (G.phase === "bid" || (G.phase === "play" && G.tricks.length === 0 && G.trick.length === 0 && false)) {
      el.innerHTML = auctionHtml();
      const bd = el.querySelector(".bd"); if (bd) bd.scrollTop = bd.scrollHeight;
      return;
    }
    if (G.phase !== "play") { el.innerHTML = ""; return; }
    const w = G.trick.length === 4 ? E.trickWinner(G.trick, G.contract.strain) : -1;
    el.innerHTML = '<div class="trick" aria-label="Cards played to this trick">' + G.trick.map(p =>
      cardHtml(p.card, "p" + p.seat + (p.card === justPlayed ? " new" : "") + (p.seat === w ? " win" : ""), ' tabindex="-1"')).join("") + "</div>";
    justPlayed = null;
  }

  function auctionHtml() {
    const order = [3, 0, 1, 2];
    const offset = order.indexOf(G.dealer);
    const cells = [];
    for (let i = 0; i < offset; i++) cells.push("<div></div>");
    G.calls.forEach((c, i) => cells.push('<div><button class="call' + (infoText && infoText.i === i ? " sel" : "") + '" data-i="' + i + '">' + callHtml(c) + "</button></div>"));
    const st = E.auctionState(G.dealer, G.calls);
    if (!st.over) cells.push(st.turn === 2 && userControls(2) ? '<div class="q">?</div>' : '<div class="dots">…</div>');
    while (cells.length % 4) cells.push("<div></div>");
    const rows = [];
    for (let i = 0; i < cells.length; i += 4) rows.push('<div class="row">' + cells.slice(i, i + 4).join("") + "</div>");
    return '<div class="auction"><div class="hd"><div>West</div><div>North</div><div>East</div><div class="you">You</div></div><div class="bd">' + rows.join("") + "</div></div>";
  }

  function renderPanel() {
    const el = $("panel");
    if (G.phase === "bid") {
      const st = E.auctionState(G.dealer, G.calls);
      const mine = userControls(st.turn) && !st.over;
      if (!mine) {
        el.innerHTML = '<div class="strip"><div class="msg">' + (st.over ? "" : settings.skipBidding ? "The computer is bidding for everyone. You play the cards." : "<b>" + SEAT_NAME[st.turn] + "</b> is thinking…") + "</div>" + undoBtn() + "</div>";
        return;
      }
      const legal = E.legalCalls(G.dealer, G.calls);
      const legalBid = (L, s) => legal.some(c => c.t === "bid" && c.level === L && c.strain === s);
      const minLevel = Math.min(...legal.filter(c => c.t === "bid").map(c => c.level).concat([8]));
      const hc = hintShown && hintShown.type === "call" ? hintShown.call : null;
      let lv = "";
      for (let L = 1; L <= 7; L++) lv += '<button class="bb' + (selLevel === L ? " on" : "") + (hc && hc.t === "bid" && hc.level === L ? " hinted" : "") + '" data-level="' + L + '"' + (L < minLevel ? " disabled" : "") + ">" + L + "</button>";
      let stn = "";
      for (let s = 0; s < 5; s++) {
        const ok = selLevel && legalBid(selLevel, s);
        stn += '<button class="bb' + (s < 4 ? " s" + s : "") + (hc && hc.t === "bid" && hc.level === selLevel && hc.strain === s ? " hinted" : "") + '" data-strain="' + s + '"' + (ok ? "" : " disabled") + ' aria-label="' + (s === 4 ? "No trumps" : SUIT_NAME[s]) + '">' + (s === 4 ? "NT" : SUIT_SYM[s]) + "</button>";
      }
      const dbl = legal.find(c => c.t === "x"), rdbl = legal.find(c => c.t === "xx");
      el.innerHTML = '<div class="box"><div class="lv">' + lv + '</div><div class="st">' + stn + '</div><div class="act">' +
        '<button class="bb pass' + (hc && hc.t === "pass" ? " hinted" : "") + '" data-call="pass">Pass</button>' +
        (rdbl ? '<button class="bb dbl' + (hc && hc.t === "xx" ? " hinted" : "") + '" data-call="xx">Redouble</button>' : '<button class="bb dbl' + (hc && hc.t === "x" ? " hinted" : "") + '" data-call="x"' + (dbl ? "" : " disabled") + ">Double</button>") +
        '</div><div class="tools"><div class="note">Pick a level, then a suit. Tap a bid in the table to see what it means.</div>' + (settings.hints ? '<button class="tool" data-act="hint">Hint</button>' : "") + undoBtn() + "</div></div>";
      return;
    }
    if (G.phase === "play") {
      const seat = turnSeat();
      let msg = "";
      if (G.trick.length === 4) { const w = E.trickWinner(G.trick, G.contract.strain); msg = "<b>" + (w === 2 ? "You win" : w === 0 ? "North wins" : SEAT_NAME[w] + " wins") + "</b> the trick."; }
      else if (userControls(seat)) msg = G.tricks.length === 0 && G.trick.length === 0 ? "<b>Your opening lead.</b> Tap a card." : seat === 0 ? "<b>Your turn</b> to play from North" + (dummySeat() === 0 ? " (dummy)" : "") + "." : "<b>Your turn.</b> Tap a card.";
      else msg = "<b>" + SEAT_NAME[seat] + "</b> is thinking…";
      const canHint = settings.hints && userControls(seat) && G.trick.length < 4;
      el.innerHTML = '<div class="strip"><div class="msg">' + msg + "</div>" + (G.tricks.length ? '<button class="tool" data-act="last">Last trick</button>' : "") + (canHint ? '<button class="tool" data-act="hint">Hint</button>' : "") + undoBtn() + "</div>";
    }
  }
  const undoBtn = () => '<button class="tool" data-act="undo"' + (undoStack.length ? "" : " disabled") + ">Undo</button>";

  function renderTip() {
    const el = $("tip");
    if (hintShown && hintShown.type === "wait") { el.innerHTML = '<div class="tip"><b>Thinking…</b></div>'; return; }
    if (hintShown && (hintShown.type === "call" || hintShown.type === "card")) {
      el.innerHTML = '<div class="tip"><b>Hint:</b> ' + esc(hintShown.why).replace(/([AKQJ]|10|[2-9])([♣♦♥♠])/g, (m, r, s) => r + '<span class="s' + SUIT_SYM.indexOf(s) + '">' + s + "</span>") + "</div>";
      return;
    }
    if (infoText) { el.innerHTML = '<div class="tip info">' + infoText.html + "</div>"; return; }
    el.innerHTML = "";
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]); }

  function renderSouth() {
    const seat = 2;
    const myTurn = G.phase === "play" && turnSeat() === seat && userControls(seat) && G.trick.length < 4;
    const legal = myTurn ? E.legalPlays(G.hands[seat], G.trick) : [];
    const cards = E.sortHand(G.hands[seat]);
    let html = "", prevSuit = -1;
    cards.forEach((c, i) => {
      let cls = cardCls(c, seat, myTurn, legal);
      if (i > 0 && suitOf(c) !== prevSuit) cls += " gap";
      prevSuit = suitOf(c);
      html += cardHtml(c, cls);
    });
    $("south").innerHTML = html;
    const pts = E.hcp(G.hands0[2]);
    const bidTurn = G.phase === "bid" && turnSeat() === 2 && userControls(2);
    const playTurn = myTurn;
    let label = "You";
    if (G.phase === "play" && weDeclare() && dummySeat() === 2) label = "You · dummy";
    if (settings.showPoints) label += " · " + pts + " point" + (pts === 1 ? "" : "s");
    if (G.phase === "play" && !myTurn && legal.length === 0 && turnSeat() === 2 && !userControls(2)) label += "";
    $("southLabel").innerHTML = '<span class="hcp' + (bidTurn || playTurn ? " turn" : "") + '">' + label + "</span>";
    sizeHand();
  }
  function sizeHand() {
    const el = $("south");
    const n = G.hands[2].length || 1;
    const W = el.clientWidth - 12;
    const cw = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--cw")) || 56;
    const gaps = new Set(G.hands[2].map(suitOf)).size - 1;
    let step = n > 1 ? Math.min(cw * (W > 600 ? 0.72 : 0.64), (W - cw - gaps * 6) / (n - 1)) : cw;
    step = Math.max(step, 14);
    el.style.setProperty("--ov", (step - cw) + "px");
    el.classList.toggle("tight", step < cw * 0.8);
  }

  // ---------- Result ----------
  function renderResult() {
    const el = $("resultWrap");
    const R = G.result;
    let html = "";
    if (R.passedOut) {
      html += '<div class="result"><h2>Passed out</h2><p>Nobody opened the bidding, so the cards are thrown in and nobody scores.</p><div class="btns"><button class="btn" data-act="review">See all 4 hands</button><button class="btn main" data-act="next">Next deal</button></div></div>';
    } else {
      const k = G.contract, side = declSide();
      const need = k.level + 6, got = R.declTricks;
      const ours = side === 0;
      let title;
      if (R.made) title = contractHtml(k) + " made" + (got > need ? ", with " + (got - need) + " extra trick" + (got - need > 1 ? "s" : "") : "");
      else title = contractHtml(k) + " went down " + (need - got);
      const who = ours ? (k.declarer === 2 ? "You were declarer" : "North was declarer, and you played the hand") : SEAT_NAME[k.declarer] + " was declarer; you and North defended";
      const nsScore = R.nsScore;
      html += '<div class="result"><h2>' + title + '</h2><div class="score ' + (nsScore >= 0 ? "plus" : "minus") + '">' + (nsScore > 0 ? "+" : "") + nsScore + "</div>";
      html += "<p>" + who + ". Declarer's side took " + got + " of 13 tricks and needed " + need + ".</p>";
      html += '<table class="sum">' + R.lines.map(([l, v]) => "<tr><td>" + esc(l) + "</td><td>" + v + "</td></tr>").join("") +
        '<tr class="t"><td>This deal, ' + (ours ? "for your side" : "for " + (side === 1 ? "East-West" : "North-South")) + "</td><td>" + R.score + "</td></tr>" +
        '<tr class="t"><td style="color:var(--text-secondary)">Your running total, ' + stats.deals + " deal" + (stats.deals === 1 ? "" : "s") + "</td><td>" + (stats.total > 0 ? "+" : "") + stats.total + "</td></tr></table>";
      html += '<div class="btns"><button class="btn" data-act="review">' + (reviewOpen ? "Hide the hands" : "See all 4 hands") + '</button><button class="btn" data-act="replay">Play it again</button><button class="btn main wide" data-act="next">Next deal</button></div></div>';
      html += mathHtml();
    }
    if (reviewOpen) html += reviewHtml();
    html += '<div class="foot">Scores are duplicate bridge scores: each deal counts on its own.</div>';
    el.innerHTML = html;
  }

  function mathHtml() {
    const k = G.contract, side = declSide();
    const hands = G.hands0;
    const declHands = [k.declarer, partner(k.declarer)];
    // the suit to look at: trumps, or in no trumps the declaring side's longest combined suit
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
    const sideName = side === 0 ? "your side" : "East-West";
    const defName = side === 0 ? "the opponents" : "you and North";
    let html = '<div class="math"><h3>How ' + (side === 0 ? "the opponents'" : "your side's") + " " + (k.strain === 4 ? SUIT_NAME[s] : "trumps") + " split</h3>";
    html += "<p>" + (side === 0 ? "Your side" : "East-West") + " held " + ours + " " + SUIT_NAME[s] + (k.strain === 4 ? " (declarer's longest suit)" : "") + ", so " + defName + " had " + missing + ". Before any card is seen, the chance of each split between the two hands is:</p>";
    html += odds.filter(o => o.p >= 0.0005).map(o => '<div class="split' + (o.a === hi && o.b === lo ? " hit" : "") + '"><span>' + o.a + "–" + o.b + '</span><div class="track"><i style="width:' + (o.p * 100).toFixed(1) + '%"></i></div><span>' + (o.p * 100).toFixed(1) + "%</span></div>").join("");
    const nsPts = E.hcp(hands[0]) + E.hcp(hands[2]), ewPts = 40 - nsPts;
    html += '<p style="margin-top:8px">This time they split ' + hi + "–" + lo + ". Points: your side " + nsPts + ", theirs " + ewPts + " (40 in the deck). About 25 together is usually enough for game.</p>";
    html += "<p style=\"margin:0;font-size:12px\">Where the numbers come from: each split counts the ways to choose which of the " + missing + " cards sit in one hand among its 13 cards, out of all C(26, 13) ways to share the 26 unseen cards.</p></div>";
    void sideName;
    return html;
  }

  function reviewHtml() {
    const hb = seat => '<div class="hbox"><div class="nm">' + (seat === 2 ? "You (South)" : SEAT_NAME[seat]) + " · " + E.hcp(G.hands0[seat]) + "</div>" + [3, 2, 1, 0].map(s => '<div class="ln"><b class="s' + s + '">' + SUIT_SYM[s] + "</b>" + (G.hands0[seat].filter(c => suitOf(c) === s).map(c => RANKS[rankOf(c)]).join(" ") || "—") + "</div>").join("") + "</div>";
    let html = '<div class="review"><h3>All four hands</h3><div class="compass"><div class="hn">' + hb(0) + '</div><div class="hw">' + hb(3) + '</div><div class="ctr">Dealer ' + SEAT_NAME[G.dealer] + "<br>" + vulText() + '</div><div class="he">' + hb(1) + '</div><div class="hs">' + hb(2) + "</div></div>";
    html += '<h3 style="margin-top:12px">The bidding</h3>' + auctionHtml().replace(/<button class="call[^"]*" data-i="\d+">/g, "<span>").replace(/<\/button>/g, "</span>");
    if (G.tricks.length) {
      html += '<h3 style="margin-top:12px">The play</h3><table class="plays"><tr><th>#</th><th>West</th><th>North</th><th>East</th><th>South</th></tr>';
      G.tricks.forEach((t, i) => {
        const cell = seat => { const p = t.cards.find(x => x.seat === seat); return "<td class=\"" + (t.leader === seat ? "ld " : "") + (t.winner === seat ? "wn" : "") + "\">" + (p ? cardTxt(p.card) : "") + "</td>"; };
        html += "<tr><td>" + (i + 1) + "</td>" + cell(3) + cell(0) + cell(1) + cell(2) + "</tr>";
      });
      html += '</table><p style="font-size:12px;color:var(--text-secondary);margin:6px 0 0">Underlined: the card led. Green: the card that won the trick.</p>';
    }
    return html + "</div>";
  }

  // ---------- Events ----------
  document.addEventListener("click", e => {
    const t = e.target.closest("button, [data-act]");
    if (!t) return;
    if (t.dataset.tab) return showTab(t.dataset.tab);
    if (t.classList.contains("card") && t.dataset.card !== undefined && !t.closest(".trick") && !t.closest(".demo")) return userPlay(+t.dataset.card);
    if (t.dataset.level) { selLevel = +t.dataset.level; render(); return; }
    if (t.dataset.strain) {
      const s = +t.dataset.strain;
      if (selLevel) userCall({ t: "bid", level: selLevel, strain: s });
      return;
    }
    if (t.dataset.call) return userCall({ t: t.dataset.call });
    if (t.classList.contains("call") && t.dataset.i !== undefined) {
      const i = +t.dataset.i;
      if (infoText && infoText.i === i) { infoText = null; render(); return; }
      const m = B.meaning(G.dealer, G.calls.slice(0, i), G.calls[i]);
      const seat = (G.dealer + i) % 4;
      infoText = { i, html: "<b>" + (seat === 2 ? "Your" : SEAT_NAME[seat] + "'s") + " " + callHtml(G.calls[i]) + ":</b> " + esc(m.text || "No special meaning.").replace(/^[^:]*: /, "") };
      hintShown = null;
      render();
      return;
    }
    const act = t.dataset.act;
    if (act === "hint") return hint();
    if (act === "undo") return undo();
    if (act === "last") {
      const last = G.tricks[G.tricks.length - 1];
      if (!last) return;
      infoText = { i: -1, html: "<b>Last trick:</b> " + last.cards.map(p => seatWho(p.seat) + " " + cardTxt(p.card)).join(", ") + ". <b>" + seatWho(last.winner) + (last.winner === 2 ? " won" : " won") + "</b> it." };
      hintShown = null;
      render();
      return;
    }
    if (act === "next") return newDeal();
    if (act === "replay") return restartDeal();
    if (act === "review") { reviewOpen = !reviewOpen; render(); if (reviewOpen) setTimeout(() => { const r = document.querySelector(".review"); if (r) r.scrollIntoView({ behavior: "smooth", block: "start" }); }, 30); return; }
    if (act === "new-from-settings") { showTab("Play"); return newDeal(); }
    if (act === "reset-stats") {
      if (!confirmReset()) return;
      Object.assign(stats, { deals: 0, total: 0, declared: 0, made: 0, defended: 0, beaten: 0, best: null, history: [] });
      saveStats(); renderStats();
      return;
    }
    if (act === "install") return doInstall();
    if (t.dataset.lesson !== undefined) { lesson = +t.dataset.lesson; renderLearn(); window.scrollTo(0, 0); }
  });
  let resetArmed = 0;
  function confirmReset() {
    // two taps within 4 seconds, no dialog box
    const now = Date.now();
    if (now - resetArmed < 4000) { resetArmed = 0; return true; }
    resetArmed = now;
    const b = document.querySelector('[data-act="reset-stats"]');
    if (b) { b.textContent = "Tap again to clear"; setTimeout(() => { if (b.isConnected) b.textContent = "Clear stats"; }, 4000); }
    return false;
  }
  $("dealPill").addEventListener("click", () => { $("sheet").hidden = false; });
  $("btnCloseSheet").addEventListener("click", () => { $("sheet").hidden = true; });
  $("sheet").addEventListener("click", e => { if (e.target.id === "sheet") $("sheet").hidden = true; });
  $("btnNewDeal").addEventListener("click", () => { $("sheet").hidden = true; showTab("Play"); newDeal(); });
  $("btnRestart").addEventListener("click", () => { $("sheet").hidden = true; showTab("Play"); restartDeal(); });
  window.addEventListener("resize", () => { if (!$("viewPlay").hidden) sizeHand(); });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") $("sheet").hidden = true;
  });

  // ---------- Tabs ----------
  function showTab(name) {
    for (const v of ["Play", "Learn", "Stats", "Settings"]) $("view" + v).hidden = v !== name;
    document.querySelectorAll(".tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === name));
    if (name === "Learn") renderLearn();
    if (name === "Stats") renderStats();
    if (name === "Settings") renderSettings();
    if (name === "Play") render();
    history.replaceState(null, "", name === "Play" ? location.pathname + location.search : "#" + name.toLowerCase());
    window.scrollTo(0, 0);
  }

  // ---------- Learn ----------
  let lesson = 0;
  const demo = cards => '<div class="demo">' + cards.map(c => { const r = RANKS.indexOf(c.slice(0, -1)), s = "CDHS".indexOf(c.slice(-1)); return cardHtml(s * 13 + r, "", ' tabindex="-1"'); }).join("") + "</div>";
  const LESSONS = [
    { t: "Tricks", h: () => `
      <p>Bridge is played by four players in two partnerships. Partners sit opposite: you (South) and North against East and West. Each player gets 13 cards.</p>
      <p>A <b>trick</b> is one card from each player, played in turn going clockwise. The first card is the <b>lead</b>. Everyone else must <b>follow suit</b>: play a card of the suit that was led, if they have one.</p>
      ${demo(["5H", "QH", "9H", "KH"])}
      <p>The highest card of the suit led wins the trick (ace is high, two is low). Here the king of hearts wins. The winner leads to the next trick. A deal has 13 tricks.</p>
      <p>If you have no card in the suit led, you may play any card, but it cannot win the trick unless it is a trump (next lesson).</p>` },
    { t: "Trumps", h: () => `
      <p>Most deals are played with one suit as <b>trumps</b>. A trump beats every card of the other suits.</p>
      ${demo(["AD", "4D", "2S", "9D"])}
      <p>With spades as trumps, the 2♠ wins this trick: the player had no diamonds left and <b>ruffed</b> (played a trump). If two players ruff, the higher trump wins.</p>
      <p>A deal can also be played in <b>no trumps</b> (NT): then the highest card of the suit led always wins.</p>
      <p>The side that chose the trump suit usually wants to <b>draw trumps</b> early: lead trumps until the opponents have none left, so they cannot ruff your winners.</p>` },
    { t: "Contract", h: () => `
      <p>Before the play there is an auction, the <b>bidding</b>. A bid names a number and a suit: <b>4♠</b> promises to win 6 + 4 = 10 tricks with spades as trumps. The first six tricks (the "book") are free, so a bid of 1 means 7 tricks.</p>
      <p>Each bid must be higher than the last: a higher number, or the same number in a higher suit. The order is ♣ (lowest), ♦, ♥, ♠, NT (highest).</p>
      <p>The bidding ends after three passes in a row. The last bid is the <b>contract</b>. The player who first named its suit on the winning side is <b>declarer</b>. Declarer's partner is <b>dummy</b>: after the opening lead, dummy's cards go face up and declarer plays them too.</p>
      <p>In this app, whenever your side wins the bidding you play both hands, yours and North's. When East-West win it, you and North defend: you try to take enough tricks to beat the contract.</p>
      <p><b>Double</b> says "I think you will fail" and raises the score either way. <b>Redouble</b> answers "I think we will make it".</p>` },
    { t: "Points", h: () => `
      <p>To judge how strong a hand is, count <b>high-card points</b>: ace 4, king 3, queen 2, jack 1. The whole deck has 40.</p>
      ${demo(["AS", "KH", "QD", "JC"])}
      <p>That is 4 + 3 + 2 + 1 = 10 points, an average hand.</p>
      <ul>
        <li><b>12 or more</b> points: open the bidding.</li>
        <li><b>25</b> between you and partner: usually enough for <b>game</b> (3NT, 4♥, 4♠, or 5 of a minor).</li>
        <li><b>33</b> between you: a <b>small slam</b> (12 tricks) is likely.</li>
      </ul>
      <p>Long suits and short suits also matter. Once you find a trump fit, a short suit is useful, because you can ruff the opponents' winners there.</p>
      <p>A <b>balanced</b> hand has no singleton or void and at most one doubleton (shapes 4-3-3-3, 4-4-3-2, 5-3-3-2).</p>` },
    { t: "First bids", h: () => `
      <p>The computer bids with a simple standard system, and the Hint button uses the same rules. Tap any bid in the bidding table to see what it means.</p>
      <ul>
        <li><b>1♥ or 1♠</b>: 12 to 21 points and five or more cards in the suit.</li>
        <li><b>1♣ or 1♦</b>: 12 to 21 points without a five-card major; usually the longer minor.</li>
        <li><b>1NT</b>: 15 to 17 points, balanced. <b>2NT</b>: 20 or 21, balanced.</li>
        <li><b>2♣</b>: 22 or more. Artificial: partner answers 2♦ to wait.</li>
        <li><b>2♦, 2♥, 2♠</b>: a weak hand (5 to 10) with a six-card suit.</li>
      </ul>
      <p><b>Answering partner:</b> with 6 or more points, raise partner's major with three cards in it; otherwise bid a new suit (partner must bid again) or 1NT with 6 to 10. Over partner's 1NT, 2♣ asks for a four-card major (Stayman), and 2♦ or 2♥ shows five cards in the next suit up (a transfer).</p>
      <p><b>When they open:</b> overcall with a good five-card suit and 8 to 16 points, or double with opening points and support for the other suits (a takeout double asks partner to pick a suit).</p>` },
    { t: "Play tips", h: () => `
      <ul>
        <li><b>Opening lead:</b> lead partner's suit if partner bid one. Otherwise the top of touching honors (K from K-Q-J), or fourth highest from your longest suit against no trumps.</li>
        <li><b>Second hand low:</b> when a card is led and you play second, usually play low and let partner, who plays last, decide.</li>
        <li><b>Third hand high:</b> when partner leads, play high to win the trick or force out a high card.</li>
        <li><b>Win cheaply:</b> playing last, win with the lowest card that does the job.</li>
        <li><b>As declarer:</b> count your sure tricks first. Draw trumps, set up a long suit, and play the high cards from the shorter hand first so a suit does not get stuck.</li>
        <li><b>The finesse:</b> with A-Q in dummy and the king missing, lead low from your hand toward dummy. If the player on your left plays low, play the queen: it wins whenever that player has the king, half the time.</li>
      </ul>
      <p>Near the end of each deal the computer players, and the Hint button, sample many layouts of the cards they cannot see and solve each one exactly. That is a small Monte Carlo method: the card that does best on average is the one they play.</p>` },
    { t: "Scoring", h: () => `
      <p>If declarer makes the contract, declarer's side scores <b>trick points</b> for the tricks bid beyond six:</p>
      <ul><li>♣ and ♦: 20 a trick. ♥ and ♠: 30 a trick. NT: 40 for the first, 30 for each after.</li></ul>
      <p>100 or more trick points is a <b>game</b>: 3NT (40 + 30 + 30), 4♥, 4♠ (120), 5♣, 5♦ (100). A game earns a bonus of 300, or 500 when <b>vulnerable</b>. Less than game is a <b>part-score</b> and earns 50.</p>
      <p>Slams earn more: 12 tricks bid (small slam) 500, or 750 vulnerable; all 13 (grand slam) 1000, or 1500 vulnerable. Extra tricks score 20 or 30 each.</p>
      <p>If the contract fails, the defenders score 50 for each trick short, or 100 when declarer is vulnerable. Doubles raise these numbers.</p>
      <p>Vulnerability changes from deal to deal, as printed in the bar above the table. Being vulnerable means bigger bonuses but bigger penalties.</p>` }
  ];
  function renderLearn() {
    const L = LESSONS[lesson];
    $("viewLearn").innerHTML = '<h2>Learn bridge</h2><div class="lesson-nav">' + LESSONS.map((x, i) => '<button data-lesson="' + i + '" class="' + (i === lesson ? "on" : "") + '">' + (i + 1) + ". " + x.t + "</button>").join("") + '</div><div class="card-box"><h3>' + (lesson + 1) + ". " + L.t + "</h3>" + L.h() + "</div>" +
      '<div class="btns" style="margin-top:0">' + (lesson > 0 ? '<button class="btn" data-lesson="' + (lesson - 1) + '">← ' + LESSONS[lesson - 1].t + "</button>" : "<span></span>") + (lesson < LESSONS.length - 1 ? '<button class="btn main" data-lesson="' + (lesson + 1) + '">' + LESSONS[lesson + 1].t + " →</button>" : '<button class="btn main" data-tab="Play">Play a deal →</button>') + "</div>";
  }

  // ---------- Stats ----------
  function renderStats() {
    const pct = (a, b) => b ? Math.round((100 * a) / b) + "%" : "–";
    const avg = stats.deals ? Math.round(stats.total / stats.deals) : 0;
    let html = '<h2>Your stats</h2><div class="statgrid">' +
      '<div class="stat"><div class="n">' + stats.deals + '</div><div class="l">Deals played</div></div>' +
      '<div class="stat"><div class="n">' + (stats.total > 0 ? "+" : "") + stats.total + '</div><div class="l">Total score · ' + (avg > 0 ? "+" : "") + avg + " a deal</div></div>" +
      '<div class="stat"><div class="n">' + pct(stats.made, stats.declared) + '</div><div class="l">Contracts made when your side declared (' + stats.made + " of " + stats.declared + ")</div></div>" +
      '<div class="stat"><div class="n">' + pct(stats.beaten, stats.defended) + '</div><div class="l">Contracts beaten when you defended (' + stats.beaten + " of " + stats.defended + ")</div></div></div>";
    html += '<div class="card-box"><h3>Recent deals</h3>';
    if (!stats.history.length) html += "<p>No deals finished yet.</p>";
    else html += '<table class="hist">' + stats.history.slice(0, 15).map(h => "<tr><td>Deal " + h.n + "</td><td>" + esc(h.k) + (h.by >= 0 ? " by " + (h.by === 2 ? "you" : SEAT_NAME[h.by]) : "") + (h.tricks !== null && h.tricks !== undefined ? ", " + h.tricks + " tricks" : "") + "</td><td>" + (h.score > 0 ? "+" : "") + h.score + "</td></tr>").join("") + "</table>";
    html += "</div>";
    if (stats.best !== null) html += '<p style="font-size:13px;color:var(--text-secondary);margin:0 4px 10px">Best single deal: ' + (stats.best > 0 ? "+" : "") + stats.best + ". Stats stay on this device.</p>";
    html += '<button class="btn" data-act="reset-stats" style="width:100%">Clear stats</button>';
    $("viewStats").innerHTML = html;
  }

  // ---------- Settings ----------
  function renderSettings() {
    const row = (key, t, d) => '<div class="row-set"><div><div class="t">' + t + '</div><div class="d">' + d + '</div></div><label class="switch"><input type="checkbox" data-set="' + key + '"' + (settings[key] ? " checked" : "") + ' aria-label="' + esc(t) + '"><span></span></label></div>';
    $("viewSettings").innerHTML = "<h2>Settings</h2><div class=\"card-box\">" +
      row("skipBidding", "Skip the bidding", "The computer bids for all four players, including you, and you go straight to playing the cards.") +
      row("hints", "Show the Hint button", "Hints explain the suggested bid or card in plain words.") +
      row("showPoints", "Count my points", "Shows your high-card points under your hand.") +
      row("fourColour", "Four-colour suits", "Clubs green and diamonds orange, so all four suits look different. Off: the classic red and black.") +
      row("fast", "Faster computer play", "Shorter pauses between the computer's bids and cards.") +
      "</div>" +
      '<div class="card-box"><button class="btn main" data-act="new-from-settings" style="width:100%">Start a new deal</button>' +
      '<button class="btn" data-act="install" id="btnInstall" style="width:100%;margin-top:8px"' + (installEvt ? "" : " hidden") + ">Install the app</button>" +
      '<p style="font-size:13px;color:var(--text-secondary)">On a phone you can also add this page to your home screen from the browser\'s Share or menu button. It then works offline.</p></div>' +
      '<div class="card-box"><p style="margin:0">Part of the apps from the ICERM workshop "AI-assisted coding for Mathematical Exploration". <a href="../">All apps</a> · <a href="https://github.com/pervezali1/ICERM/tree/HEAD/bridge">Source code</a></p></div>' +
      '<div class="foot">Bridge · Version ' + VERSION + "</div>";
  }
  document.addEventListener("change", e => {
    const k = e.target.dataset && e.target.dataset.set;
    if (!k) return;
    settings[k] = e.target.checked;
    saveSettings();
    document.body.classList.toggle("two-colour", !settings.fourColour);
    if (k === "skipBidding" && G.phase === "bid") step();
  });

  // ---------- Install ----------
  let installEvt = null;
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvt = e; const b = $("btnInstall"); if (b) b.hidden = false; });
  function doInstall() { if (!installEvt) return; installEvt.prompt(); installEvt.userChoice.finally(() => { installEvt = null; const b = $("btnInstall"); if (b) b.hidden = true; }); }
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});

  // ---------- Start ----------
  const startTab = (location.hash || "").slice(1);
  const qs = new URLSearchParams(location.search);
  if (qs.get("seed")) {   // ?seed=…&deal=… opens a particular deal (for sharing or testing)
    G = fresh(Math.max(1, parseInt(qs.get("deal"), 10) || 1), parseInt(qs.get("seed"), 10) >>> 0);
    resetUi(); save(); step();
    history.replaceState(null, "", location.pathname + location.hash);
  } else if (!G) newDeal(); else { if (G.phase === "done") render(); else step(); }
  if (["learn", "stats", "settings"].includes(startTab)) showTab(startTab[0].toUpperCase() + startTab.slice(1));
  window.BridgeApp = { get state() { return G; }, newDeal, step, settings };
})();
