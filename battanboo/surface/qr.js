/* Surface · QR — a QR code for any short address, drawn on a canvas (Dimitry, 1 Dec 2026: the performance credits card needs
   "the QR code to download the app or find the app", and every tool will want the same one).

     SurfaceQR.matrix("https://works.chamy.xyz/battanboo/", "M") → { size, get(x, y) → true for a dark module, version, mask }
     SurfaceQR.draw(canvas, text, { ecc: "M", quiet: 3, dark: "#0b0b0b", light: "#fff", px: 512 }) → the matrix
         draws a square picture of px × px (default: the canvas's own width): the quiet border of `quiet` modules
         is INSIDE that square, so the picture is exactly as big as asked.
     SurfaceQR.svg(text, { ecc, quiet, dark, light }) → an SVG string (one path), for a file or a print

   Byte mode only (UTF-8), versions 1–10 (up to 213 bytes at level L, 154 at M, 119 at Q, 87 at H: an address, not a
   paragraph); a longer text throws. The error-correction level is L, M (default), Q or H. The mask is the one with the
   lowest penalty, as the standard asks. Plain script, window.SurfaceQR, no dependencies, nothing is fetched: the code
   is made on the device. The algorithm is the one in ISO/IEC 18004 (as in Project Nayuki's MIT-licensed reference
   encoder, which this follows in structure); it was checked against two independent readers (see sys/tests/qr). */
(function () {
  "use strict";
  if (window.SurfaceQR) return;
  var LV = { L: 0, M: 1, Q: 2, H: 3 }, FMT = [1, 0, 3, 2];
  var ECB = [
    [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18],
    [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26],
    [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24],
    [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28]
  ];
  var NB = [
    [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4],
    [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5],
    [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8],
    [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8]
  ];
  function rawModules(v) {
    var r = (16 * v + 128) * v + 64;
    if (v >= 2) { var n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; }
    return r;
  }
  function dataWords(v, l) { return Math.floor(rawModules(v) / 8) - ECB[l][v] * NB[l][v]; }
  function utf8(s) { var o = [], b = unescape(encodeURIComponent(String(s))); for (var i = 0; i < b.length; i++) o.push(b.charCodeAt(i)); return o; }
  function mul(x, y) { var z = 0; for (var i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11D); z ^= ((y >>> i) & 1) * x; } return z & 255; }
  function rsDiv(deg) {
    var r = [], i, j, root = 1;
    for (i = 0; i < deg; i++) r.push(0);
    r[deg - 1] = 1;
    for (i = 0; i < deg; i++) {
      for (j = 0; j < deg; j++) { r[j] = mul(r[j], root); if (j + 1 < deg) r[j] ^= r[j + 1]; }
      root = mul(root, 2);
    }
    return r;
  }
  function rsRem(data, div) {
    var r = div.map(function () { return 0; });
    data.forEach(function (b) {
      var f = b ^ r.shift(); r.push(0);
      div.forEach(function (c, i) { r[i] ^= mul(c, f); });
    });
    return r;
  }
  function bit(x, i) { return ((x >>> i) & 1) !== 0; }

  function codewords(bytes, v, l) {
    var cap = dataWords(v, l), bits = [];
    function put(val, n) { for (var i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); }
    put(4, 4); put(bytes.length, v <= 9 ? 8 : 16);
    bytes.forEach(function (b) { put(b, 8); });
    for (var t = 0; t < 4 && bits.length < cap * 8; t++) bits.push(0);
    while (bits.length % 8) bits.push(0);
    var d = [], i;
    for (i = 0; i < bits.length; i += 8) { var x = 0; for (var k = 0; k < 8; k++) x = (x << 1) | bits[i + k]; d.push(x); }
    for (var pad = 0xEC; d.length < cap; pad ^= 0xEC ^ 0x11) d.push(pad);
    var nb = NB[l][v], el = ECB[l][v], raw = Math.floor(rawModules(v) / 8), ns = nb - raw % nb, sl = Math.floor(raw / nb), div = rsDiv(el), blocks = [], p = 0;
    for (i = 0; i < nb; i++) {
      var dl = sl - el + (i < ns ? 0 : 1), dat = d.slice(p, p + dl); p += dl;
      var ec = rsRem(dat, div); if (i < ns) dat.push(0);
      blocks.push(dat.concat(ec));
    }
    var out = [];
    for (i = 0; i < blocks[0].length; i++) blocks.forEach(function (b, j) { if (i !== sl - el || j >= ns) out.push(b[i]); });
    return out;
  }

  function build(cw, v, l) {
    var n = v * 4 + 17, m = [], f = [], x, y, i, j;
    for (y = 0; y < n; y++) { m.push([]); f.push([]); for (x = 0; x < n; x++) { m[y].push(false); f[y].push(false); } }
    function set(x, y, d) { m[y][x] = d; f[y][x] = true; }
    for (i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    function finder(cx, cy) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var d = Math.max(Math.abs(dx), Math.abs(dy)), xx = cx + dx, yy = cy + dy;
        if (xx >= 0 && xx < n && yy >= 0 && yy < n) set(xx, yy, d !== 2 && d !== 4);
      }
    }
    finder(3, 3); finder(n - 4, 3); finder(3, n - 4);
    var al = [];
    if (v > 1) {
      var na = Math.floor(v / 7) + 2, step = Math.ceil((v * 4 + 4) / (na * 2 - 2)) * 2;
      al = [6]; for (var pos = v * 4 + 10; al.length < na; pos -= step) al.splice(1, 0, pos);
    }
    for (i = 0; i < al.length; i++) for (j = 0; j < al.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) continue;
      for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) set(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
    function format(mask) {
      var data = (FMT[l] << 3) | mask, rem = data;
      for (var k = 0; k < 10; k++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      var bits = ((data << 10) | rem) ^ 0x5412;
      for (k = 0; k <= 5; k++) set(8, k, bit(bits, k));
      set(8, 7, bit(bits, 6)); set(8, 8, bit(bits, 7)); set(7, 8, bit(bits, 8));
      for (k = 9; k < 15; k++) set(14 - k, 8, bit(bits, k));
      for (k = 0; k < 8; k++) set(n - 1 - k, 8, bit(bits, k));
      for (k = 8; k < 15; k++) set(8, n - 15 + k, bit(bits, k));
      set(8, n - 8, true);
    }
    format(0);
    if (v >= 7) {
      var rem = v;
      for (i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
      var vb = (v << 12) | rem;
      for (i = 0; i < 18; i++) { var b = bit(vb, i), a = n - 11 + i % 3, c = Math.floor(i / 3); set(a, c, b); set(c, a, b); }
    }
    var k2 = 0;
    for (var right = n - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < n; vert++) for (j = 0; j < 2; j++) {
        x = right - j; var up = ((right + 1) & 2) === 0; y = up ? n - 1 - vert : vert;
        if (!f[y][x] && k2 < cw.length * 8) { m[y][x] = bit(cw[k2 >>> 3], 7 - (k2 & 7)); k2++; }
      }
    }
    function mask(k) {
      for (var yy = 0; yy < n; yy++) for (var xx = 0; xx < n; xx++) {
        var inv;
        switch (k) {
          case 0: inv = (xx + yy) % 2 === 0; break;
          case 1: inv = yy % 2 === 0; break;
          case 2: inv = xx % 3 === 0; break;
          case 3: inv = (xx + yy) % 3 === 0; break;
          case 4: inv = (Math.floor(xx / 3) + Math.floor(yy / 2)) % 2 === 0; break;
          case 5: inv = xx * yy % 2 + xx * yy % 3 === 0; break;
          case 6: inv = (xx * yy % 2 + xx * yy % 3) % 2 === 0; break;
          default: inv = ((xx + yy) % 2 + xx * yy % 3) % 2 === 0;
        }
        if (!f[yy][xx] && inv) m[yy][xx] = !m[yy][xx];
      }
    }
    function penalty() {
      var s = 0, a, b, run, dark = 0, line;
      function lines(get) {
        for (a = 0; a < n; a++) {
          line = []; for (b = 0; b < n; b++) line.push(get(a, b));
          run = 1;
          for (b = 1; b <= n; b++) {
            if (b < n && line[b] === line[b - 1]) run++;
            else { if (run >= 5) s += 3 + (run - 5); run = 1; }
          }
          var str = line.map(function (q) { return q ? "1" : "0"; }).join("");
          var re = /(?=(00001011101|10111010000))/g, mm;
          while ((mm = re.exec(str))) { s += 40; re.lastIndex = mm.index + 1; }
        }
      }
      lines(function (r, c) { return m[r][c]; }); lines(function (c, r) { return m[r][c]; });
      for (a = 0; a < n - 1; a++) for (b = 0; b < n - 1; b++) { var q = m[a][b]; if (q === m[a][b + 1] && q === m[a + 1][b] && q === m[a + 1][b + 1]) s += 3; }
      for (a = 0; a < n; a++) for (b = 0; b < n; b++) if (m[a][b]) dark++;
      var tot = n * n, kk = Math.ceil(Math.abs(dark * 20 - tot * 10) / tot) - 1; s += Math.max(0, kk) * 10;
      return s;
    }
    var best = 0, bp = 1e9;
    for (var mk = 0; mk < 8; mk++) { mask(mk); format(mk); var p = penalty(); if (p < bp) { bp = p; best = mk; } mask(mk); }
    mask(best); format(best);
    return { size: n, version: v, mask: best, get: function (x, y) { return x >= 0 && y >= 0 && x < n && y < n && m[y][x]; } };
  }

  function matrix(text, ecc) {
    var l = LV[String(ecc || "M").toUpperCase()];
    if (l === undefined) throw new Error("SurfaceQR: ecc is L, M, Q or H");
    var bytes = utf8(text), v = 1;
    while (v <= 10 && 4 + (v <= 9 ? 8 : 16) + bytes.length * 8 > dataWords(v, l) * 8) v++;
    if (v > 10) throw new Error("SurfaceQR: the text is too long for a QR code here (" + bytes.length + " bytes)");
    return build(codewords(bytes, v, l), v, l);
  }
  function draw(cv, text, o) {
    o = o || {};
    var q = matrix(text, o.ecc), quiet = o.quiet == null ? 3 : o.quiet, total = q.size + 2 * quiet, px = o.px || cv.width || 256;
    cv.width = px; cv.height = px;
    var g = cv.getContext("2d"), u = px / total;
    g.fillStyle = o.light || "#fff"; g.fillRect(0, 0, px, px);
    g.fillStyle = o.dark || "#0b0b0b";
    /* whole-pixel modules where the size allows, so the edges stay sharp; the picture is still px wide */
    var s = Math.floor(u), lead = s >= 2 ? Math.floor((px - s * total) / 2) : 0;
    for (var y = 0; y < q.size; y++) for (var x = 0; x < q.size; x++) if (q.get(x, y)) {
      if (s >= 2) g.fillRect(lead + (x + quiet) * s, lead + (y + quiet) * s, s, s);
      else g.fillRect((x + quiet) * u, (y + quiet) * u, u + .5, u + .5);
    }
    return q;
  }
  function svg(text, o) {
    o = o || {};
    var q = matrix(text, o.ecc), quiet = o.quiet == null ? 3 : o.quiet, t = q.size + 2 * quiet, d = "";
    for (var y = 0; y < q.size; y++) for (var x = 0; x < q.size; x++) if (q.get(x, y)) d += "M" + (x + quiet) + "," + (y + quiet) + "h1v1h-1z";
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + t + " " + t + '" shape-rendering="crispEdges"><rect width="' + t + '" height="' + t + '" fill="' + (o.light || "#fff") + '"/><path d="' + d + '" fill="' + (o.dark || "#0b0b0b") + '"/></svg>';
  }
  window.SurfaceQR = { matrix: matrix, draw: draw, svg: svg };
})();
