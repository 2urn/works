/* Point Player · Demo figure: a dancing body for when no Astra is connected (Dimitry, 9 Dec 2026: away from the Astra
   until 15 Dec, chose "Built-in demo figure"). It renders, every frame, the same AST1 frame the bridge sends — depth in
   millimetres and colour, 320 × 240 — so everything downstream (looks, motion, sound, accrue, draw, export) runs on it
   exactly as on the camera. A figure of capsules dances in a small room (a wall and a floor), and every so often
   its right hand draws a loop in the air, which Draw takes as a pinch.
     var D = PPDemo.start(onFrame, { hfov, vfov });   // onFrame(ArrayBuffer), as from the bridge
     D.stop(); D.running(); D.hand() → { x, y, z, down } (0..1 of the picture, metres) for Draw
   Plain script, window.PPDemo, no dependencies. */
(function () {
  "use strict";
  var W = 320, H = 240;

  function start(onFrame, o) {
    o = o || {};
    var hf = o.hfov || 1.0226, vf = o.vfov || 0.7966;
    var fx = (W / 2) / Math.tan(hf / 2), fy = (H / 2) / Math.tan(vf / 2), cx = W / 2, cy = H / 2;
    var CAM_Y = 1.0;                 // the camera stands 1 m above the floor
    var WALL = 3.6;                  // the back wall, metres away
    var bgD = new Uint16Array(W * H), bgC = new Uint8Array(W * H * 3);
    // the room, once: a floor that runs to the wall, the wall with a faint brick course
    for (var v = 0; v < H; v++) for (var u = 0; u < W; u++) {
      var k = v * W + u, ry = -(v - cy) / fy, z = WALL, floor = false;
      if (ry < 0) { var zf = CAM_Y / -ry; if (zf < WALL) { z = zf; floor = true; } }
      var X = (u - cx) / fx * z, Y = ry * z;
      bgD[k] = Math.round(z * 1000);
      var r, g, b;
      if (floor) {
        var chk = ((Math.floor(X * 2.5) + Math.floor(z * 2.5)) & 1) ? 1 : 0.86, fade = 1 - (z - 1) / 4;
        r = 92 * chk * fade + 30; g = 82 * chk * fade + 28; b = 72 * chk * fade + 26;
      } else {
        var row = Math.floor((Y + CAM_Y) / 0.09), off = (row & 1) * 0.11, mortar = ((Y + CAM_Y) % 0.09 < 0.008) || (((X + off) % 0.22 + 0.22) % 0.22 < 0.008);
        var t = mortar ? 0.7 : 1; r = 150 * t; g = 132 * t; b = 124 * t;
      }
      bgC[k * 3] = r; bgC[k * 3 + 1] = g; bgC[k * 3 + 2] = b;
    }

    var SKIN = [204, 160, 128], SHIRT = [58, 104, 196], TROUSERS = [42, 42, 58], SHOE = [24, 24, 26];
    function pose(t) {
      var Z = 2.1 + Math.sin(t * 0.31) * 0.35, X0 = Math.sin(t * 0.23) * 0.45;      // wanders across the room
      var sway = Math.sin(t * 2.1) * 0.07, bounce = Math.abs(Math.sin(t * 4.2)) * 0.035;
      var pelvis = [X0 + sway, -0.02 + bounce, Z];
      var chest = [pelvis[0] + sway * 0.4, pelvis[1] + 0.48, Z - 0.02];
      var neck = [chest[0] + sway * 0.2, chest[1] + 0.12, Z];
      var head = [neck[0] + Math.sin(t * 2.1 + 0.6) * 0.04, neck[1] + 0.16, Z - 0.01];
      var shL = [chest[0] - 0.2, chest[1] + 0.04, Z], shR = [chest[0] + 0.2, chest[1] + 0.04, Z];
      // the right arm: every 12 s it draws a loop in the air for 4 s; otherwise it waves
      var cyc = t % 12, drawing = cyc > 6 && cyc < 10, a = (cyc - 6) / 4 * Math.PI * 2;
      var hR, eR;
      if (drawing) {
        hR = [shR[0] + 0.32 + Math.cos(a) * 0.2, shR[1] + 0.05 + Math.sin(a) * 0.22, Z - 0.42];
        eR = [shR[0] + 0.22, shR[1] - 0.12, Z - 0.22];
      } else {
        var wv = Math.sin(t * 3.1);
        eR = [shR[0] + 0.24, shR[1] - 0.1 + wv * 0.08, Z - 0.08];
        hR = [eR[0] + 0.1, eR[1] + 0.26 + wv * 0.12, Z - 0.16];
      }
      var sw = Math.sin(t * 2.1);
      var eL = [shL[0] - 0.16, shL[1] - 0.24, Z - 0.05 + sw * 0.1], hL = [eL[0] - 0.05 + sw * 0.08, eL[1] - 0.2 + Math.abs(sw) * 0.1, Z - 0.12 + sw * 0.15];
      var hipL = [pelvis[0] - 0.11, pelvis[1] - 0.05, Z], hipR = [pelvis[0] + 0.11, pelvis[1] - 0.05, Z];
      var st = Math.sin(t * 4.2), kL = [hipL[0] - 0.02, hipL[1] - 0.45 + Math.max(0, st) * 0.08, Z - Math.max(0, st) * 0.12],
        kR = [hipR[0] + 0.02, hipR[1] - 0.45 + Math.max(0, -st) * 0.08, Z - Math.max(0, -st) * 0.12];
      var fL = [kL[0], -CAM_Y + 0.06 + Math.max(0, st) * 0.08, Z + 0.02], fR = [kR[0], -CAM_Y + 0.06 + Math.max(0, -st) * 0.08, Z + 0.02];
      return {
        caps: [
          [pelvis, chest, 0.16, SHIRT], [chest, neck, 0.09, SHIRT], [neck, head, 0.06, SKIN], [head, head, 0.12, SKIN],
          [shL, shR, 0.07, SHIRT], [shR, eR, 0.055, SHIRT], [eR, hR, 0.045, SKIN], [hR, hR, 0.05, SKIN],
          [shL, eL, 0.055, SHIRT], [eL, hL, 0.045, SKIN], [hL, hL, 0.05, SKIN],
          [hipL, hipR, 0.13, TROUSERS], [hipL, kL, 0.075, TROUSERS], [kL, fL, 0.06, TROUSERS], [hipR, kR, 0.075, TROUSERS], [kR, fR, 0.06, TROUSERS],
          [fL, [fL[0], fL[1], fL[2] - 0.14], 0.05, SHOE], [fR, [fR[0], fR[1], fR[2] - 0.14], 0.05, SHOE]
        ],
        hand: hR, drawing: drawing
      };
    }

    var buf = null, depth = null, rgb = null, P = null, t0 = performance.now(), timer = null, on = true;
    function proj(p) { return [cx + p[0] * fx / p[2], cy - p[1] * fy / p[2]]; }
    function frame() {
      if (!on) return;
      var t = (performance.now() - t0) / 1000;
      buf = new ArrayBuffer(8 + W * H * 5);
      var dv = new DataView(buf); dv.setUint32(0, 0x41535431); dv.setUint16(4, W, true); dv.setUint16(6, H, true);
      depth = new Uint16Array(buf, 8, W * H); rgb = new Uint8Array(buf, 8 + W * H * 2, W * H * 3);
      depth.set(bgD); rgb.set(bgC);
      P = pose(t);
      P.caps.forEach(function (c) {
        var A = c[0], B = c[1], R = c[2], col = c[3], a = proj(A), b = proj(B);
        var zmin = Math.min(A[2], B[2]), rp = R * fx / zmin + 1;
        var u0 = Math.max(0, Math.floor(Math.min(a[0], b[0]) - rp)), u1 = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0]) + rp));
        var v0 = Math.max(0, Math.floor(Math.min(a[1], b[1]) - rp)), v1 = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1]) + rp));
        var ex = b[0] - a[0], ey = b[1] - a[1], l2 = ex * ex + ey * ey || 1e-6;
        for (var v = v0; v <= v1; v++) for (var u = u0; u <= u1; u++) {
          var s = Math.max(0, Math.min(1, ((u - a[0]) * ex + (v - a[1]) * ey) / l2));
          var z = A[2] + (B[2] - A[2]) * s, rr = R * fx / z;
          var px = a[0] + ex * s - u, py = a[1] + ey * s - v, d = Math.sqrt(px * px + py * py);
          if (d >= rr) continue;
          var q = d / rr, bulge = Math.sqrt(1 - q * q), zz = z - R * bulge, k = v * W + u, mm = Math.round(zz * 1000);
          if (mm >= depth[k]) continue;
          depth[k] = mm;
          var lit = 0.45 + 0.55 * bulge;
          rgb[k * 3] = col[0] * lit; rgb[k * 3 + 1] = col[1] * lit; rgb[k * 3 + 2] = col[2] * lit;
        }
      });
      try { onFrame(buf); } catch (e) { console.warn(e); }
    }
    timer = setInterval(frame, 1000 / 30);
    frame();
    return {
      stop: function () { on = false; clearInterval(timer); },
      running: function () { return on; },
      hand: function () {
        if (!P) return null;
        var p = proj(P.hand);
        return { x: p[0] / W, y: p[1] / H, z: P.hand[2] - 0.05, down: P.drawing };
      }
    };
  }

  window.PPDemo = { start: start, W: W, H: H };
})();
