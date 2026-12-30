/*
 * Plate: the Lorenz attractor.
 *
 *     x' = sigma (y - x),     y' = x (rho - z) - y,     z' = x y - beta z
 *
 * Lorenz's three-variable model of a layer of fluid heated from below (1963): x is the rate at
 * which the fluid turns over, y the temperature difference between the rising and the sinking
 * fluid, z the distortion of the vertical temperature profile. sigma = 10 and beta = 8/3 are
 * fixed. rho, the Rayleigh number in units of the value at which convection starts, is on a slider.
 *
 * THE MATHEMATICS
 *
 * Volume. The divergence of the vector field is -(sigma + 1 + beta) = -13.67 at every point, so
 * the flow shrinks every volume by the factor e^(-13.67 t). Whatever the trajectories settle on
 * has zero volume.
 *
 * Boundedness. With W = x^2 + y^2 + (z - rho - sigma)^2,
 *     W' = -2 sigma x^2 - 2 y^2 - 2 beta z^2 + 2 beta (rho + sigma) z,
 * which is negative outside an ellipsoid; every trajectory ends up inside the ball of radius
 * beta (rho + sigma) / (2 sqrt(beta - 1)) about (0, 0, rho + sigma) and never leaves it.
 *
 * Symmetry. (x, y, z) -> (-x, -y, z) takes trajectories to trajectories.
 *
 * Fixed points. The origin, for every rho. For rho > 1 also
 *     C+- = (+-a, +-a, rho - 1),     a = sqrt(beta (rho - 1)).
 *
 *   rho <= 1.  V = x^2 / sigma + y^2 + z^2 has V' = -2 x^2 + 2 (1 + rho) x y - 2 y^2 - 2 beta z^2,
 *     negative away from the origin when rho < 1, and at rho = 1 zero only on the line x = y, z = 0,
 *     which contains no trajectory but the origin. Every trajectory falls into the origin.
 *
 *   1 < rho < rho_H = sigma (sigma + beta + 3) / (sigma - beta - 1) = 470/19 = 24.7368.
 *     The origin is a saddle. At C+- the linearisation has the characteristic polynomial
 *         s^3 + (sigma + beta + 1) s^2 + beta (sigma + rho) s + 2 sigma beta (rho - 1),
 *     whose roots all have negative real part exactly when rho < rho_H (Routh-Hurwitz): both are
 *     stable. Up to rho = 13.926 every trajectory off the stable manifold of the origin goes
 *     straight to one of them. At 13.926 the unstable manifold of the origin returns to the origin
 *     (a homoclinic orbit), and beyond it there are trajectories that wander chaotically between
 *     the two before one captures them (transient chaos). Just above 13.926 they are rare, later
 *     they are the rule: the median wait, measured here over 200 random starts, is 22 time units
 *     at rho = 20, 55 at 22, 157 at 23 and 508 at 23.5. From rho = 24.058 some never are
 *     captured: a chaotic attractor coexists with the two stable points.
 *
 *   rho > rho_H.  A pair of complex eigenvalues at C+- crosses the imaginary axis (a subcritical
 *     Hopf bifurcation): all three fixed points are unstable and nothing can come to rest. At
 *     rho = 28 the trajectories settle on the butterfly, a strange attractor (that it is one was
 *     proved by W. Tucker in 1999).
 *
 * Sensitive dependence. On the attractor two trajectories that start a distance d apart separate,
 * on average, like d e^(lambda t) until they are as far apart as the attractor allows. lambda is
 * the largest Lyapunov exponent, 0.9055 at rho = 28. A start ten times closer therefore buys only
 * ln 10 / lambda = 2.54 time units before the two part.
 *
 * WHAT IS DRAWN
 *
 * Every trajectory is integrated with the classical Runge-Kutta method at the fixed step
 * H = 0.005. A frame of dt seconds owes speed * dt time units; whole steps are taken and the
 * remainder is carried over, so the model does not care about the frame rate. Positions are
 * drawn between the last two steps.
 *
 * - A swarm of 128 tracers (a small board draws fewer of them, down to 48), each with a tail 1.6
 *   time units long, coloured along the chalk ramp by speed and dimmed with distance from the
 *   viewer. A tail is drawn as a smooth curve through its samples, one device pixel wide. A tracer
 *   that comes to rest (in practice only where a fixed point is stable) fades and is dropped at a
 *   random point of the frame. Short tails were chosen over one long ribbon because they stay
 *   true while rho is being moved: every piece of every tail is a piece of a trajectory.
 * - A pair of tracers, A (blue) and B (orange), released a chosen distance apart along x. They
 *   are drawn additively, so they show white for as long as they coincide on the board. Their
 *   distance in (x, y, z) is plotted on a logarithmic scale against the time since release,
 *   beside the dashed line d e^(lambda(rho) t) when rho > rho_H. lambda(rho) comes from the table
 *   LYAP below, measured with this integrator's scheme; the legend gives it to one decimal. Once
 *   the two have gone their own ways for 10 time units (or have come to rest, or the graph is
 *   full) a new pair is released.
 * - The fixed points: a filled dot where stable, a ring where unstable.
 * - The heading: rho, the two of the values 1, 13.93, 24.06 and 24.74 it lies between, and what
 *   there is between them: "the origin attracts everything", "two stable fixed points", the
 *   same "and transient chaos", "and a chaotic attractor", "all three fixed points unstable".
 * - The view turns about the z axis, slowly while the two wings face the viewer and faster while
 *   they are seen edge on, and can be dragged. The picture is fitted to a frame shaped like the
 *   attractor and scaled with rho, so it stays in view along the whole slider; when rho is
 *   lowered the frame waits for the tracers to come in.
 * - For a viewer who asked for reduced motion the still is the run 17 seconds on, when the first
 *   pair has just parted; create() goes there without drawing.
 * - When rho is moved while time stands still (the plate is paused, or showing that still), the
 *   run is started afresh at the new rho. Tails drawn at one rho under a heading that names
 *   another would be a false picture; and the frame, fitted to the new rho, would not hold them.
 *
 * CHECKED NUMERICALLY (out/lorenz/verify.js, regimes.js, horizon.js, lyap-table.js; the first
 * four checks below are repeated by plate-integrator.js with the text of stepAll() from this file)
 *
 * - C+- satisfy the equations to rounding error (largest residual 1.42e-14, for rho up to 40).
 * - The real part of the complex pair at C+- changes sign at rho = 24.736842; at rho = 28 the
 *   eigenvalues there are 0.0940 +- 10.1945 i and -13.8546.
 * - rho = 10: of 200 random starts 96 end on C+ and 104 on C-, all within 3.4e-14 after 200 units.
 * - rho = 28: over 10^6 steps |x| < 19.5, |y| < 27.0, 1.3 < z < 47.7, and the distance from
 *   (0, 0, 38) stays below 37.0 (the bound above is 39.25).
 * - Largest Lyapunov exponent at rho = 28 by Benettin's method: 0.9057 over 20000 time units
 *   (0.9054 with H = 0.01 over 40000). Volume contraction measured: -13.6663 against -13.6667.
 * - The same exponent from the tangent flow under this scheme, over 10^6 time units or more at
 *   each rho (out/fix/lorenz/num/lyap.c): the table LYAP; 0.9055 at rho = 28 (0.9054 at half the
 *   step); 0.8494 at 25.9, 0.9491 at 29.9, 1.0486 at 34.9; 1.0503 at 35.0 (ten runs of 2 10^6
 *   time units, each above 1.05; standard error of their mean 0.00003).
 * - 2000 pairs released 10^-6 apart reach separation 1 after 14.5 time units on average (s.d.
 *   1.9; a second sample of 2000 gave 14.4). Each factor of ten in the initial distance, from
 *   10^-2 down to 10^-10, changes that by between 2.45 and 2.57 time units.
 * - The unstable manifold of the origin returns to the origin at rho = 13.92656, and stops
 *   ending on C+- between rho = 24.05789 and 24.05791 (out/fix/lorenz/num/thresholds.py).
 * - Random starts in the frame, followed with this scheme (out/fix/lorenz/num/capture.c). Of 400,
 *   those that change sides more than once: none at rho = 13.9, 14 and 14.5, 2 at 15, 4 at 16,
 *   49 at 18, 122 at 20 (one of them 26 times); all 400 end on C+-. At rho = 24.0, of 100 starts
 *   12 go to C+- at once and 4 more by t = 200000, after thousands of changes of side; at 24.1,
 *   10 at once and none of the other 90 by t = 200000.
 */
(function () {
  'use strict';

  var U = MM.util, P = MM.palette, TAU = U.TAU;

  var SIGMA = 10, BETA = 8 / 3;
  var RHO_HOPF = SIGMA * (SIGMA + BETA + 3) / (SIGMA - BETA - 1);   // 470/19 = 24.7368...
  var RHO_HOM = 13.9266;    // the unstable manifold of the origin returns to the origin; above it, transient chaos
  var RHO_A = 24.058;       // above it some trajectories wander for ever: a chaotic attractor beside C+-
  var H = 0.005;            // the fixed RK4 step, in units of model time

  // The five ranges of rho that the heading tells apart: what stands before and after
  // "rho = ...", and the words. The bounds are 1, RHO_HOM, RHO_A and RHO_HOPF to two decimals.
  // rho moves in steps of 0.1, so it never falls between a bound and its rounded value.
  var HEAD_BEFORE = ['', '1 < ', '13.93 < ', '24.06 < ', ''];
  var HEAD_AFTER = [' ≤ 1', ' < 13.93', ' < 24.06', ' < 24.74', ' > 24.74'];
  var HEAD_WORDS = ['the origin attracts everything', 'two stable fixed points', 'two stable fixed points and transient chaos',
                    'two stable fixed points and a chaotic attractor', 'all three fixed points unstable'];
  // The words in two halves, parted before "and", for a board too narrow for them in one line.
  var HEAD_HALVES = HEAD_WORDS.map(function (words) {
    var i = words.indexOf(' and ');
    return i < 0 ? [words, ''] : [words.slice(0, i), words.slice(i + 1)];
  });

  // Largest Lyapunov exponent for rho = 24, 25, ..., 40, measured with this integrator's scheme
  // (the tangent flow, over 10^6 time units or more for each; standard error 0.0003 or less; see
  // out/fix/lorenz/num/lyap.c). It is used only above rho_H = 24.74: the entry for 24 is the
  // straight continuation that gives the measured 0.812 at 24.8 and 0.816 at 24.9. Between the
  // entries the straight line is within 0.0006 of long runs at 24.8, 24.9, 25.9, 28.4, 29.9 and
  // 34.9, and within the noise (0.0014 at most) of a run of 10^5 time units at every step of the
  // slider. The board shows one decimal: the exponent passes 0.85, 0.95 and 1.05 between 25.9 and
  // 26.0 (0.8494, 0.8523), 29.9 and 30.0 (0.9491, 0.9513), 34.9 and 35.0 (1.0486, 1.0503), and so
  // does the table.
  var LYAP = [0.7800, 0.8197, 0.8523, 0.8806, 0.9055, 0.9291, 0.9513, 0.9728, 0.9932, 1.0127, 1.0318, 1.0503, 1.0688, 1.0871, 1.1050, 1.1224, 1.1397];
  function lyapunov(rho) {
    var x = U.clamp(rho - 24, 0, 16), i = Math.min(15, Math.floor(x));
    return U.lerp(LYAP[i], LYAP[i + 1], x - i);
  }

  var N_SWARM = 128;        // tracers that show the flow (only a large board draws them all)
  var STRIDE = 2;           // tails keep every 2nd step, a sample every 0.01 time units
  var S_LEN = 160;          // a swarm tail: 160 samples, 1.6 time units
  var P_LEN = 300;          // a tail of the pair: 300 samples, 3 time units
  var CHUNK = 8;            // samples of a swarm tail drawn in one style
  var P_CHUNK = 6;          // and of a tail of the pair
  var NC = 24, NA = 8;      // colours along the chalk ramp, and levels of brightness

  // The frame that the picture is fitted into is a surface of revolution about the z axis, the
  // shape of a bulb: [height / FRAME_Z, radius] in units of m = max(rho, RHO_SMALL). It holds
  // the attractor for every rho above 24.74 (see out/lorenz/profile.js) and the release region below.
  var FRAME_R = 1.16, FRAME_Z = 1.76, RHO_SMALL = 7, FLOOR_R = 0.55;
  var BULB = [[0, FLOOR_R * 1.14], [0.1, 0.64], [0.2, 0.86], [0.3, 1.0], [0.4, 1.09], [0.5, 1.14], [0.6, 1.16], [0.7, 1.16], [0.8, 1.11], [0.9, 1.01], [1, 0.8]];
  var RIM = 24, RIM_COS = [], RIM_SIN = [];
  (function () { for (var i = 0; i < RIM; i++) { RIM_COS.push(Math.cos(TAU * i / RIM)); RIM_SIN.push(Math.sin(TAU * i / RIM)); } })();
  var CAM_DIST = 4.5;       // camera distance, in radii of the frame
  var EL0 = 0.26;           // the resting tilt of the camera above the floor, radians
  var AZ_FACE = Math.PI / 4;     // the azimuth from which the two wings are seen side by side
  var SPIN = 0.1;           // the turning rate of the view, radians per second, before the modulation below

  var GRAPH_STRIDE = 10;    // the separation is recorded every 10 steps
  var GRAPH_MAX = 1100;     // room for 55 time units; the longest time axis is 45
  var PARTED = 10;          // time units for which a pair is kept after its two tracers have gone their own ways
  var STILL = 17;           // seconds into the run at which the first pair, 10^-6 apart at the start, has just parted

  MM.register({
    id: 'lorenz',
    title: 'Lorenz attractor',
    field: 'Chaos',
    tex: '\\begin{aligned} \\dot x &= \\sigma (y - x) \\\\ \\dot y &= x (\\rho - z) - y \\\\ \\dot z &= x y - \\beta z \\end{aligned}',
    plain: 'x′ = σ(y − x),  y′ = x(ρ − z) − y,  z′ = xy − βz',
    blurb: 'Lorenz\'s 1963 model of convection, with $\\sigma = 10$ and $\\beta = 8/3$. At $\\rho = 28$ a typical trajectory never settles and never repeats; it winds round two unstable fixed points, attracted to a set of zero volume. There the bright pair starts a hair apart and separates like $e^{0.9t}$ on average: ten times closer buys only 2.5 time units.',
    hint: 'Drag the board to turn the view.',
    params: [
      { key: 'rho', label: 'Rayleigh number $\\rho$', min: 0, max: 40, step: 0.1, value: 28, format: function (v) { return v.toFixed(1); } },
      { key: 'speed', label: 'Time units per second', min: 0.2, max: 3, step: 0.1, value: 1, format: function (v) { return v.toFixed(1); } },
      { key: 'gap', label: 'Initial separation', min: -10, max: -2, step: 1, value: -6, format: function (v) { return '$\\mathtt{10^{' + Math.round(v) + '}}$'; } },
      { key: 'spin', type: 'toggle', label: 'Turn the view', value: true }
    ],
    actions: [{ key: 'release', label: 'Release a new pair' }],
    poster: 0,                // under reduced motion create() itself runs on to the moment of the still (see the end of create)
    interactive: true,

    create: function (stage) {
      var ctx = stage.canvas.getContext('2d');
      var rand = U.rng(8);

      /* ------------------------------------------------------------ state */

      var NT = N_SWARM + 2, IA = N_SWARM, IB = N_SWARM + 1;
      var pos = new Float64Array(3 * NT);      // the tracers now
      var prev = new Float64Array(3 * NT);     // and one step ago (they are drawn in between)
      var fade = new Float32Array(NT);         // 0..1, how visible
      var dying = new Uint8Array(N_SWARM);
      var idle = new Float32Array(NT);         // model time spent at rest
      var tail = new Float32Array(N_SWARM * S_LEN * 3);     // rings of samples, newest at tailHead
      var tailHue = new Uint8Array(N_SWARM * S_LEN);
      var tailCount = new Uint16Array(N_SWARM);
      var tailHead = 0;
      var pTail = new Float32Array(2 * P_LEN * 3);
      var pCount = new Uint16Array(2);
      var pHead = 0;
      var steps = 0;          // RK4 steps taken
      var acc = 0;            // model time owed, less than one step
      var reachRing = new Float32Array(S_LEN);    // how far out the tracers were at each sample, in units of the frame
      var reach = 0;                              // and the most over the brighter part of the tails

      // the pair
      var pairT = 0;          // model time since release
      var gapExp = Math.round(stage.params.gap);
      var gap = Math.pow(10, gapExp);
      var tAxis = 30;         // length of the graph's time axis
      var sep = gap;
      var tParted = -1;
      var pairDying = false, reseedA = false;
      var gLog = new Float32Array(GRAPH_MAX), gN = 0;
      var ghLog = new Float32Array(GRAPH_MAX), ghN = 0, ghAlpha = 0, ghAxis = 30, ghExp = -6;

      // the view
      var az = AZ_FACE - 0.25, el = EL0;
      var spinVel = 0.35 * SPIN, spinDir = 1;
      var dragging = false, lastX = 0, lastY = 0, dragTurn = 0, dragVel = 0;
      var rho = stage.params.rho;
      var mBase = Math.max(rho, RHO_SMALL);    // the size of the frame for this rho ...
      var mTarget = mBase;                     // ... or more, while the tracers are still coming in from a larger one
      var mView = mTarget;
      var rhoMoved = false;                    // rho was changed and no time has passed since (see frame())

      // fixed points
      var fpA = 0, fpZ = 0, hasC = false, stableC = false, stableO = true;
      var rCap2 = 0, vStuck2 = 0, vRef = 1;

      function setRho(value) {
        rho = Math.round(value * 10) / 10;      // a step of the slider: exactly the value the heading prints
        mBase = Math.max(rho, RHO_SMALL);
        mTarget = Math.max(mBase, reach / 1.12);
        hasC = rho > 1;
        fpA = hasC ? Math.sqrt(BETA * (rho - 1)) : 0;
        fpZ = hasC ? rho - 1 : 0;
        stableC = hasC && rho < RHO_HOPF;
        stableO = rho <= 1;
        var rh = FRAME_R * mBase;
        rCap2 = Math.pow(0.035 * rh, 2);      // "beside a fixed point": within this distance
        vStuck2 = Math.pow(0.03 * rh, 2);     // "barely moving": slower than this
        vRef = 10.5 * mBase;                  // the speed that takes the far end of the colour ramp
      }

      function setGap() {
        gapExp = Math.round(stage.params.gap);
        gap = Math.pow(10, gapExp);
        // room for a slow pair and its time after parting: at rho = 28 the two are 10 apart after
        // about ln(10 / gap) / 0.9 time units. 25 time units for 10^-2, 35 for 10^-6, 45 for 10^-10.
        tAxis = 5 * Math.ceil((1.15 * Math.log(10 / gap) / 0.9 + PARTED + 2) / 5);
      }

      /* ------------------------------------------------------------ dynamics */

      var HH = H / 2, H6 = H / 6;

      // One RK4 step for every tracer.
      function stepAll() {
        var j, o, x, y, z, X, Y, Z, a1, b1, c1, a2, b2, c2, a3, b3, c3, a4, b4, c4, r = rho;
        for (j = 0; j < NT; j++) {
          o = 3 * j;
          x = pos[o]; y = pos[o + 1]; z = pos[o + 2];
          prev[o] = x; prev[o + 1] = y; prev[o + 2] = z;
          a1 = SIGMA * (y - x); b1 = x * (r - z) - y; c1 = x * y - BETA * z;
          X = x + HH * a1; Y = y + HH * b1; Z = z + HH * c1;
          a2 = SIGMA * (Y - X); b2 = X * (r - Z) - Y; c2 = X * Y - BETA * Z;
          X = x + HH * a2; Y = y + HH * b2; Z = z + HH * c2;
          a3 = SIGMA * (Y - X); b3 = X * (r - Z) - Y; c3 = X * Y - BETA * Z;
          X = x + H * a3; Y = y + H * b3; Z = z + H * c3;
          a4 = SIGMA * (Y - X); b4 = X * (r - Z) - Y; c4 = X * Y - BETA * Z;
          pos[o] = x + H6 * (a1 + 2 * a2 + 2 * a3 + a4);
          pos[o + 1] = y + H6 * (b1 + 2 * b2 + 2 * b3 + b4);
          pos[o + 2] = z + H6 * (c1 + 2 * c2 + 2 * c3 + c4);
        }
        steps++;
      }

      // Has a tracer at (x, y, z) with squared speed v2 come to rest? Either it barely moves, or
      // it sits beside a stable fixed point.
      function atRest(x, y, z, v2) {
        var dx, dy, dz;
        if (v2 < vStuck2) return true;
        if (stableO) return x * x + y * y + z * z < rCap2;
        if (stableC) {
          dz = z - fpZ;
          if (x > 0) { dx = x - fpA; dy = y - fpA; } else { dx = x + fpA; dy = y + fpA; }
          return dx * dx + dy * dy + dz * dz < rCap2;
        }
        return false;
      }

      // After a step: add to the tails, time the tracers at rest, measure the pair.
      function record() {
        var j, o, q, x, y, z, vx, vy, vz, v2, c, dx, dy, dz, far = 0;
        if (steps % STRIDE === 0) {
          tailHead = (tailHead + 1) % S_LEN;
          pHead = (pHead + 1) % P_LEN;
          for (j = 0; j < NT; j++) {
            o = 3 * j;
            x = pos[o]; y = pos[o + 1]; z = pos[o + 2];
            c = Math.max((x * x + y * y) / (FRAME_R * FRAME_R), z * z / (FRAME_Z * FRAME_Z));
            if (c > far) far = c;
            vx = SIGMA * (y - x); vy = x * (rho - z) - y; vz = x * y - BETA * z;
            v2 = vx * vx + vy * vy + vz * vz;
            if (j < N_SWARM) {
              q = (j * S_LEN + tailHead) * 3;
              tail[q] = x; tail[q + 1] = y; tail[q + 2] = z;
              c = (Math.sqrt(v2) / vRef - 0.07) / 0.75;
              tailHue[j * S_LEN + tailHead] = c >= 1 ? NC - 1 : c <= 0 ? 0 : (c * NC) | 0;
              if (tailCount[j] < S_LEN) tailCount[j]++;
            } else {
              q = ((j - IA) * P_LEN + pHead) * 3;
              pTail[q] = x; pTail[q + 1] = y; pTail[q + 2] = z;
              if (pCount[j - IA] < P_LEN) pCount[j - IA]++;
            }
            if (atRest(x, y, z, v2)) idle[j] += STRIDE * H; else idle[j] = 0;
          }
          reachRing[tailHead] = Math.sqrt(far);
        }
        pairT += H;
        dx = pos[3 * IB] - pos[3 * IA]; dy = pos[3 * IB + 1] - pos[3 * IA + 1]; dz = pos[3 * IB + 2] - pos[3 * IA + 2];
        sep = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (steps % GRAPH_STRIDE === 0 && gN < GRAPH_MAX) gLog[gN++] = sep > 1e-30 ? Math.log(sep) / Math.LN10 : -30;
      }

      // Drop tracer j at a random point inside the frame.
      function spawn(j) {
        var rh = FRAME_R * mBase, zt = FRAME_Z * mBase;
        var r = Math.sqrt(rand()) * 0.6 * rh, a = rand() * TAU, o = 3 * j;
        pos[o] = prev[o] = r * Math.cos(a);
        pos[o + 1] = prev[o + 1] = r * Math.sin(a);
        pos[o + 2] = prev[o + 2] = zt * (0.5 + 0.6 * (rand() - 0.5));
        fade[j] = 0; idle[j] = 0;
        if (j < N_SWARM) { dying[j] = 0; tailCount[j] = 0; }
      }

      // Release a pair: B goes beside A, `gap` away along x, both tails start afresh and so does
      // the clock. With fresh = true A is first dropped somewhere new (it had come to rest).
      function release(fresh) {
        var i, a = 3 * IA, b = 3 * IB;
        if (gN > 1) {            // the old curve stays for a moment as a ghost
          for (i = 0; i < gN; i++) ghLog[i] = gLog[i];
          ghN = gN; ghAlpha = 1; ghAxis = tAxis; ghExp = gapExp;
        }
        setGap();
        if (fresh) spawn(IA);
        pos[b] = pos[a] + gap; pos[b + 1] = pos[a + 1]; pos[b + 2] = pos[a + 2];
        prev[b] = prev[a] + gap; prev[b + 1] = prev[a + 1]; prev[b + 2] = prev[a + 2];
        pCount[0] = 0; pCount[1] = 0;
        idle[IA] = 0; idle[IB] = 0;
        fade[IA] = 0; fade[IB] = 0;
        pairT = 0; tParted = -1; pairDying = false; reseedA = false;
        sep = gap;
        gN = 0;
        gLog[gN++] = gapExp;
      }

      // Advance the model by dt seconds of real time at `speed` time units per second.
      function tick(dt, speed) {
        var j, n, i, k;
        acc += speed * dt;
        n = Math.floor(acc / H);
        acc -= n * H;
        for (i = 0; i < n; i++) { stepAll(); record(); }

        // the frame: the one for this rho, or a larger one that still holds the brighter 3/5 of every tail
        if (n > 0) {
          reach = 0;
          for (i = 0; i < 96; i++) {
            k = tailHead - i; if (k < 0) k += S_LEN;
            if (reachRing[k] > reach) reach = reachRing[k];
          }
          mTarget = Math.max(mBase, Math.min(reach, 64) / 1.12);
        }

        // the swarm: tracers that have come to rest fade out and are dropped somewhere new
        for (j = 0; j < N_SWARM; j++) {
          if (!dying[j] && idle[j] > 0.5) dying[j] = 1;
          if (dying[j]) {
            fade[j] -= dt / 0.4;
            if (fade[j] <= 0) spawn(j);
          } else if (fade[j] < 1) {
            fade[j] = Math.min(1, fade[j] + dt / 0.25);
          }
        }

        // the pair: a new one once the two have gone their own ways, come to rest, or filled the graph
        if (!pairDying) {
          if (tParted < 0 && sep > 0.3 * FRAME_R * mBase) tParted = pairT;
          if (idle[IA] > 1) { pairDying = true; reseedA = true; }
          else if ((tParted >= 0 && pairT - tParted > PARTED) || pairT >= tAxis - 0.01) { pairDying = true; reseedA = idle[IA] > 0.5; }
          fade[IA] = Math.min(1, fade[IA] + dt / 0.5);
          fade[IB] = Math.min(1, fade[IB] + dt / 0.5);
        } else {
          fade[IA] = Math.max(0, fade[IA] - dt / 0.6);
          fade[IB] = Math.max(0, fade[IB] - dt / 0.6);
          if (fade[IA] <= 0 && fade[IB] <= 0) release(reseedA);
        }
        if (ghAlpha > 0) ghAlpha = Math.max(0, ghAlpha - dt / 2.5);
      }

      function turn(dt) {
        // The view turns slowly while the butterfly faces the viewer and faster past the direction,
        // 100 degrees on, from which both wings are seen edge on (see out/lorenz/sweep.js).
        var target = stage.params.spin ? SPIN * spinDir * (1 - 0.7 * Math.cos(2 * (az - AZ_FACE) - 0.35)) : 0;
        if (dragging) {
          // the speed of the drag, averaged over the last 1/30 s or so whatever the frame rate; it carries the view on at the release
          dragVel = U.lerp(dragVel, dragTurn / dt, 1 - Math.exp(-dt / 0.033));
          dragTurn = 0;
          spinVel = dragVel;
        } else {
          spinVel += (target - spinVel) * (1 - Math.exp(-dt / 0.9));
          az += spinVel * dt;
        }
        if (az > Math.PI) az -= TAU; else if (az < -Math.PI) az += TAU;
        reframe(dt);
      }

      // The frame the picture is fitted to follows the one the tracers need.
      function reframe(dt) {
        mView += (mTarget - mView) * (1 - Math.exp(-dt / 0.25));
      }

      /* ------------------------------------------------------------ the view */

      var L = { w: -1, h: -1, probe: -1, s: 0, pad: 0, gap: 0, size: 0, small: 0, mode: '', lines: 1, words: 0, fit: 1, show: N_SWARM,
                gx: 0, gy: 0, gw: 0, gh: 0,           // the graph panel
                bx: 0, by: 0, bw: 0, bh: 0,           // the box the picture is centred in
                kx: 0, ky: 0 };                       // the picture keeps out of x < kx, y > ky
      var cam = { ca: 1, sa: 0, ce: 1, se: 0, zc: 0, D: 1, R: 1, scale: 1, cx: 0, cy: 0 };
      var pt = new Float64Array(3);           // where project() leaves its answer

      // The rims of the bulb as the camera sees them at tilt `tilt`, in units of m. Turning the
      // view about the z axis does not change them, so the fit does not breathe as the view turns.
      var UX = new Float32Array(BULB.length * RIM), UY = new Float32Array(BULB.length * RIM);
      var rimTilt = 99, rimMaxX = 1, rimMinY = -1, rimMaxY = 1;
      var UNIT_ZC = FRAME_Z / 2, UNIT_R = Math.sqrt(FRAME_R * FRAME_R + UNIT_ZC * UNIT_ZC);
      function setRims(tilt) {
        if (tilt === rimTilt) return;
        rimTilt = tilt;
        var ce = Math.cos(tilt), se = Math.sin(tilt), D = CAM_DIST * UNIT_R, b, i, n = 0, r, zz, y1, k;
        rimMaxX = 0; rimMinY = Infinity; rimMaxY = -Infinity;
        for (b = 0; b < BULB.length; b++) {
          r = BULB[b][1]; zz = (2 * BULB[b][0] - 1) * UNIT_ZC;
          for (i = 0; i < RIM; i++) {
            y1 = r * RIM_SIN[i];
            k = D / (D + y1 * ce - zz * se);
            UX[n] = r * RIM_COS[i] * k;
            UY[n] = (y1 * se + zz * ce) * k;
            if (Math.abs(UX[n]) > rimMaxX) rimMaxX = Math.abs(UX[n]);
            if (UY[n] < rimMinY) rimMinY = UY[n];
            if (UY[n] > rimMaxY) rimMaxY = UY[n];
            n++;
          }
        }
      }

      // Does the bulb, drawn at `scale` pixels per unit of m and centred in the box, stay out of the panel's corner?
      function clearOfPanel(scale) {
        var cx = L.bx + L.bw / 2, cy = L.by + L.bh / 2 + scale * (rimMaxY + rimMinY) / 2, i;
        for (i = 0; i < UX.length; i++) if (cx + scale * UX[i] < L.kx && cy - scale * UY[i] > L.ky) return false;
        return true;
      }

      // The largest scale at which the bulb fits the box and stays out of the panel's corner.
      function fitScale() {
        var hi = Math.min(L.bw / (2 * rimMaxX), L.bh / (rimMaxY - rimMinY)), lo, mid, i;
        if (clearOfPanel(hi)) return hi;
        lo = 0.3 * hi;
        for (i = 0; i < 14; i++) { mid = (lo + hi) / 2; if (clearOfPanel(mid)) lo = mid; else hi = mid; }
        return lo;
      }

      // Where the graph goes: in the lower left corner, with the picture keeping clear of it, or
      // in a strip under the picture, or nowhere. Returns whether there is room for that.
      // (Called with the rims at the resting tilt.)
      function place(mode) {
        var w = L.w, h = L.h, pad = L.pad, spare, beside, fits = true;
        L.bx = pad; L.bw = w - 2 * pad;
        L.by = pad + L.size * (L.lines === 1 ? 1.75 : L.lines === 2 ? 3.05 : 4.35);      // below the heading
        L.bh = h - pad - L.by;
        L.kx = -1; L.ky = h + 1;
        if (mode === 'strip') {
          // as tall as the picture can spare when it is as wide as the board
          spare = L.bh - L.gap - L.bw / (2 * rimMaxX) * (rimMaxY - rimMinY);
          L.gw = Math.min(w - 2 * pad, 640);
          L.gh = U.clamp(spare, U.clamp(h * 0.2, 76, 230), h * 0.32);
          L.gx = (w - L.gw) / 2; L.gy = h - pad - L.gh;
          L.bh = L.gy - L.gap - L.by;
          fits = L.bh >= 60;
        } else if (mode === 'corner') {
          // larger where the board has room to spare at the picture's side
          beside = (w - 2 * rimMaxX * Math.min(L.bw / (2 * rimMaxX), L.bh / (rimMaxY - rimMinY))) / 2 - pad - L.gap;
          L.gw = U.clamp(Math.max(L.s * 0.28, Math.min(beside, L.s * 0.4)), 190, 480);
          L.gh = L.gw * 0.54;
          L.gx = pad; L.gy = h - pad - L.gh;
          L.kx = L.gx + L.gw + L.gap; L.ky = L.gy - L.gap;
          fits = L.gy >= L.by + L.gap && L.gw <= w - 2 * pad;
        }
        L.bh = Math.max(40, L.bh);
        return fits;
      }

      function textWidth(text, kind, size) {
        ctx.font = MM.font(size, kind);
        return ctx.measureText(text).width;
      }

      // The heading takes one line where the longest of the five ends before the corner button.
      // Where it does not, the words have a line to themselves, in letters small enough (down to
      // 11 px) for the longest of them to end before the button as well; and on a board too narrow
      // even for that they take two lines, parted before "and". The number of lines is the same
      // for every rho, so the picture does not jump when the slider passes from one range to the next.
      function placeHeading() {
        var size = L.size, sub = size * 0.9, room = L.w - 62 - L.pad, k, wk, full = 0, wide = 0, longest = '';
        var mid = textWidth('ρ', 'math', size) + textWidth(' = 00.0', 'mono', size), colon = textWidth(':  ', 'serif', sub);
        for (k = 0; k < HEAD_WORDS.length; k++) {
          wk = textWidth(HEAD_WORDS[k], 'italic', sub);
          if (wk > wide) { wide = wk; longest = HEAD_WORDS[k]; }
          wk += textWidth(HEAD_BEFORE[k], 'serif', sub) + mid + textWidth(HEAD_AFTER[k], 'serif', sub) + colon;
          if (wk > full) full = wk;
        }
        L.lines = 1; L.words = sub;
        if (full <= room) return;
        L.lines = 2; L.words = fitWords(longest, room);
        if (textWidth(longest, 'italic', L.words) <= room) return;
        for (k = 0, wide = 0; k < 2 * HEAD_HALVES.length; k++) {
          wk = textWidth(HEAD_HALVES[k >> 1][k & 1], 'italic', sub);
          if (wk > wide) { wide = wk; longest = HEAD_HALVES[k >> 1][k & 1]; }
        }
        L.lines = 3; L.words = fitWords(longest, room);
      }

      // The size of letters, from 0.9 of the heading's down to 11 px, at which these words are no wider than `room`.
      function fitWords(words, room) {
        var size = L.size * 0.9;
        while (size > 11 && textWidth(words, 'italic', size) > room) size = Math.max(11, size - 0.05);
        return size;
      }

      function layout() {
        var w = stage.width, h = stage.height, alone, corner, strip;
        // (the width of a few words tells when the board's own typefaces arrive after a fallback)
        var probe = textWidth(HEAD_WORDS[3], 'italic', 16);
        if (w !== L.w || h !== L.h || probe !== L.probe) {
          L.w = w; L.h = h; L.probe = probe; L.s = Math.min(w, h);
          L.pad = Math.max(12, L.s * 0.03);
          L.gap = Math.max(8, L.s * 0.014);
          L.size = U.clamp(L.s * 0.034, 13, 19);
          L.small = U.clamp(L.s * 0.027, 11, 15);
          L.show = Math.round(U.clamp(L.s / 9.4, 48, N_SWARM));      // fewer tails on a small board
          placeHeading();
          // the graph goes where it leaves the butterfly larger, and is left out where there is
          // no room for it or it would cost the butterfly half its size
          setRims(EL0);
          place('none'); alone = fitScale();
          corner = place('corner') ? fitScale() : 0;
          strip = place('strip') ? fitScale() : 0;
          L.mode = Math.max(corner, strip) < 0.5 * alone ? 'none' : corner > strip ? 'corner' : 'strip';
          place(L.mode);
        }
        setRims(el);
        L.fit = fitScale();
      }

      function setCamera() {
        var m = mView;
        cam.scale = L.fit / m;
        cam.cx = L.bx + L.bw / 2;
        cam.cy = L.by + L.bh / 2 + L.fit * (rimMaxY + rimMinY) / 2;
        cam.ca = Math.cos(az); cam.sa = Math.sin(az); cam.ce = Math.cos(el); cam.se = Math.sin(el);
        cam.zc = UNIT_ZC * m; cam.R = UNIT_R * m; cam.D = CAM_DIST * cam.R;
      }

      // 1 inside the picture's box, falling to 0 at the edge of the board and at the heading. A
      // tail that the frame has not caught up with yet (rho has just been lowered) fades out
      // there instead of running over the lettering. On the attractor nothing reaches the edge.
      function inBox(x, y) {
        var d = L.bx - x, e = x - L.bx - L.bw;
        if (e > d) d = e;
        e = y - L.by - L.bh; if (e > d) d = e;
        d = d > 0 ? 1 - d / L.pad : 1;
        e = L.by - y;
        if (e > 0) { e = 1 - e / (0.45 * L.size); if (e < d) d = e; }
        return d < 0 ? 0 : d;
      }

      // World to board: sets pt[0], pt[1] (pixels) and pt[2] (1 near the viewer, 0 far away). The
      // answer goes into a typed array because a number written to a variable that functions
      // share is put on the heap each time, and this is called 16000 times a frame.
      function project(x, y, z) {
        var x1 = x * cam.ca + y * cam.sa, y1 = y * cam.ca - x * cam.sa, z1 = z - cam.zc;
        var d = y1 * cam.ce - z1 * cam.se, k = cam.scale * cam.D / (cam.D + d), f = 0.5 - d / (2 * cam.R);
        pt[0] = cam.cx + x1 * k;
        pt[1] = cam.cy - (y1 * cam.se + z1 * cam.ce) * k;
        pt[2] = f < 0 ? 0 : f > 1 ? 1 : f;
      }

      /* ------------------------------------------------------------ drawing */

      var STYLE = [], HEAD_STYLE = [];
      (function () {
        var c, a, rgb, s;
        for (c = 0; c < NC; c++) {
          rgb = U.ramp(c / (NC - 1));
          s = Math.round(rgb[0]) + ',' + Math.round(rgb[1]) + ',' + Math.round(rgb[2]);
          for (a = 0; a < NA; a++) STYLE.push('rgba(' + s + ',' + (0.92 * (a + 0.5) / NA).toFixed(3) + ')');
          HEAD_STYLE.push('rgb(' + s + ')');
        }
      })();
      var TAIL_ALPHA = new Float32Array(S_LEN + 1), PAIR_ALPHA = new Float32Array(P_LEN + 1);
      (function () {
        var k;
        for (k = 0; k <= S_LEN; k++) TAIL_ALPHA[k] = Math.pow(1 - k / S_LEN, 1.2);
        for (k = 0; k <= P_LEN; k++) PAIR_ALPHA[k] = Math.pow(1 - k / P_LEN, 1.3);
      })();

      // projected tracks: for each tracer its head, then its tail samples from the newest back
      var SPAN = S_LEN + 1, PSPAN = P_LEN + 1;
      var SX = new Float32Array(N_SWARM * SPAN), SY = new Float32Array(N_SWARM * SPAN), SF = new Float32Array(N_SWARM * SPAN);
      var QX = new Float32Array(2 * PSPAN), QY = new Float32Array(2 * PSPAN), QF = new Float32Array(2 * PSPAN);
      // chunks of swarm tail, in one linked list per style
      var MAXCH = N_SWARM * (Math.ceil(S_LEN / CHUNK) + 1);
      var chFrom = new Int32Array(MAXCH), chTo = new Int32Array(MAXCH), chFirst = new Int32Array(MAXCH), chLast = new Int32Array(MAXCH), chNext = new Int32Array(MAXCH);
      var bucket = new Int32Array(NC * NA);
      var headX = new Float32Array(N_SWARM), headY = new Float32Array(N_SWARM), headA = new Float32Array(N_SWARM);
      var headHue = new Uint8Array(N_SWARM);

      // Project tracer j, drawn `frac` of the way through its last step, and after it the `count`
      // newest samples of row `row` of the ring `buf`, into X, Y, F from index `base` on. Returns
      // the index of the last point written.
      function projectTrack(j, frac, buf, row, len, head, count, X, Y, F, base) {
        var o = 3 * j, n = base, k, idx, q, skip = steps % STRIDE === 0 ? 1 : 0;
        // (the newest sample is the end of the last step when that step was sampled: the head has not reached it yet)
        project(prev[o] + (pos[o] - prev[o]) * frac, prev[o + 1] + (pos[o + 1] - prev[o + 1]) * frac, prev[o + 2] + (pos[o + 2] - prev[o + 2]) * frac);
        X[n] = pt[0]; Y[n] = pt[1]; F[n] = pt[2];
        for (k = skip; k < count; k++) {
          idx = head - k; if (idx < 0) idx += len;
          q = (row * len + idx) * 3;
          project(buf[q], buf[q + 1], buf[q + 2]);
          n++;
          X[n] = pt[0]; Y[n] = pt[1]; F[n] = pt[2];
        }
        return n;
      }

      // Add to the current path the piece for points a..b of the smooth curve along the points
      // first..last of (X, Y): a quadratic spline that runs from the first point to the last
      // through the middle of every segment, touching the polygon there. The piece runs from the
      // middle of the segment after a to the middle of the segment after b, so pieces join up.
      function trace(X, Y, first, last, a, b) {
        var i;
        if (a === first) { ctx.moveTo(X[a], Y[a]); ctx.lineTo((X[a] + X[a + 1]) / 2, (Y[a] + Y[a + 1]) / 2); }
        else ctx.moveTo((X[a] + X[a + 1]) / 2, (Y[a] + Y[a + 1]) / 2);
        for (i = a + 1; i <= b; i++) {
          if (i < last) ctx.quadraticCurveTo(X[i], Y[i], (X[i] + X[i + 1]) / 2, (Y[i] + Y[i + 1]) / 2);
          else ctx.lineTo(X[i], Y[i]);
        }
      }

      function drawSwarm(frac) {
        var j, s, n = 0, base, last, cnt, k0, k1, mid, a, ai, m, c, r, newest = tailHead - (steps % STRIDE === 0 ? 1 : 0);
        for (s = 0; s < NC * NA; s++) bucket[s] = -1;
        for (j = 0; j < L.show; j++) {
          headA[j] = 0;
          if (fade[j] <= 0.01) continue;
          base = j * SPAN;
          last = projectTrack(j, frac, tail, j, S_LEN, tailHead, tailCount[j], SX, SY, SF, base);
          cnt = last - base;
          headX[j] = SX[base]; headY[j] = SY[base]; headA[j] = fade[j] * (0.45 + 0.55 * SF[base]) * inBox(SX[base], SY[base]);
          m = newest; if (m < 0) m += S_LEN;
          headHue[j] = cnt > 0 ? tailHue[j * S_LEN + m] : 0;
          // cut the tail into chunks; each takes one colour and one brightness
          for (k0 = 0; k0 < cnt; k0 += CHUNK) {
            k1 = Math.min(cnt, k0 + CHUNK);
            mid = (k0 + k1) >> 1;
            a = fade[j] * TAIL_ALPHA[mid] * (0.4 + 0.6 * SF[base + mid]) * NA;
            if (a < 0.35) continue;
            a *= Math.min(inBox(SX[base + k0], SY[base + k0]), inBox(SX[base + mid], SY[base + mid]), inBox(SX[base + k1], SY[base + k1]));
            if (a < 0.35) continue;
            ai = a >= NA ? NA - 1 : a | 0;
            m = newest - (mid > 0 ? mid - 1 : 0); if (m < 0) m += S_LEN;
            s = tailHue[j * S_LEN + m] * NA + ai;
            chFrom[n] = base + k0; chTo[n] = base + k1; chFirst[n] = base; chLast[n] = last;
            chNext[n] = bucket[s]; bucket[s] = n; n++;
          }
        }
        // one device pixel wide on an ordinary screen (much the cheapest line to draw), 3/4 of a CSS pixel on a dense one
        ctx.lineWidth = Math.max(1, 0.75 * stage.dpr) / stage.dpr;
        for (s = 0; s < NC * NA; s++) {
          c = bucket[s];
          if (c < 0) continue;
          ctx.strokeStyle = STYLE[s];
          ctx.beginPath();
          while (c >= 0) {
            trace(SX, SY, chFirst[c], chLast[c], chFrom[c], chTo[c]);
            c = chNext[c];
          }
          ctx.stroke();
        }
        // heads
        r = L.s > 700 ? 1.7 : 1.4;
        for (j = 0; j < L.show; j++) {
          if (headA[j] <= 0.02) continue;
          ctx.globalAlpha = headA[j];
          ctx.fillStyle = HEAD_STYLE[headHue[j]];
          ctx.beginPath();
          ctx.arc(headX[j], headY[j], r, 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // One tail of the pair, points first..last of QX, QY, and the tracer's disc at its head.
      // pass 0: knocked out of the picture in board colour; 1: a soft glow; 2: the line itself.
      function strokeTrack(first, last, vis, color, width, pass) {
        var a, b, mid, alpha;
        if (vis <= 0.01) return;
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        for (a = first; a < last; a += P_CHUNK) {
          b = Math.min(last, a + P_CHUNK);
          mid = (a + b) >> 1;
          alpha = vis * PAIR_ALPHA[mid - first] * (0.6 + 0.4 * QF[mid]) * Math.min(inBox(QX[a], QY[a]), inBox(QX[b], QY[b]));
          if (pass === 0) alpha = Math.min(1, 1.6 * alpha) * 0.8; else if (pass === 1) alpha *= 0.2;
          if (alpha < 0.015) continue;
          ctx.globalAlpha = alpha;
          ctx.beginPath();
          trace(QX, QY, first, last, a, b);
          ctx.stroke();
        }
        if (pass !== 1) {
          ctx.globalAlpha = vis * (pass === 0 ? 0.8 : 1) * inBox(QX[first], QY[first]);
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(QX[first], QY[first], U.clamp(L.s * 0.006, 3, 5) + (pass === 0 ? 2.5 : 0), 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // The pair: A in blue and B in orange, added to one another, so that they are white for as
      // long as they coincide.
      function drawPair(frac) {
        var endA = projectTrack(IA, frac, pTail, 0, P_LEN, pHead, pCount[0], QX, QY, QF, 0);
        var endB = projectTrack(IB, frac, pTail, 1, P_LEN, pHead, pCount[1], QX, QY, QF, PSPAN);
        var width = U.clamp(L.s * 0.0026, 1.6, 2.4);
        strokeTrack(0, endA, fade[IA], P.board, width + 4, 0);
        strokeTrack(PSPAN, endB, fade[IB], P.board, width + 4, 0);
        ctx.globalCompositeOperation = 'lighter';
        strokeTrack(0, endA, fade[IA], P.blue, width * 3.4, 1);
        strokeTrack(PSPAN, endB, fade[IB], P.orange, width * 3.4, 1);
        strokeTrack(0, endA, fade[IA], P.blue, width, 2);
        strokeTrack(PSPAN, endB, fade[IB], P.orange, width, 2);
        ctx.globalCompositeOperation = 'source-over';
      }

      function drawFloor() {
        var rh = FRAME_R * mView, rf = FLOOR_R * mView, zt = FRAME_Z * mView, g, c, half, i, a, pass;
        var fine = 1 - U.smoothstep(12, 22, rh);
        ctx.lineWidth = 1;
        // chords of the floor disc: the lines x = c and y = c, every 10 units (every 5 when zoomed in)
        for (pass = 0; pass < 2; pass++) {
          if (pass === 1 && fine < 0.02) break;
          ctx.strokeStyle = U.rgba(P.grid, pass === 0 ? 1 : fine);
          ctx.beginPath();
          for (g = -9; g <= 9; g++) {
            if ((pass === 0) !== (g % 2 === 0)) continue;
            c = g * 5;
            if (Math.abs(c) >= rf) continue;
            half = Math.sqrt(rf * rf - c * c);
            project(c, -half, 0); ctx.moveTo(pt[0], pt[1]);
            project(c, half, 0); ctx.lineTo(pt[0], pt[1]);
            project(-half, c, 0); ctx.moveTo(pt[0], pt[1]);
            project(half, c, 0); ctx.lineTo(pt[0], pt[1]);
          }
          ctx.stroke();
        }
        // the rim, and the z axis
        ctx.strokeStyle = U.mix(P.grid, P.dim, 0.25);
        ctx.beginPath();
        for (i = 0; i <= 72; i++) {
          a = TAU * i / 72;
          project(rf * Math.cos(a), rf * Math.sin(a), 0);
          if (i === 0) ctx.moveTo(pt[0], pt[1]); else ctx.lineTo(pt[0], pt[1]);
        }
        project(0, 0, 0); ctx.moveTo(pt[0], pt[1]);
        project(0, 0, zt); ctx.lineTo(pt[0], pt[1]);
        ctx.stroke();
        MM.label(ctx, pt[0] + L.small * 0.45, pt[1] + L.small * 0.75, ['z', 'math'], { size: L.small, color: P.dim });
        project(rf * 1.06, 0, 0);
        MM.label(ctx, pt[0], pt[1] + L.small * 0.3, ['x', 'math'], { size: L.small, color: P.dim, align: 'center' });
        project(0, rf * 1.06, 0);
        MM.label(ctx, pt[0], pt[1] + L.small * 0.3, ['y', 'math'], { size: L.small, color: P.dim, align: 'center' });
      }

      // A fixed point: a filled dot where it is stable, a ring where it is not.
      function marker(x, y, z, stable) {
        project(x, y, z);
        var r = U.clamp(L.s * 0.005, 3, 4.5);
        ctx.beginPath();
        ctx.arc(pt[0], pt[1], r, 0, TAU);
        if (stable) { ctx.fillStyle = P.chalk; ctx.fill(); }
        else { ctx.fillStyle = P.board; ctx.fill(); ctx.strokeStyle = P.chalk; ctx.lineWidth = 1.5; ctx.stroke(); }
      }

      function drawFixedPoints() {
        marker(0, 0, 0, stableO);
        if (hasC) {
          marker(fpA, fpA, fpZ, stableC);
          marker(-fpA, -fpA, fpZ, stableC);
        }
      }

      // 10^n with a raised exponent, starting at x (or ending there, with align 'right'); returns the width
      function powerOfTen(x, y, n, size, color, align) {
        var e = String(n), wBase, wExp;
        ctx.font = MM.font(size, 'mono'); wBase = ctx.measureText('10').width;
        ctx.font = MM.font(size * 0.72, 'mono'); wExp = ctx.measureText(e).width;
        if (align === 'right') x -= wBase + wExp;
        MM.label(ctx, x, y, ['10', 'mono'], { size: size, color: color });
        MM.label(ctx, x + wBase, y - size * 0.42, [e, 'mono'], { size: size * 0.72, color: color });
        return wBase + wExp;
      }

      // The separation as text: plain between 0.1 and 100, otherwise mantissa and power of ten.
      var sepText = { plain: '', mant: '', exp: 0 };
      function readSeparation() {
        var e, m;
        sepText.plain = ''; sepText.mant = ''; sepText.exp = 0;
        if (!(sep > 1e-30)) { sepText.plain = '0'; return; }
        if (sep >= 0.0995 && sep < 99.95) { sepText.plain = sep.toFixed(sep < 9.995 ? 2 : 1); return; }
        e = Math.floor(Math.log(sep) / Math.LN10);
        m = sep / Math.pow(10, e);
        if (m >= 9.95) { m = 1; e++; } else if (m < 1) { m = 1; }
        sepText.mant = m.toFixed(1); sepText.exp = e;
      }

      // The graph: log10 of the separation against the time since release.
      function drawGraph() {
        var x0 = L.gx, y0 = L.gy, w = L.gw, h = L.gh, fs = U.clamp(Math.min(w * 0.05, h * 0.1), 11, 14);
        var short = h < 100;                // a short strip: no numbers under the time axis
        var left = fs * 3.0, right = fs * 1.0, top = fs * 2.2, bottom = short ? fs * 0.8 : fs * 1.75;
        var px = Math.round(x0 + left), py = Math.round(y0 + top), pw = Math.round(w - left - right), ph = Math.round(h - top - bottom);
        var lo = gapExp - 3, hi = 2, i, x, y, v, wv, t, lam, tEnd, lx, ly;
        function yOf(l) { return py + ph * (1 - (U.clamp(l, lo, hi) - lo) / (hi - lo)); }
        function yLine(l) { return Math.round(yOf(l)) + 0.5; }      // the same, on the pixel grid
        function xOf(tt) { return px + pw * tt / tAxis; }

        ctx.fillStyle = P.boardLift;
        ctx.fillRect(x0, y0, w, h);

        // A line every second decade, counted from 1 (so there is always one at 1, and one at the
        // initial separation when its exponent is even); the axes, with a tick at the two levels
        // that are labelled and every 5 time units.
        ctx.lineWidth = 1;
        ctx.strokeStyle = P.grid;
        ctx.beginPath();
        for (i = lo + 1; i <= hi; i++) {
          if (i % 2 !== 0) continue;
          ctx.moveTo(px, yLine(i)); ctx.lineTo(px + pw, yLine(i));
        }
        ctx.stroke();
        ctx.strokeStyle = U.rgba(P.dim, 0.7);
        ctx.beginPath();
        ctx.moveTo(px + 0.5, py); ctx.lineTo(px + 0.5, py + ph + 0.5); ctx.lineTo(px + pw, py + ph + 0.5);
        for (t = 5; t < tAxis - 0.5; t += 5) {
          x = Math.round(xOf(t)) + 0.5;
          ctx.moveTo(x, py + ph + 0.5); ctx.lineTo(x, py + ph + (t % 10 === 0 ? 4.5 : 3));
        }
        ctx.moveTo(px + 0.5, yLine(gapExp)); ctx.lineTo(px - 3.5, yLine(gapExp));
        ctx.moveTo(px + 0.5, yLine(0)); ctx.lineTo(px - 3.5, yLine(0));
        ctx.stroke();
        powerOfTen(px - fs * 0.5, yLine(gapExp) + fs * 0.3, gapExp, fs, P.dim, 'right');
        MM.label(ctx, px - fs * 0.5, yLine(0) + fs * 0.3, ['1', 'mono'], { size: fs, color: P.dim, align: 'right' });
        if (!short) {
          for (t = 10; t < tAxis - 4; t += 10) MM.label(ctx, xOf(t), py + ph + fs * 1.35, [String(t), 'mono'], { size: fs, color: P.dim, align: 'center' });
          MM.label(ctx, px + pw, py + ph + fs * 1.35, ['t', 'math'], { size: fs * 1.1, color: P.dim, align: 'right' });
        }

        // the average growth on the attractor, e^(lambda t), with its legend in the corner the curve leaves alone
        if (rho >= RHO_HOPF) {
          lam = lyapunov(rho); tEnd = Math.min(tAxis, (hi - gapExp) * Math.LN10 / lam);
          ctx.strokeStyle = U.rgba(P.dim, 0.95);
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(xOf(0), yOf(gapExp));
          ctx.lineTo(xOf(tEnd), yOf(gapExp + lam * tEnd / Math.LN10));
          lx = px + pw - fs * 4.45; ly = py + ph - fs * 0.75;
          ctx.moveTo(lx - fs * 1.9, ly - fs * 0.3); ctx.lineTo(lx - fs * 0.4, ly - fs * 0.3);
          ctx.stroke();
          ctx.setLineDash([]);
          wv = MM.label(ctx, lx, ly, ['e', 'math'], { size: fs * 1.1, color: P.dim });
          MM.label(ctx, lx + wv + 1, ly - fs * 0.48, [lam.toFixed(1), 'mono', 't', 'math'], { size: fs * 0.85, color: P.dim });
        }

        // the pair before this one, fading
        if (ghAlpha > 0.01 && ghN > 1 && ghAxis === tAxis && ghExp === gapExp) {
          ctx.strokeStyle = U.rgba(P.chalk, 0.4 * ghAlpha);
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          for (i = 0; i < ghN; i++) {
            x = xOf(Math.min(tAxis, i * GRAPH_STRIDE * H)); y = yOf(ghLog[i]);
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }

        // this pair
        ctx.strokeStyle = P.chalk;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (i = 0; i < gN; i++) {
          x = xOf(Math.min(tAxis, i * GRAPH_STRIDE * H)); y = yOf(gLog[i]);
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        v = sep > 1e-30 ? Math.log(sep) / Math.LN10 : -30;
        x = xOf(Math.min(tAxis, pairT)); y = yOf(v);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.fillStyle = P.chalk;
        ctx.beginPath();
        ctx.arc(x, y, 2.5, 0, TAU);
        ctx.fill();

        // title: the two tracers and what is plotted; and the value now
        y = y0 + fs * 1.5;
        ctx.fillStyle = P.blue;
        ctx.beginPath(); ctx.arc(x0 + fs * 1.05, y - fs * 0.3, fs * 0.3, 0, TAU); ctx.fill();
        ctx.fillStyle = P.orange;
        ctx.beginPath(); ctx.arc(x0 + fs * 1.95, y - fs * 0.3, fs * 0.3, 0, TAU); ctx.fill();
        MM.label(ctx, x0 + fs * 2.7, y, ['separation', 'italic'], { size: fs * 1.08, color: P.dim });
        x = x0 + w - fs * 1.0;
        if (sepText.plain) MM.label(ctx, x, y, [sepText.plain, 'mono'], { size: fs * 1.08, align: 'right' });
        else {
          wv = powerOfTen(x, y, sepText.exp, fs * 1.08, P.chalk, 'right');
          MM.label(ctx, x - wv, y, [sepText.mant, 'mono', ' × ', 'serif'], { size: fs * 1.08, align: 'right' });
        }
      }

      // The value of rho, between which of the values that change the picture it lies, and what
      // is there: "rho = 28.0 > 24.74: ...". On a board too narrow for one line the words go on a
      // second, and on the narrowest on a second and a third (see placeHeading).
      function drawHeading() {
        var x = L.pad, y = L.pad + L.size, size = L.size, sub = size * 0.9;
        var k = rho <= 1 ? 0 : rho < RHO_HOM ? 1 : rho < RHO_A ? 2 : rho < RHO_HOPF ? 3 : 4;
        if (HEAD_BEFORE[k]) x += MM.label(ctx, x, y, [HEAD_BEFORE[k], 'serif'], { size: sub, color: P.dim });
        x += MM.label(ctx, x, y, ['ρ', 'math', ' = ' + rho.toFixed(1), 'mono'], { size: size });
        x += MM.label(ctx, x, y, [HEAD_AFTER[k], 'serif'], { size: sub, color: P.dim });
        if (L.lines === 1) MM.label(ctx, x, y, [':  ', 'serif', HEAD_WORDS[k], 'italic'], { size: sub, color: P.dim });
        else if (L.lines === 2) MM.label(ctx, L.pad, y + size * 1.3, [HEAD_WORDS[k], 'italic'], { size: L.words, color: P.dim });
        else {
          MM.label(ctx, L.pad, y + size * 1.3, [HEAD_HALVES[k][0], 'italic'], { size: L.words, color: P.dim });
          if (HEAD_HALVES[k][1]) MM.label(ctx, L.pad, y + size * 2.6, [HEAD_HALVES[k][1], 'italic'], { size: L.words, color: P.dim });
        }
      }

      function draw() {
        var dpr = stage.dpr, frac = acc / H;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, stage.width, stage.height);
        layout();
        setCamera();
        readSeparation();
        ctx.lineJoin = 'round';
        ctx.lineCap = 'butt';

        drawFloor();
        ctx.save();                 // nothing of the flow is drawn over the heading
        ctx.beginPath();
        ctx.rect(0, L.by - 0.45 * L.size, stage.width, stage.height);
        ctx.clip();
        drawSwarm(frac);
        drawFixedPoints();
        drawPair(frac);
        ctx.restore();
        if (L.mode !== 'none') drawGraph();
        drawHeading();

        stage.readout('separation ' + (sepText.plain || sepText.mant + '${\\times}10^{' + sepText.exp + '}$') + ' at $t$ = ' + pairT.toFixed(1));
      }

      /* ------------------------------------------------------------ start */

      // The run from its beginning, for the rho, the speed and the separation now set: the
      // tracers dropped in the frame and taken 14 time units on, by when the swarm has found
      // whatever attracts at this rho, and then a pair released. Nothing of an earlier run is
      // left but the direction of the view. `turning` says whether the view turns on the way
      // to the still.
      function start(turning) {
        var j, i;
        rand = U.rng(8);
        steps = 0; acc = 0; tailHead = 0; pHead = 0; reach = 0;
        for (i = 0; i < S_LEN; i++) reachRing[i] = 0;
        pCount[0] = 0; pCount[1] = 0;
        gN = 0; ghN = 0; ghAlpha = 0;
        pairT = 0; tParted = -1; pairDying = false; reseedA = false;
        setRho(rho);
        setGap();
        sep = gap;
        mView = mTarget;
        spawn(IA); spawn(IB);
        for (j = 0; j < N_SWARM; j++) spawn(j);
        for (i = 0; i < 420; i++) tick(1 / 30, 1);
        for (j = 0; j < N_SWARM; j++) if (!dying[j]) fade[j] = 1;
        release(idle[IA] > 0);
        fade[IA] = 1; fade[IB] = 1;
        ghAlpha = 0;
        // A viewer who asked for reduced motion is shown one still until Play is pressed. The
        // opening frame would show the pair before anything has happened to it, so the run is
        // taken STILL seconds on here, without drawing: far cheaper than letting the core draw
        // all the frames on the way.
        if (stage.reducedMotion) {
          for (i = 0; i < STILL * 30; i++) {
            if (turning) turn(1 / 30); else reframe(1 / 30);
            tick(1 / 30, stage.params.speed);
          }
        }
      }
      start(true);

      return {
        // Time moves the run on. A redraw (dt = 0) changes nothing, with one exception: the first
        // redraw after rho has been moved while time stood still. The tails then on the board
        // belong to the old rho and the heading would name the new one, so the run is started
        // afresh at the new rho: the board shows what opening the plate at that rho shows, seen
        // from where the viewer has turned it. Moved while time runs, rho simply takes effect and
        // the tracers are seen finding their way.
        frame: function (t, dt) {
          if (dt > 0) { rhoMoved = false; turn(dt); tick(dt, stage.params.speed); }
          else if (rhoMoved) { rhoMoved = false; start(false); }
          draw();
        },
        param: function (key, value) {
          if (key === 'rho') {
            value = Math.round(value * 10) / 10;
            if (value !== rho) { setRho(value); rhoMoved = true; }
          } else if (key === 'gap') { release(idle[IA] > 0.5); fade[IA] = 1; fade[IB] = 1; }
        },
        action: function (key) {
          if (key === 'release') { release(idle[IA] > 0.5); fade[IA] = 1; fade[IB] = 1; }
        },
        pointer: function (type, x, y) {
          if (type === 'down') {
            dragging = true; lastX = x; lastY = y; dragTurn = 0; dragVel = 0;
          } else if (type === 'move' && dragging) {
            var da = -(x - lastX) * 0.008;
            az += da; dragTurn += da;
            el = U.clamp(el + (y - lastY) * 0.006, 0, 1.45);       // from side on to nearly overhead
            lastX = x; lastY = y;
          } else if ((type === 'up' || type === 'leave') && dragging) {
            dragging = false;
            if (Math.abs(dragVel) > 0.15) spinDir = dragVel > 0 ? 1 : -1;
            spinVel = U.clamp(dragVel, -2.5, 2.5);
          }
        }
      };
    }
  });
})();
