/*
 * Plate: the Hopf fibration.
 *
 * The 3-sphere S^3 = { (z1, z2) in C^2 : |z1|^2 + |z2|^2 = 1 } is a union of disjoint great circles,
 * the orbits  t -> (e^{it} z1, e^{it} z2).  The Hopf map
 *     h(z1, z2) = ( 2 z1 conj(z2), |z1|^2 - |z2|^2 )   in C x R = R^3
 * is constant on each orbit and takes its values on the unit sphere S^2, one circle for each point:
 * over the point with polar angle th and azimuth ph lies the fibre
 *     t -> ( cos(th/2) e^{i(t + ph)}, sin(th/2) e^{it} ).
 *
 * Stereographic projection from (0, 0, 0, 1), (x1, x2, x3, x4) -> (x1, x2, x3) / (1 - x4), brings S^3
 * (less one point) into ordinary space. Write a = cos(th/2), b = sin(th/2). The fibre becomes the circle
 *     X(s) = ((b - cos s) / a) e1 + (sin s / a) e2,
 *     e1 = (-sin ph, cos ph, 0),   e2 = (-a cos ph, -a sin ph, -b),
 * of radius 1/a in a plane through the origin; it comes nearest the origin at s = 0 (distance
 * d = a / (1 + b)) and goes farthest at s = pi (distance 1/d). Over the north pole of S^2 it is the
 * unit circle, over the south pole the vertical axis (a circle through the point at infinity), and the
 * circles over the latitude th lie on the torus of revolution with radii 1/a and b/a. These tori nest,
 * and any two fibres are linked once.
 *
 * A rotation of S^2 is induced by an isometry of S^3 (an element of SU(2)) that carries fibres to
 * fibres, so turning the base points turns the whole family of circles. A ring of base points that
 * sweeps across the south pole has its torus pass through infinity and come back inside out: the
 * solid torus that was its inside (the fibres over the disc of S^2 away from the south pole) has
 * become its outside. A ring at the angle th from its axis does so when th >= 180 deg - 2 tilt.
 *
 * On the board: rings of base points (circles of latitude at rest) turn rigidly about an axis tilted
 * from the vertical, and each base point's fibre is drawn as a thin closed curve, colored by the
 * point's place round its ring. The fibres over the two poles, which stay put, are in chalk white. An
 * inset shows the base sphere with the same points in the same colors, seen from the same direction.
 * Two fibres are drawn heavier, to show one link of the chain: one from the middle ring, and from
 * another ring the one whose base point lies farthest from the first's, so that the two circles
 * keep well apart while each passes through the other. Their base points are ringed in the inset,
 * and their radii are read out.
 * Only a bounded part of space is shown, fading out towards its edge, so a fibre that grows enormous
 * as its base point nears the south pole leaves the picture as a fading, nearly straight arc.
 *
 * All of this is checked numerically: the mathematics in out/hopf/verify-math.js, the functions of
 * this file in out/hopf/verify-plate.js, and the finished picture, pixel by pixel against curves
 * computed from the definitions alone, in out/hopf/verify-pixels.js. The two marked fibres, the
 * readout and the smoothness of the curves at every pixel density are checked in
 * out/fix/hopf/scripts (verify-marked.js, verify-drawn.js, sag.js).
 */
(function () {
  'use strict';

  var U = MM.util, P = MM.palette, TAU = U.TAU;

  /* ====================================================================== geometry (no drawing)
     out/hopf/verify-plate.js runs everything between the two "geometry" markers under Node. */
  // >>> geometry

  var A_MIN = 1e-9;      // a fibre with a = cos(th/2) below this is drawn as if a were this (a circle of radius 1e9)
  var EYE = 14;          // distance of the eye from the origin
  var DEPTH = 4;         // the picture shows what lies within this distance in front of and behind the origin
  var HALF_X = 4.05;     // at least this much of space is shown to the left and right of the origin
  var WIDEST = 8;        // on a very long board, the picture stops this far from the origin
  var FADE_FROM = 0.66;  // fibres fade out over the outer part of the visible region (1 is its edge)
  var FAR_DIM = 0.2;     // brightness of the points farthest from the eye, relative to the nearest

  /* The colatitudes of the rings of base points, in radians, measured from the axis of the rings. */
  function ringColatitudes(count) {
    var out = [], lo = 40, hi = 110, k;
    if (count <= 1) return [75 * Math.PI / 180];
    for (k = 0; k < count; k++) out.push((lo + (hi - lo) * k / (count - 1)) * Math.PI / 180);
    return out;
  }

  /* The base points at rest: `rings` circles of latitude with `perRing` points each, written into out
     ring after ring (three numbers each). Returns how many. The points stand half a step off the
     meridian through the turning axis, so that at the default settings none of them sits on the axis
     and stands still. */
  function ringPoints(rings, perRing, out) {
    var cols = ringColatitudes(rings), i = 0, k, j, ph;
    for (k = 0; k < rings; k++) {
      for (j = 0; j < perRing; j++) {
        ph = 2 * Math.PI * (j + 0.5) / perRing;
        out[i++] = Math.sin(cols[k]) * Math.cos(ph);
        out[i++] = Math.sin(cols[k]) * Math.sin(ph);
        out[i++] = Math.cos(cols[k]);
      }
    }
    return rings * perRing;
  }

  /* The base sphere turns unevenly: it lingers near psi = 0, where the rings are circles of latitude
     and their tori are tori of revolution. unevenness(psi) is proportional to the angular speed at the
     angle psi, and pace(psi) is that speed divided by its mean over a turn (the mean in time), so that
     a whole turn takes exactly as long as it would at a steady pace. */
  function unevenness(psi) {
    var x = 2 * Math.abs(Math.sin(psi / 2));
    return 0.3 + 0.7 * (x < 1 ? x * x * (3 - 2 * x) : 1);
  }
  var MEAN_SLOWNESS = (function () {                       // the mean over a turn of 1 / unevenness
    var sum = 0, i;
    for (i = 0; i < 720; i++) sum += 1 / unevenness(2 * Math.PI * (i + 0.5) / 720);
    return sum / 720;
  })();
  function pace(psi) { return unevenness(psi) * MEAN_SLOWNESS; }

  /* The rotation of space by the angle psi about the axis (sin tilt, 0, cos tilt), as a row-major
     3x3 matrix written into m (Rodrigues' formula). */
  function axisRotation(tilt, psi, m) {
    var ax = Math.sin(tilt), az = Math.cos(tilt), c = Math.cos(psi), s = Math.sin(psi), k = 1 - c;
    m[0] = c + k * ax * ax;  m[1] = -s * az;  m[2] = k * ax * az;
    m[3] = s * az;           m[4] = c;        m[5] = -s * ax;
    m[6] = k * ax * az;      m[7] = s * ax;   m[8] = c + k * az * az;
    return m;
  }

  /* Of the n unit vectors stored in pts from position `first` on, the index of the one that comes
     nearest the south pole as the sphere turns about the axis (sin tilt, 0, cos tilt). A point at the
     angle c from the axis stays at that angle, and the south pole is at the angle pi - tilt from it. */
  function nearestPassOfSouthPole(pts, first, n, tilt) {
    var ax = Math.sin(tilt), az = Math.cos(tilt), best = first, bestGap = Infinity, j, c, gap;
    for (j = first; j < first + n; j++) {
      c = pts[3 * j] * ax + pts[3 * j + 2] * az;
      gap = Math.abs(Math.PI - tilt - Math.acos(c < -1 ? -1 : c > 1 ? 1 : c));
      if (gap < bestGap - 1e-9) { bestGap = gap; best = j; }
    }
    return best;
  }

  /* Of the count unit vectors stored in pts, n to a ring, the index of the one that lies farthest on
     the sphere from the vector number `from`, looking outside the ring of `from` if there is another
     ring. Where several are equally far, the first of them. */
  function farthestInAnotherRing(pts, count, n, from) {
    var ring = Math.floor(from / n), best = from, least = Infinity, j, d;
    for (j = 0; j < count; j++) {
      if (count > n && Math.floor(j / n) === ring) continue;
      d = pts[3 * j] * pts[3 * from] + pts[3 * j + 1] * pts[3 * from + 1] + pts[3 * j + 2] * pts[3 * from + 2];
      if (d < least - 1e-9) { least = d; best = j; }
    }
    return best;
  }

  /* The radius 1 / cos(th/2) of the projected fibre over a base point at height pz = cos(th). */
  function fibreRadius(pz) {
    return 1 / Math.max(A_MIN, Math.sqrt(Math.max(0, (1 + pz) / 2)));
  }

  /* The fibre over the unit vector (px, py, pz) of the base sphere, after stereographic projection:
     the circle X(s) = c + cos(s) u + sin(s) v with c = (b/a) e1, u = -(1/a) e1, v = (1/a) e2, so that
     s = 0 is its point nearest the origin, c + u = -d e1. The part inside the ball |X| <= rhoMax is
     the arc -sMax <= s <= sMax (the whole circle if sMax = pi). Writes the nearest point (nx, ny, nz),
     u, v, a, b, d and sMax into o. */
  function fibreCircle(px, py, pz, rhoMax, o) {
    var a = Math.sqrt(Math.max(0, (1 + pz) / 2)), b = Math.sqrt(Math.max(0, (1 - pz) / 2));
    if (a < A_MIN) { a = A_MIN; b = Math.sqrt(1 - a * a); }
    var m = Math.sqrt(px * px + py * py), cph = 1, sph = 0;   // at the poles the azimuth does not matter
    if (m > 1e-12) { cph = px / m; sph = py / m; }
    var k = 1 / a, d = a / (1 + b);                           // d = (1 - b)/a without the cancellation
    o.nx = sph * d;   o.ny = -cph * d;  o.nz = 0;             // nearest point, -d e1
    o.ux = sph * k;   o.uy = -cph * k;  o.uz = 0;             // u = -(1/a) e1
    o.vx = -cph;      o.vy = -sph;      o.vz = -b * k;        // v = (1/a) e2
    o.a = a;
    o.b = b;
    o.d = d;
    // |X(s)|^2 = d^2 + 4 b sin(s/2)^2 / a^2 reaches rhoMax^2 at s = sMax; the farthest point is at 1/d
    if (rhoMax * d >= 1) o.sMax = Math.PI;
    else o.sMax = 2 * Math.asin(Math.min(1, a * Math.sqrt((rhoMax * rhoMax - d * d) / (4 * b))));
    return o;
  }

  /* The points of that arc at n + 1 equally spaced values of s from -sMax to sMax, written into xyz
     (three numbers each). Uses the half angle,
         X(s) = nearest + 2 sin(s/2) (cos(s/2) v - sin(s/2) u),
     which stays accurate for the huge circles that pass near the projection pole. */
  function fibrePoints(o, n, xyz) {
    var half = o.sMax / n, cd = Math.cos(half), sd = Math.sin(half);   // s advances by 2 * half
    var ch = Math.cos(o.sMax / 2), sh = -Math.sin(o.sMax / 2), i, j, g, t;
    for (i = 0, j = 0; i <= n; i++, j += 3) {
      g = 2 * sh;
      xyz[j] = o.nx + g * (ch * o.vx - sh * o.ux);
      xyz[j + 1] = o.ny + g * (ch * o.vy - sh * o.uy);
      xyz[j + 2] = o.nz + g * (ch * o.vz - sh * o.uz);
      t = ch * cd - sh * sd; sh = sh * cd + ch * sd; ch = t;
    }
  }

  /* How many segments to draw the arc of the fibre o with, at `scale` pixels per unit on a screen
     with `dpr` device pixels to the pixel (one, if dpr is not given): enough to keep the polygon
     within three tenths of a device pixel of the circle before perspective, which enlarges what is
     near the eye up to 1.4 times (a chord that turns through the angle x strays r x^2 / 8 from a
     circle of radius r), and short enough, 24 pixels, for the fade along a nearly straight arc to
     look continuous. At least 16, at most `most`. */
  function segmentCount(o, scale, most, dpr) {
    var radiusPx = scale / o.a;
    var n = Math.ceil(2 * o.sMax * Math.max(Math.sqrt(radiusPx * (dpr || 1) / 2.4), radiusPx / 24));
    return n < 16 ? 16 : n > most ? most : n;
  }

  /* The view of a board of w by h pixels from an eye at azimuth az and elevation el, looking at the
     origin with the vertical axis upright. What is visible: the points whose image falls inside an
     ellipse inscribed in the board (so a long board shows more of space) and which lie no more than
     DEPTH in front of or behind the origin. */
  function makeView(w, h, az, el, v) {
    var ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el);
    v.rx = -sa;       v.ry = ca;                           // to the right of the eye (horizontal)
    v.ux = -se * ca;  v.uy = -se * sa;  v.uz = ce;         // upwards
    v.ex = ce * ca;   v.ey = ce * sa;   v.ez = se;         // towards the eye
    v.cx = w / 2;
    v.cy = h / 2;
    // The tori at rest reach 3.17 from the axis and 1.43 above and below the horizontal plane; seen
    // from the elevation el they need about this much room above and below the origin.
    var halfY = 2.33 + 1.72 * Math.abs(se);
    v.scale = 0.98 * Math.min(w / 2 / HALF_X, h / 2 / halfY);          // pixels per unit at the origin
    v.hx = Math.min(0.49 * w, WIDEST * v.scale);                        // half-axes of the visible ellipse, in pixels
    v.hy = Math.min(0.49 * h, WIDEST * v.scale);
    // Every visible point lies within this distance of the origin: at depth -DEPTH, the far end, the
    // ellipse spans (1 + DEPTH / EYE) times as much of space as it does at the origin.
    var wide = Math.max(v.hx, v.hy) / v.scale * (1 + DEPTH / EYE);
    v.clip = Math.sqrt(wide * wide + DEPTH * DEPTH);
    v.keep = v.keep || [];   // places on the board the fibres stay out of: see keepOut
    v.keep.length = 0;
    return v;
  }

  /* Keeps the fibres away from a label or an inset: nothing is drawn within r0 pixels of the
     horizontal segment from (x0, y) to (x1, y), and the fibres fade in between r0 and r1. */
  function keepOut(v, x0, x1, y, r0, r1) {
    v.keep.push(x0, x1, y, r0 * r0, 1 / (r1 * r1 - r0 * r0));
  }

  /* Projects the n + 1 points in xyz onto the board: screen positions go into pts from index p0 on,
     and into q the brightness of each point, between 0 and 1: a fade towards the edge of the visible
     ellipse, times a fade towards the front and the back, times a depth cue (far points are dimmer). */
  function projectPoints(v, xyz, n, pts, p0, q) {
    var i, j, m, X, Y, Z, depth, k, sx, sy, e, g, t, fade, dx, dy;
    var ix = 1 / (v.hx * v.hx), iy = 1 / (v.hy * v.hy), iz = 1 / (DEPTH * DEPTH), span = 1 / (1 - FADE_FROM);
    var keep = v.keep, nk = keep.length;
    for (i = 0, j = 0; i <= n; i++, j += 3) {
      X = xyz[j]; Y = xyz[j + 1]; Z = xyz[j + 2];
      depth = X * v.ex + Y * v.ey + Z * v.ez;
      k = v.scale * EYE / (EYE - depth);                               // perspective
      sx = k * (X * v.rx + Y * v.ry);
      sy = k * (X * v.ux + Y * v.uy + Z * v.uz);
      pts[p0 + 2 * i] = sx = v.cx + sx;
      pts[p0 + 2 * i + 1] = sy = v.cy - sy;
      dx = sx - v.cx; dy = sy - v.cy;
      e = dx * dx * ix + dy * dy * iy;                                 // 1 on the edge of the visible ellipse
      g = depth * depth * iz;                                          // 1 at the front and at the back
      if (e >= 1 || g >= 1) { q[i] = 0; continue; }
      fade = FAR_DIM + (1 - FAR_DIM) * (0.5 + depth / (2 * DEPTH));    // the depth cue
      if (e > FADE_FROM) { t = (e - FADE_FROM) * span; fade *= 1 - t * t * (3 - 2 * t); }
      if (g > FADE_FROM) { t = (g - FADE_FROM) * span; fade *= 1 - t * t * (3 - 2 * t); }
      for (m = 0; m < nk; m += 5) {
        dx = sx < keep[m] ? keep[m] - sx : sx > keep[m + 1] ? sx - keep[m + 1] : 0;
        dy = sy - keep[m + 2];
        t = (dx * dx + dy * dy - keep[m + 3]) * keep[m + 4];
        if (t < 1) fade *= t <= 0 ? 0 : t * t * (3 - 2 * t);
      }
      q[i] = fade;
    }
  }

  // <<< geometry

  MM.register({
    id: 'hopf',
    title: 'Hopf fibration',
    field: 'Topology',
    tex: 'h(z_1, z_2) = \\bigl(2 z_1 \\bar z_2,\\; |z_1|^2 - |z_2|^2\\bigr)',
    plain: 'h(z₁, z₂) = (2 z₁ z̄₂, |z₁|² − |z₂|²)',
    blurb: 'The sphere $S^3$ in four dimensions is a union of disjoint circles, one for each point of the ordinary sphere $S^2$, and $h$ sends each circle to its point. In stereographic projection one becomes a straight line, those over a ring of points on $S^2$ lie on a torus, and any two are linked. Rotating $S^2$ can turn a torus inside out through infinity.',
    hint: 'Drag the board to turn the view.',
    params: [
      { key: 'fibres', label: 'Circles per ring', min: 6, max: 48, step: 1, value: 24 },
      { key: 'rings', label: 'Rings', min: 1, max: 5, step: 1, value: 3 },
      { key: 'tilt', label: 'Tilt of the turning axis', min: 0, max: 90, step: 1, value: 75, format: function (v) { return '$\\mathtt{' + v.toFixed(0) + '}^\\circ$'; } },
      { key: 'speed', label: 'Speed', min: 0, max: 6, step: 0.1, value: 1.5, format: function (v) { return v.toFixed(1) + ' turns/min'; } }
    ],
    poster: 0.5,
    interactive: true,

    create: function (stage) {
      var ctx = stage.canvas.getContext('2d');

      var MAX_RINGS = 5, MAX_PER_RING = 48, MAX_SEG = 256;
      var MAX_FIBRES = MAX_RINGS * MAX_PER_RING + 2;           // + the two fixed fibres over the poles
      var LEVELS = 14;                                         // brightness steps along a fibre
      var VIEW_TURN = 0.05;                                    // radians per second

      var pts = new Float32Array(MAX_FIBRES * (MAX_SEG + 1) * 2);   // screen points of every fibre
      var lev = new Uint8Array(MAX_FIBRES * MAX_SEG);               // brightness level of every segment
      var segs = new Int16Array(MAX_FIBRES);                        // segments in each fibre
      var base0 = new Float64Array(MAX_FIBRES * 3);                 // base points at rest
      var base = new Float64Array(MAX_FIBRES * 3);                  // base points now
      var xyz = new Float64Array((MAX_SEG + 1) * 3);
      var q = new Float32Array(MAX_SEG + 1);
      var levelMask = new Int32Array(MAX_PER_RING + 1);             // which levels each color uses this frame
      var rot = new Float64Array(9);
      var circle = {}, view = {};

      var rings = 0, perRing = 0, colors = [], marked = 0, marked2 = 0;
      var psi = 0;                 // how far the base sphere has turned
      var az = -0.9, el = 0.42;    // the viewpoint: azimuth and elevation
      var drag = null;

      function build() {
        var p = stage.params, j;
        rings = U.clamp(Math.round(p.rings), 1, MAX_RINGS);
        perRing = U.clamp(Math.round(p.fibres), 3, MAX_PER_RING);
        ringPoints(rings, perRing, base0);
        // a circle takes its color from its base point's place round the ring
        colors = [];
        for (j = 0; j < perRing; j++) {
          var c = U.ramp(j / perRing, true);
          colors.push('rgb(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ')');
        }
        colors.push(P.chalk);                          // the two fixed fibres
        // two circles are drawn heavier: the one of the middle ring that will grow the largest, and
        // the one of another ring whose base point lies farthest from the first's
        marked = nearestPassOfSouthPole(base0, Math.floor(rings / 2) * perRing, perRing, p.tilt * Math.PI / 180);
        marked2 = farthestInAnotherRing(base0, rings * perRing, perRing, marked);
      }

      /* A radius as the readout gives it. */
      function shown(radius) {
        return radius < 100 ? radius.toFixed(2) : radius < 1e5 ? radius.toFixed(0) : 'over 100000';
      }

      function measure(text, kind, size) {
        ctx.font = MM.font(size, kind);
        return ctx.measureText(text).width;
      }

      /* "lead S^sup tail", the name of a sphere with its dimension as a superscript. Returns the width;
         draws only if color is given. */
      function sphereLabel(x, y, lead, sup, tail, size, color, align) {
        var gap = size * 0.04, small = size * 0.7;
        var wLead = lead ? measure(lead, 'italic', size) : 0, wS = measure('S', 'math', size);
        var wSup = measure(sup, 'serif', small), wTail = tail ? measure(tail, 'italic', size) : 0;
        var total = wLead + wS + gap + wSup + wTail;
        if (!color) return total;
        var x0 = align === 'center' ? x - total / 2 : x;
        if (lead) MM.label(ctx, x0, y, [lead, 'italic'], { size: size, color: color });
        MM.label(ctx, x0 + wLead, y, ['S', 'math'], { size: size, color: color });
        MM.label(ctx, x0 + wLead + wS + gap, y - size * 0.36, [sup, 'serif'], { size: small, color: color });
        if (tail) MM.label(ctx, x0 + wLead + wS + gap + wSup, y, [tail, 'italic'], { size: size, color: color });
        return total;
      }

      function draw() {
        var w = stage.width, h = stage.height, dpr = stage.dpr;
        var s = Math.min(w, h);
        var count = rings * perRing, f, i, j, k, n, o;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        // where the labels and the inset go: the title top left, the base sphere bottom right
        var size = U.clamp(s * 0.034, 13, 19), pad = Math.max(12, s * 0.03);
        var spare = Math.max(w - s, h - s) / 2;
        var ir = U.clamp(Math.max(s * 0.09, Math.min(spare * 0.36, s * 0.16)), 26, 170);   // radius of the inset
        var titleW = sphereLabel(0, 0, '', '3', ' in stereographic projection', size);
        var nameW = sphereLabel(0, 0, 'base sphere ', '2', '', size);
        var ix = w - pad - Math.max(ir, nameW / 2), iy = h - pad - size * 1.5 - ir;
        var nameY = iy + ir + size * 1.25;

        // the base points, turned by psi about the tilted axis; the two poles stay put
        axisRotation(stage.params.tilt * Math.PI / 180, psi, rot);
        for (f = 0; f < count; f++) {
          var x0 = base0[3 * f], y0 = base0[3 * f + 1], z0 = base0[3 * f + 2];
          base[3 * f] = rot[0] * x0 + rot[1] * y0 + rot[2] * z0;
          base[3 * f + 1] = rot[3] * x0 + rot[4] * y0 + rot[5] * z0;
          base[3 * f + 2] = rot[6] * x0 + rot[7] * y0 + rot[8] * z0;
        }
        base[3 * count] = 0; base[3 * count + 1] = 0; base[3 * count + 2] = 1;
        base[3 * count + 3] = 0; base[3 * count + 4] = 0; base[3 * count + 5] = -1;

        makeView(w, h, az, el, view);
        keepOut(view, ix, ix, iy, ir + 3, ir * 1.4 + 12);
        keepOut(view, ix - nameW / 2, ix + nameW / 2, nameY - size * 0.3, size * 0.8, size * 2);
        keepOut(view, pad, pad + titleW, pad + size * 0.65, size * 0.9, size * 2.4);

        for (j = 0; j <= perRing; j++) levelMask[j] = 0;
        for (f = 0; f < count + 2; f++) {
          o = fibreCircle(base[3 * f], base[3 * f + 1], base[3 * f + 2], view.clip, circle);
          n = segmentCount(o, view.scale, MAX_SEG, dpr);
          fibrePoints(o, n, xyz);
          projectPoints(view, xyz, n, pts, f * (MAX_SEG + 1) * 2, q);
          var l0 = f * MAX_SEG, mask = 0;
          for (i = 0; i < n; i++) {
            k = Math.round((q[i] + q[i + 1]) * 0.5 * LEVELS);
            lev[l0 + i] = k;
            mask |= 1 << k;
          }
          segs[f] = n;
          levelMask[f < count ? f % perRing : perRing] |= mask;
        }

        // one stroke per color and brightness level; overlapping strokes add up, so many circles
        // are drawn fainter and finer than few, and fainter on a small board, where the lines
        // cannot be made any finer and lie closer together
        var crowd = 72 / count;
        var glow = 0.85 * U.clamp(Math.pow(crowd, 0.55), 0.45, 1.15) * U.clamp(Math.sqrt(s / 600), 0.72, 1);
        var lw = U.clamp(s / 700, 0.85, 1.6) * U.clamp(Math.pow(crowd, 0.2), 0.8, 1.15), u;
        // Past 72 circles, strokes wider than a pixel are narrowed towards one pixel, which they
        // reach at 120 circles: where a pixel is one device pixel, a stroke no wider than that is
        // much cheaper to paint, and the densest picture takes less than half the time. What a
        // stroke loses in width it gains in opacity, and so sheds the same light; it is narrowed
        // no further than full opacity allows.
        var thin = U.clamp((count - 72) / 48, 0, 1), alpha, wide, light;
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineCap = 'butt';
        ctx.lineJoin = 'round';
        for (j = 0; j <= perRing; j++) {
          ctx.strokeStyle = colors[j];
          var special = j === perRing;
          for (k = 1; k <= LEVELS; k++) {
            if (!(levelMask[j] & (1 << k))) continue;
            u = k / LEVELS;
            alpha = (special ? 0.5 : glow) * Math.pow(u, 1.25);
            wide = lw * (0.7 + 0.6 * u);
            if (thin > 0 && wide > 1) {
              light = alpha * wide;
              wide = Math.max(1 + (wide - 1) * (1 - thin), light);
              alpha = light / wide;
            }
            ctx.globalAlpha = alpha;
            ctx.lineWidth = wide;
            ctx.beginPath();
            if (special) { trace(count, k); trace(count + 1, k); }
            else for (f = j; f < count; f += perRing) trace(f, k);
            ctx.stroke();
          }
        }
        // the two marked fibres once more, heavier
        for (i = 0; i < 2; i++) {
          f = i ? marked2 : marked;
          ctx.strokeStyle = colors[f % perRing];
          for (k = 1; k <= LEVELS; k++) {
            u = k / LEVELS;
            ctx.globalAlpha = Math.pow(u, 0.8);
            ctx.lineWidth = lw * (1.05 + 0.8 * u);
            ctx.beginPath();
            trace(f, k);
            ctx.stroke();
          }
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';

        drawInset(ix, iy, ir, count);
        sphereLabel(ix, nameY, 'base sphere ', '2', '', size, P.dim, 'center');
        sphereLabel(pad, pad + size, '', '3', ' in stereographic projection', size, P.chalk, 'left');

        stage.readout('marked circles: radii ' + shown(fibreRadius(base[3 * marked + 2])) + ', ' + shown(fibreRadius(base[3 * marked2 + 2])));
      }

      /* Adds to the current path the segments of fibre f that have brightness level k. */
      function trace(f, k) {
        var open = false, pp = f * (MAX_SEG + 1) * 2, ll = f * MAX_SEG, n = segs[f], i;
        for (i = 0; i < n; i++) {
          if (lev[ll + i] === k) {
            if (!open) { ctx.moveTo(pts[pp + 2 * i], pts[pp + 2 * i + 1]); open = true; }
            ctx.lineTo(pts[pp + 2 * i + 2], pts[pp + 2 * i + 3]);
          } else open = false;
        }
      }

      /* The base sphere, seen from the same direction as the fibres, with one dot for each circle. */
      function drawInset(ix, iy, ir, count) {
        var v = view, f, x, y, z, i;
        // the dots: smaller when a ring holds many, so that neighbors stay apart
        var dot = Math.max(1.1, U.clamp(ir * 0.05, 1.7, 4.2) * U.clamp(Math.sqrt(24 / perRing), 0.62, 1));

        // the axis the base points turn about, as a spindle through the sphere: the far end first
        var tilt = stage.params.tilt * Math.PI / 180, ax = Math.sin(tilt), azc = Math.cos(tilt);
        var Ax = ax * v.rx, Ay = ax * v.ux + azc * v.uz, Az = ax * v.ex + azc * v.ez;
        if (Az < 0) { Ax = -Ax; Ay = -Ay; }             // now (Ax, Ay) is the end of the axis nearer the eye
        ctx.lineWidth = 1;
        ctx.strokeStyle = U.rgba(P.dim, 0.8);
        ctx.beginPath();
        ctx.moveTo(ix - ir * Ax, iy + ir * Ay);
        ctx.lineTo(ix - ir * 1.28 * Ax, iy + ir * 1.28 * Ay);
        ctx.stroke();

        ctx.fillStyle = P.boardLift;
        ctx.beginPath();
        ctx.arc(ix, iy, ir, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = U.rgba(P.chalk, 0.35);
        ctx.stroke();

        // the equator, fainter on the far side
        for (var side = 0; side < 2; side++) {
          ctx.strokeStyle = U.rgba(P.chalk, side ? 0.22 : 0.08);
          ctx.beginPath();
          var open = false;
          for (i = 0; i <= 72; i++) {
            var t = TAU * i / 72, c = Math.cos(t), sn = Math.sin(t);
            z = c * v.ex + sn * v.ey;
            if ((z >= 0) === (side === 1)) {
              x = ix + ir * (c * v.rx + sn * v.ry); y = iy - ir * (c * v.ux + sn * v.uy);
              if (open) ctx.lineTo(x, y); else { ctx.moveTo(x, y); open = true; }
            } else open = false;
          }
          ctx.stroke();
        }

        // the dots, the far side first (smaller and dimmer); the two poles in chalk, like their fibres
        for (var pass = 0; pass < 2; pass++) {
          for (f = 0; f < count + 2; f++) {
            x = base[3 * f]; y = base[3 * f + 1]; z = base[3 * f + 2];
            var depth = x * v.ex + y * v.ey + z * v.ez;
            if ((depth >= 0) !== (pass === 1)) continue;
            var sx = ix + ir * (x * v.rx + y * v.ry), sy = iy - ir * (x * v.ux + y * v.uy + z * v.uz);
            ctx.fillStyle = colors[f < count ? f % perRing : perRing];
            ctx.globalAlpha = pass ? 1 : 0.55;
            ctx.beginPath();
            ctx.arc(sx, sy, pass ? dot : dot * 0.7, 0, TAU);
            ctx.fill();
            if (f === marked || f === marked2) {
              ctx.strokeStyle = P.chalk;
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.arc(sx, sy, Math.max(dot * 2.1, 4.5), 0, TAU);
              ctx.stroke();
              ctx.lineWidth = 1;
            }
          }
        }
        ctx.globalAlpha = 1;

        // the near end of the spindle
        ctx.strokeStyle = U.rgba(P.dim, 0.8);
        ctx.beginPath();
        ctx.moveTo(ix + ir * Ax, iy - ir * Ay);
        ctx.lineTo(ix + ir * 1.28 * Ax, iy - ir * 1.28 * Ay);
        ctx.stroke();
        ctx.fillStyle = P.dim;
        ctx.beginPath();
        ctx.arc(ix + ir * Ax, iy - ir * Ay, 1.5, 0, TAU);
        ctx.fill();
      }

      build();

      return {
        frame: function (t, dt) {
          if (dt > 0) {
            psi += stage.params.speed * (TAU / 60) * pace(psi) * dt;
            if (psi > TAU) psi -= TAU;
            // the eye goes round the other way from the base points, so that the two turnings
            // never cancel on the board (they would when the axis is upright)
            if (!drag) az -= VIEW_TURN * dt;
            if (az < -Math.PI) az += TAU;
          }
          draw();
        },
        param: function (key) {
          if (key !== 'speed') build();
        },
        pointer: function (type, x, y) {
          if (type === 'down') drag = { x: x, y: y };
          else if (type === 'move' && drag) {
            az -= (x - drag.x) * 0.008;
            az -= TAU * Math.round(az / TAU);                      // keep it within half a turn of zero
            el = U.clamp(el + (y - drag.y) * 0.008, -1.45, 1.45);
            drag.x = x;
            drag.y = y;
          } else if (type === 'up' || type === 'leave') drag = null;
        }
      };
    }
  });
})();
