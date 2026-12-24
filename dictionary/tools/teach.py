"""Teach the translator from paragraphs.txt: English with the Sindhi that it should have, most of it in whole paragraphs.

usage: python3 teach.py MODEL PIECES OUT.npz [BEFORE.npz]        (needs: pip install numpy onnx torch sentencepiece, and node)

MODEL   as for translator.py
PIECES  folder with model.SRC and model.TGT, the lists of word pieces of the original model
OUT     what translator.py takes as its fourth argument
BEFORE  the OUT of an earlier time, to go on from there with fewer rounds, for example after a few more sentences

The model learns for a few rounds from every paragraph, cut into runs of one to six sentences, always in another way: so it
learns to read sentences together. It learns with the matrices as the page gets them, in 4 bits, which also makes good much
of what those cost. In its table of Sindhi words, those that it hardly ever met before have small numbers, and it could not
say شينهن or ڇٽي however often it read them: so these rows of the table learn too, faster than the rest. keep.txt holds
ordinary English sentences with the Sindhi of the untaught model, so that it does not forget them. On four processor cores
this takes about half an hour.
"""
import collections
import json
import os
import random
import re
import subprocess
import sys

import numpy as np
import onnx
import sentencepiece
import torch
import torch.nn.functional as Fn
from onnx import numpy_helper as nh

HERE = os.path.dirname(os.path.abspath(__file__))
MODEL, PIECES, OUT, *BEFORE = sys.argv[1:]
D, H, L, BLOCK = 512, 8, 18, 32         # size of a word, heads, layers, how many numbers share one scale
ROUNDS, RATE, KEEP = (4, 5e-5, 700) if BEFORE else (7, 6e-5, 900)           # KEEP: ordinary sentences in a round
HOW, DROP = .4, .1                      # how much those count, and how many of the numbers are left out while it learns
rnd = random.Random(5)
torch.manual_seed(1)


# ---------- the model, with the weights of the ONNX files
def weights(file):
    """The numbers of the model by name. The matrices have lost theirs: the step that uses one gives it back."""
    W, graph = {}, onnx.load(os.path.join(MODEL, file)).graph
    given = {i.name: i for i in graph.initializer}
    for n in graph.node:
        if n.op_type == "MatMul":
            for x in n.input:
                if x in given and len(given[x].dims) == 2:
                    W[re.sub(r"^/|/MatMul$", "", n.name).replace("/", ".") + ".weight"] = nh.to_array(given[x]).T
    W.update((k, nh.to_array(i)) for k, i in given.items() if not k.startswith("onnx::"))
    return W


def scales(w):
    """One scale for every BLOCK of numbers: out of a few, the one with the smallest error in 4 bits (as in translator.py)."""
    b = w.reshape(len(w), -1, BLOCK).astype(np.float32)
    top = np.take_along_axis(b, np.abs(b).argmax(-1, keepdims=True), -1)
    top[top == 0] = 1e-9
    best, scale = np.full(top.shape, np.inf, np.float32), top / -8
    for f in np.linspace(.6, 1.06, 12, dtype=np.float32):
        c = top * f / -8
        e = np.square(np.clip(np.round(b / c), -8, 7) * c - b).sum(-1, keepdims=True)
        scale, best = np.where(e < best, c, scale), np.minimum(e, best)
    return torch.tensor(scale)


E, Dc = weights("encoder_model.onnx"), weights("decoder_model.onnx")
tgt = json.load(open(os.path.join(MODEL, "dict.TGT.json"), encoding="utf-8"))
OK = re.compile(r"[\x20-\x7e\u2581\u0600-\u06ff\u0750-\u077f\u200c\u200d\u2013\u2014\u2018\u2019\u201c\u201d\u2026\u00a3\u20ac\u20b9\u00b0]+")
words = [(i, p) for i, p in enumerate(sorted(tgt, key=tgt.get)) if i < 4 or OK.fullmatch(p)]        # as in translator.py
# The table of the English words stays as it is.
TABLE = {"encoder": torch.tensor(E["encoder.embed_tokens.weight"]), "decoder": torch.tensor(Dc["lm_head.weight"][[i for i, _ in words]])}
PLACE = {s: torch.tensor(W[f"/{s}/embed_positions/Constant_5_output_0"].astype(np.float32)) for s, W in (("encoder", E), ("decoder", Dc))}
P = {k: torch.nn.Parameter(torch.tensor(v)) for s, W in (("encoder", E), ("decoder", Dc)) for k, v in W.items() if re.match(s + r"\.(layers|layer_norm|layernorm)", k) and v.dtype == np.float32}
SIZE = TABLE["decoder"].norm(dim=1, keepdim=True)           # small for a word that the model hardly ever met
RARE = 2.5e-3 * ((1.5 - SIZE) / .6).clamp(.02, 1)
if BEFORE:
    was = np.load(BEFORE[0])
    P, TABLE["decoder"] = {k: torch.nn.Parameter(torch.tensor(was[k])) for k in P}, torch.tensor(was["table"])
TABLE["decoder"].requires_grad_()
SCALE = {k: torch.tensor(was[k + " scale"]) if BEFORE else scales(v.detach().numpy()) for k, v in P.items() if v.ndim == 2}


class Small(torch.autograd.Function):
    """A matrix in 4 bits. What it should learn goes to the numbers behind it, as if nothing had been rounded."""
    @staticmethod
    def forward(_, w, scale):
        return ((w.view(len(w), -1, BLOCK) / scale).round_().clamp_(-8, 7) * scale).view_as(w)

    @staticmethod
    def backward(_, g):
        return g, None


def lin(k, x):
    return Fn.linear(x, Small.apply(P[k + ".weight"], SCALE[k + ".weight"]), P[k + ".bias"])


def norm(k, x):
    return Fn.layer_norm(x.float(), (D,), P[k + ".weight"], P[k + ".bias"], 1e-5)


def attend(k, x, y, mask):
    q, key, v = (lin(f"{k}.{c}_proj", z).view(len(x), -1, H, D // H).transpose(1, 2) for c, z in (("q", x), ("k", y), ("v", y)))
    return Fn.dropout(lin(k + ".out_proj", Fn.scaled_dot_product_attention(q, key, v, attn_mask=mask).transpose(1, 2).reshape(x.shape)), DROP)


def feed(p, x):
    return x + Fn.dropout(lin(p + ".fc2", Fn.gelu(lin(p + ".fc1", norm(p + ".final_layer_norm", x)))), DROP)


def first(side, ids):
    return norm(side + ".layernorm_embedding", TABLE[side][ids] * D ** .5 + PLACE[side][2:2 + ids.shape[1]])


def forward(src, there, out):
    x, there = first("encoder", src), there[:, None, None, :]
    for i in range(L):
        p = f"encoder.layers.{i}"
        y = norm(p + ".self_attn_layer_norm", x)
        x = feed(p, x + attend(p + ".self_attn", y, y, there))
    seen, x = norm("encoder.layer_norm", x), first("decoder", out)
    before = torch.ones((out.shape[1],) * 2, dtype=torch.bool).tril()[None, None]
    for i in range(L):
        p = f"decoder.layers.{i}"
        y = norm(p + ".self_attn_layer_norm", x)
        x = x + attend(p + ".self_attn", y, y, before)
        x = feed(p, x + attend(p + ".encoder_attn", norm(p + ".encoder_attn_layer_norm", x), seen, there))
    return norm("decoder.layer_norm", x)


# ---------- what it learns from
SRC, TGT = (sentencepiece.SentencePieceProcessor(model_file=os.path.join(PIECES, f)) for f in ("model.SRC", "model.TGT"))
known, place = json.load(open(os.path.join(MODEL, "dict.SRC.json"), encoding="utf-8")), {p: i for i, (_, p) in enumerate(words)}
old = [l.rstrip("\n").split(" | ") for l in open(os.path.join(HERE, "keep.txt"), encoding="utf-8")]      # both as the model has them
forms, memo = collections.defaultdict(collections.Counter), {}


def base(t):
    return re.sub(r"[ہھ]", "ه", re.sub(r"[یىے]", "ي", t))


for _, t in old:
    for w in t.split():
        forms[base(w)][w] += 1


def spelling(w):
    """A word in the letters of the model, whose ه is ہ or ھ: as it writes this word itself, or else in the fewest pieces."""
    if w not in memo:
        ways = [""]
        for c in base(w).replace("ي", "ی"):
            ways = [x + y for x in ways for y in ("ہھ" if c == "ه" else c)][:64]

        def cost(x):
            p = TGT.encode(x, out_type=str)
            return len(p), sum(place.get(q, 10 ** 6) for q in p)
        memo[w] = forms[base(w)].most_common(1)[0][0] if base(w) in forms else min(ways, key=cost)
    return memo[w]


def pieces(english, sindhi):
    x = [known["eng_Latn"], known["snd_Arab"]] + [known.get(p, 3) for p in SRC.encode(english, out_type=str)] + [2]
    return x, [place.get(p, 3) for p in TGT.encode(sindhi, out_type=str)] + [2]


def lesson(english, sindhi):
    t = re.sub(r"<ID(\d)>", r" <ID\1 ", re.sub("[”“]", '"', re.sub(r"[\u064b-\u0652\u0670]", "", sindhi))).replace(".", "۔")
    return pieces(english, " ".join(spelling(w) if re.search("[\u0620-\u06ff]", w) else w for w in re.sub(r'([۔،؟!:؛"()])', r" \1 ", t).split()))


def one_round(runs, before):
    """Every sentence alone, every paragraph twice, cut in two ways, and some of the old ones, in lots of about the same length."""
    out = [(x, HOW) for x in rnd.sample(before, KEEP)]
    for w in runs.values():
        end = 1 + max(i for i, _ in w)
        for _ in range(2 if end > 1 else 1):
            i = 0
            while i < end:
                n = min(rnd.choices(range(1, 7), [30, 20, 20, 15, 8, 7])[0], end - i)
                while (i, n) not in w:
                    n -= 1
                out.append((w[i, n], 1))
                i += n
    out.sort(key=lambda g: len(g[0][1]) + rnd.random() * 6)
    lots = [[]]
    for g in out:
        if lots[-1] and max(len(x) + len(y) for (x, y), _ in lots[-1] + [g]) * (len(lots[-1]) + 1) > 1100:
            lots.append([])
        lots[-1].append(g)
    rnd.shuffle(lots)
    return lots


def loss(lot):
    n, s, t = len(lot), max(len(x) for (x, _), _ in lot), max(len(y) for (_, y), _ in lot)
    src, out, want, how = (torch.ones(n, k, dtype=torch.long) for k in (s, t, t, t))
    there, how = torch.zeros(n, s, dtype=torch.bool), how * 0.
    for i, ((x, y), w) in enumerate(lot):
        x, y = torch.tensor(x), torch.tensor(y)
        src[i, :len(x)], there[i, :len(x)], out[i, :len(y)], want[i, :len(y)], how[i, :len(y)] = x, True, torch.cat([y[-1:], y[:-1]]), y, w * (y != 3)
    at = how > 0
    with torch.autocast("cpu", dtype=torch.bfloat16):
        p = Fn.linear(forward(src, there, out)[at], TABLE["decoder"])
    p = Fn.log_softmax(p.float(), -1)
    return ((-.9 * p.gather(1, want[at][:, None])[:, 0] - .1 * p.mean(-1)) * how[at]).sum() / how[at].sum()


class Rows:
    """Adam for the table of Sindhi words, but only for the words of this lot: the others stay where they are."""
    def __init__(self, table):
        self.table, self.mean, self.square, self.n = table, torch.zeros_like(table), torch.zeros_like(table), torch.zeros(len(table), 1)

    @torch.no_grad()
    def step(self, rows, part):
        g = self.table.grad[rows]
        self.n[rows] += 1
        self.mean[rows] = .9 * self.mean[rows] + .1 * g
        self.square[rows] = .98 * self.square[rows] + .02 * g * g
        n = self.n[rows]
        self.table[rows] -= RARE[rows] * part * (self.mean[rows] / (1 - .9 ** n)) / ((self.square[rows] / (1 - .98 ** n)).sqrt() + 1e-8)
        self.table.grad = None


def main():
    runs = collections.defaultdict(dict)                 # paragraph -> (first sentence, how many) -> pieces
    for p, i, n, english, sindhi in json.loads(subprocess.run(["node", os.path.join(HERE, "teach.js")], capture_output=True, check=True).stdout):
        runs[p][i, n] = lesson(english, sindhi)
    before = [pieces(*l) for l in old]
    plan = [lot for _ in range(ROUNDS) for lot in one_round(runs, before)]
    way = torch.optim.AdamW(P.values(), betas=(.9, .98), weight_decay=0., fused=True)
    table = Rows(TABLE["decoder"])
    for i, lot in enumerate(plan):
        part = i / 30 if i < 30 else 1 - .95 * (i - 30) / (len(plan) - 30)
        for g in way.param_groups:
            g["lr"] = RATE * part
        way.zero_grad()
        v = loss(lot)
        v.backward()
        torch.nn.utils.clip_grad_norm_(P.values(), 1.)
        way.step()
        table.step(torch.tensor(sorted({w for (_, y), _ in lot for w in y})), part)
        if i % 20 == 19:
            print(i + 1, "of", len(plan), round(v.item(), 2), flush=True)
    np.savez(OUT, table=TABLE["decoder"].detach().numpy(), **{k: v.detach().numpy() for k, v in P.items()}, **{k + " scale": v.numpy() for k, v in SCALE.items()})


main()
