"""Build data/translate.json, the lists of the translator, from translate.txt. The model itself is built by translator.py."""
import json
import os
import re

import spelling

HERE = os.path.dirname(os.path.abspath(__file__))
SINDHI = re.compile(r"[\u0620-\u06ff]")


def main():
    say, checked, name, person, use, when, spell = {}, [], {}, {}, {}, [], {}
    for i, l in enumerate(open(os.path.join(HERE, "translate.txt"), encoding="utf-8"), 1):
        l = l.strip()
        if not l or l.startswith("#"):
            continue
        kind, rest = l.split(" ", 1)
        f = [x.strip() for x in rest.split(" | ")]       # with spaces: a lone | belongs to a pattern
        assert all(f) and 2 <= len(f) <= 3, (i, l)
        if kind in ("say", "say+"):
            assert f[0] == f[0].lower() and SINDHI.search(f[1]) and f[0] not in say, (i, l)
            say[f[0]] = f[1]
            if kind == "say+":
                checked.append(f[0])
        elif kind == "name":
            name[f[0]] = [f[1], f[-1]]
        elif kind == "person":
            person[f[0]] = f[1]
        elif kind == "use":
            use[f[0]] = f[1]
        elif kind == "when":
            when.append(f)
        else:
            assert kind == "spell" and f[0] not in spell, (i, l)
            spell[f[0]] = f[1]
    json.dump({"say": spelling.deep(say), "checked": checked, "name": name, "people": person, "use": use, "when": when, "spell": spell}, open(os.path.join(HERE, "..", "data", "translate.json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(len(say), "sentences,", len(name) + len(person), "names,", len(use) + len(when) + len(spell), "corrections")


main()
