# Bridge Master

Contract bridge for one player, in the browser and installable on a phone. You sit South; the computer plays your partner and both opponents.

**Play:** <https://pervezali1.github.io/ICERM/bridge/>  (website only; not in any app store yet)

- Duplicate or rubber bridge, random deals, board-number dealer and vulnerability
- Bidding box with a standard system (5-card majors, 1NT 15–17) and an explanation for every call; a convention card (Jacoby 2NT, splinters, Texas, Gerber, Roman Key Card Blackwood, Michaels, Unusual 2NT) used by every player
- Computer partner and opponents that see only what a human in their seat would see, at five levels (Beginner to Expert, or Adaptive); defenders give and read attitude and count signals
- A coach with three levels (Quick, Detailed, Expert analysis)
- Deal of the day and puzzle of the day (the same for everyone on a date), with a daily streak
- Each duplicate deal compared with eight computer tables (clearly labelled as computer, not people): matchpoints and IMPs; rubber history with every score sheet
- A deal editor and PBN files (save any deal, open deals from your club); every opening lead and the turning points of a deal in Analyze
- Practice (bidding, declarer, defence), Analyze (replay your last 30 deals, check the play with all four hands, makeable contracts), Share (a deal by link with your result to compare, a solved puzzle, the app), Learn (the Bridge Academy: 7 modules with lessons, demonstrations, exercises and mastery checks; 36 double-dummy puzzles with step-by-step hints; a mathematics lab), Profile (stats, export, delete)
- Four table themes, dark pages, card sizes, left-handed layout; works offline
- Accessibility: text size, high contrast, bids and cards read aloud with the phone's own voice, screen reader words for every card and call, full keyboard use
- No account, no ads, no tracking: [privacy policy](privacy.html)

## Run it locally

No build and no packages. Serve the repository root and open `/bridge/`:

```
python3 -m http.server 8000      # from the repository root
# open http://localhost:8000/bridge/
```

`?seed=123&deal=5` opens a particular deal.

## Test

```
cd bridge
npm test            # 98 tests, about 30 s, Node 22+
npm run bench -- 15 1 expert   # the computer's play against perfect play: 15 deals from deal 1 at Expert (minutes)
```

## Documentation

| File | About |
| --- | --- |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Platform decision, files, data flow, stored data |
| [docs/ROADMAP.md](docs/ROADMAP.md) | Phases 1–6 and the project checklist |
| [docs/BRIDGE_RULES.md](docs/BRIDGE_RULES.md) | The rules and scoring as implemented |
| [docs/BIDDING_SYSTEM.md](docs/BIDDING_SYSTEM.md) | The computer's bidding system |
| [docs/AI_DESIGN.md](docs/AI_DESIGN.md) | How the computer players decide, what they may see, measured strength |
| [docs/TESTING.md](docs/TESTING.md) | Automated tests, benchmark, browser checks |
| [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md) | Google Play and App Store steps |
| [docs/STORE_LISTING.md](docs/STORE_LISTING.md) | Store listing text, ratings and data safety answers, screenshots |
| [docs/CHANGELOG.md](docs/CHANGELOG.md) | What changed in each version |

The app name ("Bridge Master", a working title) is set in `config.js`, `manifest.webmanifest`, the `<title>` of `index.html` and `privacy.html`. "Bridge Master" is already used by an App Store app, so a store release needs a new name (see `docs/STORE_LISTING.md`).
