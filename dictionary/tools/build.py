"""Build dictionary/data/*.json from the sources named in SOURCES.md.

usage: python3 build.py lexicon.sqlite wikt.jsonl wordnet_index.sense cmudict.json rank.txt titles.txt
  lexicon.sqlite      Sindhi Open Lexicon (SindhiLanguage.org)
  wikt.jsonl          output of wikt.py
  wordnet_index.sense WordNet's index.sense (only its counts are used, to put a word's commonest part of speech first)
  cmudict.json        {"word": "HH OW1 P", ...}, for words without an IPA pronunciation in Wiktionary
  rank.txt            English words, commonest first, one per line
  titles.txt          every English headword in Wiktionary, one per line
With "words" as a seventh argument it only writes the headwords wikt.py should look up to words.txt and stops.
"""
import collections
import json
import os
import re
import sqlite3
import sys

from heads import heads, sindhi
import spelling
from sindhi import URDU, marked, mewaram

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "data")
MAIN, OLDER = "English → Sindhi", "Mewaram لغت"
MARKS = re.compile(r"[\u064b-\u0655\u0670]")
WNPOS = {"1": "noun", "2": "verb", "3": "adjective", "5": "adjective", "4": "adverb"}
NOTSINDHI = re.compile("[ٹۇڎہیٴ]")               # letters of an old way of writing, or damaged ones
GIVEN = re.compile(r"\b(given name|surname|nickname)\b")
# senses of a capitalised name that never explain an ordinary word: "Ere" the language, "Forth" the programming language
ODDNAME = re.compile(r"\b(?:surname|given name|nickname|unincorporated community|village|barangay|hamlet|townland|municipality|programming language|"
                     r"spoken (?:on|in)|suburb|census-designated|township|locale|dialect)\b|^A placename|^A (?:small )?(?:town|river)\b", re.I)
# words whose capitalised sense is the usual one although a small-letter word exists too
CAPITAL = {"english", "french", "german", "spanish", "greek", "arabic", "afghan", "norman", "scotch", "welsh", "plato", "macdonald", "dutch", "arab", "brazil"}
SPELT = {"ok": "OK", "tv": "TV", "uk": "UK", "usa": "USA", "wifi": "Wi-Fi", "ms": "Ms"}
# words that are only names, whatever small-letter oddity Wiktionary also lists: "canada", a Portuguese measure
NAMES = {"i", "canada", "neptune", "june", "satan", "adam"}
# words whose own old senses are the right ones, not those of the word they are also a spelling of
OWN = {"forth", "ere", "wright", "yea"}
KEEPNAME = re.compile(r"\b(month|day of the week|country|continent|language|planet|religion|capital (?:city )?of|ocean|holiday|festival)\b", re.I)


def plain(t):
    return re.sub(r"\s+", " ", MARKS.sub("", t)).strip(" ()")


def tidy(d):
    d = re.sub(r"\s*\[(?:with|from|chiefly|since|by|in|also|especially|\d)[^\]]*\]", "", d)
    d = re.sub(r"\s*\((?:see|See)\b[^()]*(?:\([^()]*\)[^()]*)?(?:[Uu]sage notes|Wikipedia)[^()]*\)", "", d)       # pointers to other pages
    d = re.sub(r"[;.]? [Ss]ee (?:Appendix:[^.]*|usage notes)\.?|:? [\w ]* on Wikipedia\.Wikipedia", ".", d)
    d = re.sub(r"(?<!\.)\s*\.\s*\.$", ".", re.sub(r"\s+", " ", d).strip())
    if len(d) > 230:
        cut = max(d.rfind("; ", 0, 230), d.rfind(". ", 0, 230))
        d = d[:cut].rstrip(" ;.") + "." if cut > 60 else d[:225].rsplit(" ", 1)[0] + "…"
    return d


def cmu_ipa(p):
    v = {"AA": "ɑ", "AE": "æ", "AH": "ʌ", "AO": "ɔ", "AW": "aʊ", "AY": "aɪ", "EH": "ɛ", "ER": "ɝ", "EY": "eɪ", "IH": "ɪ",
         "IY": "i", "OW": "oʊ", "OY": "ɔɪ", "UH": "ʊ", "UW": "u"}
    c = {"CH": "tʃ", "DH": "ð", "HH": "h", "JH": "dʒ", "NG": "ŋ", "SH": "ʃ", "TH": "θ", "Y": "j", "ZH": "ʒ", "R": "ɹ", "G": "ɡ"}
    syl, onset, many = "", "", sum(x[-1].isdigit() for x in p.split()) > 1
    for x in p.split():
        if x[-1].isdigit():
            s = v[x[:-1]]
            if x == "AH0":
                s = "ə"
            elif x == "ER0":
                s = "ɚ"
            mark = {"1": "ˈ", "2": "ˌ"}.get(x[-1], "") if many else ""
            # the stress mark goes before the last consonant (or cluster start) of the onset
            keep = onset if not syl else onset[-1:] if len(onset) == 1 else ""
            if syl and len(onset) > 1:
                m = re.search(r"((?:[pbtdkɡfθs]?[ɹlwj])|s?[ptk][ɹlwj]?|tʃ|dʒ|.)$", onset)
                keep = m.group(1)
            syl += onset[:len(onset) - len(keep)] + mark + keep + s
            onset = ""
        else:
            onset += c.get(x, x.lower())
    return "/" + syl + onset + "/"


def stems(w):
    """Base forms to try for an inflected word, best first. app.js has the same rules: keep the two alike."""
    o = []
    if w.endswith("'s"):
        o.append(w[:-2])
    if w.endswith("ies") and len(w) > 4:
        o.append(w[:-3] + "y")
    if w.endswith("es") and len(w) > 3:
        o += [w[:-1], w[:-2]]
    elif w.endswith("s") and not w.endswith("ss") and len(w) > 3:
        o.append(w[:-1])
    for suf in ("ied", "ier", "iest"):
        if w.endswith(suf) and len(w) > len(suf) + 1:
            o.append(w[:-len(suf)] + "y")
    for suf in ("ed", "ing", "er", "est"):
        if w.endswith(suf) and len(w) > len(suf) + 2:
            r = w[:-len(suf)]
            if len(r) > 2 and r[-1] == r[-2] and r[-1] not in "aeiou":
                o += [r[:-1], r]
            else:
                o += [r, r + "e"] if suf != "ing" or len(r) > 2 else [r + "e", r]
    return o


def pairs(name):
    for l in open(os.path.join(HERE, name), encoding="utf-8"):
        l = l.strip()
        if l and not l.startswith("#"):
            yield l


SPELLINGS = set()           # every spelling considered below, so that wikt.py looks them all up


def resolve(h, titles, fix, rank, good):
    """Correct a headword's spelling, and close up or open out compounds the way Wiktionary writes them."""
    if h in fix:
        return fix[h]
    near = [x for x in (re.sub("[ -]", "", h), h.replace(" ", "-"), h.replace("-", " ")) if x in titles] if re.search("[ -]", h) else []
    SPELLINGS.update(near)
    if h in titles and (h in rank or not near or near[0] not in rank or near[0] not in good):
        return h
    if h.endswith(" to") and h.rsplit(" ", 1)[0] in titles and " " in h.rsplit(" ", 1)[0]:
        return h.rsplit(" ", 1)[0]
    if near:            # one that Wiktionary explains, not a "misspelling of"; then the commonest, else the closed-up one
        return min(near, key=lambda x: (x not in good, rank.get(x, 1e9)))
    if not re.search("[ -]", h) and len(h) > 6:
        cuts = [h[:i] + " " + h[i:] for i in range(3, len(h) - 2)]
        cuts = [x for x in cuts if x in titles]
        if len(cuts) == 1:
            return cuts[0]
    return h


def split(t):
    return [x.strip() for x in t.split("،") if x.strip()] if "(" not in t else sindhi(t)


def main():
    lex, wikt, wn, cmu, rankf, titlesf = sys.argv[1:7]
    titles = {l.rstrip("\n").lower() for l in open(titlesf, encoding="utf-8")}
    db = sqlite3.connect(lex)
    rank = {}
    for i, l in enumerate(open(rankf, encoding="utf-8")):
        rank.setdefault(l.strip(), i)
    W = collections.defaultdict(list)
    for l in open(wikt, encoding="utf-8"):
        r = json.loads(l)
        r["e"] = int(re.match(r"\d+", str(r["e"])).group(0))
        W[r["w"].lower()].append(r)
    good = {w for w, rs in W.items() if any(r["w"] == w and x["bad"] == 0 for r in rs for x in r["s"])}      # has an explanation of its own
    cmu = json.load(open(cmu))
    count = collections.Counter()
    for l in open(wn):
        k, _, _, n = l.split()
        count[k.split("%")[0].replace("_", " "), WNPOS[k.split("%")[1][0]]] += int(n)

    # --- Sindhi: the main list
    main_ = collections.OrderedDict()
    renamed = []
    fix = {a.strip(): b.strip() for a, b in (l.split("=", 1) for l in pairs("spelling.txt"))}
    for (w, d) in db.execute("select word, definition from lexicon_entries where source_dictionary=? order by entry_id", (MAIN,)):
        hs, pos = heads(w)
        terms = sindhi(d)
        for h in hs:
            r = resolve(h, titles, fix, rank, good)
            if r != h:
                renamed.append((h, r))
                h = r
            if not h:
                continue
            groups = main_.setdefault(h, [])
            p = pos[0] if len(pos) == 1 else ""
            have = {t for _, ts in groups for t in ts}
            new = [t for t in terms if t not in have]
            if new:
                groups.append([p, new])
    # --- repairs
    for l in pairs("fixes.txt"):
        w, *ops = [x.strip() for x in l.split("|")]
        assert w in main_, w
        for op in ops:
            kind, terms = op.split(":", 1)
            terms = split(terms.strip())
            allt = [t for _, ts in main_[w] for t in ts]
            for t in terms:
                assert t in allt, (w, t, allt)
            if kind == "drop":
                main_[w] = [[p, [t for t in ts if t not in terms]] for p, ts in main_[w]]
            else:
                lead = [p for p, ts in main_[w] if terms[0] in ts][0]
                main_[w] = [[lead if len(main_[w]) > 1 else main_[w][0][0], terms]] + [[p, [t for t in ts if t not in terms]] for p, ts in main_[w]]
        main_[w] = [[p, ts] for p, ts in main_[w] if ts]
        # neighbouring groups with the same label read better as one
        g = []
        for p, ts in main_[w]:
            if g and g[-1][0] == p:
                g[-1][1] += ts
            else:
                g.append([p, list(ts)])
        main_[w] = g
        if not g:
            del main_[w]

    if sys.argv[7:] == ["words"]:
        need = set(main_) | {l.split("=")[0].strip(" +") for l in pairs("drafts.txt")} | set(list(rank)[:20000])
        need |= {b.lower() for rs in W.values() for r in rs for b in r["b"]}
        need |= SPELLINGS
        need |= {w for w, rs in W.items() if any(r["sd"] for r in rs)}
        open("words.txt", "w", encoding="utf-8").write("\n".join(sorted(need)))
        print(len(need), "words")
        return

    drafts, checked = {}, set()
    for l in pairs("drafts.txt"):
        w, t = [x.strip() for x in l.split("=", 1)]
        if w.startswith("+"):
            w = w[1:].strip()
            checked.add(w)
        assert w not in drafts, w
        drafts[w] = split(t)
        assert drafts[w], w
    extra = {w: list(dict.fromkeys(t.translate(URDU) for r in rs for t in r["sd"])) for w, rs in W.items() if any(r["sd"] for r in rs)}

    def common(w):
        return w in rank and w.isalpha() and len(w) > 2 and any(r["w"] == w and r["p"] != "name" and any(s["bad"] == 0 for s in r["s"]) for r in W[w])

    # --- older dictionary, turned round: English gloss -> Sindhi headword, only for common words the others lack
    older = collections.defaultdict(list)
    for w, d in db.execute("select word, definition from lexicon_entries where source_dictionary=?", (OLDER,)):
        if len(w.split()) > 2 or re.search(r"[^\u0600-\u06ff ]", w):
            continue
        gl = [x.strip().lower() for x in re.split(r"[.,;]", d or "") if x.strip()]
        for i, x in enumerate(gl[:2]):
            verb = x.startswith("to ")
            x = re.sub(r"^(a|an|the|to) ", "", x)
            if x != "cor" and x not in main_ and x not in extra and common(x) and not any(b.lower() in main_ or b.lower() in drafts for r in W[x] for b in r["fo"]):        # "cor." is Mewaram's "corruption of"
                older[x].append((i, len(gl), len(w), marked(mewaram(w)) if NOTSINDHI.search(w) else w))
    older = {x: list(dict.fromkeys(t[3] for t in sorted(v)))[:4] for x, v in older.items()}

    words = set(main_) | set(drafts) | set(extra) | set(older)
    words = {w for w in words if re.fullmatch(r"[a-z0-9àâçéèêëîïôöûüñæœ' .-]+", w)}
    entries, forms, noeng, noipa = {}, {}, 0, 0
    order = ["noun", "verb", "adjective", "adverb"]
    lead = collections.defaultdict(list)                                # small words: which part of speech to explain first
    for l in pairs("order.txt"):
        for w in l.split("=", 1)[1].split():
            lead[w].append(l.split("=", 1)[0].strip())
    repairs = collections.defaultdict(list)
    for l in pairs("explain.txt"):
        w, *l = [x.strip() for x in l.split("|")]
        repairs[w].append(l)
    for w in words:
        rs = [r for r in W[w] if r["w"] == w]
        caps = [r for r in W[w] if r["w"] != w and r["w"][1:] == w[1:]]
        if not any(r["sd"] for r in caps):
            caps = [dict(r, s=[x for x in r["s"] if not ODDNAME.search(x["d"])]) if r["p"] == "name" else r for r in caps]
            caps = [r for r in caps if r["s"] or r["p"] != "name"]
        if w in NAMES and caps:
            rs = caps
        elif any(r["s"] for r in rs):
            rs += [dict(r, s=[s for s in r["s"] if KEEPNAME.search(s["d"])][:1]) for r in caps if r["p"] == "name" and any(KEEPNAME.search(s["d"]) for s in r["s"][:2])]
        elif caps and not rs:
            rs = caps
        e = {}
        if not any(x["bad"] == 0 for r in rs for x in r["s"]):         # a spelling variant or an inflected form: explain the base word
            alts = [b for r in rs for b in r["b"] if b.lower() != w and any(y["bad"] == 0 for x in W[b.lower()] if x["w"] == b for y in x["s"])]
            inflected = any(b.lower() in words for r in rs for b in r["fo"])
            if alts and not inflected and w not in OWN:
                e["v"] = alts[0]
                rs = [dict(r, s=[]) for r in rs] + [dict(x, b=[], fo=[]) for x in W[alts[0].lower()] if x["w"] == alts[0]]
            elif not alts and caps and not any(r["s"] for r in rs):
                rs = caps
        if rs and all(r["w"][0].isupper() for r in rs):
            e["h"] = rs[0]["w"]
        elif w in CAPITAL:
            e["h"] = w.capitalize()
        if w in SPELT:
            e["h"] = SPELT[w]
        if any(not GIVEN.search(x["d"]) for r in rs for x in r["s"]):
            rs = [dict(r, s=[x for x in r["s"] if not GIVEN.search(x["d"])]) for r in rs]
        groups = collections.defaultdict(list)
        for r in sorted((r for r in rs if r["s"]), key=lambda r: r["e"]):
            groups[r["p"]].append(r)

        def rk(p):
            return (lead[w].index(p) if p in lead[w] else 99, -count[w, p], groups[p][0]["e"], order.index(p) if p in order else 9)
        eng = []
        for level in (0, 1, 2):
            for p in sorted(groups, key=rk):
                top = 2
                got = []
                for i, r in enumerate(groups[p]):
                    good = [s for s in r["s"] if s["bad"] == level]
                    if i and got:           # another word with the same spelling: one sense, if it looks alive
                        good = good[:1] if len(good) > 1 or any(s["x"] for s in good) else []
                        if len(got) >= top + 1:
                            break
                    got += good[:top]
                if got:
                    eng.append([p, [[tidy(s["d"])] + ([s["x"]] if s["x"] else []) for s in got[:top + 1]]])
                if len(eng) >= 4:
                    break
            if eng:
                if level:
                    e["o"] = level          # 1: only old or rare senses, 2: only slang or rude ones
                break
        for l in repairs[w]:
            if l[0] == "*":
                eng = []
                e.pop("o", None)
                e.pop("v", None)
            elif l[1] == "-":
                eng = [x for x in eng if x[0] != l[0]]
            else:
                if l[0] not in [x[0] for x in eng]:
                    eng.append([l[0], []])
                next(x for x in eng if x[0] == l[0])[1].append(l[1:])
        base = [b.lower() for r in W[w] if r["w"] == w for b in r["fo"] if b.lower() != w and b.lower() in words]
        if ["*"] in repairs[w]:                      # explained by hand
            base = []
        if base and (e.get("o") or not any(count[w, p] for p in WNPOS.values())):                 # "went", "feet": the old senses would only confuse
            eng = []
            e.pop("o", None)
        if not base and not eng and "v" not in e:
            base = [b.lower() for r in W[w] for b in r["b"] if b.lower() != w and b.lower() in words]
        if w in drafts and w not in checked and eng:    # a crown is no form of crow
            base = []
        if base:
            base = min(base, key=lambda b: rank.get(b, 1e9))
            e["b"] = base
        if eng:
            e["e"] = eng
        us = next((r["us"] for r in rs if r["us"]), None)
        uk = next((r["uk"] for r in rs if r["uk"]), None)
        if not us and w in cmu:
            us = cmu_ipa(cmu[w])
        if us or uk:
            e["i"] = [us or uk] if (us or uk) == (uk or us) else [us, uk]
        have = set()
        if w in checked:                            # what a Sindhi reader approved comes first, whole; the sources add the rest
            e["c"] = drafts[w]
            have = {plain(x) for t in drafts[w] for x in (t, re.sub(r"\([^)]*\)", "", t))}
        x = [[p, [t for t in ts if plain(t) not in have]] for p, ts in main_.get(w, [])]
        x = [[p, ts] for p, ts in x if ts]
        if x:
            e["s"] = x
        have |= {plain(t) for _, ts in x for t in ts}
        x = [t for t in extra.get(w, []) if plain(t) not in have][:5]
        if x:
            e["k"] = x
            have |= {plain(t) for t in x}
        x = [t for t in older.get(w, []) if w not in checked or plain(t) not in have]
        if x:
            e["m"] = x
            have |= {plain(t) for t in x}
        x = [t for t in drafts.get(w, []) if plain(t) not in have]
        if x and w not in checked:
            e["d"] = x
        assert any(k in e for k in "skmcd"), w
        noeng += "e" not in e and "b" not in e
        noipa += "i" not in e
        entries[w] = e
    for w in sorted(entries, key=lambda w: (len(w), w)):         # between equally rare words the shorter one wins: phalanges -> phalanx
        for r in W[w]:
            if r["w"].lower() != w or (r["w"] != w and "h" not in entries[w]):
                continue
            for f in r["f"]:
                f = f.lower()
                if f not in entries and re.fullmatch(r"[a-z'-]+", f) and f != w and len(w) > 1:        # "es" is no plural of e that anyone looks up
                    if f not in forms or rank.get(w, 1e9) < rank.get(forms[f], 1e9):
                        forms[f] = w
    for w in W:                                 # other spellings: organise -> organize
        if w not in entries and w not in forms and re.fullmatch(r"[a-z'-]+", w) and len(w) > 3:
            b = [b.lower() for r in W[w] if r["w"] == w for b in r["b"] if b.lower() in entries]
            if b:
                forms[w] = min(b, key=lambda x: rank.get(x, 1e9))
    for l in pairs("forms.txt"):
        f, b = [x.strip() for x in l.split("=", 1)]
        assert not b or b in entries, l
        if f not in entries:
            forms[f] = b
    byrule = lambda f: next((x for x in stems(f) if x in entries), None)
    # James is no form of jam: a name that only looks like a form of a word opens nothing
    for f in rank:
        if f not in entries and f not in forms and byrule(f) and "'" not in f and W[f] and not any(r["w"] == f for r in W[f]):
            forms[f] = ""
    # forms the app works out by rule need no entry; "" says that the rule is wrong
    irregular = {f: b for f, b in forms.items() if (byrule(f) or "") != b}

    for f in os.listdir(OUT):
        if f.endswith(".json"):
            os.remove(os.path.join(OUT, f))
    files = collections.defaultdict(dict)
    for w in sorted(entries):
        files[w[0] if "a" <= w[0] <= "z" else "0"][w] = entries[w]
    dump = lambda o, f: json.dump(o, open(os.path.join(OUT, f), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    for k, v in files.items():
        dump({w: spelling.entry(e) for w, e in v.items()}, k + ".json")
    ranked = sorted(entries, key=lambda w: (rank.get(w, 1e9), " " in w, w))
    ncommon = sum(w in rank for w in ranked)
    stats = {"words": len(entries), "lexicon": sum("s" in e for e in entries.values()), "wiktionary": sum("k" in e for e in entries.values()),
             "older": sum("m" in e for e in entries.values()), "drafts": sum("d" in e for e in entries.values()),
             "checked": sum("c" in e for e in entries.values()), "english": sum("e" in e for e in entries.values()),
             "ipa": sum("i" in e for e in entries.values())}
    dump({"stats": stats, "common": ncommon, "words": ranked, "forms": irregular}, "index.json")
    json.dump(forms, open(wikt + ".forms.json", "w"))
    print(stats, "no English:", noeng, "no IPA:", noipa, "forms:", len(forms), "stored:", len(irregular), "renamed:", len(renamed))


main()
