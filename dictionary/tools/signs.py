"""Pronunciation signs in the style of Google's dictionary and the New Oxford American: hope /hōp/, water /ˈwôdər/.

They are made from the phonemes of the Misaki lexicon (https://github.com/hexgrad/misaki, Apache 2.0), which are also
what the recorded voice reads, so the signs and the sound agree. See Misaki's EN_PHONES.md for its alphabet.
"""
import re

OO, UU, TH = "o\u035eo", "o\u035do", "T\u035fH"
VOWEL = {"A": "ā", "I": "ī", "O": "ō", "Q": "ō", "W": "ou", "Y": "oi", "æ": "a", "a": "a", "ɑ": "ä", "ɒ": "ä", "ɔ": "ô", "ɛ": "e", "i": "ē",
         "ɪ": "i", "u": OO, "ʊ": UU, "ʌ": "ə", "ə": "ə", "ᵊ": "ə", "ᵻ": "ə", "ɜ": "ə", "e": "ā", "o": "ō", "ɐ": "ə"}
CONS = {"ʤ": "j", "ʧ": "CH", "ʃ": "SH", "ʒ": "ZH", "θ": "TH", "ð": TH, "ŋ": "NG", "ɹ": "r", "ɾ": "d", "T": "d", "ɡ": "g", "j": "y", "x": "KH", "ʔ": "t"}
CONS.update({c: c for c in "bdfhklmnpstvwz"})
IPA = {"A": "eɪ", "I": "aɪ", "O": "oʊ", "Q": "əʊ", "W": "aʊ", "Y": "ɔɪ", "ʤ": "dʒ", "ʧ": "tʃ", "ᵊ": "ə", "ᵻ": "ɪ", "a": "æ"}
# consonants that can begin an English syllable together
ONSET = set("pl pɹ pj bl bɹ bj tɹ tw dɹ dw kl kɹ kw kj ɡl ɡɹ ɡw fl fɹ fj vj θɹ θw ʃɹ sp st sk sm sn sf sl sw mj hj hw nj "
            "spl spɹ spj stɹ skɹ skw skj".split())


def syllables(ph):
    """[(stress, onset, vowel, coda)] with the stress moved from before the vowel to before its syllable."""
    parts, cons, stress = [], "", ""
    for c in ph.replace("ː", ""):
        if c in "ˈˌ":
            stress = c
        elif c in VOWEL:
            parts.append([stress, cons, c])
            cons, stress = "", ""
        else:
            cons += c
    return parts, cons


def place(ph, sign, vowel, onsets=None, syllabic=None):
    parts, tail = syllables(ph)
    if len(parts) < 2:
        return "".join(sign(c) for _, k, v in parts for c in k) + "".join(vowel(v) for _, _, v in parts) + "".join(sign(c) for c in tail)
    out, held = "", False
    for i, (stress, cons, v) in enumerate(parts):
        n = len(cons)
        if held and stress:
            n -= 1                                         # the n of subordinate /səˈbôrdnˌāt/ closes the syllable before
        elif i and stress:
            known = (onsets or {}).get(i)
            if known and known[0] == len(cons):
                n = known[1]                               # where Wiktionary puts the mark
            else:
                n = next((k for k in range(min(3, len(cons)), 0, -1) if (cons[-k:] in ONSET if k > 1 else cons[-1] != "ŋ")), 0)
        cut = len(cons) - n
        after = tail if i == len(parts) - 1 else parts[i + 1][1]
        vv = vowel(v)
        held = bool(syllabic) and v == "ᵊ" and cons[-1:] in ("t", "d", "ɾ") and after[:1] in ("l", "n")
        if held:
            vv = ""                                        # little /ˈlidl/, button /ˈbətn/
        out += "".join(sign(c) for c in cons[:cut]) + stress + "".join(sign(c) for c in cons[cut:]) + vv
    return out + "".join(sign(c) for c in tail)


def prefix(s, word):
    """/ˈdisˌkount/ and /ˈoutˌrēCH/, not /ˈdiˌskount/ and /ˈouˌtrēCH/: a stressed prefix keeps its last consonant."""
    for p, c in (("dis", "s"), ("mis", "s"), ("sus", "s"), ("es", "s"), ("out", "t"), ("back", "k")):
        if word.lower().startswith(p):
            s = re.sub(f"^([ˈˌ][^ˈˌ]*)([ˈˌ]){c}(?=[bdfɡgjklmnprtvwyɹ])", rf"\1{c}\2", s)
    return s


def american(ph, word="", onsets=None):
    ph = re.sub("ʔn(?![ɪiəˈˌ])|ʔn(?=[ˈˌ])", "tᵊn", ph)       # button is bˈʌʔn in Misaki
    s = prefix(place(ph, CONS.__getitem__, VOWEL.__getitem__, onsets, True), word)
    if word.lower().startswith("wh") and re.match("[ˈˌ]?w", s):
        s = s.replace("w", "(h)w", 1)
    return s


def ipa(ph, onsets=None):
    f = lambda c: IPA.get(c, c)
    parts, _ = syllables(ph)
    if len(parts) == 2 and parts[0][2] in "ɪʊ" and parts[1][1:] == ["", "ə"]:
        ph = ph.replace("ˈ", "").replace("ˌ", "")          # near /nɪə/ is one syllable
    if "ː" in ph:                                          # British notes keep their long marks
        long = {}
        k = -1
        for c in ph:
            if c in VOWEL:
                k += 1
            elif c == "ː":
                long[k] = 1
        it = iter(range(len(parts)))
        return place(ph, f, lambda v: f(v) + ("ː" if long.get(next(it)) else ""), onsets)
    return place(ph, f, f, onsets)


def onsets_of(note):
    """From an IPA note such as /kəmˈpjuːtə/: {vowel number: (consonants before it, how many follow the stress mark)}."""
    s = re.sub(r"[/.()\u0361\u032f\u0329ː]", "", note).replace("dʒ", "ʤ").replace("tʃ", "ʧ").replace("ɚ", "əɹ").replace("ɝ", "ɜɹ").replace("r", "ɹ")
    out, n, cons, mark = {}, -1, 0, None
    prev = False
    for c in s:
        if c in "ˈˌ":
            mark = cons
            prev = False
        elif c in "aeiouæɑɒɔəɛɜɪʊʌɐ":
            if prev:                                       # the second half of a diphthong
                prev = False
                continue
            n += 1
            if mark is not None:
                out[n] = (cons, cons - mark)
            cons, mark, prev = 0, None, True
        else:
            cons += 1
            prev = False
    return out
