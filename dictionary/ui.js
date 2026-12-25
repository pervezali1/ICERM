"use strict";
// Small helpers that app.js, pages.js and offline.js share.
const $ = id => document.getElementById(id);

function el(tag, props, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) n.append(c);
  return n;
}
// Text whose language does not follow the switch: a Sindhi word, an English explanation.
const sd = (tag, text, more) => el(tag, { class: "sd" + (more ? " " + more : ""), lang: "sd", dir: "rtl" }, text);
const en = (tag, text, more) => el(tag, { class: more, lang: "en", dir: "ltr" }, text);

const ICONS = {
  speaker: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11",
  mark: "M6.5 3.5h11a1 1 0 0 1 1 1v16L12 16l-6.5 4.5v-16a1 1 0 0 1 1-1z",
  book: "M12 6.5C10 4.8 7 4.2 3 4.3v14.2c4-.1 7 .6 9 2.2 2-1.6 5-2.3 9-2.2V4.3c-4-.1-7 .5-9 2.2zM12 6.5v14.2",
  quote: "M4 13.5h5.5V7H4zM9.5 13.5c0 2.3-1.4 3.7-3.7 4M14.5 13.5H20V7h-5.5zM20 13.5c0 2.3-1.4 3.7-3.7 4",
  bubble: "M5.5 4.500h13a2 2 0 0 1 2 2v8.500a2 2 0 0 1-2 2H11L6.500 20.500V17h-1a2 2 0 0 1-2-2V6.500a2 2 0 0 1 2-2zM8 9h8M8 12.500h5",
  spark: "M10.500 4.500c.9 5 2.500 6.600 7.500 7.500-5 .9-6.600 2.500-7.500 7.500-.9-5-2.500-6.600-7.500-7.500 5-.9 6.600-2.500 7.500-7.500zM18.500 3v4.500M16.250 5.250h4.500M19 16.500v3.500M17.250 18.250h3.500",
  cap: "M12 4.5 1.8 9.5 12 14.5l10.2-5zM6 11.7v4.6c1.7 1.5 3.7 2.2 6 2.2s4.3-.7 6-2.2v-4.6M22.2 9.5v5.5",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.500V12l3.200 2.200",
  swap: "M4 8.500h14.500L15 5M20 15.500H5.500L9 19",
  fork: "M4 12h5c3 0 3-6 6-6h5M9 12c3 0 3 6 6 6h5M17 3l3 3-3 3M17 15l3 3-3 3",
  blocks: "M4 4h7v7H4zM13.500 4h6.500v7h-6.500zM4 13.500h7V20H4zM16.800 13.200 20 16.800l-3.200 3.500-3.300-3.500z",
  bulb: "M9.500 17.500h5M10.500 20.500h3M12 3.500a6 6 0 0 0-3.600 10.800c.7.6 1.100 1.300 1.100 2.200v1h5v-1c0-.9.4-1.600 1.100-2.200A6 6 0 0 0 12 3.500z",
  letters: "M2.500 17 7 5l4.500 12M4 13h6M14 10.500c0 5 7.500 5 7.500 0M17.750 18.200h.01M17.750 21.200h.01",
  camera: "M4.500 7.500h3L9 5h6l1.500 2.500h3a1.500 1.500 0 0 1 1.500 1.500v8.500a1.500 1.500 0 0 1-1.500 1.500h-15A1.500 1.500 0 0 1 3 17.500V9a1.500 1.500 0 0 1 1.500-1.500zM12 9.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z",
  picture: "M5 4.500h14A1.500 1.500 0 0 1 20.500 6v12a1.500 1.500 0 0 1-1.500 1.500H5A1.500 1.500 0 0 1 3.500 18V6A1.500 1.500 0 0 1 5 4.500zM3.500 16l4.500-4.500 4 4 3-3 5.500 5M15.500 8.500h.01",
  down: "M12 5v14M6.500 13.500 12 19l5.500-5.500",
  next: "M9 5l7 7-7 7", back: "M15 5l-7 7 7 7",
};
function icon(name, size) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [k, v] of Object.entries({ width: size || 22, height: size || 22, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) s.setAttribute(k, v);
  const p = document.createElementNS(s.namespaceURI, "path");
  p.setAttribute("d", ICONS[name]);
  s.append(p);
  return s;
}

// Saved and recent words stay on the device. A saying is kept as "/say/its-name", a word as itself.
const mem = {};
const store = {
  get(k) { try { const v = JSON.parse(localStorage.getItem("icerm-dictionary-" + k)); return Array.isArray(v) ? v.filter(x => typeof x === "string") : []; } catch (e) { return []; } },
  set(k, v) { mem[k] = v; try { localStorage.setItem("icerm-dictionary-" + k, JSON.stringify(v)); } catch (e) { /* private browsing: lists last until the page closes */ } },
};
// A word kept under its old spelling goes on under the new one.
const kept = name => [...new Set(store.get(name).map(w => /^[\u0600-\u06ff]/.test(w) ? Lookup.bare(w) : w))];
mem.saved = kept("saved");
mem.recent = kept("recent");

// Data files, each fetched once.
const fetched = new Map();
function data(name) {
  if (!fetched.has(name)) {
    fetched.set(name, fetch("data/" + name).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }));
    fetched.get(name).catch(() => fetched.delete(name));
  }
  return fetched.get(name);
}

const number = n => n.toLocaleString("en-US");
const link = (hash, ...kids) => el("a", { href: "#" + (hash[0] === "/" ? hash.split("/").map(encodeURIComponent).join("/") : encodeURIComponent(hash)) }, kids);
const isSindhi = t => /[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]/.test(t);
// English with Sindhi words in it: each piece in its own letters and direction.
const mixed = t => t.split(/([\u0600-\u06ff][\u0600-\u06ff ،]*[\u0600-\u06ff]|[\u0600-\u06ff])/).map((x, i) => i % 2 ? sd("span", x) : x);
// The name of a page, with a way back.
const heading = (text, back) => el("div", { class: "title" }, back ? el("a", { class: "icon", href: back, "aria-label": T("Back") }, icon("back")) : null, el("h2", null, text));
const failed = () => el("div", { class: "card", role: "alert" }, T("This page could not be loaded. Check your internet connection and try again."));
const draft = text => el("span", { class: "tag warn" }, T(text || "AI draft, not checked yet"));

// The round button that saves a word or a saying, and the wide one of the word of the day.
function saver(key, name, wide) {
  const on = () => mem.saved.includes(key);
  const words = () => wide ? [icon("mark", 18), T(on() ? "Saved" : "Save word")] : [icon("mark")];
  const b = el("button", { class: wide ? "gold" : "icon", type: "button", "aria-pressed": String(on()), "aria-label": T("Save {0}", name), onclick() {
    store.set("saved", on() ? mem.saved.filter(x => x !== key) : [key, ...mem.saved]);
    b.setAttribute("aria-pressed", String(on()));
    b.replaceChildren(...words());
  } }, words());
  return b;
}

// Shares a link through the device's own menu. Where there is none the link is copied, and where that fails too it is
// shown: say() gets the words that tell so.
async function pass(what, say) {
  if (navigator.share) try { await navigator.share(what); return; } catch (err) { if (err.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(what.url); say(T("Link copied")); } catch (err) { say(what.url); }
}
const ISSUES = "https://github.com/pervezali1/ICERM/issues/new";
// "Share" and "Report a mistake" under a word or a saying.
function foot(name, key, shown) {
  const url = location.origin + location.pathname + link(key).getAttribute("href");
  const share = el("button", { type: "button", onclick: () => pass({ title: name, url }, t => { share.textContent = t; }) }, T("Share"));
  const report = ISSUES + "?" + new URLSearchParams({ title: `Dictionary: ${name}`, body: `Entry: ${name}\nShown now: ${shown}\n\nWhat should it say?\n` });
  return el("div", { class: "foot" }, share, el("a", { href: report, target: "_blank", rel: "noopener" }, T("Report a mistake (on GitHub)")));
}

// ---------- the sound of an English word or saying
let slow = false;
// The line under the TH of "this" is drawn by the page, because many fonts put the combining one in the wrong place.
const ipa = text => el("span", { class: "ipa" }, text.split("T\u035fH").flatMap((t, i) => i ? [el("u", null, "TH"), t] : [t]));
// One button: url is the recorded clip, or null when the device's own voice reads the words.
function hear(note, words, region, url, sound, label) {
  const uk = region === "uk";
  if (url) Sound.ready(url).catch(() => {});
  const b = el("button", { type: "button", "aria-label": [T(uk ? "Hear {0}, British" : "Hear {0}, American", words), label && labelled(label), sound].filter(Boolean).join(" "), onclick() {
    note.hidden = true;
    b.classList.add("on");
    Sound.play({ url, word: words, lang: uk ? "en-GB" : "en-US", slow }, problem => { b.classList.remove("on"); if (problem) { note.textContent = T(problem); note.hidden = false; } });
  } }, icon("speaker"), el("small", null, T(uk ? "UK" : "US")), sound ? ipa(sound) : null);
  return b;
}
const slowly = () => {
  const b = el("button", { type: "button", class: "slow", "aria-pressed": String(slow), onclick() { slow = !slow; b.setAttribute("aria-pressed", String(slow)); } }, T("Slow"));
  return b;
};
const quiet = () => el("p", { class: "note", role: "status", hidden: true });
