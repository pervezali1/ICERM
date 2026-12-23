"use strict";
// A photo of English text on the translator's page: taken or chosen, read on the device by photo-worker.js, and handed to
// the translator as text that can still be corrected. The photo is never saved or sent. The reader's files (3 MB) are
// fetched with the first photo and kept.
const Photo = (function () {
  const LAST = 45;                                     // seconds: whatever takes longer is no page of text
  const LONG = 2600;                                   // pixels on the long side: more is slower and reads no better
  let pack = null, worker = null;

  async function files() {
    if (!pack) {
      const list = await data("../photo/list.json");
      pack = { name: "Photo reader", store: "icerm-dict-photo", names: list.map(f => f[0]), files: list.map(([name, bytes, mark]) => [`photo/${name}.pack?v=${mark}`, bytes]), old: url => url.includes("/photo/") };
    }
    return pack;
  }
  // Fetches what is missing. Also called when the translator has just been downloaded, so that photos work offline too.
  async function fetchFiles(progress) {
    const p = await files();
    if (!await Packs.full(p)) await Packs.save(p, null, progress || (() => {}));
    return p;
  }

  // The photo as pixels, upright as the camera noted it, and not larger than needed.
  async function open(file) {
    let pic;
    try { pic = await createImageBitmap(file, { imageOrientation: "from-image" }); } catch (e) {
      pic = new Image();
      pic.src = URL.createObjectURL(file);
      try { await pic.decode(); } finally { URL.revokeObjectURL(pic.src); }
    }
    const k = Math.min(1, LONG / Math.max(pic.width, pic.height)), canvas = el("canvas", { width: Math.round(pic.width * k), height: Math.round(pic.height * k) });
    canvas.getContext("2d", { willReadFrequently: true }).drawImage(pic, 0, 0, canvas.width, canvas.height);
    if (pic.close) pic.close();
    return canvas;
  }
  function stop() { if (worker) { worker.terminate(); worker = null; } }
  function read(canvas, p, tell) {
    stop();
    const { width, height } = canvas, { data: pixels } = canvas.getContext("2d").getImageData(0, 0, width, height), w = worker = new Worker("photo-worker.js");
    let late = 0;
    return new Promise((yes, no) => {
      late = setTimeout(() => yes({ paragraphs: [] }), LAST * 1000);
      w.onerror = e => no(new Error(e.message));
      w.onmessage = ({ data: m }) => { if (m.problem) no(new Error(m.problem)); else if (m.paragraphs) yes(m); else tell(m.part); };
      w.postMessage({ store: p.store, files: p.files.map(([url], i) => ({ name: p.names[i], url })), width, height, pixels }, [pixels.buffer]);
    }).finally(() => { clearTimeout(late); if (worker === w) stop(); });   // it takes much memory, which the translator needs next
  }

  // One paragraph is wanted. A short text is taken whole; of a long page, the paragraph with the most in it near the middle.
  function choose({ width, height, paragraphs: ps }) {
    if (ps.reduce((n, p) => n + p.text.length, 0) <= 700) return ps.map(() => true);
    const score = ({ text, box: [a, b, c, d] }) => Math.min(text.length, 600) * (1.3 - Math.hypot((a + c) / 2 / width - .5, (b + d) / 2 / height - .5));
    const best = ps.reduce((p, q) => score(q) > score(p) ? q : p);
    return ps.map(p => p === best);
  }

  // The two buttons, and the photo under them. before() runs before the camera opens, busy() when a photo has come, and
  // use(text) puts what was read into the page.
  function box({ before, busy, use }) {
    const shot = el("section", { class: "card shot", hidden: true }), note = el("p", { class: "note", role: "status" }), frame = el("div", { class: "frame" });
    let turn = 0;                                      // the number of the last photo
    const button = (name, text, camera) => {
      const input = el("input", { type: "file", accept: "image/*", capture: camera ? "environment" : null, hidden: true, onchange() { const f = input.files[0]; input.value = ""; if (f) take(f); } });
      return [input, el("button", { type: "button", onclick() { before(); input.click(); } }, icon(name, 20), T(text))];
    };
    async function take(file) {
      const me = ++turn, say = (t, ...more) => { if (me === turn) note.textContent = t ? T(t, ...more) : ""; };
      busy();
      shot.hidden = false;
      frame.replaceChildren();
      shot.replaceChildren(frame, note);
      say("Opening the photo…");
      try {
        let canvas;
        try { canvas = await open(file); } catch (e) { say("This picture could not be opened. Try another one."); return; }
        if (me !== turn) return;
        frame.replaceChildren(canvas);
        frame.classList.add("reading");
        shot.scrollIntoView({ block: "nearest", behavior: "smooth" });
        const percent = n => String(Math.floor(n * 10) * 10) + "%";
        let p;
        try { p = await fetchFiles(n => say("Getting the photo reader, only the first time… {0}", percent(n))); } catch (e) {
          say(e.name === "QuotaExceededError" ? "Not enough free space on this device" : "The photo reader could not be downloaded. Check your internet connection and try again.");
          return;
        }
        if (me !== turn) return;
        say("Reading the photo…");
        const got = await read(canvas, p, n => say("Reading the photo… {0}", percent(n)));
        if (me !== turn) return;
        if (!got.paragraphs.length) { say("No English text was found. Hold the phone straight above the page, come closer, and take the photo in good light."); return; }
        show(canvas, got, say);
      } catch (e) {
        if (me !== turn) return;
        console.warn("photo:", e.message);
        say("The photo could not be read. Close other apps or tabs and try again.");
      } finally { if (me === turn) frame.classList.remove("reading"); }
    }
    // The photo with its paragraphs, each a button that takes it into the text or leaves it out.
    function show(canvas, got, say) {
      if (got.turn) {
        const c = el("canvas", { width: got.width, height: got.height }), x = c.getContext("2d");
        x.translate(c.width / 2, c.height / 2);
        x.rotate(got.turn * Math.PI / 2);
        x.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
        canvas = c;
      }
      const on = choose(got), several = got.paragraphs.length > 1, text = () => got.paragraphs.filter((p, i) => on[i]).map(p => p.text).join("\n\n");
      const marks = got.paragraphs.map(({ text: t, box: [a, b, c, d] }, i) => {
        const gap = got.width * .008, at = `left:${(a - gap) / got.width * 100}%;top:${(b - gap) / got.height * 100}%;width:${(c - a + 2 * gap) / got.width * 100}%;height:${(d - b + 2 * gap) / got.height * 100}%`;
        const m = el("button", { type: "button", style: at, lang: "en", "aria-label": t.slice(0, 80), "aria-pressed": String(on[i]), onclick() { on[i] = !on[i]; m.setAttribute("aria-pressed", String(on[i])); use(text()); } });
        return m;
      });
      // Only the part with text is shown, so that it is large enough to read and to tap.
      const all = got.paragraphs.map(p => p.box), gap = got.width * .03, x0 = Math.max(0, Math.min(...all.map(b => b[0])) - gap), y0 = Math.max(0, Math.min(...all.map(b => b[1])) - gap), x1 = Math.min(got.width, Math.max(...all.map(b => b[2])) + gap), y1 = Math.min(got.height, Math.max(...all.map(b => b[3])) + gap);
      const sheet = el("div", { class: "sheet", style: `width:${got.width / (x1 - x0) * 100}%;margin-left:${-x0 / (x1 - x0) * 100}%;margin-top:${-y0 / (x1 - x0) * 100}%` }, canvas, several ? marks : null);
      frame.replaceChildren(el("div", { class: "window", style: `aspect-ratio:${x1 - x0}/${y1 - y0}` }, sheet));
      if (several) frame.scrollTop = marks[on.indexOf(true)].getBoundingClientRect().top - frame.getBoundingClientRect().top - 12;
      say(several ? "Tap a part of the photo to add it or leave it out." : "");
      use(text());
    }
    const hide = () => { turn++; stop(); shot.hidden = true; frame.replaceChildren(); };
    const buttons = el("div", { class: "photo" }, matchMedia("(pointer: coarse)").matches ? button("camera", "Take a photo", true) : null, button("picture", "Choose a picture", false));
    return { buttons, shot, hide };
  }
  return { box, fetchFiles, choose };
})();
if (typeof module !== "undefined") module.exports = Photo;
