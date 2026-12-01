// MOVCON UI layer: login, dashboards, playback speed, notifications, side panels, BD transport and picket drawing.
/* ======================================================================
   MOVCON UI layer
   Login (Movement Control / Brigade), Movement Control operations overview, brigade dashboards,
   playback speed, live notifications, route organisation (BD teams · safe points · pickets),
   interval picket placement and military vehicle sprites.
   The simulation engine (GEN, MAPENG, SIM) and the timeline are unchanged; this layer reads them.
   ====================================================================== */

/* ---------- military vehicle sprites (top-down, drawn on the map canvas) ---------- */
const MILV = (function () {
  const OL = { base: '#59642f', dark: '#363d1b', light: '#7f8b4c', cover: '#6e7849', glass: '#22303a', tank: '#8a945d' };
  const GR = { base: '#a3a8ad', dark: '#6f757b', light: '#c7cbcf', cover: '#b3b8bd', glass: '#5f6368', tank: '#bfc3c7' };
  const SPEC = {
    'S/D Cabin (EAP)': { k: 'cmd', w: 0.5, m: 5.4 }, 'S/D Cabin (team)': { k: 'cmd', w: 0.5, m: 5.4 },
    '5 Ton': { k: 'truck', w: 0.4, m: 8.5 }, '2½ Ton': { k: 'truck', w: 0.42, m: 7 }, 'Fuel tanker': { k: 'tanker', w: 0.4, m: 9 }, 'TCV (EAP)': { k: 'apc', w: 0.46, m: 7.5 }, 'MRAP': { k: 'mrap', w: 0.5, m: 7.4 }, 'HMT (civil)': { k: 'truck', w: 0.42, m: 9.5 },
    'Recovery vehicle': { k: 'recovery', w: 0.42, m: 9.5 }, 'Ambulance': { k: 'amb', w: 0.46, m: 6.2 }, 'Bomb disposal vehicle': { k: 'mrap', w: 0.5, m: 7.4 }
  };
  const NAMES = { 'HMT (civil)': 'HMT (civil, no military marking)', 'S/D Cabin (EAP)': 'S/D Cabin (EAP)', 'S/D Cabin (team)': 'S/D Cabin (team command)', '5 Ton': '5 Ton (soft skin)', '2½ Ton': '2½ Ton (soft skin)', 'Fuel tanker': 'Fuel tanker (soft skin)', 'TCV (EAP)': 'TCV (EAP)', 'MRAP': 'MRAP', 'Recovery vehicle': 'Recovery vehicle', 'Ambulance': 'Ambulance', 'Bomb disposal vehicle': 'BD vehicle (MRAP)' };
  function rr(g, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function poly(g, pts) { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); }
  function part(g, fill) { g.fillStyle = fill; g.stroke(); g.fill(); }
  function wheels(g, L, W, xs, ww) { g.fillStyle = '#15190f'; const wl = L * 0.12, wt = Math.max(1.5, L * (ww || 0.07)); for (const x of xs) { g.fillRect(x * L - wl / 2, -W / 2 - wt * 0.55, wl, wt); g.fillRect(x * L - wl / 2, W / 2 - wt * 0.45, wl, wt); } }
  function cab(g, L, W, C, x0, x1) { rr(g, x0 * L, -W * 0.46, (x1 - x0) * L, W * 0.92, L * 0.05); part(g, C.base); g.fillStyle = C.glass; g.fillRect((x1 - 0.075) * L, -W * 0.36, L * 0.045, W * 0.72); }
  function body(g, kind, L, W, C) {
    g.lineWidth = Math.max(1.2, L * 0.045); g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineJoin = 'round';
    if (kind === 'truck' || kind === 'tanker' || kind === 'recovery') {
      wheels(g, L, W, [0.36, -0.1, -0.31]); cab(g, L, W, C, 0.17, 0.5);
      if (kind === 'truck') { rr(g, -0.5 * L, -W / 2, 0.64 * L, W, L * 0.04); part(g, C.cover); g.strokeStyle = C.dark; g.lineWidth = Math.max(0.8, L * 0.02); for (let i = 1; i < 5; i++) { const x = (-0.5 + 0.64 * i / 5) * L; g.beginPath(); g.moveTo(x, -W * 0.44); g.lineTo(x, W * 0.44); g.stroke(); } }
      if (kind === 'tanker') { rr(g, -0.5 * L, -W * 0.47, 0.64 * L, W * 0.94, W * 0.45); part(g, C.tank); g.strokeStyle = C.dark; g.lineWidth = Math.max(0.8, L * 0.025); for (const f of [-0.32, -0.08]) { g.beginPath(); g.moveTo(f * L, -W * 0.45); g.lineTo(f * L, W * 0.45); g.stroke(); } g.fillStyle = C.dark; g.beginPath(); g.arc(-0.2 * L, 0, W * 0.13, 0, 7); g.fill(); }
      if (kind === 'recovery') { rr(g, -0.5 * L, -W * 0.45, 0.64 * L, W * 0.9, L * 0.04); part(g, C.base); g.strokeStyle = C.dark; g.lineWidth = Math.max(1.5, W * 0.24); g.lineCap = 'round'; g.beginPath(); g.moveTo(0.06 * L, 0); g.lineTo(-0.6 * L, 0); g.stroke(); g.fillStyle = '#f9ab00'; g.beginPath(); g.arc(-0.62 * L, 0, Math.max(1.5, W * 0.15), 0, 7); g.fill(); }
    } else if (kind === 'apc') {
      wheels(g, L, W, [0.3, 0.1, -0.12, -0.33]); poly(g, [[0.5 * L, -W * 0.28], [0.3 * L, -W / 2], [-0.5 * L, -W / 2], [-0.5 * L, W / 2], [0.3 * L, W / 2], [0.5 * L, W * 0.28]]); part(g, C.base);
      g.fillStyle = C.dark; g.beginPath(); g.arc(-0.02 * L, 0, W * 0.2, 0, 7); g.fill(); g.fillRect(-0.36 * L, -W * 0.16, L * 0.14, W * 0.32); g.fillStyle = C.glass; g.fillRect(0.3 * L, -W * 0.22, L * 0.05, W * 0.44);
    } else if (kind === 'amb') {
      wheels(g, L, W, [0.3, -0.28]); cab(g, L, W, C, 0.2, 0.5); rr(g, -0.5 * L, -W / 2, 0.68 * L, W, L * 0.05); part(g, '#e8ebe3');
      g.fillStyle = '#d93025'; const cx = -0.16 * L, s = W * 0.56, t = W * 0.18; g.fillRect(cx - s / 2, -t / 2, s, t); g.fillRect(cx - t / 2, -s / 2, t, s);
    } else if (kind === 'mrap') {
      wheels(g, L, W, [0.24, -0.28], 0.08); poly(g, [[0.44 * L, -W * 0.3], [0.3 * L, -W / 2], [-0.5 * L, -W / 2], [-0.5 * L, W / 2], [0.3 * L, W / 2], [0.44 * L, W * 0.3]]); part(g, C.base);
      g.fillStyle = C.glass; g.fillRect(0.26 * L, -W * 0.3, L * 0.06, W * 0.6); g.fillStyle = C.dark; g.beginPath(); g.arc(-0.12 * L, 0, W * 0.17, 0, 7); g.fill();
      g.fillStyle = '#e8710a'; g.fillRect(-0.5 * L, -W * 0.5, L * 0.08, W);
      g.strokeStyle = '#1b1f17'; g.lineWidth = Math.max(1, L * 0.025); g.beginPath(); g.moveTo(0.44 * L, -W * 0.22); g.lineTo(0.6 * L, -W * 0.22); g.moveTo(0.44 * L, W * 0.22); g.lineTo(0.6 * L, W * 0.22); g.stroke();
      g.fillStyle = '#2a2e24'; rr(g, 0.58 * L, -W * 0.58, L * 0.08, W * 1.16, L * 0.03); g.fill();
    } else {
      wheels(g, L, W, [0.3, -0.3]); rr(g, -L / 2, -W / 2, L, W, L * 0.12); part(g, C.base);
      g.fillStyle = C.dark; rr(g, -0.12 * L, -W * 0.4, 0.34 * L, W * 0.8, L * 0.06); g.fill(); g.fillStyle = C.glass; g.fillRect(0.2 * L, -W * 0.36, L * 0.06, W * 0.72);
      g.strokeStyle = C.dark; g.lineWidth = Math.max(0.8, L * 0.02); g.strokeRect(-0.45 * L, -W * 0.36, 0.28 * L, W * 0.72);
      g.fillStyle = '#f3f5f1'; g.beginPath(); g.arc(-0.36 * L, -W * 0.3, Math.max(1, L * 0.03), 0, 7); g.fill();
    }
  }
  function draw(g, x, y, ang, type, o) {
    o = o || {}; const sp = SPEC[type] || SPEC['5 Ton']; const L = o.len || 22; const W = L * sp.w; const C = o.stale ? GR : OL;
    g.save(); g.translate(x, y);
    if (o.det) { g.fillStyle = 'rgba(249,171,0,.35)'; g.beginPath(); g.arc(0, 0, L * 0.72, 0, 7); g.fill(); }
    if (o.ring) { g.fillStyle = o.ring + '33'; g.strokeStyle = o.ring; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, L * 0.66, 0, 7); g.fill(); g.stroke(); }
    if (o.role) { g.strokeStyle = '#e2c46f'; g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, L * 0.64, 0, 7); g.stroke(); }
    g.rotate(-ang); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 3; g.shadowOffsetY = 1;
    body(g, sp.k, L, W, C);
    g.restore();
    if (o.jam) { const jx = x - L * 0.5, jy = y + L * 0.45, r = Math.max(5, L * 0.17); g.save(); g.fillStyle = '#1a4fa0'; g.strokeStyle = '#fff'; g.lineWidth = 1.2; g.beginPath(); g.arc(jx, jy, r, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#fff'; g.font = '700 ' + Math.round(r * 1.2) + 'px IBM Plex Mono,monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(o.jam === 'MP-300' ? 'M' : 'J', jx, jy + 0.5); g.restore(); }
    if (o.role) { const bx = x + L * 0.5, by = y - L * 0.5, r = Math.max(6, L * 0.2); g.save(); g.fillStyle = '#1d2a22'; g.strokeStyle = '#e2c46f'; g.lineWidth = 1.5; g.beginPath(); g.arc(bx, by, r, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#e2c46f'; g.font = '700 ' + Math.round(r * 1.25) + 'px IBM Plex Mono,monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(o.role), bx, by + 0.5); g.restore(); }
  }
  function lenFor(V, x, y, big) { const ppm = V.pxPerM ? V.pxPerM(x, y) : 0.05; return Math.max(big ? 32 : 27, Math.min(big ? 90 : 78, 8 * ppm * 2.6)); }
  function screenAng(V, q) { if (V.mode !== '3d') return q.h; const a = V.toScreen(q.x, q.y, 3), b = V.toScreen(q.x + Math.cos(q.h) * 30, q.y + Math.sin(q.h) * 30, 3); return a && b ? Math.atan2(-(b[1] - a[1]), b[0] - a[0]) : q.h; }
  function label(g, x, y, text, col) { g.save(); g.font = '700 10px IBM Plex Mono,monospace'; const w = g.measureText(text).width + 10; g.fillStyle = col; g.strokeStyle = '#fff'; g.lineWidth = 1.5; MAPENG.roundRect(g, x - w / 2, y - 8, w, 15, 4); g.fill(); g.stroke(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText(text, x, y + 3.5); g.restore(); }
  const cache = {};
  function icon(type, w, h) { const key = type + '|' + w; if (cache[key]) return cache[key]; const c = document.createElement('canvas'); const d = 2; h = h || Math.round(w * 0.55); c.width = w * d; c.height = h * d; const g = c.getContext('2d'); g.scale(d, d); const sp = SPEC[type] || SPEC['5 Ton']; const L = Math.min(w * 0.78, h / (sp.w * 1.15)); draw(g, w / 2 - L * 0.03, h / 2, 0, type, { len: L }); return cache[key] = c.toDataURL(); }
  function img(type, w) { return '<img src="' + icon(type, w) + '" alt="" title="' + esc(NAMES[type] || type) + '">'; }
  return { draw, lenFor, screenAng, label, icon, img, name: t => NAMES[t] || t, SPEC };
})();

/* ---------- small icons for the UI ---------- */
const UI = {
  team: '<svg viewBox="0 0 20 20"><path d="M10 2l7 3v5c0 4-3 7-7 8-4-1-7-4-7-8V5z" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M7 10l2 2 4-4" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  picket: '<svg viewBox="0 0 20 20"><path d="M10 3l7 13H3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="10" cy="12" r="1.6" fill="currentColor"/></svg>',
  convoy: '<svg viewBox="0 0 20 20"><path d="M2 6h10v7H2zM12 9h3.5l2.5 2.5V13h-6z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="5.5" cy="14.5" r="1.6" fill="currentColor"/><circle cx="14.5" cy="14.5" r="1.6" fill="currentColor"/></svg>',
  brigade: '<svg viewBox="0 0 20 20"><path d="M4 18V2M4 3h11l-2.5 3.5L15 10H4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  alert: '<svg viewBox="0 0 20 20"><path d="M10 2.5l8 14H2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M10 8v4" stroke="currentColor" stroke-width="2"/><circle cx="10" cy="14.4" r="1.1" fill="currentColor"/></svg>',
  ok: '<svg viewBox="0 0 20 20"><path d="M4 10.5l4 4 8-9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  gps: '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="3" fill="currentColor"/><circle cx="10" cy="10" r="7" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>',
  shield: c => '<svg viewBox="0 0 18 20"><path d="M9 1l7.5 3v5.5c0 4.6-3.2 8-7.5 9.5C4.7 17.5 1.5 14.1 1.5 9.5V4z" fill="' + (c || '#25432f') + '" stroke="#fff" stroke-width="1.3"/><path d="M5.5 10l2.5 2.5L12.5 7.5" fill="none" stroke="#fff" stroke-width="1.8"/></svg>',
  plus: '<svg viewBox="0 0 16 16"><path d="M8 2v12M2 8h12" stroke="currentColor" stroke-width="2"/></svg>',
  info: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 7v4.5" stroke="currentColor" stroke-width="1.7"/><circle cx="8" cy="4.8" r="1" fill="currentColor"/></svg>',
  sec: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8 20h8M12 16v4M6 12l3-3 3 2 4-4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
  bde: '<svg viewBox="0 0 24 24"><path d="M12 2.5l8 3.2v6c0 5-3.4 8.6-8 9.8-4.6-1.2-8-4.8-8-9.8v-6z" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8 13l4-6 4 6M9.6 11h4.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>'
};
const EMBLEM = document.querySelector('#top .emb') ? document.querySelector('#top .emb').innerHTML : '';

/* ---------- performance: eventsOf is called many times per frame with the same arguments ---------- */
eventsOf = (function (orig) { const cache = {}; return function (pid, now) { const T = TLof(pid); const key = now + '|' + S.live.events.length; const c = cache[pid]; if (c && c.T === T && c.key === key) return c.v; const v = orig(pid, now); cache[pid] = { T, key, v }; return v; }; })(eventsOf);

/* ---------- playback: speed, operation window, 1× ≈ 17 real minutes per convoy ---------- */
const SPEEDS = [1, 2, 3, 5, 10, 25]; const TARGET_MIN = 17;
S.speed = 1;
function opWindow(pid) {
  const T = TLof(pid); if (!T) return { a: SIM.DAY0, b: SIM.DAY1 }; if (T._win) return T._win;
  let mx = T.t0; for (const e of T.events) if (e.t > mx) mx = e.t; for (const k in T.steps) for (const s of T.steps[k]) if (s.t > mx) mx = s.t;
  return T._win = { a: Math.max(SIM.DAY0, Math.floor(T.t0 - 6)), b: Math.min(SIM.DAY1, Math.ceil(mx + 4)) };
}
function rate1x(pid) { const w = opWindow(pid); return (w.b - w.a) / (TARGET_MIN * 60); }
function realLeft(pid) { const w = opWindow(pid); return Math.max(0, (w.b - tOf(pid)) / (rate1x(pid) * S.speed)); }
function fmtDur(sec) { sec = Math.round(sec); if (sec < 60) return sec + ' s'; const m = Math.floor(sec / 60), s = sec % 60; return m + ' min' + (s ? ' ' + String(s).padStart(2, '0') + ' s' : ''); }
function progressOf(pid) { const w = opWindow(pid); return clamp((tOf(pid) - w.a) / (w.b - w.a), 0, 1); }
function isDone(pid) { return tOf(pid) >= opWindow(pid).b - 1e-6; }

/* ---------- auth (demo accounts) ---------- */
const AUTH = { role: null, bid: null };
const DEMO_PASS = 'demo123';
const SEC_USER = 'movcon';
function saveAuth() { try { sessionStorage.setItem('movcon.auth', JSON.stringify(AUTH)); } catch (e) { } }
function loadAuth() { try { const a = JSON.parse(sessionStorage.getItem('movcon.auth') || 'null'); if (a && (a.role === 'sec' || (a.role === 'bde' && SIM.BRIGADES.some(b => b.id === a.bid)))) { AUTH.role = a.role; AUTH.bid = a.bid || null; } } catch (e) { } }
const BDE = id => SIM.BRIGADES.find(b => b.id === id);
const canSee = P => AUTH.role === 'sec' || (AUTH.role === 'bde' && P.brigade.id === AUTH.bid);
const myPlans = () => S.plans.filter(canSee);
const homeHash = () => AUTH.role === 'sec' ? '#/' : AUTH.role === 'bde' ? '#/bde/' + AUTH.bid : '#/login';
const convoyHash = P => AUTH.role === 'bde' ? '#/brigade/' + P.id : '#/convoy/' + P.id;
function signIn(role, bid) { AUTH.role = role; AUTH.bid = role === 'bde' ? bid : null; saveAuth(); NOTE.items.forEach(n => n.read = true); NOTE.unread = 0; NOTE.q = []; $('#toasts').innerHTML = ''; go(homeHash()); setTimeout(() => showToast('✓ Signed in as ' + esc(role === 'sec' ? 'Movement Control' : BDE(bid).name) + '. Press <b>Play</b> to start the operation.'), 300); }
function signOut() { for (const P of S.plans) clk(P.id).playing = false; AUTH.role = null; AUTH.bid = null; saveAuth(); $('#drawer').classList.remove('on'); $('#toasts').innerHTML = ''; NOTE.q = []; go('#/login'); }

/* ---------- safe points: pickets that sit close together on one BD team's stretch form a safe point ---------- */
function nearPlace(x, y, maxD) { const W = MAPENG.world(); let best = null, bd = maxD || 3500; for (const s of W.settlements.concat(W.bases)) { const d = Math.hypot(s.x - x, s.y - y); if (d < bd) { bd = d; best = s; } } return best ? best.name : null; }
function groupSafePoints(route, S_, list) { // list: [{s, unit, ...}] sorted by s
  const out = []; let cur = null;
  for (const pk of list) { if (!cur || cur.unit !== pk.unit || pk.s - cur.a > 1200 || pk.s - cur.b > 700) { cur = { unit: pk.unit, a: pk.s, b: pk.s, pickets: [] }; out.push(cur); } cur.b = pk.s; cur.pickets.push(pk); }
  out.forEach((sp, i) => { sp.s = (sp.a + sp.b) / 2; const p = SIM.atS(route, S_, sp.s); sp.x = p.x; sp.y = p.y; sp.id = 'SP-' + (i + 1); const nm = nearPlace(p.x, p.y, 3500); sp.name = nm || 'km ' + km(sp.s); sp.label = sp.id + ' ' + sp.name; });
  return out;
}
function planSafePoints(P) {
  const sig = P.pickets.length + ':' + P.units.map(u => u.a + '-' + u.b).join(',') + ':' + P.pickets.map(p => p.unit).join(','); if (P._sp && P._spSig === sig) return P._sp;
  const list = P.pickets.map(pk => ({ s: pk.s, unit: pk.unit, pk })); const sps = groupSafePoints(P.route, P.S, list);
  P._spOf = {}; for (const sp of sps) for (const x of sp.pickets) P._spOf[x.pk.id] = sp; P._sp = sps; P._spSig = sig; return sps;
}
const spOf = (P, pk) => { planSafePoints(P); return P._spOf[pk.id]; };

/* route organisation: a schematic of the route plus who is responsible for what */
function routeOrgHTML(o) {
  const L = o.L || 1; const pc = s => clamp(s / L * 100, 0, 100);
  let lane = '<div class="rlane"><div class="road">' + o.units.map(u => '<i style="width:' + ((u.b - u.a) / L * 100) + '%;background:' + u.col + (u.cleared != null ? ';background:linear-gradient(90deg,' + u.col + ' ' + u.cleared + '%,' + u.col + '66 ' + u.cleared + '%)' : '') + '" title="' + esc(u.name + ' · km ' + km(u.a) + '–' + km(u.b)) + '">' + ((u.b - u.a) / L > 0.09 ? esc(u.short) : '') + '</i>').join('') + '</div>';
  lane += '<div class="end" style="left:0">A</div><div class="end" style="left:100%">B</div><div class="endl" style="left:-6px">A · ' + esc(o.from) + '</div><div class="endl" style="right:-6px">' + esc(o.to) + ' · B</div>';
  for (const c of o.cps) lane += '<div class="cp" style="left:' + pc(c.s) + '%" title="' + esc(c.id + ' ' + c.name) + '"></div>';
  const every = Math.max(1, Math.ceil(o.sps.length / 9));
  o.sps.forEach((sp, i) => { lane += '<div class="sp" style="left:' + pc(sp.s) + '%" title="' + esc(sp.label + ' — ' + sp.pickets.length + ' picket(s): ' + sp.pickets.map(p => p.name).join(', ')) + '">' + UI.shield(sp.col || '#25432f') + '</div>'; if (i % every === 0) lane += '<div class="rt" style="left:' + pc(sp.s) + '%">' + esc(sp.id.replace('SP-', 'SP')) + (sp.pickets.length > 1 ? '·' + sp.pickets.length + '▲' : '') + '</div>'; });
  if (o.convoyS != null) lane += '<div class="cv" style="left:' + pc(o.convoyS) + '%" title="Convoy"></div>';
  lane += '</div>';
  let h = '<div class="rorg">' + lane + '<div class="rorg-key"><span>' + UI.shield() + 'Safe point (SP) · ·3▲ = 3 pickets there</span><span><i style="display:inline-block;width:3px;height:14px;background:var(--navy);border-radius:2px"></i>Checkpoint (CP)</span><span><i style="display:inline-block;width:18px;height:6px;border-radius:3px;background:#7e57c2"></i>BD team clearance area (bright = cleared)</span></div>';
  // responsibility cards
  if (o.part === 'lane') return h + '</div>';
  if (o.part === 'matrix') h = '<div class="rorg">';
  if (o.part !== 'matrix') for (const u of o.units) {
    const mine = o.sps.filter(sp => sp.uidx === u.idx); const npk = mine.reduce((a, sp) => a + sp.pickets.length, 0); const ppl = mine.reduce((a, sp) => a + sp.pickets.reduce((b, p) => b + (p.n || 0), 0), 0);
    const upto = mine.length ? mine[mine.length - 1] : null; const startTxt = u.a < 1 ? esc(o.from) : 'km ' + km(u.a); const endTxt = u.b >= L - 1 ? esc(o.to) : 'km ' + km(u.b);
    h += '<div class="resp" style="--c:' + u.col + '"><div class="rh"><span class="sw" style="width:10px;height:10px;border-radius:3px;background:' + u.col + '"></span><b>' + esc(u.name) + '</b><span class="small muted">' + esc(u.cdr) + '</span>' + (u.status ? '<span class="pill ' + (u.statusCol || 'grey') + '">' + esc(u.status) + '</span>' : '') + '</div>'
      + '<div class="rk">Clears the route from <b>' + startTxt + '</b> to <b>' + endTxt + '</b> (' + km(u.b - u.a) + ' km)' + (upto ? ', making it safe up to and around <b>' + esc(upto.label) + '</b>' : '') + '.</div>'
      + '<div class="rm">' + (u.people ? u.people + ' personnel · ' : '') + (u.veh ? u.veh + ' vehicles · ' : '') + (npk ? 'drops off ' + npk + ' picket' + (npk > 1 ? 's' : '') + ' (' + ppl + ' people) at ' + mine.length + ' safe point' + (mine.length > 1 ? 's' : '') : 'no pickets in this area') + (u.cleared != null ? ' · cleared ' + u.cleared + '%' : '') + '</div>'
      + (mine.length ? '<div class="rsp">' + mine.slice(0, 24).map(sp => '<span class="spchip" title="km ' + km(sp.a) + '–' + km(sp.b) + '">' + UI.shield(u.col) + '<b>' + esc(sp.id) + '</b> ' + esc(sp.name) + ' · ' + (sp.pickets.length > 3 ? sp.pickets.length + ' pickets (' + esc(sp.pickets[0].name) + '–' + esc(sp.pickets[sp.pickets.length - 1].name.replace('Picket ', '')) + ')' : sp.pickets.map(p => esc(p.name)).join(', ')) + '</span>').join('') + (mine.length > 24 ? '<span class="spchip">+' + (mine.length - 24) + ' more</span>' : '') + '</div>' : '') + '</div>';
  }
  // matrix
  if (o.sps.length) {
    h += '<details class="spt-wrap"' + (o.openMatrix ? ' open' : '') + '><summary class="linkbtn">Safe point and picket table (' + o.sps.length + ' safe points, ' + o.sps.reduce((a, s) => a + s.pickets.length, 0) + ' pickets)</summary><table class="t spt"><tr><th>Safe point</th><th>Km</th><th>Cleared by</th><th>Pickets at this safe point</th></tr>' + o.sps.map(sp => '<tr><td><b>' + esc(sp.id) + '</b><div class="tiny muted">' + esc(sp.name) + '</div></td><td class="num">' + km(sp.a) + (sp.b - sp.a > 50 ? '–' + km(sp.b) : '') + '</td><td><span style="color:' + sp.col + ';font-weight:700">■</span> ' + esc(sp.unitName) + '</td><td><div class="pkn">' + sp.pickets.map(p => '<span class="pkc ' + (p.col || 'grey') + '" title="' + esc(p.name + ' · ' + (p.n || 0) + ' people' + (p.status ? ' · ' + p.status : '')) + '"><i></i>' + esc(p.name.replace('Picket ', 'P')) + ' · ' + (p.n || 0) + '</span>').join('') + '</div></td></tr>').join('') + '</table></details>';
  }
  return h + '</div>';
}
function planOrgData(P, now) {
  const sps = planSafePoints(P); const live = now != null && TLof(P.id);
  const units = P.units.map((u, i) => { const k = live ? stepOf(P.id, u.id, now) : 0; const cu = live ? clearedUpTo(P, u, now) : null; return { idx: i, id: u.id, name: u.name, short: u.name.replace('BD Team ', 'BD-'), col: UCOL[i % UCOL.length], a: u.a, b: u.b, cdr: u.cdr + ' (cdr) · ' + mStr(u.team.cdr2) + ' (2nd)', people: u.strength, veh: u.team.vehicles.length, status: live ? U_STEPS[k] : null, statusCol: k === 0 ? 'grey' : k >= 6 ? 'grey' : k >= 3 ? 'green' : 'navy', cleared: live ? Math.round((cu - u.a) / Math.max(1, u.b - u.a) * 100) : null }; });
  const sp2 = sps.map(sp => { const ui = P.units.findIndex(u => u.id === sp.unit); return Object.assign({}, sp, { uidx: ui, col: UCOL[ui % UCOL.length], unitName: P.units[ui] ? P.units[ui].name : '', pickets: sp.pickets.map(x => { const st = live ? picketStatus(P, x.pk, now) : null; return { name: x.pk.name, n: x.pk.members.length, status: st ? st.label : null, col: st ? st.col : 'grey' }; }) }); });
  return { L: P.L, from: P.from, to: P.to, units, sps: sp2, cps: P.checkpoints, convoyS: live && cstate(P, now).departed ? cstate(P, now).sL : null };
}

/* ---------- notifications: every team, picket, convoy and brigade update while the clock runs ---------- */
const NOTE = { seen: {}, liveSeen: new WeakSet(), items: [], unread: 0, q: [], last: 0, filter: 'all', seq: 1, sig: '' };
let STEPUSED = new Set();
function stepKOf(P, e) { const T = TLof(P.id); for (const s of (T.steps[e.ent] || []).concat(S.live.steps[P.id + ':' + e.ent] || [])) if (Math.abs(s.t - e.t) < 1e-6) { const key = P.id + '|' + e.ent + '|' + s.t + '|' + s.k; if (STEPUSED.has(key)) continue; STEPUSED.add(key); return s.k; } return null; }
function classify(P, e) {
  const B = P.brigade.name; const u = P.units.find(x => x.id === e.ent); const pk = P.pickets.find(x => x.id === e.ent); const via = e.via && e.via !== e.by ? e.via : null;
  const chain = (...a) => a.filter(Boolean);
  const n = { plan: P.id, bid: P.brigade.id, t: e.t, cat: 'brigade', sev: 'info', prio: 1, title: evText(e), body: '', chain: chain(e.by, 'Movement Control'), x: e.x, y: e.y };
  const manual = e.via === 'phone call' || (e.kind === 'update' && e.by === B && S.live.events.includes(e));
  const viaTxt = e.via === 'phone call' ? null : via; const bTxt = e.via === 'phone call' ? B + ' (by phone)' : B;
  if (e.kind === 'update' && (u || pk)) {
    const k = stepKOf(P, e);
    if (u && k != null) { const T = ['', u.name + ' deployed', u.name + ' started clearing its area', u.name + ' completed its assigned area', u.name + ': all pickets placed', u.name + ' moving back to base', u.name + ' back at ' + P.brigade.base];
      const B2 = ['', 'Left ' + P.brigade.base + ' for km ' + km(u.a) + '–' + km(u.b) + ' of ' + P.name + '.', 'Route clearance under way on km ' + km(u.a) + ' → ' + km(u.b) + '.', 'Route cleared from km ' + km(u.a) + ' to ' + km(u.b) + '. Pickets for this area are going up.', 'Every picket of this area is on its safe point.', 'Area handed over to the pickets.', 'Team and vehicles accounted for.'];
      if (TLof(P.id).bdx) { T[2] = u.name + ' dropped off — clearing started'; T[5] = u.name + ' picked up by the BD transport'; B2[1] = 'Left ' + P.brigade.base + ' in the BD transport with the other teams.'; B2[2] = 'Dropped at km ' + km(u.a) + '; clearing on foot towards km ' + km(u.b) + '.'; B2[5] = 'Heading back to base. Its pickets stay in position.'; }
      return Object.assign(n, { cat: 'team', title: (manual ? B + ' update: ' : '') + T[k], body: B2[k] + ' · ' + P.name, prio: manual ? 3 : k === 2 || k === 3 ? 3 : k === 5 ? 1 : 2, sev: k === 3 ? 'good' : 'info', chain: manual ? chain(viaTxt, bTxt, 'Movement Control') : chain(via || u.name, B, 'Movement Control') }); }
    if (pk && k != null) { const sp = spOf(P, pk); const where = sp ? sp.label : 'km ' + km(pk.s); const who = pk.name + ' (' + pkWho(pk) + ')'; const T = ['', who + ' moving out with ' + u0name(P, pk), who + ' dropped off — walking up to the post', who + ' in position at ' + where, who + ' withdrawing', who + ' back and counted'];
      return Object.assign(n, { cat: 'picket', title: (manual ? B + ' updated picket deployment: ' : '') + T[k], body: (k === 3 ? 'Watching km ' + km(pk.watchA) + '–' + km(pk.watchB) + ' · ' : '') + 'dropped by ' + u0name(P, pk) + ' at km ' + km(pk.s) + ' · ' + P.name, prio: manual ? 3 : k === 3 ? 2 : 1, sev: k === 3 ? 'good' : 'info', chain: manual ? chain(viaTxt, bTxt, 'Movement Control') : chain(via || pk.name, B, 'Movement Control'), x: pk.x, y: pk.y }); }
    return Object.assign(n, { cat: pk ? 'picket' : 'team', title: evText(e), body: P.name, prio: 1, chain: chain(via, B, 'Movement Control') });
  }
  switch (e.kind) {
    case 'progress': return Object.assign(n, { cat: 'team', title: evText(e).replace(/^:\s*/, ''), body: P.name, prio: 0, chain: chain(via, B, 'Movement Control') });
    case 'routine': return Object.assign(n, { cat: 'picket', title: evText(e), body: P.name, prio: 0, chain: chain(via, B, 'Movement Control') });
    case 'release': return Object.assign(n, { cat: 'convoy', title: P.name + ' released from ' + P.brigade.base, body: 'Route cleared and pickets in position. Departure ordered by ' + B + '.', prio: 3, sev: 'good', chain: chain(B, P.name, 'Movement Control') });
    case 'cancel': return Object.assign(n, { cat: 'convoy', title: P.name + ' CANCELLED', body: evText(e), prio: 4, sev: 'red', chain: chain(B, P.name, 'Movement Control') });
    case 'toConvoy': return Object.assign(n, { cat: 'brigade', title: B + ' → ' + P.name, body: evText(e).replace(/^To the convoy:\s*/, ''), prio: 2, chain: chain(B, P.name) });
    case 'convoy': return Object.assign(n, { cat: 'convoy', title: B + ' received a status update from ' + P.name, body: e.by.replace(/ \(.*\)/, '') + ': ' + e.text, prio: 2, chain: chain(P.name, B, 'Movement Control') });
    case 'gps': { const t = e.text; let title = t.replace(' (vehicle GPS)', ''), prio = 1, sev = 'info';
      if (e.cp) { const cp = P.checkpoints.find(c => c.id === e.cp); title = P.name + ' reached ' + (cp ? cp.id + ' ' + cp.name : 'the next checkpoint'); prio = 3; }
      else if (/ left /.test(t)) { title = P.name + ' departed ' + P.from; prio = 3; }
      else if (/arrived at/.test(t)) { title = P.name + ' arrived at ' + P.to; prio = 3; sev = 'good'; }
      else if (/back at/.test(t)) { title = P.name + ' back at ' + P.from; prio = 3; }
      else if (e.pk) { const pkk = P.pickets.find(x => x.id === e.pk); const sp = pkk && spOf(P, pkk); title = P.name + ' passed ' + (pkk ? pkk.name : 'a picket') + (sp ? ' at ' + sp.label : ''); prio = 1; }
      else if (/received again/.test(t)) prio = 2;
      return Object.assign(n, { cat: 'convoy', title, body: e.cp || / left |arrived|back at/.test(t) ? 'Vehicle GPS · ' + P.brigade.name : 'Vehicle GPS', prio, sev, chain: chain('Vehicle GPS', B, 'Movement Control') }); }
    case 'report': return Object.assign(n, { cat: e.level === 'picket' ? 'picket' : e.level === 'convoy' ? 'convoy' : e.level === 'unit' ? 'team' : 'brigade', title: 'Report from ' + (e.by || '').replace(/ \(.*\)/, ''), body: evText(e), prio: e.sev === 'info' ? 2 : 0, chain: chain(e.by.replace(/ \(.*\)/, ''), B, 'Movement Control') });
    case 'field': return Object.assign(n, { cat: 'team', title: e.by + ' reported to ' + B, body: evText(e).replace(' (sent to the brigade)', '') + ' — waiting for the brigade to confirm.', prio: 3, sev: 'amber', chain: chain(e.by, B) });
    case 'brigade': return Object.assign(n, { cat: 'brigade', title: B + ' → Movement Control', body: evText(e).replace(/^To Movement Control:\s*/, ''), prio: 3, chain: chain(B, 'Movement Control') });
    case 'route': return Object.assign(n, { cat: 'team', title: B + ' updated the route condition', body: evText(e), prio: 2, chain: chain(B, 'Movement Control') });
    case 'edit': return Object.assign(n, { cat: 'brigade', title: B + ' updated the plan', body: evText(e).replace(/^Updated by the brigade:\s*/, ''), prio: 1, chain: chain(B, 'Movement Control') });
    default: return Object.assign(n, { body: P.name, prio: e.kind === 'live' ? 2 : 1 });
  }
}
function alertNote(P, a) { return { plan: P.id, bid: P.brigade.id, t: a.t, cat: 'alert', sev: a.sev === 'red' ? 'red' : a.sev === 'amber' ? 'amber' : 'info', prio: a.sev === 'red' ? 4 : a.sev === 'amber' ? 3 : 1, title: (a.sev === 'red' ? 'ALERT · ' : a.sev === 'amber' ? 'Watch · ' : '') + a.title, body: (a.body || '').slice(0, 180), chain: [isReportLevel(a) ? (a.by || '').replace(/ \(.*\)/, '') : a.src, P.brigade.name, 'Movement Control'], x: a.x, y: a.y, alert: a.id }; }
function pushNote(n, quiet) { n.id = 'N' + (NOTE.seq++); n.read = false; NOTE.items.push(n); if (NOTE.items.length > 600) NOTE.items.splice(0, NOTE.items.length - 600); const vis = AUTH.role && S.plans.some(P => P.id === n.plan && canSee(P)); if (vis && n.prio >= 1) NOTE.unread++; if (vis && !quiet && n.prio >= 2) NOTE.q.push(n); }
function collectNotes(P, a, b, quiet) {
  const T = TLof(P.id); const list = [];
  for (const e of T.events) if (e.t > a && e.t <= b) list.push(e);
  for (const e of S.live.events) if (e.plan === P.id && !NOTE.liveSeen.has(e) && e.t <= b) { NOTE.liveSeen.add(e); list.push(e); }
  list.sort((x, y) => x.t - y.t); STEPUSED = new Set();
  const allClear = t => P.units.every(u => stepOf(P.id, u.id, t) >= 3); const allPk = t => P.pickets.length && P.pickets.every(pk => stepOf(P.id, pk.id, t) >= 3);
  for (const e of list) { if (e.kind === 'report' && e.sev !== 'info') continue; pushNote(classify(P, e), quiet); }
  for (const al of T.alerts) if (al.t > a && al.t <= b) pushNote(alertNote(P, al), quiet);
  for (const al of S.live.alerts.concat(Object.values(S.liveAlerts))) if (al.plan === P.id && !NOTE.liveSeen.has(al) && al.t <= b) { NOTE.liveSeen.add(al); pushNote(alertNote(P, al), quiet); }
  if (!allClear(a) && allClear(b)) pushNote({ plan: P.id, bid: P.brigade.id, t: b, cat: 'team', sev: 'good', prio: 3, title: 'Route clearance complete · ' + P.name, body: 'All ' + P.units.length + ' BD team areas are cleared, ' + km(P.L) + ' km from ' + P.from + ' to ' + P.to + '.', chain: [P.brigade.name, 'Movement Control'] }, quiet);
  if (!allPk(a) && allPk(b)) pushNote({ plan: P.id, bid: P.brigade.id, t: b, cat: 'picket', sev: 'good', prio: 3, title: 'All pickets in position · ' + P.name, body: P.pickets.length + ' pickets on ' + planSafePoints(P).length + ' safe points. ' + P.brigade.name + ' can release the convoy.', chain: [P.brigade.name, 'Movement Control'] }, quiet);
}
NOTE.init = () => { for (const P of S.plans) NOTE.seen[P.id] = tOf(P.id); for (const e of S.live.events) NOTE.liveSeen.add(e); };
NOTE.resetPlan = pid => { NOTE.items = NOTE.items.filter(n => n.plan !== pid); NOTE.seen[pid] = tOf(pid); NOTE.q = NOTE.q.filter(n => n.plan !== pid); };
NOTE.tick = () => {
  for (const P of S.plans) { const now = tOf(P.id); const last = NOTE.seen[P.id]; if (last === undefined) { NOTE.seen[P.id] = now; continue; }
    if (now < last - 1e-6) { NOTE.items = NOTE.items.filter(n => n.plan !== P.id || n.t <= now); NOTE.seen[P.id] = now; continue; }
    const liveNew = S.live.events.some(e => e.plan === P.id && !NOTE.liveSeen.has(e)) || S.live.alerts.some(a => a.plan === P.id && !NOTE.liveSeen.has(a)) || Object.values(S.liveAlerts).some(a => a.plan === P.id && !NOTE.liveSeen.has(a));
    if (now <= last && !liveNew) continue;
    collectNotes(P, last, now, now - last > 25 || !AUTH.role); NOTE.seen[P.id] = now; }
  NOTE.flush();
};
function noteRelevant(n) { const P = plan(n.plan); if (!P || !canSee(P) || S.page === 'plan') return false; const cp = ctxPlan(); if (cp) return n.plan === cp; if (S.page === 'bdehome') return n.bid === BH.bid; return true; }
NOTE.flush = () => {
  const ts = performance.now(); NOTE.q = NOTE.q.filter(noteRelevant); if (!NOTE.q.length || ts - NOTE.last < 650 || S.page === 'login') return;
  if (NOTE.q.length > 7) NOTE.q = NOTE.q.filter(n => n.prio >= 3).slice(-7);
  const n = NOTE.q.shift(); if (!n) return; NOTE.last = ts; showNoteToast(n);
};
function noteIcon(n) { return n.sev === 'red' || n.cat === 'alert' ? UI.alert : n.sev === 'good' ? UI.ok : UI[n.cat] || UI.brigade; }
function chainHTML(n) { return n.chain && n.chain.length ? n.chain.map((c, i) => i === n.chain.length - 1 && c === 'Movement Control' ? '<em>' + esc(c) + '</em>' : esc(c)).join(' → ') : ''; }
function showNoteToast(n) {
  const box = $('#toasts'); while (box.children.length >= 3) box.firstChild.remove();
  const P = plan(n.plan); const el = document.createElement('div'); el.className = 'tst c-' + n.cat + ' s-' + n.sev; el.setAttribute('role', 'status');
  el.innerHTML = '<span class="ic">' + noteIcon(n) + '</span><div><b>' + esc(n.title) + '</b>' + (n.body ? '<p>' + esc(n.body) + '</p>' : '') + '<div class="ch">' + chainHTML(n) + '</div></div><time>' + hhmm(n.t) + '</time>';
  el.onclick = () => { openNote(n); el.remove(); };
  box.appendChild(el); const life = n.sev === 'red' ? 11000 : 6500; setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, life);
  }
function openNote(n) { const P = plan(n.plan); if (!P || !canSee(P)) return; n.read = true; $('#drawer').classList.remove('on'); go(convoyHash(P)); if (n.x != null) setTimeout(() => focusOn(n.x, n.y, 6), 350); }
function visibleNotes(filter, bid) { return NOTE.items.filter(n => { const P = plan(n.plan); if (!P || !canSee(P)) return false; if (bid && n.bid !== bid) return false; if (n.prio < 1 && filter !== 'all-detail') return false; if (filter === 'alerts') return n.cat === 'alert' || n.sev === 'red' || n.sev === 'amber'; if (filter && !['all', 'all-detail'].includes(filter)) return n.cat === filter; return true; }); }
const FEEDF = [['all', 'All'], ['alerts', 'Alerts'], ['team', 'BD teams'], ['picket', 'Pickets'], ['convoy', 'Convoys'], ['brigade', 'Brigade']];
function feedItemsHTML(list, max) {
  if (!list.length) return '<div class="feed-empty"><b>No updates yet</b>Press <strong>Play</strong> in the top bar. As BD teams, pickets and convoys report, their updates appear here in real time.</div>';
  return list.slice(-max).reverse().map(n => { const P = plan(n.plan); return '<div class="fi c-' + n.cat + ' s-' + n.sev + (n.read ? '' : ' new') + '" data-note="' + n.id + '"><span class="ic">' + noteIcon(n) + '</span><div><div class="tt"><b>' + esc(n.title) + '</b><time>' + hhmm(n.t) + '</time></div>' + (n.body ? '<div class="bd">' + esc(n.body) + '</div>' : '') + '<div class="ch">' + (P && n.chain[0] !== P.name ? esc(P.name) + ' · ' : '') + chainHTML(n) + '</div></div></div>'; }).join('');
}
function wireFeed(root) { $$('[data-note]', root).forEach(el => el.onclick = () => { const n = NOTE.items.find(x => x.id === el.dataset.note); if (n) openNote(n); }); }
function renderDrawer() {
  const d = $('#drawer'); if (!d.classList.contains('on')) return; const f = NOTE.filter; const list = visibleNotes(f, null);
  $('#drScope').textContent = AUTH.role === 'sec' ? 'Updates from all ' + SIM.BRIGADES.length + ' brigades and their convoys' : 'Updates for ' + BDE(AUTH.bid).name + ' only';
  const sig = f + '|' + list.length + '|' + (list.length ? list[list.length - 1].id : '');
  if (d.dataset.sig !== sig) { d.dataset.sig = sig; $('#drChips').innerHTML = FEEDF.map(([k, l]) => '<button data-f="' + k + '" class="' + (f === k ? 'on' : '') + '">' + l + '</button>').join(''); $$('#drChips button').forEach(b => b.onclick = () => { NOTE.filter = b.dataset.f; renderDrawer(); }); $('#drList').innerHTML = feedItemsHTML(list, 200); wireFeed($('#drList')); }
}

/* ---------- header: breadcrumbs, identity, transport ---------- */
function renderHeader() {
  const me = $('#whoChip');
  if (AUTH.role) { const B = AUTH.role === 'bde' ? BDE(AUTH.bid) : null; const sig = AUTH.role + (B ? B.id : ''); if (me.dataset.sig !== sig) { me.dataset.sig = sig; me.innerHTML = '<span class="av">' + (B ? B.callsign.slice(0, 2) : 'MC') + '</span><span class="nm"><b>' + esc(B ? B.name : 'Movement Control') + '</b><span>' + esc(B ? B.cdr + ' · ' + B.callsign : 'Duty officer · all brigades') + '</span></span><button id="signOut" title="Sign out">Sign out</button>'; $('#signOut').onclick = signOut; } }
  else { me.innerHTML = ''; me.dataset.sig = ''; }
  const crumbs = []; const P = ctxPlan() ? plan(ctxPlan()) : null;
  if (AUTH.role === 'sec') { crumbs.push(['#/', 'Operations overview']); if (S.page === 'bdehome') crumbs.push([null, BDE(BH.bid).name]); if (S.page === 'convoy' && P) { crumbs.push(['#/bde/' + P.brigade.id, P.brigade.name]); crumbs.push([null, P.name]); } if (S.page === 'plan') crumbs.push([null, 'Plan a convoy']); }
  else if (AUTH.role === 'bde') { const B = BDE(AUTH.bid); crumbs.push(['#/bde/' + B.id, B.name + ' dashboard']); if (P && S.page !== 'bdehome') { crumbs.push([S.page === 'brigade' ? null : '#/brigade/' + P.id, P.name]); if (['unit', 'cmd', 'picket'].includes(S.page)) crumbs.push([null, 'Field terminal']); } if (S.page === 'plan') crumbs.push([null, 'Plan a convoy']); }
  const h = crumbs.map(([href, t], i) => (i ? '<span class="sep">›</span>' : '') + (href && i < crumbs.length - 1 ? '<a href="' + href + '">' + esc(t) + '</a>' : '<b>' + esc(t) + '</b>')).join('');
  const c = $('#crumbs'); if (c.dataset.h !== h) { c.dataset.h = h; c.innerHTML = h; }
  const sp = $('#speedSeg'); const ss = String(S.speed); if (sp.dataset.s !== ss) { sp.dataset.s = ss; sp.innerHTML = SPEEDS.map(v => '<button data-sp="' + v + '" class="' + (v === S.speed ? 'on' : '') + '" title="' + v + '× — a full convoy operation takes about ' + Math.round(TARGET_MIN / v * 10) / 10 + ' min">' + v + '×</button>').join(''); $$('#speedSeg button').forEach(b => b.onclick = () => { S.speed = +b.dataset.sp; showToast('Simulation speed ' + S.speed + '× · a full convoy operation now takes about ' + fmtDur(TARGET_MIN * 60 / S.speed) + '.'); render(true); }); }
  const bn = $('#bellN'); const un = Math.min(99, visibleNotes('all').filter(n => !n.read).length); bn.textContent = un ? String(un) : '';
  $('#brandLink').setAttribute('href', homeHash());
}

/* clocks: what the transport bar acts on */
ctxPlan = function () { return S.page === 'convoy' || S.page === 'brigade' ? CV.id : S.page === 'unit' ? UV.pid : S.page === 'cmd' ? CM.pid : S.page === 'picket' ? PKV.pid : null; };
ctxLevel = function () { return S.page === 'brigade' || S.page === 'bdehome' || ['unit', 'cmd', 'picket'].includes(S.page) ? 'bde' : 'sec'; };
ctxPlans = function () { const id = ctxPlan(); if (id) return [id]; if (S.page === 'bdehome') return S.plans.filter(P => P.brigade.id === BH.bid).map(P => P.id); return myPlans().map(P => P.id); };
syncButtons = function () {
  const ids = ctxPlans(); const one = ids.length === 1 && ctxPlan(); const playing = ids.some(id => clk(id).playing); const allDone = ids.length && ids.every(isDone);
  const pb = $('#btnPlay'); pb.innerHTML = (playing ? IC.pause + ' Pause' : IC.play + (allDone ? ' Finished' : ' Play')) + (one || !ids.length ? '' : ' all'); pb.classList.toggle('playing', playing); pb.title = playing ? 'Pause the simulation' : 'Start the simulated operation. At 1× a full convoy operation takes about ' + TARGET_MIN + ' minutes.';
  $('#btnStop').innerHTML = IC.stop + ' Reset' + (one || !ids.length ? '' : ' all');
  const T = $('#clockT'), Lb = $('#clockL'), bar = $('#clockBar'), eta = $('#clockEta'), prog = $('#clockProg');
  if (one) { const P = plan(one); T.textContent = hhmm(tOf(one)); Lb.textContent = P.name + ' · ' + (isDone(one) ? 'operation complete' : playing ? fmtDur(realLeft(one)) + ' left at ' + S.speed + '×' : 'paused · ' + fmtDur(realLeft(one)) + ' at ' + S.speed + '×'); bar.style.width = (progressOf(one) * 100).toFixed(1) + '%'; prog.classList.remove('multi'); }
  else if (ids.length) { const ts = ids.map(tOf); const mn = Math.min(...ts); T.textContent = hhmm(mn); const run = ids.filter(id => clk(id).playing).length; const left = Math.max(0, ...ids.filter(id => !isDone(id)).map(realLeft)); Lb.textContent = ids.length + ' convoys · ' + (run ? run + ' running · ' + fmtDur(left) + ' left' : allDone ? 'all complete' : 'paused'); bar.style.width = (ids.reduce((a, id) => a + progressOf(id), 0) / ids.length * 100).toFixed(1) + '%'; prog.classList.add('multi'); }
  else { T.textContent = '--:--'; Lb.textContent = 'no convoys'; bar.style.width = '0'; }
  eta.textContent = '';
};
togglePlay = function () { const ids = ctxPlans(); if (!ids.length) return; const any = ids.some(id => clk(id).playing); if (!any && ids.every(isDone)) { showToast('This operation is complete. Press <b>Reset</b> to run it again.'); return; } for (const id of ids) { const k = clk(id); k.playing = !any && !isDone(id); } if (!any) showToast('▶ Running at ' + S.speed + '×. Watch the live notifications as teams and pickets report.'); render(true); };
stopSim = function () {
  const ids = ctxPlans(); if (!ids.length) return; const hasLive = ids.some(id => S.live.events.some(e => e.plan === id) || S.release[id] != null || S.cancel[id]);
  if ((ids.length > 1 || hasLive) && !confirm('Reset ' + (ids.length > 1 ? 'all ' + ids.length + ' convoys' : plan(ids[0]).name) + ' to the start of the operation?' + (hasLive ? ' Updates entered by hand will be removed.' : ''))) return;
  for (const id of ids) { const k = clk(id); k.playing = false; resetPlanLive(id); delete S.release[id]; delete S.cancel[id]; const P = plan(id); S.TL[id] = SIM.buildTimeline(P, 0); k.t = opWindow(id).a; NOTE.resetPlan(id); }
  render(true);
};
function seekTo(frac) { const id = ctxPlan(); if (!id) return; const w = opWindow(id); clk(id).t = w.a + clamp(frac, 0, 1) * (w.b - w.a); render(true); }

loop = function (ts) {
  const dt = Math.min(0.25, (ts - (loop.last || ts)) / 1000); loop.last = ts;
  let sig = 0; for (const P of S.plans) { const k = clk(P.id); if (k.playing) { const w = opWindow(P.id); k.t = Math.min(w.b, k.t + dt * rate1x(P.id) * S.speed); if (k.t >= w.b) { k.playing = false; if (canSee(P)) pushNote({ plan: P.id, bid: P.brigade.id, t: k.t, cat: 'brigade', sev: 'good', prio: 3, title: P.name + ': operation complete', body: 'All teams and pickets are accounted for. Press Reset to run it again.', chain: [P.brigade.name, 'Movement Control'] }); } } sig += Math.floor(k.t * 4) * (P.id.length + 7); }
  NOTE.tick(); if (((loop.n = (loop.n || 0) + 1) % 6) === 0) refitViews();
  if (sig !== lastMin || ts - lastRender > 500) { lastMin = sig; lastRender = ts; render(false); }
  for (const v of Object.values(HOME.views)) v.dirtyO = true; if (HOME.theatre) HOME.theatre.dirtyO = true; if (BH.view) BH.view.dirtyO = true; for (const v of Object.values(BH.views)) v.dirtyO = true;
  if (LG.view && S.page === 'login') { LG.view.cx += dt * 140; if (LG.view.cx > GEN.W * 0.78) LG.view.cx = GEN.W * 0.22; LG.view.dirtyT = true; LG.view.dirtyO = true; }
  requestAnimationFrame(loop);
};

render = (function (orig) { return function (force) {
  if (S.page === 'login') { renderHeader(); return; }
  orig(force);
  // the base render only knows Movement Control-wide or single-convoy alarms; scope the alarm chip to what this user may see
  const lvl = ctxLevel(); const pool = ctxPlan() ? [plan(ctxPlan())] : S.page === 'bdehome' ? S.plans.filter(P => P.brigade.id === BH.bid) : myPlans();
  const total = pool.reduce((a, P) => a + unackedRed(P.id, tOf(P.id), lvl).length, 0); const field = ['unit', 'cmd', 'picket'].includes(S.page);
  const chip = $('#alertChip'); chip.classList.toggle('on', total > 0 && !field); chip.innerHTML = total + ' alert' + (total > 1 ? 's' : '') + ' to acknowledge'; document.body.classList.toggle('alarm-edge', total > 0 && !field);
  if (S.page === 'bdehome') renderBdeHome(force);
  if (S.page === 'convoy' || S.page === 'brigade') renderPhase();
  renderHeader(); renderDrawer();
}; })(render);

/* ---------- convoy cards (shared by Movement Control and brigade dashboards) ---------- */
function makeCard(P, views, open) {
  const el = document.createElement('div'); el.className = 'ccard'; el.dataset.id = P.id; el.dataset.bde = P.brigade.id; el.tabIndex = 0;
  el.innerHTML = '<div class="thumb"></div><div class="body"><div class="row1"><div><div class="cbadge">' + esc(P.code) + ' · ' + esc(P.brigade.name.toUpperCase()) + '</div><div class="title">' + esc(P.name) + '</div><div class="ctitle">' + esc(P.title || '') + '</div></div><span class="st"></span></div><div class="desc">' + esc(P.blurb || '') + '</div><div class="cclock"><button class="cplay" aria-label="Play or pause this convoy"></button><b class="num ct"></b><span class="faint small cl2">this convoy\'s clock</span></div><div class="route">' + esc(P.from) + ' → ' + esc(P.to) + ' · ' + km(P.L) + ' km · departs ' + hhmm(P.dep) + ' · ' + P.vehicles.length + ' vehicles</div><div class="calerts"></div><div class="stripbox"></div><div class="foot"><span class="pr"></span><span class="nx num"></span></div></div>';
  $('.cplay', el).onclick = e => { e.stopPropagation(); const k = clk(P.id); if (!k.playing && isDone(P.id)) { showToast(esc(P.name) + ' is complete. Open it and press Reset to run it again.'); return; } k.playing = !k.playing; render(true); };
  el.onclick = () => open(P); el.onkeydown = e => { if (e.key === 'Enter') open(P); };
  const mv = new MAPENG.MapView($('.thumb', el), { interactive: false, controls: false, style: 'map' }); views[P.id] = mv;
  const [x0, y0, x1, y1] = bbox(P.route); requestAnimationFrame(() => mv.fitBox(x0, y0, x1, y1, 22));
  mv.hooks.over = V => drawPlan(V, P, tOf(P.id), { thumb: true });
  return el;
}
function updateCard(el, P, lvl) {
  const now = tOf(P.id); const st = planStatus(P, now, lvl);
  el.classList.toggle('alarm', st.red > 0); el.classList.toggle('attn', st.openRed > 0 && !st.red);
  const stH = (st.red ? '<span class="pill solidred">' + st.red + ' to acknowledge</span> ' : '') + '<span class="pill ' + st.col + '">' + esc(st.status) + '</span>'; const se = $('.st', el); if (se.dataset.h !== stH) { se.dataset.h = stH; se.innerHTML = stH; }
  const k = clk(P.id); $('.ct', el).textContent = hhmm(k.t); $('.cplay', el).innerHTML = k.playing ? IC.pause : IC.play; $('.cplay', el).classList.toggle('on', k.playing); $('.cl2', el).textContent = isDone(P.id) ? 'operation complete' : k.playing ? 'running · ' + fmtDur(realLeft(P.id)) + ' left' : 'paused · press ▶ to run';
  const un = unackedRed(P.id, now, lvl); const ca = $('.calerts', el); const sig = un.map(a => a.id).join('|');
  if (ca.dataset.sig !== sig) { ca.dataset.sig = sig; ca.innerHTML = un.map(a => '<div class="calert"><div><b>' + esc(a.title) + '</b><span>' + hhmm(a.t) + ' · ' + (isReportLevel(a) ? 'from ' + esc(a.by) : esc(a.src)) + '</span></div><button data-cack="' + esc(a.id) + '">Acknowledge</button></div>').join(''); $$('[data-cack]', ca).forEach(b => b.onclick = e => { e.stopPropagation(); ack(b.dataset.cack, P.id, lvl); }); }
  const sh = stripHTML(P, now); const sb = $('.stripbox', el); if (sb.dataset.h !== sh) { sb.dataset.h = sh; sb.innerHTML = sh; }
  $('.pr', el).textContent = P.units.length + ' BD teams · ' + P.pickets.length + ' pickets · ' + planSafePoints(P).length + ' safe points';
  $('.nx', el).textContent = st.cancelled ? (st.backed ? 'Cancelled · back ' + hhmm(st.cancelled.back) : 'Cancelled · back ~' + (st.cancelled.back ? hhmm(st.cancelled.back) : '?')) : st.arrived ? 'Arrived ' + hhmm(TLof(P.id).arrived) : st.departed ? (st.stale ? 'Last position ' + hhmm(st.fix) : 'Next: ' + st.nextCP.id + (st.eta ? ' ~' + hhmm(st.eta) : '')) : 'Departs ' + hhmm(TLof(P.id).dep);
  return st;
}
function catOf(P) { const now = tOf(P.id); const c = cstate(P, now); const red = openAlerts(P.id, now).some(a => a.sev === 'red'); if (red) return 'attention'; if (c.arrived || c.backed || isDone(P.id)) return 'done'; if (now >= TLof(P.id).t0) return 'active'; return 'planned'; }

/* ---------- operational aggregates ---------- */
function opsStats(plans) {
  let moving = 0, active = 0, done = 0, teamsOut = 0, teamsTot = 0, pkUp = 0, pkTot = 0, clrM = 0, totM = 0, red = 0, people = 0;
  for (const P of plans) { const now = tOf(P.id); const c = cstate(P, now); const cat = catOf(P);
    if (c.departed && !c.arrived) moving++; if (cat === 'active' || cat === 'attention') active++; if (cat === 'done') done++;
    for (const u of P.units) { teamsTot++; const k = stepOf(P.id, u.id, now); if (k >= 1 && k < 6) { teamsOut++; people += u.strength; } totM += u.b - u.a; clrM += clearedUpTo(P, u, now) - u.a; }
    for (const pk of P.pickets) { pkTot++; const k = stepOf(P.id, pk.id, now); if (k === 3) pkUp++; }
    red += unackedRed(P.id, now, AUTH.role === 'bde' ? 'bde' : 'sec').length; }
  return { moving, active, done, teamsOut, teamsTot, pkUp, pkTot, clr: totM ? Math.round(clrM / totM * 100) : 0, red, people, n: plans.length };
}
function kpisHTML(st, extra) {
  const tile = (l, v, s, kc, bar, cls) => '<div class="kpi ' + (cls || '') + '" style="--kc:' + kc + '"><div class="kl">' + l + '</div><div class="kv">' + v + '</div><div class="ks">' + s + '</div>' + (bar != null ? '<div class="kb"><i style="width:' + bar + '%"></i></div>' : '') + '</div>';
  return (extra || '') + tile('Convoys on the move', st.moving + '<small> / ' + st.n + '</small>', st.active + ' operations under way · ' + st.done + ' complete', 'var(--blue)', st.n ? st.moving / st.n * 100 : 0)
    + tile('BD teams deployed', st.teamsOut + '<small> / ' + st.teamsTot + '</small>', st.people + ' personnel out on the ground', '#7e57c2', st.teamsTot ? st.teamsOut / st.teamsTot * 100 : 0)
    + tile('Route cleared', st.clr + '<small>%</small>', 'of all planned clearance areas', 'var(--green)', st.clr)
    + tile('Pickets in position', st.pkUp + '<small> / ' + st.pkTot + '</small>', 'on their safe points now', 'var(--green)', st.pkTot ? st.pkUp / st.pkTot * 100 : 0)
    + tile('Alerts to acknowledge', String(st.red), st.red ? 'Open the convoy to acknowledge' : 'Nothing waiting for you', st.red ? 'var(--red)' : 'var(--ink3)', null, st.red ? 'alarm' : '');
}
function guideHTML(key, steps) { try { if (localStorage.getItem('movcon.guide.' + key) === 'off') return ''; } catch (e) { } return '<div class="guide" data-guide="' + key + '">' + steps.map((s, i) => '<div class="g"><i>' + (i + 1) + '</i><div><b>' + s[0] + '</b><span>' + s[1] + '</span></div></div>').join('') + '<button class="gx" title="Hide this guide" data-gx="' + key + '">×</button></div>'; }
function wireGuide(root) { $$('[data-gx]', root).forEach(b => b.onclick = () => { try { localStorage.setItem('movcon.guide.' + b.dataset.gx, 'off'); } catch (e) { } b.closest('.guide').remove(); }); }
function feedPanelHTML(id, title) { return '<section class="panel feed"><div class="ph"><div><h2>' + title + '</h2><div class="phint" id="' + id + 'Scope"></div></div><div class="chips seg" id="' + id + 'Chips"></div></div><div class="fl" id="' + id + 'List"></div></section>'; }
const FEEDST = {};
function renderFeed(id, bid) {
  const st = FEEDST[id] = FEEDST[id] || { f: 'all' }; const list = visibleNotes(st.f, bid); const sig = st.f + '|' + list.length + '|' + (list.length ? list[list.length - 1].id + list[list.length - 1].read : '');
  const ch = $('#' + id + 'Chips'); if (!ch) return; if (ch.dataset.f !== st.f) { ch.dataset.f = st.f; ch.innerHTML = FEEDF.map(([k, l]) => '<button data-f="' + k + '" class="' + (st.f === k ? 'on' : '') + '">' + l + '</button>').join(''); $$('button', ch).forEach(b => b.onclick = () => { st.f = b.dataset.f; renderFeed(id, bid); }); }
  const L = $('#' + id + 'List'); if (L.dataset.sig !== sig) { L.dataset.sig = sig; L.innerHTML = feedItemsHTML(list, 80); wireFeed(L); }
}
function openHowItWorks() {
  const m = $('#modal'); m.innerHTML = '<div class="mbox wide hiw" role="dialog" aria-modal="true"><div class="eyebrow">How the system works</div><h1>From plan to safe arrival</h1><p class="muted">Every convoy follows the same five-phase drill. The simulator runs it on a clock you control from the top bar.</p>'
    + '<div class="flow"><div><i>01</i><b>Plan</b>The brigade draws the route, sets checkpoints, assigns its BD teams to stretches and places pickets.</div><div><i>02</i><b>Clear</b>Each BD team drives out and clears its own stretch of road, km by km.</div><div><i>03</i><b>Secure</b>As an area is cleared, its pickets are dropped at safe points on high ground.</div><div><i>04</i><b>Move</b>With the route cleared and pickets up, the brigade releases the convoy. It moves checkpoint to checkpoint.</div><div><i>05</i><b>Withdraw</b>After arrival the pickets walk down, are collected and counted back at base.</div></div>'
    + '<dl><dt>Movement Control</dt><dd>Central monitoring room. Sees every brigade, convoy, team and picket, and acknowledges red alerts.</dd><dt>Brigade</dt><dd>Owns its convoys. Plans them, confirms field reports, sets team and picket statuses, releases the convoy and reports to Movement Control.</dd><dt>BD team</dt><dd>Bomb-disposal / route-clearance team of a brigade (BD Team A–D). Clears one stretch of the route and drops off that stretch\'s pickets.</dd><dt>Safe point (SP)</dt><dd>A secured spot beside the route where one or more pickets sit. Pickets close together on one team\'s stretch form one safe point.</dd><dt>Picket</dt><dd>A small group on high ground watching a stretch of road. Reports to the brigade by wireless phone every 30 minutes.</dd><dt>Checkpoint (CP)</dt><dd>Planned halt on the route. The 1st commander (vehicle 1) keeps moving between checkpoints; the 2nd commander (last vehicle) stays with any damaged vehicle.</dd><dt>Speed</dt><dd>1× runs a complete convoy operation in about ' + TARGET_MIN + ' minutes. Use 2×, 3×, 5×, 10× or 25× to see it faster, and click the timeline bar to jump.</dd></dl>'
    + '<div class="bigbtns" style="justify-content:flex-end;margin-top:8px"><button class="btn primary" id="hiwOk">Got it</button></div></div>';
  m.classList.add('on'); $('#hiwOk').onclick = () => m.classList.remove('on'); m.onclick = e => { if (e.target === m) m.classList.remove('on'); };
}

/* ---------- MOVEMENT CONTROL: operations overview ---------- */
S.homeF = { bde: 'all', cat: 'all' };
buildHome = function () {
  for (const v of Object.values(HOME.views)) v.destroy(); HOME.views = {}; if (HOME.theatre) { HOME.theatre.destroy(); HOME.theatre = null; }
  const root = $('#home');
  root.innerHTML = '<div class="ops"><div class="ops-head"><div><div class="eyebrow">Movement Control · Operations centre</div><h1>Operations overview</h1><div class="sub" id="opsSub"></div></div><div class="actions"><button class="btn" id="hiwBtn">' + UI.info + ' How it works</button><button class="btn primary" id="newPlan">' + UI.plus + ' Plan a convoy</button></div></div>'
    + guideHTML('sec', [['Pick a convoy', 'Each card is one convoy. Press its ▶ to run just that one, or open it for the full picture.'], ['Run the operation', 'Press <b>Play all</b> in the top bar. Choose 1× (≈ ' + TARGET_MIN + ' min per convoy) up to 25×.'], ['Watch the updates', 'BD teams, pickets and convoys report through their brigade. Updates pop up and collect in the live feed.'], ['Act on alerts', 'Red alerts flash until Movement Control acknowledges them. Open the convoy to see where and why.']])
    + '<div class="kpis" id="kpis"></div>'
    + '<div class="ops-grid"><section class="panel"><div class="ph"><div><h2>Theatre map · all convoys</h2><div class="phint">Click a convoy on the map to open it</div></div><div class="maplegend"><span><i style="background:#1a73e8"></i>Route</span><span><i style="background:#25432f;border-radius:50%"></i>Convoy</span><span><i style="background:#d93025;border-radius:50%"></i>Alert</span></div></div><div class="theatre" id="theatre"></div></section>' + feedPanelHTML('secFeed', 'Live operations feed') + '</div>'
    + '<div class="sect"><div class="sh"><div><h2>Brigades</h2><p>Each brigade runs its own convoys with its own BD teams and pickets.</p></div></div><div class="bgrid" id="bgrid"></div></div>'
    + '<div class="sect"><div class="sh"><div><h2>Convoys</h2><p>Filter by brigade or by what needs your attention.</p></div></div><div class="fbar2" id="cfbar"></div><div id="cgroups"></div></div></div>';
  $('#hiwBtn').onclick = openHowItWorks; $('#newPlan').onclick = () => go('#/plan'); wireGuide(root);
  // theatre map
  const tv = new MAPENG.MapView($('#theatre'), { coord: false, style: 'terrain' }); HOME.theatre = tv; tv.alwaysOver = true;
  const pts = S.plans.flatMap(P => P.route); const [x0, y0, x1, y1] = bbox(pts); requestAnimationFrame(() => tv.fitBox(x0, y0, x1, y1, 30));
  tv.hooks.over = V => { for (const P of S.plans) { if (!homeShows(P)) continue; drawPlan(V, P, tOf(P.id), { thumb: true }); drawConvoyMarker(V, P); } };
  tv.hooks.click = (w, hit) => { if (hit && hit.plan) go('#/convoy/' + hit.plan); };
  // convoy cards grouped by day
  const groups = $('#cgroups'); const dates = [...new Set(S.plans.map(P => P.date || 'Planned'))];
  for (const d of dates) { const h = document.createElement('h3'); h.className = 'dayhead'; h.textContent = d; h.dataset.day = d; groups.appendChild(h); const g = document.createElement('div'); g.className = 'cards'; g.dataset.day = d; groups.appendChild(g);
    for (const P of S.plans.filter(Q => (Q.date || 'Planned') === d)) g.appendChild(makeCard(P, HOME.views, Q => go('#/convoy/' + Q.id))); }
  const nores = document.createElement('div'); nores.className = 'nores'; nores.id = 'nores'; nores.textContent = 'No convoys match this filter.'; nores.style.display = 'none'; groups.appendChild(nores);
  HOME.built = true; HOME.count = S.plans.length; HOME.bsig = ''; HOME.fsig = '';
};
function homeShows(P) { const f = S.homeF; return (f.bde === 'all' || P.brigade.id === f.bde) && (f.cat === 'all' || catOf(P) === f.cat); }
function drawConvoyMarker(V, P, fullDrawn) {
  const T = TLof(P.id); const now = tOf(P.id); const c = cstate(P, now); let x, y, h = 0, lab;
  if (c.departed) { const q = T.tracks[P.id + ':V1'].gps(now); x = q.x; y = q.y; h = MILV.screenAng(V, q); }
  else { const u = P.units.find(u2 => { const k = stepOf(P.id, u2.id, now); return k >= 1 && k < 6; }); x = P.route[0][0]; y = P.route[0][1]; }
  const p = V.toScreen(x, y, 3); if (!p) return;

  lab = P.name.replace('Convoy ', 'C') + (c.cancelled ? ' ✕' : c.arrived ? ' ✓' : '');
  const col = c.col === 'red' ? COL.red : c.col === 'green' ? '#188038' : c.col === 'amber' ? COL.amber : c.col === 'navy' ? '#25432f' : c.col === 'blue' ? COL.blue : '#5f6368';
  if (!(fullDrawn && c.departed && !c.arrived)) tag(V, [p[0], p[1] - 20], lab, col, '#fff', 'rgba(0,0,0,.25)');
  V.hit(p[0], p[1] - 10, 18, '<b>' + esc(P.name) + '</b> · ' + esc(P.brigade.name) + '<br>' + esc(P.title || '') + '<br><b>' + esc(c.status) + '</b><br>' + esc(P.from) + ' → ' + esc(P.to) + '<br><i>Click to open</i>', { type: 'convoy', plan: P.id });
}
renderHome = function () {
  if (!HOME.built || HOME.count !== S.plans.length || !$('#theatre')) buildHome();
  const st = opsStats(S.plans); const kh = kpisHTML(st, '<div class="kpi" style="--kc:var(--brass)"><div class="kl">Brigades reporting</div><div class="kv">' + SIM.BRIGADES.length + '</div><div class="ks">' + S.plans.length + ' convoys planned</div></div>'); const k = $('#kpis'); if (k.dataset.h !== kh) { k.dataset.h = kh; k.innerHTML = kh; }
  const days = [...new Set(S.plans.map(P => P.date || 'Planned'))]; $('#opsSub').textContent = days.join(' – ') + ' · ' + SIM.BRIGADES.length + ' brigades · ' + S.plans.length + ' convoys · ' + S.plans.reduce((a, P) => a + P.pickets.length, 0) + ' pickets planned';
  // brigade tiles
  let bh = ''; for (const B of SIM.BRIGADES) { const plans = S.plans.filter(P => P.brigade.id === B.id); const s = opsStats(plans); const sel = S.homeF.bde === B.id;
    bh += '<div class="btile' + (s.red ? ' alarm' : '') + '"><div class="bt1"><div><div class="eyebrow">' + esc(B.sector) + '</div><h3>' + esc(B.name) + '</h3><div class="bmeta">' + esc(B.cdr) + ' · ' + esc(B.bases.join(', ')) + '</div></div><span class="cs">' + esc(B.callsign) + '</span></div>'
      + '<div class="bstats"><div><b>' + plans.length + '</b><span>Convoys</span></div><div><b>' + s.moving + '</b><span>Moving</span></div><div><b>' + s.teamsOut + '</b><span>Teams out</span></div><div><b>' + s.pkUp + '</b><span>Pickets up</span></div></div>'
      + '<div class="bconv">' + plans.map(P => { const c = cstate(P, tOf(P.id)); return '<div><span>' + esc(P.name) + ' <span class="faint">· ' + esc(P.date || '') + '</span></span><span class="pill ' + c.col + '">' + esc(c.status.length > 30 ? c.status.slice(0, 29) + '…' : c.status) + '</span></div>'; }).join('') + '</div>'
      + (s.red ? '<div class="small" style="color:var(--red);font-weight:700">' + s.red + ' red alert' + (s.red > 1 ? 's' : '') + ' to acknowledge</div>' : '')
      + '<div class="bacts"><button class="btn primary" data-bopen="' + B.id + '">Open brigade view</button><button class="btn" data-bf="' + B.id + '">' + (sel ? 'Show all convoys' : 'Show only these convoys') + '</button></div></div>'; }
  const bg = $('#bgrid'); if (bg.dataset.h !== bh) { bg.dataset.h = bh; bg.innerHTML = bh; $$('[data-bopen]', bg).forEach(b => b.onclick = () => go('#/bde/' + b.dataset.bopen)); $$('[data-bf]', bg).forEach(b => b.onclick = () => { S.homeF.bde = S.homeF.bde === b.dataset.bf ? 'all' : b.dataset.bf; renderHome(); $('#cfbar').scrollIntoView({ behavior: 'smooth', block: 'start' }); }); }
  // filter bar
  const cats = [['all', 'All'], ['active', 'Under way'], ['attention', 'Needs attention'], ['planned', 'Not started'], ['done', 'Complete']]; let shown = 0;
  for (const P of S.plans) { const el = $('.ccard[data-id="' + P.id + '"]'); if (!el) continue; const vis = homeShows(P); el.classList.toggle('hide', !vis); if (vis) shown++; updateCard(el, P, 'sec'); }
  $$('#cgroups .cards').forEach(g => { const any = [...g.children].some(c => !c.classList.contains('hide')); g.style.display = any ? '' : 'none'; const h = $('#cgroups h3[data-day="' + CSS.escape(g.dataset.day) + '"]'); if (h) h.style.display = any ? '' : 'none'; }); $('#nores').style.display = shown ? 'none' : '';
  const fh = '<span class="fl">Brigade</span><div class="chips seg"><button data-fb="all" class="' + (S.homeF.bde === 'all' ? 'on' : '') + '">All</button>' + SIM.BRIGADES.map(B => '<button data-fb="' + B.id + '" class="' + (S.homeF.bde === B.id ? 'on' : '') + '">' + esc(B.name) + '</button>').join('') + '</div><span class="sep"></span><span class="fl">Status</span><div class="chips seg">' + cats.map(([k2, l]) => { const n = S.plans.filter(P => (S.homeF.bde === 'all' || P.brigade.id === S.homeF.bde) && (k2 === 'all' || catOf(P) === k2)).length; return '<button data-fc="' + k2 + '" class="' + (S.homeF.cat === k2 ? 'on' : '') + '">' + l + ' · ' + n + '</button>'; }).join('') + '</div><span class="cnt">' + shown + ' of ' + S.plans.length + ' convoys shown</span>';
  const fb = $('#cfbar'); if (fb.dataset.h !== fh) { fb.dataset.h = fh; fb.innerHTML = fh; $$('[data-fb]', fb).forEach(b => b.onclick = () => { S.homeF.bde = b.dataset.fb; renderHome(); }); $$('[data-fc]', fb).forEach(b => b.onclick = () => { S.homeF.cat = b.dataset.fc; renderHome(); }); }
  $('#secFeedScope').textContent = 'Every update from all ' + SIM.BRIGADES.length + ' brigades, as it reaches Movement Control';
  renderFeed('secFeed', null);
};

/* ---------- BRIGADE dashboard ---------- */
const BH = { bid: null, view: null, views: {}, sig: {} };
function buildBdeHome(bid) {
  for (const v of Object.values(BH.views)) v.destroy(); BH.views = {}; if (BH.view) { BH.view.destroy(); BH.view = null; }
  BH.bid = bid; BH.sig = {}; const B = BDE(bid); const own = AUTH.role === 'bde'; const plans = S.plans.filter(P => P.brigade.id === bid);
  const root = $('#bdehome');
  root.innerHTML = '<div class="ops"><div class="ops-head"><div><div class="eyebrow">' + (own ? 'Brigade dashboard' : 'Movement Control · viewing brigade') + ' · callsign ' + esc(B.callsign) + '</div><h1>' + esc(B.name) + '</h1><div class="sub">' + esc(B.cdr) + ' · HQ ' + esc(B.base) + (B.bases.length > 1 ? ' · forward base ' + esc(B.bases.slice(1).join(', ')) : '') + ' · ' + esc(B.sector) + ' · BD Teams A–D</div></div><div class="actions">' + (own ? '' : '<button class="btn" id="bBack">← Operations overview</button>') + '<button class="btn" id="hiwBtn">' + UI.info + ' How it works</button>' + (own ? '<button class="btn primary" id="newPlan">' + UI.plus + ' Plan a new convoy</button>' : '') + '</div></div>'
    + (own ? guideHTML('bde', [['Choose a convoy', 'Your brigade runs ' + plans.length + ' convoy' + (plans.length > 1 ? 's' : '') + '. Open one to control it, or plan a new one.'], ['Start the operation', 'Press <b>Play all</b> in the top bar. Your BD teams leave base and start clearing their areas.'], ['Follow your teams', 'Team, picket and convoy updates arrive below and as pop-ups. Confirm field reports inside each convoy.'], ['Release and monitor', 'When the route is cleared and the pickets are up the convoy leaves. Everything you do reaches Movement Control.']]) : '')
    + '<div class="kpis" id="bKpis"></div>'
    + '<div class="ops-grid"><section class="panel"><div class="ph"><div><h2>Brigade area · convoys, teams and pickets</h2><div class="phint">BD team vehicles, pickets and convoys move as the clock runs. Click a convoy to open it.</div></div></div><div class="theatre" id="bMap"></div></section>' + feedPanelHTML('bFeed', 'Brigade operations feed') + '</div>'
    + '<div class="sect"><div class="sh"><div><h2>' + esc(B.name) + ' convoys</h2><p>' + (own ? 'Open a convoy to release it, confirm reports and update team and picket statuses.' : 'Open a convoy to see the full picture.') + '</p></div></div><div class="cards" id="bCards"></div></div>'
    + '<div class="sect"><div class="sh"><div><h2>BD teams</h2><p>The brigade\'s four bomb-disposal / route-clearance teams, what they are assigned to and what they are doing now. Teams are managed here, not on separate screens.</p></div></div><div class="panel"><div class="pb" style="padding:0 0 4px"><table class="t" id="bTeams"></table></div></div></div>'
    + '<div class="sect"><div class="sh"><div><h2>Picket deployment</h2><p>Every picket of every convoy, grouped by convoy and coloured by its current status.</p></div><div class="maplegend"><span><i style="background:var(--green)"></i>In position</span><span><i style="background:var(--blue)"></i>Moving / being placed</span><span><i style="background:var(--amber)"></i>Report overdue</span><span><i style="background:var(--red)"></i>Problem</span><span><i style="background:#5b4fa0"></i>Withdrawing</span><span><i style="background:#c9cfc6"></i>Not out / back</span></div></div><div class="panel"><div class="pb pkboard" id="bPk"></div></div></div></div>';
  if (!own) $('#bBack').onclick = () => go('#/'); else $('#newPlan').onclick = () => go('#/plan'); $('#hiwBtn').onclick = openHowItWorks; wireGuide(root);
  const open = P => go(own ? '#/brigade/' + P.id : '#/convoy/' + P.id);
  for (const P of plans) $('#bCards').appendChild(makeCard(P, BH.views, open));
  if (own) { const nc = document.createElement('div'); nc.className = 'newcard'; nc.innerHTML = '<div class="plus">+</div><b>Plan a new convoy</b><span class="muted small" style="text-align:center;max-width:240px">Draw the route, assign your BD teams, place pickets and safe points</span>'; nc.onclick = () => go('#/plan'); $('#bCards').appendChild(nc); }
  const mv = new MAPENG.MapView($('#bMap'), { coord: true, style: 'terrain' }); BH.view = mv; mv.alwaysOver = true;
  const base = SIM.baseByName(B.base); const [x0, y0, x1, y1] = bbox(plans.flatMap(P => P.route).concat([[base.x, base.y]])); requestAnimationFrame(() => mv.fitBox(x0, y0, x1, y1, 40));
  mv.hooks.over = V => { for (const P of plans) { const now = tOf(P.id); const T = TLof(P.id); const active = now >= T.t0 - 1 && !isDone(P.id); if (active) drawPlan(V, P, now, { level: 'bde' }); else drawPlan(V, P, now, { thumb: true }); drawConvoyMarker(V, P, active); } };
  mv.hooks.click = (w, hit) => { if (hit && hit.plan) open(plan(hit.plan)); };
}
function renderBdeHome() {
  const B = BDE(BH.bid); if (!B || !$('#bKpis')) return; const plans = S.plans.filter(P => P.brigade.id === B.id); const own = AUTH.role === 'bde'; const lvl = own ? 'bde' : 'sec';
  const st = opsStats(plans); const kh = kpisHTML(st, '<div class="kpi" style="--kc:var(--brass)"><div class="kl">Convoys</div><div class="kv">' + plans.length + '</div><div class="ks">' + [...new Set(plans.map(P => P.date))].join(' · ') + '</div></div>'); const k = $('#bKpis'); if (k.dataset.h !== kh) { k.dataset.h = kh; k.innerHTML = kh; }
  for (const P of plans) { const el = $('#bCards .ccard[data-id="' + P.id + '"]'); if (el) updateCard(el, P, lvl); }
  // teams table
  const roster = SIM.teamsOf(B.id); let th = '<tr><th style="padding-left:16px">Team</th><th>Commander</th><th>Strength</th><th>Assignments and current activity</th></tr>';
  roster.forEach((t, ti) => { const asg = plans.map(P => ({ P, u: P.units.find(u => u.teamKey === t.key) })).filter(x => x.u); const col = UCOL[ti % UCOL.length];
    th += '<tr class="teamrow"><td style="padding-left:16px"><span class="sw" style="background:' + col + '"></span><b>' + esc(t.name) + '</b> ' + catPill(t.cat) + '<div class="tiny muted">' + t.vehicles.map(v => esc(MILV.name(v.type))).join(' · ') + '</div></td><td class="small">' + esc(mStr(t.cdr)) + '<div class="tiny muted">2nd: ' + esc(mStr(t.cdr2)) + '</div></td><td class="small num">' + t.members.length + ' pers.<div class="tiny muted">' + t.members.filter(m => m.role === 'BD operator').length + ' BD ops · ' + t.members.filter(m => m.role === 'Mine clearance').length + ' mine clr.</div></td><td><div class="asg">'
      + (asg.length ? asg.map(({ P, u }) => { const now = tOf(P.id); const kk = stepOf(P.id, u.id, now); const cu = clearedUpTo(P, u, now); const pct = Math.round((cu - u.a) / Math.max(1, u.b - u.a) * 100); const pks = P.pickets.filter(p => p.unit === u.id); const up = pks.filter(p => stepOf(P.id, p.id, now) === 3).length; const sps = planSafePoints(P).filter(sp => sp.unit === u.id);
        return '<div class="a1"><div><b>' + esc(P.name) + '</b> <span class="faint">· ' + esc(P.date || '') + '</span><div class="tiny muted">Clears km ' + km(u.a) + '–' + km(u.b) + ' · ' + sps.length + ' safe pt · ' + up + '/' + pks.length + ' pickets up</div></div><div class="small"><span class="pill ' + (kk === 0 || kk >= 6 ? 'grey' : kk >= 3 ? 'green' : 'navy') + '">' + esc(U_STEPS[kk]) + '</span></div><div><div class="prog"><i style="width:' + pct + '%;background:' + col + '"></i></div><div class="tiny muted num">' + pct + '% cleared</div></div></div>'; }).join('') : '<span class="small muted">Not assigned to a convoy.</span>') + '</div></td></tr>'; });
  const te = $('#bTeams'); if (te.dataset.h !== th) { te.dataset.h = th; te.innerHTML = th; }
  // picket board
  let ph = ''; for (const P of plans) { const now = tOf(P.id); const sts = P.pickets.map(pk => ({ pk, st: picketStatus(P, pk, now) })); const up = sts.filter(x => x.st.k === 3).length; const sps = planSafePoints(P);
    ph += '<div class="pkrow"><div class="pn"><b>' + esc(P.name) + '</b><span>' + esc(P.date || '') + ' · ' + P.pickets.length + ' pickets · ' + sps.length + ' safe points</span></div><div class="pkchips">' + (sts.length > 60 ? Object.entries(sts.reduce((a, x) => { a[x.st.col] = (a[x.st.col] || 0) + 1; return a; }, {})).map(([c, n]) => '<span class="pkc ' + c + '"><i></i>' + n + '</span>').join('') : sts.map(x => '<span class="pkc ' + x.st.col + '" title="' + esc(x.pk.name + ' · ' + (spOf(P, x.pk) || {}).label + ' · ' + x.st.label) + '"><i></i>' + esc(x.pk.name.replace('Picket ', 'P')) + '</span>').join('')) + '</div><div class="pc"><b>' + up + '</b> of ' + P.pickets.length + ' in position</div></div>'; }
  const pe = $('#bPk'); if (pe.dataset.h !== ph) { pe.dataset.h = ph; pe.innerHTML = ph; }
  $('#bFeedScope').textContent = own ? 'Your teams, pickets and convoys. Movement Control sees the same updates.' : 'What ' + B.name + ' reports, as Movement Control receives it';
  renderFeed('bFeed', B.id);
}

/* ---------- convoy screens: phase stepper, route organisation, field terminals, vehicles ---------- */
function phasesOf(P, now) {
  const T = TLof(P.id); const c = cstate(P, now); const ks = P.units.map(u => stepOf(P.id, u.id, now)); const pks = P.pickets.map(pk => stepOf(P.id, pk.id, now));
  const st = (ent, k) => stepTimes(P.id, ent, now)[k]; const maxT = a => a.length && a.every(x => x != null) ? Math.max(...a) : null;
  const rel = T.events.find(e => e.kind === 'release' && e.t <= now);
  const ph = [
    { l: 'Route clearance', done: ks.every(k => k >= 3), now: ks.some(k => k >= 1) && !ks.every(k => k >= 3), t: maxT(P.units.map(u => st(u.id, 3))) },
    { l: 'Pickets in position', done: !pks.length || pks.every(k => k >= 3), now: pks.some(k => k >= 1) && !pks.every(k => k >= 3), t: maxT(P.pickets.map(pk => st(pk.id, 3))) },
    { l: 'Convoy released', done: !!rel || c.departed, now: false, t: rel ? rel.t : null },
    { l: c.cancelled ? 'Cancelled · returning' : 'Convoy on the move', done: c.arrived, now: c.departed && !c.arrived, t: c.arrived ? (c.cancelled ? c.cancelled.back : T.arrived) : null, bad: !!c.cancelled },
    { l: 'Pickets withdrawn', done: (!pks.length || pks.every(k => k >= 5)) && ks.every(k => k >= 6), now: pks.some(k => k === 4), t: null }
  ];
  if (!ph[2].done && ph[0].done && ph[1].done) ph[2].now = true;
  return ph;
}
function renderPhase() {
  const P = plan(CV.id); if (!P) return; const head = $('.cpage .cvbar') || $('.cpage .side .head'); if (!head) return; let el = $('#cvPhase'); if (!el) { el = document.createElement('div'); el.id = 'cvPhase'; el.className = 'phase'; head.appendChild(el); }
  const h = phasesOf(P, tOf(P.id)).map(p => '<div class="ph1 ' + (p.bad ? 'bad ' : '') + (p.done ? 'done' : p.now ? 'now' : '') + '">' + esc(p.l) + '<time>' + (p.t != null ? hhmm(p.t) : p.now ? 'in progress' : '—') + '</time></div>').join(''); if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; }
}
unitsHTML = (function (orig) { return function (P, now) {
  let h = '<div class="sec-title" style="margin-top:0">Route organisation · who clears what</div><div class="explain">Each <b>BD team</b> clears its own stretch of road. As a stretch is cleared, that team drops off the <b>pickets</b> that guard it at <b>safe points</b> on high ground. The bar below is the route from ' + esc(P.from) + ' (A) to ' + esc(P.to) + ' (B).</div>' + routeOrgHTML(planOrgData(P, now));
  if (CV.level === 'bde' && AUTH.role === 'bde') h += '<div class="box" style="background:#fffaf0;border-color:#ecd9a6"><h2 style="margin-bottom:4px">Field terminal simulators</h2><div class="small muted">Act as people in the field to see how their reports reach you. What they send waits in your inbox at the top of this panel until you confirm it. These are handsets, not dashboards.</div><div class="fterm">' + P.units.map(u => '<a class="btn" href="#/unit/' + P.id + '/' + u.id + '">' + esc(u.name) + ' handset</a>').join('') + '<a class="btn" href="#/cmd/' + P.id + '">Convoy commanders</a>' + (P.pickets.length ? '<select class="btn" id="pkTerm" style="min-height:32px"><option value="">Picket handset…</option>' + P.pickets.slice(0, 200).map(pk => '<option value="' + pk.id + '">' + esc(pk.name) + ' · ' + esc((spOf(P, pk) || {}).label || '') + '</option>').join('') + '</select>' : '') + '</div></div>';
  return h + '<div class="sec-title">BD team status and route condition</div>' + orig(P, now);
}; })(unitsHTML);
vehiclesHTML = (function (orig) { return function (P, now, c) { return '<div class="sec-title" style="margin-top:0">Order of march</div><div class="march">' + P.vehicles.map((v, i) => '<div class="mv1">' + MILV.img(v.type, 56) + '<span>V' + v.n + (i === 0 ? ' · 1st cdr' : i === P.vehicles.length - 1 ? ' · 2nd cdr' : '') + '</span><em>' + esc(MILV.name(v.type)) + '</em></div>').join('') + '</div>' + orig(P, now, c); }; })(vehiclesHTML);
renderConvoy = (function (orig) { return function (force) { orig(force); const s = $('#pkTerm'); if (s && !s.onchange) s.onchange = () => { if (s.value) go('#/picket/' + CV.id + '/' + s.value); }; }; })(renderConvoy);
legendHTML = function (extra) {
  return '<button class="lx" title="Hide legend" onclick="this.parentNode.classList.add(\'collapsed\')">×</button><button class="lshow" onclick="this.parentNode.classList.remove(\'collapsed\')">Show legend</button><div class="lt">Convoy vehicles</div>'
    + '<div class="r">' + MILV.img('S/D Cabin (EAP)', 30) + 'S/D Cabin (gold ring = 1st / 2nd commander)</div><div class="r"><span class="jdot">J</span>Jammer vehicle (WB-300; M = MP-300)</div><div class="r">' + MILV.img('TCV (EAP)', 30) + 'TCV (troops)</div><div class="r">' + MILV.img('5 Ton', 30) + '5 Ton / 2½ Ton (soft skin)</div><div class="r">' + MILV.img('Fuel tanker', 30) + 'Fuel tanker</div><div class="r">' + MILV.img('Recovery vehicle', 30) + 'Recovery · ' + MILV.img('Ambulance', 30) + 'Ambulance</div>'
    + '<div class="lt">Teams and pickets</div><div class="r">' + MILV.img('Bomb disposal vehicle', 30) + 'BD team MRAP (ring = team colour)</div><div class="r"><span style="display:inline-block;width:22px;height:10px;background:#7e57c2;opacity:.55"></span>BD team area · dark = cleared</div><div class="r">' + UI.person('#188038') + 'Picket: one soldier at the post</div><div class="r">' + UI.person('#6f7a72', true) + 'Planned post, soldier not dropped off yet</div><div class="r">' + MILV.img('S/D Cabin (team)', 30) + 'Picket team vehicle</div><div class="r">' + IC.dotc('#d93025') + 'Reported problem</div><div class="r"><span style="display:inline-block;width:20px;height:6px;background:#1a73e8;border-radius:3px"></span>Route (dashed = off-road)</div>' + (extra || '');
};
function addFieldBar(kind, P, ent) {
  const sec = $('#' + (kind === 'pk' ? 'picket' : kind)); let bar = $('.fieldbar', sec); if (!bar) { bar = document.createElement('div'); bar.className = 'fieldbar'; sec.prepend(bar); } sec.classList.add('field');
  const who = kind === 'unit' ? (P.units.find(u => u.id === ent) || {}).name : kind === 'cmd' ? 'the convoy commanders' : (P.pickets.find(p => p.id === ent) || {}).name;
  bar.innerHTML = '<span>📟</span><span><b>Field terminal simulator</b> — this is what ' + esc(who || '') + '’s handset shows for ' + esc(P.name) + '. Everything sent from here goes to <b>' + esc(P.brigade.name) + '</b>, which confirms it for every screen.</span><a class="btn" href="#/brigade/' + P.id + '">← Back to ' + esc(P.brigade.name) + ' · ' + esc(P.name) + '</a>';
}

/* ---------- convoy screen layout: full-width command bar + map + wide side panel ---------- */
buildConvoy = (function (orig) { return function (id, level) {
  orig(id, level); const root = $(level === 'bde' ? '#brigade' : '#convoy'); const cp = $('.cpage', root); if (!cp) return; const head = $('.side .head', cp); if (!head) return; const side = $('.side', cp);
  const rb = $('#relBox', head); if (rb) side.insertBefore(rb, $('#cvAlerts', side));
  const idb = document.createElement('div'); idb.className = 'cvid'; for (const s of ['.back', '.titlerow', '.desc']) { const e = $(s, head); if (e) idb.appendChild(e); }
  const acts = $('.bigbtns', head); head.innerHTML = ''; head.className = 'head cvbar'; head.appendChild(idb);
  const ph = document.createElement('div'); ph.id = 'cvPhase'; ph.className = 'phase'; head.appendChild(ph);
  if (acts) { acts.className = 'cvacts'; head.appendChild(acts); }
  const d = $('.desc', idb); if (d) { d.title = 'Click to show the full briefing'; d.onclick = () => d.classList.toggle('open'); }
  cp.prepend(head);
}; })(buildConvoy);
function cvColVar(col) { return { green: 'var(--green)', red: 'var(--red)', amber: 'var(--amber)', blue: 'var(--blue)', navy: 'var(--navy)', grey: '#8a948c' }[col] || 'var(--navy)'; }
convoyNowHTML = function (P, now, c) {
  const T = TLof(P.id); const n = c.n; const L = P.L; const pos = c.cancelled ? c.sT : c.sL; const pct = c.departed ? Math.round(clamp(pos / L, 0, 1) * 100) : 0;
  const tailV = c.departed && !c.backed && !c.stale ? (T.sOf(n - 1, now) - T.sOf(n - 1, now - 1)) * 0.06 : 0;
  const state = !c.departed ? 'Waiting at ' + P.from : c.backed ? 'Back at ' + P.from : c.cancelled ? (c.stopped ? 'Turning round' : 'Returning to ' + P.from) : c.arrived ? 'Arrived at ' + P.to : c.stale ? 'Position not updating' : c.speed > 1 ? 'Moving · ' + Math.round(c.speed) + ' km/h' : c.cpAt ? 'Halted at ' + c.cpAt.id + ' ' + c.cpAt.name : 'Stopped at km ' + km(c.sL);
  const where = !c.departed ? 'Planned departure ' + hhmm(T.dep) + ' · ' + n + ' vehicles ready' : c.arrived ? (c.backed ? 'All ' + n + ' vehicles back at ' + hhmm(c.cancelled.back) : 'All ' + n + ' vehicles in at ' + hhmm(T.arrived)) : 'km ' + km(c.sL) + ' of ' + km(L) + ' · after ' + c.prev.name + ', before ' + c.next.name;
  const tele = c.departed ? teleOf(P, 0, T.tracks[P.id + ':V1'].lastFix(now)) : null;
  const nextTxt = c.cancelled ? (c.backed ? '—' : P.from) : c.arrived ? '—' : c.nextCP.id;
  const nextSub = c.cancelled ? (c.eta && !c.backed ? 'back ~' + hhmm(c.eta) : 'returned') : c.arrived ? 'journey complete' : esc(c.nextCP.name) + (c.eta ? ' · ~' + hhmm(c.eta) : '');
  let h = '';
  if (c.cancelled && false) h += '<div class="cancelbanner"><b>' + (c.backed ? 'CANCELLED — convoy back at ' + esc(P.from) : 'CANCELLED — convoy returning to ' + esc(P.from)) + '</b><span>' + hhmm(c.cancelled.t) + ' · ' + esc(c.cancelled.reason) + ' · at km ' + km(c.cancelled.s) + '</span><p>' + (c.backed ? 'All ' + n + ' vehicles back at ' + hhmm(c.cancelled.back) + '.' : 'Expected back about ' + (c.cancelled.back ? hhmm(c.cancelled.back) : '—') + '. Standing rule: any non-technical incident cancels the movement.') + '</p></div>';
  // live situation
  h += '<section class="sit" style="--sc:' + cvColVar(c.col) + '"><div class="sit-top"><span class="sdot' + (c.departed && !c.arrived && !c.stopped ? ' live' : '') + '"></span><div class="grow"><div class="eyebrow">Live situation' + (c.departed ? ' · GPS ' + hhmm(c.fix) + (c.stale ? ' (old)' : '') : '') + '</div><b class="st">' + esc(state) + '</b><div class="where">' + esc(where) + '</div>' + (c.cancelled ? '<div class="cx">Cancelled ' + hhmm(c.cancelled.t) + ' at km ' + km(c.cancelled.s) + ' because of “' + esc(c.cancelled.reason) + '”. ' + (c.backed ? 'All ' + n + ' vehicles back ' + hhmm(c.cancelled.back) + '.' : 'Expected back about ' + (c.cancelled.back ? hhmm(c.cancelled.back) : '—') + '.') + '</div>' : '') + '</div></div>'
    + '<div class="sit-prog"><div class="bar"><i style="width:' + pct + '%"></i></div><div class="lbl"><span>' + esc(P.from) + '</span><span class="num">' + pct + '% of ' + km(L) + ' km</span><span>' + esc(P.to) + '</span></div></div>'
    + '<div class="stats"><div><span>Speed</span><b class="num">' + (tele && !c.stale && !c.arrived ? Math.round(tele.spd) : '—') + '</b><i>km/h · limit ' + (P.rules.speedLimit || 50) + '</i></div>'
    + '<div><span>Covered</span><b class="num">' + (c.departed ? km(pos) : '0.0') + '</b><i>of ' + km(L) + ' km</i></div>'
    + '<div><span>Next stop</span><b class="num">' + esc(nextTxt) + '</b><i>' + nextSub + '</i></div>'
    + '<div><span>' + (c.departed ? 'Departed' : 'Departs') + '</span><b class="num">' + hhmm(T.dep) + '</b><i>' + (T.dep > P.dep + 1 ? 'planned ' + hhmm(P.dep) : 'on plan') + '</i></div></div></section>';
  // route strip
  h += '<section class="card2"><div class="c2h"><span>Route progress</span><span>▲ pickets · ▢ checkpoints</span></div>' + stripHTML(P, now) + '</section>';
  // commanders
  const leadTxt = !c.departed ? 'At ' + P.from : c.stale ? 'No new position since ' + hhmm(c.fix) : c.backed ? 'At ' + P.from : c.arrived ? 'At ' + P.to : c.speed > 1 ? (c.cancelled ? 'Going back · ' : 'Leading · ') + Math.round(c.speed) + ' km/h' : 'Stopped at km ' + km(c.sL);
  const tailTxt = !c.departed ? 'At ' + P.from : c.stale ? '—' : c.backed ? 'At ' + P.from : c.cancelled ? (tailV < -1 ? 'Leading the way back · ' + Math.round(-tailV) + ' km/h' : 'Turning round at km ' + km(c.sT)) : c.arrived ? 'At ' + P.to : tailV > 1 ? 'Moving · ' + km(c.sL - c.sT) + ' km behind' : 'Stopped at km ' + km(c.sT);
  const cm = (role, name, v, txt) => '<div class="cmdr">' + MILV.img(v.type, 48) + '<div><div class="eyebrow">' + role + ' · vehicle ' + v.n + '</div><b>' + esc(name) + '</b><div class="small muted">' + esc(txt) + '</div></div></div>';
  h += '<div class="cmdrs">' + cm('1st commander', P.cmd1, P.vehicles[0], leadTxt) + cm('2nd commander', P.cmd2, P.vehicles[n - 1], tailTxt) + '</div>';
  // last message from the convoy
  const ce = eventsOf(P.id, now).filter(e => /commander \(/.test(e.by || '')); const lm = ce[ce.length - 1];
  h += '<section class="card2 msg"><div class="c2h"><span>Last message from the convoy</span><span class="num">' + (lm ? hhmm(lm.t) : '') + '</span></div>' + (lm ? '<div class="quote"><b>' + esc(lm.by.replace(/ \(.*\)/, '')) + ':</b> ' + esc(lm.text) + '</div>' : '<div class="small muted">Nothing yet. The commanders report when they leave, at each checkpoint and on arrival.</div>') + '</section>';
  // key moments + ground situation
  const km2 = keyMoments(P, now); const clear = P.units.filter(u => stepOf(P.id, u.id, now) >= 3).length, back = P.units.filter(u => stepOf(P.id, u.id, now) >= 6).length, inpos = P.pickets.filter(pk => stepOf(P.id, pk.id, now) === 3).length;
  h += '<section class="card2"><div class="c2h"><span>Key moments</span><span>' + km2.filter(m => m.done).length + ' of ' + km2.length + ' done</span></div><ul class="tl">' + km2.map(m => '<li class="' + (m.done ? 'done' : '') + '"><span class="tm">' + (m.t !== null ? hhmm(m.t) : '--:--') + '</span>' + esc(m.text) + '</li>').join('') + '</ul></section>';
  h += '<section class="card2"><div class="c2h"><span>Ground situation</span><span>set by ' + esc(P.brigade.name) + '</span></div><div class="gs"><div><b class="num">' + clear + '/' + P.units.length + '</b><span>areas cleared</span></div><div><b class="num">' + inpos + '/' + P.pickets.length + '</b><span>pickets in position</span></div><div><b class="num">' + back + '/' + P.units.length + '</b><span>BD teams back</span></div></div>' + routeTableHTML(P, now, false) + '</section>';
  const j = journeyHTML(P, now, c); if (j) h += '<details class="more card2"' + (S.keepJourney ? ' open' : '') + '><summary>Tracker details · fuel, braking, stops</summary>' + j.replace(/<div class="sec-title">[^<]*<\/div>/, '') + '</details>';
  h += '<section class="facts"><div><span>Call sign</span><b>' + esc(P.callsign) + '</b></div><div><span>Recovery</span><b>' + (P.recovery ? 'Vehicle ' + P.recovery : 'None') + '</b></div><div><span>Medical help</span><b>' + esc(P.medical) + '</b></div></section>';
  return h;
};
// keep the tracker-details section open across the panel's periodic redraws
document.addEventListener('toggle', e => { if (e.target.matches && e.target.matches('details.more')) S.keepJourney = e.target.open; }, true);

/* ======================================================================
   Side panel v2: fewer tabs, one card per team/picket, plain-language actions
   ====================================================================== */
const TABS_V2 = { bde: [['now', 'Overview', 'Where the convoy is and what happens next'], ['units', 'Teams', 'BD teams, their stretch of road and safe points'], ['pickets', 'Pickets', 'Every picket, grouped by safe point'], ['vehicles', 'Vehicles', 'Convoy vehicles, crew and BD team people'], ['log', 'Activity', 'Everything that happened, newest first'], ['edit', 'Edit plan', 'Change names, times, crew, vehicles and people']], sec: [['now', 'Overview', 'Where the convoy is and what happens next'], ['units', 'Teams', 'BD teams, their stretch of road and safe points'], ['pickets', 'Pickets', 'Every picket, grouped by safe point'], ['vehicles', 'Vehicles', 'Convoy vehicles, crew and BD team people'], ['log', 'Activity', 'Everything that happened, newest first']] };
buildConvoy = (function (orig) { return function (id, level) {
  orig(id, level); const nav = $('#cvTabs'); if (!nav) return;
  const tabs = TABS_V2[level === 'bde' ? 'bde' : 'sec']; S.tab = 'now'; const lg = $('.cpage .legend'); if (lg && window.innerWidth < 1500) lg.classList.add('collapsed');
  nav.innerHTML = tabs.map(([k, l, d]) => '<button data-t="' + k + '" title="' + d + '">' + l + '</button>').join('');
  $$('#cvTabs button').forEach(b => b.onclick = () => { S.tab = b.dataset.t; renderConvoy(true); const s = $('.cpage .side'); const t = $('#cvTabs'); if (s && t && s.scrollTop > t.offsetTop) s.scrollTop = t.offsetTop; });
}; })(buildConvoy);
const isBdeView = () => CV.level === 'bde' && AUTH.role === 'bde';
const lead = t => '<p class="lead2">' + t + '</p>';

/* ---- action strip above the tabs (brigade): release + field reports ---- */
function releaseHTML(P, now, ready, notBack) {
  const pkUp = P.pickets.filter(pk => stepOf(P.id, pk.id, now) === 3).length; const late = now >= P.dep;
  if (notBack && !late) return '<div class="act act-wait"><div class="act-t"><b>' + esc(P.name) + ' is waiting at ' + esc(P.from) + '</b><span>Planned departure ' + hhmm(P.dep) + '. Release becomes available when all BD teams are back — now <b>' + (P.units.length - notBack) + ' of ' + P.units.length + '</b> back, <b>' + pkUp + ' of ' + P.pickets.length + '</b> pickets in position.</span></div><button class="lnk" id="relBtn" title="Release before every team is back (you will be asked to confirm)">Release early…</button></div>';
  return '<div class="act act-go"><div class="act-t"><b>' + (notBack ? 'Departure time reached — ' + notBack + ' team' + (notBack > 1 ? 's' : '') + ' still out' : 'Ready to release ' + esc(P.name)) + '</b><span>' + (ready ? 'The convoy reported ready at ' + hhmm(ready.t) + '. ' : '') + (P.units.length - notBack) + ' of ' + P.units.length + ' BD teams back · ' + pkUp + ' of ' + P.pickets.length + ' pickets in position.</span></div><button class="tbtn primary" id="relBtn">Release convoy</button></div>';
}
inboxHTML = function (P, now) {
  const list = pendingInbox(P, now); if (!list.length) return '';
  return '<div class="act act-in"><div class="act-t"><b>' + list.length + ' field report' + (list.length > 1 ? 's' : '') + ' to confirm</b><span><b>Confirm</b> puts the reported status on every screen. <b>Dismiss</b> keeps the current status.</span></div></div>'
    + list.map(x => '<div class="inrow"><span class="num">' + hhmm(x.t) + '</span><div><b>' + esc(x.from) + '</b> reports: ' + esc(x.text.replace(x.from + ': ', '')) + '</div><div class="ibtns"><button class="tbtn primary" data-iok="' + x.id + '">Confirm</button><button class="tbtn" data-ino="' + x.id + '">Dismiss</button></div></div>').join('');
};

/* ---- Teams & route ---- */
unitsHTML = function (P, now) {
  const bde = isBdeView(); const T = TLof(P.id); const org = planOrgData(P, now);
  let h = lead(bde ? 'Each BD team clears its stretch of road, then drops off its pickets at safe points. Teams phone you; <b>you mark each step</b> and every screen updates.' : 'Each BD team clears its stretch of road, then drops off its pickets at safe points. Steps are confirmed by ' + esc(P.brigade.name) + '.');
  h += '<section class="card2"><div class="c2h"><span>Route at a glance</span><span>' + esc(P.from) + ' → ' + esc(P.to) + ' · ' + km(P.L) + ' km</span></div>' + routeOrgHTML(Object.assign({}, org, { part: 'lane' })) + '</section>';
  P.units.forEach((u, i) => {
    const col = UCOL[i % UCOL.length]; const k = stepOf(P.id, u.id, now); const st = stepTimes(P.id, u.id, now); const cu = clearedUpTo(P, u, now); const pct = Math.round((cu - u.a) / Math.max(1, u.b - u.a) * 100);
    const pks = P.pickets.filter(p => p.unit === u.id); const placed = pks.filter(p => stepOf(P.id, p.id, now) === 3).length; const sps = org.sps.filter(sp => sp.uidx === i);
    const rc = routeCond(P, u, now); const q = T.tracks[u.id].gps(now); const out = k >= 1 && !(k >= 6 && now > T.tracks[u.id].end() + 1); const red = openAlerts(P.id, now).filter(a => a.unit === u.id && a.sev === 'red').length;
    const pill = '<span class="pill ' + (red ? 'red' : k === 0 || k >= 6 ? 'grey' : k >= 3 ? 'green' : 'navy') + '">' + esc(red ? red + ' problem open' : U_STEPS[k]) + '</span>';
    h += '<section class="tcard" style="--c:' + col + '"><div class="tc-h"><span class="sw"></span><div class="grow"><b>' + esc(u.name) + '</b><span>' + esc(u.cdr) + ' · ' + u.strength + ' people · ' + u.team.vehicles.length + ' vehicles</span></div>' + pill + '</div>'
      + '<div class="tc-k"><span>Clears <b>km ' + km(u.a) + ' → ' + km(u.b) + '</b></span><span class="num">' + pct + '% cleared</span></div><div class="prog"><i style="width:' + pct + '%;background:' + col + '"></i></div>'
      + '<div class="tc-facts"><span>Road: <span class="pill ' + rc.col + '">' + esc(rc.cond) + '</span></span><span>Pickets: <b>' + placed + '/' + pks.length + '</b> in position</span><span>' + (out ? 'GPS ' + hhmm(q.fix) + (q.v > 1 ? ' · moving ' + Math.round(q.v) + ' km/h' : ' · stopped') : 'At ' + esc(P.brigade.base)) + '</span></div>'
      + (sps.length ? '<div class="rsp">' + sps.slice(0, 12).map(sp => '<span class="spchip" title="' + esc(sp.pickets.map(p => p.name + (p.status ? ': ' + p.status : '')).join('\n')) + '">' + UI.shield(col) + '<b>' + esc(sp.id) + '</b> ' + esc(sp.name) + ' · ' + sp.pickets.length + ' picket' + (sp.pickets.length > 1 ? 's' : '') + '</span>').join('') + (sps.length > 12 ? '<span class="spchip">+' + (sps.length - 12) + ' more</span>' : '') + '</div>' : '')
      + '<div class="tc-a">' + (bde && k < 6 ? '<button class="tbtn primary" data-uset="' + u.id + '" data-k="' + (k + 1) + '" title="Use this when ' + esc(u.name) + ' tells you it has reached this step">Mark as “' + esc(U_STEPS[k + 1]) + '”</button>' : '') + '<button class="tbtn" data-show="' + q.x + ',' + q.y + '">Show on map</button>' + (st[k] !== undefined ? '<span class="tiny muted">' + esc(U_STEPS[k]) + ' since ' + hhmm(st[k]) + '</span>' : '') + '</div>'
      + (bde ? '<details class="tc-road"><summary>Report the road condition in this area</summary><div class="rrow"><select data-rcond="' + u.id + '">' + Object.keys(ROUTE_CONDS).filter(c => c !== 'Problem reported').map(c => '<option ' + (c === rc.cond ? 'selected' : '') + '>' + c + '</option>').join('') + '</select><input type="text" data-rnote="' + u.id + '" placeholder="Note (optional)"><button class="tbtn" data-rset="' + u.id + '">Save</button></div></details>' : '')
      + '</section>';
  });
  h += routeOrgHTML(Object.assign({}, org, { part: 'matrix' }));
  if (bde) h += '<details class="card2 fterm-d"><summary>Practice: act as someone in the field</summary><p class="small muted">Open a team\'s, picket\'s or the commanders\' handset to send a report as they would. It arrives in the <b>field reports to confirm</b> box above the tabs.</p><div class="fterm">' + P.units.map(u => '<a class="btn" href="#/unit/' + P.id + '/' + u.id + '">' + esc(u.name) + '</a>').join('') + '<a class="btn" href="#/cmd/' + P.id + '">Convoy commanders</a>' + (P.pickets.length ? '<select class="btn" id="pkTerm"><option value="">A picket…</option>' + P.pickets.slice(0, 200).map(pk => '<option value="' + pk.id + '">' + esc(pk.name) + ' · ' + esc((spOf(P, pk) || {}).label || '') + '</option>').join('') + '</select>' : '') + '</div></details>';
  return h;
};

/* ---- Pickets ---- */
const PK_MARK = ['', 'Moving out with its team', 'Dropped off at its site', 'In position', 'Coming back', 'Back at the brigade'];
function picketsTabHTML(P, now) {
  const bde = isBdeView(); const sts = P.pickets.map(pk => picketStatus(P, pk, now)); const cnt = c => sts.filter(s => s.col === c).length;
  let h = lead(bde ? 'Pickets phone you every ' + P.rules.reportEvery + ' minutes. Open a picket to log a check-in or change its status.' : 'Pickets report to ' + esc(P.brigade.name) + ' every ' + P.rules.reportEvery + ' minutes. Problems reach you at once.');
  h += '<div class="pksum"><div class="g"><b>' + cnt('green') + '</b>in position</div><div class="b"><b>' + (cnt('blue') + cnt('navy')) + '</b>moving</div><div class="a"><b>' + cnt('amber') + '</b>report overdue</div><div class="r"><b>' + cnt('red') + '</b>problem</div><div><b>' + cnt('grey') + '</b>not out / back</div></div>';
  const sps = planSafePoints(P); const many = P.pickets.length > 40;
  for (const sp of sps) { const ui = P.units.findIndex(u => u.id === sp.unit);
    h += '<div class="spgroup"><div class="sph2">' + UI.shield(UCOL[ui % UCOL.length]) + '<b>' + esc(sp.id) + ' · ' + esc(sp.name) + '</b><span>km ' + km(sp.a) + (sp.b - sp.a > 50 ? '–' + km(sp.b) : '') + ' · ' + esc((P.units[ui] || {}).name || '') + '</span></div><ul class="list">' + sp.pickets.map(x => many && S.openPk !== x.pk.id ? picketRow(P, x.pk, now) : picketItem(P, x.pk, now)).join('') + '</ul></div>'; }
  return h;
}
function picketRow(P, pk, now) { const st = picketStatus(P, pk, now); return '<li id="pk-' + pk.id + '" data-pk="' + pk.id + '"><div class="lhead">' + UI.person(PCOL[st.col], st.k < 2) + '<div class="grow"><b>' + pk.name + ' · ' + esc(pkWho(pk)) + '</b> <span class="small" style="color:' + PCOL[st.col] + '">' + esc(st.label) + '</span></div><span class="faint">▾</span></div></li>'; }
picketItem = function (P, pk, now) {
  const bde = isBdeView(); const T = TLof(P.id); const st = picketStatus(P, pk, now); const times = stepTimes(P.id, pk.id, now); const u = P.units.find(x => x.id === pk.unit); const tr = T.tracks[pk.id]; const q = tr.gps(now); const open = S.openPk === pk.id; const c = cstate(P, now);
  const reps = eventsOf(P.id, now).filter(e => e.ent === pk.id && (e.kind === 'routine' || e.kind === 'live' || e.kind === 'report')); const lr = lastReportOf(P.id, pk, now);
  let h = '<li id="pk-' + pk.id + '" data-pk="' + pk.id + '" class="' + (open ? 'open' : '') + '"><div class="lhead">' + UI.person(PCOL[st.col], st.k < 2) + '<div class="grow"><b>' + pk.name + ' · ' + esc(pkWho(pk)) + '</b> <span class="faint small">km ' + km(pk.s) + '</span><div class="small" style="color:' + PCOL[st.col] + ';font-weight:600">' + esc(st.label) + '</div></div><span class="faint">' + (open ? '▴' : '▾') + '</span></div>';
  if (!open) return h + '</li>';
  h += '<div class="lbody"><div class="pkstep">' + PK_STEPS.slice(1).map((s, i) => { const k = i + 1; return '<div class="' + (st.k > k ? 'done' : st.k === k ? 'now' : '') + '"><i></i><span>' + esc(PK_MARK[k]) + '</span><time>' + (times[k] !== undefined ? hhmm(times[k]) : '') + '</time></div>'; }).join('') + '</div>';
  h += '<dl class="kv2"><dt>Watches</dt><dd>km ' + km(pk.watchA) + ' – ' + km(pk.watchB) + '</dd><dt>Placed by</dt><dd>' + esc(u.name) + '</dd><dt>Check-ins</dt><dd>' + (reps.length ? reps.length + ' received' : 'none yet') + (lr !== null && st.k === 3 ? ' · last heard ' + hhmm(lr) + ' · next due ' + hhmm(lr + P.rules.reportEvery) : '') + '</dd><dt>Vehicle</dt><dd>' + tr.reg + ' · ' + (st.k === 0 ? 'at the brigade' : st.k === 5 && now > tr.end() ? 'back at the brigade' : 'GPS ' + hhmm(q.fix)) + ' <button class="lnk" data-show="' + q.x + ',' + q.y + '">Show on map</button></dd></dl>';
  if (bde) { const done = c.arrived || c.backed; let a = '';
    if (st.k < 3) a = '<button class="tbtn primary" data-pkset="' + pk.id + '" data-k="' + (st.k + 1) + '">Mark as “' + PK_MARK[st.k + 1] + '”</button>';
    else if (st.k === 3) a = '<button class="tbtn primary" data-pkquiet="' + pk.id + '" title="The picket phoned in and all is quiet">Log check-in: all quiet</button><button class="tbtn warn" data-pksilent="' + pk.id + '" title="You called and the picket did not answer — raises an alert">Not answering</button>' + (done ? '<button class="tbtn" data-pkset="' + pk.id + '" data-k="4">Withdraw picket</button>' : '<button class="lnk" data-pkset="' + pk.id + '" data-k="4" title="Normally pickets withdraw after the convoy has arrived">Withdraw early</button>');
    else if (st.k === 4) a = '<button class="tbtn primary" data-pkset="' + pk.id + '" data-k="5">Mark as “Back at the brigade”</button>';
    if (a) h += '<div class="tc-a">' + a + '</div>';
    if (pendingFor(P, pk.id, now).length) h += '<div class="tiny" style="color:var(--amber);margin-top:4px">A report from this picket is waiting in “field reports to confirm” above.</div>'; }
  const where = st.k === 0 ? 'At the brigade' : st.k >= 5 ? 'Back at the brigade' : st.k === 1 ? 'With the BD team' : 'With the picket';
  h += '<details class="more"><summary>People (' + pk.members.length + ')</summary><table class="t"><tr><th>Name</th><th>Role</th><th>Where</th></tr>' + pk.members.map(m => '<tr><td>' + esc(m.rank + ' ' + m.name) + '</td><td class="small">' + esc(m.role) + '</td><td class="small">' + where + '</td></tr>').join('') + '</table></details>';
  return h + '</div></li>';
};

/* ---- Vehicles & people ---- */
vehiclesHTML = (function (orig) { return function (P, now, c) { let p = peopleHTML(P, now); const i = p.indexOf('<div class="sec-title">Pickets</div>'); if (i > 0) p = p.slice(0, i); for (const t of Object.keys(MILV.SPEC)) p = p.split('× ' + esc(t) + '<').join('× ' + esc(MILV.name(t)) + '<'); return orig(P, now, c) + '<div class="sec-title" style="margin-top:20px">People</div>' + p; }; })(vehiclesHTML);

/* ---- Activity log ---- */
function logCat(e) { if (e.kind === 'progress' || e.kind === 'routine') return 'routine'; if (e.kind === 'alert' || e.kind === 'ack' || e.sev === 'red' || e.sev === 'amber') return 'alerts'; if (e.kind === 'gps' || e.kind === 'convoy' || e.kind === 'release' || e.kind === 'cancel' || /commander \(/.test(e.by || '')) return 'convoy'; if (/^PK/.test(e.ent || '')) return 'pickets'; if (e.ent && /-U/.test(e.ent)) return 'teams'; return 'brigade'; }
function logHTML(P, now) {
  const keep = S.logFilter; S.logFilter = 'all'; const all = logItems(P, now); S.logFilter = keep; const f = ['all', 'alerts', 'teams', 'pickets', 'convoy', 'brigade'].includes(keep) ? keep : 'all';
  const items = all.filter(e => { const c = logCat(e); if (c === 'routine' && !S.logDetail) return false; return f === 'all' || c === f || (c === 'routine' && S.logDetail && (f === 'all' || (f === 'teams' && e.kind === 'progress') || (f === 'pickets' && e.kind === 'routine'))); });
  const icon = { alerts: UI.alert, teams: UI.team, pickets: UI.picket, convoy: UI.convoy, brigade: UI.brigade, routine: UI.ok };
  let h = '<div class="chips seg">' + [['all', 'All'], ['alerts', 'Alerts'], ['teams', 'BD teams'], ['pickets', 'Pickets'], ['convoy', 'Convoy'], ['brigade', 'Brigade']].map(([k, l]) => '<button data-f="' + k + '" class="' + (f === k ? 'on' : '') + '">' + l + '</button>').join('') + '</div>'
    + '<label class="chk small" style="margin:8px 0 10px"><input type="checkbox" data-logd ' + (S.logDetail ? 'checked' : '') + '> Show routine updates (km-by-km clearance, picket check-ins)</label>';
  if (!items.length) return h + '<div class="feed-empty"><b>Nothing here yet</b>Events appear as the operation runs.</div>';
  let lastH = null; h += '<div class="alog">';
  for (const e of items) { const hr = Math.floor(e.t / 60); if (hr !== lastH) { h += '<div class="alh">' + String(hr).padStart(2, '0') + ':00</div>'; lastH = hr; }
    const actor = (e.via && e.via !== e.by && e.via !== 'phone call' ? e.via : e.by || '').replace(/ \(.*\)/, ''); let txt = evText(e); if (txt.startsWith(actor)) txt = txt.slice(actor.length).replace(/^[:\s]+/, ''); txt = txt.replace(' (vehicle GPS)', '').replace(' (sent to the brigade)', '');
    const c = logCat(e); const relay = e.kind === 'field' ? 'sent to ' + P.brigade.name + ' · waiting for confirmation' : e.via && e.via !== e.by ? (e.via === 'phone call' ? 'by phone, set by ' + e.by : 'confirmed by ' + e.by) : '';
    h += '<div class="ali c-' + c + (e.sev === 'red' ? ' s-red' : e.sev === 'amber' ? ' s-amber' : '') + '"><time>' + hhmm(e.t) + '</time><span class="ic">' + icon[c] + '</span><div><b>' + esc(actor) + '</b> ' + esc(txt.charAt(0).toUpperCase() + txt.slice(1)) + (relay ? '<span class="rl">' + esc(relay) + '</span>' : '') + '</div></div>'; }
  return h + '</div>';
}
renderConvoy = (function (orig) { return function (force) { orig(force); $$('#cvPane [data-logd]').forEach(b => b.onchange = () => { S.logDetail = b.checked; renderConvoy(true); }); }; })(renderConvoy);

/* ---- Edit plan ---- */
editHTML = function (P, now, c) {
  const dis = c.departed ? ' disabled' : ''; const n = P.vehicles.length;
  const mOpts = (sel, filt) => P.crew.members.filter(filt || (() => true)).map(m => '<option value="' + m.id + '" ' + (m.id === sel ? 'selected' : '') + '>' + esc(mStr(m)) + ' · ' + esc(m.role) + '</option>').join('');
  let h = '<div class="edpane">' + lead('Changes save as soon as you leave a field and appear on every screen. Teams and crews belong to ' + esc(P.brigade.name) + ', so changing them affects every convoy that uses them.' + (c.departed ? ' <b>The convoy has left</b>, so departure time, crew and vehicle types are locked.' : ''));
  h += '<section class="card2"><div class="c2h"><span>Convoy details</span></div><label>Name<input type="text" data-ed="name" value="' + esc(P.name) + '"></label><label>Short title<input type="text" data-ed="title" value="' + esc(P.title || '') + '"></label><label>Briefing<textarea data-ed="blurb" rows="3">' + esc(P.blurb || '') + '</textarea></label>'
    + '<div class="grid2"><label>Planned departure<input type="time" data-ed="dep" value="' + hhmm(P.dep) + '"' + dis + '></label><label>Speed limit (km/h)<input type="number" min="20" max="90" data-ed="speedLimit" value="' + (P.rules.speedLimit || 50) + '"></label></div></section>';
  h += '<section class="card2"><div class="c2h"><span>Crew and commanders</span></div><label>Convoy crew<select data-crew' + dis + '>' + SIM.crewsOf(P.brigade.id).map(cr => '<option value="' + cr.key + '" ' + (cr.key === P.crewKey ? 'selected' : '') + '>' + esc(cr.name) + ' (' + cr.members.length + ' people)</option>').join('') + '</select></label>'
    + '<div class="grid2"><label>1st commander · vehicle 1<select data-c1>' + mOpts(P.c1Id, m => m.id !== P.c2Id) + '</select></label><label>2nd commander · vehicle ' + n + '<select data-c2>' + mOpts(P.c2Id, m => m.id !== P.c1Id) + '</select></label></div></section>';
  h += '<section class="card2"><div class="c2h"><span>Vehicles and drivers</span><span>' + n + ' vehicles</span></div>' + P.vehicles.map((v, i) => '<div class="vrow2"><div class="vh">' + MILV.img(v.type, 44) + '<b>Vehicle ' + v.n + '</b>' + (i === 0 ? '<span class="pill blue">1st commander</span>' : i === n - 1 ? '<span class="pill blue">2nd commander</span>' : '') + '</div><div class="grid3"><label>Type<select data-veh-type="' + i + '"' + dis + '>' + Object.keys(SIM.VSPEC).map(t => '<option value="' + t + '" ' + (t === v.type ? 'selected' : '') + '>' + esc(MILV.name(t)) + '</option>').join('') + '</select></label><label>Driver<select data-veh-driver="' + i + '"><option value="">(none)</option>' + mOpts(v.dId, m => m.id !== P.c1Id && m.id !== P.c2Id) + '</select></label><label>Commander' + (i === 0 || i === n - 1 ? '<input type="text" disabled value="' + esc(i === 0 ? P.cmd1 : P.cmd2) + '">' : '<select data-veh-cdr="' + i + '"><option value="">(none)</option>' + mOpts(v.cId, m => m.id !== P.c1Id && m.id !== P.c2Id) + '</select>') + '</label></div></div>').join('') + '</section>';
  h += '<div class="c2h" style="margin:18px 2px 8px"><span>People in the crew and BD teams</span></div>' + groupEditor(P.crew, 'crew', 'Everyone is seated in a vehicle automatically.');
  for (const u of P.units) h += groupEditor(u.team, u.id, 'Pickets are drawn from these people.');
  return h + '</div>';
};

/* ---------- every map follows the live clock: correct fit after layout changes, full moving detail on small maps ---------- */
(function () { const proto = MAPENG.MapView.prototype; const orig = proto.fitBox; proto.fitBox = function (x0, y0, x1, y1, pad) { orig.call(this, x0, y0, x1, y1, pad); const [w, h] = this.size(); this._fit = { box: [x0, y0, x1, y1, pad], w, h, cx: this.cx, cy: this.cy, z: this.zoom }; }; })();
// a map fitted while its panel was hidden or still being laid out is re-fitted once it has its real size (unless the user has moved it)
function refitViews() {
  for (const v of MAPENG.views) { const f = v._fit; if (!f || !v.alive || v.mode !== '2d') continue; const [w, h] = v.size(); if (w < 60 || h < 60) continue; if (Math.abs(w - f.w) < 8 && Math.abs(h - f.h) < 8) continue;
    const untouched = Math.abs(v.cx - f.cx) < 1 && Math.abs(v.cy - f.cy) < 1 && Math.abs(v.zoom - f.z) < 1e-3; if (untouched || f.w < 60 || f.h < 60) v.fitBox(...f.box); else { f.w = w; f.h = h; } }
}
function thumbLen(V, q) { return Math.max(12, Math.min(22, MILV.lenFor(V, q.x, q.y, false) * 0.6)); }
// small maps (convoy cards, Movement Control theatre map, brigade overview, login) draw the same live picture as the convoy's own map, just lighter
drawPlan = (function (orig) { return function (V, P, now, o) {
  o = o || {}; const T = TLof(P.id); if (!o.thumb || !T) return orig(V, P, now, o);
  const g = V.g;
  for (const [i, u] of P.units.entries()) { const cu = clearedUpTo(P, u, now); if (cu > u.a + 5) band(V, P, u.a, cu, UCOL[i % UCOL.length], 0.5, 15); }
  orig(V, P, now, o);
  P.units.forEach((u, i) => { const k = stepOf(P.id, u.id, now); const tr = T.tracks[u.id]; if (k < 1 || (k >= 6 && now > tr.end() + 1)) return; const q = tr.gps(now); const p = V.toScreen(q.x, q.y, 3); if (p) drawTeamMark(V, P, u, i, q, p, k, true); }); drawBDX(V, P, now, true); drawPicketLabels(V, P, now, true);
  drawThumbPickets(V, P, now);
}; })(drawPlan);

/* ---------- BD transport and BD teams on the map ---------- */
const BD_MODES = { column: 'Together · each team in its own vehicle', single: 'Together · one shared vehicle', separate: 'Each team drives to its own area' };
function teamsAboard(P, now) { return P.units.filter(u => { const k = stepOf(P.id, u.id, now); return k === 1 || k === 5; }); }
// a BD team: drawn on foot while it clears its area; while it rides in the BD transport the transport is drawn instead
function drawTeamMark(V, P, u, i, q, v, k, small) {
  const g = V.g; const col = UCOL[i % UCOL.length]; const T = TLof(P.id);
  if (!T.bdx) { const ln = small ? thumbLen(V, q) : MILV.lenFor(V, q.x, q.y, true); MILV.draw(g, v[0], v[1], MILV.screenAng(V, q), 'Bomb disposal vehicle', { len: ln, ring: col }); if (!small) MILV.label(g, v[0], v[1] - ln * 0.62 - 9, 'BD-' + u.teamKey, col); return; }
  if (k === 1 || k >= 5) return;
  const r = small ? 6 : 10; g.save(); g.translate(v[0], v[1]); g.fillStyle = col; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.stroke();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(0, -r * 0.32, r * 0.26, 0, 7); g.fill(); g.beginPath(); g.moveTo(-r * 0.45, r * 0.55); g.quadraticCurveTo(0, -r * 0.15, r * 0.45, r * 0.55); g.closePath(); g.fill(); g.restore();
  if (!small) MILV.label(g, v[0], v[1] - r - 9, 'BD-' + u.teamKey + ' on foot', col);
}
function drawBDX(V, P, now, small) {
  const T = TLof(P.id); if (!T || !T.bdx) return; const tr = T.tracks[T.bdx.id]; if (now <= T.bdx.start || now >= T.bdx.back) return;
  const base = SIM.baseByName(P.brigade.base); const single = T.bdx.mode === 'single'; const n = single ? 1 : P.units.length; const g = V.g; const aboard = teamsAboard(P, now);
  let lead = null;
  for (let j = n - 1; j >= 0; j--) { const q = tr.gps(Math.max(SIM.DAY0, now - j * 0.12)); if (Math.hypot(q.x - base.x, q.y - base.y) < 150) continue; const p = V.toScreen(q.x, q.y, 3); if (!p) continue;
    const len = small ? thumbLen(V, q) : MILV.lenFor(V, q.x, q.y, true); MILV.draw(g, p[0], p[1], MILV.screenAng(V, q), single ? 'TCV (EAP)' : 'Bomb disposal vehicle', { len, ring: single ? '#25432f' : UCOL[j % UCOL.length] }); if (j === 0) lead = { p, len, q }; }
  if (!lead || small) return;
  MILV.label(g, lead.p[0], lead.p[1] - lead.len * 0.62 - 9, 'BD transport' + (aboard.length ? ' · ' + aboard.length + ' team' + (aboard.length > 1 ? 's' : '') : ' · empty'), '#25432f');
  V.hit(lead.p[0], lead.p[1], 14, '<b>BD transport</b> · ' + esc(BD_MODES[T.bdx.mode] || '') + '<br>' + (aboard.length ? 'Aboard: ' + aboard.map(u => esc(u.name)).join(', ') : 'No team aboard — on its way to collect the teams') + '<br>Pickets are not collected by this run; they stay until the convoy has passed.', { type: 'unit', plan: P.id });
}
drawPlan = (function (orig) { return function (V, P, now, o) { orig(V, P, now, o); if (!(o && o.thumb)) { drawBDX(V, P, now, false); drawPicketLabels(V, P, now, false); } }; })(drawPlan);

/* ---------- BD transport in the planner, the Teams tab and Edit plan ---------- */
newDraft = (function (orig) { return function () { const D = orig(); D.bdTransport = 'column'; return D; }; })(newDraft);
const BD_HELP = { column: 'All teams leave the base together in a column of their own vehicles. The column drives along the route and drops each team at the start of its area. On the way back it collects every team; the pickets stay in position.', single: 'All teams leave the base together in one shared vehicle, which drops each team at the start of its area and collects them all on the way back. The pickets stay in position.', separate: 'Each team drives straight from the base to its own area in its own vehicle and comes back on its own. Each picket has its own vehicle.' };
function bdModeHTML(cur, id, disabled) { return '<div class="seg2" id="' + id + '">' + Object.keys(BD_MODES).map(k => '<button type="button" data-bm="' + k + '" class="' + (cur === k ? 'on' : '') + '"' + (disabled ? ' disabled' : '') + '>' + BD_MODES[k] + '</button>').join('') + '</div><p class="note" style="margin:6px 0 0">' + BD_HELP[cur] + '</p>'; }
renderPlan = (function (orig) { return function () {
  orig(); const D = PL.D; const f = $('#plForm'); if (!f || D.step !== 3 || !D.route) return; const mode = D.bdTransport || 'column';
  const note = $('.note', f); if (note) note.insertAdjacentHTML('afterend', '<div class="autobox"><div class="ab-h"><b>How the BD teams get to their areas</b></div><div style="margin-top:8px">' + bdModeHTML(mode, 'bdMode') + '</div></div>');
  $$('#bdMode button', f).forEach(b => b.onclick = () => { D.bdTransport = b.dataset.bm; renderPlan(); });
  if (mode !== 'separate') $$('[data-ul]', f).forEach(s => { const c = s.closest('div'); if (c) c.style.visibility = 'hidden'; });
}; })(renderPlan);
unitsHTML = (function (orig) { return function (P, now) {
  let h = orig(P, now); const T = TLof(P.id); if (!T.bdx) return h;
  const ab = teamsAboard(P, now); const q = T.tracks[T.bdx.id].gps(now); const out = now > T.bdx.start && now < T.bdx.back;
  const card = '<section class="card2"><div class="c2h"><span>BD transport</span><span>' + esc(BD_MODES[T.bdx.mode]) + '</span></div><div class="small">' + (now <= T.bdx.start ? 'Waiting at ' + esc(P.brigade.base) + '. Leaves at ' + hhmm(T.bdx.start) + ' with all ' + P.units.length + ' teams.' : !out ? 'Back at ' + esc(P.brigade.base) + ' since ' + hhmm(T.bdx.back) + ' with all teams. Pickets stay out until the convoy has passed.' : (ab.length ? 'Carrying ' + ab.map(u => esc(u.name)).join(', ') + '.' : 'Empty — waiting to collect teams as they finish.')) + ' Back at base about ' + hhmm(T.bdx.back) + '.</div>'
    + '<div class="tc-a">' + (out ? '<button class="tbtn" data-show="' + q.x + ',' + q.y + '">Show on map</button>' : '') + '</div></section>';
  // drop-off / pick-up times on each team card
  for (const u of P.units) { const ui = T.unitInfo[u.id]; if (!ui) continue; h = h.replace('<span>Pickets: <b>', '<span class="tx">Dropped ' + hhmm(ui.tArr) + ' at km ' + km(u.a) + ' · pick-up ~' + hhmm(ui.pick) + ' at km ' + km(u.b) + '</span><span>Pickets: <b>'); }
  const i = h.indexOf('<section class="tcard"'); return i > 0 ? h.slice(0, i) + card + h.slice(i) : h + card;
}; })(unitsHTML);
editHTML = (function (orig) { return function (P, now, c) {
  const h = orig(P, now, c); const started = now >= TLof(P.id).t0; const box = '<section class="card2"><div class="c2h"><span>How the BD teams travel</span></div>' + bdModeHTML(P.bdTransport || 'column', 'edBdMode', started) + (started ? '<p class="tiny muted" style="margin:6px 0 0">Locked: the BD teams have already left the base.</p>' : '') + '</section>';
  const i = h.indexOf('<section class="card2"><div class="c2h"><span>Crew and commanders'); return i > 0 ? h.slice(0, i) + box + h.slice(i) : h;
}; })(editHTML);
renderConvoy = (function (orig) { return function (force) { orig(force); const P = plan(CV.id); if (!P) return; $$('#edBdMode button').forEach(b => { if (b.onclick) return; b.onclick = () => { if (tOf(P.id) >= TLof(P.id).t0) return; P.bdTransport = b.dataset.bm; S.TL[P.id] = SIM.buildTimeline(P, 0, S.release[P.id], S.cancel[P.id]); liveEvent(P.id, P.brigade.name, 'Updated by the brigade: BD teams travel ' + BD_MODES[P.bdTransport].toLowerCase(), { kind: 'edit', toast: false }); showToast('✓ Saved. BD teams now travel: ' + esc(BD_MODES[P.bdTransport])); render(true); }; }); }; })(renderConvoy);

/* ---------- picket names on every map ---------- */
// labels never overlap: each map frame keeps the boxes already used (V is rebuilt every frame)
function mapLabel(V, x, y, text, col, solid, tip) {
  const g = V.g; g.save(); g.font = '600 11px IBM Plex Sans,system-ui,Arial'; const w = g.measureText(text).width + 12, h = 18; const r = [x, y - h / 2, w, h];
  const used = V._lbl || (V._lbl = []); if (used.some(q => r[0] < q[0] + q[2] + 2 && q[0] < r[0] + r[2] + 2 && r[1] < q[1] + q[3] + 2 && q[1] < r[1] + r[3] + 2)) { g.restore(); return false; }
  used.push(r); g.fillStyle = solid ? col : 'rgba(255,255,255,.95)'; g.strokeStyle = solid ? '#fff' : col; g.lineWidth = 1.2; MAPENG.roundRect(g, r[0], r[1], w, h, 5); g.fill(); g.stroke();
  g.fillStyle = solid ? '#fff' : col; g.textBaseline = 'middle'; g.fillText(text, x + 6, y + 0.5); g.restore();
  if (tip) V.hit(x + w / 2, y, Math.max(10, w / 2), tip); return true;
}
// groups: [{ id, name, items: [{ name, sx, sy, col, info }] }] in screen coordinates
function drawPicketGroups(V, groups) {
  for (const gr of groups) { const it = gr.items; if (!it.length) continue;
    let gap = 1e9; for (let i = 1; i < it.length; i++) gap = Math.min(gap, Math.hypot(it[i].sx - it[i - 1].sx, it[i].sy - it[i - 1].sy));
    const tip = '<b>' + esc(gr.id + ' · ' + gr.name) + '</b><br>' + it.map(x => esc(x.name) + (x.info ? ' — ' + esc(x.info) : '')).join('<br>');
    if (it.length === 1 || gap > 70) { for (const x of it) mapLabel(V, x.sx + 11, x.sy - 1, x.label || x.name, x.col, false, tip); continue; }
    const m = it[Math.floor(it.length / 2)]; const num = x => x.name.replace('Picket ', ''); const names = it.length === 2 ? 'Pickets ' + num(it[0]) + ' & ' + num(it[1]) : 'Pickets ' + num(it[0]) + '–' + num(it[it.length - 1]) + (it.length > 3 ? ' (' + it.length + ')' : '');
    mapLabel(V, m.sx + 11, m.sy - 16, gr.id + ' · ' + names, '#25432f', true, tip);
  }
}
function drawPicketLabels(V, P, now, small) {
  const T = TLof(P.id); if (!T) return; if (small && V.zoom < 3.6 && V.mode !== '3d') return;
  const groups = planSafePoints(P).map(sp => ({ id: sp.id, name: sp.name, items: sp.pickets.map(x => { const pk = x.pk; const st = picketStatus(P, pk, now); if (pk._tPick != null && now >= pk._tPick && st.k >= 4) return null; if (small && (st.k < 2 || st.k > 4)) return null; const pp = T.tracks[pk.id + ':people']; const q = pp ? pp.at(now) : pk; const p = V.toScreen(q.x, q.y, 6); return p ? { name: pk.name, sx: p[0], sy: p[1], col: PCOL[st.col], info: pk.members.length + ' people · ' + st.label } : null; }).filter(Boolean) }));
  drawPicketGroups(V, groups);
}

/* ======================================================================
   One picket = one soldier. Dropped off by its BD team when the clearance reaches the spot, then walks up to the post.
   ====================================================================== */
const pkWho = pk => pk.members && pk.members[0] ? mStr(pk.members[0]) : 'no one assigned';
const u0name = (P, pk) => (P.units.find(u => u.id === pk.unit) || {}).name || 'its BD team';
function personGlyph(g, x, y, r, fill, ring, planned) {
  g.save(); g.translate(x, y); if (planned) g.setLineDash([3, 2]); g.fillStyle = fill; g.strokeStyle = ring; g.lineWidth = planned ? 1.6 : 2; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.stroke(); g.setLineDash([]);
  g.fillStyle = planned ? ring : '#fff'; g.beginPath(); g.arc(0, -r * 0.3, r * 0.27, 0, 7); g.fill(); g.beginPath(); g.moveTo(-r * 0.5, r * 0.6); g.quadraticCurveTo(0, -r * 0.1, r * 0.5, r * 0.6); g.closePath(); g.fill(); g.restore();
}
UI.person = (c, planned) => '<svg viewBox="0 0 20 20" width="20" height="20"><circle cx="10" cy="10" r="8" fill="' + (planned ? '#fff' : c) + '" stroke="' + (planned ? c : '#fff') + '" stroke-width="1.6"' + (planned ? ' stroke-dasharray="3 2"' : '') + '/><circle cx="10" cy="7.4" r="2.2" fill="' + (planned ? c : '#fff') + '"/><path d="M6 14.8Q10 8.8 14 14.8z" fill="' + (planned ? c : '#fff') + '"/></svg>';
// full maps: a planned post before the drop, the soldier (walking or at the post) afterwards
function drawPicketMark(V, P, pk, st, p, now, sel) {
  const g = V.g; const col = PCOL[st.col]; const r = sel ? 11 : 8.5; const team = (P.units.find(u => u.id === pk.unit) || {}).name || '';
  const dropped = pk._tDrop != null && now >= pk._tDrop; if (st.k < 2 && !dropped) { const s = V.toScreen(pk.x, pk.y, 6); if (!s) return; const d = V.toScreen(pk.dropX, pk.dropY, 3);
    if (d) { g.save(); g.strokeStyle = 'rgba(95,99,104,.45)'; g.setLineDash([2, 4]); g.lineWidth = 1; g.beginPath(); g.moveTo(s[0], s[1]); g.lineTo(d[0], d[1]); g.stroke(); g.restore(); }
    personGlyph(g, s[0], s[1], r, 'rgba(255,255,255,.9)', '#6f7a72', true);
    V.hit(s[0], s[1], 14, '<b>' + pk.name + ' · ' + esc(pkWho(pk)) + '</b><br>Planned post — not dropped off yet<br>Rides with ' + esc(team) + ' until the clearance reaches km ' + km(pk.s) + '<br>Ground ' + Math.round(MAPENG.elev(pk.x, pk.y)) + ' m', { type: 'picket', id: pk.id, plan: P.id }); return; }
  if (!p) return; // soldier off-screen on this map
  // the moment of the drop: a ring grows at the roadside where the team lets the soldier off
  if (pk._tDrop != null && now >= pk._tDrop && now < pk._tDrop + 4) { const d = V.toScreen(pk.dropX, pk.dropY, 3); if (d) { const f = (now - pk._tDrop) / 4; g.save(); g.globalAlpha = 1 - f; g.strokeStyle = col; g.lineWidth = 3; g.beginPath(); g.arc(d[0], d[1], 8 + 26 * f, 0, 7); g.stroke(); g.restore(); } }
  personGlyph(g, p[0], p[1], r, st.k < 2 ? PCOL.blue : col, '#fff', false);
  V.hit(p[0], p[1], 14, '<b>' + pk.name + ' · ' + esc(pkWho(pk)) + '</b><br>' + esc(st.label) + '<br>Dropped by ' + esc(team) + ' at km ' + km(pk.s) + ' · watching km ' + km(pk.watchA) + '–' + km(pk.watchB) + '<br>Ground ' + Math.round(MAPENG.elev(pk.x, pk.y)) + ' m', { type: 'picket', id: pk.id, plan: P.id });
}
// small maps: the soldier once dropped
function drawThumbPickets(V, P, now) {
  const T = TLof(P.id); for (const pk of P.pickets) { const k = stepOf(P.id, pk.id, now); if (k < 2 || k > 4) continue; const pp = T.tracks[pk.id + ':people']; const q = pp ? pp.at(now) : pk; const p = V.toScreen(q.x, q.y, 4); if (!p) continue; personGlyph(V.g, p[0], p[1], 5, PCOL[picketStatus(P, pk, now).col], '#fff', false); }
}
// map labels: the soldier's name next to each post (planned posts in grey)
drawPicketLabels = function (V, P, now, small) {
  const T = TLof(P.id); if (!T) return; if (small && V.zoom < 3.6 && V.mode !== '3d') return;
  const groups = planSafePoints(P).map(sp => ({ id: sp.id, name: sp.name, items: sp.pickets.map(x => { const pk = x.pk; const st = picketStatus(P, pk, now); if (pk._tPick != null && now >= pk._tPick && st.k >= 4) return null; if (small && (st.k < 2 || st.k > 4)) return null; const pp = T.tracks[pk.id + ':people']; const dropped = pk._tDrop != null && now >= pk._tDrop; const q = !dropped || !pp ? pk : pp.at(now); const p = V.toScreen(q.x, q.y, 6); return p ? { name: pk.name, label: pk.name.replace('Picket ', 'P') + ' · ' + pkWho(pk), sx: p[0], sy: p[1], col: !dropped ? '#6f7a72' : st.k < 2 ? PCOL.blue : PCOL[st.col], info: pkWho(pk) + ' · ' + st.label } : null; }).filter(Boolean) }));
  drawPicketGroups(V, groups);
};

/* ---------- planner: one soldier per post, chosen from the team that clears that stretch ---------- */
const PK_ROLES = ['Escort', 'Mine clearance', 'Signaller'];
function draftAssign(D) {
  const roster = SIM.teamsOf(D.brigadeId); const used = new Set(D.pickets.map(p => p.memberId).filter(Boolean));
  return D.pickets.map(pk => { const t = roster.find(x => x.key === (D.units[picketUnit(pk)] || {}).teamKey); if (!t) return null; const chosen = pk.memberId && t.members.find(x => x.id === pk.memberId); if (chosen) return chosen;
    const pool = t.members.filter(x => !used.has(x.id) && PK_ROLES.includes(x.role)); const m = pool.filter(x => x.role === 'Escort').concat(pool.filter(x => x.role !== 'Escort'))[0] || null; if (m) used.add(m.id); return m; });
}
applyAutoPickets = (function (orig) { return function (D) { D.pkAuto.people = 1; return orig(D); }; })(applyAutoPickets);
picketStepHTML = function (D) {
  const c = D.pkAuto; if (c.to == null || c.to * 1000 > D.L) c.to = +(D.L / 1000).toFixed(1); const pl = D.route ? autoPlan(D) : null; const avail = availPickets(D);
  let h = '<h2>5. Pickets</h2><p class="note">A <b>picket</b> is <b>one soldier</b> posted beside the route, usually on high ground, to watch the road while the convoy passes. When the BD team clearing that stretch reaches the post, it drops the soldier off on the road and the soldier walks up to the post. Posts close together form a <b>safe point</b>.</p>';
  if (!D.route) return h + '<div class="warn">Draw the route first (step 2).</div>';
  const n = pl.ss.length; const total = (c.replace ? 0 : D.pickets.length) + n; const tooMany = total > MAX_PICKETS;
  h += '<div class="autobox"><div class="ab-h"><b>Automatic placement along the route</b><span>Post one soldier after every fixed distance. You can still add, move or delete posts by hand afterwards.</span></div>'
    + '<label>Post a picket after every</label><div class="seg2" id="pkInt">' + PK_INTERVALS.map(([v, l]) => '<button data-iv="' + v + '" class="' + (c.interval === v ? 'on' : '') + '">' + l + '</button>').join('') + '</div>'
    + (c.interval === 0 ? '<div class="grid2" style="margin-top:6px"><div><label>Custom interval (metres)</label><input type="number" id="pkCustom" min="50" max="50000" step="50" value="' + c.custom + '"></div><div></div></div>' : '')
    + '<div class="grid2"><div><label>Along the route from km</label><input type="number" id="pkFrom" min="0" step="0.1" value="' + (+c.from).toFixed(1) + '"></div><div><label>to km</label><input type="number" id="pkTo" min="0" step="0.1" value="' + (+c.to).toFixed(1) + '"></div></div>'
    + '<label>Where each soldier is posted</label><div class="seg2" id="pkPos"><button data-pos="high" class="' + (c.pos === 'high' ? 'on' : '') + '">Nearest high ground</button><button data-pos="road" class="' + (c.pos === 'road' ? 'on' : '') + '">Beside the road</button></div>'
    + '<label class="chk"><input type="checkbox" id="pkReplace" ' + (c.replace ? 'checked' : '') + '> Replace the posts already placed (' + D.pickets.length + ')</label>'
    + '<div class="ab-prev' + (tooMany || !n ? ' bad' : '') + '">' + (n ? 'Places <b>' + n + '</b> post' + (n > 1 ? 's' : '') + ' (one soldier each), every <b>' + (pl.step >= 1000 ? km(pl.step) + ' km' : pl.step + ' m') + '</b> from km ' + km(pl.a) + ' to km ' + km(pl.b) + '. The selected BD teams have <b>' + avail + '</b> soldiers for picket duty.' + (total > avail ? ' <span style="color:var(--amber);font-weight:700">Not enough soldiers: ' + (total - avail) + ' post' + (total - avail > 1 ? 's' : '') + ' would have no one. Use a longer interval or a shorter stretch.</span>' : '') + (tooMany ? '<br><b>Too many posts (' + total + '). The limit is ' + MAX_PICKETS + '.</b>' : '') : 'The stretch is shorter than the interval, so no posts would be placed.') + '</div>'
    + '<div class="bigbtns"><button class="tbtn primary" id="pkApply" ' + (!n || tooMany ? 'disabled' : '') + '>Place ' + n + ' post' + (n === 1 ? '' : 's') + '</button>' + (D.pickets.length ? '<button class="tbtn" id="pkClear">Remove all posts</button>' : '') + '</div></div>';
  h += '<div class="sec-title">Posts and who mans them · click on the map to add one by hand</div>';
  if (!D.pickets.length) return h + '<p class="note">No posts yet. Use automatic placement above or click on the map.</p>';
  const who = draftAssign(D); const roster = SIM.teamsOf(D.brigadeId); const org = draftOrgData(D); const takenBy = {}; who.forEach((m, i) => { if (m) takenBy[m.id] = i; });
  const empty = who.filter(m => !m).length; if (empty) h += '<div class="warn">' + empty + ' post' + (empty > 1 ? 's have' : ' has') + ' no soldier: the BD team that clears that stretch has no one left for picket duty.</div>';
  h += '<table class="pkt"><tr><th>Post</th><th>Km</th><th>Soldier</th><th>Dropped by</th><th></th></tr>';
  for (const sp of org.sps) { h += '<tr class="sph"><td colspan="5"><span style="color:' + sp.col + '">■</span> ' + esc(sp.id) + ' · ' + esc(sp.name) + ' · ' + sp.pickets.length + ' post' + (sp.pickets.length > 1 ? 's' : '') + ' · ' + esc(sp.unitName) + '</td></tr>';
    for (const x of sp.pickets) { const i = +x.name.replace('Picket ', '') - 1; const pk = D.pickets[i]; const t = roster.find(r => r.key === (D.units[picketUnit(pk)] || {}).teamKey); const cur = who[i];
      const opts = '<option value="">' + (cur && !pk.memberId ? 'Auto · ' + esc(mStr(cur)) : 'Auto (next free soldier)') + '</option>' + (t ? t.members.filter(m => PK_ROLES.includes(m.role)).map(m => { const on = takenBy[m.id] != null && takenBy[m.id] !== i; return '<option value="' + m.id + '" ' + (pk.memberId === m.id ? 'selected' : '') + (on ? ' disabled' : '') + '>' + esc(mStr(m)) + ' · ' + esc(m.role) + (on ? ' (on P' + (takenBy[m.id] + 1) + ')' : '') + '</option>'; }).join('') : '');
      h += '<tr><td><b>P' + (i + 1) + '</b><div class="tiny muted">' + Math.round(MAPENG.elev(pk.x, pk.y)) + ' m</div></td><td class="num">' + km(pk.s) + '</td><td><select data-pkm="' + i + '"' + (cur ? '' : ' style="border-color:var(--amber)"') + '>' + opts + '</select></td><td><select data-pku="' + i + '">' + D.units.map((u, k) => '<option value="' + k + '" ' + (picketUnit(pk) === k ? 'selected' : '') + '>BD Team ' + u.teamKey + '</option>').join('') + '</select></td><td><button class="x" data-delpk="' + i + '" title="Remove">×</button></td></tr>'; } }
  h += '</table><div class="sec-title">Route organisation preview</div>' + routeOrgHTML(Object.assign(draftOrgData(D), { openMatrix: false }));
  return h;
};
wirePicketStep = (function (orig) { return function (D) { orig(D); const f = $('#plForm'); $$('[data-pkm]', f).forEach(b => b.onchange = () => { D.pickets[+b.dataset.pkm].memberId = b.value || null; renderPlan(); }); $$('[data-pku]', f).forEach(b => b.onchange = () => { const pk = D.pickets[+b.dataset.pku]; pk.unitIdx = +b.value; pk.memberId = null; renderPlan(); }); }; })(wirePicketStep);

/* ---------- router with sign-in and per-brigade access ---------- */
route = function () {
  const h = location.hash || '#/'; const parts = h.slice(2).split('/');
  if (!AUTH.role && parts[0] !== 'login') return go('#/login');
  if (AUTH.role && parts[0] === 'login') return go(homeHash());
  const P = parts[1] ? plan(parts[1]) : null;
  if (parts[0] === 'convoy' && P && AUTH.role === 'bde') return go(canSee(P) ? '#/brigade/' + P.id : homeHash());
  if (parts[0] === 'brigade' && P && AUTH.role === 'sec') return go('#/convoy/' + P.id);
  if (P && !canSee(P)) return go(homeHash());
  if (parts[0] === 'bde' && AUTH.role === 'bde' && parts[1] !== AUTH.bid) return go(homeHash());
  if (['unit', 'cmd', 'picket'].includes(parts[0]) && AUTH.role !== 'bde') return go(P ? '#/convoy/' + P.id : homeHash());
  $$('.page').forEach(p => p.classList.remove('on')); document.body.classList.remove('mv-lock'); $('#modal').classList.remove('on');
  if (parts[0] === 'login') { S.page = 'login'; buildLogin(); $('#login').classList.add('on'); }
  else if (parts[0] === 'convoy' && P) { S.page = 'convoy'; if (CV.id !== parts[1] || CV.level !== 'sec' || !$('#convoy .cpage')) { S.openPk = null; buildConvoy(parts[1], 'sec'); } $('#convoy').classList.add('on'); }
  else if (parts[0] === 'brigade' && P) { S.page = 'brigade'; if (CV.id !== parts[1] || CV.level !== 'bde' || !$('#brigade .cpage')) { S.openPk = null; $('#convoy').innerHTML = ''; buildConvoy(parts[1], 'bde'); } $('#brigade').classList.add('on'); }
  else if (parts[0] === 'bde' && BDE(parts[1])) { S.page = 'bdehome'; buildBdeHome(parts[1]); $('#bdehome').classList.add('on'); }
  else if (parts[0] === 'picket' && P) { S.page = 'picket'; if (PKV.key !== parts[1] + '/' + parts[2] || !$('#picket .prpage')) buildPicket(parts[1], parts[2]); addFieldBar('pk', P, parts[2]); $('#picket').classList.add('on'); }
  else if (parts[0] === 'cmd' && P) { S.page = 'cmd'; if (CM.key !== parts[1] || !$('#cmd .prpage')) buildCmd(parts[1]); addFieldBar('cmd', P); $('#cmd').classList.add('on'); }
  else if (parts[0] === 'unit' && P) { S.page = 'unit'; if (UV.key !== parts[1] + '/' + parts[2] || !$('#unit .prpage')) buildUnit(parts[1], parts[2]); addFieldBar('unit', P, parts[2]); $('#unit').classList.add('on'); }
  else if (parts[0] === 'plan') { S.page = 'plan'; buildPlan(); $('#plan').classList.add('on'); }
  else { if (AUTH.role === 'bde') return go(homeHash()); S.page = 'home'; $('#home').classList.add('on'); }
  if (S.page === 'convoy') $('#brigade').innerHTML = '';
  document.body.className = document.body.className.replace(/\bpage-\S+/g, '').trim(); document.body.classList.add('page-' + S.page);
  render(true); window.scrollTo(0, 0);
};
refreshRoles = function () { HOME.built = false; };

/* ---------- LOGIN ---------- */
const LG = { built: false, view: null, role: null, bid: 'BDE-A' };
function buildLogin() {
  const root = $('#login'); if (LG.built && $('.login', root)) { lgStep(null); return; }
  const nP = S.plans.length, nPk = S.plans.reduce((a, P) => a + P.pickets.length, 0);
  root.innerHTML = '<div class="login"><div class="lg-map"></div><div class="lg-shade"></div><div class="lg-grid"></div><div class="lg-cls">UNCLASSIFIED // TRAINING SIMULATOR · SYNTHETIC DATA ONLY</div><div class="lg-inner"><div class="lg-left"><div class="lg-brand">' + EMBLEM + '<div><b>MOVCON</b><span>Convoy Planning &amp; Monitoring System</span></div></div>'
    + '<h1>Plan, clear, secure and <em>monitor every convoy</em> — from brigade to Movement Control.</h1><p class="lead">A simulator of the full movement-control drill: brigades plan convoys and send BD teams to clear the route, pickets secure safe points on high ground, and Movement Control watches every brigade in real time.</p>'
    + '<ol class="lg-flow"><li><div><b>Brigade plans the convoy</b><span>Route, checkpoints, BD team areas, pickets and safe points.</span></div></li><li><div><b>BD teams clear the route</b><span>Each team clears its own stretch and reports progress to its brigade.</span></div></li><li><div><b>Pickets secure safe points</b><span>Placed on high ground as each stretch is cleared; they report every 30 min.</span></div></li><li><div><b>Convoy moves, Movement Control monitors</b><span>Released when the route is safe. Every update reaches Movement Control.</span></div></li></ol>'
    + '<div class="lg-stats"><div><b>' + SIM.BRIGADES.length + '</b><span>Brigades</span></div><div><b>' + nP + '</b><span>Demo convoys</span></div><div><b>' + SIM.BRIGADES.length * 4 + '</b><span>BD teams</span></div><div><b>' + nPk + '</b><span>Pickets</span></div></div></div>'
    + '<div class="lg-card" id="lgCard"></div></div><div class="lg-foot">ALL NAMES, PLACES, UNITS AND EVENTS ARE SYNTHETIC · FOR TRAINING AND DEMONSTRATION</div></div>';
  if (LG.view) LG.view.destroy(); const mv = new MAPENG.MapView($('.lg-map', root), { interactive: false, controls: false, style: 'satellite' }); LG.view = mv; mv.alwaysOver = true;
  requestAnimationFrame(() => mv.setView(GEN.W * 0.5, GEN.H * 0.45, 2.6)); mv.hooks.over = V => { for (const P of S.plans) drawPlan(V, P, tOf(P.id), { thumb: true }); };
  LG.built = true; lgStep(null);
}
function lgStep(role) {
  LG.role = role; const card = $('#lgCard');
  if (!role) { card.innerHTML = '<h2>Sign in</h2><div class="lg-sub">Choose who you are signing in as.</div>'
      + '<button class="role-opt" data-role="sec"><span class="ri">' + UI.sec + '</span><span><b>Movement Control</b><span>Central monitoring room. See all brigades, all convoys, every team and picket, and acknowledge alerts.</span></span><span class="go">→</span></button>'
      + '<button class="role-opt" data-role="bde"><span class="ri">' + UI.bde + '</span><span><b>Brigade</b><span>Plan and run your brigade\'s convoys. Manage your BD teams, pickets and safe points, and report to Movement Control.</span></span><span class="go">→</span></button>'
      + '<div class="lg-note">Demo system: every account uses the password <b style="color:var(--brass2);font-family:var(--mono)">' + DEMO_PASS + '</b>. Nothing you do leaves this browser.</div>';
    $$('[data-role]', card).forEach(b => b.onclick = () => lgStep(b.dataset.role)); return; }
  const isB = role === 'bde'; const B = BDE(LG.bid);
  card.innerHTML = '<button class="lg-back" id="lgBack">← Back</button><h2>' + (isB ? 'Brigade sign-in' : 'Movement Control sign-in') + '</h2><div class="lg-sub">' + (isB ? 'Select your brigade. Each brigade sees only its own convoys, teams and pickets.' : 'Access to the operations overview of all brigades.') + '</div>'
    + (isB ? '<div class="bpick">' + SIM.BRIGADES.map(b => { const n = S.plans.filter(P => P.brigade.id === b.id).length; return '<button class="bopt' + (b.id === LG.bid ? ' on' : '') + '" data-bid="' + b.id + '"><b>' + esc(b.name) + '<em>' + esc(b.callsign) + '</em></b><span>' + esc(b.cdr) + '<br>' + esc(b.bases.join(' · ')) + '<br>' + n + ' convoy' + (n > 1 ? 's' : '') + ' · 4 BD teams</span></button>'; }).join('') + '</div>' : '')
    + '<form id="lgForm" autocomplete="off"><label class="lg-field"><span>Username</span><input id="lgUser" value="' + (isB ? B.user : SEC_USER) + '" spellcheck="false"></label><label class="lg-field"><span>Password</span><input id="lgPass" type="password" value="' + DEMO_PASS + '"></label>'
    + '<div class="lg-demo">Demo credentials are filled in: <b>' + (isB ? B.user : SEC_USER) + '</b> / <b>' + DEMO_PASS + '</b></div><div class="lg-err" id="lgErr"></div><button class="lg-go" type="submit">Sign in' + (isB ? ' to ' + esc(B.name) : '') + '</button></form>';
  $('#lgBack').onclick = () => lgStep(null);
  $$('[data-bid]', card).forEach(b => b.onclick = () => { LG.bid = b.dataset.bid; lgStep('bde'); });
  $('#lgForm').onsubmit = e => { e.preventDefault(); const u = $('#lgUser').value.trim().toLowerCase().replace(/^secretariat$/, SEC_USER), p = $('#lgPass').value; const want = isB ? BDE(LG.bid).user : SEC_USER; const err = $('#lgErr');
    if (u !== want || p !== DEMO_PASS) { err.textContent = u !== want ? 'Unknown username for ' + (isB ? BDE(LG.bid).name : 'Movement Control') + '. Use “' + want + '”.' : 'Wrong password. The demo password is ' + DEMO_PASS + '.'; err.classList.add('on'); return; }
    signIn(role, LG.bid); };
  setTimeout(() => { const f = $('#lgPass'); if (f) f.focus(); }, 50);
}

/* ---------- PLANNER: brigade lock, departure base, BD team responsibilities, interval pickets ---------- */
newDraft = (function (orig) { return function () { const D = orig(); const bid = AUTH.role === 'bde' ? AUTH.bid : D.brigadeId; const B = BDE(bid); const b = SIM.baseByName(B.base); D.brigadeId = bid; D.base = B.base; D.stops = [{ x: b.x, y: b.y, name: B.base }]; D.medical = B.base; D.name = 'Convoy ' + (S.plans.length + 1); D.pkAuto = { interval: 1000, custom: 750, from: 0, to: null, people: 4, pos: 'high', replace: true }; return D; }; })(newDraft);
const DORG = { sig: null, v: null };
function draftOrgData(D) {
  const sig = D.brigadeId + '|' + D.L + '|' + D.units.map(u => u.teamKey + u.toKm).join(',') + '|' + D.pickets.map(p => Math.round(p.s) + ':' + p.strength + ':' + p.unitIdx + ':' + p.memberId).join(',') + '|' + D.checkpoints.map(c => Math.round(c.s) + c.name).join(',') + '|' + D.stops.map(s => s.name).join(',');
  if (DORG.sig === sig) return DORG.v;
  const roster = SIM.teamsOf(D.brigadeId); fixSplits();
  const units = D.units.map((u, i) => { const [a, b] = sectorOf(i); const t = roster.find(x => x.key === u.teamKey) || roster[0]; return { idx: i, name: t.name, short: t.name.replace('BD Team ', 'BD-'), col: UCOL[i % UCOL.length], a, b, cdr: mStr(t.cdr) + ' (cdr) · ' + mStr(t.cdr2) + ' (2nd)', people: t.members.length, veh: t.vehicles.length }; });
  const list = D.pickets.map((pk, i) => ({ s: pk.s, unit: picketUnit(pk), name: 'Picket ' + (i + 1), n: pk.strength, i }));
  const sps = D.route ? groupSafePoints(D.route, D.S, list).map(sp => Object.assign(sp, { uidx: sp.unit, col: UCOL[sp.unit % UCOL.length], unitName: units[sp.unit] ? units[sp.unit].name : '', pickets: sp.pickets.map(p => ({ name: p.name, n: p.n, col: 'grey' })) })) : [];
  DORG.sig = sig; DORG.who = draftAssign(D); return DORG.v = { L: D.L, from: D.stops[0].name, to: D.stops.length > 1 ? D.stops[D.stops.length - 1].name : 'B', units, sps, cps: D.checkpoints.map((c, i) => ({ id: 'CP' + (i + 1), name: c.name, s: c.s })) };
}
function availPickets(D) { const roster = SIM.teamsOf(D.brigadeId); return D.units.reduce((a, u) => { const t = roster.find(x => x.key === u.teamKey); return a + (t ? t.members.filter(m => ['Escort', 'Mine clearance', 'Signaller'].includes(m.role)).length : 0); }, 0); }
const PK_INTERVALS = [[100, '100 m'], [200, '200 m'], [500, '500 m'], [1000, '1 km'], [2000, '2 km'], [5000, '5 km'], [0, 'Custom']];
const MAX_PICKETS = 400;
function autoPlan(D) { const c = D.pkAuto; const L = D.L; const step = c.interval || clamp(+c.custom || 0, 50, 50000); const a = clamp((+c.from || 0) * 1000, 0, L), b = clamp(c.to == null ? L : c.to * 1000, a, L); const out = []; for (let s = a + step; s <= b + 0.5 && s < L - 40; s += step) out.push(s); return { step, a, b, ss: out }; }
function highGround(D, s, side, maxR) { const p = SIM.atS(D.route, D.S, s); let best = null; for (let d = 120; d <= maxR; d += 60) for (const sg of [side, -side]) for (let a = -0.5; a <= 0.5; a += 0.25) { const ang = p.h + Math.PI / 2 * sg + a; const x = p.x + Math.cos(ang) * d, y = p.y + Math.sin(ang) * d; if (x < 200 || y < 200 || x > GEN.W - 200 || y > GEN.H - 200) continue; const e = MAPENG.elev(x, y) - d * 0.05; if (!best || e > best.e) best = { x, y, e }; } return best || { x: p.x, y: p.y }; }
function applyAutoPickets(D) {
  const c = D.pkAuto; const pl = autoPlan(D); const keep = c.replace ? [] : D.pickets.filter(pk => pk.s < pl.a - 1 || pk.s > pl.b + 1 || !c.replace);
  if (keep.length + pl.ss.length > MAX_PICKETS) return false;
  const maxR = Math.max(150, Math.min(900, pl.step * 0.45)); const people = clamp(Math.round(+c.people) || 1, 1, 20);
  const add = pl.ss.map((s, i) => { const side = i % 2 ? 1 : -1; let q; if (c.pos === 'high') q = highGround(D, s, side, maxR); else { const p = SIM.atS(D.route, D.S, s); q = { x: p.x + Math.cos(p.h + Math.PI / 2 * side) * 35, y: p.y + Math.sin(p.h + Math.PI / 2 * side) * 35 }; } return { x: Math.round(q.x), y: Math.round(q.y), s, strength: people, unitIdx: null }; });
  D.pickets = (c.replace ? [] : D.pickets).concat(add).sort((x, y) => x.s - y.s); return add.length;
}
drawDraft = function (V) {
  const D = PL.D; const g = V.g; const many = D.pickets.length > 40; const org = D.route ? draftOrgData(D) : null;
  if (D.route) { const fake = { route: D.route, S: D.S, L: D.L, _runs: null }; if (D.step >= 3) D.units.forEach((p, i) => { const [a, b] = sectorOf(i); band(V, fake, a, b, UCOL[i % UCOL.length], 0.35, 22); }); drawRoute(V, fake, 0); }
  D.stops.forEach((s, i) => { if (i === 0) pin(V, s.x, s.y, 'A', '#0b8043'); else if (i === D.stops.length - 1 && D.stops.length > 1) pin(V, s.x, s.y, 'B', '#d93025'); else { const p = V.toScreen(s.x, s.y, 4); if (p) { g.fillStyle = '#fff'; g.strokeStyle = '#1d3f6e'; g.lineWidth = 2.5; g.beginPath(); g.arc(p[0], p[1], 8, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#1d3f6e'; g.font = '700 10px system-ui'; g.textAlign = 'center'; g.fillText(String(i), p[0], p[1] + 3.5); g.textAlign = 'left'; } } });
  D.checkpoints.forEach((c, i) => { const p = V.toScreen(c.x, c.y, 4); if (p) tag(V, p, 'CP' + (i + 1), '#fff', '#1d3f6e', '#1d3f6e'); });
  D.pickets.forEach((pk, i) => { const p = V.toScreen(pk.x, pk.y, 5); if (!p) return; const col = UCOL[picketUnit(pk) % UCOL.length]; if (D.route && !many) { const d = SIM.atS(D.route, D.S, pk.s); const q = V.toScreen(d.x, d.y, 3); if (q) { g.save(); g.setLineDash([3, 3]); g.strokeStyle = 'rgba(60,64,67,.6)'; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); g.restore(); } } personGlyph(g, p[0], p[1], many ? 6 : 9, '#188038', D.step >= 4 ? col : '#fff', false);  V.hit(p[0], p[1], 12, '<b>Picket ' + (i + 1) + '</b> · placed by ' + esc(((org && org.units[picketUnit(pk)]) || {}).name || '') + '<br>Ground ' + Math.round(MAPENG.elev(pk.x, pk.y)) + ' m · ' + Math.round(SIM.nearestS(D.route, D.S, pk.x, pk.y).d) + ' m from the route'); });
  if (D.route && D.step >= 3 && D.pickets.length) { const sps = org.sps; for (const sp of sps) { const p = V.toScreen(sp.x, sp.y, 4); if (!p) continue; tag(V, [p[0], p[1] + 16], sp.id, sp.col, '#fff', '#fff'); } }
  if (D.pickets.length) { const sps = org ? org.sps : [{ id: '', name: '', pickets: D.pickets.map((pk, i) => ({ name: 'Picket ' + (i + 1), n: pk.strength })) }]; drawPicketGroups(V, sps.map(sp => ({ id: sp.id || 'Pickets', name: sp.name, items: sp.pickets.map(x => { const i = +x.name.replace('Picket ', '') - 1; const pk = D.pickets[i]; const p = pk && V.toScreen(pk.x, pk.y, 5); return p ? { name: x.name, label: x.name.replace('Picket ', 'P') + ' · ' + ((DORG.who || [])[i] ? mStr(DORG.who[i]) : 'no one'), sx: p[0], sy: p[1], col: '#188038', info: ((DORG.who || [])[i] ? mStr(DORG.who[i]) : 'no soldier') + ' · ground ' + Math.round(MAPENG.elev(pk.x, pk.y)) + ' m' } : null; }).filter(Boolean) }))); }
};
function picketStepHTML(D) {
  const c = D.pkAuto; if (c.to == null || c.to * 1000 > D.L) c.to = +(D.L / 1000).toFixed(1); const pl = D.route ? autoPlan(D) : null; const avail = availPickets(D);
  let h = '<h2>5. Pickets and safe points</h2><p class="note">A <b>picket</b> is a small group placed beside the route, usually on high ground, to watch the road while the convoy passes. Each picket is dropped off by the <b>BD team</b> that clears that stretch. Pickets close together on one team\'s stretch form a <b>safe point</b>.</p>';
  if (!D.route) return h + '<div class="warn">Draw the route first (step 2).</div>';
  const n = pl.ss.length; const need = n * (+c.people || 1) + (c.replace ? 0 : D.pickets.reduce((a, p) => a + p.strength, 0)); const total = (c.replace ? 0 : D.pickets.length) + n; const tooMany = total > MAX_PICKETS;
  h += '<div class="autobox"><div class="ab-h"><b>Automatic placement along the route</b><span>Set a picket after every fixed distance. You can still add, move or delete pickets by hand afterwards.</span></div>'
    + '<label>Set a picket after every</label><div class="seg2" id="pkInt">' + PK_INTERVALS.map(([v, l]) => '<button data-iv="' + v + '" class="' + (c.interval === v ? 'on' : '') + '">' + l + '</button>').join('') + '</div>'
    + (c.interval === 0 ? '<div class="grid2" style="margin-top:6px"><div><label>Custom interval (metres)</label><input type="number" id="pkCustom" min="50" max="50000" step="50" value="' + c.custom + '"></div><div></div></div>' : '')
    + '<div class="grid3"><div><label>Along the route from km</label><input type="number" id="pkFrom" min="0" step="0.1" value="' + (+c.from).toFixed(1) + '"></div><div><label>to km</label><input type="number" id="pkTo" min="0" step="0.1" value="' + (+c.to).toFixed(1) + '"></div><div><label>People per picket</label><input type="number" id="pkPeople" min="1" max="20" value="' + c.people + '"></div></div>'
    + '<label>Where to put each picket</label><div class="seg2" id="pkPos"><button data-pos="high" class="' + (c.pos === 'high' ? 'on' : '') + '">Nearest high ground</button><button data-pos="road" class="' + (c.pos === 'road' ? 'on' : '') + '">Beside the road</button></div>'
    + '<label class="chk"><input type="checkbox" id="pkReplace" ' + (c.replace ? 'checked' : '') + '> Replace the pickets already placed (' + D.pickets.length + ')</label>'
    + '<div class="ab-prev' + (tooMany || !n ? ' bad' : '') + '" id="pkPrev">' + (n ? 'Places <b>' + n + '</b> picket' + (n > 1 ? 's' : '') + ', one every <b>' + (pl.step >= 1000 ? km(pl.step) + ' km' : pl.step + ' m') + '</b> from km ' + km(pl.a) + ' to km ' + km(pl.b) + '. Needs <b>' + need + '</b> people; the selected BD teams have <b>' + avail + '</b> people for picket duty.' + (need > avail ? ' <span style="color:var(--amber);font-weight:700">Not enough people — later pickets will be short-staffed or empty. Use a longer interval, a shorter stretch or fewer people per picket.</span>' : '') + (tooMany ? '<br><b>Too many pickets (' + total + '). The limit is ' + MAX_PICKETS + '.</b>' : '') : 'The stretch is shorter than the interval, so no pickets would be placed.') + '</div>'
    + '<div class="bigbtns"><button class="tbtn primary" id="pkApply" ' + (!n || tooMany ? 'disabled' : '') + '>Place ' + n + ' picket' + (n === 1 ? '' : 's') + '</button>' + (D.pickets.length ? '<button class="tbtn" id="pkClear">Remove all pickets</button>' : '') + '</div></div>';
  h += '<div class="sec-title">Placed pickets · click on the map to add one by hand</div>';
  if (!D.pickets.length) h += '<p class="note">No pickets yet. Use automatic placement above or click on the map.</p>';
  else { const org = draftOrgData(D); const one = D.pickets.length <= 10; h += '<table class="pkt"><tr><th>Picket</th><th>Km</th><th>People</th>' + (one ? '<th>Watch km</th>' : '') + '<th>Placed by</th><th></th></tr>';
    for (const sp of org.sps) { h += '<tr class="sph"><td colspan="' + (one ? 6 : 5) + '"><span style="color:' + sp.col + '">■</span> ' + esc(sp.id) + ' · ' + esc(sp.name) + ' · ' + sp.pickets.length + ' picket' + (sp.pickets.length > 1 ? 's' : '') + ' · cleared by ' + esc(sp.unitName) + '</td></tr>';
      for (const x of sp.pickets) { const i = +x.name.replace('Picket ', '') - 1; const pk = D.pickets[i]; const prev = D.pickets[i - 1], next = D.pickets[i + 1]; const wa = pk.watchA != null ? pk.watchA : (prev ? (prev.s + pk.s) / 2 : Math.max(0, pk.s - 2000)); const wb = pk.watchB != null ? pk.watchB : (next ? (pk.s + next.s) / 2 : Math.min(D.L, pk.s + 2000));
        h += '<tr><td><b>P' + (i + 1) + '</b><div class="tiny muted">' + Math.round(MAPENG.elev(pk.x, pk.y)) + ' m</div></td><td class="num">' + km(pk.s) + '</td><td style="width:64px"><input type="number" min="1" max="20" data-pkn="' + i + '" value="' + pk.strength + '"></td>' + (one ? '<td style="width:120px"><div style="display:flex;gap:3px"><input type="number" step="0.1" data-pka="' + i + '" value="' + km(wa) + '"><input type="number" step="0.1" data-pkb="' + i + '" value="' + km(wb) + '"></div></td>' : '') + '<td><select data-pku="' + i + '">' + D.units.map((u, k) => '<option value="' + k + '" ' + (picketUnit(pk) === k ? 'selected' : '') + '>BD Team ' + u.teamKey + '</option>').join('') + '</select></td><td><button class="x" data-delpk="' + i + '" title="Remove">×</button></td></tr>'; } }
    h += '</table>'; }
  h += '<div class="sec-title">Route organisation preview</div>' + routeOrgHTML(Object.assign(draftOrgData(D), { openMatrix: false }));
  return h;
}
renderPlan = (function (orig) { return function () {
  const D = PL.D; orig(); const f = $('#plForm'); if (!f) return;
  if (D.step === 0) { const fb = $('#fBde'); const B = BDE(D.brigadeId);
    if (AUTH.role === 'bde' && fb) { fb.disabled = true; fb.insertAdjacentHTML('afterend', '<p class="note">You are signed in as <b>' + esc(B.name) + '</b>, so this convoy belongs to your brigade and uses your BD teams.</p>'); }
    if (fb && !fb.disabled) { const prev = fb.onchange; fb.onchange = e => { D.base = BDE(fb.value).base; prev(e); }; }
    if (B.bases.length > 1) { const sel = '<label>Departure base</label><select id="fBase">' + B.bases.map(b => '<option ' + (b === D.base ? 'selected' : '') + '>' + esc(b) + '</option>').join('') + '</select><p class="note">The BD teams leave from and return to this base, and the convoy starts here (point A).</p>'; const ok = $('.okmsg', f); if (ok) ok.insertAdjacentHTML('beforebegin', sel); const s = $('#fBase'); s.onchange = () => { D.base = s.value; const bs = SIM.baseByName(s.value); D.stops[0] = { x: bs.x, y: bs.y, name: s.value }; D.medical = s.value; recalcRoute(); renderPlan(); }; }
    const ok = $('.okmsg', f); if (ok) ok.innerHTML = 'The convoy will leave from <b>' + esc(D.base) + '</b>. ' + esc(B.name) + ' has BD Teams A–D; you assign them in step 4.';
  }
  if (D.step === 3 && D.route) { f.insertAdjacentHTML('beforeend', '<div class="sec-title">Who is responsible for what</div><div class="explain">Each BD team clears the stretch shown in its colour, from the start of its area up to the next team\'s area. Pickets you place in step 5 are dropped off by the team whose stretch they watch, and grouped into safe points.</div>' + routeOrgHTML(draftOrgData(D))); }
  if (D.step === 4) { f.innerHTML = picketStepHTML(D); wirePicketStep(D); }
  if (D.step === 5) { const n = D.nVehicles; const types = Array.from({ length: n }, (_, k) => D.vtypes[k + 1] || SIM.defVType(n, k + 1, SIM.cargoTypeOf(D.cargo))); const lab = [...f.querySelectorAll('label')].find(l => l.textContent === 'Vehicle types'); if (lab) lab.insertAdjacentHTML('afterend', '<div class="march">' + types.map((t, i) => '<div class="mv1">' + MILV.img(t, 56) + '<span>V' + (i + 1) + '</span><em>' + esc(MILV.name(t)) + '</em></div>').join('') + '</div>'); $$('[data-vt]', f).forEach(s => s.addEventListener('change', () => { D.vtypes[+s.dataset.vt] = s.value; renderPlan(); })); }
  if (D.step === 7) { const org = draftOrgData(D); const sum = $('.summary', f); if (sum) sum.insertAdjacentHTML('afterend', '<div class="sec-title">Route organisation</div>' + routeOrgHTML(org)); }
}; })(renderPlan);
function wirePicketStep(D) {
  const f = $('#plForm'); const c = D.pkAuto;
  $$('#pkInt button', f).forEach(b => b.onclick = () => { c.interval = +b.dataset.iv; renderPlan(); });
  $$('#pkPos button', f).forEach(b => b.onclick = () => { c.pos = b.dataset.pos; renderPlan(); });
  const num = (id, fn) => { const e = $('#' + id, f); if (e) e.onchange = () => { fn(e.value); renderPlan(); }; };
  num('pkCustom', v => c.custom = clamp(Math.round(+v) || 750, 50, 50000)); num('pkFrom', v => c.from = clamp(+v || 0, 0, D.L / 1000)); num('pkTo', v => c.to = clamp(+v || 0, 0, D.L / 1000)); num('pkPeople', v => c.people = clamp(Math.round(+v) || 1, 1, 20));
  const r = $('#pkReplace', f); if (r) r.onchange = () => { c.replace = r.checked; renderPlan(); };
  const ap = $('#pkApply', f); if (ap) ap.onclick = () => { const n = applyAutoPickets(D); if (n === false) { showToast('Too many pickets. The limit is ' + MAX_PICKETS + '.', true); return; } showToast('✓ ' + n + ' pickets placed along the route. ' + draftOrgData(D).sps.length + ' safe points formed.'); renderPlan(); };
  const cl = $('#pkClear', f); if (cl) cl.onclick = () => { if (D.pickets.length > 3 && !confirm('Remove all ' + D.pickets.length + ' pickets?')) return; D.pickets = []; renderPlan(); };
  $$('[data-delpk]', f).forEach(b => b.onclick = () => { D.pickets.splice(+b.dataset.delpk, 1); renderPlan(); });
  $$('[data-pkn]', f).forEach(b => b.onchange = () => { D.pickets[+b.dataset.pkn].strength = clamp(Math.round(+b.value) || 1, 1, 20); renderPlan(); });
  $$('[data-pka]', f).forEach(b => b.onchange = () => { D.pickets[+b.dataset.pka].watchA = clamp(+b.value * 1000, 0, D.L); });
  $$('[data-pkb]', f).forEach(b => b.onchange = () => { D.pickets[+b.dataset.pkb].watchB = clamp(+b.value * 1000, 0, D.L); });
  $$('[data-pku]', f).forEach(b => b.onchange = () => { D.pickets[+b.dataset.pku].unitIdx = +b.value; renderPlan(); });
}
savePlan = (function (orig) { return function () { const before = S.plans.length; orig(); if (S.plans.length > before) { const P = S.plans[S.plans.length - 1]; clk(P.id).t = opWindow(P.id).a; NOTE.seen[P.id] = clk(P.id).t; HOME.built = false; liveEvent(P.id, P.brigade.name, P.name + ' planned: ' + P.units.length + ' BD teams, ' + P.pickets.length + ' pickets on ' + planSafePoints(P).length + ' safe points.', { kind: 'brigade', toast: false }); go(convoyHash(P)); setTimeout(() => showToast('✓ ' + esc(P.name) + ' saved. Press <b>Play</b> to run its operation.'), 300); } }; })(savePlan);
// the planner's map hint: say what a click does on the picket step
hint = (function (orig) { return function () { const D = PL.D; if (D.mode === 'pk') return D.route ? 'Click where a picket will sit — or use automatic placement in the panel' : 'Draw the route first'; return orig(); }; })(hint);

/* ---------- boot ---------- */
boot = function () {
  MAPENG.init(WORLD);
  S.plans = SIM.scenarioPlans(); for (const P of S.plans) { S.TL[P.id] = SIM.buildTimeline(P, 0); clk(P.id).t = opWindow(P.id).a; }
  loadAuth(); NOTE.init();
  $('#btnPlay').onclick = togglePlay; $('#btnStop').onclick = stopSim;
  $('#clockProg').onclick = e => { if (!ctxPlan()) return; const r = e.currentTarget.getBoundingClientRect(); seekTo((e.clientX - r.left) / r.width); };
  $('#alertChip').onclick = () => { if (S.page === 'brigade' || S.page === 'convoy') { const el = $('#cvAlerts .unack'); if (el) el.scrollIntoView({ block: 'nearest' }); return; } const P = myPlans().find(p => unackedRed(p.id, tOf(p.id), AUTH.role === 'bde' ? 'bde' : 'sec').length); if (P) go(convoyHash(P)); };
  $('#bellBtn').onclick = () => { const d = $('#drawer'); d.classList.toggle('on'); d.dataset.sig = ''; if (d.classList.contains('on')) { renderDrawer(); setTimeout(() => { NOTE.items.forEach(n => n.read = true); renderHeader(); }, 1500); } };
  $('#drClose').onclick = () => $('#drawer').classList.remove('on');
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('#modal').classList.remove('on'); $('#drawer').classList.remove('on'); $$('.mv-fullscreen').forEach(m => { m.classList.remove('mv-fullscreen'); document.body.classList.remove('mv-lock'); }); }
    if (e.key === ' ' && S.page !== 'login' && !/INPUT|SELECT|TEXTAREA|BUTTON/.test(document.activeElement.tagName)) { e.preventDefault(); togglePlay(); } });
  window.addEventListener('hashchange', route);
  { const top = $('#top'); const setH = () => document.documentElement.style.setProperty('--toph', top.offsetHeight + 'px'); new ResizeObserver(setH).observe(top); setH(); }
  MAPENG.start(); route(); requestAnimationFrame(loop);
  $('#loading').remove();
};
