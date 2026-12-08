/* Surface · State — the one save list (Dimitry, 8 Dec 2026: "How can we make things like chords and specific design shapes
   maintain consistency across page reloads and import exports?"; then: one file, links carry them too, into the kit now, and
   "still subsets for partial data as useful").

   A tool's state was saved in dozens of places, each feature deciding for itself, so a new feature (chord shapes) could be
   forgotten by the reload, the link and the file all at once. Here every feature signs up ONCE, with a name, a version, what it
   holds (get), how to put it back (set) and how to check what arrives (check). The reload, the shared link and the one file are
   all made from that list, so a feature on the list is in all three, and a feature that is not on the list is plainly missing.

     const ST = SurfaceState.make('Battanboo', {key:'battanboo.savelist'})   key: never one a tool already uses
     ST.reg('chords', {v:1, label:'Chord shapes', get, set, check, reload:true, link:true, file:true, order:50})
     ST.save()                         after a change: the reload parts are written (debounced)
     ST.restore()                      on load: puts the reload parts back; returns {ok, skipped, notes}
     ST.snap('link'|'file'|'reload', names?)    -> {name:{v, d}}   (names: a subset, any order)
     ST.apply(parts, scope, names?)    checks and sets, in each part's order; returns {ok, skipped, notes}
     ST.file(meta, extra, names?)      -> {format:'<app>.set', version:1, app, saved, name, parts, ...extra}
     ST.read(text)                     -> {file} or {error}: a file checked for its format, not yet applied
     ST.list()                         -> [{name, label, scopes}] for a picker of parts (subsets), in each part's rank (else order)
     SurfaceState.pack(obj) / unpack(str)   deflate-raw + base64url for links ('z' prefix; 'j' when the browser cannot compress)
     SurfaceState.merge(list, item, {key, same})  a named item into a list: identical content is reused, a name that is taken
                                                  by something different gets a number (never an overwrite)

   The rules for opening are Current's show-file rules: everything that arrives is checked as if it came from a stranger;
   identical content already here is reused; a taken name gets a number; a part from a newer version, or a part this version does
   not know, is left out with a note saying so. Nothing that arrives is ever run. Plain script, window.SurfaceState. */
(function () {
  "use strict";
  if (window.SurfaceState) return;

  function make(app, opts) {
    opts = opts || {};
    var parts = new Map(), key = opts.key || (String(app).toLowerCase() + ".state"), fmt = String(app).toLowerCase() + ".set", timer = null;
    function reg(name, p) {
      parts.set(name, Object.assign({ v: 1, label: name, reload: true, link: true, file: true, order: 50 }, p));
    }
    function sorted(names) {
      return Array.from(parts.keys())
        .filter(function (n) { return !names || names.indexOf(n) >= 0; })
        .sort(function (a, b) { return (parts.get(a).order || 0) - (parts.get(b).order || 0); });
    }
    function snap(scope, names) {
      var o = {};
      sorted(names).forEach(function (n) {
        var p = parts.get(n);
        if (scope && !p[scope]) return;
        try { var d = p.get(scope); if (d !== undefined && d !== null) o[n] = { v: p.v, d: d }; }
        catch (e) { console.warn("[state] " + n, e); }
      });
      return o;
    }
    function apply(o, scope, names) {
      var out = { ok: [], skipped: [], notes: [] };
      if (!o || typeof o !== "object") return out;
      Object.keys(o).forEach(function (n) {
        if (!parts.has(n) && (!names || names.indexOf(n) >= 0)) out.notes.push("“" + n + "” is not known to this version and was left out.");
      });
      sorted(names).forEach(function (n) {
        var p = parts.get(n), e = o[n];
        if (!e || (scope && !p[scope])) return;
        if (typeof e !== "object" || !("d" in e)) { out.skipped.push(n); return; }
        if ((e.v | 0) > p.v) out.notes.push(p.label + " was made by a newer version; anything this one does not know was left out.");
        try {
          var d = p.check ? p.check(e.d, e.v | 0) : e.d;
          if (d === null || d === undefined) { out.skipped.push(n); return; }
          var r = p.set(d, scope);
          out.ok.push(n);
          if (r && r.note) out.notes.push(r.note);
        } catch (err) { out.skipped.push(n); console.warn("[state] " + n, err); }
      });
      return out;
    }
    function save() {
      clearTimeout(timer);
      timer = setTimeout(function () { try { localStorage.setItem(key, JSON.stringify(snap("reload"))); } catch (e) {} }, 300);
    }
    function restore() {
      var o = null;
      try { o = JSON.parse(localStorage.getItem(key) || "null"); } catch (e) {}
      return apply(o, "reload");
    }
    function file(meta, extra, names) {
      meta = meta || {};
      var f = { format: fmt, version: 1, app: meta.app || app, saved: new Date().toISOString(), name: meta.name || "", parts: snap("file", names) };
      if (extra) Object.keys(extra).forEach(function (k) { if (!(k in f)) f[k] = extra[k]; });
      return f;
    }
    function read(text) {
      var o;
      try { o = typeof text === "string" ? JSON.parse(text) : text; } catch (e) { return { error: "This is not a " + app + " file." }; }
      if (!o || o.format !== fmt || typeof o.parts !== "object") return { error: "This is not a " + app + " file." };
      var notes = [];
      if ((o.version | 0) > 1) notes.push("This file comes from a newer " + app + "; anything this version does not know was left out.");
      return { file: o, notes: notes };
    }
    function list() {
      return sorted().sort(function (a, b) { var A = parts.get(a), B = parts.get(b); return (A.rank != null ? A.rank : A.order) - (B.rank != null ? B.rank : B.order); }).map(function (n) { var p = parts.get(n); return { name: n, label: p.label, reload: !!p.reload, link: !!p.link, file: !!p.file }; });
    }
    return { reg: reg, snap: snap, apply: apply, save: save, restore: restore, file: file, read: read, list: list, format: fmt };
  }

  async function pack(obj) {
    var bytes = new TextEncoder().encode(JSON.stringify(obj)), tag = "j";
    try {
      if (window.CompressionStream) {
        var cs = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
        bytes = new Uint8Array(await new Response(cs).arrayBuffer()); tag = "z";
      }
    } catch (e) { tag = "j"; bytes = new TextEncoder().encode(JSON.stringify(obj)); }
    var bin = "";
    for (var i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    return tag + btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  async function unpack(s) {
    var m = /^([zj])([A-Za-z0-9_-]+)$/.exec(s || "");
    if (!m) return null;
    var b = atob(m[2].replace(/-/g, "+").replace(/_/g, "/")), u = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    if (m[1] === "z") {
      var ds = new Blob([u]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      u = new Uint8Array(await new Response(ds).arrayBuffer());
    }
    try { return JSON.parse(new TextDecoder().decode(u)); } catch (e) { return null; }
  }
  /* a named item into a list: identical content is reused, a taken name gets a number */
  function merge(list, item, o) {
    o = o || {};
    var k = o.key || "name", same = o.same || function (a, b) { return JSON.stringify(a) === JSON.stringify(b); };
    for (var i = 0; i < list.length; i++) if (same(list[i], item)) return { item: list[i], reused: true };
    var base = String(item[k] || "Untitled"), nm = base, n = 2;
    var taken = function (x) { return list.some(function (e) { return e[k] === x; }); };
    while (taken(nm)) nm = base + " " + (n++);
    var copy = Object.assign({}, item); copy[k] = nm;
    return { item: copy, reused: false, renamed: nm !== base };
  }
  window.SurfaceState = { make: make, pack: pack, unpack: unpack, merge: merge };
})();
