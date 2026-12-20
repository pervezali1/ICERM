# Bridge Master: changelog

## Version 10 (December 19, 2026): Phase 6: accessibility, privacy page, store kit

- **Accessibility settings** (Settings › Accessibility):
  - **Text size**: Normal, Large or Extra large for the lessons, menus, results, tips and the bidding box. The table keeps its layout; Card size stays a separate setting.
  - **Contrast**: High gives full-strength text, stronger borders and outlines, and no faded labels, on every table theme and in dark mode. Auto (the default) follows the phone's Increase contrast setting.
  - **Read bids and cards aloud**: says each bid, card, trick, the contract and the result with the device's own voice, and the computer waits until it has finished speaking. Only voices that run on the device are used, so no words go to an online speech service; with no such voice the setting says so and stays off.
- **Screen readers**: cards, calls and bidding-box buttons are read as words ("queen of hearts", "East: 2 no trump") instead of symbols; your own calls, the final contract and the result are announced, not only the computer's moves.
- **Keyboard and switch use**: menus and sheets act as dialogs (focus moves in, the page behind can't be reached, Escape closes and focus goes back); focus stays on the same control when the screen redraws, and waits by the bidding box while the others bid; a clear focus outline everywhere, including the overlapping cards in your hand.
- **Dummy's cards**: only the cards you can play right now are buttons, at least 24 × 24 pixels; the others are plain text, so a screen reader doesn't offer dead buttons and a finger can't miss.
- **Colour contrast** fixed where an automated WCAG check found it short: diamonds are a deeper orange (#b05000), and the "You" column, Pass and Double in the bidding, the selected tab on the Minimal theme and your row in the computer field are darker or lighter as needed.
- **Privacy policy** (`privacy.html`, linked from Settings): no account, no ads, no tracking, no cookies; what stays on the device and how to save or delete it; hosting; sharing; read aloud. It follows the app's dark mode, contrast and text size.
- **Store listing kit** (`docs/STORE_LISTING.md`): Google Play and App Store text, content rating and data safety answers, and screenshots and a feature graphic (in the project files). It notes that "Bridge Master" is already an App Store app's name, so a new store name is needed. Nothing was submitted.
- 98 automated tests (new: `release.test.js`: the offline cache holds every file and follows the version; no network calls, outside scripts or cookies in the code; the storage keys and the privacy page agree).
- Offline cache `icerm-bridge-v10`.

## Version 9 (December 19, 2026): Phase 4, part 2: deal editor, PBN files, opening leads, turning points

- **Deal editor** (Practice › Deal editor): choose a hand and tap cards to give them to it (tap again to take one back; a fourteenth card is refused), deal the rest at random, choose the dealer and vulnerability, or paste a deal in PBN style (`N:AKQ2.J4.T987.32 …`). Then play it with you as South ("Your deal": not in your running total, saved in Analyze, compared with the computer tables), copy it as PBN, save it as a .pbn file, or share a link that carries the cards themselves (`?h=…`).
- **PBN files** (Portable Bridge Notation, the format bridge programs and clubs use): *Save as PBN file* and *Copy as PBN* for any deal in Analyze, *Save all as PBN* for the whole list, written with the deal, dealer, vulnerability, contract, result, the bidding and every trick. *Open a PBN file* (Practice and Analyze) reads one or more deals from a file or pasted text, on the device (nothing is uploaded), checking every card, call and played card against the rules and saying where a file goes wrong. Each deal found can be played, played from its bidding, opened in the editor, or, with its bidding and play, analyzed.
- **Every opening lead** (Analyze): declarer's tricks after each card the opening leader could lead, with perfect play after it; the lead made is outlined and the best leads for the defence are marked. Cards of equal value are searched once. Runs in the worker with progress.
- **Turning points** (Analyze, after *Check the play*): a chart of declarer's tricks with perfect play before the opening lead and after every card, with a dot on each card that gave away a trick (green your side, red East-West), a line saying how each changed the outcome, and *Replay* from that trick.
- Deals given as cards (`deal` on the game and its record) work everywhere a seeded deal does: saves, replays, records, share links and the computer field.
- 95 automated tests (new: `pbn.test.js`; opening leads and turning points against brute force; a field for a deal you made).
- Offline cache `icerm-bridge-v9`.

## Version 8 (December 19, 2026): Phase 4, part 1: daily challenge, computer field, rubber history

- **Deal of the day** (Practice › Today, and the menu): the same 52 cards for everyone on a date, made from the date alone, so no server is needed. Board numbers go round day by day, so the dealer and vulnerability change too. It is not in your running total; a game you had not finished is kept aside and comes back with "Back to your game". Once finished, tapping it again opens the deal in Analyze.
- **Puzzle of the day** (Practice › Today, and Learn › Puzzles): a new double-dummy ending every day, the same for everyone, made from the date by the same rules as the 36 puzzles (exactly one winning first card, at least two turns with only one winning card, and cashing a top winner first fails). Easy on Monday and Tuesday (four or five cards each), medium Wednesday to Friday (six), hard at the weekend (seven). It takes well under a second to make on a computer, and it is kept once made. Share sends a link to that day's puzzle (`#puzzle=D2026-12-19`); a past day's puzzle opens from a link but does not count for the streak.
- **Daily streak**: days in a row on which you finished the deal of the day or solved the puzzle of the day, with your best run and the last seven days. On Practice and Profile.
- **Comparison against a field of computer tables**: after a duplicate deal, the deal of the day or a shared deal, the result screen shows how eight computer tables did with the same cards, with your matchpoints (2 for each table beaten, 1 for each tie) and IMPs against their average. At each table the computer bids and plays all four seats; tables differ in level (Beginner, Intermediate, Advanced, Expert) and in whether the conventions are on. Every row says "Computer table", and the panel says they are not other people. They all bid the same system, so most reach the same contract; the differences come mostly from the card play. The tables play in a second Web Worker while you play the deal, so the comparison is usually ready when you finish. Profile shows your average against the computer tables.
- **Repeatable computer play** for the field: the computer's random choices come from a generator seeded by the deal and the table, and the clock is not used, so a deal gets the same field on every device (checked: the field made in the browser for the deal of the day was identical to the one made by Node). Normal play at your table is unchanged.
- **Rubber history**: every rubber you finish is listed (the last 20) on Profile and under the score sheet, with the result, games, totals and number of deals; tap one for its whole score sheet. A rubber finished just before this version is added to the list when the app opens.
- 88 automated tests (new: `field.test.js`, `daily.test.js`, the rubber summary).
- Offline cache `icerm-bridge-v8`.

## Version 7 (December 18, 2026): share buttons

- **Share this deal** on the result screen (duplicate, rubber and shared deals): sends a link that opens the same 52 cards, with the same dealer and vulnerability, and your result (contract, declarer, tricks). On a phone it opens the share sheet; on a computer the text and link are copied.
- **Opening a shared deal**: the deal is played like a practice hand (not in your totals); a game you had not finished is kept aside and comes back with "Back to your game". When it ends, "Against the shared result" shows both results, the difference in points and in IMPs. Shared deals appear in Analyze as "Shared deal".
- **Share** after solving a puzzle: a link that opens that puzzle (`#puzzle=H3`), saying whether you solved it with no hints.
- **Share Bridge Master** in the menu.
- Links carry only the deal and the result: no names, no hands, nothing about you. Nothing is counted or tracked.
- 80 automated tests (new: share links round-trip, shared results scored like the game, bad links refused).
- Offline cache `icerm-bridge-v7`.

## Version 6 (December 17, 2026): Phase 3, part 2: puzzles and the mathematics lab

- **Double-dummy puzzles** (Learn › Puzzles): 36 endings, 12 easy (four or five cards each), 12 medium (six) and 12 hard (seven or eight). All four hands are on view; you play North and South, and the computer defends perfectly with the double-dummy solver. In every puzzle exactly one first card (or cards of equal value) works, and cashing a top winner first fails. A wrong card is flagged at once with how many tricks the defence can now hold you to; Undo takes it back. Hints come in three steps for the position in front of you (the count of tricks needed and top winners, the suit or high/low, the card), then the full solution, one North-South card at a time with a note on each ("the only card that works", "any of these works"). The puzzles were picked by `bench/make-puzzles.js` from 30,000 random endings, and the tests check every one again with the solver.
- **Mathematics lab** (Learn › Maths lab): how a suit breaks, with vacant places; finesse or drop; restricted choice; what partner holds given your hand (exact chance of each point count, game and slam values together, an eight-card fit); the value of a sacrifice in points and IMPs, with the break-even chance. Each tool gives the exact figure by counting deals and checks it by dealing random hands on request, with the size of the expected wobble.
- **Progress**: puzzles solved (and solved cleanly, with no hint and no wrong card) per tier, on the puzzle list and on Profile.
- Learn now has three sections: Modules, Puzzles, Maths lab.
- 79 automated tests (new: `puzzles.test.js`, `maths.test.js`).
- Offline cache `icerm-bridge-v6`.

## Version 5 (December 17, 2026): Phase 3, part 1: the Bridge Academy

- **Bridge Academy** on the Learn tab, replacing the seven single lessons: seven modules (Tricks and trumps; Valuing your hand; Opening and responding; Competitive bidding; Declarer play; Defence; Slams and scoring) with 21 short lessons. The old lessons are folded in, and lessons you had opened count as read.
- **Interactive demonstrations**: deal tricks card by card and see who wins; deal hands and see points, shape, length points, the rule of 20, losing trick count and what the system opens; worked examples of openings, responses, bids over 1NT, overcalls, answers to a takeout double, opening leads, second and third hand play and signals; a finesse-or-drop lab with the exact chances and 1,000 random layouts at a tap; a score calculator; a table of how suits break, computed by the app.
- **Exercises**: 24 kinds, generated fresh each time from the game's own engine, bidding system (with your convention card) and scoring, so they never run out and always agree with the Hint. Every answer is explained.
- **Mastery checks**: five new questions per module covering each kind of exercise; four right masters the module.
- **Skills on Profile**: each module's progress (lessons read, exercise accuracy, best check, mastered), from your own answers only; tap one to work on it. "Lessons opened" becomes "Academy modules mastered".
- 67 automated tests (new: `academy.test.js`, which also checks bidding answers against the system and defence answers against the computer defenders).
- `lessons.js` became `academy.js`. Offline cache `icerm-bridge-v5`.

## Version 4 (December 17, 2026): Phase 2, part 2: conventions, signals, coach

- **Convention card** (Settings › Bidding): Jacoby 2NT, splinter raises, Texas transfers, Gerber, Roman Key Card Blackwood (1430, with the king ask), Michaels cue-bid and Unusual 2NT. All on by default; each can be switched off, or "Basic system only". Every player uses the same card, the computer players and the Hint included. A deal keeps the card it was dealt with, so Analyze explains it the same way later; deals from earlier versions keep their old meanings. Tapping a conventional call in the auction names the convention.
- **Defensive signals**: computer defenders give attitude signals on partner's lead (a high spot card to ask for the suit, the lowest to say no) and count signals when declarer leads a suit (high then low with an even number), and read partner's attitude signals and discards when choosing what to lead. The Hint explains each signal. Measured on the same 40 deals with signals on and off: no measurable change in how well the computer defends (7.2 % against 7.1 % of defenders' cards cost a trick), so they are there for you and North to read, not as a strength claim.
- **Coach** (Settings › Game › Coach): Quick (the suggested call or card and why, as before), Detailed (adds points, shape, losing trick count, what partner has shown, combined range and fit; sure tricks and tricks still needed for declarer; tricks needed to beat the contract, partner's signals and what declarer showed for defenders) and Expert analysis (adds what every player has shown and, in the play, every card you could play tried against layouts of the hidden cards, in the background).
- **Losing trick count** in the hand features (shown by the coach).
- 60 automated tests (new: `conventions.test.js`, signals, the coach's analysis, the card kept with a deal).
- Offline cache `icerm-bridge-v4`.

## Version 3 (December 17, 2026): Phase 2, part 1: smarter play

- **Difficulty levels** in Settings › Computer players: Beginner, Intermediate, Advanced (the default, same as version 2), Expert and Adaptive. They set how well East and West play; your partner never plays below Advanced. The opponents' level shows under their names. Adaptive starts at Intermediate and moves up or down with your results. Each level is benchmarked against perfect play (`docs/AI_DESIGN.md`).
- **Thinking in the background**: computer cards and hints are worked out in a Web Worker, so the screen never freezes, even at Expert.
- **Check with all four hands** in Analyze: which cards gave away tricks (either side) against perfect play, with a better card for each, and what declarer would make after the opening lead; marked in the play table. **What each side could make**: the double-dummy table of tricks for each declarer and strain, and each side's highest makeable contract. Both run on request and are saved with the deal.
- **Faster solver**: about 3.5 times faster than version 2, with the same answers.
- Hints now use the Expert level.
- 46 automated tests (new: levels, slips, the play check and the makeable table against brute force, a full-deal solver value, the Adaptive rule).
- Offline cache `icerm-bridge-v3`.

## Version 2 (December 17, 2026): Bridge Master, Phase 1

From Pervez's "Bridge Master" brief and table mockup. The web app grows into the mobile app (decision recorded in `ARCHITECTURE.md`).

**Table and look**
- New table after the mockup: green felt with a gold rim, North at the top with dummy laid out by suit, West and East with avatars marked "Computer", contract pill, the trick in the middle with a "Your turn" slot, a tricks pill (each side's tricks, what declarer needs, tricks left), bidding history, action bar Hint, Auction, Score, Settings, Undo.
- Themes: green felt, midnight blue, burgundy, minimal. Light or dark pages (or follow the phone). Card sizes normal, large, extra large. Four-colour or two-colour suits. Left-handed layout. Two-column layout on phones held sideways; wider table on computers.
- Play a card by tapping it or dragging it up; optional "tap twice to play". Legal cards outlined in gold, others dimmed, the hinted card in blue.
- Card sorting: suit order, high-to-low or low-to-high, trumps on the left.
- Dealing animation and card animations (Settings › Animation: Less, or follows the phone's Reduce motion), optional sounds made in the browser, vibration on Android.
- New icon (cards on felt) and home-page card.

**Rules**
- Rubber bridge: scores below and above the line, games and vulnerability from games won, 700 / 500 rubber bonus, honours, the unfinished-rubber rule, a We / They score sheet.
- IMPs (WBF table) and matchpoints in the engine, ready for duplicate comparison.
- Passed-out boards score zero and are recorded.

**Computer players**
- They see only what a human in their seat would see: hidden hands are replaced by stand-ins that fail if read, and a test plays 40 whole deals to prove it.
- Benchmark script `bench/play-bench.js` grades their cards against perfect play (results in `AI_DESIGN.md`).

**New tabs**
- Practice: bidding practice (feedback after each of your calls, then play the hand or move on), declarer practice (your side declares a game), defence practice.
- Analyze: your last 30 deals with all four hands, the auction with meanings, every trick and the score; replay from any trick without touching your stats.
- Profile: stats, what to practise next (worked out from your own results), recent deals, export your data as a file, delete all data.
- Learn: the seven lessons, now tracked in your progress.
- An unfinished game is kept aside while you practise or replay ("Back to your game").

**Engineering**
- The deal logic moved out of the page into `game.js` (no page code), lessons into `lessons.js`, the app name into `config.js`.
- 39 automated tests (`npm test`), run by GitHub Actions on every pull request.
- Documentation in `docs/`: architecture, roadmap (the project checklist), rules, bidding system, AI design, testing, release checklist, this changelog.
- Saved games from version 1 still load. Offline cache `icerm-bridge-v2`.

## Version 1 (December 17, 2026): first release

Contract bridge for one player at `bridge/`: you sit South with a computer partner and opponents; random deals with board-number dealer and vulnerability; bidding box with a simple standard system (5-card majors, 1NT 15–17, strong 2♣, weak twos, Stayman, transfers) and hints that explain each bid; card play by rules plus a Monte Carlo double-dummy search near the end; duplicate scoring line by line with a running total; a maths card after each deal (suit-split odds, points); seven lessons; stats and settings; installable and offline.
