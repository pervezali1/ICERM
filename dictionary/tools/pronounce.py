"""Write the pronunciations into data/*.json, after build.py has made the entries.

usage: python3 pronounce.py MISAKI_DIR RANK SAY.jsonl

MISAKI_DIR holds us_gold.json, us_silver.json, gb_gold.json and gb_silver.json (misaki/data in https://github.com/hexgrad/misaki).
Each entry gets `p`, a list of [signs, American IPA, British IPA, label]: one item for most words, two for a word that is
said in two ways, such as record (noun, verb). Words that have a recording in audio/ also get `a`: 1.
SAY.jsonl receives what voice.py has to read aloud.
"""
import json
import os
import re
import sys
import unicodedata

import signs

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
COMMON = 20000                  # the commonest English words get a recording, and rarer ones that are said in two ways
RESERVED = {"con", "aux", "nul", "prn"}   # Windows cannot hold files with these names
KINDS = {"NOUN": "noun", "VERB": "verb", "ADJ": "adjective", "ADV": "adverb"}


def from_note(note, british):
    """Misaki phonemes from an IPA note of Wiktionary, for the few words Misaki lacks. "" when a sign is unknown."""
    s = unicodedata.normalize("NFD", note).strip("/").replace("\u0361", "").replace("tʃ", "ʧ").replace("dʒ", "ʤ").replace("r", "ɹ").replace("g", "ɡ")
    s = re.sub(r"\(ɹ\)", "" if british else "ɹ", s)
    s = re.sub(r"([lmnɹ])\u0329", r"ᵊ\1", s)
    s = re.sub(r"[().\u032f\u031f\u031d\u0308\u032c\u02b0\u0303‿ʲ]", "", s).replace("ɫ", "l").replace("ʴ", "ɹ").replace("ʍ", "w").replace("x", "k").replace("ʔ", "t")
    if not british and ("ɒ" in s or "əʊ" in s or re.search("ɜː?(?!ː?ɹ)", s)):
        return ""                                          # a British note says nothing about the American r and o
    s = s.replace("ɝː", "ɜɹ").replace("ɝ", "ɜɹ").replace("ɚ", "əɹ")
    pairs = [("eɪ", "A"), ("aɪ", "I"), ("ɑɪ", "I"), ("oʊ", "O"), ("əʊ", "Q"), ("aʊ", "W"), ("ɔɪ", "Y"), ("ɒɪ", "Y"), ("ɛə", "ɛː" if british else "ɛ"), ("eə", "ɛː" if british else "ɛ"),
             ("oɹ", "ɔɹ"), ("oː", "ɔː"), ("ɨ", "ᵻ"), ("ɐ", "ə"), ("ʉ", "u"), ("e", "ɛ"), ("o", "O")]
    for a, b in pairs:
        s = s.replace(a, b)
    s = s.replace("æ", "a") if british else s.replace("ː", "").replace("a", "æ").replace("ᵿ", "ʊ")
    s = re.sub(r"([ˈˌ])([^" + "".join(signs.VOWEL) + r" ˈˌ]*)", r"\2\1", s)
    return s if all(c in signs.VOWEL or c in signs.CONS or c in "ˈˌː " for c in s) and any(c in signs.VOWEL for c in s) else ""


def bare(ph):
    return ph.replace("ˌ", "").replace("ɾ", "t").replace("ᵻ", "ə").replace("ᵊ", "ə").replace("ɪ", "ə")


class Lexicon:
    def __init__(self, folder, british):
        code = "gb" if british else "us"
        self.british = british
        self.books = [json.load(open(os.path.join(folder, f"{code}_{q}.json"), encoding="utf-8")) for q in ("gold", "silver")]

    def raw(self, *names):
        for book in self.books:
            for n in names:
                if n in book:
                    return book[n]
        return None

    def ways(self, *names):
        """{"": phonemes} and, for a word said differently as another part of speech, {"VERB": ...} too."""
        v = self.raw(*names)
        if v is None:
            return {}
        if isinstance(v, str):
            return {"": v}
        out = {"": v["DEFAULT"]}
        for k, x in v.items():
            if k in KINDS and x and bare(x) != bare(v["DEFAULT"]):
                out[k] = x
            elif k == "VBD" and x and names[0] == "read":
                out[k] = x
        return out


def loud(ph):
    """A word said by itself has a main stress, also "you" and "with"."""
    if "ˈ" in ph or " " in ph:
        return ph
    if "ˌ" in ph:
        return ph.replace("ˌ", "ˈ", 1)
    m = re.search("[" + "".join(signs.VOWEL) + "]", ph)
    return ph[:m.start()] + "ˈ" + ph[m.start():] if m and ph not in ("ðə", "ə", "ən") else ph


def tidy(note):
    return unicodedata.normalize("NFC", re.sub("[.\u0361\u032f]", "", note))


def main():
    folder, rankf, sayf = sys.argv[1:4]
    us, gb = Lexicon(folder, False), Lexicon(folder, True)
    rank = {}
    for i, l in enumerate(open(rankf, encoding="utf-8")):
        rank.setdefault(l.strip(), i)
    hand = {}
    for l in open(os.path.join(HERE, "sounds.txt"), encoding="utf-8"):
        l = l.strip()
        if l and not l.startswith("#"):
            w, *ways = [x.strip() for x in l.split("|")]
            hand[w] = [[y.strip() for y in x.split("=")] for x in ways]
    files = {f: json.load(open(os.path.join(DATA, f), encoding="utf-8")) for f in sorted(os.listdir(DATA)) if re.fullmatch(r"[a-z0]\.json", f)}
    entries = {w: e for d in files.values() for w, e in d.items()}
    note = {w: (e.get("i") or []) for w, e in entries.items()}
    if not any(note.values()):
        sys.exit("No IPA in data/: run build.py first.")

    def one(lex, w):
        """Phonemes of one word without spaces, from the lexicon, else from Wiktionary's note."""
        h = entries.get(w, {}).get("h", w)
        ways = lex.ways(h, w, w.capitalize())
        if not ways and note.get(w):
            n = note[w]
            ph = from_note(n[-1] if lex.british else n[0], lex.british)
            if ph and not (lex.british and len(n) == 1 and re.search("[ɚɝ]", n[0])):
                ways = {"": ph}
        return ways

    say, stats = [], {"signs": 0, "british": 0, "two": 0, "voice": 0}
    for w, e in entries.items():
        e.pop("p", None)
        e.pop("a", None)
        phrase = re.search("[ -]", w)
        if w in hand:
            a = [(lab, p) for lab, p, _ in hand[w]]
            b = {lab: q for lab, _, q in hand[w]}
            pairs = [(lab, p, b[lab]) for lab, p in a]
        else:
            a, b = one(us, w), one(gb, w)
            if phrase and not a:
                parts = re.split("[ -]+", w)
                pa, pb = [one(us, x).get("") for x in parts], [one(gb, x).get("") for x in parts]
                a = {"": " ".join(pa)} if all(pa) else {}
                b = {"": " ".join(pb)} if all(pb) else {}
            kinds = [k for k in a if k]
            pos = [p for p, _ in e.get("e", [])]
            taken = {KINDS.get(k) for k in kinds}
            rest = [p for p in pos if p in KINDS.values() and p not in taken][:2]
            kinds = [k for k in kinds if k == "VBD" or KINDS[k] in pos]        # a use that the entry does not explain adds nothing
            first = "" if not kinds else ", ".join(rest)
            pairs = [(first, a.get(""), b.get(""))] + [("past tense" if k == "VBD" else KINDS[k], a[k], b.get(k, b.get(""))) for k in kinds]
            if kinds and not first:                                            # only the other use is explained here
                pairs = pairs[1:] if len(kinds) == 1 else pairs
                pairs = [("" if len(pairs) == 1 else lab, p, q) for lab, p, q in pairs]
        same = {}
        for lab, p, q in pairs:                                                # close: noun and verb sound alike
            same.setdefault((p, q), []).append(lab)
        pairs = [(", ".join(labs), p, q) for (p, q), labs in same.items()]
        out = []
        for lab, p, q in pairs:
            n = note[w]
            if p:
                on = signs.onsets_of(n[0]) if n and not phrase else None
                s = " ".join(signs.american(x, y, on) for x, y in zip(p.split(" "), re.split("[ -]+", w) if " " in p else [w]))
                ui = "/" + signs.prefix(" ".join(signs.ipa(x.replace("ɾ", "t").replace("ʔn", "tᵊn"), on) for x in p.split(" ")), w).replace("əɹ", "ɚ").replace("ɜɹ", "ɝ") + "/"
            else:
                s, ui = "", tidy(n[0]) if len(n) == 2 else ""
            gi = "/" + " ".join(signs.ipa(x, signs.onsets_of(n[-1]) if n and not phrase else None) for x in q.split(" ")) + "/" if q else tidy(n[-1]) if n and (len(n) == 2 or not p) else ""
            ui, gi = ui.replace("ɹ", "r"), gi.replace("ɹ", "r")                 # as printed dictionaries write it
            if s or ui or gi:
                out.append(["/" + s + "/" if s else "", ui, gi] + ([lab] if lab else []))
        if out:
            e["p"] = out
            stats["signs"] += bool(out[0][0])
            stats["british"] += bool(out[0][2])
            stats["two"] += len(out) > 1
        if re.fullmatch("[a-z']+", w) and w not in RESERVED and (rank.get(w, COMMON) < COMMON or len(pairs) > 1) and all(p and q for _, p, q in pairs):
            for k, (lab, p, q) in enumerate(pairs):
                name = w + (str(k + 1) if k else "")
                say += [{"f": f"us/{w[0]}/{name}", "ph": loud(p), "w": w}, {"f": f"uk/{w[0]}/{name}", "ph": loud(q), "w": w}]
            if all(os.path.exists(os.path.join(HERE, "..", "audio", x["f"] + ".mp3")) for x in say[-2 * len(pairs):]):
                e["a"] = 1
                stats["voice"] += 1
    with open(sayf, "w", encoding="utf-8") as f:
        f.writelines(json.dumps(x, ensure_ascii=False) + "\n" for x in say)
    for f, d in files.items():
        for e in d.values():
            e.pop("i", None)
        json.dump(d, open(os.path.join(DATA, f), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(stats, len(say), "clips wanted")


if __name__ == "__main__":
    main()
