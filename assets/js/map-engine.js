// Offline map engine: tiled 2D renderer (Map / Satellite / Terrain) + WebGL 3D view, overlays, routing.
// Synthetic region only. Built so a real deployment can swap in offline tiles of the surveyed area.
var MAPENG = (function () {
  const W = GEN.W, H = GEN.H, CELL = GEN.CELL, GX = GEN.GX, GY = GEN.GY;
  const TS = 256, MPP0 = 160, ZMAX = 9.6;
  const mppOf = z => MPP0 / Math.pow(2, z);
  let WD = null, HG = null, SHADE = null, MOIST = null, BUILDINGS = [], BBUCKET = new Map(), ROADCH = [], READY = false;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  /* ---------- hash noise for texture detail ---------- */
  function hash2(i, j) { let h = (i * 374761393 + j * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function vnoise(x, y) { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j; const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1); const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v); return lerp(lerp(a, b, su), lerp(c, d, su), sv); }

  /* ---------- init ---------- */
  function init(world) {
    WD = world; HG = GEN.buildHeights();
    SHADE = new Float32Array(GX * GY); MOIST = new Float32Array(GX * GY);
    const sx = -Math.cos(Math.PI / 4) * Math.cos(Math.PI / 4), sy = Math.sin(Math.PI / 4) * Math.cos(Math.PI / 4), sz = Math.sin(Math.PI / 4); // sun from NW, 45 deg
    for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
      const k = j * GX + i; const l = HG[j * GX + Math.max(0, i - 1)], r = HG[j * GX + Math.min(GX - 1, i + 1)], d = HG[Math.max(0, j - 1) * GX + i], u = HG[Math.min(GY - 1, j + 1) * GX + i];
      const nx = -(r - l) / (2 * CELL), ny = -(u - d) / (2 * CELL), nz = 1; const L = Math.hypot(nx, ny, nz);
      SHADE[k] = (nx * sx + ny * sy + nz * sz) / L; MOIST[k] = GEN.moist(i * CELL, j * CELL);
    }
    buildBuildings(); chunkRoads(); buildGraph(); READY = true;
  }
  function bil(A, x, y) { const fx = clamp(x / CELL, 0, GX - 1.001), fy = clamp(y / CELL, 0, GY - 1.001); const i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, k = j * GX + i; return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + GX] * (1 - u) + A[k + GX + 1] * u) * v; }
  const elev = (x, y) => bil(HG, x, y);
  function slopeAt(x, y) { const d = 30; return Math.hypot(elev(x + d, y) - elev(x - d, y), elev(x, y + d) - elev(x, y - d)) / (2 * d); }

  /* ---------- buildings (deterministic, along roads near settlements) ---------- */
  function buildBuildings() {
    const R = GEN.rng(99); const all = WD.roads.flatMap(r => r.pts.map(p => ({ x: p[0], y: p[1], r })));
    const kinds = { town: [1000, 650], village: [520, 170], hamlet: [260, 45], base: [0, 0] }; const occ = new Set(); const okey = (x, y) => Math.floor(x / 14) + ',' + Math.floor(y / 14);
    for (const s of WD.settlements) {
      const [rad, n] = kinds[s.kind]; const near = all.filter(p => Math.hypot(p.x - s.x, p.y - s.y) < rad);
      for (let k = 0; k < n; k++) {
        let px, py, ang;
        if (near.length && R() < 0.8) { const p = near[Math.floor(R() * near.length)]; const pts = p.r.pts; const ii = pts.findIndex(q => q[0] === p.x && q[1] === p.y); const q2 = pts[Math.min(pts.length - 1, ii + 1)], q1 = pts[Math.max(0, ii - 1)]; ang = Math.atan2(q2[1] - q1[1], q2[0] - q1[0]); const side = R() < 0.5 ? -1 : 1; const off = 14 + R() * (s.kind === 'town' ? 90 : 45); px = p.x + Math.cos(ang + Math.PI / 2) * off * side + Math.cos(ang) * (R() - 0.5) * 40; py = p.y + Math.sin(ang + Math.PI / 2) * off * side + Math.sin(ang) * (R() - 0.5) * 40; }
        else { const a = R() * Math.PI * 2, d = Math.sqrt(R()) * rad * 0.7; px = s.x + Math.cos(a) * d; py = s.y + Math.sin(a) * d; ang = R() * Math.PI; }
        if (slopeAt(px, py) > 0.3) continue;
        const w = 8 + R() * (s.kind === 'town' ? 18 : 10), h = 7 + R() * 10;
        { let hit = false; const i0 = Math.floor(px / 14), j0 = Math.floor(py / 14); for (let a = -1; a <= 1 && !hit; a++) for (let c = -1; c <= 1; c++) if (occ.has((i0 + a) + ',' + (j0 + c))) { hit = true; break; } if (hit) continue; }
        if (nearRoad(px, py) < 9) continue;
        const b = { x: px, y: py, w, h, a: ang, c: R() }; BUILDINGS.push(b); occ.add(okey(px, py));
      }
    }
    for (const b of WD.bases) { // compound: perimeter + a few blocks
      b.size = 260; for (let k = 0; k < 9; k++) BUILDINGS.push({ x: b.x - 70 + (k % 3) * 60, y: b.y - 60 + Math.floor(k / 3) * 55, w: 34, h: 14, a: 0, c: 0.5, base: true });
    }
    for (const b of BUILDINGS) { const key = Math.floor(b.x / 1000) + ',' + Math.floor(b.y / 1000); if (!BBUCKET.has(key)) BBUCKET.set(key, []); BBUCKET.get(key).push(b); }
  }
  let ROADPTS = null;
  function nearRoad(x, y) { if (!ROADPTS) { ROADPTS = new Map(); for (const r of WD.roads) for (const p of r.pts) { const k = Math.floor(p[0] / 200) + ',' + Math.floor(p[1] / 200); if (!ROADPTS.has(k)) ROADPTS.set(k, []); ROADPTS.get(k).push(p); } } let best = 1e9; const i0 = Math.floor(x / 200), j0 = Math.floor(y / 200); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const L = ROADPTS.get((i0 + a) + ',' + (j0 + b)); if (L) for (const p of L) best = Math.min(best, Math.hypot(p[0] - x, p[1] - y)); } return best; }
  function chunkRoads() { for (const r of WD.roads) for (let i = 0; i < r.pts.length - 1; i += 40) { const pts = r.pts.slice(i, Math.min(r.pts.length, i + 41)); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); } ROADCH.push({ cls: r.cls, name: r.name, pts, x0, y0, x1, y1 }); } }

  /* ---------- styles ---------- */
  const ROADW = { highway: 13, primary: 9, secondary: 7, track: 4 };
  const ROADMIN = { highway: [1.4, 1.8, 2.4, 3, 4, 5, 6, 7, 8, 9], primary: [0.8, 1.1, 1.6, 2.2, 3, 4, 5, 6, 7, 8], secondary: [0, 0.7, 1.1, 1.5, 2.2, 3, 4, 5, 6, 7], track: [0, 0, 0.7, 0.9, 1.3, 1.7, 2.2, 2.6, 3, 3.5] };
  const STY = {
    map: { hs: 0.10, contour: false, sat: false, water: '#aadaff', river: '#aadaff', built: 'rgba(225,222,216,0.55)', bfill: '#e2ddd5', bline: '#cbc3b6', road: { highway: ['#e3a93c', '#fbd46d'], primary: ['#d2cec7', '#ffffff'], secondary: ['#d8d4cd', '#ffffff'], track: ['#b9aa8e', null] }, base: ['#d8d4e6', '#ebe8f3'] },
    terrain: { hs: 0.42, contour: true, sat: false, water: '#a7d3f5', river: '#a7d3f5', built: 'rgba(225,222,216,0.5)', bfill: '#e6e2db', bline: '#d0c9bd', road: { highway: ['#e3a93c', '#fbd46d'], primary: ['#cbc6bd', '#ffffff'], secondary: ['#d0ccc3', '#fffdf8'], track: ['#a8987a', null] }, base: ['#d8d4e6', '#ebe8f3'] },
    satellite: { hs: 0.62, contour: false, sat: true, water: '#25404f', river: '#34505c', built: 'rgba(160,150,135,0.35)', bfill: null, bline: null, road: { highway: ['#5f5a52', '#a8a197'], primary: ['#5f5a52', '#9e978c'], secondary: ['#6a6256', '#a39a8a'], track: [null, '#9c8a6c'] }, base: ['#77736b', '#8d887e'] }
  };
  function landColor(style, e, m, slope, x, y, mpp) {
    let r, g, b;
    if (style === 'satellite') {
      const n = vnoise(x / 9, y / 9), n2 = vnoise(x / 70 + 7, y / 70 + 3);
      if (e > 2950 - 120 * n2) { r = 236; g = 240; b = 244; }
      else if (e > 2350 + 150 * n2 || slope > 0.85) { const t = n * 0.5 + n2 * 0.5; r = 120 + 30 * t; g = 115 + 25 * t; b = 104 + 22 * t; }
      else if (m > 0.56 && e < 2300 && slope < 0.9) { const t = vnoise(x / 6, y / 6) * 0.7 + n2 * 0.3; const d = mpp < 3 ? (vnoise(x / 2.2, y / 2.2) < 0.33 ? 0.55 : 1) : 1; r = (40 + 30 * t) * d; g = (62 + 34 * t) * d; b = (34 + 18 * t) * d; }
      else if (e < 1100 && slope < 0.12) { // cultivated plain: field parcels
        const ca = Math.cos(0.35), sa = Math.sin(0.35); const u = x * ca - y * sa, v = x * sa + y * ca; const fi = Math.floor(u / 140), fj = Math.floor(v / 85); const hh = hash2(fi, fj); const edge = (u / 140 - fi < 0.03 || v / 85 - fj < 0.04) && mpp < 6;
        const pal = [[132, 141, 88], [158, 150, 104], [106, 125, 70], [176, 163, 118], [120, 112, 78]]; const p = pal[Math.floor(hh * pal.length)]; const t = 0.9 + 0.2 * n; r = p[0] * t; g = p[1] * t; b = p[2] * t; if (edge) { r *= 0.8; g *= 0.85; b *= 0.8; }
      } else { const t = n * 0.4 + n2 * 0.6; const dry = clamp((e - 900) / 1400, 0, 1); r = lerp(128, 150, dry) + 22 * t; g = lerp(126, 128, dry) + 18 * t; b = lerp(84, 98, dry) + 14 * t; if (m > 0.5) { g += 6; r -= 6; } }
      return [r, g, b];
    }
    if (e > 2950) return [252, 252, 252];
    if (e > 2350 || slope > 0.9) return [234, 232, 227];
    if (m > 0.56 && e < 2300) { const t = clamp((m - 0.56) / 0.1, 0, 1); return [lerp(218, 202, t), lerp(233, 226, t), lerp(206, 192, t)]; }
    const t = clamp((e - 700) / 1600, 0, 1); return [lerp(232, 243, t), lerp(238, 239, t), lerp(222, 231, t)];
  }

  /* ---------- tile rendering ---------- */
  const CACHE = new Map(); const QUEUE = new Map(); const LISTENERS = new Set(); let MAXC = 700;
  const tkey = (s, z, x, y) => s + '/' + z + '/' + x + '/' + y;
  function getTile(style, z, tx, ty, prio) { const k = tkey(style, z, tx, ty); const c = CACHE.get(k); if (c) { CACHE.delete(k); CACHE.set(k, c); return c; } if (!QUEUE.has(k) || QUEUE.get(k).prio > prio) QUEUE.set(k, { style, z, tx, ty, prio }); return null; }
  // Rasterising one 256x256 tile is 65k pixels of JavaScript, so this is the most expensive thing the engine does and it has
  // to be rationed. Two things used to make it worse than the ration suggests: the whole queue (up to 400 waiting tiles) was
  // copied and sorted on every single frame even when only one tile was rendered, and the budget left almost nothing of a
  // 16.7 ms frame for drawing. Pick the nearest tiles by scanning for the lowest priority instead of sorting, and keep the
  // budget well inside one frame: tiles fill in a touch more gradually, and panning and the convoy animation stay smooth.
  function pump(budget) {
    if (!QUEUE.size) return false;
    const t0 = performance.now(); let done = 0;
    while (QUEUE.size) {
      if (done && performance.now() - t0 > budget) break;
      let bk = null, bi = null;                              // lowest priority (nearest the middle of the view)
      for (const [k, it] of QUEUE) if (bi === null || it.prio < bi.prio) { bk = k; bi = it; }
      QUEUE.delete(bk);
      CACHE.set(bk, renderTile(bi.style, bi.z, bi.tx, bi.ty));
      done++;
      if (CACHE.size > MAXC) CACHE.delete(CACHE.keys().next().value);
    }
    if (QUEUE.size > 400) {                                  // a long pan queues far more than is worth keeping
      const keep = [...QUEUE.values()].sort((a, b) => a.prio - b.prio).slice(0, 200);
      QUEUE.clear(); for (const it of keep) QUEUE.set(tkey(it.style, it.z, it.tx, it.ty), it);
    }
    for (const f of LISTENERS) f(); return true;
  }
  function renderTile(style, z, tx, ty) {
    const S = STY[style]; const mpp = mppOf(z); const span = TS * mpp; const x0 = tx * span, yT = (ty + 1) * span;
    const cv = document.createElement('canvas'); cv.width = cv.height = TS; const g = cv.getContext('2d'); const img = g.createImageData(TS, TS); const D = img.data;
    const N = TS + 1; const EV = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) EV[j * N + i] = elev(x0 + (i + 0.5) * mpp, yT - (j + 0.5) * mpp);
    let cint = 0; if (S.contour) cint = z <= 1 ? 200 : z <= 3 ? 100 : z <= 5 ? 50 : z <= 7 ? 20 : 10;
    for (let j = 0; j < TS; j++) for (let i = 0; i < TS; i++) {
      const x = x0 + (i + 0.5) * mpp, y = yT - (j + 0.5) * mpp; const k = (j * TS + i) * 4;
      if (x < 0 || y < 0 || x > W || y > H) { const o = S.sat ? [59, 63, 56] : [229, 227, 223]; D[k] = o[0]; D[k + 1] = o[1]; D[k + 2] = o[2]; D[k + 3] = 255; continue; }
      const e = EV[j * N + i]; const m = bil(MOIST, x, y); let sh = bil(SHADE, x, y);
      if (mpp < 12) { const d = Math.max(2, mpp); const nn = (a, b) => vnoise(a / 35, b / 35) * 6 + vnoise(a / 9, b / 9) * 1.5; const dx = (nn(x + d, y) - nn(x - d, y)) / (2 * d), dy = (nn(x, y + d) - nn(x, y - d)) / (2 * d); sh += (dx * 0.5 - dy * 0.5) * 0.9; }
      const slope = Math.hypot(EV[j * N + Math.min(N - 1, i + 1)] - e, EV[Math.min(N - 1, j + 1) * N + i] - e) / mpp;
      let [r, g2, b] = landColor(style, e, m, slope, x, y, mpp);
      const f = 1 + (sh - 0.72) * S.hs * 2.2; r *= f; g2 *= f; b *= f;
      if (S.sat) { const ao = clamp(1 - (0.72 - sh) * 0.4, 0.7, 1.1); r *= ao; g2 *= ao; b *= ao; }
      if (cint) { const b0 = Math.floor(e / cint), b1 = Math.floor(EV[j * N + i + 1] / cint), b2 = Math.floor(EV[(j + 1) * N + i] / cint); if (b0 !== b1 || b0 !== b2) { const idxL = (Math.max(b0, b1, b2) % 5 === 0); const a = idxL ? 0.42 : 0.22; r = lerp(r, 150, a); g2 = lerp(g2, 128, a); b = lerp(b, 96, a); } }
      D[k] = clamp(r, 0, 255); D[k + 1] = clamp(g2, 0, 255); D[k + 2] = clamp(b, 0, 255); D[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const T = (x, y) => [(x - x0) / mpp, (yT - y) / mpp];
    const inT = (bx0, by0, bx1, by1, pad) => !(bx1 < x0 - pad || bx0 > x0 + span + pad || by1 < yT - span - pad || by0 > yT + pad);
    // built-up tint
    if (!S.sat || z <= 6) for (const s of WD.settlements) { const rad = { town: 1000, village: 520, hamlet: 260 }[s.kind]; if (!inT(s.x - rad, s.y - rad, s.x + rad, s.y + rad, 0)) continue; const [px, py] = T(s.x, s.y); const gr = g.createRadialGradient(px, py, 0, px, py, rad / mpp); gr.addColorStop(0, S.built); gr.addColorStop(0.7, S.built); gr.addColorStop(1, S.built.replace(/[\d.]+\)$/, '0)')); g.fillStyle = gr; g.beginPath(); g.arc(px, py, rad / mpp, 0, Math.PI * 2); g.fill(); }
    // lake
    { const P = WD.lake.pts; g.fillStyle = S.water; g.beginPath(); P.forEach((p, i) => { const [a, b] = T(p[0], p[1]); i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.closePath(); g.fill(); if (S.sat) { g.strokeStyle = 'rgba(80,90,70,.6)'; g.lineWidth = 2; g.stroke(); } }
    // rivers
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const rv of WD.rivers) { const w = Math.max(z <= 1 ? 0.8 : 1.2, rv.w / mpp); g.strokeStyle = S.river; g.lineWidth = w; g.beginPath(); rv.pts.forEach((p, i) => { const [a, b] = T(p[0], p[1]); i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.stroke(); }
    // bases (compounds)
    if (z >= 3) for (const b of WD.bases) { const s = 130; if (!inT(b.x - s, b.y - s, b.x + s, b.y + s, 10)) continue; const [a, c] = T(b.x - s, b.y + s); g.fillStyle = S.base[1]; g.strokeStyle = S.base[0]; g.lineWidth = Math.max(1, 3 / mpp); g.fillRect(a, c, 2 * s / mpp, 2 * s / mpp); g.strokeRect(a, c, 2 * s / mpp, 2 * s / mpp); }
    // roads: casings then fills
    const order = ['track', 'secondary', 'primary', 'highway'];
    const zi = clamp(Math.round(z), 0, 9);
    for (const pass of [0, 1]) for (const cls of order) {
      const minpx = ROADMIN[cls][zi]; if (!minpx) continue; const w = Math.max(minpx, ROADW[cls] / mpp); const col = S.road[cls][pass]; if (!col) { if (pass === 1 && cls === 'track') { /* tracks drawn below */ } continue; }
      g.strokeStyle = col; g.lineWidth = pass === 0 ? w + (z >= 4 ? 2 : 1.2) : w; g.setLineDash(cls === 'track' && !S.sat ? [Math.max(2, w * 2), Math.max(2, w * 1.4)] : []);
      for (const ch of ROADCH) { if (ch.cls !== cls || !inT(ch.x0, ch.y0, ch.x1, ch.y1, 30 * mpp)) continue; g.beginPath(); ch.pts.forEach((p, i) => { const [a, b] = T(p[0], p[1]); i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.stroke(); }
    }
    if (S.sat) { const w = Math.max(ROADMIN.track[zi], ROADW.track / mpp); if (w) { g.strokeStyle = S.road.track[1]; g.lineWidth = w; g.setLineDash([]); for (const ch of ROADCH) { if (ch.cls !== 'track' || !inT(ch.x0, ch.y0, ch.x1, ch.y1, 30 * mpp)) continue; g.beginPath(); ch.pts.forEach((p, i) => { const [a, b] = T(p[0], p[1]); i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.stroke(); } } }
    g.setLineDash([]);
    // buildings
    if (z >= 4.5) { const bx0 = Math.floor(x0 / 1000) - 1, bx1 = Math.floor((x0 + span) / 1000) + 1, by0 = Math.floor((yT - span) / 1000) - 1, by1 = Math.floor(yT / 1000) + 1;
      for (let a = bx0; a <= bx1; a++) for (let c = by0; c <= by1; c++) { const L = BBUCKET.get(a + ',' + c); if (!L) continue; for (const b of L) { if (!inT(b.x - 30, b.y - 30, b.x + 30, b.y + 30, 0)) continue; const [px, py] = T(b.x, b.y); g.save(); g.translate(px, py); g.rotate(-b.a); const ww = b.w / mpp, hh = b.h / mpp;
        if (S.sat) { const roofs = ['#9b8f80', '#b3a48d', '#8a8378', '#a39788', '#c2b9a8', '#7d6f62']; g.fillStyle = 'rgba(20,20,20,.35)'; g.fillRect(-ww / 2 + 2, -hh / 2 + 2, ww, hh); g.fillStyle = b.base ? '#8e8d86' : roofs[Math.floor(b.c * roofs.length)]; g.fillRect(-ww / 2, -hh / 2, ww, hh); }
        else { g.fillStyle = b.base ? '#dcd8e8' : S.bfill; g.strokeStyle = S.bline; g.lineWidth = 1; g.fillRect(-ww / 2, -hh / 2, ww, hh); if (z >= 5.5) g.strokeRect(-ww / 2, -hh / 2, ww, hh); }
        g.restore(); } } }
    return cv;
  }

  /* ---------- routing graph ---------- */
  let GN = [], GE = [], GBUCK = new Map();
  function buildGraph() {
    const STEP = 90; const merge = 45;
    const find = (x, y) => { const i = Math.floor(x / 100), j = Math.floor(y / 100); let best = -1, bd = merge; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const L = GBUCK.get((i + a) + ',' + (j + b)); if (L) for (const n of L) { const d = Math.hypot(GN[n].x - x, GN[n].y - y); if (d < bd) { bd = d; best = n; } } } return best; };
    const add = (x, y) => { const f = find(x, y); if (f >= 0) return f; GN.push({ x, y }); GE.push([]); const k = Math.floor(x / 100) + ',' + Math.floor(y / 100); if (!GBUCK.has(k)) GBUCK.set(k, []); GBUCK.get(k).push(GN.length - 1); return GN.length - 1; };
    for (const r of WD.roads) {
      const pts = resample(r.pts, STEP); let prev = -1;
      for (let i = 0; i < pts.length; i++) { const n = add(pts[i][0], pts[i][1]); if (prev >= 0 && prev !== n) { const d = Math.hypot(GN[n].x - GN[prev].x, GN[n].y - GN[prev].y); GE[prev].push({ to: n, d, cls: r.cls, name: r.name }); GE[n].push({ to: prev, d, cls: r.cls, name: r.name }); } prev = n; }
    }
  }
  function resample(pts, step) { const out = [pts[0]]; let carry = 0; for (let i = 1; i < pts.length; i++) { const [ax, ay] = pts[i - 1], [bx, by] = pts[i]; const L = Math.hypot(bx - ax, by - ay); let t = step - carry; while (t <= L) { out.push([ax + (bx - ax) * t / L, ay + (by - ay) * t / L]); t += step; } carry = L - (t - step); } const last = pts[pts.length - 1]; if (Math.hypot(out[out.length - 1][0] - last[0], out[out.length - 1][1] - last[1]) > 1) out.push(last); return out; }
  function nearestNode(x, y, maxD) { let best = -1, bd = maxD; const i = Math.floor(x / 100), j = Math.floor(y / 100); const R = Math.ceil(maxD / 100); for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) { const L = GBUCK.get((i + a) + ',' + (j + b)); if (L) for (const n of L) { const d = Math.hypot(GN[n].x - x, GN[n].y - y); if (d < bd) { bd = d; best = n; } } } return best; }
  const SPEEDCLS = { highway: 45, primary: 38, secondary: 30, track: 20, offroad: 12 }; // km/h, planning assumption
  // Route between two points. followRoads: along roads where possible; otherwise straight off-road.
  function route(a, b, followRoads) {
    if (followRoads) {
      const s = nearestNode(a[0], a[1], 700), t = nearestNode(b[0], b[1], 700);
      if (s >= 0 && t >= 0) {
        const dist = new Float64Array(GN.length).fill(Infinity), prev = new Int32Array(GN.length).fill(-1), pe = new Array(GN.length); const done = new Uint8Array(GN.length);
        const heap = [[0, s]]; dist[s] = 0;
        const push = (f, k) => { heap.push([f, k]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
        const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
        while (heap.length) { const [d, k] = pop(); if (done[k]) continue; done[k] = 1; if (k === t) break; for (const e of GE[k]) { const nd = d + e.d / SPEEDCLS[e.cls]; if (nd < dist[e.to]) { dist[e.to] = nd; prev[e.to] = k; pe[e.to] = e; push(nd, e.to); } } }
        if (dist[t] < Infinity) {
          const nodes = []; let k = t; while (k !== -1) { nodes.push(k); k = prev[k]; } nodes.reverse();
          const pts = [[a[0], a[1], 'offroad']]; for (let i = 0; i < nodes.length; i++) { const e = i ? pe[nodes[i]] : null; pts.push([GN[nodes[i]].x, GN[nodes[i]].y, e ? e.cls : 'offroad']); } pts.push([b[0], b[1], 'offroad']);
          return pts;
        }
      }
    }
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const n = Math.max(1, Math.ceil(L / 90)); const pts = []; for (let i = 0; i <= n; i++) pts.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, 'offroad']); return pts;
  }

  /* ---------- math for 3D ---------- */
  const M4 = {
    persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; },
    look(e, c, u) { let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2]; let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l; let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx; l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l; const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx; return [xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]; },
    mul(a, b) { const o = new Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; },
    inv(m) { const a = m, inv = new Array(16); inv[0] = a[5] * a[10] * a[15] - a[5] * a[11] * a[14] - a[9] * a[6] * a[15] + a[9] * a[7] * a[14] + a[13] * a[6] * a[11] - a[13] * a[7] * a[10]; inv[4] = -a[4] * a[10] * a[15] + a[4] * a[11] * a[14] + a[8] * a[6] * a[15] - a[8] * a[7] * a[14] - a[12] * a[6] * a[11] + a[12] * a[7] * a[10]; inv[8] = a[4] * a[9] * a[15] - a[4] * a[11] * a[13] - a[8] * a[5] * a[15] + a[8] * a[7] * a[13] + a[12] * a[5] * a[11] - a[12] * a[7] * a[9]; inv[12] = -a[4] * a[9] * a[14] + a[4] * a[10] * a[13] + a[8] * a[5] * a[14] - a[8] * a[6] * a[13] - a[12] * a[5] * a[10] + a[12] * a[6] * a[9]; inv[1] = -a[1] * a[10] * a[15] + a[1] * a[11] * a[14] + a[9] * a[2] * a[15] - a[9] * a[3] * a[14] - a[13] * a[2] * a[11] + a[13] * a[3] * a[10]; inv[5] = a[0] * a[10] * a[15] - a[0] * a[11] * a[14] - a[8] * a[2] * a[15] + a[8] * a[3] * a[14] + a[12] * a[2] * a[11] - a[12] * a[3] * a[10]; inv[9] = -a[0] * a[9] * a[15] + a[0] * a[11] * a[13] + a[8] * a[1] * a[15] - a[8] * a[3] * a[13] - a[12] * a[1] * a[11] + a[12] * a[3] * a[9]; inv[13] = a[0] * a[9] * a[14] - a[0] * a[10] * a[13] - a[8] * a[1] * a[14] + a[8] * a[2] * a[13] + a[12] * a[1] * a[10] - a[12] * a[2] * a[9]; inv[2] = a[1] * a[6] * a[15] - a[1] * a[7] * a[14] - a[5] * a[2] * a[15] + a[5] * a[3] * a[14] + a[13] * a[2] * a[7] - a[13] * a[3] * a[6]; inv[6] = -a[0] * a[6] * a[15] + a[0] * a[7] * a[14] + a[4] * a[2] * a[15] - a[4] * a[3] * a[14] - a[12] * a[2] * a[7] + a[12] * a[3] * a[6]; inv[10] = a[0] * a[5] * a[15] - a[0] * a[7] * a[13] - a[4] * a[1] * a[15] + a[4] * a[3] * a[13] + a[12] * a[1] * a[7] - a[12] * a[3] * a[5]; inv[14] = -a[0] * a[5] * a[14] + a[0] * a[6] * a[13] + a[4] * a[1] * a[14] - a[4] * a[2] * a[13] - a[12] * a[1] * a[6] + a[12] * a[2] * a[5]; inv[3] = -a[1] * a[6] * a[11] + a[1] * a[7] * a[10] + a[5] * a[2] * a[11] - a[5] * a[3] * a[10] - a[9] * a[2] * a[7] + a[9] * a[3] * a[6]; inv[7] = a[0] * a[6] * a[11] - a[0] * a[7] * a[10] - a[4] * a[2] * a[11] + a[4] * a[3] * a[10] + a[8] * a[2] * a[7] - a[8] * a[3] * a[6]; inv[11] = -a[0] * a[5] * a[11] + a[0] * a[7] * a[9] + a[4] * a[1] * a[11] - a[4] * a[3] * a[9] - a[8] * a[1] * a[7] + a[8] * a[3] * a[5]; inv[15] = a[0] * a[5] * a[10] - a[0] * a[6] * a[9] - a[4] * a[1] * a[10] + a[4] * a[2] * a[9] + a[8] * a[1] * a[6] - a[8] * a[2] * a[5]; let det = a[0] * inv[0] + a[1] * inv[4] + a[2] * inv[8] + a[3] * inv[12]; det = 1 / det; return inv.map(v => v * det); },
    xf(m, v) { return [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12] * v[3], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13] * v[3], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14] * v[3], m[3] * v[0] + m[7] * v[1] + m[11] * v[2] + m[15] * v[3]]; }
  };
  const EXAG = 1.15;

  /* ---------- MapView ---------- */
  class MapView {
    constructor(host, opt) {
      this.opt = Object.assign({ interactive: true, controls: true, style: 'map', fit: null }, opt || {});
      this.host = host; host.classList.add('mapview'); host.innerHTML = '';
      this.cTiles = document.createElement('canvas'); this.cGL = document.createElement('canvas'); this.cOver = document.createElement('canvas');
      for (const c of [this.cTiles, this.cGL, this.cOver]) { c.className = 'mv-layer'; host.appendChild(c); }
      this.cGL.style.display = 'none';
      this.style = this.opt.style; this.mode = '2d'; this.cx = W / 2; this.cy = H / 2; this.zoom = 1.5;
      this.cam = { tx: W / 2, ty: H / 2, dist: 20000, pitch: 52, bearing: 0 };
      this.hooks = { under: null, over: null, click: null, hover: null, labelsOff: false };
      this.hits = []; this.dirtyT = true; this.dirtyO = true; this.alive = true;
      if (this.opt.controls) this.buildControls();
      if (this.opt.interactive) this.bindInput();
      this.ro = new ResizeObserver(() => { this.dirtyT = this.dirtyO = true; this.layoutDirty = true; }); this.ro.observe(host);
      this.onTiles = () => { this.dirtyT = true; if (this.mode === '3d') this.texDirty = true; }; LISTENERS.add(this.onTiles);
      VIEWS.add(this);
    }
    destroy() { this.alive = false; LISTENERS.delete(this.onTiles); VIEWS.delete(this); this.ro.disconnect(); if (this.gl) { const ext = this.gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } }
    buildControls() {
      const h = this.host; const ui = document.createElement('div'); ui.className = 'mv-ui'; h.appendChild(ui);
      ui.innerHTML = '<div class="mv-styles" role="group" aria-label="Map type"><button data-s="map">Map</button><button data-s="satellite">Satellite</button><button data-s="terrain">Terrain</button></div>'
        + '<div class="mv-zoom"><button data-z="in" aria-label="Zoom in">+</button><button data-z="out" aria-label="Zoom out">−</button></div>'
        + '<button class="mv-3d" aria-label="Toggle 3D view">3D</button><button class="mv-compass" aria-label="Reset to north" title="Reset to north"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 2 L16 12 L12 10 L8 12 Z" fill="#d93025"/><path d="M12 22 L8 12 L12 14 L16 12 Z" fill="#9aa0a6"/></svg></button>'
        + '<button class="mv-full" aria-label="Enlarge map" title="Enlarge map"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" stroke="#3c4043" stroke-width="2" fill="none"/></svg></button>'
        + '<div class="mv-scale"><div class="mv-scale-bar"></div><span></span></div><div class="mv-attr">Synthetic terrain for the simulator — not a real place</div><div class="mv-coord"></div>';
      this.ui = ui;
      ui.querySelectorAll('[data-s]').forEach(b => b.onclick = () => this.setStyle(b.dataset.s));
      ui.querySelector('[data-z="in"]').onclick = () => this.zoomBy(1);
      ui.querySelector('[data-z="out"]').onclick = () => this.zoomBy(-1);
      ui.querySelector('.mv-3d').onclick = () => this.setMode(this.mode === '3d' ? '2d' : '3d');
      ui.querySelector('.mv-compass').onclick = () => { if (this.mode === '3d') { this.animCam({ bearing: 0 }); } };
      ui.querySelector('.mv-full').onclick = () => { this.host.classList.toggle('mv-fullscreen'); document.body.classList.toggle('mv-lock', this.host.classList.contains('mv-fullscreen')); };
      this.syncUI();
    }
    syncUI() { if (!this.ui) return; this.ui.querySelectorAll('[data-s]').forEach(b => b.classList.toggle('on', b.dataset.s === this.style)); const b3 = this.ui.querySelector('.mv-3d'); b3.textContent = this.mode === '3d' ? '2D' : '3D'; b3.classList.toggle('on', this.mode === '3d'); this.ui.querySelector('.mv-compass').style.display = this.mode === '3d' ? '' : 'none'; const cp = this.ui.querySelector('.mv-compass svg'); if (cp) cp.style.transform = 'rotate(' + (-this.cam.bearing) + 'deg)'; }
    setStyle(s) { this.style = s; this.dirtyT = this.dirtyO = true; this.texDirty = true; this.farDirty = true; this.syncUI(); }
    size() { const r = this.host.getBoundingClientRect(); return [Math.max(1, Math.round(r.width)), Math.max(1, Math.round(r.height))]; }
    get mpp() { return mppOf(this.zoom); }
    setView(cx, cy, zoom) { this.cx = clamp(cx, 0, W); this.cy = clamp(cy, 0, H); if (zoom !== undefined) this.zoom = clamp(zoom, this.minZoom(), ZMAX); if (this.mode === '3d') { this.cam.tx = this.cx; this.cam.ty = this.cy; this.cam.dist = this.distForZoom(this.zoom); } this.dirtyT = this.dirtyO = true; }
    minZoom() { const [w, h] = this.size(); return Math.max(0, Math.log2(MPP0 / Math.max(W / w, H / h)) - 0.15); }
    // An empty box (no convoys yet: bbox of nothing is inverted, x0 > x1) used to zoom to the maximum on the world's corner,
    // leaving one corner tile in a grey view. Show the whole area instead; a single point gets a few km around it.
    fitBox(x0, y0, x1, y1, pad) { if (!(x1 >= x0 && y1 >= y0) || ![x0, y0, x1, y1].every(Number.isFinite)) { x0 = 0; y0 = 0; x1 = W; y1 = H; } else if (x1 - x0 < 500 && y1 - y0 < 500) { const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; x0 = cx - 2500; x1 = cx + 2500; y0 = cy - 2500; y1 = cy + 2500; } const [w, h] = this.size(); pad = pad || 40; const mpp = Math.max((x1 - x0) / Math.max(50, w - 2 * pad), (y1 - y0) / Math.max(50, h - 2 * pad)); const z = Math.log2(MPP0 / Math.max(mpp, 0.3)); this.setView((x0 + x1) / 2, (y0 + y1) / 2, z); }
    zoomBy(d, sx, sy) {
      if (this.mode === '3d') { this.cam.dist = clamp(this.cam.dist * Math.pow(2, -d), 250, 90000); this.dirtyO = true; return; }
      const [w, h] = this.size(); if (sx === undefined) { sx = w / 2; sy = h / 2; } const before = this.toWorld(sx, sy); this.zoom = clamp(this.zoom + d, this.minZoom(), ZMAX); const after = this.toWorld(sx, sy); this.cx = clamp(this.cx + before[0] - after[0], 0, W); this.cy = clamp(this.cy + before[1] - after[1], 0, H); this.dirtyT = this.dirtyO = true;
    }
    distForZoom(z) { const [, h] = this.size(); return mppOf(z) * h / (2 * Math.tan(Math.PI / 8)); }
    zoomForDist(d) { const [, h] = this.size(); return Math.log2(MPP0 / (d * 2 * Math.tan(Math.PI / 8) / h)); }
    setMode(m) {
      if (m === '3d' && !this.initGL()) { alert('3D view needs WebGL, which this browser has turned off.'); return; }
      if (m === '3d') { this.cam.tx = this.cx; this.cam.ty = this.cy; this.cam.dist = this.distForZoom(this.zoom) * 1.05; this.cam.pitch = 10; this.animCam({ pitch: 52 }); this.cGL.style.display = ''; this.cTiles.style.display = 'none'; this.texDirty = true; this.farDirty = true; }
      else { this.cx = this.cam.tx; this.cy = this.cam.ty; this.zoom = clamp(this.zoomForDist(this.cam.dist), this.minZoom(), ZMAX); this.cGL.style.display = 'none'; this.cTiles.style.display = ''; }
      this.mode = m; this.dirtyT = this.dirtyO = true; this.syncUI();
    }
    animCam(to) { const from = Object.assign({}, this.cam); const t0 = performance.now(); const step = () => { const t = Math.min(1, (performance.now() - t0) / 600); const e = t * t * (3 - 2 * t); for (const k in to) this.cam[k] = from[k] + (to[k] - from[k]) * e; this.dirtyO = true; this.syncUI(); if (t < 1 && this.alive) requestAnimationFrame(step); }; requestAnimationFrame(step); }
    // ----- coordinate transforms -----
    toScreen(x, y, lift) {
      const [w, h] = this.size();
      if (this.mode === '2d') return [w / 2 + (x - this.cx) / this.mpp, h / 2 - (y - this.cy) / this.mpp, 1];
      const v = M4.xf(this.mvp, [x, (elev(x, y) + (lift || 3)) * EXAG, -y, 1]); if (v[3] <= 1) return null; const nx = v[0] / v[3], ny = v[1] / v[3]; if (Math.abs(nx) > 1.6 || Math.abs(ny) > 1.6) return null; return [(nx + 1) / 2 * w, (1 - ny) / 2 * h, v[3]];
    }
    pxPerM(x, y) { if (this.mode === '2d') return 1 / this.mpp; const [, h] = this.size(); const v = M4.xf(this.mvp, [x, elev(x, y) * EXAG, -y, 1]); if (v[3] <= 1) return 0; return h / (2 * Math.tan(Math.PI / 8)) / v[3]; }
    toWorld(sx, sy) {
      const [w, h] = this.size();
      if (this.mode === '2d') return [this.cx + (sx - w / 2) * this.mpp, this.cy - (sy - h / 2) * this.mpp];
      const nx = sx / w * 2 - 1, ny = 1 - sy / h * 2; const inv = M4.inv(this.mvp); const p0 = M4.xf(inv, [nx, ny, -1, 1]), p1 = M4.xf(inv, [nx, ny, 1, 1]); const a = p0.map(v => v / p0[3]), b = p1.map(v => v / p1[3]);
      const dir = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const L = Math.hypot(...dir); dir[0] /= L; dir[1] /= L; dir[2] /= L;
      let t = 0, prev = 0; const stepL = Math.max(20, this.cam.dist / 200);
      for (let i = 0; i < 2000; i++) { t += stepL * (1 + i * 0.02); const px = a[0] + dir[0] * t, py = a[1] + dir[1] * t, pz = a[2] + dir[2] * t; if (py <= elev(px, -pz) * EXAG) { let lo = prev, hi = t; for (let k = 0; k < 20; k++) { const m = (lo + hi) / 2; const qx = a[0] + dir[0] * m, qy = a[1] + dir[1] * m, qz = a[2] + dir[2] * m; if (qy <= elev(qx, -qz) * EXAG) hi = m; else lo = m; } return [a[0] + dir[0] * hi, -(a[2] + dir[2] * hi)]; } prev = t; }
      return null;
    }
    // ----- input -----
    bindInput() {
      const el = this.cOver; let drag = null; const pts = new Map(); let pinch = null; let moved = false;
      el.addEventListener('contextmenu', e => e.preventDefault());
      el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.offsetX, e.offsetY]); moved = false; drag = { x: e.offsetX, y: e.offsetY, rot: e.button === 2 || e.ctrlKey || e.shiftKey, cx: this.cx, cy: this.cy }; if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: this.zoom, dist: this.cam.dist, ang: Math.atan2(b[1] - a[1], b[0] - a[0]), bearing: this.cam.bearing }; } });
      el.addEventListener('pointermove', e => {
        if (pts.has(e.pointerId)) pts.set(e.pointerId, [e.offsetX, e.offsetY]);
        if (pinch && pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (this.mode === '2d') { this.zoom = clamp(pinch.z + Math.log2(d / pinch.d), this.minZoom(), ZMAX); } else { this.cam.dist = clamp(pinch.dist * pinch.d / d, 250, 90000); this.cam.bearing = pinch.bearing - (Math.atan2(b[1] - a[1], b[0] - a[0]) - pinch.ang) * 180 / Math.PI; this.syncUI(); } this.dirtyT = this.dirtyO = true; moved = true; return; }
        if (drag) { const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 3) moved = true; if (!moved) return;
          if (this.mode === '2d') { this.cx = clamp(drag.cx - dx * this.mpp, 0, W); this.cy = clamp(drag.cy + dy * this.mpp, 0, H); this.dirtyT = this.dirtyO = true; }
          else if (drag.rot) { this.cam.bearing += dx * 0.35; this.cam.pitch = clamp(this.cam.pitch + dy * 0.25, 12, 85); drag.x = e.offsetX; drag.y = e.offsetY; this.dirtyO = true; this.syncUI(); }
          else { const [, h] = this.size(); const mpx = this.cam.dist * 2 * Math.tan(Math.PI / 8) / h; const b = this.cam.bearing * Math.PI / 180; const k = 1 / Math.max(0.35, Math.sin(this.cam.pitch * Math.PI / 180)); this.cam.tx = clamp(this.cam.tx - (dx * Math.cos(b) + dy * Math.sin(b) * k) * mpx, 0, W); this.cam.ty = clamp(this.cam.ty + (dy * Math.cos(b) * k - dx * Math.sin(b)) * mpx, 0, H); drag.x = e.offsetX; drag.y = e.offsetY; this.dirtyO = true; }
          return; }
        if (this.hooks.hover || this.opt.controls) { const h = this.hitAt(e.offsetX, e.offsetY); el.style.cursor = h ? 'pointer' : (this.hooks.click ? 'crosshair' : 'grab'); showTip(h ? h.tip : null, e.clientX, e.clientY); if (this.ui && this.opt.coord) { const wpt = this.toWorld(e.offsetX, e.offsetY); this.ui.querySelector('.mv-coord').textContent = wpt ? 'Ground ' + Math.round(elev(wpt[0], wpt[1])) + ' m' : ''; } }
      });
      const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (drag && !moved && e.type === 'pointerup') { const h = this.hitAt(e.offsetX, e.offsetY); const wpt = this.toWorld(e.offsetX, e.offsetY); if (this.hooks.click) this.hooks.click(wpt, h ? h.data : null, e); } if (pts.size === 0) drag = null; };
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', () => showTip(null));
      el.addEventListener('wheel', e => { e.preventDefault(); const d = -e.deltaY * (e.deltaMode ? 0.05 : 0.0022); this.zoomBy(clamp(d, -1, 1), e.offsetX, e.offsetY); }, { passive: false });
      el.addEventListener('dblclick', e => { this.zoomBy(1, e.offsetX, e.offsetY); });
    }
    hitAt(x, y) { let best = null, bd = 1e9; for (const h of this.hits) { const d = Math.hypot(h.x - x, h.y - y); if (d <= h.r && d < bd) { bd = d; best = h; } } return best; }
    // ----- frame -----
    frame() {
      if (!this.alive) return; const [w, h] = this.size(); const dpr = Math.min(2, window.devicePixelRatio || 1);
      for (const c of [this.cTiles, this.cOver, this.cGL]) { if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); c.style.width = w + 'px'; c.style.height = h + 'px'; this.dirtyT = this.dirtyO = true; } }
      this.dpr = dpr;
      if (this.mode === '2d') { if (this.dirtyT) { this.drawTiles(w, h); this.dirtyT = false; this.dirtyO = true; } }
      else { this.drawGL(w, h); }
      if (this.dirtyO || this.alwaysOver) { this.drawOver(w, h); this.dirtyO = false; }
    }
    drawTiles(w, h) {
      const g = this.cTiles.getContext('2d'); g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.fillStyle = this.style === 'satellite' ? '#3b3f38' : '#e5e3df'; g.fillRect(0, 0, w, h);
      const z = clamp(Math.ceil(this.zoom - 0.25), 0, 9); const tmpp = mppOf(z), span = TS * tmpp; const s = tmpp / this.mpp * TS;
      const [wx0, wy1] = this.toWorld(0, 0), [wx1, wy0] = this.toWorld(w, h);
      const i0 = Math.floor(wx0 / span), i1 = Math.floor(wx1 / span), j0 = Math.floor(wy0 / span), j1 = Math.floor(wy1 / span);
      g.imageSmoothingEnabled = true;
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        if (i < 0 || j < 0 || i * span > W || j * span > H) continue;
        const [sx, sy] = this.toScreen(i * span, (j + 1) * span); const dist = Math.hypot(sx + s / 2 - w / 2, sy + s / 2 - h / 2);
        const t = getTile(this.style, z, i, j, dist + (this.opt.interactive ? 0 : 5000));
        if (t) g.drawImage(t, sx, sy, s + 0.6, s + 0.6);
        else { for (let up = 1; up <= 4; up++) { const pz = z - up; if (pz < 0) break; const f = Math.pow(2, up); const pi = Math.floor(i / f), pj = Math.floor(j / f); const pt = CACHE.get(tkey(this.style, pz, pi, pj)); if (pt) { const sub = TS / f; const ox = (i - pi * f) * sub, oy = (f - 1 - (j - pj * f)) * sub; g.drawImage(pt, ox, oy, sub, sub, sx, sy, s + 0.6, s + 0.6); break; } } }
      }
    }
    // ----- overlays -----
    drawOver(w, h) {
      const g = this.cOver.getContext('2d'); g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, w, h); this.hits = [];
      const V = { g, w, h, mode: this.mode, zoom: this.mode === '2d' ? this.zoom : this.zoomForDist(this.cam.dist), style: this.style, view: this, toScreen: (x, y, l) => this.toScreen(x, y, l), pxPerM: (x, y) => this.pxPerM(x, y), hit: (x, y, r, tip, data) => this.hits.push({ x, y, r, tip, data }) };
      if (this.hooks.under) this.hooks.under(V);
      if (!this.hooks.labelsOff) this.drawLabels(V);
      if (this.hooks.over) this.hooks.over(V);
      if (this.ui) { const mpp = this.mode === '2d' ? this.mpp : this.cam.dist * 2 * Math.tan(Math.PI / 8) / h; const nice = [10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]; let m = nice[0]; for (const n of nice) if (n / mpp <= 110) m = n; this.ui.querySelector('.mv-scale-bar').style.width = (m / mpp) + 'px'; this.ui.querySelector('.mv-scale span').textContent = m >= 1000 ? (m / 1000) + ' km' : m + ' m'; }
    }
    drawLabels(V) {
      const g = V.g, z = V.zoom, sat = this.style === 'satellite'; const boxes = [];
      const place = (x, y, txt, font, col, halo, pri, dy) => { const p = V.toScreen(x, y, 5); if (!p) return; if (V.mode === '3d' && p[2] > this.cam.dist * 3.2) return; g.font = font; const tw = g.measureText(txt).width; const bx = p[0] - tw / 2, by = p[1] + (dy || 0) - 9; const box = [bx - 3, by - 3, bx + tw + 3, by + 16]; if (box[2] < 0 || box[0] > V.w || box[3] < 0 || box[1] > V.h) return; if (boxes.some(b => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]))) return; boxes.push(box); g.lineJoin = 'round'; g.lineWidth = 3.5; g.strokeStyle = halo; g.strokeText(txt, bx, by + 12); g.fillStyle = col; g.fillText(txt, bx, by + 12); };
      const txt = sat ? '#ffffff' : '#3c4043', halo = sat ? 'rgba(0,0,0,.75)' : 'rgba(255,255,255,.92)';
      const F = 'system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif';
      for (const s of WD.settlements) { const minz = { town: 0, village: 1.6, hamlet: 3 }[s.kind]; if (z < minz) continue; const p = V.toScreen(s.x, s.y); if (p && !sat && s.kind !== 'town') { g.fillStyle = '#5f6368'; g.beginPath(); g.arc(p[0], p[1], 2.5, 0, 7); g.fill(); } place(s.x, s.y, s.name, (s.kind === 'town' ? '600 14px ' : s.kind === 'village' ? '500 12.5px ' : '12px ') + F, txt, halo, 1, s.kind === 'town' ? 0 : -10); }
      if (z >= 2) for (const b of WD.bases) { const p = V.toScreen(b.x, b.y); if (p) { g.fillStyle = '#5b4fa0'; g.beginPath(); g.arc(p[0], p[1], 4, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); } place(b.x, b.y, b.name, '600 12px ' + F, sat ? '#e6e1ff' : '#4a3f8c', halo, 1, -13); }
      if (z >= 1.5) for (const p of WD.peaks) { const q = V.toScreen(p.x, p.y, 2); if (q) { g.fillStyle = sat ? '#fff' : '#6b5b45'; g.beginPath(); g.moveTo(q[0], q[1] - 5); g.lineTo(q[0] + 5, q[1] + 3); g.lineTo(q[0] - 5, q[1] + 3); g.fill(); } place(p.x, p.y, p.name + '  ' + p.e.toLocaleString('en') + ' m', 'italic 11.5px ' + F, sat ? '#fff' : '#6b5b45', halo, 2, 12); }
      if (z >= 3) { place(WD.lake.pts[0][0] * 0.5 + WD.lake.pts[32][0] * 0.5, WD.lake.pts[0][1] * 0.5 + WD.lake.pts[32][1] * 0.5, WD.lake.name, 'italic 12px ' + F, sat ? '#bfe3ff' : '#3f78b5', halo, 3); for (const r of WD.rivers) { const p = r.pts[Math.floor(r.pts.length * 0.37)]; place(p[0], p[1], r.name, 'italic 11.5px ' + F, sat ? '#bfe3ff' : '#3f78b5', halo, 3, 10); } }
      // road shields, spaced by screen distance
      for (const r of WD.roads) { if (!r.name) continue; const minz = r.cls === 'highway' ? 1.5 : r.cls === 'primary' ? 2.5 : 3.5; if (z < minz) continue; let acc = 130, prev = null;
        for (let i = 0; i < r.pts.length; i += 3) { const p = V.toScreen(r.pts[i][0], r.pts[i][1]); if (!p) { prev = null; continue; } if (prev) acc += Math.hypot(p[0] - prev[0], p[1] - prev[1]); prev = p; if (acc < 300) continue; if (V.mode === '3d' && p[2] > this.cam.dist * 2.2) continue;
          g.font = '600 10.5px ' + F; const tw = g.measureText(r.name).width + 8; const box = [p[0] - tw / 2, p[1] - 8, p[0] + tw / 2, p[1] + 8]; if (box[2] < 0 || box[0] > V.w || box[3] < 0 || box[1] > V.h) continue; if (boxes.some(b => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]))) continue; boxes.push(box); acc = 0;
          g.fillStyle = r.cls === 'highway' ? '#f2b33d' : '#ffffff'; g.strokeStyle = r.cls === 'highway' ? '#c98d1c' : '#9aa0a6'; g.lineWidth = 1; roundRect(g, box[0], box[1], tw, 16, 3); g.fill(); g.stroke(); g.fillStyle = '#202124'; g.fillText(r.name, box[0] + 4, p[1] + 4); } }
    }
    // ----- WebGL -----
    initGL() {
      if (this.gl) return true; const gl = this.cGL.getContext('webgl', { antialias: true }); if (!gl) return false; this.gl = gl;
      const vs = 'attribute vec3 p; attribute vec2 uv; uniform mat4 m; uniform vec3 eye; varying vec2 v; varying float d; void main(){ v=uv; d=distance(p,eye); gl_Position=m*vec4(p,1.0);}';
      const fs = 'precision mediump float; varying vec2 v; varying float d; uniform sampler2D t; uniform vec3 fog; uniform float fd; void main(){ vec4 c=texture2D(t,v); float f=clamp((d-fd*0.55)/(fd*1.6),0.0,0.7); gl_FragColor=vec4(mix(c.rgb,fog,f),1.0);}';
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
      const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr); this.prog = pr;
      this.loc = { p: gl.getAttribLocation(pr, 'p'), uv: gl.getAttribLocation(pr, 'uv'), m: gl.getUniformLocation(pr, 'm'), eye: gl.getUniformLocation(pr, 'eye'), t: gl.getUniformLocation(pr, 't'), fog: gl.getUniformLocation(pr, 'fog'), fd: gl.getUniformLocation(pr, 'fd') };
      this.far = this.makeMesh(0, 0, W, H, 240, 180, -6); this.near = null; this.texNearC = document.createElement('canvas'); this.texNearC.width = this.texNearC.height = 2048; this.texFarC = document.createElement('canvas'); this.texFarC.width = 1200; this.texFarC.height = 900;
      this.texNear = gl.createTexture(); this.texFar = gl.createTexture();
      return true;
    }
    makeMesh(x0, y0, x1, y1, nx, ny, dz) {
      const gl = this.gl; const V = new Float32Array((nx + 1) * (ny + 1) * 5); let k = 0;
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const x = x0 + (x1 - x0) * i / nx, y = y0 + (y1 - y0) * j / ny; V[k++] = x; V[k++] = (elev(x, y) + dz) * EXAG; V[k++] = -y; V[k++] = i / nx; V[k++] = 1 - j / ny; }
      const I = new Uint16Array(nx * ny * 6); k = 0; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1; I[k++] = a; I[k++] = c; I[k++] = b; I[k++] = b; I[k++] = c; I[k++] = d; }
      const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, V, gl.STATIC_DRAW); const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW);
      return { vb, ib, n: I.length, x0, y0, x1, y1 };
    }
    paintTex(canvas, x0, y0, x1, y1, z, final) { // compose tiles into a texture canvas; returns true when complete
      const g = canvas.getContext('2d'); const tmpp = mppOf(z), span = TS * tmpp; const sx = canvas.width / (x1 - x0), sy = canvas.height / (y1 - y0); let complete = true;
      g.fillStyle = this.style === 'satellite' ? '#3b3f38' : '#e5e3df'; if (!final) g.fillRect(0, 0, canvas.width, canvas.height);
      for (let i = Math.floor(x0 / span); i <= Math.floor(x1 / span); i++) for (let j = Math.floor(y0 / span); j <= Math.floor(y1 / span); j++) {
        if (i < 0 || j < 0 || i * span > W || j * span > H) continue; const t = getTile(this.style, z, i, j, Math.hypot((i + 0.5) * span - (x0 + x1) / 2, (j + 0.5) * span - (y0 + y1) / 2) / span * 50);
        const dx = (i * span - x0) * sx, dy = (y1 - (j + 1) * span) * sy;
        if (t) g.drawImage(t, dx, dy, span * sx + 0.5, span * sy + 0.5); else { complete = false; for (let up = 1; up <= 4; up++) { const pz = z - up; if (pz < 0) break; const f = Math.pow(2, up); const pi = Math.floor(i / f), pj = Math.floor(j / f); const pt = CACHE.get(tkey(this.style, pz, pi, pj)); if (pt) { const sub = TS / f; g.drawImage(pt, (i - pi * f) * sub, (f - 1 - (j - pj * f)) * sub, sub, sub, dx, dy, span * sx + 0.5, span * sy + 0.5); break; } } }
      }
      return complete;
    }
    upload(tex, canvas) { const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas); const pot = (canvas.width & (canvas.width - 1)) === 0 && (canvas.height & (canvas.height - 1)) === 0; if (pot) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); } else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
    drawGL(w, h) {
      const gl = this.gl; const c = this.cam;
      // near window
      const NW = c.dist < 6000 ? 6144 : c.dist < 14000 ? 12288 : 0; const nz = NW === 6144 ? 6 : 5;
      if (NW && (!this.near || this.near.W !== NW || Math.hypot(this.near.cx - c.tx, this.near.cy - c.ty) > NW * 0.22)) { if (this.near) { gl.deleteBuffer(this.near.vb); gl.deleteBuffer(this.near.ib); } const cx = clamp(c.tx, 0, W), cy = clamp(c.ty, 0, H); this.near = this.makeMesh(cx - NW / 2, cy - NW / 2, cx + NW / 2, cy + NW / 2, 200, 200, 0); this.near.W = NW; this.near.cx = cx; this.near.cy = cy; this.near.z = nz; this.texDirty = true; }
      if (!NW && this.near) { gl.deleteBuffer(this.near.vb); gl.deleteBuffer(this.near.ib); this.near = null; }
      const now = performance.now();
      if (this.farDirty || (this.farPending && now - (this.farT || 0) > 250)) { const done = this.paintTex(this.texFarC, 0, 0, W, H, 2); this.upload(this.texFar, this.texFarC); this.farDirty = false; this.farPending = !done; this.farT = now; }
      if (this.near && (this.texDirty || (this.nearPending && now - (this.nearT || 0) > 250))) { const n = this.near; const done = this.paintTex(this.texNearC, n.x0, n.y0, n.x1, n.y1, n.z); this.upload(this.texNear, this.texNearC); this.texDirty = false; this.nearPending = !done; this.nearT = now; }
      // camera
      const th = elev(c.tx, c.ty) * EXAG; const p = c.pitch * Math.PI / 180, b = c.bearing * Math.PI / 180;
      const eyeW = [c.tx - Math.sin(b) * Math.cos(p) * c.dist, c.ty - Math.cos(b) * Math.cos(p) * c.dist]; let eyeH = th + Math.sin(p) * c.dist; eyeH = Math.max(eyeH, elev(eyeW[0], eyeW[1]) * EXAG + 60);
      const eye = [eyeW[0], eyeH, -eyeW[1]]; const proj = M4.persp(Math.PI / 4, w / h, Math.max(5, c.dist * 0.02), c.dist * 8 + 80000); const view = M4.look(eye, [c.tx, th, -c.ty], [0, 1, 0]); this.mvp = M4.mul(proj, view);
      gl.viewport(0, 0, this.cGL.width, this.cGL.height); const fog = this.style === 'satellite' ? [0.70, 0.78, 0.86] : [0.84, 0.90, 0.96]; gl.clearColor(fog[0], fog[1], fog[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
      gl.useProgram(this.prog); gl.uniformMatrix4fv(this.loc.m, false, new Float32Array(this.mvp)); gl.uniform3fv(this.loc.eye, eye); gl.uniform3fv(this.loc.fog, fog); gl.uniform1f(this.loc.fd, c.dist * 3 + 8000); gl.uniform1i(this.loc.t, 0); gl.activeTexture(gl.TEXTURE0);
      const draw = (mesh, tex) => { gl.bindTexture(gl.TEXTURE_2D, tex); gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vb); gl.enableVertexAttribArray(this.loc.p); gl.vertexAttribPointer(this.loc.p, 3, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(this.loc.uv); gl.vertexAttribPointer(this.loc.uv, 2, gl.FLOAT, false, 20, 12); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.ib); gl.drawElements(gl.TRIANGLES, mesh.n, gl.UNSIGNED_SHORT, 0); };
      draw(this.far, this.texFar);
      if (this.near) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -2); draw(this.near, this.texNear); gl.disable(gl.POLYGON_OFFSET_FILL); }
      this.dirtyO = true; // overlays follow the camera
    }
  }
  function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  // tooltip
  let TIP = null; function showTip(t, x, y) { if (!TIP) { TIP = document.createElement('div'); TIP.className = 'mv-tip'; document.body.appendChild(TIP); } if (!t) { TIP.style.display = 'none'; return; } TIP.innerHTML = t; TIP.style.display = 'block'; const r = TIP.getBoundingClientRect(); TIP.style.left = Math.min(window.innerWidth - r.width - 8, x + 14) + 'px'; TIP.style.top = Math.min(window.innerHeight - r.height - 8, y + 14) + 'px'; }

  // global loop
  const VIEWS = new Set();
  // 7 ms of tile work leaves the rest of a 60 Hz frame for drawing the map and the convoys; 14 ms left about 2 ms and the
  // whole page stuttered whenever tiles were queued, which is every pan, zoom and change of map style.
  function loop() { pump(7); for (const v of VIEWS) { if (v.host.isConnected && v.host.offsetParent !== null) v.frame(); } requestAnimationFrame(loop); }
  function start() { requestAnimationFrame(loop); }
  function markAll() { for (const v of VIEWS) v.dirtyO = true; }

  return { init, start, MapView, elev, slopeAt, route, resample, SPEEDCLS, roundRect, markAll, world: () => WD, W, H, pump, views: VIEWS };
})();
// Simulation: convoy plans, motion of every tracked vehicle, picket and class lifecycles, scripted scenarios, alert rules.
// Everything here is synthetic. Speeds and timings are planning assumptions, not measured figures.
