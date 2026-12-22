"use strict";
// Learn English: the grammar lessons (data/grammar.json, written in tools/grammar.txt and tools/practice.txt). pages.js calls
// this for #/learn. #/learn/tenses is a lesson, #/learn/tenses/past-simple one topic of it, #/learn/tenses/level-2 its practice.
const Grammar = (function () {
  let lessons = null, voice = store.get("voice")[0] === "uk" ? "uk" : "us";
  const load = async () => lessons || (lessons = await data("grammar.json"));
  // *Stars* in the lessons stand for bold.
  const bold = t => t.split("*").map((x, i) => i % 2 ? el("b", null, x) : x);
  const rich = t => bold(t).map(x => typeof x === "string" ? mixed(x) : x);
  const plain = t => t.replaceAll("*", "");
  const address = (l, what) => `#/learn/${l.id}${what ? "/" + what : ""}`;
  // Each lesson has its colour and its picture. In the tenses the colour tells the time: present, past or future.
  const LOOK = { "parts-of-speech": ["indigo", "blocks"], tenses: ["red", "clock"], "active-passive": ["teal", "swap"], conditionals: ["earth", "fork"], "direct-indirect": ["plum", "bubble"] };
  const colour = (l, p) => { const time = p && l.id === "tenses" && p.id.split("-")[0]; return { present: "red", past: "indigo", future: "teal" }[time] || LOOK[l.id][0]; };
  const page = (tone, ...kids) => el("div", { class: "grammar " + tone, lang: "en", dir: "ltr" }, kids);
  const small = text => el("span", { class: "label" }, text);

  // ---------- practice results: the best of each level, kept on the device as "tenses/2=7"
  const PASS = 6;
  const best = (l, n) => { const x = store.get("practice").find(x => x.startsWith(`${l.id}/${n}=`)); return x ? +x.split("=")[1] : null; };
  const passed = (l, n) => best(l, n) >= PASS;
  const levelsDone = l => l.levels.filter((_, i) => passed(l, i + 1)).length;
  function keep(l, n, right) {
    if (right > (best(l, n) ?? -1)) store.set("practice", [...store.get("practice").filter(x => !x.startsWith(`${l.id}/${n}=`)), `${l.id}/${n}=${right}`]);
  }

  // ---------- the example sentences, recorded in both voices. One choice of voice holds for all of them.
  const clip = name => `audio/${voice}/grammar/${name}.mp3`;
  function listen(text, name, note) {
    const b = el("button", { type: "button", class: "play", "aria-label": T("Hear: {0}", plain(text)), onclick() {
      note.hidden = true;
      b.classList.add("on");
      Sound.play({ url: clip(name), word: plain(text), lang: voice === "uk" ? "en-GB" : "en-US", slow }, problem => { b.classList.remove("on"); if (problem) { note.textContent = T(problem); note.hidden = false; } });
    } }, icon("speaker", 22));
    Sound.ready(clip(name)).catch(() => {});
    return b;
  }
  function voices() {
    const pick = (v, text, name) => el("button", { type: "button", class: "slow", "aria-label": name, "aria-pressed": String(v === voice), "data-voice": v, onclick(e) {
      voice = v;
      store.set("voice", [v]);
      for (const b of e.currentTarget.parentNode.querySelectorAll("[data-voice]")) b.setAttribute("aria-pressed", String(b.dataset.voice === v));
    } }, text);
    return el("div", { class: "say", role: "group", "aria-label": T("Voice of the examples") }, pick("us", T("US"), T("American voice")), pick("uk", T("UK"), T("British voice")), slowly());
  }

  // ---------- the pieces of a topic
  const table = ([head, rows]) => el("div", { class: "panel wide-table" }, el("table", null, el("thead", null, el("tr", null, head.map(h => el("th", { scope: "col" }, h)))),
    el("tbody", null, rows.map(r => el("tr", null, r.map((t, i) => el(i ? "td" : "th", i ? null : { scope: "row" }, bold(t))))))));
  const crowded = ([kind, from, , text]) => kind === "point" && Math.abs(from - 50) < 10 + text.length;      // its words would touch "now"
  // A line of time with "now" in the middle. The words under it say the same, so screen readers skip the drawing.
  const timeline = ([marks, caption]) => el("div", { class: "time" }, el("div", { class: marks.some(crowded) ? "line low" : "line", "aria-hidden": "true" }, el("i", { class: "now", style: "left:50%" }, el("span", null, T("now"))),
    marks.map(([kind, from, to, text]) => el("i", { class: kind === "bar" ? "during" : kind, style: `left:${from}%;width:${to - from}%` }, text ? el("span", null, text) : null))), el("p", null, caption));
  const formula = text => el("div", { class: "panel form" }, small(T("How to make it")), el("p", null, text.split(/( \+ |, )/).map((x, i) => i % 2 ? x : el("span", null, x))));
  const example = (label, t, s, name, note) => el("div", { class: "example" }, listen(t, name, note), el("div", null, label ? small(label) : null, el("p", null, bold(t)), sd("p", s)));
  const points = list => el("ul", { class: "points" }, list.map(t => el("li", null, rich(t))));
  const versus = (names, a, b, why) => el("div", { class: "panel versus" }, [a, b].map((x, i) => el("p", null, names ? small(names[i]) : null, bold(x))), el("p", null, bold(why)));
  const because = why => why ? el("p", { class: "why" }, el("b", null, T("Why?")), " ", bold(why)) : null;
  function pieces(l, p) {
    const all = kind => p.body.filter(x => x[0] === kind).map(x => x.slice(1)), note = quiet(), ways = [["yes", "+"], ["no", "−"], ["ask", "?"]].flatMap(([k, sign]) => all(k).map(([t]) => [sign, t]));
    const heard = [...all("ex").map(([t, s, name, why]) => el("div", { class: "panel" }, example(null, t, s, name, note), because(why))),
      ...all("pair").map(([a, b, sa, sb, na, nb, why]) => el("div", { class: "panel" }, example(l.names[0], a, sa, na, note), el("div", { class: "turn" }, icon("down", 20)), example(l.names[1], b, sb, nb, note), because(why)))];
    return [
      all("text").map(([t]) => el("p", { class: "lead" }, rich(t))),
      all("table").map(table),
      all("use").map(([list]) => [ways.length ? el("h3", null, T("When to use it")) : null, points(list)]),
      all("form").map(([t]) => formula(t)),
      ways.length ? el("div", { class: "ways" }, ways.map(([sign, t]) => el("p", null, el("b", { "aria-hidden": "true" }, sign), t))) : null,
      all("with").map(([t]) => [el("h3", null, T("Words that often go with it")), el("p", { class: "chips" }, t.split(", ").map(w => [el("span", null, w), " "]))]),
      heard.length ? [el("div", { class: "bar" }, el("h3", null, T("Examples")), voices()), heard, note] : null,
      all("versus").map(x => [el("h3", null, T("Easily confused")), versus(null, ...x)]),
      all("tip").map(([t]) => el("div", { class: "tip" }, icon("bulb", 26), el("div", null, small(T("A quick test")), el("p", null, bold(t))))),
      all("not").map(([wrong, right, why]) => [el("h3", null, T("Common mistake")), el("div", { class: "panel not" },
        el("p", { class: "no" }, el("span", { role: "img", "aria-label": T("Wrong:") }, "✗"), el("s", null, wrong)), el("p", { class: "yes" }, el("span", { role: "img", "aria-label": T("Right:") }, "✓"), el("b", null, right)), el("p", null, bold(why)))])];
  }

  // ---------- the Learn page of the English app
  const dots = l => el("span", { class: "dots", role: "img", "aria-label": T("{0} of {1} levels passed", number(levelsDone(l)), number(l.levels.length)) }, l.levels.map((_, i) => el("i", { class: passed(l, i + 1) ? "on" : null })));
  function home() {
    const all = lessons.reduce((n, l) => n + l.levels.length, 0), done = lessons.reduce((n, l) => n + levelsDone(l), 0);
    return page("indigo",
      el("p", { class: "lead" }, T("Simple rules, examples you can hear with their meaning in Sindhi, and five levels of practice in every lesson.")),
      el("div", { class: "progress" }, el("p", null, T("{0} of {1} levels passed", number(done), number(all))), el("div", { "aria-hidden": "true" }, el("i", { style: `width:${100 * done / all}%` }))),
      el("div", { class: "lessons" }, lessons.map(l => el("a", { class: LOOK[l.id][0], href: address(l) }, icon(LOOK[l.id][1], 30), el("span", null, el("b", null, l.name), el("small", null, l.line), dots(l)), icon("next", 22)))));
  }

  // ---------- a lesson: what it is about, its topics, and the way through the five levels
  function lesson(l) {
    const about = Object.fromEntries(l.parts.map(p => [p.id, p])), linked = [];
    // The table of the tenses: every cell ends in the topic it opens, "I wrote >past-simple".
    const grid = (head, rows) => el("div", { class: "grid" }, head.slice(1).map(h => el("b", null, h)), rows.map(([name, ...cells]) => [el("p", null, name), cells.map(c => {
      const [text, id] = c.split(" >"), p = about[id];
      linked.push(p);
      return el("a", { class: colour(l, p), href: address(l, id), "aria-label": `${p.name}: ${text}` }, text);
    })]));
    const show = {
      text: t => el("p", { class: "lead" }, rich(t)),
      use: points,
      versus: (...x) => versus(l.names || [T("Condition"), T("Result")], ...x),
      words: list => el("div", { class: "panel sentence" }, list.map(([w, id]) => el("a", { href: address(l, id) }, el("b", null, w), el("small", null, about[id].name.toLowerCase())))),
      table: (...x) => [el("h3", null, T("Tap a tense to learn it")), grid(...x)],
    };
    const body = l.body.map(([kind, ...x]) => show[kind](...x)), topics = l.parts.filter(p => !linked.includes(p));
    return page(LOOK[l.id][0],
      el("div", { class: "hero" }, icon(LOOK[l.id][1], 40), el("div", null, l.sd ? sd("p", l.sd) : null, el("p", null, l.line))), body,
      linked.length ? null : el("h3", null, T("Topics")),
      el("div", { class: "topics" }, topics.map(p => el("a", { class: "topic " + colour(l, p), href: address(l, p.id) }, el("b", null, p.name), p.sd ? sd("span", p.sd) : null, el("small", null, bold(p.line))))),
      el("h3", null, T("Practice: five levels, from easy to hard")),
      el("ol", { class: "path" }, l.levels.map((v, i) => {
        const n = i + 1, b = best(l, n), done = passed(l, n);
        return el("li", { class: done ? "done" : null }, el("a", { href: address(l, "level-" + n) }, el("b", { class: "n", "aria-hidden": "true" }, done ? "✓" : String(n)),
          el("span", null, el("b", null, T("Level {0}: {1}", number(n), v.name)), el("small", null, v.line)), b === null ? null : el("small", null, T("{0} of {1}", number(b), number(v.ask.length))), icon("next", 20)));
      })),
      by());
  }
  const by = () => el("p", { class: "note" }, T("The lessons and their Sindhi were written by an AI. No teacher and no Sindhi reader has checked them yet."));

  // ---------- one topic
  function topic(l, p) {
    const at = l.parts.indexOf(p), before = l.parts[at - 1], after = l.parts[at + 1];
    return page(colour(l, p),
      el("div", { class: "hero big" }, el("small", null, T("Topic {0} of {1}", number(at + 1), number(l.parts.length))), p.sd ? sd("p", p.sd) : null, el("p", { class: "phrase" }, bold(p.line)), p.body.filter(x => x[0] === "time").map(x => timeline(x.slice(1)))),
      pieces(l, p),
      el("nav", { class: "two", "aria-label": T("Topics") }, before ? el("a", { class: "wide", href: address(l, before.id) }, T("Back")) : null,
        after ? el("a", { class: "gold", href: address(l, after.id) }, el("span", null, T("Next: {0}", after.name))) : el("a", { class: "gold", href: address(l, "level-1") }, T("Start to practise"))));
  }

  // ---------- practice. Three kinds of question: pick an answer, put words in order, find the mistake
  const mix = a => a.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
  const gap = t => bold(t).map(x => typeof x === "string" ? x.replace("___", "______") : x);
  const TASK = { pick: "Choose the right answer.", order: "Tap the words in the right order.", fix: "There is one mistake. Tap it." };
  // Each kind gives back what to show, and calls done(right, answer) once. The answer is the right sentence or word.
  const KINDS = {
    pick([question, answer, ...rest], done) {
      rest.pop();
      const options = mix([answer, ...rest]).map(t => el("button", { type: "button", onclick(e) {
        for (const b of options) { b.disabled = true; if (b.textContent === answer) b.classList.add("good"); }
        if (t !== answer) e.currentTarget.classList.add("bad");
        done(t === answer, answer);
      } }, t));
      return [el("p", { class: "question" }, gap(question)), el("div", { class: "options" }, options)];
    },
    order([orders], done) {
      const words = orders[0].split(" "), line = el("div", { class: "tray", role: "group", "aria-label": T("Your sentence") }), bank = el("div", { class: "bank", role: "group", "aria-label": T("Words") });
      let shuffled = mix(words);
      while (orders.includes(shuffled.join(" "))) shuffled = mix(words);
      const check = el("button", { type: "button", class: "gold", disabled: true, onclick() {
        const mine = [...line.children].map(b => b.textContent).join(" "), right = orders.includes(mine);
        for (const b of line.children) b.disabled = true;
        line.classList.add(right ? "good" : "bad");
        check.remove();
        bank.remove();
        done(right, orders[0]);
      } }, T("Check"));
      bank.append(...shuffled.map(w => { const b = el("button", { type: "button", onclick() { (b.parentNode === bank ? line : bank).append(b); check.disabled = bank.children.length > 0; } }, w); return b; }));
      return [line, bank, check];
    },
    fix([sentence, answer], done) {
      const words = sentence.split("*").flatMap((x, i) => x.trim().split(" ").filter(Boolean).map(w => [w, i === 1])).reduce((all, [w, bad]) => { if (/^[,.?!]/.test(w) && all.length) all[all.length - 1][0] += w; else all.push([w, bad]); return all; }, []);
      const right = sentence.replace(/\*[^*]*\*/, answer === "-" ? "" : "*" + answer + "*").replace(/ {2,}/g, " ");
      const box = el("div", { class: "bank" }, words.map(([w, bad]) => el("button", { type: "button", "data-bad": bad ? "1" : null, onclick(e) {
        for (const b of box.children) { b.disabled = true; if (b.dataset.bad) b.classList.add("mistake"); }
        if (!bad) e.currentTarget.classList.add("bad");
        done(bad, right);
      } }, w)));
      return [box];
    },
  };
  function practise(l, n) {
    const v = l.levels[n - 1], box = page(LOOK[l.id][0]);
    function start(questions) {
      const all = mix(questions), whole = questions === v.ask, missed = [];
      let at = 0;
      function end() {
        const right = all.length - missed.length, good = right >= PASS, next = l.levels[n];
        if (whole) keep(l, n, right);
        const again = missed.length ? el("button", { type: "button", class: "wide", onclick: () => start(missed.map(x => x[0])) }, T("Practise only these")) : null;
        box.replaceChildren(el("div", { class: "hero end" }, el("p", { class: "score" }, T("{0} of {1}", number(right), number(all.length))),
          el("p", null, T(!whole ? missed.length ? "Almost. Try them once more." : "Now you know them." : right === all.length ? "Perfect!" : good ? "Well done. You passed this level." : "You need 6 to pass. Look at the lesson, then try again."))),
        ...[missed.length ? [el("h3", null, T("The ones you missed")), el("div", { class: "panel missed" }, missed.map(([[kind, q], answer]) => el("div", null, kind === "pick" ? el("p", null, gap(q)) : null, el("p", null, el("span", { "aria-hidden": "true" }, "✓ "), bold(answer))))), again] : null,
          el("div", { class: "two" }, el("button", { type: "button", class: whole && !good ? "gold" : "wide", onclick: () => start(v.ask) }, T(whole ? "Once more" : "The whole level")),
            whole && good && next ? el("a", { class: "gold", href: address(l, "level-" + (n + 1)) }, T("Level {0}", number(n + 1))) : el("a", { class: whole && !good ? "wide" : "gold", href: address(l) }, T("Back to the lesson")))].flat().filter(Boolean));
        scrollTo({ top: 0 });
      }
      function ask() {
        if (at === all.length) { end(); return; }
        const q = all[at++], [kind, ...rest] = q, result = el("div", { role: "status" });
        const shown = KINDS[kind](rest, (right, answer) => {
          if (!right) missed.push([q, answer]);
          result.className = "result " + (right ? "good" : "bad");
          const on = el("button", { type: "button", class: "gold", onclick: ask }, T(at === all.length ? "See the result" : "Next question"));
          result.replaceChildren(el("p", null, el("b", null, right ? "✓ " + T("Right!") : "✗ " + T("Not quite."))), right && kind !== "fix" ? "" : el("p", { class: "answer" }, bold(answer)), el("p", null, bold(rest.at(-1))), on);
          on.focus({ preventScroll: true });
          on.scrollIntoView({ block: "nearest" });
        });
        box.replaceChildren(el("div", { class: "steps" }, el("p", null, T("Question {0} of {1}", number(at), number(all.length))), el("div", { "aria-hidden": "true" }, all.map((_, i) => el("i", { class: i < at ? "on" : null })))),
          el("div", { class: "panel quiz" }, el("p", { class: "label" }, v.task || T(TASK[kind])), shown, result));
      }
      ask();
    }
    start(v.ask);
    return box;
  }

  // From the address to a page: null when there is no such lesson.
  async function show(id, what) {
    await load();
    const l = lessons.find(x => x.id === id);
    if (!l) return null;
    const p = l.parts.find(x => x.id === what), n = /^level-[1-5]$/.test(what) ? +what.slice(6) : 0, name = p ? p.name : n ? T("Level {0}: {1}", number(n), l.levels[n - 1].name) : l.name;
    document.title = `${name} · ${T("Sindhi Dictionary")}`;
    return [heading(name, p || n ? address(l) : "#/learn"), p ? topic(l, p) : n ? practise(l, n) : lesson(l)];
  }

  return { load, home, show, by };
})();
