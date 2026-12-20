// Bridge Master: reading and writing PBN (Portable Bridge Notation), the plain-text format bridge programs and clubs
// use for deals (version 9). Writes the tags Event, Site, Date, Board, Dealer, Vulnerable, Deal, Scoring, Declarer,
// Contract, Result and the Auction and Play sections. Reads the same, one or more games in a file; other tags,
// comments ({...} and ; lines), notes (=1=) and suffixes (! ?) are skipped. Everything read is checked against the
// rules: the 52 cards, legal calls in turn, legal cards in turn.
(function (root) {
  "use strict";
  const req = typeof require !== "undefined" ? require : null;
  const E = root.BridgeEngine || (req && req("./engine.js"));
  const { suitOf, rankOf } = E;

  const SEATS = "NESW", STRAINS = ["C", "D", "H", "S", "NT"], RANK_CH = "23456789TJQKA", SUIT_CH = "CDHS";
  const VUL_OUT = ["None", "NS", "EW", "All"];
  const vulText = v => VUL_OUT[(v[0] ? 1 : 0) + (v[1] ? 2 : 0)];
  function vulFrom(t) {
    const x = String(t || "").trim().toLowerCase();
    if (["none", "love", "-", ""].includes(x)) return [false, false];
    if (x === "ns") return [true, false];
    if (x === "ew") return [false, true];
    if (["all", "both"].includes(x)) return [true, true];
    return null;
  }
  const callOut = c => c.t === "pass" ? "Pass" : c.t === "x" ? "X" : c.t === "xx" ? "XX" : c.level + STRAINS[c.strain];
  function callIn(tok) {
    const t = tok.toUpperCase();
    if (t === "PASS" || t === "P") return { t: "pass" };
    if (t === "X" || t === "DBL") return { t: "x" };
    if (t === "XX" || t === "RDBL") return { t: "xx" };
    const m = /^([1-7])(C|D|H|S|NT|N)$/.exec(t);
    return m ? { t: "bid", level: +m[1], strain: m[2] === "N" ? 4 : STRAINS.indexOf(m[2]) } : null;
  }
  const cardOut = c => SUIT_CH[suitOf(c)] + RANK_CH[rankOf(c)];
  function cardIn(tok) {
    const m = /^([CDHS])(10|[2-9TJQKA])$/.exec(tok.toUpperCase());
    return m ? SUIT_CH.indexOf(m[1]) * 13 + RANK_CH.indexOf(m[2] === "10" ? "T" : m[2]) : null;
  }
  const contractOut = k => !k ? "Pass" : k.level + STRAINS[k.strain] + (k.doubled === 2 ? "XX" : k.doubled ? "X" : "");
  const pbnDate = d => d.getFullYear() + "." + String(d.getMonth() + 1).padStart(2, "0") + "." + String(d.getDate()).padStart(2, "0");
  const q = v => '"' + String(v).replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';

  // ---------- Writing ----------
  // g: { hands0, dealer, vul, dealNo, calls?, tricks? [{ cards: [{ seat, card }] }], contract?, result?, title?, date?, scoring? }
  function format(g) {
    const L = [];
    const tag = (k, v) => L.push("[" + k + " " + q(v) + "]");
    tag("Event", g.title || "Bridge Master");
    tag("Site", "Bridge Master");
    tag("Date", pbnDate(g.date ? new Date(g.date) : new Date()));
    tag("Board", g.dealNo || 1);
    tag("Dealer", SEATS[g.dealer]);
    tag("Vulnerable", vulText(g.vul));
    tag("Deal", E.dealText(g.hands0));
    if (g.scoring) tag("Scoring", g.scoring);
    const done = g.calls && g.calls.length && E.auctionState(g.dealer, g.calls).over;
    if (done) {
      const k = E.contractOf(g.dealer, g.calls);
      tag("Declarer", k ? SEATS[k.declarer] : "");
      tag("Contract", contractOut(k));
      if (k && g.tricks && g.tricks.length === 13) tag("Result", g.tricks.filter(t => (t.winner !== undefined ? t.winner : E.trickWinner(t.cards, k.strain)) % 2 === k.declarer % 2).length);
    }
    if (g.calls && g.calls.length) {
      tag("Auction", SEATS[g.dealer]);
      for (let i = 0; i < g.calls.length; i += 4) L.push(g.calls.slice(i, i + 4).map(callOut).join(" "));
    }
    const k = done ? E.contractOf(g.dealer, g.calls) : null;
    if (k && g.tricks && g.tricks.length) {
      const first = (k.declarer + 1) % 4;               // the opening leader: each line lists the cards from this seat on
      tag("Play", SEATS[first]);
      for (const t of g.tricks) L.push([0, 1, 2, 3].map(i => { const p = t.cards.find(x => x.seat === (first + i) % 4); return p ? cardOut(p.card) : "-"; }).join(" "));
      if (g.tricks.length < 13) L.push("*");
    }
    return L.join("\n") + "\n";
  }
  const formatAll = games => games.map(format).join("\n");

  // ---------- Reading ----------
  // Splits a file into games: tags and the lines of the Auction and Play sections.
  function scan(text) {
    const src = String(text || "").replace(/\r\n?/g, "\n").replace(/\{[^}]*\}/g, " ");
    const games = [];
    let cur = null, section = null;
    const flush = () => { if (cur && Object.keys(cur.tags).length) games.push(cur); cur = null; section = null; };
    for (const raw of src.split("\n")) {
      const line = raw.replace(/^\s*;.*$/, "").replace(/^%.*$/, "").trim();
      if (!line) { flush(); continue; }
      const m = /^\[\s*(\w+)\s+"((?:[^"\\]|\\.)*)"\s*\]$/.exec(line);
      if (m) {
        if (!cur) cur = { tags: {}, auction: [], play: [] };
        else if (cur.tags[m[1]] !== undefined && m[1] === "Event") { flush(); cur = { tags: {}, auction: [], play: [] }; }
        cur.tags[m[1]] = m[2].replace(/\\(.)/g, "$1");
        section = m[1] === "Auction" ? "auction" : m[1] === "Play" ? "play" : null;
        continue;
      }
      if (!cur || !section) continue;
      const toks = line.replace(/=\d+=/g, " ").replace(/\$\d+/g, " ").split(/\s+/).filter(Boolean);
      if (section === "auction") cur.auction.push(...toks);
      else cur.play.push(toks);
    }
    flush();
    return games;
  }
  // One game read into what the app needs. Returns { ok, error?, hands0, dealer, vul, dealNo, calls, tricks, title, tags }.
  // calls: the auction if it is given and legal (finished or not); tricks: the play if given, legal and the auction
  // is finished (complete tricks only).
  function readGame(gm) {
    const t = gm.tags;
    const out = { ok: false, tags: t, title: t.Event && t.Event !== "?" ? t.Event : "", dealNo: Math.max(1, Math.min(9999, parseInt(t.Board, 10) || 1)), calls: [], tricks: [], notes: [] };
    const hands0 = t.Deal ? E.dealFromText(t.Deal) : null;
    if (!hands0) { out.error = t.Deal ? "The Deal tag is not a full deal of 52 different cards." : "No Deal tag."; return out; }
    out.hands0 = hands0;
    const info = E.boardInfo(out.dealNo);
    const d = SEATS.indexOf(String(t.Dealer || "").trim().toUpperCase());
    out.dealer = d >= 0 && t.Dealer ? d : info.dealer;
    out.vul = vulFrom(t.Vulnerable) || info.vul.slice();
    if (t.Vulnerable !== undefined && !vulFrom(t.Vulnerable)) out.notes.push("Vulnerability \"" + t.Vulnerable + "\" not understood: the board's was used.");
    // the auction
    if (t.Auction !== undefined && gm.auction.length) {
      const calls = [];
      let bad = null;
      for (const tok0 of gm.auction) {
        const tok = tok0.replace(/[!?]+$/, "");
        if (!tok || tok === "-" || tok === "+") continue;
        if (tok === "*") break;
        if (tok.toUpperCase() === "AP") { while (!E.auctionState(out.dealer, calls).over) calls.push({ t: "pass" }); break; }
        const c = callIn(tok);
        if (!c || !E.isLegal(out.dealer, calls, c)) { bad = tok0; break; }
        calls.push(c);
        if (E.auctionState(out.dealer, calls).over) break;
      }
      if (bad) out.notes.push("The auction stops at \"" + bad + "\", which is not a legal call there.");
      out.calls = calls;
    }
    // the play
    const st = out.calls.length ? E.auctionState(out.dealer, out.calls) : null;
    const k = st && st.over ? E.contractOf(out.dealer, out.calls) : null;
    if (k && t.Play !== undefined && gm.play.length) {
      const first = SEATS.indexOf(String(t.Play).trim().toUpperCase());
      const hands = hands0.map(h => h.slice());
      let leader = (k.declarer + 1) % 4, bad = null;
      if (first !== leader) out.notes.push("The Play section starts with the wrong player, so it was left out.");
      else for (const row of gm.play) {
        if (row[0] === "*") break;
        const bySeat = {};
        row.slice(0, 4).forEach((tok, i) => { bySeat[(first + i) % 4] = tok; });
        const trick = [];
        for (let i = 0; i < 4; i++) {
          const seat = (leader + i) % 4, c = cardIn(String(bySeat[seat] || "").replace(/[!?]+$/, ""));
          if (c === null || !hands[seat].includes(c) || !E.legalPlays(hands[seat], trick).includes(c)) { bad = bySeat[seat] || "-"; break; }
          trick.push({ seat, card: c });
        }
        if (bad) break;
        for (const p of trick) hands[p.seat] = hands[p.seat].filter(c => c !== p.card);
        const w = E.trickWinner(trick, k.strain);
        out.tricks.push({ leader, cards: trick, winner: w });
        leader = w;
        if (out.tricks.length === 13) break;
      }
      if (bad) out.notes.push("The play stops at trick " + (out.tricks.length + 1) + " (\"" + bad + "\" is not a legal card there).");
    }
    out.ok = true;
    return out;
  }
  const parse = text => scan(text).map(readGame);

  const api = { format, formatAll, parse, scan, readGame, callIn, callOut, cardIn, cardOut, vulText, vulFrom, contractOut };
  root.BridgePBN = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
