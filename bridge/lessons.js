// Bridge Master: the lessons on the Learn tab. Each lesson's text is a function of demo(), which draws cards.
(function (root) {
  "use strict";
  function make(demo) {
    const LESSONS = [
      { t: "Tricks", h: () => `
        <p>Bridge is played by four players in two partnerships. Partners sit opposite: you (South) and North against East and West. Each player gets 13 cards.</p>
        <p>A <b>trick</b> is one card from each player, played in turn going clockwise. The first card is the <b>lead</b>. Everyone else must <b>follow suit</b>: play a card of the suit that was led, if they have one.</p>
        ${demo(["5H", "QH", "9H", "KH"])}
        <p>The highest card of the suit led wins the trick (ace is high, two is low). Here the king of hearts wins. The winner leads to the next trick. A deal has 13 tricks.</p>
        <p>If you have no card in the suit led, you may play any card, but it cannot win the trick unless it is a trump (next lesson).</p>` },
      { t: "Trumps", h: () => `
        <p>Most deals are played with one suit as <b>trumps</b>. A trump beats every card of the other suits.</p>
        ${demo(["AD", "4D", "2S", "9D"])}
        <p>With spades as trumps, the 2♠ wins this trick: the player had no diamonds left and <b>ruffed</b> (played a trump). If two players ruff, the higher trump wins.</p>
        <p>A deal can also be played in <b>no trumps</b> (NT): then the highest card of the suit led always wins.</p>
        <p>The side that chose the trump suit usually wants to <b>draw trumps</b> early: lead trumps until the opponents have none left, so they cannot ruff your winners.</p>` },
      { t: "Contract", h: () => `
        <p>Before the play there is an auction, the <b>bidding</b>. A bid names a number and a suit: <b>4♠</b> promises to win 6 + 4 = 10 tricks with spades as trumps. The first six tricks (the "book") are free, so a bid of 1 means 7 tricks.</p>
        <p>Each bid must be higher than the last: a higher number, or the same number in a higher suit. The order is ♣ (lowest), ♦, ♥, ♠, NT (highest).</p>
        <p>The bidding ends after three passes in a row. The last bid is the <b>contract</b>. The player who first named its suit on the winning side is <b>declarer</b>. Declarer's partner is <b>dummy</b>: after the opening lead, dummy's cards go face up and declarer plays them too.</p>
        <p>In this app, whenever your side wins the bidding you play both hands, yours and North's. When East-West win it, you and North defend: you try to take enough tricks to beat the contract.</p>
        <p><b>Double</b> says "I think you will fail" and raises the score either way. <b>Redouble</b> answers "I think we will make it".</p>` },
      { t: "Points", h: () => `
        <p>To judge how strong a hand is, count <b>high-card points</b>: ace 4, king 3, queen 2, jack 1. The whole deck has 40.</p>
        ${demo(["AS", "KH", "QD", "JC"])}
        <p>That is 4 + 3 + 2 + 1 = 10 points, an average hand.</p>
        <ul>
          <li><b>12 or more</b> points: open the bidding.</li>
          <li><b>25</b> between you and partner: usually enough for <b>game</b> (3NT, 4♥, 4♠, or 5 of a minor).</li>
          <li><b>33</b> between you: a <b>small slam</b> (12 tricks) is likely.</li>
        </ul>
        <p>Long suits and short suits also matter. Once you find a trump fit, a short suit is useful, because you can ruff the opponents' winners there.</p>
        <p>A <b>balanced</b> hand has no singleton or void and at most one doubleton (shapes 4-3-3-3, 4-4-3-2, 5-3-3-2).</p>` },
      { t: "First bids", h: () => `
        <p>The computer bids with a simple standard system, and the Hint button uses the same rules. Tap any bid in the bidding table to see what it means.</p>
        <ul>
          <li><b>1♥ or 1♠</b>: 12 to 21 points and five or more cards in the suit.</li>
          <li><b>1♣ or 1♦</b>: 12 to 21 points without a five-card major; usually the longer minor.</li>
          <li><b>1NT</b>: 15 to 17 points, balanced. <b>2NT</b>: 20 or 21, balanced.</li>
          <li><b>2♣</b>: 22 or more. Artificial: partner answers 2♦ to wait.</li>
          <li><b>2♦, 2♥, 2♠</b>: a weak hand (5 to 10) with a six-card suit.</li>
        </ul>
        <p><b>Answering partner:</b> with 6 or more points, raise partner's major with three cards in it; otherwise bid a new suit (partner must bid again) or 1NT with 6 to 10. Over partner's 1NT, 2♣ asks for a four-card major (Stayman), and 2♦ or 2♥ shows five cards in the next suit up (a transfer).</p>
        <p><b>When they open:</b> overcall with a good five-card suit and 8 to 16 points, or double with opening points and support for the other suits (a takeout double asks partner to pick a suit).</p>` },
      { t: "Play tips", h: () => `
        <ul>
          <li><b>Opening lead:</b> lead partner's suit if partner bid one. Otherwise the top of touching honors (K from K-Q-J), or fourth highest from your longest suit against no trumps.</li>
          <li><b>Second hand low:</b> when a card is led and you play second, usually play low and let partner, who plays last, decide.</li>
          <li><b>Third hand high:</b> when partner leads, play high to win the trick or force out a high card.</li>
          <li><b>Win cheaply:</b> playing last, win with the lowest card that does the job.</li>
          <li><b>As declarer:</b> count your sure tricks first. Draw trumps, set up a long suit, and play the high cards from the shorter hand first so a suit does not get stuck.</li>
          <li><b>The finesse:</b> with A-Q in dummy and the king missing, lead low from your hand toward dummy. If the player on your left plays low, play the queen: it wins whenever that player has the king, half the time.</li>
        </ul>
        <p>Near the end of each deal the computer players, and the Hint button, sample many layouts of the cards they cannot see and solve each one exactly. That is a small Monte Carlo method: the card that does best on average is the one they play.</p>` },
      { t: "Scoring", h: () => `
        <p>If declarer makes the contract, declarer's side scores <b>trick points</b> for the tricks bid beyond six:</p>
        <ul><li>♣ and ♦: 20 a trick. ♥ and ♠: 30 a trick. NT: 40 for the first, 30 for each after.</li></ul>
        <p>100 or more trick points is a <b>game</b>: 3NT (40 + 30 + 30), 4♥, 4♠ (120), 5♣, 5♦ (100). A game earns a bonus of 300, or 500 when <b>vulnerable</b>. Less than game is a <b>part-score</b> and earns 50.</p>
        <p>Slams earn more: 12 tricks bid (small slam) 500, or 750 vulnerable; all 13 (grand slam) 1000, or 1500 vulnerable. Extra tricks score 20 or 30 each.</p>
        <p>If the contract fails, the defenders score 50 for each trick short, or 100 when declarer is vulnerable. Doubles raise these numbers.</p>
        <p>Vulnerability changes from deal to deal, as shown at the top right of the table screen. Being vulnerable means bigger bonuses but bigger penalties.</p>` }
    ];
    return LESSONS;
  }
  root.BridgeLessons = { make };
})(typeof globalThis !== "undefined" ? globalThis : this);
