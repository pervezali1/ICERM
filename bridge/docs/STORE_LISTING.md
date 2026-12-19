# Bridge Master: store listing kit

Text and pictures ready for a Google Play or App Store listing. **Nothing has been submitted, and no developer account has been opened or paid for.** Submitting needs Pervez's accounts and his approval (see `RELEASE_CHECKLIST.md`).

## Before anything else: the name

An app called **Bridge Master** is already in Apple's App Store (a long-running bridge-teaching program, app id 1357415191), and there is a **Master's Bridge** too. A store may refuse a name that copies or closely resembles another app's, and using it could confuse people looking for that program. Pick a different store name before any submission. The web app can keep its name until then; the name lives in `config.js`, `manifest.webmanifest`, the `<title>` of `index.html` and `privacy.html`.

The text below says "Bridge Master" as a placeholder. Replace it once a name is chosen, and search both stores for the new name first.

## Google Play

| Field | Limit | Text |
| --- | --- | --- |
| App name | 30 | Bridge Master *(placeholder, see above)* |
| Short description | 80 | Learn and play contract bridge offline, with a computer partner and a coach. *(76)* |
| Category | | Games › Card |
| Tags | up to 5 | Card, Single player, Offline, Educational, Strategy |
| Contact email | | **Pervez to supply** (Play shows it publicly) |
| Privacy policy | | https://pervezali1.github.io/ICERM/bridge/privacy.html |
| Ads | | No ads |
| In-app purchases | | None |

### Full description (up to 4,000 characters)

> Play contract bridge on your own, anywhere, even with no connection. You sit South; the computer plays your partner and both opponents.
>
> **Play**
> • Duplicate or rubber bridge, with board-number dealers and vulnerability
> • A bidding box with a standard system (five-card majors, 1NT 15–17) and a plain-words explanation of every call
> • A convention card you can change: Stayman, transfers, Jacoby 2NT, splinters, Texas, Gerber, Roman Key Card Blackwood, Michaels and Unusual 2NT
> • Computer players at four levels, from Beginner to Expert, or Adaptive, which moves with your results. They see only the cards a player in their seat would see.
>
> **Learn**
> • Bridge Academy: seven modules from your first trick to slam bidding, with lessons, demonstrations, exercises and a mastery check for each
> • A coach for every bid and card, from a quick tip to a full analysis
> • 36 double-dummy puzzles with step-by-step hints, and a new puzzle every day
> • A mathematics lab: suit splits, finesse or drop, restricted choice, sacrifices
>
> **Practise and improve**
> • Practice hands for bidding, declarer play and defence
> • Deal of the day, the same cards for everyone, with a daily streak
> • Compare each deal with eight computer tables, in matchpoints and IMPs
> • Replay your last 30 deals, check every card with all four hands shown, see the turning points and every possible opening lead
> • A deal editor, and PBN files to bring in deals from your club or save your own
>
> **Made for everyone**
> • Text size, high contrast, screen reader labels and an option to read bids and cards aloud
> • Four table colours, dark mode, large cards, a left-handed layout
>
> **Private by design**
> No account, no ads, no purchases, no tracking. Your games stay on your phone, and you can save a copy or delete them at any time. The computer players are programs and are never shown as real people.

*(1,835 characters, with the bold marks removed.)*

### Release notes for the first upload

> First release: bridge for one player with a computer partner, the Bridge Academy, daily puzzles and deals, analysis of every deal, and accessibility settings.

### Content rating (IARC questionnaire)

- Category: Game (card game).
- Violence, fear, sexuality, language, drugs: none.
- Gambling: **no real-money gambling and no simulated gambling.** Bridge scores are points only; nothing is bet, bought or won.
- Users interact with each other: **no** (single player; no chat). *(If online play is added later, this answer changes and must be updated.)*
- Shares location or personal information: no.
- Digital purchases: no.
- Expected result: Everyone / PEGI 3 / USK 0 (the store gives the final rating).

### Data safety form

- Does the app collect or share any of the required user data types? **No.**
- Data is stored on the device only (local storage); none is sent off the device by the app.
- Encryption in transit: the app loads its own files over HTTPS (GitHub Pages).
- Account deletion: not applicable (no accounts). Data deletion: Profile › Your data › Delete all my data.
- Note: GitHub Pages, the web host, receives the IP address of any device that loads the pages, as every web host does. The privacy page says so.

### Target audience

Ages 13 and over is the simple choice (avoids the Families policy). The app has nothing unsuitable for younger players; choosing a younger audience brings extra Families requirements to meet.

## App Store

| Field | Limit | Text |
| --- | --- | --- |
| Name | 30 | Bridge Master *(placeholder, and already taken on the App Store: must change)* |
| Subtitle | 30 | Learn and play bridge offline *(29)* |
| Promotional text | 170 | A computer partner, a coach for every bid and card, daily puzzles and deals, and the Bridge Academy. No account, no ads, no tracking. |
| Keywords | 100 | bridge,contract bridge,card game,duplicate,rubber,bidding,puzzles,lessons,offline,double dummy |
| Category | | Games › Card (secondary: Education) |
| Age rating | | 4+ (no objectionable content; "Simulated gambling": none) |
| App privacy | | Data Not Collected |
| Support URL | | https://github.com/pervezali1/ICERM/issues (or a page of Pervez's choice) |
| Privacy policy URL | | https://pervezali1.github.io/ICERM/bridge/privacy.html |
| Description | 4,000 | The Google Play full description above |

Apple's guideline 4.2 (minimum functionality) turns down apps that are only a website in a frame. Bridge Master runs entirely on the phone with its own engine, which helps; packaging it with Capacitor as an app with its files inside (not loading the website) is the safer route.

## Pictures

Made by `bridge-master/build/store.js` in the project files (Playwright, from the live code; each run plays fresh deals, so results differ). Saved with no transparency, as both stores require.

| File | Size | Shows |
| --- | --- | --- |
| `play-1-bidding-hint.png` … `play-7-deal-editor.png` | 1080 × 2160 | Google Play phone screenshots: the bidding with the coach's hint, the card play, the result against the computer tables, the turning points, the Bridge Academy, a double-dummy puzzle, the deal editor |
| `apple-1-…` … `apple-7-…` | 1290 × 2796 | The same seven for the App Store (6.7" and 6.9" iPhones) |
| `feature-graphic.png` | 1024 × 500 | Google Play feature graphic |
| `icons/icon-512.png` (in the repository) | 512 × 512 | Store icon |

They live in the project files folder `bridge-master/store/`, not in the repository. If the name changes, the feature graphic and the header in every screenshot change too: run the script again after renaming.

Google Play allows 2 to 8 phone screenshots, each side between 320 and 3,840 pixels and no more than twice the other; 1080 × 2160 meets that and the 1,080-pixel minimum for being featured.
