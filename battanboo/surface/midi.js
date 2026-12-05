/* Surface · MIDI: one way in for every controller, learned once (Dimitry, 4 Dec 2026: "Shared midi yes!").

   A tool lists what can be played (controls); a knob, fader, pad, key or hand on the Sway is bound to one by
   learning: start learning a control, move the thing. Notes also arrive as notes, for instruments that play them.
   Battanboo had this first (11-12 Nov: learn in place, pads in order, a mapping per device); this module is that
   engine lifted into the kit, with its storage format kept, so Battanboo, the Grain and Chord benches and Current
   share one way of doing it. Each tool keeps its own way of showing it (Battanboo paints shapes over its controls).

   SET UP
     SurfaceMIDI.mount({
       key,               this tool's map lives in localStorage surface.midi.<key> (or give store / devStore)
       store, devStore,   exact storage keys (Battanboo: battanboo.midimap, battanboo.mididev)
       perDevice,         true: a learned control remembers the device too (two controllers may share numbers);
                          false (default): any device with that channel and number plays it (USB or Bluetooth alike)
       controls,          a function returning [{id, label, set(v), press(), release()}], asked fresh each message;
                          or register them one by one with control() below
       onSeen(text), onActivity(), onDevices(devs, changed), onLearned({id, key, done, inOrder, label}), onChange()   hooks
     })
     SurfaceMIDI.start({again}) -> Promise<[device names]>   asks the browser (Chrome, Edge; Safari has no Web MIDI).
                          again: ask even when already connected (that is what revives a dropped controller)
   CONTROLS
     SurfaceMIDI.control({id, label, kind:'range'|'press', set(v 0..1), press(), release()})   register; again replaces
     SurfaceMIDI.controls()    [{id, label, press: bool, bound: 'CC 20 . ch 1' or null}]
   LEARNING
     learn(id) / learning() / cancel()   the next message binds to that control (a note cannot hold a slider)
     learnInOrder([ids]) / order()       pads in order: each pad hit binds the next id; order() -> {i, n, id} or null
     unbind(id) / forget() / keyOf(id) / describe(key, withDevice) / boundAt(ch 1-16, 'n36'|'cc20'|'pb'|'at')
     map() the live map {key: {id, dn}}; setMap(obj) replaces it (a layout preset); save() after changing map() by hand
     button(el, id)   makes el a Learn button for id ("Move it..." while learning, then what it is bound to)
   DEVICES
     devices() [{id, name, on}]; deviceOn(id, bool); connected()
   EVENTS AND TEXT
     on('note'|'cc'|'bend'|'pressure'|'message'|'learned'|'devices', fn)
        note {note, vel 0..1, on, ch 1-16, dev}; cc {cc, v 0..1, raw, ch, dev}; message {text}
     log()   the last 12 messages as text; seen()   the last "Last heard" line
     feed(message, input)   push a message in by hand (tests, virtual controllers): feed({data:[0xb0,20,64]})
     exportMap() / importMap(json)   surface-midi/1 JSON;  maps() / saveMap(name) / loadMap(name)   named maps
     keys()   every SurfaceKeys action becomes a press control (key:<id>)

   KEYS: device|channel|source, as Battanboo stores them: channel 0-15, source a CC number ("20"), a note ("n36"),
   "pb" (pitch bend) or "at" (pressure); device "*" hears any device. A press control is pressed by a note-on, or by
   a CC crossing the middle (64) upward, and released by the note-off or the CC falling back.
   Plain script, window.SurfaceMIDI, no dependencies, ASCII only. */
(function () {
  "use strict";
  if (window.SurfaceMIDI) return;
  var KM = "surface.midi.default", KD = KM + ".dev", per = false, provider = null, hooks = {};
  var map = {}, off = {}, REG = {}, ORDER = [], H = {}, LOG = [], seenTxt = "", acc = null, devs = [],
    learnId = null, seq = null, seqI = 0, prevV = {}, BTNS = [];
  function jget(k, d) { try { var v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } }
  function save() { try { localStorage.setItem(KM, JSON.stringify(map)); } catch (e) {} paint(); call("onChange"); }
  function call(h, a, b) { if (hooks[h]) try { hooks[h](a, b); } catch (e) {} }
  function emit(t, x) { (H[t] || []).forEach(function (f) { try { f(x); } catch (e) {} }); }
  function load() {
    map = jget(KM, {}) || {}; off = jget(KD, {}) || {};
    var ch = false;
    Object.keys(map).forEach(function (k) {
      var v = map[k];
      if (typeof v === "string") { map[k] = v = { id: v }; ch = true; }
      if (k.indexOf("|") < 0) { var p = k.split(":"); map["*|" + p[0] + "|" + p[1]] = v; delete map[k]; ch = true; return; }   /* Battanboo before 12 Nov */
      var m = /^(\d+)\|(cc(\d+)|n\d+|pb|at)$/.exec(k);   /* the benches' first format, 4 Dec: "1|cc20" */
      if (m) { map["*|" + (m[1] - 1) + "|" + (m[3] != null ? m[3] : m[2])] = v; delete map[k]; ch = true; }
    });
    if (ch) try { localStorage.setItem(KM, JSON.stringify(map)); } catch (e) {}
  }
  function list() { return provider ? (provider() || []) : ORDER.map(function (id) { return REG[id]; }).filter(Boolean); }
  function find(id) { var L = list(); for (var i = 0; i < L.length; i++) if (L[i].id === id) return L[i]; return null; }
  function isPress(c) { return !!c && (c.kind === "press" || (!!c.press && !c.set)); }
  var kindOf = function (s) { return s === "pb" ? "Bend" : s === "at" ? "Pressure" : s[0] === "n" ? "Note" : "CC"; };
  var numOf = function (s) { return s === "pb" || s === "at" ? "" : s[0] === "n" ? s.slice(1) : s; };
  function devName(k) { var d = k.split("|")[0]; for (var i = 0; i < devs.length; i++) if (devs[i].id === d) return devs[i].name; return (map[k] && map[k].dn) || ""; }
  function shortN(n) { return String(n || "").replace(/\b(midi|usb|device|controller)\b/ig, "").replace(/\s+/g, " ").trim().slice(0, 12); }
  function describe(k, full) { var p = k.split("|"), s = p[2], dn = p[0] === "*" || !full ? "" : shortN(devName(k)), n = numOf(s);
    return kindOf(s) + (n ? " " + n : "") + " · ch " + (+p[1] + 1) + (dn ? " · " + dn : ""); }
  function keyOf(id) { for (var k in map) if (map[k] && map[k].id === id) return k; return null; }
  function paint() { BTNS.forEach(function (b) { var k = keyOf(b.id), l = learnId === b.id;
    b.el.textContent = l ? "Move it…" : k ? describe(k) : "Learn";
    b.el.classList.toggle("learning", l); b.el.classList.toggle("bound", !!k); b.el.setAttribute("aria-pressed", l ? "true" : "false"); }); }
  function msg(inp, m) {
    if (!m) { m = inp; inp = null; }
    inp = inp || { id: "*", name: "" };
    var d = m.data, st = d[0], t = st & 0xf0, ch = st & 15, dev = inp.name || "MIDI";
    if (off[inp.id]) return;
    var src, val = 0, dn = false, up = false, text;
    if (t === 0xb0) { src = "" + d[1]; val = d[2] / 127; text = "CC " + d[1] + " = " + d[2]; emit("cc", { cc: d[1], v: val, raw: d[2], ch: ch + 1, dev: dev }); }
    else if (t === 0x90 && d[2] > 0) { src = "n" + d[1]; val = d[2] / 127; dn = true; text = "note " + d[1] + " on, velocity " + d[2]; }
    else if (t === 0x80 || t === 0x90) { src = "n" + d[1]; up = true; text = "note " + d[1] + " off"; }
    else if (t === 0xe0) { src = "pb"; val = ((d[2] << 7) | d[1]) / 16383; text = "pitch bend " + (val * 2 - 1).toFixed(2); emit("bend", { v: val, ch: ch + 1, dev: dev }); }
    else if (t === 0xd0) { src = "at"; val = d[1] / 127; text = "pressure " + d[1]; emit("pressure", { v: val, ch: ch + 1, dev: dev }); }
    else return;
    var line = dev + "  ch " + (ch + 1) + "  " + text; LOG.unshift(line); if (LOG.length > 12) LOG.length = 12; emit("message", { text: line });
    call("onActivity");
    var dk = inp.id + "|" + ch + "|" + src, ak = "*|" + ch + "|" + src;
    if (!up) { seenTxt = "Last heard: " + describe(dk, true) + " = " + (src === "pb" ? Math.round(val * 16383) : Math.round(val * 127)); call("onSeen", seenTxt); }
    if (learnId) {
      if (up) return;
      var L = find(learnId); if (L && !isPress(L) && src[0] === "n") return;   /* a pad cannot hold a slider; move a knob */
      Object.keys(map).forEach(function (k) { if (map[k].id === learnId || k === dk || k === ak) delete map[k]; });
      var key = per && inp.id !== "*" ? dk : ak; map[key] = { id: learnId, dn: inp.name || "" }; prevV[dk] = val;
      var lid = learnId, done = true, inOrder = !!seq;
      if (seq && ++seqI < seq.length) { learnId = seq[seqI]; done = false; } else { seq = null; learnId = null; }
      save(); var ev = { id: lid, key: key, done: done, inOrder: inOrder, label: L ? L.label : lid }; call("onLearned", ev); emit("learned", ev); return;
    }
    if (src[0] === "n") emit("note", { note: d[1], vel: dn ? val : 0, on: dn, ch: ch + 1, dev: dev });
    var mm = map[dk] || map[ak]; if (!mm) return; var c = find(mm.id); if (!c) return;
    if (isPress(c)) {
      if (src[0] === "n") { if (dn) { if (c.press) c.press(); } else if (up && c.release) c.release(); return; }
      var w = prevV[dk] || 0; prevV[dk] = val;
      if (val >= 0.5 && w < 0.5) { if (c.press) c.press(); } else if (val < 0.5 && w >= 0.5 && c.release) c.release();
      return;
    }
    if (!up && src[0] !== "n" && c.set) c.set(val);
  }
  function hook() {
    if (!acc) return [];
    var was = devs.map(function (x) { return x.name; }).join("|"); devs = [];
    acc.inputs.forEach(function (i) { i.onmidimessage = function (m) { msg(i, m); }; devs.push({ id: i.id, name: i.name || "Controller" }); });
    var now = devs.map(function (x) { return x.name; }).join("|"), names = devs.map(function (x) { return x.name; });
    call("onDevices", api.devices(), now !== was); emit("devices", names); return names;
  }
  var api = {
    mount: function (o) {
      o = o || {}; KM = o.store || ("surface.midi." + (o.key || "default")); KD = o.devStore || (KM + ".dev");
      per = !!o.perDevice; provider = typeof o.controls === "function" ? o.controls : null;
      ["onSeen", "onActivity", "onDevices", "onLearned", "onChange"].forEach(function (h) { if (o[h]) hooks[h] = o[h]; });
      load(); paint(); return api;
    },
    start: function (o) {
      if (!navigator.requestMIDIAccess) return Promise.reject(new Error("This browser has no Web MIDI. Chrome or Edge on a Mac or a PC has it; Safari does not."));
      if (acc && !(o && o.again)) return Promise.resolve(hook());
      return navigator.requestMIDIAccess().then(function (a) { if (acc && acc !== a) acc.onstatechange = null; acc = a; a.onstatechange = hook; return hook(); });
    },
    connected: function () { return !!acc; },
    devices: function () { return devs.map(function (x) { return { id: x.id, name: x.name, on: !off[x.id] }; }); },
    deviceOn: function (id, on) { if (on) delete off[id]; else off[id] = 1; try { localStorage.setItem(KD, JSON.stringify(off)); } catch (e) {} call("onChange"); return api; },
    control: function (c) { if (!c || !c.id) return api; if (!REG[c.id]) ORDER.push(c.id); REG[c.id] = c; paint(); return api; },
    controls: function () { return list().map(function (c) { var k = keyOf(c.id); return { id: c.id, label: c.label || c.id, press: isPress(c), bound: k ? describe(k) : null }; }); },
    learn: function (id) { learnId = learnId === id ? null : id; seq = null; paint(); return api; },
    learning: function () { return learnId; },
    cancel: function () { learnId = null; seq = null; paint(); return api; },
    learnInOrder: function (ids) { var have = {}; list().forEach(function (c) { have[c.id] = 1; });
      seq = ids.filter(function (id) { return have[id]; }); seqI = 0; learnId = seq.length ? seq[0] : null; if (!seq.length) seq = null; paint(); return api; },
    order: function () { return seq ? { i: seqI, n: seq.length, id: seq[seqI] } : null; },
    unbind: function (id) { var k = keyOf(id); if (k) { delete map[k]; save(); } return api; },
    forget: function () { map = {}; learnId = null; seq = null; save(); return api; },
    keyOf: keyOf, describe: describe,
    boundAt: function (ch, src) { var s = /^cc\d+$/.test(src) ? src.slice(2) : src, tail = "|" + (ch - 1) + "|" + s;
      for (var q in map) if (q.slice(q.indexOf("|")) === tail) return map[q].id; return null; },
    map: function () { return map; },
    setMap: function (o) { map = o || {}; save(); return api; },
    save: save,
    button: function (el, id) { BTNS.push({ el: el, id: id }); el.addEventListener("click", function () { api.learn(id); }); paint(); return el; },
    on: function (t, f) { (H[t] = H[t] || []).push(f); return api; },
    log: function () { return LOG.join("\n"); },
    seen: function () { return seenTxt; },
    feed: function (m, inp) { msg(inp || { id: "*", name: "Test" }, m); },
    exportMap: function () { return JSON.stringify({ format: "surface-midi/1", map: map }); },
    importMap: function (j) { try { var o = typeof j === "string" ? JSON.parse(j) : j; if (o && o.map) { map = o.map; save(); return true; } } catch (e) {} return false; },
    maps: function () { return Object.keys(jget(KM + ".named", {})); },
    saveMap: function (name) { var all = jget(KM + ".named", {}); all[name] = map; try { localStorage.setItem(KM + ".named", JSON.stringify(all)); } catch (e) {} return api; },
    loadMap: function (name) { var m = jget(KM + ".named", {})[name]; if (m) { map = JSON.parse(JSON.stringify(m)); save(); } return api; },
    keys: function () { if (!window.SurfaceKeys || !SurfaceKeys.actions) return api;
      SurfaceKeys.actions().forEach(function (a) { api.control({ id: "key:" + a.id, label: a.d || a.id, kind: "press", press: function () { SurfaceKeys.run(a.id); } }); }); return api; }
  };
  load();
  window.SurfaceMIDI = api;
})();
