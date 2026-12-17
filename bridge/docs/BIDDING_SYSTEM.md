# Bridge Master: the bidding system

The computer bids a **Standard American (SAYC-style)** system, and the Hint uses exactly the same rules, so a hint is always what your partner expects. Code: `bidding.js` (`choose()` picks a call, `meaning()` explains any call in any auction, `shownBy()` adds up what a player has shown). This page says only what is implemented today; Phase 2 in `ROADMAP.md` lists the conventions still to come.

## Hand evaluation

- High-card points (A 4, K 3, Q 2, J 1). Length points for long suits when choosing an opening; shortness points (void 5, singleton 3, doubleton 1) only once a trump fit is found, and not in suits partner has bid.
- Balanced = 4-3-3-3, 4-4-3-2 or 5-3-3-2. Stoppers are checked before bidding no trumps over an opponent's suit.
- Game is placed with about 25 combined points (5 of a minor about 28), a small slam with about 33. The partner's range comes from `shownBy()`; the estimate uses the middle of that range.
- Vulnerability affects overcalls and preempts; competitive decisions use the law of total tricks (bid to the level of the combined trump length).

## Openings

| Opening | Meaning |
| --- | --- |
| 1♥ / 1♠ | 12–21 points, five or more cards |
| 1♣ / 1♦ | 12–21 points, no five-card major; the longer minor (1♣ with 3-3) |
| 1NT | 15–17, balanced |
| 2NT | 20–21, balanced |
| 2♣ | 22+ points, artificial and forcing (alerted "!"); 2♦ reply is waiting (alerted) |
| 2♦ / 2♥ / 2♠ | Weak two: 5–10 points and a good six-card suit |
| 3 / 4 of a suit | Preempt: seven or eight cards, weak |

## Responses and rebids

- Raises: simple raise 6–10 with three-card support for a major (four for a minor), limit raise 11–12, raise to game with 13+.
- New suit at the 1 level: 4+ cards, 6+ points, forcing. New suit at the 2 level: 11+ points, forcing (2♥ over 1♠ shows five).
- 1NT response 6–10 (nothing better), 2NT 13–15 balanced, 3NT 16–17 balanced.
- Opener's rebids: 1NT 12–14 balanced, 2NT 18–19 balanced, rebid of the suit, a second suit (non-reverse 11–16), raises of partner, jumps with 17+.
- After 2♣–2♦: 2NT shows 22–24 balanced; otherwise the strong hand's long suit.

## Over 1NT and 2NT

- **Stayman** (2♣ over 1NT, 3♣ over 2NT): asks for a four-card major; 8+ points over 1NT. Answers 2♦ (none), 2♥ (four hearts, maybe also spades), 2♠ (four spades, not hearts).
- **Jacoby transfers** (2♦ → hearts, 2♥ → spades; 3♦ / 3♥ over 2NT): five or more cards; opener completes the transfer.
- Invitations: 2NT with 8–9, 4NT quantitative with 16–17 over 1NT; 3NT with game values; 6NT with 18–19.

## Competition

- **Overcalls**: a good five-card suit, about 8–16 points; weak jump overcalls with a long suit; 1NT overcall 15–18 with a stopper.
- **Takeout double**: opening values, short in their suit, support for the others. Partner answers in a suit (jumping with 9–11), bids no trumps with a stopper, or passes for penalties with long strong trumps.
- **Negative double** after an overcall: 7+ points and four cards in the unbid major(s).
- Penalty doubles of a 1NT overcall or of contracts that are clearly too high; redouble with 10+ after a takeout double.
- Over interference after 1NT: natural bids at the 2 level (5+ cards, 5–9 points).

## Not yet implemented (Phase 2)

Blackwood and Roman Key Card Blackwood, Gerber, Texas transfers, Jacoby 2NT, splinters, Michaels and Unusual 2NT cue bids, support doubles, fourth suit forcing, new minor forcing, Lebensohl, and the alternative systems 2/1 game forcing and Acol. Slams are reached today by direct placement (points and fit), not by asking for aces.

## How it is checked

`tests/bidding.test.js`: 2,000 computer auctions are all legal, end, and every call has a meaning; 800 auctions with random calls from South never break the bidding; textbook hands get the textbook opening and the right Stayman/transfer answers. An earlier calibration over 3,000 deals: game bid on 48% of deals, slam on 1%.
