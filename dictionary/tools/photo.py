"""Build dictionary/photo/*.pack, the files that read English in a photo.

usage: python3 photo.py CORE ENGLISH
  CORE     the folder of the npm package tesseract.js-core (7.0.0)
  ENGLISH  eng.traineddata from https://github.com/tesseract-ocr/tessdata_fast
Nothing is changed, only compressed. Then list.json: name, size and mark of each file.
"""
import gzip
import hashlib
import json
import os
import sys

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "photo")


def main():
    core, english = sys.argv[1:3]
    os.makedirs(OUT, exist_ok=True)
    listing = []
    for name, path in [("reader", os.path.join(core, "tesseract-core-simd-lstm.js")), ("machine", os.path.join(core, "tesseract-core-simd-lstm.wasm")), ("english", english)]:
        raw = gzip.compress(open(path, "rb").read(), 9, mtime=0)
        open(os.path.join(OUT, name + ".pack"), "wb").write(raw)
        listing.append([name, len(raw), hashlib.sha256(raw).hexdigest()[:10]])
    json.dump(listing, open(os.path.join(OUT, "list.json"), "w"), separators=(",", ":"))
    print(listing, sum(x[1] for x in listing) // 1000, "KB")


main()
