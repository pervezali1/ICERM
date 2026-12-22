// The sound of a word: recorded clips in audio/, or a good voice of the device for words without one, and a line of help
// for the pronunciation signs. Kept apart from the page so tests/dictionary.test.js can run the first part in Node.
"use strict";
(function (root) {
  // The signs that need a word of help, with a common word for each. They are the ones Google's dictionary uses.
  const KEY = [["ā", "day"], ["ä", "father"], ["a", "cat"], ["ē", "see"], ["e", "bed"], ["ī", "my"], ["i", "sit"], ["ō", "go"], ["ô", "saw"], ["oi", "boy"], ["ou", "out"],
    ["o\u035eo", "food"], ["o\u035do", "book"], ["ə", "ago, cup"], ["T\u035fH", "this"], ["TH", "thin"], ["CH", "chair"], ["SH", "she"], ["ZH", "vision"], ["NG", "sing"], ["KH", "loch"], ["(h)w", "what"]];
  const EASY = ["a", "e", "i", "oi", "ou"];             // read as they look
  function signs(text) {
    let s = text;
    const found = new Set();
    for (const [k] of KEY.slice().sort((a, b) => b[0].length - a[0].length)) if (s.includes(k)) { found.add(k); s = s.split(k).join(" "); }
    return KEY.filter(([k]) => found.has(k) && !EASY.includes(k));
  }

  // audio/us/h/hope.mp3; the second way to say a word is record2.mp3
  const file = (word, region, way) => `audio/${region}/${word[0]}/${encodeURIComponent(word)}${way ? way + 1 : ""}.mp3`;

  // Macs list joke voices ("Albert", "Bells") first, and other systems robotic ones, so voices are ranked.
  const JOKES = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|good news|hysterical|jester|organ|pipe organ|superstar|trinoids|whisper|wobble|zarvox|fred|junior|kathy|ralph|princess|bruce|agnes)\b/i;
  const ROBOTS = /^(eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b|espeak|pico|compact/i;
  const GOOD = /natural|neural|premium|enhanced|siri/i, FINE = /^google|online|^(samantha|ava|allison|susan|zoe|evan|nathan|tom|alex|daniel|kate|serena|oliver|jamie|stephanie|aria|jenny|guy|zira|sonia|ryan|hazel)\b|^microsoft/i;
  function voiceFor(voices, lang, online) {
    const score = v => {
      const l = (v.lang || "").replace("_", "-"), name = v.name || "";
      if (!/^en\b/i.test(l) || !online && !v.localService) return -1;
      return (l.toLowerCase() === lang.toLowerCase() ? 100 : 0) + (JOKES.test(name) ? -90 : ROBOTS.test(name) ? -40 : 0) + (GOOD.test(name) ? 30 : 0) + (FINE.test(name) ? 20 : 0) + (v.default ? 5 : 0) + (v.localService ? 2 : 0);
    };
    let best = null, top = -1;
    for (const v of voices) { const n = score(v); if (n > top) { best = v; top = n; } }
    return best;
  }

  const api = { signs, file, voiceFor, KEY };
  if (typeof module === "object") { module.exports = api; return; }
  root.Sound = api;

  // ---------- playing, in the page only
  const clips = new Map(), player = new Audio(), synth = root.speechSynthesis;
  let turn = 0, stopped = () => {};
  // The voices saved for offline use are packs of clips (tools/pack.py) in a cache of their own. offline.js fills it.
  // Its name must not begin with "icerm-dictionary-": the service worker clears those when the page changes.
  api.STORE = "icerm-dict-voice";
  api.packs = new Map();                               // the packs opened so far; emptied when the saved voices change
  async function openPack(key) {
    if (!root.caches || !await caches.has(api.STORE)) return null;
    const res = await (await caches.open(api.STORE)).match(`audio/packs/${key}.pack`, { ignoreSearch: true });
    if (!res) return null;
    const all = await res.blob(), n = new DataView(await all.slice(0, 4).arrayBuffer()).getUint32(0, true);
    return { index: new Map(Object.entries(JSON.parse(await all.slice(4, 4 + n).text()))), clips: all.slice(4 + n) };
  }
  async function saved(url) {
    const [, region, letter, name] = /^audio\/(us|uk)\/([a-z]+)\/(.+)\.mp3$/.exec(url), key = region + "-" + letter;
    if (!api.packs.has(key)) api.packs.set(key, openPack(key).catch(() => null));
    const pack = await api.packs.get(key), at = pack && pack.index.get(decodeURIComponent(name));
    return at ? pack.clips.slice(at[0], at[0] + at[1], "audio/mpeg") : null;
  }
  const download = url => fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); });
  // Fetched when the word is shown, so a tap plays at once and the clip is there offline.
  api.ready = url => {
    if (!clips.has(url)) {
      const got = saved(url).then(b => b || download(url)).then(b => URL.createObjectURL(b));
      got.catch(() => clips.delete(url));
      clips.set(url, got);
    }
    return clips.get(url);
  };
  function speak(word, lang, slow, end) {
    if (!synth) { end("This browser cannot read words aloud. The signs between slashes show the sound."); return; }
    const u = new SpeechSynthesisUtterance(word), v = voiceFor(synth.getVoices(), lang, navigator.onLine);
    u.lang = v ? v.lang : lang;
    if (v) u.voice = v;
    u.rate = slow ? 0.5 : 0.9;
    u.onend = () => end();
    u.onerror = e => end(e.error === "canceled" || e.error === "interrupted" ? "" : "No sound came from this device's voice. Check the volume, or that an English voice is installed.");
    synth.speak(u);
  }
  // Plays the clip, or reads the word with the device's voice when there is none. done(problem) runs once, at the end.
  api.play = async ({ url, word, lang, slow }, done) => {
    const me = ++turn;
    stopped();
    let over = false;
    const end = text => { if (!over) { over = true; done(text || ""); } };
    stopped = end;
    player.pause();
    if (synth) synth.cancel();
    if (url) try {
      const src = await api.ready(url);
      if (me !== turn) return;
      player.src = src;
      player.preservesPitch = player.webkitPreservesPitch = true;
      player.defaultPlaybackRate = player.playbackRate = slow ? 0.6 : 1;
      player.onended = () => end();
      await player.play();
      return;
    } catch (e) { if (me !== turn || e.name === "AbortError") return; }
    speak(word, lang, slow, end);
  };
})(typeof self === "object" ? self : this);
