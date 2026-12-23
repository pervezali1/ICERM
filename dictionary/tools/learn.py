"""Build data/learn.json from learn.txt: the word of the day, the letters, the word sets and the verses.

usage: python3 learn.py
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
WIDTH = {"days": 5, "letters": 5, "set": 3, "poems": 4}


def main():
    out = {"days": [], "letters": [], "sets": [], "poems": []}
    for i, l in enumerate(open(os.path.join(HERE, "learn.txt"), encoding="utf-8"), 1):
        l = l.strip()
        if l.startswith("== set "):
            name, sindhi = [x.strip() for x in l[7:].split("|")]
            rows, width = [], WIDTH["set"]
            out["sets"].append({"name": name, "sd": sindhi, "words": rows})
        elif l.startswith("== "):
            rows, width = out[l[3:]], WIDTH[l[3:]]
        elif l and not l.startswith("#"):
            checked = rows is out["days"] and l.startswith("+ ")
            row = [x.strip() for x in l[2 * checked:].split("|")]
            assert len(row) == width and all(row), (i, l)
            rows.append(row + [1] * checked)       # 1: a Sindhi reader has checked the sentence
    for p in out["poems"]:
        p[0] = [x.strip() for x in p[0].split("/")]
    assert len(out["letters"]) == 52
    json.dump(out, open(os.path.join(HERE, "..", "data", "learn.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print({k: len(v) for k, v in out.items()}, sum(len(s["words"]) for s in out["sets"]), "words in the sets")


if __name__ == "__main__":
    main()
