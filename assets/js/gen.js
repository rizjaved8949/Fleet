// Shared world generation (runs in the browser and in Node at build time).
// Everything here is synthetic: an invented region, invented names. No real coordinates.
var GEN = (function () {
  const W = 48000, H = 36000;           // metres, x east, y north, origin SW corner
  const CELL = 60;                      // height grid spacing (m)
  const GX = W / CELL + 1, GY = H / CELL + 1;

  function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function makePerlin(seed) {
    const r = rng(seed); const p = new Uint8Array(512); const perm = [...Array(256).keys()];
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
    for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
    const g = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
    const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
    return function (x, y) {
      const X = Math.floor(x), Y = Math.floor(y); const xf = x - X, yf = y - Y; const xi = X & 255, yi = Y & 255;
      const d = (h, a, b) => { const v = g[h & 7]; return v[0] * a + v[1] * b; };
      const aa = p[p[xi] + yi], ab = p[p[xi] + yi + 1], ba = p[p[xi + 1] + yi], bb = p[p[xi + 1] + yi + 1];
      const u = fade(xf), v = fade(yf);
      const x1 = d(aa, xf, yf) + u * (d(ba, xf - 1, yf) - d(aa, xf, yf));
      const x2 = d(ab, xf, yf - 1) + u * (d(bb, xf - 1, yf - 1) - d(ab, xf, yf - 1));
      return x1 + v * (x2 - x1); // ~[-1,1]
    };
  }
  const n1 = makePerlin(11), n2 = makePerlin(23), n3 = makePerlin(37), n4 = makePerlin(51);
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  // Main valleys (control polylines) so the region has natural corridors for rivers and roads.
  const VALLEYS = [
    { pts: [[1000, 3500], [7000, 5200], [12500, 8800], [17500, 10200], [23000, 13500], [28500, 15200], [33500, 19500], [38500, 22800], [44500, 27500], [47500, 31000]], depth: 520, width: 2600 },
    { pts: [[12500, 8800], [11800, 14000], [9500, 19500], [8800, 24500], [6000, 30000], [4500, 35500]], depth: 380, width: 2000 },
    { pts: [[28500, 15200], [30500, 9500], [34000, 5200], [40000, 2600], [47500, 1500]], depth: 360, width: 2000 },
    { pts: [[23000, 13500], [21500, 19000], [22500, 24500], [20500, 30500], [21500, 35500]], depth: 300, width: 1700 },
    { pts: [[38500, 22800], [36000, 28500], [33800, 33500]], depth: 260, width: 1500 }
  ];
  function segDist(px, py, ax, ay, bx, by) { const dx = bx - ax, dy = by - ay; const L = dx * dx + dy * dy; let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0; t = Math.max(0, Math.min(1, t)); const qx = ax + t * dx - px, qy = ay + t * dy - py; return Math.sqrt(qx * qx + qy * qy); }
  function valleyCarve(x, y) {
    let c = 0;
    for (const v of VALLEYS) { let d = 1e9; for (let i = 1; i < v.pts.length; i++) d = Math.min(d, segDist(x, y, v.pts[i - 1][0], v.pts[i - 1][1], v.pts[i][0], v.pts[i][1])); const w = v.width * (1 + 0.25 * n4(x / 5000, y / 5000)); const ramp = smooth(0, 1, (x / W) * 0.55 + (y / H) * 0.75 - 0.15); c = Math.max(c, v.depth * (0.7 + 1.6 * ramp) * Math.exp(-(d * d) / (w * w))); }
    return c;
  }
  // Raw elevation (m) at any point
  function elevRaw(x, y) {
    const ramp = smooth(0, 1, (x / W) * 0.55 + (y / H) * 0.75 - 0.15);
    let base = 650 + 1250 * ramp;
    let f = 0, amp = 1, fr = 1 / 9000, sum = 0;
    for (let o = 0; o < 6; o++) { const r = 1 - Math.abs(n1(x * fr, y * fr)); f += r * r * amp; sum += amp; amp *= 0.5; fr *= 2.03; }
    f /= sum; // ridged 0..1
    let rolling = 0; amp = 1; fr = 1 / 14000; sum = 0;
    for (let o = 0; o < 4; o++) { rolling += n2(x * fr, y * fr) * amp; sum += amp; amp *= 0.5; fr *= 2.1; }
    rolling /= sum;
    const mtn = (250 + 1300 * ramp) * f;
    return base + mtn + 160 * rolling - valleyCarve(x, y);
  }
  let HGT = null;
  function buildHeights() {
    if (HGT) return HGT;
    HGT = new Float32Array(GX * GY);
    for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) HGT[j * GX + i] = elevRaw(i * CELL, j * CELL);
    return HGT;
  }
  function elev(x, y) { // bilinear from grid
    const h = HGT; const fx = Math.max(0, Math.min(GX - 1.001, x / CELL)), fy = Math.max(0, Math.min(GY - 1.001, y / CELL));
    const i = fx | 0, j = fy | 0, u = fx - i, v = fy - j; const k = j * GX + i;
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + GX] * (1 - u) + h[k + GX + 1] * u) * v;
  }
  // vegetation / moisture field 0..1
  function moist(x, y) { return 0.5 + 0.5 * (0.7 * n3(x / 6000, y / 6000) + 0.3 * n3(x / 1500 + 9, y / 1500 + 3)); }
  return { W, H, CELL, GX, GY, rng, makePerlin, buildHeights, elev, elevRaw, moist, n1, n2, n3, n4, smooth, VALLEYS, heights: () => HGT };
})();
if (typeof module !== 'undefined') module.exports = GEN;
