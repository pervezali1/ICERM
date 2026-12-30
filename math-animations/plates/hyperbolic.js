/*
 * Plate: a regular tiling of the hyperbolic plane, drawn in the Poincare disk and set gliding.
 *
 * The disk |z| < 1 with the metric ds = 2|dz| / (1 - |z|^2) is a map of the hyperbolic plane (curvature
 * -1). Its straight lines are the diameters and the circular arcs that meet the unit circle at right
 * angles, and the unit circle itself is infinitely far away.
 *
 * The tiling {p, q} has q regular p-gons at every vertex; it lives in the hyperbolic plane when
 * (p - 2)(q - 2) > 4. Cut a tile into 2p right triangles with angles pi/p (at the centre), pi/q (at a
 * vertex) and pi/2 (at the midpoint of a side). Hyperbolic trigonometry gives
 *     cosh(circumradius) = cot(pi/p) cot(pi/q),     cosh(inradius) = cos(pi/q) / sin(pi/p),
 * and a point at hyperbolic distance d from the centre of the disk sits at Euclidean radius tanh(d/2),
 * so the vertices of the central tile lie at radius sqrt(cos(pi/p + pi/q) / cos(pi/p - pi/q)).
 *
 * The orientation-preserving isometries of the disk are the maps
 *     z -> (a z + b) / (conj(b) z + conj(a)),     |a|^2 - |b|^2 = 1,
 * stored below as [Re a, Im a, Re b, Im b]; composing maps multiplies the matrices [[a, b], [conj b, conj a]].
 * The half-turn about the midpoint of a side carries a tile onto its neighbour across that side (the same
 * tile its mirror image in the side would give), so the tiling is the orbit of the central tile under the
 * group these p half-turns generate. A patch of it is built breadth first, out to a hyperbolic radius
 * that suits the board.
 *
 * The picture shows the tiling moved by one more isometry, the view. Every frame the view is pushed a
 * little further along a slowly turning direction. Whenever a neighbouring tile has come closer to the
 * centre of the board than the base tile, the view is multiplied by that neighbour's half-turn. This is a
 * symmetry of the tiling, so the picture does not change, but the generated patch is centred again and
 * never runs out. What is drawn, and in which colour, depends only on where a tile is on the board.
 */
(function () {
  'use strict';

  var U = MM.util, P = MM.palette, TAU = U.TAU, PI = Math.PI;

  var TILINGS = {
    '7-3': [7, 3], '5-4': [5, 4], '4-5': [4, 5], '3-7': [3, 7], '8-3': [8, 3]
  };
  var POLYGON = { 3: 'triangle', 4: 'quadrilateral', 5: 'pentagon', 6: 'hexagon', 7: 'heptagon', 8: 'octagon' };
  var COUNT = { 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight' };

  /* What is drawn. Lengths are CSS pixels on the board. */
  var TILE_MIN = 1.2;        // tiles smaller than about this (square root of their area) are left out
  var RADIUS_FULL = 700;     // disks up to this radius are tiled down to TILE_MIN; larger ones stop a little earlier
  var PATCH_RADII = [240, 450, RADIUS_FULL];   // the patch is generated for the first of these the disk fits in
  var BULGE_MIN = 0.2;       // a side that bulges less than this from its chord is drawn straight,
  var BULGE_ARC = 1;         // one that bulges at least this much as a true arc of a circle,
  var CURVE_ERROR = 0.03;    // and one in between as a parabola, if that stays this close to the arc
  var CHAIN_ERROR = 0.02;    // a wide chalk line follows its arc in straight pieces no further from it than this
  var LINE = 1;              // width of a chalk line near the rim; at the centre of the board it is wider
  var COVER_LO = 0.4, COVER_HI = 1;      // outlines fade out as they come to cover this much of their tile
  var BINS_PER_UNIT = 16;    // colour steps per unit of hyperbolic distance
  var RAMP_SPAN = 7;         // hyperbolic distance over which the chalk spectrum runs from blue to violet
  var FILL_ALPHA = 0.42;     // strength of a tile's tint
  var EDGE_ALPHA = 1;        // strength of its chalk outline
  var EDGE_WHITE = 0.4;      // how far the outline's colour is pulled towards white chalk
  var GLOW = 0.55;           // strength of the glow of sides too small to draw, relative to drawing them
  var VEIL = 0.7;            // hyperbolic distance over which the picture melts into the glow of the rim
  var SLACK = 0.05;          // spare hyperbolic radius in the generated patch
  var STRAIGHT = 0, PARABOLA = 1, ARC = 2;   // how a side is drawn

  /* ------------------------------------------------------------------ isometries of the disk */

  // out = S after T, as maps: the matrix product S T.
  function compose(S, T, out) {
    var ar = S[0] * T[0] - S[1] * T[1] + S[2] * T[2] + S[3] * T[3];
    var ai = S[0] * T[1] + S[1] * T[0] + S[3] * T[2] - S[2] * T[3];
    var br = S[0] * T[2] - S[1] * T[3] + S[2] * T[0] + S[3] * T[1];
    var bi = S[0] * T[3] + S[1] * T[2] + S[3] * T[0] - S[2] * T[1];
    out[0] = ar; out[1] = ai; out[2] = br; out[3] = bi;
    return out;
  }

  // Scale the matrix back to determinant |a|^2 - |b|^2 = 1 (the map itself does not change).
  function normalise(M) {
    var k = 1 / Math.sqrt(M[0] * M[0] + M[1] * M[1] - M[2] * M[2] - M[3] * M[3]);
    M[0] *= k; M[1] *= k; M[2] *= k; M[3] *= k;
    return M;
  }

  // The half-turn about the point m: move m to the centre, turn by pi, move back.
  function halfTurn(mx, my) {
    var mm = mx * mx + my * my, k = 1 / (1 - mm);
    return [0, (1 + mm) * k, 2 * my * k, -2 * mx * k];
  }

  // The translation along the geodesic from z0 to z1 that carries z0 to z1 (both inside the disk).
  function carry(x0, y0, x1, y1, out) {
    // u = image of z1 when z0 is moved to the centre
    var nr = x1 - x0, ni = y1 - y0;
    var dr = 1 - (x0 * x1 + y0 * y1), di = -(x0 * y1 - y0 * x1);
    var k = 1 / (dr * dr + di * di);
    var ur = (nr * dr + ni * di) * k, ui = (ni * dr - nr * di) * k;
    // (shift by z0) (shift by u) (shift by -z0), multiplied out; then scaled to determinant 1
    out[0] = 1 - (x0 * x0 + y0 * y0);
    out[1] = 2 * (y0 * ur - x0 * ui);
    out[2] = ur - (ur * (x0 * x0 - y0 * y0) + ui * 2 * x0 * y0);
    out[3] = ui - (ur * 2 * x0 * y0 - ui * (x0 * x0 - y0 * y0));
    return normalise(out);
  }

  /* ------------------------------------------------------------------ the tiling

     Points of the disk have to be recognised again after a different chain of half-turns has produced
     them with different rounding. They are filed in a grid of cells about a millionth wide: far finer
     than the gap between any two tile centres or vertices we generate (over 1e-4), far coarser than the
     rounding (about 1e-13). */
  var CELLS = 1048576, ROW = 4194304, NEAR_WALL = 1e-3;

  function PointIndex() {
    var map = new Map();
    return {
      add: function (x, y, id) { map.set(Math.floor((x + 1) * CELLS) * ROW + Math.floor((y + 1) * CELLS), id); },
      find: function (x, y) {
        var fx = (x + 1) * CELLS, fy = (y + 1) * CELLS, ix = Math.floor(fx), iy = Math.floor(fy);
        var id = map.get(ix * ROW + iy);
        if (id !== undefined) return id;
        // close to a cell wall the point may have been filed next door
        var sx = fx - ix < NEAR_WALL ? -1 : fx - ix > 1 - NEAR_WALL ? 1 : 0;
        var sy = fy - iy < NEAR_WALL ? -1 : fy - iy > 1 - NEAR_WALL ? 1 : 0;
        if (sx) { id = map.get((ix + sx) * ROW + iy); if (id !== undefined) return id; }
        if (sy) { id = map.get(ix * ROW + iy + sy); if (id !== undefined) return id; }
        if (sx && sy) { id = map.get((ix + sx) * ROW + iy + sy); if (id !== undefined) return id; }
        return -1;
      }
    };
  }

  /* All tiles of {p, q} whose centres lie within hyperbolic distance `reach` of the centre of the
     central tile, nearest first, with shared vertices and shared sides stored once. */
  function buildTiling(p, q, reach) {
    var A = PI / p, B = PI / q;
    var vertexRadius = Math.sqrt(Math.cos(A + B) / Math.cos(A - B));      // tanh(circumradius / 2)
    var coshIn = Math.cos(B) / Math.sin(A);
    var midRadius = Math.sqrt((coshIn - 1) / (coshIn + 1));               // tanh(inradius / 2)
    var circum = Math.acosh(1 / (Math.tan(A) * Math.tan(B)));
    var i, j, t;

    // The central tile: side j joins vertex j to vertex j + 1 and has its midpoint at angle 2 pi j / p.
    var baseX = [], baseY = [], turns = [];
    for (j = 0; j < p; j++) {
      baseX.push(vertexRadius * Math.cos(2 * A * j - A));
      baseY.push(vertexRadius * Math.sin(2 * A * j - A));
      turns.push(halfTurn(midRadius * Math.cos(2 * A * j), midRadius * Math.sin(2 * A * j)));
    }

    // Breadth first over the orbit. Tile k is the image of the central tile under the isometry maps[k];
    // its centre is the image of 0, which is b / conj(a). A tile's neighbours are its images under the
    // half-turns of the central tile, applied first.
    var maps = [[1, 0, 0, 0]], cxs = [0], cys = [0], seen = PointIndex();
    var limit = Math.pow(Math.tanh(reach / 2), 2), T = [0, 0, 0, 0], aa, x, y;
    seen.add(0, 0, 0);
    for (i = 0; i < maps.length; i++) {
      for (j = 0; j < p; j++) {
        compose(maps[i], turns[j], T);
        aa = T[0] * T[0] + T[1] * T[1];
        x = (T[2] * T[0] - T[3] * T[1]) / aa;
        y = (T[2] * T[1] + T[3] * T[0]) / aa;
        if (x * x + y * y > limit || seen.find(x, y) >= 0) continue;
        seen.add(x, y, maps.length);
        maps.push(normalise(T.slice()));
        cxs.push(x);
        cys.push(y);
      }
    }

    // Nearest first, so that a smaller board can use a prefix of every list.
    var n = maps.length, order = [];
    for (i = 0; i < n; i++) order.push(i);
    order.sort(function (u, v) { return (cxs[u] * cxs[u] + cys[u] * cys[u]) - (cxs[v] * cxs[v] + cys[v] * cys[v]); });

    var centre = new Float64Array(2 * n), distance = new Float64Array(n);
    var tileVertex = new Int32Array(n * p), tileSide = new Int32Array(n * p);
    var vertexEnd = new Int32Array(n), sideEnd = new Int32Array(n);
    var vx = [], vy = [], sideA = [], sideB = [];
    var vertices = PointIndex(), sides = new Map();
    var M, nr, ni, dr, di, k, id, u, v, key, r;
    for (t = 0; t < n; t++) {
      M = maps[order[t]];
      centre[2 * t] = cxs[order[t]];
      centre[2 * t + 1] = cys[order[t]];
      r = Math.sqrt(centre[2 * t] * centre[2 * t] + centre[2 * t + 1] * centre[2 * t + 1]);
      distance[t] = Math.log((1 + r) / (1 - r));
      for (j = 0; j < p; j++) {
        // the image of base vertex j under M
        nr = M[0] * baseX[j] - M[1] * baseY[j] + M[2];
        ni = M[0] * baseY[j] + M[1] * baseX[j] + M[3];
        dr = M[2] * baseX[j] + M[3] * baseY[j] + M[0];
        di = M[2] * baseY[j] - M[3] * baseX[j] - M[1];
        k = 1 / (dr * dr + di * di);
        x = (nr * dr + ni * di) * k;
        y = (ni * dr - nr * di) * k;
        id = vertices.find(x, y);
        if (id < 0) { id = vx.length; vertices.add(x, y, id); vx.push(x); vy.push(y); }
        tileVertex[t * p + j] = id;
      }
      for (j = 0; j < p; j++) {
        u = tileVertex[t * p + j];
        v = tileVertex[t * p + (j + 1) % p];
        key = u < v ? u * ROW + v : v * ROW + u;
        id = sides.get(key);
        if (id === undefined) { id = sideA.length; sides.set(key, id); sideA.push(u); sideB.push(v); }
        tileSide[t * p + j] = id;
      }
      vertexEnd[t] = vx.length;
      sideEnd[t] = sideA.length;
    }

    var vertex = new Float64Array(2 * vx.length);
    for (i = 0; i < vx.length; i++) { vertex[2 * i] = vx[i]; vertex[2 * i + 1] = vy[i]; }

    return {
      p: p, q: q, reach: reach,
      circum: circum,                      // hyperbolic circumradius of a tile
      turns: turns,                        // the p half-turns of the central tile
      tiles: n, centre: centre, distance: distance, tileVertex: tileVertex, tileSide: tileSide,
      vertexEnd: vertexEnd, sideEnd: sideEnd,
      vertices: vx.length, vertex: vertex,
      sides: sideA.length, sideA: Int32Array.from(sideA), sideB: Int32Array.from(sideB)
    };
  }

  /* A tile whose centre is at hyperbolic distance d from the centre of the board lies inside a
     Euclidean disk of diameter 2 sinh(R) / (cosh d + cosh R), R its circumradius (unit disk). */
  function coshDistanceForDiameter(diameter, circum) {
    return 2 * Math.sinh(circum) / diameter - Math.cosh(circum);
  }

  function gcd(a, b) { return b ? gcd(b, a % b) : a; }

  // Facts about one tile of {p, q}, for the line under the controls: its angles, 2 pi / q, beside those it
  // would have as a flat regular p-gon, and its area pi (p - 2 - 2p/q), the amount its angles fall short.
  function facts(p, q) {
    var deg = function (x) { return (Math.abs(x - Math.round(x)) < 1e-9 ? String(Math.round(x)) : x.toFixed(1)) + '^\\circ'; };
    var num = p * q - 2 * p - 2 * q, g = gcd(num, q);
    var area = (num / g === 1 ? '' : num / g) + '\\pi' + (q / g === 1 ? '' : '/' + q / g);
    return 'Tile angles $' + deg(360 / q) + '$ ($' + deg(180 - 360 / p) + '$ if flat),\narea $' + area + '$.';
  }

  MM.register({
    id: 'hyperbolic',
    title: 'Hyperbolic tiling',
    field: 'Geometry',
    tex: 'ds = \\frac{2\\,|dz|}{1 - |z|^2}, \\qquad z \\longmapsto \\frac{z + a}{1 + \\bar a z}',
    plain: 'ds = 2|dz| / (1 − |z|²),   z ↦ (z + a) / (1 + ā z)',
    blurb: 'The Poincar$\\text{\\\'e}$ disk draws the hyperbolic plane inside a circle, with length measured by $ds$. The rim is infinitely far away; straight lines are circular arcs or diameters meeting it at right angles. In the tiling $\\{p, q\\}$, $q$ regular $p$-gons meet at every vertex. All are the same size, however small they look. The glide applies the second formula. Colour shows distance from the centre.',
    hint: 'Drag the board to travel through the plane.',
    params: [
      { key: 'tiling', type: 'select', label: 'Tiling $\\{p, q\\}$', value: '7-3',
        options: [
          { value: '7-3', label: '{7, 3}  heptagons' },
          { value: '5-4', label: '{5, 4}  pentagons' },
          { value: '4-5', label: '{4, 5}  quadrilaterals' },
          { value: '3-7', label: '{3, 7}  triangles' },
          { value: '8-3', label: '{8, 3}  octagons' }
        ] },
      { key: 'speed', label: 'Glide speed', min: 0, max: 1.5, step: 0.01, value: 0.3,
        format: function (v) { return v.toFixed(2) + ' per s'; } }
    ],
    poster: 0,
    interactive: true,

    create: function (stage) {
      var ctx = stage.canvas.getContext('2d');

      var tiling = null;            // the generated patch
      var view = [1, 0, 0, 0];      // the isometry between the patch and the board
      var hops = 0;                 // how many times the view has been re-centred
      var heading = -0.5;           // direction of the glide on the board
      var wobble = [0.6, 2.1];      // phases of the slow turning
      var glide = 0;                // 0..1, eases the glide in at the start and after a drag
      var dragging = false, grabX = 0, grabY = 0, grabId;   // grabId: which pointer holds the board
      var scratch = [0, 0, 0, 0], push = [1, 0, 0, 0], grab = [0, 0];

      // per-frame buffers, sized for the whole patch
      var X, Y;                     // where the vertices are on the board
      var sideKind, sideCurve;      // how each side is drawn this frame (see STRAIGHT, PARABOLA, ARC below)
      var sideNext, sideHead = new Int32Array(1);   // sides and tiles chained into colour bins
      var tileNext, tileHead = new Int32Array(1);

      // layout: everything that depends on the board size or the tiling
      var lay = { w: -1, h: -1, tiling: null };

      // Radius of the disk on a board of the given size: as large as fits, with a margin.
      function diskRadius(w, h) {
        var s = Math.min(w, h);
        return Math.max(30, s / 2 - Math.max(14, s * 0.045));
      }

      /* Generate the patch: deep enough to hold every tile at least TILE_MIN wide on a disk of the board's
         size (rounded up, so that small boards do not pay for the depth a large one needs), wherever
         inside the base tile the centre of the board lies. */
      function build(p, q) {
        var circum = Math.acosh(1 / (Math.tan(PI / p) * Math.tan(PI / q)));
        var widthFactor = Math.sqrt(p / 8 * Math.sin(TAU / p));   // square root of a p-gon's area, in circumdiameters
        var R = diskRadius(stage.width, stage.height), radius = RADIUS_FULL, i;
        for (i = PATCH_RADII.length - 1; i >= 0; i--) if (R <= PATCH_RADII[i]) radius = PATCH_RADII[i];
        var reach = Math.acosh(coshDistanceForDiameter(TILE_MIN / widthFactor / radius, circum)) + circum + SLACK;
        tiling = buildTiling(p, q, reach);
        tiling.widthFactor = widthFactor;
        tiling.radius = radius;
        X = new Float64Array(tiling.vertices);
        Y = new Float64Array(tiling.vertices);
        sideKind = new Uint8Array(tiling.sides);
        sideCurve = new Float64Array(6 * tiling.sides);
        sideNext = new Int32Array(tiling.sides);
        tileNext = new Int32Array(tiling.tiles);
      }

      function setTiling(name) {
        var pq = TILINGS[name] || TILINGS['7-3'], p = pq[0], q = pq[1];
        build(p, q);
        // odd polygons stand on a side with a vertex at the top, even ones lie flat
        var turn = p % 2 ? -PI / 2 + PI / p : 0;
        view = [Math.cos(turn / 2), Math.sin(turn / 2), 0, 0];
        stage.readout(facts(p, q));
      }

      function layout() {
        var w = stage.width, h = stage.height, R = diskRadius(w, h);
        // a board that has grown past what the patch was generated for gets a deeper patch; the view stays valid
        if (R > tiling.radius && tiling.radius < RADIUS_FULL) build(tiling.p, tiling.q);
        var t = tiling, circum = t.circum, sinhC = Math.sinh(circum), coshC = Math.cosh(circum);
        lay.w = w; lay.h = h; lay.tiling = t;
        lay.cx = w / 2;
        lay.cy = h / 2;
        lay.R = R;

        // the smallest circumdiameter drawn, and the distance from the centre of the board at which a tile has it
        var dMin = TILE_MIN / t.widthFactor * Math.max(1, R / RADIUS_FULL);
        var coshCut = Math.max(1.5, coshDistanceForDiameter(dMin / R, circum));
        var dCut = Math.acosh(coshCut);
        lay.uCut = (coshCut - 1) / (coshCut + 1);          // tanh^2(dCut / 2)
        // Every point of a tile lies within one circumradius of its centre, so no tile is missing from the
        // picture out to the distance dFull. Beyond it the picture is covered by the glow of the rim.
        var dFull = dCut - circum;

        // the part of the patch that can hold a tile that large, wherever in the base tile the board's centre is
        var need = dCut + circum + SLACK, lo = 0, hi = t.tiles, mid;
        while (lo < hi) { mid = (lo + hi) >> 1; if (t.distance[mid] <= need) lo = mid + 1; else hi = mid; }
        lay.tiles = Math.max(1, lo);
        lay.vertices = t.vertexEnd[lay.tiles - 1];
        lay.sides = t.sideEnd[lay.tiles - 1];

        // Colour bins by hyperbolic distance d from the centre of the board: a tint for the tiles, a brighter
        // chalk for their sides. What a tile or a side looks like depends on nothing but where it is.
        var bins = Math.ceil(dCut * BINS_PER_UNIT) + 1, k, d, c;
        var lineNear = U.clamp(R / 205, 1.5, 2.4);          // width of a chalk line at the centre of the board
        var white = U.hexToRgb(P.chalk);
        var paint = function (rgb, alpha) {
          return 'rgba(' + Math.round(rgb[0]) + ',' + Math.round(rgb[1]) + ',' + Math.round(rgb[2]) + ',' + alpha.toFixed(3) + ')';
        };
        function tint(dist) {
          var diameter = 2 * R * sinhC / (Math.cosh(dist) + coshC);
          var body = U.ramp(dist / RAMP_SPAN);
          var edge = [U.lerp(body[0], white[0], EDGE_WHITE), U.lerp(body[1], white[1], EDGE_WHITE), U.lerp(body[2], white[2], EDGE_WHITE)];
          // Lines of width LINE along the sides of a small regular p-gon cover the fraction
          // 2 LINE / (diameter cos(pi/p)) of it. Where that grows large the lines are no longer drawn one by
          // one; the chalk they would have laid down is spread over the tile as an even glow instead.
          var cover = Math.min(1, 2 * LINE / (diameter * Math.cos(PI / t.p)));
          var drawn = 1 - U.smoothstep(COVER_LO, COVER_HI, cover);
          var glow = GLOW * EDGE_ALPHA * cover * (1 - drawn), alpha = FILL_ALPHA + glow;
          return {
            rgb: [(body[0] * FILL_ALPHA + edge[0] * glow) / alpha, (body[1] * FILL_ALPHA + edge[1] * glow) / alpha, (body[2] * FILL_ALPHA + edge[2] * glow) / alpha],
            alpha: alpha, edge: edge, drawn: drawn
          };
        }
        if (tileHead.length < bins) { tileHead = new Int32Array(bins); sideHead = new Int32Array(bins); }
        lay.bins = bins;
        lay.fill = [];
        lay.stroke = [];
        lay.strokeWidth = [];
        lay.strokeBins = 0;
        for (k = 0; k < bins; k++) {
          d = (k + 0.5) / BINS_PER_UNIT;
          c = tint(d);
          lay.fill.push(paint(c.rgb, c.alpha));
          lay.stroke.push(paint(c.edge, EDGE_ALPHA * c.drawn));
          // a line of fixed hyperbolic width would look 1 / cosh^2(d/2) as wide at distance d as at the centre
          lay.strokeWidth.push(Math.max(LINE, lineNear / Math.pow(Math.cosh(d / 2), 2)));
          // Chalk stops where the lines have faded out, and at dFull at the latest: a side whose middle is
          // further out is hidden by the glow of the rim but for a faint tip, too faint to tell.
          if (c.drawn > 0.005 && k < dFull * BINS_PER_UNIT) lay.strokeBins = k + 1;
        }
        lay.uStroke = Math.pow(Math.tanh(lay.strokeBins / BINS_PER_UNIT / 2), 2);   // sides beyond this are not chalked

        /* Beyond the last tiles drawn there are infinitely many more. From the distance dFull to the rim the
           picture is replaced by an even glow, the colour the shrinking tiles tend to, and over the distance
           VEIL before that it melts into the glow gradually. Two gradients along the radius do it: one
           wipes the picture away, the other puts the glow in its place. */
        var radiusAt = function (dist) { return R * Math.tanh(dist / 2); };
        var dClear = Math.max(0, dFull - VEIL), r0 = radiusAt(dClear), r1 = R + 1, STOPS = 8, at, alpha;
        var wipe = ctx.createRadialGradient(lay.cx, lay.cy, r0, lay.cx, lay.cy, r1);
        var glow = ctx.createRadialGradient(lay.cx, lay.cy, r0, lay.cx, lay.cy, r1);
        c = tint(dCut);
        for (k = 0; k <= STOPS; k++) {
          at = (radiusAt(dClear + (dFull - dClear) * k / STOPS) - r0) / (r1 - r0);
          alpha = U.smoothstep(0, 1, k / STOPS);
          wipe.addColorStop(at, 'rgba(0,0,0,' + alpha.toFixed(3) + ')');
          glow.addColorStop(at, paint(c.rgb, c.alpha * alpha));
        }
        wipe.addColorStop(1, 'rgba(0,0,0,1)');
        glow.addColorStop(1, paint(c.rgb, c.alpha));
        lay.veil = { wipe: wipe, glow: glow, from: r0 };
      }

      /* Bring the tile nearest the centre of the board back to being the base tile. A neighbour's centre is
         the image of 0 under (view . half-turn); it is nearer than the base tile's when its |b| is smaller. */
      function recentre() {
        var turns = tiling.turns, p = tiling.p, guard, j, best, bb, own;
        for (guard = 0; guard < 200; guard++) {
          own = view[2] * view[2] + view[3] * view[3];
          best = -1;
          for (j = 0; j < p; j++) {
            compose(view, turns[j], scratch);
            bb = scratch[2] * scratch[2] + scratch[3] * scratch[3];
            if (bb < own * (1 - 1e-9) - 1e-12) { own = bb; best = j; }
          }
          if (best < 0) break;
          compose(view, turns[best], view);
          hops++;
        }
        normalise(view);
      }

      function advance(dt) {
        if (dragging) { glide = 0; return; }
        glide = Math.min(1, glide + dt / 1.6);
        var step = stage.params.speed * U.ease(glide) * dt;     // hyperbolic distance covered this frame
        if (!(step > 0)) return;
        // the direction turns with the distance covered, so the route is the same at every speed
        wobble[0] = (wobble[0] + 0.29 * step) % TAU;
        wobble[1] = (wobble[1] + 0.113 * step) % TAU;
        heading = (heading + (0.14 + 0.22 * Math.sin(wobble[0]) + 0.12 * Math.sin(wobble[1])) * step) % TAU;
        // translation by `step` along the diameter in that direction, applied after the view
        var sh = Math.sinh(step / 2);
        push[0] = Math.cosh(step / 2);
        push[2] = sh * Math.cos(heading);
        push[3] = sh * Math.sin(heading);
        compose(push, view, view);
        recentre();
      }

      // board pixel -> point of the unit disk, pulled inside a little so that a grab near the rim stays tame
      function toDisk(x, y, out) {
        var zx = (x - lay.cx) / lay.R, zy = (y - lay.cy) / lay.R, r = Math.sqrt(zx * zx + zy * zy);
        if (r > 0.96) { zx *= 0.96 / r; zy *= 0.96 / r; }
        out[0] = zx; out[1] = zy;
        return out;
      }

      /* The current picture, in three passes over the patch. */

      // 1. Every vertex of the patch, moved by the view z -> (a z + b) / (conj(b) z + conj(a)), in board pixels.
      function placeVertices() {
        var vertex = tiling.vertex, n = lay.vertices, R = lay.R, cx = lay.cx, cy = lay.cy;
        var ar = view[0], ai = view[1], br = view[2], bi = view[3], i, x, y, nr, ni, dr, di, k;
        for (i = 0; i < n; i++) {
          x = vertex[2 * i]; y = vertex[2 * i + 1];
          nr = ar * x - ai * y + br; ni = ar * y + ai * x + bi;
          dr = br * x + bi * y + ar; di = br * y - bi * x - ai;
          k = R / (dr * dr + di * di);
          X[i] = cx + (nr * dr + ni * di) * k;
          Y[i] = cy + (ni * dr - nr * di) * k;
        }
      }

      /* 2. Every side: its shape and its colour bin. A side is the arc through its ends A and B of the circle
         that meets the rim at right angles. With the centre of the disk as origin and R its radius, the
         centre c of that circle solves  Re(A conj c) = (|A|^2 + R^2) / 2,  Re(B conj c) = (|B|^2 + R^2) / 2,
         and its radius is sqrt(|c|^2 - R^2). A side that bulges a pixel or more from its chord is drawn as
         that arc. A smaller bulge is drawn as the parabola through the ends and the middle of the arc, which
         strays from the arc by at most bulge^3 / chord^2, and the smallest sides are drawn straight. */
      function shapeSides() {
        var sideA = tiling.sideA, sideB = tiling.sideB, n = lay.sides, R = lay.R, R2 = R * R, cx = lay.cx, cy = lay.cy;
        var uStroke = lay.uStroke, e, o, k, x1, y1, x2, y2, dx, dy, chord2, mx, my, det, ka, kb, px, py, rad, reach, bulge, u, s;
        for (k = 0; k < lay.strokeBins; k++) sideHead[k] = -1;
        for (e = 0; e < n; e++) {
          x1 = X[sideA[e]] - cx; y1 = Y[sideA[e]] - cy;
          x2 = X[sideB[e]] - cx; y2 = Y[sideB[e]] - cy;
          dx = x2 - x1; dy = y2 - y1;
          chord2 = dx * dx + dy * dy;
          sideKind[e] = STRAIGHT;
          if (chord2 < 4 * BULGE_MIN * BULGE_MIN) continue;      // an arc under half a turn bulges less than half its chord
          mx = (x1 + x2) / 2; my = (y1 + y2) / 2;

          // chalked in the colour of the distance of its midpoint from the centre of the board
          u = (mx * mx + my * my) / R2;
          if (u < uStroke) {
            s = Math.sqrt(u);
            k = (Math.log((1 + s) / (1 - s)) * BINS_PER_UNIT) | 0;
            sideNext[e] = sideHead[k];
            sideHead[k] = e;
          }

          det = x1 * y2 - y1 * x2;                                // zero when A, B and the centre are in line
          ka = (x1 * x1 + y1 * y1 + R2) / 2;
          kb = (x2 * x2 + y2 * y2 + R2) / 2;
          px = (ka * y2 - kb * y1) / det;                         // the centre of the circle
          py = (x1 * kb - x2 * ka) / det;
          rad = Math.sqrt(px * px + py * py - R2);
          reach = Math.sqrt(rad * rad - chord2 / 4);              // from that centre to the middle of the chord
          bulge = (chord2 / 4) / (rad + reach);
          if (!(bulge >= BULGE_MIN)) continue;                    // also catches the diameter, where det is 0
          o = 6 * e;
          if (bulge < BULGE_ARC && bulge * bulge * bulge < CURVE_ERROR * chord2) {
            // control point of the parabola: twice the bulge beyond the middle of the chord
            sideKind[e] = PARABOLA;
            sideCurve[o] = cx + mx + (mx - px) * 2 * bulge / reach;
            sideCurve[o + 1] = cy + my + (my - py) * 2 * bulge / reach;
          } else {
            sideKind[e] = ARC;
            sideCurve[o] = cx + px;
            sideCurve[o + 1] = cy + py;
            sideCurve[o + 2] = rad;
            sideCurve[o + 3] = Math.atan2(y1 - py, x1 - px);
            sideCurve[o + 4] = Math.atan2(y2 - py, x2 - px);
            // from A to B the short way round, which is the part of the circle inside the disk
            sideCurve[o + 5] = (x1 - px) * (y2 - py) - (y1 - py) * (x2 - px) < 0 ? 1 : 0;
          }
        }
      }

      // Continue the current path along side e, from its end A to its end B or back.
      function along(e, forward) {
        var o = 6 * e, to = forward ? tiling.sideB[e] : tiling.sideA[e], kind = sideKind[e];
        if (kind === STRAIGHT) ctx.lineTo(X[to], Y[to]);
        else if (kind === PARABOLA) ctx.quadraticCurveTo(sideCurve[o], sideCurve[o + 1], X[to], Y[to]);
        else if (forward) ctx.arc(sideCurve[o], sideCurve[o + 1], sideCurve[o + 2], sideCurve[o + 3], sideCurve[o + 4], sideCurve[o + 5] === 1);
        else ctx.arc(sideCurve[o], sideCurve[o + 1], sideCurve[o + 2], sideCurve[o + 4], sideCurve[o + 3], sideCurve[o + 5] !== 1);
      }

      // Continue the current path along side e, an arc, from its end A to its end B in straight pieces.
      function chain(e) {
        var o = 6 * e, to = tiling.sideB[e], rad = sideCurve[o + 2], from = sideCurve[o + 3], sweep = sideCurve[o + 4] - from, n, i, t;
        if (sideCurve[o + 5] === 1) { if (sweep > 0) sweep -= TAU; } else if (sweep < 0) sweep += TAU;
        n = Math.ceil(Math.abs(sweep) * Math.sqrt(rad / (8 * CHAIN_ERROR)));   // a piece that turns by u strays rad u^2 / 8
        for (i = 1; i < n; i++) {
          t = from + sweep * i / n;
          ctx.lineTo(sideCurve[o] + rad * Math.cos(t), sideCurve[o + 1] + rad * Math.sin(t));
        }
        ctx.lineTo(X[to], Y[to]);
      }

      // 3. The tiles large enough to see, sorted into colour bins by the distance of their centres from the
      //    centre of the board.
      function binTiles() {
        var centre = tiling.centre, n = lay.tiles, uCut = lay.uCut, bins = lay.bins;
        var ar = view[0], ai = view[1], br = view[2], bi = view[3], i, k, x, y, nr, ni, dr, di, u, s;
        for (k = 0; k < bins; k++) tileHead[k] = -1;
        for (i = 0; i < n; i++) {
          x = centre[2 * i]; y = centre[2 * i + 1];
          nr = ar * x - ai * y + br; ni = ar * y + ai * x + bi;
          dr = br * x + bi * y + ar; di = br * y - bi * x - ai;
          u = (nr * nr + ni * ni) / (dr * dr + di * di);          // |image of the centre|^2
          if (u > uCut) continue;
          s = Math.sqrt(u);
          k = (Math.log((1 + s) / (1 - s)) * BINS_PER_UNIT) | 0;  // log(...) is the hyperbolic distance
          tileNext[i] = tileHead[k];
          tileHead[k] = i;
        }
      }

      function draw() {
        var w = stage.width, h = stage.height, dpr = stage.dpr;
        if (w !== lay.w || h !== lay.h || lay.tiling !== tiling) layout();
        var t = tiling, p = t.p, R = lay.R, cx = lay.cx, cy = lay.cy;
        var tileVertex = t.tileVertex, tileSide = t.tileSide, sideA = t.sideA;
        var i, j, k, e, o, a;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        placeVertices();
        shapeSides();
        binTiles();

        // The tints, one colour at a time. Tiles never overlap, so adding them up leaves no seams.
        // (No closePath: an open outline fills the same, and closing is slow on a long path.)
        ctx.globalCompositeOperation = 'lighter';
        for (k = 0; k < lay.bins; k++) {
          i = tileHead[k];
          if (i < 0) continue;
          ctx.fillStyle = lay.fill[k];
          ctx.beginPath();
          while (i >= 0) {
            o = i * p;
            a = tileVertex[o];
            ctx.moveTo(X[a], Y[a]);
            for (j = 0; j < p; j++) {
              e = tileSide[o + j];
              along(e, sideA[e] === a);
              a = tileVertex[j + 1 < p ? o + j + 1 : o];
            }
            i = tileNext[i];
          }
          ctx.fill();
        }

        /* The sides in chalk, where the tiles are large enough to show them. A line more than one device
           pixel wide follows its arc in short straight pieces, because this browser strokes a wide arc
           less exactly than that: the outline wavers by half a pixel from frame to frame, and the stub
           that the canvas draws from the current point to the start of an arc can end in a spur. */
        var wide;
        ctx.globalCompositeOperation = 'source-over';
        ctx.lineJoin = 'round';
        for (k = 0; k < lay.strokeBins; k++) {
          e = sideHead[k];
          if (e < 0) continue;
          wide = lay.strokeWidth[k] * dpr > 1;
          ctx.strokeStyle = lay.stroke[k];
          ctx.lineWidth = lay.strokeWidth[k];
          ctx.beginPath();
          while (e >= 0) {
            ctx.moveTo(X[sideA[e]], Y[sideA[e]]);
            if (wide && sideKind[e] === ARC) chain(e); else along(e, true);
            e = sideNext[e];
          }
          ctx.stroke();
        }

        // Towards the rim the picture melts into the glow of the tiles too small to draw.
        var from = lay.veil.from;
        ctx.globalCompositeOperation = 'destination-out';
        ctx.strokeStyle = lay.veil.wipe;
        ctx.lineWidth = R + 1 - from;
        ctx.beginPath();
        ctx.arc(cx, cy, (from + R + 1) / 2, 0, TAU);
        ctx.stroke();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = lay.veil.glow;
        ctx.lineWidth = R - from;
        ctx.beginPath();
        ctx.arc(cx, cy, (from + R) / 2, 0, TAU);
        ctx.stroke();

        // The rim itself: the circle at infinity.
        ctx.globalCompositeOperation = 'source-over';
        ctx.strokeStyle = U.rgba(P.chalk, 0.7);
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(cx, cy, R, 0, TAU);
        ctx.stroke();

        // The Schlafli symbol, in the free corner.
        var size = U.clamp(Math.min(w, h) * 0.034, 13, 19), pad = Math.max(12, Math.min(w, h) * 0.03);
        MM.label(ctx, pad, pad + size, ['{' + p + ', ' + t.q + '}', 'mono'], { size: size });
        var words = [POLYGON[p] + 's, ' + COUNT[t.q] + ' at each vertex', 'italic'];
        ctx.font = MM.font(size * 0.9, 'italic');
        var right = pad + ctx.measureText(words[0]).width, bottom = pad + size * 2.45;
        // only where the line stays clear of the disk
        if (Math.sqrt(Math.pow(Math.max(0, cx - right), 2) + Math.pow(Math.max(0, cy - bottom), 2)) > R + 10) {
          MM.label(ctx, pad, pad + size * 2.3, words, { size: size * 0.9, color: P.dim });
        }
      }

      setTiling(stage.params.tiling);

      return {
        frame: function (t, dt) {
          if (dt > 0) advance(dt);
          draw();
        },
        param: function (key, value) {
          if (key === 'tiling') { setTiling(value); glide = 0; }
        },
        pointer: function (type, x, y, event) {
          if (lay.w < 0) return;
          var id = event ? event.pointerId : undefined;
          if (type === 'down') {
            if (dragging && !(event && event.isPrimary)) return;   // a second finger does not take over
            toDisk(x, y, grab);
            dragging = true;
            grabId = id;
            glide = 0;
            grabX = grab[0]; grabY = grab[1];
          } else if (!dragging || id !== grabId) {
            return;
          } else if (type === 'move') {
            if (event && event.pointerType === 'mouse' && event.buttons === 0) { dragging = false; return; }
            toDisk(x, y, grab);
            if (grab[0] === grabX && grab[1] === grabY) return;
            // carry the point that was under the pointer to where the pointer is now
            compose(carry(grabX, grabY, grab[0], grab[1], scratch), view, view);
            grabX = grab[0]; grabY = grab[1];
            recentre();
          } else if (type === 'up') {
            dragging = false;
          }
        },
        // Not used by the page: the state of the plate, for the numerical checks that are run on it.
        inspect: function () {
          return { view: view.slice(), hops: hops, heading: heading, patch: tiling, active: lay.tiles };
        }
      };
    }
  });
})();
