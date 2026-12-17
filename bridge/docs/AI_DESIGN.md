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

Full information (all four hands) is used in only one place: the benchmark script `bench/play-bench.js`, which grades the computer's cards after the fact. The app shows you all four hands only once a deal is over (result screen and Analyze).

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

Once the opening lead is made and at most 6 cards are left in each hand (7 when declarer is on play):

1. **Sample** the cards the player can't see: deal them at random to the hidden hands, keeping the number of cards each hand holds, the **voids shown** (a player who failed to follow suit has no more of it), and, for the first 40 of 60 tries, the **suit lengths shown in the auction** (a 1♥ opener has at least five hearts, counting hearts already played, capped at 6).
2. **Solve** each sample exactly with the double-dummy solver (`solver.js`): for every legal card, the tricks each side takes with perfect play from then on.
3. **Average** over samples and play the card with the best average; when cards tie, play the lowest.

| Cards left | Samples |
| --- | --- |
| 4 or fewer | 40 |
| 5–6 | 24 |
| 7 (declarer) | 16 |

A time limit stops sampling after 900 ms once at least 8 samples are done, and the solver stops after 400,000 positions (the rules then decide). If anything goes wrong in a decision, the player plays its lowest legal card instead of freezing the game.

The double-dummy solver: alpha-beta search on "can North-South take at least k more tricks?" with a binary search over k, a transposition table keyed by the relative ranks of the cards left, cards that are equal (touching once the cards in between are gone) searched once, and quick-trick cut-offs. `tests/solver.test.js` checks it against brute force on small endings.

## Strength: what has been measured

`bench/play-bench.js` lets the computer bid and play deals in all four seats, through exactly the code the app uses (so with the masked views). Before each card after the opening lead it asks the solver, which sees all four hands, what every legal card would lead to with perfect play, and counts a card as a mistake when a better one was available.

This is a strict standard: a finesse that loses is a "mistake" to a solver that can see the king, even when taking it was right. So these numbers overstate real errors. They are for comparing versions and setting difficulty levels.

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

## Plan for Phase 2 (difficulty levels)

Five levels, each defined by settings of the same engine and checked with the benchmark above:

| Level | Bidding | Play |
| --- | --- | --- |
| Beginner | Basic openings and raises only | Rules only, with deliberate simple slips (e.g. doesn't count trumps) |
| Intermediate | Current system | Rules, Monte Carlo from 4 cards |
| Advanced | Current system + conventions | Monte Carlo from 6–7 cards (today's setting) |
| Expert | Full conventions, competitive judgment | Monte Carlo from 9–10 cards in a Web Worker, more samples, inference from the play (signals, discards) |
| Adaptive | Chooses one of the four from your recent results | |

Other Phase 2 work: defensive signals (attitude, count, suit preference) that the computer gives and reads, declarer technique (hold-up, duck, safety plays, counting), and a "this card cost a trick" timeline in Analyze using the solver after the deal.
