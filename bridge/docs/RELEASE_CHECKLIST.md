# Bridge Master: release checklist

Bridge Master is **published as a website only**: <https://pervezali1.github.io/ICERM/bridge/>, installable from the browser (Add to Home Screen) and playable offline. It is **not** in Google Play or the App Store. Nothing below has been bought, signed or submitted.

Steps marked **(Pervez)** need his accounts, payment or approval. They are never done by an automated session.

## Before any store release

- [x] Works offline after the first visit (service worker caches every file)
- [x] Installable: web app manifest with name, icons (192, 512, maskable 512, Apple touch icon), theme colour, standalone display
- [x] No account, no sign-in, no network calls besides loading the app's own files
- [x] No ads, no purchases, no gambling or wagering, no tracking or analytics
- [x] No API keys or secrets in the code
- [x] Your data stays on the device (`localStorage`); Profile can export it as a file and delete all of it
- [x] Automated tests pass in CI
- [x] Privacy policy page (`bridge/privacy.html`, version 10): the app collects nothing, progress stays on the device, how to save or delete it, GitHub Pages hosting, read aloud uses on-device voices only. Linked from Settings. Required by both stores even for apps that collect nothing. `tests/release.test.js` checks the code still matches what it says.
- [x] Accessibility, automated part (version 10): text size, high contrast (also from the phone's setting), read bids and cards aloud, words for every card and call, sheets that hold keyboard focus, visible focus everywhere. axe-core finds no WCAG 2.1/2.2 A/AA problems on 14 screens in 9 looks; a whole deal bid and played with the keyboard only.
- [ ] Accessibility on real phones: a VoiceOver walkthrough (iPhone) and a TalkBack walkthrough (Android) of a whole deal, a lesson and the settings. **(Pervez, or a tester with the phone)**
- [ ] Tested on real phones: an iPhone (Safari and installed) and an Android phone (Chrome and installed)
- [x] Store listing text, screenshots (1080 × 2160 for Play, 1290 × 2796 for the App Store) and the 1024 × 500 feature graphic (version 10): `docs/STORE_LISTING.md`; pictures in the project files `bridge-master/store/`
- [ ] App name settled. **"Bridge Master" is already the name of an App Store app** (id 1357415191), and "Master's Bridge" exists too, so a new store name is needed before submitting. Search both stores for the new name. The name lives in `config.js`, `manifest.webmanifest`, the `<title>` of `index.html` and `privacy.html`; then re-run the screenshot script. **(Pervez picks the name)**
- [ ] Contact email for the store listing **(Pervez)**

## Google Play (same route as the Sudoku app)

A Trusted Web Activity: an Android app that opens the live website full screen. Built with PWABuilder from the live URL, so every website update reaches the app without a new upload.

1. **(Pervez)** Google Play developer account (one-time US$25; personal accounts must run a closed test with at least 12 testers for 14 days before applying for production). The account opened for Sudoku can be reused.
2. **(Pervez)** On pwabuilder.com, package `https://pervezali1.github.io/ICERM/bridge/` for Android. Suggested package name `io.github.pervezali1.bridge` (permanent once uploaded). Keep the signing key safe; PWABuilder generates it on his computer.
3. **(Pervez)** Upload to a closed test in Play Console; fill in Data safety ("no data collected"), content rating (card game; no gambling, no simulated gambling with money), target audience, privacy policy URL.
4. Digital Asset Links: add Bridge's package and its SHA-256 fingerprints (from Play Console › App integrity) to `https://pervezali1.github.io/.well-known/assetlinks.json` in the `pervezali1/pervezali1.github.io` repository, next to the Sudoku entry. Without it the app shows a thin address bar. A session can prepare that pull request once Pervez sends the fingerprints; he merges it.
5. **(Pervez)** After the closed test, apply for production and submit for review.

## App Store (iPhone and iPad)

Apple does not accept web wrappers built from a website alone without a Mac and Xcode.

1. **(Pervez)** Apple Developer Program membership (US$99 a year).
2. **(Pervez, on a Mac)** Wrap the app with Capacitor (the `bridge/` folder becomes the app's web assets) or with PWABuilder's iOS package, open it in Xcode, set the bundle id (suggested `io.github.pervezali1.bridge`), sign with his team, and test on a device.
3. **(Pervez)** App Store Connect listing, privacy "nutrition label" (Data Not Collected), age rating, screenshots for 6.7" and 5.5" iPhones and for iPad if supported.
4. **(Pervez)** Submit for review. Guideline 4.2 (minimum functionality) rejects thin website wrappers; Bridge Master runs entirely offline with its own game engine, which helps, but the risk should be known.

## Each release

- [ ] Bump `version` in `config.js` (the footer reads it) and `CACHE` in `sw.js` (`icerm-bridge-vN`)
- [ ] `npm test` passes; benchmark run if `play.js` or `bidding.js` changed
- [ ] Browser checks in `TESTING.md` done; no console errors
- [ ] `CHANGELOG.md` and `ROADMAP.md` updated
- [ ] Pull request merged into the default branch; GitHub Pages deploy succeeded
- [ ] Hard reload (Cmd+Shift+R) on the live site shows the new version (Pages caches pages for about 10 minutes)
