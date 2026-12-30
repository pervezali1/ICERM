/*
 * Plate: the Galton board.
 *
 * A ball falls through R rows of pegs. At every peg it hops to the right with probability p and to
 * the left otherwise, independently of all its earlier hops. The bin it ends in is the number k of
 * right hops, so
 *     P(k) = C(R, k) p^k (1 - p)^(R - k),    k = 0, ..., R        (the binomial distribution),
 * with mean mu = R p and variance sigma^2 = R p (1 - p). For many rows this is close to the normal
 * density with the same mean and variance,
 *     P(k)  ~  exp(-(k - mu)^2 / (2 sigma^2)) / (sigma sqrt(2 pi)),
 * the theorem of de Moivre (p = 1/2) and Laplace (any p), and the simplest case of the central limit
 * theorem: k is a sum of R independent steps.
 *
 * On the board: the bars count the balls that have landed in each bin. One ball is one fixed step of
 * a bar until the tallest bar would leave its bin; from then on all heights shrink together, so the
 * picture becomes one of fractions. Over the bars are the exact expectation N P(k) after N balls
 * (a tick in every bin) and N times the normal density (the curve). The bins are one unit wide, so
 * the bars, the ticks and the curve all enclose the same area N. For few rows and p away from 1/2
 * the binomial is skewed and the curve misses it, and puts weight outside the bins: that is the
 * truth and it is drawn as it is.
 *
 * Every ball that is counted has taken its own R random decisions (randomPath below). At high rates
 * only as many balls as the board can show are animated. The others take exactly the same R
 * decisions when they leave, and are added to their bins one flight time later without being drawn.
 * The plate opens with 60 balls already in the bins, each after R decisions of its own as well, and
 * with the air full of balls: a ragged pile that the viewer sees grow into the curve. Where the
 * plate is shown as a still (reduced motion), 300 balls are in the bins instead.
 *
 * The motion is kinematic, not a rigid-body simulation: a ball leaves each peg along a parabola
 * (a small bounce of random height, then free fall under one gravity), touching the peg on the side
 * it is about to leave by.
 */
(function () {
  'use strict';

  var U = MM.util, P = MM.palette, TAU = U.TAU;

  var R_MIN = 4, R_MAX = 16;
  var MAX_BALLS = 1e6;          // the bins are emptied when this many balls have landed

  // Layout, as shares of the board
  var TRI_SHARE = 0.55;         // of the usable height: the drop onto the first peg and the peg triangle
  var BIN_MAX = 0.9;            // the bins are at most this tall, relative to the triangle
  var DROP_ROWS = 1.25;         // height of the first drop, in row spacings
  var HOPPER_ROWS = 0.75;       // height of the hopper above it
  var ASPECT = 1.7;             // widest peg spacing, relative to the row spacing
  var TAIL_BINS = 0.6;          // room kept beside the outer bins for the tails of the normal curve

  // Motion
  var HOP_TIME = 0.19;          // seconds for a typical hop between rows on a 12-row board
  var STREAK = 0.03;            // seconds of path drawn behind each ball
  var FADE_TIME = 0.3;          // seconds for balls of an abandoned experiment to fade
  var CROSS_TIME = 0.3;         // seconds to cross-fade the peg triangle when R changes
  var SINK_G = 16;              // how fast emptied bars fall through the floor (bar heights per s^2)
  var PROMPT = 0.15;            // seconds until the first ball leaves for a board that was just changed

  // Histogram scale
  var UNIT0 = 1 / 45;           // one ball, as a fraction of a full bar, while nothing overflows...
  var SLAB_MIN = 4.2;           // ...but at least this many pixels, so that single balls can be told apart
  var HEADROOM = 1.06;          // the tallest thing settles this far below a full bar
  var RESCALE_TIME = 0.35;      // seconds, time constant of the rescaling

  var STILL_BALLS = 300;              // balls in the bins of a picture that stands still (see fillFromStill)
  var OPEN_BALLS = 60;                // of these, the balls already in the bins when the plate opens
  var MAX_FLYING = 40 * R_MAX + 40;   // capacity of the ball arrays
  var MAX_UNSEEN = 4096;              // capacity of the queue of balls on their way that are not drawn
  var SHADES = 24;                    // ball colors along the chalk spectrum

  /* P(k) for k = 0..R, by P(k + 1) = P(k) (R - k) / (k + 1) * p / (1 - p). */
  function binomial(R, p, out) {
    var q = 1 - p, k;
    out[0] = Math.pow(q, R);
    for (k = 0; k < R; k++) out[k + 1] = out[k] * (R - k) / (k + 1) * p / q;
    for (k = R + 1; k < out.length; k++) out[k] = 0;
    return out;
  }

  /* One ball: R independent decisions, right with probability p. Bit r of the result is 1 if the
     ball goes right at row r; the bin it lands in is the number of set bits. */
  function randomPath(R, p, coin) {
    var bits = 0;
    for (var r = 0; r < R; r++) if (coin() < p) bits |= 1 << r;
    return bits;
  }

  function bitCount(x) { var n = 0; while (x) { n += x & 1; x >>>= 1; } return n; }

  function rateText(v) {
    var rate = Math.pow(10, v);
    return rate < 9.95 ? rate.toFixed(1) : String(Math.round(rate));
  }

  MM.register({
    id: 'galton',
    title: 'Galton board',
    field: 'Probability',
    tex: '\\begin{aligned} P(k) &= \\binom{R}{k}\\,p^{k}(1-p)^{R-k} \\\\ &\\approx \\frac{1}{\\sigma\\sqrt{2\\pi}}\\;e^{-(k-\\mu)^{2}/2\\sigma^{2}} \\end{aligned}',
    plain: 'P(k) = C(R, k) p^k (1 − p)^(R − k) ≈ exp(−(k − μ)² / 2σ²) / (σ √(2π))',
    blurb: 'A ball hops right with probability $p$, otherwise left, independently at each of $R$ rows of pegs; its bin $k$ counts the right hops. After $N$ balls the ticks mark the expected counts $N P(k)$; the curve is $N$ times the normal density with mean $\\mu = Rp$ and variance $\\sigma^2 = Rp(1-p)$. For many rows the two nearly agree (de Moivre, Laplace).',
    hint: 'Try few rows and $p$ far from one half. At high rates not every counted ball is shown.',
    params: [
      { key: 'rows', label: 'Rows of pegs $R$', min: R_MIN, max: R_MAX, step: 1, value: 12 },
      { key: 'p', label: 'Probability of a right hop $p$', min: 0.1, max: 0.9, step: 0.01, value: 0.5, format: function (v) { return v.toFixed(2); } },
      // the slider is logarithmic: its value is log10 of the rate
      { key: 'rate', label: 'Balls per second', min: 0, max: 3, step: 0.01, value: 1.6, format: rateText }
    ],
    actions: [{ key: 'empty', label: 'Empty the bins' }],
    poster: 0,   // the still shown under reduced motion is the opening frame: create() leaves a board in full swing

    create: function (stage) {
      var ctx = stage.canvas.getContext('2d');
      var coin = U.rng(0x6a17b0a2);   // decides every hop; nothing else draws from it
      var look = U.rng(0x00b0a2d5);   // cosmetic variation: timing, bounce height, where a ball touches

      /* ---------------------------------------------------------------- the experiment */

      var rows = 0, p = 0.5;                       // the board the balls are dropped on now
      var pmf = new Float64Array(R_MAX + 1);       // P(k) for it
      var mu = 0, sigma2 = 1, pmfPeak = 1, normalPeak = 1;
      var counts = new Float64Array(R_MAX + 1);    // balls landed in each bin
      var landed = 0;
      var unit = UNIT0;                            // height of one ball now, as a fraction of a full bar
      var flash = new Float32Array(R_MAX + 1);     // a bar's top lights up when a ball lands on it
      var glow = new Float32Array(R_MAX * (R_MAX + 1) / 2);   // and a peg when a ball bounces on it
      var presence = new Float32Array(R_MAX + 1);  // opacity of the peg triangle for each R (cross-fade)

      // The picture that was in the bins when they were last emptied, falling through the floor.
      var ghost = {
        on: false, rows: 0, mu: 0, sigma2: 1, area: 0, unit: UNIT0, top: 0, sink: 0, speed: 0,
        heights: new Float64Array(R_MAX + 1), pmf: new Float64Array(R_MAX + 1)
      };

      function setBoard(R, prob) {
        rows = R;
        p = prob;
        binomial(R, p, pmf);
        mu = R * p;
        sigma2 = R * p * (1 - p);
        pmfPeak = 0;
        for (var k = 0; k <= R; k++) if (pmf[k] > pmfPeak) pmfPeak = pmf[k];
        normalPeak = 1 / Math.sqrt(TAU * sigma2);
      }

      function tallestCount() {
        var m = 0;
        for (var k = 0; k <= rows; k++) if (counts[k] > m) m = counts[k];
        return m;
      }

      // The tallest of the bars, the ticks and the curve, in balls.
      function tallest() { return Math.max(tallestCount(), landed * Math.max(pmfPeak, normalPeak)); }

      function land(k) {
        counts[k]++;
        landed++;
        flash[k] = 1;
      }

      function emptyBins() {
        var top = tallest() * unit, k;
        var remaining = ghost.on ? ghost.top - ghost.sink : 0;
        if (landed > 0 && top > remaining) {
          ghost.on = true;
          ghost.rows = rows;
          ghost.mu = mu;
          ghost.sigma2 = sigma2;
          ghost.area = landed * unit;
          ghost.unit = unit;
          ghost.top = top;
          ghost.sink = 0;
          ghost.speed = 0;
          for (k = 0; k <= R_MAX; k++) { ghost.heights[k] = counts[k] * unit; ghost.pmf[k] = pmf[k]; }
        }
        for (k = 0; k <= R_MAX; k++) { counts[k] = 0; flash[k] = 0; }
        landed = 0;
        unit = layoutFor(rows).unit0;
      }

      /* ---------------------------------------------------------------- the balls in the air */

      var nBalls = 0;
      var bRows = new Uint8Array(MAX_FLYING);      // the R of the board it was dropped on
      var bPath = new Uint16Array(MAX_FLYING);     // its decisions: bit r is 1 for a right hop at row r
      var bHop = new Int8Array(MAX_FLYING);        // -1: dropping onto the top peg; r: leaving a peg of row r
      var bPeg = new Uint8Array(MAX_FLYING);       // which peg of that row (the right hops so far)
      var bS = new Float32Array(MAX_FLYING);       // phase of the hop, 0 to 1 (beyond 1 while falling into a bin)
      var bT = new Float32Array(MAX_FLYING);       // duration of the hop, seconds
      var bA = new Float32Array(MAX_FLYING);       // bounce of the hop: y = drop * ((1 + a) s^2 - a s)
      var bFrom = new Float32Array(MAX_FLYING);    // where it touched the peg it left, -1..1 across the peg
      var bTo = new Float32Array(MAX_FLYING);      // where it will touch the next peg (or come down in its bin)
      var bTempo = new Float32Array(MAX_FLYING);   // each ball is a little faster or slower than the others
      var bLive = new Uint8Array(MAX_FLYING);      // 0 once its experiment was abandoned (R or p changed)
      var bFade = new Float32Array(MAX_FLYING);
      // scratch for drawing
      var headX = new Float32Array(MAX_FLYING), headY = new Float32Array(MAX_FLYING);
      var tailX = new Float32Array(MAX_FLYING), tailY = new Float32Array(MAX_FLYING), ballR = new Float32Array(MAX_FLYING);
      var nextInGroup = new Int16Array(MAX_FLYING), ballGroup = new Uint8Array(MAX_FLYING);
      var GROUPS = SHADES + 8;                     // SHADES colors, 4 levels of fading in, 4 of fading out
      var groupHead = new Int16Array(GROUPS);
      var spot = { x: 0, y: 0 };

      var clock = 0;       // seconds of animation so far
      var debt = 0;        // balls owed by the rate
      var gap = 1;         // the next ball leaves when the debt reaches this; varies around 1

      // Balls that are on their way but not drawn (see feed): the bin each will land in and when,
      // in the order they left, as a ring.
      var unseenBin = new Uint8Array(MAX_UNSEEN), unseenDue = new Float64Array(MAX_UNSEEN);
      var unseenHead = 0, unseenCount = 0;

      // sqrt(2 * row spacing / gravity): the time to fall one row from rest. Gravity is the same for
      // every R, and the row spacing shrinks roughly like 1 / R.
      function fallTime(R) { return HOP_TIME / 1.618 * Math.sqrt(12 / R); }

      function launch(lead) {
        var i = nBalls++;
        bRows[i] = rows;
        bPath[i] = randomPath(rows, p, coin);
        bHop[i] = -1;
        bPeg[i] = 0;
        bTempo[i] = 0.9 + 0.22 * look();
        bLive[i] = 1;
        bFade[i] = 1;
        bS[i] = 0;
        bA[i] = 0;
        bT[i] = fallTime(rows) * Math.sqrt(DROP_ROWS) * bTempo[i];
        bFrom[i] = 0;
        bTo[i] = touchSide(bPath[i] & 1);
        if (lead > 0) advance(i, lead);
      }

      // A ball about to go right touches its peg right of the top, and the other way round.
      function touchSide(right) { return (right ? 1 : -1) * (0.15 + 0.5 * look()); }

      // The ball has reached a peg: set up the hop away from it.
      function bounce(i) {
        var r = bHop[i], R = bRows[i];
        if (r >= 0) bPeg[i] += (bPath[i] >> r) & 1;
        r = bHop[i] = r + 1;
        bFrom[i] = bTo[i];
        bTo[i] = r < R - 1 ? touchSide((bPath[i] >> (r + 1)) & 1) : (look() - 0.5) * 0.6;
        // bounce up by beta row spacings, then fall: with tau = fallTime, the hop lasts
        // tau (sqrt(beta) + sqrt(1 + beta)) and y / spacing = (1 + a) s^2 - a s, a = 2 (beta + sqrt(beta (1 + beta)))
        var beta = 0.1 + 0.26 * look();
        bA[i] = 2 * (beta + Math.sqrt(beta * (1 + beta)));
        bT[i] = fallTime(R) * (Math.sqrt(beta) + Math.sqrt(1 + beta)) * bTempo[i];
        if (bLive[i]) glow[r * (r + 1) / 2 + bPeg[i]] = 1;
      }

      function advance(i, dt) {
        var s = bS[i] + dt / bT[i], last = bRows[i] - 1, over;
        while (s >= 1 && bHop[i] < last) {
          over = (s - 1) * bT[i];
          bounce(i);
          s = over / bT[i];
        }
        bS[i] = s;
      }

      var ballArrays = [bRows, bPath, bHop, bPeg, bS, bT, bA, bFrom, bTo, bTempo, bLive, bFade];

      // The balls stay in the order they left in: that is the order they are painted in, and it
      // must not change from one frame to the next where two balls overlap.
      function removeBall(i) {
        if (i < nBalls - 1) for (var a = 0; a < ballArrays.length; a++) ballArrays[a].copyWithin(i, i + 1, nBalls);
        nBalls--;
      }

      // Where ball i is at phase s of its hop, on the board laid out as L.
      function place(i, s, L) {
        var r = bHop[i], c = L.touch, e1 = bTo[i], e0, a, x0, y0, x1, y1, d, q;
        if (r < 0) {                                  // dropping from rest onto the top peg
          spot.x = L.cx + e1 * c;
          spot.y = L.y0 - Math.sqrt(1 - e1 * e1) * c - L.drop * (1 - s * s);
          return;
        }
        e0 = bFrom[i];
        a = bA[i];
        d = (bPath[i] >> r) & 1;
        x0 = L.cx + (bPeg[i] - r / 2) * L.dx + e0 * c;
        y0 = L.y0 + r * L.dy - Math.sqrt(1 - e0 * e0) * c;
        if (r < L.rows - 1) {                         // peg to peg
          x1 = L.cx + (bPeg[i] + d - (r + 1) / 2) * L.dx + e1 * c;
          y1 = L.y0 + (r + 1) * L.dy - Math.sqrt(1 - e1 * e1) * c;
          spot.x = x0 + (x1 - x0) * s;
          spot.y = y0 + (y1 - y0) * ((1 + a) * s * s - a * s);
        } else {                                      // off the last peg and down into a bin
          x1 = L.cx + (bPeg[i] + d - L.rows / 2 + e1) * L.dx;
          q = s < 1.5 ? 1 - s / 1.5 : 0;
          spot.x = x0 + (x1 - x0) * (1 - q * Math.sqrt(q));
          spot.y = y0 + L.dy * ((1 + a) * s * s - a * s);
        }
      }

      function stepBalls(dt) {
        var L = layoutFor(rows), i, k, surface;
        for (i = nBalls - 1; i >= 0; i--) {
          if (!bLive[i]) {
            bFade[i] -= dt / FADE_TIME;
            if (bFade[i] <= 0) { removeBall(i); continue; }
          }
          advance(i, dt);
          if (bHop[i] !== bRows[i] - 1) continue;
          // falling into a bin: has it reached the top of the bar?
          if (bLive[i]) {
            k = bPeg[i] + ((bPath[i] >> bHop[i]) & 1);
            place(i, bS[i], L);
            surface = L.floor - counts[k] * unit * L.full - L.ball;
            if (spot.y >= surface) { land(k); removeBall(i); }
          } else if (bS[i] > 4) removeBall(i);
        }
      }

      // How many balls the board of R rows shows at most: enough for a flood, few enough to tell apart.
      function roomFor(R) { return Math.min(MAX_FLYING, Math.round(3.2 * R * (R + 1)) + 40); }

      // Roughly how long a ball spends in the air on a board of R rows: the first drop, R - 1 hops
      // of about 1.6 fall times each, and the fall into a bin.
      function flightTime(R) { return fallTime(R) * (Math.sqrt(DROP_ROWS) + 1.6 * (R - 1) + 2.8); }

      // New balls at the chosen rate. The board shows at most `room` balls at a time; when the rate
      // asks for more, a steady share of them is shown. The others take the same R random decisions
      // and land in their bins one flight time later, without being drawn on the way.
      function feed(dt) {
        var rate = Math.pow(10, stage.params.rate), room = roomFor(rows), flight = flightTime(rows);
        var shown = Math.min(1, 0.9 * room / (rate * flight)), lead, k, at;
        debt += rate * dt;
        while (debt >= gap) {
          debt -= gap;
          gap = 0.55 + 0.9 * look();
          lead = Math.min(dt, debt / rate);          // how long ago this ball should have left
          if (nBalls < room && (shown >= 1 || look() < shown)) { launch(lead); continue; }
          k = bitCount(randomPath(rows, p, coin));
          if (unseenCount < MAX_UNSEEN) {
            at = (unseenHead + unseenCount++) % MAX_UNSEEN;
            unseenBin[at] = k;
            unseenDue[at] = clock - lead + flight;
          } else land(k);
        }
      }

      function landUnseen() {
        while (unseenCount > 0 && unseenDue[unseenHead] <= clock) {
          land(unseenBin[unseenHead]);
          unseenHead = (unseenHead + 1) % MAX_UNSEEN;
          unseenCount--;
        }
      }

      function step(dt) {
        var k, fade = Math.exp(-dt / 0.14), need, target;
        for (k = 0; k <= R_MAX; k++) flash[k] *= fade;
        fade = Math.exp(-dt / 0.22);
        for (k = 0; k < glow.length; k++) glow[k] *= fade;
        for (k = R_MIN; k <= R_MAX; k++) {
          presence[k] = U.clamp(presence[k] + (k === rows ? dt : -dt) / CROSS_TIME, 0, 1);
        }
        if (ghost.on) {
          ghost.speed += SINK_G * dt;
          ghost.sink += ghost.speed * dt;
          if (ghost.sink > ghost.top + 0.05) ghost.on = false;
        }

        clock += dt;
        stepBalls(dt);
        landUnseen();
        feed(dt);
        if (landed >= MAX_BALLS) emptyBins();

        // One ball is a fixed step of a bar until something would overflow; then everything shrinks.
        need = Math.max(tallest(), 1e-9);
        target = Math.min(layoutFor(rows).unit0, 1 / (HEADROOM * need));
        unit += (target - unit) * (1 - Math.exp(-dt / RESCALE_TIME));
        if (unit * need > 1) unit = 1 / need;
      }

      /* ---------------------------------------------------------------- layout */

      var layouts = {};

      function layoutFor(R) {
        var L = layouts[R];
        if (L) return L;
        var w = stage.width, h = stage.height, s = Math.min(w, h);
        var pad = Math.max(12, s * 0.03);
        var axisSize = U.clamp(s * 0.026, 10, 14);
        var avail = Math.max(80, h - 2 * pad - axisSize - 8);     // top of the first drop to the floor
        var dy = TRI_SHARE * avail / (R - 1 + DROP_ROWS + HOPPER_ROWS);
        var dx = Math.max(3, Math.min((w - 2 * pad) / (R + 1 + 2 * TAIL_BINS), ASPECT * dy));
        if (dy > dx) dy = dx;                                      // a narrow board: keep the triangle from growing steep
        var triH = (R - 1 + DROP_ROWS + HOPPER_ROWS) * dy;
        var binH = Math.min(avail - triH, BIN_MAX * triH);
        var top = pad + (avail - triH - binH) / 2;
        var size = Math.min(dx, 1.25 * dy);
        var ball = U.clamp(0.09 * size, 1.4, 11), peg = U.clamp(0.05 * size, 0.8, 5.5);
        var yLast = top + triH;
        L = layouts[R] = {
          rows: R, pad: pad, axisSize: axisSize, dx: dx, dy: dy, cx: w / 2,
          drop: DROP_ROWS * dy,                 // height of the first drop
          y0: top + (DROP_ROWS + HOPPER_ROWS) * dy,   // the top peg
          yLast: yLast,                         // the last row of pegs
          floor: yLast + binH,
          full: Math.max(8, binH - Math.max(0.9 * dy, 3 * ball + peg)),   // height of a full bar
          left: w / 2 - (R + 1) / 2 * dx,       // outer walls of the bins
          right: w / 2 + (R + 1) / 2 * dx,
          ball: ball, peg: peg, touch: ball + peg,
          spill: Math.min(2 * dx, w / 2 - pad - (R + 1) / 2 * dx),   // how far beyond the outer walls the curve may run
          labelStep: 1
        };
        L.unit0 = Math.max(UNIT0, Math.min(0.1, SLAB_MIN / L.full));   // one ball in a bar, before any rescaling
        ctx.font = MM.font(axisSize, 'mono');
        var widest = ctx.measureText(String(R)).width + 5;
        while (L.labelStep * dx < widest) L.labelStep *= 2;
        // the name of the axis follows the last number, where there is room for it
        var last = R - R % L.labelStep;
        var lastRight = w / 2 + (last - R / 2) * dx + ctx.measureText(String(last)).width / 2;
        ctx.font = MM.font(axisSize * 1.15, 'math');
        var nameWidth = ctx.measureText('k').width;
        L.nameX = Math.max(L.right + 0.3 * dx - nameWidth, lastRight + 0.55 * axisSize);
        if (L.nameX + nameWidth > w - pad) L.nameX = -1;
        return L;
      }

      /* ---------------------------------------------------------------- drawing */

      var shadeCss = [], shadeTail = [], rimCss = U.rgba(P.board, 0.7);
      (function () {
        for (var i = 0; i < SHADES; i++) {
          shadeCss.push(U.rampCss(i / (SHADES - 1), 1));
          shadeTail.push(U.rampCss(i / (SHADES - 1), 0.55));
        }
      })();

      // The peg triangle, the bins and the numbers under them, for the board with L.rows rows.
      function drawBoard(L, alpha) {
        var R = L.rows, r, j, k, x, y;
        ctx.globalAlpha = alpha;

        // the walls of the bins hang from the last row of pegs
        ctx.strokeStyle = P.grid;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (k = 0; k <= R + 1; k++) {
          x = Math.round(L.left + k * L.dx) + 0.5;
          ctx.moveTo(x, L.yLast);
          ctx.lineTo(x, L.floor);
        }
        ctx.stroke();

        ctx.fillStyle = U.rgba(P.chalk, 0.5);
        ctx.beginPath();
        for (r = 0; r < R; r++) {
          y = L.y0 + r * L.dy;
          for (j = 0; j <= r; j++) {
            x = L.cx + (j - r / 2) * L.dx;
            ctx.moveTo(x + L.peg, y);
            ctx.arc(x, y, L.peg, 0, TAU);
          }
        }
        ctx.fill();

        // the hopper the balls leave from
        var mouth = L.y0 - L.touch - L.drop + 1.5 * L.ball, half = 1.7 * L.ball + 1;
        var rise = Math.min(HOPPER_ROWS * L.dy, 3.4 * L.ball + 14);
        ctx.strokeStyle = U.rgba(P.chalk, 0.4);
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(L.cx - half - 0.9 * rise, mouth - rise);
        ctx.lineTo(L.cx - half, mouth);
        ctx.moveTo(L.cx + half + 0.9 * rise, mouth - rise);
        ctx.lineTo(L.cx + half, mouth);
        ctx.stroke();

        // the floor of the bins, continued faintly as the axis the curve stands on
        y = Math.round(L.floor) + 0.5;
        ctx.strokeStyle = P.grid;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(L.left - L.spill, y);
        ctx.lineTo(L.right + L.spill, y);
        ctx.stroke();
        ctx.strokeStyle = U.rgba(P.chalk, 0.45);
        ctx.beginPath();
        ctx.moveTo(L.left, y);
        ctx.lineTo(L.right, y);
        ctx.stroke();

        // the bin numbers k = 0..R (when R changes, the old ones leave before the new ones arrive)
        ctx.globalAlpha = U.smoothstep(0.5, 1, alpha);
        y = L.floor + 5 + L.axisSize * 0.82;
        for (k = 0; k <= R; k += L.labelStep) {
          MM.label(ctx, L.cx + (k - R / 2) * L.dx, y, [String(k), 'mono'], { size: L.axisSize, color: P.dim, align: 'center' });
        }
        if (L.nameX >= 0) MM.label(ctx, L.nameX, y, ['k', 'math'], { size: L.axisSize * 1.15, color: P.dim });
        ctx.globalAlpha = 1;
      }

      // Pegs that were just hit.
      function drawGlow(L) {
        var R = L.rows, r, j, g, x, y;
        ctx.fillStyle = P.chalk;
        for (r = 0; r < R; r++) {
          y = L.y0 + r * L.dy;
          for (j = 0; j <= r; j++) {
            g = glow[r * (r + 1) / 2 + j];
            if (g < 0.04) continue;
            x = L.cx + (j - r / 2) * L.dx;
            ctx.globalAlpha = 0.75 * g;
            ctx.beginPath();
            ctx.arc(x, y, L.peg * (1 + 0.5 * g), 0, TAU);
            ctx.fill();
          }
        }
        ctx.globalAlpha = 1;
      }

      /* A histogram with its two overlays. Heights are in units of a full bar: bar k is heights[k]
         tall, one ball is `one` of that, the tick in bin k sits at area * prob[k], and the curve is
         area * (normal density with mean m and variance v). While single balls are tall enough to
         tell apart, a bar is drawn as a stack of slabs, one per ball; later as a plain bar. */
      function drawHistogram(L, heights, prob, m, v, area, one, sink, alpha, lit) {
        var R = L.rows, w = stage.width, full = L.full, floor = L.floor, k, i, n, x, y, hgt;
        var inset = L.dx > 14 ? 1.5 : 0.5, bw = L.dx - 2 * inset;
        var pitch = one * full, slabs = U.smoothstep(2.8, 4, pitch), slit = Math.min(1.5, pitch * 0.3), top;
        ctx.save();
        if (sink > 0) {                    // an emptied picture falls through the floor
          ctx.beginPath();
          ctx.rect(0, 0, w, floor);
          ctx.clip();
          ctx.translate(0, sink * full);
        }

        // the bars: the balls counted so far
        for (k = 0; k <= R; k++) {
          hgt = heights[k] * full;
          if (hgt <= 0) continue;
          x = L.left + k * L.dx + inset;
          top = lit ? lit[k] : 0;
          if (slabs < 1) {
            ctx.fillStyle = U.rampCss(k / R, 0.22 * (1 - slabs) * alpha);
            ctx.fillRect(x, floor - hgt, bw, hgt);
            ctx.fillStyle = U.rampCss(k / R, 0.3 * (1 - slabs) * alpha);
            ctx.fillRect(x, floor - hgt, 1, hgt);
            ctx.fillRect(x + bw - 1, floor - hgt, 1, hgt);
          }
          if (slabs > 0) {
            n = Math.round(heights[k] / one);
            ctx.fillStyle = U.rampCss(k / R, 0.3 * slabs * alpha);
            ctx.beginPath();
            for (i = 1; i <= n; i++) ctx.rect(x, floor - i * pitch, bw, pitch - slit);
            ctx.fill();
          }
          ctx.fillStyle = U.rampCss(k / R, (0.8 + 0.2 * top) * alpha);
          ctx.fillRect(x, floor - hgt, bw, Math.min(hgt, 1.5 + top));
        }

        // the ticks: the exact expectation area * P(k)
        ctx.strokeStyle = U.rgba(P.chalk, 0.95 * alpha);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (k = 0; k <= R; k++) {
          y = floor - area * prob[k] * full;
          x = L.left + k * L.dx;
          ctx.moveTo(x + 0.18 * L.dx, y);
          ctx.lineTo(x + 0.82 * L.dx, y);
        }
        ctx.stroke();

        // the curve: area times the normal density, also beyond the outer bins, wherever it stands
        // clear of the floor
        var norm = area * full / Math.sqrt(TAU * v), reach, xm, x0, x1, z, cutL, cutR, chalk, clear, fadeOut;
        if (norm > 0.8) {
          reach = Math.sqrt(2 * v * Math.log(norm / 0.4)) * L.dx;
          xm = L.left + (m + 0.5) * L.dx;
          x0 = Math.max(L.pad, L.left - L.spill, xm - reach);
          x1 = Math.min(w - L.pad, L.right + L.spill, xm + reach);
          n = Math.max(24, Math.min(400, Math.ceil((x1 - x0) / 2)));
          cutL = x0 > xm - reach + 0.5;
          cutR = x1 < xm + reach - 0.5;
          if (cutL || cutR) {              // no room for a tail: it fades out, it does not stop dead
            chalk = ctx.strokeStyle;
            clear = U.rgba(P.chalk, 0);
            z = Math.min(0.2, 14 / (x1 - x0));
            fadeOut = ctx.createLinearGradient(x0, 0, x1, 0);
            fadeOut.addColorStop(0, cutL ? clear : chalk);
            fadeOut.addColorStop(z, chalk);
            fadeOut.addColorStop(1 - z, chalk);
            fadeOut.addColorStop(1, cutR ? clear : chalk);
            ctx.strokeStyle = fadeOut;
          }
          ctx.lineWidth = 1.75;
          ctx.lineJoin = 'round';
          ctx.beginPath();
          for (i = 0; i <= n; i++) {
            x = x0 + (x1 - x0) * i / n;
            z = (x - xm) / L.dx;
            y = floor - norm * Math.exp(-z * z / (2 * v));
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
        ctx.restore();
      }

      var heightsNow = new Float64Array(R_MAX + 1);

      function drawBalls() {
        var i, g, L, f, r;
        for (g = 0; g < GROUPS; g++) groupHead[g] = -1;
        for (i = 0; i < nBalls; i++) {
          L = layoutFor(bRows[i]);
          place(i, bS[i], L);
          headX[i] = spot.x;
          headY[i] = spot.y;
          place(i, Math.max(0, bS[i] - STREAK / bT[i]), L);
          tailX[i] = spot.x;
          tailY[i] = spot.y;
          ballR[i] = L.ball;
          if (!bLive[i]) g = SHADES + 4 + Math.min(3, Math.floor(bFade[i] * 4));
          else if (bHop[i] < 0 && bS[i] < 0.4) g = SHADES + Math.min(3, Math.floor(bS[i] * 10));
          else {
            f = (headX[i] - L.left) / (L.right - L.left);
            g = Math.max(0, Math.min(SHADES - 1, Math.floor(f * SHADES)));
          }
          ballGroup[i] = g;
          nextInGroup[i] = groupHead[g];
          groupHead[g] = i;
        }
        L = layoutFor(rows);
        r = L.ball;
        // the streaks first, then the balls on top of them
        ctx.lineWidth = Math.max(1, r * 0.8);
        for (g = 0; g < GROUPS; g++) {
          if (groupHead[g] < 0) continue;
          styleGroup(g);
          ctx.beginPath();
          for (i = groupHead[g]; i >= 0; i = nextInGroup[i]) { ctx.moveTo(tailX[i], tailY[i]); ctx.lineTo(headX[i], headY[i]); }
          ctx.stroke();
        }
        // Each ball is a disc with a thin dark rim, so that balls in a crowd stay separate beads.
        // They are painted in the order they left in, which never changes: where two balls
        // overlap, the same one stays on top.
        ctx.lineWidth = U.clamp(0.2 * r, 0.5, 1.4);
        for (i = 0, g = -1; i < nBalls; i++) {
          if (ballGroup[i] !== g) {
            g = ballGroup[i];
            styleGroup(g);
            ctx.strokeStyle = rimCss;
          }
          ctx.beginPath();
          ctx.arc(headX[i], headY[i], ballR[i], 0, TAU);
          ctx.fill();
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      function styleGroup(g) {
        if (g < SHADES) {                  // colored by where the ball is, left to right
          ctx.globalAlpha = 1;
          ctx.strokeStyle = shadeTail[g];
          ctx.fillStyle = shadeCss[g];
        } else if (g < SHADES + 4) {       // appearing in the mouth of the hopper
          ctx.globalAlpha = (g - SHADES + 1) / 5;
          ctx.strokeStyle = shadeTail[SHADES >> 1];
          ctx.fillStyle = shadeCss[SHADES >> 1];
        } else {                           // an abandoned experiment, fading
          ctx.globalAlpha = (g - SHADES - 4 + 0.5) / 4 * 0.7;
          ctx.strokeStyle = U.rgba(P.dim, 0.4);
          ctx.fillStyle = P.dim;
        }
      }

      function drawLegend(L) {
        var s = Math.min(stage.width, stage.height);
        var size = U.clamp(s * 0.034, 13, 19), pad = L.pad, x = pad, y = pad + size, mark = size * 1.5, i;
        MM.label(ctx, x, y, ['N', 'math', ' = ' + landed, 'mono'], { size: size });

        y += size * 1.45;
        ctx.strokeStyle = U.rgba(P.chalk, 0.95);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x, y - size * 0.3);
        ctx.lineTo(x + mark, y - size * 0.3);
        ctx.stroke();
        MM.label(ctx, x + mark + size * 0.45, y, ['binomial', 'italic'], { size: size, color: P.dim });

        y += size * 1.3;
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        for (i = 0; i <= 16; i++) {
          var u = i / 16 * 2 - 1;
          var yy = y - size * 0.02 - size * 0.62 * Math.exp(-u * u * 4.5);
          if (i === 0) ctx.moveTo(x, yy); else ctx.lineTo(x + mark * i / 16, yy);
        }
        ctx.stroke();
        MM.label(ctx, x + mark + size * 0.45, y, ['normal', 'italic'], { size: size, color: P.dim });
      }

      function draw() {
        var w = stage.width, h = stage.height, dpr = stage.dpr, L = layoutFor(rows), R, k;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        // Every stroke of the frame ends round, as chalk does: the streaks behind the balls, the
        // ticks, the hopper. It is set here and not where the streaks are drawn, because a resize
        // resets the context: the frame that follows it must be drawn like every other.
        ctx.lineCap = 'round';

        for (R = R_MIN; R <= R_MAX; R++) if (presence[R] > 0.003) drawBoard(layoutFor(R), U.ease(presence[R]));
        drawGlow(L);

        if (ghost.on) {
          drawHistogram(layoutFor(ghost.rows), ghost.heights, ghost.pmf, ghost.mu, ghost.sigma2, ghost.area, ghost.unit, ghost.sink,
            1 - 0.6 * U.clamp(ghost.sink / (ghost.top + 0.05), 0, 1), null);
        }
        for (k = 0; k <= R_MAX; k++) heightsNow[k] = counts[k] * unit;
        drawHistogram(L, heightsNow, pmf, mu, sigma2, landed * unit, unit, 0, 1, flash);
        drawBalls();
        drawLegend(L);
      }

      // A statistic of the balls counted so far, beside the value it tends to. The spaces inside
      // the pair do not break, so a bar too narrow for a whole line wraps between pairs, not in one.
      function pair(text) { return text.replace(/ /g, '\u00A0'); }

      // Two lines of at most 36 characters: N and the mean bin of the N balls, then their variance.
      // mu and sigma^2 are the Rp and Rp(1 - p) of the notes.
      function report() {
        var k, mean = 0, ss = 0;
        for (k = 0; k <= rows; k++) mean += k * counts[k];
        mean = landed ? mean / landed : 0;
        for (k = 0; k <= rows; k++) ss += counts[k] * (k - mean) * (k - mean);
        stage.readout('$N$ = ' + landed + '  ' +
          pair('mean ' + (landed ? mean.toFixed(3) : '-') + ' ($\\mu$ = ' + mu.toFixed(3) + ')') + '\n' +
          pair('variance ' + (landed > 1 ? (ss / (landed - 1)).toFixed(3) : '-') + ' ($\\sigma^2$ = ' + sigma2.toFixed(3) + ')'));
      }

      /* ---------------------------------------------------------------- a still is never an empty board */

      // The decisions of STILL_BALLS balls, drawn once: ball j goes right at row r when
      // still[j * R_MAX + r] < p. The first OPEN_BALLS of them are in the bins when the plate opens.
      // All of them are put there when the board is changed while the animation stands still (a
      // paused plate, or the still shown under reduced motion), so that the picture answers the
      // control at once. Keeping the same numbers makes that picture follow p and R steadily
      // instead of jumping about.
      var still = new Float64Array(STILL_BALLS * R_MAX);
      (function () { for (var i = 0; i < still.length; i++) still[i] = coin(); })();

      // Put the first n balls of that sample into the bins.
      function fillFromStill(n) {
        var j, r, k;
        for (j = 0; j < n; j++) {
          k = 0;
          for (r = 0; r < rows; r++) if (still[j * R_MAX + r] < p) k++;
          land(k);
        }
        for (k = 0; k <= R_MAX; k++) flash[k] = 0;
        unit = Math.min(layoutFor(rows).unit0, 1 / (HEADROOM * tallest()));
      }

      // Start with a board in full swing: a few balls in the bins and then one flight time of the
      // animation, which fills the air. The pile is small on purpose, for the viewer to see it grow
      // into the curve. A still has to make the point without that: where the plate opens as one
      // (reduced motion), the whole sample is in the bins.
      setBoard(Math.round(U.clamp(stage.params.rows, R_MIN, R_MAX)), U.clamp(stage.params.p, 0.1, 0.9));
      presence[rows] = 1;
      (function () {
        var i, frames = Math.ceil(flightTime(rows) * 60);
        fillFromStill(stage.reducedMotion ? STILL_BALLS : OPEN_BALLS);
        for (i = 0; i < frames; i++) step(1 / 60);
        unit = Math.min(layoutFor(rows).unit0, 1 / (HEADROOM * tallest()));
        for (i = 0; i <= R_MAX; i++) flash[i] = 0;
      })();

      // What the viewer did since the last frame: 0 nothing, 1 emptied the bins, 2 changed the board.
      // While the animation runs the old picture leaves gracefully (step does that). While it stands
      // still, frame(t, 0) comes next and has to show the settled picture.
      var pending = 0;

      function settle() {
        var i;
        for (i = R_MIN; i <= R_MAX; i++) presence[i] = i === rows ? 1 : 0;
        ghost.on = false;
        for (i = nBalls - 1; i >= 0; i--) if (!bLive[i]) removeBall(i);
        if (pending === 2) fillFromStill(STILL_BALLS);
      }

      return {
        frame: function (t, dt) {
          if (dt > 0) step(dt);
          else if (pending) settle();
          pending = 0;
          draw();
          report();
        },
        resize: function () { layouts = {}; },
        param: function (key, value) {
          var R = key === 'rows' ? Math.round(value) : rows, prob = key === 'p' ? value : p, i;
          if (R === rows && prob === p) return;
          // A different distribution: the bins are emptied, and the balls in the air, which took
          // their decisions on the old board, are let go without being counted.
          emptyBins();
          for (i = 0; i < nBalls; i++) bLive[i] = 0;
          unseenCount = 0;
          for (i = 0; i < glow.length; i++) glow[i] = 0;
          setBoard(R, prob);
          unit = layoutFor(rows).unit0;
          debt = Math.max(debt, gap - PROMPT * Math.pow(10, stage.params.rate));   // even a trickle answers soon
          pending = 2;
        },
        action: function (key) {
          if (key !== 'empty') return;
          emptyBins();   // the balls in the air belong to the same distribution: they still count
          if (!pending) pending = 1;
        }
      };
    }
  });
})();
