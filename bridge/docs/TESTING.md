# Bridge Master: testing

## Automated tests

Run them in `bridge/` with Node 22 or newer (no packages to install):

```
npm test
```

which runs `node --test "tests/*.test.js"`. GitHub Actions runs the same command on every pull request that touches `bridge/` and on every push to the default branch (`.github/workflows/bridge-tests.yml`). 79 tests, about 29 seconds.

| File | What it checks |
| --- | --- |
| `engine.test.js` | 52 different cards in every deal; the shuffle is fair (each card reaches each seat about equally often over many deals); dealer and vulnerability of all 16 boards; which calls are legal (insufficient bids, double only an opponent's bid, redouble only a double); auctions end after three passes, or four at the start; declarer is the first of the side to name the final strain; following suit; trick winner with and without trumps; hand features (points, shape, balanced). |
| `scoring.test.js` | Duplicate scores against published reference values, including 1♥ redoubled made (520 / 720), 6♠ doubled vulnerable (1660), 7NT redoubled vulnerable down 13 (−7600); the score lines add up to the total. Rubber bridge: a 2–1 and a 2–0 rubber, vulnerability from games won, part-scores wiped by a game, honours (100 / 150 / 150 for four aces), the unfinished-rubber rule; no deal after the rubber is over. IMP table boundaries and matchpoints with ties. Suit-split odds add up to 1 and match known values (3-2 = 67.8 %). |
| `bidding.test.js` | 2,000 random auctions by the computer: every call legal, every auction ends, every call has a meaning. 800 more with a random South. Textbook openings (1NT 15–17 balanced, 5-card majors, strong 2♣, weak twos), Stayman and Jacoby transfers, `meaning()` of common calls. |
| `academy.test.js` | The Bridge Academy: 150 questions of each of the 24 kinds are well formed (the answer is one of the options, no repeated options, no blank text). Answers agree with the engine (trick winners, points, balanced, losers, scores, IMPs, following suit) and with the bidding system, with and without the convention card (openings, responses, bids over 1NT, overcalls, answers to a takeout double, and Blackwood answers against what the computer answers to 4NT). Defence answers are what the computer defenders play in the same position (opening leads against a suit contract, attitude signals, second hand low, third hand high). Finesse-or-drop: the exact chances, 20,000 simulated layouts within 1.5 points of them, and "eight ever, nine never". Mastery checks cover every kind of exercise; four of five masters a module and mastery stays; old lesson progress carries over once. Every lesson renders with a known demonstration. |
| `conventions.test.js` | 3,000 computer auctions with every convention on: legal, ending, every call explained, and each convention used at least once; 800 more with a random South. Each convention on textbook hands: Jacoby 2NT and all five kinds of answer, splinters (and none in hearts over 1♠), Texas over 1NT and 2NT, Gerber with its answers and the asker's sign-off or slam, Roman Key Card Blackwood answers (all four), sign-off, slam, "one or four" read from partner's strength, the king ask and the grand slam, Michaels and Unusual 2NT with partner's answers. 4NT stays natural after our 1NT with no agreed suit. With no card the version 3 system is unchanged. The losing trick count. |
| `puzzles.test.js` | Every one of the 36 puzzles again with the solver: the hands are legal (equal lengths, no repeated card, North-South on lead), the most North-South can take is the target, exactly one first card (or equal cards) reaches it out of at least three choices, and some top winner fails. The step-by-step solution reaches the target against the best defence with at least two "only card" moments; a wrong first card followed by best play on both sides never does. Hints: the count, a suit hint naming the right suit, a card hint naming the solver's card; after a losing card the hint says to undo. Top winners, equal cards, and the progress record. |
| `maths.test.js` | The mathematics lab: suit breaks against the textbook table (5 cards: 67.83 / 28.26 / 3.91 %; 4 cards: 40.70 / 49.74 / 9.57 %; 6 cards: 35.53 / 48.45 / 14.53 / 1.49 %) and the engine's own table; vacant places (7 against 12: 7/19); restricted choice from the exact counts (4 missing: 64.7 % for the finesse, 47.8 % if East always drops the queen); high-card points (average 10, 9.41 % for exactly 10, partner's average a third of the rest) against hands from the engine's dealer; partner's suit length; the sacrifice arithmetic (4♥ vulnerable 620 against 4♠ doubled two down 300: break-even 400/720, IMPs from the engine's table). Every simulation within four standard errors of its exact figure. |
| `solver.test.js` | The double-dummy solver agrees with brute force on random 3- and 4-card endings, with and without trumps, from any point in a trick; `evalMoves` agrees with `solve`. |
| `play.test.js` | The masked view hides exactly the right hands for the opening leader, the defenders, dummy and declarer, and reading a hidden hand fails. 40 whole deals played by the computer with `debug` on: every card legal, no peeking (a peek would throw), the score lines add up; the Hint always offers a legal card. Every level (Beginner to Expert) plays whole deals legally without peeking; partner never below Advanced; a forced slip always changes the card. Signals on a hand-built deal: a high spot card on partner's lead with the king, the lowest without an honour, partner reading the signal and continuing the suit, a count card on declarer's lead. The coach's expert analysis gives a value for every legal card from layouts it may see (no peeking) and nothing at the opening lead; its counting for declarer and defenders. |
| `analysis.test.js` | The play check: on 40 small deals played with random cards, every card's cost and suggested better card agree with brute force. The makeable-contracts table agrees with brute force on 25 small deals. Highest makeable contracts read from a table. One full-deal value agrees with the version 2 solver. |
| `game.test.js` | Whose turn it is in the auction and the play; illegal calls and cards refused (a bid lower than the last, a card out of turn, not following suit when you can); passed-out deals; the opening leader is left of declarer; save and restore at any point, including a damaged save (refused, not half-loaded) and a version 1 save (upgraded); records for Analyze, `fromRecord`, replay from a trick; practice deals have what they promise (bidding: South has an opening hand, declarer: North-South declare a game, defence: East-West declare); a full rubber to the end; the Adaptive level moves up after 3 wins in 4, down after 3 losses in 4, and stays within Beginner to Expert. The convention card stays with a deal through the computer's bidding, records, saves and replays, and a deal without a card bids without conventions. |

## Benchmark of the computer's play

Not part of `npm test` because it takes minutes:

```
npm run bench -- 15 1     # 15 deals starting at seed 1
node bench/signals-ab.js 10 intermediate 1   # defenders with and without signals, same deals
node bench/make-puzzles.js 30000 1 > /tmp/pz.json && node bench/make-puzzles.js --pick /tmp/pz.json   # the puzzle search (about 3 minutes) and the 36 picked
```

See `AI_DESIGN.md` for what it measures and the latest results. Run it before and after any change to `play.js` or `bidding.js` and note the numbers in `CHANGELOG.md`.

## Checks in a real browser

Before each pull request the page is opened in Chromium with Playwright (headless, from the repository root served by `python3 -m http.server`), with the console watched for errors. Scripts are kept in the project files (`bridge-master/build/`), not in the repository. Version 2 was checked at:

- **Phone portrait** 390 × 844 (iPhone 14 size): a whole deal bid and played by tapping; the result screen; every tab (Learn, Practice, Analyze list and a deal, Profile, Settings) and the menu.
- **Phone landscape** 844 × 390: two-column table, cards still tappable.
- **Desktop** 1280 × 860.
- **Themes**: green, midnight blue, burgundy, minimal; dark pages; four-colour and two-colour suits; card sizes normal, large, extra large; left-handed layout.
- **Version 3**: a whole deal at Expert with the computer's cards and three Hints coming from the Web Worker; Check the play and the makeable-contracts table in Analyze (about 7 s and 26 s on the sandbox for the test deal); the Computer players settings.
- **Version 4**: a deal where South bids Blackwood (seed 1171, board 4), bid by tapping; the Hint at Detailed and at Expert analysis in the bidding and in the play (the worker's every-card table); the meaning of 4NT in the auction naming the convention; Settings with the Coach choice; the convention card page, switching one convention off, "Basic system only", "Use all" and back. No console errors.
- **Flows**: tap a call in the auction for its meaning; start bidding practice while a game is unfinished, get feedback, return to the same game; switch to rubber bridge and play deals, open the rubber score sheet; declarer practice; replay a deal from trick 5 in Analyze, reload the page and find the replay still there; change theme and dark mode in Settings; export your data as a file.


**Version 5** (`bridge-master/build/p5.js`, 390 × 844): old lesson progress carried over; every module opened, with the worked examples for answering a takeout double and for signals; the trick demonstration played card by card; exercises answered (right and wrong); the hand valuer; worked examples over 1NT; the finesse lab at 9 cards with 2,000 simulated layouts (one run: 53.5 % drop and 50.6 % finesse against the exact 53.1 % and 51.4 %, within the ±2.2 points the page quotes); the score calculator (6NT vulnerable, 12 tricks = 1440); a mastery check with one wrong answer (4 of 5, mastered); the skills on Profile. No console errors.

**Version 6** (`bridge-master/build/p6.js`, 390 × 844, also 844 × 390 dark and 1280 × 860): the puzzle list; puzzle E1 with a wrong first card (flagged: "the 2♠ falls short", defence holds you to 2), Undo, the three hints (count, "Lead a heart", "Play the A♥ from North"), then solved by tapping (recorded with 3 hints); puzzle H3 solution stepped to the end (6 tricks); the maths lab: suit breaks with 2,000 simulated layouts and vacant places 7/12 (36.8 %), finesse or drop at 9 cards, restricted choice (64.7 % exact; simulated runs fall within the quoted wobble), partner's hand with 2,000 simulated hands (in one long run of 30,000 the average was 10.65 against the exact 10.67), and a sacrifice (4♠ vulnerable against 5♥ two down: +104 points a deal, break-even 56 %; four down never pays); the Profile tile and skill row. No console errors.

## Not yet tested

- Real phones (iPhone Safari, Android Chrome) and the installed app. Planned for Phase 6; the browser checks above emulate screen sizes only.
- Screen readers (VoiceOver, TalkBack). Cards and calls have labels and a live region announces plays, but no full walkthrough has been done.
- Very old browsers. The code needs a browser from 2020 or later (ES2019, CSS grid, service workers).
