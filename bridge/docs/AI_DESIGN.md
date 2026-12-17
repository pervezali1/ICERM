# Bridge Master: how the computer players think

The computer plays North (your partner), East and West, and plays your cards when you ask for a hint.
This page says what each part does, what information it may use, and how strong it is (measured, not claimed).

## Rule 1: no peeking

A computer player sees exactly what a human in its seat would see:

| Player | Sees |
| --- | --- |
| Any player during the auction | Its own hand, the auction, the vulnerability |
| Opening leader | Its own hand and the auction |
| Defenders after the opening lead | Own hand, dummy, the auction, every card played so far |
| Declarer (also when choosing dummy's cards) | Own hand, dummy, the auction, every card played so far |

How it is enforced:

- **Bidding.** `game.js` calls `BridgeBidding.choose(dealer, calls, ownHand, vul)`. The function is never given the other hands.
- **Card play.** `game.js` calls `BridgePlay.choose(view, seat)`. Before deciding, `play.js` builds a **masked view** (`maskedView`): every hand the seat may not see is replaced by a frozen stand-in that only knows how many cards are left (`{length, hidden: true}`). Any attempt to read a hidden card (`hand[0]`, `hand.includes(c)`, `hand.some(...)`) fails or throws.
- **Test.** `tests/play.test.js` plays 40 whole deals with `BridgePlay.debug = true`, so an attempt to read a hidden card stops the test instead of falling back to a safe card. Another test checks which hands are hidden for the opening leader, the next defender, dummy and declarer.

Full information (all four hands) is used in only two places, both after the fact: the benchmark script `bench/play-bench.js`, which grades the computer's cards, and **Check with all four hands** in Analyze (`analysis.js`), which you start yourself on a finished deal. The app shows you all four hands only once a deal is over.

## Bidding (`bidding.js`)

Rule-based, written out in `BIDDING_SYSTEM.md`. The same rules explain any call (`meaning()`), so the Hint, the tap-a-bid explanations and the "!" alerts always agree with what the computer actually does.

After the first round each player adds its own points to the range its partner has shown and places the contract: part-score, game at about 25 combined points, slam at about 33.

## Card play (`play.js`)

Two methods, chosen by how many cards are left.

### Early in the deal: rules

- **Opening lead**: partner's bid suit, top of touching honours, fourth highest from the longest suit against no trumps, a singleton for a ruff against a suit contract, top of a weak suit; avoid underleading an ace or leading away from a short king, and avoid suits the opponents bid.
- **Second hand low, third hand high**, cover an honour with an honour, win cheaply.
- **Declarer**: draw trumps, ruff losers in the hand with no cards left in the suit, cash sure tricks when they are enough, play high cards from the short side first, lead towards honours (finesse), set up a long suit.
- **Defence**: return partner's suit, cash winners, avoid leading into dummy's winners or giving a ruff and discard, avoid leading away from a king or queen.

Each rule writes the reason shown by the Hint ("Second hand plays low ...").

### Near the end: Monte Carlo with exact solving

Once the opening lead is made and few enough cards are left (how few depends on the level, below):

1. **Sample** the cards the player can't see: deal them at random to the hidden hands, keeping the number of cards each hand holds, the **voids shown** (a player who failed to follow suit has no more of it), and, for the first 40 of 60 tries, the **suit lengths shown in the auction** (a 1♥ opener has at least five hearts, counting hearts already played, capped at 6).
2. **Solve** each sample exactly with the double-dummy solver (`solver.js`): for every legal card, the tricks each side takes with perfect play from then on.
3. **Average** over samples and play the card with the best average; when cards tie, play the lowest.

| Cards left in a hand | Samples (Expert: 1.5 times as many) |
| --- | --- |
| 4 or fewer | 40 |
| 5–6 | 24 |
| 7 | 16 |
| 8–9 | 12 |

A time limit stops sampling once at least 8 samples are done (900 ms at Advanced), and the solver stops after a set number of positions (then the rules decide). If anything goes wrong in a decision, the player plays its lowest legal card instead of freezing the game.

### Difficulty levels (version 3)

The level chosen in Settings sets how well **East and West** play. **North, your partner, never plays below Advanced**, so a beginner still has a steady partner; at Expert, North plays at Expert too. The bidding is the same at every level (conventions come in Phase 2, part 2).

| Level | Monte Carlo search from | Thinking time cap | Slips |
| --- | --- | --- | --- |
| Beginner | never (rules only) | – | 40 % of choices |
| Intermediate | 4 cards left | 600 ms | 5 % of choices |
| Advanced (default, = version 2) | 6 cards left, 7 for declarer | 900 ms | none |
| Expert | 8 cards left, 9 for declarer | 1,500 ms | none |
| Adaptive | starts at Intermediate, moves up after you win 3 of your last 4 played deals (make your contract or beat theirs), down after you lose 3 of 4 | | |

A **slip** is what a weaker player does: instead of the card the rules suggest, another card of the same suit (any card if it has none in that suit). Slips are random, so a beginner opponent makes different mistakes each time.

The levels' parameters are in `LEVELS` in `play.js`; the partner rule is `seatLevel` in `game.js`.

### Thinking in the background

The page sends each computer card and each Hint to a Web Worker (`worker.js`), which runs the same code off the main thread, so the screen never freezes while a player thinks. The answer is used only if the game is still where it was (an Undo or a new deal in the meantime makes it stale). Where workers are not available, the page runs the same jobs itself.

### The solver

Alpha-beta search on "can North-South take at least k more tricks?" with a binary search over k (a likely answer is tried first), a transposition table keyed by the relative ranks of the cards left (shared between searches with the same trump suit), cards that are equal (touching once the cards in between are gone) searched once, quick-trick cut-offs, the top trumps in one hand counted as sure tricks, and move ordering that tries likely best cards first (cash a winner, lead to partner's winner, ruff, win as cheaply as possible, don't overtake partner, discard from a short worthless suit). `tests/solver.test.js` and `tests/analysis.test.js` check it against brute force on small deals; a full-deal value is checked against the version 2 solver.

Speed in version 3 (one core of the cloud sandbox, 30 random endings each, all legal cards evaluated):

| Cards in each hand | 6 | 7 | 8 | 9 | 10 |
| --- | --- | --- | --- | --- | --- |
| Version 2 | 3.3 ms | 14.8 ms | 39 ms | 268 ms | – |
| Version 3 | 1.2 ms | 4.2 ms | 10 ms | 71 ms | 325 ms |

A whole deal from the start (52 cards) takes about 1.6 s per strain and opening leader on average (6.3 s in version 2); the 20 searches of the makeable-contracts table take 4 to 30 s on a computer, longer on a phone.

## Check with all four hands (`analysis.js`, Analyze)

On a finished deal, you can ask for two things. Both run in the worker and are saved with the deal.

- **Check the play**: before every card that had a choice, the solver works out what each legal card would lead to with perfect play from then on. A card that leaves its side fewer tricks than the best card is marked with how many it gave away, and the best card is shown. Also: what declarer would make with perfect play after the opening lead. Positions too big to solve within the limit are left out and counted.
- **What each side could make**: the tricks each player takes as declarer in each strain with the best opening lead (the "double-dummy table"), and the highest contract each side can make.

These are labelled as worked out with every card visible: some "mistakes" were the right percentage play with the information a player had.

## Strength: what has been measured

`bench/play-bench.js` lets the computer bid and play deals in all four seats, through exactly the code the app uses (so with the masked views). Before each card after the opening lead it asks the solver, which sees all four hands, what every legal card would lead to with perfect play, and counts a card as a mistake when a better one was available.

This is a strict standard: a finesse that loses is a "mistake" to a solver that can see the king, even when taking it was right. So these numbers overstate real errors. They are for comparing versions and setting difficulty levels.

### Version 3: the four levels

Benchmark deals 1 to 20, the same deals for every level, all four seats playing at that level (`node bench/play-bench.js 20 1 <level>`, the four levels run side by side on a 4-core cloud machine):

| Level | Declarer's side: cards that cost a trick | Defenders: cards that cost a trick | Tricks given away per deal (declarer's side + defenders) | Time per card: average / slowest |
| --- | --- | --- | --- | --- |
| Beginner | 12.7 % | 12.6 % | 3.80 + 3.10 | 0.1 ms / 6 ms |
| Intermediate | 8.3 % | 5.9 % | 2.30 + 1.35 | 0.4 ms / 11 ms |
| Advanced | 5.9 % | 5.1 % | 1.35 + 1.10 | 2.6 ms / 155 ms |
| Expert | 4.2 % | 2.7 % | 1.00 + 0.50 | 38 ms / 1.8 s |

About 400 declarer-side and 375 defender cards were graded per level; about 20 positions per level were too big for the grader's search limit and are left out. Twenty deals is a small sample: the order of the levels is clear, the exact percentages are not. Phones are slower than the benchmark machine: at Expert the hardest cards may take a few seconds there (the cap only applies once 8 layouts are solved). The level names are difficulty labels, not ratings against human players.

### Version 2 (same as Advanced today)

Results, version 2, benchmark deals 1 to 60 (`node bench/play-bench.js 15 1`, `15 16`, `15 31`, `15 46` run side by side on the cloud sandbox):

| Measure | Declarer's side | Defenders |
| --- | --- | --- |
| Cards graded (more than one legal card) | 1,227 | 1,140 |
| Cards that cost at least one trick against perfect play | 73 (5.9 %) | 59 (5.2 %) |
| Tricks given away, per deal | 1.55 | 1.33 |

- 60 deals, all bid to a contract by the computer (none passed out); 42 of the 60 contracts made.
- 56 positions were not graded because the solver hit its search limit (4 million positions).
- Time to choose a card: about 8 ms on average, 606 ms at the slowest (four benchmark runs sharing a 4-core cloud machine). Phones are slower; the 900 ms cap on sampling keeps the wait short.
- Many of the "mistakes" are guesses that a player who can't see the cards has to make; the numbers count them all.

What this does **not** show: how the computer compares with human players, or with other bridge programs. No such benchmark has been run, so Bridge Master makes no claim about expert strength.

## Still to do (Phase 2, part 2 and later)

- Conventions and competitive bidding judgment (the bidding is the same at every level today).
- Defensive signals (attitude, count, suit preference) given and read by the computer, and inference from the play.
- Declarer technique: hold-up, ducking, entries, safety plays, counting.
- A coach with three levels of detail.
