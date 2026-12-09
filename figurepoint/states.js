// States for Point Player: save the whole look under a name, then morph
// smoothly from one look to another, by hand, with an A/B crossfader, or as
// a sequence (endless, random, or started when someone approaches).
//
// A state is plain data the page reads and writes for us:
//   { num:  { near: 400, far: 4000, ... }      numbers: glide from one to the other
//     col:  { c0: "#ff2bd6", ... }            colours: blend
//     disc: { colorMode, palette, camBW, ... } switches: flip half-way
//                                              (the page cross-fades palettes and colour modes itself)
//     mods: { near: { wave, speed, amt }, ... } ~ animations: fade in and out }

const smooth = u => u * u * (3 - 2 * u);
const lerp = (a, b, k) => a + (b - a) * k;
const toRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const toHex = c => "#" + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
// Colours blend in linear light, so the colours in between stay bright.
const lin = v => Math.pow(v / 255, 2.2), unlin = v => 255 * Math.pow(Math.max(0, v), 1 / 2.2);
export function mixHex(a, b, k) {
  if (k <= 0) return a; if (k >= 1) return b;
  const A = toRgb(a), B = toRgb(b);
  return toHex(A.map((x, i) => unlin(lerp(lin(x), lin(B[i]), k))));
}
// A ~ animation fades in from nothing, fades out to nothing, or dips through
// nothing when it changes wave, so nothing ever jumps.
function mixMod(a, b, k) {
  if (k >= 1) return { ...b };
  if (a.wave === b.wave) return { wave: a.wave, speed: lerp(a.speed, b.speed, k), amt: lerp(a.amt, b.amt, k) };
  if (a.wave === "off") return { wave: b.wave, speed: b.speed, amt: b.amt * k };
  if (b.wave === "off") return { wave: a.wave, speed: a.speed, amt: a.amt * (1 - k) };
  return k < 0.5 ? { wave: a.wave, speed: a.speed, amt: a.amt * (1 - 2 * k) }
                 : { wave: b.wave, speed: b.speed, amt: b.amt * (2 * k - 1) };
}
export function frameAt(A, B, k) {
  k = Math.max(0, Math.min(1, k));
  const f = { num: {}, col: {}, disc: {}, mods: {}, k, from: A, to: B };
  for (const p in B.num) f.num[p] = k >= 1 || !(p in A.num) ? B.num[p] : lerp(A.num[p], B.num[p], k);
  for (const p in B.col) f.col[p] = p in A.col ? mixHex(A.col[p], B.col[p], k) : B.col[p];
  for (const p in B.disc) f.disc[p] = k >= 0.5 || !(p in A.disc) ? B.disc[p] : A.disc[p];
  for (const p in B.mods || {}) f.mods[p] = A.mods?.[p] ? mixMod(A.mods[p], B.mods[p], k) : { ...B.mods[p] };
  return f;
}

export function createStates(ctx) {
  const { $, toast, read, write, thumb } = ctx;
  let list = [];
  try { list = JSON.parse(localStorage.getItem("astraStates") || "[]"); } catch (e) {}
  const save = () => { try { localStorage.setItem("astraStates", JSON.stringify(list)); } catch (e) { toast("Couldn’t save — the browser’s storage is full"); } };
  const byId = id => list.find(s => s.id === id);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  let current = null;   // id of the state we last went to

  // ---- morphing ------------------------------------------------------------------
  let morph = null;     // { A, B, t0, ms, first }
  const morphSecs = () => +$("stMorph").value;
  function morphTo(s, secs = morphSecs()) {
    const A = read();
    if (secs <= 0) { write({ ...frameAt(A, s, 1), start: true }); morph = null; return; }
    morph = { A, B: s, t0: performance.now(), ms: secs * 1000, first: true };
  }
  function goTo(id, secs) {
    const s = byId(id); if (!s) return;
    current = id; morphTo(s.s, secs); label();
  }

  // ---- sequence ------------------------------------------------------------------
  let seq = { ids: [], order: "order", endless: true, playing: false, i: -1, deck: [], nextAt: 0 };
  function next() {
    const ids = seq.ids.filter(byId);
    if (!ids.length) { stopSeq(); return; }
    if (seq.order === "order" && seq.i + 1 >= ids.length && !seq.endless && seq.i >= 0) { stopSeq(); return; }
    let i;
    if (seq.order === "random") { i = Math.floor(Math.random() * ids.length); if (ids.length > 1 && i === seq.i) i = (i + 1) % ids.length; }
    else if (seq.order === "shuffle") {
      if (!seq.deck.length) seq.deck = ids.map((_, k) => k).sort(() => Math.random() - 0.5);
      i = seq.deck.shift();
    } else i = (seq.i + 1) % ids.length;
    seq.i = i; seq.playing = true;
    goTo(ids[i]);
    seq.nextAt = performance.now() + (morphSecs() + +$("stStay").value) * 1000;
    renderSeq();
  }
  function playSeq() { seq.i = -1; seq.deck = []; next(); }
  function stopSeq() { seq.playing = false; renderSeq(); label(); }

  // Called every animation frame.
  function tick(now) {
    if (morph) {
      const u = Math.min(1, (now - morph.t0) / morph.ms);
      const k = $("stCurve").value === "linear" ? u : smooth(u);
      write({ ...frameAt(morph.A, morph.B, k), start: morph.first });
      morph.first = false;
      if (u >= 1) morph = null;
    }
    if (seq.playing && now >= seq.nextAt) next();
  }

  // ---- approach trigger (same rules as the camera-move sequence) -------------------
  let present = false, changedAt = 0, armed = true;
  function presence(here) {
    const now = performance.now();
    if (here !== present) { present = here; changedAt = now; }
    const held = now - changedAt;
    if (!present && held > 1500) armed = true;
    if (present && held > 400 && armed && $("stTrigger").checked && seq.ids.length) {
      armed = false;
      if (!seq.playing) { playSeq(); toast("Someone’s here — playing the states"); }
    }
    if (!present && held > 3000 && $("stTrigger").checked && seq.playing) {
      stopSeq();
      const back = $("stLeave").value;
      if (back && byId(back)) goTo(back);
    }
  }

  // ---- A/B crossfader ----------------------------------------------------------------
  function crossfade() {
    const a = byId($("stA").value), b = byId($("stB").value);
    if (!a || !b) { toast("Pick a state for A and for B"); return; }
    morph = null; if (seq.playing) stopSeq();
    write({ ...frameAt(a.s, b.s, +$("stMix").value), start: false });
  }

  // ---- panel ----------------------------------------------------------------------------
  function label() {
    $("stSeqPlay").textContent = seq.playing ? "■ Stop" : "▶ Play states";
    $("stSeqPlay").classList.toggle("on", seq.playing);
    document.querySelectorAll("#stList .stRow").forEach(r => r.classList.toggle("cur", r.dataset.id === current));
  }
  function options(sel, withNone) {
    const v = $(sel).value;
    $(sel).innerHTML = (withNone ? `<option value="">${withNone}</option>` : "") + list.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join("");
    if ([...$(sel).options].some(o => o.value === v)) $(sel).value = v;
  }
  function renderList() {
    $("stList").innerHTML = list.length ? list.map(s => `
      <div class="stRow" data-id="${s.id}">
        <button class="stGo" id="st_${s.id}" title="Morph to “${esc(s.name)}”">${s.img ? `<img src="${s.img}" alt="">` : ""}</button>
        <span class="stName" title="Double-click to rename">${esc(s.name)}</span>
        <button data-a="add" class="nomidi" title="Add to the sequence">＋</button>
        <button data-a="upd" class="nomidi" title="Replace with the look you have now">⟳</button>
        <button data-a="del" class="nomidi" title="Delete">✕</button>
      </div>`).join("") : `<span class="lbl">Nothing saved yet. Set up a look you like, give it a name and press Save.</span>`;
    options("stA"); options("stB"); options("stLeave", "Stay as it is");
    if (list[1] && $("stA").value === $("stB").value) $("stB").value = list[1].id;
    label(); ctx.onRender?.();
  }
  function renderSeq() {
    $("stSeq").innerHTML = seq.ids.length ? seq.ids.map((id, i) => {
      const s = byId(id);
      return `<button class="chip nomidi ${seq.playing && seq.i === i ? "on" : ""}" data-i="${i}" title="Click to remove">${esc(s ? s.name : "?")}</button>`;
    }).join("") : `<span class="lbl">Add states with ＋ to build a sequence</span>`;
  }
  const saveSeq = () => { try { localStorage.setItem("astraStateSeq", JSON.stringify({
    ids: seq.ids, order: seq.order, endless: seq.endless, stay: $("stStay").value, morph: $("stMorph").value,
    curve: $("stCurve").value, trigger: $("stTrigger").checked, leave: $("stLeave").value })); } catch (e) {} };
  let leaveSaved = "";
  try {
    const s = JSON.parse(localStorage.getItem("astraStateSeq") || "null");
    if (s) {
      seq.ids = s.ids || []; seq.order = s.order || "order"; seq.endless = s.endless !== false;
      $("stOrder").value = seq.order; $("stEndless").checked = seq.endless;
      if (s.stay) $("stStay").value = s.stay; if (s.morph) $("stMorph").value = s.morph;
      if (s.curve) $("stCurve").value = s.curve; $("stTrigger").checked = !!s.trigger; leaveSaved = s.leave || "";
    }
  } catch (e) {}

  function saveCurrent() {
    const name = $("stName").value.trim().slice(0, 40) || `Look ${list.length + 1}`;
    const s = { id: "s" + Date.now().toString(36), name, s: read(), img: thumb() };
    list.push(s); current = s.id; save(); renderList();
    $("stName").value = "";
    toast(`Saved “${name}”`);
  }
  $("stSave").onclick = saveCurrent;
  $("stName").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); saveCurrent(); } };
  $("stList").onclick = e => {
    const row = e.target.closest(".stRow"); if (!row) return;
    const s = byId(row.dataset.id); if (!s) return;
    if (e.target.closest(".stGo")) { if (seq.playing) stopSeq(); goTo(s.id); return; }
    const a = e.target.dataset.a;
    if (a === "add") { seq.ids.push(s.id); saveSeq(); renderSeq(); }
    else if (a === "upd") { s.s = read(); s.img = thumb(); save(); renderList(); toast(`Updated “${s.name}”`); }
    else if (a === "del") {
      if (!confirm(`Delete the state “${s.name}”?`)) return;
      list = list.filter(x => x !== s); seq.ids = seq.ids.filter(id => id !== s.id);
      save(); saveSeq(); renderList(); renderSeq();
    }
  };
  $("stList").ondblclick = e => {
    const row = e.target.closest(".stRow"); const s = row && byId(row.dataset.id);
    if (!s || !e.target.closest(".stName")) return;
    const n = prompt("Name this state", s.name);
    if (n && n.trim()) { s.name = n.trim().slice(0, 40); save(); renderList(); renderSeq(); }
  };
  $("stSeq").onclick = e => { const i = e.target.dataset.i; if (i === undefined) return; seq.ids.splice(+i, 1); saveSeq(); renderSeq(); };
  $("stSeqPlay").onclick = () => (seq.playing ? stopSeq() : playSeq());
  $("stSeqClear").onclick = () => { seq.ids = []; stopSeq(); saveSeq(); };
  $("stOrder").onchange = () => { seq.order = $("stOrder").value; seq.deck = []; saveSeq(); };
  $("stEndless").onchange = () => { seq.endless = $("stEndless").checked; saveSeq(); };
  $("stTrigger").onchange = () => { armed = true; saveSeq(); };
  $("stLeave").onchange = saveSeq; $("stCurve").onchange = saveSeq;
  const syncLabels = () => {
    const m = +$("stMorph").value;
    $("stMorphV").textContent = m ? m.toFixed(1) + " s" : "instant";
    $("stStayV").textContent = (+$("stStay").value).toFixed(0) + " s";
    $("stMixV").textContent = Math.round(+$("stMix").value * 100) + "% B";
  };
  $("stMorph").oninput = () => { syncLabels(); saveSeq(); };
  $("stStay").oninput = () => { syncLabels(); saveSeq(); };
  $("stMix").oninput = () => { syncLabels(); crossfade(); };
  $("stA").onchange = $("stB").onchange = () => { $("stMix").value = 0; syncLabels(); };

  $("stExport").onclick = () => {
    const blob = new Blob([JSON.stringify({ format: "point-player-states", version: 1, states: list, sequence: seq.ids }, null, 1)], { type: "application/json" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "point-player-states.json" });
    document.body.appendChild(a); a.click(); a.remove();
    toast("Saved point-player-states.json to your Downloads folder");
  };
  $("stImport").onclick = () => $("stImportFile").click();
  $("stImportFile").onchange = async () => {
    const f = $("stImportFile").files[0]; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (d.format !== "point-player-states") throw new Error("not a Point Player states file");
      const have = new Set(list.map(s => s.id));
      const added = (d.states || []).filter(s => s && s.id && s.s && s.s.num && !have.has(s.id));
      list.push(...added);
      if (Array.isArray(d.sequence) && !seq.ids.length) seq.ids = d.sequence;
      save(); saveSeq(); renderList(); renderSeq();
      toast(`Imported ${added.length} state${added.length === 1 ? "" : "s"}`);
    } catch (e) { toast("Couldn’t import: " + e.message); }
    $("stImportFile").value = "";
  };

  syncLabels(); renderList(); renderSeq();
  if (leaveSaved && byId(leaveSaved)) $("stLeave").value = leaveSaved;

  return {
    tick, presence, morphTo, goTo,
    apply: s => write({ ...frameAt(read(), s, 1), start: true }),
    busy: () => !!morph || seq.playing,
    morphing: () => !!morph,
    stop: () => { morph = null; stopSeq(); },
  };
}
