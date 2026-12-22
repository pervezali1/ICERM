"""Read the words of pronounce.py aloud into ../audio/{us,uk}/x/word.mp3, with the open voice model Kokoro-82M.

usage: python3 voice.py SAY.jsonl KOKORO_DIR [--again us/h/hope ...]

KOKORO_DIR holds model.onnx (the "timestamped" export, https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped),
tokenizer.json, af_heart.bin (American voice) and bf_emma.bin (British voice). Needs numpy, onnxruntime and ffmpeg.
Clips that exist are kept, so an interrupted run can go on; --again makes the named ones anew.
"""
import json
import os
import subprocess
import sys
from multiprocessing import Pool

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
AUDIO = os.path.join(HERE, "..", "audio")
RATE = 24000
VOICE = {"us": "af_heart", "uk": "bf_emma"}
VOWELS = "ˈˌːəiɪɜʊɑɔQAIWYO"                        # what a word can end in besides a consonant


def around(name, ph):
    """What is read before and after a word. The model needs a sign there, and which one is best was found by listening:
    a full stop after a British word that ends in a consonant adds a faint vowel ("recent" sounds like "recenter")."""
    if name.startswith("us/"):
        return ". ", "" if ph[-1] in "?!" else "."      # the start gives the American voice a clearer first consonant
    if "/sayings/" in name or "/grammar/" in name:
        return ". ", ""
    return "", "." if ph[-1] in VOWELS else ""


LOUD = 0.19                                       # the same loudness for every word (RMS of the loud part)


def start(folder):
    global session, voices, signs
    import onnxruntime as ort
    o = ort.SessionOptions()
    o.intra_op_num_threads = 1
    session = ort.InferenceSession(os.path.join(folder, "model.onnx"), o, providers=["CPUExecutionProvider"])
    voices = {k: np.fromfile(os.path.join(folder, v + ".bin"), dtype=np.float32).reshape(-1, 1, 256) for k, v in VOICE.items()}
    signs = json.load(open(os.path.join(folder, "tokenizer.json"), encoding="utf-8"))["model"]["vocab"]


def speak(ph, voice, before, after):
    """One word by itself: many words in one breath come out rushed."""
    ids = [signs[c] for c in before + ph + after]
    x, d = session.run(None, {"input_ids": np.array([[0] + ids + [0]], dtype=np.int64), "style": voices[voice][len(ids)], "speed": np.array([1], dtype=np.float32)})
    x = x.reshape(-1)
    at = np.concatenate([[0], np.cumsum(np.maximum(np.round(d.reshape(-1)), 1) * 600)]).astype(int)
    a, b = at[1 + len(before)], at[1 + len(before) + len(ph)]
    x = x[max(0, a - 1800): b + 4800]
    # cut the silence around the word by its loudness, and fade the ends so that nothing clicks
    e = np.sqrt(np.convolve(x * x, np.ones(240) / 240, "same"))
    on = np.flatnonzero(e > 0.012 * e.max())
    for g in np.flatnonzero(np.diff(on) > 2000):
        if e[on[g + 1]:].max() < 0.06 * e.max():           # a faint click of the lips well after the word
            on = on[: g + 1]
            break
    part = slice(max(0, on[0] - 480), on[-1] + 960)
    x, e = x[part].copy(), e[part]
    x *= LOUD / np.sqrt(np.mean(np.square(x[e > 0.3 * e.max()])))
    x *= min(1, 0.95 / np.abs(x).max())
    x[:120] *= np.linspace(0, 1, 120)
    x[-720:] *= np.linspace(1, 0, 720)
    return np.concatenate([np.zeros(480), x, np.zeros(1200)]).astype(np.float32)


def save(name, x):
    out = os.path.join(AUDIO, name + ".mp3")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(RATE), "-ac", "1", "-i", "-", "-map_metadata", "-1", "-write_xing", "0",
                    "-id3v2_version", "0", "-c:a", "libmp3lame", "-b:a", "32k", "-f", "mp3", out + ".part"], input=x.tobytes(), check=True)
    os.replace(out + ".part", out)


def clip(job):
    name, ph, before, after = job
    x = speak(ph, name[:2], before, after)
    save(name, x)
    return name, len(x) / RATE


def main():
    say, folder, *more = sys.argv[1:]
    again = set(more[1:]) if more and more[0] == "--again" else None
    takes = {}
    for l in open(os.path.join(HERE, "takes.txt"), encoding="utf-8"):
        if not l.startswith("#"):
            f, sign, *end = l.split()
            takes[f] = "" if sign == "none" else sign + " ", end
    jobs = []
    for x in map(json.loads, open(say, encoding="utf-8")):
        before, after = around(x["f"], x["ph"])
        if x["f"] in takes:
            before, end = takes[x["f"]]
            after = end[0] if end else after
        jobs.append((x["f"], x["ph"], before, after))
    jobs = [j for j in jobs if (j[0] in again if again else not os.path.exists(os.path.join(AUDIO, j[0] + ".mp3")))]
    print(len(jobs), "clips to make", flush=True)
    total = 0
    with Pool(os.cpu_count(), start, (folder,)) as pool:
        for i, (name, sec) in enumerate(pool.imap_unordered(clip, jobs, chunksize=8), 1):
            total += sec
            if i % 500 == 0:
                print(i, round(total / i, 2), "s each", flush=True)
    print("done")


if __name__ == "__main__":
    main()
