/* Surface · Search — one field at the top of a player's index that finds every control, wherever it lives
   (Dimitry, 1 Dec 2026: "build in a search field in the index that also links to features in huds").

   It reads the interface itself, so nothing has to be listed by hand: every button, slider, field, choice and
   heading with a name (its aria-label, its <label>, or its words) inside the places the tool names. A result
   says where the control lives (Index › Sound, or Heads-up display › Dice and air) and a tap takes you there:
   the tool opens the place (a folded index section, a pane of a heads-up display), the control scrolls into the
   middle of the screen, takes the focus and glows for a moment.

     SurfaceSearch.mount({
       before: '#idx',                 // the field goes just before this element (the index's column of sections)
       scopes: [                       // where to look, in the order results are ranked when they tie
         { root: '#idx', label: 'Index', section: '.cx-grp', title: '.cx-grpbtn' },
                                       //   a result's place: the label, then the title of the section it sits in;
                                       //   opening it: SurfaceSections.open(section id) when the kit's Sections is
                                       //   mounted, else the section loses .cx-shut
         { root: '#hud', label: 'Heads-up display', section: '.hpane', name: p => p.getAttribute('aria-label'),
           open: el => …tool opens the pane that holds el… },
         { root: 'body', label: 'On screen', exclude: '#ixd,#hud' }   // the rest of the screen (the bar, the side buttons)
       ],                              // exclude: a selector; controls inside it are left to the other scopes
       extra: () => [{ label, place, go }],   // optional: things that are not controls (a path, a saved look)
       placeholder: 'Search',                 // optional
       key: '/'                               // optional: this key focuses the field while the index is open
     })
     SurfaceSearch.find('tempo') → [{label, place, el|go}]   (what the field would list; for tests)
     SurfaceSearch.go(result)                                  (what a tap does)

   Skipped: anything with aria-hidden="true", [data-nosearch] (and everything inside), the field itself, and
   controls with no words. Visibility does not matter: a control in a closed pane is exactly what search is for.
   Matching ignores case and accents; every word typed must appear in the name or the place; names that start
   with the words rank first. Nothing is remembered and nothing leaves the device. */
(function () {
  "use strict";
  if (window.SurfaceSearch) return;
  var O = null, F = null, L = null, ACT = -1, RES = [];
  function css() {
    if (document.getElementById("ssrch-css")) return;
    var s = document.createElement("style"); s.id = "ssrch-css";
    s.textContent =
      ".ssr{position:relative;margin:0 0 10px}" +
      ".ssr input{box-sizing:border-box;width:100%;min-height:var(--s-ctl,44px);padding:0 14px 0 36px;border-radius:999px;border:1px solid color-mix(in srgb,currentColor 28%,transparent);background:color-mix(in srgb,currentColor 5%,transparent);color:inherit;font:inherit;font-size:max(16px,1em);-webkit-appearance:none;appearance:none}" +
      ".ssr input:focus{outline:2px solid currentColor;outline-offset:1px}" +
      ".ssr>svg{position:absolute!important;left:13px!important;top:calc(var(--s-ctl,44px)/2)!important;width:16px!important;height:16px!important;margin:-8px 0 0!important;z-index:1;fill:none;stroke:currentColor;stroke-width:1.8;opacity:.6;pointer-events:none}" +
      ".ssr ul{list-style:none;margin:6px 0 0;padding:0;max-height:min(60vh,420px);overflow:auto;border-radius:12px;background:color-mix(in srgb,currentColor 5%,transparent);border:1px solid color-mix(in srgb,currentColor 18%,transparent)}" +
      ".ssr ul[hidden]{display:none}" +
      ".ssr li{display:block;padding:10px 14px;cursor:pointer;line-height:1.3;border-bottom:1px solid color-mix(in srgb,currentColor 10%,transparent)}" +
      ".ssr li:last-child{border-bottom:0}" +
      ".ssr li[aria-selected=true],.ssr li:hover{background:color-mix(in srgb,currentColor 12%,transparent)}" +
      ".ssr li b{font-weight:600}.ssr li small{display:block;opacity:.6;font-size:.82em;margin-top:2px}" +
      ".ssr .ssr-none{opacity:.6;cursor:default}" +
      "@keyframes ssrGlow{0%,60%{box-shadow:0 0 0 3px currentColor,0 0 18px 4px rgba(255,255,255,.35)}100%{box-shadow:0 0 0 0 transparent}}" +
      ".ssr-flash{animation:ssrGlow 1.8s ease-out 1;border-radius:inherit}";
    document.head.appendChild(s);
  }
  function $(x) { return typeof x === "string" ? document.querySelector(x) : x; }
  function norm(t) { return String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }
  function words(el) {
    var n = el.getAttribute("aria-label");
    if (!n && el.id) { var lb = document.querySelector('label[for="' + el.id.replace(/"/g, '\\"') + '"]'); if (lb) n = lb.textContent; }
    if (!n && el.closest("label")) n = el.closest("label").textContent;
    if (!n) n = el.getAttribute("title");
    if (!n && !/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) n = el.textContent;
    n = String(n || "").replace(/\s+/g, " ").trim().replace(/[.:;,]+$/, "");
    return n.length > 140 ? n.slice(0, 137) + "\u2026" : n;
  }
  var SEL = "button,input:not([type=hidden]),select,textarea,[role=slider],[role=radio],[role=switch],[role=tab],a[href^='#'],summary,.pcl,.ptl,h2,h3,p > b:first-child,[data-search]";
  /* a short choice ("Light", "Normal", "On") means nothing alone: it takes the name of its group, from the group's
     own label or the heading or bold lead just before it ("Light sound: Light") */
  var GROUP = ".chips,.seg,[role=group],[role=radiogroup],[role=toolbar],.plrow,.arow";
  function lead(n) {
    for (var e = n.previousElementSibling, k = 0; e && k < 3; e = e.previousElementSibling, k++) {
      var b = e.matches(".pcl,.ptl,h2,h3,h4,label,legend") ? e : e.querySelector(":scope > b:first-child,:scope > .pcl");
      if (b) return b.textContent;
    }
    return "";
  }
  function context(el) {
    var g = el.parentElement && el.parentElement.closest(GROUP); if (!g) return "";
    var n = g.getAttribute("aria-label") || (g.querySelector(":scope > .pcl") !== el && g.querySelector(":scope > .pcl") ? g.querySelector(":scope > .pcl").textContent : "") || lead(g);
    n = String(n || "").replace(/\s+/g, " ").trim().replace(/[.:]$/, "");
    return n.length > 60 ? n.slice(0, 57) + "\u2026" : n;
  }
  function hidden(el, scopeRoot) {
    for (var e = el; e && e !== scopeRoot.parentNode; e = e.parentElement) {
      if (e.getAttribute && (e.getAttribute("aria-hidden") === "true" || e.hasAttribute("data-nosearch"))) return true;
    }
    return !!(L && L.contains(el));
  }
  function collect() {
    var out = [], seen = {};
    (O.scopes || []).forEach(function (sc, si) {
      var root = $(sc.root); if (!root) return;
      root.querySelectorAll(SEL).forEach(function (el) {
        if (hidden(el, root) || (sc.exclude && el.closest(sc.exclude))) return;
        var name = el.getAttribute("data-search") || words(el); if (!name || name.length < 2) return;
        if (name.length < 28 && el.matches("button,input,select,[role=radio],[role=switch],[role=tab]")) { var cx = context(el); if (cx && norm(name).indexOf(norm(cx)) < 0) name = cx + ": " + name; }
        var sec = sc.section ? el.closest(sc.section) : null, place = sc.label || "";
        if (sec && root.contains(sec)) {
          var st = sc.name ? sc.name(sec) : (sc.title && sec.querySelector(sc.title) ? sec.querySelector(sc.title).textContent : (sec.getAttribute("aria-label") || ""));
          st = String(st || "").replace(/\s+/g, " ").trim(); if (st && norm(st) !== norm(name)) place += (place ? " \u203a " : "") + st;
        }
        var k = norm(name) + "|" + norm(place); if (seen[k]) return; seen[k] = 1;
        out.push({ label: name, place: place, el: el, sec: sec, scope: sc, rank: si, n: norm(name), p: norm(place) });
      });
    });
    try { (O.extra ? O.extra() : []).forEach(function (x) { if (x && x.label) out.push({ label: x.label, place: x.place || "", go: x.go, rank: 99, n: norm(x.label), p: norm(x.place) }); }); } catch (e) {}
    return out;
  }
  function find(q) {
    var w = norm(q).split(" ").filter(Boolean); if (!w.length || !O) return [];
    var all = collect(), hit = [];
    all.forEach(function (r) {
      var hay = r.n + " " + r.p; for (var i = 0; i < w.length; i++) if (hay.indexOf(w[i]) < 0) return;
      var s = r.n.indexOf(w[0]) === 0 ? 0 : (r.n.indexOf(" " + w[0]) >= 0 ? 1 : (r.n.indexOf(w[0]) >= 0 ? 2 : 3));
      hit.push([s, r.rank, r.n.length, r]);
    });
    hit.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]; });
    return hit.slice(0, 40).map(function (h) { return h[3]; });
  }
  function flash(el) {
    el.classList.remove("ssr-flash"); void el.offsetWidth; el.classList.add("ssr-flash");
    setTimeout(function () { el.classList.remove("ssr-flash"); }, 1900);
  }
  function go(r) {
    if (!r) return;
    if (r.go) { try { r.go(); } catch (e) {} return; }
    var el = r.el, sc = r.scope || {};
    try {
      if (sc.open) sc.open(el, r.sec);
      else if (r.sec) {
        if (r.sec.id && window.SurfaceSections && SurfaceSections.open) SurfaceSections.open(r.sec.id);
        else r.sec.classList.remove("cx-shut");
      }
    } catch (e) {}
    /* a control can sit inside a folded <details> or a closed inner section: open those too */
    for (var e = el.parentElement; e; e = e.parentElement) { if (e.tagName === "DETAILS" && !e.open) e.open = true; }
    setTimeout(function () {
      var t = el.closest(".plrow,.arow,label") || el;
      try { t.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" }); } catch (e) { t.scrollIntoView(); }
      try { if (el.matches("button,input,select,textarea,a,[tabindex]")) el.focus({ preventScroll: true }); } catch (e) {}
      flash(el.matches(".pcl,.ptl,h2,h3") ? el : (el.closest(".chip,.seg,.plrow") && el.tagName !== "BUTTON" ? el.closest(".plrow") || el : el));
    }, 220);
  }
  function hl(t, q) {
    var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
    var w = norm(q).split(" ").filter(Boolean)[0]; if (!w) return esc(t);
    var i = norm(t).indexOf(w); if (i < 0 || norm(t).length !== t.length) return esc(t);
    return esc(t.slice(0, i)) + "<b>" + esc(t.slice(i, i + w.length)) + "</b>" + esc(t.slice(i + w.length));
  }
  function paint() {
    var q = F.value; RES = q.trim() ? find(q) : []; ACT = RES.length ? 0 : -1; L.innerHTML = "";
    if (!q.trim()) { L.hidden = true; F.setAttribute("aria-expanded", "false"); return; }
    if (!RES.length) { var n = document.createElement("li"); n.className = "ssr-none"; n.textContent = "Nothing called that"; L.appendChild(n); }
    RES.forEach(function (r, i) {
      var li = document.createElement("li"); li.id = "ssr-o" + i; li.setAttribute("role", "option");
      li.innerHTML = hl(r.label, q) + (r.place ? "<small>" + hl(r.place, "") + "</small>" : "");
      li.addEventListener("pointerdown", function (e) { e.preventDefault(); });
      li.addEventListener("click", function () { pick(i); });
      L.appendChild(li);
    });
    L.hidden = false; F.setAttribute("aria-expanded", "true"); sel(ACT);
  }
  function sel(i) {
    ACT = i; [].forEach.call(L.children, function (li, k) { li.setAttribute("aria-selected", String(k === i)); });
    if (i >= 0 && L.children[i]) { F.setAttribute("aria-activedescendant", L.children[i].id || ""); try { L.children[i].scrollIntoView({ block: "nearest" }); } catch (e) {} }
  }
  function pick(i) { var r = RES[i]; if (!r) return; L.hidden = true; F.setAttribute("aria-expanded", "false"); go(r); }
  function mount(o) {
    O = o || {}; css();
    var before = $(O.before); if (!before || !before.parentNode) return null;
    if (F) { F.closest(".ssr").remove(); }
    var w = document.createElement("div"); w.className = "ssr"; w.setAttribute("data-nosearch", "");
    w.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5l5 5"/></svg>';
    F = document.createElement("input"); F.type = "search"; F.placeholder = O.placeholder || "Search"; F.setAttribute("aria-label", O.placeholder || "Search every control");
    F.setAttribute("role", "combobox"); F.setAttribute("aria-autocomplete", "list"); F.setAttribute("aria-expanded", "false"); F.autocomplete = "off"; F.spellcheck = false;
    L = document.createElement("ul"); L.id = "ssr-list"; L.setAttribute("role", "listbox"); L.hidden = true; F.setAttribute("aria-controls", L.id);
    w.appendChild(F); w.appendChild(L); before.parentNode.insertBefore(w, before);
    F.addEventListener("input", paint);
    F.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") { e.preventDefault(); if (RES.length) sel((ACT + 1) % RES.length); }
      else if (e.key === "ArrowUp") { e.preventDefault(); if (RES.length) sel((ACT - 1 + RES.length) % RES.length); }
      else if (e.key === "Enter") { e.preventDefault(); pick(ACT < 0 ? 0 : ACT); }
      else if (e.key === "Escape" && F.value) { e.preventDefault(); e.stopPropagation(); F.value = ""; paint(); }
    });
    F.addEventListener("blur", function () { setTimeout(function () { if (document.activeElement !== F) { L.hidden = true; F.setAttribute("aria-expanded", "false"); } }, 150); });
    F.addEventListener("focus", function () { if (F.value.trim()) paint(); });
    if (O.key) document.addEventListener("keydown", function (e) {
      if (e.key !== O.key || e.metaKey || e.ctrlKey || e.altKey) return;
      var t = e.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (!F.offsetParent) return; e.preventDefault(); F.focus(); F.select();
    });
    return api;
  }
  var api = { mount: mount, find: find, go: go, get field() { return F; } };
  window.SurfaceSearch = api;
})();
