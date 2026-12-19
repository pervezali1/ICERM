// Bridge Master: names and version in one place, so the app can be renamed later without hunting through the code.
// (The installed-app name is also in manifest.webmanifest, and the page title in index.html.)
(function (root) {
  "use strict";
  const config = {
    name: "Bridge Master",          // shown in the header and the about box
    shortName: "Bridge",            // under the icon on a phone
    version: 8,                     // bump on every release, together with CACHE in sw.js
    sourceUrl: "https://github.com/pervezali1/ICERM/tree/HEAD/bridge"
  };
  root.BridgeConfig = config;
  if (typeof module !== "undefined" && module.exports) module.exports = config;
})(typeof globalThis !== "undefined" ? globalThis : this);
