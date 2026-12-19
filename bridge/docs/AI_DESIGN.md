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

- **Bidding.** `game.js` calls `BridgeBidding.choose(dealer, calls, ownHand, vul, conventionCard)`. The function is never given the other hands.
- **Card play.** `game.js` calls `BridgePlay.choose(view, seat)`. Before deciding, `play.js` builds a **masked view** (`maskedView`): every hand the seat may not see is replaced by a frozen stand-in that only knows how many cards are left (`{length, hidden: true}`). Any attempt to read a hidden card (`hand[0]`, `hand.includes(c)`, `hand.some(...)`) fails or throws.
- **Test.** `tests/play.test.js` plays 40 whole deals with `BridgePlay.debug = true`, so an attempt to read a hidden card stops the test instead of falling back to a safe card. Another test checks which hands are hidden for the opening leader, the next defender, dummy and declarer.

The **coach** (version 4) goes through the same masked view: its counting (`Game.coachInfo`) and its expert analysis (`Game.coachAnalyse`) start from `playView` and `maskedView` like a computer player, and a test runs the analysis with `debug` on so a peek would throw.

Full information (all four hands) is used in only two places, both after the fact: the benchmark scripts `bench/play-bench.js` and `bench/signals-ab.js`, which grade the computer's cards, and **Check with all four hands** in Analyze (`analysis.js`), which you start yourself on a finished deal. The app shows you all four hands only once a deal is over.

## Bidding (`bidding.js`)

Rule-based, written out in `BIDDING_SYSTEM.md`. The same rules explain any call (`meaning()`), so the Hint, the tap-a-bid explanations and the "!" alerts always agree with what the computer actually does.

After the first round each player adds its own points to the range its partner has shown and places the contract: part-score, game at about 25 combined points, slam at about 33.

Since version 4 every player bids with the same **convention card** (Jacoby 2NT, splinters, Texas, Gerber, Roman Key Card Blackwood, Michaels, Unusual 2NT; each can be switched off). With a trump suit agreed, a slam is no longer bid directly: the computer asks with Blackwood first and stops in five when two key cards are missing. Details in `BIDDING_SYSTEM.md`.

## Card play (`play.js`)

Two methods, chosen by how many cards are left.

### Early in the deal: rules

- **Opening lead**: partner's bid suit, top of touching honours, fourth highest from the longest suit against no trumps, a singleton for a ruff against a suit contract, top of a weak suit; avoid underleading an ace or leading away from a short king, and avoid suits the opponents bid.
- **Second hand low, third hand high**, cover an honour with an honour, win cheaply.
- **Declarer**: draw trumps, ruff losers in the hand with no cards left in the suit, cash sure tricks when they are enough, play high cards from the short side first, lead towards honours (finesse), set up a long suit.
- **Defence**: cash winners, lead the suit partner asked for with a signal, return partner's suit, avoid leading into dummy's winners or giving a ruff and discard, avoid leading away from a king or queen, avoid a suit partner discouraged.
- **Signals** (version 4, see below): attitude on partner's lead, count on declarer's lead.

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

### Defensive signals (version 4)

Standard carding, given and read by the computer defenders while the rules are in charge (before the Monte Carlo search takes over near the end):

- **Attitude.** When partner leads and the defender is not trying to win the trick (partner's card is sure to win, or it cannot beat the card that is winning), it plays a high spot card (6 to 9) to ask for the suit when it holds the ace or king there, the queen and jack, the queen after partner led the ace or king, or a doubleton with trumps left in a suit contract. Otherwise it plays its lowest card to say no.
- **Count.** The first time declarer's side leads a suit (not trumps), a defender who is playing low shows its length: a higher spot card (up to the 8) with an even number, the lowest with an odd number.
- **Reading.** Before choosing a lead, a defender looks at partner's first card in each suit that was not played to win: on its own lead, or as a discard. A card counts as high only if partner could have held a lower one (one still unseen, or one partner played later); the 2 or partner's lowest possible card says no. A suit partner asked for is led next (unless declarer's side can ruff it); a suit partner discouraged is avoided.
- **Discards.** The computer throws its least useful card, which is a low card from a suit it does not want led, so its discards read as "no" in that suit.
- **Not done yet**: suit-preference signals, and using partner's count to decide when to hold up or duck. The Monte Carlo search does not use signals; it uses voids shown and suit lengths from the bidding.

The Hint explains each signal ("a high spot card asks partner to continue hearts (attitude signal)"). `BridgePlay.signals = false` switches them off for comparison.

**Measured effect** (Dec 17, Intermediate level, the same 40 deals played twice by four computer players, once with signals and once without, every card graded against double-dummy; `node bench/signals-ab.js 10 intermediate N` for N = 1, 11, 21, 31, same grading as `npm run bench`):

| | Defenders' cards costing a trick | Tricks given away | Declarer side's cards costing a trick |
| --- | --- | --- | --- |
| Signals on | 7.2 % (54 of 751) | 77 | 8.9 % (72 of 808) |
| Signals off | 7.1 % (54 of 758) | 76 | 8.9 % (72 of 812) |

That is no measurable difference either way at this sample size (the Monte Carlo player's time caps also make repeated runs differ by a trick or two). In a second run, 5 of 94 graded signal cards (5.3 %) cost a trick themselves, mostly a count signal that played a higher spot card than it needed; that is below the defenders' overall rate. Signals stay on because they are standard practice and because they matter to you: when you defend with North, North's signals tell you about its hand, and North reads yours. They are not claimed to make the computer stronger.

## The coach (version 4)

Settings › Game › Coach sets how much the Hint explains:

- **Quick**: the suggested call or card and the reason, as before.
- **Detailed**: in the bidding, your points, shape and losing trick count, what partner has shown (points and suit lengths from `shownBy`), the combined range with what it is enough for, and any eight-card fit. In the play, declarer gets the tricks needed and the sure tricks per suit counted from declarer's hand and dummy, and how many trumps are still out; a defender gets the tricks needed to beat the contract, partner's signals as read above, and what declarer showed in the bidding.
- **Expert analysis**: adds what every player has shown in the bidding and, in the play, every legal card tried against layouts of the hidden cards (sampled like the Monte Carlo player, consistent with the play so far and the bidding, solved exactly), with the average tricks for your side for each card. It runs in the worker, for about 2.5 seconds at most with at least 3 layouts; early in the deal that is only a few layouts, and the coach says how many. Never at the opening lead, when nothing but your own hand is visible.

## Check with all four hands (`analysis.js`, Analyze)

On a finished deal, you can ask for two things. Both run in the worker and are saved with the deal.

- **Check the play**: before every card that had a choice, the solver works out what each legal card would lead to with perfect play from then on. A card that leaves its side fewer tricks than the best card is marked with how many it gave away, and the best card is shown. Also: what declarer would make with perfect play after the opening lead. Positions too big to solve within the limit are left out and counted.
- **What each side could make**: the tricks each player takes as declarer in each strain with the best opening lead (the "double-dummy table"), and the highest contract each side can make.

These are labelled as worked out with every card visible: some "mistakes" were the right percentage play with the information a player had.

## The computer field (`field.js`, version 8)

For the comparison after a duplicate deal, the computer plays the same deal at eight tables of its own, all four seats at each, at Beginner, Intermediate, Advanced and Expert with the conventions on and off. The same rule 1 applies: every player gets only its masked view. To make the field the same on every device, these tables pass `{ rnd }` to `BridgePlay.choose`: the random layouts of the Monte Carlo play and a weaker level's slips come from a generator seeded by the deal and the table, and the clock is not used, so every planned sample is solved. At your own table the clock still stops the Monte Carlo search after the level's time (`ms`), so on a slow phone an Expert table in the field may finish more samples than an Expert opponent at your table. The tables are labelled "Computer table" wherever they appear, and nothing about them is presented as other people's results. They all bid the same system, so the field shows differences in card play much more than in bidding.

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

## Still to do

- Competitive bidding judgment and more conventions (support doubles, fourth suit forcing, new minor forcing, Lebensohl); the bidding is the same at every level.
- Suit-preference signals, reading partner's count, and inference from the play in the Monte Carlo sampling.
- Declarer technique: hold-up, ducking, entries, safety plays, counting.
