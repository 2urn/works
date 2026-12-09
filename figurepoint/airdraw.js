/* Surface · Airdraw: draw in the air, the drawing is the score (Dimitry, 9 Dec 2026, 07:52: "2-3" — fold the
   air-drawing instrument into the Astra player AND read the drawing in new ways; then "Both, sharing one module",
   pen down by "Pinch", readers "Radial sweep, Several playheads, Strokes push particles, Classic left-to-right").

   Sparked by a reel (stereo.drift: hand-drawn scribbles into sound, y = pitch, x = time, after Tala Schlossberg's
   play_music_theory). The idea is older: Xenakis's UPIC (1977) read drawings as sound; graphic scores before it.

   One module, two hosts: a Surface tool (webcam or phone camera, MediaPipe hands, or a finger on the glass) and
   Point Player (the Astra), which can feed its own tracked points in through feed().

     var A = SurfaceAirdraw.create({ preset: 'Reel' });   // audio: optional AudioContext, out: optional node
     A.input.pointer(el);                  // a finger or the mouse draws on el
     A.input.hands({ video, mirror:true }); // MediaPipe hands; a pinch puts the pen down (.ready is a Promise)
     A.input.hands({ source: canvas });    // or a canvas the host repaints; call .frame() after each new picture
     A.input.feed([{ id, x, y, down }], src); // any tracker: x, y in 0..1 of the stage, down = pen on; src keeps
                                           // two inputs apart (a pen missing from one list lifts only that input's)
     A.start();                            // from a tap: wakes the sound
     A.tick(dt); A.draw(ctx, w, h);        // each frame (or A.run(canvas, { under }) does the loop for you)
     A.preset('Clock'); A.set({ period: 6 }); A.get(); A.presets(); A.readers
     A.clear(); A.undo(); A.seed('Scribble'); A.save() -> json; A.load(json)
     A.scene() -> {strokes, heads, touches, fx, parts, cursors}: for a host that draws it itself (in 3D);
     A.aspect(w / h) when nothing calls draw(). A point may carry z (metres): feed({.., z}) or hands({depthAt(x, y)}).
     A.on('note', fn) // {x, y, midi, pan, kind:'on'|'off'|'pluck'}; A.on('pen', fn) // cursors

   The four readers (what turns ink into notes):
     scan    one line sweeps left to right; x is time, y is pitch (the reel)
     radial  a clock hand turns round the centre; angle is time, distance from the centre is pitch
     heads   several lines at their own speeds and directions (phasing)
     swarm   particles drift; strokes are channels that steer them (as Current's patterns do);
             a particle sounds as it falls into a channel; pitch from its height, pan from its x
   Plain script, window.SurfaceAirdraw. No dependencies; MediaPipe Tasks Vision (Apache-2.0) is imported only when
   hands() is called: from vendor/mediapipe beside this file when that copy is there (bundle, wasm and hand model, so
   it runs offline), otherwise from jsDelivr (pinned) with Google's model; `mediapipe` and `model` override both. */
(function () {
  "use strict";
  if (window.SurfaceAirdraw) return;

  /* the tracker comes from a copy beside this file first (vendor/mediapipe: the bundle, its wasm and the hand model,
     so a venue with no internet still tracks hands), then from the network if that copy is missing */
  var HERE = (document.currentScript && document.currentScript.src) || "";
  var MP_LOCAL = HERE ? HERE.replace(/[^/]*$/, "") + "vendor/mediapipe" : "";
  var MP_BASE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21";
  var MP_MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

  var SCALES = {
    "Pentatonic": [0, 2, 4, 7, 9],
    "Minor pentatonic": [0, 3, 5, 7, 10],
    "Lydian": [0, 2, 4, 6, 7, 9, 11],
    "Dorian": [0, 2, 3, 5, 7, 9, 10],
    "Hijaz": [0, 1, 4, 5, 7, 8, 10],
    "Whole tone": [0, 2, 4, 6, 8, 10],
    "Chromatic": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    "Glide": null                       // no scale: pitch follows the ink smoothly
  };
  var INK = ["#9be84f", "#ff3fd0", "#33d6ff", "#ffd23f", "#ff7a3d", "#b58cff"];

  var DEF = {
    reader: "scan",     // scan | radial | heads | swarm
    period: 4,          // seconds for one sweep / one turn
    heads: [{ axis: "x", period: 1, dir: 1, phase: 0 }],   // heads reader: period is a multiple of `period`
    mode: "sustain",    // sustain (a voice per crossing, gliding) | pluck (a note as a crossing appears)
    scale: "Pentatonic", root: 48, range: 3,   // root MIDI note, range in octaves bottom to top
    timbre: "glass",    // glass | reed | saw | bell
    bright: 0.55, decay: 0.9, glide: 0.04, echo: 0.25, level: 0.7,
    inward: "high",     // radial: the centre is high or low
    particles: 140, follow: 0.6, gravity: 0, drift: 0.35,   // swarm
    ink: 0,             // seconds a stroke lasts (0: for ever)
    width: 1, smooth: 0.45, voices: 12
  };

  var PRESETS = {
    "Reel":        { reader: "scan", period: 4, mode: "sustain", scale: "Pentatonic", timbre: "glass", echo: 0.2 },
    "Slow tide":   { reader: "scan", period: 12, mode: "sustain", scale: "Lydian", timbre: "reed", bright: 0.35, echo: 0.45, glide: 0.12 },
    "Theremin":    { reader: "scan", period: 6, mode: "sustain", scale: "Glide", timbre: "glass", glide: 0.2, echo: 0.3 },
    "Clock":       { reader: "radial", period: 6, mode: "pluck", scale: "Minor pentatonic", timbre: "bell", inward: "high", decay: 1.4, echo: 0.35 },
    "Orbit":       { reader: "radial", period: 10, mode: "sustain", scale: "Dorian", timbre: "reed", inward: "low", echo: 0.3 },
    "Phase three": { reader: "heads", period: 4, mode: "pluck", scale: "Pentatonic", timbre: "bell", decay: 1.1, echo: 0.3,
                     heads: [{ axis: "x", period: 1, dir: 1 }, { axis: "x", period: 1.125, dir: 1 }, { axis: "x", period: 1.5, dir: -1 }] },
    "Crossfire":   { reader: "heads", period: 5, mode: "pluck", scale: "Hijaz", timbre: "saw", decay: 0.6, echo: 0.2,
                     heads: [{ axis: "x", period: 1, dir: 1 }, { axis: "y", period: 1.33, dir: 1 }, { axis: "x", period: 0.75, dir: -1, phase: 0.5 }] },
    "Shoal":       { reader: "swarm", particles: 140, follow: 0.7, gravity: 0, drift: 0.35, timbre: "bell", scale: "Pentatonic", decay: 1.2, echo: 0.35, mode: "pluck" },
    "Rain":        { reader: "swarm", particles: 90, follow: 0.35, gravity: 0.5, drift: 0.12, timbre: "glass", scale: "Lydian", decay: 1.6, echo: 0.45, mode: "pluck" }
  };

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  function create(opts) {
    opts = opts || {};
    var P = {}, cur = opts.preset || "Reel", fns = {};
    var strokes = [], nextId = 1, live = {}, cursors = {};
    var aspect = 1, clock = 0, hash = null;
    var touches = [], fx = [], parts = [];
    var handApi = null, AC = opts.audio || null, OUT = opts.out || null, bus = null, voices = {}, nVoices = 0, rate = [];

    function emit(n, d) { (fns[n] || []).forEach(function (f) { try { f(d); } catch (e) {} }); }
    function applyPreset(name) {
      var src = PRESETS[name] || {};
      P = JSON.parse(JSON.stringify(DEF));
      Object.keys(src).forEach(function (k) { P[k] = JSON.parse(JSON.stringify(src[k])); });
      cur = name; releaseAll(); parts = []; if (bus) tone();
    }

    /* ---------- ink ---------- */
    /* a point is [x, y] or [x, y, z]: z (metres, from a depth camera) rides along for hosts that draw in 3D */
    function pt3(x, y, z) { return z == null ? [x, y] : [x, y, z]; }
    function begin(key, x, y, z) {
      var s = { id: nextId++, c: (strokes.length) % INK.length, pts: [pt3(x, y, z)], born: clock, sx: x, sy: y, sz: z };
      strokes.push(s); live[key] = s; hash = null; return s;
    }
    function extend(key, x, y, z) {
      var s = live[key]; if (!s) return;
      var k = clamp(P.smooth, 0, 0.92);
      s.sx = s.sx * k + x * (1 - k); s.sy = s.sy * k + y * (1 - k);
      if (z != null) s.sz = s.sz == null ? z : s.sz * k + z * (1 - k);
      var l = s.pts[s.pts.length - 1];
      if (Math.hypot((s.sx - l[0]) * aspect, s.sy - l[1]) > 0.006) { s.pts.push(pt3(s.sx, s.sy, s.sz)); hash = null; }
    }
    function end(key) {
      var s = live[key]; delete live[key];
      if (s && s.pts.length < 2) { strokes.splice(strokes.indexOf(s), 1); hash = null; }
    }

    /* the pen, from any input: {id, x, y, down} */
    function feed(list, src) {   // src: which input this is ("hands", "demo"...): only its own missing pens are lifted
      var seen = {}, pre = "f" + (src || "") + ":";
      (list || []).forEach(function (p) {
        var key = pre + p.id; seen[key] = 1;
        cursors[key] = { x: p.x, y: p.y, z: p.z, down: !!p.down };
        if (p.down && !live[key]) begin(key, p.x, p.y, p.z);
        else if (p.down) extend(key, p.x, p.y, p.z);
        else if (live[key]) end(key);
      });
      Object.keys(cursors).forEach(function (k) { if (k.indexOf(pre) === 0 && !seen[k]) { delete cursors[k]; if (live[k]) end(k); } });
      emit("pen", cursors);
    }

    function pointer(el) {
      function pos(e) { var r = el.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; }
      el.style.touchAction = "none";
      el.addEventListener("pointerdown", function (e) {
        if (e.button > 0) return; var p = pos(e), k = "p" + e.pointerId;
        try { el.setPointerCapture(e.pointerId); } catch (_) {}
        cursors[k] = { x: p[0], y: p[1], down: true }; begin(k, p[0], p[1]); start();
      });
      el.addEventListener("pointermove", function (e) {
        var k = "p" + e.pointerId, p = pos(e);
        if (live[k]) { cursors[k] = { x: p[0], y: p[1], down: true }; extend(k, p[0], p[1]); }
      });
      function up(e) { var k = "p" + e.pointerId; delete cursors[k]; end(k); }
      el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    }

    /* MediaPipe hands: thumb tip (4) to index tip (8), measured against the palm (0 to 9); a pinch puts the pen down */
    function hands(o) {
      o = o || {};
      var video = o.video, mirror = o.mirror !== false, det = null, last = -1, pinch = {};
      var api = { stop: function () { det = null; }, ok: false };
      function load(base, model) {
        return import(base + "/vision_bundle.mjs").then(function (V) {
          return V.FilesetResolver.forVisionTasks(base + "/wasm").then(function (fs) {
            return V.HandLandmarker.createFromOptions(fs, {
              baseOptions: { modelAssetPath: model, delegate: "GPU" },
              runningMode: "VIDEO", numHands: o.numHands || 2
            });
          });
        });
      }
      var first = o.mediapipe ? load(o.mediapipe, o.model || MP_MODEL)
        : MP_LOCAL ? load(MP_LOCAL, o.model || MP_LOCAL + "/hand_landmarker.task").then(function (d) { api.from = "local"; return d; })
        : Promise.reject(new Error("no local copy"));
      api.ready = first.catch(function () { api.from = "network"; return load(MP_BASE, o.model || MP_MODEL); })
        .then(function (d) { det = d; api.ok = true; return api; });
      var src = o.source || null, fresh = false;       // source: a canvas the host repaints (Point Player's Astra colour)
      api.frame = function () { fresh = true; };
      api.step = function () {
        if (!det) return;
        var img;
        if (src) { if (!fresh) return; fresh = false; img = src; }
        else { if (!video || video.readyState < 2 || video.currentTime === last) return; last = video.currentTime; img = video; }
        var r = det.detectForVideo(img, performance.now()), out = [];
        (r.landmarks || []).forEach(function (L, i) {
          var side = (r.handedness && r.handedness[i] && r.handedness[i][0] && r.handedness[i][0].categoryName) || ("h" + i);
          var palm = Math.hypot(L[0].x - L[9].x, L[0].y - L[9].y) || 0.1;
          var d = Math.hypot(L[4].x - L[8].x, L[4].y - L[8].y) / palm;
          var was = !!pinch[side];
          pinch[side] = was ? d < 0.5 : d < 0.32;            // hysteresis: harder to start than to keep
          var x = (L[4].x + L[8].x) / 2, y = (L[4].y + L[8].y) / 2, z = null;
          if (o.depthAt) {   // the nearer fingertip: the gap between them can show the wall behind
            var za = o.depthAt(L[4].x, L[4].y), zb = o.depthAt(L[8].x, L[8].y);
            z = za && zb ? Math.min(za, zb) : (za || zb || null);
          }
          out.push({ id: side, x: mirror ? 1 - x : x, y: y, z: z, down: pinch[side] });
        });
        feed(out, "hands");
      };
      handApi = api;
      return api;
    }

    /* ---------- geometry ---------- */
    function pitchMidi(t) {
      t = clamp(t, 0, 1);
      var semis = t * P.range * 12, sc = SCALES[P.scale];
      if (!sc) return P.root + semis;
      var oct = Math.floor(semis / 12), within = semis - oct * 12, best = sc[0], bd = 99;
      for (var i = 0; i <= sc.length; i++) {
        var v = i < sc.length ? sc[i] : 12, dd = Math.abs(v - within);
        if (dd < bd) { bd = dd; best = v; }
      }
      return P.root + oct * 12 + best;
    }
    function isLive(s) { for (var k in live) if (live[k] === s) return true; return false; }
    function alive(s) { return !P.ink || clock - s.born < P.ink || isLive(s); }

    function lerpZ(p, q, t) { return p[2] == null || q[2] == null ? (p[2] == null ? q[2] : p[2]) : p[2] + (q[2] - p[2]) * t; }
    /* crossings of a straight head: axis 'x' = a vertical line at x = u (pitch from y), 'y' = horizontal at y = u */
    function lineHits(axis, u, tag, out) {
      var a = axis === "x" ? 0 : 1, b = 1 - a;
      strokes.forEach(function (s) {
        if (!alive(s)) return;
        var found = [];
        for (var i = 1; i < s.pts.length; i++) {
          var p = s.pts[i - 1], q = s.pts[i];
          if ((p[a] - u) * (q[a] - u) > 0 || p[a] === q[a]) continue;
          var t = (u - p[a]) / (q[a] - p[a]), v = p[b] + (q[b] - p[b]) * t;
          var pt = [0, 0, lerpZ(p, q, t)]; pt[a] = u; pt[b] = v; found.push(pt);
        }
        found.sort(function (m, n) { return m[b] - n[b]; });
        found.forEach(function (pt, k) {
          var pt01 = axis === "x" ? 1 - pt[1] : pt[0];        // up is high; for a horizontal head, right is high
          out.push({ key: tag + ":" + s.id + ":" + k, x: pt[0], y: pt[1], z: pt[2], t: pt01, c: s.c, pan: (pt[0] - 0.5) * 1.4 });
        });
      });
    }
    function radialHits(theta, out) {
      var cx = 0.5 * aspect, cy = 0.5, dx = Math.cos(theta), dy = Math.sin(theta);
      var rmax = Math.hypot(0.5 * aspect, 0.5);
      strokes.forEach(function (s) {
        if (!alive(s)) return;
        var found = [];
        for (var i = 1; i < s.pts.length; i++) {
          var px = s.pts[i - 1][0] * aspect - cx, py = s.pts[i - 1][1] - cy;
          var qx = s.pts[i][0] * aspect - cx, qy = s.pts[i][1] - cy;
          var ex = qx - px, ey = qy - py, den = dx * ey - dy * ex;
          if (Math.abs(den) < 1e-9) continue;
          var r = (px * ey - py * ex) / den, u = (px * dy - py * dx) / den;
          if (r > 0 && u >= 0 && u <= 1) found.push([r, lerpZ(s.pts[i - 1], s.pts[i], u)]);
        }
        found.sort(function (m, n) { return m[0] - n[0]; });
        found.forEach(function (rz, k) {
          var r = rz[0], t = r / rmax; if (P.inward === "high") t = 1 - t;
          var x = (cx + dx * r) / aspect, y = cy + dy * r;
          out.push({ key: "r:" + s.id + ":" + k, x: x, y: y, z: rz[1], t: t, c: s.c, pan: dx * 0.8 });
        });
      });
    }

    /* segments in a grid, for the swarm */
    function buildHash() {
      var cell = 0.06, map = {};
      strokes.forEach(function (s) {
        if (!alive(s)) return;
        for (var i = 1; i < s.pts.length; i++) {
          var a = s.pts[i - 1], b = s.pts[i];
          var x0 = Math.floor(Math.min(a[0], b[0]) * aspect / cell), x1 = Math.floor(Math.max(a[0], b[0]) * aspect / cell);
          var y0 = Math.floor(Math.min(a[1], b[1]) / cell), y1 = Math.floor(Math.max(a[1], b[1]) / cell);
          for (var gx = x0; gx <= x1; gx++) for (var gy = y0; gy <= y1; gy++) (map[gx + "," + gy] = map[gx + "," + gy] || []).push([a, b, s]);
        }
      });
      hash = { cell: cell, map: map };
    }
    function nearest(x, y) {
      if (!hash) buildHash();
      var c = hash.cell, gx = Math.floor(x * aspect / c), gy = Math.floor(y / c), best = null, bd = 1e9;
      for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) {
        var L = hash.map[(gx + i) + "," + (gy + j)]; if (!L) continue;
        for (var k = 0; k < L.length; k++) {
          var a = L[k][0], b = L[k][1];
          var ax = a[0] * aspect, ay = a[1], bx = b[0] * aspect, by = b[1], px = x * aspect, py = y;
          var ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey || 1e-9;
          var t = clamp(((px - ax) * ex + (py - ay) * ey) / l2, 0, 1);
          var nx = ax + ex * t, ny = ay + ey * t, d = Math.hypot(px - nx, py - ny);
          if (d < bd) { bd = d; var l = Math.sqrt(l2); best = { d: d, nx: nx / aspect, ny: ny, nz: lerpZ(a, b, t), tx: ex / l, ty: ey / l, s: L[k][2] }; }
        }
      }
      return best;
    }
    function swarm(dt, out) {
      var n = Math.round(P.particles);
      while (parts.length < n) parts.push({ x: Math.random(), y: Math.random(), vx: 0, vy: 0, inside: false, cool: 0 });
      if (parts.length > n) parts.length = n;
      var R = 0.05, hit = R * 0.35;
      parts.forEach(function (p) {
        var ang = Math.sin(p.x * 5.1 + clock * 0.21) * 2.2 + Math.cos(p.y * 4.3 - clock * 0.17) * 2.2;
        var ax = Math.cos(ang) * P.drift * 0.12, ay = Math.sin(ang) * P.drift * 0.12 + P.gravity * 0.25;
        var nb = nearest(p.x, p.y);
        if (nb && nb.d < R) {
          var w = 1 - nb.d / R, dir = (p.vx * aspect * nb.tx + p.vy * nb.ty) >= 0 ? 1 : -1;
          ax += nb.tx / aspect * dir * P.follow * 0.5 * w;
          ay += nb.ty * dir * P.follow * 0.5 * w;
          ax += (nb.nx - p.x) * 2.5 * P.follow * w; ay += (nb.ny - p.y) * 2.5 * P.follow * w;
        }
        p.vx = (p.vx + ax * dt) * Math.pow(0.35, dt); p.vy = (p.vy + ay * dt) * Math.pow(0.35, dt);
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.x < 0) p.x += 1; if (p.x > 1) p.x -= 1;
        if (p.y > 1) { p.y -= 1; p.inside = false; } if (p.y < 0) p.y += 1;
        p.cool -= dt;
        var inside = !!(nb && nb.d < hit);
        if (inside && !p.inside && p.cool <= 0) {
          p.cool = 0.6;
          out.push({ key: "s:" + Math.random(), x: nb.nx, y: nb.ny, z: nb.nz, t: 1 - nb.ny, c: nb.s.c, pan: (nb.nx - 0.5) * 1.6, once: true });
        }
        p.inside = inside;
      });
    }

    /* ---------- sound ---------- */
    function ensure() {
      if (!AC) { var C = window.AudioContext || window.webkitAudioContext; if (!C) return null; AC = new C(); }
      if (!bus) {
        bus = AC.createGain(); var comp = AC.createDynamicsCompressor(), dly = AC.createDelay(2), fb = AC.createGain(), wet = AC.createGain(), lp = AC.createBiquadFilter();
        comp.threshold.value = -16; comp.ratio.value = 4; lp.type = "lowpass"; lp.frequency.value = 3200;
        bus.connect(comp); bus.connect(dly); dly.connect(lp); lp.connect(fb); fb.connect(dly); dly.connect(wet); wet.connect(comp);
        comp.connect(OUT || AC.destination);
        bus._d = dly; bus._fb = fb; bus._wet = wet; tone();
      }
      return AC;
    }
    function tone() {
      if (!bus) return; var t = AC.currentTime;
      bus.gain.setTargetAtTime(P.level * 0.5, t, 0.05);
      bus._d.delayTime.setTargetAtTime(clamp(P.period / 8, 0.12, 0.9), t, 0.1);
      bus._fb.gain.setTargetAtTime(clamp(P.echo * 0.8, 0, 0.75), t, 0.05);
      bus._wet.gain.setTargetAtTime(P.echo, t, 0.05);
    }
    function start() { var c = ensure(); if (c && c.state !== "running") c.resume(); return c; }

    function voice(f, pan, pluck) {
      var t = AC.currentTime, g = AC.createGain(), lp = AC.createBiquadFilter(), pn = AC.createStereoPanner ? AC.createStereoPanner() : null;
      var o1 = AC.createOscillator(), o2 = AC.createOscillator(), g2 = AC.createGain(), mod = null;
      var tb = P.timbre;
      o1.type = tb === "saw" ? "sawtooth" : tb === "reed" ? "triangle" : "sine";
      o2.type = tb === "saw" ? "sawtooth" : tb === "reed" ? "square" : "sine";
      o2.detune.value = tb === "glass" ? 1200 : 7;
      g2.gain.value = tb === "glass" ? 0.18 : tb === "reed" ? 0.12 : 0.5;
      o1.frequency.value = f; o2.frequency.value = f;
      if (tb === "bell") {                                    // two-operator FM, the ratio a bell likes
        mod = AC.createOscillator(); var mg = AC.createGain();
        mod.frequency.value = f * 3.5; mg.gain.setValueAtTime(f * 2.2, t); mg.gain.exponentialRampToValueAtTime(f * 0.05 + 1, t + P.decay);
        mod.connect(mg); mg.connect(o1.frequency); g2.gain.value = 0;
      }
      lp.type = "lowpass"; lp.frequency.value = clamp(f * (1.5 + P.bright * 10), 200, 16000); lp.Q.value = 0.7;
      o1.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g);
      if (pn) { pn.pan.value = clamp(pan, -1, 1); g.connect(pn); pn.connect(bus); } else g.connect(bus);
      var peak = 0.22;
      g.gain.setValueAtTime(0.0001, t);
      if (pluck) { g.gain.exponentialRampToValueAtTime(peak, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + P.decay); }
      else g.gain.exponentialRampToValueAtTime(peak * 0.7, t + 0.06);
      [o1, o2, mod].forEach(function (o) { if (o) o.start(t); });
      var v = {
        born: t, f: f,
        glide: function (nf, np) {
          var n = AC.currentTime;
          o1.frequency.setTargetAtTime(nf, n, P.glide); o2.frequency.setTargetAtTime(nf, n, P.glide);
          if (mod) mod.frequency.setTargetAtTime(nf * 3.5, n, P.glide);
          lp.frequency.setTargetAtTime(clamp(nf * (1.5 + P.bright * 10), 200, 16000), n, 0.05);
          if (pn) pn.pan.setTargetAtTime(clamp(np, -1, 1), n, 0.05);
        },
        stop: function (rel) {
          var n = AC.currentTime; rel = rel || 0.35;
          g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(Math.max(g.gain.value, 0.0001), n);
          g.gain.exponentialRampToValueAtTime(0.0001, n + rel);
          [o1, o2, mod].forEach(function (o) { if (o) try { o.stop(n + rel + 0.05); } catch (e) {} });
        }
      };
      if (pluck) { [o1, o2, mod].forEach(function (o) { if (o) o.stop(t + P.decay + 0.05); }); o1.onended = function () { try { g.disconnect(); } catch (e) {} }; }
      else o1.onended = function () { try { g.disconnect(); } catch (e) {} };
      return v;
    }
    function releaseAll() { Object.keys(voices).forEach(function (k) { voices[k].stop(0.2); }); voices = {}; nVoices = 0; }

    function sound(list) {
      var ready = AC && bus && AC.state === "running";
      var now = clock, seen = {};
      rate = rate.filter(function (r) { return now - r < 1; });
      list.forEach(function (h) {
        var m = pitchMidi(h.t), f = mtof(m);
        var pluck = h.once || P.mode === "pluck";
        if (pluck) {
          if (h.once || !voices[h.key]) {
            if (!h.once) voices[h.key] = { stop: function () {}, glide: function () {}, mark: 1 };
            fx.push({ x: h.x, y: h.y, z: h.z, c: h.c, life: 1 });
            if (rate.length < 24) { rate.push(now); if (ready) voice(f, h.pan, true); emit("note", { x: h.x, y: h.y, midi: m, pan: h.pan, kind: "pluck" }); }
          }
          seen[h.key] = 1; return;
        }
        seen[h.key] = 1;
        if (voices[h.key]) { voices[h.key].glide(f, h.pan); return; }
        if (nVoices >= P.voices) return;
        voices[h.key] = ready ? voice(f, h.pan, false) : { stop: function () {}, glide: function () {} };
        nVoices++; emit("note", { x: h.x, y: h.y, midi: m, pan: h.pan, kind: "on" });
      });
      Object.keys(voices).forEach(function (k) {
        if (seen[k]) return;
        var v = voices[k]; delete voices[k];
        if (!v.mark) { v.stop(); nVoices--; emit("note", { kind: "off" }); }
      });
    }

    /* ---------- the clock ---------- */
    var heads = [];
    function tick(dt) {
      dt = clamp(dt || 1 / 60, 0, 0.1); clock += dt;
      if (handApi) try { handApi.step(); } catch (e) {}
      if (P.ink) {
        var before = strokes.length;
        strokes = strokes.filter(function (s) { return alive(s); });
        if (strokes.length !== before) hash = null;
      }
      var out = []; heads = [];
      if (P.reader === "scan") {
        var u = (clock / P.period) % 1; heads.push({ axis: "x", u: u }); lineHits("x", u, "h0", out);
      } else if (P.reader === "heads") {
        (P.heads || []).forEach(function (h, i) {
          var per = P.period * (h.period || 1), u = ((clock / per) + (h.phase || 0)) % 1;
          if (h.dir < 0) u = 1 - u;
          heads.push({ axis: h.axis, u: u }); lineHits(h.axis, u, "h" + i, out);
        });
      } else if (P.reader === "radial") {
        var th = (clock / P.period) % 1 * Math.PI * 2 - Math.PI / 2;
        heads.push({ theta: th }); radialHits(th, out);
      } else if (P.reader === "swarm") swarm(dt, out);
      touches = out.filter(function (h) { return !h.once; });
      sound(out);
      fx.forEach(function (f) { f.life -= dt / 0.7; }); fx = fx.filter(function (f) { return f.life > 0; });
    }

    /* ---------- drawing ---------- */
    function draw(ctx, w, h, o) {
      o = o || {}; aspect = w / h;
      var dpr = o.dpr || 1, lw = Math.max(2, Math.min(w, h) * 0.006) * P.width;
      ctx.save(); ctx.lineCap = "round"; ctx.lineJoin = "round";
      strokes.forEach(function (s) {
        if (s.pts.length < 2) return;
        var a = P.ink ? clamp(1 - (clock - s.born) / P.ink, 0, 1) : 1;
        if (isLive(s)) a = 1;
        ctx.beginPath(); ctx.moveTo(s.pts[0][0] * w, s.pts[0][1] * h);
        for (var i = 1; i < s.pts.length; i++) ctx.lineTo(s.pts[i][0] * w, s.pts[i][1] * h);
        ctx.strokeStyle = INK[s.c]; ctx.globalAlpha = 0.22 * a; ctx.lineWidth = lw * 3.2; ctx.stroke();
        ctx.globalAlpha = a; ctx.lineWidth = lw; ctx.stroke();
      });
      ctx.globalAlpha = 1;
      var accent = o.head || "#ff3fd0";
      heads.forEach(function (hd) {
        ctx.strokeStyle = accent; ctx.globalAlpha = 0.85; ctx.lineWidth = Math.max(1.5, lw * 0.45);
        ctx.beginPath();
        if (hd.theta !== undefined) {
          var cx = w / 2, cy = h / 2, R = Math.hypot(w, h) / 2;
          ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(hd.theta) * R, cy + Math.sin(hd.theta) * R);
        } else if (hd.axis === "x") { ctx.moveTo(hd.u * w, 0); ctx.lineTo(hd.u * w, h); }
        else { ctx.moveTo(0, hd.u * h); ctx.lineTo(w, hd.u * h); }
        ctx.stroke();
      });
      ctx.globalAlpha = 1;
      if (P.reader === "swarm") {
        ctx.fillStyle = o.particle || "rgba(255,255,255,.8)";
        parts.forEach(function (p) { ctx.fillRect(p.x * w - dpr, p.y * h - dpr, 2 * dpr, 2 * dpr); });
      }
      touches.forEach(function (t) {
        ctx.beginPath(); ctx.fillStyle = accent; ctx.shadowColor = accent; ctx.shadowBlur = lw * 3;
        ctx.arc(t.x * w, t.y * h, lw * 1.6, 0, Math.PI * 2); ctx.fill();
      });
      ctx.shadowBlur = 0;
      fx.forEach(function (f) {
        ctx.beginPath(); ctx.strokeStyle = INK[f.c]; ctx.globalAlpha = f.life; ctx.lineWidth = Math.max(1.5, lw * 0.5);
        ctx.arc(f.x * w, f.y * h, lw * (1.5 + (1 - f.life) * 6), 0, Math.PI * 2); ctx.stroke();
      });
      ctx.globalAlpha = 1;
      Object.keys(cursors).forEach(function (k) {
        var c = cursors[k]; ctx.beginPath(); ctx.lineWidth = 2 * dpr; ctx.strokeStyle = "#fff";
        ctx.arc(c.x * w, c.y * h, lw * 2.2, 0, Math.PI * 2); ctx.stroke();
        if (c.down) { ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(c.x * w, c.y * h, lw * 0.9, 0, Math.PI * 2); ctx.fill(); }
      });
      ctx.restore();
    }

    /* a loop for hosts that just want it running */
    function run(canvas, ro) {
      ro = ro || {}; var ctx = canvas.getContext("2d"), last = performance.now(), on = true;
      function frame(now) {
        if (!on) return;
        var dpr = Math.min(window.devicePixelRatio || 1, 2), W = Math.round(canvas.clientWidth * dpr), H = Math.round(canvas.clientHeight * dpr);
        if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
        tick((now - last) / 1000); last = now;
        ctx.clearRect(0, 0, W, H);
        if (ro.under) ro.under(ctx, W, H);
        draw(ctx, W, H, { dpr: dpr, head: ro.head, particle: ro.particle });
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
      return { stop: function () { on = false; } };
    }

    /* demo ink, so the stage plays before anyone draws */
    function seed(name) {
      clear(); var S = [];
      function curve(fn, n) { var pts = []; for (var i = 0; i <= n; i++) pts.push(fn(i / n)); S.push(pts); }
      if (name === "Spiral") {
        curve(function (t) { var a = t * Math.PI * 6, r = 0.05 + t * 0.38; return [0.5 + Math.cos(a) * r / aspect, 0.5 + Math.sin(a) * r]; }, 220);
      } else if (name === "Waves") {
        [0.3, 0.5, 0.7].forEach(function (y0, k) { curve(function (t) { return [0.06 + t * 0.88, y0 + Math.sin(t * Math.PI * (3 + k)) * 0.08]; }, 120); });
      } else {   /* Scribble: a hooked stem, a loop and two little flicks, like the reel */
        curve(function (t) { return [0.28 + Math.sin(t * 2.4) * 0.02, 0.2 + t * 0.62]; }, 60);
        curve(function (t) { var a = Math.PI * (1 + t * 1.1); return [0.42 + Math.cos(a) * 0.16 / aspect, 0.62 + Math.sin(a) * 0.2]; }, 80);
        curve(function (t) { return [0.6 + t * 0.25, 0.3 + Math.sin(t * Math.PI * 2) * 0.1 + t * 0.2]; }, 80);
        curve(function (t) { var a = t * Math.PI * 2; return [0.74 + Math.cos(a) * 0.045 / aspect, 0.16 + Math.sin(a) * 0.035]; }, 50);
      }
      S.forEach(function (pts) { strokes.push({ id: nextId++, c: strokes.length % INK.length, pts: pts, born: clock }); });
      hash = null;
    }
    function clear() { strokes = []; live = {}; hash = null; releaseAll(); }
    function undo() { strokes.pop(); hash = null; }

    applyPreset(PRESETS[cur] ? cur : "Reel");

    return {
      input: { pointer: pointer, hands: hands, feed: feed },
      start: start, tick: tick, draw: draw, run: run, seed: seed, clear: clear, undo: undo,
      preset: function (n) { if (n === undefined) return cur; applyPreset(n); },
      presets: function () { return Object.keys(PRESETS); },
      set: function (o) { Object.keys(o).forEach(function (k) { P[k] = o[k]; }); if (o.reader || o.mode || o.timbre) releaseAll(); tone(); },
      get: function () { return JSON.parse(JSON.stringify(P)); },
      strokes: function () { return strokes; },
      save: function () { return JSON.stringify({ v: 1, preset: cur, params: P, strokes: strokes.map(function (s) { return { c: s.c, pts: s.pts }; }) }); },
      load: function (j) {
        var o = typeof j === "string" ? JSON.parse(j) : j; clear();
        if (o.preset) applyPreset(o.preset); if (o.params) Object.keys(o.params).forEach(function (k) { P[k] = o.params[k]; });
        (o.strokes || []).forEach(function (s) { strokes.push({ id: nextId++, c: s.c, pts: s.pts, born: clock }); });
      },
      on: function (n, f) { (fns[n] = fns[n] || []).push(f); },
      readers: ["scan", "radial", "heads", "swarm"],
      scales: Object.keys(SCALES),
      audio: function () { return AC; },
      /* everything a host needs to draw the score itself (Point Player draws it in 3D): live objects, read only */
      scene: function () { return { strokes: strokes, heads: heads, touches: touches, fx: fx, parts: P.reader === "swarm" ? parts : [], cursors: cursors, reader: P.reader, ink: INK }; },
      aspect: function (a) { if (a) { aspect = a; hash = null; } return aspect; },
      debug: function () { return { voices: nVoices, touches: touches.length, parts: parts.length, strokes: strokes.length, clock: clock }; }
    };
  }

  window.SurfaceAirdraw = { create: create, PRESETS: PRESETS, SCALES: SCALES, INK: INK, MP_BASE: MP_BASE, MP_MODEL: MP_MODEL, MP_LOCAL: MP_LOCAL };
})();
