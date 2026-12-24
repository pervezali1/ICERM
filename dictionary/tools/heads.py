"""Clean the headwords and Sindhi text of the Lexicon's "English → Sindhi" list."""
import re

POS = {"v": "verb", "n": "noun", "adj": "adjective", "a": "adjective", "adv": "adverb", "prep": "preposition"}
MARK = re.compile(r"\(\s*((?:v|n|adj|adv|a|prep)\.?(?:\s*&\s*(?:v|n|adj|adv|a)\.?)*)\s*\)", re.I)


def heads(raw):
    """'Restore (v)' -> (['restore'], ['verb']); 'Gray, Grey' -> (['gray', 'grey'], [])."""
    s = raw.replace("’", "'").replace("‘", "'").replace("–", "-").replace("&", " and ") if not MARK.search(raw) else raw.replace("’", "'").replace("–", "-")
    s = s.strip()
    if s.startswith(")") and s.endswith("("):
        s = s[1:-1]
    pos = []
    for m in MARK.finditer(s):
        pos += [POS[p] for p in re.findall(r"[a-z]+", m.group(1).lower()) if p in POS]
    s = MARK.sub(" ", s).strip()
    if re.fullmatch(r"\([^()]*\)", s):          # a phrase written wholly in brackets
        s = s[1:-1]
    s = re.sub(r"\([^()]*\)", " ", s)
    s = s.replace("(", " ").replace(")", " ")
    s = re.sub(r"\s*-\s*", "-", s)
    out = []
    for part in re.split(r"[,:/;]", s):
        p = re.sub(r"\s+", " ", part).strip(" .-!?'").lower()
        if raw.strip().lower() == "to":
            return ["to"], ["preposition"]
        if p.startswith("to ") and p != "to and fro":
            p = p[3:]
            pos = pos or ["verb"]
        if p.endswith(" to") and len(p.split()) == 2 and "," in raw:
            p = p[:-3]
        if p and (p not in ("to", "etc", "v", "n", "pl") or raw.strip().lower() == p) and re.fullmatch(r"[a-z0-9àâçéèêëîïôöûüñæœ' .-]+", p) and p not in out:
            out.append(p)
    return out, list(dict.fromkeys(pos))


# Letters torn off or lost in the source.
TORN = {"صا ف ڪرڻ": "صاف ڪرڻ", "بهانو ي ڍونگ": "بهانو يا ڍونگ", "آرام ڪ شفا": "آرام يا شفا"}


def mend(t):
    t = re.sub(r"(?<!\S)ا([\u064b-\u0655]?) ([\u064b-\u0655]?)(?=[\u0620-\u06d3])", r"ا\1\2", t)       # ا بتدائي
    t = re.sub(r"(?<=\S )ڪ$", "ڪرڻ", t)               # مرمت ڪ
    for a, b in TORN.items():
        t = t.replace(a, b)
    return t


def sindhi(raw):
    """Split a definition into terms and repair what can be repaired. Returns [] when nothing is left."""
    s = raw.replace("ھ", "ه").replace("؛", "،").replace(";", "،").replace(",", "،").replace("”", "").replace("“", "").replace("*", "")
    s = re.sub(r"\(?\b(?:v\.? ?[ti]?|n|adj|adv|a)\b\.?\s*-?\s*\)?", "،", s, flags=re.I)   # stray notes such as "(v.t" or "(n)"
    s = re.sub(r"\[?\{\(\)\}\]?", " ", s)               # bare bracket symbols
    s = re.sub(r"[\[{]", "(", s)
    s = re.sub(r"[\]}]", ")", s)
    if s.count("(") > s.count(")"):
        s += ")" * (s.count("(") - s.count(")"))
    if s.count(")") > s.count("("):
        s = s.replace(")", "")
    s = re.sub(r"\(\s*\)", " ", s)
    terms, depth, cur = [], 0, ""
    for ch in s:
        depth += (ch == "(") - (ch == ")")
        if ch == "،" and depth <= 0:
            terms.append(cur)
            cur = ""
        else:
            cur += ch
    terms.append(cur)
    out = []
    for t in terms:
        t = re.sub(r"\s+", " ", t).strip(" .-:!/")
        t = re.sub(r"\(\s+", "(", t)
        t = mend(re.sub(r"\s+\)", ")", t))
        if t and re.search(r"[\u0620-\u06ff]", t) and t not in out:
            out.append(t)
    return out
