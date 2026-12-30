/*
 * Plate: Chladni figures.
 *
 * A plate that vibrates in one of its resonances stands still along certain curves, the nodal
 * lines. Sand strewn on it is thrown about wherever the plate moves and collects on those curves.
 * The model here is the classical one for a square plate with free edges,
 *
 *     u(x, y) = cos(n pi x) cos(m pi y) + s cos(m pi x) cos(n pi y),   s = +1 or -1,   0 <= x, y <= 1.
 *
 * Each product is a standing wave: an eigenfunction of the Laplacian on the square, with eigenvalue
 * -pi^2 (n^2 + m^2) and zero normal derivative on the edges. The two products have the same
 * frequency, so any combination of them is again a standing wave; the two combinations that respect
 * the symmetry of the square are the sum and the difference, for which u(y, x) = s u(x, y). The
 * figure is the zero set of u. For n = m the difference is zero everywhere and there is no figure.
 *
 * A real plate obeys the fourth-order plate equation, D lap lap w + rho h w_tt = 0, and its free
 * edges ask for more than a zero normal derivative. The cosine products solve that equation exactly
 * only for a plate whose edges may slide but not tilt, so this is the standard approximation to the
 * free plate, not its exact modes. It reproduces the familiar family of figures.
 *
 * The sand. A grain at a place where |u| exceeds the grain's resting threshold takes a random step
 *     (dx, dy) = k |u| e,   e a random vector no longer than 1, as likely to point one way as another,
 * and is reflected at the edges of the plate; below its threshold it stays where it is. Next to a
 * nodal line u grows in proportion to the distance from the line, so the step is proportional to
 * that distance, and its logarithm does a random walk with a downward drift: the grain closes in on
 * the line at a geometric rate and stops once it is within its threshold. The thresholds differ from
 * grain to grain, which gives the lines of sand a width, and they are proportional to the slope of
 * u, so that the lines are as wide on the plate in every mode: where u has its typical slope a grain
 * rests within 1/80 of the side of its nodal line, and most grains much closer; where the slope is
 * small, at crossings of nodal lines, the sand lies wider. k is set for each mode so that all figures
 * form at about the same pace: k = kappa c / G, where G = pi sqrt(n^2 + m^2) rms(u) is the
 * root-mean-square slope of u and c, between 0.8 and 1.2, makes the coarse figures of low modes step
 * a little harder.
 *
 * When the mode changes, the sand is shaken loose (a third of a second of jitter that does not depend
 * on u) and then sorts itself into the new figure by the rule above. Only the opening figure is not
 * walked to but placed, so that the first frame is already a picture: see settleAtOnce.
 */
(function () {
  'use strict';

  var U = MM.util, P = MM.palette;

  var MODE_MAX = 9;
  var GRAINS_MIN = 5000, GRAINS_MAX = 120000;

  /* The sand. Lengths are in units of the side of the plate, times in seconds. */
  var KAPPA = 0.65;        // longest step in 1/60 s, as a fraction of the distance to the nodal line where u has its rms slope
  var G_REF = 16;          // the rms slope of a middling mode, (4, 6); thresholds and pace are set relative to it
  var E_FOLDS = 3.5;       // how many e-foldings of distance a grain of a middling mode has to close before it rests
  var REST = 0.2;          // the largest resting threshold in |u|, for a mode of slope G_REF
  var REST_FLOOR = 0.02;   // the smallest threshold, as a fraction of the largest
  var SHAKE = 0.05;        // rms displacement, per axis, of the shake that follows a change of mode
  var SHAKE_TIME = 0.3;    // how long the shake lasts
  var MAX_DT = 0.1;        // longest time step taken at once; it keeps every step shorter than the plate
  var HOLD = 8;            // seconds the tour stays on a mode
  var FIRST_HOLD = 3;      // the opening figure is already settled, so the tour moves on sooner

  var GUIDE = 40;          // opacity (0..255) of the exact curve u = 0, drawn faintly under the sand
  var TBL = 2048;          // entries per unit length in the cosine tables
  var BUFFER_MAX = 800;    // largest side of the sand buffer, in pixels
  var CORNER = 60;         // the top right corner of the board, this many pixels square, belongs to the full-screen button

  /*
   * The directions of a step: KICKS vectors e, spread like the seeds of a sunflower so that no
   * direction is favoured, and in length like the shadow on the plate of a point picked evenly inside
   * a ball of radius 1. Each coordinate of e then has mean square 1/5, and because such a shadow thins
   * out towards its rim, the reach of a step shows no outline when the sand flies apart.
   */
  var KICK_BITS = 12, KICKS = 1 << KICK_BITS;
  var kickX = new Float32Array(KICKS), kickY = new Float32Array(KICKS);
  (function () {
    var j, r, turn;
    for (j = 0; j < KICKS; j++) {
      r = Math.sqrt(1 - Math.pow(1 - (j + 0.5) / KICKS, 2 / 3));   // a share q of the shadow lies within r: q = 1 - (1 - r^2)^(3/2)
      turn = j * 2.399963229728653;                                // the golden angle
      kickX[j] = r * Math.cos(turn);
      kickY[j] = r * Math.sin(turn);
    }
  })();

  /* The tour, as (n, m, s): chosen by eye for variety, never n = m with s = -1. */
  var TOUR = [
    [4, 6, 1], [2, 5, -1], [5, 7, 1], [2, 4, -1], [3, 6, 1], [4, 5, 1], [3, 7, -1], [6, 8, 1],
    [1, 2, 1], [5, 9, 1], [4, 8, -1], [2, 7, 1], [3, 5, 1], [6, 9, -1], [3, 3, 1], [5, 7, -1],
    [2, 4, 1], [7, 9, 1], [3, 4, -1], [4, 7, 1], [3, 9, 1], [5, 8, -1], [2, 6, 1], [4, 6, -1]
  ];

  /*
   * Colours as the low three bytes of a pixel of an ImageData buffer read as a 32-bit word: 0xAABBGGRR
   * on the little-endian processors that browsers run on, which the drawing below takes for granted.
   */
  function word(c) { return c[0] | (c[1] << 8) | (c[2] << 16); }
  var chalk = U.hexToRgb(P.chalk), yellow = U.hexToRgb(P.yellow);
  var COL_REST = word(chalk);                    // sand at rest: chalk white
  var COL_SLOW = word([(chalk[0] + yellow[0]) >> 1, (chalk[1] + yellow[1]) >> 1, (chalk[2] + yellow[2]) >> 1]);
  var COL_FAST = word(yellow);                   // sand in full motion: yellow chalk

  MM.register({
    id: 'chladni',
    title: 'Chladni figures',
    field: 'Waves',
    tex: '\\begin{aligned} u(x,y) = {} & \\cos n\\pi x \\, \\cos m\\pi y \\\\ {} + s \\, & \\cos m\\pi x \\, \\cos n\\pi y \\end{aligned}',
    plain: 'u(x, y) = cos nπx cos mπy + s cos mπx cos nπy',
    blurb: 'Sand on a vibrating square plate is thrown off the moving parts and gathers on the nodal lines, where the plate stands still. Each grain jitters in proportion to the amplitude $|u|$ under it and rests where $|u|$ is small. A real plate obeys the biharmonic plate equation; this pair of standing waves is the standard approximation and gives the familiar figures.',
    hint: 'Changing $n$, $m$ or $s$ stops the tour.',
    params: [
      { key: 'n', label: 'Mode number $n$', min: 1, max: MODE_MAX, step: 1, value: TOUR[0][0] },
      { key: 'm', label: 'Mode number $m$', min: 1, max: MODE_MAX, step: 1, value: TOUR[0][1] },
      { key: 's', type: 'select', label: 'Sign $s$', value: TOUR[0][2], options: [{ value: 1, label: '+1' }, { value: -1, label: '-1' }] },
      { key: 'grains', label: 'Grains of sand', min: GRAINS_MIN, max: GRAINS_MAX, step: 5000, value: 80000, format: function (v) { return Math.round(v / 1000) + ',000'; } },
      { key: 'tour', type: 'toggle', label: 'Tour the modes', value: true, drives: ['n', 'm', 's'] }
    ],
    actions: [{ key: 'scatter', label: 'Scatter the sand' }],
    poster: 1,

    create: function (stage) {
      var ctx = stage.canvas.getContext('2d');
      var p = stage.params;
      var i;

      /* ---------------------------------------------------------------- the grains */

      var gx = new Float32Array(GRAINS_MAX), gy = new Float32Array(GRAINS_MAX);
      var asleep = new Uint8Array(GRAINS_MAX);       // 1 once a grain has come to rest in the present mode
      var restOf = new Float32Array(GRAINS_MAX);     // resting threshold of each grain, as a fraction of the largest
      for (i = 0; i < GRAINS_MAX; i++) {
        // i * golden ratio mod 1 is evenly spread over [0, 1) for every prefix of the grains; cubing it
        // makes most thresholds small (a bright core to each line) and a few large (a sandy fringe)
        var q = (i * 0.6180339887498949) % 1;
        restOf[i] = REST_FLOOR + (1 - REST_FLOOR) * q * q * q;
      }
      var count = grainCount(p.grains);
      var awake = 0;                 // grains still moving
      var sumRest = 0, sumAwake = 0; // sums of |u| over the grains at rest and over those moving
      var seed = 0x2545f491;         // xorshift32 state; a fixed seed, so every visit plays the same

      function grainCount(v) { return U.clamp(Math.round(v), GRAINS_MIN, GRAINS_MAX); }
      function random() {            // uniform in [0, 1)
        seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
        return (seed >>> 0) / 4294967296;
      }

      /* ---------------------------------------------------------------- the mode */

      var n = 1, m = 1, s = 1;
      var flat = false;              // n = m with s = -1: u is zero everywhere
      var cosN = new Float32Array(TBL + 2), cosM = new Float32Array(TBL + 2);  // cos(n pi x), cos(m pi x) at x = i / TBL
      var stepGain = 0;              // k: the step is k |u| per 1/60 s
      var restScale = 0;             // the largest resting threshold in this mode
      var plateMean = 0;             // the mean of |u| over the whole plate
      var shakeLeft = 0;

      function uAt(x, y) {
        var f = x * TBL, j = f | 0;
        f -= j;
        var cnx = cosN[j] + f * (cosN[j + 1] - cosN[j]), cmx = cosM[j] + f * (cosM[j + 1] - cosM[j]);
        f = y * TBL; j = f | 0; f -= j;
        return cnx * (cosM[j] + f * (cosM[j + 1] - cosM[j])) + s * cmx * (cosN[j] + f * (cosN[j + 1] - cosN[j]));
      }

      /*
       * The mean of |u| over the plate. It is 8 / pi^2 when n = m. Modes that share a mean are first
       * brought to one representative, so that they also show the same digits:
       *   - exchanging n and m, or dividing them by a common factor, does not change the mean (in the
       *     second case the plate is tiled by mirror images of a smaller one);
       *   - when n + m is odd, the figure for s = -1 is the mirror image of the figure for s = +1;
       *   - when n and m are both odd and s = +1, u(x, y) is the mode ((m - n) / 2, (m + n) / 2) taken
       *     at (x + y, x - y): the same pattern turned through 45 degrees.
       * What is left is done by the midpoint rule on a 1024 x 1024 grid, of which half is enough
       * because |u| is the same at (x, y) and (1 - x, 1 - y); it is good to 3e-6.
       */
      var means = {};
      function meanOverPlate() {
        if (n === m) return 8 / (Math.PI * Math.PI);
        var a = n, b = m, t, sign = s;
        while (b) { t = a % b; a = b; b = t; }          // a = gcd(n, m)
        var lo = Math.min(n, m) / a, hi = Math.max(n, m) / a;
        if ((lo + hi) % 2) sign = 1;
        else if (sign > 0) { t = (hi - lo) / 2; hi = (hi + lo) / 2; lo = t; }
        var key = lo + ' ' + hi + ' ' + sign;
        if (means[key] == null) {
          var Q = 1024, cl = new Float64Array(Q), ch = new Float64Array(Q), sum = 0, A, B;
          for (a = 0; a < Q; a++) { cl[a] = Math.cos(lo * Math.PI * (a + 0.5) / Q); ch[a] = Math.cos(hi * Math.PI * (a + 0.5) / Q); }
          for (b = 0; b < Q / 2; b++) {
            A = ch[b]; B = sign * cl[b];
            for (a = 0; a < Q; a++) sum += Math.abs(cl[a] * A + ch[a] * B);
          }
          means[key] = sum / (Q * Q / 2);
        }
        return means[key];
      }

      function wakeAll() {
        asleep.fill(0);
        awake = count;
        sumRest = 0;
        sandStale = true;
      }

      function scatter() {
        for (var k = 0; k < count; k++) { gx[k] = random(); gy[k] = random(); }
        shakeLeft = 0;
        wakeAll();
      }

      /*
       * The opening figure, without the wait. Each grain slides straight down the slope of |u|, by a
       * few steps of Newton's method, to a level below its threshold: about where it would have come
       * to rest had it walked there by the rule of the sand. Walked grains are found at a fraction of
       * their threshold that is spread much like r^0.4 with r uniform in [0, 1], so that is the level.
       */
      function settleAtOnce() {
        var sinN = new Float32Array(TBL + 2), sinM = new Float32Array(TBL + 2);
        var pn = Math.PI * n, pm = Math.PI * m, k, it, j, f, x, y, u, a, ux, uy, g2, d, far, rest, level;
        var cnx, cmx, cny, cmy, snx, smx, sny, smy;
        for (k = 0; k <= TBL + 1; k++) { sinN[k] = Math.sin(pn * k / TBL); sinM[k] = Math.sin(pm * k / TBL); }
        var reach = 0.25 / Math.max(n, m);      // the longest single step: about half the way from a crest of |u| to a nodal line
        for (k = 0; k < count; k++) {
          x = gx[k]; y = gy[k];
          rest = 0.99 * restScale * restOf[k];       // a hair inside the threshold: positions are stored rounded
          level = 0.98 * rest * Math.pow(random(), 0.4);
          for (it = 0; it < 24; it++) {              // one to three steps as a rule, seldom more than five
            f = x * TBL; j = f | 0; f -= j;
            cnx = cosN[j] + f * (cosN[j + 1] - cosN[j]); cmx = cosM[j] + f * (cosM[j + 1] - cosM[j]);
            snx = sinN[j] + f * (sinN[j + 1] - sinN[j]); smx = sinM[j] + f * (sinM[j + 1] - sinM[j]);
            f = y * TBL; j = f | 0; f -= j;
            cny = cosN[j] + f * (cosN[j + 1] - cosN[j]); cmy = cosM[j] + f * (cosM[j + 1] - cosM[j]);
            sny = sinN[j] + f * (sinN[j + 1] - sinN[j]); smy = sinM[j] + f * (sinM[j + 1] - sinM[j]);
            u = cnx * cmy + s * cmx * cny;
            a = u < 0 ? -u : u;
            if (a <= rest) break;
            ux = -pn * snx * cmy - s * pm * smx * cny;
            uy = -pm * cnx * smy - s * pn * cmx * sny;
            g2 = ux * ux + uy * uy;
            d = (a - level) / (g2 + 1e-9);      // Newton: this far down the gradient, |u| is at the level
            far = d * Math.sqrt(g2);
            if (far > reach) d *= reach / far;
            if (u < 0) d = -d;
            x -= d * ux; y -= d * uy;
            if (x < 0) x = -x; else if (x > 1) x = 2 - x;
            if (y < 0) y = -y; else if (y > 1) y = 2 - y;
          }
          gx[k] = x; gy[k] = y;
        }
      }

      function setMode(nn, mm, ss, shake) {
        n = nn; m = mm; s = ss;
        flat = n === m && s < 0;
        for (var k = 0; k <= TBL + 1; k++) { cosN[k] = Math.cos(n * Math.PI * k / TBL); cosM[k] = Math.cos(m * Math.PI * k / TBL); }
        // rms(u) is 1 when n = m and 1 / sqrt 2 otherwise, and rms |grad u| = pi sqrt(n^2 + m^2) rms(u)
        var G = Math.PI * Math.sqrt(n * n + m * m) * (n === m ? 1 : Math.SQRT1_2);
        // a low mode has further to go, measured in widths of a line of sand, so it steps a little
        // harder; every figure then takes the same two or three seconds to form
        stepGain = KAPPA * Math.sqrt(Math.max(0.5, 1 + Math.log(G_REF / G) / E_FOLDS)) / G;
        restScale = REST * G / G_REF;         // lines of sand as wide on the plate in every mode
        plateMean = flat ? 0 : meanOverPlate();
        if (flat) scatter();                  // nothing will move: lay the sand out evenly
        else { shakeLeft = shake ? SHAKE_TIME : 0; wakeAll(); }
        guideStale = true;
      }

      /* ---------------------------------------------------------------- layout and buffers */

      var S = 0, x0 = 0, y0 = 0;     // the plate on the board: side and top left corner, in CSS pixels
      var size = 14, pad = 12, labelMode = 'stack';
      var R = 0, stride = 0;         // the sand buffer is (R + 2) pixels square: the plate plus a border of one
      var sandCanvas = document.createElement('canvas'), sandCtx = sandCanvas.getContext('2d');
      var img = null, frame32 = null;   // what is drawn: the sand at rest plus the grains in motion
      var rest32 = null;             // the sand at rest alone, over the guide; it changes only when a grain comes to rest
      var guide32 = null;            // the exact nodal curves, faint: where the sand is heading
      var colC = null, colS = null;  // scratch for drawing the guide: cosines and sines at pixel centres along one side
      var grainW = 200;              // opacity one grain adds to a pixel, 0..255
      var sandStale = true;          // the buffers no longer match the grains: rebuild them
      var sandDirty = true;          // frame32 has changed since it was last put on sandCanvas
      var guideStale = true;         // the mode or the buffer has changed since the guide was drawn

      function measure(parts) { return MM.label(ctx, 0, 0, parts, { size: size, alpha: 0 }); }

      function layout() {
        var w = stage.width, h = stage.height, least = Math.min(w, h);
        size = U.clamp(least * 0.034, 13, 19);
        pad = Math.max(12, least * 0.03);
        var margin = Math.max(26, least * 0.075), gap = Math.max(8, size * 0.6), line = size * 1.35;
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        var block = Math.max(measure(['m', 'math', ' = 9', 'mono']), measure(['s', 'math', ' = +1', 'mono']));
        var row = measure(['n', 'math', ' = 9   ', 'mono', 'm', 'math', ' = 9   ', 'mono', 's', 'math', ' = +1', 'mono']);
        ctx.restore();
        var cap = least - 2 * margin;         // the plate never fills the board
        // Either the label is stacked in the top left corner with the plate centred beside it ...
        var beside = Math.min(cap, w - 2 * (pad + block + gap));
        // ... or the plate hangs below the label, which is on one line if that fits beside the button.
        var inRow = row <= w - pad - CORNER;
        var band = pad + size * 1.25 + gap + (inRow ? 0 : 2 * line);
        var foot = Math.max(margin, 12 + size * 1.9);   // room below for a line of text (see the note in draw)
        var under = Math.min(cap, h - band - foot);
        if (band < CORNER && (w + under) / 2 > w - CORNER) {
          band = CORNER;                      // a plate this wide would reach under the button: start below it
          under = Math.min(cap, h - band - foot);
        }
        if (beside >= 0.93 * under) { labelMode = 'stack'; S = beside; band = 0; }
        else { labelMode = inRow ? 'row' : 'stack'; S = under; }
        S = Math.max(40, Math.floor(S));
        x0 = Math.round((w - S) / 2);
        y0 = Math.round(Math.max(band, (h - S) / 2));

        var side = Math.max(48, Math.min(BUFFER_MAX, Math.round(S * Math.min(stage.dpr, 2))));
        if (side !== R) {
          R = side;
          stride = R + 2;
          sandCanvas.width = sandCanvas.height = stride;
          img = sandCtx.createImageData(stride, stride);
          frame32 = new Uint32Array(img.data.buffer);
          rest32 = new Uint32Array(stride * stride);
          guide32 = new Uint32Array(stride * stride);
          colC = new Float32Array(2 * stride);
          colS = new Float32Array(2 * stride);
          // the same sand looks the same on a small plate as on a large one: a pixel of a small plate holds more of it
          grainW = Math.round(U.clamp(200 * (R / 760) * (R / 760), 2, 255));
          sandStale = true;
          guideStale = true;
        }
      }

      /*
       * The exact figure: the curve u = 0 as a faint hairline, drawn where the sand will lie.
       * To first order a point is |u| / |grad u| away from the curve, which is exact enough for a
       * hairline; where two nodal lines cross, u and its slope both vanish and the lines simply meet.
       */
      function buildGuide() {
        guideStale = false;
        guide32.fill(0);
        if (flat) return;
        var a, b, k, x, u, ux, uy, g2, d, cny, cmy, sny, smy, row;
        var pn = Math.PI * n, pm = Math.PI * m;
        for (a = 1; a <= R; a++) {
          x = (a - 0.5) / R;
          colC[2 * a] = Math.cos(pn * x); colC[2 * a + 1] = Math.cos(pm * x);
          colS[2 * a] = Math.sin(pn * x); colS[2 * a + 1] = Math.sin(pm * x);
        }
        var near = (pn + pm) * Math.SQRT2 / R;   // |grad u| <= sqrt 2 pi (n + m), so within a pixel of the curve |u| is below this
        for (b = 1; b <= R; b++) {
          k = 2 * (R + 1 - b);                    // the row at height y = 1 - (b - 0.5) / R
          cny = colC[k]; cmy = colC[k + 1]; sny = colS[k]; smy = colS[k + 1];
          row = b * stride;
          for (a = 1; a <= R; a++) {
            u = colC[2 * a] * cmy + s * colC[2 * a + 1] * cny;
            if (u > near || u < -near) continue;
            ux = pn * colS[2 * a] * cmy + s * pm * colS[2 * a + 1] * cny;    // minus du/dx; only its square is used
            uy = pm * colC[2 * a] * smy + s * pn * colC[2 * a + 1] * sny;    // minus du/dy
            g2 = ux * ux + uy * uy;
            d = g2 > 1e-9 ? Math.abs(u) * R / Math.sqrt(g2) : 0;             // distance to the curve, in pixels
            if (d < 1) guide32[row + a] = (((1 - d) * GUIDE + 0.5) << 24) | COL_REST;
          }
        }
      }

      /* ---------------------------------------------------------------- stepping and splatting */

      // Add opacity a to pixel k of a buffer, the way overlapping chalk marks add: 1 - (1 - a)(1 - b).
      function add(buf, k, a) {
        a = (a + 0.5) | 0;
        if (a <= 0) return;
        var al = buf[k] >>> 24;
        al += a - ((al * a) >> 8);
        buf[k] = ((al > 255 ? 255 : al) << 24) | COL_REST;
      }
      // A grain at rest: a soft dot spread over the four pixels around it.
      function splatRest(buf, x, y) {
        var fx = x * R + 0.5, fy = (1 - y) * R + 0.5;
        var i0 = fx | 0, j0 = fy | 0, ax = fx - i0, ay = fy - j0, k = j0 * stride + i0;
        add(buf, k, grainW * (1 - ax) * (1 - ay));
        add(buf, k + 1, grainW * ax * (1 - ay));
        add(buf, k + stride, grainW * (1 - ax) * ay);
        add(buf, k + stride + 1, grainW * ax * ay);
      }

      /*
       * One pass over the grains. With dt > 0 the moving grains take a step; with dt = 0 nothing moves.
       * Either way grains that sit below their threshold are put to rest, and (unless quiet) the
       * buffers are brought up to date. full: rebuild the layer of resting sand from scratch.
       */
      function pass(dt, full, quiet) {
        if (dt > MAX_DT) dt = MAX_DT;
        var move = dt > 0, k, j, f, x, y, a, v, al, cnx, cmx, cny, cmy;
        var gain = stepGain * Math.sqrt(dt * 60);   // a random walk: over a longer frame the step grows as the square root of the time
        var perPixel = stepGain * R;       // the longest step at 60 Hz, in buffer pixels per unit of |u|: sets the colour of a moving grain
        var shake = 0;
        var shaking = shakeLeft > 0;       // nothing comes to rest while the plate is being shaken
        if (move && shaking) {
          // variance rate 2 SHAKE^2 (time left) / T^2: over the whole shake a grain is displaced by SHAKE rms per axis
          var before = shakeLeft, after = Math.max(0, before - dt);
          shake = SHAKE * Math.sqrt(5 * (before * before - after * after)) / SHAKE_TIME;   // a coordinate of e has mean square 1/5
          shakeLeft = after;
        }
        if (full) {
          if (guideStale) buildGuide();
          rest32.set(guide32);
          sumRest = 0;
          awake = 0;
          for (k = 0; k < count; k++) {
            if (asleep[k]) { sumRest += Math.abs(uAt(gx[k], gy[k])); splatRest(rest32, gx[k], gy[k]); }
            else awake++;
          }
        } else if (awake === 0) {
          return;                          // the whole plate is at rest: nothing to do
        }
        if (!quiet) frame32.set(rest32);
        var rnd = seed, W = grainW, limit = restScale, total = 0;
        for (k = 0; k < count; k++) {
          if (asleep[k]) continue;
          x = gx[k]; y = gy[k];
          // u at the grain, from the cosine tables
          f = x * TBL; j = f | 0; f -= j;
          cnx = cosN[j] + f * (cosN[j + 1] - cosN[j]); cmx = cosM[j] + f * (cosM[j + 1] - cosM[j]);
          f = y * TBL; j = f | 0; f -= j;
          cny = cosN[j] + f * (cosN[j + 1] - cosN[j]); cmy = cosM[j] + f * (cosM[j + 1] - cosM[j]);
          a = cnx * cmy + s * cmx * cny;
          if (a < 0) a = -a;
          if (a <= limit * restOf[k] && !shaking) {
            // quiet enough for this grain: it stays here until the mode changes
            asleep[k] = 1;
            awake--;
            sumRest += a;
            if (!quiet) { splatRest(rest32, x, y); splatRest(frame32, x, y); }
            continue;
          }
          total += a;
          if (move) {
            v = a * gain + shake;
            rnd ^= rnd << 13; rnd ^= rnd >>> 17; rnd ^= rnd << 5;
            j = rnd >>> (32 - KICK_BITS);
            x += v * kickX[j];
            y += v * kickY[j];
            // Reflect at the edges. v is at most 0.93 (|u| <= 2, k <= 0.172, dt <= MAX_DT, plus the
            // shake), so one reflection brings the grain back; the last two lines are a guard only.
            if (x < 0) x = -x; else if (x > 1) x = 2 - x;
            if (y < 0) y = -y; else if (y > 1) y = 2 - y;
            if (!(x >= 0 && x <= 1)) x = 0.5;
            if (!(y >= 0 && y <= 1)) y = 0.5;
            gx[k] = x; gy[k] = y;
          }
          if (!quiet) {
            // a grain in motion: one pixel, yellower the harder the plate shakes it
            j = (((1 - y) * R + 1) | 0) * stride + ((x * R + 1) | 0);
            al = frame32[j] >>> 24;
            al += W - ((al * W) >> 8);
            v = a * perPixel;
            frame32[j] = ((al > 255 ? 255 : al) << 24) | (v < 1 ? COL_REST : v < 5 ? COL_SLOW : COL_FAST);
          }
        }
        seed = rnd;
        sumAwake = total;
        if (!quiet) sandDirty = true;
      }

      /* ---------------------------------------------------------------- the tour */

      var tourAt = 0, hold = FIRST_HOLD;

      function showTourMode() {
        var t = TOUR[tourAt];
        stage.setParam('n', t[0]);
        stage.setParam('m', t[1]);
        stage.setParam('s', t[2]);
        setMode(t[0], t[1], t[2], true);
      }

      /* ---------------------------------------------------------------- drawing */

      function draw() {
        var w = stage.width, h = stage.height, dpr = stage.dpr;
        if (sandDirty) { sandCtx.putImageData(img, 0, 0); sandDirty = false; }

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        // the plate, the sand on it, and its edge
        ctx.fillStyle = P.boardLift;
        ctx.fillRect(x0, y0, S, S);
        var px = S / R;
        ctx.drawImage(sandCanvas, x0 - px, y0 - px, S + 2 * px, S + 2 * px);
        ctx.strokeStyle = U.rgba(P.chalk, 0.3);
        ctx.lineWidth = 1;
        ctx.strokeRect(x0 - 0.5, y0 - 0.5, S + 1, S + 1);

        // the mode
        var sign = s > 0 ? '+1' : '-1', line = size * 1.35, y = pad + size;
        if (labelMode === 'stack') {
          MM.label(ctx, pad, y, ['n', 'math', ' = ' + n, 'mono'], { size: size });
          MM.label(ctx, pad, y + line, ['m', 'math', ' = ' + m, 'mono'], { size: size });
          MM.label(ctx, pad, y + 2 * line, ['s', 'math', ' = ' + sign, 'mono'], { size: size, color: P.dim });
        } else {
          var used = MM.label(ctx, pad, y, ['n', 'math', ' = ' + n + '   ', 'mono', 'm', 'math', ' = ' + m + '   ', 'mono'], { size: size });
          MM.label(ctx, pad + used, y, ['s', 'math', ' = ' + sign, 'mono'], { size: size, color: P.dim });
        }
        if (flat) {
          // no figure: say why, under the plate
          var note = ['The two terms cancel: ', 'italic', 'u', 'math', ' = 0 everywhere.', 'italic'];
          var small = size * 0.95, room = w - 2 * pad;
          if (MM.label(ctx, 0, 0, note, { size: small, alpha: 0 }) > room) note = ['u', 'math', ' = 0 everywhere', 'italic'];
          var below = h - (y0 + S);
          MM.label(ctx, w / 2, Math.min(h - 12 - small * 0.25, y0 + S + below / 2 + small * 0.35), note, { size: small, color: P.dim, align: 'center' });
        }
      }

      function report() {
        if (flat) {
          stage.readout('With $n = m$ and $s = -1$ the two terms cancel. Nothing moves and no figure forms.');
        } else {
          stage.readout('Mean of $|u|$ under the sand: ' + ((sumRest + sumAwake) / count).toFixed(3) + '. Over the whole plate: ' + plateMean.toFixed(3) + '.');
        }
      }

      /* ---------------------------------------------------------------- start: a settled figure */

      layout();
      if (p.tour) {
        showTourMode();
      } else {
        setMode(U.clamp(Math.round(p.n), 1, MODE_MAX), U.clamp(Math.round(p.m), 1, MODE_MAX), p.s < 0 ? -1 : 1, false);
      }
      if (!flat) {
        // A rehearsal: a thousand grains, one shake and a few steps. Its only purpose is that the
        // stepping code has already run, and the browser has compiled it, when the first figure breaks
        // up; without it that first change of mode stutters. It leaves no trace: the sand is strewn
        // afresh just below, and the first frame rebuilds the buffers.
        var all = count;
        count = 1000;
        scatter();
        shakeLeft = SHAKE_TIME;
        for (i = 0; i < 8; i++) pass(0.05, i === 0, false);
        count = all;
      }
      scatter();                     // strew the sand evenly,
      if (!flat) settleAtOnce();     // and put it on the figure before the first frame is drawn

      return {
        frame: function (t, dt) {
          if (dt > 0) {
            if (p.tour) {
              hold -= dt;
              if (hold <= 0) {
                tourAt = (tourAt + 1) % TOUR.length;
                hold = HOLD;
                showTourMode();
              }
            }
            pass(dt, sandStale, false);
            sandStale = false;
          } else if (sandStale) {
            pass(0, true, false);
            sandStale = false;
          }
          draw();
          report();
        },

        resize: function () { layout(); },

        param: function (key, value) {
          if (key === 'n' || key === 'm' || key === 's') {
            stage.setParam('tour', false);   // the viewer chose a mode
            setMode(U.clamp(Math.round(p.n), 1, MODE_MAX), U.clamp(Math.round(p.m), 1, MODE_MAX), p.s < 0 ? -1 : 1, true);
          } else if (key === 'grains') {
            var want = grainCount(value), k;
            for (k = count; k < want; k++) { gx[k] = random(); gy[k] = random(); asleep[k] = 0; }   // new sand, strewn evenly
            count = want;
            sandStale = true;
          } else if (key === 'tour' && value) {
            hold = Math.min(hold, 1.2);      // move on soon
          }
        },

        action: function (key) {
          if (key === 'scatter') {
            scatter();
            if (hold < HOLD) hold = HOLD;    // time for the figure to form again
          }
        },

        destroy: function () {
          sandCanvas.width = sandCanvas.height = 0;
          img = frame32 = rest32 = guide32 = colC = colS = null;
        }
      };
    }
  });
})();
