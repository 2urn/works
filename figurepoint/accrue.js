// Accrue: the camera stays still and nothing is erased.
//
// Every few frames some of the live points are copied into a second cloud that
// keeps them, so whatever moves through the room leaves a 3D trail behind it,
// like a long exposure made of points. Points are kept in the Astra's own space
// (metres, x right, y up, the room at negative z), so the accrued sculpture can
// be orbited and exported like the live cloud.
//
// A ring buffer holds up to `memory` points; when it is full the oldest go first.
// Each point remembers when it was born, so it can fade away after `fade` seconds
// (0 = keep for ever). Only the part of the buffer that changed is sent to the GPU.

export const ACCRUE_PRESETS = {
  "Long exposure": { mode: "moving", every: 1, density: 2, memory: 1500, fade: 0,   thresh: 0.25, hideLive: false },
  "Ghosts":        { mode: "moving", every: 1, density: 2, memory: 1200, fade: 6,   thresh: 0.2,  hideLive: false },
  "Comet":         { mode: "moving", every: 1, density: 1, memory: 800,  fade: 1.5, thresh: 0.3,  hideLive: false },
  "Sediment":      { mode: "all",    every: 15, density: 4, memory: 2500, fade: 0,  thresh: 0.25, hideLive: true },
  "Survey":        { mode: "all",    every: 3, density: 3, memory: 2000, fade: 20,  thresh: 0.25, hideLive: false },
};

export function createAccrue(THREE, scene) {
  const S = { on: false, ...ACCRUE_PRESETS["Long exposure"], preset: "Long exposure" };
  let cap = 0, head = 0, count = 0, frame = 0, jitter = 0, t0 = performance.now() / 1000;
  let geom = null, points = null, dirty = [], keptMatrix = null;   // dirty: [start, n] ranges in points

  const mat = new THREE.ShaderMaterial({
    uniforms: { uNow: { value: 0 }, uFade: { value: 0 }, uScale: { value: 1 }, uSize: { value: 2 } },
    vertexColors: true,
    vertexShader: `
      attribute float born;
      varying vec3 vColor;
      uniform float uNow, uFade, uScale, uSize;
      void main() {
        float age = uNow - born;
        float k = uFade > 0.0 ? 1.0 - age / uFade : 1.0;
        vColor = color * clamp(k, 0.0, 1.0);
        gl_Position = k <= 0.0 || born < 0.0 ? vec4(2.0, 2.0, 2.0, 1.0)      // gone: outside the view
                    : projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = max(1.0, floor(uSize * uScale + 0.5));
      }`,
    fragmentShader: `
      varying vec3 vColor;
      void main() { gl_FragColor = linearToOutputTexel(vec4(vColor, 1.0)); }`,
  });

  function alloc(nThousand) {
    const n = Math.max(10, nThousand | 0) * 1000;
    if (n === cap) return;
    if (points) { scene.remove(points); geom.dispose(); }
    cap = n; head = 0; count = 0; dirty = [];
    geom = new THREE.BufferGeometry();
    const pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const col = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const born = new THREE.BufferAttribute(new Float32Array(n).fill(-1), 1).setUsage(THREE.DynamicDrawUsage);
    geom.setAttribute("position", pos); geom.setAttribute("color", col); geom.setAttribute("born", born);
    geom.setDrawRange(0, 0);
    points = new THREE.Points(geom, mat);
    points.frustumCulled = false;
    points.visible = S.on;
    if (keptMatrix) setMatrix(keptMatrix);
    scene.add(points);
  }
  alloc(S.memory);

  const now = () => performance.now() / 1000 - t0;

  // Called once per camera frame with the live cloud as it was just drawn.
  // livePos/liveCol: the live cloud's arrays (hidden points have z ≥ 1e5);
  // motion: per-pixel motion 0..1; w, h: the camera picture size.
  function capture(livePos, liveCol, motion, w, h) {
    if (!S.on || !geom) return 0;
    if (++frame % Math.max(1, S.every | 0)) return 0;
    const step = Math.max(1, S.density | 0);
    jitter = (jitter + 1) % (step * step);                  // a different pixel of each block every time, so gaps fill in
    const ou = jitter % step, ov = (jitter / step) | 0;
    const P = geom.attributes.position.array, C = geom.attributes.color.array, B = geom.attributes.born.array;
    const moving = S.mode === "moving", thr = S.thresh, t = now();
    const start = head; let added = 0;
    for (let v = ov; v < h; v += step) {
      for (let u = ou; u < w; u += step) {
        const k = v * w + u, i = k * 3;
        if (livePos[i + 2] >= 1e5) continue;                // outside Near–Far
        if (moving && !(motion && motion[k] >= thr)) continue;
        const j = head * 3;
        P[j] = livePos[i]; P[j + 1] = livePos[i + 1]; P[j + 2] = livePos[i + 2];
        C[j] = liveCol[i]; C[j + 1] = liveCol[i + 1]; C[j + 2] = liveCol[i + 2];
        B[head] = t;
        head = (head + 1) % cap; added++;
        if (added >= cap) break;
      }
      if (added >= cap) break;
    }
    if (!added) return 0;
    count = Math.min(cap, count + added);
    // what changed: one range, or two when the ring wrapped round
    if (start + added <= cap) dirty.push([start, added]);
    else { dirty.push([start, cap - start]); dirty.push([0, added - (cap - start)]); }
    return added;
  }

  // Any list of points (the iPhone's): pos xyz floats, col rgb floats 0..1, n points.
  // `every` and `density` apply as in capture(); `density` keeps one point in N.
  function push(pos, col, n) {
    if (!geom || !n) return 0;
    if (++frame % Math.max(1, S.every | 0)) return 0;
    const step = Math.max(1, S.density | 0), off = (jitter = (jitter + 1) % step);
    const P = geom.attributes.position.array, C = geom.attributes.color.array, B = geom.attributes.born.array;
    const t = now(), start = head; let added = 0;
    for (let k = off; k < n && added < cap; k += step) {
      const i = k * 3, j = head * 3;
      P[j] = pos[i]; P[j + 1] = pos[i + 1]; P[j + 2] = pos[i + 2];
      C[j] = col[i]; C[j + 1] = col[i + 1]; C[j + 2] = col[i + 2];
      B[head] = t; head = (head + 1) % cap; added++;
    }
    if (!added) return 0;
    count = Math.min(cap, count + added);
    if (start + added <= cap) dirty.push([start, added]);
    else { dirty.push([start, cap - start]); dirty.push([0, added - (cap - start)]); }
    return added;
  }

  // Draw the whole cloud through a 4×4 matrix (column-major, as THREE.Matrix4 stores it),
  // e.g. the iPhone's world → the Astra's space. The stored points stay as they came.
  function setMatrix(m) {
    keptMatrix = m;
    if (!points) return;
    points.matrixAutoUpdate = false;
    points.matrix.fromArray(m);
    points.matrixWorldNeedsUpdate = true;
  }

  function upload() {
    if (!geom || !dirty.length) return;
    for (const name of ["position", "color", "born"]) {
      const a = geom.attributes[name], size = a.itemSize;
      a.clearUpdateRanges();
      for (const [s, n] of dirty) a.addUpdateRange(s * size, n * size);
      a.needsUpdate = true;
    }
    dirty = [];
    geom.setDrawRange(0, count);
  }

  // Once per rendered frame, before drawing.
  function tick(pixelScale, dotSize) {
    if (!points) return;
    points.visible = S.on || count > 0;   // turned off, the sculpture stays until Clear
    upload();
    mat.uniforms.uNow.value = now();
    mat.uniforms.uFade.value = +S.fade || 0;
    mat.uniforms.uScale.value = pixelScale;
    mat.uniforms.uSize.value = dotSize;
  }

  function clear() {
    if (!geom) return;
    geom.attributes.born.array.fill(-1);
    const b = geom.attributes.born; b.clearUpdateRanges(); b.needsUpdate = true;
    head = 0; count = 0; dirty = []; geom.setDrawRange(0, 0); t0 = performance.now() / 1000;
  }

  // The points that are still alive (fade respected), for export: arrays + count.
  function snapshot() {
    if (!geom) return { pos: new Float32Array(0), col: new Float32Array(0), n: 0 };
    const P = geom.attributes.position.array, C = geom.attributes.color.array, B = geom.attributes.born.array;
    const t = now(), f = +S.fade || 0;
    const pos = new Float32Array(count * 3), col = new Float32Array(count * 3);
    let n = 0;
    for (let k = 0; k < count; k++) {
      const age = t - B[k];
      if (B[k] < 0 || (f > 0 && age >= f)) continue;
      const dim = f > 0 ? 1 - age / f : 1, j = k * 3, o = n * 3;
      pos[o] = P[j]; pos[o + 1] = P[j + 1]; pos[o + 2] = P[j + 2];
      col[o] = C[j] * dim; col[o + 1] = C[j + 1] * dim; col[o + 2] = C[j + 2] * dim;
      n++;
    }
    return { pos, col, n };
  }

  function set(patch) {
    Object.assign(S, patch);
    if ("memory" in patch) alloc(S.memory);
    if ("on" in patch && points) points.visible = S.on || count > 0;
  }

  return {
    S, capture, push, setMatrix, tick, clear, snapshot, set,
    needsMotion: () => S.on && S.mode === "moving",
    count: () => count, capacity: () => cap,
    hideLive: () => S.on && S.hideLive,
  };
}
