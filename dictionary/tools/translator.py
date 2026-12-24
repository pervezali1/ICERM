"""Build translator/, the files that the page downloads to turn English into Sindhi on the device.

usage: python3 translator.py MODEL PIECES ENGINE TAUGHT.npz        (needs: pip install numpy onnx sentencepiece)

MODEL   folder with encoder_model.onnx, decoder_model.onnx, their .data files, dict.SRC.json and dict.TGT.json of
        https://huggingface.co/hari31416/indictrans2-en-indic-dist-200M-ONNX (revision a84d6e48), a copy of IndicTrans2
        by AI4Bharat (https://github.com/AI4Bharat/IndicTrans2, MIT licence)
PIECES  model.SRC, its list of English word pieces (SentencePiece), from the original model
ENGINE  the dist folder of the npm package onnxruntime-web 1.31.1 (Microsoft, MIT licence)
TAUGHT  the numbers that changed when teach.py taught the model natural Sindhi, each matrix with its scales

The model is made small enough for a phone: its numbers get 4 bits instead of 32, and of the 122,672 word pieces of the
output only those in Arabic letters or plain ASCII are kept, because the others belong to India's other scripts. Encoder and
decoder are written anew as two plain graphs, so that one step of the decoder does all the beams of the search at once
(translate-worker.js). The names end in .pack: the service worker leaves those alone, the page keeps them itself.
"""
import gzip
import hashlib
import json
import os
import re
import sys

import numpy as np
import onnx
import sentencepiece
from onnx import TensorProto as TP, helper as h, numpy_helper as nh

MODEL, PIECES, ENGINE, TAUGHT = sys.argv[1:5]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "translator")
D, H, L = 512, 8, 18                    # size of a word, heads, layers
BLOCK = 32                              # this many numbers share one scale
PART = 14 * 2 ** 20                     # a big file is cut into parts of this size, so that a broken download loses little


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


E, Dc = weights("encoder_model.onnx"), weights("decoder_model.onnx")
taught, SCALES = dict(np.load(TAUGHT)), {}
for W in (E, Dc):
    W.update((k, v) for k, v in taught.items() if k in W)
    SCALES.update((id(W[k]), taught[k + " scale"]) for k in W if k + " scale" in taught)
# The pieces of the output that are kept: Arabic letters, and plain ASCII for numbers, marks and names in Latin letters.
tgt = json.load(open(os.path.join(MODEL, "dict.TGT.json"), encoding="utf-8"))
piece = sorted(tgt, key=tgt.get)
assert [tgt[p] for p in piece] == list(range(len(piece)))
OK = re.compile(r"[\x20-\x7e\u2581\u0600-\u06ff\u0750-\u077f\u200c\u200d\u2013\u2014\u2018\u2019\u201c\u201d\u2026\u00a3\u20ac\u20b9\u00b0]+")
keep = [i for i, p in enumerate(piece) if i < 4 or OK.fullmatch(p)]
Dc["lm_head.weight"] = np.array(Dc["lm_head.weight"])
Dc["lm_head.weight"][keep] = taught["table"]


def quant(w, done={}):
    """4 bits for each number and one scale for every BLOCK of them: the one it was taught with, or else out of a few the one
    with the smallest error."""
    if id(w) not in done:
        n, k = w.shape
        b = w.reshape(n, k // BLOCK, BLOCK).astype(np.float32)
        top = np.take_along_axis(b, np.abs(b).argmax(-1, keepdims=True), -1)
        top[top == 0] = 1e-9
        best, scale = np.full(top.shape, np.inf, np.float32), SCALES.get(id(w), top / -8)
        for f in [] if id(w) in SCALES else np.linspace(.6, 1.06, 12, dtype=np.float32):
            c = top * f / -8
            e = np.square(np.clip(np.round(b / c), -8, 7) * c - b).sum(-1, keepdims=True)
            scale, best = np.where(e < best, c, scale), np.minimum(e, best)
        q = (np.clip(np.round(b / scale), -8, 7) + 8).astype(np.uint8)
        done[id(w)] = q[..., ::2] | q[..., 1::2] << 4, scale[..., 0].astype(np.float32), w
    return done[id(w)][:2]


class Graph:
    """An ONNX graph, written step by step. Big numbers go to one block of data, each only once."""

    def __init__(self, name):
        self.name, self.nodes, self.init, self.data, self.seen, self.n = name, [], [], bytearray(), {}, 0

    def op(self, kind, ins, outs=None, domain="", **more):
        self.n += 1
        outs = outs or [f"t{self.n}"]
        self.nodes.append(h.make_node(kind, ins, outs, domain=domain, name=f"{kind}_{self.n}", **more))
        return outs[0] if len(outs) == 1 else outs

    def const(self, x, big=False):
        x = np.asarray(x)
        self.n += 1
        name = f"c{self.n}"
        if not big and x.size < 64:
            self.init.append(nh.from_array(x, name))
            return name
        raw = x.tobytes()
        if raw not in self.seen:
            self.data += b"\0" * (-len(self.data) % 16)
            self.seen[raw] = len(self.data)
            self.data += raw
        t = TP(name=name, data_type=h.np_dtype_to_tensor_dtype(x.dtype), dims=x.shape, data_location=TP.EXTERNAL)
        for k, v in (("location", self.name + ".data"), ("offset", self.seen[raw]), ("length", len(raw))):
            t.external_data.add(key=k, value=str(v))
        self.init.append(t)
        return name

    def norm(self, x, W, k):
        return self.op("LayerNormalization", [x, self.const(W[k + ".weight"]), self.const(W[k + ".bias"])], axis=-1, epsilon=1e-5)

    def mul(self, x, w):
        q, scale = quant(w)
        return self.op("MatMulNBits", [x, self.const(q, True), self.const(scale, True)], domain="com.microsoft", K=w.shape[1], N=w.shape[0], bits=4, block_size=BLOCK, accuracy_level=4)

    def lin(self, x, W, k):
        return self.op("Add", [self.mul(x, W[k + ".weight"]), self.const(W[k + ".bias"])])

    def heads(self, x):
        return self.op("Transpose", [self.op("Reshape", [x, self.const(np.array([0, -1, H, D // H]))])], perm=[0, 2, 1, 3])

    def attend(self, q, k, v):
        a = self.op("MatMul", [self.op("Mul", [q, self.const(np.float32((D // H) ** -.5))]), self.op("Transpose", [k], perm=[0, 1, 3, 2])])
        y = self.op("MatMul", [self.op("Softmax", [a], axis=-1), v])
        return self.op("Reshape", [self.op("Transpose", [y], perm=[0, 2, 1, 3]), self.const(np.array([0, -1, D]))])

    def feed(self, x, W, p):
        y = self.op("Gelu", [self.lin(self.norm(x, W, p + ".final_layer_norm"), W, p + ".fc1")])
        return self.op("Add", [x, self.lin(y, W, p + ".fc2")])

    def words(self, W, w, ids, at, side):
        q, scale = quant(w)
        x = self.op("GatherBlockQuantized", [self.const(q.reshape(len(w), -1), True), ids, self.const(scale, True)], domain="com.microsoft", bits=4, block_size=BLOCK, gather_axis=0, quantize_axis=1)
        place = self.op("Gather", [self.const(W[f"/{side}/embed_positions/Constant_5_output_0"].astype(np.float32)), at], axis=0)
        return self.norm(self.op("Add", [self.op("Mul", [x, self.const(np.float32(D ** .5))]), place]), W, side + ".layernorm_embedding")

    def done(self, ins, outs):
        graph = h.make_graph(self.nodes, self.name, [h.make_tensor_value_info(*x) for x in ins], [h.make_tensor_value_info(*x) for x in outs], self.init)
        m = h.make_model(graph, opset_imports=[h.make_opsetid("", 20), h.make_opsetid("com.microsoft", 1)], ir_version=9)
        return m.SerializeToString(), bytes(self.data)


F, I64 = TP.FLOAT, TP.INT64


def encoder():
    """ids and their places -> what the decoder looks at in every layer."""
    g = Graph("encoder")
    x = g.words(E, E["encoder.embed_tokens.weight"], "ids", "at", "encoder")
    for i in range(L):
        p = f"encoder.layers.{i}"
        y = g.norm(x, E, p + ".self_attn_layer_norm")
        q, k, v = (g.heads(g.lin(y, E, f"{p}.self_attn.{c}_proj")) for c in "qkv")
        x = g.feed(g.op("Add", [x, g.lin(g.attend(q, k, v), E, p + ".self_attn.out_proj")]), E, p)
    x = g.norm(x, E, "encoder.layer_norm")
    g.op("Concat", [g.heads(g.lin(x, Dc, f"decoder.layers.{i}.encoder_attn.{c}_proj")) for i in range(L) for c in "kv"], ["cross"], axis=0)
    return g.done([("ids", I64, [1, "S"]), ("at", I64, ["S"])], [("cross", F, [2 * L, H, "S", D // H])])


def decoder():
    """The last word of every beam, and which beam it goes on from -> the 8 likeliest next words, and the memory so far."""
    g = Graph("decoder")
    one, table = g.const(np.array([0])), Dc["lm_head.weight"][keep]
    x = g.words(Dc, table, g.op("Unsqueeze", ["ids", g.const(np.array([1]))]), "at", "decoder")
    past = g.op("Split", [g.op("Gather", ["past", "from"], axis=1)], [f"past{i}" for i in range(2 * L)], axis=0, num_outputs=2 * L)
    cross = g.op("Split", ["cross"], [f"cross{i}" for i in range(2 * L)], axis=0, num_outputs=2 * L)
    now = []
    for i in range(L):
        p = f"decoder.layers.{i}"
        y = g.norm(x, Dc, p + ".self_attn_layer_norm")
        q, k, v = (g.heads(g.lin(y, Dc, f"{p}.self_attn.{c}_proj")) for c in "qkv")
        k, v = (g.op("Concat", [g.op("Squeeze", [past[2 * i + j], one]), t], axis=2) for j, t in enumerate((k, v)))
        now += [g.op("Unsqueeze", [t, one]) for t in (k, v)]
        x = g.op("Add", [x, g.lin(g.attend(q, k, v), Dc, p + ".self_attn.out_proj")])
        q = g.heads(g.lin(g.norm(x, Dc, p + ".encoder_attn_layer_norm"), Dc, p + ".encoder_attn.q_proj"))
        x = g.feed(g.op("Add", [x, g.lin(g.attend(q, cross[2 * i], cross[2 * i + 1]), Dc, p + ".encoder_attn.out_proj")]), Dc, p)
    g.op("Concat", now, ["now"], axis=0)
    y = g.mul(g.op("Squeeze", [g.norm(x, Dc, "decoder.layer_norm"), g.const(np.array([1]))]), table)
    g.op("TopK", [g.op("LogSoftmax", [y], axis=-1), g.const(np.array([8]))], ["score", "word"], axis=-1)
    return g.done([("ids", I64, ["B"]), ("from", I64, ["B"]), ("at", I64, [1]), ("past", F, [2 * L, "P", H, "T", D // H]), ("cross", F, [2 * L, H, "S", D // H])],
                  [("score", F, ["B", 8]), ("word", I64, ["B", 8]), ("now", F, [2 * L, "B", H, "U", D // H])])


def text():
    """The pieces of English words in the order in which they were learnt, with their numbers, and the pieces of the output."""
    src, sp = json.load(open(os.path.join(MODEL, "dict.SRC.json"), encoding="utf-8")), sentencepiece.SentencePieceProcessor(model_file=PIECES)
    pieces = [[p, src.get(p, 3)] for p in map(sp.id_to_piece, range(5, sp.get_piece_size()))]      # the first five are signs, not text
    return json.dumps({"start": [src["eng_Latn"], src["snd_Arab"]], "pieces": pieces, "words": [piece[i] for i in keep]}, ensure_ascii=False, separators=(",", ":")).encode()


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

    from_engine = lambda f: open(os.path.join(ENGINE, f), "rb").read()
    write("engine", from_engine("ort.wasm.min.js"), True)
    write("loader", from_engine("ort-wasm-simd-threaded.mjs"), True)
    write("machine", from_engine("ort-wasm-simd-threaded.wasm"), True)
    write("text", text(), True)
    for name, make in (("encoder", encoder), ("decoder", decoder)):
        graph, numbers = make()
        write(name, graph, True)
        for i in range(0, len(numbers), PART):
            write(f"{name}-data-{i // PART + 1}", numbers[i:i + PART])
    json.dump(listing, open(os.path.join(OUT, "list.json"), "w"), separators=(",", ":"))
    print(len(keep), "output pieces,", len(listing), "files,", round(sum(x[1] for x in listing) / 1e6, 1), "MB")


main()
