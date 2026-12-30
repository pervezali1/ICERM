/*
 * Mathematics in motion: the core.
 *
 * The page is a typeset sheet of paper (notes, equation, controls) beside a blackboard (a canvas).
 * Each animation is a "plate": one script in plates/ that calls MM.register({...}).
 * This file owns everything the plates share: the registry, the canvas and its sizing, the frame
 * loop, the controls, the table of contents and the #hash routing.
 *
 * Plates are numbered in the order their scripts are loaded by index.html.
 */
(function () {
  'use strict';

  var MM = (window.MM = window.MM || {});
  var TAU = Math.PI * 2;

  /* The board looks the same in the light and the dark theme, so plates take their colors from
     here and never from CSS. */
  var PALETTE = Object.freeze({
    board: '#0e1613',      // the blackboard itself
    boardLift: '#16221d',  // a slightly lighter board, for panels and insets
    grid: '#22312a',       // faint grid lines and axes
    chalk: '#eeeee4',      // white chalk
    dim: '#93a199',        // secondary labels
    yellow: '#f2d16b',
    orange: '#f2a65a',
    pink: '#ee8d8d',
    violet: '#bfa5ee',
    blue: '#7fc4ea',
    green: '#9ad6a3'
  });

  var FONTS = {
    serif: 'KaTeX_Main, "Latin Modern Roman", "CMU Serif", "Times New Roman", serif',
    math: 'KaTeX_Math, KaTeX_Main, "Latin Modern Math", "Cambria Math", "Times New Roman", serif',
    mono: 'KaTeX_Typewriter, "Latin Modern Mono", "Courier New", monospace'
  };

  var RESERVED = /^(settings|sidebar|customize|upgrade|downloads|comment-.*)$/;
  // Largest canvas backing store, in device pixels. A dense screen is drawn at less than its full
  // density to stay under this; an ordinary screen is never drawn below one pixel per CSS pixel,
  // so a very large window at pixel ratio 1 can exceed it.
  var MAX_PIXELS = 4.4e6;
  var MIN_SCALE = 0.4;     // lowest resolution an adaptive plate is allowed to fall to

  /* ------------------------------------------------------------------ helpers shared with plates */

  function clamp(x, lo, hi) { return x < lo ? lo : x > hi ? hi : x; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smoothstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function ease(t) { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  function hexToRgb(hex) {
    var n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgba(hex, alpha) {
    var c = hexToRgb(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + alpha + ')';
  }
  function mix(hexA, hexB, t) {
    var a = hexToRgb(hexA), b = hexToRgb(hexB);
    return 'rgb(' + Math.round(lerp(a[0], b[0], t)) + ',' + Math.round(lerp(a[1], b[1], t)) + ',' + Math.round(lerp(a[2], b[2], t)) + ')';
  }

  /* The chalk spectrum: blue, green, yellow, orange, pink, violet. ramp(t) walks it once for t in
     [0, 1]; ramp(t, true) is periodic in t and closes back on blue. Returns [r, g, b] in 0..255. */
  var RAMP = [PALETTE.blue, PALETTE.green, PALETTE.yellow, PALETTE.orange, PALETTE.pink, PALETTE.violet].map(hexToRgb);
  function ramp(t, cyclic) {
    var n = RAMP.length, x, i, j, f;
    if (cyclic) { x = (t - Math.floor(t)) * n; i = Math.floor(x) % n; j = (i + 1) % n; }
    else { x = clamp(t, 0, 1) * (n - 1); i = Math.min(n - 2, Math.floor(x)); j = i + 1; }
    f = x - Math.floor(x);
    if (!cyclic && x >= n - 1) f = 1;
    return [lerp(RAMP[i][0], RAMP[j][0], f), lerp(RAMP[i][1], RAMP[j][1], f), lerp(RAMP[i][2], RAMP[j][2], f)];
  }
  function rampCss(t, alpha, cyclic) {
    var c = ramp(t, cyclic);
    return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + (alpha == null ? 1 : alpha) + ')';
  }

  /* A small seeded random generator (mulberry32): rng(seed)() returns a float in [0, 1). */
  function rng(seed) {
    var a = (seed >>> 0) || 0x9e3779b9;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* A canvas font string in the page's Computer Modern faces.
     kind: 'serif' (default) | 'italic' | 'bold' | 'math' (italic letters and Greek) | 'mono' (numbers). */
  function font(px, kind) {
    px = Math.round(px * 100) / 100;
    if (kind === 'math') return 'italic ' + px + 'px ' + FONTS.math;
    if (kind === 'italic') return 'italic ' + px + 'px ' + FONTS.serif;
    if (kind === 'bold') return 'bold ' + px + 'px ' + FONTS.serif;
    if (kind === 'mono') return px + 'px ' + FONTS.mono;
    return px + 'px ' + FONTS.serif;
  }

  /* Draw a run of text in mixed faces on a 2D canvas, e.g.
       MM.label(ctx, 20, 30, ['m', 'math', ' = 2.50', 'mono'], { size: 15, color: MM.palette.chalk });
     parts alternates text and kind. opts: size, color, alpha, align ('left'|'center'|'right'), baseline.
     Returns the width drawn, in the context's units. */
  function label(ctx, x, y, parts, opts) {
    opts = opts || {};
    var size = opts.size || 14, i, total = 0, widths = [];
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = opts.baseline || 'alphabetic';
    for (i = 0; i < parts.length; i += 2) {
      ctx.font = font(size, parts[i + 1]);
      widths.push(ctx.measureText(parts[i]).width);
      total += widths[widths.length - 1];
    }
    var cx = opts.align === 'center' ? x - total / 2 : opts.align === 'right' ? x - total : x;
    ctx.fillStyle = opts.color || PALETTE.chalk;
    if (opts.alpha != null) ctx.globalAlpha = ctx.globalAlpha * opts.alpha;
    for (i = 0; i < parts.length; i += 2) {
      ctx.font = font(size, parts[i + 1]);
      ctx.fillText(parts[i], cx, y);
      cx += widths[i / 2];
    }
    ctx.restore();
    return total;
  }

  MM.palette = PALETTE;
  MM.font = font;
  MM.label = label;
  MM.util = {
    TAU: TAU, clamp: clamp, lerp: lerp, smoothstep: smoothstep, ease: ease,
    hexToRgb: hexToRgb, rgba: rgba, mix: mix, ramp: ramp, rampCss: rampCss, rng: rng
  };

  /* ------------------------------------------------------------------ registry */

  var plates = Object.create(null);
  var registered = [];
  var started = false;
  var opened = false;  // the first plate has been chosen and shown
  // How many plate scripts the page names. When that many have registered the page can start.
  var expectedPlates = document.querySelectorAll('script[src*="plates/"]').length;

  MM.register = function (def) {
    if (!def || typeof def.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(def.id) || RESERVED.test(def.id)) {
      throw new Error('MM.register: bad plate id "' + (def && def.id) + '"');
    }
    if (typeof def.create !== 'function') throw new Error('MM.register: plate "' + def.id + '" has no create()');
    (def.params || []).forEach(function (p) {
      [].concat(p.drives || []).forEach(function (key) {
        var known = (def.params || []).some(function (q) { return q.key === key; });
        if ((p.type !== 'toggle' || !known) && window.console && console.warn) {
          console.warn('MM.register: plate "' + def.id + '": `drives` belongs on a toggle and names controls of the plate ("' + p.key + '" drives "' + key + '")');
        }
      });
    });
    if (!plates[def.id]) registered.push(def.id);
    plates[def.id] = def;
    if (started) {
      buildContents();
      if (!current && (opened || katexSettled)) { clearMessage(); openFirst(); }  // late, on an empty board: straight up
    } else if (expectedPlates && registered.length >= expectedPlates) {
      boot();  // the last plate script has run: no need to wait for anything that follows it in the page
    }
  };

  function order() { return registered.slice(); }

  /* ------------------------------------------------------------------ state */

  // Everything worth keeping across a reload: which plate is open and where its controls stand.
  var state = { v: 1, plate: null, values: {} };

  var els = {};
  var current = null;       // the plate definition on the board
  var instance = null;      // what its create() returned
  var stage = null;
  var canvas = null;
  var overlay = null;
  var values = null;        // live control values of the current plate
  var controlEls = {};
  var controlDefs = {};
  var time = 0;
  var playing = false;
  var wantPlaying = true;   // what the viewer asked for; survives the tab being hidden
  var failed = false;
  var rafId = 0;
  var lastNow = 0;
  var renderScale = 1;
  var scaleMemo = {};       // plate id -> the resolution scale it settled on, for this visit
  var allowMotion = false;  // the viewer pressed Play although their system asks for reduced motion
  var paceSum = 0, paceCount = 0;
  var pendingReadout = '', shownReadout = null, readoutAt = 0, readoutTimer = 0;
  var mountToken = 0;
  var activePointer = null; // id of the pointer that is pressing on the board, if one is
  var paceBase = 0, paceUndo = 1, paceTries = 0, paceFrozen = {};
  var paceCalm = 0, paceProbe = false, paceUps = {};
  // Per plate, the controls whose present value the plate put there on its own (a clock it shows on
  // a slider), rather than the viewer with the control or with a drag on the board. Restart puts
  // those back. `byViewer` is set while the plate answers something the viewer did.
  var plateSet = {}, byViewer = false;
  var byPointer = false;    // the last thing the viewer used was a mouse or a finger, not a key
  var swipe = null;         // a finger is on a slider: what that touch has changed so far
  var canFull = false;      // the board can fill the screen
  var siteTitle = document.title || 'Mathematics in motion';
  var startId = null;       // the plate the page opened on when the address named none
  var shownOnce = false;    // a plate has been put on the paper at least once
  var actionEls = [];       // the action buttons of the current plate, with their labels

  var query = (function () {
    var out = {};
    try { new URLSearchParams(location.search).forEach(function (v, k) { out[k] = v; }); } catch (e) { /* no query */ }
    return out;
  })();
  var reducedQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  function reducedMotion() { return !!(reducedQuery && reducedQuery.matches); }

  function $(id) { return document.getElementById(id); }

  /* ------------------------------------------------------------------ math and rich text */

  var TEX_WORDS = {
    alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ',
    kappa: 'κ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', varphi: 'φ',
    chi: 'χ', psi: 'ψ', omega: 'ω', Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Sigma: 'Σ', Phi: 'Φ', Omega: 'Ω',
    to: '→', mapsto: '↦', longmapsto: '↦', cdot: '·', times: '×', infty: '∞', le: '≤', leq: '≤', ge: '≥', geq: '≥',
    approx: '≈', neq: '≠', ne: '≠', 'in': '∈', pm: '±', dots: '…', ldots: '…', cdots: '⋯', quad: ' ', qquad: '  ', sum: '∑',
    'int': '∫', partial: '∂', sqrt: '√', bmod: ' mod ', pmod: ' mod ', propto: '∝', ell: 'ℓ', circ: '∘', mid: '|',
    lvert: '|', rvert: '|', vert: '|', langle: '⟨', rangle: '⟩', prime: '′', binom: 'C',
    text: '', textrm: '', mathrm: '', mathbb: '', mathcal: '', mathbf: '', mathit: '', mathsf: '', mathtt: '', operatorname: '',
    left: '', right: '', bigl: '', bigr: '', Bigl: '', Bigr: '', big: '', Big: '', displaystyle: '', begin: '', end: '',
    aligned: ''
  };
  var SUPERSCRIPT = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻', '+': '⁺' };
  var ACCENTS = { bar: '\u0304', overline: '\u0304', dot: '\u0307', ddot: '\u0308', hat: '\u0302', tilde: '\u0303', vec: '\u20d7' };
  function texGroup(s) { return /^[-+]?[^\s+\-*\/=,<>()]*$/.test(s) ? s : '(' + s + ')'; }
  function texWord(w) { return Object.prototype.hasOwnProperty.call(TEX_WORDS, w) ? TEX_WORDS[w] : w; }
  // Only used if KaTeX did not load: a plain-text reading of a TeX string. It covers what the plates
  // write (fractions, powers, accents, degrees, Greek); it is not a TeX parser.
  function plainTex(tex) {
    var s = String(tex), before;
    s = s.replace(/\\(begin|end)\s*\{[a-z*]+\}/g, ' ').replace(/\\\\/g, ' ; ');
    s = s.replace(/\\([{}])/g, function (_, b) { return b === '{' ? '\u0001' : '\u0002'; });
    s = s.replace(/\\text\s*\{\\'\s*\{?e\}?\}/g, 'é').replace(/\\'\s*\{?e\}?/g, 'é');
    s = s.replace(/\^\s*\{?\s*\\circ\s*\}?/g, '°');
    // Greek letters and symbols first, so that an accent or a power finds a single character.
    s = s.replace(/\\([a-zA-Z]+)/g, function (m, w) {
      return ACCENTS[w] || /^[td]?frac$/.test(w) || w === 'binom' || w === 'sqrt' ? m : texWord(w) + (/^(text|textrm|mathrm|mathbb|mathcal|mathbf|mathit|mathsf|mathtt|operatorname|left|right|bigl|bigr|Bigl|Bigr|big|Big|displaystyle|begin|end)$/.test(w) ? '' : '\u0003');
    });
    s = s.replace(/\u0003 ?/g, function (m) { return m.length > 1 ? ' ' : ''; });
    s = s.replace(/\\(bar|overline|dot|ddot|hat|tilde|vec)\s*(?:\{([^{}])\}|([^\s{}\\]))/g, function (_, w, a, b) { return (a || b) + ACCENTS[w]; });
    do {  // innermost groups first
      before = s;
      s = s.replace(/\\[td]?frac\s*(?:\{([^{}]*)\}|([^\s{}\\]))\s*(?:\{([^{}]*)\}|([^\s{}\\]))/g, function (_, a, b, c, d) {
        return texGroup(a == null ? b : a.trim()) + '/' + texGroup(c == null ? d : c.trim());
      });
      s = s.replace(/\\binom\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, function (_, a, b) { return 'C(' + a.trim() + ', ' + b.trim() + ')'; });
      s = s.replace(/\\sqrt\s*\{([^{}]*)\}/g, function (_, a) { return '√' + texGroup(a.trim()); });
      s = s.replace(/([\^_])\s*\{([^{}]*)\}/g, function (_, op, a) {
        a = a.trim();
        if (op === '^' && /^[-+]?\d+$/.test(a)) return a.replace(/./g, function (ch) { return SUPERSCRIPT[ch]; });
        return a === '' ? '' : (op === '^' ? '\u0004' : '_') + (a.length === 1 ? a : '(' + a + ')');
      });
    } while (s !== before);
    s = s.replace(/\^(\d)(?![\d.])/g, function (_, a) { return SUPERSCRIPT[a]; });
    return s
      .replace(/\u0004/g, '^')
      .replace(/\\([a-zA-Z]+)/g, function (_, w) { return texWord(w); })
      .replace(/\\!/g, '')
      .replace(/\\[,;: ]/g, ' ')
      .replace(/[{}&]/g, '')
      .replace(/\u0001/g, '{').replace(/\u0002/g, '}')
      .replace(/\s+/g, ' ')
      .replace(/\( /g, '(').replace(/ \)/g, ')')
      .trim();
  }

  var mathCache = Object.create(null), mathCount = 0;
  var katexStyled = null;
  // KaTeX can be used when its script has run and its stylesheet applies. Without the stylesheet
  // its markup would show every formula twice: the copy meant for screen readers is no longer hidden.
  function katexUsable() {
    if (!(window.katex && window.katex.renderToString)) return false;
    if (katexStyled == null && document.body) {
      var probe = document.createElement('span');
      probe.className = 'katex';
      probe.innerHTML = '<span class="katex-mathml">x</span>';  // fixed markup, no author text
      document.body.appendChild(probe);
      katexStyled = getComputedStyle(probe.firstChild).position === 'absolute';
      document.body.removeChild(probe);
    }
    return katexStyled === true;
  }
  function math(el, tex, display, plain) {
    var key = (display ? 'D' : 'I') + tex;
    if (mathCache[key] == null) {
      // A readout may put a changing number inside its math; do not let that grow without bound.
      if (++mathCount > 600) { mathCache = Object.create(null); mathCount = 1; }
      mathCache[key] = false;
      if (katexUsable()) {
        try {
          mathCache[key] = window.katex.renderToString(tex, { displayMode: !!display, throwOnError: false, strict: 'ignore' });
        } catch (e) { mathCache[key] = false; }
      }
    }
    if (mathCache[key]) el.innerHTML = mathCache[key];  // markup generated by KaTeX, never author HTML
    else { el.textContent = plain || plainTex(tex); el.classList.add('math-plain'); }
  }

  // Text with $...$ math segments. Everything outside the dollars is set as plain text.
  // Characters that touch a formula (the comma after it, the bracket before it, "-gon") are kept on
  // its line: a browser will otherwise break a line between a formula and its punctuation.
  function rich(el, text) {
    var parts = String(text == null ? '' : text).split(/(\$[^$]+\$)/), i, m, lead, trail, span, box;
    el.textContent = '';
    for (i = 0; i < parts.length; i++) {
      if (i % 2 === 0) {  // plain text; hold back a short run that leans on the formula after it
        lead = '';
        if (i + 1 < parts.length && (m = /(?:^|\s)([^\s]{1,16})$/.exec(parts[i]))) {
          lead = m[1];
          parts[i] = parts[i].slice(0, parts[i].length - lead.length);
        }
        if (parts[i]) el.appendChild(document.createTextNode(parts[i]));
        parts[i] = lead;
        continue;
      }
      span = document.createElement('span');
      math(span, parts[i].slice(1, -1), false);
      lead = parts[i - 1] || '';
      trail = '';
      if (i + 1 < parts.length && (m = /^[^\s]{1,16}(?=\s|$)/.exec(parts[i + 1]))) {
        trail = m[0];
        parts[i + 1] = parts[i + 1].slice(trail.length);
      }
      if (lead || trail) {
        box = document.createElement('span');
        box.className = 'nobr';
        if (lead) box.appendChild(document.createTextNode(lead));
        box.appendChild(span);
        if (trail) box.appendChild(document.createTextNode(trail));
        el.appendChild(box);
      } else el.appendChild(span);
    }
  }

  // The same text as a screen reader should say it: each formula in its plain-text reading.
  function spoken(text) {
    return String(text == null ? '' : text).replace(/\$([^$]+)\$/g, function (_, tex) { return plainTex(tex); });
  }

  /* ------------------------------------------------------------------ the paper: notes and controls */

  function decimalsOf(step) {
    var s = String(step), i = s.indexOf('.');
    if (s.indexOf('e-') >= 0) return parseInt(s.split('e-')[1], 10) || 0;
    return i < 0 ? 0 : s.length - i - 1;
  }
  function formatValue(p, v) {
    if (typeof p.format === 'function') { try { return String(p.format(v)); } catch (e) { /* fall through */ } }
    return Number(v).toFixed(Math.min(6, decimalsOf(p.step == null ? 1 : p.step)));
  }
  function typeOf(p) { return p.type || 'range'; }

  function sanitize(p, v) {
    var type = typeOf(p), i;
    if (type === 'toggle') return typeof v === 'boolean' ? v : !!p.value;
    if (type === 'select') {
      for (i = 0; i < p.options.length; i++) if (p.options[i].value === v) return v;
      return p.value;
    }
    // A number, or a string that reads as one. Anything else (null, '', ' ', true, [], {}) is no
    // value at all; Number() would turn most of those into 0. The value is not snapped to the
    // control's step: a plate may keep a finer value than its slider shows.
    if (typeof v === 'string') v = /\S/.test(v) ? Number(v) : NaN;
    if (typeof v !== 'number' || !isFinite(v)) return p.value;
    return clamp(v, p.min, p.max);
  }

  function valuesFor(def) {
    var saved = state.values[def.id], out = {};
    (def.params || []).forEach(function (p) {
      out[p.key] = saved && Object.prototype.hasOwnProperty.call(saved, p.key) ? sanitize(p, saved[p.key]) : p.value;
    });
    state.values[def.id] = out;
    return out;
  }

  // Show a slider's value beside its name, and say it. `quietly`: the plate is moving its own
  // slider, perhaps every frame; a screen reader resting on that slider is then told the value
  // once a second at most, not thirty times.
  function showOutput(key, quietly) {
    var c = controlEls[key];
    if (!c || !c.output) return;
    var text = formatValue(controlDefs[key], values[key]);
    if (c.shown !== text) {
      c.shown = text;
      if (text.indexOf('$') >= 0) rich(c.output, text);  // a plate's format() may return math, e.g. '$10^{-6}$'
      else c.output.textContent = text;
    }
    if (c.said === text) return;
    var now = performance.now();
    if (!quietly || now - c.saidAt >= 1000) sayValue(c);
    else if (!c.owed) c.owed = setTimeout(function () { sayValue(c); }, 1000 - (now - c.saidAt));
  }
  function sayValue(c) {
    if (c.owed) { clearTimeout(c.owed); c.owed = 0; }
    if (c.shown == null || c.said === c.shown) return;
    c.said = c.shown;
    c.saidAt = performance.now();
    c.input.setAttribute('aria-valuetext', spoken(c.shown));
  }
  function sayValues() {
    Object.keys(controlEls).forEach(function (key) { if (controlEls[key].output) sayValue(controlEls[key]); });
  }

  // Put a value into a control without telling the plate (the plate asked for it, or we are restoring).
  function writeControl(key, value, quietly) {
    var p = controlDefs[key], c = controlEls[key];
    if (!p || !c) return;
    value = sanitize(p, value);
    values[key] = value;
    if (typeOf(p) === 'toggle') c.input.checked = !!value;
    else if (typeOf(p) === 'select') c.input.value = String(value);
    else if (c.input.value !== String(value)) c.input.value = String(value);
    showOutput(key, quietly);
  }

  // The viewer moved a control.
  function userChange(key, value) {
    var p = controlDefs[key];
    if (!p) return;
    values[key] = sanitize(p, value);
    if (current && plateSet[current.id]) delete plateSet[current.id][key];
    if (swipe) swipe.keys[key] = true;
    showOutput(key);
    if (!instance || failed) return;
    try {
      if (typeof instance.param === 'function') {
        byViewer = true;
        try { instance.param(key, values[key]); } finally { byViewer = false; }
      }
      if (!playing) instance.frame(time, 0);
    } catch (err) { fail(err); }
    flushReadout(true);
  }

  /* On a touch screen a slider takes its value from the first touch, before the browser knows that
     the finger is only starting to scroll the page. When the browser then takes the touch for
     scrolling it cancels the pointer; everything that touch changed is put back: the slider, and
     with it whatever the plate did in answer (a tour it switched off). */
  function guardSwipe(input, key) {
    var mine = null;
    input.addEventListener('pointerdown', function (e) {
      mine = swipe = e.pointerType === 'touch' && values ? { before: JSON.parse(JSON.stringify(values)), keys: {}, plate: current } : null;
    });
    input.addEventListener('pointerup', function () { if (swipe === mine) swipe = null; mine = null; });
    input.addEventListener('pointercancel', function () {
      var was = mine, pass, list;
      if (swipe === mine) swipe = null;
      mine = null;
      if (!was || was.plate !== current || !values) return;
      // The slider itself first, then what followed from it; twice, in case putting one back
      // moved another.
      list = Object.keys(was.keys).sort(function (a, b) { return (b === key) - (a === key); });
      for (pass = 0; pass < 2; pass++) {
        list.forEach(function (k) {
          if (controlDefs[k] && values[k] !== was.before[k]) { writeControl(k, was.before[k]); userChange(k, values[k]); }
        });
      }
    });
  }

  function buildControls(def) {
    var form = els.controls;
    form.textContent = '';
    controlEls = {};
    controlDefs = {};
    actionEls = [];
    (def.params || []).forEach(function (p) {
      var type = typeOf(p), id = 'p-' + def.id + '-' + p.key;
      var row = document.createElement('div'), lab = document.createElement('label'), name = document.createElement('span'), input, output = null;
      controlDefs[p.key] = p;
      row.className = 'control control-' + type;
      lab.htmlFor = id;
      name.className = 'control-name';

      if (type === 'toggle') {
        input = document.createElement('input');
        input.type = 'checkbox';
        input.id = id;
        input.checked = !!values[p.key];
        input.addEventListener('change', function () { userChange(p.key, input.checked); });
        lab.appendChild(input);
        lab.appendChild(name);
        row.appendChild(lab);
      } else if (type === 'select') {
        input = document.createElement('select');
        input.id = id;
        p.options.forEach(function (o) {
          var opt = document.createElement('option');
          opt.value = String(o.value);
          opt.textContent = o.label == null ? String(o.value) : o.label;
          input.appendChild(opt);
        });
        input.value = String(values[p.key]);
        input.addEventListener('change', function () {
          var chosen = p.options[input.selectedIndex];
          userChange(p.key, chosen ? chosen.value : p.value);
        });
        lab.appendChild(name);
        row.appendChild(lab);
        row.appendChild(input);
      } else {
        input = document.createElement('input');
        input.type = 'range';
        input.id = id;
        input.min = String(p.min);
        input.max = String(p.max);
        input.step = String(p.step == null ? 'any' : p.step);
        input.value = String(values[p.key]);
        output = document.createElement('output');
        output.id = 'o-' + def.id + '-' + p.key;
        output.htmlFor = id;
        // An <output> is a live region by default, and a plate may move its own slider every frame.
        output.setAttribute('aria-live', 'off');
        input.addEventListener('input', function () { userChange(p.key, parseFloat(input.value)); });
        guardSwipe(input, p.key);
        lab.appendChild(name);
        lab.appendChild(output);
        row.appendChild(lab);
        row.appendChild(input);
      }
      controlEls[p.key] = { input: input, output: output, name: name, shown: null, said: null, saidAt: -1e9, owed: 0 };
      form.appendChild(row);
    });

    if (def.actions && def.actions.length) {
      var bar = document.createElement('div');
      bar.className = 'control control-actions';
      def.actions.forEach(function (a) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn';
        b.id = 'a-' + def.id + '-' + a.key;
        b.addEventListener('click', function () { userAction(a.key); });
        actionEls.push({ el: b, label: a.label || a.key });
        bar.appendChild(b);
      });
      form.appendChild(bar);
    }
    form.hidden = !form.childNodes.length;
  }

  function userAction(key) {
    if (!instance || failed) return;
    try {
      if (typeof instance.action === 'function') instance.action(key);
      if (!playing) instance.frame(time, 0);
    } catch (err) { fail(err); }
    flushReadout(true);
  }

  // A display equation wider than its box is set smaller, down to 72%, instead of being cut off.
  // If even that is too wide it scrolls sideways; only then is the box a stop for the Tab key
  // (with a name), and the arrow keys scroll it while it has the focus. A box that shows the
  // whole formula is no tab stop, whatever a browser makes of scrolling boxes.
  function fitEquation() {
    var b = els.equationBody;
    if (!b) return;
    b.style.fontSize = '';
    if (b.clientWidth > 0 && b.scrollWidth > b.clientWidth + 1) {
      b.style.fontSize = Math.max(0.72, Math.floor(b.clientWidth / b.scrollWidth * 98) / 100) + 'em';
    }
    var cut = b.clientWidth > 0 && b.scrollWidth > b.clientWidth + 1;
    b.tabIndex = cut ? 0 : -1;
    if (cut) {
      b.setAttribute('role', 'group');
      b.setAttribute('aria-label', 'The equation; it is wider than the page and scrolls sideways');
    } else {
      b.removeAttribute('role');
      b.removeAttribute('aria-label');
    }
  }

  // Set everything on the paper that may hold mathematics. Runs again if KaTeX arrives late.
  function typeset(def) {
    if (katexStyled === false) katexStyled = null;  // look again: the stylesheet may have arrived since
    els.equationBody.textContent = '';
    els.equationBody.classList.remove('math-plain');
    if (def.tex) {
      math(els.equationBody, def.tex, true, def.plain);
      els.eqno.textContent = '(' + (order().indexOf(def.id) + 1) + ')';
      els.equation.hidden = false;
    } else {
      els.equation.hidden = true;
    }
    fitEquation();
    rich(els.blurb, def.blurb || '');
    if (def.hint) { rich(els.hint, def.hint); els.hint.hidden = false; } else { els.hint.hidden = true; }
    (def.params || []).forEach(function (p) {
      var c = controlEls[p.key];
      if (!c) return;
      rich(c.name, p.label || p.key);
      // Name the control in plain words: the typeset label reads badly ("Let glide" for "Let m glide").
      c.input.setAttribute('aria-label', spoken(p.label || p.key));
      c.shown = c.said = null;
      showOutput(p.key);
    });
    actionEls.forEach(function (a) {
      rich(a.el, a.label);
      // A formula in a button's label would drop out of its spoken name ("Start again from").
      if (String(a.label).indexOf('$') >= 0) a.el.setAttribute('aria-label', spoken(a.label));
    });
    shownReadout = null;
    flushReadout(true);
  }

  function renderNotes(def) {
    var ids = order(), n = ids.indexOf(def.id) + 1, total = ids.length;
    els.folio.textContent = 'Plate ' + n + ' of ' + total;
    els.field.textContent = def.field || '';
    els.title.textContent = def.title || def.id;
    document.title = (def.title || def.id) + ' \u00b7 ' + siteTitle;  // each plate is an entry of its own in the history
    values = valuesFor(def);
    buildControls(def);
    pendingReadout = '';
    typeset(def);

    var links = els.toc.querySelectorAll('a');
    for (var i = 0; i < links.length; i++) {
      if (links[i].getAttribute('data-id') === def.id) links[i].setAttribute('aria-current', 'true');
      else links[i].removeAttribute('aria-current');
    }
    var prev = ids[(n - 2 + total) % total], next = ids[n % total];
    els.prev.setAttribute('href', '#' + prev);
    els.next.setAttribute('href', '#' + next);
    els.prev.setAttribute('data-id', prev);
    els.next.setAttribute('data-id', next);
  }

  function buildContents() {
    if (!els.toc) return;
    var ids = order();
    els.toc.textContent = '';
    ids.forEach(function (id, i) {
      var def = plates[id];
      var li = document.createElement('li'), a = document.createElement('a');
      a.href = '#' + id;
      a.draggable = false;  // a press that slides a few pixels is a click, not the start of dragging the link away
      a.setAttribute('data-id', id);
      [['toc-num', String(i + 1)], ['toc-title', def.title || id], ['toc-dots', ''], ['toc-field', def.field || '']].forEach(function (pair) {
        var s = document.createElement('span');
        s.className = pair[0];
        s.textContent = pair[1];
        if (pair[0] === 'toc-dots') s.setAttribute('aria-hidden', 'true');
        a.appendChild(s);
      });
      if (current && current.id === id) a.setAttribute('aria-current', 'true');
      li.appendChild(a);
      els.toc.appendChild(li);
    });
    if (current) els.folio.textContent = 'Plate ' + (ids.indexOf(current.id) + 1) + ' of ' + ids.length;
    els.folio.disabled = !ids.length;
  }

  // The folio at the head of the page leads to the contents, which begin below the first
  // screenful. Asked for with the keyboard, the focus goes to the open plate's entry.
  function showContents() {
    var nav = $('contents'), a;
    if (!nav || nav.hidden) return;
    nav.scrollIntoView({ block: 'start' });
    if (byPointer) return;
    a = els.toc.querySelector('a[aria-current]') || els.toc.querySelector('a');
    if (a) {
      try { a.focus({ preventScroll: true }); } catch (e) { /* focus is a courtesy */ }
      a.scrollIntoView({ block: 'nearest' });  // in a short window the list is longer than the view
    }
  }

  function setReadout(text) { pendingReadout = text == null ? '' : String(text); }
  // Keep a number with its name when a readout line has to wrap in a narrow dock: no break at
  // " = " and none after the minus of "3.8e-3" or "-0.5". Formulas ($...$) are left alone.
  function unbroken(text) {
    return text.split(/(\$[^$]+\$)/).map(function (part, i) {
      return i % 2 ? part : part.replace(/ = /g, '\u00a0=\u00a0').replace(/-(?=\d)/g, '-\u2060');
    }).join('');
  }
  function flushReadout(force) {
    if (pendingReadout === shownReadout) return;
    var now = performance.now();
    if (!force && now - readoutAt < 100) {
      // Not yet. While the plate plays the next frame tries again; while it is paused nothing
      // would, and the last numbers of a drag would wait for the release.
      if (!playing && !readoutTimer) {
        readoutTimer = setTimeout(function () { readoutTimer = 0; flushReadout(true); }, 100 - (now - readoutAt));
      }
      return;
    }
    readoutAt = now;
    shownReadout = pendingReadout;
    rich(els.readout, unbroken(shownReadout));
  }

  /* ------------------------------------------------------------------ the board: canvas, sizing, loop */

  function applySize(notify) {
    if (!canvas || !stage) return;
    var w = els.host.clientWidth, h = els.host.clientHeight;
    if (w < 48 || h < 48) {
      // The board is collapsed or not laid out yet. Keep the last good size; a plate should never
      // be asked to draw on a sliver.
      if (stage.width) return;
      w = 640;
      h = 480;
    }
    var base = Math.min(window.devicePixelRatio || 1, 2);
    var cap = Math.sqrt(MAX_PIXELS / (w * h));
    if (base > cap) base = Math.max(1, cap);
    var dpr = base * renderScale;
    var pw = Math.max(1, Math.round(w * dpr)), ph = Math.max(1, Math.round(h * dpr));
    var changed = canvas.width !== pw || canvas.height !== ph || stage.width !== w || stage.height !== h;
    if (!changed) return;
    if (canvas.width !== pw) canvas.width = pw;
    if (canvas.height !== ph) canvas.height = ph;
    if (overlay) {
      var ow = Math.max(1, Math.round(w * base)), oh = Math.max(1, Math.round(h * base));
      if (overlay.width !== ow) overlay.width = ow;
      if (overlay.height !== oh) overlay.height = oh;
    }
    stage.width = w;
    stage.height = h;
    stage.dpr = pw / w;
    stage.overlayDpr = Math.max(1, Math.round(w * base)) / w;
    if (notify && instance && !failed) {
      // Setting a canvas's size wipes it. Redraw at once, playing or not: a size change that the
      // browser reports after this frame's drawing would otherwise show one empty board.
      try {
        if (typeof instance.resize === 'function') instance.resize(w, h);
        instance.frame(time, 0);
      } catch (err) { fail(err); }
    }
  }

  function makeStage(def) {
    return {
      canvas: canvas,
      width: 0,
      height: 0,
      dpr: 1,
      overlayDpr: 1,
      params: values,
      palette: PALETTE,
      reducedMotion: reducedMotion() && !allowMotion,  // true when this plate is about to be shown as a still
      pointer: { x: 0, y: 0, inside: false, down: false },
      font: font,
      readout: setReadout,
      setParam: function (key, value) {
        var mine = plateSet[def.id] || (plateSet[def.id] = {});
        // Written while the plate answers the viewer (a control they moved: "you chose a mode, so
        // the tour is off"; a point they dragged on the board), the value is part of the viewer's
        // choice; written at any other time it is the plate's own.
        if (byViewer) { delete mine[key]; if (swipe) swipe.keys[key] = true; } else mine[key] = true;
        writeControl(key, value, !byViewer);
      },
      // A transparent 2D canvas stacked over the main one, for labels over a WebGL plate.
      // It stays at full resolution even when an adaptive plate's main canvas is scaled down.
      overlay: function () {
        if (!overlay) {
          overlay = document.createElement('canvas');
          overlay.className = 'board-overlay';
          overlay.setAttribute('aria-hidden', 'true');
          els.host.appendChild(overlay);
          stage.width = 0;  // force applySize to size the new canvas
          applySize(false);
        }
        return overlay;
      }
    };
  }

  function clearMessage() { els.message.hidden = true; els.messageText.textContent = ''; }
  function showMessage(text) { els.messageText.textContent = text; els.message.hidden = false; }

  function fail(err, starting) {
    failed = true;
    stopLoop();
    playing = false;
    updateTransport();
    if (els.motionNote) els.motionNote.hidden = true;
    var text = (err && err.message) || String(err);
    MM.dev.errors.push((current ? current.id + ': ' : '') + ((err && err.stack) || text));
    if (window.console && console.error) console.error('[plate ' + (current && current.id) + ']', err);
    // A plate that cannot start says why in a sentence of its own ("This plate needs WebGL, ...").
    showMessage(/^This plate\b/.test(text) ? text : (starting ? 'This plate could not start: ' : 'This plate stopped: ') + text);
  }

  function teardown() {
    stopLoop();
    playing = false;
    mountToken++;
    if (instance && typeof instance.destroy === 'function') {
      try { instance.destroy(); } catch (err) { if (window.console) console.error(err); }
    }
    if (canvas && current && current.context === 'webgl') {
      // Give the GPU context back right away; browsers only allow a handful per page.
      try {
        var gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
        var lose = gl && gl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
      } catch (e) { /* nothing to release */ }
    }
    instance = null;
    stage = null;
    activePointer = null;
    if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
    if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
    canvas = null;
    overlay = null;
    failed = false;
    clearMessage();
  }

  var fontsReady = null;
  function whenFonts() {
    if (fontsReady) return fontsReady;
    if (!document.fonts || !document.fonts.load) { fontsReady = Promise.resolve(); return fontsReady; }
    var faces = ['16px KaTeX_Main', 'italic 16px KaTeX_Main', 'bold 16px KaTeX_Main', 'italic 16px KaTeX_Math', '16px KaTeX_Typewriter'];
    var all = Promise.all(faces.map(function (f) { return document.fonts.load(f).then(null, function () {}); }));
    fontsReady = Promise.race([all, new Promise(function (resolve) { setTimeout(resolve, 1500); })]);
    return fontsReady;
  }

  function mount(def) {
    renderScale = query.scale ? clamp(parseFloat(query.scale) || 1, 0.2, 1) : (def.adaptive && scaleMemo[def.id]) || 1;
    paceSum = 0;
    paceCount = 0;
    paceBase = 0;
    paceTries = 0;
    paceCalm = 0;
    paceProbe = false;
    canvas = document.createElement('canvas');
    canvas.className = 'board-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Animation: ' + (def.title || def.id));
    els.host.appendChild(canvas);
    els.host.classList.toggle('is-interactive', !!def.interactive);
    stage = makeStage(def);
    applySize(false);
    time = 0;
    failed = false;
    try {
      instance = def.create(stage);
      if (!instance || typeof instance.frame !== 'function') throw new Error('plate "' + def.id + '" did not return a frame() function');
    } catch (err) {
      instance = instance || {};
      fail(err, true);
      return;
    }
    if (reducedMotion() && !allowMotion) {
      // The viewer asked for less motion: show a still of the plate and wait for Play.
      fastForward(def.poster == null ? 4 : def.poster);
      wantPlaying = false;
      els.motionNote.hidden = failed;  // a plate that stopped says so itself
    } else {
      step(1 / 60);
      wantPlaying = !query.hold;  // ?hold=1 keeps a fresh plate still, so tests can step it by hand
      els.motionNote.hidden = true;
    }
    flushReadout(true);  // the throttle may have held back the readout of the still or of the first frame
    sayValues();
    els.full.hidden = els.boardPlay.hidden = !canFull;  // there is a plate to fill the screen with
    if (wantPlaying && !document.hidden) startLoop();
    updateTransport();
  }

  function fastForward(seconds) {
    var n = Math.max(1, Math.round(seconds * 30));
    for (var i = 0; i < n && !failed; i++) step(1 / 30);
  }

  function step(dt) {
    time += dt;
    try { instance.frame(time, dt); } catch (err) { fail(err); return; }
    flushReadout(false);
  }

  /* An adaptive plate (WebGL) is drawn at a lower resolution when frames come slowly. Frames can
     also come slowly for reasons that fewer pixels will not cure: a 30 Hz screen, a phone saving
     power. So a step down is kept only if it bought something: if two steps leave the frames no
     shorter, the resolution is put back and left alone for the rest of the visit.
     Frames can also be slow for a moment only (another tab at work). So after a calm spell the
     resolution is tried one step higher again; a try that fails is undone at once, and after two
     failures the plate stays where it is. */
  function watchPace(dt) {
    if (dt > 0.25) return;  // a hiccup, not a trend
    paceSum += dt;
    paceCount++;
    if (paceCount < 40) return;
    var avg = paceSum / paceCount;
    paceSum = 0;
    paceCount = 0;
    if (!current || paceFrozen[current.id]) return;
    var id = current.id;
    if (paceBase) {
      if (avg < paceBase * 0.9) { paceBase = 0; paceTries = 0; }  // the step down helped: keep it
      else if (++paceTries >= 2) {
        renderScale = paceUndo;
        scaleMemo[id] = renderScale;
        paceFrozen[id] = true;
        paceBase = 0;
        paceTries = 0;
        applySize(true);
        return;
      }
    }
    if (avg > 0.024) {
      if (renderScale <= MIN_SCALE) return;
      if (paceProbe) { paceUps[id] = (paceUps[id] || 0) + 1; paceProbe = false; }  // the step up was too much
      if (!paceBase) { paceBase = avg; paceUndo = renderScale; }
      renderScale = Math.max(MIN_SCALE, renderScale * 0.8);
      scaleMemo[id] = renderScale;
      paceCalm = 0;
      applySize(true);
      return;
    }
    paceProbe = false;  // a full spell on pace since the last change
    if (renderScale < 1 && !paceBase && (paceUps[id] || 0) < 2) {
      paceCalm += avg * 40;
      if (paceCalm >= (paceUps[id] ? 30 : 8)) {
        paceCalm = 0;
        paceProbe = true;
        renderScale = renderScale / 0.8 > 0.97 ? 1 : renderScale / 0.8;
        scaleMemo[id] = renderScale;
        applySize(true);
      }
    }
  }

  // The pixel density of the screen under the window. Browsers announce a change of it in different
  // ways and not always; comparing a number once a frame is cheap and certain.
  var seenDensity = window.devicePixelRatio || 1;
  function checkDensity() {
    var d = window.devicePixelRatio || 1;
    if (d === seenDensity) return;
    seenDensity = d;
    applySize(true);
  }

  function loop(now) {
    rafId = requestAnimationFrame(loop);
    var dt = (now - lastNow) / 1000;
    lastNow = now;
    checkDensity();
    if (failed || !instance) return;  // the new size was more than the plate could take
    if (!(dt > 0)) return;
    if (current && current.adaptive && !query.noadapt && !query.scale) watchPace(dt);  // ?scale= fixes it
    step(dt > 0.05 ? 0.05 : dt);
  }

  function startLoop() {
    if (playing || failed || !instance) return;
    playing = true;
    lastNow = performance.now();
    rafId = requestAnimationFrame(loop);
  }
  function stopLoop() {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    playing = false;
  }

  function updateTransport() {
    if (!els.play) return;
    var on = wantPlaying && !failed && !!instance;
    els.play.textContent = on ? 'Pause' : 'Play';
    els.play.disabled = failed || !instance;  // nothing to play while the plate is still being set up
    els.restart.disabled = !instance;
    // The same button on the board, for full screen.
    els.boardPlay.classList.toggle('is-playing', on);
    els.boardPlay.setAttribute('aria-label', on ? 'Pause' : 'Play');
    els.boardPlay.title = on ? 'Pause' : 'Play';
    els.boardPlay.disabled = failed || !instance;
  }

  function setPlaying(on) {
    wantPlaying = !!on;
    if (on) { els.motionNote.hidden = true; if (!document.hidden) startLoop(); }
    else { stopLoop(); flushReadout(true); }
    updateTransport();
  }

  function restart() {
    if (!current) return;
    var def = current, mine = plateSet[def.id] || {};
    plateSet[def.id] = {};
    teardown();
    current = def;
    values = valuesFor(def);
    // Back to the opening. What the viewer set stays: with a control, with a drag on the board,
    // or by switching a tour off where it had got to. What the plate moved on its own goes back
    // to where it started: a value it wrote unasked, and everything a tour drives while that
    // tour's box is ticked (a toggle says which controls it drives with `drives`).
    var driven = {};
    (def.params || []).forEach(function (p) {
      if (typeOf(p) === 'toggle') [].concat(p.drives || []).forEach(function (key) { driven[key] = p.key; });
    });
    Object.keys(mine).forEach(function (key) {
      if (controlDefs[key] && !driven[key]) writeControl(key, controlDefs[key].value);
    });
    Object.keys(driven).forEach(function (key) {
      if (controlDefs[key] && values[driven[key]]) writeControl(key, controlDefs[key].value);
    });
    pendingReadout = '';
    flushReadout(true);
    stage = null;
    mount(def);
    // mount() reads control values from `values`; the controls on the paper already show them.
  }

  // A new plate starts at the top of its notes. `how` says what brought the viewer here: after a
  // choice from the contents the title takes the focus (it is read out, and the keyboard is where
  // the eye is); otherwise the change is announced quietly and the focus stays put, so that Next
  // can be pressed again.
  function arrive(how) {
    if (!shownOnce) { shownOnce = true; return; }
    if (els.paper) els.paper.scrollTop = 0;
    if (window.scrollY > 0) window.scrollTo(0, 0);
    if (how === 'contents') {
      if (els.announce) els.announce.textContent = '';  // or the same sentence, written again later, might not be spoken
      try { els.title.focus({ preventScroll: true }); } catch (e) { /* focus is a courtesy */ }
    } else if (els.announce && current) {
      var ids = order();
      els.announce.textContent = 'Plate ' + (ids.indexOf(current.id) + 1) + ' of ' + ids.length + ': ' + (current.title || current.id);
    }
  }

  function show(id, how) {
    var def = plates[id];
    if (!def) return false;
    if (current === def && instance) return true;
    teardown();
    current = def;
    state.plate = id;
    renderNotes(def);
    updateTransport();
    arrive(how);
    var token = ++mountToken;
    whenFonts().then(function () {
      if (token !== mountToken || current !== def) return;
      mount(def);
    });
    return true;
  }

  function hashId() {
    var h = '';
    try { h = decodeURIComponent((location.hash || '').replace(/^#/, '')); } catch (e) { h = ''; }
    return h;
  }

  // Open a plate and put its name in the address, so the view can be bookmarked or sent.
  function select(id, how) {
    if (!plates[id]) return;
    if (current && current.id === id && instance) arrive(how);  // already open: back to the top of its notes
    else show(id, how);
    if (hashId() !== id) {
      try { location.hash = '#' + id; } catch (e) { /* the frame may refuse; the plate is open anyway */ }
    }
  }

  function go(delta) {
    var ids = order();
    if (!ids.length || !current) return;
    var i = ids.indexOf(current.id);
    select(ids[(i + delta + ids.length) % ids.length]);
  }

  /* ------------------------------------------------------------------ events */

  /* The board follows one pointer at a time: the primary mouse button, or the first finger or pen
     to touch it. A second finger, another mouse button and a release whose press was never seen
     are not passed on, so a plate's pointer() only ever sees
       down, move..., up   (a press and its drag)   and   move..., leave   (a hover). */
  function deliver(type, e, stale) {
    checkDensity();
    var r = canvas.getBoundingClientRect();
    var p = stage.pointer;
    // A press that the browser took away (a touch that turned into a scroll, a lost capture) ends
    // with an event that carries no position: the press ends where it was last seen.
    if (!stale) {
      p.x = e.clientX - r.left;
      p.y = e.clientY - r.top;
    }
    if (type === 'down') {
      p.down = true;
      p.inside = true;
      if (current && current.interactive && canvas.setPointerCapture) {
        try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* not capturable */ }
      }
    } else if (type === 'up') {
      p.down = false;
    } else if (type === 'leave') {
      p.inside = false;
    } else {
      p.inside = true;
    }
    if (!instance || failed || typeof instance.pointer !== 'function') return;
    try {
      byViewer = true;  // what a drag sets is the viewer's doing, like a value set on its slider
      try { instance.pointer(type, p.x, p.y, e); } finally { byViewer = false; }
      if (!playing) { instance.frame(time, 0); flushReadout(type !== 'move'); }
    } catch (err) { fail(err); }
  }

  function pointerEvent(type, e) {
    if (!stage || !canvas) return;
    var mouse = e.pointerType === 'mouse';
    if (type === 'down') {
      if (activePointer !== null || (mouse && e.button !== 0)) return;
      activePointer = e.pointerId;
    } else if (activePointer !== null) {
      if (e.pointerId !== activePointer) return;  // some other finger
      if (type === 'up' || type === 'lost' || type === 'cancel') {
        activePointer = null;
        deliver('up', e, type !== 'up');
        return;
      } else if (type === 'leave' || (type === 'move' && mouse && e.buttons === 0)) {
        // The press ended where we could not see it: off the board, or under a context menu.
        activePointer = null;
        deliver('up', e);
      }
    } else if (type === 'up' || type === 'lost' || type === 'cancel') {
      return;  // a release without a press of ours
    }
    deliver(type, e);
  }

  function wire() {
    els.host.addEventListener('pointerdown', function (e) { pointerEvent('down', e); });
    els.host.addEventListener('pointermove', function (e) { pointerEvent('move', e); });
    els.host.addEventListener('pointerup', function (e) { pointerEvent('up', e); });
    els.host.addEventListener('pointercancel', function (e) { pointerEvent('cancel', e); });
    els.host.addEventListener('pointerleave', function (e) { pointerEvent('leave', e); });
    els.host.addEventListener('lostpointercapture', function (e) { pointerEvent('lost', e); });

    // Under reduced motion the viewer's last word counts: Play lets the plates move from here on,
    // Pause makes the next plate open as a still again.
    function togglePlay() {
      if (failed || !instance) return;
      allowMotion = !wantPlaying;
      setPlaying(!wantPlaying);
    }
    els.play.addEventListener('click', togglePlay);
    els.restart.addEventListener('click', restart);
    els.messageRestart.addEventListener('click', restart);
    els.controls.addEventListener('submit', function (e) { e.preventDefault(); });

    function linkClick(e) {
      var a = e.target && e.target.closest ? e.target.closest('a[data-id]') : null;
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      select(a.getAttribute('data-id'), els.toc.contains(a) ? 'contents' : 'step');
    }
    els.toc.addEventListener('click', linkClick);
    els.prev.addEventListener('click', linkClick);
    els.next.addEventListener('click', linkClick);

    window.addEventListener('hashchange', function () {
      // Back to the address without a name: the plate the page opened on. (A name that cannot be
      // read is no name: it is ignored, like one that no plate has.)
      var id = hashId() || (location.hash.length > 1 ? '' : startId);
      if (plates[id] && (!current || current.id !== id)) show(id);
    });

    /* Keys. Left and right turn the plates and the space bar pauses, from wherever the focus is,
       except where the focused control uses the key itself: a slider moves with the arrows; a
       button, a checkbox and a select answer to the space bar. */
    document.addEventListener('keydown', function (e) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      var t = e.target || {}, tag = t.tagName, kind = tag === 'INPUT' ? t.type : '';
      var typing = tag === 'SELECT' || tag === 'TEXTAREA' || t.isContentEditable || (tag === 'INPUT' && kind !== 'checkbox' && kind !== 'range');
      if (e.key === 'Enter' && e.repeat && tag === 'BUTTON') {
        e.preventDefault();  // a held key acts once: Restart is not pressed thirty times a second
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        if (typing || kind === 'range') return;
        if (t === els.equationBody && t.scrollWidth > t.clientWidth + 1) return;  // a formula too wide for its box scrolls
        if (!e.repeat) go(e.key === 'ArrowRight' ? 1 : -1);  // one plate per press, however long it is held
        e.preventDefault();
      } else if (e.key === ' ' || e.key === 'Spacebar') {
        if (typing || kind === 'checkbox' || tag === 'BUTTON') return;
        if (!e.repeat) togglePlay();
        e.preventDefault();
      } else if ((t === document.body || t === document.documentElement) && els.paper.scrollHeight > els.paper.clientHeight + 1 &&
                 document.documentElement.scrollHeight <= window.innerHeight + 1) {
        // Beside the board it is the notes that scroll, not the window, and with the focus on the
        // page itself the browser's scrolling keys would go nowhere. Hand them to the notes.
        var page = Math.max(40, els.paper.clientHeight - els.dock.offsetHeight - 40);
        var by = { PageDown: page, PageUp: -page, ArrowDown: 40, ArrowUp: -40, End: 1e7, Home: -1e7 }[e.key];
        if (by) { els.paper.scrollBy(0, by); e.preventDefault(); }
      }
    });

    // A mouse click or a tap leaves the focus on the button or box it pressed, and the space bar
    // would then press that again instead of pausing. Give the keyboard back to the page. A control
    // reached with the keyboard keeps its focus.
    document.addEventListener('pointerdown', function () { byPointer = true; }, true);
    document.addEventListener('keydown', function () { byPointer = false; }, true);
    document.addEventListener('click', function () {
      if (!byPointer) return;
      setTimeout(function () {
        var a = document.activeElement;
        if (a && (a.tagName === 'BUTTON' || (a.tagName === 'INPUT' && a.type === 'checkbox'))) a.blur();
      }, 0);
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stopLoop();
      else { checkDensity(); if (wantPlaying) startLoop(); }
    });

    if (window.ResizeObserver) new ResizeObserver(function () { applySize(true); }).observe(els.host);
    window.addEventListener('resize', function () { applySize(true); fitEquation(); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitEquation);

    // The system's setting can change during the visit. A still stays a still until Play is
    // pressed, but the notice must not go on saying that the system asks for less motion.
    if (reducedQuery) {
      var motionChanged = function () { if (!reducedMotion()) els.motionNote.hidden = true; };
      if (reducedQuery.addEventListener) reducedQuery.addEventListener('change', motionChanged);
      else if (reducedQuery.addListener) reducedQuery.addListener(motionChanged);
    }

    // A window dragged to a screen of another pixel density changes no CSS size, so nothing above
    // fires. Watch the density itself; this covers a paused plate, and the frame loop a running one.
    (function watchDensity() {
      if (!window.matchMedia) return;
      // The same question asked twice: older Safari knows only the second way of putting it.
      var d = window.devicePixelRatio || 1;
      var qs = [window.matchMedia('(resolution: ' + d + 'dppx)'), window.matchMedia('(-webkit-device-pixel-ratio: ' + d + ')')];
      function changed() {
        qs.forEach(function (mq) {
          if (mq.removeEventListener) mq.removeEventListener('change', changed); else if (mq.removeListener) mq.removeListener(changed);
        });
        checkDensity();
        watchDensity();
      }
      qs.forEach(function (mq) {
        if (mq.addEventListener) mq.addEventListener('change', changed); else if (mq.addListener) mq.addListener(changed);
      });
    })();
    // Not every browser reports that. Look again whenever the window comes back to the viewer,
    // and now and then while a paused plate is on show (a playing one looks at every frame).
    window.addEventListener('focus', checkDensity);
    window.addEventListener('pageshow', checkDensity);
    setInterval(function () { if (!playing && !document.hidden) checkDensity(); }, 2000);

    // The readout and the Play row ride along the bottom of the notes. Tell the style sheet how
    // tall they are, so that a control scrolled into view by the keyboard never hides behind them.
    function dockSize() { document.documentElement.style.setProperty('--dock', els.dock.offsetHeight + 'px'); }
    if (els.dock) {
      if (window.ResizeObserver) new ResizeObserver(dockSize).observe(els.dock);
      dockSize();
    }

    // Full screen, under its standard name or the older prefixed one. The button appears with the
    // first plate. A browser, or the frame this page is shown in, may refuse: then it goes away.
    var fsRequest = els.board.requestFullscreen || els.board.webkitRequestFullscreen;
    var fsExit = document.exitFullscreen || document.webkitExitFullscreen;
    var fullByKey = false;
    function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
    function noFull() { canFull = false; els.full.hidden = els.boardPlay.hidden = true; }
    canFull = !!((document.fullscreenEnabled || document.webkitFullscreenEnabled) && fsRequest && fsExit);
    els.full.addEventListener('click', function () {
      try {
        if (fsElement()) fsExit.call(document);
        else {
          fullByKey = !byPointer && document.activeElement === els.full;
          var p = fsRequest.call(els.board);
          if (p && p.then) p.then(null, noFull);
        }
      } catch (err) { noFull(); }
    });
    function fullChanged() {
      var on = !!fsElement();
      els.full.setAttribute('aria-label', on ? 'Leave full screen' : 'Fill the screen with the board');
      els.full.title = on ? 'Leave full screen' : 'Fill the screen';
      // Entered with the keyboard, the button would keep the focus and the space bar would leave
      // full screen again instead of pausing. Give the keys to the page; hand the focus back after.
      if (on && document.activeElement === els.full) els.full.blur();
      if (!on && fullByKey) {
        fullByKey = false;
        try { els.full.focus({ preventScroll: true }); } catch (e) { /* a courtesy */ }
      }
    }
    document.addEventListener('fullscreenchange', fullChanged);
    document.addEventListener('webkitfullscreenchange', fullChanged);
    els.boardPlay.addEventListener('click', togglePlay);
    els.folio.addEventListener('click', showContents);
  }

  /* ------------------------------------------------------------------ start */

  function restore(data) {
    if (!data || typeof data !== 'object') return;
    if (typeof data.plate === 'string') state.plate = data.plate;
    if (data.values && typeof data.values === 'object') {
      Object.keys(data.values).forEach(function (id) {
        // Values of plates this page has; what an older or a foreign page left behind is dropped.
        if (plates[id] && data.values[id] && typeof data.values[id] === 'object') state.values[id] = data.values[id];
      });
    }
  }

  /* KaTeX is the last script of the page, so that the plates never wait for it. It is "settled"
     once it has run, failed, or the document has finished loading without it. The first plate
     waits a moment for that, so that in the ordinary case the notes are typeset once and
     correctly; if KaTeX arrives later still, the notes are set again. */
  var katexSettled = false, katexWaiters = [];
  function settleKatex() {
    if (katexSettled) return;
    katexSettled = true;
    katexWaiters.splice(0).forEach(function (fn) { fn(); });
  }
  function retypeset() {
    mathCache = Object.create(null);
    mathCount = 0;
    if (current && els.blurb) typeset(current);
  }
  (function watchKatex() {
    var script = document.getElementById('katex-js');
    if (!script || window.katex) { settleKatex(); return; }
    script.addEventListener('load', function () {
      var late = katexSettled;
      settleKatex();
      if (late) retypeset();
    });
    script.addEventListener('error', settleKatex);
    document.addEventListener('DOMContentLoaded', settleKatex);  // by then every script has run or failed
    if (document.readyState === 'complete') settleKatex();
  })();

  function start(data) {
    if (started) return;
    started = true;
    restore(data);
    ['app', 'paper', 'folio', 'field', 'title', 'equation', 'blurb', 'hint', 'controls', 'readout', 'dock', 'toc', 'board', 'host', 'announce'].forEach(function (id) { els[id] = $(id); });
    els.equationBody = $('equation-body');
    els.eqno = $('eqno');
    els.play = $('btn-play');
    els.restart = $('btn-restart');
    els.prev = $('btn-prev');
    els.next = $('btn-next');
    els.full = $('btn-full');
    els.boardPlay = $('btn-board-play');
    els.message = $('board-message');
    els.messageText = $('board-message-text');
    els.messageRestart = $('board-message-restart');
    els.motionNote = $('motion-note');
    buildContents();
    wire();
    if (katexSettled) openFirst();
    else {
      katexWaiters.push(openFirst);
      setTimeout(settleKatex, 1200);  // waited long enough: open in plain text; a later arrival sets the notes again
    }
  }

  // Put the first plate up: the one the address names, else the one open before a reload, else plate 1.
  function openFirst() {
    if (!started) return;
    var ids = order();
    if (!ids.length) {
      els.messageRestart.hidden = true;  // there is nothing to restart
      els.folio.textContent = 'No plates';
      showMessage('No plates are loaded.');
      return;
    }
    if (opened) { if (!current) show(ids[0]); return; }
    opened = true;
    els.messageRestart.hidden = false;
    var live = document.querySelectorAll('[data-live]');
    for (var i = 0; i < live.length; i++) live[i].hidden = false;  // the parts that need a plate to act on
    var wanted = hashId();
    startId = plates[state.plate] ? state.plate : ids[0];
    show(plates[wanted] ? wanted : startId);
  }

  // Make the browser finish painting the board now (tests only): read one pixel back.
  var rasterPixel = new Uint8Array(4);
  function forceRaster() {
    try {
      var g = current && current.context === 'webgl' ? null : canvas.getContext('2d');
      if (g) g.getImageData(0, 0, 1, 1);
      else {
        var gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
        if (gl) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rasterPixel);
      }
      if (overlay) overlay.getContext('2d').getImageData(0, 0, 1, 1);
    } catch (e) { /* a context that cannot be read is simply not timed */ }
  }

  /* A small surface for tests and for poking at a plate from the console. */
  MM.dev = {
    errors: [],
    ids: order,
    current: function () { return current && current.id; },
    mounted: function () { return current && instance && !failed ? current.id : failed ? '!' + (current && current.id) : null; },
    def: function () { return current; },
    failed: function () { return failed; },
    time: function () { return time; },
    playing: function () { return playing; },
    stage: function () { return stage; },
    instance: function () { return instance; },
    scale: function () { return renderScale; },
    plainTex: plainTex,
    values: function () { return JSON.parse(JSON.stringify(values || {})); },
    params: function () {
      return ((current && current.params) || []).map(function (p) {
        return { key: p.key, type: typeOf(p), min: p.min, max: p.max, step: p.step, value: p.value, options: p.options ? p.options.map(function (o) { return o.value; }) : undefined };
      });
    },
    actions: function () { return ((current && current.actions) || []).map(function (a) { return a.key; }); },
    show: show,
    pause: function () { setPlaying(false); },
    play: function () { setPlaying(true); },
    restart: restart,
    setParam: function (key, value) { writeControl(key, value); userChange(key, values[key]); },
    plateSet: function () { return Object.keys((current && plateSet[current.id]) || {}); },
    action: userAction,
    // Run the plate forward by `seconds` at a fixed frame rate, with the real-time loop stopped.
    // With `raster` set, each frame is also forced through the rasteriser (one pixel is read back),
    // so the time includes the painting that a canvas otherwise puts off until the frame is shown.
    advance: function (seconds, fps, raster) {
      fps = fps || 60;
      setPlaying(false);
      var n = Math.max(0, Math.round(seconds * fps)), dt = 1 / fps, times = [], i, t0;
      for (i = 0; i < n && !failed && instance; i++) {
        t0 = performance.now();
        step(dt);
        if (raster) forceRaster();
        times.push(performance.now() - t0);
      }
      flushReadout(true);
      sayValues();
      var sorted = times.slice().sort(function (a, b) { return a - b; });
      var sum = 0;
      for (i = 0; i < times.length; i++) sum += times[i];
      var head = times.slice(0, Math.min(300, times.length)), tail = times.slice(Math.max(0, times.length - 300));
      function mean(a) { var s = 0; for (var k = 0; k < a.length; k++) s += a[k]; return a.length ? s / a.length : 0; }
      return {
        frames: times.length,
        meanMs: times.length ? sum / times.length : 0,
        p95Ms: sorted.length ? sorted[Math.floor(sorted.length * 0.95)] || sorted[sorted.length - 1] : 0,
        maxMs: sorted.length ? sorted[sorted.length - 1] : 0,
        headMeanMs: mean(head),
        tailMeanMs: mean(tail),
        failed: failed
      };
    },
    redraw: function (times) {
      for (var i = 0; i < (times || 1) && !failed && instance; i++) {
        try { instance.frame(time, 0); } catch (err) { fail(err); }
      }
    },
    // How much of the board has something on it: the board is cut into cells of `cell` CSS pixels
    // and a cell counts if any of its pixels differs from bare board. Unlike sample(), this does
    // not thin out fine lines on a large board. Returns { cells, lit, coverage }.
    cover: function (cell) {
      cell = cell || 8;
      if (!instance || failed || !canvas || !stage) return { cells: 0, lit: 0, coverage: 0 };
      try { instance.frame(time, 0); } catch (err) { fail(err); }
      var w = canvas.width, h = canvas.height;
      var c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      var g = c.getContext('2d', { willReadFrequently: true });
      var b = hexToRgb(PALETTE.board);
      g.fillStyle = PALETTE.board;
      g.fillRect(0, 0, w, h);
      g.drawImage(canvas, 0, 0, w, h);
      if (overlay) g.drawImage(overlay, 0, 0, w, h);
      var d = g.getImageData(0, 0, w, h).data;
      var size = Math.max(1, Math.round(cell * stage.dpr)), cols = Math.ceil(w / size), rows = Math.ceil(h / size);
      var seen = new Uint8Array(cols * rows), x, y, i, lit = 0;
      for (y = 0; y < h; y++) {
        for (x = 0; x < w; x++) {
          i = (y * w + x) * 4;
          if (Math.abs(d[i] - b[0]) > 20 || Math.abs(d[i + 1] - b[1]) > 20 || Math.abs(d[i + 2] - b[2]) > 20) seen[Math.floor(y / size) * cols + Math.floor(x / size)] = 1;
        }
      }
      for (i = 0; i < seen.length; i++) lit += seen[i];
      return { cells: seen.length, lit: lit, coverage: seen.length ? lit / seen.length : 0 };
    },
    // A small RGBA copy of what is on the board right now (main canvas plus overlay).
    sample: function (w, h) {
      w = w || 96;
      h = h || 60;
      var c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      var g = c.getContext('2d', { willReadFrequently: true });
      g.fillStyle = PALETTE.board;
      g.fillRect(0, 0, w, h);
      if (instance && !failed && canvas) {
        try { instance.frame(time, 0); } catch (err) { fail(err); }
        g.drawImage(canvas, 0, 0, w, h);
        if (overlay) g.drawImage(overlay, 0, 0, w, h);
      }
      return Array.prototype.slice.call(g.getImageData(0, 0, w, h).data);
    }
  };

  /* Keep the open plate and its control values across a reload of the page (a new version of this
     page reloads it for everyone who has it open). */
  var hot = window.claude && window.claude.hot;
  try { if (hot && typeof hot.snapshot === 'function') hot.snapshot(function () { return state; }); } catch (e) { /* optional */ }

  var booted = false;
  function boot() {
    if (booted) return;
    booted = true;
    if (hot && typeof hot.ready === 'function') {
      try { hot.ready(function (data) { start(data || {}); }); } catch (e) { start({}); }
      setTimeout(function () { start({}); }, 2000);  // never leave the page empty if the callback is lost
    } else {
      start((hot && hot.data) || {});
    }
  }

  // A plate script that fails to load, or runs and registers nothing, must not leave the page
  // waiting for whatever follows it. Count the plate scripts as they finish, however they finish;
  // and if one of them never answers, start after a while with the plates there are.
  (function watchPlates() {
    var scripts = document.querySelectorAll('script[src*="plates/"]'), left = scripts.length, i;
    function done() { if (--left <= 0) boot(); }
    for (i = 0; i < scripts.length; i++) {
      scripts[i].addEventListener('load', done);
      scripts[i].addEventListener('error', done);
    }
    setTimeout(function () { if (registered.length || left <= 0) boot(); }, 4000);
  })();

  // The plate scripts are deferred and run after this one, so wait until the document has been
  // parsed and every deferred script has run. (While deferred scripts run, readyState is already
  // "interactive", so that alone does not mean the plates are registered.)
  if (document.readyState === 'complete') boot();
  else {
    document.addEventListener('DOMContentLoaded', boot);
    window.addEventListener('load', boot);
  }
})();
