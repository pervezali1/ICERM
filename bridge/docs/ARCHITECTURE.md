# Bridge Master: architecture

Bridge Master is a contract bridge game for one player (you sit South; the computer plays North, East and West).
It lives at `bridge/` in this repository and is served by GitHub Pages at
<https://pervezali1.github.io/ICERM/bridge/>.

## Platform decision (December 17, 2026)

The master prompt preferred Flutter. Pervez chose to **grow the existing web app** instead:

- The rules engine, bidding, double-dummy solver and card play were already written and tested in plain JavaScript, and the app was live.
- The web app already installs on iPhone and Android from the browser (a Progressive Web App, PWA) and works offline.
- Google Play: the same route as the Sudoku app, a Trusted Web Activity built with PWABuilder from the live URL (see `RELEASE_CHECKLIST.md`).
- App Store: a native wrapper (Capacitor, or PWABuilder's iOS package) built in Xcode on a Mac. Not possible from the cloud sandbox where this code is written.
- What the web can't do as well: vibration on iPhone (Safari has no `navigator.vibrate`), and some store reviewers dislike thin web wrappers. The app has a lot of its own functionality, which is what App Store guideline 4.2 asks for.

If a native rewrite is wanted later, `engine.js`, `bidding.js`, `solver.js`, `play.js` and `game.js` have no page code in them and port function by function; the tests in `tests/` say what the port must do.

## No build step

Every file is served as it is. There is no bundler, framework or package to install. `package.json` exists only to name the test command (`npm test`). Each script attaches one object to `globalThis` (for the page) and to `module.exports` (for Node tests).

## Files

| File | What it does | Depends on |
| --- | --- | --- |
| `config.js` | App name, short name, version, source link. Rename the app here (plus `manifest.webmanifest` and the `<title>`). | – |
| `engine.js` | The rules: cards, seeded shuffle, boards (dealer, vulnerability), the auction, declarer, legal plays, trick winner, duplicate scoring, rubber scoring and honours, IMPs, matchpoints, suit-split odds. | – |
| `bidding.js` | The computer's bidding and `meaning()` of any call in any auction (used for Hints, the tap-a-bid explanations and alerts), with the conventions of the convention card (`CONVENTIONS`; each function takes the card as its last argument), and the losing trick count. | engine |
| `solver.js` | Exact double-dummy search (alpha-beta with a transposition table), the makeable-contracts table, and the value of each opening lead (`leadValues`, version 9). | engine |
| `play.js` | The computer's card play at four levels (`LEVELS`), defensive signals, and the coach's counting (`coachInfo`) and every-card analysis (`analyse`). Works only on a **masked view** of the deal (see `AI_DESIGN.md`). | engine, solver |
| `game.js` | One deal as a state machine: create, `applyCall`, `applyCard`, `collectTrick`, scoring, save/restore, records for Analyze, replays, practice deals. No page code. | engine, bidding, play |
| `analysis.js` | After a deal: which cards gave away tricks against perfect play, and what each side could make (all four hands known). | engine, solver |
| `worker.js` | Web Worker: runs computer cards, hints, the coach's expert analysis, the after-deal analysis, the computer field and the puzzle of the day off the page's main thread. The page starts two: one for the players at your table and the coach, one for the computer field. | engine, bidding, solver, play, game, analysis, puzzles, field, daily |
| `academy.js` | The Bridge Academy (Learn tab): seven modules of lessons, the exercise generators (built on the engine, the bidding system and the scoring), mastery checks, the finesse-or-drop odds, and progress per skill. No page code. | engine, bidding |
| `puzzles.js` | Double-dummy puzzles (Learn tab): the 36 puzzles as PBN-style deals, playing one (whose turn, legal cards, the defenders' best card from the solver), the hints and the step-by-step solution, and puzzle progress. No page code. | engine, solver |
| `pbn.js` | PBN files (version 9): writes a deal with its tags, bidding and play; reads one or more games from text, checking cards, calls and played cards against the rules, with notes on anything skipped. No page code. | engine |
| `field.js` | The computer field (version 8): eight tables where the computer bids and plays a deal in all four seats (four levels, conventions on and off), each table's play repeatable from a seed, and matchpoints and IMPs against the field. No page code. | engine, bidding, game |
| `daily.js` | The daily challenge (version 8): local dates, the deal of the day and the puzzle of the day made from the date (the puzzle search uses the puzzles.js rules), the daily record and the streak. No page code. | engine, solver, puzzles |
| `maths.js` | The mathematics lab (Learn tab): exact suit breaks with vacant places, restricted choice, points distributions, partner's length, the value of a sacrifice, and the simulations that check them. No page code. | engine |
| `app.js` | The page: table, bidding box, sheets, tabs (Play, Learn, Practice, Analyze, Profile), settings, sounds, drag to play. | all of the above |
| `index.html` | Markup and all styles (themes, dark pages, card sizes, landscape, text size, high contrast). | – |
| `privacy.html` | The privacy policy (version 10): a page of its own, linked from Settings, that follows the app's dark mode, contrast and text size. `tests/release.test.js` checks the code against what it says. | – |
| `sw.js`, `manifest.webmanifest`, `icons/` | Installable app and offline cache. | – |
| `tests/*.test.js` | Automated tests (`npm test` in `bridge/`). | Node 22 |
| `docs/` | This documentation. | – |

## Data flow

```
tap ─▶ app.js ─▶ game.js (applyCall / applyCard) ─▶ engine.js checks legality
                      │
                      ├─ computer's bid ──▶ bidding.js (own hand + auction + the deal's convention card)
                      ├─ computer's card ─▶ worker.js ─▶ play.js (masked view: own hand, dummy after the lead, cards played)
                      │                     (answer used only if the game hasn't moved on; same code on the page without a worker)
                      ▼
                 G (plain object) ─▶ localStorage "icerm-bridge-game" after every change
```

The game object `G` is plain JSON. It carries the convention card the deal was dealt with (`G.conv`, `null` for deals from versions 1 to 3), which goes into its record, saves and replays, so a deal is always bid and explained with the same card. `Game.restore()` rebuilds it from the seed and the calls and cards in the save, so a damaged save is refused rather than half-loaded, and saves from version 1 still load.

## Stored data (all on the device, nothing is sent anywhere)

| localStorage key | Holds |
| --- | --- |
| `icerm-bridge-game` | The current deal. |
| `icerm-bridge-parked` | An unfinished duplicate or rubber deal put aside while you practise or replay. |
| `icerm-bridge-settings` | Settings, including the coach level and the convention card for new deals. |
| `icerm-bridge-stats` | Totals for the Profile tab, and the Adaptive level with your last results. |
| `icerm-bridge-history` | The last 30 finished deals, for Analyze (seed + calls + cards, about 1–2 KB each), with the level played and, once you ask for them, the check of the play and the makeable-contracts table. |
| `icerm-bridge-rubber` | The rubber in progress. |
| `icerm-bridge-rubbers` | Finished rubbers (version 8), the last 20, each with its date and whole score sheet. |
| `icerm-bridge-field` | Computer fields (version 8) for the last 12 deals, by deal (seed, board, dealer, vulnerability). A finished deal's record in Analyze also keeps its field. |
| `icerm-bridge-progress` | Board counter, lessons opened before version 5, and `academy`: per module the lessons read, exercises answered and right, mastery check tries and best score, mastered and the date. `puzzles` (version 6): per puzzle the tries, the date first solved, solved cleanly (no hint, no wrong card), fewest hints in a solve, and whether the solution was shown. `daily` (version 8): per date, the deal of the day's result (with its matchpoints against the computer field) and whether the puzzle of the day was solved, cleanly, with how many hints; `dailyPz`: today's puzzle once made. |

Profile → *Save a copy* downloads all of these as one JSON file; *Delete all my data* removes them.

## Modes of play

`duplicate` (default), `rubber`, `bidding`, `declarer` and `defence` practice, `analysis` (replays, which never change stats), `shared` (a deal opened from a link, version 7), `daily` (the deal of the day, version 8) and `custom` (a deal from the deal editor or a PBN file, version 9). Only duplicate and rubber deals go into the running score; every finished deal goes into Analyze.

**Deals given as cards** (version 9): `Game.create({ deal: "N:… … … …" })` takes the 52 cards as text instead of a seed (`seed` is then 0 and `G.deal` keeps the text, written by `E.dealText` and read by `E.dealFromText`, which accepts any first seat and checks for 52 different cards). The text goes into records, saves, replays and the computer field's key, and a share link carries it as `h=` (spaces as `_`) in place of `seed=`. An imported deal can also carry a title (the PBN Event).

**Opening leads and turning points** (version 9): `BridgeAnalysis.leadTable(hands, trump, declarer)` searches one card of each group of equal cards in the leader's hand (one search each with its own step limit, sharing the transposition table) and returns declarer's tricks for every card; tricks are null where a search ran out of steps. `checkPlay` now also returns, for every card, `declAfter`: declarer's tricks with perfect play after it, counting the tricks already won (null where the solver gave up). Analyze stores these as `rec.leads` and `rec.check.path`; the turning-point chart starts from the best lead's value (or the makeable-contracts table) and marks the cards with a cost.

**The computer field** (version 8): when a duplicate deal, the deal of the day or a shared deal starts, the page asks the second worker to play it at the eight tables of `field.js`, one after another, and keeps the result by deal. `BridgePlay.choose(view, seat, level, { rnd })` takes a seeded random function: the random layouts in the Monte Carlo play and a weaker level's slips come from it, and the clock is not looked at (every sample is solved), so the field is the same on every device and in the tests. The computer still sees only its masked view (a test re-deals the hidden cards and checks the seeded choice does not change). On a device without workers the field is not started by itself (it would freeze the page); the result screen offers a button instead.

**The daily challenge** (version 8): `BridgeDaily.deal(date)` and `BridgeDaily.puzzle(date)` depend only on the local date (`YYYY-MM-DD`), through an FNV-1a hash and the engine's seeded generator. The puzzle search makes up to 20,000 endings from the date and takes the first that passes; with the current code a week of puzzles took 0 to 150 ms each in Node. If none passed, a puzzle from the list would stand in. A change to the solver or the search rules can change future puzzles of the day.

**Share links** (version 7): `bridge/?seed=…&deal=…&dealer=…&vul=…&r=…` opens a deal someone shared (`Game.shareParams` writes it, `Game.parseShare` reads and checks it; `r` is the sharer's result such as `4SX-S-10`, or `P` for passed out). The query is removed from the address straight away so a reload does not reopen it. `#puzzle=H3` opens a puzzle; `#puzzle=D2026-12-19` opens that date's puzzle of the day (version 8). Sharing uses the phone's share sheet (`navigator.share`) where there is one, otherwise the clipboard, otherwise the link is shown to copy by hand.

## Look

Four table themes (green felt from Pervez's mockup, midnight blue, burgundy, minimal light), light or dark pages (Auto follows the phone), three card sizes (extra large uses two rows when needed), four-colour or two-colour suits, a left-handed layout, landscape layout for phones on their side, and a *Less* motion setting (Auto follows the phone's reduced-motion setting).

## Accessibility (version 10)

- **Text size** (`body.text-large`, `body.text-xl`): CSS `zoom` (1.15 or 1.3) on the pages, the result screen, the contents of sheets, the tip, the bidding box and the action buttons. The table itself keeps its layout, which Card size controls. The deal editor's card grid goes to two rows per suit so its buttons stay at least 24 px wide.
- **High contrast** (`body.contrast`): full-strength text colours, `--text-2` equal to `--text`, darker lines, 2 px borders on controls, no faded labels, and a visible pattern on disabled bidding-box buttons. Auto follows `prefers-contrast: more`.
- **Words for symbols**: cards, calls and bidding-box buttons hold their name in a visually hidden span (`srText`, the `.sr` class) and hide the symbols from assistive technology (`aria-hidden`), so the accessible name is "queen of hearts" or "East: 2 no trump". Face-down hands are `role="img"` with a label; dummy's tiles are a labelled group.
- **Live region** (`#live`, `announce()`): every call (yours too), every card, every trick, the final contract when the bidding ends, and the result in words.
- **Read aloud**: `announce()` also speaks, through `speechSynthesis`, using only a voice with `localService` (on the device). While it speaks, `later()` holds back the computer's next call, card or trick collection, so the table never runs ahead of the voice.
- **Keyboard**: sheets are dialogs (focus moves to their heading, `.app` and the tab bar are `inert`, Escape closes, focus returns to where it was). Because most taps redraw part of the page, a `MutationObserver` puts focus back on the same control (found by its id or `data-` attributes) after a redraw; when that control is gone or disabled, focus waits on its nearest container with an id (for example `#bidArea` while the others bid), so the next Tab carries on from there. This only happens after keyboard use, never after a tap. `:focus-visible` outlines are drawn inside segmented buttons and auction calls (whose containers clip), and a focused card in your hand rises above its neighbours.
