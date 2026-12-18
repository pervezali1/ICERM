# Bridge Master: the bidding system

The computer bids a **Standard American (SAYC-style)** system, and the Hint uses exactly the same rules, so a hint is always what your partner expects. Code: `bidding.js` (`choose()` picks a call, `meaning()` explains any call in any auction, `shownBy()` adds up what a player has shown). This page says only what is implemented today; `ROADMAP.md` lists what is still to come.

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

## The convention card (version 4)

Every player at the table, the computer players and the Hint included, bids with the same **convention card** (Settings, Bidding, Convention card). All seven conventions below are on by default and each can be switched off; the basic system above is always on. A deal keeps the card it was dealt with (`G.conv`, saved and recorded with the deal), so changes apply from the next deal and Analyze always explains a deal with its own card. Deals from versions 1 to 3 have no card and keep their old meanings. In the code, `choose()`, `meaning()` and `shownBy()` take the card as their last argument; `CONVENTIONS` lists them with the text shown on the card screen. Meanings of conventional calls carry `conv` (which convention), `art` (alerted "!") and, for raises, `agree` (the agreed trump suit).

| Convention | What it is | Computer uses it when |
| --- | --- | --- |
| **Jacoby 2NT** | 1♥/1♠ – 2NT: four or more trumps, 13+ points counting shortness, forcing to game. Opener answers 3 of a new suit (singleton or void), 4 of a new suit (good five-card suit), 3M (18+), 3NT (15–17), 4M (minimum). With Jacoby on, 1M – 3NT is 13–17 balanced without three-card support. | Four-card support and 13+ (no splinter). Responder then judges slam: honours in opener's short suit count as wasted. |
| **Splinter raises** | 1♥ – 3♠ / 4♣ / 4♦ and 1♠ – 4♣ / 4♦: four or more trumps, about 11–15 points, at most one card in the suit bid. | Four-card support, 11–15 points and a singleton or void. Opener signs off in 4M with wasted honours in the short suit or a minimum, otherwise tries for slam. |
| **Texas transfers** | 1NT or 2NT – 4♦ (bid 4♥) / 4♥ (bid 4♠): a six-card major, game values, no slam interest. | Six-card major and 10–15 points over 1NT (4–11 over 2NT). |
| **Gerber** | 1NT or 2NT – 4♣ asks for aces: 4♦ none or four, 4♥ one, 4♠ two, 4NT three. Then 4NT is to play, 6NT / 7NT the slam. | 18+ points over 1NT (12+ over 2NT) without a five-card major. Two aces missing: stop in 4NT; one: 6NT; none and 37+ together: 7NT. |
| **Roman Key Card Blackwood (1430)** | Once a trump suit is agreed, 4NT asks for the five key cards (four aces and the trump king): 5♣ one or four, 5♦ none or three, 5♥ two without the trump queen, 5♠ two with it. 5NT then asks for kings outside trumps (6♣ none, 6♦ one, 6♥ two, 6♠ three). | Whenever the computer would bid a suit slam and the trump suit is agreed. Two key cards missing (or one and the trump queen): sign off in 5 of the suit; one: small slam; none with the queen: small slam, or the king ask with a major and 35+ together, grand slam with all kings or 37+. "One or four" and "none or three" are told apart by partner's strength. |
| **Michaels cue-bid** | Their 1♣ / 1♦ – 2 of their suit: five or more cards in both majors. Their 1♥ / 1♠ – 2 of their suit: five or more in the other major and five or more in a minor; partner's 2NT asks for the minor. | 5-5 shape and 8–17 points over a one-level opening. |
| **Unusual 2NT** | A jump to 2NT over their one-level opening: five or more cards in each of the two lowest unbid suits (both minors over a major; ♦ and ♥ over 1♣; ♣ and ♥ over 1♦). | 5-5 in those suits and 8–17 points. |

When is 4NT Blackwood? When the last suit our side agreed (a raise, Jacoby 2NT, a splinter, Texas), or else a suit both partners have bid, or else partner's last suit exists. After our own 1NT or 2NT opening with no agreed suit, 4NT stays natural (it invites slam), so 1NT – 2♥ – 2♠ – 4NT is quantitative while 1NT – 4♦ – 4♥ – 4NT is Blackwood.

### Hand evaluation added in version 4

**Losing trick count** (`losers()`, `features().ltc`): in each suit count the missing ace, king and queen among the top three cards (a void has no losers, a singleton at most one, a doubleton at most two). The coach shows it; the bidding does not use it yet.

## Not yet implemented

Support doubles, fourth suit forcing, new minor forcing, Lebensohl, the alternative systems 2/1 game forcing and Acol, and conventions for the opponents' interference over Blackwood (the computer then simply passes or bids on). The losing trick count is shown but not yet used in bidding decisions.

## How it is checked

`tests/bidding.test.js`: 2,000 computer auctions are all legal, end, and every call has a meaning; 800 auctions with random calls from South never break the bidding; textbook hands get the textbook opening and the right Stayman/transfer answers. `tests/conventions.test.js`: the same checks with every convention on (3,000 auctions, each convention used at least once), each convention chosen, answered and followed up on textbook hands, and with no card the version 3 system is unchanged. An earlier calibration over 3,000 deals: game bid on 48% of deals, slam on 1%.
