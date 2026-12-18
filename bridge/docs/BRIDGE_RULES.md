# Bridge Master: the rules as implemented

The rules follow the Laws of Duplicate Bridge (World Bridge Federation, 2017) and the Laws of Contract Bridge for rubber scoring, for the parts that apply to a game where the computer enforces legality. Code: `engine.js` and `game.js`. Tests: `tests/engine.test.js`, `tests/scoring.test.js`, `tests/game.test.js`.

## Casual play, not tournament procedure

Bridge Master is casual play against the computer. It **prevents** irregularities instead of ruling on them: you cannot bid out of turn, make an insufficient bid, double your partner, revoke (fail to follow suit), or lead from the wrong hand. So the Laws' penalty sections (insufficient bids, revokes, penalty cards, claims) are not needed. **Undo** is a practice aid and has no tournament equivalent. Alerts are shown as "!" on artificial calls, and any call can be tapped for its meaning, which in a tournament would be the opponents' right to ask.

## Cards and deals

- 52 cards, numbered 0–51: suit = ⌊c/13⌋ (0 ♣, 1 ♦, 2 ♥, 3 ♠), rank = c mod 13 (0 = two … 12 = ace).
- Seats clockwise: 0 North, 1 East, 2 South (you), 3 West.
- Shuffle: Fisher–Yates driven by a seeded generator (mulberry32), so a seed reproduces a deal exactly. Tests check that every deal has 52 different cards and that each card lands in each hand about a quarter of the time.
- Boards: board *n* has dealer (n−1) mod 4 and vulnerability from the standard 16-board cycle (None, NS, EW, Both, NS, EW, Both, None, EW, Both, None, NS, Both, None, NS, EW).
- Rubber bridge: the dealer rotates each deal; a side is vulnerable once it has won a game.

## The auction

- Calls: bids 1♣ … 7NT, Pass, Double, Redouble. Strain order ♣ < ♦ < ♥ < ♠ < NT.
- A bid must be higher than the last bid. Double only an opponent's bid that is not already doubled; redouble only your side's doubled bid. A new bid cancels doubles.
- The auction ends after three passes following a bid, or four passes with no bid (passed out: no score, next deal).
- Declarer is the player of the winning side who first named the final strain. Dummy is declarer's partner.

## The play

- The opening lead is made by the player on declarer's left. Dummy is spread face up after the opening lead.
- Players must follow suit if they can; otherwise any card. The highest trump wins, or the highest card of the suit led.
- The winner of a trick leads to the next. In this app, when your side declares you play both your hand and North's.

## Duplicate scoring

Trick points: ♣ ♦ 20 a trick, ♥ ♠ 30, NT 40 for the first and 30 after; doubled ×2, redoubled ×4.
Game (100+ trick points) bonus 300 not vulnerable, 500 vulnerable; part-score 50. Small slam 500/750, grand slam 1000/1500. Made doubled +50, redoubled +100. Overtricks: undoubled at trick value; doubled 100 (200 vulnerable); redoubled 200 (400).
Undertricks undoubled 50 (100 vulnerable) each. Doubled, not vulnerable: 100, 200, 200, then 300 each; vulnerable: 200, then 300 each. Redoubled: twice the doubled amounts.
Reference checks include 4♥= 420/620, 3NT= 400/600, 6♠= 980/1430, 7NT= 1520/2220, 1♥XX= 520/720, 6♠X= 1660 vulnerable and the largest penalty, 7NTXX down 13 vulnerable = −7600.

## Rubber scoring

Trick points go **below the line** and count towards game (100). Everything else goes **above the line**: overtricks, undertricks, slam bonuses, the bonus for making a doubled or redoubled contract, and honours. There is no per-deal game or part-score bonus. When a side reaches 100 below the line it wins a game; a line is drawn and both sides start the next game from zero. The first side to win two games wins the rubber: 700 if the other side has no game, 500 if it has one.
Honours, for whichever hand holds them (defenders included): four of the five top trumps in one hand 100, all five 150; in no trumps all four aces in one hand 150.
An unfinished rubber (laws for incomplete rubbers): 300 for a side with one game, 100 for a part-score in the unfinished game (engine function `rubberTotals(r, true)`).

## Comparing results

IMPs use the WBF scale (0–10 → 0 … 4000+ → 24). Matchpoints give 2 for each score beaten and 1 for each tie. Both are engine functions, tested, and will be used when duplicate comparison arrives (Phase 4).
