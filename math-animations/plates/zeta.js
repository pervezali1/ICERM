/*
 * Plate: the Riemann zeta function followed up a vertical line.
 *
 * For Re s > 1, zeta(s) = 1 + 1/2^s + 1/3^s + ..., and the function continues analytically to the
 * whole plane except for a simple pole at s = 1. In the half plane Re s > 0 the continuation is
 * given by the alternating series
 *     zeta(s) = (1 - 2^(1-s))^-1 (1 - 1/2^s + 1/3^s - ...).
 * Its zeros in the strip 0 < Re s < 1 are the nontrivial zeros. They are symmetric about the
 * critical line Re s = 1/2, and the Riemann hypothesis says that all of them lie on it.
 *
 * The board shows the curve w = zeta(sigma + it) in the w-plane as t runs from 0 to 100. On
 * sigma = 1/2 the curve passes through w = 0 at t = 14.1347, 21.0220, 25.0109, ...: 29 times below
 * t = 100. Near a zero rho = 1/2 + i gamma, zeta(s) is about zeta'(rho) (s - rho), so on another
 * line the same stretch of curve is a nearly straight piece that misses the origin by about
 * |sigma - 1/2| |zeta'(rho)|. The strip along the bottom plots |zeta(sigma + it)| against t; the
 * ordinates of the zeros found are written under it, where the board is tall enough to hold them.
 *
 * When the trace is complete, and the viewer has left sigma on the critical line, the plate takes
 * sigma to 3/4 and back by itself: the 29 passages through the origin part from it together, and
 * close on it again.
 *
 * Nothing here is looked up: the values come from the Euler-Maclaurin formula below (accurate to
 * about 1e-13 on the range used), and a zero is recorded where the computed curve itself changes
 * sides at the origin and |zeta| is found to vanish there.
 */
(function () {
  'use strict';

  var U = MM.util, P = MM.palette, TAU = U.TAU;

  var T_MAX = 100;          // the trace covers 0 <= t <= T_MAX
  var T_OPEN = 23;          // on the first frame the curve has already been traced this far, past two zeros
  var DETENT = 0.025;       // slider positions this close to 1/2 mean the critical line itself

  /* ---- zeta core: begin (out/zeta/verify.js runs exactly this block against mpmath) ---- */

  /*
   * zeta(s) by the Euler-Maclaurin formula. For any whole N >= 1 and M >= 1,
   *
   *   zeta(s) = sum_{n < N} n^-s  +  N^-s ( 1/2 + N/(s - 1) + sum_{k = 1..M} b_k q_k )  +  R,
   *
   *   b_k = B_2k / (2k)!,    q_k = s (s + 1) ... (s + 2k - 2) / N^(2k - 1),
   *   |R| <= |s + 2M + 1| / (sigma + 2M + 1) * |b_(M+1) q_(M+1) N^-s|.
   *
   * With N = 48 and M = 12 the bound is below 1e-12 for 0.25 <= sigma <= 1.25 and |t| <= 100, so one
   * value costs 48 cosine-sine pairs. The trace needs thousands of values at equally spaced t, and
   * there the pairs are not computed at all: stepping t by DT turns n^(-it) through the fixed angle
   * DT ln n, one rotation per term, re-seeded from Math.cos and Math.sin at every whole t.
   */
  var EM_N = 48, EM_M = 12;
  var SAMPLES_PER_UNIT = 64, DT = 1 / SAMPLES_PER_UNIT;   // the trace is sampled at t = j / 64

  // the Bernoulli numbers B_2, B_4, ..., B_24 as exact fractions
  var BERNOULLI = [[1, 6], [-1, 30], [1, 42], [-1, 30], [5, 66], [-691, 2730], [7, 6], [-3617, 510],
                   [43867, 798], [-174611, 330], [854513, 138], [-236364091, 2730]];
  var EM_B = new Float64Array(EM_M + 1);                  // EM_B[k] = B_2k / (2k)!
  var LOG = new Float64Array(EM_N + 1);                   // LOG[n] = ln n
  var STEP_COS = new Float64Array(EM_N + 1), STEP_SIN = new Float64Array(EM_N + 1);
  (function () {
    var factorial = 1, k, n;
    for (k = 1; k <= EM_M; k++) {
      factorial *= (2 * k - 1) * (2 * k);
      EM_B[k] = BERNOULLI[k - 1][0] / BERNOULLI[k - 1][1] / factorial;
    }
    for (n = 1; n <= EM_N; n++) {
      LOG[n] = Math.log(n);
      STEP_COS[n] = Math.cos(DT * LOG[n]);
      STEP_SIN[n] = Math.sin(DT * LOG[n]);
    }
  })();

  // Given the partial sum S = (sr, si) and P = N^-s = (pr, pi), add the Euler-Maclaurin tail.
  // Writes zeta(sigma + it) to out[0] + i out[1]. At the pole s = 1 the result is not a number.
  function addTail(sigma, t, sr, si, pr, pi, out) {
    var N = EM_N, k, a, b, x, y;
    // g = 1/2 + N / (s - 1)
    var d = (sigma - 1) * (sigma - 1) + t * t;
    var gr = 0.5 + N * (sigma - 1) / d, gi = -N * t / d;
    // q_1 = s / N, then q_(k+1) = q_k (s + 2k - 1)(s + 2k) / N^2
    var qr = sigma / N, qi = t / N;
    for (k = 1; k <= EM_M; k++) {
      gr += EM_B[k] * qr;
      gi += EM_B[k] * qi;
      a = sigma + 2 * k - 1;
      b = sigma + 2 * k;
      x = (a * b - t * t) / (N * N);          // (a + it)(b + it) / N^2
      y = t * (a + b) / (N * N);
      a = qr * x - qi * y;
      qi = qr * y + qi * x;
      qr = a;
    }
    out[0] = sr + pr * gr - pi * gi;
    out[1] = si + pr * gi + pi * gr;
  }

  // zeta(sigma + it) at any single point: out[0] + i out[1].
  function zeta(sigma, t, out) {
    var sr = 0, si = 0, n, w, a;
    for (n = 1; n < EM_N; n++) {
      w = Math.exp(-sigma * LOG[n]);
      a = t * LOG[n];
      sr += w * Math.cos(a);
      si -= w * Math.sin(a);
    }
    w = Math.exp(-sigma * LOG[EM_N]);
    a = t * LOG[EM_N];
    addTail(sigma, t, sr, si, w * Math.cos(a), -w * Math.sin(a), out);
  }

  // zeta(sigma + i j DT) for j = j0 .. j1, written to re[j], im[j].
  var traceWeight = new Float64Array(EM_N + 1), traceCos = new Float64Array(EM_N + 1), traceSin = new Float64Array(EM_N + 1);
  var traceOut = [0, 0];
  function traceRange(sigma, j0, j1, re, im) {
    var N = EM_N, n, j, t, sr, si, c, s;
    for (n = 1; n <= N; n++) traceWeight[n] = Math.exp(-sigma * LOG[n]);
    for (j = j0; j <= j1; j++) {
      t = j * DT;
      if (j === j0 || j % SAMPLES_PER_UNIT === 0) {
        for (n = 1; n <= N; n++) { traceCos[n] = Math.cos(t * LOG[n]); traceSin[n] = Math.sin(t * LOG[n]); }
      } else {
        for (n = 2; n <= N; n++) {
          c = traceCos[n];
          s = traceSin[n];
          traceCos[n] = c * STEP_COS[n] - s * STEP_SIN[n];
          traceSin[n] = s * STEP_COS[n] + c * STEP_SIN[n];
        }
      }
      sr = 0;
      si = 0;
      for (n = 1; n < N; n++) { sr += traceWeight[n] * traceCos[n]; si -= traceWeight[n] * traceSin[n]; }
      addTail(sigma, t, sr, si, traceWeight[N] * traceCos[N], -traceWeight[N] * traceSin[N], traceOut);
      re[j] = traceOut[0];
      im[j] = traceOut[1];
    }
  }

  /*
   * A zero on the line being traced. At a simple zero the curve runs straight through the origin, so
   * two neighbouring samples a and b lie on opposite sides of it: Re(a conj(b)) < 0. Then
   * h(t) = Re(zeta(sigma + it) conj(b - a)) changes sign between them; its root is found by the
   * Illinois form of the secant method, and is a zero only if |zeta| really vanishes there.
   * Returns the ordinate, or -1 if the curve merely passes close to the origin.
   */
  var zeroOut = [0, 0];
  function refineZero(sigma, ta, ar, ai, tb, br, bi) {
    var dr = br - ar, di = bi - ai;
    var ha = ar * dr + ai * di, hb = br * dr + bi * di;   // ha < 0 < hb
    var tc = tb, hc, i;
    for (i = 0; i < 60; i++) {
      tc = tb - hb * (tb - ta) / (hb - ha);
      zeta(sigma, tc, zeroOut);
      hc = zeroOut[0] * dr + zeroOut[1] * di;
      if (hc === 0 || Math.abs(tb - ta) < 1e-13) break;
      if (hc * hb < 0) { ta = tb; ha = hb; } else ha *= 0.5;
      tb = tc;
      hb = hc;
    }
    zeta(sigma, tc, zeroOut);
    return zeroOut[0] * zeroOut[0] + zeroOut[1] * zeroOut[1] < 1e-16 ? tc : -1;
  }

  /* ---- zeta core: end ---- */

  var J_MAX = T_MAX * SAMPLES_PER_UNIT;
  var MAX_ZEROS = 64;

  // The curve is stroked in pieces of FINE samples near the head and COARSE samples further back.
  // A piece has the color of the chalk ramp at its t, which never changes: the strings are made once.
  var FINE = 16, COARSE = 64;
  var FINE_CSS = [], COARSE_CSS = [];
  (function () {
    var i;
    for (i = 0; i * FINE < J_MAX; i++) FINE_CSS.push(U.rampCss((i + 0.5) * FINE / J_MAX, 1));
    for (i = 0; i * COARSE < J_MAX; i++) COARSE_CSS.push(U.rampCss((i + 0.5) * COARSE / J_MAX, 1));
  })();

  // The slider moves in hundredths and has a detent: its few positions either side of 1/2 all mean
  // the critical line, so that it can be found again by hand. Elsewhere sigma is the slider value.
  function lineOf(value) {
    var s = Math.round(value * 100) / 100;
    return Math.abs(s - 0.5) < DETENT ? 0.5 : s;
  }
  function sigmaText(sigma) { return sigma === 0.5 ? '1/2' : sigma.toFixed(2); }

  /* The view. The origin keeps its place on the board and the scale is "pixels per view radius":
     a view of radius R shows Re w from -VIEW_LEFT R to VIEW_RIGHT R and |Im w| up to VIEW_UP R,
     with a margin. R follows the curve: see viewRadius(). */
  var VIEW_LEFT = 0.47, VIEW_RIGHT = 1, VIEW_UP = 0.72, VIEW_MARGIN = 0.05;
  var LOOK_AHEAD = 24;      // units of t over which the view widens ahead of the curve
  var SETTLE_T = 3;         // for t below this the curve may leave the view (it starts near the pole when sigma is near 1)

  /* The life of one trace, in seconds. */
  var HOLD = 5;             // rest at t = T_MAX with the whole curve lit
  var FADE = 1.6;           // then fade it out
  var INTRO = 0.7;          // and fade the fresh axes in
  var PULSE = 1.5;          // a ring spreads from the origin at each zero
  var NOTE = 3;             // and its ordinate is written beside the origin for this long

  /* The excursion. If the viewer has left sigma alone on the critical line, the rest at T_MAX is
     longer, and in it the plate moves sigma off the line and back: every passage through the origin
     is seen to miss it and to return. Near a zero rho the curve is about
     zeta'(rho) (sigma - 1/2 + i (t - gamma)), so the passage at gamma moves off by about
     (sigma - 1/2) zeta'(rho): to the right at each of these 29 zeros, where Re zeta'(rho) > 0.
     The view stays that of the critical line throughout: on every line of the excursion the curve
     beyond t = SETTLE_T needs less room than it does on the critical line. */
  var FAR = 0.75;           // the line furthest from 1/2
  var AWAY_WAIT = 3;        // seconds of rest first: the note of the last zero (NOTE) has gone by then
  var AWAY = 5.6;           // out and back
  var AWAY_REST = 2;        // and a rest on the critical line again before the fade
  var AWAY_MARKS = 0.5;     // the marks of the zeros stand down this long before sigma leaves, and take as long to return

  // sigma a fraction u of the way through the excursion: out to FAR and back, slowly at both ends
  // and at the turn. It moves in ten-thousandths, steps too fine to be seen, so that the line drawn
  // is exactly the line that the board, the slider and the readout name. The steps are placed (the
  // 0.25) where sin^2 takes none of its simple values 1/4, 1/2, 3/4: those belong to the simple
  // fractions of the way, the only ones a frame can land on exactly, and so every frame rate sees
  // the same line at the same moment.
  var AWAY_STEPS = 1e4;
  function awayLine(u) {
    var c = Math.sin(Math.PI * u);
    return Math.floor(AWAY_STEPS * (0.5 + (FAR - 0.5) * c * c) + 0.25) / AWAY_STEPS;
  }

  // A line of the excursion is written to the slider a ten-millionth off (MARK). A value so marked
  // is the plate's own, whoever reads it later: the slider shows its four decimals, and a plate
  // that finds one as it opens (the viewer left in the middle of an excursion) puts 1/2 back.
  var MARK = 1e-7;
  function marked(value) {
    var d = (value * AWAY_STEPS - Math.round(value * AWAY_STEPS)) / AWAY_STEPS;
    return d > MARK / 2 && d < MARK * 2;
  }

  var PLANE_MIN = 170;      // the w-plane gets at least this height before the strip may write ordinates under itself
  var BUTTON = 60;          // the corner of the board that the full-screen button takes

  MM.register({
    id: 'zeta',
    title: 'Riemann zeta',
    field: 'Number theory',
    tex: '\\begin{aligned} \\bigl(1 - 2^{1-s}\\bigr)\\,\\zeta(s) &= \\sum_{n=1}^{\\infty} \\frac{(-1)^{n-1}}{n^{s}} \\\\ s &= \\sigma + it, \\quad \\sigma > 0 \\end{aligned}',
    plain: '(1 − 2^(1−s)) ζ(s) = ∑ (−1)^(n−1) / n^s,   s = σ + it,  σ > 0',
    blurb: 'The curve is $\\zeta(\\sigma + it)$: the zeta function followed up a vertical line of the complex plane as $t$ grows. On the critical line $\\sigma = \\tfrac12$ it keeps passing through the origin. Each passage is a zero $\\tfrac12 + i\\gamma$, and $\\gamma$ is the height $t$ where it happens ($\\gamma \\approx 14.13,\\ 21.02,\\ 25.01$), marked on the graph of $|\\zeta|$. The Riemann hypothesis, unproved, says every nontrivial zero lies on this line.',
    hint: 'Move $\\sigma$ off $\\tfrac12$: the same loops now miss the origin.',
    params: [
      { key: 'sigma', label: 'Real part $\\sigma$', min: 0.25, max: 1.25, step: 0.01, value: 0.5, format: function (v) { return marked(v) ? v.toFixed(4) : sigmaText(lineOf(v)); } },
      { key: 'speed', label: 'Units of $t$ per second', min: 0.25, max: 8, step: 0.25, value: 2, format: function (v) { return v.toFixed(2); } }
    ],
    actions: [{ key: 'again', label: 'Start again from $t = 0$' }],
    poster: 12,

    create: function (stage) {
      var ctx = stage.canvas.getContext('2d');

      // A marked value is what an excursion left behind when the viewer walked away in the middle
      // of it (another plate was opened, or the page was loaded again). It was never the viewer's
      // choice: the plate starts on the critical line.
      if (marked(stage.params.sigma)) stage.setParam('sigma', 0.5);

      // the whole line for the current sigma; the head only uncovers it
      var RE = new Float64Array(J_MAX + 1), IM = new Float64Array(J_MAX + 1);
      var NEED_SUM = new Float64Array(J_MAX + 2);   // prefix sums of the view radius needed so far
      var needEnd = 1;                              // the radius that holds the whole curve
      var topModulus = 1;                           // largest |zeta| on the line beyond SETTLE_T
      var zeros = [];                               // ordinates of the zeros on this line, ascending
      var zeroText = [], zeroCss = [];              // each as text to four decimals, and its color on the ramp
      var sincePassed = new Float32Array(MAX_ZEROS);  // seconds since the head passed each zero
      var passed = 0;                               // how many zeros lie at or below the head
      var sigma = lineOf(stage.params.sigma);
      var head = T_OPEN;                            // the current t
      var phase = 'run';                            // 'run' -> 'hold' at T_MAX -> 'fade' -> 'run' from 0
      var clock = INTRO;                            // seconds since the phase began
      var holdFor = HOLD;                           // how long the present rest at T_MAX lasts
      var away = false;                             // the present rest is one with an excursion
      var handsOff = false;                         // the viewer has moved sigma: the plate leaves it alone from then on
      var headW = [0, 0];                           // zeta at the head
      var shownW = [0, 0];                          // zeta at the point the readout prints
      var strip = new Float32Array(2 * (J_MAX + MAX_ZEROS + 8));   // scratch: the points of the strip graph

      /* The line for the present sigma, and the zeros on it. */
      function trace() {
        var j, g;
        traceRange(sigma, 0, J_MAX, RE, IM);

        zeros.length = zeroText.length = zeroCss.length = 0;
        for (j = 1; j <= J_MAX; j++) {
          if (RE[j - 1] * RE[j] + IM[j - 1] * IM[j] < 0) {
            g = refineZero(sigma, (j - 1) * DT, RE[j - 1], IM[j - 1], j * DT, RE[j], IM[j]);
            if (g >= 0 && zeros.length < MAX_ZEROS) {
              zeros.push(g);
              zeroText.push(g.toFixed(4));
              zeroCss.push(U.rampCss(g / T_MAX, 1));
            }
          }
        }
        recount();
      }

      /* The view that holds the line just traced: the radius the plane needs as t grows, and the top of the strip. */
      function fit() {
        var j, x, y, g, cap = 0, running = 0, settle = SETTLE_T * SAMPLES_PER_UNIT;

        // The view radius each sample needs, capped by what the settled part of the curve needs
        // (near sigma = 1 the curve starts beside the pole, far outside any sensible view).
        topModulus = 0;
        for (j = settle; j <= J_MAX; j++) {
          x = RE[j];
          y = Math.abs(IM[j]);
          g = Math.max(x > 0 ? x / VIEW_RIGHT : -x / VIEW_LEFT, y / VIEW_UP);
          if (g > cap) cap = g;
          g = Math.sqrt(x * x + y * y);
          if (g > topModulus) topModulus = g;
        }
        NEED_SUM[0] = 0;
        for (j = 0; j <= J_MAX; j++) {
          x = RE[j];
          y = Math.abs(IM[j]);
          g = x === x ? Math.max(x > 0 ? x / VIEW_RIGHT : -x / VIEW_LEFT, y / VIEW_UP) : cap;
          if (g > cap) g = cap;
          if (g > running) running = g;
          NEED_SUM[j + 1] = NEED_SUM[j] + running;
        }
        needEnd = running;
      }

      /* Recompute everything that depends on sigma. */
      function retrace() {
        trace();
        fit();
      }

      // After a jump of the head or of sigma: which zeros are behind the head. None of them pulses.
      function recount() {
        passed = 0;
        while (passed < zeros.length && zeros[passed] <= head) passed++;
        for (var k = 0; k < MAX_ZEROS; k++) sincePassed[k] = 1e6;
      }

      /* The view radius at t: the mean, over the next LOOK_AHEAD units of t, of the radius the curve
         traced so far needs. It never cuts the curve, and widens smoothly before a larger loop comes. */
      function lookAhead(j) {
        var n = LOOK_AHEAD * SAMPLES_PER_UNIT, end = j + n, over = end - (J_MAX + 1);
        if (over <= 0) return (NEED_SUM[end] - NEED_SUM[j]) / n;
        return (NEED_SUM[J_MAX + 1] - NEED_SUM[j] + over * needEnd) / n;
      }
      function viewRadius(t) {
        var x = t * SAMPLES_PER_UNIT, j = Math.floor(x);
        if (j >= J_MAX) return lookAhead(J_MAX);
        return U.lerp(lookAhead(j), lookAhead(j + 1), x - j);
      }

      function startAgain(withIntro) {
        head = 0;
        phase = 'run';
        clock = withIntro ? 0 : INTRO;
        recount();
      }

      /* The head moves on for dt seconds. A phase that ends within the step hands the rest of the
         step to the next one, so that the picture depends on the time that has passed and not on
         how the frames happened to cut it. */
      function run(dt) {
        var speed = stage.params.speed;
        var to = head + speed * dt;                 // where the head would be if the line had no end
        head = Math.min(T_MAX, to);
        while (passed < zeros.length && zeros[passed] <= head) {
          sincePassed[passed] = (to - zeros[passed]) / speed;
          passed++;
        }
        if (to >= T_MAX) {
          phase = 'hold';
          clock = (to - T_MAX) / speed;             // the head arrived this long ago
          away = !handsOff && stage.params.sigma === 0.5;   // the slider stands where the plate put it
          holdFor = away ? AWAY_WAIT + AWAY + AWAY_REST : HOLD;
        }
      }

      // The rest at T_MAX. On the excursion sigma is where the clock says: the line is traced afresh,
      // the view stays that of the critical line, and the slider is told (from here, in frame, so
      // that Restart knows the value is the plate's and puts the default back).
      function rest() {
        if (away) {
          var u = (clock - AWAY_WAIT) / AWAY;
          moveTo(u > 0 && u < 1 ? awayLine(u) : 0.5);
        }
        if (clock >= holdFor) { phase = 'fade'; clock -= holdFor; away = false; }
      }
      function moveTo(line) {
        if (line === sigma) return;
        sigma = line;
        trace();
        stage.setParam('sigma', line === 0.5 ? 0.5 : line + MARK);
      }

      // Call the excursion off, wherever it is: sigma is on the critical line again.
      function comeHome() {
        if (!away) return;
        moveTo(0.5);
        away = false;
      }

      function advance(dt) {
        var k;
        clock += dt;
        for (k = 0; k < passed; k++) sincePassed[k] += dt;
        if (phase === 'fade' && clock >= FADE) {
          dt = clock - FADE;                        // the new trace has been going for the rest of this step
          startAgain(true);
          clock = dt;
        }
        if (phase === 'run') run(dt);
        else if (phase === 'hold') rest();
      }

      /* ------------------------------------------------------------------ drawing
         A frame is drawn by a handful of short functions, not one long one: V8 will not optimize a
         function as long as the whole frame, and unoptimized code allocates a number object for
         every coordinate it computes. measure() sets the layout below; the others only read it. */
      var w = 0, h = 0, side = 0;                     // the board and its shorter side
      var veil = 1, intro = 1, lit = 0;               // what the phase of the trace does to the picture
      var marks = 1, noZero = 1;                      // on the excursion: how strongly the zeros are marked, and the line said to have none
      var pad = 0, size = 0, tiny = 0, pen = 1;       // margin, the two text sizes, the weight of the lines
      var xa = 0, xb = 0, axisW = 0;                  // the strip's t axis
      var zeroSize = 0, pxPerT = 1;                   // the ordinates under it, and its scale
      var ordinates = true;                           // whether the board is tall enough for them
      var graphH = 0, yBase = 0, yTop = 0, yRule = 0, planeH = 0;
      var scale = 1, ox = 0, oy = 0, ringMax = 0;     // the w-plane: pixels per unit, the origin, the reach of a pulse
      var noteReach = 0;                              // the nearest a note beside the origin comes to it in this trace
      var cornerW = 0, cornerY = 0;                   // the two values in the corner: their width at its largest, and where they end
      var headOk = false, hx = 0, hy = 0, jHead = 0;  // the head of the curve
      var span = 0, tLeft = 0, yMax = 1, unit = 1, fadeIn = 0, headX = 0, headY = 0;   // the window of the strip
      var lineFill = null, areaFill = null, fillKey = '';   // the strip's two gradients, kept while nothing changes

      function measure() {
        w = stage.width;
        h = stage.height;
        side = Math.min(w, h);

        veil = phase === 'fade' ? 1 - U.smoothstep(0, FADE * 0.8, clock) : 1;                 // the trace fades out
        intro = phase === 'run' ? U.smoothstep(0, INTRO, clock) : 1;                          // the new axis fades in
        lit = phase === 'hold' ? U.smoothstep(0, 1.4, clock) : phase === 'fade' ? 1 : 0;      // the whole curve lights up
        // Around the excursion nothing appears or goes at a stroke, and nothing is said while it is
        // not so: the marks of the zeros fade before sigma leaves the line and return once it is back;
        // the words that the line has no zero come and go in between.
        marks = noZero = 1;
        if (away) {
          var since = clock - AWAY_WAIT;
          marks = 1 - U.smoothstep(-AWAY_MARKS, 0, since) + U.smoothstep(AWAY, AWAY + AWAY_MARKS, since);
          noZero = U.smoothstep(0.02, 0.1, since / AWAY) * (1 - U.smoothstep(0.9, 0.98, since / AWAY));
        }
        var radius = phase === 'fade' ? U.lerp(viewRadius(T_MAX), viewRadius(0), U.ease(clock / FADE)) : viewRadius(head);

        pad = Math.max(12, side * 0.03);
        size = U.clamp(side * 0.034, 13, 19);         // the two values in the corner
        tiny = U.clamp(side * 0.0165, 10, 14);        // axis numbers
        pen = U.clamp(side / 820, 1, 1.45);           // lines grow a little with the board
        xa = pad + tiny * 1.25 + 4 + tiny * 0.55 + 5;
        xb = w - pad;
        axisW = xb - xa;
        zeroSize = U.clamp(axisW / T_MAX / 0.9, 10.5, 14);
        pxPerT = Math.max(axisW / T_MAX, 0.9 * zeroSize);   // never so tight that two ordinates touch
        ctx.font = MM.font(zeroSize, 'mono');
        var zeroW = ctx.measureText('00.0000').width;
        var boxW = VIEW_LEFT + VIEW_RIGHT + 2 * VIEW_MARGIN, boxH = 2 * (VIEW_UP + VIEW_MARGIN);
        graphH = U.clamp(h * 0.14 - 10, 44, 150);
        // On a short board the ordinates would leave the plane a mere strip. There they are left
        // out: the zeros keep their ticks, the strip shows the whole of 0 <= t <= T_MAX at once
        // (nothing under it needs the room any more), and the plane has the height.
        ordinates = h - pad - zeroW - 9 - graphH - 19 - tiny >= PLANE_MIN;
        if (!ordinates) pxPerT = axisW / T_MAX;
        yBase = ordinates ? h - pad - zeroW - 9 : h - pad - 7;   // |zeta| = 0
        // on a tall board the plane is as large as the width allows and has height to spare: the graph takes some
        var spare = yBase - graphH - 19 - tiny - pad - (w - 2 * pad) / boxW * boxH;
        if (spare > 0) graphH += Math.min(0.5 * spare, 0.07 * h);
        yTop = yBase - graphH;
        yRule = yTop - 5;                             // the t scale sits on this line
        planeH = yRule - tiny - 14;                   // the w-plane takes the board above the strip

        // The two values in the corner at their widest: t = 100.00, and sigma to four decimals on the
        // excursion. (Written off the board, only to be measured.)
        cornerW = Math.max(MM.label(ctx, 0, -4 * size, ['t', 'math', ' = ' + T_MAX.toFixed(2), 'mono'], { size: size, alpha: 0 }),
                           MM.label(ctx, 0, -4 * size, ['σ', 'math', ' = ' + FAR.toFixed(4), 'mono'], { size: size, alpha: 0 }));
        cornerY = pad + size * 2.5 + 4;
        // The origin is half way up the plane, but never so high that the real axis meets them.
        oy = Math.max(planeH / 2, cornerY + 4);
        var perRadius = Math.max(20, Math.min((w - 2 * pad) / boxW, (2 * Math.min(oy, planeH - oy) - pad) / boxH));
        scale = perRadius / radius;
        ox = w / 2 - (VIEW_RIGHT - VIEW_LEFT) / 2 * perRadius;
        ringMax = Math.min(0.5 * scale, U.clamp(side * 0.06, 26, 60));
        // How near the origin a note may end: see drawNote(). The scale is at its largest at t = 0,
        // so a note that has room then has room for the whole trace.
        noteReach = noteGap(perRadius / viewRadius(0));

        zeta(sigma, head, headW);
        headOk = headW[0] === headW[0] && headW[1] === headW[1];
        hx = ox + headW[0] * scale;
        hy = oy - headW[1] * scale;
        jHead = Math.min(J_MAX, Math.floor(head * SAMPLES_PER_UNIT));

        span = axisW / pxPerT;                        // units of t the strip can show
        tLeft = U.clamp(head - 0.82 * span, 0, Math.max(0, T_MAX - span));   // it scrolls to keep the head in view
        yMax = 1.06 * topModulus;
        unit = graphH / yMax;
        fadeIn = tLeft > 0 ? 18 : 0;                  // pixels over which things leaving on the left fade out
        headX = xa + (head - tLeft) * pxPerT;
        headY = yBase - Math.min(headOk ? Math.sqrt(headW[0] * headW[0] + headW[1] * headW[1]) : yMax * 1.1, yMax * 1.1) * unit;
      }

      // How strongly the whole number k is written on an axis: as the view widens the odd numbers
      // fade out, then the odd multiples of 2, so that they never crowd.
      function numberAlpha(k) {
        return U.smoothstep(2.3 * tiny, 2.9 * tiny, (k & 1 ? 1 : k & 3 ? 2 : 4) * scale);
      }

      /* The w-plane: unit grid, axes, and whole numbers along them. */
      function drawPlane() {
        var k, a;
        ctx.lineWidth = 1;
        ctx.strokeStyle = U.rgba(P.grid, U.clamp(scale / 40, 0.35, 1));
        ctx.beginPath();
        for (k = Math.ceil(-ox / scale); ox + k * scale <= w; k++) {
          if (k === 0) continue;
          ctx.moveTo(ox + k * scale, 0);
          ctx.lineTo(ox + k * scale, planeH);
        }
        for (k = Math.ceil(-oy / scale); oy + k * scale <= planeH; k++) {
          if (k === 0) continue;
          ctx.moveTo(0, oy + k * scale);
          ctx.lineTo(w, oy + k * scale);
        }
        ctx.stroke();
        ctx.strokeStyle = U.rgba(P.dim, 0.45);
        ctx.beginPath();
        ctx.moveTo(0, oy);
        ctx.lineTo(w, oy);
        ctx.moveTo(ox, 0);
        ctx.lineTo(ox, planeH);
        ctx.stroke();

        // whole numbers along the real axis; where the axis runs high on a short board they stop
        // before the corner that the full-screen button takes
        var mono = MM.font(tiny, 'mono');
        var last = oy + 3 < BUTTON ? w - BUTTON - 2 * tiny : w - pad - 2 * tiny;
        ctx.fillStyle = P.dim;
        ctx.font = mono;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        for (k = Math.ceil((pad - ox) / scale); ox + k * scale <= last; k++) {
          a = numberAlpha(k);
          if (k === 0 || a <= 0) continue;
          ctx.globalAlpha = a;
          ctx.fillText(String(k), ox + k * scale + 4, oy + tiny + 3);
        }
        // and whole multiples of i along the imaginary one: first every i, then the numbers before
        // them. One that would run into the two values in the corner is left out, i and all, as
        // one above the top margin is.
        var low = -Math.floor((planeH - tiny - oy) / scale);
        var digit = ctx.measureText('0').width;       // the face is monospaced
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.font = MM.font(tiny, 'math');
        var iWidth = ctx.measureText('i').width;
        for (k = low; oy - k * scale >= pad + tiny; k++) {
          a = numberAlpha(k);
          if (k === 0 || a <= 0 || inCorner(k, iWidth, digit)) continue;
          ctx.globalAlpha = a;
          ctx.fillText('i', ox - 6, oy - k * scale);
        }
        ctx.font = mono;
        for (k = low; oy - k * scale >= pad + tiny; k++) {
          a = numberAlpha(k);
          if (k === 0 || k === 1 || a <= 0 || inCorner(k, iWidth, digit)) continue;
          ctx.globalAlpha = a;
          ctx.fillText(k === -1 ? '-' : String(k), ox - 6 - iWidth, oy - k * scale);
        }
        ctx.globalAlpha = 1;
      }
      // Whether "k i" on the imaginary axis is level with the two values in the corner and reaches them.
      function inCorner(k, iWidth, digit) {
        return oy - k * scale - 0.6 * tiny < cornerY && ox - 6 - iWidth - (k < 2 ? 0 : k < 10 ? digit : 2 * digit) < pad + cornerW + 6;
      }

      // The samples j0 .. j1 of the curve as a path on the board. Returns whether the pen is down at the end.
      function polyline(j0, j1, x0, y0, k) {
        var down = false, j, x;
        for (j = j0; j <= j1; j++) {
          x = RE[j];
          if (x !== x) { down = false; continue; }
          if (down) ctx.lineTo(x0 + x * k, y0 - IM[j] * k);
          else { ctx.moveTo(x0 + x * k, y0 - IM[j] * k); down = true; }
        }
        return down;
      }

      /* The curve up to the head: short pieces near the head, where brightness and weight change, and
         long ones in the old curve. Each piece has the color of its t; its age sets the rest. */
      function drawCurve() {
        var start = 0, end, coarse, age, a, down;
        ctx.globalCompositeOperation = 'lighter';
        for (;;) {
          coarse = jHead - start > 24 * SAMPLES_PER_UNIT;
          end = Math.min(jHead, start + (coarse ? COARSE : FINE));
          age = head - (start + end) * 0.5 * DT;
          a = 0.32 + 0.64 * Math.exp(-age / 10);
          if (a < 0.55) a = U.lerp(a, 0.55, lit);
          ctx.strokeStyle = coarse ? COARSE_CSS[start / COARSE] : FINE_CSS[start / FINE];
          ctx.globalAlpha = a * veil;
          ctx.lineWidth = pen * (1.4 + 0.6 * Math.exp(-age / 3));
          ctx.beginPath();
          down = polyline(start, end, ox, oy, scale);
          if (end === jHead && headOk && down) ctx.lineTo(hx, hy);
          ctx.stroke();
          if (end === jHead) break;
          start = end;
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      }

      /* The spoke to the head, the origin with a ring for each zero just passed, and the head. */
      function drawMarks() {
        var k, age, a;
        // the spoke from 0 to the head: its length is what the strip plots
        if (headOk && veil > 0) {
          ctx.strokeStyle = U.rgba(P.chalk, 0.3 * veil);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(ox, oy);
          ctx.lineTo(hx, hy);
          ctx.stroke();
        }
        ctx.lineWidth = 1.5;
        for (k = Math.max(0, passed - 4); k < passed; k++) {
          age = sincePassed[k];
          if (age >= PULSE) continue;
          a = age / PULSE;
          ctx.strokeStyle = U.rgba(P.chalk, 0.9 * (1 - a) * (1 - a) * veil);
          ctx.beginPath();
          ctx.arc(ox, oy, 5 + (ringMax - 5) * (1 - Math.pow(1 - a, 3)), 0, TAU);
          ctx.stroke();
        }
        ctx.fillStyle = P.board;
        ctx.strokeStyle = U.rgba(P.chalk, 0.9);
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(ox, oy, 4, 0, TAU);
        ctx.fill();
        ctx.stroke();
        if (headOk && veil > 0) {
          ctx.fillStyle = U.rgba(P.chalk, 0.2 * veil);
          ctx.beginPath();
          ctx.arc(hx, hy, 8, 0, TAU);
          ctx.fill();
          ctx.fillStyle = U.rgba(P.chalk, veil);
          ctx.beginPath();
          ctx.arc(hx, hy, 3.4, 0, TAU);
          ctx.fill();
        }
      }

      /* The ordinate of the zero just passed, written beside the origin on the empty side of the
         plane: on the critical line the curve up to t = 100 enters the quarter to the left of the
         origin and above it 16 times, and never beyond Re w = -0.494. The note is written above
         the real axis and ends at least half a unit and 8 px short of the origin (noteGap): the
         curve stays that far from it, and so does the ring of a pulse, which grows to half a unit
         at most. The 24 px keep it off the numbers on the imaginary axis. It begins inside the
         margin, or to the right of the two values in the corner where the board is so short that
         it is level with them. It is one row where the board has the width for that, two where it
         has not; where even two do not fit it is left out. Which of these it is depends on the
         board alone, not on the moment. */
      function noteGap(pixelsPerUnit) { return Math.max(0.5 * pixelsPerUnit + 8, 24); }
      function drawNote() {
        if (passed === 0 || sincePassed[passed - 1] >= NOTE) return;
        var age = sincePassed[passed - 1];
        // it fades in, unless the note of the zero before is still up: then only the digits change
        var a = passed > 1 ? 1 - U.smoothstep(NOTE - 1, NOTE, sincePassed[passed - 2]) : 0;
        a = Math.max(a, U.smoothstep(0, 0.15, age)) * (1 - U.smoothstep(NOTE - 1, NOTE, age)) * veil;
        var noteSize = U.clamp(side * 0.03, 12, 16), y = oy - 11;
        var unseen = { size: noteSize, alpha: 0 };    // written off the board, only to be measured
        var beside = pad + cornerW + 8;               // to the right of the two values in the corner
        var near = ox - noteReach;                    // the note never ends to the right of this
        var note = ['ζ', 'math', ' = 0 at ', 'serif', 't', 'math', ' = ' + zeroText[passed - 1], 'mono'], upper = null;
        var width = MM.label(ctx, 0, -4 * noteSize, note, unseen);
        var left = y - 0.8 * noteSize < cornerY ? beside : pad;   // where it may begin
        if (near - width < left) {
          // two rows: "zeta = 0 at" above "t = 14.1347"
          upper = ['ζ', 'math', ' = 0 at', 'serif'];
          note = ['t', 'math', ' = ' + zeroText[passed - 1], 'mono'];
          width = Math.max(MM.label(ctx, 0, -4 * noteSize, upper, unseen), MM.label(ctx, 0, -4 * noteSize, note, unseen));
          left = y - 2.1 * noteSize < cornerY ? beside : pad;
          if (near - width < left) return;
        }
        var x = Math.min(ox - noteGap(scale), Math.max(left + width, ox - 0.62 * scale));
        if (upper) MM.label(ctx, x, y - 1.3 * noteSize, upper, { size: noteSize, align: 'right', alpha: a });
        MM.label(ctx, x, y, note, { size: noteSize, align: 'right', alpha: a });
      }

      /* The strip's two scales: |zeta| up the side, t along the top. */
      function drawScales() {
        var k, x, a, pass, numW;
        // level lines at whole values of |zeta|, numbered where there is room
        var every = unit >= tiny * 1.35 ? 1 : 2 * unit >= tiny * 1.35 ? 2 : 4;
        var lines = unit >= 8 ? 1 : 2;
        ctx.lineWidth = 1;
        ctx.strokeStyle = P.grid;
        ctx.beginPath();
        for (k = lines; k * unit <= graphH; k += lines) {
          ctx.moveTo(xa, yBase - k * unit);
          ctx.lineTo(xb, yBase - k * unit);
        }
        ctx.stroke();
        ctx.fillStyle = P.dim;
        ctx.font = MM.font(tiny, 'mono');
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        for (k = 0; k * unit <= graphH; k += every) ctx.fillText(String(k), xa - 5, yBase - k * unit);
        ctx.save();
        ctx.translate(pad + tiny * 0.6, (yTop + yBase) / 2);
        ctx.rotate(-TAU / 4);
        MM.label(ctx, 0, 0, ['|', 'serif', 'ζ', 'math', '|', 'serif'], { size: tiny * 1.1, color: P.dim, align: 'center', baseline: 'middle' });
        ctx.restore();

        // the t scale along the top of the strip, and the axis of the graph
        ctx.strokeStyle = U.rgba(P.dim, 0.45);
        ctx.beginPath();
        ctx.moveTo(xa, yRule);
        ctx.lineTo(xb, yRule);
        ctx.moveTo(xa, yBase);
        ctx.lineTo(xb, yBase);
        ctx.stroke();
        MM.label(ctx, xa - 7, yRule - 7, ['t', 'math'], { size: tiny * 1.1, color: P.dim, align: 'right' });

        // Ticks at whole t: the small ones in one path, those at multiples of 5 in another. Where the
        // strip scrolls, the few inside its fading left edge are drawn one by one.
        var first = Math.ceil(tLeft), last = Math.min(T_MAX, Math.floor(tLeft + span + 1e-9));
        ctx.strokeStyle = P.dim;
        for (pass = 0; pass < 2; pass++) {
          if (pass === 0 && pxPerT < 8) continue;
          ctx.globalAlpha = (pass ? 0.75 : 0.4) * veil * intro;
          ctx.beginPath();
          for (k = first; k <= last; k++) {
            if ((k % 5 === 0) !== (pass === 1)) continue;
            x = xa + (k - tLeft) * pxPerT;
            if (x - xa < fadeIn) continue;
            ctx.moveTo(x, yRule);
            ctx.lineTo(x, yRule - (k % 10 === 0 ? 5 : pass ? 3.5 : 2));
          }
          ctx.stroke();
        }
        for (k = first; fadeIn > 0 && k <= last; k++) {
          x = xa + (k - tLeft) * pxPerT;
          if (x - xa >= fadeIn) break;
          if (k % 5 !== 0 && pxPerT < 8) continue;
          ctx.globalAlpha = (k % 5 === 0 ? 0.75 : 0.4) * veil * intro * U.smoothstep(0, fadeIn, x - xa);
          ctx.beginPath();
          ctx.moveTo(x, yRule);
          ctx.lineTo(x, yRule - (k % 10 === 0 ? 5 : k % 5 === 0 ? 3.5 : 2));
          ctx.stroke();
        }
        ctx.globalAlpha = 1;

        // and a number at every tenth, kept inside the ends of the scale
        ctx.fillStyle = P.dim;
        ctx.font = MM.font(tiny, 'mono');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        var digit = ctx.measureText('0').width;       // the face is monospaced
        for (k = 10 * Math.ceil(tLeft / 10); k <= last; k += 10) {
          x = xa + (k - tLeft) * pxPerT;
          a = (fadeIn ? U.smoothstep(0, fadeIn, x - xa) : 1) * veil * intro;
          if (a <= 0) continue;
          numW = digit * (k < 10 ? 1 : k < 100 ? 2 : 3);
          ctx.globalAlpha = a;
          ctx.fillText(String(k), U.clamp(x, xa + numW / 2 - 4, xb - numW / 2), yRule - 7);
        }
        ctx.globalAlpha = 1;
      }

      // The graph of |zeta| from the left edge of the strip to the head, as points in strip[].
      // It touches the axis exactly at each zero, whichever samples are drawn. Returns the count of numbers.
      function graphPoints() {
        var stride = Math.max(1, Math.floor(SAMPLES_PER_UNIT / pxPerT));   // about one sample to the pixel
        var jLeft = Math.max(0, Math.floor(tLeft * SAMPLES_PER_UNIT / stride) * stride);
        var n = 0, z = 0, top = yMax * 1.1, j, tj, x, y;
        while (z < passed && zeros[z] < jLeft * DT) z++;
        for (j = jLeft; j <= jHead; j += stride) {
          tj = j * DT;
          while (z < passed && zeros[z] <= tj) {
            strip[n++] = xa + (zeros[z] - tLeft) * pxPerT;
            strip[n++] = yBase;
            z++;
          }
          x = RE[j];
          if (x !== x) continue;
          y = Math.sqrt(x * x + IM[j] * IM[j]);
          strip[n++] = xa + (tj - tLeft) * pxPerT;
          strip[n++] = yBase - (y < top ? y : top) * unit;
        }
        while (z < passed) {
          strip[n++] = xa + (zeros[z] - tLeft) * pxPerT;
          strip[n++] = yBase;
          z++;
        }
        strip[n++] = headX;
        strip[n++] = headY;
        return n;
      }
      function graphPath(from, n) {
        for (var k = from; k < n; k += 2) ctx.lineTo(strip[k], strip[k + 1]);
      }

      // The strip's gradients run through the chalk ramp with t, like the curve; where the strip
      // scrolls they fade out at its left edge. They are made again only when something has changed.
      function graphFills() {
        var key = xa + ' ' + xb + ' ' + tLeft + ' ' + veil;
        if (key === fillKey) return;
        fillKey = key;
        lineFill = ctx.createLinearGradient(xa, 0, xb, 0);
        areaFill = ctx.createLinearGradient(xa, 0, xb, 0);
        var stops = 12, k, f, a, t;
        for (k = 0; k <= stops; k++) {
          f = k / stops;
          a = fadeIn ? U.smoothstep(0, fadeIn, f * axisW) : 1;
          t = (tLeft + f * span) / T_MAX;
          lineFill.addColorStop(f, U.rampCss(t, 0.95 * a * veil));
          areaFill.addColorStop(f, U.rampCss(t, 0.18 * a * veil));
        }
        if (fadeIn) {
          f = fadeIn / axisW;
          t = (tLeft + f * span) / T_MAX;
          lineFill.addColorStop(f, U.rampCss(t, 0.95 * veil));
          areaFill.addColorStop(f, U.rampCss(t, 0.18 * veil));
        }
      }

      /* The graph of |zeta| over the stretch traced so far, and the head on it. */
      function drawGraph() {
        var n = graphPoints();
        if (!(veil > 0 && n >= 4)) return;
        graphFills();
        ctx.save();
        ctx.beginPath();
        ctx.rect(xa, yTop - 3, axisW, graphH + 4);
        ctx.clip();
        // one path serves twice: stroked as the graph, then closed along the axis and filled faintly
        ctx.beginPath();
        ctx.moveTo(strip[0], strip[1]);
        graphPath(2, n);
        ctx.strokeStyle = lineFill;
        ctx.lineWidth = 1.4 * pen;
        ctx.stroke();
        ctx.lineTo(headX, yBase);
        ctx.lineTo(strip[0], yBase);
        ctx.closePath();
        ctx.fillStyle = areaFill;
        ctx.fill();
        ctx.restore();

        ctx.strokeStyle = U.rgba(P.chalk, 0.3 * veil);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(headX, yRule);
        ctx.lineTo(headX, yBase);
        ctx.stroke();
        ctx.fillStyle = U.rgba(P.chalk, veil);
        ctx.beginPath();
        ctx.arc(headX, Math.max(headY, yTop - 2), 2.6, 0, TAU);
        ctx.fill();
      }

      /* The zeros found so far: a tick under the axis and, where the board is tall enough, the ordinate to four decimals. */
      function drawZeros() {
        var dpr = stage.dpr, k, x, age, a, fresh;
        ctx.font = MM.font(zeroSize, 'mono');
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 1.25;
        for (k = 0; k < passed; k++) {
          x = xa + (zeros[k] - tLeft) * pxPerT;
          if (x < xa - 1 || x > xb + 1) continue;
          age = sincePassed[k];
          a = (fadeIn ? U.smoothstep(0, fadeIn, x - xa) : 1) * veil * marks * U.smoothstep(0, 0.35, age);
          if (a <= 0) continue;
          ctx.strokeStyle = zeroCss[k];
          ctx.globalAlpha = a;
          ctx.beginPath();
          ctx.moveTo(x, yBase);
          ctx.lineTo(x, yBase + 5);
          ctx.stroke();
          if (!ordinates) continue;
          // the ordinate hangs from the tick and reads upwards: a quarter turn about the point under it
          ctx.setTransform(0, -dpr, dpr, 0, dpr * x, dpr * (yBase + 9));
          ctx.fillStyle = zeroCss[k];
          ctx.fillText(zeroText[k], 0, 0);
          fresh = 1 - U.smoothstep(0.6, NOTE, age);         // a new ordinate is white, then takes its color
          if (fresh > 0) {
            ctx.fillStyle = P.chalk;
            ctx.globalAlpha = a * fresh;
            ctx.fillText(zeroText[k], 0, 0);
          }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
        ctx.globalAlpha = 1;
        // off the critical line there is nothing to record, and the strip says so where it has the room
        if (!zeros.length && ordinates) {
          MM.label(ctx, xa, yBase + 11 + tiny, ['no zero on this line up to ', 'italic', 't', 'math', ' = ' + T_MAX, 'mono'], { size: tiny * 1.1, color: P.dim, alpha: noZero });
        }
      }

      function draw() {
        measure();
        ctx.setTransform(stage.dpr, 0, 0, stage.dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        ctx.lineJoin = 'round';
        ctx.lineCap = 'butt';

        drawPlane();
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, w, planeH);
        ctx.clip();
        if (veil > 0) drawCurve();
        drawMarks();
        ctx.restore();
        drawNote();

        drawScales();
        drawGraph();
        drawZeros();

        // the two values in the corner
        MM.label(ctx, pad, pad + size, ['t', 'math', ' = ' + head.toFixed(2), 'mono'], { size: size });
        MM.label(ctx, pad, pad + size * 2.35, ['σ', 'math', ' = ' + sigmaShown(), 'mono'], { size: size, color: P.dim });
      }

      // sigma as the board and the readout write it: on the excursion it moves in ten-thousandths, and all four decimals show
      function sigmaShown() { return away && sigma !== 0.5 ? sigma.toFixed(4) : sigmaText(sigma); }

      /* The readout: zeta at the point it names. t is rounded to be printed, and zeta is evaluated
         at the rounded t, so that the line can be checked digit for digit against any other
         computation (the head on the board is at the unrounded t, at most 0.0005 away); sigma is
         always exactly the number printed. Off the critical line sigma is named beside t, outside
         the formula and always in the same place: a number that moves stays out of the typeset
         math. The second line has one length on a given line, whatever the value, so it neither
         shifts nor outgrows the narrowest bar (237 px): a part without a minus keeps the sign's
         place, a part that rounds to zero carries no minus, and each part takes six characters,
         which is four decimals everywhere but beside the pole, where a part reaches 10. */
      function part(x) {
        var modulus = Math.abs(x), decimals = 4, text = modulus.toFixed(4);
        while (text.length > 6 && decimals > 0) text = modulus.toFixed(--decimals);
        return text;
      }

      function report() {
        var tText = head.toFixed(3);
        var where = '$t$ = ' + tText + (sigma === 0.5 ? '' : '          '.slice(tText.length) + '$\\sigma$ = ' + sigmaShown());
        zeta(sigma, Number(tText), shownW);
        if (!(shownW[0] === shownW[0])) { stage.readout(where + '\n$\\zeta(1)$ is the pole'); return; }
        var re = part(shownW[0]), im = part(shownW[1]);
        stage.readout(where + '\n$\\zeta(' + (sigma === 0.5 ? '\\tfrac12' : '\\sigma') + ' + it)$ = ' +
          (shownW[0] < 0 && Number(re) !== 0 ? '-' : ' ') + re + (shownW[1] < 0 && Number(im) !== 0 ? ' - ' : ' + ') + im + ' $i$');
      }

      retrace();

      return {
        frame: function (time, dt) {
          if (dt > 0) advance(dt);
          draw();
          report();
        },
        param: function (key, value) {
          if (key !== 'sigma') return;
          var next = lineOf(value);
          var out = away && sigma !== 0.5;          // taken in the middle of the excursion: the view is still that of the critical line
          handsOff = true;                          // the viewer has taken sigma: the plate leaves it alone from now on
          away = false;
          if (next === sigma && !out) return;
          sigma = next;
          retrace();
        },
        action: function (key) {
          if (key !== 'again') return;
          comeHome();
          startAgain(false);
        }
      };
    }
  });
})();
