# Bridge Master: roadmap and checklist

This file is the persistent checklist across work sessions. Tick a box only when the feature works and is tested (Phase 1 is ticked in its release pull request and goes live when that is merged). Phases follow the master prompt (December 17, 2026); the platform is the existing web app (see `ARCHITECTURE.md`).

Legend: `[x]` done and tested · `[~]` partly done (what is missing is written next to it) · `[ ]` not started

## Phase 1: fully playable offline bridge (this release, version 2)

Acceptance criteria: a new player can open the page on a phone, play a complete legal deal against the computer with a computer partner, see an accurate score, close the page and continue where they were, with no connection once installed.

- [x] Rules engine independent of the page (`engine.js`, `game.js`)
- [x] Deck, seeded shuffle, 16-board dealer and vulnerability cycle
- [x] Auction: bids 1♣–7NT, pass, double, redouble, legality, end of auction, passed-out boards
- [x] Declarer and dummy; opening lead from declarer's left; following suit; trumps and no trumps; trick winner
- [x] Duplicate scoring (all categories, doubled and redoubled), checked against reference values
- [x] Rubber bridge scoring: below/above the line, games, vulnerability from games won, rubber bonus 700/500, honours, unfinished-rubber rule
- [x] IMP conversion and matchpoints (engine functions; used by duplicate comparison in Phase 4)
- [x] Table from Pervez's mockup: header with board, scoring, vulnerability, dealer; North pill; West/East avatars; contract pill; trick in the centre with a "Your turn" slot; tricks pill (each side, what is needed, tricks left); bidding history; action buttons Hint, Auction, Score, Settings, Undo
- [x] Dummy face up after the opening lead; you play North's cards when your side declares
- [x] Tap or drag a card up to play; legal cards outlined, others dimmed; optional "tap twice to play"
- [x] Card sorting: suit order, high-to-low or low-to-high, trumps on the left
- [x] Bidding box with illegal calls disabled; auction table West–North–East–South; tap any call for its meaning; artificial calls marked "!"
- [x] Computer partner and opponents (rule-based bidding, rules + Monte Carlo double-dummy play) that see only what they may see (test-enforced)
- [x] Auto-save after every call and card; resume after closing; undo
- [x] Themes: green felt, midnight blue, burgundy, minimal; light and dark pages; card sizes; four-colour suits; left-handed layout; landscape on phones
- [x] Dealing animation, card animations, optional sounds (made in the browser) and vibration (Android)
- [x] Bottom tabs: Play, Learn, Practice, Analyze, Profile; Settings from the action bar and Profile
- [x] Practice: bidding (with feedback after each call), declarer, defence
- [x] Analyze: last 30 deals with all four hands, auction with meanings, every trick, score, split odds; replay from any trick or the whole deal without changing stats
- [x] Profile: stats, what to practise next (from your own results only), recent deals, export and delete your data
- [x] Unfinished game is kept aside while practising or replaying ("Back to your game")
- [x] Installable, offline (service worker `icerm-bridge-v2`)
- [x] Automated tests in `tests/`, run by GitHub Actions on every pull request
- [x] App name in one place (`config.js`)
- [x] Benchmark of the computer's card play against perfect play (`bench/play-bench.js`, results in `AI_DESIGN.md`)
- [x] Documentation: architecture, roadmap, rules, bidding system, AI design, testing, release checklist, changelog

## Phase 2: intelligent gameplay

- [x] Five difficulty levels (Beginner, Intermediate, Advanced, Expert, Adaptive) for East and West; partner never below Advanced; each level benchmarked against perfect play (version 3, `AI_DESIGN.md`). Levels change the card play only; every level bids the same
- [~] Conventions: Roman Key Card Blackwood (with the king ask), Gerber, Texas transfers, Jacoby 2NT, splinters, Michaels, Unusual 2NT done and tested (version 4, `BIDDING_SYSTEM.md`). Missing: support doubles, fourth suit forcing, new minor forcing, Lebensohl
- [~] Selectable systems: the convention card screen, with every player using the same card and each deal keeping its card, is done (version 4). Missing: 2/1 game forcing and Acol as alternatives to the SAYC-style base
- [~] Hand evaluation additions: losing trick count computed and shown by the coach (version 4). Missing: using it, controls and suit quality in bidding decisions
- [~] Defensive signals: attitude (on partner's lead) and count (on declarer's lead) given; attitude signals and discards read when choosing a lead; explained by the Hint and the coach (version 4). Measured over 40 deals with them on and off: no measurable change in the computer's own defence (AI_DESIGN.md). Missing: suit preference, and count signals read by the computer
- [ ] Better declarer technique: hold-up, ducking, entries, crossruff, safety plays, counting
- [x] Coach with three levels (Quick, Detailed, Expert analysis): sure tricks and tricks needed, losing trick count, what partner and the others have shown, partner's signals, every card tried against layouts of the hidden cards (version 4)
- [x] Double-dummy analysis of the finished deal in a Web Worker: makeable contracts table, per-card "this card cost a trick" check (Analyze, version 3)
- [x] Faster double-dummy solver (about 3.5 times faster than version 2, same answers)

## Phase 3: Bridge Academy

- [x] Bridge Academy: 7 modules, 21 lessons, interactive demonstrations (tricks, hand valuation, worked examples, finesse-or-drop lab, score calculator), 24 kinds of generated exercises with explanations, five-question mastery checks (version 5)
- [x] Bridge puzzles with progressive hints and full solutions: 36 double-dummy endings in three tiers, each checked by the solver; hints count, suit, card, then the solution (version 6)
- [x] Mathematics laboratory: suit breaks with vacant places, finesse vs drop, restricted choice, partner's points and fit given your hand (HCP distributions), expected value of a sacrifice in points and IMPs; every tool exact and checked by a Monte Carlo simulation (version 6)
- [x] Progress tracking: practice accuracy, and per-skill mastery for each Academy module on Profile (version 5); puzzles solved per tier (version 6)

## Phase 4: advanced gameplay

- [x] Duplicate comparison against a field: eight computer tables (four levels, conventions on and off) play the same deal; matchpoints and IMPs against their average; every row labelled "Computer table" and the panel says they are not people; the same field on every device (version 8)
- [x] Rubber bridge, with a rubber history list and each rubber's score sheet (version 8)
- [x] Share a deal by link (same cards, dealer and vulnerability), with the sharer's result compared in points and IMPs; share a solved puzzle; share the app (version 7)
- [x] Deal of the day (same cards for everyone on a date) and puzzle of the day (a new double-dummy ending made from the date, easy early in the week, hard at the weekend), with a daily streak (version 8). No server, so no leaderboard of real players: the comparison is against the computer field
- [x] Deal editor (tap cards to hands, deal the rest at random, paste a deal; play, share by link, save); PBN export (one deal or all) and import (one or more deals, checked against the rules) (version 9)
- [x] Turning points (declarer's double-dummy tricks after every card, with the cards that changed it and a replay from there) and every opening lead with its double-dummy result in Analyze (version 9)

## Phase 5: online multiplayer

- [ ] Needs a server (none today). Server-authoritative design; never send hidden cards to a client; private tables and invitation links; bots marked as bots; reconnection; moderation. Needs Pervez's decision on hosting and cost before any work.

## Phase 6: production release

- [x] Accessibility settings (version 10): text size, high-contrast mode (Auto follows the phone), bids and cards read aloud with the device's own voice, words for every card and call, sheets that hold keyboard focus, visible focus; automated WCAG 2.1 AA check clean on every screen; a whole deal by keyboard only
- [ ] Screen reader walkthrough on real phones (VoiceOver, TalkBack)
- [ ] Device testing on real iPhone and Android phones
- [x] Performance: the computer's thinking runs in a Web Worker (version 3)
- [x] Privacy policy page (version 10, `privacy.html`; the app collects nothing)
- [x] Store listing kit (version 10): listing text, content rating and data safety answers, screenshots and feature graphic (`STORE_LISTING.md`)
- [ ] A store name that no other app uses ("Bridge Master" is taken on the App Store); Pervez picks it
- [ ] Store packages and submission (see `RELEASE_CHECKLIST.md`); needs Pervez's accounts and approval
