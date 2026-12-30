/*
 * Plate: double pendulums, and how fast they forget where they started.
 *
 * A double pendulum is a pendulum hung from the bob of another. Take equal masses m and equal arms l,
 * and measure the angles theta1 (upper arm) and theta2 (lower arm) from the downward vertical. Then
 *
 *     L / (m l^2) = theta1'^2 + theta2'^2 / 2 + theta1' theta2' cos(theta1 - theta2)
 *                   + (g / l) (2 cos theta1 + cos theta2),
 *
 * and the Euler-Lagrange equations are linear in the angular accelerations a1, a2:
 *
 *     2 a1 + cos(d) a2 = -theta2'^2 sin(d) - 2 (g / l) sin(theta1)
 *     cos(d) a1 +   a2 =  theta1'^2 sin(d) -   (g / l) sin(theta2),         d = theta1 - theta2.
 *
 * The determinant 2 - cos^2(d) is at least 1, so the system always has a solution; solving it gives
 * the usual closed form (checked against it, and against the Lagrangian itself by finite
 * differences, in out/double-pendulum/verify-eom.js). The energy
 *
 *     E / (m l^2) = theta1'^2 + theta2'^2 / 2 + theta1' theta2' cos(d) - (g / l) (2 cos theta1 + cos theta2)
 *
 * is conserved. Here g / l = 9.81 / s^2 (arms one metre long), so the clock on the board is in
 * real seconds. The equations are integrated at a fixed step of 1/720 s, whatever the frame rate,
 * by a Runge-Kutta method of order six with seven stages (stepFan below); there is no damping.
 * Over 60 s the energy changes by less than 1e-11 of its height above the resting position
 * (out/fix/double-pendulum/energy-carried.js).
 *
 * N pendulums are released from rest with both arms in line at the release angle, the N angles
 * spread evenly over 10^-k radians. Released from above about 80 degrees the motion is chaotic:
 * the gap between neighbours grows roughly like e^(lambda t), so a fan too narrow to see opens
 * within seconds. The inset plots, on a logarithmic scale, the largest distance between two lower
 * bobs in arm lengths; it can never exceed 4. The dashed line is a least-squares fit to the
 * logarithm, from the release until the gap first reaches 0.1.
 *
 * The same growth acts on the errors of the integration, so the narrower the fan, the more is
 * asked of it. With this method the rate fitted on the board agrees with that of the exact
 * solution in every digit shown, for every whole release angle and k = 3 to 8, with 2 pendulums
 * and with 100 (out/fix/double-pendulum/compare-plate.py). Narrower fans are not offered: at
 * 10^-10 rad the rounding of double-precision arithmetic alone moves a fitted rate by up to 0.002,
 * which is enough to change a digit on the board, and at 10^-9 rad by up to 0.00005.
 * And the pendulums themselves stay predictable only for so long: about half a minute after a
 * release from a high angle (22 to 36 s at ten such angles, out/fix/double-pendulum/leave.js) a
 * pendulum on the board is a tenth of a radian from where the exact solution from its starting
 * angles would be. What stays right, to eleven digits, is its energy. That is the subject of the
 * plate rather than a defect of it.
 */
(function () {
  'use strict';

  var U = MM.util, P = MM.palette, TAU = U.TAU;

  var G = 9.81;            // g / l in 1/s^2
  var H = 1 / 720;         // integration step in seconds: a 60 Hz frame is exactly 12 steps
  var N_MAX = 400;
  var K_MAX = 8;           // the narrowest fan offered is 10^-8 rad wide
  var VERTEX_EVERY = 3;    // a trail vertex every 3 steps (240 a second)
  var SAMPLE_EVERY = 12;   // a sample of the gap every 12 steps (60 a second)
  var SAMPLE_DT = SAMPLE_EVERY * H;
  var V_MAX = 16;          // most trail vertices in one frame (1/15 s is 48 steps, 16 vertices)
  var S_MAX = 4096;        // most samples kept for one release (68 s; no release runs longer than 43 s)
  var BINS = 48;           // pendulums are drawn in at most this many colour groups

  var PRE_ROLL = 2;        // seconds of motion already behind the fan in the first frame
  var STILL_AT = 6;        // and in the still shown to a viewer who asked for less motion
  var HOLD = 0.6;          // seconds a new fan is held still before it is let go
  var FADE_OUT = 1.0;      // seconds the old fan takes to fade before the next release
  var CLEAR_FOR = 2;       // for this long after a release the old trails are cleared at CLEAR_TAU at the slowest
  var CLEAR_TAU = 1.5;
  var SCATTERED = 2;       // the fan counts as scattered when two bobs are 2 arm lengths apart
  var FIT_UNTIL = 0.1;     // the straight part of the graph ends when the gap reaches 0.1 arm lengths
  var FORECAST_MAX = 30;   // seconds to look ahead for the scatter
  var REGULAR_RUN = 30;    // seconds a fan that does not scatter in that time is left to swing
  var REGULAR_TOUR = 8;    // the same while the angle changes by itself: a short visit

  var FADE_STEP = 1 / 30;  // the trail buffer fades in steps of this many seconds of animation

  // Release angles (degrees) visited when the angle changes by itself. The first is the angle the
  // plate opens with. From each of them but 60 a fan of 100 pendulums 10^-4 rad wide scatters
  // within 11 seconds, and a straight line explains at least 0.8 of the variance of the logarithm
  // of its gap up to 0.1. The third stop, 60 degrees, is the control experiment: the motion is
  // regular there, the same fan stays one line for the 8 seconds of the visit and its gap stays
  // below 0.001 (out/fix/double-pendulum/tour-check.js).
  var TOUR = [170, 144, 60, 173, 129, 163, 157, 117, 176, 140, 171, 133, 161, 147, 177, 151, 164, 96, 172, 132, 167, 156, 146, 158, 154];

  var PHASE_HOLD = 0, PHASE_RUN = 1, PHASE_FADE = 2;
  var LOG10_4 = Math.log(4) / Math.LN10;

  /* One step of size H for the first n pendulums, by a Runge-Kutta method of order six with seven
     stages (methods of this kind are due to Butcher, 1964; out/fix/double-pendulum/order.py checks
     the 37 conditions for order six on this tableau exactly):

         0   |
        1/3  |   1/3
        2/3  |    0      2/3
        1/3  |   1/12    1/3    -1/12
        1/2  |  -1/16    9/8    -3/16   -3/8
        1/2  |    0      9/8    -3/8    -3/4     1/2
         1   |   9/44   -9/11   63/44   18/11     0     -16/11
        -----+---------------------------------------------------------
             |  11/120    0     27/40   27/40   -4/15   -4/15   11/120

     A pendulum's state is its angles t1, t2 and angular velocities w1, w2, and with the angles their
     sines and cosines s1, c1, s2, c2: the equations of motion ask nothing else of an angle. A stage
     at the angle a + x is reached by the addition formulas, sin(a + x) = sin a cos x + cos a sin x
     and cos(a + x) = cos a cos x - sin a sin x. The offset x is small: the energy keeps the angular
     velocities below 17.6 rad/s, so x stays below 0.035 rad (on the board it stays below 0.022:
     out/fix/double-pendulum/step-check.js). There the Taylor polynomials below, of degree 9 for the
     sine and 10 for the cosine, are right to 1e-23, far below the rounding of the arithmetic; so
     this is the method itself, without a call to Math.sin in the loop. The step ends by turning
     (sin a, cos a) through the angle's own increment in the same way and setting it back on the
     unit circle, which rounding would otherwise let it leave. */
  function stepFan(t1, t2, w1, w2, s1, c1, s2, c2, n) {
    var S3 = -1 / 6, S5 = 1 / 120, S7 = -1 / 5040, S9 = 1 / 362880;
    var C2 = -1 / 2, C4 = 1 / 24, C6 = -1 / 720, C8 = 1 / 40320, C10 = -1 / 3628800;
    var h3 = H / 3, h23 = 2 * H / 3, h12 = H / 12, h16 = H / 16, h8 = H / 8, h44 = H / 44, h120 = H / 120;
    var i, u, v, sa, ca, sb, cb, x, y, q, sx, cx, sy, cy, pa, qa, pb, qb, s, c, r1, r2, inv;
    var U2, V2, U3, V3, U4, V4, U5, V5, U6, V6, U7, V7;
    var A1, B1, A2, B2, A3, B3, A4, B4, A5, B5, A6, B6, A7, B7;
    for (i = 0; i < n; i++) {
      u = w1[i]; v = w2[i]; sa = s1[i]; ca = c1[i]; sb = s2[i]; cb = c2[i];

      // stage 1: the accelerations (A, B) at the start of the step
      s = sa * cb - ca * sb; c = ca * cb + sa * sb;
      r1 = -v * v * s - 2 * G * sa; r2 = u * u * s - G * sb; inv = 1 / (2 - c * c);
      A1 = (r1 - c * r2) * inv; B1 = (2 * r2 - c * r1) * inv;

      // stages 2 to 7: velocities (U, V), angle offsets (x, y), then the accelerations there
      U2 = u + h3 * A1; V2 = v + h3 * B1;
      x = h3 * u; y = h3 * v;
      q = x * x; sx = x * (1 + q * (S3 + q * (S5 + q * (S7 + q * S9)))); cx = 1 + q * (C2 + q * (C4 + q * (C6 + q * (C8 + q * C10))));
      q = y * y; sy = y * (1 + q * (S3 + q * (S5 + q * (S7 + q * S9)))); cy = 1 + q * (C2 + q * (C4 + q * (C6 + q * (C8 + q * C10))));
      pa = sa * cx + ca * sx; qa = ca * cx - sa * sx; pb = sb * cy + cb * sy; qb = cb * cy - sb * sy;
      s = pa * qb - qa * pb; c = qa * qb + pa * pb;
      r1 = -V2 * V2 * s - 2 * G * pa; r2 = U2 * U2 * s - G * pb; inv = 1 / (2 - c * c);
      A2 = (r1 - c * r2) * inv; B2 = (2 * r2 - c * r1) * inv;

      U3 = u + h23 * A2; V3 = v + h23 * B2;
      x = h23 * U2; y = h23 * V2;
      q = x * x; sx = x * (1 + q * (S3 + q * (S5 + q * (S7 + q * S9)))); cx = 1 + q * (C2 + q * (C4 + q * (C6 + q * (C8 + q * C10))));
      q = y * y; sy = y * (1 + q * (S3 + q * (S5 + q * (S7 + q * S9)))); cy = 1 + q * (C2 + q * (C4 + q * (C6 + q * (C8 + q * C10))));
      pa = sa * cx + ca * sx; qa = ca * cx - sa * sx; pb = sb * cy + cb * sy; qb = cb * cy - sb * sy;
      s = pa * qb - qa * pb; c = qa * qb + pa * pb;
      r1 = -V3 * V3 * s - 2 * G * pa; r2 = U3 * U3 * s - G * pb; inv = 1 / (2 - c * c);
      A3 = (r1 - c * r2) * inv; B3 = (2 * r2 - c * r1) * inv;

      U4 = u + h12 * (A1 + 4 * A2 - A3); V4 = v + h12 * (B1 + 4 * B2 - B3);
      x = h12 * (u + 4 * U2 - U3); y = h12 * (v + 4 * V2 - V3);
      q = x * x; sx = x * (1 + q * (S3 + q * (S5 + q * (S7 + q * S9)))); cx = 1 + q * (C2 + q * (C4 + q * (C6 + q * (C8 + q * C10))));
      q = y * y; sy = y * (1 + q * (S3 + q * (S5 + q * (S7 + q * S9)))); cy = 1 + q * (C2 + q * (C4 + q * (C6 + q * (C8 + q * C10))));
      pa = sa * cx + ca * sx; qa = ca * cx - sa * sx; pb = sb * cy + cb * sy; qb = cb * cy - sb * sy;
      s = pa * qb - qa * pb; c = qa * qb + pa * pb;
      r1 = -V4 * V4 * s - 2 * G * pa; r2 = U4 * U4 * s - G * pb; inv = 1 / (2 - c * c);
      A4 = (r1 - c * r2) * inv; B4 = (2 * r2 - c * r1) * inv;

      U5 = u + h16 * (18 * A2 - A1 - 3 * A3 - 6 * A4); V5 = v + h16 * (18 * B2 - B1 - 3 * B3 - 6 * B4);
      x = h16 * (18 * U2 - u - 3 * U3 - 6 * U4); y = h16 * (18 * V2 - v - 3 * V3 - 6 * V4);
      q = x * x; sx = x * (1 + q * (S3 + q * (S5 + q * (S7 + q * S9)))); cx = 1 + q * (C2 + q * (C4 + q * (C6 + q * (C8 + q * C10))));
      q = y * y; sy = y * (1 + q * (S3 + q * (S5 + q * (S7 + q * S9)))); cy = 1 + q * (C2 + q * (C4 + q * (C6 + q * (C8 + q * C10))));
      pa = sa * cx + ca * sx; qa = ca * cx - sa * sx; pb = sb * cy + cb * sy; qb = cb * cy - sb * sy;
      s = pa * qb - qa * pb; c = qa * qb + pa * pb;
      r1 = -V5 * V5 * s - 2 * G * pa; r2 = U5 * U5 * s - G * pb; inv = 1 / (2 - c * c);
      A5 = (r1 - c * r2) * inv; B5 = (2 * r2 - c * r1) * inv;

      U6 = u + h8 * (9 * A2 - 3 * A3 - 6 * A4 + 4 * A5); V6 = v + h8 * (9 * B2 - 3 * B3 - 6 * B4 + 4 * B5);
      x = h8 * (9 * U2 - 3 * U3 - 6 * U4 + 4 * U5); y = h8 * (9 * V2 - 3 * V3 - 6 * V4 + 4 * V5);
      q = x * x; sx = x * (1 + q * (S3 + q * (S5 + q * (S7 + q * S9)))); cx = 1 + q * (C2 + q * (C4 + q * (C6 + q * (C8 + q * C10))));
      q = y * y; sy = y * (1 + q * (S3 + q * (S5 + q * (S7 + q * S9)))); cy = 1 + q * (C2 + q * (C4 + q * (C6 + q * (C8 + q * C10))));
      pa = sa * cx + ca * sx; qa = ca * cx - sa * sx; pb = sb * cy + cb * sy; qb = cb * cy - sb * sy;
      s = pa * qb - qa * pb; c = qa * qb + pa * pb;
      r1 = -V6 * V6 * s - 2 * G * pa; r2 = U6 * U6 * s - G * pb; inv = 1 / (2 - c * c);
      A6 = (r1 - c * r2) * inv; B6 = (2 * r2 - c * r1) * inv;

      U7 = u + h44 * (9 * A1 - 36 * A2 + 63 * A3 + 72 * A4 - 64 * A6); V7 = v + h44 * (9 * B1 - 36 * B2 + 63 * B3 + 72 * B4 - 64 * B6);
      x = h44 * (9 * u - 36 * U2 + 63 * U3 + 72 * U4 - 64 * U6); y = h44 * (9 * v - 36 * V2 + 63 * V3 + 72 * V4 - 64 * V6);
      q = x * x; sx = x * (1 + q * (S3 + q * (S5 + q * (S7 + q * S9)))); cx = 1 + q * (C2 + q * (C4 + q * (C6 + q * (C8 + q * C10))));
      q = y * y; sy = y * (1 + q * (S3 + q * (S5 + q * (S7 + q * S9)))); cy = 1 + q * (C2 + q * (C4 + q * (C6 + q * (C8 + q * C10))));
      pa = sa * cx + ca * sx; qa = ca * cx - sa * sx; pb = sb * cy + cb * sy; qb = cb * cy - sb * sy;
      s = pa * qb - qa * pb; c = qa * qb + pa * pb;
      r1 = -V7 * V7 * s - 2 * G * pa; r2 = U7 * U7 * s - G * pb; inv = 1 / (2 - c * c);
      A7 = (r1 - c * r2) * inv; B7 = (2 * r2 - c * r1) * inv;

      // the step: velocities, then the angles and their sines and cosines
      w1[i] = u + h120 * (11 * (A1 + A7) + 81 * (A3 + A4) - 32 * (A5 + A6));
      w2[i] = v + h120 * (11 * (B1 + B7) + 81 * (B3 + B4) - 32 * (B5 + B6));
      x = h120 * (11 * (u + U7) + 81 * (U3 + U4) - 32 * (U5 + U6));
      y = h120 * (11 * (v + V7) + 81 * (V3 + V4) - 32 * (V5 + V6));
      t1[i] += x; t2[i] += y;
      q = x * x; sx = x * (1 + q * (S3 + q * (S5 + q * (S7 + q * S9)))); cx = 1 + q * (C2 + q * (C4 + q * (C6 + q * (C8 + q * C10))));
      q = y * y; sy = y * (1 + q * (S3 + q * (S5 + q * (S7 + q * S9)))); cy = 1 + q * (C2 + q * (C4 + q * (C6 + q * (C8 + q * C10))));
      pa = sa * cx + ca * sx; qa = ca * cx - sa * sx; pb = sb * cy + cb * sy; qb = cb * cy - sb * sy;
      q = 1.5 - 0.5 * (pa * pa + qa * qa); s1[i] = pa * q; c1[i] = qa * q;
      q = 1.5 - 0.5 * (pb * pb + qb * qb); s2[i] = pb * q; c2[i] = qb * q;
    }
  }

  /* The largest distance between two of the n points (x, y). */
  function largestGap(x, y, n) {
    var best = 0, i, j, xi, yi, dx, dy, d2;
    for (i = 0; i < n - 1; i++) {
      xi = x[i]; yi = y[i];
      for (j = i + 1; j < n; j++) {
        dx = xi - x[j]; dy = yi - y[j]; d2 = dx * dx + dy * dy;
        if (d2 > best) best = d2;
      }
    }
    return Math.sqrt(best);
  }

  /* Follow only the two outermost pendulums of a fan (while the fan is narrow they are the pair
     furthest apart) to learn at the moment of release when the fan will have scattered, and how
     small and how large the gap gets if it does not: over the whole look, and over a short visit
     of REGULAR_TOUR seconds. The largest gap is taken up to the end of the second in which such a
     fan then fades, since the readout speaks for the fan until the next one is there. The graph is
     framed, the cycle timed and the fit promised or not from this. */
  var fa = new Float64Array(2), fb = new Float64Array(2), fu = new Float64Array(2), fv = new Float64Array(2);
  var fp = new Float64Array(2), fq = new Float64Array(2), fr = new Float64Array(2), ft = new Float64Array(2);
  function forecast(theta, spread) {
    var steps = Math.round(FORECAST_MAX / H), early = Math.round(REGULAR_TOUR / H), fade = Math.round(FADE_OUT / H), n, dx, dy, d;
    var f = { scatter: null, least: Infinity, most: 0, leastEarly: Infinity, mostEarly: 0 };
    fa[0] = fb[0] = theta - spread / 2; fa[1] = fb[1] = theta + spread / 2;
    for (n = 0; n < 2; n++) { fp[n] = fr[n] = Math.sin(fa[n]); fq[n] = ft[n] = Math.cos(fa[n]); fu[n] = fv[n] = 0; }
    for (n = 0; n <= steps + fade; n++) {
      if (n % SAMPLE_EVERY === 0) {
        dx = fp[0] + fr[0] - fp[1] - fr[1];
        dy = fq[0] + ft[0] - fq[1] - ft[1];
        d = Math.sqrt(dx * dx + dy * dy);
        if (n <= steps) {
          if (d >= SCATTERED) { f.scatter = n * H; return f; }
          if (d < f.least) f.least = d;
          if (n <= early) f.leastEarly = f.least;
        }
        if (d > f.most) f.most = d;
        if (n <= early + fade) f.mostEarly = f.most;
      }
      stepFan(fa, fb, fu, fv, fp, fq, fr, ft, 2);
    }
    return f;
  }

  function degrees(v) { return '$\\mathtt{' + Math.round(v) + '}^\\circ$'; }

  MM.register({
    id: 'double-pendulum',
    title: 'Double pendulums',
    field: 'Mechanics',
    tex: '\\begin{aligned}\\frac{\\mathcal L}{m\\ell^2} = {} & \\dot\\theta_1^2 + \\tfrac12\\dot\\theta_2^2 + \\dot\\theta_1\\dot\\theta_2\\cos(\\theta_1-\\theta_2)\\\\ & {} + \\frac{g}{\\ell}\\,(2\\cos\\theta_1+\\cos\\theta_2)\\end{aligned}',
    plain: 'L/(mℓ²) = θ₁′² + ½θ₂′² + θ₁′θ₂′ cos(θ₁ − θ₂) + (g/ℓ)(2 cos θ₁ + cos θ₂)',
    blurb: '$N$ double pendulums are held out straight and let go together, their angles spread evenly over only $10^{-k}$ radians. For a few seconds they swing as one. But from a high release the gaps grow roughly exponentially, so the fan opens and scatters. A fan ten times narrower lasts only about two seconds longer, on average. The graph follows the largest distance between two lower bobs.',
    hint: 'Below about 80° the gaps grow only in proportion to time.',
    params: [
      { key: 'n', label: 'Pendulums $N$', min: 2, max: N_MAX, step: 1, value: 100 },
      { key: 'k', label: 'Spread $10^{-k}$ rad', min: 1, max: K_MAX, step: 1, value: 4, format: function (v) { return 'k = ' + Math.round(v); } },
      { key: 'angle', label: 'Release angle', min: 30, max: 177, step: 1, value: TOUR[0], format: degrees },
      { key: 'trail', label: 'Trail fading time', min: 0.2, max: 5, step: 0.1, value: 1.5, format: function (v) { return v.toFixed(1) + ' s'; } },
      { key: 'tour', type: 'toggle', label: 'New angle at each release', value: true, drives: ['angle'] }
    ],
    actions: [{ key: 'release', label: 'Release again' }],
    poster: 0,               // the still is made in create(), see the end of it

    create: function (stage) {
      var ctx = stage.canvas.getContext('2d');

      /* ------------------------------------------------------------ the fan */

      var th1 = new Float64Array(N_MAX), th2 = new Float64Array(N_MAX);   // angles (never wrapped)
      var om1 = new Float64Array(N_MAX), om2 = new Float64Array(N_MAX);   // angular velocities
      // sines and cosines of the angles. With y down and the arm as unit, the upper bob is at
      // (sn1, cs1) and the lower bob at (sn1 + sn2, cs1 + cs2).
      var sn1 = new Float64Array(N_MAX), cs1 = new Float64Array(N_MAX);
      var sn2 = new Float64Array(N_MAX), cs2 = new Float64Array(N_MAX);
      var lastX = new Float32Array(N_MAX), lastY = new Float32Array(N_MAX); // where each trail ends
      var vx = new Float32Array(N_MAX * V_MAX), vy = new Float32Array(N_MAX * V_MAX); // this frame's trail vertices
      var gx = new Float64Array(N_MAX), gy = new Float64Array(N_MAX);     // lower bobs at a sample
      var nv = 0;                    // trail vertices recorded this frame

      var N = 2;                     // pendulums in the fan now
      var clock = 0;                 // seconds since this fan was let go
      var steps = 0;                 // integration steps since then
      var phase = PHASE_RUN, phaseLeft = 0;
      var vis = 1;                   // brightness of the fan (0 while it fades between releases)
      var graphVis = 1;              // brightness of the curve and its axes
      var tourAt = 0;

      // the graph of the current release
      var lnGap = new Float32Array(S_MAX);   // natural log of the largest gap, one sample every 1/60 s
      var ns = 0;
      var gapNow = 0;
      var tAxis = 12, yLow = -5;     // the graph spans 0..tAxis seconds and 10^yLow..10 arm lengths
      var tEnd = 12;                 // when this fan starts to fade
      var scatterAt = null;          // when the gap first reached SCATTERED
      var fit = null;                // { slope, intercept, until, age } once the straight part is over

      // Pendulums are drawn in groups of neighbours that share a colour (one path per group).
      var bins = 1, binColor = [], binStart = new Uint16Array(BINS + 1), binOrder = new Uint8Array(BINS);

      function gcd(a, b) { while (b) { var t = a % b; a = b; b = t; } return a; }

      function setBins() {
        var i, c, stride;
        bins = Math.min(N, BINS);
        binColor.length = 0;
        for (i = 0; i < bins; i++) {
          c = U.ramp(bins > 1 ? i / (bins - 1) : 0);
          binColor.push('rgb(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ')');
          binStart[i] = Math.round(i * N / bins);
        }
        binStart[bins] = N;
        // The rods are painted over one another, so paint the groups in an order that hops along
        // the ramp by about the golden section: where rods coincide, no one colour wins.
        stride = Math.max(1, Math.round(bins * 0.618));
        while (gcd(stride, bins) !== 1) stride++;
        for (i = 0; i < bins; i++) binOrder[i] = (i * stride) % bins;
      }

      function sampleGap() {
        var i;
        for (i = 0; i < N; i++) { gx[i] = sn1[i] + sn2[i]; gy[i] = cs1[i] + cs2[i]; }
        gapNow = largestGap(gx, gy, N);
        if (ns < S_MAX) lnGap[ns++] = Math.log(Math.max(gapNow, 1e-300));
        if (scatterAt === null && gapNow >= SCATTERED) scatterAt = steps * H;
        if (!fit && fitWanted && gapNow >= FIT_UNTIL) fitLine();
      }

      /* Least squares of ln(gap) against time over the straight part: from release until the gap
         first reaches FIT_UNTIL. Only a fan that starts narrow enough has a straight part, and only
         one whose gap gets there: from below about 80 degrees it does not (tooWide, calm). */
      var fitWanted = false, tooWide = false, calm = false;
      function fitLine() {
        var n = ns, i, t, y, sx = 0, sy = 0, sxx = 0, sxy = 0, den;
        fitWanted = false;
        if (n < 40) return;
        for (i = 0; i < n; i++) { t = i * SAMPLE_DT; y = lnGap[i]; sx += t; sy += y; sxx += t * t; sxy += t * y; }
        den = n * sxx - sx * sx;
        if (!(den > 0)) return;
        fit = { slope: (n * sxy - sx * sy) / den, intercept: 0, until: (n - 1) * SAMPLE_DT, age: 0 };
        fit.intercept = (sy - fit.slope * sx) / n;
        if (!(fit.slope > 0)) fit = null;
      }

      /* Put a new fan at the release angle, at rest. */
      function release(hold, fadeIn) {
        var p = stage.params, i, a, theta, spread, f, brief;
        N = Math.round(U.clamp(p.n, 2, N_MAX));
        theta = p.angle * Math.PI / 180;
        spread = Math.pow(10, -Math.round(U.clamp(p.k, 1, K_MAX)));
        for (i = 0; i < N; i++) {
          a = theta + (i / (N - 1) - 0.5) * spread;
          th1[i] = th2[i] = a;
          sn1[i] = sn2[i] = Math.sin(a); cs1[i] = cs2[i] = Math.cos(a);
          om1[i] = om2[i] = 0;
        }
        setBins();
        for (i = 0; i < N; i++) { lastX[i] = sn1[i] + sn2[i]; lastY[i] = cs1[i] + cs2[i]; }
        clock = 0; steps = 0; nv = 0;
        ns = 0; scatterAt = null; fit = null;

        f = forecast(theta, spread);
        brief = f.scatter === null && !!p.tour;
        tEnd = f.scatter !== null ? f.scatter + U.clamp(0.9 * f.scatter, 8, 13) : brief ? REGULAR_TOUR : REGULAR_RUN;
        tAxis = tEnd;
        yLow = U.clamp(Math.floor(Math.log(Math.max((brief ? f.leastEarly : f.least) * 0.8, 1e-13)) / Math.LN10), -13, -1);
        // The gap starts at 2 * spread arm lengths: too wide for a straight part if 30 times that
        // is already past FIT_UNTIL. And a fan whose outermost pair stays within half of FIT_UNTIL
        // until the next fan is there is calm: no gap of it will get there, and the readout says so.
        tooWide = 2 * spread * 30 > FIT_UNTIL;
        calm = !tooWide && f.scatter === null && (brief ? f.mostEarly : f.most) < FIT_UNTIL / 2;
        fitWanted = !tooWide && !calm;
        sampleGap();

        phase = hold > 0 ? PHASE_HOLD : PHASE_RUN;
        phaseLeft = hold;
        clearing = hold + CLEAR_FOR;
        vis = fadeIn ? 0 : 1;
        graphVis = fadeIn ? 0 : 1;
      }

      /* ------------------------------------------------------------ layout */

      var L = { cx: 0, cy: 0, R: 10, gx: 0, gy: 0, gw: 10, gh: 10, fs: 12 };

      function layout() {
        var w = Math.max(1, stage.width), h = Math.max(1, stage.height), s = Math.min(w, h);
        var pad = U.clamp(s * 0.03, 12, 28);
        var R, gw, gh, gap, room, total, lo, hi, mid, ix, iy, bx, by, u, k;
        L.fs = U.clamp(s * 0.026, 11, 16) + U.clamp((s - 1000) * 0.01, 0, 3);   // label size, a little larger on a large board

        // Is the disc of radius r about (x, y) clear of the corner rectangle [0, ix] x [0, iy]?
        function clear(x, y, r) {
          var dx = Math.max(0, x - ix), dy = Math.max(0, y - iy);
          return dx * dx + dy * dy >= r * r;
        }

        // A wide board: the graph stands beside the pendulums, if that leaves it a useful width.
        R = h / 2 - pad; gap = pad * 1.6; room = w - 2 * R - 2 * pad - gap;
        if (room >= 150) {
          gw = Math.min(room, Math.max(1.15 * R, 190));
          gh = Math.min(0.62 * gw, h - 2 * pad);
          total = gw + gap + 2 * R;
          L.gx = (w - total) / 2; L.gy = (h - gh) / 2;
          L.cx = L.gx + gw + gap + R; L.cy = h / 2;
          L.R = R; L.gw = gw; L.gh = gh;
          return;
        }

        // A tall board: the graph stands below them, if that leaves it a useful height.
        R = w / 2 - pad; gap = pad * 1.4; room = h - 2 * R - 2 * pad - gap;
        gw = Math.min(1.7 * R, w - 2 * pad);
        if (room >= Math.max(90, 0.4 * gw)) {
          gh = Math.min(0.6 * gw, room);
          total = 2 * R + gap + gh;
          L.cx = w / 2; L.cy = (h - total) / 2 + R;
          L.gx = (w - gw) / 2; L.gy = L.cy + R + gap;
          L.R = R; L.gw = gw; L.gh = gh;
          return;
        }

        // Otherwise the graph takes the top left corner, and the circle of reach moves away from it
        // and shrinks only as much as it must.
        gw = U.clamp(0.3 * s, 132, 300); gh = 0.64 * gw;
        L.gx = pad; L.gy = pad;
        ix = pad + gw + pad * 0.4; iy = pad + gh + pad * 0.4;   // the corner the circle must clear
        lo = 4; hi = Math.max(4, s / 2 - pad);
        for (k = 0; k < 24; k++) {            // the largest circle that fits when pushed into the far corner
          mid = (lo + hi) / 2;
          if (clear(w - pad - mid, h - pad - mid, mid)) lo = mid; else hi = mid;
        }
        R = lo;
        bx = w - pad - R; by = h - pad - R;
        lo = 0; hi = 1;
        for (k = 0; k < 24; k++) {            // slide it from the middle of the board only as far as it must go
          u = (lo + hi) / 2;
          if (clear(U.lerp(w / 2, bx, u), U.lerp(h / 2, by, u), R)) hi = u; else lo = u;
        }
        L.cx = U.lerp(w / 2, bx, hi); L.cy = U.lerp(h / 2, by, hi);
        L.R = R; L.gw = gw; L.gh = gh;
      }

      /* ------------------------------------------------------------ trails
         The lower bobs draw into an offscreen buffer the size of the circle they can reach. The
         buffer is black where nothing has passed and is added to the board, so overlapping trails
         glow. It fades in fixed steps of animation time: a multiplication that leaves colours
         alone, and with each step a subtraction of one level in 255 from half of the buffer,
         because multiplying 8-bit numbers by a factor just below 1 would leave dim trails on the
         board for ever. */

      var trail = null, tctx = null;
      // where the buffer sits: x, y on the canvas in device pixels; side in buffer pixels; scale in
      // buffer pixels per CSS pixel; ox, oy the pivot and unit the arm length, in buffer pixels
      var buf = { x: 0, y: 0, side: 1, scale: 1, ox: 0, oy: 0, unit: 1, lw: 1, glow: 3 };
      var fadeClock = 0, fadeCount = 0;
      var clearing = 0;              // seconds left in which old trails are cleared quickly
      // The part of the buffer that may hold light: columns x0..x1 and rows y0..y1 (none while
      // x1 <= x0), or all of it. A new buffer is black and black fades to black, so until the
      // trails have reached most of the buffer only this part is faded.
      var lit = { x0: 0, y0: 0, x1: 0, y1: 0, all: false };

      function makeTrail() {
        var dpr = stage.dpr || 1, margin = 6, old = trail, was = { side: buf.side, ox: buf.ox, oy: buf.oy, unit: buf.unit };
        var sideCss = 2 * (L.R + margin);
        var scale = Math.min(dpr, 1900 / sideCss);
        var side = Math.max(2, Math.ceil(sideCss * scale));
        var c = document.createElement('canvas'), g, q, lw;
        c.width = side; c.height = side;
        g = c.getContext('2d', { alpha: false });
        g.fillStyle = '#000';
        g.fillRect(0, 0, side, side);
        buf.scale = scale; buf.side = side;
        buf.x = Math.round((L.cx - L.R - margin) * dpr); buf.y = Math.round((L.cy - L.R - margin) * dpr);
        buf.ox = (L.cx * dpr - buf.x) * scale / dpr;
        buf.oy = (L.cy * dpr - buf.y) * scale / dpr;
        buf.unit = L.R / 2 * scale;
        // trails are one pixel wide, a little more on a large board
        lw = L.R / 400;
        buf.lw = (lw < 1.1 ? 1 : Math.min(lw, 1.5)) * scale;
        buf.glow = U.clamp(L.R / 135, 2.2, 4.2) * scale;
        lit.x0 = lit.y0 = lit.x1 = lit.y1 = 0;
        lit.all = !!old;
        if (old) {
          // keep the trails through a resize: copy the old picture, scaled about the pivot
          q = buf.unit / was.unit;
          g.drawImage(old, buf.ox - was.ox * q, buf.oy - was.oy * q, was.side * q, was.side * q);
          old.width = old.height = 1;
        }
        trail = c; tctx = g;
      }

      // the grey that, burnt into the buffer, takes m levels from a dim pixel
      function burnt(m) { var v = Math.round(255 * Math.pow(254 / 255, m)); return 'rgb(' + v + ',' + v + ',' + v + ')'; }

      function fadeTrail(dt) {
        var n, tau = Math.max(0.05, stage.params.trail), half = buf.side >> 1, upper, x, y, w, h, rows;
        if (clearing > 0) { clearing -= dt; if (tau > CLEAR_TAU) tau = CLEAR_TAU; }
        fadeClock += dt;
        n = Math.floor(fadeClock / FADE_STEP);
        if (n <= 0) return;
        fadeClock -= n * FADE_STEP;
        // the steps subtract their level from the two halves of the buffer in turn, the upper half
        // on even counts: each pixel loses 15 levels a second. Of these n steps it takes `upper`.
        upper = (n + 1 - (fadeCount & 1)) >> 1;
        fadeCount = (fadeCount + n) & 1023;
        if (lit.all) { x = 0; y = 0; w = buf.side; h = buf.side; }
        else { x = lit.x0; y = lit.y0; w = lit.x1 - x; h = lit.y1 - y; if (w <= 0 || h <= 0) return; }
        tctx.setTransform(1, 0, 0, 1, 0, 0);
        tctx.globalCompositeOperation = 'source-over';
        tctx.globalAlpha = 1 - Math.exp(-n * FADE_STEP / tau);
        tctx.fillStyle = '#000';
        tctx.fillRect(x, y, w, h);
        tctx.globalAlpha = 1;
        tctx.globalCompositeOperation = 'color-burn';
        rows = Math.min(y + h, half) - y;                 // rows of the lit part in the upper half
        if (upper > 0 && rows > 0) { tctx.fillStyle = burnt(upper); tctx.fillRect(x, y, w, rows); }
        rows = y + h - Math.max(y, half);                 // and in the lower half
        if (n - upper > 0 && rows > 0) { tctx.fillStyle = burnt(n - upper); tctx.fillRect(x, y + h - rows, w, rows); }
        tctx.globalCompositeOperation = 'source-over';
      }

      function trailAlpha() { return U.clamp(4.2 / Math.sqrt(N) + 0.14, 0.3, 1); }

      function drawNewTrail() {
        var g = tctx, s = buf.unit, ox = buf.ox, oy = buf.oy, b, i, j, o, end, glow, x, y, xa, ya, xb, yb, pad;
        if (nv > 0 && vis > 0.003) {
          g.setTransform(1, 0, 0, 1, 0, 0);
          g.globalCompositeOperation = 'lighter';
          // While the fan is only a few pixels across, all its trails fall on one line and cannot
          // get brighter than white. The pile is drawn as one wider stroke as well, so that many
          // pendulums together look heavier than one; it thins out as the fan opens (2 to 8 px).
          glow = U.clamp(1 - (gapNow * s / buf.scale - 2) / 6, 0, 1);
          if (glow > 0) {
            o = (N >> 1) * V_MAX;
            g.globalAlpha = Math.min(1, N * trailAlpha() / 12) * glow * vis;
            g.strokeStyle = '#fff';
            g.lineWidth = buf.glow;
            g.lineJoin = 'round';
            g.lineCap = 'butt';
            g.beginPath();
            g.moveTo(ox + s * lastX[N >> 1], oy + s * lastY[N >> 1]);
            for (j = 0; j < nv; j++) g.lineTo(ox + s * vx[o + j], oy + s * vy[o + j]);
            g.stroke();
          }
          g.globalAlpha = trailAlpha() * vis;
          g.lineWidth = buf.lw;
          g.lineJoin = 'round';
          g.lineCap = 'butt';
          // A group is one path, so trails of a group that coincide are painted once. While the
          // whole fan is narrower than two pixels of the buffer the trails of a group lie within a
          // twentieth of a pixel of each other, and the middle one is drawn for them all.
          for (b = 0; b < bins; b++) {
            g.strokeStyle = binColor[b];
            g.beginPath();
            i = binStart[b]; end = binStart[b + 1];
            if (gapNow * s <= 2) { i = (i + end) >> 1; end = i + 1; }
            for (; i < end; i++) {
              o = i * V_MAX;
              g.moveTo(ox + s * lastX[i], oy + s * lastY[i]);
              for (j = 0; j < nv; j++) g.lineTo(ox + s * vx[o + j], oy + s * vy[o + j]);
            }
            g.stroke();
          }
          g.globalAlpha = 1;
          g.globalCompositeOperation = 'source-over';
          if (!lit.all) {
            // the rectangle these strokes fall in joins the lit part of the buffer
            xa = ya = Infinity; xb = yb = -Infinity;
            for (i = 0; i < N; i++) {
              x = lastX[i]; y = lastY[i];
              if (x < xa) xa = x; if (x > xb) xb = x; if (y < ya) ya = y; if (y > yb) yb = y;
              o = i * V_MAX;
              for (j = 0; j < nv; j++) {
                x = vx[o + j]; y = vy[o + j];
                if (x < xa) xa = x; if (x > xb) xb = x; if (y < ya) ya = y; if (y > yb) yb = y;
              }
            }
            pad = buf.glow / 2 + 2;   // half the widest stroke, and room for its soft edge
            xa = Math.max(0, Math.floor(ox + s * xa - pad)); xb = Math.min(buf.side, Math.ceil(ox + s * xb + pad));
            ya = Math.max(0, Math.floor(oy + s * ya - pad)); yb = Math.min(buf.side, Math.ceil(oy + s * yb + pad));
            if (lit.x1 > lit.x0) { xa = Math.min(xa, lit.x0); xb = Math.max(xb, lit.x1); ya = Math.min(ya, lit.y0); yb = Math.max(yb, lit.y1); }
            lit.x0 = xa; lit.x1 = xb; lit.y0 = ya; lit.y1 = yb;
            if ((xb - xa) * (yb - ya) > 0.8 * buf.side * buf.side) lit.all = true;
          }
        }
        if (nv > 0) for (i = 0; i < N; i++) { lastX[i] = vx[i * V_MAX + nv - 1]; lastY[i] = vy[i * V_MAX + nv - 1]; }
      }

      /* ------------------------------------------------------------ time */

      function nextAngle() {
        tourAt = (tourAt + 1) % TOUR.length;
        if (TOUR[tourAt] === Math.round(stage.params.angle)) tourAt = (tourAt + 1) % TOUR.length;
        stage.setParam('angle', TOUR[tourAt]);
      }

      function update(dt) {
        var run = dt, target, i, o;
        nv = 0;
        if (phase === PHASE_HOLD) {
          phaseLeft -= dt;
          if (vis < 1) vis = Math.min(1, vis + dt / (HOLD * 0.8));
          if (graphVis < 1) graphVis = Math.min(1, graphVis + dt / (HOLD * 0.8));
          if (phaseLeft > 0) run = 0; else { run = -phaseLeft; phase = PHASE_RUN; vis = 1; graphVis = 1; }
        }
        if (run > 0) {
          clock += run;
          target = Math.floor(clock / H + 1e-6);
          while (steps < target) {
            stepFan(th1, th2, om1, om2, sn1, cs1, sn2, cs2, N);
            steps++;
            if (steps % VERTEX_EVERY === 0 && nv < V_MAX) {
              for (i = 0; i < N; i++) {
                o = i * V_MAX + nv;
                vx[o] = sn1[i] + sn2[i];
                vy[o] = cs1[i] + cs2[i];
              }
              nv++;
            }
            if (steps % SAMPLE_EVERY === 0) sampleGap();
          }
          if (fit && fit.age < 1) fit.age = Math.min(1, fit.age + run / 0.5);
        }
        fadeTrail(dt);
        drawNewTrail();

        if (phase === PHASE_RUN && clock >= tEnd) { phase = PHASE_FADE; phaseLeft = FADE_OUT; clearing = FADE_OUT + HOLD + CLEAR_FOR; }
        if (phase === PHASE_FADE) {
          phaseLeft -= dt;
          vis = U.smoothstep(0, 1, phaseLeft / FADE_OUT);
          graphVis = vis;
          if (phaseLeft <= 0) {
            if (stage.params.tour) nextAngle();
            release(HOLD, true);
          }
        }
      }

      /* ------------------------------------------------------------ drawing */

      function rodAlpha() { return U.clamp(1.5 / Math.sqrt(N) + 0.04, 0.1, 0.7); }

      function drawFan() {
        var s = L.R / 2, cx = L.cx, cy = L.cy, b, i, k, r, tight, x, y;
        if (vis <= 0.003) return;
        // rods: thin, painted over one another
        ctx.lineJoin = 'round';
        ctx.lineCap = 'butt';
        ctx.lineWidth = 1;
        ctx.globalAlpha = rodAlpha() * vis;
        for (k = 0; k < bins; k++) {
          b = binOrder[k];
          ctx.strokeStyle = binColor[b];
          ctx.beginPath();
          for (i = binStart[b]; i < binStart[b + 1]; i++) {
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx + s * sn1[i], cy + s * cs1[i]);
            ctx.lineTo(cx + s * (sn1[i] + sn2[i]), cy + s * (cs1[i] + cs2[i]));
          }
          ctx.stroke();
        }
        // While the whole fan is narrower than a few pixels its rods are one line. Painted over one
        // another they would show the colour of whichever came last, so the middle pendulum is drawn
        // over them in chalk, like the white of the coinciding trails; it fades as the fan opens.
        tight = U.clamp(1 - gapNow * s / 3, 0, 1);
        if (tight > 0) {
          i = N >> 1;
          ctx.globalAlpha = 0.9 * tight * vis;
          ctx.strokeStyle = P.chalk;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + s * sn1[i], cy + s * cs1[i]);
          ctx.lineTo(cx + s * (sn1[i] + sn2[i]), cy + s * (cs1[i] + cs2[i]));
          ctx.stroke();
        }
        // lower bobs: their light adds up, so a bob that is really many bobs shows white
        r = U.clamp(L.R * 0.0075, 1.6, 3.2);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = U.clamp(8 / Math.sqrt(N) + 0.1, 0.5, 1) * vis;
        for (b = 0; b < bins; b++) {
          ctx.fillStyle = binColor[b];
          ctx.beginPath();
          for (i = binStart[b]; i < binStart[b + 1]; i++) {
            x = cx + s * (sn1[i] + sn2[i]); y = cy + s * (cs1[i] + cs2[i]);
            ctx.moveTo(x + r, y);
            ctx.arc(x, y, r, 0, TAU);
          }
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
      }

      // "10" with an exponent set as a superscript; returns the width. align: 'left' | 'right'
      function powerOfTen(x, y, e, size, color, align, alpha) {
        var base = e === 0 ? '1' : '10', sup = e === 0 ? '' : (e < 0 ? '−' + (-e) : String(e));
        var wb, ws;
        ctx.font = MM.font(size, 'serif'); wb = ctx.measureText(base).width;
        ctx.font = MM.font(size * 0.72, 'serif'); ws = sup ? ctx.measureText(sup).width : 0;
        if (align === 'right') x -= wb + ws;
        MM.label(ctx, x, y, [base, 'serif'], { size: size, color: color, alpha: alpha });
        if (sup) MM.label(ctx, x + wb, y - size * 0.42, [sup, 'serif'], { size: size * 0.72, color: color, alpha: alpha });
        return wb + ws;
      }

      var TITLES = [
        ['largest gap between two lower bobs, in arm lengths', 'serif'],
        ['largest gap between bobs, in arm lengths', 'serif'],
        ['largest gap, in arm lengths', 'serif'],
        ['largest gap', 'serif']
      ];

      function drawGraph() {
        var fs = L.fs, small = Math.max(11, fs * 0.92);
        var left = L.gx + fs * 2.5, right = L.gx + L.gw - fs * 0.5, top = L.gy + fs * 1.9, bottom = L.gy + L.gh - fs * 1.7;
        var pw = right - left, ph = bottom - top, yHigh = 1;   // the plot spans 10^yLow .. 10^yHigh
        var decades = yHigh - yLow, i, e, y, x, t, every, tick, a, n, stride, v, rate;
        if (pw < 20 || ph < 20) return;
        function X(time) { return left + pw * time / tAxis; }
        function Y(log10) { return bottom - ph * (log10 - yLow) / decades; }

        // title: the longest wording that fits
        ctx.font = MM.font(small, 'serif');
        for (i = 0; i < TITLES.length - 1; i++) if (ctx.measureText(TITLES[i][0]).width <= L.gw - 2) break;
        MM.label(ctx, L.gx, L.gy + small, TITLES[i], { size: small, color: P.dim });

        // axes
        ctx.lineWidth = 1;
        ctx.strokeStyle = U.rgba(P.dim, 0.7);
        ctx.beginPath();
        ctx.moveTo(left, top); ctx.lineTo(left, bottom); ctx.lineTo(right, bottom);
        ctx.stroke();

        a = graphVis;
        // decades
        every = Math.max(1, Math.ceil(fs * 1.5 / (ph / decades)));
        ctx.strokeStyle = P.grid;
        ctx.globalAlpha = a;
        ctx.beginPath();
        for (e = yHigh - 1; e > yLow; e--) { y = Math.round(Y(e)) + 0.5; ctx.moveTo(left + 1, y); ctx.lineTo(right, y); }
        ctx.stroke();
        ctx.globalAlpha = 1;
        // The ceiling of 4 always has its label. The decades are labelled from the first that
        // leaves it room: from 1 on a tall graph, from 0.1 or lower on a short one.
        MM.label(ctx, left - fs * 0.4, Y(LOG10_4) + fs * 0.32, ['4', 'serif'], { size: small, color: P.dim, align: 'right', alpha: a });
        e = Math.min(0, Math.floor(LOG10_4 - small * 1.15 / (ph / decades)));
        for (; e >= yLow; e -= every) powerOfTen(left - fs * 0.4, Y(e) + fs * 0.32, e, small, P.dim, 'right', a);

        // seconds
        tick = tAxis <= 13 ? 2 : tAxis <= 32 ? 5 : tAxis <= 65 ? 10 : 20;
        if (pw / (tAxis / tick) < fs * 2.2) tick *= 2;
        ctx.strokeStyle = U.rgba(P.dim, 0.7 * a);
        ctx.beginPath();
        for (t = 0; t <= tAxis + 1e-6; t += tick) { x = Math.round(X(t)) + 0.5; ctx.moveTo(x, bottom); ctx.lineTo(x, bottom + 3); }
        ctx.stroke();
        for (t = 0; t <= tAxis + 1e-6; t += tick) {
          if (X(t) > right - fs * 1.2 && t > 0) break;
          MM.label(ctx, X(t), bottom + fs * 1.25, [String(t), 'serif'], { size: small, color: P.dim, align: 'center', alpha: a });
        }
        MM.label(ctx, right, bottom + fs * 1.25, ['s', 'serif'], { size: small, color: P.dim, align: 'right', alpha: a });

        ctx.save();
        ctx.beginPath();
        ctx.rect(left, top - 2, pw + 2, ph + 2);
        ctx.clip();

        // the ceiling: two bobs are never more than 4 arm lengths apart
        y = Math.round(Y(LOG10_4)) + 0.5;
        ctx.strokeStyle = U.rgba(P.dim, 0.55 * a);
        ctx.setLineDash([2, 4]);
        ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();

        // the fitted line, over the straight part only
        if (fit) {
          ctx.strokeStyle = U.rgba(P.yellow, 0.95 * a * fit.age);
          ctx.lineWidth = 1.25;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(X(0), Y(fit.intercept / Math.LN10));
          ctx.lineTo(X(fit.until), Y((fit.intercept + fit.slope * fit.until) / Math.LN10));
          ctx.stroke();
        }
        ctx.setLineDash([]);

        // the curve
        n = ns;
        if (n > 0) {
          stride = Math.max(1, Math.floor(tAxis / SAMPLE_DT / (pw * 2)));
          ctx.strokeStyle = U.rgba(P.chalk, 0.95 * a);
          ctx.lineWidth = 1.4;
          ctx.lineJoin = 'round';
          ctx.beginPath();
          for (i = 0; i < n; i += stride) {
            v = Y(lnGap[i] / Math.LN10);
            if (i === 0) ctx.moveTo(X(0), v); else ctx.lineTo(X(i * SAMPLE_DT), v);
          }
          v = Y(lnGap[n - 1] / Math.LN10);
          ctx.lineTo(X((n - 1) * SAMPLE_DT), v);
          ctx.stroke();
          ctx.fillStyle = U.rgba(P.chalk, a);
          ctx.beginPath();
          ctx.arc(X((n - 1) * SAMPLE_DT), Math.max(top, Math.min(bottom, v)), 2.2, 0, TAU);
          ctx.fill();
        }
        ctx.restore();

        // the fitted rate in words, where there is room for it beside the curve
        if (fit) {
          rate = ['×10 every ', 'serif', (Math.LN10 / fit.slope).toFixed(2), 'mono', ' s', 'serif'];
          ctx.font = MM.font(small, 'serif');
          if (ctx.measureText('×10 every 0.00 s').width <= 0.6 * pw) {
            MM.label(ctx, right - 2, bottom - fs * 0.55, rate, { size: small, color: P.yellow, align: 'right', alpha: a * fit.age });
          }
        }
      }

      function draw() {
        var dpr = stage.dpr || 1, q = dpr / buf.scale;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.clearRect(0, 0, stage.canvas.width, stage.canvas.height);

        // trails: the buffer is added to a square of bare board
        if (trail) {
          ctx.fillStyle = P.board;
          ctx.fillRect(buf.x, buf.y, buf.side * q, buf.side * q);
          ctx.globalCompositeOperation = 'lighter';
          if (Math.abs(q - 1) < 1e-6) ctx.drawImage(trail, buf.x, buf.y);
          else ctx.drawImage(trail, buf.x, buf.y, buf.side * q, buf.side * q);
          ctx.globalCompositeOperation = 'source-over';
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        // the circle the lower bobs cannot leave
        ctx.lineWidth = 1;
        ctx.strokeStyle = U.rgba(P.chalk, 0.13);
        ctx.beginPath();
        ctx.arc(L.cx, L.cy, L.R, 0, TAU);
        ctx.stroke();

        drawFan();

        // the pivot
        ctx.fillStyle = P.chalk;
        ctx.beginPath();
        ctx.arc(L.cx, L.cy, U.clamp(L.R * 0.008, 2, 3.5), 0, TAU);
        ctx.fill();

        drawGraph();
      }

      function report() {
        var line = 't = ' + clock.toFixed(1) + ' s    largest gap ' + (gapNow >= 0.01 ? gapNow.toFixed(2) : gapNow.toExponential(1));
        if (fit) line += '\nfit: gap $\\propto e^{\\lambda t}$, $\\lambda$ = ' + fit.slope.toFixed(2) + ' per s';
        else if (fitWanted) line += '\nfit: once the gap reaches ' + FIT_UNTIL;
        else if (calm) line += '\nfit: none, no gap reaches ' + FIT_UNTIL;
        else line += '\nfit: none, the fan starts too wide';
        stage.readout(line);
      }

      /* ------------------------------------------------------------ start */

      layout();
      makeTrail();
      release(0, false);
      // The first frame shows the fan already on its way, so its first moments are run now, in
      // strides of 1/15 s. A viewer who asked for less motion gets a still of the fan as it
      // scatters: the core then draws one frame of 1/30 s, which ends at STILL_AT, and stops.
      (function () {
        var left = stage.reducedMotion ? STILL_AT - 1 / 30 : PRE_ROLL, dt;
        while (left > 1e-9) { dt = Math.min(left, 1 / 15); update(dt); left -= dt; }
      })();

      return {
        frame: function (t, dt) {
          if (dt > 0) update(dt);
          draw();
          report();
        },
        resize: function () {
          layout();
          makeTrail();
        },
        param: function (key) {
          if (key === 'trail' || key === 'tour') return;
          if (key === 'angle') stage.setParam('tour', false);   // the viewer chose the angle
          release(HOLD, false);
        },
        action: function (key) {
          if (key !== 'release') return;
          if (stage.params.tour) nextAngle();
          release(HOLD * 0.6, false);
        },
        destroy: function () {
          if (trail) { trail.width = trail.height = 1; trail = null; tctx = null; }
        },
        // A read-only look at the simulation, for the numerical checks in out/double-pendulum/ and
        // out/fix/double-pendulum/.
        probe: function () {
          return {
            n: N, steps: steps, clock: clock, phase: phase, h: H, g: G, tEnd: tEnd, scatterAt: scatterAt, gap: gapNow,
            fit: fit ? { slope: fit.slope, intercept: fit.intercept, until: fit.until } : null,
            fitWanted: fitWanted, tooWide: tooWide, calm: calm,
            theta1: Array.prototype.slice.call(th1, 0, N), theta2: Array.prototype.slice.call(th2, 0, N),
            omega1: Array.prototype.slice.call(om1, 0, N), omega2: Array.prototype.slice.call(om2, 0, N),
            sin1: Array.prototype.slice.call(sn1, 0, N), cos1: Array.prototype.slice.call(cs1, 0, N),
            sin2: Array.prototype.slice.call(sn2, 0, N), cos2: Array.prototype.slice.call(cs2, 0, N),
            lnGap: Array.prototype.slice.call(lnGap, 0, ns),
            // the integrator alone: one pendulum [theta1, theta2, omega1, omega2] advanced by count steps
            integrate: function (state, count) {
              var a = new Float64Array([state[0]]), b = new Float64Array([state[1]]), u = new Float64Array([state[2]]), v = new Float64Array([state[3]]);
              var p = new Float64Array([Math.sin(state[0])]), q = new Float64Array([Math.cos(state[0])]);
              var r = new Float64Array([Math.sin(state[1])]), t = new Float64Array([Math.cos(state[1])]);
              while (count-- > 0) stepFan(a, b, u, v, p, q, r, t, 1);
              return [a[0], b[0], u[0], v[0]];
            }
          };
        }
      };
    }
  });
})();
