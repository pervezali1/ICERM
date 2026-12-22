"use strict";
const $ = id => document.getElementById(id);
const q = $("q"), list = $("list"), out = $("out"), lists = $("lists"), clearBtn = $("clear");
const ISSUES = "https://github.com/pervezali1/ICERM/issues/new";
let look = null, index = null, picks = [], active = -1, shown = null;
const files = new Map();

// ---------- small helpers
function el(tag, props, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null) n.append(c);
  return n;
}
const sd = (tag, text) => el(tag, { class: "sd", lang: "sd", dir: "rtl" }, text);
function icon(d) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [k, v] of Object.entries({ width: 22, height: 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) s.setAttribute(k, v);
  const p = document.createElementNS(s.namespaceURI, "path");
  p.setAttribute("d", d);
  s.append(p);
  return s;
}
const SPEAKER = "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11";
const STAR = "M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z";
const store = {
  get(k) { try { const v = JSON.parse(localStorage.getItem("icerm-dictionary-" + k)); return Array.isArray(v) ? v.filter(x => typeof x === "string") : []; } catch (e) { return []; } },
  set(k, v) { try { localStorage.setItem("icerm-dictionary-" + k, JSON.stringify(v)); } catch (e) { /* private browsing: lists last until the page closes */ } mem[k] = v; },
};
const mem = { saved: store.get("saved"), recent: store.get("recent") };

async function load(w) {
  const f = Lookup.file(w);
  if (!files.has(f)) {
    files.set(f, fetch("data/" + f).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }));
    files.get(f).catch(() => files.delete(f));
  }
  return (await files.get(f))[w];
}

// ---------- how it is said: record /ˈrekərd/ (noun), /rəˈkôrd/ (verb), each with an American and a British voice
let slow = false;
// The line under the TH of "this" is drawn by the page, because many fonts put the combining one in the wrong place.
const ipa = text => el("span", { class: "ipa" }, text.split("T\u035fH").flatMap((t, i) => i ? [el("u", null, "TH"), t] : [t]));
const signHelp = ([sign, as]) => el("span", null, el("b", null, ipa(sign)), " as in " + as);
function sayings(w, e, head) {
  const note = el("p", { class: "note", role: "status", hidden: true }), ways = e.p || [["", "", ""]], several = ways.length > 1;
  const button = (region, way, sound, label) => {
    const url = e.a ? Sound.file(w, region, way) : null, uk = region === "uk";
    if (url) Sound.ready(url).catch(() => {});
    const b = el("button", { type: "button", "aria-label": `Hear ${head}${label ? " as " + label : ""}, ${uk ? "British" : "American"} ${sound}`, onclick() {
      note.hidden = true;
      b.classList.add("on");
      Sound.play({ url, word: head, lang: uk ? "en-GB" : "en-US", slow }, problem => { b.classList.remove("on"); if (problem) { note.textContent = problem; note.hidden = false; } });
    } }, icon(SPEAKER), el("small", null, uk ? "UK" : "US"), sound ? ipa(sound) : null);
    return b;
  };
  const speed = el("button", { type: "button", class: "slow", "aria-pressed": String(slow), onclick() { slow = !slow; speed.setAttribute("aria-pressed", String(slow)); } }, "Slow");
  const rows = ways.map(([us, , uk, label], i) => el("div", { class: "say" }, several ? el("span", { class: "as" }, label) : null, button("us", i, us, label), button("uk", i, uk, label), i ? null : speed));
  const help = Sound.signs(ways.map(x => x[0]).join(" ")), american = ways.map(x => x[1]).filter(Boolean);
  return [rows, note, help.length || american.length || !e.a ? el("p", { class: "key" },
    help.map(signHelp),
    american.length ? el("span", null, "US in IPA: ", ipa(american.join(", "))) : null,
    e.a ? null : el("span", null, "Read by your device's own voice")) : null];
}

// ---------- an entry
function meanings(e) {
  const rows = [];
  const add = (terms, label, warn) => rows.push(el("div", { class: "mean" }, sd("p", terms.join("، ")), label ? el("span", { class: warn ? "tag warn" : "tag" }, label) : null));
  if (e.c) add(e.c);
  for (const [pos, terms] of e.s || []) add(terms, pos);
  if (e.k) add(e.k, "from Wiktionary");
  if (e.d) add(e.d, "AI draft, not checked yet", true);
  if (e.m) add(e.m, "1910 dictionary");
  return rows;
}
function entry(w, e, from) {
  const head = e.h || w;
  const star = el("button", { class: "icon", type: "button", "aria-pressed": String(mem.saved.includes(w)), "aria-label": "Save " + head, onclick() {
    const on = !mem.saved.includes(w);
    store.set("saved", on ? [w, ...mem.saved] : mem.saved.filter(x => x !== w));
    star.setAttribute("aria-pressed", String(on));
    drawLists();
  } }, icon(STAR));
  const report = ISSUES + "?" + new URLSearchParams({ title: `Dictionary: ${head}`, body: `Word: ${head}\nSindhi shown: ${[...(e.s || []).map(x => x[1]), e.k, e.d, e.m, e.c].flat().filter(Boolean).join("، ")}\n\nWhat should it say?\n` });
  const share = el("button", { type: "button", async onclick() {
    const url = location.origin + location.pathname + "#" + encodeURIComponent(w);
    try {
      if (navigator.share) await navigator.share({ title: head, url });
      else { await navigator.clipboard.writeText(url); share.textContent = "Link copied"; }
    } catch (err) { if (err.name !== "AbortError") share.textContent = url; }
  } }, "Share this word");
  return el("article", { class: "card" },
    el("div", { class: "head" }, el("h2", { lang: "en" }, head), star),
    from ? el("p", { class: "note" }, "Showing ", el("b", null, head), ` for “${from}”.`) : null,
    sayings(w, e, head),
    e.b ? el("p", { class: "form" }, "A form of ", el("a", { href: "#" + encodeURIComponent(e.b) }, e.b), ".") : null,
    el("h3", null, "Meaning in Sindhi", sd("span", "معنيٰ")),
    meanings(e),
    el("h3", null, "Explanation in English"),
    e.v ? el("p", { class: "note", style: "margin:0 0 8px" }, "Another spelling of ", el("b", null, e.v), ".") : null,
    e.o ? el("span", { class: "tag" }, e.o === 1 ? "Old or rare word" : "Informal or rude word") : null,
    e.e ? e.e.map(([pos, defs]) => [el("p", { class: "pos" }, pos), el("ol", null, defs.map(([d, x]) => el("li", null, d, x ? el("span", { class: "ex" }, "“" + x + "”") : null)))])
      : el("p", { class: "note", style: "margin:0" }, e.b ? ["See ", el("a", { href: "#" + encodeURIComponent(e.b) }, e.b), " for the explanation."] : "There is no English explanation for this one yet."),
    el("div", { class: "foot" }, share, el("a", { href: report, target: "_blank", rel: "noopener" }, "Report a mistake (on GitHub)")));
}

let turn = 0;
async function show(raw) {
  const me = ++turn, r = look.find(raw), typed = Lookup.normal(raw);
  if (!r) {
    const near = look.near(typed, 6);
    shown = null;
    document.title = "English to Sindhi Dictionary";
    out.replaceChildren(el("div", { class: "card" }, el("p", { style: "margin:0" }, el("b", null, typed || raw.trim()), " is not in this dictionary yet."),
      near.length ? [el("p", { class: "note" }, "Did you mean:"), el("div", { class: "words", style: "margin-top:10px" }, near.map(chip))] : null));
    return;
  }
  let e;
  try { e = await load(r.word); } catch (err) {
    if (me === turn) out.replaceChildren(el("div", { class: "card", role: "alert" }, "This word could not be loaded. Check your internet connection and try again."));
    return;
  }
  if (me !== turn) return;
  shown = r.word;
  document.title = `${e.h || r.word} in Sindhi · English to Sindhi Dictionary`;
  out.replaceChildren(entry(r.word, e, r.from));
  store.set("recent", [r.word, ...mem.recent.filter(x => x !== r.word)].slice(0, 20));
  drawLists();
}
const go = w => { const h = "#" + encodeURIComponent(w); if (location.hash === h) show(w); else location.hash = h; };
const chip = w => el("button", { type: "button", lang: "en", onclick: () => { go(w); scrollTo({ top: 0 }); } }, w);

function group(name, words, clear) {
  return [el("div", { class: "bar" }, el("h2", null, name), clear ? el("button", { type: "button", onclick: clear }, "Clear") : null), el("div", { class: "words" }, words.map(chip))];
}
function drawLists() {
  const parts = [], recent = mem.recent.filter(w => w !== shown);
  if (mem.saved.length) parts.push(...group("Saved words", mem.saved));
  if (recent.length) parts.push(...group("Recent words", recent.slice(0, 12), () => { store.set("recent", []); drawLists(); }));
  if (!shown && !recent.length) parts.push(...group("Try one of these", ["hope", "river", "school", "beautiful", "friend", "learn"]));
  lists.replaceChildren(...parts);
}

// ---------- search box
function suggest() {
  const t = Lookup.normal(q.value);
  clearBtn.hidden = !q.value;
  picks = [];
  if (t && look) {
    const r = look.find(t);
    if (r && r.from) picks.push({ word: r.word, note: "for " + r.from });
    for (const w of look.starts(t, 8)) if (!picks.some(p => p.word === w)) picks.push({ word: w });
    if (!picks.length && t.length > 2) for (const w of look.near(t, 6)) picks.push({ word: w, note: "did you mean" });
    picks = picks.slice(0, 8);
  }
  active = -1;
  draw();
}
function draw() {
  list.hidden = !picks.length;
  q.setAttribute("aria-expanded", String(!!picks.length));
  list.replaceChildren(...picks.map((p, i) => el("li", { id: "s" + i, role: "option", "aria-selected": String(i === active), onmousedown: e => e.preventDefault(), onclick: () => choose(p.word) }, el("span", null, p.word), p.note ? el("small", null, p.note) : null)));
  if (active >= 0) { q.setAttribute("aria-activedescendant", "s" + active); list.children[active].scrollIntoView({ block: "nearest" }); } else q.removeAttribute("aria-activedescendant");
}
function shut() { picks = []; active = -1; draw(); }
function choose(w) { q.value = w; clearBtn.hidden = false; shut(); q.blur(); go(w); }
q.addEventListener("input", suggest);
q.addEventListener("focus", () => { if (q.value) { q.select(); } });
q.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== q) shut(); }, 120));
q.addEventListener("keydown", e => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    if (!picks.length) { suggest(); return; }
    e.preventDefault();
    const n = picks.length + 1;
    active = (active + 1 + (e.key === "ArrowDown" ? 1 : n - 1)) % n - 1;
    draw();
  } else if (e.key === "Enter") {
    e.preventDefault();
    if (active >= 0) choose(picks[active].word);
    else if (Lookup.normal(q.value)) choose(q.value.trim());
  } else if (e.key === "Escape") shut();
});
clearBtn.addEventListener("click", () => { q.value = ""; suggest(); q.focus(); });

function route() {
  let w = "";
  try { w = decodeURIComponent(location.hash.slice(1)); } catch (e) { w = location.hash.slice(1); }
  if (!w.trim()) { turn++; shown = null; out.replaceChildren(); document.title = "English to Sindhi Dictionary"; drawLists(); return; }
  if (document.activeElement !== q) { q.value = w; clearBtn.hidden = false; }
  show(w);
}

(async function start() {
  drawLists();
  $("signs").append(...Sound.KEY.map(signHelp));
  try {
    const r = await fetch("data/index.json");
    if (!r.ok) throw new Error(r.status);
    index = await r.json();
  } catch (e) {
    out.replaceChildren(el("div", { class: "card", role: "alert" }, "The word list could not be loaded. Check your internet connection and reload the page."));
    return;
  }
  look = Lookup.make(index);
  const s = index.stats, f = n => n.toLocaleString("en-US");
  $("counts").textContent = `${f(s.words)} English words and phrases with their meaning in Sindhi. ${f(s.english)} of them have an explanation in English. ${f(s.drafts)} have an AI draft that is still to be checked.`;
  addEventListener("hashchange", route);
  route();
  if (q.value && document.activeElement === q) suggest();
  if (!location.hash && matchMedia("(hover: hover)").matches) q.focus();
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
