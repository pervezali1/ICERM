/*
 * Plate: times tables on a circle.
 *
 * Put N points on a circle and join point k to point m*k (mod N). Joining the angles theta and
 * m*theta gives a family of chords whose envelope is
 *     z(theta) = (m e^{i theta} + e^{i m theta}) / (m + 1),
 * the point of each chord one (m + 1)-th of the way along it. For a whole number m this is an
 * epicycloid with m - 1 cusps (a cardioid for m = 2, a nephroid for m = 3): the path of a point on
 * a circle of radius 1/(m + 1) that rolls, without slipping, round a fixed circle of radius
 * (m - 1)/(m + 1). The rolling circle has its centre at (m/(m + 1)) e^{i theta}, touches the big
 * circle at e^{i theta} and the fixed one at ((m - 1)/(m + 1)) e^{i theta}, and has turned through
 * the angle m*theta, so the point it carries is exactly z(theta). The chord runs from that point to
 * the place where the rolling circle touches the big one: by Thales it is at right angles to the
 * line from the point to the place where the two small circles touch, about which the rolling
 * circle is turning at that instant, and so it is the tangent.
 *
 * Here m glides through the reals. At each whole number it rests while the small circle rolls once
 * round and draws the curve over the chords that already wrap it.
 */
(function () {
  'use strict';

  var U = MM.util, P = MM.palette, TAU = U.TAU;
  var M_MIN = 1, M_MAX = 60;
  var GLIDE_MIN = 2;   // the glide turns round at the cardioid; at m = 1 every chord has shrunk to a point
  var HOLD = 0.9;      // seconds the finished curve is held before the glide moves on
  var SUB = 1 / 240;   // the glide is stepped in pieces of at most this, whatever the frame rate
  var WHOLE = 5e-4;    // m counts as a whole number within half a step of the slider

  // Seconds the rolling circle takes to go once round: fewer when the viewer asks for speed.
  function rollTime(speed) { return U.clamp(1.25 / speed, 2.5, 8); }

  MM.register({
    id: 'times-tables',
    title: 'Times tables',
    field: 'Modular arithmetic',
    tex: 'k \\;\\longmapsto\\; m\\,k \\pmod N',
    plain: 'k ↦ m k (mod N)',
    blurb: 'Mark $N$ points on a circle and join each point $k$ to the point $mk$, counting round the circle modulo $N$. With $m = 2$ the chords wrap a cardioid, the heart at the centre of the Mandelbrot set. For a whole number $m$ above 1 every chord touches an epicycloid with $m - 1$ cusps: the path of a point on a circle rolling round one $m - 1$ times its size.',
    hint: 'Untick the glide while the small circle rolls, and it rolls on.',
    params: [
      { key: 'm', label: 'Multiplier $m$', min: M_MIN, max: M_MAX, step: 0.001, value: 2, format: function (v) { return v.toFixed(3); } },
      { key: 'n', label: 'Points $N$', min: 10, max: 720, step: 1, value: 300 },
      { key: 'speed', label: 'Top glide speed', min: 0.02, max: 1, step: 0.01, value: 0.25, format: function (v) { return v.toFixed(2) + ' per s'; } },
      { key: 'glide', type: 'toggle', label: 'Let $m$ glide', value: true, drives: ['m'] }
    ],
    poster: 1.75,  // the still catches the small circle a third of the way round the cardioid

    create: function (stage) {
      var ctx = stage.canvas.getContext('2d');
      var m = stage.params.m;
      var direction = 1;   // the glide turns round at either end
      var resting = false; // the glide is waiting at a whole number while the small circle rolls
      var turn = 1;        // turns the rolling circle has made at the present whole number
      var goal = 1;        // the rest lasts until it has made this many
      var since = 1;       // seconds since the rest began
      var held = 0;        // seconds the finished curve has been held

      function whole(x) { return Math.abs(x - Math.round(x)) < WHOLE && Math.round(x) >= GLIDE_MIN; }
      function arrive() { resting = true; turn = 0; goal = 1; since = 0; held = 0; }
      if (stage.params.glide && whole(m)) { m = Math.round(m); arrive(); }

      // 64 chord colours along the chalk spectrum, indexed by chord length. The strings are built
      // once for each opacity (it depends on N alone), not once for each chord.
      var LUT = [], CSS = [], cssAlpha = -1;
      for (var i = 0; i < 64; i++) LUT.push(U.ramp(i / 63));
      function chordColours(alpha) {
        if (alpha === cssAlpha) return;
        for (var j = 0; j < 64; j++) CSS[j] = 'rgba(' + (LUT[j][0] | 0) + ',' + (LUT[j][1] | 0) + ',' + (LUT[j][2] | 0) + ',' + alpha + ')';
        cssAlpha = alpha;
      }

      function cuspName(k) {
        if (k === 2) return 'cardioid';
        if (k === 3) return 'nephroid';
        return 'epicycloid, ' + (k - 1) + ' cusps';
      }

      // Move on by dt seconds: glide to the next whole number, rest there while the circle rolls.
      function advance(dt, speed) {
        var left = dt, guard = 0, T, use, target, off, v, h, gap;
        while (left > 1e-12 && guard++ < 64) {
          if (resting) {
            if (turn < goal) {
              T = rollTime(speed);
              use = Math.min(left, (goal - turn) * T);
              turn += use / T;
              if (goal - turn < 1e-9) turn = goal;
            } else {
              use = Math.min(left, HOLD - held);
              held += use;
              if (held > HOLD - 1e-9) resting = false;
            }
            since += use;
            left -= use;
            continue;
          }
          if (direction > 0 && m >= M_MAX) direction = -1;
          if (direction < 0 && m <= GLIDE_MIN) direction = 1;
          target = direction > 0 ? Math.floor(m + 1e-9) + 1 : Math.ceil(m - 1e-9) - 1;
          off = Math.abs(m - Math.round(m));
          v = speed * (0.2 + 0.8 * U.smoothstep(0, 0.25, off));  // ease out of and into each whole number
          h = Math.min(left, SUB);
          gap = Math.abs(target - m);
          if (v * h >= gap) {  // arrived: m is now the whole number itself, and the circle sets off
            left -= gap / v;
            m = target;
            arrive();
          } else {
            m += direction * v * h;
            left -= h;
          }
        }
      }

      function draw() {
        var w = stage.width, h = stage.height, dpr = stage.dpr, p = stage.params;
        var N = Math.round(p.n);
        var s = Math.min(w, h);
        var R = Math.max(4, s / 2 - Math.max(26, s * 0.075));  // never negative, however small the board
        var cx = w / 2, cy = h / 2;
        var k, a, b, d;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        ctx.lineCap = 'butt';
        ctx.lineJoin = 'round';

        // the circle and its N points
        ctx.lineWidth = 1;
        ctx.strokeStyle = U.rgba(P.chalk, 0.28);
        ctx.beginPath();
        ctx.arc(cx, cy, R, 0, TAU);
        ctx.stroke();
        if (N <= 240) {
          ctx.fillStyle = U.rgba(P.chalk, 0.7);
          var dot = N <= 60 ? 2 : 1.2;
          for (k = 0; k < N; k++) {
            a = TAU * k / N - TAU / 4;
            ctx.beginPath();
            ctx.arc(cx + R * Math.cos(a), cy + R * Math.sin(a), dot, 0, TAU);
            ctx.fill();
          }
        }

        // the chords k -> m k (mod N); overlapping chords add up to a bright caustic
        chordColours(U.clamp(46 / N + 0.1, 0.14, 0.75));
        ctx.globalCompositeOperation = 'lighter';
        ctx.lineWidth = N > 400 ? 0.8 : 1;
        for (k = 1; k < N; k++) {
          d = ((m - 1) * k / N) % 1;                 // the chord spans this fraction of a turn
          a = TAU * k / N - TAU / 4;
          b = TAU * (m * k / N) - TAU / 4;
          ctx.strokeStyle = CSS[Math.round(Math.abs(Math.sin(Math.PI * d)) * 63)];
          ctx.beginPath();
          ctx.moveTo(cx + R * Math.cos(a), cy + R * Math.sin(a));
          ctx.lineTo(cx + R * Math.cos(b), cy + R * Math.sin(b));
          ctx.stroke();
        }
        ctx.globalCompositeOperation = 'source-over';

        // What is shown of the curve the chords touch:
        //   curve  how strongly it is drawn        upTo  how far round it has been drawn
        //   wheel  how strongly the rolling circle is drawn        th  where that circle is
        var near = Math.round(m), off = Math.abs(m - near), exact = off < WHOLE;
        var fade = 1 - U.smoothstep(0.012, 0.07, off);
        var curve = 0, upTo = TAU, wheel = 0, th = 0, name = 0;
        if (near >= GLIDE_MIN) {
          if (p.glide && resting) {
            curve = 1;
            wheel = U.smoothstep(0, 0.35, since) * (1 - U.smoothstep(0, HOLD, held));
            name = U.smoothstep(0, 0.5, since);
          } else if (!p.glide && exact) {
            curve = name = wheel = 1;  // the glide is off at a whole number: the circle rolls on
          } else if (!p.glide || (m - near) * direction >= 0) {
            // By hand, or gliding away: the whole curve, fading with the distance. The formula
            // holds for real m too (the curve just fails to close), so it is drawn with m itself
            // and stays glued to the caustic. Gliding in, nothing is drawn: the chords gather
            // first, then the circle draws.
            curve = name = fade;
          }
          if (p.glide ? resting : exact) {
            th = TAU * (turn - Math.floor(turn));
            if (turn < 1) upTo = th;
          }
        }
        var mm = exact ? near : m;

        // Model coordinates have point 0 at (1, 0); the board shows it at the top, so the model's
        // (x, y) is drawn at (cx + R y, cy - R x), as the chords are.
        var x, y, t;
        if (curve > 0.01) {
          ctx.strokeStyle = U.rgba(P.chalk, 0.9 * curve);
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          var full = 120 * near, count = Math.max(1, Math.ceil(full * upTo / TAU));
          for (k = 0; k <= count; k++) {
            t = k < count ? TAU * k / full : upTo;
            x = (mm * Math.cos(t) + Math.cos(mm * t)) / (mm + 1);
            y = (mm * Math.sin(t) + Math.sin(mm * t)) / (mm + 1);
            if (k === 0) ctx.moveTo(cx + R * y, cy - R * x); else ctx.lineTo(cx + R * y, cy - R * x);
          }
          ctx.stroke();
        }

        if (wheel > 0.01) {
          var ra = (mm - 1) / (mm + 1), rb = 1 / (mm + 1);  // the fixed circle and the rolling one
          var ct = Math.cos(th), st = Math.sin(th), cm = Math.cos(mm * th), sm = Math.sin(mm * th);
          var ox = (ra + rb) * ct, oy = (ra + rb) * st;      // centre of the rolling circle
          var zx = ox + rb * cm, zy = oy + rb * sm;          // the point it carries: z(th)
          // the circle it rolls round
          ctx.lineWidth = 1;
          ctx.strokeStyle = U.rgba(P.chalk, 0.34 * wheel);
          ctx.beginPath();
          ctx.arc(cx, cy, ra * R, 0, TAU);
          ctx.stroke();
          // the chord through that point: it starts where the rolling circle touches the big one
          ctx.strokeStyle = U.rgba(P.chalk, 0.85 * wheel);
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(cx + R * st, cy - R * ct);
          ctx.lineTo(cx + R * sm, cy - R * cm);
          ctx.stroke();
          // the rolling circle, and its spoke to the point that draws
          ctx.strokeStyle = U.rgba(P.yellow, 0.92 * wheel);
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(cx + R * oy, cy - R * ox, rb * R, 0, TAU);
          ctx.stroke();
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(cx + R * oy, cy - R * ox);
          ctx.lineTo(cx + R * zy, cy - R * zx);
          ctx.stroke();
          ctx.fillStyle = U.rgba(P.yellow, wheel);
          ctx.beginPath();
          ctx.arc(cx + R * zy, cy - R * zx, U.clamp(s * 0.006, 2.4, 4.2), 0, TAU);
          ctx.fill();
        }

        // labels, in the free corners of the board
        var size = U.clamp(s * 0.034, 13, 19), pad = Math.max(12, s * 0.03);
        MM.label(ctx, pad, pad + size, ['m', 'math', ' = ' + m.toFixed(3), 'mono'], { size: size });
        MM.label(ctx, pad, pad + size * 2.35, ['N', 'math', ' = ' + N, 'mono'], { size: size, color: P.dim });
        if (name > 0.01) MM.label(ctx, pad, h - pad, [cuspName(near), 'italic'], { size: size, alpha: name });
        else if (near === 1 && exact) MM.label(ctx, pad, h - pad, ['each point joined to itself', 'italic'], { size: size });
        if (wheel > 0.01) {
          MM.label(ctx, w - pad, h - pad, ['radii', 'italic', ' ' + (near - 1) + ' : 1', 'mono'], { size: size, color: P.yellow, alpha: wheel, align: 'right' });
        }
      }

      return {
        frame: function (t, dt) {
          var p = stage.params;
          if (dt > 0) {
            if (p.glide) {
              advance(dt, p.speed);
              stage.setParam('m', m);
            } else if (whole(m)) {
              turn += dt / rollTime(p.speed);
              if (turn >= 2) turn -= 1;  // past the first turn the whole curve stays drawn
            }
          }
          draw();
        },
        param: function (key, value) {
          if (key === 'm') {
            m = value;
            direction = 1;
            resting = false;
            turn = 1;
            stage.setParam('glide', false);  // the viewer took the wheel
          } else if (key === 'glide') {
            if (value) {
              // set off upwards; from a whole number, once the circle has finished its turn
              direction = 1;
              resting = whole(m);
              if (resting) {
                m = Math.round(m);
                goal = Math.max(1, Math.ceil(turn - 1e-9));
                since = 1;
                held = 0;
              }
            } else {
              resting = false;  // if the circle was rolling it carries on from where it is
            }
          }
        }
      };
    }
  });
})();
