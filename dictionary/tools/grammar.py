"""Build data/grammar.json, the grammar lessons, from grammar.txt and practice.txt.

usage: python3 grammar.py [say.jsonl]

With a file name it also writes the sounds of the example sentences there, for voice.py. That needs the misaki package with
its English word lists (pip install misaki[en]).
"""
import json
import os
import re
import sys

import spelling

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "data", "grammar.json")
FIELDS = {"text": [1], "use": [1], "form": [1], "yes": [1], "no": [1], "ask": [1], "with": [1], "ex": [3], "pair": [4, 5], "not": [3], "versus": [3], "tip": [1], "time": [2], "words": [1], "names": [2]}
SINDHI = re.compile(r"[\u0620-\u06ff]")
# words that misaki does not know, or says wrongly here: American, British
SOUNDS = {"Ahmed": ("ˈɑmɛd", "ˈɑːmɛd"), "Sara": ("sˈɑɹə", "sˈɑːɹə")}


def plain(t):
    return t.replace("*", "")


def slug(t):
    return re.sub(r"[^a-z0-9]+", "-", re.sub(r"[*'’]", "", t.lower())).strip("-")


def read():
    lessons, body = [], None
    for i, l in enumerate(open(os.path.join(HERE, "grammar.txt"), encoding="utf-8"), 1):
        l = l.strip()
        if not l or l.startswith("#"):
            continue
        kind, rest = l.split(" ", 1)
        f = [x.strip() for x in rest.split("|")]
        if kind in ("==", "--"):
            name, title, line, *sindhi = f
            assert name == slug(name) and len(sindhi) < 2, (i, l)
            body = []
            x = {"id": name, "name": title, "line": line} | ({"sd": sindhi[0]} if sindhi else {}) | {"body": body}
            if kind == "==":
                lessons.append(x | {"parts": []})
            else:
                lessons[-1]["parts"].append(x)
            continue
        last = body[-1] if body else [None]
        if kind == "head":
            body.append(["table", f, []])
        elif kind == "row":
            assert last[0] == "table" and len(f) == len(last[1]), (i, l)
            last[2].append(f)
        else:
            assert len(f) in FIELDS[kind] and all(f) and l.count("*") % 2 == 0, (i, l)
            if kind == "names":
                lessons[-1]["names"] = f
            elif kind == "use":                     # the points of one list
                last[1].append(f[0]) if last[0] == "use" else body.append(["use", f])
            elif kind in ("ex", "pair"):
                n = 1 if kind == "ex" else 2            # English, Sindhi, names of the clips, why
                assert all(SINDHI.search(x) and not re.search("[A-Za-z]", x) for x in f[n:2 * n]), (i, l)
                body.append([kind, *f[:2 * n], *map(slug, f[:n]), *f[2 * n:]])
            elif kind == "time":                    # dot 24 wrote; bar 10 42 was writing
                marks = [re.fullmatch(r"(dot|point) (\d+) ?(.*)|(bar|to) (\d+) (\d+) ?(.*)", m.strip()).groups() for m in f[0].split(";")]
                body.append(["time", [[a, int(b), int(b), c] if a else [d, int(x), int(y), t] for a, b, c, d, x, y, t in marks], f[1]])
            elif kind == "words":                   # the last word of each is its part of speech
                body.append(["words", [w.strip().rsplit(" ", 1) for w in f[0].split(";")]])
            else:
                body.append([kind, *f])
    return lessons


def practice(lessons):
    """The levels of practice.txt, put into their lessons."""
    names, by, questions = [], {l["id"]: l for l in lessons}, None
    for i, l in enumerate(open(os.path.join(HERE, "practice.txt"), encoding="utf-8"), 1):
        l = l.strip()
        if not l or l.startswith("#"):
            continue
        kind, rest = l.split(" ", 1)
        f = [x.strip() for x in rest.split("|")]
        if kind == "level":
            names.append(f[1:])
        elif kind == "==":
            levels = by[f[0]]["levels"] = []
        elif kind == "--":
            assert int(f[0]) == len(levels) + 1, (i, l)
            name, line = names[len(levels)]
            questions = []
            levels.append({"name": name, "line": line, "task": f[1] if f[1:] else "", "ask": questions})
        else:
            assert all(f) and l.count("*") % 2 == 0, (i, l)
            if kind == "pick":
                assert 4 <= len(f) <= 5 and len(set(f[1:-1])) == len(f) - 2, (i, l)
            elif kind == "order":
                assert len(f) == 2, (i, l)
                f[0] = [x.strip() for x in f[0].split(" / ")]
                assert len({tuple(sorted(x.split())) for x in f[0]}) == 1, (i, l)
            else:
                assert kind == "fix" and len(f) == 3 and f[0].count("*") == 2, (i, l)
            questions.append([kind, *f])


def spoken(lessons):
    """The sentences that are read aloud, by the name of their clip."""
    say = {}
    for x in (x for l in lessons for p in l["parts"] for x in p["body"] if x[0] in ("ex", "pair")):
        n = 1 if x[0] == "ex" else 2
        for t, name in zip(x[1:1 + n], x[1 + 2 * n:1 + 3 * n]):
            assert say.setdefault(name, plain(t)) == plain(t), t
    return say


def main():
    lessons = read()
    practice(lessons)
    json.dump(spelling.deep(lessons), open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    say = spoken(lessons)
    print(len(lessons), "lessons,", sum(len(l["parts"]) for l in lessons), "parts,", len(say), "sentences,", sum(len(v["ask"]) for l in lessons for v in l["levels"]), "questions")
    if sys.argv[1:]:
        from misaki import en as g2p
        with open(sys.argv[1], "w", encoding="utf-8") as f:
            for region in ("us", "uk"):
                speak = g2p.G2P(trf=False, british=region == "uk", fallback=None)
                for name, t in say.items():
                    for w, both in SOUNDS.items():
                        t = re.sub(rf"\b{w}\b", f"[{w}](/{both[region == 'uk']}/)", t)
                    ph = speak(t)[0].rstrip("”").rstrip(".")    # voice.py adds the end that suits the voice
                    assert "❓" not in ph, (t, ph)
                    f.write(json.dumps({"f": f"{region}/grammar/{name}", "ph": ph}, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
