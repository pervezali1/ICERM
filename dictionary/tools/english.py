"""Build english/, the files that the page downloads to correct English on the device, before it is translated.

usage: python3 english.py MODEL        (needs: pip install numpy onnx sentencepiece)

MODEL   folder with pytorch_model.bin and spiece.model of https://huggingface.co/Unbabel/gec-t5_small (Apache 2.0): Google's
        T5 with 60 million parameters, which Unbabel taught to put sentences written by learners of English right

Its numbers get 4 bits instead of 32, and only the word pieces in plain ASCII are kept. translate-worker.js makes 8 bits of
them again when it opens the files, because browsers calculate with those ten times as fast. Encoder and decoder have the
same shape as those of the translator, so that the worker runs both in the same way, with the engine of the translator.
"""
import collections
import gzip
import hashlib
import json
import math
import os
import pickle
import sys
import zipfile

import numpy as np
import sentencepiece
from onnx import TensorProto as TP, helper as h, numpy_helper as nh

MODEL = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "english")
D, H = 512, 8                           # size of a word, heads
BLOCK = 32                              # this many numbers share one scale
PART = 14 * 2 ** 20                     # a big file is cut into parts of this size, so that a broken download loses little
L, FAR = 6, 128                         # layers; words farther apart than this count as equally far
F, I64 = TP.FLOAT, TP.INT64


class Numbers(pickle.Unpickler):
    """Reads the arrays of a PyTorch file without PyTorch. Anything else in the file is refused, so nothing in it can run."""

    def __init__(self, path):
        self.zip = zipfile.ZipFile(path)
        self.root = self.zip.namelist()[0].split("/")[0]
        super().__init__(self.zip.open(self.root + "/data.pkl"))

    def find_class(self, module, name):
        if (module, name) == ("collections", "OrderedDict"):
            return collections.OrderedDict
        if (module, name) == ("torch._utils", "_rebuild_tensor_v2"):
            return lambda data, start, shape, steps, *_: np.lib.stride_tricks.as_strided(data[start:], shape, [n * data.itemsize for n in steps]).copy()
        if (module, name) == ("torch", "FloatStorage"):
            return np.float32
        raise pickle.UnpicklingError(f"{module}.{name}")

    def persistent_load(self, what):
        return np.frombuffer(self.zip.read(f"{self.root}/data/{what[2]}"), what[1])


W = Numbers(os.path.join(MODEL, "pytorch_model.bin")).load()
sp = sentencepiece.SentencePieceProcessor(model_file=os.path.join(MODEL, "spiece.model"))
keep = [i for i in range(sp.get_piece_size()) if i < 3 or all(c == "\u2581" or " " < c <= "~" for c in sp.id_to_piece(i))]
WORDS = W["shared.weight"][keep]


def near(side, both):
    """How much a word at each distance from -FAR to FAR counts, for each head: T5 sorts the distances into 32 kinds."""
    n, kinds = 16 if both else 32, []
    for d in range(-FAR, FAR + 1):
        away = abs(d) if both else max(-d, 0)
        k = away if away < n // 2 else min(n // 2 + int(math.log(away / (n // 2)) / math.log(FAR / (n // 2)) * (n - n // 2)), n - 1)
        kinds.append(k + (n if both and d > 0 else 0))
    return W[f"{side}.block.0.layer.0.SelfAttention.relative_attention_bias.weight"][kinds]


def quant8(w):
    """8 bits for each number, and a scale for every row."""
    row = np.abs(w).max(1, keepdims=True).astype(np.float32)
    return row.tobytes() + np.round(w / row * 127).astype(np.int8).tobytes()


def quant(w):
    """4 bits for each number. Every row has its largest scale, and every BLOCK of a row its share of that in 8 bits."""
    n, k = w.shape
    b = w.reshape(n, k // BLOCK, BLOCK).astype(np.float32)
    top = np.take_along_axis(b, np.abs(b).argmax(-1, keepdims=True), -1) / -8
    row = np.abs(top).max(1, keepdims=True) * 1.06 + 1e-12
    best, share = np.full(top.shape, np.inf, np.float32), np.zeros(top.shape, np.int8)
    for f in np.linspace(.6, 1.06, 12, dtype=np.float32):      # out of a few scales, the one with the smallest error
        c = np.round(top * f / row * 127)
        c[c == 0] = 1
        e = np.square(np.clip(np.round(b / (c / 127 * row)), -8, 7) * (c / 127 * row) - b).sum(-1, keepdims=True)
        share, best = np.where(e < best, c, share).astype(np.int8), np.minimum(e, best)
    q = (np.clip(np.round(b / (share / 127 * row)), -8, 7) + 8).astype(np.uint8)
    return row[:, 0, 0].astype(np.float32).tobytes() + share.tobytes() + (q[..., ::2] | q[..., 1::2] << 4).tobytes()


class Graph:
    """An ONNX graph, written step by step. Its matrices are not in it: the worker puts them into one block of data."""

    def __init__(self, name):
        self.name, self.nodes, self.init, self.n, self.big, self.size = name, [], [], 0, [], 0

    def op(self, kind, ins, outs=None, domain="", **more):
        self.n += 1
        outs = outs or [f"t{self.n}"]
        self.nodes.append(h.make_node(kind, ins, outs, domain=domain, name=f"{kind}_{self.n}", **more))
        return outs[0] if len(outs) == 1 else outs

    def const(self, x):
        self.n += 1
        self.init.append(nh.from_array(np.asarray(x), f"c{self.n}"))
        return f"c{self.n}"

    def place(self, kind, shape, size):
        """A part of the block of data, at the next multiple of 16."""
        self.n += 1
        t = TP(name=f"c{self.n}", data_type=kind, dims=shape, data_location=TP.EXTERNAL)
        for k, v in (("location", self.name + ".data"), ("offset", self.size), ("length", size)):
            t.external_data.add(key=k, value=str(v))
        self.init.append(t)
        self.size += size + -size % 16
        return t.name

    def mul(self, x, w):
        n, k = w.shape
        self.big.append(w)
        return self.op("DynamicQuantizeMatMul", [x, self.place(TP.INT8, [k, n], k * n), self.place(TP.FLOAT, [n], 4 * n)], domain="com.microsoft")

    def heads(self, x):
        return self.op("Transpose", [self.op("Reshape", [x, self.const(np.array([0, -1, H, D // H]))])], perm=[0, 2, 1, 3])

    def attend(self, q, k, v, bias=None):
        a = self.op("MatMul", [q, self.op("Transpose", [k], perm=[0, 1, 3, 2])])
        y = self.op("MatMul", [self.op("Softmax", [self.op("Add", [a, bias]) if bias else a], axis=-1), v])
        return self.op("Reshape", [self.op("Transpose", [y], perm=[0, 2, 1, 3]), self.const(np.array([0, -1, D]))])

    def done(self, ins, outs):
        graph = h.make_graph(self.nodes, self.name, [h.make_tensor_value_info(*x) for x in ins], [h.make_tensor_value_info(*x) for x in outs], self.init)
        m = h.make_model(graph, opset_imports=[h.make_opsetid("", 20), h.make_opsetid("com.microsoft", 1)], ir_version=9)
        return self.name, m.SerializeToString(), self.big

    def norm(self, x, k):
        size = self.op("Sqrt", [self.op("Add", [self.op("ReduceMean", [self.op("Mul", [x, x]), self.const(np.array([-1]))], keepdims=1), self.const(np.float32(1e-6))])])
        return self.op("Mul", [self.op("Div", [x, size]), self.const(W[k + "layer_norm.weight"])])

    def lin(self, x, k):
        return self.mul(x, W[k + ".weight"])

    def feed(self, x, p):
        return self.op("Add", [x, self.lin(self.op("Relu", [self.lin(self.norm(x, p), p + "DenseReluDense.wi")]), p + "DenseReluDense.wo")])

    def bias(self, side, both, here, there):
        """What the distance from the words `here` to the words `there` adds: [1, heads, here, there]."""
        far = self.op("Sub", [self.op("Unsqueeze", [there, self.const(np.array([0]))]), self.op("Unsqueeze", [here, self.const(np.array([1]))])])
        far = self.op("Add", [self.op("Clip", [far, self.const(np.int64(-FAR)), self.const(np.int64(FAR))]), self.const(np.int64(FAR))])
        return self.op("Unsqueeze", [self.op("Transpose", [self.op("Gather", [self.const(near(side, both)), far], axis=0)], perm=[2, 0, 1]), self.const(np.array([0]))])


def encoder():
    """The words (as rows of WORDS) and their places -> what the decoder looks at in every layer."""
    g = Graph("encoder")
    x, bias = "words", g.bias("encoder", True, "at", "at")
    for i in range(L):
        p = f"encoder.block.{i}.layer."
        y = g.norm(x, p + "0.")
        q, k, v = (g.heads(g.lin(y, f"{p}0.SelfAttention.{c}")) for c in "qkv")
        x = g.feed(g.op("Add", [x, g.lin(g.attend(q, k, v, bias), p + "0.SelfAttention.o")]), p + "1.")
    x = g.norm(x, "encoder.final_")
    g.op("Concat", [g.heads(g.lin(x, f"decoder.block.{i}.layer.1.EncDecAttention.{c}")) for i in range(L) for c in "kv"], ["cross"], axis=0)
    return g.done([("words", F, [1, "S", D]), ("at", I64, ["S"])], [("cross", F, [2 * L, H, "S", D // H])])


def decoder():
    """The last word of every beam, its place, and which beam it goes on from -> the 8 likeliest next words, and the memory so far."""
    g = Graph("decoder")
    zero, one = g.const(np.array([0])), g.const(np.array([1]))
    x = g.op("Unsqueeze", ["words", one])
    before = g.op("Range", [g.const(np.int64(0)), g.op("Add", [g.op("Squeeze", ["at", zero]), g.const(np.int64(1))]), g.const(np.int64(1))])
    bias = g.bias("decoder", False, "at", before)
    past = g.op("Split", [g.op("Gather", ["past", "from"], axis=1)], [f"past{i}" for i in range(2 * L)], axis=0, num_outputs=2 * L)
    cross = g.op("Split", ["cross"], [f"cross{i}" for i in range(2 * L)], axis=0, num_outputs=2 * L)
    now = []
    for i in range(L):
        p = f"decoder.block.{i}.layer."
        y = g.norm(x, p + "0.")
        q, k, v = (g.heads(g.lin(y, f"{p}0.SelfAttention.{c}")) for c in "qkv")
        k, v = (g.op("Concat", [g.op("Squeeze", [past[2 * i + j], zero]), t], axis=2) for j, t in enumerate((k, v)))
        now += [g.op("Unsqueeze", [t, zero]) for t in (k, v)]
        x = g.op("Add", [x, g.lin(g.attend(q, k, v, bias), p + "0.SelfAttention.o")])
        q = g.heads(g.lin(g.norm(x, p + "1."), p + "1.EncDecAttention.q"))
        x = g.feed(g.op("Add", [x, g.lin(g.attend(q, cross[2 * i], cross[2 * i + 1]), p + "1.EncDecAttention.o")]), p + "2.")
    g.op("Concat", now, ["now"], axis=0)
    y = g.mul(g.op("Mul", [g.op("Squeeze", [g.norm(x, "decoder.final_"), one]), g.const(np.float32(D ** -.5))]), WORDS)
    g.op("TopK", [g.op("LogSoftmax", [y], axis=-1), g.const(np.array([8]))], ["score", "word"], axis=-1)
    return g.done([("words", F, ["B", D]), ("from", I64, ["B"]), ("at", I64, [1]), ("past", F, [2 * L, "P", H, "T", D // H]), ("cross", F, [2 * L, H, "S", D // H])],
                  [("score", F, ["B", 8]), ("word", I64, ["B", 8]), ("now", F, [2 * L, "B", H, "U", D // H])])


def main():
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        if f.endswith(".pack"):
            os.remove(os.path.join(OUT, f))
    listing = []

    def write(name, raw, zipped=False):
        raw = gzip.compress(raw, 9, mtime=0) if zipped else raw
        with open(os.path.join(OUT, name + ".pack"), "wb") as f:
            f.write(raw)
        listing.append([name, len(raw), hashlib.sha256(raw).hexdigest()[:10]])

    graphs = [encoder(), decoder()]
    # The first three are signs: nothing, the end, and a word that is not known. The rest are pieces with their likelihood.
    pieces = [[sp.id_to_piece(i), round(sp.get_score(i), 3)] for i in keep]
    write("text", json.dumps({"pieces": pieces, "shapes": {name: [[*w.shape, 8 if w is WORDS else 4] for w in big] for name, _, big in graphs}}, separators=(",", ":")).encode(), True)
    for name, graph, big in graphs:
        write(name, graph, True)
        numbers = b"".join(quant8(w) if w is WORDS else quant(w) for w in big)
        for i in range(0, len(numbers), PART):
            write(f"{name}-data-{i // PART + 1}", numbers[i:i + PART])
    json.dump(listing, open(os.path.join(OUT, "list.json"), "w"), separators=(",", ":"))
    print(len(keep), "pieces,", len(listing), "files,", round(sum(x[1] for x in listing) / 1e6, 1), "MB")


main()
