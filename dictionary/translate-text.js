"use strict";
// The text side of the translator: English is made ready for the model, and its Sindhi is put right. No page and no model
// in here, so that translate-worker.js, pages and tests can all use it. The lists come from tools/translate.txt.
const Text = (function () {
  const every = (t, rules) => rules.reduce((x, [a, b]) => x.replace(a, b), t);
  // The same sentence written in another way: no capitals, no marks at the end, straight quotes.
  const key = t => t.toLowerCase().replace(/[‘’`´]/g, "'").replace(/[“”"]/g, "").replace(/[\s,]+/g, " ").replace(/[\s.!?…]+$/, "").trim();

  // ---------- a text into sentences: [sentence, what stands after it]. "Dr. Khan" and "3.5" stay whole
  const SHORT = /(?:^|[\s(])(?:Mr|Mrs|Ms|Dr|Prof|St|Rs|No|vs|etc|e\.g|i\.e|a\.m|p\.m|[A-Z])\.$/;
  function sentences(text) {
    const out = [];
    for (const line of text.replace(/\r/g, "").split(/(\n+)/)) {
      if (!line.trim()) { if (out.length && line) out[out.length - 1][1] = line; continue; }
      let from = 0;
      for (const m of line.matchAll(/[.!?…]+["”’')\]]*(?=\s+\S)/g)) {
        const to = m.index + m[0].length;
        if (SHORT.test(line.slice(from, to)) || /^\s+[a-z]/.test(line.slice(to))) continue;
        out.push([line.slice(from, to).trim(), " "]);
        from = to;
      }
      out.push([line.slice(from).trim(), ""]);
    }
    return out.filter(x => x[0]).flatMap(long);
  }
  // The model reads up to 256 pieces: a very long sentence is cut at a comma, or else between words.
  function long([t, after]) {
    const words = t.split(/\s+/), out = [];
    while (words.length > 90 || (words.length > 1 && words.join(" ").length > 700)) {
      let most = 1, letters = words[0].length;
      while (most < 80 && letters + words[most].length < 600) letters += words[most++].length + 1;
      let n = most;
      while (n > most / 2 && !/[,;:]$/.test(words[n - 1])) n--;
      out.push([words.splice(0, n > most / 2 ? n : most).join(" "), " "]);
    }
    return [...out, [words.join(" "), after]];
  }

  // ---------- what is read together: sentences that follow each other, so that "she" stays the same woman and the second
  // sentence goes on from the first. A paragraph is one part, or a few of about the same length: [text, what follows, its sentences]
  const MOST = 5, WORDS = 70, count = t => t.split(/\s+/).length;
  const paragraphs = text => sentences(text).reduce((out, x, i, all) => { if (!i || all[i - 1][1] !== " ") out.push([]); out[out.length - 1].push(x); return out; }, []);
  function together(p) {
    const all = p.reduce((n, [t]) => n + count(t), 0), parts = Math.max(Math.ceil(p.length / MOST), Math.ceil(all / WORDS)), out = [];
    let words = 0, said = "";
    for (const [t, after] of p) {
      const at = Math.floor((words + count(t) / 2) / all * parts), last = out[out.length - 1];
      // not in the middle of what somebody says, if it is short
      if (last && (at === last.at || (/^[^"“”]*(?:["“”][^"“”]*["“”][^"“”]*)*["“”][^"“”]*$/.test(said) && last[2].length < MOST && count(said) < WORDS))) { last[0] += " " + t; last[1] = after; last[2].push(t); said += " " + t; } else { out.push(Object.assign([t, after, [t]], { at })); said = t; }
      words += count(t);
    }
    return out.map(x => [...x]);
  }

  // ---------- names, addresses and numbers go round the model: it sees <ID1>, and the real thing is put back afterwards
  // (so does anything over 45 letters, which no English word has)
  const ASIS = /https?:\/\/\S*[\w/]|www\.\S*[\w/]|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|[@#]\w+|\+?\d[\d-]{5,}\d|\d{1,2}(?::\d\d)?\s?[ap]\.?m\b(?:\.(?=\s+[a-z]))?|\d{1,2}:\d\d|\d+[/.]\d+[/.]\d+|[^\s<>]{46,}/gi;
  // 8:30 pm is "8:30 at night" in Sindhi
  function clock(t) {
    const m = /^(\d{1,2})(:\d\d)?\s*([ap])/i.exec(t);
    if (!m) return t;
    const h = +m[1] % 12, part = m[3].toLowerCase() === "a" ? (h < 4 ? "رات" : "صبح") : h < 4 ? "منجهند" : h < 8 ? "شام" : "رات";
    return `${part} جو ${m[1]}${m[2] || ""} وڳي`;
  }
  const quote = t => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  function ready(lists) {                       // once: the names as one pattern, the longest first
    const all = Object.keys(lists.name).sort((a, b) => b.length - a.length);
    // The model writes ک for ڪ in many names; and names that are Sindhi words as well are no sign of a wrong name.
    const spell = { ...lists.spell }, people = Object.values(lists.people || {});
    for (const w of people) if (w.includes("ڪ")) spell[w.replace(/ڪ/g, "ک")] ??= w;
    return { ...lists, spell, alike: new Set(["نور", "صبا", "ڪرن", "شاهه", "خان", "غلام", "سنڌو", "وقار", "اسما", "هما"]), names: new RegExp("(?<![\\w-])(?:" + all.map(quote).join("|") + ")(?![\\w-])", "gi"), swap: Object.entries(lists.use).map(([a, b]) => [new RegExp(`\\b${a}\\b`, "gi"), b]) };
  }
  function hide(text, lists) {
    const kept = [], low = Object.fromEntries(Object.entries(lists.name).map(([k, v]) => [k.toLowerCase(), v]));
    const put = x => { kept.push(x); return `<ID${kept.length}>`; };
    let t = text.replace(ASIS, m => kept.length < 9 ? put([clock(m), clock(m)]) : m);
    t = t.replace(lists.names, m => kept.length < 9 ? put(low[m.toLowerCase()]) : m);
    return { text: every(t, lists.swap), kept };
  }

  // ---------- as the model was taught: marks stand apart, don't is don 't (after the Moses tokenizer)
  const DOTTED = new Set("Adj Adm Adv Asst Bart Bldg Brig Bros Capt Cmdr Col Comdr Con Corp Cpl DR Dr Drs Ens Gen Gov Hon Hr Hosp Insp Lt MM MR MRS MS Maj Messrs Mlle Mme Mr Mrs Ms Msgr Op Ord Pfc Ph Prof Pvt Rep Reps Res Rev Rt Sen Sens Sfc Sgt Sr St Supt Surg v vs i.e rev e.g Rs Nos Jan Feb Mar Apr Jun Jul Aug Sep Oct Nov Dec".split(" "));
  const A = "\\p{L}\\p{M}", N = "\\p{Nd}", MARKS = [
    [/[“”„]/g, '"'], [/–/g, "-"], [/—/g, " - "], [/[‘’‚´`]/g, "'"], [/''/g, '"'], [/…/g, "..."], [/[«»]/g, '"'], [/\u00a0/g, " "], [/[\u200b-\u200f\ufeff]/g, ""],
    [/\s+/g, " "], [/\) ([.!:?;,])/g, ")$1"], [/\( /g, "("], [/ \)/g, ")"], [/(\d) %/g, "$1%"], [/ ([:;])/g, "$1"], [/"([,.]+)/g, '$1"']];
  const APART = [[new RegExp(`([^${A}${N}\\s.'\`,-])`, "gu"), " $1 "], [/\.{2,}/g, m => ` ${"\u0001".repeat(m.length)} `],
    [new RegExp(`([^${N}]),`, "gu"), "$1 , "], [new RegExp(`,([^${N}])`, "gu"), " , $1"], [new RegExp(`([${N}]),$`, "gu"), "$1 , "],
    [new RegExp(`([^${A}])'([^${A}])`, "gu"), "$1 ' $2"], [new RegExp(`([^${A}${N}])'([${A}])`, "gu"), "$1 ' $2"], [new RegExp(`([${A}])'([^${A}])`, "gu"), "$1 ' $2"], [new RegExp(`([${A}])'([${A}])`, "gu"), "$1 '$2"], [new RegExp(`([${N}])'s`, "gu"), "$1 's"]];
  function plain(english) {
    const words = every(every(english, MARKS).trim(), APART).trim().split(/\s+/);
    const t = words.map((w, i) => {
      const m = /^(\S+)\.$/.exec(w), next = words[i + 1];
      return !m || (/\./.test(m[1]) && /\p{L}/u.test(m[1])) || DOTTED.has(m[1]) || /^\p{Lu}$/u.test(m[1]) || (next && /^\p{Ll}/u.test(next)) || (/^(No|Art|pp)$/.test(m[1]) && /^\d/.test(next || "")) ? w : m[1] + " .";
    }).join(" ");
    return t.replace(/\u0001+/g, m => ".".repeat(m.length)).replace(/\.' ?$/, " . '").replace(/< ?ID(\d) ?>/g, "<ID$1>").replace(/\s+/g, " ").trim();
  }

  // ---------- words into the pieces that the model knows: the pair that was learnt first is joined first
  function splitter(pieces) {                   // [piece, number in the model], in the order in which they were learnt
    const rank = new Map(pieces.map(([p], i) => [p, i])), id = new Map(pieces), known = new Map();
    const one = word => {
      if (known.has(word)) return known.get(word);
      const x = [...word];
      for (;;) {
        let best = Infinity, at = -1;
        for (let i = 0; i + 1 < x.length; i++) { const r = rank.get(x[i] + x[i + 1]); if (r < best) { best = r; at = i; } }
        if (at < 0) break;
        x.splice(at, 2, x[at] + x[at + 1]);
      }
      const ids = x.map(p => id.get(p) ?? 3);
      known.set(word, ids);
      return ids;
    };
    return t => t.normalize("NFKC").split(" ").filter(Boolean).flatMap(w => one("▁" + w));
  }

  // ---------- going on now: "I am reading" is پڙهي رهيو آهيان or پڙهان پيو. The model often writes پڙهندو آهيان, which is "I read"
  // -ing words that say what something is like, or that are no verbs: "The film is boring"
  const NOVERB = /^(?:.*thing|(?:even|morn|cl|k|r|st|w|str|spr|sw|sibl|ceil|wedd|build|dur|underst|outst)ing|(?:interest|bor|excit|amaz|surpris|charm|will|miss|disgust|annoy|confus|tir|shock|frighten|terrify|scar|demand|lack|relax|entertain|outgo|lov|car|touch|refresh|depress|encourag|disappoint|embarrass|fascinat|challeng|convinc|promis|press|mislead|satisfy|thrill|worry|follow|be|liv|stay|feel|hav|want|need|know|lik|accord|concern|regard|includ|understand)ing)$/;
  const NOW = /\b(?:(?:i|he|she|it|they|we|you|who|what|there|that)['’](?:m|s|re)|am|is|are|was|were)(?:n['’]t)?((?: (?:he|she|it|they|we|you|i|not|also|still|just|now|only|really|already|currently|all|both|quietly|slowly|happily|busy|(?:the|my|your|his|her|our|their|these|those|this|that)(?: \w+){1,2}))*) (\w+ing)\b(?=( to [a-z]+)?)/gi;
  const HABIT = /\b(?:always|usually|often|every|never|sometimes|used to|tomorrow|tonight|next (?:week|month|year|time|\w+day)|soon|would|if)\b/i;
  const going = english => HABIT.test(english) ? 0 : [...english.replace(/\s+/g, " ").matchAll(NOW)].filter(m => !NOVERB.test(m[2].toLowerCase()) && !(/^going$/i.test(m[2]) && m[3] && !/^ to (?:school|work|college|university|bed|the|a|an|my|your|his|her|our|their|town|church)$/i.test(m[3]))).length;
  const NOW_IS = { "ٿو": "پيو", "ٿي": "پئي", "ٿا": "پيا", "ٿيون": "پيون", "ندو": "رهيو", "ندي": "رهي", "ندا": "رهيا", "نديون": "رهيون" };
  const STEM = { "ڪ": "ڪري", "اي": "اچي", "وي": "وڃي", "ڏي": "ڏئي", "ني": "نئي", "چو": "چئي", "پو": "پئي", "ٿي": "ٿي" };
  const NOUN = /^(?:پابندي|بلندي|چاندي|مهندي|پسندي|(?:نمائ|باش|پر|در|آئي|ڪار|گ|ز|ه|س|ب|چ)ند[ويا]|هوند(?:[ويا]|يون)|سگهند(?:[ويا]|يون)|رهند(?:[ويا]|يون))$/;
  const IS = "(?:آه(?:يان|ين|ي|يون|يو|ن)|ناه(?:يان|ين|ي|يون|يو|ن)|هو|هوس|هئي|هئس|هئين|هئا|هئاسين|هئاسون|هئو|هيس|هيون|هئيون)", L = "[\\u0620-\\u06d3\\u0610-\\u061a\\u064b-\\u065f]";
  const HABITUAL = new RegExp(`(?<!${L})(?:(${L}+?)(ند(?:يون|[ويا]))(?=(?: نه)? ${IS}(?!${L}))|(${L}*(?:[ينو])) (ٿيون|ٿ[ويا])(?!${L}| (?:رهي|وي|وڃ|سگه|چڪ|پئي|پيو))|(ٿيون|ٿ[ويا]) (${L}+)(?!${L})|نٿ(يون|[ويا]) (${L}+)(?!${L}))`, "g");
  const PERSON = /[ينو]$/, SWAP = /^(?:ڪري|اچي|وڃي|پوي)$/;
  function now(t, english) {
    const n = going(english) - (t.match(new RegExp(`(?<!${L})(?:رهي(?:و|ا|ون)?(?= (?:نه )?${IS})|پيو|پئي|پيا|پيون|بيٺ[ويا]|ويٺ[ويا]|ستل|انتظار ۾)(?!${L})`, "g")) || []).length;
    if (n < 1) return t;
    const found = [...t.matchAll(HABITUAL)].filter(m => m[1] ? !NOUN.test(m[1] + m[2]) && (m[1].length > 1 || STEM[m[1]]) : (m[3] || PERSON.test(m[6] || m[8])) && !/^رهي$/.test(m[3] || m[6]));
    if (found.length !== n) return t;             // which of them is going on is anyone's guess
    for (const m of found.reverse()) {
      const x = m[1] ? `${STEM[m[1]] || (/ي$/.test(m[1]) ? m[1] : m[1] + "ي")} ${NOW_IS[m[2]]}` : m[3] ? (SWAP.test(m[3]) ? `${NOW_IS[m[4]]} ${m[3]}` : `${m[3]} ${NOW_IS[m[4]]}`) : m[5] ? `${NOW_IS[m[5]]} ${m[6]}` : `نه ${NOW_IS["ٿ" + m[7]]} ${m[8]}`;
      t = t.slice(0, m.index) + x + t.slice(m.index + m[0].length);
    }
    return t;
  }

  // ---------- the model's Sindhi: Urdu letters become Sindhi ones, marks join their word, known slips are put right
  const LETTERS = [[/[یىې]/g, "ي"], [/ے/g, "ي"], [/ۓ/g, "ي"], [/[ہھۀۂ]/g, "ه"], [/ۃ/g, "ة"], [/ك/g, "ڪ"], [/ٹ/g, "ٽ"], [/ڈ/g, "ڊ"], [/ڑ/g, "ڙ"], [/ں/g, "ن"], [/۔/g, "."], [/(^|[^\u0600-\u06ff]),|,(?=$|\s)/g, "$1،"], [/\?/g, "؟"], [/;/g, "؛"], [/[\u200c\u200d]/g, ""]];
  const JOIN = [[/\s+([.،؟!:؛)\]%])/g, "$1"], [/([([])\s+/g, "$1"], [/(\d)\s*([:/.,-])\s*(?=\d)/g, "$1$2"], [/\.\s*\.\s*\./g, "…"], [/([.،؟!:؛])(?=[\u0620-\u06ff])/g, "$1 "], [/\s+/g, " "]];
  const HOURS = { "هڪ": "هڪ", "ٻ": "ٻين", "ٻه": "ٻين", "ٻن": "ٻين", "ٽي": "ٽين", "ٽن": "ٽين", "چئن": "چئين", "چار": "چئين", "پنج": "پنجين", "پنجن": "پنجين", "ڇه": "ڇهين", "ڇهه": "ڇهين", "ڇهن": "ڇهين", "ست": "ستين", "ستن": "ستين", "اٺ": "اٺين", "اٺن": "اٺين", "نو": "نائين", "نوَ": "نائين", "نون": "نائين", "ڏه": "ڏهين", "ڏهه": "ڏهين", "ڏهن": "ڏهين", "يارهن": "يارهين", "يارنهن": "يارهين", "ٻارهن": "ٻارهين", "ٻارنهن": "ٻارهين" };
  const AFTER = /^(?:۾|کي|کان|مان|تي|جو|جي|جا|جون|تائين|ڏانهن|وٽ|سان|وڃ\S*|وي\S*|اچ\S*|آي\S*|لاءِ)(?=$|[\s.،؟!])/;
  // Clock times and days of the week are few, and a wrong one does harm: where both sides have as many, the English decides.
  const CLOCK = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"], OCLOCK = ["هڪ", "ٻين", "ٽين", "چئين", "پنجين", "ڇهين", "ستين", "اٺين", "نائين", "ڏهين", "يارهين", "ٻارهين"];
  const AT = new RegExp(`\\b(?:(${CLOCK.join("|")}) o['’]?clock|at (${CLOCK.join("|")})(?=\\W*$|[,;]| (?:and|or|but|to|in the|on|every|each|when|because|so|then|sharp|today|tonight|tomorrow|we|he|she|they|i)\\b))`, "gi");
  const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"], DAY = ["سومر", "اڱار[ويا]", "اربعا?", "خميس", "جمع[ويا]", "ڇنڇر", "آچر"], ON = ["سومر", "اڱاري", "اربع", "خميس", "جمعي", "ڇنڇر", "آچر"];
  const alone = w => `(?<!${L})(?:${w})(?!${L})`, IS_DAY = new RegExp(alone(DAY.join("|")), "g");
  function times(t, english) {
    const hours = [...english.matchAll(AT)].map(m => OCLOCK[CLOCK.indexOf((m[1] || m[2]).toLowerCase())]), days = [...english.matchAll(new RegExp(`\\b(?:${DAYS.join("|")})(?=s?\\b)`, "gi"))].map(m => DAYS.indexOf(m[0].toLowerCase()));
    const HOUR = new RegExp(`(?<!${L})${L}+(?= وڳي(?!${L}))`, "g");
    if ((t.match(HOUR) || []).length === hours.length) t = t.replace(HOUR, () => hours.shift());
    if ((t.match(IS_DAY) || []).length === days.length) t = t.replace(IS_DAY, w => { const d = days.shift(); return new RegExp(`^(?:${DAY[d]})$`).test(w) ? w : ON[d]; });
    return t;
  }
  // "She" is هوءَ and what she does ends in ي, "he" is هو and what he does ends in و: the model sometimes mixes them up
  const OTHERS = "it|they|i|we|you|who|which|that|friend|teacher|doctor|nobody|everyone|", WOMEN = "she|her|mother|sister|daughter|wife|woman|girl|aunt|grandmother", MEN = "he|him|father|brother|son|husband|man|boy|uncle|grandfather";
  function does(t, english, who, others, start, change) {
    const at = english.search(new RegExp(`\\b${who}\\b`, "i"));
    if (at < 0) return t;
    const until = new RegExp(`\\b(?:${OTHERS}${others})\\b`, "i").test(english.slice(at)) ? '["“”،]| (?:ته|جيڪ[ويا]|جنهن|جن|ڇاڪاڻ|جڏهن|۽|پر|کيس)(?= )|$' : '["“”]| (?:ته|جيڪ[ويا]|جنهن|جن|کيس)(?= )|$';
    return t.replace(new RegExp(`${start}(?= ).*?(?=${until})`, "g"), x => change.reduce((x, [from, to]) => x.replace(new RegExp(from, "g"), to), x));
  }
  const END = `(?!${L})`, SHE = [["ندو(?= (?:نه )?(?:آهي|هو)" + END + ")", "ندي"], ["رهيو(?= (?:نه )?(?:آهي|هو)" + END + ")", "رهي"], [`((?:ندي|رهي)(?: نه)?) هو${END}`, "$1 هئي"], [`(?<!${L})(ن?)ٿو${END}`, "$1ٿي"]];
  const HE = [["(?<=[\\u0620-\\u06d3])ندي(?= (?:نه )?(?:آهي|هئي)" + END + ")", "ندو"], ["رهي(?= (?:نه )?(?:آهي|هئي)" + END + ")", "رهيو"], [`((?:ندو|رهيو)(?: نه)?) هئي${END}`, "$1 هو"]];
  const persons = (t, english) => does(does(t, english, "she", MEN, `(?<!${L})هوءَ`, SHE), english, "he", WOMEN, `(?<=^|(?<!${L})(?:جو|۽|ته|پر|تڏهن|جڏهن) )هو`, HE);
  // Numbers from 11 to 99, who of the family it is, and people's names: a wrong one is worse than a clumsy sentence, and the
  // English says which one it should be. What cannot be put right counts as a doubt, and the worker takes the Sindhi with fewest.
  const TEENS = "eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" "), TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" "), ONES = CLOCK.slice(0, 9);
  const NUMBER = ("يارهن ٻارهن تيرهن چوڏهن پندرهن سورهن سترهن ارڙهن اوڻيهه ويهه ايڪيهه ٻاويهه ٽيويهه چوويهه پنجويهه ڇويهه ستاويهه اٺاويهه اڻٽيهه ٽيهه ايڪٽيهه ٻٽيهه ٽيٽيهه چوٽيهه پنجٽيهه ڇٽيهه ستٽيهه اٺٽيهه اڻيتاليهه چاليهه ايڪيتاليهه ٻائيتاليهه ٽيتاليهه چوئيتاليهه پنجيتاليهه ڇائيتاليهه ستيتاليهه اٺيتاليهه اڻونجاهه پنجاهه ايڪونجاهه ٻاونجاهه ٽيونجاهه چوونجاهه پنجونجاهه ڇاونجاهه ستونجاهه اٺونجاهه اڻهٺ سٺ ايڪهٺ ٻاهٺ ٽيهٺ چوهٺ پنجهٺ ڇاهٺ ستهٺ اٺهٺ اڻهتر ستر " +
    "ايڪهتر ٻاهتر ٽيهتر چوهتر پنجهتر ڇاهتر ستهتر اٺهتر اڻاسي اسي ايڪاسي ٻياسي ٽياسي چوراسي پنجاسي ڇهاسي ستاسي اٺاسي اڻانوي نوي ايڪانوي ٻيانوي ٽيانوي چورانوي پنجانوي ڇهانوي ستانوي اٺانوي نوانوي").split(" ");
  const before = w => w.replace(/هه$/, "هن"), VALUE = new Map(NUMBER.flatMap((w, i) => [[w, i + 11], [before(w), i + 11]]));       // ويهه, but ويهن سالن کان
  const COUNT = new RegExp(`\\b(?:(${TEENS.join("|")})|(${TENS.join("|")})(?:[- ](${ONES.join("|")}))?)\\b(?!(?:[- ](?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)| o['’]?clock)\\b)`, "gi"), COUNTED = new RegExp(`(?<!${L})(?:${[...VALUE.keys()].sort((a, b) => b.length - a.length).join("|")})(?!${L}| وڳي)`, "g");
  function numbers(t, english) {                // [the Sindhi, how many numbers of the English it does not have]
    const has = [...t.matchAll(COUNTED)], lost = [...english.replace(/\bat (?:eleven|twelve)\b/gi, "").matchAll(COUNT)].map(m => m[1] ? TEENS.indexOf(m[1].toLowerCase()) + 11 : TENS.indexOf(m[2].toLowerCase()) * 10 + 20 + (m[3] ? ONES.indexOf(m[3].toLowerCase()) + 1 : 0));
    const n = lost.length, odd = has.filter(m => { const i = lost.indexOf(VALUE.get(m[0])); if (i >= 0) lost.splice(i, 1); return i < 0; });
    if (lost.length !== 1 || odd.length !== 1 || has.length !== n) return [t, lost.length];
    const [{ 0: w, index }] = odd, better = NUMBER[lost[0] - 11];
    return [t.slice(0, index) + (/[^ر]هن$/.test(w) && VALUE.get(w) > 18 ? before(better) : better) + t.slice(index + w.length), 0];
  }
  // [English, how Sindhi can say it, "his ..." in one word]
  const FAMILY = [["mother|mom|mum|mama|mummy|parents?", "ماءُ?|ماڻس|امان|امڙ|والده", "ماڻس"], ["father|dad|daddy|papa|parents?", "پيءُ?|پڻس|بابا|والد", "پڻس"], ["brothers?", "ڀاءُ?|ڀاڻس|ڀائر(?:ن|و)?|ادا", "ڀاڻس"], ["sisters?", "ڀيڻ|ڀيڻس|ڀيڻ(?:ون|ن|ر|رن)|ادي", "ڀيڻس"],
    ["wife", "زال|زالس|گهرواري(?:ءَ?)?", "زالس"], ["husband", "مڙس|مڙسس|گهروار[وي]", "مڙسس"], ["sons?", "پٽ|پٽس|پٽ(?:ن|ڙو|ڙي)", "پٽس"], ["daughters?", "ڌيءَ?|ڌيڻس|ڌي(?:ئون|ئن|ئرون|ئرن)", "ڌيڻس"]].map(([a, b, c]) => [new RegExp(`\\b(?:${a})\\b`, "i"), new RegExp(`(?<!${L})(?:${b})(?!${L})`), new RegExp(`(?<!${L})${c}(?!${L})`, "g"), c]);
  const strangers = (t, english) => FAMILY.slice(0, 4).filter(([en, , one]) => t.search(one) >= 0 && !en.test(english));      // ڀاڻس where nobody has a brother
  function family(t, english) {
    const odd = strangers(t, english), lost = FAMILY.filter(([en, any]) => en.test(english) && !any.test(t));
    return odd.length === 1 && lost.length === 1 ? t.replace(odd[0][2], lost[0][3]) : t;
  }
  function people(t, english, lists) {          // [the Sindhi, how many names of people are not in it]
    const all = Object.entries(lists.people || {}), here = (x, w) => new RegExp(`(?<!${L})${w}(?!${L})`).test(x);
    const want = [...new Set(all.filter(([en]) => new RegExp(`\\b${en}\\b`).test(english)).map(x => x[1]))], lost = want.filter(w => !here(t, w));
    if (lost.length !== 1) return [t, lost.length];
    const odd = [...new Set(all.map(x => x[1]))].filter(w => !want.includes(w) && here(t, w));
    return odd.length === 1 && !lists.alike?.has(odd[0]) ? [t.replace(new RegExp(`(?<!${L})${odd[0]}(?!${L})`, "g"), lost[0]), 0] : [t, 1];
  }
  const doubts = (t, english, lists) => numbers(t, english)[1] + people(t, english, lists)[1] + strangers(t, english).length;
  // "I kept waiting" is مان انتظار ڪندو رهيس: رهيو there is somebody else
  const mine = t => t.replace(new RegExp(`((?<!${L})مان(?= )[^.،؟!”“"]*?ند)(و رهيو|ي رهي)(?!${L}| (?:نه )?(?:${IS}|هجان|هوندس))`, "g"), (m, a, b) => a + (b[0] === "و" ? "و رهيس" : "ي رهيس"));
  function right(t, english, lists) {
    for (const [word, wrong, better] of lists.when) if (new RegExp(`\\b(?:${word})\\b`, "i").test(english)) t = t.replace(new RegExp(`(?<![\\u0620-\\u06ff])(?:${wrong})(?![\\u0620-\\u06ff])`, "g"), better);
    return mine(persons(times(now(family(numbers(people(t, english, lists)[0], english)[0], english), english), english), english));
  }
  // Quotation marks in pairs, as Sindhi books print them. The first can be the end of what somebody began to say before.
  function quotes(t, english) {
    const said = t.split(/\s*"\s*/), first = /^[^"“”]*[^\s("“”]["”]/.test(english);
    if ((said.length - 1 - (english.match(/["“”]/g) || []).length) % 2) {            // one too many, or one is missing
      if (said.length > 3) said.splice(-3, 2, said.slice(-3, -1).join(" ")); else if (/["”]\W*$/.test(english)) said.push(""); else return said.join(" ");
    }
    return said.reduce((a, b, i) => a + ((i % 2 === 1) !== first ? " ”" : "“ ") + b);
  }
  // Who says تنهنجو to somebody does not say توهان to them in the same breath
  const close = t => t.replace(/”[^“]*“/g, q => !/(?<![\u0620-\u06ff])(?:تنهنج|تون(?![\u0620-\u06ff]))/.test(q) || /توهان(?! (?:کي|کان|سان|وٽ|ج[ويا]|جون)(?![\u0620-\u06ff]))/.test(q) ? q : q.replace(/توهان ج(?=(?:[ويا]|ون)(?![\u0620-\u06ff]))/g, "تنهنج").replace(/توهان کي/g, "توکي").replace(/توهان(?= (?:کان|سان|وٽ))/g, "تو"));
  function sindhi(raw, kept, english, lists) {
    let t = every(every(raw.replace(/▁/g, " "), LETTERS), JOIN).trim();
    t = t.replace(/(\S+) (?:بجه|بجي|بجا)( تي)?(?= |[.،؟!]|$)/g, (m, n) => HOURS[n] ? HOURS[n] + " وڳي" : /\d$/.test(n) || Object.values(HOURS).includes(n) ? n + " وڳي" : m);
    t = t.replace(/[\u0620-\u06d3\u0610-\u061a\u064b-\u065f]+/g, w => lists.spell[w] || (/.[يو]ء$/.test(w) ? w + "َ" : /جانء$/.test(w) ? w + "ِ" : w)).replace(/پئي پئي/g, "پئي").replace(/هن هين(?![\u0620-\u06ff])/g, "هين");
    if (!/[()]/.test(english)) t = t.replace(/ ?[()]/g, "");
    // Two old men are ٻه پوڙها, but it is ٻن پوڙهن تي
    t = t.replace(/(?<![\u0620-\u06ff])(ٻه|ٽي|چار|پنج|ڇهه|ست|اٺ|ڏهه)(?=(?: (?:ٽي|چار|پنج|[\u0620-\u06ff]+ن))? (?!مون |هن |هنن |ان |انهن |جن |پاڻ )[\u0620-\u06ff]+ن (?:تي|کي|کان|سان|وٽ|۾|لاءِ|ج[ويا]|جون)(?![\u0620-\u06ff]))/g, w => ({ "ٻه": "ٻن", "ٽي": "ٽن", "چار": "چئن", "پنج": "پنجن", "ڇهه": "ڇهن", "ست": "ستن", "اٺ": "اٺن", "ڏهه": "ڏهن" })[w]);
    // Each sentence by its own English, where both sides have as many: "the boys" is no reason to change پٽ in the next one
    const cut = (x, ends) => x.match(new RegExp(`[^${ends}]+(?:[${ends}]+|$)`, "g")) || [], mine = cut(english.replace(/\b(mr|mrs|ms|dr)\./gi, "$1"), ".!?…"), parts = cut(t, ".!؟…");
    t = mine.length === parts.length ? parts.map((x, i) => /^["\s]*/.exec(x)[0] + right(x.replace(/^["\s]+/, ""), mine[i], lists)).join("") : right(t, english, lists);
    for (const [, , one] of strangers(t, english)) t = t.replace(one, "هن");
    // "...," she said. "..." : Sindhi says who it was at one end, so that there is nothing left between the two quotations
    const twice = /["”]\s+["“]/.test(english);
    t = close((x => twice ? x : x.replace(/([.؟!…])“\s*”/g, "$1 "))(quotes(t, english)).replace(/ +([.،؟!])/g, "$1").trim());
    t = t.replace(/<\s*ID\s*(\d)\s*>?/gi, (m, n, at, all) => { const x = kept[n - 1]; return !x ? "" : ` ${AFTER.test(all.slice(at + m.length).trim()) ? x[1] : x[0]} `; });
    t = t.replace(/وڳي\s+تي(?= )/g, "وڳي").replace(/([(”])\s+/g, "$1").replace(/\s+([.،؟!:؛)“])/g, "$1").replace(/\s+/g, " ").trim();
    const end = /([.!?])["”’')\]]*$/.exec(english.trim());
    if (end && t && !/[.؟!…][“)]?$/.test(t)) t += { ".": ".", "!": "!", "?": "؟" }[end[1]];
    if (!end) t = t.replace(/\.$/, "");
    return t.replace(/\s+/g, " ").trim();
  }
  // Nothing got lost: a name that the model swallowed is worth knowing about.
  const whole = (raw, kept) => kept.every((_, i) => new RegExp(`ID\\s*${i + 1}`, "i").test(raw));

  // The Sindhi of several sentences has as many of them, and about as many words. If not, something was left out or said twice.
  const ends = t => (t.match(/[.؟?!…]+["“”’)]*(?=\s|$)/g) || []).length;
  const full = (sindhi, english) => { const n = count(sindhi) / count(english.join(" ")); return ends(sindhi) >= english.filter(t => ends(t) && count(t) > 1).length && n > .5 && n < 1.8; };

  return { key, sentences, paragraphs, together, ready, hide, plain, splitter, sindhi, whole, full, doubts };
})();
if (typeof module !== "undefined") module.exports = Text;
