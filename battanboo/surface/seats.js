/* Surface · Seats — share a tool's channels among the people in a room, with a queue and turns (Dimitry, 23 Dec 2026:
   "if there was only one controlling the app ... they had full control of all the channels, but as more people joined,
   channels would be subdivided ... if people left, the reverse would happen automatically ... and a queue, like waiting
   for an order at a fast food restaurant").

   Built on room.js. The room's LEADER is the host: the only one who deals seats, so two phones never disagree. Everyone
   else asks for a seat and is told what they hold. Sound and score stay the tool's own business: Seats only says who
   plays which channels.

     const seats = SurfaceSeats.attach(room, {
       units: 8,                 // how many channels (or groups of channels: a unit is what one player gets at least)
       preset: "gallery",        // solo | jam | gallery | festival (below), or "off" (the default: nothing is dealt until
                                 // the host calls set({ preset })); any field can be overridden here
       hostPlays: true,          // the host's own device holds a seat (false: a screen that only shows the room)
       hostKeeps: false,         // true: the host is never rotated out or idled (a performer leading the room); by
                                 // default a host that plays takes turns like everyone else
     });
     seats.want(true)            // ask for a seat (a QR visitor: on arriving); want(false) gives it up and leaves the line
     seats.again() / seats.out() // after a turn: back to the end of the line, or done
     seats.act()                 // "still playing": call on a touch (throttled here); idle players lose their seat when others wait
     seats.on("me", m => …)      // { units: [..], ticket, place, eta, warn, ask, serving } this device's own state
     seats.on("state", s => …)   // the whole room: { seats: {id: [units]}, queue: [{ id, n }], serving, warn: {id: endsAt}, ask: [ids] }
     seats.set({ preset, max, units, pin })   // host: change the rules (pin: { peerId: [units] } keeps a part for someone);
                                              // { preset: "off" } stops dealing: everyone hears { units: null }
     seats.kick(id)              // host: give someone's seat to the next in line
     SurfaceSeats.core(opts)     // the dealer itself, with no network and an explicit clock (the simulator tests this)

   PRESETS (named, so nobody tunes knobs):
     solo      one seat with everything; a line behind it; 3-minute turns, the longest seated goes next
     jam       up to 8 seats sharing the units; no turns (a line only when every seat is taken)
     gallery   up to 4 seats; 3-minute turns; the longest seated rotates out
     festival  up to 6 seats; 90-second turns; a random seated player rotates out
   Common: a player who vanishes keeps the seat for `grace` (10 s); while someone waits, a player with no touch for
   `idle` (30 s) is moved out; a player told their turn is ending has `warn` (15 s); after a turn, `askFor` (20 s) to
   choose "again" or "done" (no answer: done, they walked away).

   DEALING (the rule that keeps parts from jumping): k seated players share n units; everyone gets floor(n/k) and the
   first n mod k (those already holding the most) one more. Each keeps what they hold up to that share; anyone over gives
   back from the end of their list; anyone under takes the free units nearest their own. So a joiner takes a fair share
   from whoever held most, a leaver's units go to whoever holds least, and nobody else moves. A unit pinned to a seated
   player is their whole part (a fixed part, outside the sharing); pinned to someone absent, it is dealt as usual.

   MESSAGES (room.tool, kind "seats"): host → all { s: state } on change and every 3 s; player → host { w: 1|0 } want,
   { a: 1 } act, { r: "again"|"out" } answer. The host ignores anything about a player sent by someone else. */
(function () {
  "use strict";
  var PRESETS = {
    solo:     { max: 1, turn: 180, policy: "longest" },
    jam:      { max: 8, turn: 0,   policy: "none" },
    gallery:  { max: 4, turn: 180, policy: "longest" },
    festival: { max: 6, turn: 90,  policy: "random" }
  };
  var BASE = { grace: 10, idle: 30, warn: 15, askFor: 20 };
  function rules(o) { var p = PRESETS[o && o.preset] || PRESETS.jam; return Object.assign({}, BASE, p, o || {}, { preset: (o && PRESETS[o.preset]) ? o.preset : "jam" }); }

  /* THE DEALER: n units, the seated in seat order, what each held before, pins → { id: [units] } */
  function deal(n, seated, prev, pin) {
    var out = {}, taken = {}, k = seated.length; if (!k || n <= 0) return out;
    pin = pin || {};
    seated.forEach(function (id) { out[id] = []; (pin[id] || []).forEach(function (u) { if (u >= 0 && u < n && !taken[u]) { taken[u] = 1; out[id].push(u); } }); });
    /* a pinned player's part is fixed: only the others share what is left */
    var fixed = seated.filter(function (id) { return out[id].length > 0; });
    seated = seated.filter(function (id) { return !out[id].length; }); k = seated.length;
    if (!k) { fixed.forEach(function (id) { out[id].sort(function (a, b) { return a - b; }); }); return out; }
    var free = 0; for (var u = 0; u < n; u++) if (!taken[u]) free++;
    var base = Math.floor(free / k), extra = free % k;
    /* who gets one more: whoever already holds the most (fewest moves), then seat order */
    var held = function (id) { return (prev[id] || []).filter(function (u) { return u < n && !taken[u]; }).length; };
    var order = seated.slice().sort(function (a, b) { return held(b) - held(a) || seated.indexOf(a) - seated.indexOf(b); });
    var want = {}; order.forEach(function (id, i) { want[id] = base + (i < extra ? 1 : 0); });
    /* keep what you hold, up to your share (from the front of your list) */
    seated.forEach(function (id) { var got = 0; (prev[id] || []).forEach(function (u) { if (u < n && !taken[u] && got < want[id]) { taken[u] = 1; out[id].push(u); got++; } }); want[id] -= got; });
    /* the short take the free units nearest their own, fewest first */
    var short = seated.filter(function (id) { return want[id] > 0; });
    while (short.length) {
      short.sort(function (a, b) { return want[b] - want[a] || seated.indexOf(a) - seated.indexOf(b); });
      var id = short[0], mine = out[id], best = -1, bd = Infinity;
      for (var v = 0; v < n; v++) if (!taken[v]) {
        var d = mine.length ? Math.min.apply(null, mine.map(function (m) { return Math.abs(m - v); })) : v;
        if (d < bd) { bd = d; best = v; }
      }
      if (best < 0) break;
      taken[best] = 1; mine.push(best); want[id]--;
      short = short.filter(function (x) { return want[x] > 0; });
    }
    seated.concat(fixed).forEach(function (id) { out[id].sort(function (a, b) { return a - b; }); });
    return out;
  }

  /* THE HOST'S STATE, with an explicit clock (seconds) and an injectable random, so it can be simulated */
  function core(o) {
    var R = rules(o), rnd = (o && o.random) || Math.random, hostId = o && o.host;
    var P = {};          // id → { id, name, here, gone, sat, act, want }
    var seated = [], queue = [], warn = {}, ask = {}, seats = {}, tick = 0, served = 0, lastRot = 0, ver = 0;
    function p(id) { return P[id] || (P[id] = { id: id, name: "", here: true, gone: 0, sat: 0, act: 0, want: false }); }
    function cap() { var c = Math.max(1, Math.min(R.max | 0 || 1, R.units | 0 || 1)); return c; }
    function redeal() {
      var pin = R.pin || {}, nxt = deal(R.units | 0, seated, seats, pin);
      if (JSON.stringify(nxt) !== JSON.stringify(seats)) { seats = nxt; ver++; }
    }
    function seat(id, t) { var x = p(id); queue = queue.filter(function (q) { return q.id !== id; }); if (seated.indexOf(id) < 0) { seated.push(id); x.sat = t; x.act = t; served = Math.max(served, x.n || 0); ver++; } }
    function unseat(id) { var i = seated.indexOf(id); if (i >= 0) { seated.splice(i, 1); delete warn[id]; ver++; } }
    function line(id, t) { var x = p(id); if (seated.indexOf(id) >= 0 || queue.some(function (q) { return q.id === id; })) return; x.n = ++tick; queue.push({ id: id, n: x.n }); ver++; }
    function fill(t) { while (seated.length < cap() && queue.length) seat(queue[0].id, t); }
    var api = {
      rules: function () { return R; },
      set: function (o2, t) { R = rules(Object.assign({}, R, o2)); if (o2 && o2.preset && PRESETS[o2.preset]) Object.assign(R, PRESETS[o2.preset], o2); while (seated.length > cap()) { var out = api.longest(); unseat(out); line(out, t); } fill(t); redeal(); ver++; },
      want: function (id, on, t, name) { var x = p(id); if (name != null) x.name = String(name).slice(0, 24); x.here = true; x.gone = 0; x.want = !!on;
        if (on) { delete ask[id]; if (seated.indexOf(id) < 0) { line(id, t); fill(t); } }
        else { unseat(id); queue = queue.filter(function (q) { return q.id !== id; }); delete ask[id]; fill(t); }
        redeal(); },
      act: function (id, t) { if (P[id]) P[id].act = t; },
      answer: function (id, r, t) { if (!ask[id]) return; delete ask[id]; ver++; if (r === "again") { line(id, t); fill(t); redeal(); } else p(id).want = false; },
      here: function (id, isHere, t) { var x = P[id]; if (!x) return; if (isHere) { x.here = true; x.gone = 0; } else if (x.here) { x.here = false; x.gone = t; } },
      kick: function (id, t) { if (seated.indexOf(id) < 0) return; unseat(id); ask[id] = t + R.askFor; fill(t); redeal(); },
      longest: function () { var s = seated.filter(function (id) { return !(R.hostKeeps && id === hostId && seated.length > 1); }); s.sort(function (a, b) { return P[a].sat - P[b].sat; }); return s[0] || seated[0]; },
      tick: function (t) {
        /* gone past the grace: the seat (or the place in line) goes */
        Object.keys(P).forEach(function (id) { var x = P[id]; if (!x.here && x.gone && t - x.gone >= R.grace) { unseat(id); queue = queue.filter(function (q) { return q.id !== id; }); delete ask[id]; x.want = false; x.gone = 0; ver++; } });
        /* answers not given: done */
        Object.keys(ask).forEach(function (id) { if (t >= ask[id]) { delete ask[id]; p(id).want = false; ver++; } });
        fill(t);
        var waiting = queue.length > 0, keeps = function (id) { return R.hostKeeps && id === hostId; };
        if (waiting) {
          /* idle while others wait */
          seated.slice().forEach(function (id) { if (!keeps(id) && !warn[id] && t - (P[id].act || P[id].sat) >= R.idle) { unseat(id); ask[id] = t + R.askFor; ver++; } });
          /* a turn ends: warn first */
          if (R.turn > 0 && !Object.keys(warn).length) {
            var cand = seated.filter(function (id) { return !keeps(id) && t - P[id].sat >= R.turn; }), pick = null;
            if (R.policy === "longest" && cand.length) pick = cand.sort(function (a, b) { return P[a].sat - P[b].sat; })[0];
            else if (R.policy === "random" && cand.length && t - lastRot >= R.turn / Math.max(1, seated.length)) pick = cand[Math.floor(rnd() * cand.length) % cand.length];
            if (pick) { warn[pick] = t + R.warn; lastRot = t; ver++; }
          }
        } else if (Object.keys(warn).length) { warn = {}; ver++; }   // nobody waits any more: the warning is lifted
        Object.keys(warn).forEach(function (id) { if (t >= warn[id]) { delete warn[id]; unseat(id); ask[id] = t + R.askFor; ver++; } });
        fill(t);
        redeal();
        return api.state(t);
      },
      state: function (t) {
        var q = queue.map(function (x) { return { id: x.id, n: x.n }; }), w = {}, a = Object.keys(ask);
        for (var k in warn) w[k] = warn[k];
        return { v: ver, units: R.units | 0, preset: R.preset, max: cap(), turn: R.turn, seats: JSON.parse(JSON.stringify(seats)), order: seated.slice(), queue: q, serving: served, warn: w, ask: a, t: t };
      },
      players: function () { return P; }
    };
    redeal();
    return api;
  }

  /* what one player sees in a state */
  function mine(s, id) {
    if (!s) return { units: null, ticket: 0, place: 0, eta: 0, warn: 0, ask: false, serving: 0 };
    var qi = -1; (s.queue || []).forEach(function (q, i) { if (q.id === id) qi = i; });
    var seatsN = Math.max(1, s.max || 1), turn = s.turn || 0;
    return {
      units: s.seats && s.seats[id] ? s.seats[id].slice() : null,
      ticket: qi >= 0 ? s.queue[qi].n : 0, place: qi + 1,
      eta: qi >= 0 && turn ? (Math.floor(qi / seatsN) + 1) * turn : 0,   // a rough wait in seconds (whole turns ahead)
      warn: s.warn && s.warn[id] ? s.warn[id] - s.t : 0,
      ask: (s.ask || []).indexOf(id) >= 0, serving: s.serving || 0, seated: !!(s.seats && s.seats[id])
    };
  }

  /* ON A ROOM: whoever leads runs the dealer; everyone listens to it */
  function attach(room, o) {
    o = o || {};
    var L = {}, st = null, C = null, on = !!(o.preset && o.preset !== "off"), wantOn = false, lastAct = 0, sent = "", beat = 0, myId = function () { return room.me && room.me.id; };
    function emit(ev, d) { (L[ev] || []).forEach(function (f) { try { f(d); } catch (e) { console.warn("seats " + ev, e); } }); }
    var now = function () { return performance.now() / 1000; };
    function hostCore() {
      if (C || !on) return C;
      C = core(Object.assign({}, o, { host: myId() }));
      if (o.hostPlays !== false) C.want(myId(), true, now(), room.me && room.me.name);
      (room.peers() || []).forEach(function (p) { if (!p.me) C.here(p.id, true, now()); });
      return C;
    }
    function publish(force) {
      if (!room.isLeader() || !on || !hostCore()) return;
      var s = C.tick(now()), k = s.v + ":" + JSON.stringify(s.warn) + s.ask.join();
      if (force || k !== sent || performance.now() - beat > 3000) { sent = k; beat = performance.now(); room.tool("seats", { s: s }); }
      show(s);
    }
    function show(s) { st = s; emit("state", s); emit("me", mine(s, myId())); }
    room.on("tool", function (e) {
      if (!e || e.k !== "seats" || !e.d) return;
      if ("s" in e.d) { if (!room.isLeader() && room.leader() === e.id) show(e.d.s || null); return; }
      if (!room.isLeader() || !on) return;
      var c = hostCore(), t = now();
      if ("w" in e.d) c.want(e.id, !!e.d.w, t, e.name);
      if (e.d.a) c.act(e.id, t);
      if (e.d.r) c.answer(e.id, e.d.r, t);
      publish(true);
    });
    room.on("peers", function (list) {
      if (!room.isLeader() || !on) return;
      var c = hostCore(), t = now(), ids = {}; (list || []).forEach(function (p) { ids[p.id] = 1; if (!p.me) c.here(p.id, true, t); });
      Object.keys(c.players()).forEach(function (id) { if (!ids[id]) c.here(id, false, t); });
      publish();
    });
    room.on("leader", function (e) {
      /* a new host starts its own dealer from the last state it heard, so seats survive a handover */
      if (e && e.me) { var last = st; C = null; if (!last) return; on = true; o = Object.assign({}, o, { preset: last.preset, units: last.units, max: last.max, turn: last.turn }); var c = hostCore(); if (last.order) { last.order.forEach(function (id) { if (id !== myId()) c.want(id, true, now()); }); (last.queue || []).forEach(function (q) { c.want(q.id, true, now()); }); } publish(true); }
      else if (wantOn) send({ w: 1 });
    });
    room.on("hello", function () { if (on) publish(true); });
    function send(d) { if (room.isLeader()) { if (!on) return; var c = hostCore(), t = now(); if ("w" in d) c.want(myId(), !!d.w, t, room.me && room.me.name); if (d.a) c.act(myId(), t); if (d.r) c.answer(myId(), d.r, t); publish(true); } else room.tool("seats", d); }
    var timer = setInterval(function () { if (room.isLeader()) publish(); else if (wantOn && st && !mine(st, myId()).seated && !mine(st, myId()).ticket && !mine(st, myId()).ask) send({ w: 1 }); }, 1000);
    var api = {
      want: function (on) { wantOn = on !== false; send({ w: wantOn ? 1 : 0 }); return api; },
      act: function () { var t = performance.now(); if (t - lastAct < 4000) return; lastAct = t; send({ a: 1 }); },
      again: function () { wantOn = true; send({ r: "again" }); },
      out: function () { wantOn = false; send({ r: "out" }); },
      /* host: change the rules; { preset: "off" } stops sharing (everyone gets their own part back) */
      set: function (x) {
        if (!room.isLeader()) return false; x = x || {};
        if (x.preset === "off") { on = false; C = null; o = Object.assign({}, o, x); room.tool("seats", { s: null }); show(null); return true; }
        o = Object.assign({}, o, x);
        if (!on) { on = true; hostCore(); } else hostCore().set(x, now());
        publish(true); return true;
      },
      kick: function (id) { if (!room.isLeader() || !on) return false; hostCore().kick(id, now()); publish(true); return true; },
      on: function (ev, f) { (L[ev] = L[ev] || []).push(f); if (ev === "me") f(mine(st, myId())); if (st && ev === "state") f(st); return api; },
      active: function () { return !!st; },
      state: function () { return st; }, me: function () { return mine(st, myId()); },
      stop: function () { clearInterval(timer); if (room.isLeader() && on) room.tool("seats", { s: null }); C = null; on = false; }
    };
    if (room.isLeader()) { hostCore(); publish(true); }
    return api;
  }

  window.SurfaceSeats = { attach: attach, core: core, deal: deal, mine: mine, PRESETS: PRESETS, version: "1.0.0" };
})();
