// Release checks (version 10): what the privacy page promises is true of the code, and the offline cache and version
// numbers agree, so a store package never ships a page that can't open offline or a policy that says the wrong thing.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const CFG = require("../config.js");
const dir = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(dir, f), "utf8");
const sw = read("sw.js"), html = read("index.html"), app = read("app.js"), privacy = read("privacy.html");
const swFiles = JSON.parse(sw.match(/const FILES = (\[[\s\S]*?\]);/)[1]);

test("the offline cache holds every file the page loads, and its name follows the version", () => {
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
  assert.ok(scripts.length >= 14);
  for (const s of scripts.concat(["worker.js", "privacy.html", "manifest.webmanifest"])) assert.ok(swFiles.includes(s), s + " is not cached");
  for (const f of swFiles) if (f !== "./") assert.ok(fs.existsSync(path.join(dir, f)), f + " is cached but missing");
  for (const m of read("worker.js").matchAll(/importScripts\(([^)]*)\)/g)) for (const f of m[1].match(/"[^"]+"/g)) assert.ok(swFiles.includes(JSON.parse(f)), f + " (worker) is not cached");
  assert.equal(sw.match(/const CACHE = "([^"]+)"/)[1], "icerm-bridge-v" + CFG.version);
  const man = JSON.parse(read("manifest.webmanifest"));
  assert.equal(man.name, CFG.name);
  assert.equal(man.short_name, CFG.shortName);
  assert.match(html, new RegExp("<title>" + CFG.name + "</title>"));
});

test("nothing is sent: no network calls in the app's code, no outside scripts, no cookies", () => {
  const files = fs.readdirSync(dir).filter(f => f.endsWith(".js") && f !== "sw.js");
  for (const f of files) {
    const src = read(f);
    for (const bad of [/\bfetch\s*\(/, /XMLHttpRequest/, /sendBeacon/, /new\s+WebSocket/, /EventSource/, /document\.cookie/, /navigator\.geolocation/, /getUserMedia/])
      assert.doesNotMatch(src, bad, f + " uses " + bad);
  }
  for (const page of [html, privacy]) {
    assert.doesNotMatch(page, /<script[^>]+src="https?:/, "an outside script");
    assert.doesNotMatch(page, /<link[^>]+href="https?:[^"]*"[^>]*rel="stylesheet"|rel="stylesheet"[^>]+href="https?:/, "an outside stylesheet");
    assert.doesNotMatch(page, /<iframe/i);
  }
  // the service worker fetches only this site's own files
  assert.match(sw, /url\.origin !== self\.location\.origin/);
});

test("the privacy page matches the storage: every key starts with icerm-bridge- and the page says so", () => {
  const keys = [...app.matchAll(/"(icerm-bridge-[a-z-]+)"/g)].map(m => m[1]);
  assert.ok(keys.length >= 9);
  for (const k of keys) assert.ok(k.startsWith("icerm-bridge-"));
  assert.match(privacy, /icerm-bridge-/);
  assert.match(privacy, /Delete all my data/);
  assert.match(privacy, /Save a copy/);
  assert.match(app, /data-act="export"/);
  assert.match(app, /data-act="wipe"/);
  // Read aloud keeps to voices on the device, as the page says
  assert.match(privacy, /Read aloud/);
  assert.match(app, /\.filter\(v => v\.localService\)/);
  // the app links to the page
  assert.match(app, /href="privacy\.html"/);
  assert.match(privacy, /not people|never presented as real players/);
});
