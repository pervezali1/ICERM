"""Bundle the clips of audio/us and audio/uk into audio/packs, one file for each voice and letter, for the page's offline download.

usage: python3 pack.py        (after voice.py has made or changed clips)

A pack is: the length of its index (4 bytes, little-endian), the index as JSON {word: [start, bytes]}, then the clips one after another.
packs/list.json gives the size and a fingerprint of each pack, so that the page can show the size and notice a new version.
"""
import hashlib
import json
import os

AUDIO = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "audio")


def main():
    out = os.path.join(AUDIO, "packs")
    os.makedirs(out, exist_ok=True)
    listing = {}
    for region in ("us", "uk"):
        listing[region] = []
        for letter in sorted(os.listdir(os.path.join(AUDIO, region))):
            folder, index, clips, at = os.path.join(AUDIO, region, letter), {}, [], 0
            for f in sorted(os.listdir(folder)):
                clip = open(os.path.join(folder, f), "rb").read()
                index[f[:-4]] = [at, len(clip)]
                clips.append(clip)
                at += len(clip)
            head = json.dumps(index, separators=(",", ":")).encode()
            pack = len(head).to_bytes(4, "little") + head + b"".join(clips)
            with open(os.path.join(out, f"{region}-{letter}.pack"), "wb") as f:
                f.write(pack)
            listing[region].append([letter, len(pack), hashlib.sha256(pack).hexdigest()[:8]])
    with open(os.path.join(out, "list.json"), "w") as f:
        json.dump(listing, f, separators=(",", ":"))
    print({r: round(sum(x[1] for x in l) / 1e6, 1) for r, l in listing.items()}, "MB")


if __name__ == "__main__":
    main()
