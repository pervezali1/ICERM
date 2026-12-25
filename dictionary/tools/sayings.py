"""Build data/sayings.json, the idioms, proverbs and slang, from idioms-en.txt and idioms-sd.txt.

usage: python3 sayings.py [say.jsonl]

With a file name it also writes the sounds of the English ones there, for voice.py. That needs the misaki package with its
English word lists (pip install misaki[en]).
"""
import json
import os
import re
import sys

import spelling

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "data", "sayings.json")
# words that misaki does not know, or says too weakly: American, British
SOUNDS = {"spilt": ("spˈɪlt", "spˈɪlt"), "favours": ("fˈAvəɹz", "fˈAvəz"), "Practise": ("pɹˈæktɪs", "pɹˈaktɪs"),
          "omelette": ("ˈɑmlət", "ˈɒmlət"), "mightier": ("mˈIɾiəɹ", "mˈItɪə"), "can of": ("kˈæn ʌv", "kˈan ɒv"),
          "merrier": ("mˈɛɹiəɹ", "mˈɛɹɪə"), "6-7": ("sˈɪks sˈɛvən", "sˈɪks sˈɛvᵊn"), "on read": ("ˌɔn ɹˈɛd", "ˌɒn ɹˈɛd"),
          "Live rent-free": ("lˈɪv ɹˌɛntfɹˈi", "lˈɪv ɹˌɛntfɹˈiː"), "Bussin": ("bˈʌsᵊn", "bˈʌsɪn"), "Delulu": ("dəlˈulu", "dɪlˈuːluː"),
          "Rizz": ("ɹˈɪz", "ɹˈɪz"), "Unc": ("ˈʌŋk", "ˈʌŋk")}
MARKS = re.compile(r"[\u064b-\u0655\u0670]")


def slug(t):
    return re.sub(r"[^a-z0-9]+", "-", t.lower().replace("'", "")).strip("-")


def plain(t):
    return re.sub(r"[^\w ]", "", MARKS.sub("", t)).strip()


def lines(name, fields):
    kind = None
    for i, l in enumerate(open(os.path.join(HERE, name), encoding="utf-8"), 1):
        l = l.strip()
        if l.startswith("== "):
            kind = l[3:]
        elif l and not l.startswith("#"):
            ok = l.startswith("+")
            f = [x.strip() for x in l.lstrip("+").split("|")]
            assert len(f) == fields, (name, i, l)
            yield kind, ok, f


def main():
    en, sd = [], []
    for kind, ok, (t, s, d, x) in lines("idioms-en.txt", 4):
        assert re.search(r"[\u0620-\u06ff]", s) and not re.search(r"[A-Za-z]", s), (t, s)
        en.append({"id": slug(t), "t": t, "k": kind[0], "s": s, "e": d, "x": x} | ({"c": 1} if ok else {}))
    ids = {x["id"]: x for x in en}
    assert len(ids) == len(en)
    seen = {}
    for kind, ok, (t, w, d, like) in lines("idioms-sd.txt", 4):
        assert plain(t) not in seen, t
        seen[plain(t)] = 1
        x = {"id": plain(t).replace(" ", "-"), "t": t, "k": kind[0], "w": w, "e": d} | ({"c": 1} if ok else {})
        if like:                                    # an English one that says much the same: linked both ways when it is in the list
            x["l"] = slug(like) if slug(like) in ids else "=" + like
            if slug(like) in ids:
                ids[slug(like)].setdefault("l", []).append(x["id"])
        sd.append(x)
    put = lambda x: {k: v if k in ("id", "l") else spelling.deep(v) for k, v in x.items()}           # the addresses stay
    json.dump({"en": [put(x) for x in en], "sd": [put(x) for x in sd]}, open(OUT, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print(len(en), "English,", len(sd), "Sindhi,", sum("l" in x for x in en), "English ones with a Sindhi partner")
    if sys.argv[1:]:
        from misaki import en as g2p
        with open(sys.argv[1], "w", encoding="utf-8") as f:
            for region in ("us", "uk"):
                say = g2p.G2P(trf=False, british=region == "uk", fallback=None)
                for x in en:
                    t = x["t"][0].upper() + x["t"][1:]
                    for w, both in SOUNDS.items():
                        t = t.replace(w, f"[{w}](/{both[region == 'uk']}/)")
                    ph = say(t)[0]
                    assert "❓" not in ph, (x["t"], ph)
                    f.write(json.dumps({"f": f"{region}/sayings/{x['id']}", "ph": ph}, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
