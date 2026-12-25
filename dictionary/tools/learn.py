"""Build data/learn.json from learn.txt: the word of the day, the letters, and the sets of words under their headings.

usage: python3 learn.py
"""
import json
import os

import spelling

HERE = os.path.dirname(os.path.abspath(__file__))
WIDTH = {"days": 5, "letters": 5}


def main():
    out = {"days": [], "letters": [], "groups": [], "sets": []}
    for i, l in enumerate(open(os.path.join(HERE, "learn.txt"), encoding="utf-8"), 1):
        l = l.strip()
        kind, _, name = l[3:].partition(" ") if l.startswith("== ") else ("", "", "")
        if name:                                   # a heading, a set of words, or one of sentences (t)
            name, sindhi = [x.strip() for x in name.split("|")]
            assert kind in ("group", "set", "talk"), (i, l)
            if kind == "group":
                out["groups"].append([name, sindhi])
            else:
                rows, width = [], 3
                out["sets"].append({"name": name, "sd": sindhi, "g": len(out["groups"]) - 1, **({"t": 1} if kind == "talk" else {}), "words": rows})
        elif l.startswith("== "):
            rows, width = out[kind], WIDTH[kind]
        elif l and not l.startswith("#"):
            checked = rows is out["days"] and l.startswith("+ ")
            row = [x.strip() for x in l[2 * checked:].split("|")]
            assert len(row) == width and all(row), (i, l)
            rows.append(row + [1] * checked)       # 1: a Sindhi reader has checked the sentence
    assert len(out["letters"]) == 52
    json.dump(spelling.deep(out), open(os.path.join(HERE, "..", "data", "learn.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print({k: len(v) for k, v in out.items()}, sum(len(s["words"]) for s in out["sets"]), "words in the sets")


if __name__ == "__main__":
    main()
