/* Surface · Sections — a mini Codex for a player's index.
   The index of a player is a column of foldable sections (Guide, Sound, Bytebeat, Install, Display, Colophon…),
   the way a Codex document is a column of foldable chapters. This module gives any such column the Codex's
   reading tools, with no dependencies:

   - REORDER: each movable section has a grip at the right of its header. Drag it (finger, pen or mouse); while you
     drag, every section folds to its header so the whole list fits, and unfolds as it was when you let go. The grip
     is also a button: arrow keys move the section up or down, Home/End to the top or bottom.
   - FOLD ALL / OPEN ALL, one button.
   - FOCUS: one section open at a time. Opening one folds the others; the headers stay as a menu.
   - KEEP (the Codex's pin): the pin on a header keeps that section open when the rest fold, by fold all or by focus,
     so a few working sections can stay in view while everything else is put away.
   - LESS TEXT: hides the explanations (intros, notes, descriptions, lesson text) and keeps the headings and every
     control, so someone who knows the text sees only the tools.
   - HIDE (Dimitry, 19 Oct): the crossed eye on a header hides that section from the column. What is hidden is listed
     where the tool puts SurfaceSections.controls(host) (Current: Settings), one tap to bring each back, and show all.
     Sections in "always" cannot be hidden (Current: the Guide, so nobody loses the way in); fixed sections (Settings,
     the colophon) neither. A tool can also hide a section by itself while something holds ("auto": Current hides Install
     inside the installed app); the person can still bring it back. A deep link to a hidden section shows it first.
   - Everything is remembered on the device: the order, which sections are folded, kept or hidden, focus and less text.
     "Reset" returns the order the tool shipped with.

   Markup it expects (the Codex list's own): sections with a header button and a body —
     <section class="cx-grp" id="sound"><button class="cx-grpbtn" aria-expanded="true">…</button><div class="cx-gbody">…</div></section>
   A section with class "cx-shut" is folded. The tool keeps its own fold handler on the header; this module listens
   after it, so the two never disagree.

   Mount:
     SurfaceSections.mount({
       root: '#idx',                    // the column that holds the sections
       key: 'current',                  // where its state is kept (localStorage 'surface.sections.<key>')
       section: '.cx-grp',              // what a section is (direct children of root only)
       fixed: '.colo',                  // sections that fold with the rest but keep their place
       also: '#colo',                   // optional: sections OUTSIDE the column (a colophon below it) that fold, focus
                                        //   and keep with the rest, and never move. Without it fold all stops at the
                                        //   column's edge and a colophon below stays open (Dimitry, 18 Oct)
       prose: '.cx-lead,...',           // what LESS TEXT hides (see PROSE below for the default)
       label: 'Index',                  // the toolbar's accessible name
       start: {folded: true, focus: true}, // optional: how a FIRST visit opens (nothing saved yet). folded: every
                                        //   section and every row inside them shut, so the index arrives as a short
                                        //   menu; focus: one at a time on. Someone who has arranged it keeps theirs.
       briefScope: '#panel',            // optional: where LESS TEXT applies, if wider than root
       links: [{label, aria, run, icon, when}], // optional: the tool's own jumps in the toolbar (Current: licenses, pop out,
                                        //   manual). icon: a name in ICO (link, out, print); when: () => bool, shown only if true
       always: '#guide',                // optional: sections that can never be hidden
       auto: { install: () => bool }    // optional: sections hidden by the tool itself while the test holds
       groups: [{ name: 'Start', icon: '<svg…>', ids: ['guide','paths'] }, …], // optional (26 Oct): heading rows over the column. Each
                                        //   sits above the first shown section of its group, wherever the person has put it;
                                        //   a section in no group has no heading. Headings never move or fold.
       kinds: [{ id: 'learn', name: 'Learn', icon: SurfaceSections.KIND.learn, ids: ['guide','grid'] }, …],   // optional (6 Dec):
                                        //   what each section is for. A row of chips over the toolbar (All + each kind) shows one kind
                                        //   at a time, and each section's header carries its kind's small icon. A section may be in
                                        //   several kinds; one in none shows only under All. Remembered on the device.
       order: ['guide','pack','paths'],  // optional: the shipped order by id (sections built in script can be ordered too);
                                        //   ids it leaves out follow in their page order
       orderVersion: 2,                 // optional: bump it when the shipped order changes; a saved order from an older
                                        //   version is set aside once (folds, keeps and hides are kept)

     })
   API: SurfaceSections.open(id) opens one section (respecting focus, and showing it if hidden) and returns it.
        SurfaceSections.show(id) / hide(id) / showAll() / hidden() → [{id, name, auto}]
        SurfaceSections.controls(host) → the hidden list, as a Settings row (classes dsp-row, dsp-lab: the index's own) */
(function () {
  'use strict';
  const PROSE = '.cx-lead,.cx-body>p:not(.cx-acts):not(:has(a,button,input)),.cx-body dd,.cx-body .lp,.note,.sfs-prose';   // a paragraph holding a link or a control is a tool, not prose (Contact)
  const CSS = `
.sfs-bar{position:relative;display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:0 2px;margin:14px 0 2px;padding:0}
/* the Codex's page tools, as icons (from the studio synth's page settings): the name shows in the hint as each is pointed at */
.sfs-bar button{width:36px;height:36px;padding:0;display:grid;place-items:center;border:0;background:none;color:var(--muted,#8a9396);cursor:pointer;-webkit-tap-highlight-color:transparent}
.sfs-bar button svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:1.56;stroke-linecap:round;stroke-linejoin:round}
.sfs-bar .sfs-name{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
/* the hint takes no room (Dimitry, 24 Oct 17:19: hovering print shook the panel up and down: a longer name widened the hint, the row wrapped, the button slid from under the pointer, the hint went, the row unwrapped, again) */\
.sfs-hint{position:absolute;left:0;top:50%;transform:translateY(-50%);font:600 10px/1 var(--mono,ui-monospace,monospace);letter-spacing:.14em;text-transform:uppercase;color:var(--muted,#8a9396);opacity:0;transition:opacity .15s;pointer-events:none;white-space:nowrap}
.sfs-hint.on{opacity:1}.sfs-hint.up{top:auto;bottom:100%;transform:none;margin-bottom:2px}
.sfs-bar button:hover{color:var(--fg,#eef1f2)}
.sfs-bar button[aria-pressed="true"]{color:var(--acc-tx,var(--accent,#55b8c9))}
.sfs-bar button[hidden]{display:none}
.sfs-bar .sfs-end{margin-right:-2px}.sfs-bar .sfs-end[aria-pressed="true"] svg path:first-child{fill:currentColor}
.sfs-bar button:focus-visible,.sfs-grip:focus-visible{outline:2px solid var(--accent,#55b8c9);outline-offset:2px}
@media (pointer:coarse){.sfs-bar button{width:44px;height:44px}}
.sfs-root>.sfs-sec{position:relative;border-top:2px solid var(--fg,#eef1f2)}
/* GROUPS (Dimitry, 26 Oct 06:13-06:42: "maybe groupings"; "only 2 levels"; "there are no gaps … the exact same rhythm.
   It's the labels that make the difference and the icons"): a group heading is a row of the column's own step (14 px, the
   2 px rule, 44 px), its icon flush left and its name in mono capitals; the sections in a group are one step in (their icon
   under the heading's name). Top-level sections stay flush left. Not a control: no tap, no focus */
.sfs-root>.sfs-head{display:flex;align-items:center;gap:10px;box-sizing:border-box;height:46px;margin:14px 0 0;padding:0;border-top:2px solid var(--fg,#eef1f2);font:600 10.5px/1 var(--mono,ui-monospace,monospace);letter-spacing:.16em;text-transform:uppercase;color:var(--fg,#eef1f2);pointer-events:none;-webkit-user-select:none;user-select:none}
.sfs-root>.sfs-head svg{flex:none;width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.sfs-root>.sfs-sec.sfs-sub>.cx-grpbtn{padding-left:26px}
.sfs-root>.sfs-sec>.cx-grpbtn{padding-right:88px}.sfs-root>.sfs-sec.sfs-can>.cx-grpbtn{padding-right:128px}
.sfs-gone,.sfs-off{display:none!important}
/* KINDS (Dimitry, 6 Dec 12:35: "sections that are really settings based … set them apart … a filter that says things that are
   settings-based and things that are explanation and things that are related to performance"): chips at the right under the
   search box, and a small icon on each header after its name. The icon is a label, not a control */
.sfs-kinds{display:flex;flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:6px;margin:10px 0 0}
.sfs-kinds button{display:inline-flex;align-items:center;gap:5px;min-height:30px;padding:0 11px;border:1px solid var(--line,rgba(127,127,127,.35));border-radius:15px;background:none;color:var(--muted,#8a9396);font:500 12px/1 var(--ui,system-ui,sans-serif);cursor:pointer;-webkit-tap-highlight-color:transparent}
.sfs-kinds button svg{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.sfs-kinds button:hover{color:var(--fg,#eef1f2)}
.sfs-kinds button[aria-pressed="true"]{color:var(--bg,#111);background:var(--fg,#eef1f2);border-color:var(--fg,#eef1f2)}
.sfs-kinds button:focus-visible{outline:2px solid var(--accent,#55b8c9);outline-offset:2px}
@media (pointer:coarse){.sfs-kinds button{min-height:40px;padding:0 14px}}
.sfs-ktag{display:inline-flex;gap:3px;vertical-align:-2px;margin-left:8px;color:var(--muted,#8a9396);opacity:.85}
.sfs-ktag svg{width:13px;height:13px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.sfs-hide{position:absolute;top:0;right:74px;width:40px;height:44px;display:grid;place-items:center;border:0;background:none;color:var(--muted,#8a9396);cursor:pointer;opacity:.7;-webkit-tap-highlight-color:transparent}
.sfs-hide:hover,.sfs-hide:focus-visible{opacity:1;color:var(--fg,#eef1f2)}.sfs-hide:focus-visible{outline:2px solid var(--accent,#55b8c9);outline-offset:2px}
@media (hover:none){.sfs-hide{opacity:.7}}
.sfs-hide svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.55;stroke-linecap:round;stroke-linejoin:round}
.sfs-hlist{display:flex;flex-wrap:wrap;align-items:center;gap:0 14px;flex:1}
.sfs-hlist button{min-height:36px;padding:0;border:0;background:none;cursor:pointer;color:var(--fg,#eef1f2);font:500 10.5px/1 var(--mono,ui-monospace,monospace);letter-spacing:.1em;text-transform:uppercase;display:inline-flex;align-items:center;gap:6px}
.sfs-hlist button svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.sfs-hlist .sfs-all{color:var(--acc-tx,var(--accent,#55b8c9))}.sfs-hlist em{font:400 12px/1.4 var(--sans,inherit);font-style:normal;color:var(--muted,#8a9396);letter-spacing:0;text-transform:none}
.sfs-keep{position:absolute;top:0;right:34px;width:44px;height:44px;display:grid;place-items:center;border:0;background:none;color:var(--muted,#8a9396);cursor:pointer;opacity:.75;font-size:16px;-webkit-tap-highlight-color:transparent}
.sfs-keep:hover{opacity:1;color:var(--fg,#eef1f2)}.sfs-keep[aria-pressed="true"]{opacity:1;color:var(--acc-tx,var(--accent,#55b8c9))}
.sfs-keep:focus-visible{outline:2px solid var(--accent,#55b8c9);outline-offset:2px;opacity:1}
@media (hover:none){.sfs-keep{opacity:.8}}
/* the keep pin is the kit's push pin, the same drawing as a popover's (float.js) and the drawer's (Dimitry, 20 Oct:
   "push pins all round"), smaller here and filled when kept */
.sfs-pin{width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}
.sfs-keep[aria-pressed="true"] .sfs-pin path:first-child{fill:currentColor}
.sfs-grip{position:absolute;top:0;right:-6px;width:44px;height:44px;display:grid;place-items:center;border:0;background:none;color:var(--muted,#8a9396);cursor:grab;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
.sfs-grip:hover{color:var(--fg,#eef1f2)}
.sfs-grip svg{width:16px;height:16px;fill:currentColor}
.sfs-root.sfs-dragging{-webkit-user-select:none;user-select:none}
.sfs-root.sfs-dragging .sfs-grip{cursor:grabbing}
.sfs-root>.sfs-sec.sfs-fixed>.cx-grpbtn{padding-right:48px}.sfs-fixed>.sfs-keep{right:-6px}
.sfs-sec.sfs-out{position:relative}.sfs-out>.cx-grpbtn{padding-right:48px}
.sfs-sec.sfs-lift{z-index:5;background:var(--panel,#0f1213);box-shadow:0 10px 30px rgba(0,0,0,.35);transition:box-shadow .15s}
.sfs-root.sfs-dragging>.sfs-sec:not(.sfs-lift){transition:transform .14s ease}
.sfs-brief ${PROSE.split(',').map(s => s.trim()).join(',.sfs-brief ')}{display:none!important}
.sfs-brief .cx-body dl{grid-template-columns:minmax(0,1fr)!important;gap:4px!important}
.sfs-live{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (prefers-reduced-motion:reduce){.sfs-root.sfs-dragging>.sfs-sec{transition:none!important}}`;
  const GRIP = '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle cx="5.5" cy="3.5" r="1.4"/><circle cx="10.5" cy="3.5" r="1.4"/><circle cx="5.5" cy="8" r="1.4"/><circle cx="10.5" cy="8" r="1.4"/><circle cx="5.5" cy="12.5" r="1.4"/><circle cx="10.5" cy="12.5" r="1.4"/></svg>';
  const ROOTS = [];
  const EYE_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 12s3.3-6 9-6c1.6 0 3 .5 4.2 1.2M21 12s-3.3 6-9 6c-1.6 0-3-.5-4.2-1.2"/><path d="M9.9 14.1a3 3 0 0 1 4.2-4.2"/><path d="M4 20 20 4"/></svg>';
  const EYE = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 12s3.3-6 9-6 9 6 9 6-3.3 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.8"/></svg>';

  function load(k) { try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch (e) { return {}; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  const nameOf = s => { const b = s.querySelector(':scope>.cx-grpbtn'); const e = b && (b.querySelector('.nm,.cx-gname') || [...b.querySelectorAll('span')].find(x => x.textContent.trim())); return ((e && e.textContent) || s.id || 'section').trim(); };   /* the first span with words (6 Dec: Battanboo's first span is its icon, so screen readers heard "Hide secGrid") */

  function mount(o) {
    o = Object.assign({ section: '.cx-grp', fixed: '', prose: PROSE, label: 'Index' }, o || {});
    const root = typeof o.root === 'string' ? document.querySelector(o.root) : o.root;
    if (!root) return null;
    if (!document.getElementById('sfs-css')) {
      const st = document.createElement('style'); st.id = 'sfs-css';
      st.textContent = o.prose === PROSE ? CSS : CSS.replace(PROSE.split(',').map(s => '.sfs-brief ' + s.trim()).join(','), o.prose.split(',').map(s => '.sfs-brief ' + s.trim()).join(','));
      document.head.appendChild(st);
    }
    const KEY = 'surface.sections.' + (o.key || 'default');
    const briefScope = o.briefScope ? (typeof o.briefScope === 'string' ? document.querySelector(o.briefScope) : o.briefScope) : null;   // less text can reach past the column (a colophon below it)
    const extra = () => o.also ? [...document.querySelectorAll(o.also)].filter(x => x.parentNode !== root) : [];
    const secs = () => [...root.children].filter(c => c.matches(o.section)).concat(extra());
    const isFixed = s => s.parentNode !== root || !!(o.fixed && s.matches(o.fixed));
    const movable = () => secs().filter(s => !isFixed(s));
    const DEFAULT = (() => { const dom = movable().map(s => s.id), want = Array.isArray(o.order) ? o.order.filter(id => dom.indexOf(id) >= 0) : [];
      return want.concat(dom.filter(id => want.indexOf(id) < 0)); })();   // o.order: the shipped order by id, for sections a tool builds in script
    let st = load(KEY);
    root.classList.add('sfs-root');
    const live = document.createElement('div'); live.className = 'sfs-live'; live.setAttribute('aria-live', 'polite'); root.appendChild(live);
    const say = t => { live.textContent = ''; setTimeout(() => { live.textContent = t; }, 30); };

    /* the order: saved ids first, then anything new in its shipped place */
    function applyOrder(ids) {
      const ms = movable(); if (!ms.length) return;
      const byId = Object.fromEntries(ms.map(s => [s.id, s]));
      const want = ids.filter(id => byId[id]).concat(DEFAULT.filter(id => byId[id] && ids.indexOf(id) < 0));
      const anchor = ms[0].previousSibling, parent = ms[0].parentNode;
      let ref = anchor ? anchor.nextSibling : parent.firstChild;
      for (const id of want) { const s = byId[id]; if (s !== ref) parent.insertBefore(s, ref); else ref = ref.nextSibling; ref = s.nextSibling; }
    }
    if (Array.isArray(o.order)) applyOrder(DEFAULT);
    if (o.orderVersion != null && st.ov !== o.orderVersion) { delete st.order; delete st.grp; st.ov = o.orderVersion; save(KEY, st); }   // a new shipped order wins once
    if (Array.isArray(st.order)) applyOrder(st.order);

    /* the group headings. A section belongs to the group it was shipped in, until the person moves it: then it joins the
       group it lands in (st.grp, kept on the device), so a group always stays in one piece and its heading sits above it */
    const HEADS = (o.groups || []).map(g => { const h = document.createElement('div'); h.className = 'sfs-head'; h.setAttribute('role', 'heading'); h.setAttribute('aria-level', '2'); h.innerHTML = (g.icon || '') + '<span></span>'; h.lastChild.textContent = g.name; return { g: g, h: h }; });
    const shipped = id => { const x = HEADS.find(x => x.g.ids.indexOf(id) >= 0); return x ? x.g.name : null; };
    const groupOf = id => (st.grp && st.grp[id]) || shipped(id);
    function regroup() { if (!HEADS.length || !Array.isArray(st.order)) return; const ms = secs().filter(c => c.parentNode === root);
      /* only a section that was moved changes group: its neighbours now differ from its neighbours in the saved order
         (both read over the sections present). A fold or a hide never regroups (review ab932d3-r-1) */
      const ids = ms.map(c => c.id), old = st.order.filter(id => ids.indexOf(id) >= 0), nb = (arr, id) => { const i = arr.indexOf(id); return arr[i - 1] + '|' + arr[i + 1]; };
      if (old.join() === ids.join()) return;
      ms.forEach((c, i) => { const me = groupOf(c.id); if (!me || old.indexOf(c.id) < 0 || nb(old, c.id) === nb(ids, c.id)) return; const pv = ms[i - 1] && groupOf(ms[i - 1].id), nx = ms[i + 1] && groupOf(ms[i + 1].id);
        if (me !== pv && me !== nx && (pv || nx)) { const to = pv || nx; st.grp = st.grp || {}; if (to === shipped(c.id)) delete st.grp[c.id]; else st.grp[c.id] = to; } }); }
    function placeHeads() { if (!HEADS.length) return;
      for (const c of secs()) c.classList.toggle('sfs-sub', !!groupOf(c.id));   // one step in, under its heading
      const shown = c => !c.classList.contains('sfs-gone') && !c.classList.contains('sfs-off') && !c.hidden;
      for (const x of HEADS) { const first = [...root.children].find(c => c.matches(o.section) && groupOf(c.id) === x.g.name && shown(c));
        if (first) { if (first.previousElementSibling !== x.h) root.insertBefore(x.h, first); } else if (x.h.parentNode) x.h.remove(); } }
    const setShut = (s, shut) => { s.classList.toggle('cx-shut', shut); const b = s.querySelector(':scope>.cx-grpbtn'); if (b) b.setAttribute('aria-expanded', String(!shut)); };
    const persist = () => { regroup(); st.order = movable().map(s => s.id); st.shut = secs().filter(s => s.classList.contains('cx-shut')).map(s => s.id); save(KEY, st); sync(); };
    function hideSec(id) { const s = document.getElementById(id); if (!s || !canHide(s)) return false; st.hidden = (st.hidden || []).filter(x => x !== id).concat(id); persist(); paintHidden(); say(nameOf(s) + ' hidden. Bring it back in Settings'); return true; }
    function showSec(id) { const s = document.getElementById(id); if (!s || secs().indexOf(s) < 0) return false; const was = isHidden(s); st.hidden = (st.hidden || []).filter(x => x !== id); shownAuto[id] = 1; persist(); paintHidden(); if (was) say(nameOf(s) + ' shown'); return was; }
    function hiddenList() { return secs().filter(s => canHide(s) && isHidden(s)).map(s => ({ id: s.id, name: nameOf(s), auto: (st.hidden || []).indexOf(s.id) < 0 })); }
    if (Array.isArray(st.shut)) for (const s of secs()) setShut(s, st.shut.indexOf(s.id) >= 0);
    else if (o.start && o.start.folded) for (const s of secs()) {
      setShut(s, true);
      s.querySelectorAll('.cx-row').forEach(r => { r.classList.add('cx-shut'); const g = r.querySelector(':scope>.cx-go'); if (g) g.setAttribute('aria-expanded', 'false'); });
    }
    if (st.focus === undefined && o.start && o.start.focus) st.focus = true;

    /* hiding: st.hidden is what the person hid; auto is what the tool hides while its test holds, unless the person
       brought it back this visit (shownAuto) */
    const always = s => !!(o.always && s.matches(o.always));
    const canHide = s => !isFixed(s) && !always(s);
    const shownAuto = {};
    const autoOn = id => { const f = o.auto && o.auto[id]; try { return !!(f && f() && !shownAuto[id]); } catch (e) { return false; } };
    const isHidden = s => (st.hidden || []).indexOf(s.id) >= 0 || autoOn(s.id);
    const paintHidden = () => { for (const s of secs()) s.classList.toggle('sfs-gone', canHide(s) && isHidden(s)); paintKinds(); HL.forEach(f => f()); placeHeads(); };
    const HL = [];

    /* kinds: st.kind is the chip in use ('' = all) */
    const KINDS = (o.kinds || []).filter(k => k && k.id && Array.isArray(k.ids));
    const kindsOf = id => KINDS.filter(k => k.ids.indexOf(id) >= 0);
    if (st.kind && !KINDS.some(k => k.id === st.kind)) delete st.kind;
    const isOff = s => !!(st.kind && KINDS.length && !kindsOf(s.id).some(k => k.id === st.kind));
    const paintKinds = () => { for (const s of secs()) s.classList.toggle('sfs-off', isOff(s)); };

    /* the toolbar */
    const bar = document.createElement('div'); bar.className = 'sfs-bar'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', o.label + ': sections');
    /* icons from the Codex's page settings (the studio's synth): fold (−), open (+), one at a time, explanations; reset is a turn-back arrow.
       Each button carries its name three ways: aria-label for screen readers, title for a desktop hover, and the hint at the
       left of the row while it is pointed at or focused (and briefly after a tap, for touch). */
    const ICO = { fold: '<path d="M5 12h14"/>', open: '<path d="M5 12h14M12 5v14"/>', one: '<path d="M5 5h14M5 19h14"/><rect x="5" y="9" width="14" height="6" rx="1"/>',
      why: '<path d="M5 7h14M5 12h14M5 17h9"/>', out: '<rect x="3.5" y="5" width="11" height="14" rx="1.5"/><path d="M14 9.5h6.5V19H9"/><path d="M17 3.5h3.5V7M20.5 3.5 15 9"/>', print: '<path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="8" rx="1.5"/><path d="M7 14h10v6.5H7z"/>', reset: '<path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4.5v3.8h3.8"/>', link: '<path d="M14 5h5v5M19 5l-8 8"/><path d="M17 14v5H5V7h5"/>' };
    const hint = document.createElement('span'); hint.className = 'sfs-hint'; hint.setAttribute('aria-hidden', 'true'); bar.appendChild(hint);
    let ht = 0;
    const show = (b, ms) => { clearTimeout(ht); hint.textContent = b.dataset.name; hint.classList.remove('up'); { const f = bar.querySelector('button:not([hidden])'); if (f && hint.offsetWidth > f.offsetLeft - 8) hint.classList.add('up'); } hint.classList.add('on'); if (ms) ht = setTimeout(() => hint.classList.remove('on'), ms); };
    const hide = () => { clearTimeout(ht); hint.classList.remove('on'); };
    const mk = (txt, aria, fn, ico) => { const b = document.createElement('button'); b.type = 'button';
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (ICO[ico] || ICO.link) + '</svg><span class="sfs-name">' + txt + '</span>';
      b.dataset.name = txt; b.title = aria; b.setAttribute('aria-label', aria);
      b.onclick = e => { fn(e); if (e.pointerType === 'touch' || !e.detail) show(b, 1400); };
      b.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') show(b); });
      b.addEventListener('pointerleave', hide); b.addEventListener('focus', () => show(b)); b.addEventListener('blur', hide);
      bar.appendChild(b); return b; };
    const setIco = (b, ico, txt) => { b.querySelector('svg').innerHTML = ICO[ico]; b.dataset.name = txt; b.querySelector('.sfs-name').textContent = txt; };
    const kept = s => (st.keep || []).indexOf(s.id) >= 0;
    const bFold = mk('fold all', 'Fold every section that is not kept open', () => { const all = secs().filter(s => !kept(s)).every(s => s.classList.contains('cx-shut')); secs().forEach(s => { if (!kept(s)) setShut(s, !all); }); persist(); say(all ? 'All sections open' : 'Sections folded, kept ones stay open'); }, 'fold');
    const bFocus = mk('one at a time', 'One at a time: opening a section folds the others', () => {
      st.focus = !st.focus;
      if (st.focus) { const open = secs().filter(s => !s.classList.contains('cx-shut') && !kept(s)); open.slice(1).forEach(s => setShut(s, true)); }
      persist(); say(st.focus ? 'Focus on: one section at a time' : 'Focus off');
    }, 'one');
    const bBrief = mk('less text', 'Less text: hide the explanations, keep the tools', () => { st.brief = !st.brief; persist(); say(st.brief ? 'Showing the tools only' : 'Showing the explanations'); }, 'why');
    for (const l of (o.links || [])) { if (l.when && !l.when()) continue; mk(l.label, l.aria || l.label, l.run, l.icon || 'link'); }   // the tool's own jumps (e.g. licenses)
    const bReset = mk('reset order', 'Put the sections back in their first order', () => { delete st.grp; applyOrder(DEFAULT); persist(); say('Order reset'); }, 'reset');
    const first = movable()[0] || secs()[0];
    root.insertBefore(bar, first);
    let kbar = null; const kbtn = [];
    if (KINDS.length) {
      kbar = document.createElement('div'); kbar.className = 'sfs-kinds'; kbar.setAttribute('role', 'group'); kbar.setAttribute('aria-label', o.label + ': show');
      const chip = (id, name, icon) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.kind = id; b.innerHTML = (icon ? '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + icon + '</svg>' : '') + '<span></span>'; b.lastChild.textContent = name;
        b.onclick = () => { st.kind = id; if (!id) delete st.kind; persist(); paintHidden(); syncKinds(); const n = secs().filter(x => !x.classList.contains('sfs-off') && !x.classList.contains('sfs-gone')).length; say(id ? 'Showing ' + name + ': ' + n + ' sections' : 'Showing every section'); };
        kbar.appendChild(b); kbtn.push(b); };
      chip('', o.kindsAll || 'All', '');
      KINDS.forEach(k => chip(k.id, k.name, k.icon || ''));
      root.insertBefore(kbar, bar);
    }
    function syncKinds() { kbtn.forEach(b => b.setAttribute('aria-pressed', String((st.kind || '') === b.dataset.kind))); }
    syncKinds();
    function sync() {
      const loose = secs().filter(s => !kept(s)), all = loose.length && loose.every(s => s.classList.contains('cx-shut'));
      setIco(bFold, all ? 'open' : 'fold', all ? 'open all' : 'fold all');
      const fl = all ? 'Open every section' : 'Fold every section that is not kept open'; bFold.setAttribute('aria-label', fl); bFold.title = fl;
      bFocus.setAttribute('aria-pressed', String(!!st.focus)); bBrief.setAttribute('aria-pressed', String(!!st.brief));
      (briefScope || root).classList.toggle('sfs-brief', !!st.brief);
      bReset.hidden = movable().map(s => s.id).join() === DEFAULT.join();
      placeHeads();
    }

    /* folding: the tool's own handler runs on the button first; this follows it */
    const onFold = e => {
      const b = e.target.closest && e.target.closest('.cx-grpbtn'); if (!b) return;
      const s = b.parentNode; if (!s || secs().indexOf(s) < 0) return;
      if (st.focus && !s.classList.contains('cx-shut')) secs().forEach(x => { if (x !== s && !kept(x)) setShut(x, true); });
      persist();
    };
    root.addEventListener('click', onFold);
    for (const x of extra()) x.addEventListener('click', onFold);

    /* each section's handles: the grip (movable ones), the keep pin, the crossed eye. wire() runs once per section,
       at mount and for any section the tool adds later (below) */
    const wired = new WeakSet();
    function wire(s) {
      if (wired.has(s)) return; wired.add(s);
      { const ks = kindsOf(s.id), hb = s.querySelector(':scope>.cx-grpbtn');
        if (ks.length && hb && !hb.querySelector('.sfs-ktag')) { const t = document.createElement('span'); t.className = 'sfs-ktag'; t.setAttribute('aria-hidden', 'true'); t.title = ks.map(k => k.name).join(', ');
          t.innerHTML = ks.map(k => '<svg viewBox="0 0 24 24" focusable="false">' + (k.icon || '') + '</svg>').join('');
          const nm = hb.querySelector('.nm,.cx-gname,.cx-grptitle,b,strong'); if (nm && nm.parentNode === hb) nm.after(t); else hb.appendChild(t); } }
      if (isFixed(s)) s.classList.add('sfs-sec', 'sfs-fixed');
      else {
        s.classList.add('sfs-sec');
        const g = document.createElement('button'); g.type = 'button'; g.className = 'sfs-grip'; g.innerHTML = GRIP;
        g.setAttribute('aria-label', 'Move ' + nameOf(s) + '. Drag, or use the arrow keys');
        s.appendChild(g);
        g.addEventListener('keydown', e => {
          const ms = movable(), i = ms.indexOf(s); let j = -1;
          if (e.key === 'ArrowUp') j = i - 1; else if (e.key === 'ArrowDown') j = i + 1; else if (e.key === 'Home') j = 0; else if (e.key === 'End') j = ms.length - 1; else return;
          e.preventDefault(); if (j < 0 || j >= ms.length || j === i) return;
          const ref = j < i ? ms[j] : ms[j].nextSibling; s.parentNode.insertBefore(s, ref); g.focus(); persist();
          say(nameOf(s) + ', ' + (j + 1) + ' of ' + ms.length);
        });
        g.addEventListener('pointerdown', e => drag(e, s, g));
      }
      if (s.parentNode !== root) s.classList.add('sfs-out');
      /* keep pins, on every section */
      const k = document.createElement('button'); k.type = 'button'; k.className = 'sfs-keep'; k.innerHTML = '<svg class="sfs-pin" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M9 3.5h6l-1 6 3.5 3.5h-11L10 9.5z"/><path d="M12 13v7.5"/></svg>';
      const syncK = () => { k.setAttribute('aria-pressed', String(kept(s))); k.setAttribute('aria-label', (kept(s) ? 'Kept open: ' : 'Keep open: ') + nameOf(s) + (kept(s) ? '. Tap to let it fold with the rest' : '. It stays open when the rest fold')); };
      k.onclick = () => { st.keep = (st.keep || []).filter(id => id !== s.id); if (k.getAttribute('aria-pressed') !== 'true') { st.keep.push(s.id); setShut(s, false); } syncK(); persist(); say(nameOf(s) + (kept(s) ? ' kept open' : ' folds with the rest')); };
      syncK(); s.insertBefore(k, s.querySelector(':scope>.sfs-grip') || null);
      /* the crossed eye, on every section that may be hidden */
      if (canHide(s)) {
        s.classList.add('sfs-can');
        const h = document.createElement('button'); h.type = 'button'; h.className = 'sfs-hide'; h.innerHTML = EYE_OFF;
        h.setAttribute('aria-label', 'Hide ' + nameOf(s) + '. Bring it back in Settings'); h.title = 'Hide ' + nameOf(s);
        h.onclick = () => { let next = s.nextElementSibling; while (next && next.classList && next.classList.contains('sfs-head')) next = next.nextElementSibling;   /* past a group heading (review cab9b9a-r-1) */ hideSec(s.id); const f = next && next.querySelector && next.querySelector(':scope>.cx-grpbtn'); if (f) f.focus({ preventScroll: true }); };
        s.insertBefore(h, s.querySelector(':scope>.sfs-keep') || null);
      }
    }
    for (const s of secs()) wire(s);

    /* LATE SECTIONS (Current 0.26.23, 20 Oct): a section the tool builds after mount (Current's Founders Club is drawn
       a tick later) used to stay bare: a thin rule, no grip, pin or eye. Now any section that joins the column is
       wired like the rest, takes its saved place and fold if this device has seen it, and its shipped place if not. */
    if (window.MutationObserver) new MutationObserver(ms => {
      let any = false;
      for (const m of ms) for (const n of m.addedNodes) {
        if (n.nodeType !== 1 || !n.id || wired.has(n) || !n.matches(o.section)) continue;
        any = true; wire(n);
        const oi = Array.isArray(o.order) ? o.order.indexOf(n.id) : -1;
        if (!isFixed(n) && DEFAULT.indexOf(n.id) < 0 && oi >= 0) { const before = o.order.slice(0, oi).reverse().find(id => DEFAULT.indexOf(id) >= 0); DEFAULT.splice(before ? DEFAULT.indexOf(before) + 1 : 0, 0, n.id); }   // a late section the tool placed in o.order goes where it said
        else if (!isFixed(n) && DEFAULT.indexOf(n.id) < 0) { const ids = movable().map(x => x.id), i = ids.indexOf(n.id); const after = ids.slice(0, i).reverse().find(id => DEFAULT.indexOf(id) >= 0); DEFAULT.splice(after ? DEFAULT.indexOf(after) + 1 : 0, 0, n.id); }
        const seen = Array.isArray(st.order) && st.order.indexOf(n.id) >= 0;
        if (seen) { applyOrder(st.order); if (Array.isArray(st.shut)) setShut(n, st.shut.indexOf(n.id) >= 0); }
        else {
          if (oi >= 0 && !isFixed(n)) {   // not in a saved order: next to its shipped neighbour in whatever order is in use
            if (!Array.isArray(st.order)) applyOrder(DEFAULT);
            else { const ids = st.order.slice(), nb = o.order.slice(0, oi).reverse().find(id => ids.indexOf(id) >= 0); ids.splice(nb ? ids.indexOf(nb) + 1 : 0, 0, n.id); applyOrder(ids); } }
          if (Array.isArray(st.shut) && st.shut.indexOf(n.id) >= 0) setShut(n, true);   // its saved fold, kept through an order reset (review 5239a76-r-1)
          else if (st.focus || (o.start && o.start.folded && !Array.isArray(st.shut)) || secs().filter(x => x !== n && !kept(x)).every(x => x.classList.contains('cx-shut'))) setShut(n, true);   // a newcomer folds with the rest
        }
        if (kept(n)) setShut(n, false);
      }
      if (any) { paintHidden(); sync(); }
    }).observe(root, { childList: true });
    paintHidden();

    /* drag: fold everything to its header, let the section follow the pointer, swap as it passes a neighbour's middle */
    function drag(e, s, g) {
      if (e.button > 0) return;
      e.preventDefault();
      try { g.setPointerCapture(e.pointerId); } catch (_) {}
      const was = secs().map(x => [x, x.classList.contains('cx-shut')]);
      const y0 = e.clientY, top0 = s.getBoundingClientRect().top;
      secs().forEach(x => setShut(x, true));
      // keep the grabbed header under the finger after the column shrinks
      const scroller = (() => { let p = root; while (p && p !== document.body) { const cs = getComputedStyle(p); if (/(auto|scroll)/.test(cs.overflowY) && p.scrollHeight > p.clientHeight) return p; p = p.parentElement; } return document.scrollingElement; })();
      scroller.scrollTop += s.getBoundingClientRect().top - top0;
      const grab = y0 - s.getBoundingClientRect().top;
      let y = y0, dy = 0, raf = 0, moved = false;
      root.classList.add('sfs-dragging'); s.classList.add('sfs-lift');
      function place() {
        const nat = s.getBoundingClientRect().top - dy;
        dy = (y - grab) - nat; s.style.transform = 'translateY(' + dy + 'px)';
        const want = y - grab, h = s.offsetHeight;
        const ms = movable(), i = ms.indexOf(s), prev = ms[i - 1], next = ms[i + 1];
        if (prev) { const r = prev.getBoundingClientRect(); if (want < r.top + r.height / 2) { s.parentNode.insertBefore(s, prev); moved = true; } }
        if (next) { const r = next.getBoundingClientRect(); if (want + h > r.top + r.height / 2) { s.parentNode.insertBefore(next, s); moved = true; } }
        const nat2 = s.getBoundingClientRect().top - dy; dy = (y - grab) - nat2; s.style.transform = 'translateY(' + dy + 'px)';
      }
      function tick() {   // scroll the column when the finger nears its top or bottom
        raf = 0; const r = scroller === document.scrollingElement ? { top: 0, bottom: innerHeight } : scroller.getBoundingClientRect(), edge = 56;
        let v = 0; if (y < r.top + edge) v = -Math.ceil((r.top + edge - y) / 6); else if (y > r.bottom - edge) v = Math.ceil((y - (r.bottom - edge)) / 6);
        if (v) { scroller.scrollTop += v; place(); raf = requestAnimationFrame(tick); }
      }
      const mv = ev => { y = ev.clientY; place(); if (!raf) raf = requestAnimationFrame(tick); };
      const up = () => {
        g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up);
        if (raf) cancelAnimationFrame(raf);
        s.style.transform = ''; s.classList.remove('sfs-lift'); root.classList.remove('sfs-dragging');
        was.forEach(([x, shut]) => setShut(x, shut));
        persist();
        const ms = movable(); if (moved) say(nameOf(s) + ' moved to ' + (ms.indexOf(s) + 1) + ' of ' + ms.length);
        try { s.querySelector(':scope>.cx-grpbtn').scrollIntoView({ block: 'nearest' }); } catch (_) {}
      };
      g.addEventListener('pointermove', mv); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
    }

    const api = {
      root,
      show: showSec, hide: hideSec, hidden: hiddenList,
      showAll() { const l = hiddenList(); l.forEach(x => { shownAuto[x.id] = 1; }); st.hidden = []; persist(); paintHidden(); if (l.length) say('Every section shown'); return l.length; },
      owns: id => { const s = document.getElementById(id); return !!s && secs().indexOf(s) >= 0; },
      controls(host, opts) {
        const h = typeof host === 'string' ? document.querySelector(host) : host; if (!h) return null; opts = opts || {};
        const row = document.createElement('div'); row.className = 'dsp-row sfs-hrow'; row.dataset.row = 'hidden';
        const hid = 'sfs-hlab-' + (window.__sfsHidN = (window.__sfsHidN || 0) + 1);   /* a method shorthand cannot name itself: `controls._n` was a ReferenceError (found 24 Nov by his iPad self-test: "Can't find variable: controls") and stopped the Performance section's Muted list */
        row.innerHTML = '<span class="dsp-lab" id="' + hid + '">' + (opts.label || 'Hidden') + '</span><div class="sfs-hlist" role="group" aria-labelledby="' + hid + '"></div>';
        const list = row.querySelector('.sfs-hlist');
        const paint = () => { const l = hiddenList(); list.innerHTML = '';
          if (!l.length) { const e = document.createElement('em'); e.textContent = opts.none || 'Nothing hidden. The crossed eye on a section hides it.'; list.appendChild(e); return; }
          l.forEach(x => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = EYE + '<span></span>'; b.lastChild.textContent = x.name + (x.auto && opts.autoNote ? ' ' + opts.autoNote(x.id) : '');
            b.setAttribute('aria-label', 'Show ' + x.name + ' again'); b.title = 'Show ' + x.name; b.onclick = () => showSec(x.id); list.appendChild(b); });
          if (l.length > 1) { const a = document.createElement('button'); a.type = 'button'; a.className = 'sfs-all'; a.textContent = 'show all'; a.setAttribute('aria-label', 'Show every hidden section'); a.onclick = () => api.showAll(); list.appendChild(a); } };
        HL.push(paint); paint();
        h.insertBefore(row, opts.before || null); return row;
      },
      open(id) { const s = document.getElementById(id); if (!s) return null; if (secs().indexOf(s) >= 0 && isHidden(s)) showSec(id); if (isOff(s)) { delete st.kind; paintHidden(); syncKinds(); } setShut(s, false); if (st.focus) secs().forEach(x => { if (x !== s && !kept(x)) setShut(x, true); }); persist(); return s; },
      state: () => JSON.parse(JSON.stringify(st)),
      kind(id) { const b = kbtn.find(x => x.dataset.kind === (id || '')); if (b) b.click(); return st.kind || ''; },
      /* end(el, name): a tool's own control at the right end of the row, over the grips (Dimitry, 20 Oct: the drawer's
         pin goes here, and the rest move left by one). It gets the row's look and its hint. */
      end(el, name) { if (!el) return null; el.classList.add('sfs-end'); if (name) el.dataset.name = name;
        el.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch' && el.dataset.name) show(el); }); el.addEventListener('pointerleave', hide);
        el.addEventListener('focus', () => { if (el.dataset.name) show(el); }); el.addEventListener('blur', hide);
        bar.appendChild(el); return el; }
    };
    ROOTS.push(api); sync();
    return api;
  }
  /* ready-made kind icons, in the studio's line style: learn (an open book), setup (sliders), perform (people) */
  const KIND = { learn: '<path d="M12 6.5C10.5 5 8 4.5 4 4.5v13c4 0 6.5.5 8 2 1.5-1.5 4-2 8-2v-13c-4 0-6.5.5-8 2z"/><path d="M12 6.5v13"/>',
    setup: '<path d="M4 7h16M4 12h16M4 17h16"/><circle cx="9" cy="7" r="1.9"/><circle cx="15.5" cy="12" r="1.9"/><circle cx="7.5" cy="17" r="1.9"/>',
    perform: '<circle cx="8.5" cy="8" r="2.8"/><circle cx="16.5" cy="9" r="2.2"/><path d="M3.5 19.5a5 5 0 0 1 10 0M14 15.2a4 4 0 0 1 6.5 3.3"/>' };
  window.SurfaceSections = { KIND, mount, open: id => { for (const r of ROOTS) if (r.owns(id)) return r.open(id); for (const r of ROOTS) { const s = r.open(id); if (s) return s; } return null; },   /* the column that owns the section first (6 Dec: with two columns on a page, the first one opened it without clearing its own filter) */
    show: id => { for (const r of ROOTS) if (r.owns(id)) return r.show(id); return false; },
    hide: id => { for (const r of ROOTS) if (r.owns(id)) return r.hide(id); return false; },
    showAll: () => ROOTS.reduce((n, r) => n + r.showAll(), 0),
    hidden: () => ROOTS.flatMap(r => r.hidden()),
    controls: (host, opts) => ROOTS[0] ? ROOTS[0].controls(host, opts) : null };
})();
