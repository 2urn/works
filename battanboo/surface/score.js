/* Surface - Score: a live score in standard notation, for players of acoustic instruments (Dimitry, 5 Dec 2026, 06:31:
   "Could this generate a separate window (desktop) showing a live score in standard notation for analog
   instrumentalists?"; 06:40 "Yes" to the score window, as a kit module so every tool can have one).

   A tool sends passes (what it is about to play, as notes on a 16th-note grid) to a window it opens; the window draws
   them as staves, one per part, with the pass that is playing on top and the next one under it, and a line that
   follows the music. Engraving is VexFlow 4.2.5 (MIT), loaded from vexflow.js beside this file, with its Bravura font
   (SIL OFL), so nothing is fetched from anywhere else.

     // in the tool
     var L = SurfaceScore.link('battanboo-score');            // a BroadcastChannel by name (same site only)
     SurfaceScore.open('surface/score.html', 'battanboo-score', {title: 'Battanboo'});   // from a tap: a pop-up
     L.post({type: 'pass', which: 'now', pass: P});          // P: see below; which: 'now' | 'next'
     L.post({type: 'pos', q: 12});                            // the 16th now sounding in the 'now' pass
     L.on(function (m) { if (m.type === 'hello') resend(); });   // the window says hello when it opens
     // reconnecting (5 Dec): the window says hello when it opens and every 3 s while it has no score; the tool
     // answers a hello with its passes, or with {type:'ready', playing} when nothing is playing; a tool that has just
     // loaded posts {type:'hi'} so a window left open re-sends its hello. Open the link at load, not only on a tap.
     // {type:'credits', title, by} puts the piece's title and composer at the top of the window (empty strings hide
     // them); send it again after every hello.

     // a pass
     P = { id: 12, tempo: 92,             // quarter = tempo
           len: 32,                       // its length in 16ths
           bar: 16,                       // 16ths per bar (the last bar takes what is left)
           flats: false,                  // spell black keys as flats
           note: 'may change: the dice roll', // optional line shown over it
           parts: [{ id: 'c0', name: '1 - Pluck', color: '#d4a017', drum: false }],
           notes: [{ part: 'c0', q: 0, len: 2, p: [62, 69], art: 'stac', cents: 0 }] }
       // art: 'stac' (short) | 'ten' (held) | 'acc' (accent) | 'soft' | 'up' | 'down' (glides) | ''
       // p: MIDI note numbers; a drum part takes General MIDI drum numbers

     SurfaceScore.draw(el, P, {width, scale, dim, only})   // what score.html calls; returns {x(q) -> [{x, top, bottom}]}

   Plain script, window.SurfaceScore. vexflow.js is loaded the first time draw() or ready() is called. */
(function () {
  "use strict";
  if (window.SurfaceScore) return;
  var HERE = (document.currentScript && document.currentScript.src) || "";
  var BASE = HERE ? HERE.replace(/[^/]*$/, "") : "";
  var loading = null;

  function ready() {
    if (window.Vex && window.Vex.Flow) return Promise.resolve(window.Vex.Flow);
    if (loading) return loading;
    loading = new Promise(function (res, rej) {
      var s = document.createElement("script");
      s.src = BASE + "vexflow.js";
      s.onload = function () { (window.Vex && window.Vex.Flow) ? res(window.Vex.Flow) : rej(new Error("VexFlow did not load")); };
      s.onerror = function () { rej(new Error("vexflow.js could not be loaded from " + s.src)); };
      document.head.appendChild(s);
    });
    return loading;
  }

  /* ---- a channel between a tool and its score window ---- */
  function link(name) {
    var bc = null, fns = [];
    try { bc = new BroadcastChannel(name); bc.onmessage = function (e) { fns.forEach(function (f) { try { f(e.data); } catch (_) {} }); }; } catch (e) { bc = null; }
    return {
      post: function (m) { try { bc && bc.postMessage(m); } catch (e) {} },
      on: function (f) { fns.push(f); },
      ok: !!bc,
      close: function () { try { bc && bc.close(); } catch (e) {} }
    };
  }
  /* open the window from a tap; a blocked pop-up returns null and the tool says so */
  function open(url, name, o) {
    o = o || {};
    var u = url + (url.indexOf("?") < 0 ? "?" : "&") + "ch=" + encodeURIComponent(name) + (o.title ? "&title=" + encodeURIComponent(o.title) : "");
    var w = null, framed = false;
    try { framed = window.top !== window; } catch (e) { framed = true; }
    /* Inside another page (the claude.ai preview, the Claude app) a pop-up opens in the system browser, outside this
       page's address and signed out, so it showed the tool instead of the score (Battanboo, 6 Dec 11:19). There, and
       whenever a pop-up is blocked, the score opens on this page as a sheet: same address, so it hears the tool. */
    if (!framed && !o.inPage) {
      try { w = window.open(u, "score-" + name, "popup,width=" + (o.width || 1100) + ",height=" + (o.height || 760)); } catch (e) { w = null; }
    }
    if (!w) w = sheet(u, name, o);
    return w;
  }
  function sheet(u, name, o) {
    var id = "sfScoreSheet-" + name, d = document.getElementById(id);
    if (!d) {
      if (!document.getElementById("sfScoreSheetCss")) {
        var st = document.createElement("style"); st.id = "sfScoreSheetCss";
        st.textContent = ".sfss{position:fixed;left:2vw;right:2vw;bottom:2vh;height:min(70vh,640px);min-height:200px;max-height:94vh;z-index:2147483000;margin:0;padding:0;border:1px solid rgba(127,127,127,.4);border-radius:14px;overflow:hidden;resize:vertical;display:flex;flex-direction:column;background:#fbfaf6;color:#111;box-shadow:0 20px 60px rgba(0,0,0,.45)}" +
          ".sfss[open]{display:flex}.sfss>header{display:flex;align-items:center;gap:8px;padding:6px 8px 6px 14px;font:600 12px/1 system-ui,sans-serif;letter-spacing:.1em;text-transform:uppercase;background:rgba(127,127,127,.12)}" +
          ".sfss>header span{flex:1}.sfss>header button{font:500 13px system-ui,sans-serif;min-height:36px;padding:0 12px;border-radius:999px;border:1px solid rgba(127,127,127,.5);background:transparent;color:inherit;cursor:pointer}" +
          ".sfss iframe{flex:1;width:100%;border:0;background:#fbfaf6}";
        document.head.appendChild(st);
      }
      d = document.createElement("dialog"); d.id = id; d.className = "sfss"; d.setAttribute("aria-label", "Score");
      d.innerHTML = '<header><span>Score</span><button type="button" data-a="max">Taller</button><button type="button" data-a="x" aria-label="Close the score">Close</button></header><iframe title="Score"></iframe>';
      d.addEventListener("click", function (e) {
        var b = e.target.closest && e.target.closest("button[data-a]"); if (!b) return;
        if (b.dataset.a === "x") d.close();
        else { var tall = d.style.height === "94vh"; d.style.height = tall ? "" : "94vh"; b.textContent = tall ? "Taller" : "Shorter"; }
      });
      document.body.appendChild(d);
    }
    var f = d.querySelector("iframe"); if (f.getAttribute("src") !== u) f.setAttribute("src", u);
    try { d.show(); } catch (e) { d.setAttribute("open", ""); }
    var W = { closed: false, sheet: true, focus: function () { try { d.show(); f.focus(); } catch (e) {} }, close: function () { d.close(); W.closed = true; } };
    d.addEventListener("close", function () { W.closed = true; }, { once: true });
    return W;
  }

  /* ---- spelling ---- */
  var SH = ["c", "c#", "d", "d#", "e", "f", "f#", "g", "g#", "a", "a#", "b"];
  var FL = ["c", "db", "d", "eb", "e", "f", "gb", "g", "ab", "a", "bb", "b"];
  function spell(m, flats) {
    m = Math.round(m);
    var n = ((m % 12) + 12) % 12, o = Math.floor(m / 12) - 1, s = (flats ? FL : SH)[n];
    return { letter: s[0], acc: s.slice(1), oct: o, key: s[0] + "/" + o };
  }
  /* General MIDI drums on a five-line percussion staff: where each sits and its notehead */
  var DRUM = { 35: "f/4", 36: "f/4", 37: "c/5/x2", 38: "c/5", 39: "d/5/x2", 40: "c/5", 41: "a/4", 42: "g/5/x2", 43: "a/4", 44: "d/4/x2", 45: "b/4", 46: "g/5/x3", 47: "b/4", 48: "e/5", 49: "a/5/x2", 50: "e/5", 51: "f/5/x2" };
  /* the written lengths a 16th grid allows, longest first: whole, dotted half, half, dotted quarter, quarter, dotted 8th, 8th, 16th */
  var DUR = [[16, "w", 0], [12, "h", 1], [8, "h", 0], [6, "q", 1], [4, "q", 0], [3, "8", 1], [2, "8", 0], [1, "16", 0]];
  /* split a run of n 16ths starting at position pos (in the bar) into written lengths that do not hide the beat */
  function pieces(pos, n) {
    var out = [];
    while (n > 0) {
      var off = pos % 4, pick = null;
      for (var i = 0; i < DUR.length; i++) {
        var d = DUR[i][0];
        if (d > n) continue;
        if (off === 0 && (d % 4 === 0 || d < 4 || (d === 6 && pos % 8 === 0))) { pick = DUR[i]; break; }
        if (off !== 0 && d <= 4 - off) { pick = DUR[i]; break; }
      }
      if (!pick) pick = DUR[DUR.length - 1];
      out.push(pick); pos += pick[0]; n -= pick[0];
    }
    return out;
  }
  function tsig(n) { return n % 4 === 0 ? (n / 4) + "/4" : n % 2 === 0 ? (n / 2) + "/8" : n + "/16"; }

  /* ---- one part, one bar: the run of chords and rests on the 16th grid ---- */
  function runs(notes, b0, b1) {
    var at = {};
    notes.forEach(function (n) { if (n.q >= b0 && n.q < b1) (at[n.q] = at[n.q] || []).push(n); });
    var qs = Object.keys(at).map(Number).sort(function (a, b) { return a - b; });
    var out = [], pos = b0;
    qs.forEach(function (q, i) {
      if (q > pos) out.push({ rest: true, q: pos, len: q - pos });
      var g = at[q], next = i + 1 < qs.length ? qs[i + 1] : b1;
      var len = Math.max.apply(null, g.map(function (n) { return n.len || 2; }));
      len = Math.max(1, Math.min(len, next - q, b1 - q));
      var ps = [], arts = {}, cents = 0;
      g.forEach(function (n) { (n.p || []).forEach(function (p) { if (ps.indexOf(p) < 0) ps.push(p); }); if (n.art) arts[n.art] = 1; if (Math.abs(n.cents || 0) > Math.abs(cents)) cents = n.cents; });
      ps.sort(function (a, b) { return a - b; });
      out.push({ q: q, len: len, p: ps, arts: arts, cents: cents });
      pos = q + len;
    });
    if (pos < b1) out.push({ rest: true, q: pos, len: b1 - pos });
    return out;
  }

  /* ---- drawing ---- */
  function draw(el, P, o) {
    o = o || {};
    var VF = window.Vex && window.Vex.Flow;
    el.innerHTML = "";
    if (!VF) { el.textContent = "Loading the notation\u2026"; return null; }
    var scale = o.scale || 1, W = Math.max(320, o.width || el.clientWidth || 800);
    var parts = (P.parts || []).filter(function (p) { return !o.only || o.only === p.id; });
    var used = {}; (P.notes || []).forEach(function (n) { used[n.part] = 1; });
    if (!o.only) parts = parts.filter(function (p) { return used[p.id]; });
    if (!parts.length) { var e0 = document.createElement("p"); e0.className = "sc-empty"; e0.textContent = o.only ? "This part rests for this pass." : "Nothing to play in this pass."; el.appendChild(e0); return null; }
    var len = Math.max(1, P.len | 0), bar = Math.max(1, P.bar || 16), bars = [];
    for (var b = 0; b < len; b += bar) bars.push([b, Math.min(len, b + bar)]);
    var LABEL = 92, PAD = 10, GAP = 96 * 1, perBar = function (n) { return Math.max(110, 15 * n + 40); };
    /* systems: as many bars as fit the width */
    var rows = [], cur = [], wsum = 0, avail = (W / scale) - LABEL - PAD * 2;
    bars.forEach(function (bb, i) {
      var w = perBar(bb[1] - bb[0]) + (cur.length ? 0 : 70);
      if (cur.length && wsum + w > avail) { rows.push(cur); cur = []; wsum = 0; w = perBar(bb[1] - bb[0]) + 70; }
      cur.push({ b0: bb[0], b1: bb[1], w: w, first: i === 0 }); wsum += w;
    });
    if (cur.length) rows.push(cur);
    /* stretch each system to the width, except a short last one */
    rows.forEach(function (r, ri) { var s = r.reduce(function (a, x) { return a + x.w; }, 0); var k = (ri < rows.length - 1 || s > avail * .6) ? avail / s : 1; r.forEach(function (x) { x.w *= k; }); });
    var staffH = 84, sysH = parts.length * staffH + 34, H = rows.length * sysH + 16;
    var R = new VF.Renderer(el, VF.Renderer.Backends.SVG);
    R.resize(W, H * scale);
    var ctx = R.getContext(); ctx.scale(scale, scale);
    var svg = el.querySelector("svg"); if (svg) svg.setAttribute("role", "img"), svg.setAttribute("aria-label", "Score: " + parts.map(function (p) { return p.name; }).join(", "));
    var xs = [];   /* for the cursor: per bar, its note area */
    var notesBy = {}; (P.notes || []).forEach(function (n) { (notesBy[n.part] = notesBy[n.part] || []).push(n); });
    var clefOf = {};
    parts.forEach(function (p) {
      if (p.drum) { clefOf[p.id] = "percussion"; return; }
      var all = []; (notesBy[p.id] || []).forEach(function (n) { all = all.concat(n.p || []); }); all.sort(function (a, b) { return a - b; });
      var med = all.length ? all[all.length >> 1] : 60; clefOf[p.id] = p.clef || (med < 57 ? "bass" : "treble");
    });
    rows.forEach(function (row, ri) {
      var y0 = 16 + ri * sysH, x = PAD + LABEL, staves = {};
      row.forEach(function (cell, ci) {
        var voices = [], beams = [], ties = [], drawn = [];
        parts.forEach(function (p, pi) {
          var st = new VF.Stave(x, y0 + pi * staffH, cell.w);
          if (ci === 0) { st.addClef(clefOf[p.id]); }
          if (cell.first || ci === 0) { if (cell.first || (cell.b1 - cell.b0) !== bar) st.addTimeSignature(tsig(cell.b1 - cell.b0)); }
          else if ((cell.b1 - cell.b0) !== bar) st.addTimeSignature(tsig(cell.b1 - cell.b0));
          if (ci === 0 && ri === 0 && pi === 0 && P.tempo) { try { st.setTempo({ duration: "q", bpm: Math.round(P.tempo) }, -14); } catch (e) {} }
          st.setContext(ctx).draw();
          if (ci === 0) {
            ctx.save(); ctx.setFont("Arial", 11, "bold"); ctx.setFillStyle(p.color || "#333");
            ctx.fillRect(PAD, y0 + pi * staffH + 40 - 5, 10, 10);
            ctx.setFillStyle(o.ink || "#111"); ctx.fillText(String(p.name || p.id).slice(0, 13), PAD + 14, y0 + pi * staffH + 40 + 4); ctx.restore();
          }
          staves[p.id] = st;
          var acc = {}, tick = [];
          runs(notesBy[p.id] || [], cell.b0, cell.b1).forEach(function (r) {
            var bits = pieces(r.q - cell.b0, r.len), prev = null;
            bits.forEach(function (d, k) {
              var sn;
              if (r.rest) {
                sn = new VF.StaveNote({ keys: [clefOf[p.id] === "bass" ? "d/3" : clefOf[p.id] === "percussion" ? "b/4" : "b/4"], duration: d[1] + "r", clef: clefOf[p.id] === "percussion" ? "treble" : clefOf[p.id] });
              } else if (p.drum) {
                var ks = r.p.map(function (m) { return DRUM[m] || "c/5"; });
                sn = new VF.StaveNote({ keys: ks, duration: d[1], clef: "percussion" });
              } else {
                var sp = r.p.map(function (m) { return spell(m, P.flats); });
                sn = new VF.StaveNote({ keys: sp.map(function (s) { return s.key; }), duration: d[1], clef: clefOf[p.id], auto_stem: true });
                if (k === 0) sp.forEach(function (s, i) {
                  var id = s.letter + s.oct, want = s.acc || "n", had = acc[id] || "n";
                  if (want !== had) { sn.addModifier(new VF.Accidental(s.acc || "n"), i); acc[id] = want; }
                });
              }
              if (d[2]) { try { VF.Dot.buildAndAttach([sn], { all: true }); } catch (e) { try { sn.addDotToAll(); } catch (_) {} } }
              if (!r.rest && k === 0) {
                var a = r.arts;
                try {
                  if (a.stac) sn.addModifier(new VF.Articulation("a.").setPosition(VF.Modifier.Position.BELOW), 0);
                  if (a.ten) sn.addModifier(new VF.Articulation("a-").setPosition(VF.Modifier.Position.BELOW), 0);
                  if (a.acc) sn.addModifier(new VF.Articulation("a>").setPosition(VF.Modifier.Position.ABOVE), 0);
                  if (a.soft) sn.addModifier(new VF.Annotation("p").setFont("Times", 12, "bold italic").setVerticalJustification(VF.Annotation.VerticalJustify.BOTTOM), 0);
                  if (a.up) sn.addModifier(new VF.Annotation("\u2197").setFont("Arial", 11).setVerticalJustification(VF.Annotation.VerticalJustify.TOP), 0);
                  if (a.down) sn.addModifier(new VF.Annotation("\u2198").setFont("Arial", 11).setVerticalJustification(VF.Annotation.VerticalJustify.TOP), 0);
                  if (Math.abs(r.cents || 0) >= 5) sn.addModifier(new VF.Annotation((r.cents > 0 ? "+" : "\u2212") + Math.round(Math.abs(r.cents)) + "\u00a2").setFont("Arial", 9).setVerticalJustification(VF.Annotation.VerticalJustify.TOP), 0);
                } catch (e) {}
              }
              if (p.color && !r.rest) { try { sn.setStyle({ fillStyle: o.ink || "#111", strokeStyle: o.ink || "#111" }); } catch (e) {} }
              if (!r.rest && prev) ties.push(new VF.StaveTie({ first_note: prev, last_note: sn, first_indices: r.p.map(function (_, i) { return i; }), last_indices: r.p.map(function (_, i) { return i; }) }));
              prev = r.rest ? null : sn;
              tick.push(sn);
            });
          });
          var v = new VF.Voice({ num_beats: cell.b1 - cell.b0, beat_value: 16 }).setMode(VF.Voice.Mode.SOFT);
          v.addTickables(tick);
          voices.push(v); drawn.push({ v: v, st: st, notes: tick });
          try { beams = beams.concat(VF.Beam.generateBeams(tick.filter(function (n) { return !n.isRest(); }).length ? tick : [], { groups: [new VF.Fraction(1, 4)] })); } catch (e) {}
        });
        try {
          var fmt = new VF.Formatter();
          drawn.forEach(function (d) { fmt.joinVoices([d.v]); });
          var first = drawn[0].st;
          fmt.format(voices, Math.max(40, first.getNoteEndX() - first.getNoteStartX() - 12));
          drawn.forEach(function (d) { d.v.draw(ctx, d.st); });
          beams.forEach(function (bm) { bm.setContext(ctx).draw(); });
          ties.forEach(function (t) { t.setContext(ctx).draw(); });
        } catch (e) {
          ctx.save(); ctx.setFont("Arial", 10); ctx.fillText("(this bar could not be drawn)", x + 20, y0 + 30); ctx.restore();
        }
        if (parts.length > 1 && ci === 0) {
          try { new VF.StaveConnector(staves[parts[0].id], staves[parts[parts.length - 1].id]).setType(VF.StaveConnector.type.BRACKET).setContext(ctx).draw(); } catch (e) {}
        }
        if (parts.length > 1) {
          try { new VF.StaveConnector(staves[parts[0].id], staves[parts[parts.length - 1].id]).setType(VF.StaveConnector.type.SINGLE_RIGHT).setContext(ctx).draw(); } catch (e) {}
        }
        var f = drawn[0].st, l = drawn[drawn.length - 1].st;
        xs.push({ b0: cell.b0, b1: cell.b1, x0: f.getNoteStartX() * scale, x1: (f.getNoteEndX() - 8) * scale, top: (f.getYForLine(0) - 18) * scale, bottom: (l.getYForLine(4) + 18) * scale });
        x += cell.w;
      });
    });
    return {
      at: function (q) {
        for (var i = 0; i < xs.length; i++) { var c = xs[i]; if (q >= c.b0 && q < c.b1) return { x: c.x0 + (q - c.b0) / (c.b1 - c.b0) * (c.x1 - c.x0), top: c.top, bottom: c.bottom }; }
        return null;
      },
      bars: xs.length
    };
  }

  window.SurfaceScore = { ready: ready, draw: draw, link: link, open: open, spell: spell, pieces: pieces, runs: runs, tsig: tsig, version: "1.0" };
})();
