/* Surface · Ears — sounds all round you: on headphones in true binaural, and on a ring of speakers (17 Dec 2026).

   Dimitry (17 Dec, before a spatial sound workshop): "How can we add ambi to grid in battanboo?" The grid knew where each
   note sat round the listener and then squashed it to left and right. Here a place becomes a direction the ears believe,
   behind included.

   How: third-order ambisonics on a flat ring (seven channels: W, then a sine and a cosine for each order, anticlockwise
   from the front). Every sound is added into the same seven channels and the seven are turned into two ears by seven short
   filters, so the cost stays the same however many sounds play. The filters are worked out once, when the sound starts,
   from the browser's own head measurements: exact where the ear listens to timing (below about 1.9 kHz), matched in
   loudness above it (magnitude least squares), rebuilt in the deep bass, and evened out so an instrument keeps its own colour. First order was
   measured and left out: a sound at 30 degrees kept 3 dB of its 10 between the ears, and none of its time difference.

     const E = SurfaceEars.mount(audioContext, outNode)      // outNode gets ordinary stereo: volume, limiter, recorder all work
     E.ready.then(ok => …); E.ok                             // false where the browser cannot; keep your stereo panner then
     const off = E.note(node, nx, ny); off()                 // a short sound that stays where it is (directions are shared)
     const s = E.source(); sound.connect(s.input); s.set(nx, ny, glide); s.release()      // a sound that moves
     const R = SurfaceEars.ring(audioContext, outNode, [45, -45, 135, -135])     // the same on real speakers: angles in
                                   // degrees, left positive, one per output (null or 'lfe': left silent). outNode must
                                   // keep its channels apart (channelInterpretation 'discrete'). R.ok at once
     E.fold                        // the field as plain left and right, for a meter, a reverb, a stem or a recorder
     const L = SurfaceEars.limiter(audioContext)      // a limiter for any number of channels that turns them all down
     L.input, L.output, L.gain()   // together, so nothing shifts sideways; same curve as a DynamicsCompressor (-16, 14:1)
     SurfaceEars.follow(param, twin)                  // twin does whatever param is told from now on; returns a stop
   nx −1 left … +1 right, ny −1 behind … +1 in front, measured from the listener. In the middle a sound has no direction.
   Distance is the tool's to say (softer, darker, wetter). Use it only when the player says headphones.

   On speakers the seven channels go to 72 imagined speakers and each of those to the two real ones beside it (all-round
   ambisonic decoding), so an uneven ring works and the loudness holds all the way round.

   Foundations: Ambisonics (Michael Gerzon, 1970s); all-round ambisonic decoding (Franz Zotter and Matthias Frank, IEM
   Graz, 2012) over vector base amplitude panning (Ville Pulkki, 1997); binaural rendering of ambisonic signals by magnitude least squares
   (Schörkhuber, Zaunschirm and Höldrich, IEM Graz, 2018); Web Audio's HRTF panner (W3C). Written from the method, our own
   code. Plain script, window.SurfaceEars, no dependencies. */
(function () {
  "use strict";
  if (window.SurfaceEars) return;
  const M = 3, CH = 2 * M + 1, DIRS = 36, TAU = Math.PI * 2;
  const NEAR = 0.55;   // a sound in the middle of you has no direction to add, so it is lifted to be as loud as the rest
  function fft(re, im, inv) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let len = 2; len <= n; len <<= 1) {
      const a = (inv ? TAU : -TAU) / len, h = len >> 1;
      for (let k = 0; k < h; k++) { const c = Math.cos(a * k), s = Math.sin(a * k);
        for (let i = k; i < n; i += len) { const j = i + h, x = re[j] * c - im[j] * s, y = re[j] * s + im[j] * c; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; } }
    }
    if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
  }
  /* the seven channels of a direction: 1, sin a, cos a, sin 2a, cos 2a, sin 3a, cos 3a */
  const basis = az => { const o = [1]; for (let m = 1; m <= M; m++) o.push(Math.sin(m * az), Math.cos(m * az)); return o; };
  /* the browser's head, asked from DIRS directions, one click each */
  async function head(sr, L) {
    const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext, c = new Off(2, L * DIRS, sr), one = c.createBuffer(1, 1, sr);
    one.getChannelData(0)[0] = 1;
    for (let d = 0; d < DIRS; d++) {
      const az = d / DIRS * TAU, s = c.createBufferSource(), p = c.createPanner(), x = -Math.sin(az), z = -Math.cos(az);
      p.panningModel = 'HRTF'; p.distanceModel = 'linear'; p.rolloffFactor = 0;
      if (p.positionX) { p.positionX.value = x; p.positionY.value = 0; p.positionZ.value = z; } else p.setPosition(x, 0, z);
      s.buffer = one; s.connect(p); p.connect(c.destination); s.start(d * L / sr);
    }
    return c.startRendering();
  }
  async function filters(sr) {
    const L = sr > 60000 ? 2048 : 1024, N = L * 2, K = N / 2 + 1, SH = L >> 4, buf = await head(sr, L);   // SH: 1.3 ms of room before the first arrival
    const H = [0, 1].map(e => { const x = buf.getChannelData(e); return Array.from({ length: DIRS }, (_, d) => {
      const re = new Float64Array(N), im = new Float64Array(N); re.set(x.subarray(d * L, d * L + L)); fft(re, im); return [re, im]; }); });
    /* a head that hears nothing, or the same in both ears, is no head: the caller keeps its stereo */
    const el = (e, d) => { let s = 0; const x = buf.getChannelData(e); for (let i = d * L; i < d * L + L; i++) s += x[i] * x[i]; return s; };
    const q = DIRS / 4; if (!(el(0, q) > 1e-6) || !(el(0, q) > el(1, q) * 2)) throw new Error('no head');
    /* what every direction has in common is the colour of the measurement: take it out, gently */
    const D = new Float64Array(K), G = new Float64Array(K);
    for (let k = 0; k < K; k++) { let s = 0; for (const E of H) for (const h of E) s += h[0][k] * h[0][k] + h[1][k] * h[1][k]; D[k] = s / (2 * DIRS); }
    let mean = 0, n = 0; for (let k = 0; k < K; k++) { const f = k * sr / N; if (f > 200 && f < 6000) { mean += D[k]; n++; } } mean /= n;
    for (let k = 0; k < K; k++) { const a = Math.max(0, Math.floor(k / 1.12)), b = Math.min(K - 1, Math.ceil(k * 1.12) + 1); let s = 0; for (let i = a; i <= b; i++) s += D[i]; s /= b - a + 1;
      G[k] = Math.SQRT1_2 / Math.sqrt(Math.max(s, mean * 0.06)); }
    for (const E of H) for (const h of E) for (let k = 0; k < K; k++) { h[0][k] *= G[k]; h[1][k] *= G[k]; }
    /* the measurements say little below 200 Hz, so the bottom is rebuilt as a head really is there: as loud in both ears,
       and as late in the far one as it is just above */
    const bin = f => f * N / sr, lo = bin(200), hi = bin(420), ref = Math.round(bin(420));
    for (const E of H) for (const h of E) {
      let un = 0, last = 0; for (let k = 1; k <= ref; k++) { const a = Math.atan2(h[1][k], h[0][k]); let d = a - last; d -= TAU * Math.round(d / TAU); un += d; last = a; }
      const slope = un / ref;
      for (let k = 0; k < hi; k++) { const w = k <= lo ? 1 : .5 + .5 * Math.cos(Math.PI * (k - lo) / (hi - lo)), m = Math.hypot(h[0][k], h[1][k]), mag = w * Math.SQRT1_2 + (1 - w) * m, a = slope * k;
        const re = w * Math.cos(a) + (1 - w) * h[0][k] / (m || 1), im = w * Math.sin(a) + (1 - w) * h[1][k] / (m || 1), l = Math.hypot(re, im) || 1; h[0][k] = mag * re / l; h[1][k] = mag * im / l; }
    }
    const B = Array.from({ length: DIRS }, (_, d) => basis(d / DIRS * TAU)), cut = 640 * M, out = [];
    for (let e = 0; e < 2; e++) {
      const R = Array.from({ length: CH }, () => new Float64Array(N)), I = Array.from({ length: CH }, () => new Float64Array(N)), ph = new Float64Array(DIRS * 2);
      for (let k = 0; k < K; k++) {
        const mag = k * sr / N > cut, tr = new Float64Array(DIRS), ti = new Float64Array(DIRS);
        for (let d = 0; d < DIRS; d++) { const h = H[e][d]; let a = h[0][k], b = h[1][k];
          if (mag) { const m = Math.hypot(a, b), pr = ph[d * 2], pi = ph[d * 2 + 1], l = Math.hypot(pr, pi) || 1; a = m * pr / l; b = m * pi / l; }
          tr[d] = a; ti[d] = b; }
        for (let c = 0; c < CH; c++) { let a = 0, b = 0; for (let d = 0; d < DIRS; d++) { a += tr[d] * B[d][c]; b += ti[d] * B[d][c]; } const w = (c ? 2 : 1) / DIRS; R[c][k] = a * w; I[c][k] = b * w; }
        for (let d = 0; d < DIRS; d++) { let a = 0, b = 0; for (let c = 0; c < CH; c++) { a += R[c][k] * B[d][c]; b += I[c][k] * B[d][c]; } ph[d * 2] = a; ph[d * 2 + 1] = b; }
      }
      out.push(R.map((re, c) => { const im = I[c]; im[0] = 0; im[K - 1] = 0;
        for (let k = 0; k < K; k++) { const a = -TAU * k * SH / N, x = re[k] * Math.cos(a) - im[k] * Math.sin(a), y = re[k] * Math.sin(a) + im[k] * Math.cos(a); re[k] = x; im[k] = y; if (k && k < K - 1) { re[N - k] = x; im[N - k] = -y; } }
        im[K - 1] = 0; fft(re, im, true);
        const o = new Float32Array(L), fi = SH >> 1, fo = L >> 2; for (let i = 0; i < L; i++) { let w = 1; if (i < fi) w = .5 - .5 * Math.cos(Math.PI * i / fi); if (i > L - fo) w = .5 - .5 * Math.cos(Math.PI * (L - i) / fo); o[i] = re[i] * w; } return o; }));
    }
    return out;
  }
  const SETS = {};
  const monoOf = ctx => () => { const g = ctx.createGain(); g.channelCount = 1; g.channelCountMode = 'explicit'; return g; };
  function mount(ctx, out) {
    const E = field(ctx, monoOf(ctx)), sr = ctx.sampleRate;
    E.ready = (SETS[sr] = SETS[sr] || filters(sr)).then(F => {
      for (let c = 0; c < CH; c++) { const v = ctx.createConvolver(), b = ctx.createBuffer(2, F[0][c].length, sr);
        b.getChannelData(0).set(F[0][c]); b.getChannelData(1).set(F[1][c]); v.normalize = false; v.buffer = b; E.channels[c].connect(v); v.connect(out); E.nodes.push(v); }
      return (E.ok = true);
    }).catch(() => { delete SETS[sr]; return false; });
    return E;
  }
  /* each speaker's share of the seven channels */
  function ringRows(angles) {
    const real = angles.map((a, i) => ({ a: typeof a === 'number' ? ((a % 360) + 360) % 360 : null, i })).filter(q => q.a != null).sort((x, y) => x.a - y.a);
    const rows = angles.map(() => new Float64Array(CH)), V = 72, w = [1]; for (let m = 1; m <= M; m++) w.push(Math.cos(m * Math.PI / (2 * M + 2)));
    if (!real.length) return rows;
    for (let v = 0; v < V; v++) {
      const deg = v * 360 / V, b = basis(v / V * TAU); let g;
      if (real.length === 1) g = [[real[0].i, 1]];
      else { let k = real.findIndex(q => q.a > deg + 1e-9); const hi = real[k < 0 ? 0 : k], lo = real[(k < 0 ? real.length : k || real.length) - 1], gap = (((hi.a - lo.a) % 360) + 360) % 360 || 360, t = (((deg - lo.a) % 360) + 360) % 360;
        if (gap < 175) { const p = Math.sin((gap - t) * Math.PI / 180), q = Math.sin(t * Math.PI / 180), n = Math.hypot(p, q); g = [[lo.i, p / n], [hi.i, q / n]]; }
        else g = [[lo.i, Math.cos(t / gap * Math.PI / 2)], [hi.i, Math.sin(t / gap * Math.PI / 2)]]; }
      for (const [i, x] of g) for (let c = 0; c < CH; c++) rows[i][c] += x * b[c] * (c ? 2 * w[(c + 1) >> 1] : 1) / V;
    }
    let e = 0; for (let d = 0; d < 360; d += 5) { const b = basis(d / 360 * TAU); for (const r of rows) { let x = 0; for (let c = 0; c < CH; c++) x += r[c] * b[c]; e += x * x / 72; } }
    const k = 1 / Math.sqrt(e || 1); return rows.map(r => r.map(x => x * k));
  }
  function ring(ctx, out, angles) {
    const E = field(ctx, monoOf(ctx)), merge = ctx.createChannelMerger(angles.length); merge.channelInterpretation = 'discrete';
    ringRows(angles).forEach((row, s) => row.forEach((x, c) => { if (Math.abs(x) < 1e-5) return; const g = ctx.createGain(); g.gain.value = x; E.channels[c].connect(g); g.connect(merge, 0, s); E.nodes.push(g); }));
    merge.connect(out); E.nodes.push(merge); E.ok = true; E.ready = Promise.resolve(true); E.speakers = angles.length; return E;
  }
  /* the seven channels and the two ways in; what they are decoded to is the caller's */
  function field(ctx, mono) {
    const E = { ok: false, ready: null, nodes: [], channels: Array.from({ length: CH }, mono) }, seats = new Map(); let fold = null;
    /* r: how much direction a sound has, 0 in the middle of you, whole from a third of the way out */
    const where = (nx, ny) => { const r = Math.hypot(nx, ny); return { az: r < 1e-6 ? 0 : Math.atan2(-nx, ny), r: Math.sqrt(Math.min(1, r * 3)) }; };
    function seat(az) { /* a direction, to the nearest 5 degrees, shared by every note that comes from it */
      const k = ((Math.round(az / TAU * 72) % 72) + 72) % 72; let s = seats.get(k); if (s) return s;
      s = mono(); basis(k / 72 * TAU).forEach((v, c) => { if (!c || Math.abs(v) < 1e-6) return; const g = ctx.createGain(); g.gain.value = v; s.connect(g); g.connect(E.channels[c]); }); seats.set(k, s); return s;
    }
    E.note = function (node, nx, ny) {
      const w = where(nx, ny); node.connect(E.channels[0]); let d = null, u = null;
      if (w.r < 0.95) { u = ctx.createGain(); u.gain.value = (1 - w.r) * NEAR; node.connect(u); u.connect(E.channels[0]); }
      if (w.r > 0.01) { d = ctx.createGain(); d.gain.value = w.r; node.connect(d); d.connect(seat(w.az)); }
      return () => { try { node.disconnect(); } catch (e) {} [d, u].forEach(n => { if (n) try { n.disconnect(); } catch (e) {} }); };
    };
    E.source = function () {
      const input = mono(), gs = [], u = ctx.createGain(); input.connect(E.channels[0]); u.gain.value = NEAR; input.connect(u); u.connect(E.channels[0]);
      for (let c = 1; c < CH; c++) { const g = ctx.createGain(); g.gain.value = 0; input.connect(g); g.connect(E.channels[c]); gs.push(g); }
      return { input, set(nx, ny, glide) { const w = where(nx, ny), b = basis(w.az), t = ctx.currentTime, to = (g, v) => glide === 0 ? g.gain.setValueAtTime(v, t) : g.gain.setTargetAtTime(v, t, glide || 0.04);
        gs.forEach((g, i) => to(g, b[i + 1] * w.r)); to(u, (1 - w.r) * NEAR); },
        release() { [input, u, ...gs].forEach(n => { try { n.disconnect(); } catch (e) {} }); } };
    };
    E.seats = () => seats.size;
    Object.defineProperty(E, 'fold', { get() { if (fold) return fold; const mg = ctx.createChannelMerger(2); fold = ctx.createGain();
      [[0, 0, Math.SQRT1_2], [0, 1, Math.SQRT1_2], [1, 0, .5], [1, 1, -.5]].forEach(([c, e, x]) => { const g = ctx.createGain(); g.gain.value = x; E.channels[c].connect(g); g.connect(mg, 0, e); });
      mg.connect(fold); return fold; } });
    E.close = () => { [...E.channels, ...E.nodes].forEach(n => { try { n.disconnect(); } catch (e) {} }); E.ok = false; };
    return E;
  }
  /* twin follows param: every order given to one is given to the other */
  const ORDERS = ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'setValueCurveAtTime', 'cancelScheduledValues'];
  function follow(param, twin) {
    if (!param.__twins) { param.__twins = new Set(); ORDERS.forEach(k => { const f = param[k]; if (!f) return; param[k] = function () { const o = f.apply(param, arguments); param.__twins.forEach(t => { try { t[k].apply(t, arguments); } catch (e) {} }); return o; }; }); }
    twin.value = param.value; param.__twins.add(twin); return () => param.__twins.delete(twin);
  }
  const LIM = "class SurfaceLimit extends AudioWorkletProcessor{constructor(){super();this.e=0;this.a=Math.exp(-1/(.002*sampleRate));this.r=Math.exp(-1/(.18*sampleRate));const f=this.c(0);this.mk=Math.pow(10,-f*.6/20);this.n=0}" +
    "c(x){const T=-16,K=8,R=14;if(x<=T)return 0;const y=x<T+K?(1/R-1)*(x-T)*(x-T)/(2*K):(1/R-1)*(x-T-K/2);return y}" +
    "process(I,O){const i=I[0],o=O[0];if(!i.length)return true;const L=i[0].length,N=Math.min(i.length,o.length);let g=1;for(let k=0;k<L;k++){let p=0;for(let c=0;c<N;c++){const v=Math.abs(i[c][k]);if(v>p)p=v}" +
    "const w=p>1e-5?-this.c(20*Math.log10(p)):0;this.e=w>this.e?w+(this.e-w)*this.a:w+(this.e-w)*this.r;g=Math.pow(10,-this.e/20)*this.mk;for(let c=0;c<N;c++)o[c][k]=i[c][k]*g}if(++this.n%20===0)this.port.postMessage(g);return true}}registerProcessor('surface-limit',SurfaceLimit)";
  function limiter(ctx, channels) {
    const input = ctx.createGain(), output = ctx.createGain(), by = ctx.createGain(); let g = 1;
    [input, output, by].forEach(n => { n.channelInterpretation = 'discrete'; }); by.gain.value = Math.pow(10, 11.14 * .6 / 20); input.connect(by); by.connect(output);   // until the worklet is here: the make-up gain alone
    const ready = (async () => { if (!ctx.audioWorklet) return false; const u = URL.createObjectURL(new Blob([LIM], { type: 'application/javascript' }));
      try { await ctx.audioWorklet.addModule(u); } catch (e) { if (!ctx.__surfaceLimit) return false; } finally { URL.revokeObjectURL(u); } ctx.__surfaceLimit = true;
      const n = new AudioWorkletNode(ctx, 'surface-limit', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [channels], channelCount: channels, channelCountMode: 'explicit', channelInterpretation: 'discrete' });
      n.port.onmessage = e => { g = e.data; }; input.disconnect(); by.disconnect(); input.connect(n); n.connect(output); return true; })().catch(() => false);
    return { input, output, ready, gain: () => g };
  }
  window.SurfaceEars = { mount, ring, ringRows, limiter, follow, filters, CHANNELS: CH, ORDER: M };
})();
