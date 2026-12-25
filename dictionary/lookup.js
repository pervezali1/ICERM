// Search rules of the dictionary, kept apart from the page so tests/lookup.test.js can run them in Node.
"use strict";
(function (root) {
  const Spelling = typeof module !== "undefined" && module.exports ? require("./spelling.js") : root.Spelling;
  // Base forms to try for an inflected word, best first. tools/build.py has the same rules: keep the two alike.
  function stems(w) {
    const o = [];
    if (w.endsWith("'s")) o.push(w.slice(0, -2));
    if (w.endsWith("ies") && w.length > 4) o.push(w.slice(0, -3) + "y");
    if (w.endsWith("es") && w.length > 3) o.push(w.slice(0, -1), w.slice(0, -2));
    else if (w.endsWith("s") && !w.endsWith("ss") && w.length > 3) o.push(w.slice(0, -1));
    for (const s of ["ied", "ier", "iest"]) if (w.endsWith(s) && w.length > s.length + 1) o.push(w.slice(0, -s.length) + "y");
    for (const s of ["ed", "ing", "er", "est"]) {
      if (!w.endsWith(s) || w.length <= s.length + 2) continue;
      const r = w.slice(0, -s.length), n = r.length;
      if (n > 2 && r[n - 1] === r[n - 2] && !"aeiou".includes(r[n - 1])) o.push(r.slice(0, -1), r);
      else if (s !== "ing" || n > 2) o.push(r, r + "e");
      else o.push(r + "e", r);
    }
    return o;
  }

  function normal(q) {
    return q.normalize("NFC").toLowerCase().replace(/[\u2018\u2019`]/g, "'").replace(/[\u2013\u2014]/g, "-").replace(/\s+/g, " ").replace(/^[\s.,;:!?"()]+|[\s.,;:!?"()]+$/g, "");
  }

  // Edit distance with swapped neighbours, given up once it passes max.
  function distance(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let p2 = null, p = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const c = [i];
      let low = i;
      for (let j = 1; j <= b.length; j++) {
        let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
        c.push(v);
        if (v < low) low = v;
      }
      if (low > max) return max + 1;
      p2 = p; p = c;
    }
    return p[b.length];
  }

  function make(index) {
    const words = index.words, place = new Map(words.map((w, i) => [w, i])), forms = index.forms;
    const has = w => place.has(w);
    const own = f => Object.prototype.hasOwnProperty.call(forms, f) ? forms[f] : null;      // "" for a name: James is no form of jam
    // The headword for what was typed: the word itself, a spelling with or without hyphen or space, or its base form.
    function find(q) {
      const w = normal(q);
      if (!w) return null;
      if (has(w)) return { word: w };
      for (const x of [w.replace(/ /g, "-"), w.replace(/-/g, " "), w.replace(/[ -]/g, "")]) if (has(x)) return { word: x };
      const b = own(w) ?? stems(w).find(has);
      if (b) return { word: b, from: w };
      if (/^to /.test(w)) return find(w.slice(3));
      return null;
    }
    // Words that start with what was typed, commonest first.
    function starts(q, n) {
      const w = normal(q), out = [];
      if (!w) return out;
      for (const x of words) if (x.startsWith(w)) { out.push(x); if (out.length >= n) break; }
      const i = out.indexOf(w);
      if (i > 0) { out.splice(i, 1); out.unshift(w); }
      else if (i < 0 && has(w)) { out.unshift(w); out.length = Math.min(out.length, n); }
      return out;
    }
    // Likely words for a misspelling: closest first, then commonest.
    function near(q, n) {
      const w = normal(q), max = w.length < 4 ? 1 : 2, hit = [];
      if (w.length < 2) return [];
      words.forEach((x, i) => {
        const d = distance(w, x, max);
        if (d <= max) hit.push([d + (x[0] === w[0] ? 0 : 0.6) + Math.min(i / 40000, 0.5), x]);
      });
      return hit.sort((a, b) => a[0] - b[0]).slice(0, n).map(h => h[1]);
    }
    return { find, starts, near, has };
  }

  // ---------- Sindhi words. tools/sindhi.py has the same bare(): keep the two alike.
  const SAME = { "ۃ": "ه", "ە": "ه", "ۀ": "ه", "ة": "ه", "ۂ": "ه", "ی": "ي", "ى": "ي", "ې": "ي", "ك": "ڪ", "ۇ": "و", "ٱ": "ا", "إ": "ا", "ڎ": "ڏ" };
  // No vowel marks, and one form for each letter, whatever keyboard it was typed on: ڳالهه is found under ڳالھ.
  function bare(w) {
    return Spelling.now(Spelling.old(w.normalize("NFKC").replace(/[\u064b-\u065f\u0670\u0640\u200c-\u200f]/g, "")).replace(/[ۃەۀةۂیىېكۇٱإڎ]/g, c => SAME[c]))
      .replace(/[^\u0620-\u06ff ]|[،؛؟۔٪-٭]/g, " ").replace(/\s+/g, " ").trim();
  }
  // The word of the Sindhi side that a Sindhi meaning leads to, or "" for an explanation in many words, which has no page
  // of its own. tools/sindhi.py has the same rule (ok).
  const WORD = /^[ابٻڀتٿٽٺثپجڄهڃچڇحخدڌڏڊڍذرڙزسشصضطظعغفڦقڪکگڳڱلمنڻوءيآأؤئ۽۾ھہ ]{1,40}$/;
  function target(t) {
    const w = bare(t.replace(/\([^)]*\)/g, " ")), parts = w.split(" ");
    return WORD.test(w) && parts.length <= 4 && parts.every(x => x.length > 1 || "۾۽و".includes(x)) ? w : "";
  }
  // An Urdu or Arabic keyboard has no ڪ, and many people leave out the difference between آ and ا, or write every ه the same.
  const soft = w => w.replace(/ک/g, "ڪ").replace(/آ/g, "ا").replace(/[ھہ]/g, "ه"), loose = w => soft(w).replace(/ئ/g, "ي").replace(/ء/g, "");
  // Base forms to try for an inflected Sindhi word: گهوڙن and گهوڙا are found under گهوڙو, وڃي ٿو under وڃڻ.
  const ENDS = [["يءَ", ["ي"]], ["يء", ["ي"]], ["ئون", ["ء", ""]], ["يون", ["ي", ""]], ["ين", ["ي", "", "و"]], ["ون", ["", "ڻ"]], ["ان", ["", "ڻ"]], ["ن", ["", "و", "ڻ"]], ["ا", ["و", ""]],
    ["ندڙ", ["ڻ"]], ["ندو", ["ڻ"]], ["ندي", ["ڻ"]], ["ندا", ["ڻ"]], ["يندو", ["ڻ", "ائڻ"]], ["يل", ["ڻ"]], ["يو", ["ڻ"]], ["ي", ["و", "ڻ", ""]], ["و", ["ڻ", ""]], ["ء", [""]]];
  function sindhiStems(w) {
    const o = [];
    for (const [end, tries] of ENDS) if (w.endsWith(end) && w.length > end.length + 1) for (const t of tries) o.push(w.slice(0, -end.length) + t);
    return o;
  }
  function makeSindhi(index) {
    const words = index.words, place = new Map(words.map((w, i) => [w, i])), plain = new Map();
    words.forEach(w => { const k = loose(w); if (plain.has(k)) plain.get(k).push(w); else plain.set(k, [w]); });
    const has = w => place.has(w), show = w => Object.prototype.hasOwnProperty.call(index.usual, w) ? index.usual[w] : w;
    function find(q) {
      const w = bare(q);
      if (!w) return null;
      if (has(w)) return { word: w };
      if (plain.has(loose(w))) return { word: plain.get(loose(w))[0] };
      for (const s of sindhiStems(w)) { const hit = has(s) ? s : (plain.get(loose(s)) || [])[0]; if (hit) return { word: hit, from: w }; }
      return null;
    }
    function starts(q, n) {
      const w = bare(q), k = soft(w), out = [];
      if (!w) return out;
      if (has(w)) out.push(w);
      for (const x of words) { if (out.length >= n) break; if (x !== w && (x.startsWith(w) || soft(x).startsWith(k))) out.push(x); }
      return out;
    }
    function near(q, n) {
      const w = loose(bare(q)), max = w.length < 4 ? 1 : 2, hit = [];
      if (w.length < 2) return [];
      words.forEach((x, i) => { const d = distance(w, loose(x), max); if (d <= max) hit.push([d + (x[0] === w[0] ? 0 : 0.6) + Math.min(i / 90000, 0.5), x]); });
      return hit.sort((a, b) => a[0] - b[0]).slice(0, n).map(h => h[1]);
    }
    const twins = w => (plain.get(loose(w)) || []).filter(x => x !== w);      // کتاب and ڪتاب
    return { find, starts, near, has, show, twins, gloss: w => index.gloss[place.get(w)] || "" };
  }

  const api = { stems, normal, distance, make, bare, soft: w => soft(bare(w)), target, makeSindhi, file: w => (/^[a-z]/.test(w) ? w[0] : "0") + ".json", fileSindhi: w => "sd/" + w.charCodeAt(0).toString(16).padStart(4, "0") + ".json" };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Lookup = api;
})(typeof self !== "undefined" ? self : this);
