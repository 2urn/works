// Point-cloud export for the Astra page.
//
// PLY is the standard file for coloured 3D points; Blender, Houdini,
// TouchDesigner, MeshLab, CloudCompare, Cinema 4D and others open it.
// - plySnapshot(): one .ply of what is on screen right now.
// - PlySequence: one .ply per captured frame plus camera.json (the virtual
//   camera's path, so a 3D app can replay the same move), zipped together.
//
// Points are in metres, in the camera's space: x right, y up, the scene in
// front at negative z. Only visible points (inside Near–Far) are written, with
// the colours exactly as displayed (palette, motion and sound included).

function buildPLY(pos, col, count, comment) {
  let n = 0;
  for (let k = 0; k < count; k++) if (pos[k * 3 + 2] < 1e5) n++;
  const header = `ply\nformat binary_little_endian 1.0\ncomment ${comment}\nelement vertex ${n}\n` +
    `property float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nend_header\n`;
  const head = new TextEncoder().encode(header);
  const buf = new ArrayBuffer(head.length + n * 15);
  new Uint8Array(buf).set(head);
  const dv = new DataView(buf);
  let o = head.length;
  for (let k = 0; k < count; k++) {
    const i = k * 3;
    if (pos[i + 2] >= 1e5) continue;   // hidden (outside Near–Far)
    dv.setFloat32(o, pos[i], true); dv.setFloat32(o + 4, pos[i + 1], true); dv.setFloat32(o + 8, pos[i + 2], true);
    dv.setUint8(o + 12, Math.round(Math.min(1, Math.max(0, col[i])) * 255));
    dv.setUint8(o + 13, Math.round(Math.min(1, Math.max(0, col[i + 1])) * 255));
    dv.setUint8(o + 14, Math.round(Math.min(1, Math.max(0, col[i + 2])) * 255));
    o += 15;
  }
  return { data: new Uint8Array(buf), points: n };
}

const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };
function download(blob, name) {
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

// Any cloud given as arrays (Accrue's kept points): one .ply download.
export function plyFromArrays(pos, col, n, comment, prefix = "astra-cloud") {
  const { data, points } = buildPLY(pos, col, n, comment);
  const name = `${prefix}-${stamp()}.ply`;
  download(new Blob([data], { type: "application/octet-stream" }), name);
  return { name, points };
}

export function plySnapshot(geom) {
  if (!geom) return null;
  const pos = geom.attributes.position.array, col = geom.attributes.color.array;
  const { data, points } = buildPLY(pos, col, pos.length / 3, "Astra point cloud snapshot");
  const name = `astra-cloud-${stamp()}.ply`;
  download(new Blob([data], { type: "application/octet-stream" }), name);
  return { name, points };
}

// --- a tiny ZIP writer (stored, no compression: PLY is mostly floats anyway) ----
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function zip(files) {          // files: [{ name, data: Uint8Array }]
  const enc = new TextEncoder(), parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const nm = enc.encode(f.name), crc = crc32(f.data), sz = f.data.length;
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, sz, true); lh.setUint32(22, sz, true); lh.setUint16(26, nm.length, true);
    parts.push(new Uint8Array(lh.buffer), nm, f.data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, sz, true); ch.setUint32(24, sz, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), nm);
    offset += 30 + nm.length + sz;
  }
  const csize = central.reduce((a, b) => a + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, csize, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: "application/zip" });
}

const README = `Astra point-cloud sequence
==========================
frame_00001.ply, frame_00002.ply, ...  one coloured point cloud per frame (binary PLY)
camera.json                            the virtual camera for each frame: position, look-at
                                       target and vertical field of view (degrees)

Units are metres. Axes: x right, y up, the scene in front of the camera at negative z.
(Blender is Z-up: rotate 90° on X after import, or import with "Y up".)

Opening it:
- Blender 4.x: File > Import > Stanford PLY loads one frame. For the whole sequence use
  Geometry Nodes with an "Import PLY" node driven by the frame number, or an add-on such
  as "Stop-motion-OBJ", which also reads PLY sequences.
- TouchDesigner: Point File In TOP, point it at frame_00001.ply and turn on "Sequence".
- Houdini: File SOP with frame_$F5.ply.
- MeshLab / CloudCompare: open any frame to look around it.
`;

export class PlySequence {
  constructor({ every = 2, maxFrames = 900 } = {}) {
    this.every = every; this.maxFrames = maxFrames; this.frames = []; this.cams = []; this.n = 0; this.on = false; this.bytes = 0;
  }
  start() { this.frames = []; this.cams = []; this.n = 0; this.bytes = 0; this.on = true; this.t0 = performance.now(); }
  // Call once per camera frame, after the points are updated.
  capture(geom, camera, target) {
    if (!this.on || !geom) return;
    if (this.n++ % this.every) return;
    const pos = geom.attributes.position.array, col = geom.attributes.color.array;
    const idx = this.frames.length + 1, name = `frame_${String(idx).padStart(5, "0")}.ply`;
    const { data } = buildPLY(pos, col, pos.length / 3, `Astra point cloud frame ${idx}`);
    this.frames.push({ name, data }); this.bytes += data.length;
    this.cams.push({ frame: idx, time: +((performance.now() - this.t0) / 1000).toFixed(3),
      position: camera.position.toArray().map(v => +v.toFixed(5)), target: target.toArray().map(v => +v.toFixed(5)), fov: camera.fov });
    if (this.frames.length >= this.maxFrames) this.stop();
  }
  get seconds() { return (performance.now() - (this.t0 || performance.now())) / 1000; }
  stop() {
    if (!this.on) return null;
    this.on = false;
    if (!this.frames.length) return null;
    const fps = +(this.frames.length / Math.max(0.001, this.cams.at(-1).time || 1)).toFixed(2);
    const enc = new TextEncoder();
    const files = [...this.frames,
      { name: "camera.json", data: enc.encode(JSON.stringify({ units: "metres", up: "+y", fps, frames: this.cams }, null, 1)) },
      { name: "README.txt", data: enc.encode(README) }];
    const name = `astra-cloud-seq-${stamp()}.zip`;
    download(zip(files), name);
    const out = { name, frames: this.frames.length, mb: this.bytes / 1e6 };
    this.frames = []; this.cams = [];
    return out;
  }
}
