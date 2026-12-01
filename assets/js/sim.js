// Simulation engine: brigades, BD teams, convoys, BD transport, pickets and the minute-by-minute timeline.
var SIM = (function () {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const hhmm = m => { m = Math.floor(m + 1e-6); const d = Math.floor(m / 1440); m -= d * 1440; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  const DAY0 = 4 * 60, DAY1 = 20 * 60; // simulated day 04:00 to 20:00
  const SPEED = MAPENG.SPEEDCLS;      // km/h by road class [Assumption]
  const mpm = cls => SPEED[cls] * 1000 / 60;

  /* ---------- geometry helpers ---------- */
  function cum(pts) { const s = [0]; for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return s; }
  function atS(path, S, s) { s = clamp(s, 0, S[S.length - 1]); let lo = 0, hi = S.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] <= s) lo = m; else hi = m; } const t = S[hi] > S[lo] ? (s - S[lo]) / (S[hi] - S[lo]) : 0; const a = path[lo], b = path[hi]; return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, h: Math.atan2(b[1] - a[1], b[0] - a[0]), cls: b[2] || a[2] || 'offroad', i: lo }; }
  function nearestS(path, S, x, y) { let best = 0, bd = 1e18; for (let i = 0; i < path.length - 1; i++) { const [ax, ay] = path[i], [bx, by] = path[i + 1]; const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy; let t = L ? ((x - ax) * dx + (y - ay) * dy) / L : 0; t = clamp(t, 0, 1); const d = (ax + dx * t - x) ** 2 + (ay + dy * t - y) ** 2; if (d < bd) { bd = d; best = S[i] + t * (S[i + 1] - S[i]); } } return { s: best, d: Math.sqrt(bd) }; }
  function joinLegs(legs) { let out = []; for (const L of legs) out = out.length ? out.concat(L.slice(1)) : L.slice(); return out; }
  function buildRoute(stops) { // stops: [{x,y,straight}]
    const legs = []; for (let i = 1; i < stops.length; i++) legs.push(MAPENG.route([stops[i - 1].x, stops[i - 1].y], [stops[i].x, stops[i].y], !stops[i].straight));
    const pts = joinLegs(legs); const clean = [pts[0]]; for (const p of pts) { const q = clean[clean.length - 1]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 2) clean.push(p); } return clean;
  }
  function travelMin(path) { const S = cum(path); let t = 0; for (let i = 1; i < path.length; i++) t += (S[i] - S[i - 1]) / mpm(path[i][2] || 'offroad'); return t; }

  /* ---------- tracks (positions over time) ---------- */
  class Track {
    constructor(id, kind, label) { this.id = id; this.kind = kind; this.label = label; this.legs = []; this.silent = []; }
    hold(t0, t1, x, y) { if (t1 > t0) this.legs.push({ t0, t1, pts: [[x, y]], ts: [t0] }); return t1; }
    path(t0, pts) { const S = cum(pts); const ts = [t0]; for (let i = 1; i < pts.length; i++) ts.push(ts[i - 1] + (S[i] - S[i - 1]) / mpm(pts[i][2] || 'offroad')); this.legs.push({ t0, t1: ts[ts.length - 1], pts, ts }); return ts[ts.length - 1]; }
    timed(pts, ts) { if (pts.length) this.legs.push({ t0: ts[0], t1: ts[ts.length - 1], pts, ts }); return ts[ts.length - 1]; }
    end() { const L = this.legs[this.legs.length - 1]; return L ? L.t1 : 0; }
    last() { const L = this.legs[this.legs.length - 1]; return L.pts[L.pts.length - 1]; }
    at(t) {
      const L = this.legs; if (!L.length) return null; let leg = L[0];
      if (t <= L[0].t0) { const p = L[0].pts[0]; return { x: p[0], y: p[1], h: 0, v: 0 }; }
      for (const l of L) { if (t >= l.t0) leg = l; if (t < l.t1) break; }
      const { pts, ts } = leg; if (pts.length === 1 || t >= leg.t1) { const p = pts[pts.length - 1], q = pts[Math.max(0, pts.length - 2)]; return { x: p[0], y: p[1], h: Math.atan2(p[1] - q[1], p[0] - q[0]), v: 0 }; }
      let lo = 0, hi = ts.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ts[m] <= t) lo = m; else hi = m; }
      const dt = ts[hi] - ts[lo]; const f = dt > 0 ? (t - ts[lo]) / dt : 1; const a = pts[lo], b = pts[hi]; const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, h: Math.atan2(b[1] - a[1], b[0] - a[0]), v: dt > 0 ? d / dt * 0.06 : 0 };
    }
    lastFix(t) { const tf = Math.floor(t); for (const [a, b] of this.silent) if (tf >= a && tf < b) return a; return tf; }
    gps(t) { const f = this.lastFix(t); const p = this.at(f === Math.floor(t) ? t : f); return Object.assign({}, p, { fix: f, stale: t - f > 1.5 }); }
  }

  /* ---------- names (synthetic) ---------- */
  const SUR = ['Khan', 'Ahmed', 'Raza', 'Shah', 'Javed', 'Bashir', 'Rafiq', 'Anwar', 'Nawaz', 'Tariq', 'Zafar', 'Habib', 'Latif', 'Qadir', 'Siddiq', 'Yousaf', 'Ashraf', 'Mirza', 'Abbasi', 'Qureshi', 'Haider', 'Jamil'];
  const INI = 'ABDFGHIJKMNRSTUWYZ';
  let NAMESEED = 1; function nm() { const r = GEN.rng(NAMESEED++ * 7919)(); const r2 = GEN.rng(NAMESEED * 104729)(); return INI[Math.floor(r * INI.length)] + '. ' + SUR[Math.floor(r2 * SUR.length)]; }
  function picketMembers(n) { const ranks = [['Hav.', 'Picket commander'], ['Nk.', 'Wireless phone'], ['L/Nk.', 'Member'], ['L/Nk.', 'Member'], ['Sep.', 'Member'], ['Sep.', 'Member'], ['Sep.', 'Member'], ['Sep.', 'Member'], ['Sep.', 'Member'], ['Sep.', 'Member']]; const out = []; for (let i = 0; i < n; i++) { const r = n === 1 ? ['Nk.', 'Picket commander (alone, carries the wireless phone)'] : ranks[Math.min(i, ranks.length - 1)]; out.push({ no: i + 1, rank: r[0], name: nm(), role: r[1] }); } return out; }

  /* ---------- brigades (synthetic) ---------- */
  // Four demo brigades. Each has a headquarters base and may run convoys from a forward base too.
  const BRIGADES = [
    { id: 'BDE-A', name: 'Brigade A', cdr: 'Brig. S. Rehman', base: 'Base Falcon', bases: ['Base Falcon', 'Base Crane'], callsign: 'FALCON', sector: 'West sector', user: 'bde.a' },
    { id: 'BDE-B', name: 'Brigade B', cdr: 'Brig. K. Malik', base: 'Base Hawk', bases: ['Base Hawk', 'Base Heron'], callsign: 'HAWK', sector: 'Central sector', user: 'bde.b' },
    { id: 'BDE-C', name: 'Brigade C', cdr: 'Brig. T. Hussain', base: 'Base Owl', bases: ['Base Owl'], callsign: 'OWL', sector: 'North-west sector', user: 'bde.c' },
    { id: 'BDE-D', name: 'Brigade D', cdr: 'Brig. N. Akhtar', base: 'Base Raven', bases: ['Base Raven', 'Base Kite'], callsign: 'RAVEN', sector: 'East sector', user: 'bde.d' }
  ];
  // Each brigade owns four BD teams (A-D) with named people and their own vehicles. Synthetic names.
  const TEAM_KEYS = ['A', 'B', 'C', 'D'];
  // BD party categories from the movement SOP. A: high-threat zones; B+: high and medium; B: medium; C: low. [SOP]
  const BD_CATS = {
    'A': { zone: 'High-threat zones (HTZ)', party: [['Comd (S&EOD)', 1], ['2IC (S&EOD)', 1], ['Searcher (S&EOD)', 4], ['ECM operator', 1], ['Scout', 2], ['AESD handler', 2]], kit: ['Mine detectors', 'MP-300 jammer', 'Vehicle-mounted / manpack jammer', 'IED disruptors', 'WD-100', 'FIDO', 'RCV', 'EOD suit', 'ESI kit', 'GPS', 'Camera'], dogs: 2 },
    'B+': { zone: 'High- and medium-threat zones (HTZ, MTZ)', party: [['Comd', 1], ['2IC', 1], ['MP-300 operator', 1], ['Searcher (Engrs)', 2], ['Scout', 2], ['Canine handler', 2]], kit: ['2 × Vallon mine detectors', 'MP-300 jammer', 'Vehicle-mounted / manpack jammer', 'BPJs and helmets', 'Whistles and IED marking material', 'GPS and binoculars', 'Surveillance quadcopter (if available)', 'Comms', 'Prodders'], dogs: 2 },
    'B': { zone: 'Medium-threat zones (MTZ)', party: [['Comd', 1], ['2IC', 1], ['MP-300 operator', 1], ['Searcher (Engrs)', 2], ['Scout', 2]], kit: ['2 × Vallon mine detectors', 'MP-300 jammer', 'Vehicle-mounted / manpack jammer', 'BPJs and helmets', 'Whistles and IED marking material', 'GPS and binoculars', 'Surveillance quadcopter (if available)', 'Comms', 'Prodders'], dogs: 0 },
    'C': { zone: 'Low-threat zones (LTZ)', party: [['Comd', 1], ['2IC', 1], ['MP-300 operator', 1], ['Searcher (Inf)', 2], ['Scout', 2]], kit: ['2 × Vallon mine detectors', 'MP-300 jammer', 'Vehicle-mounted / manpack jammer', 'BPJs and helmets', 'Whistles and IED marking material', 'GPS and binoculars', 'Surveillance quadcopter (if available)', 'Comms', 'Prodders'], dogs: 0 } };
  const CAT_ORDER = ['C', 'B', 'B+', 'A'];
  const TEAM_CATS = { 'BDE-A': ['B+', 'B', 'B', 'C'], 'BDE-B': ['A', 'B+', 'B', 'C'], 'BDE-C': ['B+', 'B', 'C', 'C'], 'BDE-D': ['A', 'B+', 'B', 'B'] };
  const TEAM_SIZES = { 'BDE-A': [20, 18, 22, 16], 'BDE-B': [20, 16, 18, 20], 'BDE-C': [22, 18, 16, 20], 'BDE-D': [18, 16, 20, 16], 'BDE-E': [22, 16, 18, 20], 'BDE-F': [20, 20, 16, 18], 'BDE-G': [22, 18, 16, 20] };
  const CREW_KEYS = ['1', '2', '3']; const CREW_SIZES = [24, 20, 30];
  const TEAMS = {}; let MSEQ = 1;
  function teamsOf(bid) {
    if (TEAMS[bid]) return TEAMS[bid];
    const keep = NAMESEED; NAMESEED = bid.charCodeAt(4) * 97 + 13;
    const sizes = TEAM_SIZES[bid] || [40, 30, 30, 30];
    TEAMS[bid] = TEAM_KEYS.map((k, ti) => {
      // the BD party is made up as the SOP sets for the team's category; the team also carries a medic, a signaller,
      // its drivers and a picket detachment (escorts), from which one soldier is posted at each picket
      const cat = (TEAM_CATS[bid] || ['B', 'B', 'B', 'C'])[ti]; const C = BD_CATS[cat];
      const nVeh = 3; const members = [];
      const add = (rank, role) => { const m = { id: 'M' + (MSEQ++), rank, name: nm(), role }; members.push(m); return m; };
      const off = cat === 'A' ? ['Capt.', 'Lt.'] : ['Lt.', 'Sub.'];
      const cdr = add(off[0], 'Team commander (' + C.party[0][0] + ')'), cdr2 = add(off[1], '2nd commander (' + C.party[1][0] + ')');
      for (const [role, k] of C.party.slice(2)) for (let i = 0; i < k; i++) add(i === 0 ? 'Hav.' : i === 1 ? 'Nk.' : 'L/Nk.', role);
      add('Nk.', 'Medic'); add('L/Nk.', 'Signaller');
      const drivers = []; for (let i = 0; i < nVeh; i++) drivers.push(add('Sep.', 'Driver'));
      const partyN = C.party.reduce((a, p) => a + p[1], 0); const N = Math.max(sizes[ti], partyN + 4 + nVeh + 6);
      while (members.length < N) add(members.length % 7 === 0 ? 'Nk.' : members.length % 3 === 0 ? 'L/Nk.' : 'Sep.', 'Escort');
      const vtypes = ['S/D Cabin (team)', 'Bomb disposal vehicle', 'TCV (EAP)'];
      const vehicles = vtypes.map((type, vi) => ({ type, reg: 'GV-' + bid.slice(-1) + k + (vi + 1), tracker: 'TRK-' + bid.slice(-1) + k + (vi + 1), driver: drivers[vi] }));
      return { key: k, name: 'BD Team ' + k, brigade: bid, cdr, cdr2, members, vehicles, cat, zone: C.zone, party: C.party, kit: C.kit, partyN, dogs: C.dogs };
    });
    NAMESEED = keep; return TEAMS[bid];
  }
  const CREWS = {};
  function crewsOf(bid) {
    if (CREWS[bid]) return CREWS[bid];
    const keep = NAMESEED; NAMESEED = bid.charCodeAt(4) * 71 + 29;
    CREWS[bid] = CREW_KEYS.map((k, ci) => {
      const N = CREW_SIZES[ci]; const members = [];
      const add = (rank, role) => { const m = { id: 'M' + (MSEQ++), rank, name: nm(), role }; members.push(m); return m; };
      const cdr = add('Maj.', '1st commander'), cdr2 = add('Capt.', '2nd commander');
      add('Lt.', 'Vehicle commander'); add('Sub.', 'Vehicle commander');
      const nD = Math.round(N * 0.33), nC = Math.round(N * 0.25) - 2;
      for (let i = 0; i < nD; i++) add('Sep.', 'Driver');
      for (let i = 0; i < nC; i++) add(i < 2 ? 'Hav.' : 'Nk.', 'Vehicle commander');
      add('Nk.', 'Medic'); add('L/Nk.', 'Signaller');
      while (members.length < N) add(members.length % 4 === 0 ? 'L/Nk.' : 'Sep.', 'Escort');
      return { key: k, name: 'Convoy crew ' + k, brigade: bid, cdr, cdr2, members };
    });
    NAMESEED = keep; return CREWS[bid];
  }
  // change a team's or crew's size: adds Escorts, or removes from the end (never the two commanders or anyone in `keep`)
  function resizeGroup(g, N, keep) {
    keep = keep || {}; N = Math.max(4, Math.min(120, Math.round(N)));
    const keepNs = NAMESEED; NAMESEED = (g.members.length * 131 + N * 17 + MSEQ) % 9973;
    while (g.members.length < N) g.members.push({ id: 'M' + (MSEQ++), rank: g.members.length % 4 === 0 ? 'L/Nk.' : 'Sep.', name: nm(), role: 'Escort' });
    NAMESEED = keepNs;
    const order = ['Escort', 'Mine clearance', 'BD operator', 'Signaller', 'Vehicle commander', 'Driver', 'Medic'];
    while (g.members.length > N) { let idx = -1; for (const r of order) { for (let j = g.members.length - 1; j >= 2; j--) { const m = g.members[j]; if (m.role === r && !keep[m.id]) { idx = j; break; } } if (idx >= 0) break; } if (idx < 0) break; g.members.splice(idx, 1); }
    return g.members.length;
  }
  // put every crew member in a vehicle: 1st cdr in vehicle 1, 2nd cdr in the last, a driver and commander in each, the rest spread out
  function assignCrew(crew, n, types, c1Id, c2Id, jam) {
    jam = jam || defJammers(n);
    const byId = id => crew.members.find(m => m.id === id);
    const c1 = byId(c1Id) || crew.cdr, c2 = byId(c2Id) || crew.cdr2; const used = new Set([c1.id, c2.id]);
    const take = roles => { for (const r of roles) { const m = crew.members.find(x => x.role === r && !used.has(x.id)); if (m) { used.add(m.id); return m; } } const m = crew.members.find(x => !used.has(x.id) && x.role !== '1st commander' && x.role !== '2nd commander'); if (m) { used.add(m.id); return m; } return null; };
    const cap = i => types[i] === 'HMT (civil)' ? 0 : SOFT_SKIN.includes(types[i]) ? 2 : (types[i] === 'S/D Cabin (EAP)' && jam[i + 1]) ? 6 : (SEATS[types[i]] || 8);
    const out = []; for (let i = 0; i < n; i++) out.push({ dId: null, cId: i === 0 ? c1.id : i === n - 1 ? c2.id : null, pIds: [], cap: cap(i) });
    for (let i = 0; i < n; i++) { if (out[i].cap === 0) continue; const d = take(['Driver']); out[i].dId = d ? d.id : null; }
    for (let i = 1; i < n - 1; i++) { if (out[i].cap < 2) continue; const c = take(['Vehicle commander', 'Escort']); out[i].cId = c ? c.id : null; }
    const aboard = o => (o.dId ? 1 : 0) + (o.cId ? 1 : 0) + o.pIds.length;
    const rest = crew.members.filter(m => !used.has(m.id)); const amb = types.indexOf('Ambulance');
    // everyone else rides where there is a free seat (medic in the ambulance); anyone left over stays at the base
    const order = []; for (let i = 1; i < n - 1; i++) order.push(i); order.push(0, n - 1);
    let k = 0;
    for (const m of rest) {
      if (m.role === 'Medic' && amb >= 0 && aboard(out[amb]) < out[amb].cap) { out[amb].pIds.push(m.id); continue; }
      let placed = false; for (let j = 0; j < order.length && !placed; j++) { const vi = order[(k + j) % order.length]; if (vi === amb) continue; if (aboard(out[vi]) < out[vi].cap) { out[vi].pIds.push(m.id); k = (k + j + 1) % order.length; placed = true; } }
    }
    return out;
  }
  const VSPEC = { 'S/D Cabin (EAP)': [80, 14], 'TCV (EAP)': [220, 30], 'MRAP': [300, 40], '5 Ton': [300, 35], '2½ Ton': [200, 25], 'Fuel tanker': [350, 40], 'Recovery vehicle': [300, 45], 'Ambulance': [90, 16], 'HMT (civil)': [300, 38] }; // tank L, L per 100 km [Assumption]
  // seats including driver and co-driver [SOP; MRAP, tanker, recovery and ambulance are assumptions]. An S/D Cabin fitted with a jammer seats 6.
  const SEATS = { 'S/D Cabin (EAP)': 8, 'TCV (EAP)': 10, 'MRAP': 8, '5 Ton': 22, '2½ Ton': 12, 'Fuel tanker': 2, 'Recovery vehicle': 3, 'Ambulance': 4, 'HMT (civil)': 1 };
  const SOFT_SKIN = ['5 Ton', '2½ Ton', 'Fuel tanker'];          // not armour-plated
  const HEAVY = ['5 Ton', '2½ Ton', 'Fuel tanker', 'Recovery vehicle', 'TCV (EAP)', 'MRAP', 'HMT (civil)']; // heavy-vehicle speed limit applies
  const seatsOf = v => (v.type === 'S/D Cabin (EAP)' && v.jammer) ? 6 : (SEATS[v.type] || 8);
  // 1 jammer vehicle in every 3: vehicles 2, 5, 8, ... (SOP order: lead, WB-300, 3rd, 4th, WB-300, 6th), topped up at the tail if needed
  // Movement SOP settings in one place. Values marked (set locally) are placeholders: put your own SOP figures here.
  const SOP_CFG = {
    week: ['Mon 1 Dec', 'Tue 2 Dec', 'Wed 3 Dec', 'Thu 4 Dec', 'Fri 5 Dec', 'Sat 6 Dec', 'Sun 7 Dec'], today: 0,
    noMoveDays: ['Fri'],                 // no movement on Fridays (emergency movements excepted)
    wrdPerWeek: 1,                       // one WRD a week (per brigade)
    rearwardDaysPerWeek: 1,              // rearward movements on one day a week (per brigade)
    packets: { types: ['WRD', 'Rearward'], count: 3, minPerPacket: 2 }, // WRD and rearward convoys move in 3 packets
    sanctionDays: { intra: 1, inter: 2 }, // request submitted this many days before the move (set locally)
    holdings: { 'WB-300': 12, 'MP-300': 2, EAP: 24, dogs: 4 }, // per brigade (set locally)
    control: ['Movement Control (Div)', 'Bde MOVCON', 'Unit MOVCON (convoy commander)'],
    // sanction chain: outside the brigade's area unit -> brigade -> division; inside it unit -> brigade (times on the day before the move)
    sanctionChain: { inter: [['Unit / Wing HQ', 15 * 60], ['Bde HQ', 17 * 60], ['Div HQ', 21 * 60]], intra: [['Unit / Wing HQ', 19 * 60], ['Bde HQ', 21 * 60]] }, rearwardSanctionDays: 2,
    hub: { name: 'Juniper', label: 'Central Camp' }, rear: { name: 'Southmere', label: 'Cantonment' }, wrdDay: 'Sat 6 Dec',
    firstLight: { winter: 6 * 60 + 15, summer: 5 * 60 + 15 },
    // leave articulation for one WRD (about 2000 people): W-day emergencies only, then 30 / 35 / 35 % from the cantonment, 07:00-16:00
    leave: { total: 2000, emergPerBde: 10, phases: [['W', 'WRD day', 'Emergency cases only (max 10 per brigade)', 0], ['W+1', 'Day after', '30 % of troops, 07:00-16:00, 60-70 people an hour', 0.30], ['W+2', '2nd day', '35 % of troops', 0.35], ['W+3', '3rd day', 'remaining 35 %', 0.35]] },
    // readiness by brigade (synthetic figures; set locally from the real state)
    readiness: { 'BDE-A': { WB: 24, MP: 16, unfitWB: 3, unfitMP: 2, SC: 16, DC: 24, TCV: 12, AESD: 3, TD: 1 }, 'BDE-B': { WB: 28, MP: 20, unfitWB: 4, unfitMP: 1, SC: 18, DC: 26, TCV: 14, AESD: 2, TD: 1 },
      'BDE-C': { WB: 22, MP: 18, unfitWB: 2, unfitMP: 3, SC: 14, DC: 20, TCV: 10, AESD: 3, TD: 0 }, 'BDE-D': { WB: 26, MP: 22, unfitWB: 5, unfitMP: 2, SC: 17, DC: 22, TCV: 13, AESD: 2, TD: 2 } },
    gateItems: { helmet: 'Troops without helmets', doors: 'Back doors not closed properly', overload: 'Overloading of troops in vehicles', lineup: 'Convoy not lined up in order in the ground', mpmed: 'WRD without MP / medical cover' } };
  // WRD / rearward convoys: packet 1 manpower (every vehicle under jammer cover), packet 2 soft-skin (jammer vehicle at head and tail),
  // packet 3 civil HMTs (no jammer cover, moves after BD) closed by the 2nd commander's S/D Cabin
  function wrdLayout(n) { const n3 = Math.max(2, Math.round(n * 0.2)), n2 = Math.max(3, Math.round(n * 0.3)); return { n1: n - n2 - n3, n2, n3 }; }
  // packets: [{ k, a, b }] with 1-based vehicle numbers; one packet for a normal convoy, 2 above 15 vehicles, 3 for WRD / rearward
  function packetsOf(n, movType) {
    if (SOP_CFG.packets.types.includes(movType)) { const w = wrdLayout(n); const out = []; let a = 1; [['man', w.n1], ['soft', w.n2], ['hmt', w.n3]].forEach(([kind, sz], i) => { if (sz > 0) { out.push({ k: i + 1, a, b: a + sz - 1, kind }); a += sz; } }); return out; }
    const k = n > 15 ? 2 : 1;
    const out = []; let a = 1; for (let p = 0; p < k; p++) { const sz = Math.floor(n / k) + (p < n % k ? 1 : 0); if (sz <= 0) continue; out.push({ k: p + 1, a, b: a + sz - 1 }); a += sz; } return out; }
  function defJammers(n, pk) {
    const j = {};
    if (pk && pk[0] && pk[0].kind) { for (const p of pk) { if (p.kind === 'man') { let last = -9; for (let i = p.a + 1; i <= p.b; i += 3) { j[i] = 'WB-300'; last = i; } if (p.b - last > 1) j[p.b] = 'WB-300'; if (p.a === p.b) j[p.a] = 'WB-300'; } else if (p.kind === 'soft') { j[p.a] = 'WB-300'; j[p.b] = 'WB-300'; } } return j; }
    if (pk && pk.length > 1) { for (const p of pk) { const sz = p.b - p.a + 1, need = Math.ceil(sz / 3); let c = 0; for (let i = p.a + 1; i <= p.b; i += 3) { j[i] = 'WB-300'; c++; } if (c < need) j[p.b] = 'WB-300'; if (sz === 1) j[p.a] = 'WB-300'; } return j; }
    let c = 0; for (let i = 2; i <= n; i += 3) { j[i] = 'WB-300'; c++; } if (c < Math.ceil(n / 3) && !j[n]) j[n] = 'WB-300'; return j; }
  // close time: winter 16:00, summer 18:00; WRD convoys close by 16:30 (or the summer time if later)
  function sopClose(movType, r) { const base = r.season === 'summer' ? r.closeSummer : r.closeWinter; return movType === 'WRD' ? Math.max(base, r.wrdCloseBy) : base; }
  const MOV_TYPES = ['Routine', 'WRD', 'Rearward', 'Emergency'];
  // convoy commander by convoy size [SOP]
  const RANKS = { 'Sub.': 1, 'Lt.': 2, 'Capt.': 3, 'Maj.': 4 };
  function cmdNeed(n) { return n <= 3 ? { min: 1, text: 'a JCO' } : n <= 5 ? { min: 2, text: 'a Lt or Capt' } : n <= 15 ? { min: 4, text: 'a Maj' } : { min: 4, text: 'a Maj, with a 2nd packet commander', pkt2: true }; }
  function sopSpeed(P) { if (P.movType === 'WRD') return 50; return P.vehicles.some(v => HEAVY.includes(v.type)) ? 40 : 50; }
  const baseByName = n => MAPENG.world().bases.find(b => b.name === n);
  const placeByName = n => MAPENG.world().settlements.find(b => b.name === n) || baseByName(n);
  // Categories that cancel the movement at once (client's standing rule). Technical vehicle problems are not in the list.
  const CANCEL_ON = ['Firing / attack', 'Suspicious object', 'Suspicious people', 'Road blocked', 'Someone hurt', 'Something else'];
  const TECHNICAL = ['Vehicle broken down', 'Staying with a damaged vehicle', 'Convoy stopped', 'Vehicle problem'];
  const DEFAULT_RULES = { reportEvery: 30, missedForAlert: 2, leadStopMin: 5, tailStopMin: 5, otherStopMin: 3, splitKm: 2, gpsStaleMin: 5, approachKm: 3, bdClearBy: 10 * 60 + 30, cutoff: 15 * 60, closeBy: 16 * 60, qrfCutoff: 14 * 60 + 30, wrdReadyBy: 10 * 60, wrdCloseBy: 16 * 60 + 30, closeWinter: 16 * 60, closeSummer: 18 * 60, season: 'winter', closeAuto: true, packetGap: 300 };
  const CARGO = ['Rations and stores', 'Fuel', 'Personnel', 'Ammunition', 'Medical stores', 'Engineer stores', 'Mixed'];
  const UNIT_STEPS = ['At the brigade', 'Moving to its area', 'Clearing its area', 'Area cleared', 'Pickets placed', 'Moving back to the brigade', 'Back at the brigade'];
  const PK_STEPS = ['Planned', 'Moving with its BD team', 'Dropped off, picket site being cleared', 'In position on high ground', 'Coming back', 'Back at the brigade'];

  /* ---------- plan normalisation ---------- */
  let PLANSEQ = 100;
  function cargoTypeOf(c) { return c === 'Fuel' ? 'Fuel tanker' : c === 'Personnel' ? 'TCV (EAP)' : '5 Ton'; }
  function defVType(n, i, cargoType, movType) { const pks = packetsOf(n, movType); const j = defJammers(n, pks);
    if (pks[0] && pks[0].kind) { const p = pks.find(q => i >= q.a && i <= q.b) || pks[0];
      if (p.kind === 'man') { let amb = -1; for (let q = Math.min(p.b, p.a + 3); q > p.a; q--) if (!j[q]) { amb = q; break; } return i === p.a || j[i] ? 'S/D Cabin (EAP)' : (movType === 'WRD' && i === amb) ? 'Ambulance' : 'TCV (EAP)'; }
      if (p.kind === 'soft') return i === p.a || i === p.b ? 'S/D Cabin (EAP)' : (i === p.b - 1 && p.b - p.a >= 3) ? 'Recovery vehicle' : '5 Ton';
      return i === n ? 'S/D Cabin (EAP)' : 'HMT (civil)'; } const rec = n >= 5 ? (j[n - 1] ? n - 2 : n - 1) : 0; return i === 1 || i === n || j[i] ? 'S/D Cabin (EAP)' : i === rec ? 'Recovery vehicle' : (n >= 7 && i === 4) ? 'Ambulance' : cargoType; }
  function reassignCrew(P) { const n = P.vehicles.length; const pk = packetsOf(n, P.movType); const a = assignCrew(P.crew, n, P.vehicles.map(v => v.type), P.c1Id, P.c2Id, P.jammers || defJammers(n, pk)); seatPacketCdrs(a, pk, [P.pkt2Id, P.pkt3Id]); P.vehicles.forEach((v, i) => { v.dId = a[i].dId; v.cId = a[i].cId; v.pIds = a[i].pIds; }); }
  function seatPacketCdrs(a, pk, ids) {
    pk.slice(1).filter(p => p.kind !== 'hmt').forEach((p, j) => { const id = ids[j]; const ti = p.a - 1; if (!id || !a[ti] || ti === a.length - 1 || a[ti].cId === id) return;
      const cur = a.findIndex(o => o.cId === id), curP = a.findIndex(o => o.pIds.includes(id)), curD = a.findIndex(o => o.dId === id); const old = a[ti].cId;
      if (cur >= 0 && cur !== 0 && cur !== a.length - 1) { a[cur].cId = old; a[ti].cId = id; }
      else if (curD >= 0 && old) { a[curD].dId = old; a[ti].cId = id; }
      else if (curP >= 0) { a[curP].pIds = a[curP].pIds.filter(x => x !== id); if (old) a[curP].pIds.push(old); a[ti].cId = id; } }); }
  function finalisePlan(P) {
    if (!P.packets && !P.vehicles) P.packets = packetsOf(P.nVehicles || 6, P.movType);
    P.route = buildRoute(P.stops); P.S = cum(P.route); P.L = P.S[P.S.length - 1];
    P.rules = Object.assign({}, DEFAULT_RULES, P.rules || {});
    for (const c of P.checkpoints) { if (c.s === undefined) c.s = nearestS(P.route, P.S, c.x, c.y).s; const p = atS(P.route, P.S, c.s); c.x = p.x; c.y = p.y; }
    P.checkpoints.sort((a, b) => a.s - b.s); P.checkpoints.forEach((c, i) => { c.id = 'CP' + (i + 1); if (!c.name) c.name = 'Checkpoint ' + (i + 1); if (c.halt === undefined) c.halt = 10; });
    const B = BRIGADES.find(b => b.id === P.brigadeId) || BRIGADES[0];
    P.brigade = { id: B.id, name: B.name, cdr: B.cdr, base: (P.base && (B.bases || []).includes(P.base)) ? P.base : B.base, hq: B.base, callsign: B.callsign };
    // BD teams: chosen from the brigade's own teams A-D; each gets an area along the route (metres), default equal split
    const roster = teamsOf(B.id);
    if (!P.units) P.units = roster.slice(0, P.nUnits || 4).map(t => ({ teamKey: t.key }));
    const nU = P.units.length; let prevB = 0;
    P.units.forEach((u, i) => {
      const team = roster.find(t => t.key === (u.teamKey || TEAM_KEYS[i])) || roster[i % 4]; u.teamKey = team.key; u.team = team;
      u.n = i + 1; u.id = P.id + '-U' + team.key; u.name = team.name; u.laterBy = u.laterBy || 0;
      Object.defineProperty(u, 'strength', { get: () => team.members.length, configurable: true }); Object.defineProperty(u, 'cdr', { get: () => team.cdr.rank + ' ' + team.cdr.name, configurable: true });
      u.a = prevB; u.b = i === nU - 1 ? P.L : (u.toKm != null ? clamp(u.toKm * 1000, prevB + 300, P.L - 300) : P.L * (i + 1) / nU); prevB = u.b;
      u.reg = team.vehicles[0].reg; u.tracker = team.vehicles[0].tracker;
    });
    // pickets: people are taken from the team whose area the picket watches
    P.pickets.forEach(pk => { if (pk.s === undefined) pk.s = nearestS(P.route, P.S, pk.x, pk.y).s; });
    P.pickets.sort((a, b) => a.s - b.s);
    const used = {}; const reservedPk = new Set(P.pickets.map(p => p.memberId).filter(Boolean));
    P.pickets.forEach((pk, i) => { pk.id = 'PK' + (i + 1); pk.name = 'Picket ' + (i + 1); const prev = P.pickets[i - 1], next = P.pickets[i + 1]; if (pk.watchA == null) pk.watchA = prev ? (prev.s + pk.s) / 2 : Math.max(0, pk.s - 2000); if (pk.watchB == null) pk.watchB = next ? (pk.s + next.s) / 2 : Math.min(P.L, pk.s + 2000);
      if (pk.unitIdx != null && P.units[pk.unitIdx]) pk.unit = P.units[pk.unitIdx].id; const u = (pk.unit && P.units.find(x => x.id === pk.unit)) || P.units.find(x => pk.s >= x.a && pk.s <= x.b) || P.units[P.units.length - 1]; pk.unit = u.id;
      if (!pk.members) { const chosen = pk.memberId && u.team.members.find(m => m.id === pk.memberId && !used[m.id]); const pool = u.team.members.filter(m => !used[m.id] && !reservedPk.has(m.id) && ['Escort', 'Mine clearance', 'Signaller'].includes(m.role)); const order = pool.filter(m => m.role === 'Escort').concat(pool.filter(m => m.role !== 'Escort')); pk.members = chosen ? [chosen] : order.slice(0, 1); pk.strength = 1; pk.members.forEach(m => used[m.id] = pk.id); }
      pk.lead = pk.members[0] ? pk.members[0].id : null;
      const d = atS(P.route, P.S, pk.s); pk.dropX = d.x; pk.dropY = d.y; pk.reg = pk.reg || (u.team.vehicles[u.team.vehicles.length - 1].reg); pk.tracker = pk.tracker || (u.team.vehicles[u.team.vehicles.length - 1].tracker); });
    P.pickedOn = used;
    // convoy vehicles: type, driver, vehicle commander, crew, fuel tank
    if (!P.vehicles) { const n = P.nVehicles || 6; P.vehicles = [];
      const cargoType = cargoTypeOf(P.cargo);
      for (let i = 1; i <= n; i++) { const type = (P.vtypes && P.vtypes[i]) || defVType(n, i, cargoType, P.movType);
        P.vehicles.push({ n: i, type, reg: 'GV-' + (1000 + PLANSEQ * 10 + i), tracker: 'TRK-' + (1000 + PLANSEQ * 10 + i), fuelStart: 92 + ((i * 37) % 8) }); } }
    P.crewKey = P.crewKey || '1'; P.crew = crewsOf(P.brigade.id).find(c => c.key === P.crewKey) || crewsOf(P.brigade.id)[0];
    P.c1Id = P.c1Id || P.crew.cdr.id; P.c2Id = P.c2Id || P.crew.cdr2.id;
    { const pk = packetsOf(P.vehicles.length, P.movType); if (pk.length > 1) { const pool = P.crew.members.filter(m => m.id !== P.c1Id && m.id !== P.c2Id && (RANKS[m.rank] || 0) >= 1).sort((x, y) => (RANKS[y.rank] || 0) - (RANKS[x.rank] || 0)); const taken = new Set([P.pkt2Id, P.pkt3Id].filter(Boolean));
      const nx = () => { const m = pool.find(x => !taken.has(x.id)); if (m) taken.add(m.id); return m ? m.id : null; };
      const need = pk.filter(p => p.kind !== 'hmt').length - 1; if (need >= 1 && !P.pkt2Id) P.pkt2Id = nx(); if (need >= 2 && !P.pkt3Id) P.pkt3Id = nx(); } }
    reassignCrew(P);
    const mName = id => { const m = id && P.crew.members.find(x => x.id === id); return m ? m.rank + ' ' + m.name : '(not assigned)'; };
    Object.defineProperty(P, 'cmd1', { get: () => mName(P.c1Id), set: () => {}, configurable: true });
    Object.defineProperty(P, 'cmd2', { get: () => mName(P.c2Id), set: () => {}, configurable: true });
    P.vehicles.forEach((v, i) => { v.role = i === 0 ? '1st commander' : i === P.vehicles.length - 1 ? '2nd commander' : '';
      Object.defineProperty(v, 'driver', { get: () => v.type === 'HMT (civil)' ? 'Civil driver (no military marking)' : mName(v.dId), set: () => {}, configurable: true, enumerable: true });
      Object.defineProperty(v, 'vcdr', { get: () => mName(i === 0 ? P.c1Id : i === P.vehicles.length - 1 ? P.c2Id : v.cId), set: () => {}, configurable: true, enumerable: true });
      Object.defineProperty(v, 'crew', { get: () => (v.dId ? 1 : 0) + ((i === 0 ? P.c1Id : i === P.vehicles.length - 1 ? P.c2Id : v.cId) ? 1 : 0) + v.pIds.length, set: () => {}, configurable: true, enumerable: true });
      const sp = VSPEC[v.type] || VSPEC['5 Ton']; v.tankL = sp[0]; v.l100 = sp[1]; if (v.fuelStart == null) v.fuelStart = 95; });
    P.packets = packetsOf(P.vehicles.length, MOV_TYPES.includes(P.movType) ? P.movType : 'Routine');
    { const dj = defJammers(P.vehicles.length, P.packets); P.vehicles.forEach(v => { v.jammer = P.jammers ? (P.jammers[v.n] || null) : (dj[v.n] || null); Object.defineProperty(v, 'seats', { get: () => seatsOf(v), configurable: true }); }); }
    if (!MOV_TYPES.includes(P.movType)) P.movType = 'Routine';
    if (P.qrf === undefined) P.qrf = true;
    if (!P.sanction) P.sanction = { extent: 'intra', status: 'approved', by: P.brigade.name };
    if (P.rules.speedLimit == null || P._sopSpeed) { P.rules.speedLimit = sopSpeed(P); P._sopSpeed = true; }
    if (P.rules.closeAuto !== false) P.rules.closeBy = sopClose(P.movType, P.rules);
    if (!P.date || !SOP_CFG.week.includes(P.date)) P.dateIdx = SOP_CFG.today; else P.dateIdx = SOP_CFG.week.indexOf(P.date);
    if (P.lmgV == null) P.lmgV = 1;
    if (!P.pre) P.pre = { eme: true, brief: true, comms: true, bpj: true, cdr: true };
    if (P.movType === 'Rearward' && P.police === undefined) P.police = true; if (P.movType !== 'WRD') P.leaveN = 0; else if (P.leaveN == null) P.leaveN = 0;
    if (P.script && P.script.fuel) for (const f of P.script.fuel) { const v = P.vehicles[f.vehicle - 1]; if (v && f.start != null) v.fuelStart = f.start; }
    if (P.recovery === undefined) { const r = P.vehicles.find(v => v.type === 'Recovery vehicle'); P.recovery = r ? r.n : 0; }
    if (!P.callsign) P.callsign = 'BLUE ' + P.id.replace(/\D/g, ''); if (!P.medical) P.medical = P.brigade.base;
    PLANSEQ++;
    return P;
  }
  const unitAt = (P, s) => P.units.find(u => s >= u.a && s <= u.b) || P.units[P.units.length - 1];

  /* ---------- timeline ---------- */
  // release: time the brigade actually released the convoy (if it did so by hand); otherwise the planned departure is used
  // cancel: { t, reason } when a non-technical incident was reported live while the convoy was moving
  function buildTimeline(P, tStart, release, cancel) {
    const T = { tracks: {}, events: [], alerts: [], plan: P, steps: {}, progress: {} };
    const ev = (t, by, text, o) => { const e = Object.assign({ id: P.id + ':e' + T.events.length, t, by, text, sev: 'info' }, o || {}); T.events.push(e); return e; };
    const alert = (t, o) => { const a = Object.assign({ id: P.id + ':a' + T.alerts.length, t, plan: P.id }, o); T.alerts.push(a); return a; };
    const BDE = P.brigade.name; const step = (ent, t, k, text, by, o) => { (T.steps[ent] = T.steps[ent] || []).push({ t, k }); if (text) ev(t, BDE, text, Object.assign({ ent, kind: 'update', via: by }, o || {})); };
    const km1 = m => (m / 1000).toFixed(1);
    const R = P.route, S = P.S, L = P.L, rules = P.rules, ss = P.script || {};
    const base = baseByName(P.brigade.base); const BR = P.brigade.name;
    const depPlan = Math.max(P.dep, (tStart || 0) + 20); let dep = release != null ? release : depPlan;
    // each unit must clear its area, see its pickets into position and be back at the brigade before the convoy leaves
    const geo = {}; for (const u of P.units) { const sp = atS(R, S, u.a), ep = atS(R, S, u.b); const pin = buildRoute([{ x: base.x, y: base.y }, { x: sp.x, y: sp.y }]); const pout = buildRoute([{ x: ep.x, y: ep.y }, { x: base.x, y: base.y }]); geo[u.id] = { pin, tin: travelMin(pin), tout: travelMin(pout) }; }
    const sharedBD = (P.bdTransport || 'column') !== 'separate';
    const r0 = atS(R, S, 0); const toStart = sharedBD ? buildRoute([{ x: base.x, y: base.y }, { x: r0.x, y: r0.y }]) : null; const tTo = sharedBD ? travelMin(toStart) : 0;
    const span = (s0, s1) => { const out = []; const a = atS(R, S, s0); out.push([a.x, a.y, a.cls]); if (s1 >= s0) { for (let i = 0; i < R.length; i++) if (S[i] > s0 && S[i] < s1) out.push(R[i]); } else { for (let i = R.length - 1; i >= 0; i--) if (S[i] < s0 && S[i] > s1) out.push(R[i]); } const b = atS(R, S, s1); out.push([b.x, b.y, b.cls]); return out; };
    const spanT = (s0, s1) => Math.abs(s1 - s0) < 1 ? 0 : travelMin(span(s0, s1));
    const need = sharedBD ? tTo + spanT(0, Math.max(...P.units.map(u => u.a))) + 2 * P.units.length + Math.max(...P.units.map(u => (u.b - u.a) / 120)) + 30 + spanT(0, L) + tTo + 10
      : Math.max(...P.units.map(u => (u.laterBy || 0) + geo[u.id].tin + (u.b - u.a) / 120 + 30 + geo[u.id].tout + 10));
    const t0 = Math.max(tStart || 0, DAY0 + 10, Math.min(6 * 60 + 15, depPlan - need));

    /* ----- units: move out, clear their area, place pickets, return to the brigade ----- */
    const unitInfo = {};
    if (sharedBD) {
      // drop-off run: the transport drives along the route and drops each team at the start of its area
      const order = P.units.slice().sort((x, y) => x.a - y.a);
      const tx = new Track(P.id + ':BDX', 'transport', BR + ' BD transport'); tx.hold(DAY0, t0, base.x, base.y);
      let t = tx.path(t0, toStart); let sCur = 0; const drop = {};
      for (const u of order) { if (u.a > sCur + 1) { t = tx.path(t, span(sCur, u.a)); sCur = u.a; } const p = tx.last(); t = tx.hold(t, t + 2, p[0], p[1]); drop[u.id] = t; }
      // teams clear on foot; each picket goes up as the clearance passes it
      const tDoneT = Math.min(depPlan - 10 - (spanT(0, L) + tTo) - 30, rules.bdClearBy - 35); // BD done before the SOP time
      for (const u of P.units) {
        const tArr = drop[u.id]; let pace = clamp((u.b - u.a) / Math.max(30, tDoneT - tArr), 15, 300);
        if (ss.lateTeam && ss.lateTeam.team === u.teamKey) pace = ss.lateTeam.clearAt ? (u.b - u.a) / Math.max(30, ss.lateTeam.clearAt - 25 - tArr) : pace * ss.lateTeam.factor;
        const clearT = s => tArr + (s - u.a) / pace; const tClear = clearT(u.b);
        const pkPos = P.pickets.filter(k => k.unit === u.id).map(k => clearT(clamp(k.s, u.a, u.b)) + 25);
        unitInfo[u.id] = { leave: t0, tArr, clearT, tClear, tFin: Math.max(tClear, ...pkPos) + 3, shared: true };
      }
      // pick-up run: from the far end back towards the base, waiting for each team to finish; the pickets stay behind
      for (const u of order.slice().sort((x, y) => y.b - x.b)) { const ui = unitInfo[u.id]; const go = Math.max(t, ui.tFin - spanT(sCur, u.b)); let p = tx.last(); if (go > t) t = tx.hold(t, go, p[0], p[1]); if (Math.abs(u.b - sCur) > 1) t = tx.path(t, span(sCur, u.b)); sCur = u.b; p = tx.last(); if (ui.tFin > t) t = tx.hold(t, ui.tFin, p[0], p[1]); ui.pick = t; t = tx.hold(t, t + 2, p[0], p[1]); }
      if (sCur > 1) t = tx.path(t, span(sCur, 0)); t = tx.path(t, buildRoute([{ x: r0.x, y: r0.y }, { x: base.x, y: base.y }])); const tBack = t;
      T.tracks[tx.id] = tx; T.bdx = { id: tx.id, mode: P.bdTransport || 'column', back: tBack, start: t0 };
      ev(t0, BR, 'BD transport left ' + P.brigade.base + ' carrying ' + P.units.map(u => u.name).join(', ') + '.', { kind: 'update', ent: tx.id, via: 'BD transport' });
      for (const u of P.units) {
        const ui = unitInfo[u.id]; const tr = new Track(u.id, 'unit', BR + ' ' + u.name); tr.reg = u.reg; tr.tracker = u.tracker; tr.unit = u.id;
        const follow = (a, b) => { const pts = [], ts = []; for (let tt = a; tt < b; tt += 0.5) { const q = tx.at(tt); pts.push([q.x, q.y]); ts.push(tt); } const q = tx.at(b); pts.push([q.x, q.y]); ts.push(b); tr.timed(pts, ts); };
        tr.hold(DAY0, t0, base.x, base.y); follow(t0, ui.tArr);
        { const pts = [], ts = []; const nn = Math.max(2, Math.ceil((u.b - u.a) / 60)); for (let i = 0; i <= nn; i++) { const s = u.a + (u.b - u.a) * i / nn; const p = atS(R, S, s); pts.push([p.x + 8, p.y + 8]); ts.push(ui.clearT(s)); } tr.timed(pts, ts); }
        const pe = atS(R, S, u.b); tr.hold(ui.tClear, ui.pick, pe.x + 8, pe.y + 8); follow(ui.pick, tBack);
        ui.tr = tr; ui.back = tBack; ui.estBack = tBack; T.tracks[u.id] = tr;
        step(u.id, t0, 1, u.name + ' left ' + P.brigade.base + ' in the BD transport' + (P.units.length > 1 ? ' with the other teams' : ''), u.name);
        step(u.id, ui.tArr, 2, u.name + ' dropped off at km ' + km1(u.a) + ' by the BD transport; clearing on foot towards km ' + km1(u.b), u.name);
        const prog = T.progress[u.id] = [{ t: ui.tArr, s: u.a }];
        for (let tt = ui.tArr + 15; tt < ui.tClear - 2; tt += 15) { const s = u.a + (tt - ui.tArr) * (u.b - u.a) / Math.max(1, ui.tClear - ui.tArr); prog.push({ t: tt, s }); ev(tt, BDE, u.name + ': cleared up to km ' + km1(s), { ent: u.id, kind: 'progress', via: u.name }); }
        prog.push({ t: ui.tClear, s: u.b });
        step(u.id, ui.tClear, 3, u.name + ': whole area cleared, km ' + km1(u.a) + ' to ' + km1(u.b), u.name);
      }
      ev(tBack, BR, 'BD transport back at ' + P.brigade.base + ' with all ' + P.units.length + ' BD teams. Pickets stay in position until the convoy has passed.', { kind: 'update', ent: tx.id, via: 'BD transport' });
    } else for (const u of P.units) {
      const leave = t0 + (u.laterBy || 0); const pathIn = geo[u.id].pin; const tArr = leave + geo[u.id].tin;
      const tDone = depPlan - 10 - geo[u.id].tout - 30; // clearance finished, pickets up, time to drive back
      let pace = (u.b - u.a) / Math.max(30, tDone - tArr); pace = clamp(pace, 50, 300); // m/min, illustrative
      if (ss.lateTeam && ss.lateTeam.team === u.teamKey) pace *= ss.lateTeam.factor;
      const clearT = s => tArr + (s - u.a) / pace; const tClear = clearT(u.b);
      const tr = new Track(u.id, 'unit', BR + ' ' + u.name); tr.reg = u.reg; tr.tracker = u.tracker; tr.unit = u.id;
      tr.hold(DAY0, leave, base.x, base.y); tr.path(leave, pathIn);
      { const pts = [], ts = []; const n = Math.max(2, Math.ceil((u.b - u.a) / 60)); for (let i = 0; i <= n; i++) { const s = u.a + (u.b - u.a) * i / n; const p = atS(R, S, s); pts.push([p.x + 8, p.y + 8]); ts.push(clearT(s)); } tr.timed(pts, ts); }
      const pkT = P.pickets.filter(k => k.unit === u.id).map(k => clearT(clamp(k.s, u.a, u.b)) + 26); const estBack = Math.max(tClear, ...pkT) + 3 + geo[u.id].tout;
      unitInfo[u.id] = { leave, tArr, clearT, tClear, tr, estBack };
      T.tracks[u.id] = tr;
      step(u.id, leave, 1, u.name + ' left ' + P.brigade.base + ' for its area, km ' + km1(u.a) + ' to ' + km1(u.b), u.name);
      step(u.id, tArr, 2, u.name + ' reached its area at km ' + km1(u.a) + ' and started clearance.', u.name);
      const prog = T.progress[u.id] = [{ t: tArr, s: u.a }];
      for (let t = tArr + 15; t < tClear - 2; t += 15) { const s = u.a + (t - tArr) * pace; prog.push({ t, s }); ev(t, BDE, u.name + ': cleared up to km ' + km1(s), { ent: u.id, kind: 'progress', via: u.name }); }
      prog.push({ t: tClear, s: u.b });
      step(u.id, tClear, 3, u.name + ': whole area cleared, km ' + km1(u.a) + ' to ' + km1(u.b), u.name);
    }

    /* ----- convoy release from the brigade ----- */
    let heldFor = null;
    if (release == null && ss.lateTeam) { const lateU = P.units.find(u => u.teamKey === ss.lateTeam.team); const back = unitInfo[lateU.id].estBack; if (back + 5 > dep) { heldFor = { team: lateU.name, until: back }; dep = Math.ceil(back + 5); } }
    if (heldFor) { ev(depPlan - 5, BR, P.name + ' held at ' + P.brigade.base + ': ' + heldFor.team + ' is still clearing its area. The convoy leaves when it is back.', { kind: 'toConvoy' }); alert(depPlan - 5, { sev: 'amber', src: 'Brigade report', level: 'brigade', cat: 'Departure held', title: P.name + ' departure held — ' + heldFor.team + ' not back yet', body: heldFor.team + ' is slower than planned. Planned departure ' + hhmm(depPlan) + '; the convoy will leave when the team is back.', by: BR, closedAt: dep - 3, closeText: heldFor.team + ' back; convoy released.' }); }
    if (heldFor && release == null && dep > rules.cutoff) { T.postponed = { t: rules.cutoff, team: heldFor.team, dep };
      const ha = T.alerts[T.alerts.length - 1]; if (ha && ha.cat === 'Departure held') { ha.closedAt = rules.cutoff; ha.closeText = 'Cut-off passed: movement postponed.'; }
      ev(rules.cutoff, BR, P.name + ' not released: the cut-off (' + hhmm(rules.cutoff) + ') passed before ' + heldFor.team + ' was back. Movement postponed; the convoy stays at ' + P.brigade.base + '.', { kind: 'cancel' });
      ev(rules.cutoff + 1, BR, 'To the convoy: movement postponed (cut-off passed). Stand down at ' + P.brigade.base + '.', { kind: 'toConvoy' });
      dep = DAY1 + 30; }
    else if (release != null) ev(release, BR, P.name + ' released from ' + P.brigade.base + ' on the brigade\'s order.', { kind: 'release' });
    else ev(dep - 3, BR, 'All BD teams report their areas cleared and pickets in position. ' + P.name + ' released from ' + P.brigade.base + '.', { kind: 'release' });
    T.release = release != null ? release : dep - 3; const depM = T.postponed ? depPlan : dep;

    /* ----- convoy motion (0.25 min steps) ----- */
    const V = P.vehicles; const n = V.length; const gap = 50; // 50 m between vehicles [SOP]
    const pkOf = V.map((v, i) => (P.packets || []).findIndex(p => i + 1 >= p.a && i + 1 <= p.b)); const pGap = rules.packetGap || 300;
    const off = i => i * gap + Math.max(0, pkOf[i] || 0) * pGap; // distance behind the lead vehicle: 50 m apart, packets a little further apart
    const dt = 0.25; const N = Math.ceil((DAY1 - DAY0) / dt) + 1;
    const capM = (rules.speedLimit || 50) * 1000 / 60; const vm = cls => Math.min(mpm(cls), capM); // nobody plans above the convoy speed limit
    const sArr = V.map(() => new Float32Array(N)); const st = V.map(() => ({ s: 0, det: false, stopUntil: -1 }));
    let haltUntil = -1, holdCP = null, arrivedLead = null, arrivedAll = null, departed = false; const cpDone = new Set(), pkDone = new Set();
    const sTrig = f => f * L; let dropDone = false, disableDone = false, leadStopDone = false, tailStopDone = false, holdDone = false, incDone = false;
    let cancelT = cancel ? cancel.t : null, cancelReason = cancel ? cancel.reason : null, turnUntil = null, backAll = null;
    for (let k = 0; k < N; k++) {
      const t = DAY0 + k * dt;
      if (cancelT !== null && t >= cancelT && departed && arrivedLead === null) {
        // movement cancelled: stop, turn round, and drive back to the start; the last vehicle now leads
        if (turnUntil === null) { turnUntil = t + 3; T._cancelS = st[0].s; for (const f of st) { f.det = false; f.stopUntil = -1; } }
        if (t >= turnUntil) {
          const back = st[n - 1]; back.s = Math.max(0, back.s - vm(atS(R, S, back.s).cls) * dt);
          for (let i = n - 2; i >= 0; i--) { const f = st[i]; const vmax = vm(atS(R, S, f.s).cls) * dt * 1.1; const target = st[i + 1].s + (off(i + 1) - off(i)); if (f.s > target) f.s = Math.max(target, f.s - vmax); }
          if (backAll === null && back.s <= 0.5 && st[0].s <= off(n - 1) + 2) { backAll = t; ev(t, 'GPS', P.name + ' back at ' + P.from + '. All ' + n + ' vehicles in (vehicle GPS)', { kind: 'gps', x: R[0][0], y: R[0][1] }); }
        }
      } else if (t >= dep && arrivedLead === null) {
        const lead = st[0];
        if (!departed) { departed = true; ev(t, 'GPS', P.name + ' left ' + P.from + ' (vehicle GPS)', { kind: 'gps', x: R[0][0], y: R[0][1] }); }
        if (ss.disable && !disableDone && lead.s >= sTrig(ss.disable.at)) { disableDone = true; const vk = st[ss.disable.vehicle - 1], tail = st[n - 1]; vk.det = true; vk.stopUntil = t + ss.disable.min; vk.stopAt = vk.s; tail.det = true; tail.stopUntil = t + ss.disable.min; tail.stopAt = vk.s - 45; T._disableT = t; T._disableS = vk.s; }
        if (ss.incident && !incDone && lead.s >= sTrig(ss.incident.at)) { incDone = true; T._incT = t; T._incS = lead.s; if (cancelT === null || t + 1 < cancelT) { cancelT = t + 1; cancelReason = ss.incident.cat; } }
        if (ss.leadStop && !leadStopDone && lead.s >= sTrig(ss.leadStop.at)) { leadStopDone = true; lead.stopUntil = t + ss.leadStop.min; T._leadStopT = t; T._leadStopS = lead.s; }
        if (ss.drop && !dropDone && st[ss.drop.vehicle - 1].s >= sTrig(ss.drop.at)) { dropDone = true; const vk = st[ss.drop.vehicle - 1]; vk.det = true; vk.stopUntil = t + ss.drop.min; vk.stopAt = vk.s; T._dropT = t; T._dropS = vk.s; }
        if (ss.tailStop && !tailStopDone && st[n - 1].s >= sTrig(ss.tailStop.at)) { tailStopDone = true; const tail = st[n - 1]; tail.det = true; tail.stopUntil = t + ss.tailStop.min; tail.stopAt = tail.s; T._tailStopT = t; T._tailStopS = tail.s; }
        const cls = atS(R, S, lead.s).cls; let v = vm(cls) * dt;
        if (t < lead.stopUntil || t < haltUntil) v = 0;
        if (holdCP && (holdCP.until === null || t < holdCP.until)) v = 0;
        if (v > 0) {
          let ns = Math.min(L, lead.s + v);
          for (const c of P.checkpoints) if (!cpDone.has(c.id) && lead.s < c.s && ns >= c.s) { cpDone.add(c.id); ns = c.s; haltUntil = t + c.halt; ev(t, 'GPS', P.name + ' reached ' + c.id + ' ' + c.name + ' (vehicle GPS)', { kind: 'gps', x: c.x, y: c.y, cp: c.id }); if (ss.holdAt && !holdDone && c.id === ss.holdAt.cp) { holdDone = true; holdCP = { cp: c.id, until: null, t }; T._holdT = t; } }
          for (const pk of P.pickets) if (!pkDone.has(pk.id) && lead.s < pk.s && ns >= pk.s) { pkDone.add(pk.id); ev(t, 'GPS', P.name + ' passed ' + pk.name + ' (vehicle GPS)', { kind: 'gps', x: pk.dropX, y: pk.dropY, pk: pk.id }); }
          lead.s = ns; if (lead.s >= L) arrivedLead = t;
        }
        if (haltUntil > 0 && t >= haltUntil - dt && st.some(x => x.det)) haltUntil = t + dt;
        let slot = 1;
        if (ss.harsh) for (const hb of ss.harsh) { if (!hb._t && lead.s >= sTrig(hb.at)) hb._t = t; }
        for (let i = 1; i < n; i++) { const f = st[i]; const vmax = vm(atS(R, S, f.s).cls) * dt * (ss.speeder && i === ss.speeder.vehicle - 1 ? ss.speeder.factor : 1.1);
          if (f.det) { if (t < f.stopUntil) { if (f.stopAt !== undefined && f.s < f.stopAt) f.s = Math.min(f.stopAt, f.s + vmax); } else { const target = lead.s - off(i); f.s = Math.min(Math.max(f.s, target), f.s + vmax); if (f.s >= target - 3) f.det = false; } continue; }
          const target = lead.s - off(slot); slot++; const braking = ss.harsh && ss.harsh.some(hb => hb.vehicle === i + 1 && hb._t && t >= hb._t && t < hb._t + 1); if (!braking && target > f.s) f.s = Math.min(target, f.s + vmax); f.s = Math.max(0, f.s); }
      } else if (arrivedLead !== null) {
        for (let i = 1; i < n; i++) { const f = st[i]; if (f.det && t < f.stopUntil) continue; f.det = false; const target = L - off(i); const vmax = mpm('secondary') * dt * 1.1; if (target > f.s) f.s = Math.min(target, f.s + vmax); }
        if (arrivedAll === null && st.every((f, i) => f.s >= L - off(i) - 2)) { arrivedAll = t; ev(t, 'GPS', P.name + ' arrived at ' + P.to + '. All ' + n + ' vehicles in (vehicle GPS)', { kind: 'gps', x: R[R.length - 1][0], y: R[R.length - 1][1] }); }
      }
      if (holdCP && holdCP.until === null && ss.holdAt && T._holdT !== undefined && t >= T._holdT + ss.holdAt.min) holdCP.until = t;
      for (let i = 0; i < n; i++) sArr[i][k] = st[i].s;
    }
    if (arrivedAll === null) arrivedAll = arrivedLead;
    T.cancel = turnUntil !== null ? { t: cancelT, reason: cancelReason, s: T._cancelS, back: backAll } : null; if (T.cancel) arrivedAll = null;
    T.dep = T.postponed ? T.postponed.dep : dep; T.arrived = arrivedAll; T.sArr = sArr; T.dt = dt; T.gap = gap;
    V.forEach((v, i) => { const tr = new Track(P.id + ':V' + v.n, 'vehicle', 'Vehicle ' + v.n); tr.reg = v.reg; tr.tracker = v.tracker; tr.vn = v.n; const pts = [], ts = []; for (let k = 0; k < N; k += 2) { const t = DAY0 + k * dt; const p = atS(R, S, sArr[i][k]); const prev = pts[pts.length - 1]; if (prev && Math.hypot(prev[0] - p.x, prev[1] - p.y) < 0.5 && k % 8) continue; pts.push([p.x, p.y]); ts.push(t); } tr.timed(pts, ts); T.tracks[tr.id] = tr; });
    const sOf = (i, t) => sArr[i][clamp(Math.round((t - DAY0) / dt), 0, N - 1)]; T.sOf = sOf;
    /* ----- telemetry: speed, distance, fuel, stops, sudden braking, over-speed (per vehicle, per minute) ----- */
    const M0 = DAY0, NM = Math.ceil((DAY1 - DAY0)) + 1; const tMoveEnd = () => (T.cancel ? (T.cancel.back || DAY1) : (arrivedAll || DAY1));
    T.veh = V.map((v, i) => ({ spd: new Float32Array(NM), odo: new Float32Array(NM), fuel: new Float32Array(NM), events: [] }));
    const limit = rules.speedLimit || 50; const idleLh = 2.5; // idling fuel L/h [Assumption]
    const leak = ss.leak || null; const leakT0 = leak ? timeAtS(0, leak.at * L) : DAY1;
    V.forEach((v, i) => { const tv = T.veh[i]; let odo = 0, fuelL = v.tankL * v.fuelStart / 100, over = false, lowA = false, lowR = false, leakA = false;
      for (let m = 0; m < NM; m++) { const t = M0 + m; const k0 = Math.round((t - 1 - DAY0) / dt), k1 = Math.round((t - DAY0) / dt);
        const d = k0 >= 0 && k1 < N ? Math.abs(sArr[i][k1] - sArr[i][k0]) : 0; const sp = d * 0.06; odo += d;
        const moving = t > dep && t <= tMoveEnd() + 1; let burn = d / 1000 * v.l100 / 100 + (moving && sp < 1 ? idleLh / 60 : 0);
        if (leak && leak.vehicle === v.n && t >= leakT0) burn += leak.lpm;
        fuelL = Math.max(0, fuelL - burn); tv.spd[m] = sp; tv.odo[m] = odo; tv.fuel[m] = fuelL / v.tankL * 100;
        const pct = tv.fuel[m]; const p = atS(R, S, sArr[i][Math.min(N - 1, k1)]);
        if (sp > limit + 5 && !over) { over = true; tv.events.push({ t, kind: 'overspeed', text: 'Over the speed limit: ' + Math.round(sp) + ' km/h (limit ' + limit + ')', s: sArr[i][k1] }); if (!T._overA) { T._overA = alert(t, { sev: 'amber', src: 'GPS rule', level: 'gps', cat: 'Over-speed', title: 'Vehicle ' + v.n + ' over the speed limit (' + Math.round(sp) + ' km/h)', body: 'Vehicle ' + v.n + ' (' + v.type + ', driver ' + v.driver + ') is driving at ' + Math.round(sp) + ' km/h. The convoy limit is ' + limit + ' km/h.', x: p.x, y: p.y, s: sArr[i][k1] }); } }
        if (sp <= limit - 2) over = false;
        if (pct < 20 && !lowA) { lowA = true; tv.events.push({ t, kind: 'fuel', text: 'Fuel below 20%' }); alert(t, { sev: 'amber', src: 'Fuel', level: 'gps', cat: 'Low fuel', title: 'Vehicle ' + v.n + ' fuel below 20%', body: 'Vehicle ' + v.n + ' (' + v.type + ') has about ' + Math.round(fuelL) + ' L left (estimate). Technical: the convoy carries on.', x: p.x, y: p.y }); }
        if (pct < 10 && !lowR) { lowR = true; tv.events.push({ t, kind: 'fuel', text: 'Fuel below 10%' }); alert(t, { sev: 'red', src: 'Fuel', level: 'gps', cat: 'Fuel very low', title: 'Vehicle ' + v.n + ' fuel below 10%', body: 'Vehicle ' + v.n + ' has about ' + Math.round(fuelL) + ' L left (estimate). It may not reach ' + P.to + '. Technical: the convoy carries on; decide on refuelling or towing.', x: p.x, y: p.y }); }
        if (leak && leak.vehicle === v.n && !leakA && m > 10 && t >= leakT0 + 8) { leakA = true; alert(t, { sev: 'amber', src: 'Fuel', level: 'gps', cat: 'Fuel falling fast', title: 'Vehicle ' + v.n + ': fuel falling much faster than normal', body: 'Fuel use over the last 10 minutes is several times what this ' + v.type + ' normally uses. Possible leak. Technical: the convoy carries on.', x: p.x, y: p.y }); tv.events.push({ t, kind: 'fuel', text: 'Fuel falling fast — possible leak' }); }
      } });
    // stops of the convoy (lead vehicle), planned or not
    T.stops = []; { let st0 = null; for (let m = Math.ceil(dep - DAY0); m < NM; m++) { const t = M0 + m; if (t > tMoveEnd()) break; const sp = T.veh[0].spd[m]; if (sp < 1) { if (st0 === null) st0 = t; } else if (st0 !== null) { if (t - st0 >= 1) addStop(st0, t); st0 = null; } } if (st0 !== null && tMoveEnd() - st0 >= 1) addStop(st0, tMoveEnd()); }
    function addStop(a, b) { const s0 = sOf(0, a + 0.5); if (s0 <= 30 && a <= dep + 1) return; const cp = P.checkpoints.find(c => Math.abs(c.s - s0) < 260); const p = atS(R, S, s0); const atEnd = s0 >= L - 300 || (T.cancel && s0 < 300); if (atEnd) return;
      const near = MAPENG.world().settlements.filter(x => Math.hypot(x.x - p.x, x.y - p.y) < 2500).sort((x, y) => Math.hypot(x.x - p.x, x.y - p.y) - Math.hypot(y.x - p.x, y.y - p.y))[0];
      T.stops.push({ t0: a, t1: b, s: s0, x: p.x, y: p.y, planned: !!cp, where: cp ? cp.id + ' ' + cp.name : 'km ' + km1(s0) + (near ? ' near ' + near.name : ''), turning: !!(T.cancel && a >= T.cancel.t - 1 && a <= T.cancel.t + 4) }); }
    // sudden braking: an unplanned stop from speed, plus scripted events from the trackers' motion sensors
    for (const stp of T.stops) { if (stp.planned || stp.turning) continue; const m = Math.round(stp.t0 - DAY0) - 1; if (m > 0 && T.veh[0].spd[m] > 20) for (let i = 0; i < n; i++) T.veh[i].events.push({ t: stp.t0, kind: 'brake', text: 'Sudden braking at ' + stp.where, s: stp.s }); }
    if (ss.harsh) for (const hb of ss.harsh) { if (!hb._t) continue; const sv = sOf(hb.vehicle - 1, hb._t); T.veh[hb.vehicle - 1].events.push({ t: hb._t, kind: 'brake', text: 'Sudden braking at km ' + km1(sv), s: sv }); (T._harshT = T._harshT || []).push(hb._t); delete hb._t; }
    V.forEach((v, i) => { const hb = T.veh[i].events.filter(e => e.kind === 'brake').sort((a, b) => a.t - b.t); for (let j = 2; j < hb.length; j++) if (hb[j].t - hb[j - 2].t <= 30) { const p = atS(R, S, hb[j].s || 0); alert(hb[j].t, { sev: 'amber', src: 'GPS rule', level: 'gps', cat: 'Repeated sudden braking', title: 'Vehicle ' + v.n + ': repeated sudden braking', body: 'Vehicle ' + v.n + ' (driver ' + v.driver + ') braked hard 3 times in 30 minutes. Check the driver and the vehicle at the next checkpoint.', x: p.x, y: p.y }); break; } });
    for (const tv of T.veh) tv.events.sort((a, b) => a.t - b.t);
    T.tele = m => m;
    function timeAtS(i, s) { for (let k = 0; k < N; k++) if (sArr[i][k] >= s) return DAY0 + k * dt; return DAY1; }
    T.timeAtS = timeAtS;
    if (ss.gpsSilent) { const ta = timeAtS(0, sTrig(ss.gpsSilent.from)), tb = timeAtS(0, sTrig(ss.gpsSilent.to)); for (const v of V) T.tracks[P.id + ':V' + v.n].silent.push([Math.floor(ta), Math.floor(tb)]); T._silent = [ta, tb]; }

    /* ----- pickets: ride with their unit, dropped as clearance passes, report through the unit, withdraw after arrival ----- */
    const tEnd = T.postponed ? T.postponed.t + 5 : T.cancel ? (T.cancel.back || DAY1 - 60) : arrivedAll; const tW = tEnd + 15; T.withdraw = tW;
    const unitDone = {};
    for (const pk of P.pickets) {
      const u = P.units.find(x => x.id === pk.unit); const ui = unitInfo[u.id]; const tr = new Track(pk.id, 'picket', pk.name + ' team vehicle'); tr.reg = pk.reg; tr.tracker = pk.tracker;
      const tDrop = ui.clearT(clamp(pk.s, u.a, u.b)); if (!sharedBD) tr.hold(DAY0, ui.leave, base.x, base.y);
      if (!sharedBD) { const pts = [], ts = []; for (let t = ui.leave; t <= tDrop; t += 1) { const p = ui.tr.at(t); pts.push([p.x - 20, p.y + 20]); ts.push(t); } pts.push([pk.dropX + 12, pk.dropY + 12]); ts.push(tDrop + 1); tr.timed(pts, ts); }
      // after dropping the picket the vehicle goes back to the brigade; at withdrawal it drives out again to collect them
      const home = buildRoute([{ x: pk.dropX, y: pk.dropY }, { x: base.x, y: base.y }]); const tHome = travelMin(home);
      const tAtBase = sharedBD ? DAY0 : (tr.hold(tDrop + 1, tDrop + 4, pk.dropX + 12, pk.dropY + 12), tr.path(tDrop + 4, home));
      const walk = Math.hypot(pk.x - pk.dropX, pk.y - pk.dropY) / 50 + 5; // walking down at about 3 km/h [Assumption]
      const tRoad = tW + walk; const tLeave = Math.max(tAtBase + 1, tRoad - tHome);
      tr.hold(tAtBase, tLeave, base.x, base.y); const out = buildRoute([{ x: base.x, y: base.y }, { x: pk.dropX, y: pk.dropY }]); const tArrive = tr.path(tLeave, out);
      const tGo = Math.max(tArrive, tRoad) + 3; tr.hold(tArrive, tGo, pk.dropX + 12, pk.dropY + 12); const tBack = tr.path(tGo, home);
      // the people: on high ground, then walking down to the road, then in the vehicle
      const pp = new Track(pk.id + ':people', 'people', pk.name); pp.hold(DAY0, ui.leave, base.x, base.y); { const pts = [], ts = []; for (let t = ui.leave; t < tDrop; t += 0.5) { const q = ui.tr.at(t); pts.push([q.x, q.y]); ts.push(t); } if (pts.length) pp.timed(pts, ts); } const tUp = tDrop + clamp(Math.hypot(pk.x - pk.dropX, pk.y - pk.dropY) / 45, 4, 20); pp.timed([[pk.dropX, pk.dropY], [pk.x, pk.y]], [tDrop, tUp]); pp.hold(tUp, tW, pk.x, pk.y); pp.timed([[pk.x, pk.y], [pk.dropX, pk.dropY]], [tW, tRoad]); pp.hold(tRoad, tGo, pk.dropX, pk.dropY); T.tracks[pk.id + ':people'] = pp;
      pk._tRoad = tRoad; pk._tPick = tGo; pk._tLeave = tLeave;
      T.tracks[pk.id] = tr; pk._tDrop = tDrop; pk._tPos = tDrop + 25; pk._tBack = tBack;
      unitDone[u.id] = Math.max(unitDone[u.id] || 0, pk._tPos);
      step(pk.id, ui.leave, 1, pk.name + ' (' + pk.members.length + (pk.members.length === 1 ? ' person' : ' persons') + ') moving with ' + u.name, u.name);
      step(pk.id, tDrop + 2, 2, pk.name + ' dropped off at km ' + km1(pk.s) + '; picket site being cleared', u.name);
      step(pk.id, pk._tPos, 3, pk.name + ': in position on high ground, watching km ' + km1(pk.watchA) + ' to ' + km1(pk.watchB), pk.name);
      step(pk.id, tW, 4, pk.name + ': ' + (T.cancel ? 'convoy is back at the brigade' : 'convoy has arrived') + '; walking down to the road', pk.name);
      ev(pk._tLeave, BDE, 'Vehicle ' + pk.reg + ' left ' + P.brigade.base + ' to collect ' + pk.name, { ent: pk.id, kind: 'update', via: u.name });
      ev(pk._tPick, BDE, pk.name + ': picked up at km ' + km1(pk.s) + ', on the way back', { ent: pk.id, kind: 'update', via: u.name });
      step(pk.id, tBack + 3, 5, pk.name + ': back at ' + P.brigade.base + '. Counted ' + pk.members.length + ' of ' + pk.members.length, pk.name);
      const sil = ss.picketSilent && ss.picketSilent.pk === pk.id ? ss.picketSilent : null;
      for (let t = pk._tPos + rules.reportEvery; t < tW; t += rules.reportEvery) { const tj = t + ((pk.s / 97) % 5) - 2; if (sil && tj >= sil.from && tj < sil.until) continue; ev(tj, BDE, pk.name + ' checked in: all quiet', { ent: pk.id, kind: 'routine', via: pk.name }); }
      if (sil) ev(sil.until + 2, BDE, pk.name + ' checked in again: all quiet', { ent: pk.id, kind: 'routine', via: pk.name });
    }
    // units go back to the brigade once their area is cleared and their pickets are in position
    for (const u of P.units) { const ui = unitInfo[u.id]; const tPlaced = Math.max(ui.tClear, unitDone[u.id] || ui.tClear); const np = P.pickets.filter(p => p.unit === u.id).length;
      step(u.id, tPlaced, 4, u.name + ': ' + (np ? 'all ' + np + ' pickets placed' : 'no pickets to place') + '.', u.name);
      if (ui.shared) { step(u.id, ui.pick, 5, u.name + ' picked up by the BD transport at km ' + km1(u.b) + '; going back to base. Its pickets stay in position.', u.name); step(u.id, ui.back, 6, u.name + ' back at ' + P.brigade.base + ' (GPS)', u.name); continue; }
      const p = ui.tr.last(); ui.tr.hold(ui.tr.end(), tPlaced + 3, p[0], p[1]); const back = buildRoute([{ x: p[0], y: p[1] }, { x: base.x, y: base.y }]); const tb = ui.tr.path(tPlaced + 3, back);
      step(u.id, tPlaced + 3, 5, u.name + ' moving back to the brigade', u.name); step(u.id, tb, 6, u.name + ' back at ' + P.brigade.base + ' (GPS)', u.name); ui.back = tb; }
    T.unitInfo = unitInfo;
    { // SOP times: BD and pickets clear by; no departure after the cut-off; movement closed by the close time
      const tReady = Math.max(...P.units.map(u => Math.max(unitInfo[u.id].tClear, unitDone[u.id] || 0))); T.bdReady = tReady;
      if (tReady > rules.bdClearBy) { const a = alert(rules.bdClearBy, { sev: 'amber', src: 'SOP rule', level: 'gps', cat: 'BD / pickets late', title: 'BD and pickets not clear by ' + hhmm(rules.bdClearBy), body: 'The SOP requires BD and pickets to be clear by ' + hhmm(rules.bdClearBy) + '. Expected at ' + hhmm(tReady) + '.' }); a.closedAt = tReady; a.closeText = 'All BD areas cleared and pickets in position at ' + hhmm(tReady) + '.'; }
      if (P.movType === 'Emergency' && dep > rules.qrfCutoff) alert(rules.qrfCutoff, { sev: 'red', src: 'SOP rule', level: 'gps', cat: 'QRF after cut-off', title: P.name + ': QRF not moving by its cut-off (' + hhmm(rules.qrfCutoff) + ')', body: 'The QRF may not start after ' + hhmm(rules.qrfCutoff) + '. Planned or held departure ' + hhmm(dep) + '.' });
      if (dep > rules.cutoff) alert(rules.cutoff, { sev: 'red', src: 'SOP rule', level: 'gps', cat: 'Departure after cut-off', title: P.name + ' has not left by the cut-off (' + hhmm(rules.cutoff) + ')', body: T.postponed ? 'No convoy may start after ' + hhmm(rules.cutoff) + '. ' + T.postponed.team + ' was not back in time (expected ' + hhmm(T.postponed.dep - 5) + '), so the movement is postponed.' : 'No convoy may start after ' + hhmm(rules.cutoff) + '. Planned or held departure ' + hhmm(dep) + '. The brigade must seek Movement Control’s direction.' });
      const tClose = T.cancel ? T.cancel.back : arrivedAll; if (departed && (tClose == null || tClose > rules.closeBy)) { const a = alert(rules.closeBy, { sev: 'red', src: 'SOP rule', level: 'gps', cat: 'Movement not closed', title: P.name + ' still on the road at the close time (' + hhmm(rules.closeBy) + ')', body: 'The SOP requires every movement to be closed by ' + hhmm(rules.closeBy) + '.' }); if (tClose != null) { a.closedAt = tClose; a.closeText = 'Movement closed at ' + hhmm(tClose) + '.'; } }
    }

    /* ----- scripted reports per scenario ----- */
    const report = (t, who, sev, cat, text, o) => { o = o || {}; const e = ev(t, who.name, text, { kind: 'report', sev, cat, level: who.level, ent: o.pk || (o.convoy ? 'convoy' : who.id) }); if (sev === 'red' || sev === 'amber') { const a = alert(t, { sev, src: who.level === 'unit' ? 'BD team report' : who.level === 'convoy' ? 'Convoy report' : who.level === 'picket' ? 'Picket report' : 'Brigade report', level: who.level, cat, title: cat, body: text, by: who.name, unit: who.level === 'unit' ? who.id : null, x: o.x, y: o.y, s: o.s, report: e.id, convoy: o.convoy, pk: o.pk, ent: o.pk || (o.convoy ? 'convoy' : who.id) }); e.alert = a.id; return a; } return e; };
    const uw = s => { const u = unitAt(P, s); return { name: u.name, id: u.id, level: 'unit' }; };
    const bw = { name: BR, id: P.brigade.id, level: 'brigade' };
    const c1 = { name: '1st commander (' + P.cmd1 + ')', id: 'cmd1', level: 'convoy' }, c2 = { name: '2nd commander (' + P.cmd2 + ')', id: 'cmd2', level: 'convoy' };
    T.cmdNames = { cmd1: c1.name, cmd2: c2.name };
    // routine convoy reports: leaving, each checkpoint (with how many vehicles are in), arrival
    const inAt = (t, s0) => { let k = 0; for (let i = 0; i < n; i++) if (sOf(i, t + 1) >= s0 - off(n - 1) - 2 * gap - 30) k++; return k; };
    const gpsDown = t => T._silent && t >= T._silent[0] && t < T._silent[1];
    const cmdSay = (t, who, text, o) => { if (gpsDown(t)) { const ta = T._silent[1] + 1; return ev(ta, who.name, text + ' (sent ' + hhmm(t) + ', arrived ' + hhmm(ta) + ' when the link came back)', Object.assign({ kind: 'convoy', sentAt: t }, o || {})); } return ev(t, who.name, text, Object.assign({ kind: 'convoy' }, o || {})); };
    { const pre = P.pre || {}; const nJ = V.filter(v => v.jammer).length; const t0p = Math.max(DAY0 + 1, depM - 40); const dep_ = dep; { const dep = Math.min(dep_, depM);
      if (P.movType === 'WRD') ev(Math.min(dep - 30, rules.wrdReadyBy), BR, P.name + ' formed up in the WRD ground: ' + n + ' vehicles, ambulance with nursing assistant and MP cover ready.', { kind: 'brigade' });
      if (P.movType === 'Rearward' && P.police) ev(t0p, BR, 'Police patrol on the rearward route confirmed for ' + P.name + '.', { kind: 'brigade' });
      if (pre.eme) cmdSay(Math.max(t0p, dep - 30), c1, 'EME jammer test done before moving: all ' + nJ + ' jammer' + (nJ === 1 ? '' : 's') + ' working.');
      if (pre.comms) cmdSay(Math.max(t0p, dep - 22), c1, 'Comms check: radio and mobile both working with ' + BR + '.');
      if (pre.bpj) cmdSay(Math.max(t0p, dep - 16), c1, 'Everyone in BPJs and helmets. LMG mounted on vehicle ' + (P.lmgV || 1) + '.');
      if (pre.brief) cmdSay(Math.max(t0p, dep - 10), c1, 'Drivers briefed: route, ' + rules.speedLimit + ' km/h, 50 m apart, no overtaking, no stopping to pick up or drop off anyone.'); } }
    const pkTxt = (P.packets || []).length > 1 ? ' in ' + P.packets.length + ' packets (' + P.packets.map(p => 'vehicles ' + p.a + '–' + p.b).join(', ') + ')' : '';
    if (!T.postponed) cmdSay(dep + 1, c1, 'Left ' + P.from + ' with all ' + n + ' vehicles' + pkTxt + '.');
    for (const e of T.events.filter(x => x.kind === 'gps' && x.cp)) { const cp = P.checkpoints.find(c => c.id === e.cp); const k = inAt(e.t, cp.s); cmdSay(e.t + 1, c1, 'At ' + cp.id + ' ' + cp.name + ': ' + (k >= n ? 'all ' + n + ' vehicles in.' : k + ' of ' + n + ' vehicles in; the rest are coming with the 2nd commander.')); }
    if (arrivedAll) cmdSay(arrivedAll + 1, c1, 'Arrived at ' + P.to + '. All ' + n + ' vehicles in, nothing to report.');
    if (T.cancel) { const C = T.cancel; const pC = atS(R, S, C.s);
      ev(C.t, BR, P.name + ' CANCELLED at km ' + km1(C.s) + ' because of "' + C.reason + '". Ordered back to ' + P.from + ' (standing rule: any non-technical incident cancels the movement).', { kind: 'cancel' });
      ev(C.t, BR, 'To the convoy: movement cancelled (' + C.reason + '). Turn round and go back to ' + P.from + ' now.', { kind: 'toConvoy' });
      const ca = alert(C.t, { sev: 'amber', src: 'Cancellation', level: 'gps', cat: 'Convoy cancelled', title: P.name + ' cancelled — returning to ' + P.from, body: 'Cancelled at km ' + km1(C.s) + ' because of "' + C.reason + '". The convoy turns round and drives back; the last vehicle (2nd commander) now leads.', x: pC.x, y: pC.y, s: C.s });
      if (C.back) { ca.closedAt = C.back; ca.closeText = 'All ' + n + ' vehicles back at ' + P.from + '.'; }
      cmdSay(C.t + 1, c1, 'Order received. Stopping and turning round.');
      cmdSay(C.t + 4, c2, 'Turned round. I am leading the convoy back to ' + P.from + '. All ' + n + ' vehicles together.');
      if (C.back) cmdSay(C.back + 1, c2, 'Back at ' + P.from + '. All ' + n + ' vehicles in.'); }
    const pw = pk => ({ name: pk.name, id: pk.id, level: 'picket' });
    const nearestPk = s0 => P.pickets.slice().sort((a, b) => Math.abs(a.s - s0) - Math.abs(b.s - s0))[0];
    if (ss.incident && T._incT !== undefined) {
      const I = ss.incident; const t = T._incT, s0 = I.objAt ? I.objAt * L : T._incS, p = atS(R, S, s0), pk = nearestPk(s0);
      const texts = { attack: 'Firing on ' + P.name + ' at km ' + km1(s0) + ', seen from ' + pk.name + '. No vehicle disabled.', object: 'Suspicious object beside the road at km ' + km1(s0) + ', ahead of the convoy, in an area already cleared. Keeping everyone away from it.', landslide: 'Landslide has blocked the road at km ' + km1(s0) + ', ahead of the convoy. Rocks across both lanes.', accident: 'Vehicle ' + I.vehicle + ' slid off the road edge at km ' + km1(s0) + '. Driver hurt (awake, leg injury); first aid being given. Vehicle can still be driven.' };
      const who = I.by === 'convoy' ? c1 : pw(pk);
      const a = report(t, who, 'red', I.cat, texts[I.kind], { x: p.x + Math.cos(p.h + Math.PI / 2) * 15, y: p.y + Math.sin(p.h + Math.PI / 2) * 15, s: s0, convoy: I.kind === 'attack' || I.kind === 'accident' });
      if (T.cancel && T.cancel.back) { a.closedAt = T.cancel.back + 5; a.closeText = P.name + ' is back at ' + P.from + '. Incident handed over by ' + BR + '.'; }
      if (I.kind === 'attack') report(t + 6, pw(pk), 'info', 'Update', 'Firing has stopped. Convoy is turning back.', { x: p.x, y: p.y });
      if (I.kind === 'object') report(t + 35, uw(s0), 'info', 'Update', 'The BD team is dealing with the object at km ' + km1(s0) + '.', { x: p.x, y: p.y });
      if (I.kind === 'landslide') report(t + 20, bw, 'info', 'Update', 'Road at km ' + km1(s0) + ' will need heavy machinery; it will not open today.', { x: p.x, y: p.y });
      if (I.kind === 'accident') report(t + 8, c2, 'info', 'Update', 'Injured driver moved to the ambulance (vehicle ' + (P.vehicles.findIndex(v => v.type === 'Ambulance') + 1) + '). Vehicle ' + I.vehicle + ' driven back by its commander.', { x: p.x, y: p.y });
    }
    if (ss.disable && T._disableT !== undefined) {
      const t = T._disableT, s0 = T._disableS, p = atS(R, S, s0), vk = ss.disable.vehicle;
      const a = report(t + 2, c2, 'amber', 'Vehicle broken down', 'Vehicle ' + vk + ' broken down at km ' + km1(s0) + ' (gearbox). Staying with it; the recovery vehicle is towing it. Rest going on with the 1st commander to the next checkpoint.', { x: p.x, y: p.y, s: s0, convoy: true });
      cmdSay(t + ss.disable.min, c2, 'Vehicle ' + vk + ' under tow, moving again. Bringing it to the checkpoint.');
      a.closedAt = t + ss.disable.min + 25; a.closeText = 'All vehicles together again at the checkpoint. Closed by the 2nd commander.';
    }
    if (P.scenario === 'picket') {
      const sil = ss.picketSilent; const pk = P.pickets.find(x => x.id === sil.pk); const u = P.units.find(x => x.id === pk.unit); const who = { name: u.name, id: u.id, level: 'unit' };
      const a = report(sil.from + 55, bw, 'amber', 'Picket not answering', pk.name + ' is not answering the wireless phone. The brigade is sending ' + u.name + ' to check on them.', { x: pk.x, y: pk.y, s: pk.s, pk: pk.id });
      report(sil.until - 1, who, 'info', 'Update', u.name + ' reached ' + pk.name + ': ' + (pk.members[0] ? pk.members[0].rank + ' ' + pk.members[0].name : 'the soldier') + ' is safe and well. Wireless phone battery was flat; spare battery given.', { x: pk.x, y: pk.y });
      a.closedAt = sil.until + 3; a.closeText = 'Picket reporting again. Closed by ' + BR + '.';
    }
    if (P.scenario === 'leadstop') {
      const t = T._leadStopT, s = T._leadStopS, p = atS(R, S, s);
      const a = report(t + 8, c1, 'amber', 'Convoy stopped', 'Stopped at km ' + km1(s) + '. Vehicle 1 engine overheating; fixing it here, about 6 more minutes. All vehicles together.', { x: p.x, y: p.y, s, convoy: true });
      cmdSay(t + ss.leadStop.min + 1, c1, 'Moving again from km ' + km1(s) + '.');
      a.closedAt = t + ss.leadStop.min + 3; a.closeText = 'Convoy moving again. Closed by the 1st commander.';
    }
    if (P.scenario === 'tailstop') {
      const t = T._tailStopT, s = T._tailStopS, p = atS(R, S, s);
      const a = report(t + 12, c2, 'amber', 'Vehicle problem', 'Burst tyre on vehicle ' + n + ' at km ' + km1(s) + '; changing it. The rest of the convoy is carrying on to the next checkpoint.', { x: p.x, y: p.y, s, convoy: true });
      a.closedAt = t + ss.tailStop.min + 20; a.closeText = 'Vehicle ' + n + ' rejoined at the checkpoint. Closed by the 2nd commander.';
    }
    if (P.scenario === 'gps') {
      const [ta, tb] = T._silent;
      for (const pk of P.pickets) { const tp = timeAtS(0, pk.s); const u = P.units.find(x => x.id === pk.unit); if (tp > ta + 2 && tp < tb) ev(tp + 3, u.name, P.name + ' seen passing ' + pk.name + ' (picket report by wireless phone)', { kind: 'report', sev: 'info', level: 'unit', x: pk.x, y: pk.y }); }
      cmdSay(ta + 12, c1, 'Passing through the valley, all vehicles together, nothing to report.');
      ev(tb + 1, 'GPS', 'Positions from ' + P.name + ' received again. ' + Math.round(tb - ta) + ' minutes of stored track came in at once.', { kind: 'gps' });
    }

    if (ss.lateTeam && ss.lateTeam.find) { const lu = P.units.find(u => u.teamKey === ss.lateTeam.team); const ui = unitInfo[lu.id]; const s0 = lu.a + (lu.b - lu.a) * 0.4, p = atS(R, S, s0); const tf = ui.clearT(s0);
      const a = report(tf, { name: lu.name, id: lu.id, level: 'unit' }, 'amber', 'Suspected IED found', lu.name + ' found a suspected IED beside the road at km ' + km1(s0) + ' while clearing its area. Making it safe; clearing the rest of the area will take longer.', { x: p.x, y: p.y, s: s0 });
      a.closedAt = ui.tClear; a.closeText = lu.name + ': device made safe and the area cleared at ' + hhmm(ui.tClear) + '.'; }
    if (ss.drop && T._dropT !== undefined) { const t = T._dropT, s0 = T._dropS, p = atS(R, S, s0), pk = nearestPk(s0), vk = ss.drop.vehicle;
      const a = report(t + 2, pw(pk), 'amber', 'Pick-up / drop-off on the move', 'Vehicle ' + vk + ' of ' + P.name + ' stopped at km ' + km1(s0) + ' and dropped off a soldier beside the road. Not allowed by the movement SOP.', { x: p.x, y: p.y, s: s0, convoy: true });
      cmdSay(t + ss.drop.min + 1, c1, 'Vehicle ' + vk + ' back in its place. Driver and vehicle commander warned: no stopping to pick up or drop off anyone.');
      a.closedAt = t + ss.drop.min + 3; a.closeText = 'Vehicle ' + vk + ' back in the convoy. Closed by the 1st commander.'; }
    if (ss.overtake && T._harshT && T._harshT.length) { const o = ss.overtake; const t = T._harshT[T._harshT.length - 1]; { const s0 = sOf(o.vehicle - 1, t + 2), p = atS(R, S, s0), pk = nearestPk(s0);
      const a = report(t + 2, pw(pk), 'amber', 'Overtaking', 'Vehicle ' + o.vehicle + ' of ' + P.name + ' pulled out to overtake vehicle ' + (o.vehicle - 1) + ' at km ' + km1(s0) + '. Overtaking within the convoy is not allowed.', { x: p.x, y: p.y, s: s0, convoy: true });
      cmdSay(t + 5, c1, 'Vehicle ' + o.vehicle + ' ordered back into its place. Driver warned about overtaking.'); a.closedAt = t + 6; a.closeText = 'Vehicle ' + o.vehicle + ' back in order. Closed by the 1st commander.'; } }

    /* ----- GPS rules on vehicle positions ----- */
    const atCP = s => s <= 150 || s >= L - 200 || P.checkpoints.some(c => Math.abs(c.s - s) <= 250);
    const open = {}; const rep = T.events.filter(e => e.kind === 'report');
    const recentReport = t => rep.some(e => e.t <= t && e.t >= t - 30 && (e.sev !== 'info' || /vehicle|tyre|hit/i.test(e.text)));
    const stoppedFor = (i, t, m) => { const s0 = sOf(i, t); for (let tt = t; tt >= t - m; tt -= 0.5) if (Math.abs(sOf(i, tt) - s0) > 3) return false; return true; };
    const leadMoving = (t, m) => arrivedLead === null || t < arrivedLead ? sOf(0, t) - sOf(0, t - m) > 100 : false;
    const openA = (key, t, o) => { if (open[key]) return; open[key] = alert(t, Object.assign({ level: 'gps' }, o)); };
    const closeA = (key, t, text) => { if (!open[key]) return; open[key].closedAt = t; open[key].closeText = text; delete open[key]; };
    for (let t = dep; t <= Math.min(DAY1, (arrivedAll || DAY1) + 5, T.cancel ? T.cancel.t : DAY1); t += 0.5) {
      const gpsOK = !V.some(v => T.tracks[P.id + ':V' + v.n].lastFix(t) !== Math.floor(t));
      const sL = sOf(0, t), sT = sOf(n - 1, t);
      if (gpsOK && (arrivedLead === null || t < arrivedLead)) {
        if (sL > 0 && !atCP(sL) && stoppedFor(0, t, rules.leadStopMin)) { const p = atS(R, S, sL); openA('R1', t, { sev: 'red', src: 'GPS rule', cat: '1st commander stopped', title: '1st commander\'s vehicle stopped outside a checkpoint', body: 'Vehicle 1 (1st commander) has not moved for ' + rules.leadStopMin + ' minutes at km ' + km1(sL) + '. It is not at a checkpoint. The vehicles behind it have stopped too.', drill: 'Convoy drill: the 1st commander keeps the convoy moving until it reaches a checkpoint.', x: p.x, y: p.y, s: sL }); }
        else if (open.R1 && Math.abs(sOf(0, t) - sOf(0, t - 0.5)) > 3) closeA('R1', t, 'Vehicle 1 moving again (GPS).');
      }
      if (gpsOK) {
        for (let i = 1; i < n - 1; i++) { const si = sOf(i, t); const key = 'R3:' + i; if (!atCP(si) && leadMoving(t, rules.otherStopMin) && sL - si > 300 && stoppedFor(i, t, rules.otherStopMin)) { const p = atS(R, S, si); const withTail = Math.abs(sT - si) < 160; openA(key, t, { sev: withTail ? 'amber' : 'red', src: 'GPS rule', cat: 'Vehicle stopped', title: 'Vehicle ' + (i + 1) + ' stopped' + (withTail ? ' — 2nd commander is with it' : ' — no 2nd commander with it'), body: 'Vehicle ' + (i + 1) + ' has not moved for ' + rules.otherStopMin + ' minutes at km ' + km1(si) + ' while the 1st commander moves on.' + (withTail ? ' The 2nd commander\'s vehicle is within 150 m of it.' : ''), drill: 'Convoy drill: the 2nd commander stays with a damaged vehicle and brings it to the checkpoint; the rest keep moving.', x: p.x, y: p.y, s: si }); } else if (open[key] && Math.abs(si - sOf(i, t - 0.5)) > 3) closeA(key, t, 'Vehicle ' + (i + 1) + ' moving again (GPS).'); }
        { const key = 'R2'; if (!atCP(sT) && leadMoving(t, rules.tailStopMin) && sL - sT > 300 && stoppedFor(n - 1, t, rules.tailStopMin)) { const p = atS(R, S, sT); const other = []; for (let i = 1; i < n - 1; i++) if (Math.abs(sOf(i, t) - sT) < 160) other.push(i + 1); const explained = other.length && recentReport(t); openA(key, t, { sev: explained ? 'amber' : 'red', src: 'GPS rule', cat: '2nd commander stopped', title: explained ? '2nd commander stopped with vehicle ' + other.join(', ') + ' — as per drill' : '2nd commander\'s vehicle stopped, rest of the convoy moving on', body: 'Vehicle ' + n + ' (2nd commander) has not moved for ' + rules.tailStopMin + ' minutes at km ' + km1(sT) + '. The 1st commander is ' + km1(sL - sT) + ' km ahead.' + (explained ? ' A report about a damaged vehicle has been received.' : ' No report explains it yet.'), drill: 'Convoy drill: the 2nd commander stops only to stay with a damaged vehicle.', x: p.x, y: p.y, s: sT }); } else if (open[key] && Math.abs(sT - sOf(n - 1, t - 0.5)) > 3) closeA(key, t, '2nd commander moving again (GPS).'); }
        { const d = sL - sT - off(n - 1); if (d > rules.splitKm * 1000) { const p = atS(R, S, sT); openA('R4', t, { sev: 'amber', src: 'GPS rule', cat: 'Convoy split', title: 'Convoy split: ' + km1(sL - sT) + ' km between 1st and 2nd commander', body: 'The front and the back of the convoy are more than ' + rules.splitKm + ' km apart.', x: p.x, y: p.y, s: sT }); } else if (open.R4 && d < 500) closeA('R4', t, 'Convoy together again (GPS).'); }
      }
      { const tr = T.tracks[P.id + ':V1']; const lf = tr.lastFix(t); if (t - lf >= rules.gpsStaleMin) { const p = tr.at(lf); openA('R5', lf + rules.gpsStaleMin, { sev: 'grey', src: 'GPS status', cat: 'Position not updating', title: 'No new position from ' + P.name + ' since ' + hhmm(lf), body: 'Last known place: km ' + km1(sOf(0, lf)) + '. This is a status, not an alarm: trackers keep recording and send the stored track when the link returns. Ask the brigade for sightings from the pickets.', x: p.x, y: p.y }); } else if (open.R5) closeA('R5', t, 'Positions received again; stored track filled in.'); }
    }
    { const GS = 'Gate staff (MP/FS)'; const hint = (t, text, o) => ev(t, 'SOP guide', text, Object.assign({ kind: 'hint' }, o || {}));
      const hubCp = P.checkpoints.find(c => c.hub); const nJ = V.filter(v => v.jammer).length; const pkts = P.packets || [];
      hint(t0, 'BD teams are leaving ' + P.brigade.base + ' at first light. SOP: the route is cleared and pickets are up by ' + hhmm(rules.bdClearBy) + '; quadcopter surveillance of the route before BD.', { ent: 'bd' });
      if (T.bdReady) hint(T.bdReady + 1, 'Route cleared and pickets in position at ' + hhmm(T.bdReady) + (T.bdReady <= rules.bdClearBy ? ', within the ' + hhmm(rules.bdClearBy) + ' SOP time.' : ', LATE against the ' + hhmm(rules.bdClearBy) + ' SOP time.'), { sev: T.bdReady <= rules.bdClearBy ? 'info' : 'amber' });
      if (P.movType === 'WRD') hint(Math.min(depM - 40, rules.wrdReadyBy - 5), 'WRD day. Curfew on the route and its laterals; heavy vehicles stopped since 15:00 yesterday; pre-WRD actions done by 19:00 yesterday. Convoys form up in their WRD grounds by ' + hhmm(rules.wrdReadyBy) + '.');
      if (!T.postponed) { hint(depM - 36, 'Before moving: EME tests every jammer, the convoy commander checks the movement SOP, briefs drivers and 2nd seaters, and lines the convoy up in order.');
        // gate check at the base gate
        const finds = (ss.gate || []).filter(k => SOP_CFG.gateItems[k]); const tg = depM - 6;
        ev(tg, GS, 'Gate check at ' + P.from + ': ' + (finds.length ? finds.length + ' finding' + (finds.length > 1 ? 's' : '') + ' (' + finds.map(k => SOP_CFG.gateItems[k]).join('; ') + ')' : 'all items correct — helmets and BPJs, back doors, loading, order, QRF and jammers') + '.', { kind: 'gate', gate: P.from });
        finds.forEach(k => { const a = alert(tg, { sev: 'amber', src: 'Gate check', level: 'gps', cat: 'Gate check: ' + SOP_CFG.gateItems[k], title: P.name + ' — ' + SOP_CFG.gateItems[k] + ' (gate check at ' + P.from + ')', body: 'Found by the gate staff before release. The convoy commander corrects it before the convoy may leave.', obs: k }); a.closedAt = tg + 4; a.closeText = 'Corrected at the gate before release.'; }); }
      const dD = T.dep; if (departed) hint(dD + 0.5, P.name + ' is moving. SOP: ' + rules.speedLimit + ' km/h, 50 m between vehicles, ' + (pkts[0] && pkts[0].kind ? 'packet 1 fully under jammer cover, packet 2 jammers at head and tail, packet 3 (HMTs) after BD' : nJ + ' jammer vehicle' + (nJ === 1 ? '' : 's') + ' (1 in every 3)') + ', no overtaking, no stopping to pick up or drop off anyone.');
      for (const e of T.events.filter(x => x.kind === 'gps' && x.cp)) { const cp = P.checkpoints.find(c => c.id === e.cp); if (!cp) continue;
        if (cp.hub) { ev(e.t + 0.5, GS, SOP_CFG.hub.label + ' gate: ' + P.name + ' entered with ' + n + ' vehicles. Entry logged.', { kind: 'gate', gate: SOP_CFG.hub.label, hubIn: true });
          ev(e.t + cp.halt, GS, SOP_CFG.hub.label + ' gate: ' + P.name + ' left after ' + cp.halt + ' min. Exit logged.', { kind: 'gate', gate: SOP_CFG.hub.label, hubOut: true, stay: cp.halt }); }
        else ev(e.t + 0.4, 'Camera operator', 'Camera (PTZ) at ' + cp.id + ' ' + cp.name + ': ' + P.name + ' seen passing, ' + n + ' vehicles in order, spacing about 50 m.', { kind: 'cam' }); }
      if (arrivedAll) { ev(arrivedAll + 0.5, GS, 'Gate at ' + P.to + ': ' + P.name + ' in, all ' + n + ' vehicles. Entry logged.', { kind: 'gate', gate: P.to });
        hint(arrivedAll + 1, 'Movement closed at ' + hhmm(arrivedAll) + (arrivedAll <= rules.closeBy ? ', before the ' + hhmm(rules.closeBy) + ' close time.' : ', AFTER the ' + hhmm(rules.closeBy) + ' close time.'), { sev: arrivedAll <= rules.closeBy ? 'info' : 'amber' }); }
      if (departed && !T.cancel && (arrivedAll == null || arrivedAll > rules.closeBy - 30) && dD < rules.closeBy - 30) hint(rules.closeBy - 30, 'Close time in 30 minutes (' + hhmm(rules.closeBy) + '). Every movement must be closed by then.', { sev: 'amber' });
      if (T.cancel) hint(T.cancel.t + 0.5, 'SOP: any non-technical incident cancels the movement at once. The convoy turns round; the last vehicle (2nd commander) now leads.');
      if (T.postponed) hint(T.postponed.t + 0.5, 'SOP: no convoy may start after the ' + hhmm(rules.cutoff) + ' cut-off. The movement is postponed.');
      // the far brigade reaches the Central Camp too late to go on: forced halt (one-day WRD challenge)
      if (ss.forcedHalt && arrivedAll) { const a = alert(arrivedAll + 3, { sev: 'amber', src: 'SOP rule', level: 'gps', cat: 'Forced halt at ' + SOP_CFG.hub.label, title: P.name + ' halts at ' + SOP_CFG.hub.label + ' — cannot go on before the cut-off', body: 'Reached ' + SOP_CFG.hub.label + ' at ' + hhmm(arrivedAll) + '. After the halt it would leave after the ' + hhmm(rules.cutoff) + ' cut-off and could not close by ' + hhmm(rules.closeBy) + ', so it stays for the night and goes on tomorrow after BD.' });
        a.closedAt = arrivedAll + 30; a.closeText = 'Night halt arranged at ' + SOP_CFG.hub.label + '.';
        hint(arrivedAll + 4, 'One-day WRD not possible for ' + P.brigade.name + ': distance and BD time against the daylight available. Forced halt at ' + SOP_CFG.hub.label + '.', { sev: 'amber' }); }
    }
    T.events.sort((a, b) => a.t - b.t); T.alerts.sort((a, b) => a.t - b.t);
    T.t0 = t0; T.unitsBack = Math.max(...P.units.map(u => unitInfo[u.id].back)); T.allClear = Math.max(...P.units.map(u => unitInfo[u.id].tClear));
    return T;
  }

  /* ---------- scenario plans ---------- */
  function scenarioPlans() {
    const W = MAPENG.world();
    const pick = (route, S, L, frac, side) => { const p = atS(route, S, frac * L); let best = null; for (let d = 250; d <= 1100; d += 85) for (const sg of [side, -side]) for (let a = -0.6; a <= 0.6; a += 0.3) { const ang = p.h + Math.PI / 2 * sg + a; const x = p.x + Math.cos(ang) * d, y = p.y + Math.sin(ang) * d; if (x < 200 || y < 200 || x > GEN.W - 200 || y > GEN.H - 200) continue; const e = MAPENG.elev(x, y) - d * 0.05; if (!best || e > best.e) best = { x, y, e }; } return { x: Math.round(best.x), y: Math.round(best.y) }; };
    const defs = [
      { id: 'C1', date: 'Mon 1 Dec', name: 'Convoy 1', title: 'Routine supply run', scenario: 'normal', blurb: 'Rations and stores to Juniper. Everything goes to plan: teams clear, pickets go up, the convoy arrives and the pickets are collected.', bde: 'BDE-A', stops: ['Base Falcon', 'Ashford', 'Millbrook', 'Juniper'], dep: 7 * 60 + 30, n: 8, cargo: 'Rations and stores', pk: 5, cps: [0.36, 0.7] },
      { id: 'C2', date: 'Mon 1 Dec', name: 'Convoy 2', title: 'Fuel run — firing, cancelled', scenario: 'attack', blurb: 'A picket reports firing on the fuel convoy in the mountains. The movement is cancelled at once and the whole convoy turns round and goes back to Base Hawk.', bde: 'BDE-B', stops: ['Base Hawk', 'Juniper', 'Redcliff', 'Highmoor', 'Eagle Rock'], dep: 8 * 60, n: 7, cargo: 'Fuel', pk: 6, cps: [0.3, 0.68], script: { incident: { at: 0.46, cat: 'Firing / attack', kind: 'attack' } } },
      { id: 'C3', date: 'Sat 6 Dec', name: 'Convoy 3', title: 'WRD — through the Central Camp, silent picket', scenario: 'picket', blurb: 'Brigade C\'s WRD in 3 packets with a leave party. It halts at the Central Camp (gate entry and exit logged) and goes on to the Cantonment. One picket stops answering its wireless phone; BD Team B checks on it.', bde: 'BDE-C', stops: ['Base Owl', 'Willow Bend', 'Juniper', 'Southmere'], leave: 40, hub: 1, dep: 8 * 60 + 15, n: 12, cargo: 'Personnel', units: 3, pk: 5, cps: [0.33, 0.66], script: { picketSilent: { pk: 'PK3' } } },
      { id: 'C4', date: 'Mon 1 Dec', name: 'Convoy 4', title: 'Medical stores — lead engine fault', scenario: 'leadstop', blurb: 'The 1st commander\'s vehicle overheats between checkpoints and the whole convoy stops behind it. Technical, so it is fixed and the convoy carries on.', bde: 'BDE-D', stops: ['Base Raven', 'Larkspur', 'Granite Falls', 'Eastgate'], dep: 8 * 60 + 45, n: 5, cargo: 'Medical stores', units: 3, pk: 4, cps: [0.35, 0.72], script: { leadStop: { at: 0.55, min: 14 } } },
      { id: 'C5', date: 'Mon 1 Dec', name: 'Convoy 5', title: 'Engineer stores — burst tyre', scenario: 'tailstop', blurb: 'The last vehicle (2nd commander) has a burst tyre on the off-road stretch while the rest drive on. Technical: the tyre is changed and it rejoins at the checkpoint.', bde: 'BDE-B', stops: ['Base Heron', 'Kestrel', 'Bramble', { x: 26027, y: 24176, straight: true }, 'Thornfield'], dep: 9 * 60, n: 6, cargo: 'Engineer stores', pk: 5, cps: [0.33, 0.62], script: { tailStop: { at: 0.4, min: 22 } } },
      { id: 'C6', date: 'Mon 1 Dec', name: 'Convoy 6', title: 'Ammunition — suspicious object, cancelled', scenario: 'object', blurb: 'A picket reports a suspicious object ahead of the convoy in an area already cleared. The movement is cancelled and the convoy goes back to Base Kite; a BD team deals with the object.', bde: 'BDE-D', stops: ['Base Kite', 'Eagle Rock', 'Thornfield', 'Summit Post'], dep: 9 * 60 + 20, n: 5, cargo: 'Ammunition', units: 3, pk: 4, cps: [0.3, 0.62], script: { incident: { at: 0.22, objAt: 0.4, cat: 'Suspicious object', kind: 'object' } } },
      { id: 'C7', date: 'Mon 1 Dec', name: 'Convoy 7', title: 'Mixed stores — GPS lost in the valley', scenario: 'gps', blurb: 'The trackers lose their link for a stretch. Pickets confirm sightings, the commanders\' messages wait in the vehicles, and the stored track arrives when the link returns.', bde: 'BDE-A', stops: ['Base Crane', 'Southmere', 'Granite Falls', 'Eastgate'], dep: 9 * 60 + 40, n: 6, cargo: 'Mixed', pk: 5, cps: [0.34, 0.68], script: { gpsSilent: { from: 0.3, to: 0.66 } } },
      { id: 'C8', date: 'Tue 2 Dec', name: 'Convoy 8', title: 'Ration run — breakdown and tow', scenario: 'breakdown', blurb: 'Vehicle 3 breaks down (gearbox). The 2nd commander stays with it and the recovery vehicle tows it; the rest carry on and regroup at the checkpoint. Technical, so no cancellation.', bde: 'BDE-A', stops: ['Base Falcon', 'Ashford', 'Southmere', 'Stonebridge'], dep: 8 * 60, n: 6, cargo: 'Rations and stores', pk: 5, cps: [0.3, 0.66], script: { disable: { at: 0.45, vehicle: 3, min: 30 } } },
      { id: 'C9', date: 'Tue 2 Dec', name: 'Convoy 9', title: 'Fuel run — leaking tank and hard braking', scenario: 'driver', blurb: 'One tanker starts losing fuel and its fuel level drops fast (low-fuel alerts). Another driver brakes hard three times, speeds to catch up and tries to overtake (sudden-braking, over-speed and overtaking alerts). Technical, so the convoy carries on.', bde: 'BDE-B', stops: ['Base Hawk', 'Juniper', 'Stonebridge', 'Millbrook'], dep: 8 * 60 + 30, n: 7, cargo: 'Fuel', pk: 5, cps: [0.35, 0.7], script: { leak: { vehicle: 3, at: 0.12, lpm: 3 }, fuel: [{ vehicle: 3, start: 42 }], harsh: [{ vehicle: 5, at: 0.25 }, { vehicle: 5, at: 0.4 }, { vehicle: 5, at: 0.55 }], speeder: { vehicle: 5, factor: 1.45 }, overtake: { vehicle: 5 } } },
      { id: 'C10', date: 'Tue 2 Dec', name: 'Convoy 10', title: 'Rearward move — landslide, cancelled', scenario: 'landslide', blurb: 'A rearward move (no leave party: leave goes only with a WRD), in 3 packets with a police patrol on the route. A landslide blocks the road ahead. "Road blocked" cancels the movement, so the convoy turns round and goes back to Base Owl.', bde: 'BDE-C', stops: ['Base Owl', 'Willow Bend', 'Millbrook', 'Ashford'], dep: 9 * 60, n: 8, cargo: 'Personnel', units: 3, pk: 4, cps: [0.35, 0.7], script: { incident: { at: 0.3, objAt: 0.5, cat: 'Road blocked', kind: 'landslide' } } },
      { id: 'C11', date: 'Tue 2 Dec', name: 'Convoy 11', title: 'Medical stores — BD Team C late, departure held', scenario: 'late', blurb: 'BD Team C is slower clearing its area. The brigade holds the convoy at Base Raven until BD Team C is back, then releases it late. On the way vehicle 3 stops to drop off a soldier (not allowed by the SOP). The convoy arrives behind schedule.', bde: 'BDE-D', stops: ['Base Raven', 'Larkspur', 'Redcliff', 'Highmoor'], dep: 8 * 60 + 15, n: 5, cargo: 'Medical stores', units: 3, pk: 4, cps: [0.33, 0.66], script: { lateTeam: { team: 'C', factor: 0.55 }, drop: { vehicle: 3, at: 0.5, min: 5 } } },
      { id: 'C12', date: 'Tue 2 Dec', name: 'Convoy 12', title: 'Ammunition — accident with injury, cancelled', scenario: 'accident', blurb: 'A vehicle slides off the road edge and its driver is hurt. "Someone hurt" cancels the movement; the injured driver goes in the ambulance and the convoy returns to Base Kite.', bde: 'BDE-D', stops: ['Base Kite', 'Eagle Rock', 'Fox Pass'], dep: 9 * 60 + 15, n: 7, cargo: 'Ammunition', pk: 4, cps: [0.4, 0.75], script: { incident: { at: 0.5, cat: 'Someone hurt', kind: 'accident', by: 'convoy', vehicle: 3 } } },
      { id: 'C13', date: 'Wed 3 Dec', name: 'Convoy 13', title: 'Large convoy — 18 vehicles in 2 packets', scenario: 'normal', blurb: 'More than 15 vehicles, so the convoy moves in 2 packets with a 2nd packet commander, under a Maj. Jammer cover in both packets, one vehicle with an MP-300. Runs to plan.', bde: 'BDE-B', stops: ['Base Hawk', 'Juniper', 'Stonebridge'], dep: 8 * 60 + 30, n: 18, cargo: 'Rations and stores', crew: '3', pk: 5, cps: [0.35, 0.7], mp300: 5 },
      { id: 'C14', date: 'Wed 3 Dec', name: 'Convoy 14', title: 'Engineer stores — BD late, after 10:30', scenario: 'bdlate', blurb: 'BD Team B finds a suspected IED in its area and is late. BD and pickets are not clear by 10:30 (SOP alert) and the convoy is held until the team is back, then released.', bde: 'BDE-C', stops: ['Base Owl', 'Willow Bend', 'Millbrook'], dep: 10 * 60 + 40, n: 6, cargo: 'Engineer stores', units: 3, pk: 4, cps: [0.4, 0.75], script: { lateTeam: { team: 'B', clearAt: 11 * 60 + 15, find: true } } },
      { id: 'C15', date: 'Thu 4 Dec', name: 'Convoy 15', title: 'Ammunition — held past the cut-off, postponed', scenario: 'postponed', blurb: 'BD Team C finds a suspected IED late in the day. The convoy is held, the 15:00 cut-off passes before the team is back, and the movement is postponed: the convoy never leaves the base.', bde: 'BDE-D', stops: ['Base Raven', 'Larkspur', 'Granite Falls'], dep: 14 * 60 + 15, n: 5, cargo: 'Ammunition', units: 3, pk: 4, cps: [0.4, 0.72], script: { lateTeam: { team: 'C', clearAt: 15 * 60 + 35, find: true } } },
      { id: 'C16', date: 'Thu 4 Dec', name: 'Convoy 16', title: 'Mixed stores — late start, not closed by 16:00', scenario: 'notclosed', blurb: 'Released at 14:40 on a long mountain route at 40 km/h. It is still on the road at the 16:00 close time (SOP alert) and arrives after it.', bde: 'BDE-A', stops: ['Base Falcon', 'Ashford', 'Millbrook', 'Juniper', 'Redcliff', 'Highmoor'], dep: 14 * 60 + 40, n: 6, cargo: 'Mixed', pk: 5, cps: [0.3, 0.6, 0.85] },
      { id: 'C18', date: 'Sat 6 Dec', name: 'Convoy 18', title: 'WRD — bypasses the Central Camp', scenario: 'normal', blurb: 'Brigade A\'s WRD goes straight to the Cantonment without passing the Central Camp. The gate check finds the convoy not lined up in order; it is corrected before release.', bde: 'BDE-A', stops: ['Base Falcon', 'Ashford', 'Southmere'], dep: 640, n: 10, cargo: 'Personnel', pk: 4, cps: [0.4, 0.75], leave: 24 },
      { id: 'C19', date: 'Sat 6 Dec', name: 'Convoy 19', title: 'WRD — through the Central Camp', scenario: 'normal', blurb: 'Brigade B\'s WRD: 3 packets (manpower under full jammer cover, soft-skin with jammers at head and tail, civil HMTs after BD), a halt at the Central Camp, then on to the Cantonment.', bde: 'BDE-B', stops: ['Base Hawk', 'Juniper', 'Stonebridge', 'Southmere'], dep: 645, n: 10, cargo: 'Personnel', pk: 4, cps: [0.55, 0.8], leave: 26, hub: 1 },
      { id: 'C20', date: 'Sat 6 Dec', name: 'Convoy 20', title: 'WRD — far brigade, forced halt at the Central Camp', scenario: 'forcedhalt', blurb: 'Brigade D is the farthest from the Cantonment. Long BD clearance (a suspected IED) delays the start; it reaches the Central Camp too late to go on before the cut-off, so it halts there for the night — the one-day WRD problem.', bde: 'BDE-D', stops: ['Base Kite', 'Eagle Rock', 'Redcliff', 'Juniper'], dep: 645, n: 10, cargo: 'Personnel', pk: 5, cps: [0.35, 0.7], leave: 24, script: { lateTeam: { team: 'D', clearAt: 13 * 60 + 20, find: true }, forcedHalt: true } },
      { id: 'C17', date: 'Fri 5 Dec', name: 'Convoy 17', title: 'Emergency move — medical evacuation', scenario: 'emergency', blurb: 'Friday is a no-move day, but emergency movements are allowed. A casualty is moved in an MRAP with the QRF (3 S/D Cabins), commanded by an officer, before the 14:30 QRF cut-off.', bde: 'BDE-A', stops: ['Base Crane', 'Southmere'], dep: 11 * 60, n: 4, cargo: 'Personnel', units: 2, pk: 3, cps: [0.5], mov: 'Emergency', pri: 'Medical evacuation', vtypes: { 3: 'MRAP' } }
    ];

    // movement type of each scripted convoy, and which ones go outside their brigade's area (sanctioned by Movement Control)
    const MOVS = { C3: 'WRD', C10: 'Rearward', C18: 'WRD', C19: 'WRD', C20: 'WRD' };
    const DEP = { C1: 640, C2: 650, C3: 635, C4: 660, C5: 670, C6: 680, C7: 690, C8: 645, C9: 660, C10: 675, C11: 645, C12: 690, C13: 640, C14: 640, C17: 660 };
    const GATE = { C9: ['helmet'], C11: ['doors'], C13: ['overload'], C18: ['lineup'] }; const INTER = { C2: 1, C6: 1 };
    const plans = [];
    for (const d of defs) {
      NAMESEED = d.id.charCodeAt(1) * 31;
      const stops = d.stops.map(s => typeof s === 'string' ? { x: placeByName(s).x, y: placeByName(s).y, name: s } : s);
      const route = buildRoute(stops); const S = cum(route); const L = S[S.length - 1];
      const plan = { id: d.id, base: d.stops[0], date: d.date, leaveN: d.leave, name: d.name, code: 'MV-' + d.id.slice(1).padStart(2, '0') + '/D', scenario: d.scenario, title: d.title, blurb: d.blurb, brigadeId: d.bde, from: d.stops[0], to: d.stops[d.stops.length - 1], stops, dep: DEP[d.id] || d.dep, cargo: d.cargo, nVehicles: d.n,
        crewKey: d.crew || (d.date.startsWith('Tue') || d.date.startsWith('Thu') ? '2' : '1'), vtypes: d.vtypes, emPriority: d.pri || undefined, jammers: d.mp300 ? Object.assign(defJammers(d.n, packetsOf(d.n, d.mov || MOVS[d.id] || 'Routine')), { [d.mp300]: 'MP-300' }) : undefined, script: Object.assign({ gate: GATE[d.id] }, d.script || {}), rules: {}, nUnits: d.units || 4,
        checkpoints: d.cps.map(f => { const p = atS(route, S, f * L); const near = W.settlements.filter(s => Math.hypot(s.x - p.x, s.y - p.y) < 1500).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0]; return { s: f * L, name: near ? near.name : 'Km ' + (f * L / 1000).toFixed(0) + ' post', halt: 10 }; }),
        pickets: [], movType: d.mov || MOVS[d.id] || 'Routine', 
        sanction: INTER[d.id] ? { extent: 'inter', status: 'approved', by: 'Movement Control' } : undefined };
      if (d.hub) { const h = placeByName(SOP_CFG.hub.name); plan.checkpoints.push({ s: nearestS(route, S, h.x, h.y).s, name: SOP_CFG.hub.label, halt: 40, hub: true }); plan.checkpoints = plan.checkpoints.filter(c => c.hub || !plan.checkpoints.some(h2 => h2.hub && Math.abs(h2.s - c.s) < 2500)); }
      for (let i = 0; i < d.pk; i++) { const f = (i + 0.6) / (d.pk + 0.2); const q = pick(route, S, L, f, i % 2 ? 1 : -1); plan.pickets.push({ x: q.x, y: q.y, strength: i === 2 && d.id === 'C1' ? 1 : (3 + (i % 3)) }); }
      finalisePlan(plan); plans.push(plan);
      if (d.scenario === 'picket') plan.script.picketSilent = { pk: 'PK3', from: plan.dep + 25, until: plan.dep + 25 + 105 };
    }
    return plans;
  }

  return { wrdLayout, SOP_CFG, packetsOf, sopClose, seatPacketCdrs, BD_CATS, CAT_ORDER, SEATS, SOFT_SKIN, HEAVY, seatsOf, defJammers, MOV_TYPES, RANKS, cmdNeed, sopSpeed, teamsOf, crewsOf, resizeGroup, assignCrew, reassignCrew, CREW_KEYS, VSPEC, defVType, cargoTypeOf, TEAM_KEYS, CANCEL_ON, TECHNICAL, hhmm, DAY0, DAY1, cum, atS, nearestS, buildRoute, travelMin, Track, buildTimeline, finalisePlan, scenarioPlans, BRIGADES, DEFAULT_RULES, CARGO, UNIT_STEPS, PK_STEPS, picketMembers, nm, baseByName, placeByName, SPEED, unitAt };
})();
