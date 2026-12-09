// Camera moves for the Astra point-cloud page.
//
// A "move" is a camera path: where the virtual camera is and what it looks at,
// over time. Moves come from recipes (orbit, spiral, ...) or are recorded by
// dragging the view. They can be saved to a library, put in a sequence, played
// endlessly, and started automatically when someone approaches the camera.
// Playback speed is a function supplied by the page, so it can be animated or
// follow the sound.

const TAU = Math.PI * 2;
const ease = x => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const noise = (x, seed) => {          // smooth 1-D value noise, -1..1
  const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f);
  const a = hash(i + seed * 57), b = hash(i + 1 + seed * 57);
  return (a + (b - a) * s) * 2 - 1;
};

// Recipes: u = 0..1 through one cycle. They return [azimuth, elevation, radius
// factor] around the centre of the scene, or a full pose for fly-through.
export const RECIPES = {
  orbit:   { name: "Orbit",       hint: "circle all the way round",
             f: u => [TAU * u, 0.12, 1] },
  bounce:  { name: "Bounce",      hint: "orbit while hopping up and down",
             f: u => { const h = Math.abs(Math.sin(TAU * 2 * u)); return [TAU * u, 0.05 + 0.55 * h, 1 - 0.18 * h]; } },
  spiral:  { name: "Spiral",      hint: "two turns, diving in and back out",
             f: u => [TAU * 2 * u, 0.15 * Math.sin(TAU * u), 1 - 0.75 * Math.sin(Math.PI * u)] },
  topdown: { name: "Top-down",    hint: "spin from above, then come down to the front",
             f: u => [TAU * 1.5 * u, 0.05 + 1.4 * (1 - ease(u)), 1] },
  swing:   { name: "Swing",       hint: "sweep side to side in front",
             f: u => [0.9 * Math.sin(TAU * u), 0.15 * Math.sin(TAU * 2 * u), 1] },
  fly:     { name: "Fly-through", hint: "glide forward through the cloud",
             pose: (u, T, R) => { const z = T[2] + R * 1.3 - u * (R * 1.3 + 0.4), y = T[1] + 0.08 * Math.sin(TAU * u);
                                  return { p: [0, y, z], q: [0, y, z - 1] }; } },
  drift:   { name: "Drift",       hint: "wander slowly and unpredictably",
             f: u => [0.7 * noise(u * 4, 1), 0.3 * noise(u * 4, 2), 1 + 0.3 * noise(u * 4, 3)] },
};

export function createMoves(ctx) {
  const { camera, controls, $, toast } = ctx;
  const T = [ctx.START_TARGET.x, ctx.START_TARGET.y, ctx.START_TARGET.z];
  const R = ctx.START_POS.distanceTo(ctx.START_TARGET);
  const HOME = { p: [ctx.START_POS.x, ctx.START_POS.y, ctx.START_POS.z], q: T.slice() };

  // ---- library -----------------------------------------------------------
  const builtins = Object.keys(RECIPES).map(k => ({ id: "r:" + k, name: RECIPES[k].name, kind: "recipe", recipe: k, dur: 16, size: 1, builtin: true }));
  let library = [];
  try { library = JSON.parse(localStorage.getItem("astraMoves") || "[]"); } catch (e) {}
  // carry over the single move saved by the earlier version of the page
  try {
    const old = JSON.parse(localStorage.getItem("astraMove") || "null");
    if (Array.isArray(old) && old.length > 1 && !library.length) library.push({ id: "m" + Date.now(), name: "My move", kind: "recorded", samples: old });
  } catch (e) {}
  const save = () => { try { localStorage.setItem("astraMoves", JSON.stringify(library)); } catch (e) {} };
  const all = () => [...builtins, ...library];
  const byId = id => all().find(m => m.id === id);
  const durOf = m => m.kind === "recorded" ? m.samples.at(-1).t * (m.bounce ? 2 : 1) : m.dur;

  // ---- poses ---------------------------------------------------------------
  function sph(az, el, rf) {
    const r = R * rf;
    return { p: [T[0] + r * Math.sin(az) * Math.cos(el), T[1] + r * Math.sin(el), T[2] + r * Math.cos(az) * Math.cos(el)], q: T.slice() };
  }
  function poseAt(m, t) {
    if (m.kind === "home") return HOME;
    if (m.kind === "recorded") {
      const s = m.samples, d = s.at(-1).t;
      if (m.bounce) { t = t % (2 * d); if (t > d) t = 2 * d - t; } else t = t % d;
      let lo = 0, hi = s.length - 1;
      while (hi - lo > 1) { const k = (lo + hi) >> 1; if (s[k].t <= t) lo = k; else hi = k; }
      const a = s[lo], b = s[hi], f = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
      const L = (x, y) => x + (y - x) * f;
      return { p: [L(a.p[0], b.p[0]), L(a.p[1], b.p[1]), L(a.p[2], b.p[2])], q: [L(a.q[0], b.q[0]), L(a.q[1], b.q[1]), L(a.q[2], b.q[2])] };
    }
    const rec = RECIPES[m.recipe], u = ((t / m.dur) % 1 + 1) % 1;
    if (rec.pose) return rec.pose(u, T, R * m.size);
    const [az, el, rf] = rec.f(u);
    return sph(az, el, rf * m.size);
  }
  function applyPose(o) {
    camera.position.set(o.p[0], o.p[1], o.p[2]);
    controls.target.set(o.q[0], o.q[1], o.q[2]);
    camera.lookAt(controls.target);
  }
  const currentPose = () => ({ p: camera.position.toArray(), q: controls.target.toArray() });

  // ---- player ----------------------------------------------------------------
  // One thing plays at a time: a single move on loop, or a sequence.
  let cur = null, tPath = 0, last = 0, from = null, blendT = 0, loopOne = false;
  const BLEND = 0.9; // seconds to glide from wherever the camera is into a new move
  let seq = { ids: [], order: "order", endless: true, playing: false, i: -1, deck: [] };

  function start(m, { loop = false } = {}) {
    cur = m; tPath = 0; loopOne = loop; from = currentPose(); blendT = 0; last = performance.now();
    controls.enabled = false;
    if (ctx.onStart) ctx.onStart();
    refresh();
  }
  function stop({ home = false } = {}) {
    seq.playing = false;
    if (home) { start({ kind: "home", name: "Home" }); return; }
    cur = null; controls.enabled = true; controls.update(); refresh();
  }
  function nextInSequence() {
    const ids = seq.ids.filter(byId);
    if (!ids.length) { stop(); return; }
    let i;
    if (seq.order === "random") i = Math.floor(Math.random() * ids.length);
    else if (seq.order === "shuffle") {
      if (!seq.deck.length) seq.deck = ids.map((_, k) => k).sort(() => Math.random() - 0.5);
      i = seq.deck.shift();
    } else i = (seq.i + 1) % ids.length;
    if (seq.order === "order" && seq.i + 1 >= ids.length && !seq.endless && seq.i >= 0) { stop(); return; }
    seq.i = i;
    seq.playing = true;
    start(byId(ids[i]));
  }
  function playSequence() { seq.i = -1; seq.deck = []; nextInSequence(); }

  // Called every animation frame. Returns true while a move drives the camera.
  function tick() {
    if (!cur) return false;
    const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
    const speed = Math.max(0, ctx.speed ? ctx.speed() : 1);
    tPath += dt * speed;
    blendT += dt;
    let o = poseAt(cur, tPath);
    if (from && blendT < BLEND) {
      const k = ease(blendT / BLEND), L = (a, b) => a.map((x, j) => x + (b[j] - x) * k);
      o = { p: L(from.p, o.p), q: L(from.q, o.q) };
    } else from = null;
    applyPose(o);
    if (cur.kind === "home" && blendT >= BLEND) { cur = null; controls.enabled = true; controls.update(); refresh(); return true; }
    if (seq.playing && !loopOne && cur.kind !== "home" && tPath >= durOf(cur)) nextInSequence();
    if (now - lastLabel > 250) { lastLabel = now; label(); }
    return true;
  }
  let lastLabel = 0;

  // ---- recording a custom move -----------------------------------------------
  let recording = false, recStart = 0, samples = [], lastRecorded = null;
  try { const l = library.filter(m => m.kind === "recorded").at(-1); if (l) lastRecorded = l; } catch (e) {}
  function sample() {
    if (!recording) return;
    const p = camera.position, q = controls.target;
    samples.push({ t: (performance.now() - recStart) / 1000, p: [p.x, p.y, p.z], q: [q.x, q.y, q.z] });
  }
  function toggleRec() {
    if (recording) {
      recording = false;
      if (samples.length < 2 || samples.at(-1).t < 0.3) { toast("Move too short — drag or zoom while recording"); }
      else {
        const n = library.filter(m => m.kind === "recorded").length + 1;
        lastRecorded = { id: "m" + Date.now(), name: "My move " + n, kind: "recorded", samples, bounce: $("moveBounce").checked };
        library.push(lastRecorded); save();
        toast(`Saved “${lastRecorded.name}” (${samples.at(-1).t.toFixed(1)} s) — press Loop, or find it in Moves`);
      }
    } else {
      stop();
      samples = []; recStart = performance.now(); recording = true; sample();
      toast("Recording camera move — drag, scroll and pan, then press Stop");
    }
    refresh();
  }
  function toggleLoop() {
    if (cur) { stop(); return; }
    if (!lastRecorded) { toast("Record a move first, or pick one in Moves"); return; }
    lastRecorded.bounce = $("moveBounce").checked;
    start(lastRecorded, { loop: true });
  }

  // ---- approach trigger --------------------------------------------------------
  // Fires when someone arrives (after the space was empty for 1.5 s), not
  // continuously, so stopping a sequence by hand doesn't restart it.
  let present = false, changedAt = 0, armed = true;
  function presence(here) {
    const now = performance.now();
    if (here !== present) { present = here; changedAt = now; }
    const held = now - changedAt;
    if (!present && held > 1500) armed = true;
    if (present && held > 400 && armed && $("mvTrigger").checked && seq.ids.length) {
      armed = false;
      if (!seq.playing) { playSequence(); toast("Someone’s here — playing the sequence"); }
    }
    if (!present && held > 3000 && $("mvTrigger").checked && seq.playing) {
      stop({ home: $("mvHome").checked });
    }
  }

  // ---- panel UI ----------------------------------------------------------------
  let selRecipe = "orbit";
  function label() {
    $("moveRec").classList.toggle("on", recording);
    $("moveRec").textContent = recording ? "■ Stop" : "● Rec";
    const looping = !!cur && cur.kind !== "home";
    $("movePlay").classList.toggle("on", looping);
    $("movePlay").textContent = looping ? "■ Stop" : "▶ Loop";
    $("movePlay").disabled = recording;
    $("moveInfo").textContent = recording ? "recording…" : looping ? (cur.name || "") : "";
    $("mvSeqPlay").textContent = seq.playing ? "■ Stop" : "▶ Play sequence";
    $("mvSeqPlay").classList.toggle("on", seq.playing);
    document.querySelectorAll("#mvLib .mvRow").forEach(r => r.classList.toggle("playing", !!cur && cur.id === r.dataset.id));
  }
  function refresh() { renderLib(); renderSeq(); label(); }

  function renderRecipes() {
    $("mvRecipes").innerHTML = Object.entries(RECIPES).map(([k, r]) =>
      `<button data-r="${k}" title="${r.hint}" class="${k === selRecipe ? "on" : ""}">${r.name}</button>`).join("");
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
  function renderLib() {
    $("mvLib").innerHTML = all().map(m => `
      <div class="mvRow" data-id="${m.id}">
        <span class="mvName" title="${m.builtin ? "Recipe" : "Double-click to rename"}">${esc(m.name)}${m.kind === "recipe" && !m.builtin ? ` <i>${RECIPES[m.recipe].name.toLowerCase()} · ${m.dur}s</i>` : m.kind === "recorded" ? ` <i>${m.samples.at(-1).t.toFixed(1)}s${m.bounce ? " · bounce" : ""}</i>` : ""}</span>
        <button data-a="play" title="Play on loop">▶</button>
        <button data-a="add" title="Add to the sequence">＋</button>
        ${m.builtin ? "" : `<button data-a="del" title="Delete">✕</button>`}
      </div>`).join("");
  }
  function renderSeq() {
    const ids = seq.ids;
    $("mvSeq").innerHTML = ids.length ? ids.map((id, i) => {
      const m = byId(id);
      return `<button class="chip ${seq.playing && seq.i === i ? "on" : ""}" data-i="${i}" title="Click to remove">${esc(m ? m.name : "?")}</button>`;
    }).join("") : `<span class="lbl">Add moves with ＋ to build a sequence</span>`;
  }
  function saveSeq() { try { localStorage.setItem("astraSeq", JSON.stringify({ ids: seq.ids, order: seq.order, endless: seq.endless, trigger: $("mvTrigger").checked, home: $("mvHome").checked })); } catch (e) {} }
  try {
    const s = JSON.parse(localStorage.getItem("astraSeq") || "null");
    if (s) { seq.ids = s.ids || []; seq.order = s.order || "order"; seq.endless = s.endless !== false;
             $("mvOrder").value = seq.order; $("mvEndless").checked = seq.endless; $("mvTrigger").checked = !!s.trigger; $("mvHome").checked = s.home !== false; }
  } catch (e) {}

  $("mvRecipes").onclick = e => {
    const k = e.target.dataset.r; if (!k) return;
    selRecipe = k; renderRecipes();
    start({ id: "preview", name: RECIPES[k].name, kind: "recipe", recipe: k, dur: +$("mvDur").value, size: +$("mvSize").value }, { loop: true });
  };
  const syncParams = () => {
    $("mvDurV").textContent = $("mvDur").value + " s";
    $("mvSize").nextElementSibling.textContent = (+$("mvSize").value).toFixed(2) + "×";
    if (cur && cur.id === "preview") { cur.dur = +$("mvDur").value; cur.size = +$("mvSize").value; }
  };
  $("mvDur").oninput = syncParams; $("mvSize").oninput = syncParams; syncParams();
  $("mvSaveRecipe").onclick = () => {
    const r = RECIPES[selRecipe], dur = +$("mvDur").value, size = +$("mvSize").value;
    const m = { id: "m" + Date.now(), name: `${r.name} ${dur}s${size !== 1 ? " ×" + size : ""}`, kind: "recipe", recipe: selRecipe, dur, size };
    library.push(m); save(); refresh(); toast(`Saved “${m.name}”`);
  };
  $("mvLib").onclick = e => {
    const row = e.target.closest(".mvRow"); if (!row) return;
    const m = byId(row.dataset.id), a = e.target.dataset.a; if (!m || !a) return;
    if (a === "play") start(m, { loop: true });
    else if (a === "add") { seq.ids.push(m.id); saveSeq(); renderSeq(); }
    else if (a === "del") { library = library.filter(x => x !== m); seq.ids = seq.ids.filter(id => id !== m.id); save(); saveSeq(); if (cur === m) stop(); refresh(); }
  };
  $("mvLib").ondblclick = e => {
    const row = e.target.closest(".mvRow"); const m = row && byId(row.dataset.id);
    if (!m || m.builtin) return;
    const n = prompt("Name this move", m.name);
    if (n && n.trim()) { m.name = n.trim().slice(0, 40); save(); refresh(); }
  };
  $("mvSeq").onclick = e => {
    const i = e.target.dataset.i; if (i === undefined) return;
    seq.ids.splice(+i, 1); saveSeq(); renderSeq();
  };
  $("mvSeqPlay").onclick = () => (seq.playing ? stop() : playSequence());
  $("mvSeqClear").onclick = () => { seq.ids = []; saveSeq(); renderSeq(); };
  $("mvOrder").onchange = () => { seq.order = $("mvOrder").value; seq.deck = []; saveSeq(); };
  $("mvEndless").onchange = () => { seq.endless = $("mvEndless").checked; saveSeq(); };
  $("mvTrigger").onchange = () => { armed = true; saveSeq(); };   // someone already there counts as arriving
  $("mvHome").onchange = saveSeq;

  // Export / import the whole library and sequence as a file, to back up or share.
  $("mvExport").onclick = () => {
    const blob = new Blob([JSON.stringify({ format: "astra-moves", version: 1, moves: library, sequence: seq.ids }, null, 1)], { type: "application/json" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "astra-moves.json" });
    document.body.appendChild(a); a.click(); a.remove();
    toast("Saved astra-moves.json to your Downloads folder");
  };
  $("mvImport").onclick = () => $("mvImportFile").click();
  $("mvImportFile").onchange = async () => {
    const f = $("mvImportFile").files[0]; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (d.format !== "astra-moves") throw new Error("not an Astra moves file");
      const have = new Set(library.map(m => m.id));
      const added = (d.moves || []).filter(m => !have.has(m.id) && (m.kind === "recorded" ? Array.isArray(m.samples) && m.samples.length > 1 : RECIPES[m.recipe]));
      library.push(...added);
      if (Array.isArray(d.sequence) && !seq.ids.length) seq.ids = d.sequence;
      save(); saveSeq(); refresh(); toast(`Imported ${added.length} move${added.length === 1 ? "" : "s"}`);
    } catch (e) { toast("Couldn’t import: " + e.message); }
    $("mvImportFile").value = "";
  };

  $("moveRec").onclick = toggleRec;
  $("movePlay").onclick = toggleLoop;
  renderRecipes(); refresh();

  return { tick, sample, toggleRec, toggleLoop, stop, presence, playing: () => !!cur, refresh };
}
