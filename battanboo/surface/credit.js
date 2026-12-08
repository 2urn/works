/* Surface · Credit — the studio's end credit, drawn on a canvas from his own files (Dimitry, 8 Dec 2026: "this should
   be sys module on branding"). Motion and timing are the _____ American _____ piece's title and end credit, which he
   named as the correct ones:

     to black (0.8 s) · CHAMY·XYZ fades up (0.85 s, after 0.85 s), holds, fades (0.8 s) · 0.82 s of black ·
     Dimitry from the left, Saïd from above, Chamy from the right (1.15 s, fast then slow as they lock, 0.09 s apart) ·
     hold 3.7 s · Dimitry and Chamy leave the way they came, Saïd falls on through (0.95 s, 0.06 s apart) · black.

   The two marks are never on the screen together. SIZES (his rule, 8 Dec): the namemark lockup is 38% of the frame's
   width when the frame is wide and 62% when it is tall (and never taller than half the frame); CHAMY·XYZ's capitals stand
   at the lockup's x-height. In his files the lockup's x-height is 115 units (845-960) and the word's capitals 114
   (845-959), so the word is drawn at 115/114 of the lockup's scale.

   THE LOCKUP IS THREE LAYERS, NEVER THREE SLICES. Cutting one picture where the words meet took the right edge of the ï's
   dots with Chamy (the dots reach x 1052, Chamy starts at 1047). Each word is his whole file with the other words'
   shapes left out, so all three share one frame and the artwork does the registration. Shapes by order in
   brands/dimitry-said-chamy/lockup.svg: 0-6 Dimitry, 7-10 Saïd, 11-15 Chamy. A lockup with another shape count is drawn
   whole, as one layer, and says so in the console. Paths are never edited; the marks are tinted white on a canvas.

     SurfaceCredit.use({word: svgText, lockup: svgText})   the files (or omit: fetched with SurfaceBrand if it is loaded)
     SurfaceCredit.ready()                                   → true once both are drawn
     SurfaceCredit.draw(ctx, W, H, t)                        t in ms from the start of the credit. Before T.black it only
                                                             lays black over what is there, so draw your own frame first.
     SurfaceCredit.length                                    ms, the whole credit
     SurfaceCredit.T                                         the timings above, by name
   Plain script, window.SurfaceCredit, no dependencies. */
(function () {
  "use strict";
  if (window.SurfaceCredit) return;
  var T = { black: 800, wIn: 850, wDur: 850, wOut: 3400, wOutDur: 800, lIn: 4220, lDur: 1150, lADur: 1050, lStep: 90,
            lHold: 3700, lOut: 950, lAOut: 900, lOutStep: 60, end: 9300 };
  var LOCK = { w: 1712.5, h: 501.5, groups: [[0, 6], [7, 10], [11, 15]], xh: 115 }, WORD = { w: 996, h: 132, cap: 114 };
  var SCALE = 1.2, word = null, parts = null, asked = false;

  /* cubic-bezier as CSS has it, so these are the same numbers as the piece's stylesheet */
  function cbz(x1, y1, x2, y2) {
    function B(t, a, b) { return 3 * a * t * (1 - t) * (1 - t) + 3 * b * t * t * (1 - t) + t * t * t; }
    return function (v) {
      if (v <= 0) return 0; if (v >= 1) return 1;
      var lo = 0, hi = 1, t = v;
      for (var i = 0; i < 24; i++) { t = (lo + hi) / 2; if (B(t, x1, x2) < v) lo = t; else hi = t; }
      return B(t, y1, y2);
    };
  }
  var IN = cbz(.12, .86, .24, 1), IN_A = cbz(.25, .75, .35, 1), OUT = cbz(.5, 0, .78, .35), EASE = cbz(.25, .1, .25, 1);
  function cl(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

  /* his file drawn as it is, then tinted white (paths never touched) */
  function tint(svg, vw, vh) {
    var o = { ready: false, c: null }, im = new Image();
    im.onload = function () {
      var c = document.createElement("canvas"); c.width = Math.round(vw * SCALE * 2); c.height = Math.round(vh * SCALE * 2);
      var g = c.getContext("2d"); g.drawImage(im, 0, 0, c.width, c.height);
      g.globalCompositeOperation = "source-in"; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      o.c = c; o.ready = true;
    };
    im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
    return o;
  }
  function layers(svg) {
    var out = [];
    try {
      var root = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement, n = root.children.length;
      if (n !== 16) { console.warn("SurfaceCredit: lockup has " + n + " shapes, not 16; drawing it whole"); return [tint(svg, LOCK.w, LOCK.h)]; }
      LOCK.groups.forEach(function (g) {
        var r = root.cloneNode(true);
        Array.prototype.slice.call(r.children).forEach(function (c, i) { if (i < g[0] || i > g[1]) r.removeChild(c); });
        out.push(tint(new XMLSerializer().serializeToString(r), LOCK.w, LOCK.h));
      });
    } catch (e) { out = [tint(svg, LOCK.w, LOCK.h)]; }
    return out;
  }
  function use(m) {
    m = m || {};
    if (m.word) word = tint(m.word, WORD.w, WORD.h);
    if (m.lockup) parts = layers(m.lockup);
  }
  function fetchMarks() {
    if (asked || (word && parts) || !window.SurfaceBrand) return; asked = true;
    Promise.all([window.SurfaceBrand.mark("chamy-xyz", "word"), window.SurfaceBrand.mark("dimitry-said-chamy", "lockup")])
      .then(function (v) { if (!word) use({ word: v[0] }); if (!parts) use({ lockup: v[1] }); })
      .catch(function (e) { console.warn("SurfaceCredit:", e.message); });
  }
  function ready() { fetchMarks(); return !!(word && word.ready && parts && parts.every(function (p) { return p.ready; })); }

  function draw(x, W, H, t) {
    fetchMarks();
    if (t < T.black) { x.fillStyle = "rgba(0,0,0," + EASE(cl(t / T.black)) + ")"; x.fillRect(0, 0, W, H); return; }
    x.fillStyle = "#000"; x.fillRect(0, 0, W, H);
    var asp = LOCK.h / LOCK.w, lw = W * (W >= H ? .38 : .62);
    if (lw * asp > H * .5) lw = H * .5 / asp;
    var lh = lw * asp, k = lw / LOCK.w, lx = (W - lw) / 2, ly = (H - lh) / 2;
    if (word && word.ready && t < T.wOut + T.wOutDur) {
      var a = EASE(cl((t - T.wIn) / T.wDur)) * (1 - EASE(cl((t - T.wOut) / T.wOutDur)));
      if (a > 0) { var kw = k * LOCK.xh / WORD.cap, ww = WORD.w * kw, hh = WORD.h * kw;
        x.globalAlpha = a; x.drawImage(word.c, (W - ww) / 2, (H - hh) / 2, ww, hh); x.globalAlpha = 1; }
    }
    if (!parts || t < T.lIn) return;
    var T1 = T.lIn + T.lHold, one = parts.length === 1,
        from = one ? [[0, 0]] : [[-1.25 * W, 0], [0, -1.35 * H], [1.25 * W, 0]],
        to = one ? [[0, 0]] : [[-1.25 * W, 0], [0, 1.35 * H], [1.25 * W, 0]];
    parts.forEach(function (p, i) {
      if (!p.ready) return;
      var dx, dy, al, di = t - T.lIn - i * T.lStep, e;
      if (di < 0) return;
      if (t < T1) { e = IN(cl(di / T.lDur)); dx = from[i][0] * (1 - e); dy = from[i][1] * (1 - e); al = IN_A(cl(di / T.lADur)); }
      else { var q = t - T1 - i * T.lOutStep; e = OUT(cl(q / T.lOut)); dx = to[i][0] * e; dy = to[i][1] * e; al = 1 - EASE(cl(q / T.lAOut)); }
      if (al <= 0) return;
      x.globalAlpha = al; x.drawImage(p.c, lx + dx, ly + dy, lw, lh); x.globalAlpha = 1;
    });
  }
  window.SurfaceCredit = { use: use, ready: ready, draw: draw, length: T.end, T: T };
})();
