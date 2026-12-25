"""How the app writes a final ه in Sindhi: ڳالھ and پنجاھ with one ھ, and بہ, تہ, نہ. spelling.js has the same rules and lists.

The lists beside this file (*.txt) may have either spelling: every tool that writes data puts it right with these rules.

usage: python3 spelling.py        (puts the English to Sindhi files right in place: only needed after a change of the rules)
"""
import glob
import json
import os
import re

MARKS = re.compile(r"[\u064b-\u065f\u0670]")
WORD = re.compile(r"[\u0620-\u065f\u0670-\u06d3\u06d5]+")
# Written with one ه in some places though it is said, and the other way round: with two though it is silent.
SAID = set("ڏوه بيڏوه مڪروه گره سالگره سپه زره اونده لوه تنبيه گروه ڊوه تشبيه شبيه شبه گڏه انبوه ڳڙه جانڊه سانده ڪله اڄڪله سوڙه اوه چيڙه ڪوڙه موه ڏه ڇه ڪجه چانه ڇانه واگه پيڙه سگه ڪوه کوه ڇوه ڦوه انڌوه سيڙه لڙه ڪڙه مڙه پوه توجه متوجه وجه توبه جڳه سمجه ڳاله منجه ڳجه ويه ٽيه چاليه".split())
SILENT = set("زندهه آوارهه بيوهه".split())
LITTLE = set("به ته نه ڪونه ڪانه ڪوبه ڪابه ڪيبه".split())


def word(m):
    w = m[0]
    p = MARKS.sub("", w)
    if not p.endswith("ه") or len(p) < 2 or p == "هه":
        return w
    if p in LITTLE:
        return re.sub("ه([^ه]*)$", r"ہ\1", w)
    if p in SILENT:
        return re.sub("ه([^ه]*)$", r"\1", w)
    if p.endswith("هه"):
        return re.sub("ه([^ه]*)ه([^ه]*)$", lambda x: "ھ" + (x[2] or x[1]), w)
    return re.sub("ه([^ه]*)$", r"ھ\1", w) if p[-2] in "اآ" or p in SAID else w


def now(t):
    return WORD.sub(word, t)


def old(t):
    """The letters before that: every ه the same, and two of them where the last one is ھ."""
    return re.sub("[ھہ]", "ه", re.sub(r"ھ(?=[\u064b-\u065f\u0670]*(?![\u0620-\u06d3\u06d5]))", "هه", t))


def deep(x, once=False):
    """now() for every text in some data; the names of its fields stay. With once, no list has a word twice."""
    if isinstance(x, str):
        return now(x)
    if isinstance(x, dict):
        return {k: deep(v, once) for k, v in x.items()}
    if isinstance(x, list):
        x = [deep(v, once) for v in x]
        return list(dict.fromkeys(x)) if once and all(isinstance(v, str) for v in x) else x
    return x


def entry(e):
    """now() for the Sindhi of an English word. What a reader has checked (c) is not repeated below it."""
    e = {k: deep(v, True) if k in "sckdm" else v for k, v in e.items()}
    left = lambda terms: [t for t in terms if t not in e.get("c", [])]
    if "s" in e:
        e["s"] = [[pos, left(terms)] for pos, terms in e["s"] if left(terms)]
    return {k: left(v) if k in "km" else v for k, v in e.items() if k not in "skm" or (left(v) if k in "km" else v)}


def main():
    data = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")
    for f in sorted(glob.glob(os.path.join(data, "?.json"))):
        before = json.load(open(f, encoding="utf-8"))
        after = {w: entry(e) for w, e in before.items()}
        json.dump(after, open(f, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
        print(os.path.basename(f)[0], sum(before[w] != after[w] for w in before), end="  ")
    print()


if __name__ == "__main__":
    main()
