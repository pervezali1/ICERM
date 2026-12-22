"""Pull what the dictionary needs out of the English Wiktionary extract (kaikki.org, wiktextract JSON lines, gzip).

usage: python3 wikt.py kaikki.org-dictionary-English.jsonl.gz words.txt out.jsonl
words.txt holds one lower-case headword per line.
"""
import json
import re
import subprocess
import sys
from multiprocessing import Pool

RX = re.compile(rb'"word": "([^"]+)", "lang": "English"')
OLD = {"obsolete", "archaic", "dated", "rare", "historical", "nonstandard", "misspelling", "dialectal", "Scotland",
       "Northern-England", "Ireland", "Early", "Middle", "proscribed", "error-lua-exec", "no-gloss", "poetic"}
RUDE = {"vulgar", "offensive", "derogatory", "slur", "ethnic", "slang", "euphemistic", "humorous"}
POS = {"adj": "adjective", "adv": "adverb", "prep": "preposition", "conj": "conjunction", "pron": "pronoun",
       "det": "determiner", "intj": "interjection", "num": "number", "name": "name", "noun": "noun", "verb": "verb",
       "article": "article", "phrase": "phrase", "prep_phrase": "phrase", "proverb": "proverb", "particle": "particle",
       "prefix": "prefix", "suffix": "suffix", "contraction": "contraction", "postp": "preposition"}


REGIONAL = {"dialectal", "regional", "dated", "archaic", "obsolete", "nonstandard", "proscribed", "rare", "pin-pen-merger",
            "Northumbria", "Northern-England", "Scotland", "Ireland", "Wales", "Cockney", "Yorkshire", "Northwestern", "Early"}


def ipa(sounds, regional=False):
    """The American and the British pronunciation, leaving out regional ones and fragments such as /-stə-/."""
    us = uk = other = None
    for s in sounds:
        t, tags = s.get("ipa"), set(s.get("tags") or [])
        m = re.match(r"/[^/]+/", t or "")
        if not m or re.search(r"/-|-/|- |[āēīōū]", m.group(0)):
            continue
        t = m.group(0)
        plain = regional or tags & {"General-American", "Received-Pronunciation"} or not tags & REGIONAL
        if plain and tags & {"General-American", "US"} and not us:
            us = t
        if plain and tags & {"Received-Pronunciation", "UK"} and not uk:
            uk = t
        if not tags and not other:
            other = t
    if not (us or uk or other or regional):
        return ipa(sounds, True)
    return us or other, uk


def one(line):
    r = json.loads(line)
    if r["pos"] not in POS:
        return None
    senses, seen, base = [], set(), []
    for s in r["senses"]:
        for f in (s.get("form_of") or []) + (s.get("alt_of") or []):
            if f.get("word"):
                base.append(f["word"])
        g = s.get("glosses")
        m = re.match(r"(?:[A-Z][\w ,/()-]*)?\b(?:spelling|form) of ([A-Za-z-]+)\.?$", (g or [""])[-1])
        if m and not s.get("form_of") and not s.get("alt_of"):
            base.append(m.group(1))
            continue
        if not g or s.get("form_of") or s.get("alt_of"):
            continue
        d = g[0]
        if len(g) > 1 and (d.rstrip().endswith((":", "...", "…")) or len(d) < 12):
            d = d.rstrip(" .…:") + ": " + g[1]
        if d in seen:
            # a later sub-sense may bring the example the first one lacked
            for x in senses:
                if x["d"] == d and not x["x"]:
                    x["x"] = example(s)
            continue
        seen.add(d)
        tags = set(s.get("tags") or [])
        if tags & {"UK", "British", "Commonwealth", "US"}:
            tags -= {"Ireland", "Scotland"}                 # not only used there: "railway", "favourite"
        senses.append({"d": d, "x": example(s), "bad": 2 if tags & RUDE else 1 if tags & OLD else 0})
    forms = [f["form"] for f in r.get("forms", []) if set(f.get("tags") or []) & {
        "plural", "past", "participle", "present", "third-person", "comparative", "superlative"}
        and not set(f.get("tags") or []) & {"archaic", "obsolete", "nonstandard", "dialectal"}]
    sd = []
    for t in (r.get("translations") or []) + [t for s in r["senses"] for t in s.get("translations") or []]:
        if (t.get("lang_code") or t.get("code")) == "sd" and re.search(r"[\u0620-\u06ff]", t.get("word") or ""):
            sd.append(t["word"])
    us, uk = ipa(r.get("sounds", []))
    return json.dumps({"w": r["word"], "p": POS[r["pos"]], "e": int(re.match(r"\d+", str(r.get("etymology_number") or 1)).group(0)), "s": senses, "f": forms,
                       "b": base, "fo": [f["word"] for s in r["senses"] for f in s.get("form_of") or [] if f.get("word")], "us": us, "uk": uk, "sd": sd}, ensure_ascii=False)


def example(s):
    best = None
    for e in s.get("examples") or []:
        t = re.sub(r"\s+", " ", e.get("text") or "").strip()
        if e.get("type") == "example" and 12 <= len(t) <= 110 and "[" not in t and (best is None or len(t) < len(best) and len(best) > 70):
            best = t
    return best


def lines(src, words):
    p = subprocess.Popen(["zcat", src], stdout=subprocess.PIPE, bufsize=1 << 20)
    for l in p.stdout:
        m = RX.search(l)
        if m and m.group(1).decode().lower() in words:
            yield l


if __name__ == "__main__":
    src, wl, out = sys.argv[1:]
    words = {w.strip() for w in open(wl, encoding="utf-8") if w.strip()}
    n = 0
    with Pool(3) as pool, open(out, "w", encoding="utf-8") as f:
        for r in pool.imap(one, lines(src, words), chunksize=64):
            if r:
                f.write(r + "\n")
                n += 1
    print(n, "Wiktionary entries")
