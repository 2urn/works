/* Surface · Phone — one phone in the hand plays any tool on another screen (Dimitry, 22 Dec 2026, after a phone used as
   Blender's camera: "how do we use a phone app as an input to a desktop app?").

   touch.js carries a crowd's fingers through a relay. This carries ONE player's phone, straight to the screen: how it
   is tilted, its fingers, and a shake. No app to install: the phone opens a web page from a QR code.

     var H = SurfacePhone.host(code, { url, key });       the screen
       H.read()   → { on, x, y, fingers: [{ id, x, y }], age }   call once a frame. x, y: tilt, -1..1 (right, down on the
                    screen are plus), eased; both 0 when level or silent. fingers 0..1 of the pad.
       H.on("state", s)   "connecting" | "waiting" | "phone" | "offline"
       H.on("shake", f)   one per shake         H.on("path", p)   "direct" | "internet"
       H.path(); H.ms() (round trip, or null); H.look({ title }); H.leave()
     var P = SurfacePhone.play(code, { url, key });       the phone
       P.motion() → Promise<bool>   call INSIDE a tap (iPhone asks the person there)
       P.level()                    the way it is held now becomes level
       P.bind(el)                   el's fingers travel         P.on("state" | "path" | "look", f)    P.leave()
     SurfacePhone.code()   six letters that never spell a word

   HOW IT TRAVELS. The two pages find each other on a Supabase Realtime broadcast channel (the Phoenix protocol, as in
   room.js; nothing is stored), then open a WebRTC data channel, unordered and never re-sent: on one Wi-Fi the numbers
   go phone to screen without touching the internet. Until that opens, or where a network forbids it, the same numbers
   go through the broadcast channel, 12 a second. Every message restates everything (TUIO's alive rule), so a lost one
   heals on the next, and an older one that arrives late is dropped by its number.

   TILT. deviceorientation's beta and gamma give the direction of "down" in the phone's own frame: across = cos b sin g,
   along = sin b, turned by the screen's angle. No compass (alpha drifts), so nothing to calibrate but "level".
   ONE PHONE AT A TIME: the first keeps the screen until it has been silent 5 s or leaves; the next then takes over.

   Test hook: localStorage "surface.room.url" (as room.js) points it at a local mock. Plain script, no dependencies. */
(function () {
  "use strict";
  if (window.SurfacePhone) return;
  var ALPHA = "BCDFGHJKMNPQRSTVWXZ23456789", PREFIX = "surface-phone-", ICE = [{ urls: "stun:stun.cloudflare.com:3478" }];
  var FAST = 25, SLOW = 84, REST = 400, STALE = 1200, GONE = 5000;
  function rnd(n) { var s = "", a = new Uint32Array(n); crypto.getRandomValues(a); for (var i = 0; i < n; i++) s += ALPHA[a[i] % ALPHA.length]; return s; }
  function clean(c) { return String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6); }
  function lim(v, a, b) { v = +v; return v !== v ? 0 : v < a ? a : v > b ? b : v; }
  function r3(v) { return Math.round(v * 1000) / 1000; }
  function emitter() { var L = {}; return { on: function (e, f) { (L[e] = L[e] || []).push(f); }, emit: function (e, d) { (L[e] || []).forEach(function (f) { try { f(d); } catch (x) { console.warn("phone " + e, x); } }); } }; }

  /* the meeting place: a broadcast channel that comes back by itself */
  function channel(code, o, me, on) {
    var url = o.url, key = o.key || "", topic = "realtime:" + PREFIX + code, ws = null, ref = 1, hb = 0, wait = 800, closed = false, ready = false, T = 0;
    try { var t = localStorage.getItem("surface.room.url"); if (t) url = t; } catch (e) {}
    function raw(m) { if (ws && ws.readyState === 1) try { ws.send(JSON.stringify(m)); } catch (e) {} }
    function open() {
      if (closed) return;
      try { ws = new WebSocket(url + "?apikey=" + encodeURIComponent(key) + "&vsn=1.0.0"); } catch (e) { again(); return; }
      ws.onopen = function () {
        raw({ topic: topic, event: "phx_join", ref: "1", join_ref: "1", payload: { config: { broadcast: { ack: false, self: false }, presence: { key: "" }, private: false } } });
        clearInterval(hb); hb = setInterval(function () { raw({ topic: "phoenix", event: "heartbeat", payload: {}, ref: String(++ref) }); }, 20000);
      };
      ws.onmessage = function (e) {
        var m; try { m = JSON.parse(e.data); } catch (_) { return; }
        if (m.event === "phx_reply" && m.ref === "1" && m.topic === topic) { if (m.payload && m.payload.status === "ok") { ready = true; wait = 800; on.up(); } else { try { ws.close(); } catch (_) {} } return; }
        if (m.topic !== topic) return;
        if (m.event === "phx_error" || m.event === "phx_close") { try { ws.close(); } catch (_) {} return; }
        var p = m.event === "broadcast" && m.payload && m.payload.event === "p" && m.payload.payload;
        if (p && typeof p === "object" && typeof p.f === "string" && p.f !== me && (!p.to || p.to === me)) on.msg(p);
      };
      ws.onclose = function () { clearInterval(hb); if (closed) return; if (ready) on.down(); ready = false; again(); };
      ws.onerror = function () {};
    }
    function again() { clearTimeout(T); T = setTimeout(open, wait); wait = Math.min(wait * 1.7, 8000); }
    open();
    return { ready: function () { return ready; },
      send: function (t, d, to) { if (!ready) return false; var p = { t: t, f: me, d: d }; if (to) p.to = to; raw({ topic: topic, event: "broadcast", ref: String(++ref), join_ref: "1", payload: { type: "broadcast", event: "p", payload: p } }); return true; },
      close: function () { closed = true; clearTimeout(T); clearInterval(hb); try { ws && ws.close(); } catch (e) {} } };
  }
  /* a whole offer or answer in one message: its candidates are gathered first, for at most a second and a half */
  function gathered(pc) { return new Promise(function (ok) { if (pc.iceGatheringState === "complete") return ok(); var t = setTimeout(ok, 1500); pc.addEventListener("icegatheringstatechange", function () { if (pc.iceGatheringState === "complete") { clearTimeout(t); ok(); } }); }); }
  function peer() { try { return new RTCPeerConnection({ iceServers: ICE }); } catch (e) { return null; } }

  /* ---------- the screen ---------- */
  function host(code, o) {
    o = o || {}; code = clean(code);
    var E = emitter(), me = rnd(10), st = "connecting", who = null, at = -1e9, seq = -1, tx = 0, ty = 0, x = 0, y = 0, F = [], sh = null, pc = null, dc = null, path = null, ms = null, look = null, last = 0;
    function set(s) { if (s !== st) { st = s; E.emit("state", s); } }
    function setPath(p) { if (p !== path) { path = p; if (p !== "direct") ms = null; if (p) E.emit("path", p); } }
    function drop() { var a = pc; pc = dc = null; if (a) try { a.close(); } catch (e) {} setPath(null); }
    function free() { drop(); who = null; seq = -1; sh = null; tx = ty = 0; F = []; set(C.ready() ? "waiting" : "offline"); }
    function take(d) {   // everything the phone says, checked
      if (!Array.isArray(d) || !(d[0] > seq)) return;
      seq = d[0]; at = performance.now(); tx = lim(d[1], -1, 1); ty = lim(d[2], -1, 1);
      F = (Array.isArray(d[4]) ? d[4] : []).slice(0, 5).filter(Array.isArray).map(function (f) { return { id: lim(f[0], 0, 1e9) | 0, x: lim(f[1], 0, 1), y: lim(f[2], 0, 1) }; });
      var n = lim(d[3], 0, 1e9) | 0; if (sh != null && n > sh) E.emit("shake", n); sh = n; set("phone");
    }
    function offer(to) {
      drop(); var p = pc = peer(); if (!p) return;
      var c = p.createDataChannel("p", { ordered: false, maxRetransmits: 0 });
      c.onopen = function () { if (pc === p) { dc = c; setPath("direct"); if (look) c.send(JSON.stringify({ look: look })); } };
      c.onclose = function () { if (pc === p) { dc = null; setPath(null); } };
      c.onmessage = function (e) { if (pc !== p) return; var m; try { m = JSON.parse(e.data); } catch (_) { return; }
        if (Array.isArray(m)) take(m); else if (m && m.pong != null) { var v = performance.now() - m.pong; if (v >= 0 && v < 5000) ms = ms == null ? v : ms + (v - ms) * .3; } };
      p.createOffer().then(function (d) { return p.setLocalDescription(d); }).then(function () { return gathered(p); })
        .then(function () { if (pc === p) C.send("offer", p.localDescription.sdp, to); }).catch(function () {});
    }
    var C = channel(code, o, me, {
      up: function () { set(who ? "phone" : "waiting"); C.send("here", 1); },
      down: function () { if (path !== "direct") set("offline"); },
      msg: function (m) {
        if (m.t === "hi") {
          if (who && who !== m.f && performance.now() - at < GONE) { C.send("busy", 1, m.f); return; }
          if (who !== m.f) { free(); who = m.f; }
          at = performance.now(); C.send("ok", look, m.f); if (m.d) offer(m.f); return;
        }
        if (m.f !== who) { if (!who && m.t === "s") C.send("here", 1, m.f); return; }
        if (m.t === "answer" && pc && typeof m.d === "string" && pc.signalingState === "have-local-offer") pc.setRemoteDescription({ type: "answer", sdp: m.d }).catch(function () {});
        else if (m.t === "s") { take(m.d); if (path !== "direct") setPath("internet"); }
        else if (m.t === "bye") free();
      }
    });
    var tick = setInterval(function () {
      if (dc && dc.readyState === "open") try { dc.send(JSON.stringify({ ping: performance.now() })); } catch (e) {}
      if (who && performance.now() - at > GONE) { C.send("here", 1, who); free(); }   // told, so a phone that only slept says hi again
    }, 1000);
    return { on: E.on, code: code, state: function () { return st; }, path: function () { return path; }, ms: function () { return ms == null ? null : Math.round(ms); },
      look: function (d) { look = d; if (who) C.send("ok", d, who); },
      read: function () {
        var now = performance.now(), dt = last ? Math.min(.1, (now - last) / 1000) : 0, quiet = now - at > STALE, k = 1 - Math.exp(-dt * 14); last = now;
        if (quiet) F = [];
        x += ((quiet ? 0 : tx) - x) * k; y += ((quiet ? 0 : ty) - y) * k;
        return { on: st === "phone" && !quiet, x: x, y: y, fingers: F, age: now - at };
      },
      leave: function () { clearInterval(tick); C.send("bye", 1); drop(); C.close(); set("left"); } };
  }

  /* ---------- the phone ---------- */
  function play(code, o) {
    o = o || {}; code = clean(code);
    var E = emitter(), me = rnd(10), st = "connecting", pc = null, dc = null, path = null, seq = 0, shakes = 0, shakeAt = 0, raw = [0, 0], zero = null, ang = 0, has = false, FM = new Map(), nid = 1, lastS = "", lastT = 0, wantHi = 0;
    function set(s) { if (s !== st) { st = s; E.emit("state", s); } }
    function setPath(p) { if (p !== path) { path = p; E.emit("path", p); } }
    function drop() { var a = pc; pc = dc = null; if (a) try { a.close(); } catch (e) {} setPath("internet"); }
    function hi() { wantHi = performance.now(); C.send("hi", typeof RTCPeerConnection === "function" ? 1 : 0); }
    function tilt() { if (!has || !zero) return [0, 0]; return [lim((raw[0] - zero[0]) * 1.9, -1, 1), lim((raw[1] - zero[1]) * 1.9, -1, 1)]; }
    function onTilt(e) {
      if (e.beta == null || e.gamma == null) return; has = true;
      var b = e.beta * Math.PI / 180, g = e.gamma * Math.PI / 180, ax = Math.cos(b) * Math.sin(g), ay = Math.sin(b);
      var a = (screen.orientation && typeof screen.orientation.angle === "number" ? screen.orientation.angle : window.orientation || 0) * Math.PI / 180;
      raw = [ax * Math.cos(a) + ay * Math.sin(a), ay * Math.cos(a) - ax * Math.sin(a)]; if (!zero || a !== ang) { zero = raw; ang = a; }   // turned on its side: level starts again
    }
    function onShake(e) {
      var a = e.acceleration; if (!a || a.x == null) return; var t = performance.now();
      if (Math.hypot(a.x, a.y, a.z) > 17 && t - shakeAt > 700) { shakeAt = t; shakes++; E.emit("shake", shakes); }
    }
    function motion() {
      var A = window.DeviceOrientationEvent, B = window.DeviceMotionEvent;
      if (!A) return Promise.resolve(false);
      var ask = [A, B].map(function (K) { return K && typeof K.requestPermission === "function" ? K.requestPermission().catch(function () { return "denied"; }) : "granted"; });   // both inside the one tap
      return Promise.all(ask).then(function (r) {
        if (r[0] !== "granted") return false;
        removeEventListener("deviceorientation", onTilt); addEventListener("deviceorientation", onTilt);
        if (r[1] === "granted") { removeEventListener("devicemotion", onShake); addEventListener("devicemotion", onShake); }
        return new Promise(function (ok) { var n = 0; (function look() { if (has || n++ > 15) ok(has); else setTimeout(look, 100); })(); });   // a laptop has the event but never a reading
      });
    }
    var C = channel(code, o, me, {
      up: function () { hi(); },
      down: function () { if (path !== "direct") set("reconnecting"); },
      msg: function (m) {
        if (m.t === "here") { drop(); hi(); }
        else if (m.t === "ok") { set("open"); if (m.d) E.emit("look", m.d); if (!path) setPath("internet"); }
        else if (m.t === "busy") set("busy");
        else if (m.t === "bye") { drop(); set("gone"); }
        else if (m.t === "offer" && typeof m.d === "string") {
          drop(); var p = pc = peer(); if (!p) return;
          p.ondatachannel = function (e) { var c = e.channel;
            c.onopen = function () { if (pc === p) { dc = c; setPath("direct"); set("open"); } };
            if (c.readyState === "open") c.onopen();
            c.onclose = function () { if (pc === p) { drop(); hi(); } };
            c.onmessage = function (v) { var d; try { d = JSON.parse(v.data); } catch (_) { return; } if (d && d.ping != null) try { c.send(JSON.stringify({ pong: d.ping })); } catch (_) {} if (d && d.look) E.emit("look", d.look); }; };
          p.setRemoteDescription({ type: "offer", sdp: m.d }).then(function () { return p.createAnswer(); }).then(function (a) { return p.setLocalDescription(a); })
            .then(function () { return gathered(p); }).then(function () { if (pc === p) C.send("answer", p.localDescription.sdp, m.f); }).catch(function () {});
        }
      }
    });
    function step() {
      var now = performance.now(), direct = dc && dc.readyState === "open", t = tilt(), f = []; FM.forEach(function (v) { f.push([v[0], r3(v[1]), r3(v[2])]); });
      if (st !== "open") { if (now - wantHi > 2500) hi(); return; }
      var body = [r3(t[0]), r3(t[1]), shakes, f], s = JSON.stringify(body), gap = now - lastT;
      if (gap < (direct ? FAST : SLOW) - 4 || (s === lastS && gap < REST)) return;
      lastS = s; lastT = now; var m = [++seq].concat(body);
      if (direct) { if (dc.bufferedAmount < 2000) try { dc.send(JSON.stringify(m)); } catch (e) {} } else C.send("s", m);
    }
    var T = setInterval(step, FAST);
    return { on: E.on, code: code, state: function () { return st; }, path: function () { return path; }, motion: motion, tilt: tilt, fingers: function () { var a = []; FM.forEach(function (v) { a.push({ x: v[1], y: v[2] }); }); return a; },
      level: function () { zero = raw; },
      bind: function (el) {
        el.style.touchAction = "none";
        function p(e) { var r = el.getBoundingClientRect(); return [lim((e.clientX - r.left) / Math.max(1, r.width), 0, 1), lim((e.clientY - r.top) / Math.max(1, r.height), 0, 1)]; }
        el.addEventListener("pointerdown", function (e) { if (FM.size >= 5) return; try { el.setPointerCapture(e.pointerId); } catch (_) {} var q = p(e); FM.set(e.pointerId, [nid++, q[0], q[1]]); e.preventDefault(); });
        el.addEventListener("pointermove", function (e) { var v = FM.get(e.pointerId); if (v) { var q = p(e); v[1] = q[0]; v[2] = q[1]; } });
        ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (n) { el.addEventListener(n, function (e) { FM.delete(e.pointerId); }); });
      },
      leave: function () { clearInterval(T); removeEventListener("deviceorientation", onTilt); removeEventListener("devicemotion", onShake); C.send("bye", 1); drop(); C.close(); set("left"); } };
  }
  window.SurfacePhone = { host: host, play: play, code: function () { return rnd(6); }, clean: clean, version: "0.1.0" };
})();
