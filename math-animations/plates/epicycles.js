/*
 * Plate: Fourier epicycles.
 *
 * A closed curve in the plane is a function z(s), 0 <= s < 1, with complex values, that comes back to
 * where it started. Such a function has a Fourier series,
 *
 *     z(s) = sum over all whole numbers k of  c_k e^{2 pi i k s},
 *     c_k  = integral from 0 to 1 of  z(s) e^{-2 pi i k s} ds.
 *
 * The term c_k e^{2 pi i k s} is an arm of length |c_k| that turns k times while s runs from 0 to 1,
 * anticlockwise if k is positive and clockwise if it is negative. Adding the terms sets the arms tip
 * to tail: a chain of circles, each centred on the rim of the one before, hanging from the fixed
 * point c_0 (the average of the curve). The tip of the last arm draws the curve.
 *
 * Here every curve is an outline stored as path data. It is flattened to a polygon, resampled at
 * M points equally spaced by arc length, and the c_k are the discrete Fourier transform of those M
 * samples. The chain keeps the n coefficients of largest modulus, longest arm first. The sum of all M
 * terms passes through every sample; for the sum of n of them, Parseval's identity gives the root mean
 * square distance from the samples: the square root of the sum of |c_k|^2 over the terms left out.
 */
(function () {
  'use strict';

  var U = MM.util, P = MM.palette, TAU = U.TAU;

  var M = 2048;         // samples per curve; a power of two, for the fast Fourier transform
  var N_MAX = 200;      // the most circles the slider offers
  var N_DEFAULT = 64;
  var START = 0.45;     // how much of the first lap is already drawn when the plate opens

  /* ------------------------------------------------------------------ the curves, as path data */

  // Outlines in a 100 by 100 box with y pointing down. Commands: M (move), L (line), C (cubic Bezier),
  // Q (quadratic Bezier), Z (close), all with absolute coordinates.
  var PATHS = {
    // The letter pi: a bar with a hooked left end, a left leg that sweeps away and a right leg with a foot.
    pi: [
      'M 7.5 42 C 7.87 32.19 12.82 25.96 22.21 23.21 C 24.07 22.66 27.09 22 29 22 C 51 22 69.5 23.2 93.5 19.8',
      'L 91.9 32.4 C 86.9 33.05 82.25 33.3 76.25 33.3 L 76.25 70 C 76.25 73.17 76.53 77.1 78.16 79.91',
      'C 78.89 81.17 80.13 82.2 81.5 82.7 C 82.2 82.95 82.88 83.19 83.64 83.2 C 87.32 83.27 90.36 79.34 92 76.5',
      'C 92.21 82.01 90.87 87.99 85.7 90.91 C 84.2 91.76 82.49 92.28 80.77 92.36',
      'C 78.3 92.47 75.79 91.87 73.69 90.57 C 72.42 89.79 71.31 88.75 70.34 87.63',
      'C 66.17 82.83 64.75 76.2 64.75 70 L 64.75 33.3 L 44 33.3 C 44 48.91 41.89 66.22 34.97 80.38',
      'C 33.21 83.99 31.1 87.39 28.68 90.59 C 27.79 91.61 26.87 92.34 25.53 92.7',
      'C 21.49 93.78 17.61 90.38 18.15 86.23 C 18.29 85.17 18.73 84.29 19.32 83.41',
      'C 27.01 73.31 30.67 64.3 32.15 51.68 C 32.86 45.58 33 39.43 33 33.3 L 29 33.3',
      'C 28.34 33.3 27.66 33.19 27.01 33.13 C 25.79 33.02 24.57 32.9 23.34 32.86 C 15.6 32.55 11.5 35.39 7.5 42',
      'Z'
    ].join(' '),

    // A treble clef, drawn as the two edges of one pen stroke of changing width: out from the inner
    // end of the curl, round the belly, up over the top loop, down the stem to the ball, and back along
    // the other edge. Where the stroke crosses itself, so does the outline.
    clef: [
      'M 49.88 67.36 C 48.02 66.63 45.78 67.31 44.07 66.08 C 43.61 65.74 43.22 65.29 42.84 64.86',
      'C 41.69 63.55 40.67 62 40.41 60.24 C 39.86 56.62 42.8 51.15 45.81 49.2',
      'C 49.51 46.8 54.33 46.58 58.49 47.69 C 60.42 48.2 62.31 49.03 63.76 50.44',
      'C 66.15 52.76 68.48 56.5 68.66 59.89 C 68.81 62.84 67.25 65.62 65.46 67.86',
      'C 64.09 69.59 62.47 71.22 60.51 72.27 C 54.72 75.35 43.09 75.16 37.66 71.63',
      'C 35.31 70.11 33.51 67.66 32.26 65.19 C 30.51 61.72 30.04 58.33 30.78 54.52',
      'C 31 53.36 31.32 52.22 31.71 51.1 C 33.21 46.8 35.28 44.59 38.25 41.3',
      'C 38.96 40.51 39.65 39.69 40.37 38.91 C 41.39 37.8 42.48 36.76 43.59 35.75',
      'C 45.88 33.65 48.29 31.68 50.44 29.44 C 51.25 28.6 52.05 27.77 52.88 26.96',
      'C 54.25 25.63 55.68 24.35 56.88 22.86 C 58.16 21.28 60.07 17.83 60.42 15.8',
      'C 60.6 14.74 60.52 13.58 60.39 12.52 C 60.21 11.16 59.88 10.01 58.94 8.99',
      'C 58.52 8.54 57.79 7.8 57.15 7.73 C 56.87 7.7 56.57 8.1 56.43 8.28 C 55.11 9.95 55.14 11.6 55.09 13.64',
      'C 55.06 14.46 55.01 15.28 54.94 16.09 C 54.59 20.12 54.38 24.16 54.1 28.2',
      'C 53.66 34.6 53.19 41 52.75 47.39 C 52.38 52.89 51.96 58.39 51.59 63.89',
      'C 51.24 69.12 50.96 74.36 50.45 79.58 C 50.32 80.86 50.32 82.15 50.13 83.43',
      'C 50.01 84.18 49.8 84.92 49.49 85.62 C 48.63 87.56 46.82 90.28 44.77 91.07',
      'C 42.96 91.77 40.99 91.04 39.34 90.27 C 38.76 90 38.19 89.73 37.67 89.35',
      'C 36.79 88.7 36.01 87.89 35.27 87.08 C 34.85 86.63 34.32 86.13 34.05 85.56',
      'C 32.59 80.99 38.7 78.58 40.75 82.92 C 41.58 85.28 39.83 86.99 40.08 87.82',
      'C 40.2 88.21 40.58 88.49 40.91 88.67 C 41.37 88.93 41.89 89.13 42.4 89.25',
      'C 42.87 89.37 43.39 89.45 43.86 89.35 C 44.94 89.11 45.94 87.69 46.5 86.82',
      'C 47.11 85.91 47.71 84.89 47.95 83.81 C 48.25 82.54 48.16 81.2 48.25 79.91',
      'C 48.34 78.74 48.48 77.56 48.59 76.39 C 49.16 69.93 49.55 63.46 50.05 56.99',
      'C 50.89 45.98 51.78 34.98 52.62 23.97 C 52.81 21.44 53 18.91 53.23 16.38',
      'C 53.3 15.6 53.36 14.83 53.41 14.05 C 53.47 12.86 53.48 11.66 53.72 10.5',
      'C 54.05 8.89 55.37 6.02 57.36 6.17 C 57.86 6.21 58.35 6.4 58.79 6.63 C 60.82 7.67 62.1 9.79 62.88 11.87',
      'C 63.16 12.62 63.38 13.41 63.46 14.22 C 63.69 16.45 63.02 19.12 62.17 21.17',
      'C 59.87 26.7 52.43 33.79 48.21 38.1 C 46.42 39.93 44.66 41.79 42.99 43.74',
      'C 41.42 45.59 39.83 47.46 38.59 49.56 C 37.1 52.07 36.12 55.12 36.18 58.06',
      'C 36.2 58.99 36.37 59.92 36.55 60.84 C 36.77 61.95 37.06 63.05 37.48 64.1',
      'C 38.3 66.19 39.24 67.34 41.16 68.51 C 41.93 68.98 42.74 69.39 43.56 69.75',
      'C 46.02 70.83 49.01 71.72 51.72 71.5 C 53.58 71.34 55.38 70.6 56.97 69.64',
      'C 58.1 68.97 59.23 68.16 60.16 67.22 C 60.9 66.46 61.5 65.56 61.99 64.62',
      'C 63.26 62.19 63.6 59.79 62.92 57.12 C 62.32 54.79 61.42 53.45 59.54 51.99',
      'C 58.78 51.39 57.96 50.86 57.09 50.43 C 56.09 49.93 54.99 49.52 53.86 49.45',
      'C 51.41 49.3 47.82 51.25 46.35 53.19 C 44.56 55.55 43.35 60.83 45.23 63.5',
      'C 46.26 64.97 48.52 66.12 50.12 66.8 C 50.47 66.96 50.24 67.5 49.88 67.36 Z'
    ].join(' '),

    // A five-pointed star, all corners: the outer points on a circle, the inner ones where the sides
    // of the pentagram cross (at (3 - sqrt 5) / 2 of the outer radius).
    star: (function () {
      var inner = (3 - Math.sqrt(5)) / 2, d = '', i, a, r;
      for (i = 0; i < 10; i++) {
        a = TAU * i / 10;
        r = 46 * (i % 2 ? inner : 1);
        d += (i ? ' L ' : 'M ') + (50 + r * Math.sin(a)) + ' ' + (50 - r * Math.cos(a));
      }
      return d + ' Z';
    })()
  };

  /* ------------------------------------------------------------------ mathematics */
  // (out/epicycles/verify-math.js runs the functions between these two rulers)

  // Path data to a closed polygon [[x, y], ...]. Every Bezier segment becomes `per` chords.
  function flatten(d, per) {
    var tok = d.match(/[MLCQZ]|-?\d*\.?\d+(?:e-?\d+)?/g), pts = [], i = 0, cmd = '', x = 0, y = 0, j, t, u;
    var x1, y1, x2, y2, x3, y3;
    function num() { return parseFloat(tok[i++]); }
    per = per || 48;
    while (i < tok.length) {
      if (/^[MLCQZ]$/.test(tok[i])) cmd = tok[i++];
      if (cmd === 'Z') continue;
      if (cmd === 'M' || cmd === 'L') {
        x = num(); y = num();
        pts.push([x, y]);
        cmd = 'L';
      } else if (cmd === 'C') {
        x1 = num(); y1 = num(); x2 = num(); y2 = num(); x3 = num(); y3 = num();
        for (j = 1; j <= per; j++) {
          t = j / per; u = 1 - t;
          pts.push([u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3,
                    u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3]);
        }
        x = x3; y = y3;
      } else if (cmd === 'Q') {
        x1 = num(); y1 = num(); x2 = num(); y2 = num();
        for (j = 1; j <= per; j++) {
          t = j / per; u = 1 - t;
          pts.push([u * u * x + 2 * u * t * x1 + t * t * x2, u * u * y + 2 * u * t * y1 + t * t * y2]);
        }
        x = x2; y = y2;
      } else {
        throw new Error('Path data: unknown command "' + cmd + '"');
      }
    }
    // the polygon closes on its own; drop a last point that repeats the first
    if (pts.length > 1 && Math.abs(pts[0][0] - pts[pts.length - 1][0]) + Math.abs(pts[0][1] - pts[pts.length - 1][1]) < 1e-9) pts.pop();
    return pts;
  }

  // m points equally spaced by arc length round a closed polygon, as complex numbers re + i im.
  // The path data has y pointing down; the complex plane has it pointing up, hence the sign.
  function resample(poly, m) {
    var n = poly.length, cum = new Float64Array(n + 1), i, j, a, b, f, target, seg = 0;
    for (i = 0; i < n; i++) {
      a = poly[i]; b = poly[(i + 1) % n];
      cum[i + 1] = cum[i] + Math.sqrt((b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1]));
    }
    var re = new Float64Array(m), im = new Float64Array(m);
    for (j = 0; j < m; j++) {
      target = cum[n] * j / m;
      while (seg < n - 1 && cum[seg + 1] < target) seg++;
      f = (target - cum[seg]) / ((cum[seg + 1] - cum[seg]) || 1);
      a = poly[seg]; b = poly[(seg + 1) % n];
      re[j] = a[0] + (b[0] - a[0]) * f;
      im[j] = -(a[1] + (b[1] - a[1]) * f);
    }
    return { re: re, im: im, length: cum[n] };
  }

  // In-place radix-2 fast Fourier transform of re + i im (length a power of two), not normalised:
  // X_k = sum_j x_j e^{-2 pi i j k / n}, or with e^{+...} when `inverse` is set.
  function fft(re, im, inverse) {
    var n = re.length, i, j = 0, k, bit, len, half, ang, wr, wi, ur, ui, vr, vi, t;
    for (i = 1; i < n; i++) {                      // bit-reversal permutation
      bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (len = 2; len <= n; len <<= 1) {           // butterflies
      ang = (inverse ? TAU : -TAU) / len;
      half = len >> 1;
      for (k = 0; k < half; k++) {
        wr = Math.cos(ang * k); wi = Math.sin(ang * k);
        for (i = k; i < n; i += len) {
          j = i + half;
          vr = re[j] * wr - im[j] * wi; vi = re[j] * wi + im[j] * wr;
          ur = re[i]; ui = im[i];
          re[i] = ur + vr; im[i] = ui + vi;
          re[j] = ur - vr; im[j] = ui - vi;
        }
      }
    }
  }

  // Everything the plate needs to know about one curve.
  // Coefficient c_k is stored at index k for k >= 0 and at index M + k for k < 0.
  function analyse(d) {
    var poly = flatten(d), smp = resample(poly, M), zr = smp.re, zi = smp.im;
    var cr = new Float64Array(zr), ci = new Float64Array(zi), mod = new Float64Array(M);
    var i, j, k, t, best = 1, top = Math.min(N_MAX, M - 2);

    fft(cr, ci, false);
    for (i = 0; i < M; i++) { cr[i] /= M; ci[i] /= M; mod[i] = Math.sqrt(cr[i] * cr[i] + ci[i] * ci[i]); }

    // Run the curve in the direction that makes the longest arm turn anticlockwise:
    // z(-s) has the coefficients c_{-k}, so reversing the samples swaps index k with index M - k.
    for (i = 1; i < M; i++) if (i !== M / 2 && mod[i] > mod[best]) best = i;
    if (best > M / 2) {
      for (j = 1; j < M / 2; j++) {
        k = M - j;
        t = zr[j]; zr[j] = zr[k]; zr[k] = t;   t = zi[j]; zi[j] = zi[k]; zi[k] = t;
        t = cr[j]; cr[j] = cr[k]; cr[k] = t;   t = ci[j]; ci[j] = ci[k]; ci[k] = t;
        t = mod[j]; mod[j] = mod[k]; mod[k] = t;
      }
    }

    // The frequencies -M/2 < k < M/2, k not 0, by decreasing |c_k| (ties: lower |k| first, then k > 0).
    var order = [];
    for (k = 1 - M / 2; k < M / 2; k++) if (k !== 0) order.push(k);
    order.sort(function (a, b) {
      return mod[(b + M) % M] - mod[(a + M) % M] || Math.abs(a) - Math.abs(b) || b - a;
    });
    var rank = new Int32Array(M).fill(M);
    for (j = 0; j < order.length; j++) rank[(order[j] + M) % M] = j;

    // the chain: frequency, length and starting angle of each arm, longest first
    var freq = new Int32Array(top), amp = new Float64Array(top), arg = new Float64Array(top);
    for (j = 0; j < top; j++) {
      i = (order[j] + M) % M;
      freq[j] = order[j]; amp[j] = mod[i]; arg[j] = Math.atan2(ci[i], cr[i]);
    }
    // the longest arm that even the longest chain leaves out
    var next = top < order.length ? mod[(order[top] + M) % M] : 0;

    // left[n] = sum of |c_k|^2 over every k except 0 and the n longest arms (summed from the small end,
    // so nothing is lost to rounding). By Parseval this is the mean square distance between the
    // n-circle curve and the samples; left[0] is the mean square radius of the curve about c_0.
    var left = new Float64Array(top + 1), sum = mod[M / 2] * mod[M / 2];
    for (j = order.length - 1; j >= 0; j--) {
      if (j < top) left[j + 1] = sum;
      sum += mod[(order[j] + M) % M] * mod[(order[j] + M) % M];
    }
    left[0] = sum;

    // the box that holds the curve and every circle of the longest chain, all the way round a lap
    var box = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity }, x, y, a, r, q;
    for (j = 0; j < M; j++) {
      box.x0 = Math.min(box.x0, zr[j]); box.x1 = Math.max(box.x1, zr[j]);
      box.y0 = Math.min(box.y0, zi[j]); box.y1 = Math.max(box.y1, zi[j]);
    }
    for (q = 0; q < 360; q++) {
      x = cr[0]; y = ci[0];
      for (j = 0; j < top; j++) {
        r = amp[j];
        box.x0 = Math.min(box.x0, x - r); box.x1 = Math.max(box.x1, x + r);
        box.y0 = Math.min(box.y0, y - r); box.y1 = Math.max(box.y1, y + r);
        a = arg[j] + TAU * freq[j] * q / 360;
        x += r * Math.cos(a); y += r * Math.sin(a);
      }
    }

    // Symmetry leaves gaps in a spectrum (a figure with five-fold symmetry only has k = 1, 6, -4, ...):
    // `stride` is the spacing of the frequencies that matter, `reach` the largest |k| among the first hundred.
    var stride = 0, reach = 1;
    function gcd(p, q2) { while (q2) { t = p % q2; p = q2; q2 = t; } return p; }
    for (j = 0; j < Math.min(100, top); j++) {
      if (amp[j] < amp[0] * 1e-9) break;
      stride = gcd(stride, Math.abs(freq[j] - freq[0]));
      reach = Math.max(reach, Math.abs(freq[j]));
    }

    return {
      zr: zr, zi: zi, cr: cr, ci: ci, mod: mod, rank: rank, freq: freq, amp: amp, arg: arg, next: next, left: left,
      box: box, stride: stride || 1, reach: reach, length: smp.length
    };
  }

  // The curve drawn by the centre c_0 and the n longest arms, at the M sample phases s = j / M.
  // An inverse transform of the kept coefficients gives all M points at once.
  function partialSum(curve, n, outRe, outIm) {
    var j, i;
    outRe.fill(0); outIm.fill(0);
    outRe[0] = curve.cr[0]; outIm[0] = curve.ci[0];
    for (j = 0; j < n && j < curve.freq.length; j++) {
      i = (curve.freq[j] + M) % M;
      outRe[i] = curve.cr[i]; outIm[i] = curve.ci[i];
    }
    fft(outRe, outIm, true);
  }

  // The joints of a chain of `count` arms at phase s: joint 0 is c_0 and joint j the tip of arm j.
  // Arms from `lo` on are scaled by `w` (used while arms are being added or folded away).
  function chainAt(curve, s, count, lo, w, jx, jy) {
    var x = curve.cr[0], y = curve.ci[0], j, a, r;
    jx[0] = x; jy[0] = y;
    for (j = 0; j < count; j++) {
      r = curve.amp[j] * (j < lo ? 1 : w);
      a = curve.arg[j] + TAU * curve.freq[j] * s;
      x += r * Math.cos(a); y += r * Math.sin(a);
      jx[j + 1] = x; jy[j + 1] = y;
    }
  }

  /* ------------------------------------------------------------------ end of mathematics */

  var cache = {};
  function curveOf(name) {
    if (!PATHS[name]) name = 'pi';
    if (!cache[name]) cache[name] = analyse(PATHS[name]);
    return cache[name];
  }

  // The tour: one lap each with 1, 2, 4, ... circles, then the chosen number, which gets a second lap.
  // Doubling stops when the next step would be less than half as much again.
  function tourOf(top) {
    var list = [], m;
    for (m = 1; m * 1.5 <= top; m *= 2) list.push(m);
    list.push(top, top);
    return list;
  }

  // The tour does not dwell on its barest laps: with 1 or 2 circles a lap takes two fifths of the time
  // the speed control gives it, with 4 circles three fifths, and from 8 circles on all of it.
  function lapShare(m) { return m < 4 ? 0.4 : m < 8 ? 0.6 : 1; }

  // A lap, or a change of chain, that is this close to its end is over. Steps that add up to a whole
  // lap then end it in the same frame whichever way their sum was rounded.
  var EDGE = 1e-9;

  var CIRCLE_BIG = U.rgba(P.blue, 0.3), CIRCLE_SMALL = U.rgba(P.blue, 0.42);
  var BAR_LIT = U.rgba(P.yellow, 0.95);      // a bar of the spectrum whose arm is in the chain

  // The drawn line is brightest at the pen and settles as it ages (age in laps, 0 to 1).
  var BANDS = 40, BAND_AT = [];
  (function () {
    for (var b = 0; b <= BANDS; b++) BAND_AT.push(Math.round(M * Math.pow(b / BANDS, 2.2)));
  })();
  function inkAlpha(age) { return 0.5 + 0.32 * (1 - U.smoothstep(0.55, 1, age)) + 0.18 * Math.exp(-age / 0.05); }
  function inkWidth(age) { return 1.4 + 0.9 * Math.exp(-age / 0.035); }

  MM.register({
    id: 'epicycles',
    title: 'Fourier epicycles',
    field: 'Fourier series',
    tex: '\\begin{aligned} z(s) &= \\sum_{k \\in \\mathbb{Z}} c_k\\, e^{2\\pi i k s} \\\\ c_k &= \\int_0^1 z(s)\\, e^{-2\\pi i k s}\\, ds \\end{aligned}',
    plain: 'z(s) = Σ c_k e^(2πiks),   c_k = ∫₀¹ z(s) e^(−2πiks) ds',
    blurb: 'Let $z(s)$ be the point a fraction $s$ of the way round a closed curve. It is a sum of arms $c_k e^{2\\pi i k s}$, arm $k$ turning $k$ times a lap. Here the $n$ longest hang tip to tail from the centre $c_0$, and the last tip draws over the faint target. Corners sharpen last: they make $|c_k|$ fall off only like $1/k^2$.',
    hint: 'Drag $n$ to set the number of circles. While $n$ doubles, laps with $n < 8$ go faster.',
    params: [
      { key: 'curve', type: 'select', label: 'Curve', value: 'pi',
        options: [{ value: 'pi', label: 'The letter pi' }, { value: 'clef', label: 'Treble clef' }, { value: 'star', label: 'Star' }] },
      { key: 'n', label: 'Circles $n$', min: 1, max: N_MAX, step: 1, value: N_DEFAULT },
      { key: 'grow', type: 'toggle', label: 'Let $n$ double each lap', value: true, drives: ['n'] },
      { key: 'speed', label: 'Speed', min: 1, max: 20, step: 0.5, value: 6, format: function (v) { return v.toFixed(1) + ' laps per min'; } },
      { key: 'circles', type: 'toggle', label: 'Show the circles', value: true }
    ],
    poster: 6,

    create: function (stage) {
      var ctx = stage.canvas.getContext('2d');
      var p = stage.params;
      var curve = curveOf(p.curve);

      var jx = new Float64Array(N_MAX + 1), jy = new Float64Array(N_MAX + 1);   // joints of the chain
      var tr = new Float64Array(M), ti = new Float64Array(M);                   // the curve the chain draws

      // The state of the run. Everything on the board is a function of these, so a redraw changes nothing.
      var n = U.clamp(Math.round(p.n) || N_DEFAULT, 1, N_MAX);   // circles in the chain
      // The number the tour climbs to: the viewer's last choice. While the tour runs the slider only
      // follows it, so its value then says nothing about what the viewer wants.
      var top = p.grow ? N_DEFAULT : n;
      var phase = 0;       // s, the place in the lap, 0 <= phase < 1
      var since = 0;       // laps drawn since this chain started (the line on the board is that long, at most one lap)
      var steps = [n, n], step = 0;
      var morph = -1;      // -1, or 0..1 while the chain changes between laps of the tour
      var nNext = n;
      var lay = null, layKey = '', note = '', noteKey = '';

      function retrace() { partialSum(curve, n, tr, ti); }

      // Open on a drawing already under way, made by the full chain.
      function begin() {
        if (p.grow) {
          steps = tourOf(top);
          step = steps.length - 2;
          n = top;
          stage.setParam('n', n);
        }
        phase = START;
        since = START;
        morph = -1;
        retrace();
      }

      // Move the run on by dt seconds. Where it stands depends on the time that has passed and not on
      // how that time was cut into frames: when a lap, or the change between two laps, ends inside a
      // step, what is left of the step goes to what comes next.
      function advance(dt) {
        var d, over;
        while (dt > 0) {
          if (morph >= 0) {
            // between two laps of the tour the pen waits at the start while arms are added or folded away
            d = dt / U.clamp(6 / p.speed, 0.5, 1.1);
            over = morph + d - 1;
            if (over < -EDGE) { morph += d; return; }
            morph = -1; n = nNext; since = 0; retrace();
          } else {
            d = dt * p.speed / 60;                      // laps drawn in dt at the speed on the control
            if (p.grow) d /= lapShare(n);
            over = phase + d - 1;
            if (over < -EDGE) { phase += d; since = Math.min(since + d, 2); return; }
            since = Math.min(since + 1 - phase, 2);
            phase = 0;                                  // the pen is exactly where the lap began and ended
            if (p.grow) {
              step = (step + 1) % steps.length;
              if (steps[step] !== n) {
                nNext = steps[step];
                morph = 0;                              // and waits there while the chain changes
                stage.setParam('n', nNext);
              }
            }
          }
          dt *= Math.max(over, 0) / d;
        }
      }

      /* ---------------------------------------------------------------- where things go */

      // Would the top-left label touch the curve or a circle of the chain?
      function labelIsHit(L, right, bottom) {
        var q, j, x, y, r, a, dx, dy, c = curve;
        for (j = 0; j < M; j += 4) {
          if (L.ox + L.sc * (c.zr[j] - L.cx) < right && L.oy - L.sc * (c.zi[j] - L.cy) < bottom) return true;
        }
        for (q = 0; q < 120; q++) {
          x = c.cr[0]; y = c.ci[0];
          for (j = 0; j < 24 && j < c.amp.length; j++) {
            r = c.amp[j] * L.sc;
            dx = Math.max(0, L.ox + L.sc * (x - L.cx) - right);
            dy = Math.max(0, L.oy - L.sc * (y - L.cy) - bottom);
            if (dx * dx + dy * dy < r * r) return true;
            a = c.arg[j] + TAU * c.freq[j] * q / 120;
            x += c.amp[j] * Math.cos(a); y += c.amp[j] * Math.sin(a);
          }
        }
        return false;
      }

      function place(w, h, inset) {
        var b = curve.box, fw = b.x1 - b.x0, fh = b.y1 - b.y0;
        var s = Math.min(w, h), pad = Math.max(12, s * 0.035), size = U.clamp(s * 0.034, 13, 19);
        var small = U.clamp(size * 0.8, 11, 14), gap = pad * 1.5;
        var kRoom = small * 1.5, tickRoom = small * 1.7, nameRoom = small * 1.6;   // round the chart: right, below, above
        var top0 = pad + inset, availH = h - pad - top0;
        var L = { pad: pad, size: size, small: small, cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, chart: null };

        var bare = Math.min((w - 2 * pad) / fw, availH / fh);
        // the spectrum goes beside the figure if that costs the figure little, else below it, else nowhere
        var besideSc = Math.min((w - 2 * pad - gap - 230 - kRoom) / fw, availH / fh);
        var belowH = U.clamp(h * 0.13, 80, 150);
        var belowGap = gap * 0.5 + nameRoom;
        var belowSc = Math.min((w - 2 * pad) / fw, (availH - belowGap - belowH - tickRoom) / fh);
        var mode = besideSc >= 0.9 * bare ? 'beside' : (belowSc >= 0.85 * bare && s >= 430) ? 'below' : 'none';

        var cw, ch, slots, K, pxStride, total;
        if (mode === 'none') {
          L.sc = bare; L.ox = w / 2; L.oy = top0 + availH / 2;
          return L;
        }
        L.sc = mode === 'beside' ? besideSc : belowSc;
        cw = mode === 'beside' ? Math.min(U.clamp(w * 0.24, 300, 520), w - 2 * pad - gap - kRoom - L.sc * fw) : Math.min(620, w - 2 * pad - 2 * kRoom);
        ch = mode === 'beside' ? Math.min(U.clamp(cw * 0.5, 90, 200), availH - tickRoom - nameRoom) : belowH;
        // whole pixels from one bar to the next, at least two, so that the comb is crisp
        K = Math.ceil(curve.reach / 10) * 10;
        K = Math.max(10, Math.min(K, Math.floor((cw * curve.stride / 2 - 1) / 20) * 10));
        slots = (2 * K + 1) / curve.stride;
        pxStride = U.clamp(Math.floor(cw / slots), 2, 5);
        cw = slots * pxStride;
        L.chart = { w: cw, h: Math.round(ch), K: K, px: pxStride / curve.stride, bar: Math.min(3, pxStride - 1) };
        if (mode === 'beside') {
          total = L.sc * fw + gap + cw + kRoom;
          L.ox = (w - total) / 2 + L.sc * fw / 2;
          L.oy = top0 + availH / 2;
          L.chart.x = (w - total) / 2 + L.sc * fw + gap;
          L.chart.y = h / 2 - (nameRoom + ch + tickRoom) / 2 + nameRoom;
        } else {
          total = L.sc * fh + belowGap + ch + tickRoom;
          L.ox = w / 2;
          L.oy = top0 + (availH - total) / 2 + L.sc * fh / 2;
          L.chart.x = (w - cw) / 2;
          L.chart.y = top0 + (availH - total) / 2 + L.sc * fh + belowGap;
        }
        L.chart.x = Math.round(L.chart.x);
        L.chart.y = Math.round(L.chart.y);
        return L;
      }

      function layout() {
        var w = stage.width, h = stage.height, key = w + 'x' + h + p.curve;
        if (key === layKey) return lay;
        layKey = key;
        lay = place(w, h, 0);
        // keep the label clear of the picture: if the chain can reach it, start the picture below it
        ctx.font = MM.font(lay.size, 'mono');
        var labelW = lay.pad + ctx.measureText('n = ' + N_MAX).width + lay.size * 1.2, labelH = lay.pad + lay.size * 1.5;
        if (labelIsHit(lay, labelW, labelH)) lay = place(w, h, lay.size * 1.5);
        return lay;
      }

      /* ---------------------------------------------------------------- drawing */

      function drawChart(L, lo, count, wExtra) {
        var c = L.chart, K = c.K, base = c.y + c.h, k, i, hgt, r;
        var floor = curve.amp[curve.amp.length - 1] * 0.5, range = Math.log(curve.amp[0] / floor);
        // put the bars of the comb on whole pixels
        var x0 = c.x + (1 - ((curve.freq[0] + K) * c.px) % 1) % 1;
        function level(a) { return U.clamp(Math.log(a / floor) / range, 0, 1); }
        function cut(m) {            // a height between the mth longest arm and the next one
          return level(Math.sqrt(curve.amp[m - 1] * (m < curve.amp.length ? curve.amp[m] : curve.next)));
        }

        // every bar, dim
        ctx.fillStyle = U.rgba(P.chalk, 0.2);
        ctx.beginPath();
        for (k = -K; k <= K; k++) {
          i = (k + M) % M;
          if (k === 0 || curve.mod[i] <= floor) continue;
          hgt = Math.max(1, Math.round(c.h * level(curve.mod[i])));
          ctx.rect(x0 + (k + K) * c.px, base - hgt, c.bar, hgt);
        }
        ctx.fill();
        // the bars of the arms in the chain, lit. While the chain changes, the arms on their way in or
        // out share one fainter colour, made once a frame and not once a bar.
        var faint = count > lo && wExtra >= 0.02 ? U.rgba(P.yellow, (0.95 * wExtra).toFixed(3)) : '';
        for (k = -K; k <= K; k++) {
          i = (k + M) % M;
          r = curve.rank[i];
          if (k === 0 || r >= count || curve.mod[i] <= floor || (r >= lo && !faint)) continue;
          hgt = Math.max(1, Math.round(c.h * level(curve.mod[i])));
          ctx.fillStyle = r < lo ? BAR_LIT : faint;
          ctx.fillRect(x0 + (k + K) * c.px, base - hgt, c.bar, hgt);
        }

        // the water line: the bars that reach above it are the n longest
        var la = cut(lo), lb = cut(count), lv = count === lo ? la : U.lerp(la, lb, wExtra);
        var yc = Math.round(base - c.h * lv) + 0.5;
        ctx.strokeStyle = U.rgba(P.chalk, 0.32);
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 4]);
        ctx.beginPath();
        ctx.moveTo(c.x - 4, yc); ctx.lineTo(c.x + c.w + 4, yc);
        ctx.stroke();
        ctx.setLineDash([]);

        // axis, ticks and labels
        var xt = [x0 + c.bar / 2, x0 + K * c.px + c.bar / 2, x0 + 2 * K * c.px + c.bar / 2], names = ['-' + K, '0', String(K)];
        ctx.strokeStyle = U.rgba(P.chalk, 0.4);
        ctx.beginPath();
        ctx.moveTo(c.x - 4, base + 0.5); ctx.lineTo(c.x + c.w + 4, base + 0.5);
        for (i = 0; i < 3; i++) { ctx.moveTo(Math.round(xt[i]) + 0.5, base + 0.5); ctx.lineTo(Math.round(xt[i]) + 0.5, base + 4.5); }
        ctx.stroke();
        for (i = 0; i < 3; i++) {
          MM.label(ctx, xt[i], base + 5 + L.small, [names[i], 'mono'], { size: L.small, color: P.dim, align: 'center' });
        }
        MM.label(ctx, c.x + c.w + L.small * 0.75, base + L.small * 0.3, ['k', 'math'], { size: L.small * 1.1, color: P.dim });
        // "log |c_k|" above the plot, with the k set as a subscript
        var lx = c.x - 2, ly = c.y - L.small * 0.6;
        lx += MM.label(ctx, lx, ly, ['log |', 'serif', 'c', 'math'], { size: L.small * 1.1, color: P.dim });
        lx += MM.label(ctx, lx + 0.5, ly + L.small * 0.3, ['k', 'math'], { size: L.small * 0.8, color: P.dim });
        MM.label(ctx, lx + 1.5, ly, ['|', 'serif'], { size: L.small * 1.1, color: P.dim });
      }

      function draw() {
        var w = stage.width, h = stage.height, dpr = stage.dpr;
        var L = layout(), sc = L.sc, ox = L.ox - sc * L.cx, oy = L.oy + sc * L.cy;   // screen = (ox + sc x, oy - sc y)
        var j, q, b, i, r;

        // the chain as it stands: n arms, or between two chains while the tour changes over
        var e = morph >= 0 ? U.ease(morph) : 0;
        var nB = morph >= 0 ? nNext : n, lo = Math.min(n, nB), count = Math.max(n, nB);
        var wExtra = nB > n ? e : 1 - e;
        chainAt(curve, phase, count, lo, wExtra, jx, jy);

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        ctx.lineJoin = 'round';
        ctx.lineCap = 'butt';

        // the target, faint
        ctx.strokeStyle = U.rgba(P.chalk, 0.2);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(ox + sc * curve.zr[0], oy - sc * curve.zi[0]);
        for (j = 1; j < M; j++) ctx.lineTo(ox + sc * curve.zr[j], oy - sc * curve.zi[j]);
        ctx.closePath();
        ctx.stroke();

        // the circles: arm j turns about the tip of arm j - 1
        if (p.circles) {
          ctx.lineWidth = 1;
          for (j = 0; j < count; j++) {
            r = curve.amp[j] * sc;
            if (r < 0.75) break;                    // the rest are smaller still
            r *= j < lo ? 1 : wExtra;
            if (r < 0.75) continue;
            ctx.strokeStyle = r > 60 ? CIRCLE_BIG : CIRCLE_SMALL;
            ctx.beginPath();
            ctx.arc(ox + sc * jx[j], oy - sc * jy[j], r, 0, TAU);
            ctx.stroke();
          }
        }

        // the line drawn so far: at most one lap of it, brightest at the pen
        var fade = morph >= 0 ? 1 - e : 1;          // wiped while the chain changes
        // The pen is between sample i0 and the next. Steps that add up to a place exactly on a sample
        // may fall a hair short of it; the pen is on that sample all the same.
        var head = phase * M, i0 = Math.floor(head + 1e-6), frac = Math.max(0, head - i0);
        var vis = Math.min(1, since);
        var cnt = Math.min(M, Math.floor(vis * M - frac + 1e-6) + 1);   // samples behind the pen that are drawn
        var tipX = ox + sc * jx[count], tipY = oy - sc * jy[count];
        var thick = U.clamp(Math.min(w, h) / 760, 0.9, 1.35);
        // The line runs back from the pen through the samples i0, i0 - 1, ... While the chain changes,
        // the finished lap ends at its own first sample instead: the tip has left it.
        var penX = tipX, penY = tipY, qa, qb, age;
        if (morph >= 0) { penX = ox + sc * tr[i0]; penY = oy - sc * ti[i0]; }
        if (fade > 0.01) {
          for (b = 0; b < BANDS; b++) {
            qa = BAND_AT[b];
            qb = Math.min(BAND_AT[b + 1], cnt - 1);
            if (qa > cnt - 1) break;
            if (b > 0 && qb <= qa) continue;
            age = (qa + qb) / 2 / M;
            ctx.strokeStyle = U.rgba(P.yellow, (inkAlpha(age) * fade).toFixed(3));
            ctx.lineWidth = inkWidth(age) * thick;
            ctx.beginPath();
            if (b === 0) { ctx.moveTo(penX, penY); q = 0; }
            else { i = (i0 - qa + M) % M; ctx.moveTo(ox + sc * tr[i], oy - sc * ti[i]); q = qa + 1; }
            for (; q <= qb; q++) {
              i = (i0 - q + M) % M;
              ctx.lineTo(ox + sc * tr[i], oy - sc * ti[i]);
            }
            // a full lap ends where it began: join its oldest sample to the pen
            if (cnt === M && qb === M - 1) ctx.lineTo(penX, penY);
            ctx.stroke();
          }
        }

        // the arms, from the centre to the pen
        ctx.strokeStyle = U.rgba(P.chalk, 0.85);
        ctx.lineWidth = 1.2 * thick;
        ctx.beginPath();
        ctx.moveTo(ox + sc * jx[0], oy - sc * jy[0]);
        for (j = 1; j <= count; j++) ctx.lineTo(ox + sc * jx[j], oy - sc * jy[j]);
        ctx.stroke();
        ctx.fillStyle = U.rgba(P.chalk, 0.85);
        ctx.beginPath();
        ctx.arc(ox + sc * jx[0], oy - sc * jy[0], 2.2 * thick, 0, TAU);
        ctx.fill();
        // the pen
        ctx.fillStyle = P.yellow;
        ctx.beginPath();
        ctx.arc(tipX, tipY, 3.6 * thick, 0, TAU);
        ctx.fill();

        if (L.chart) drawChart(L, lo, count, wExtra);

        MM.label(ctx, L.pad, L.pad + L.size, ['n', 'math', ' = ' + nB, 'mono'], { size: L.size });
      }

      // Under the controls: which arms are in the chain, and how far the drawing is from the target.
      function report() {
        var m = morph >= 0 ? nNext : n, key = p.curve + m, list = [], j, err;
        if (key === noteKey) { stage.readout(note); return; }
        for (j = 0; j < Math.min(m, 6); j++) list.push(curve.freq[j]);
        err = 100 * Math.sqrt(curve.left[m] / curve.left[0]);
        note = 'arms k = ' + list.join(', ') + (m > 6 ? ', ...' : '') +
          '\nrms error / rms radius = ' + (err >= 9.95 ? err.toFixed(0) : err >= 0.995 ? err.toFixed(1) : err.toFixed(2)) + '%';
        noteKey = key;
        stage.readout(note);
      }

      begin();

      return {
        frame: function (t, dt) {
          if (dt > 0) advance(dt);
          draw();
          report();
        },
        param: function (key, value) {
          if (key === 'n') {
            // the viewer took the slider: stop the tour and draw with exactly this many circles
            n = top = U.clamp(Math.round(value) || N_DEFAULT, 1, N_MAX);
            morph = -1;
            stage.setParam('grow', false);
            retrace();
          } else if (key === 'grow') {
            if (morph >= 0) { morph = -1; n = nNext; since = 0; }
            if (value) {
              // start the tour from a single circle and climb to the viewer's number
              // (or to the usual one, if theirs leaves nothing to climb)
              if (top < 8) top = N_DEFAULT;
              steps = tourOf(top);
              step = 0;
              n = 1;
              phase = 0;
              since = 0;
              stage.setParam('n', n);
            }
            retrace();
          } else if (key === 'curve') {
            curve = curveOf(value);
            layKey = '';
            begin();
          }
        },
        resize: function () { layKey = ''; }
      };
    }
  });
})();
