"""Build data/sd/, the Sindhi to English side: one file for each first letter, and index.json with every word.

usage: python3 sindhi.py LEXICON.sqlite        (after build.py and learn.py: it also turns our own English to Sindhi list round)

An entry is {"h": the usual spelling, where a mark on ء belongs to it, "n": [English words of our own list whose Sindhi meaning
is this word, best first], "o": [[spelling with vowel marks, part of speech, [meanings]], ...] from the two older dictionaries}.
"""
import json
import os
import re
import sqlite3
import string
import sys
import unicodedata
from collections import defaultdict

import spelling

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
OUT = os.path.join(DATA, "sd")
ALPHABET = "ابٻڀتٿٽٺثپجڄجهڃچڇحخدڌڏڊڍذرڙزسشصضطظعغفڦقڪکگڳڱلمنڻوهءي"
LETTERS = set(ALPHABET) | set("آأؤئ۽۾ ھہ")
MARKS = re.compile(r"[\u064b-\u065f\u0670\u0640\u200c-\u200f]")
SAME = str.maketrans({"ھ": "ه", "ہ": "ه", "ۃ": "ه", "ە": "ه", "ۀ": "ه", "ة": "ه", "ۂ": "ه", "ی": "ي", "ى": "ي", "ې": "ي", "ك": "ڪ", "ۇ": "و", "ٱ": "ا", "إ": "ا", "ڎ": "ڏ", "\u00a0": " "})
# Urdu letters in a Sindhi word of Wiktionary.
URDU = str.maketrans({"ہ": "ه", "ۂ": "ه", "ھ": "ه", "ی": "ي", "ې": "ي", "ك": "ڪ", "ٹ": "ٽ", "ڈ": "ڊ", "ڑ": "ڙ"})
# Left out: meanings that are only about sex, and words of abuse for people.
RUDE = re.compile(r"\b(venery|coitus|coition|copulat\w*|penis|vulva|vagina|pudend\w*|testicle\w*|prostitut\w*|whore\w*|harlot\w*|strumpet\w*|catamite\w*|sodom\w*|pederast\w*|semen|masturb\w*|fornicat\w*|carnal\w*|bastard\w*|nigg\w*|negro\w*|pimp\w*|procuress|pathic|lewd\w*|privities|privy parts|genital\w*|bawd\w*|cuckold\w*|anus|posteriors|fart\w*)\b", re.I)
JUNK = re.compile(r"^\W*((from|under|for|cor|pro|fem|mas|or|of|with|to|the plu\. ?\w*|p\. ?p\.? of|pres|past)|etc\.)$", re.I)     # torn-off beginnings
POS = [(r"^v\.", "verb"), (r"^s\. ?m", "noun, masculine"), (r"^s\. ?f", "noun, feminine"), (r"^s\b", "noun"), (r"^adj", "adjective"), (r"^adv", "adverb"), (r"^(prep|post)", "postposition"), (r"^conj", "conjunction"), (r"^pro", "pronoun"), (r"^int", "exclamation")]


def same(w):
    """One form for each letter, and a final ه as spelling.py has it."""
    return spelling.now(spelling.old(w).translate(SAME))


def bare(w):
    """The word as it is looked up: no vowel marks, one form for each letter. lookup.js has the same rule."""
    w = same(MARKS.sub("", unicodedata.normalize("NFKC", w)))
    return re.sub(r"\s+", " ", re.sub(r"[^\u0620-\u06ff ]|[،؛؟۔٪-٭]", " ", w)).strip()


def marked(w):
    """The spelling with vowel marks, Mewaram's way of writing long vowels turned into the usual one."""
    w = same(unicodedata.normalize("NFKC", w).replace("ۇ", "\u064fو"))
    w = re.sub("ي\u0650", "\u0650ي", w).replace("\u0640", "")
    w = re.sub("([\u064b-\u0655])\\1+", r"\1", w)
    return re.sub(r"\s+", " ", "".join(c for c in w if c in LETTERS or MARKS.match(c))).strip()


def mewaram(w):
    """Two letters that the copy of Mewaram's dictionary has wrong throughout: سڀاٹو for سڀاڻو, ڇاتيٴ for ڇاتيء."""
    return w.replace("ٹ", "ڻ").replace("ٴ", "ء")


def balance(t):
    """Take out brackets that have no partner."""
    out, opened = list(t), []
    for i, c in enumerate(t):
        if c == "(":
            opened.append(i)
        elif c == ")":
            if opened:
                opened.pop()
            else:
                out[i] = ""
    for i in opened:
        out[i] = ""
    return "".join(out)


def clean(t):
    t = re.sub(r"[\u0900-\u097f]+|</?\w*>?|/?\w{0,2}>", " ", t or "").replace("&c.", "etc.").replace("&c", "etc.").replace("\u2019", "'")
    t = re.sub(r"\bSee (under|also)\b.*$|\b(See|In|opp to|q\. ?v)\b[^A-Za-z]*$", "", t)
    t = re.sub(r"\s+", " ", t).strip()
    for _ in range(4):
        t = re.sub(r"^(\(?\s*(or|and|also|imper|pr|pl|plu|obl|q\. ?v|do|ditto)\b\.?|[\s),.;:\-=\]\[&*]+)\s*", "", t, flags=re.I) if not re.match(r"(?i)do [a-z]", t) else t
    t = balance(re.sub(r"^(A\. l|N|Pron|Adj|Adv|Inter)\b\.?\s+(?=[A-Z])", "", t))
    t = re.sub(r"\(\s*\)", " ", t)
    t = re.sub(r"\(\s+", "(", re.sub(r"\s+([,.;:)])", r"\1", t))
    t = re.sub(r"^A\. l\b[.)]*\s*", "", re.sub(r"\s+", " ", t).strip(" ,;:-"))
    if re.match(r"(?i)(see|idem|same as|vide)\b", t) and len(t) < 40 or len(re.sub(r"[^A-Za-z]", "", t)) < 3:
        return ""
    if JUNK.match(t) or not re.search(r"[A-Za-z]{2}", t):
        return ""
    if len(t) > 260:
        cut = max(t.rfind(". ", 0, 260), t.rfind("; ", 0, 260))
        t = t[: cut if cut > 80 else t.rfind(" ", 0, 260)].rstrip(" ;,.") + "."
    return t[0].upper() + t[1:]


def told(t):
    return set(re.findall(r"[a-z]+", t.lower())) - {"a", "an", "the", "to", "of", "or", "and", "etc", "in", "as"}


def add(groups, mark, pos, text):
    """Mewaram repeats much of the older dictionary: of two meanings that say the same, only the fuller one is kept."""
    new = told(text)
    for g in groups:
        for i, t in enumerate(g[2]):
            old = told(t)
            if len(new & old) >= 0.75 * len(new):
                return
            if len(old) > 2 and old < new:
                g[2][i] = text
                return
    same = next((g for g in groups if g[0] == mark and g[1] == pos), None)
    if same:
        same[2].append(text)
    else:
        groups.append([mark, pos, [text]])


def main():
    index = json.load(open(os.path.join(DATA, "index.json"), encoding="utf-8"))
    rank = {w: i for i, w in enumerate(index["words"])}
    entries, usual = defaultdict(lambda: {"n": [], "o": []}), {}
    # a single letter by itself is a word torn apart, apart from ۾ (in) and ۽ or و (and)
    ok = lambda w: w and set(w) <= LETTERS and len(w) <= 40 and all(len(x) > 1 or x in "۾۽و" for x in w.split())

    # our own list, turned round
    english = {}
    for c in string.ascii_lowercase:
        english.update(json.load(open(os.path.join(DATA, c + ".json"), encoding="utf-8")))
    for w, e in english.items():
        lists = [t for _, t in e.get("s", [])] + [e[k] for k in "ckd" if k in e]
        seen = set()
        for terms in lists:
            for i, t in enumerate(terms):
                t = re.sub(r"\s+", " ", re.sub(r"\([^)]*\)", " ", t)).strip()
                b = bare(t)
                if ok(b) and b not in seen and len(b.split()) <= 4:
                    seen.add(b)
                    spelt = re.sub(r"(?<!ء)[\u064b-\u0655\u0670]", "", same(t))
                    if spelt != b and bare(spelt) == b and MARKS.sub("", spelt) == b:
                        usual.setdefault(b, spelt)
                    entries[b]["n"].append((min(i, 3) * 4000 + rank.get(w, 30000), e.get("h", w), w))
    # the words of the lessons, with the meaning taught there first
    learn = json.load(open(os.path.join(DATA, "learn.json"), encoding="utf-8"))
    for w, meaning in [(x[0], x[2]) for x in learn["days"]] + [(x[2], x[4]) for x in learn["letters"]] + [(x[0], x[2]) for s in learn["sets"] if not s.get("t") for x in s["words"]]:
        b = bare(w)
        for i, n in enumerate(meaning.split(", ")):
            if n.lower() in rank:
                entries[b]["n"].append((2000 * i - 9000, english[n.lower()].get("h", n), n.lower()))
        spelt = re.sub(r"(?<!ء)[\u064b-\u0655\u0670]", "", w)
        if spelt != b:
            usual.setdefault(b, spelt)
    own = len(entries)

    # the two older dictionaries
    db = sqlite3.connect(sys.argv[1])
    dropped = 0
    for source, name in ((1, "Devanagari/Sindhi → English"), (2, "Mewaram لغت")):
        for word, variant, definition, extra in db.execute("select word, word_with_airab_or_variant, definition, extra from lexicon_entries where source_dictionary = ?", (name,)):
            t = clean(definition)
            if not t or RUDE.search(t):
                dropped += 1
                continue
            shown = variant if source == 1 and variant and bare(variant) == bare(word) else mewaram(word)
            for part in re.split(r"\s+يا\s+", shown):
                b = bare(part)
                if not ok(b):
                    dropped += 1
                    continue
                pos = ""
                if source == 1:
                    tail = re.sub(r"^(?:[A-Z]\s+)*[\u0900-\u097f\s]*", "", extra or "")
                    pos = next((p for r, p in POS if re.match(r, tail.strip())), "")
                m = marked(part)
                add(entries[b]["o"], m if bare(m) == b else b, pos, t)

    files, words = defaultdict(dict), []
    for b, e in entries.items():
        # an English word that the older dictionaries give too comes first: ڪن is an ear before it is a stone
        back = set(re.findall(r"[a-z]+", " ".join(d for _, _, ds in e["o"] for d in ds).lower()))
        names = sorted((n - 1500 * (w in back), h, w) for n, h, w in e["n"])
        best = names[0][0] if names else 90000
        out = {"h": usual[b]} if b in usual else {}
        if names:
            out["n"] = list(dict.fromkeys(x[2] for x in names))[:14]
        if e["o"]:
            out["o"] = [[m if m != b else "", p, spelling.deep(d)] for m, p, d in e["o"]]
        files[b[0]][b] = out
        gloss = ", ".join(dict.fromkeys(x[1] for x in names[:2])) if names else re.split(r"[.;,(]", spelling.now(e["o"][0][2][0]))[0].strip().lower()
        words.append((best + 200 * len(b), b, gloss if len(gloss) <= 30 else gloss[: gloss.rfind(" ", 0, 28)] + "…"))
    words.sort()
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        os.remove(os.path.join(OUT, f))
    dump = lambda name, x: json.dump(x, open(os.path.join(OUT, name), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    for c, x in files.items():
        dump(f"{ord(c):04x}.json", dict(sorted(x.items())))
    stats = {"words": len(words), "own": own, "older": sum("o" in e for x in files.values() for e in x.values())}
    dump("index.json", {"stats": stats, "words": [w for _, w, _ in words], "gloss": [g for _, _, g in words], "usual": usual})
    print(stats, "damaged or left out:", dropped, "files:", len(files), sorted(files))


if __name__ == "__main__":
    main()
