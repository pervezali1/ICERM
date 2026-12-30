/*
 * Plate: Julia sets of z -> z^2 + c.
 *
 * Fix a complex number c and iterate f(z) = z^2 + c. The filled Julia set K_c is the set of starting
 * points whose orbits stay bounded; the Julia set J_c is its boundary. J_c is connected exactly when
 * the orbit of the critical point 0 stays bounded, that is, when c lies in the Mandelbrot set M;
 * otherwise J_c is a Cantor set, a dust of points (Fatou and Julia, 1918-19).
 *
 * What the shader draws, for every pixel z_0 of the board:
 *   - It iterates until |z_n| > 256 (at most 300 steps). Outside K_c the potential
 *         G(z_0) = lim 2^-n ln|z_n|
 *     is positive and satisfies G(f(z)) = 2 G(z). The smooth escape count
 *         nu = n - log2( ln|z_n| / ln 256 ),   which is log2( ln 256 / G(z_0) ) to within 1e-5,
 *     does not jump where n does. It picks the chalk colour, and the thin lines are its level curves
 *     nu = 5, 6, 7, ...: one more step before escape per line, and f carries each line onto the next
 *     one out. Since |grad nu| = 1 / (d ln 2) with d as below, the lines are drawn with an even width.
 *   - Along the orbit dz_{n+1}/dz_0 = 2 z_n dz_n/dz_0, so |dz_n/dz_0| is the product of the 2|z_k|.
 *     Then  d = |z_n| ln|z_n| / |dz_n/dz_0|  estimates the distance from z_0 to J_c (it is G / |grad G|,
 *     within a factor 2 of the true distance near a connected set, by the Koebe quarter theorem).
 *     Pixels within about a pixel of the set are drawn chalk white: that line is J_c.
 *   - A point still within |z| <= 256 after 300 steps is judged by the same estimate. It obeys
 *     d(z_0) = d(z_n) / |dz_n/dz_0|, and the true distance from a point inside K_c to J_c is at most
 *     4 times that expression (Koebe again, where f^n is one-to-one around z_0). While z_n is bounded
 *     d(z_n) is not known, and the shader puts 0.3 for it; inside K_c it would be the distance from
 *     the attracting cycle to the edge of its basin, between 0.04 and 1 in these sets. In a basin of
 *     attraction the derivative dies away, d is huge and the board stays bare: the inside of K_c.
 *     In a dust the orbit has been thrown about by the set for all 300 steps, the derivative is
 *     enormous and the pixel is white. For c just outside M some points linger near a cycle that
 *     repels only weakly; they stay dark until they leave.
 *
 * The path of c. The map z -> z^2 + c has a fixed point of multiplier mu when c = (mu/2)(1 - mu/2);
 * |mu| < 1 is the main cardioid of M. Here mu = rho e^{2 pi i t}: for rho a little above 1 the loop
 * runs just outside the cardioid (near t = 0 it dips inside, where the other fixed point attracts),
 * through the bulbs attached to it near t = 1/2, 1/3, 1/4, ... and out of M in between. The fixed
 * point alpha = mu/2 turns the set around it by the fraction t of a turn at each step, which is why
 * q arms meet there when c sits in the p/q bulb.
 *
 * Every Julia set on such a loop lies in |z| <= 1 + rho/2 (the escape radius (1 + sqrt(1 + 4|c|))/2
 * at t = 1/2, where it is attained by the fixed point beta = 1 + rho/2).
 *
 * What the plate says about c (see verdict below). "connected" only when c is in M for certain: inside
 * the main cardioid or the period-2 disc, or with an attracting cycle, shown to exist by a small
 * disc that p steps of the map carry into itself. "dust" only when the orbit of 0 leaves |z| <= 2
 * for certain: a running bound on the rounding error of the orbit must leave no doubt, and the step
 * of escape is given only when the bound settles the step as well. In every other case c is
 * "at the edge of M": on it to within rounding (the whole loop rho = 1), or too close to it for
 * 20000 steps in double precision to tell. That is not rare: on the loop rho = 1.1 it happens at
 * 1274 of the 2^20 places that the tour visits. Long arithmetic (out/fix/julia/math/edge_dist.py,
 * edge_inside.py) finds 1209 of them outside M, each within 1e-12 of it, and 58 inside M with a
 * point outside it within 3e-5: their cycles are longer than the 512 steps that are looked for, or
 * draw the orbit in too slowly. The other 7 stay open after 200000 steps.
 *
 * The tour (see makeTour below). Left alone, c goes round its loop in steps of 2^-20 of a turn, and
 * what is said about it is always the verdict for the c that is shown. Near every crossing of the
 * edge of M the loop also cuts through tiny copies of M, at every scale, so that at an even speed
 * the word would change for a frame or two, dozens of times per loop. The tour therefore reads the
 * verdicts ahead of c, steps over each stretch on which the verdict would not last long enough to
 * be read, and slows to a twentieth of the top speed around each crossing that it does make, so
 * that the change in the picture can be watched.
 */
(function () {
  'use strict';

  var U = MM.util, P = MM.palette, TAU = U.TAU;

  var MAX_ITER = 300;        // steps per pixel in the shader
  var BAILOUT = 256;         // escape radius; large, so that the smooth count really is smooth
  var CRIT_ITER = 20000;     // how long the orbit of 0 is followed before the question is left open
  var LOOP_ITER = 1500;      // the same, for colouring the loop on the map (720 points, so cheaper)
  var CYCLE_MAX = 512;       // the longest attracting cycle that is looked for
  var LOOP_STEPS = 720;
  var RHO_MAX = 1.4;

  // the window of the inset map of the Mandelbrot set
  var MAP = { re0: -2.1, re1: 0.78, im0: -1.24, im1: 1.24 };
  var MAP_ASPECT = (MAP.im1 - MAP.im0) / (MAP.re1 - MAP.re0);

  /* How far the pictures reach, over all loops with rho <= 1.4 (computed in out/julia/skyline-table.js
     and level-table.js). The union of the Julia sets satisfies |Re z| <= 1.7 and
     |Im z| <= SKYLINE[floor(|Re z| / 0.05)]; the layout keeps the labels, the map and the full-screen
     button outside that outline, so no set on any loop runs into them. The outermost level curve
     that is drawn, nu = 5, stays within |Re z| <= 1.75 and |Im z| <= 1.37; the layout keeps that
     box on the board. (Each set is symmetric under z -> -z and the family under conjugation, so one
     quadrant describes all four.) */
  var SKYLINE = [1.26, 1.26, 1.26, 1.26, 1.25, 1.23, 1.20, 1.19, 1.19, 1.19, 1.19, 1.18, 1.18, 1.18, 1.18, 1.18, 1.16, 1.14,
    1.13, 1.10, 1.07, 1.04, 0.99, 0.93, 0.85, 0.82, 0.78, 0.74, 0.69, 0.63, 0.54, 0.47, 0.37, 0.26];
  var SET_X = 1.7, REACH_X = 1.75, REACH_Y = 1.37;

  var LN2 = Math.LN2, LN_BAILOUT = Math.log(BAILOUT), BAILOUT2 = BAILOUT * BAILOUT;

  /* e^{2 pi i t}, exact at quarter turns so that c = 1/4 and c = -3/4 are hit exactly */
  function cis(turn, out) {
    var q = turn * 4, k = Math.round(q);
    if (Math.abs(q - k) < 1e-9) {
      k = ((k % 4) + 4) % 4;
      out[0] = k === 0 ? 1 : k === 2 ? -1 : 0;
      out[1] = k === 1 ? 1 : k === 3 ? -1 : 0;
    } else {
      out[0] = Math.cos(TAU * turn);
      out[1] = Math.sin(TAU * turn);
    }
    return out;
  }

  /* c = (mu/2)(1 - mu/2) with mu = rho e^{2 pi i t} */
  function cOf(rho, turn, out) {
    cis(turn, out);
    var hx = rho * out[0] / 2, hy = rho * out[1] / 2;
    out[0] = hx * (1 - hx) + hy * hy;
    out[1] = hy * (1 - 2 * hx);
    return out;
  }

  /* The inverse: mu = 1 - sqrt(1 - 4c), the multiplier of smaller modulus (principal square root). */
  function muOf(cx, cy, out) {
    var a = 1 - 4 * cx, b = -4 * cy, r = Math.sqrt(a * a + b * b);
    var sx = Math.sqrt(Math.max(0, (r + a) / 2)), sy = Math.sqrt(Math.max(0, (r - a) / 2));
    if (b < 0) sy = -sy;
    out[0] = 1 - sx;
    out[1] = -sy;
    return out;
  }

  var CONNECTED = 1, DUST = 2, EDGE = 3;

  /* Is there, for certain, an attracting cycle of z -> z^2 + c near (x, y), of a period that divides p?
     Newton's method first moves the point to where f^p(z) = z as nearly as rounding allows. Then comes
     the proof. A closed disc round z is carried through the p steps: if |w - w0| <= r then
     |f(w) - f(w0)| <= (2|w0| + r) r, to which the rounding of the step is added, and 3e-15 for c
     being off, as in verdict below. If what comes back lies inside the disc it set out as, f^p maps
     that disc into itself; then it has one fixed point there (Rouche) and the fixed point attracts
     (Schwarz's lemma): f has an attracting cycle. The radius tried is the one that leaves the most
     room. To second order the disc comes back with the radius res + d rad + N rad^2, where res is
     what rounding adds on the way, d = |(f^p)'(z)| and N sums the squares that the bound above adds;
     with |f^p(z) - z| that is least, measured against rad, at rad = sqrt((|f^p(z) - z| + res) / N). */
  function cycle(cx, cy, x, y, p) {
    var pass, k, wx, wy, dx, dy, t, u, r2, a, d, N, res, m2, rad, step2, before = Infinity, last = false, found = false;
    for (pass = 1; pass <= 24; pass++) {
      wx = x; wy = y;        // f^k(z)
      dx = 1; dy = 0;        // its derivative in z
      d = 1; N = 0; res = 0;
      for (k = 0; k < p; k++) {
        r2 = wx * wx + wy * wy;
        if (!(r2 < 1e6)) break;
        if (last) {
          a = 2 * Math.sqrt(r2);
          N = a * N + d * d;
          res = a * res + 5e-16 * r2 + 4e-15;
          d *= a;
        }
        t = 2 * (wx * dx - wy * dy);
        dy = 2 * (wx * dy + wy * dx);
        dx = t;
        t = wx * wx - wy * wy + cx;
        wy = 2 * wx * wy + cy;
        wx = t;
      }
      if (k < p) break;      // it flew off
      wx -= x; wy -= y;      // F = f^p(z) - z
      if (last) {
        res += Math.sqrt(wx * wx + wy * wy);
        rad = Math.sqrt(res / N);
        if (2 * res < (1 - d) * rad) {       // there is room: carry the disc round
          wx = x; wy = y; a = rad;
          for (k = 0; k < p; k++) {
            r2 = wx * wx + wy * wy;
            a = 1.000000001 * (2 * Math.sqrt(r2) + a) * a + 5e-16 * r2 + 4e-15;
            t = wx * wx - wy * wy + cx;
            wy = 2 * wx * wy + cy;
            wx = t;
          }
          wx -= x; wy -= y;
          found = Math.sqrt(wx * wx + wy * wy) + a < 0.999999 * rad;
          pass++;
        }
        break;
      }
      dx -= 1;               // F'
      m2 = dx * dx + dy * dy;
      if (!(m2 > 1e-24)) break;
      t = (wx * dx + wy * dy) / m2;      // the Newton step F / F'
      u = (wy * dx - wx * dy) / m2;
      x -= t;
      y -= u;
      step2 = t * t + u * u;
      // settled, or as near as rounding lets it get: the next pass measures what was found
      if (step2 <= 1e-28 * (1 + x * x + y * y) || (pass > 3 && step2 < 1e-12 && step2 >= before)) last = true;
      before = step2;
    }
    cycle.work = pass * p;
    return found;
  }

  /* What is certain about c. CONNECTED: c is in M, because it lies inside the main cardioid or the
     period-2 disc, or because z -> z^2 + c has an attracting cycle (the orbit of 0 then stays bounded:
     it is drawn to the cycle). DUST: the orbit of 0 leaves |z| <= 2, from where it only grows
     (|z^2 + c| >= |z|^2 - |c| > |z| once |z| > 2 >= |c|), so c is outside M. EDGE: neither could be
     shown in maxIter steps; then c is within rounding of the edge of M, or too close to it for that
     many steps of this arithmetic. err is a bound on the distance between the computed z_n and the
     true one; it grows by the factor 2|z_n| at each step and by the rounding of the step, and it
     allows for c being off by 3e-15, which covers the rounding in c = c(rho, t). A step counts as
     outside only if |z_n| - err > 2 (the factors 1 +- 1e-9 make up for the rounding of the bound
     and of the two tests themselves).
     verdict.step is the first n with |z_n| > 2 when the bound settles that too, otherwise 0. The search
     for a cycle is Brent's: the orbit is compared with a point of its own past, and when it returns
     close to it after p steps, Newton's method looks for a cycle of period p there. A search takes at
     most 25 p steps, and it is begun only if with it all the searches stay within maxIter steps: so
     a verdict never takes more than 2 maxIter steps, and the loop on the map, with its 1500, looks
     for short cycles only. verdict.work counts the steps taken. */
  function verdict(cx, cy, maxIter) {
    var xm = cx - 0.25, ay = Math.abs(cy), q = xm * xm + cy * cy, t, band;
    verdict.step = 0;
    verdict.work = 0;
    // the cardioid: q (q + Re c - 1/4) < (Im c)^2 / 4 inside it. The band is 4e-15 times a bound for the gradient.
    t = q * (q + xm) - 0.25 * cy * cy;
    band = 4e-15 * (q * (4 * Math.abs(xm) + 1) + 2 * xm * xm + ay * (4 * q + 2 * Math.abs(xm) + 0.5)) + 1e-28;
    if (t < -band) return CONNECTED;
    if (t <= band) return EDGE;
    // the disc |c + 1| < 1/4
    t = (cx + 1) * (cx + 1) + cy * cy - 0.0625;
    if (t < -3e-15) return CONNECTED;
    if (t <= 3e-15) return EDGE;
    var x = 0, y = 0, r2, r, n, err = 0, sure = true;
    var px = 0, py = 0, since = 0, mark = 8, near = 1e-6, tries = 0;
    for (n = 0; n < maxIter; n++) {
      r2 = x * x + y * y;
      r = Math.sqrt(r2);
      if (r + err > 1.999999999) {             // z_n may be outside |z| <= 2
        if (0.999999999 * r - err > 2) {       // it is
          verdict.step = sure ? n : 0;
          verdict.work += n;
          return DUST;
        }
        sure = false;
        if (r > 1e6) break;
      }
      err = 1.000000001 * (2 * r + err) * err + 5e-16 * r2 + 4e-15;
      t = x * x - y * y + cx;
      y = 2 * x * y + cy;
      x = t;
      since++;
      if (since <= CYCLE_MAX && (x - px) * (x - px) + (y - py) * (y - py) < near && verdict.work + 25 * since <= maxIter) {
        if (cycle(cx, cy, x, y, since)) {
          verdict.work += cycle.work + n;
          return CONNECTED;
        }
        verdict.work += cycle.work;
        near = ++tries > 6 ? 0 : near / 100;      // look closer the next time; give up after seven tries
      }
      if (since === mark) { px = x; py = y; mark *= 2; since = 0; }
    }
    verdict.work += n;
    return EDGE;
  }

  /* For the map: distance estimate from c to the Mandelbrot set, |z| ln|z| / |dz/dc|, or -1 inside. */
  function mandelDistance(cx, cy) {
    var xm = cx - 0.25, q = xm * xm + cy * cy;
    if (q * (q + xm) <= 0.25 * cy * cy) return -1;
    if ((cx + 1) * (cx + 1) + cy * cy <= 0.0625) return -1;
    var x = 0, y = 0, dx = 0, dy = 0, t, r2, r;
    for (var n = 0; n < 256; n++) {
      t = 2 * (x * dx - y * dy) + 1;
      dy = 2 * (x * dy + y * dx);
      dx = t;
      t = x * x - y * y + cx;
      y = 2 * x * y + cy;
      x = t;
      r2 = x * x + y * y;
      if (r2 > 1e6) { r = Math.sqrt(r2); return r * Math.log(r) / Math.sqrt(dx * dx + dy * dy); }
    }
    return -1;
  }

  /* ------------------------------------------------------------------ the tour of c round its loop */

  var CELLS = 1048576;                   // c goes round in steps of 2^-20 of a turn
  var SLOW = 0.05;                       // its pace at a crossing of the edge of M, as a share of the top speed
  var SLOW_CELLS = Math.round(CELLS / 2400);   // it keeps that pace at least this far on either side of a crossing,
  var ZONE_CELLS = Math.round(CELLS / 160);    // and is back at the top speed this far from it
  var HOLD = 1;                          // seconds: a verdict that would show for less at the slow pace is stepped over
  var SCOUT_RATE = 1.2e7;                // steps of the orbit of 0 that the scout takes per second
  var MEMORY = 16384;                    // the scout remembers the verdicts of the last cells it read (a power of two)

  /* The tour keeps to the cells k / CELLS of the loop. A scout runs ahead of c and reads the verdict
     of every cell. c carries one verdict at a time and stops only on cells that have it:
       - a stretch of cells with other verdicts that is shorter than `need` cells is stepped over;
       - when a stretch reaches `need` cells, the commoner of the two other verdicts in it takes
         over, from its first cell there. That is a crossing: c slows down around it.
     `need` is the distance c covers in HOLD seconds at the slow pace, and c keeps the slow pace for
     at least half of `need` on either side of a crossing. So a verdict that holds all through the
     `need` cells that bring it in shows for half of HOLD at the very least. On every loop that the
     slider can set, at four top speeds (out/fix/julia/math/tour-scan.js), no verdict showed for
     less than 0.7 s: long enough to be read.
     The scout works at SCOUT_RATE, which keeps the work of a frame within bounds. Before a step of
     c it must have settled what happens at the next cell; in the time the step takes anyway it
     reads on, up to ZONE_CELLS + `need` cells ahead. The nearest stretch that it has not settled
     may be a crossing, and c keeps its pace accordingly. So each step of c takes the time its pace
     asks for, or the time the scout needed for it, whichever is longer; the second only counts
     where the edge of M is so near that verdicts are dear. Everything is counted in cells and in
     seconds, never in frames: the same seconds lead to the same place at any frame rate. */
  function makeTour() {
    var rho = NaN, speed = NaN, shown = NaN;   // the loop and top speed the plan is for; the place last given out
    var cell = 0;                              // where c is
    var bank = 0, work = 0;                    // seconds not yet spent; steps the scout has taken for the step in hand
    var behind = -Infinity;                    // the cell where c last crossed
    var head = 0, carried = 0;                 // the scout: the next cell it reads, and the verdict c will carry there
    var memory = new Uint8Array(MEMORY), read = 0;
    var from = -1, first = [0, 0, 0, 0], count = [0, 0, 0, 0];   // the stretch without the carried verdict that the scout is in
    var need = 1, slow = SLOW_CELLS;           // cells: the stretch that brings a new verdict in; how far the slow pace reaches
    var at = [], to = [], now = [];            // the plan: on reaching cell at[i], c goes to cell to[i]; its verdict is then now[i] (0: as before)
    var edges = [];                            // the cells at[i] of the crossings in the plan
    var tmp = [0, 0];

    function look(k) {
      if (k < read) return memory[k & (MEMORY - 1)];
      cOf(rho, (k % CELLS) / CELLS, tmp);
      var v = verdict(tmp[0], tmp[1], CRIT_ITER);
      work += 20 + verdict.work;
      memory[k & (MEMORY - 1)] = v;
      read = k + 1;
      return v;
    }

    // the scout reads one more cell
    function scout() {
      var k = head, v = look(k), a, b;
      if (v === carried) {
        if (from >= 0) { at.push(from); to.push(k); now.push(0); from = -1; }
      } else {
        if (from < 0) { from = k; count[1] = count[2] = count[3] = 0; }
        if (!count[v]++) first[v] = k;
        if (k - from + 1 >= need) {
          a = carried === 1 ? 2 : 1;
          b = carried === 3 ? 2 : 3;
          if (count[b] > count[a] || (count[b] === count[a] && first[b] < first[a])) a = b;
          at.push(from); to.push(first[a]); now.push(a);
          edges.push(from);
          carried = a;
          head = first[a];      // the cells after it are read again, now for the new verdict
          from = -1;
        }
      }
      head++;
    }

    // the scout plans afresh from where c is (what it remembers of the cells ahead, it need not read again)
    function plan() {
      carried = look(cell);
      head = cell + 1;
      from = -1;
      at.length = to.length = now.length = edges.length = 0;
      need = Math.max(8, Math.min(MEMORY - ZONE_CELLS - 64, Math.round(HOLD * SLOW * speed / 60 * CELLS)));
      slow = Math.max(SLOW_CELLS, need / 2);
    }

    // the share of the top speed at which c leaves its cell: slow near a crossing, behind it or ahead of it,
    // and the nearest place where the scout has not settled the verdict counts as one
    function pace() {
      var d = cell - behind, e = (edges.length ? edges[0] : from >= 0 ? from : head) - cell;
      if (e < d) d = e;
      return d <= slow ? SLOW : d >= ZONE_CELLS ? 1 : SLOW + (1 - SLOW) * (d - slow) / (ZONE_CELLS - slow);
    }

    function step() {
      var i;
      cell++;
      if (at.length && at[0] === cell) {
        cell = to[0];
        if (now[0]) { behind = cell; edges.shift(); }
        at.shift(); to.shift(); now.shift();
      }
      if (cell >= CELLS) {      // a lap is closed: count from the start again
        cell -= CELLS; head -= CELLS; read -= CELLS; behind -= CELLS;
        if (from >= 0) { from -= CELLS; first[1] -= CELLS; first[2] -= CELLS; first[3] -= CELLS; }
        for (i = 0; i < at.length; i++) { at[i] -= CELLS; to[i] -= CELLS; }
        for (i = 0; i < edges.length; i++) edges[i] -= CELLS;
      }
    }

    /* dt seconds of travel on the loop r from the place t (in turns), at the top speed v (loops a minute).
       Returns the new place. */
    return function (dt, r, t, v) {
      var cost, reach, settled;
      if (r !== rho || t !== shown) {          // c was put somewhere else: take it from there
        rho = r;
        speed = v;
        cell = read = Math.round(t * CELLS) % CELLS;
        behind = -Infinity;
        bank = work = 0;
        plan();
      } else if (v !== speed) {
        speed = v;
        plan();
      }
      bank += dt;
      reach = ZONE_CELLS + need;
      for (;;) {
        for (;;) {
          // settled: the next cell is read, and no stretch that is still open begins at it or before it
          settled = head > cell + 1 && (from < 0 || from > cell + 1);
          if (!settled) {
            if (work >= bank * SCOUT_RATE) break;            // the scout must read on, as fast as it may
          } else if (head > cell + reach || work >= 60 / (speed * CELLS * pace()) * SCOUT_RATE) break;
          scout();                                           // or it reads on while the step of c leaves it the time
        }
        if (!settled) break;                                 // c waits for the scout
        cost = Math.max(60 / (speed * CELLS * pace()), work / SCOUT_RATE);   // seconds to the next cell
        if (bank < cost) break;
        bank -= cost;
        work = 0;
        step();
      }
      shown = cell / CELLS;
      return shown;
    };
  }

  function glsl(x) { var s = String(x); return /[.e]/.test(s) ? s : s + '.0'; }
  function vec3(hex) { var c = U.hexToRgb(hex); return 'vec3(' + glsl(c[0] / 255) + ', ' + glsl(c[1] / 255) + ', ' + glsl(c[2] / 255) + ')'; }

  var VERTEX = 'attribute vec2 a_pos;\nvoid main() { gl_Position = vec4(a_pos, 0.0, 1.0); }\n';

  var FRAGMENT = [
    'precision highp float;',
    'uniform vec2 u_c;        // the parameter c',
    'uniform vec2 u_center;   // the pixel that shows z = 0',
    'uniform float u_unit;    // complex units per pixel',
    'uniform float u_line;    // complex units per CSS pixel: the measure for line widths',
    'const int MAX_ITER = ' + MAX_ITER + ';',
    'const float N = ' + glsl(MAX_ITER) + ';',
    'const float BAILOUT2 = ' + glsl(BAILOUT2) + ';',
    'const float LN_BAILOUT = ' + glsl(LN_BAILOUT) + ';',
    'const vec3 BOARD = ' + vec3(P.board) + ';',
    'const vec3 CHALK = ' + vec3(P.chalk) + ';',
    // the chalk spectrum of MM.util.ramp(t, true): blue, green, yellow, orange, pink, violet and round again
    'vec3 ramp(float t) {',
    '  float x = fract(t) * 6.0;',
    '  vec3 c = mix(' + vec3(P.blue) + ', ' + vec3(P.green) + ', clamp(x, 0.0, 1.0));',
    '  c = mix(c, ' + vec3(P.yellow) + ', clamp(x - 1.0, 0.0, 1.0));',
    '  c = mix(c, ' + vec3(P.orange) + ', clamp(x - 2.0, 0.0, 1.0));',
    '  c = mix(c, ' + vec3(P.pink) + ', clamp(x - 3.0, 0.0, 1.0));',
    '  c = mix(c, ' + vec3(P.violet) + ', clamp(x - 4.0, 0.0, 1.0));',
    '  return mix(c, ' + vec3(P.blue) + ', clamp(x - 5.0, 0.0, 1.0));',
    '}',
    'void main() {',
    '  vec2 z = (gl_FragCoord.xy - u_center) * u_unit;',
    '  float r2 = dot(z, z);',
    '  float m2 = 1.0;   // |dz_n/dz_0|^2, the product of the 4 |z_k|^2',
    '  float n = 0.0;',
    '  for (int i = 0; i < MAX_ITER; i++) {',
    '    if (r2 > BAILOUT2) break;',
    '    m2 = clamp(4.0 * r2 * m2, 1.0e-30, 1.0e30);',
    '    z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + u_c;',
    '    r2 = dot(z, z);',
    '    n += 1.0;',
    '  }',
    // Distance to the Julia set, in CSS pixels: |z| ln|z| / |dz/dz_0| once the orbit is far out. While the
    // orbit is still bounded the same estimate reads d(z_n) / |dz_n/dz_0|, and 0.3 stands in for d(z_n).
    '  float d = max(0.3, 0.5 * sqrt(r2) * log(max(r2, 1.0))) / (sqrt(m2) * u_line);',
    '  vec3 col = BOARD;',
    '  if (r2 > BAILOUT2) {',
    '    float nu = n - log2(0.5 * log(r2) / LN_BAILOUT);   // smooth escape count',
    // colour by escape count, brighter towards the set
    '    float glow = 0.62 * (1.0 - exp(-max(nu - 4.4, 0.0) / 4.0));',
    // level curves of nu: |grad nu| = 1 / (d ln 2), so neighbouring curves are d ln 2 apart
    '    float gap = d * 0.6931472;',
    '    float off = abs(nu - floor(nu + 0.5)) * gap;',
    '    float curve = (1.0 - smoothstep(0.3, 1.0, off)) * smoothstep(2.5, 7.0, gap) * smoothstep(4.2, 4.9, nu);',
    '    glow += (1.0 - glow) * 0.45 * curve;',
    // the colour of points that escape only just before the cap fades into the board, so nothing pops when c leaves M
    '    glow *= 1.0 - smoothstep(0.5 * N, 0.97 * N, nu);',
    '    col = mix(BOARD, ramp((nu - 4.4) / 18.0), glow);',
    '  }',
    // the set itself: every pixel within about a pixel of it, whether its orbit has escaped yet or not
    '  col = mix(col, CHALK, 0.95 * (1.0 - smoothstep(0.15, 1.2, d)));',
    // less than half a level of ordered noise: hides banding in the dark gradients, leaves bare board exact
    '  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));',
    '  gl_FragColor = vec4(col + (noise - 0.5) * (0.96 / 255.0), 1.0);',
    '}'
  ].join('\n');

  function fixed3(v) { return v.toFixed(3); }

  /* "-0.123 + 0.745" (the i is added by the caller); never "-0.000" */
  function formatC(x, y) {
    var a = Math.abs(x) < 0.0005 ? 0 : x, b = Math.abs(y) < 0.0005 ? 0 : y;
    return a.toFixed(3) + (b < 0 ? ' - ' : ' + ') + Math.abs(b).toFixed(3);
  }

  MM.register({
    id: 'julia',
    title: 'Julia sets',
    field: 'Complex dynamics',
    tex: '\\begin{aligned} z &\\longmapsto z^2 + c \\\\ c &= \\tfrac{\\mu}{2}\\bigl(1 - \\tfrac{\\mu}{2}\\bigr), \\quad \\mu = \\rho\\, e^{2\\pi i t} \\end{aligned}',
    plain: 'z ↦ z² + c,   c = (μ/2)(1 − μ/2),   μ = ρ e^(2πit)',
    blurb: 'Send each point $z$ of the board to $z^2 + c$ again and again. The Julia set, in white, is the border of the points that stay bounded; each fine line marks one more step before escape. It is in one piece exactly when $c$ lies in the Mandelbrot set $M$, and a dust otherwise. The loop $\\rho = 1$ is the edge of the heart-shaped body of $M$.',
    hint: 'Drag on the board or on the map of $M$ to move $c$; let go and its travel resumes. It slows down to cross the edge of $M$.',
    params: [
      { key: 'turn', label: 'Place on the loop $t$', min: 0, max: 1, step: 0.001, value: 0.3, format: fixed3 },
      { key: 'rho', label: 'Size of the loop $\\rho$', min: 0, max: RHO_MAX, step: 0.005, value: 1.1, format: fixed3 },
      { key: 'speed', label: 'Top speed', min: 0.05, max: 3, step: 0.05, value: 0.5, format: function (v) { return v.toFixed(2) + ' loops/min'; } },
      { key: 'travel', type: 'toggle', label: 'Let $c$ travel', value: true, drives: ['turn'] }
    ],
    poster: 0,
    interactive: true,
    context: 'webgl',
    adaptive: true,

    create: function (stage) {
      var canvas = stage.canvas;
      var attrs = { alpha: false, antialias: false, depth: false, stencil: false };
      var gl = canvas.getContext('webgl2', attrs) || canvas.getContext('webgl', attrs);
      if (!gl) throw new Error('This plate needs WebGL, which this browser has turned off.');
      var precision = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
      if (precision && precision.precision === 0) throw new Error('This plate needs high-precision shaders, which this device does not have.');

      var overlay = stage.overlay(), octx = overlay.getContext('2d');

      var turn = stage.params.turn, rho = stage.params.rho;
      var c = [0, 0], tmp = [0, 0];
      var says = 0, saysStep = 0, saysX = NaN, saysY = NaN;   // the verdict on c, and the c it is for
      var tour = makeTour();
      var drag = null;                 // null, 'board' or 'map': which plane the pointer is steering c in
      var lost = false, program = null, buffer = null, loc = {};
      var shown = [NaN, NaN, 0, 0, 0, 0, 0], idle = 0;   // what the last WebGL draw showed, and the frames since
      var L = { labelW: 0 };           // the layout, see layout()
      var map = null;                  // { canvas, w }: the Mandelbrot set, drawn once per size
      var loop = new Float32Array(2 * (LOOP_STEPS + 1)), loopSays = new Uint8Array(LOOP_STEPS), loopRho = NaN;

      /* ---------------------------------------------------------------- WebGL */

      function compile(type, source) {
        var sh = gl.createShader(type);
        gl.shaderSource(sh, source);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) {
          throw new Error('The shader for this plate did not compile: ' + gl.getShaderInfoLog(sh));
        }
        return sh;
      }

      function build() {
        program = null;
        if (gl.isContextLost()) { lost = true; return; }
        var vs = compile(gl.VERTEX_SHADER, VERTEX), fs = compile(gl.FRAGMENT_SHADER, FRAGMENT);
        var p = gl.createProgram();
        gl.attachShader(p, vs);
        gl.attachShader(p, fs);
        gl.bindAttribLocation(p, 0, 'a_pos');
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
          if (gl.isContextLost()) { lost = true; return; }
          throw new Error('The shader for this plate did not link: ' + gl.getProgramInfoLog(p));
        }
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        loc.c = gl.getUniformLocation(p, 'u_c');
        loc.center = gl.getUniformLocation(p, 'u_center');
        loc.unit = gl.getUniformLocation(p, 'u_unit');
        loc.line = gl.getUniformLocation(p, 'u_line');
        // one triangle that covers the whole board
        buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.disable(gl.DEPTH_TEST);
        gl.disable(gl.BLEND);
        program = p;
      }

      // While c rests, the picture on the board is already the right one: then the shader runs only
      // twice a second (every 30th frame), which is enough to heal a board the browser has dropped.
      function drawSet(force) {
        if (lost || !program || gl.isContextLost()) return;
        var pw = gl.drawingBufferWidth, ph = gl.drawingBufferHeight;
        var same = shown[0] === c[0] && shown[1] === c[1] && shown[2] === L.cx && shown[3] === L.cy &&
          shown[4] === L.unit && shown[5] === pw && shown[6] === ph;
        if (same && !force && ++idle < 30) return;
        idle = 0;
        shown[0] = c[0]; shown[1] = c[1]; shown[2] = L.cx; shown[3] = L.cy; shown[4] = L.unit; shown[5] = pw; shown[6] = ph;
        var kx = pw / stage.width, ky = ph / stage.height;   // canvas pixels per CSS pixel
        gl.viewport(0, 0, pw, ph);
        gl.useProgram(program);
        gl.uniform2f(loc.c, c[0], c[1]);
        gl.uniform2f(loc.center, L.cx * kx, (stage.height - L.cy) * ky);
        gl.uniform1f(loc.unit, 1 / (L.unit * kx));
        gl.uniform1f(loc.line, Math.max(1, 1 / kx) / L.unit);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }

      function onLost(e) { e.preventDefault(); lost = true; program = null; }
      function onRestored() {
        lost = false;
        try { build(); draw(true); } catch (err) { lost = true; }
      }
      canvas.addEventListener('webglcontextlost', onLost, false);
      canvas.addEventListener('webglcontextrestored', onRestored, false);

      /* ---------------------------------------------------------------- the state: c on its loop */

      function place() {
        cOf(rho, turn, c);
        if (c[0] !== saysX || c[1] !== saysY) {
          says = verdict(c[0], c[1], CRIT_ITER);
          saysStep = verdict.step;
          saysX = c[0];
          saysY = c[1];
        }
      }

      // Put c at a given complex number (the pointer): find its loop and its place on it.
      function carry(x, y) {
        muOf(x, y, tmp);
        var r = Math.sqrt(tmp[0] * tmp[0] + tmp[1] * tmp[1]);
        var a = Math.atan2(tmp[1], tmp[0]) / TAU;
        rho = Math.min(RHO_MAX, r);
        turn = a - Math.floor(a);
        stage.setParam('rho', rho);
        stage.setParam('turn', turn);
      }

      function steer(x, y) {
        if (drag === 'map') {
          carry(MAP.re0 + U.clamp((x - L.mx) / L.mw, 0, 1) * (MAP.re1 - MAP.re0),
                MAP.im1 - U.clamp((y - L.my) / L.mh, 0, 1) * (MAP.im1 - MAP.im0));
        } else {
          carry((x - L.cx) / L.unit, (L.cy - y) / L.unit);
        }
      }

      /* ---------------------------------------------------------------- layout */

      function skyline(a) { var i = Math.floor(a / 0.05 + 1e-9); return i < SKYLINE.length ? SKYLINE[i] : 0; }

      // Is a corner box clear of every Julia set drawn at this scale? dx, dy: from z = 0 to the box's inner corner.
      function clear(unit, dx, dy, margin) {
        var a = Math.max(0, (dx - margin) / unit), b = (dy - margin) / unit;
        return a >= SET_X || b >= skyline(a);
      }

      function layout() {
        var w = stage.width, h = stage.height, s = Math.min(w, h);
        var pad = Math.max(12, s * 0.03), size = U.clamp(s * 0.034, 13, 19), edge = Math.max(8, s * 0.02), margin = Math.max(8, s * 0.014);
        L.w = w; L.h = h; L.s = s; L.pad = pad; L.size = size;

        // the two label lines, top left
        octx.setTransform(1, 0, 0, 1, 0, 0);
        octx.font = MM.font(size, 'mono');
        var labelW = octx.measureText(' = -0.000 + 0.000').width;
        octx.font = MM.font(size, 'math');
        labelW += octx.measureText('ci').width;
        L.labelW = labelW;
        var labelX = pad + labelW, labelY = pad + size * 2.7;

        // the map, bottom left; it grows into spare room on long boards
        var fit = Math.min((w / 2 - edge) / REACH_X, (h / 2 - edge) / REACH_Y);
        var spare = Math.max(w / 2 - REACH_X * fit, (h / 2 - REACH_Y * fit) / MAP_ASPECT) - 2 * pad;
        L.mw = Math.min(300, Math.max(s * 0.21, Math.min(92, s * 0.28), Math.min(s * 0.34, spare)));
        L.mh = L.mw * MAP_ASPECT;
        L.mx = pad;
        L.my = h - pad - L.mh;

        // The picture: as large as it can be with every level curve on the board and every set clear
        // of the labels, the map and the full-screen button (top right, 60 by 60). It may slide up or
        // down a little for that.
        var best = -1, bestCy = h / 2, bestUnit = 1, k, cy, lo, hi, mid, i, shift, score;
        var cx = w / 2, maxShift = 0.12 * h;
        function fits(unit) {
          return clear(unit, cx - labelX, cy - labelY, margin) &&
            clear(unit, cx - (L.mx + L.mw), L.my - cy, margin) &&
            clear(unit, w - 60 - cx, cy - 60, margin);
        }
        for (k = -12; k <= 12; k++) {
          shift = k / 12 * maxShift;
          cy = h / 2 + shift;
          hi = Math.min((w / 2 - edge) / REACH_X, (cy - edge) / REACH_Y, (h - cy - edge) / REACH_Y);
          if (!(hi > 0)) continue;
          if (!fits(hi)) {
            lo = 0;
            for (i = 0; i < 24; i++) {
              mid = (lo + hi) / 2;
              if (fits(mid)) lo = mid; else hi = mid;
            }
            hi = lo;
          }
          score = hi * (1 - 0.4 * Math.abs(shift) / h);
          if (score > best) { best = score; bestCy = cy; bestUnit = hi; }
        }
        L.cx = cx;
        L.cy = bestCy;
        L.unit = Math.max(bestUnit, 1);   // CSS pixels per unit of the complex plane
      }

      /* ---------------------------------------------------------------- the map of the Mandelbrot set */

      function mixRgb(hexA, hexB, t) {
        var a = U.hexToRgb(hexA), b = U.hexToRgb(hexB);
        return [U.lerp(a[0], b[0], t), U.lerp(a[1], b[1], t), U.lerp(a[2], b[2], t)];
      }

      function renderMap(pw) {
        var ph = Math.max(2, Math.round(pw * MAP_ASPECT));
        var cv = document.createElement('canvas');
        cv.width = pw;
        cv.height = ph;
        var g = cv.getContext('2d'), img = g.createImageData(pw, ph), data = img.data;
        var bg = U.hexToRgb(P.boardLift), fill = mixRgb(P.boardLift, P.dim, 0.36), rim = mixRgb(P.boardLift, P.chalk, 0.62);
        var px = (MAP.re1 - MAP.re0) / pw, py = (MAP.im1 - MAP.im0) / ph;
        var i, j, d, a, p, q, r, g1, b;
        // M is symmetric in the real axis: compute the upper half and mirror it
        for (j = 0; j < Math.ceil(ph / 2); j++) {
          for (i = 0; i < pw; i++) {
            d = mandelDistance(MAP.re0 + (i + 0.5) * px, MAP.im1 - (j + 0.5) * py);
            if (d < 0) { r = fill[0]; g1 = fill[1]; b = fill[2]; }
            else {
              a = 1 - U.smoothstep(0.3, 1.2, d / px);
              r = U.lerp(bg[0], rim[0], a); g1 = U.lerp(bg[1], rim[1], a); b = U.lerp(bg[2], rim[2], a);
            }
            p = (j * pw + i) * 4;
            q = ((ph - 1 - j) * pw + i) * 4;
            data[p] = data[q] = r; data[p + 1] = data[q + 1] = g1; data[p + 2] = data[q + 2] = b; data[p + 3] = data[q + 3] = 255;
          }
        }
        g.putImageData(img, 0, 0);
        return { canvas: cv, w: pw };
      }

      // The loop of the current rho, and for each of its pieces the verdict on c at its middle.
      function traceLoop() {
        for (var i = 0; i <= LOOP_STEPS; i++) {
          cOf(rho, i / LOOP_STEPS, tmp);
          loop[2 * i] = tmp[0];
          loop[2 * i + 1] = tmp[1];
          if (i < LOOP_STEPS) {
            cOf(rho, (i + 0.5) / LOOP_STEPS, tmp);
            loopSays[i] = verdict(tmp[0], tmp[1], LOOP_ITER);
          }
        }
        loopRho = rho;
      }

      function strokeLoop(which, mapX, mapY) {
        var open = false, i;
        octx.beginPath();
        for (i = 0; i < LOOP_STEPS; i++) {
          if (loopSays[i] !== which) { open = false; continue; }
          if (!open) { octx.moveTo(mapX(loop[2 * i]), mapY(loop[2 * i + 1])); open = true; }
          octx.lineTo(mapX(loop[2 * i + 2]), mapY(loop[2 * i + 3]));
        }
        octx.stroke();
      }

      /* ---------------------------------------------------------------- the overlay: labels, map, marker */

      function drawOverlay() {
        var k = stage.overlayDpr, w = stage.width, h = stage.height, size = L.size, pad = L.pad;
        var tone = says === CONNECTED ? P.green : says === DUST ? P.orange : P.yellow;
        octx.setTransform(k, 0, 0, k, 0, 0);
        octx.clearRect(0, 0, w, h);

        // where c is on the board: it is the first step of the orbit of 0
        var mx = L.cx + c[0] * L.unit, my = L.cy - c[1] * L.unit, ring = U.clamp(L.s * 0.008, 4, 6.5);
        octx.beginPath();
        octx.arc(mx, my, ring, 0, TAU);
        octx.lineWidth = 4;
        octx.strokeStyle = U.rgba(P.board, 0.85);
        octx.stroke();
        octx.lineWidth = 1.5;
        octx.strokeStyle = tone;
        octx.stroke();
        // its letter, with a dark edge so that it also reads on top of the white of the set
        octx.font = MM.font(size, 'math');
        octx.textAlign = 'left';
        octx.textBaseline = 'alphabetic';
        octx.lineJoin = 'round';
        octx.lineWidth = 2.6;
        octx.strokeStyle = U.rgba(P.board, 0.8);
        octx.strokeText('c', mx + ring + 4, my - ring - 2);
        octx.fillStyle = tone;
        octx.fillText('c', mx + ring + 4, my - ring - 2);

        // the labels
        var wide = MM.label(octx, pad, pad + size, ['c', 'math', ' = ' + formatC(c[0], c[1]), 'mono', 'i', 'math'], { size: size });
        MM.label(octx, pad, pad + size * 2.35, says === CONNECTED ? ['connected', 'italic'] : says === DUST ? ['dust', 'italic'] :
          ['at the edge of ', 'italic', 'M', 'math'], { size: size, color: tone });
        if (Math.abs(wide - L.labelW) > 3 && wide > L.labelW) L.stale = true;   // a late web font changed the width

        // the map: the Mandelbrot set, the loop (green where c is in M for certain, orange where it is
        // outside for certain, yellow where 1500 steps do not settle it), and c
        var pw = Math.min(480, Math.max(48, Math.round(L.mw * k)));
        if (!map || map.w !== pw) map = renderMap(pw);
        if (loopRho !== rho) traceLoop();
        var x0 = L.mx, y0 = L.my, mw = L.mw, mh = L.mh;
        function mapX(re) { return x0 + (re - MAP.re0) / (MAP.re1 - MAP.re0) * mw; }
        function mapY(im) { return y0 + (MAP.im1 - im) / (MAP.im1 - MAP.im0) * mh; }
        octx.drawImage(map.canvas, x0, y0, mw, mh);
        octx.lineWidth = 1;
        octx.strokeStyle = P.grid;
        octx.strokeRect(x0 + 0.5, y0 + 0.5, mw - 1, mh - 1);
        octx.save();
        octx.beginPath();
        octx.rect(x0 + 1, y0 + 1, mw - 2, mh - 2);
        octx.clip();
        octx.lineJoin = 'round';
        octx.lineWidth = 1.25;
        octx.strokeStyle = U.rgba(P.orange, 0.9);
        strokeLoop(DUST, mapX, mapY);
        octx.strokeStyle = P.yellow;
        strokeLoop(EDGE, mapX, mapY);
        octx.strokeStyle = P.green;
        strokeLoop(CONNECTED, mapX, mapY);
        var dot = U.clamp(mw * 0.02, 2.6, 4.5);
        octx.beginPath();
        octx.arc(mapX(c[0]), mapY(c[1]), dot, 0, TAU);
        octx.fillStyle = tone;
        octx.fill();
        octx.lineWidth = 1.5;
        octx.strokeStyle = P.board;
        octx.stroke();
        octx.restore();
        MM.label(octx, x0 + 7, y0 + 6 + size * 0.8, ['M', 'math'], { size: size * 0.9, color: P.dim });
      }

      function draw(force) {
        if (L.stale || L.w !== stage.width || L.h !== stage.height) { L.stale = false; layout(); }
        place();
        drawSet(force);
        drawOverlay();
        // no line is longer than 29 characters: the readout of the narrowest layout (568 by 320) holds that many
        stage.readout('c = ' + formatC(c[0], c[1]) + 'i\n' + (says === CONNECTED ? '0 stays bounded: connected' :
          says === EDGE ? 'too close to tell: edge of M' :
          saysStep ? '0 escapes at step ' + saysStep + ': dust' : '0 escapes: dust'));
      }

      build();
      layout();
      // Under reduced motion the plate opens as a still. Its place is the one that four seconds at the
      // top speed lead to: at the opening settings t = 1/3, the middle of a bulb of M.
      if (stage.reducedMotion && stage.params.travel) {
        turn += 4 * stage.params.speed / 60;
        turn -= Math.floor(turn);
      }

      return {
        frame: function (t, dt) {
          if (drag && !stage.pointer.down) drag = null;
          if (dt > 0 && stage.params.travel && !drag) {
            turn = tour(dt, rho, turn, stage.params.speed);
            stage.setParam('turn', turn);
          }
          draw(!(dt > 0));   // a redraw that was asked for (dt = 0) always runs the shader
        },
        resize: function () { layout(); },
        param: function (key, value) {
          if (key === 'turn') {
            turn = value;
            stage.setParam('travel', false);   // the viewer took the wheel
          } else if (key === 'rho') {
            rho = value;
          }
        },
        pointer: function (type, x, y) {
          if (type === 'down') {
            drag = x >= L.mx && x <= L.mx + L.mw && y >= L.my && y <= L.my + L.mh ? 'map' : 'board';
            steer(x, y);
          } else if (type === 'move') {
            if (drag && stage.pointer.down) steer(x, y);
          } else if (type === 'up' || !stage.pointer.down) {
            drag = null;
          }
        },
        destroy: function () {
          canvas.removeEventListener('webglcontextlost', onLost, false);
          canvas.removeEventListener('webglcontextrestored', onRestored, false);
          if (!gl.isContextLost()) {
            if (program) gl.deleteProgram(program);
            if (buffer) gl.deleteBuffer(buffer);
          }
          program = null;
          map = null;
        }
      };
    }
  });
})();
