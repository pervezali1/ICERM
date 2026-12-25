"use strict";
// How the app writes a final ه in Sindhi, as a Sindhi reader asked for it: ڳالھ and پنجاھ with one ھ, not ڳالهه and پنجاهه,
// and ہ in the little words بہ, تہ and نہ. The word data is written this way by tools/spelling.py, which has the same rules
// and lists: keep the two alike. The page needs them too, for what the translator says and for words typed the old way.
(function (root) {
  const MARKS = /[\u064b-\u065f\u0670]/g, WORD = /[\u0620-\u065f\u0670-\u06d3\u06d5]+/g;
  // Written with one ه in some places though it is said, and the other way round: with two though it is silent.
  const SAID = new Set("ڏوه بيڏوه مڪروه گره سالگره سپه زره اونده لوه تنبيه گروه ڊوه تشبيه شبيه شبه گڏه انبوه ڳڙه جانڊه سانده ڪله اڄڪله سوڙه اوه چيڙه ڪوڙه موه ڏه ڇه ڪجه چانه ڇانه واگه پيڙه سگه ڪوه کوه ڇوه ڦوه انڌوه سيڙه لڙه ڪڙه مڙه پوه توجه متوجه وجه توبه جڳه سمجه ڳاله منجه ڳجه ويه ٽيه چاليه".split(" "));
  const SILENT = new Set("زندهه آوارهه بيوهه".split(" ")), LITTLE = new Set("به ته نه ڪونه ڪانه ڪوبه ڪابه ڪيبه".split(" "));
  function word(w) {
    const p = w.replace(MARKS, "");
    if (!p.endsWith("ه") || p.length < 2 || p === "هه") return w;
    if (LITTLE.has(p)) return w.replace(/ه([^ه]*)$/, "ہ$1");
    if (SILENT.has(p)) return w.replace(/ه([^ه]*)$/, "$1");
    if (p.endsWith("هه")) return w.replace(/ه([^ه]*)ه([^ه]*)$/, (m, a, b) => "ھ" + (b || a));
    return /[اآ]ه$/.test(p) || SAID.has(p) ? w.replace(/ه([^ه]*)$/, "ھ$1") : w;
  }
  const now = t => t.replace(WORD, word);
  // The letters before that: every ه the same, and two of them where the last one is ھ.
  const old = t => t.replace(/ھ(?=[\u064b-\u065f\u0670]*(?![\u0620-\u06d3\u06d5]))/g, "هه").replace(/[ھہ]/g, "ه");
  const api = { now, old };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Spelling = api;
})(typeof self !== "undefined" ? self : this);
