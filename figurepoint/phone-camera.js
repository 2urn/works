/* Point Player · Phone camera: the iPhone (or any camera) as a source (Dimitry, 9 Dec 2026: "Web first, native later",
   front and back, then "Phone cam"). Safari cannot read the LiDAR or Face ID depth, so depth is built on the device:
   MediaPipe's Pose Landmarker finds the body (33 points, each with a depth relative to the hips) and its mask (which
   pixels are the person). The distance to the person comes from the width of their shoulders; the body's surface takes
   each limb's depth and bulges toward the camera away from the outline. The result is the same AST1 frame the Astra's
   bridge sends (depth in mm + colour, 320 × 240), so everything downstream plays on it unchanged.
     var C = PPCamera.start(onFrame, { facing: "user" | "environment", backdrop: true, hfov, vfov, status(text) });
     C.ready (Promise) · C.flip() · C.setBackdrop(on) · C.stop() · C.facing()
   A figure, not a room: without a backdrop only the person becomes points. Plain script, window.PPCamera. */
(function () {
  "use strict";
  var W = 320, H = 240;
  var LOCAL = new URL("vendor/mediapipe", document.baseURI).href.replace(/\/$/, ""), CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21";
  var MODEL_REMOTE = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";
  var KEY = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];   // nose, shoulders, elbows, wrists, hips, knees, ankles

  function loadPose(base, model) {
    return import(base + "/vision_bundle.mjs").then(function (V) {
      return V.FilesetResolver.forVisionTasks(base + "/wasm").then(function (fs) {
        return V.PoseLandmarker.createFromOptions(fs, {
          baseOptions: { modelAssetPath: model, delegate: "GPU" },
          runningMode: "VIDEO", numPoses: 1, outputSegmentationMasks: true
        });
      });
    });
  }

  function start(onFrame, o) {
    o = o || {};
    var facing = o.facing || "user", backdrop = o.backdrop !== false, on = true, stream = null, det = null;
    var hf = o.hfov || 1.0226, fx = (W / 2) / Math.tan(hf / 2);
    var video = document.createElement("video"); video.playsInline = true; video.muted = true; video.setAttribute("playsinline", "");
    var cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    var ctx = cv.getContext("2d", { willReadFrequently: true });
    var dist = new Float32Array(W * H), D = 1.6, lastLm = null;
    var say = o.status || function () {};

    function open() {
      if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
      return navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 } } })
        .then(function (s) { stream = s; video.srcObject = s; return video.play(); });
    }
    var ready = (navigator.mediaDevices && navigator.mediaDevices.getUserMedia ? open() : Promise.reject(new Error("no camera here")))
      .then(function () {
        say("Loading the body tracker…");
        return loadPose(LOCAL, LOCAL + "/pose_landmarker_lite.task")
          .catch(function () { return loadPose(CDN, MODEL_REMOTE); });
      })
      .then(function (d) { det = d; say(""); loop(); return api; });

    // chamfer distance (in pixels) from the outside of the mask, two passes
    function distance(mask) {
      var INF = 1e6, i, x, y;
      for (i = 0; i < W * H; i++) dist[i] = mask[i] > 0.5 ? INF : 0;
      for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
        i = y * W + x; if (!dist[i]) continue;
        var m = dist[i];
        if (x > 0) m = Math.min(m, dist[i - 1] + 1); else m = Math.min(m, 1);
        if (y > 0) m = Math.min(m, dist[i - W] + 1); else m = Math.min(m, 1);
        if (x > 0 && y > 0) m = Math.min(m, dist[i - W - 1] + 1.414);
        if (x < W - 1 && y > 0) m = Math.min(m, dist[i - W + 1] + 1.414);
        dist[i] = m;
      }
      for (y = H - 1; y >= 0; y--) for (x = W - 1; x >= 0; x--) {
        i = y * W + x; if (!dist[i]) continue;
        var n = dist[i];
        if (x < W - 1) n = Math.min(n, dist[i + 1] + 1); else n = Math.min(n, 1);
        if (y < H - 1) n = Math.min(n, dist[i + W] + 1); else n = Math.min(n, 1);
        if (x < W - 1 && y < H - 1) n = Math.min(n, dist[i + W + 1] + 1.414);
        if (x > 0 && y < H - 1) n = Math.min(n, dist[i + W - 1] + 1.414);
        dist[i] = n;
      }
    }

    var lastT = -1;
    function step() {
      if (!on || !det || video.readyState < 2 || video.currentTime === lastT) return;
      lastT = video.currentTime;
      // the picture, 4:3, cropped to fill; the front camera as a mirror
      var vw = video.videoWidth, vh = video.videoHeight, s = Math.max(W / vw, H / vh), dw = vw * s, dh = vh * s;
      ctx.save();
      if (facing === "user") { ctx.translate(W, 0); ctx.scale(-1, 1); }
      ctx.drawImage(video, (W - dw) / 2, (H - dh) / 2, dw, dh);
      ctx.restore();
      var img = ctx.getImageData(0, 0, W, H).data;
      var r = det.detectForVideo(cv, performance.now());
      var mask = null;
      if (r.segmentationMasks && r.segmentationMasks[0]) {
        try { mask = r.segmentationMasks[0].getAsFloat32Array(); } catch (e) {}
      }
      var lm = r.landmarks && r.landmarks[0];
      if (lm) {
        var sw = Math.hypot((lm[11].x - lm[12].x) * W, (lm[11].y - lm[12].y) * H);
        if (sw > 6) D = D * 0.85 + Math.min(4, Math.max(0.45, 0.36 * fx / sw)) * 0.15;   // shoulders are about 36 cm apart
        lastLm = lm;
      }
      var buf = new ArrayBuffer(8 + W * H * 5), dv = new DataView(buf);
      dv.setUint32(0, 0x41535431); dv.setUint16(4, W, true); dv.setUint16(6, H, true);
      var depth = new Uint16Array(buf, 8, W * H), rgb = new Uint8Array(buf, 8 + W * H * 2, W * H * 3);
      for (var k = 0, j = 0; k < W * H; k++, j += 4) { rgb[k * 3] = img[j]; rgb[k * 3 + 1] = img[j + 1]; rgb[k * 3 + 2] = img[j + 2]; }
      var back = Math.round((D + 1.0) * 1000);   // a metre behind the person, inside the default Far
      if (mask) {
        distance(mask);
        var meters = W * D / fx;                     // the picture's width in metres at the person's distance
        var pts = [], L = lastLm;
        if (L) KEY.forEach(function (i) { var p = L[i]; if (p && (p.visibility === undefined || p.visibility > 0.3)) pts.push([p.x * W, p.y * H, p.z * meters]); });
        var R = 0.17 * fx / D;                       // about half a body's width, in pixels
        for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
          var i = y * W + x;
          if (mask[i] <= 0.5) { depth[i] = backdrop ? back : 0; continue; }
          var dz = 0;
          if (pts.length) {                          // the two nearest body points, weighted by nearness
            var b1 = 1e9, b2 = 1e9, z1 = 0, z2 = 0;
            for (var q = 0; q < pts.length; q++) {
              var ddx = pts[q][0] - x, ddy = pts[q][1] - y, d2 = ddx * ddx + ddy * ddy;
              if (d2 < b1) { b2 = b1; z2 = z1; b1 = d2; z1 = pts[q][2]; } else if (d2 < b2) { b2 = d2; z2 = pts[q][2]; }
            }
            var w1 = 1 / (Math.sqrt(b1) + 1), w2 = 1 / (Math.sqrt(b2) + 1);
            dz = (z1 * w1 + z2 * w2) / (w1 + w2);
          }
          var bulge = 0.1 * Math.sqrt(Math.min(1, dist[i] / R));
          depth[i] = Math.max(200, Math.round((D + dz - bulge) * 1000));
        }
      } else {
        for (var k2 = 0; k2 < W * H; k2++) depth[k2] = backdrop ? back : 0;
      }
      if (r.segmentationMasks) r.segmentationMasks.forEach(function (m) { try { m.close(); } catch (e) {} });
      try { onFrame(buf); } catch (e) { console.warn(e); }
    }
    function loop() {
      if (!on) return;
      try { step(); } catch (e) { console.warn(e); }
      if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(loop); else requestAnimationFrame(loop);
    }

    var api = {
      ready: ready,
      facing: function () { return facing; },
      flip: function () { facing = facing === "user" ? "environment" : "user"; lastT = -1; return open(); },
      setBackdrop: function (b) { backdrop = !!b; },
      stop: function () { on = false; if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
    };
    return api;
  }

  window.PPCamera = { start: start, W: W, H: H };
})();
