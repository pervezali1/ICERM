"use strict";
// Learn English: the grammar lessons (data/grammar.json, written in tools/grammar.txt). pages.js calls this for #/learn.
// A lesson has its rules at the top, parts that open with a tap, and practice questions.
const Grammar = (function () {
  let lessons = null, voice = store.get("voice")[0] === "uk" ? "uk" : "us";
  const load = async () => lessons || (lessons = await data("grammar.json"));
  // *Stars* in the lessons stand for bold.
  const bold = t => t.split("*").map((x, i) => i % 2 ? el("b", null, x) : x);
  const rich = t => bold(t).map(x => typeof x === "string" ? mixed(x) : x);
  const plain = t => t.replaceAll("*", "");
  const address = (l, part) => `#/learn/${l.id}${part ? "/" + part : ""}`;

  // The example sentences are recorded in both voices. One choice of voice holds for all of them.
  const clip = name => `audio/${voice}/grammar/${name}.mp3`;
  function listen(text, name, note) {
    const b = el("button", { type: "button", class: "icon", "aria-label": T("Hear: {0}", plain(text)), onclick() {
      note.hidden = true;
      b.classList.add("on");
      Sound.play({ url: clip(name), word: plain(text), lang: voice === "uk" ? "en-GB" : "en-US", slow }, problem => { b.classList.remove("on"); if (problem) { note.textContent = T(problem); note.hidden = false; } });
    } }, icon("speaker", 20));
    Sound.ready(clip(name)).catch(() => {});
    return b;
  }
  function voices() {
    const pick = (v, text, name) => el("button", { type: "button", class: "slow", "aria-label": name, "aria-pressed": String(v === voice), onclick(e) {
      voice = v;
      store.set("voice", [v]);
      for (const b of e.currentTarget.parentNode.querySelectorAll("[data-voice]")) b.setAttribute("aria-pressed", String(b.dataset.voice === v));
    }, "data-voice": v }, text);
    return el("div", { class: "say voice", role: "group", "aria-label": T("Voice of the examples") }, icon("speaker", 20), pick("us", T("US"), T("American voice")), pick("uk", T("UK"), T("British voice")), slowly());
  }

  // ---------- the pieces of a lesson
  function table(l, head, rows) {
    const cell = (tag, t, first) => { const [text, to] = t.split(" >"); return el(tag, tag === "th" ? { scope: first ? "row" : "col" } : null, to ? el("a", { href: address(l, to) }, text) : bold(text)); };
    return el("div", { class: "wide-table" }, el("table", null, el("thead", null, el("tr", null, head.map(h => cell("th", h)))), el("tbody", null, rows.map(r => el("tr", null, r.map((t, i) => cell(i ? "td" : "th", t, !i)))))));
  }
  const small = text => el("p", { class: "label" }, text);
  function piece(l, note, [kind, ...x]) {
    if (kind === "text") return el("p", null, rich(x[0]));
    if (kind === "use") return el("ul", null, x[0].map(t => el("li", null, rich(t))));
    if (kind === "table") return table(l, ...x);
    if (kind === "form") return el("div", { class: "form" }, small(T("How to make it")), el("p", null, x[0]));
    if (kind === "with") return [small(T("Words that often go with it")), el("p", null, x[0])];
    if (kind === "yes" || kind === "no" || kind === "ask") return el("p", { class: "way" }, el("b", { "aria-hidden": "true" }, { yes: "+", no: "−", ask: "?" }[kind]), x[0]);
    if (kind === "ex") { const [t, s, name] = x; return el("div", { class: "example" }, listen(t, name, note), el("div", null, el("p", null, bold(t)), sd("p", s))); }
    if (kind === "pair") {
      const [a, b, sa, sb, na, nb] = x, one = (label, t, s, name) => el("div", { class: "example" }, listen(t, name, note), el("div", null, small(label), el("p", null, bold(t)), sd("p", s)));
      return el("div", { class: "pair" }, one(l.names[0], a, sa, na), one(l.names[1], b, sb, nb));
    }
    if (kind === "not") return el("div", { class: "wrong" }, small(T("Common mistake")), el("p", null, el("span", { role: "img", "aria-label": T("Wrong:") }, "✗"), el("s", null, x[0])), el("p", null, el("span", { role: "img", "aria-label": T("Right:") }, "✓"), el("b", null, x[1])), el("p", null, bold(x[2])));
    return null;
  }
  const sindhiName = x => x.sd ? el("p", { class: "note", dir: inSindhi() ? "rtl" : null }, T("In Sindhi: {0}", sd("span", x.sd))) : null;
  const pieces = (l, body, note) => body.map(p => piece(l, note, p));

  // ---------- the list of lessons, for the Learn page
  const list = () => el("div", { class: "lessons" }, lessons.map((l, i) => el("a", { href: address(l) }, el("b", { class: "n", "aria-hidden": "true" }, String(i + 1)), en("span", [el("b", null, l.name), el("small", null, l.line)]), icon("next", 20))));

  async function lesson(id, part) {
    await load();
    const l = lessons.find(x => x.id === id);
    if (!l) return null;
    document.title = `${l.name} · ${T("Sindhi Dictionary")}`;
    if (part === "practise") return [heading(l.name, address(l)), quiz(l)];
    const note = quiet(), next = lessons[lessons.indexOf(l) + 1];
    const rows = l.parts.map(p => {
      const row = el("details", { class: "row", ontoggle: () => fill() }, el("summary", null, el("span", null, p.name), el("small", null, p.line)));
      function fill() {
        if (!row.open || row.children.length > 1) return;
        const help = quiet();
        row.append(el("div", { class: "in" }, sindhiName(p), pieces(l, p.body, help), help));
      }
      if (p.id === part) {
        row.open = true;
        fill();
        setTimeout(() => { row.firstChild.focus({ preventScroll: true }); row.scrollIntoView({ block: "start" }); });
      }
      return row;
    });
    return [heading(l.name, "#/learn"),
      el("div", { class: "grammar", lang: "en", dir: "ltr" },
        el("div", { class: "card" }, sindhiName(l), pieces(l, l.body, note), note),
        voices(), el("div", { class: "rows" }, rows),
        el("a", { class: "gold", href: address(l, "practise") }, icon("cap", 20), T("Practise: {0} questions", number(l.quiz.length))),
        next ? el("p", { class: "note" }, el("a", { href: address(next) }, T("Next lesson: {0}", next.name))) : null, by())];
  }
  const by = () => el("p", { class: "note" }, T("The lessons and their Sindhi were written by an AI. No teacher and no Sindhi reader has checked them yet."));

  // ---------- practice: one question after the other, with the reason after each answer
  function quiz(l) {
    const box = el("div", { class: "grammar", lang: "en", dir: "ltr" }), mix = a => a.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    function start() {
      const all = mix(l.quiz);
      let at = 0, right = 0;
      const ask = () => {
        if (at === all.length) {
          box.replaceChildren(el("div", { class: "card flash" }, el("p", { class: "ans" }, T("{0} of {1} right", number(right), number(all.length))), el("p", null, T(right === all.length ? "Well done!" : "Look at the lesson again for the ones you missed."))),
            el("div", { class: "two" }, el("a", { class: "wide", href: address(l) }, T("Back to the lesson")), el("button", { type: "button", class: "gold", onclick: start }, T("Once more"))));
          return;
        }
        const [question, answer, ...rest] = all[at++], why = rest.pop(), result = el("div", { class: "result", role: "status" });
        const options = mix([answer, ...rest]).map(t => el("button", { type: "button", onclick(e) {
          const good = t === answer;
          if (good) right++;
          for (const b of options) { b.disabled = true; if (b.textContent === answer) b.classList.add("good"); }
          if (!good) e.currentTarget.classList.add("bad");
          const on = el("button", { type: "button", class: "gold", onclick: ask }, T(at === all.length ? "See the result" : "Next question"));
          result.replaceChildren(el("p", null, el("b", null, good ? "✓ " + T("Right!") : "✗ " + T("The answer is: {0}", answer))), el("p", null, why), on);
          on.focus({ preventScroll: true });
          on.scrollIntoView({ block: "nearest" });
        } }, t));
        box.replaceChildren(el("p", { class: "note" }, T("Question {0} of {1}", number(at), number(all.length))), el("div", { class: "card quiz" }, el("p", { class: "what" }, bold(question).map(x => typeof x === "string" ? x.replace("___", "______") : x)), el("div", { class: "options" }, options), result));
      };
      ask();
    }
    start();
    return box;
  }

  return { load, list, lesson, by };
})();
